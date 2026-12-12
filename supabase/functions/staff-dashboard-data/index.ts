/**
 * CBT ASTS - Staff Dashboard Data
 * Data dashboard untuk Admin, Guru, dan Proktor.
 *
 * Semua role diverifikasi ulang di server. Service-role key hanya
 * digunakan di Edge Function dan tidak pernah dikirim ke browser.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { authenticateRequest } from "../_shared/auth.ts";
import { getCorsHeaders, handleCors } from "../_shared/cors.ts";
import { successResponse, errorResponse } from "../_shared/response.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL");
const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

function getAdminClient() {
  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Konfigurasi database server belum lengkap.");
  }
  return createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

async function countRows(client: any, table: string, filters: Array<[string, unknown]> = []) {
  let query = client.from(table).select("id", { count: "exact", head: true });
  for (const [column, value] of filters) query = query.eq(column, value);
  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

async function countRowsIn(client: any, table: string, column: string, values: string[]) {
  const { count, error } = await client
    .from(table)
    .select("id", { count: "exact", head: true })
    .in(column, values);
  if (error) throw error;
  return count ?? 0;
}

async function countUpcomingExams(client: any, nowIso: string) {
  const { count, error } = await client
    .from("exams")
    .select("id", { count: "exact", head: true })
    .eq("status", "published")
    .not("starts_at", "is", null)
    .gt("starts_at", nowIso);
  if (error) throw error;
  return count ?? 0;
}

async function countPendingEssays(client: any, examIds?: string[]) {
  let query = client
    .from("exam_answers")
    .select("id,exam_sessions!inner(exam_id),exam_question_orders!inner(questions!inner(question_type))", {
      count: "exact",
      head: true,
    })
    .eq("exam_question_orders.questions.question_type", "essay")
    .is("graded_at", null);

  if (examIds?.length) query = query.in("exam_sessions.exam_id", examIds);
  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

function json(response: Response, origin: string | null) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(getCorsHeaders(origin))) {
    headers.set(key, String(value));
  }
  headers.set("Cache-Control", "no-store");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  if (req.method === "OPTIONS") return handleCors(req);
  if (req.method !== "POST") {
    return json(errorResponse("Metode tidak diizinkan.", 405, "METHOD_NOT_ALLOWED"), origin);
  }

  try {
    const auth = await authenticateRequest(req);
    if (!auth.success || !auth.user) {
      return json(errorResponse(auth.error || "Sesi login tidak valid.", auth.status || 401, "UNAUTHORIZED"), origin);
    }

    const role = auth.user.role;
    if (!["admin", "teacher", "proctor"].includes(role)) {
      return json(errorResponse("Akun peserta tidak dapat mengakses dashboard petugas.", 403, "FORBIDDEN"), origin);
    }

    const client = getAdminClient();
    const now = new Date().toISOString();

    if (role === "admin") {
      const [
        totalStudents, activeStudents, totalTeachers, totalProctors,
        totalClasses, totalSubjects, totalQuestions, totalExams,
        activeExams, upcomingExams, completedExams, totalSessions,
        activeSessions, submittedSessions, totalViolations, totalResults,
        pendingEssayGrading, recentExamsResult
      ] = await Promise.all([
        countRows(client, "students"),
        countRows(client, "students", [["is_active", true]]),
        countRows(client, "profiles", [["role", "teacher"], ["is_active", true]]),
        countRows(client, "profiles", [["role", "proctor"], ["is_active", true]]),
        countRows(client, "classes"),
        countRows(client, "subjects"),
        countRows(client, "questions"),
        countRows(client, "exams"),
        countRows(client, "exams", [["status", "active"]]),
        countUpcomingExams(client, now),
        countRowsIn(client, "exams", "status", ["closed", "archived"]),
        countRows(client, "exam_sessions"),
        countRows(client, "exam_sessions", [["status", "started"]]),
        countRowsIn(client, "exam_sessions", "status", ["submitted", "auto_submitted"]),
        countRows(client, "exam_violations"),
        countRows(client, "exam_results"),
        countPendingEssays(client),
        client.from("exams").select("id,title,status,starts_at,ends_at").order("created_at", { ascending: false }).limit(6),
      ]);

      if (recentExamsResult.error) throw recentExamsResult.error;

      return json(successResponse({
        stats: {
          totalStudents, activeStudents,
          inactiveStudents: Math.max(0, totalStudents - activeStudents),
          totalTeachers, totalProctors, totalClasses, totalSubjects,
          totalQuestions, totalExams, activeExams, upcomingExams,
          completedExams, totalSessions, activeSessions,
          submittedSessions, disconnectedSessions: 0,
          totalViolations, totalResults, averageScore: 0,
          passedStudents: 0, failedStudents: 0, pendingEssayGrading,
        },
        activities: [],
        recent_exams: recentExamsResult.data || [],
        recent_results: [],
        updated_at: now,
      }, "Data dashboard admin berhasil diambil."), origin);
    }

    if (role === "teacher") {
      const { data: assignments, error: assignmentError } = await client
        .from("teacher_subjects")
        .select("subject_id")
        .eq("teacher_profile_id", auth.user.id);
      if (assignmentError) throw assignmentError;

      const subjectIds = [...new Set((assignments || []).map((row: {subject_id: string}) => row.subject_id))];
      if (subjectIds.length === 0) {
        return json(successResponse({
          stats: { totalExams: 0, totalParticipants: 0, pendingEssayGrading: 0, completedExams: 0 },
          assigned_exams: [], pending_essays: [], recent_results: [], activities: [], updated_at: now,
        }, "Belum ada mata pelajaran yang ditugaskan."), origin);
      }

      const { data: exams, error: examsError } = await client
        .from("exams")
        .select("id,title,status,starts_at,ends_at,subject_id,subjects(name)")
        .in("subject_id", subjectIds)
        .order("starts_at", { ascending: false })
        .limit(100);
      if (examsError) throw examsError;

      const examIds = (exams || []).map((exam: {id: string}) => exam.id);
      let totalParticipants = 0;
      let pendingEssays: Array<Record<string, unknown>> = [];
      let completedExams = 0;

      if (examIds.length > 0) {
        const { count, error: participantError } = await client
          .from("exam_sessions")
          .select("id", { count: "exact", head: true })
          .in("exam_id", examIds);
        if (participantError) throw participantError;
        totalParticipants = count || 0;
        completedExams = (exams || []).filter((exam: {status: string}) => ["closed", "archived"].includes(exam.status)).length;

        const { data: essays, error: essayError } = await client
          .from("exam_answers")
          .select("id,session_id,exam_sessions!inner(exam_id,students!inner(profiles(full_name),classes(name)),exams(title,subjects(name))),exam_question_orders!inner(questions!inner(question_type))")
          .in("exam_sessions.exam_id", examIds)
          .eq("exam_question_orders.questions.question_type", "essay")
          .is("graded_at", null)
          .limit(10);
        if (essayError) throw essayError;
        pendingEssays = (essays || []).map((row: any) => ({
          id: row.id,
          session_id: row.session_id,
          student_name: row.exam_sessions?.students?.profiles?.full_name || "Peserta",
          class_name: row.exam_sessions?.students?.classes?.name || "",
          exam_title: row.exam_sessions?.exams?.title || "",
          subject_name: row.exam_sessions?.exams?.subjects?.name || "",
        }));
      }

      return json(successResponse({
        stats: {
          totalExams: exams?.length || 0,
          totalParticipants,
          pendingEssayGrading: pendingEssays.length,
          completedExams,
        },
        assigned_exams: (exams || []).map((exam: any) => ({
          id: exam.id,
          title: exam.title,
          exam_title: exam.title,
          subject_name: exam.subjects?.name || "",
          status: exam.status,
          start_time: exam.starts_at,
          starts_at: exam.starts_at,
          ends_at: exam.ends_at,
        })),
        pending_essays: pendingEssays,
        recent_results: [],
        activities: [],
        updated_at: now,
      }, "Data dashboard guru berhasil diambil."), origin);
    }

    // Proktor hanya melihat peserta yang berada di ruang tugasnya.
    const { data: roomAssignments, error: roomError } = await client
      .from("room_proctors")
      .select("room_id")
      .eq("proctor_profile_id", auth.user.id);
    if (roomError) throw roomError;

    const roomIds = [...new Set((roomAssignments || []).map((row: {room_id: string}) => row.room_id))];
    if (roomIds.length === 0) {
      return json(successResponse({
        stats: { totalParticipants: 0, activeParticipants: 0, completedParticipants: 0, disconnectedParticipants: 0, waitingParticipants: 0, totalViolations: 0 },
        participants: [], activities: [], updated_at: now,
      }, "Akun proktor belum ditugaskan ke ruang ujian."), origin);
    }

    const { data: students, error: studentsError } = await client
      .from("students")
      .select("id,student_number,profiles(full_name),classes(name)")
      .in("room_id", roomIds)
      .eq("is_active", true);
    if (studentsError) throw studentsError;

    const studentIds = (students || []).map((student: {id: string}) => student.id);
    if (studentIds.length === 0) {
      return json(successResponse({
        stats: { totalParticipants: 0, activeParticipants: 0, completedParticipants: 0, disconnectedParticipants: 0, waitingParticipants: 0, totalViolations: 0 },
        participants: [], activities: [], updated_at: now,
      }), origin);
    }

    const { data: sessions, error: sessionsError } = await client
      .from("exam_sessions")
      .select("id,exam_id,student_id,status,violation_count,last_heartbeat_at,exams(title,subjects(name))")
      .in("student_id", studentIds)
      .order("updated_at", { ascending: false })
      .limit(300);
    if (sessionsError) throw sessionsError;

    const { data: heartbeats, error: heartbeatError } = await client
      .from("session_heartbeats")
      .select("session_id,last_seen_at,connection_state")
      .in("session_id", (sessions || []).map((session: {id: string}) => session.id));
    if (heartbeatError) throw heartbeatError;

    const heartbeatMap = new Map((heartbeats || []).map((item: any) => [item.session_id, item]));
    const studentMap = new Map((students || []).map((student: any) => [student.id, student]));
    const participants = (sessions || []).map((session: any) => {
      const student: any = studentMap.get(session.student_id) || {};
      const heartbeat: any = heartbeatMap.get(session.id) || {};
      const seenAt = heartbeat.last_seen_at || session.last_heartbeat_at;
      const online = Boolean(seenAt && Date.now() - new Date(seenAt).getTime() <= 60000);
      return {
        student_id: session.student_id,
        session_id: session.id,
        student_name: student.profiles?.full_name || "",
        nis: student.student_number || "",
        class_name: student.classes?.name || "",
        exam_title: session.exams?.title || "",
        subject_name: session.exams?.subjects?.name || "",
        status: session.status,
        connection_status: online ? "online" : "offline",
        progress: 0,
        answered_questions: 0,
        total_questions: 0,
        violation_count: session.violation_count || 0,
        last_seen: seenAt || null,
      };
    });

    const activeParticipants = participants.filter((p: any) => p.status === "started").length;
    const completedParticipants = participants.filter((p: any) => p.status === "submitted" || p.status === "auto_submitted").length;
    const disconnectedParticipants = participants.filter((p: any) => p.connection_status === "offline" && p.status === "started").length;
    const totalViolations = participants.reduce((sum: number, p: any) => sum + p.violation_count, 0);

    return json(successResponse({
      stats: {
        totalParticipants: studentIds.length,
        activeParticipants,
        completedParticipants,
        disconnectedParticipants,
        waitingParticipants: Math.max(0, studentIds.length - participants.length),
        totalViolations,
      },
      participants,
      activities: [],
      updated_at: now,
    }, "Data dashboard proktor berhasil diambil."), origin);
  } catch (error) {
    console.error("[staff-dashboard-data]", error);
    return json(errorResponse("Gagal memuat data dashboard petugas.", 500, "DASHBOARD_LOAD_FAILED"), origin);
  }
});
