/**
 * Deployment trigger: dedicated staff-dashboard-data Edge Function.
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
  if (!values.length) return 0;
  const { count, error } = await client
    .from(table)
    .select("id", { count: "exact", head: true })
    .in(column, values);
  if (error) throw error;
  return count ?? 0;
}

async function countExamStatus(client: any, examIds: string[], statuses: string[]) {
  if (!examIds.length) return 0;
  const { count, error } = await client.from("exams")
    .select("id", { count: "exact", head: true })
    .in("id", examIds).in("status", statuses);
  if (error) throw error;
  return count ?? 0;
}

async function countSessions(client: any, examIds: string[], statuses?: string[]) {
  if (!examIds.length) return 0;
  let query = client.from("exam_sessions").select("id", { count: "exact", head: true }).in("exam_id", examIds);
  if (statuses) query = query.in("status", statuses);
  const { count, error } = await query;
  if (error) throw error;
  return count ?? 0;
}

async function countExamRelated(client: any, table: string, examIds: string[]) {
  if (!examIds.length) return 0;
  const relation = table === "exam_violations"
    ? "id,exam_sessions!inner(exam_id)"
    : "session_id,exam_sessions!inner(exam_id)";
  const { count, error } = await client.from(table).select(relation, { count: "exact", head: true })
    .in("exam_sessions.exam_id", examIds);
  if (error) throw error;
  return count ?? 0;
}

async function countUpcomingExams(client: any, nowIso: string, examIds: string[]) {
  if (!examIds.length) return 0;
  const { count, error } = await client
    .from("exams")
    .select("id", { count: "exact", head: true })
    .eq("status", "published")
    .in("id", examIds)
    .not("starts_at", "is", null)
    .gt("starts_at", nowIso);
  if (error) throw error;
  return count ?? 0;
}

async function countPendingEssays(client: any, examIds?: string[]) {
  let query = client
    .from("exam_answers")
    .select("id,exam_sessions!inner(exam_id),questions!inner(question_type)", {
      count: "exact",
      head: true,
    })
    .eq("questions.question_type", "essay")
    .is("graded_at", null);

  if (examIds !== undefined) {
    if (!examIds.length) return 0;
    query = query.in("exam_sessions.exam_id", examIds);
  }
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
  const corsResponse = handleCors(req);
  if (corsResponse) return corsResponse;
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
    const requestBody = await req.json().catch(() => ({}));
    if (requestBody?.action === "proctor_participant_detail") {
      const sessionId = String(requestBody.session_id || "").trim();
      if (!sessionId) {
        return json(errorResponse("ID sesi wajib diisi.", 400, "SESSION_ID_REQUIRED"), origin);
      }
      if (!["admin", "proctor"].includes(role)) {
        return json(errorResponse("Akun ini tidak berwenang melihat detail peserta.", 403, "FORBIDDEN"), origin);
      }

      const { data: session, error: sessionError } = await client
        .from("exam_sessions")
        .select(`
          id,student_id,exam_id,status,started_at,deadline_at,submitted_at,
          last_heartbeat_at,locked_at,lock_reason,violation_count,
          students!inner(
            id,student_number,class_id,room_id,
            profiles(full_name),classes(id,name,major)
          ),
          exams!inner(
            id,title,subject_id,subjects(id,name)
          ),
          exam_question_orders(question_id),
          exam_answers(question_id,answer_data)
        `)
        .eq("id", sessionId)
        .maybeSingle();
      if (sessionError) throw sessionError;
      if (!session) {
        return json(errorResponse("Sesi peserta tidak ditemukan.", 404, "SESSION_NOT_FOUND"), origin);
      }

      const studentRecord: any = Array.isArray(session.students) ? session.students[0] : session.students;
      const examRecord: any = Array.isArray(session.exams) ? session.exams[0] : session.exams;

      if (role === "proctor") {
        const roomId = studentRecord?.room_id;
        if (!roomId) {
          return json(errorResponse("Peserta belum ditempatkan pada ruang ujian.", 403, "ROOM_ACCESS_DENIED"), origin);
        }
        const { data: assignment, error: assignmentError } = await client
          .from("room_proctors")
          .select("room_id")
          .eq("proctor_profile_id", auth.user.id)
          .eq("room_id", roomId)
          .maybeSingle();
        if (assignmentError) throw assignmentError;
        if (!assignment) {
          return json(errorResponse("Anda tidak ditugaskan pada ruang peserta ini.", 403, "ROOM_ACCESS_DENIED"), origin);
        }
      }

      // Normalisasi relasi PostgREST agar bentuknya konsisten untuk frontend.
      const normalizedSession = {
        ...session,
        students: studentRecord ? {
          ...studentRecord,
          profiles: Array.isArray(studentRecord.profiles) ? studentRecord.profiles[0] : studentRecord.profiles,
          classes: Array.isArray(studentRecord.classes) ? studentRecord.classes[0] : studentRecord.classes,
        } : {},
        exams: examRecord ? {
          ...examRecord,
          subjects: Array.isArray(examRecord.subjects) ? examRecord.subjects[0] : examRecord.subjects,
        } : {},
      };

      const { data: violationRows, error: violationsError, count: totalViolationHistoryCount } = await client
        .from("exam_violations")
        .select("id,violation_type,details,occurred_at", { count: "exact" })
        .eq("session_id", sessionId)
        .order("occurred_at", { ascending: false })
        .limit(100);
      if (violationsError) throw violationsError;

      // Ambil baris audit secara langsung agar jumlah pemulihan tidak bergantung
      // pada header COUNT dari respons HEAD/PostgREST.
      const { data: recoveryRows, error: recoveryError } = await client
        .from("audit_logs")
        .select("id")
        .eq("entity_table", "exam_sessions")
        .eq("entity_id", sessionId)
        .eq("action", "proctor_reopen_exam_session");
      if (recoveryError) throw recoveryError;
      const recoveryCount = recoveryRows?.length ?? 0;

      const violations = (violationRows || []).map((row: any) => ({
        id: row.id,
        violation_type: row.violation_type,
        description: typeof row.details === "string"
          ? row.details
          : (row.details?.description || row.details?.message || "Aktivitas tercatat oleh sistem monitoring."),
        created_at: row.occurred_at,
      }));

      return json(successResponse({
        session: normalizedSession,
        violations,
        violation_count: Number(session.violation_count ?? 0),
        total_violation_history_count: Number(totalViolationHistoryCount ?? violationRows?.length ?? 0),
        recovery_count: Number(recoveryCount ?? 0),
      }, "Detail sesi peserta berhasil diambil."), origin);
    }

    const now = new Date().toISOString();
    const { data: activePeriod, error: activePeriodError } = await client
      .from("academic_years")
      .select("id,name,semester")
      .eq("is_active", true)
      .maybeSingle();
    if (activePeriodError) throw activePeriodError;

    const { data: activeExamRows, error: activeExamError } = activePeriod
      ? await client.from("exams").select("id").eq("academic_year_id", activePeriod.id)
      : { data: [], error: null };
    if (activeExamError) throw activeExamError;
    const activeExamIds = (activeExamRows || []).map((row: {id: string}) => row.id);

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
        countExamStatus(client, activeExamIds, ["draft", "published", "active", "closed"]),
        countExamStatus(client, activeExamIds, ["active"]),
        countUpcomingExams(client, now, activeExamIds),
        countExamStatus(client, activeExamIds, ["closed"]),
        countSessions(client, activeExamIds),
        countSessions(client, activeExamIds, ["started"]),
        countSessions(client, activeExamIds, ["submitted", "auto_submitted"]),
        countExamRelated(client, "exam_violations", activeExamIds),
        countExamRelated(client, "exam_results", activeExamIds),
        countPendingEssays(client, activeExamIds),
        activeExamIds.length
          ? client.from("exams").select("id,title,status,starts_at,ends_at").in("id", activeExamIds).neq("status", "archived").order("created_at", { ascending: false }).limit(6)
          : Promise.resolve({ data: [], error: null }),
      ]);

      if (recentExamsResult.error) throw recentExamsResult.error;

      const { data: activityRows, error: activityError } = await client
        .from("audit_logs")
        .select("id,actor_profile_id,action,entity_table,created_at")
        .order("created_at", { ascending: false })
        .limit(10);
      if (activityError) throw activityError;

      const actorIds = [...new Set((activityRows || [])
        .map((activity: any) => activity.actor_profile_id)
        .filter(Boolean))];
      const { data: actorProfiles, error: actorProfilesError } = actorIds.length
        ? await client.from("profiles")
          .select("id,full_name,username,role")
          .in("id", actorIds)
        : { data: [], error: null };
      if (actorProfilesError) throw actorProfilesError;

      const actorById = new Map((actorProfiles || []).map((profile: any) => [
        profile.id,
        {
          name: profile.full_name || profile.username || "Pengguna",
          role: profile.role || "",
        },
      ]));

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
        activities: (activityRows || []).map((activity: any) => ({
          id: activity.id,
          actor_profile_id: activity.actor_profile_id || null,
          actor_name: actorById.get(activity.actor_profile_id)?.name || "Pengguna tidak diketahui",
          actor_role: actorById.get(activity.actor_profile_id)?.role || "",
          action: activity.action,
          entity_table: activity.entity_table || "",
          title: activity.action || "Aktivitas sistem",
          category: activity.entity_table || "general",
          created_at: activity.created_at,
        })),
        recent_exams: recentExamsResult.data || [],
        recent_results: [],
        academic_period: activePeriod,
        updated_at: now,
      }, "Data dashboard admin berhasil diambil."), origin);
    }

    if (role === "teacher") {
      const { data: assignments, error: assignmentError } = await client
        .from("teacher_subjects")
        .select("subject_id,subjects(id,code,name)")
        .eq("teacher_profile_id", auth.user.id);
      if (assignmentError) throw assignmentError;

      const subjectIds = [...new Set((assignments || []).map((row: {subject_id: string}) => row.subject_id))];
      const subjects = (assignments || []).map((row: any) => row.subjects).filter(Boolean);

      if (subjectIds.length === 0) {
        const emptySummary = {
          totalParticipants: 0, totalSubmitted: 0, totalGraded: 0,
          pendingGrading: 0, averageScore: 0, highestScore: 0,
          lowestScore: 0, passed: 0, notPassed: 0, passingGrade: 75,
          distribution: [], classSummary: [],
        };
        return json(successResponse({
          stats: { totalExams: 0, totalParticipants: 0, pendingEssayGrading: 0, completedExams: 0 },
          subjects: [], assigned_exams: [], pending_essays: [],
          recent_results: [], score_summary: emptySummary,
          activities: [], updated_at: now,
        }, "Belum ada mata pelajaran yang ditugaskan."), origin);
      }

      const { data: exams, error: examsError } = await client
        .from("exams")
        .select("id,title,status,starts_at,ends_at,subject_id,subjects(name)")
        .in("subject_id", subjectIds)
        .eq("academic_year_id", activePeriod?.id || "00000000-0000-0000-0000-000000000000")
        .order("starts_at", { ascending: false, nullsFirst: false })
        .limit(100);
      if (examsError) throw examsError;

      const examIds = (exams || []).map((exam: {id: string}) => exam.id);
      let totalParticipants = 0;
      let pendingEssays: Array<Record<string, unknown>> = [];
      let resultRows: Array<Record<string, any>> = [];
      let completedExams = (exams || []).filter((exam: {status: string}) =>
        ["closed", "archived"].includes(exam.status)
      ).length;

      if (examIds.length > 0) {
        const { count, error: participantError } = await client
          .from("exam_sessions")
          .select("id", { count: "exact", head: true })
          .in("exam_id", examIds);
        if (participantError) throw participantError;
        totalParticipants = count || 0;

        const { data: essays, error: essayError } = await client
          .from("exam_answers")
          .select("id,session_id,question_id,answer_data,awarded_points,graded_at,teacher_feedback,exam_sessions!inner(exam_id,submitted_at,students!inner(student_number,profiles(full_name),classes(id,name)),exams(title,subjects(name))),questions!inner(question_type,question_text,points,essay_rubric)")
          .in("exam_sessions.exam_id", examIds)
          .eq("questions.question_type", "essay")
          .limit(500);
        if (essayError) throw essayError;

        pendingEssays = (essays || []).map((row: any) => {
          const session = row.exam_sessions || {};
          const student = session.students || {};
          const profile = student.profiles || {};
          const klass = student.classes || {};
          const exam = session.exams || {};
          const question = row.questions || {};
          const rubric = question.essay_rubric;
          return {
            id: row.id,
            answer_id: row.id,
            session_id: row.session_id,
            question_id: row.question_id,
            student_name: profile.full_name || "Peserta",
            student_nis: student.student_number || "",
            class_id: klass.id || null,
            class_name: klass.name || "",
            exam_id: session.exam_id,
            exam_title: exam.title || "",
            subject_name: exam.subjects?.name || "",
            question_text: question.question_text || "",
            answer_text: row.answer_data?.text || "",
            essay_rubric: typeof rubric === "string" ? rubric : (rubric?.description || JSON.stringify(rubric || {})),
            max_points: Number(question.points || 0),
            score: row.awarded_points,
            feedback: row.teacher_feedback || "",
            grading_status: row.graded_at ? "graded" : "pending",
          };
        });

        const { data: results, error: resultsError } = await client
          .from("exam_results")
          .select("session_id,mcq_score,essay_score,total_score,max_score,essay_graded,finalized_at,exam_sessions!inner(exam_id,status,submitted_at,students!inner(student_number,profiles(full_name),classes(id,name)),exams(title,subject_id,subjects(name)))")
          .in("exam_sessions.exam_id", examIds)
          .in("exam_sessions.status", ["submitted", "auto_submitted", "expired"])
          .order("finalized_at", { ascending: false, nullsFirst: false })
          .limit(1000);
        if (resultsError) throw resultsError;
        resultRows = (results || []) as Array<Record<string, any>>;
      }

      const recentResults = resultRows.map((row: any) => {
        const session = row.exam_sessions || {};
        const student = session.students || {};
        const profile = student.profiles || {};
        const klass = student.classes || {};
        const exam = session.exams || {};
        const percentage = Number(row.max_score) > 0
          ? Number(((Number(row.total_score || 0) / Number(row.max_score)) * 100).toFixed(2))
          : null;
        const essayGraded = row.essay_graded === true;
        const finalScore = essayGraded ? percentage : null;
        return {
          id: row.session_id,
          session_id: row.session_id,
          student_name: profile.full_name || "Peserta",
          student_nis: student.student_number || "",
          class_name: klass.name || "",
          class_id: klass.id || null,
          exam_id: session.exam_id,
          exam_title: exam.title || "",
          subject_id: exam.subject_id || null,
          subject_name: exam.subjects?.name || "",
          mcq_score: Number(row.mcq_score || 0),
          essay_score: essayGraded ? Number(row.essay_score || 0) : null,
          final_score: finalScore,
          total_score: Number(row.total_score || 0),
          raw_total_score: Number(row.total_score || 0),
          max_score: Number(row.max_score || 0),
          score_percentage: finalScore,
          essay_graded: essayGraded,
          status: essayGraded ? "graded" : "submitted",
          submitted_at: session.submitted_at || null,
        };
      });

      // Statistik ketuntasan hanya memakai nilai final yang sudah lengkap.
      const percentages = recentResults
        .map((row: any) => row.score_percentage)
        .filter((score: unknown): score is number =>
          typeof score === "number" && Number.isFinite(score)
        );
      const totalSubmitted = recentResults.length;
      const totalGraded = recentResults.filter((row: any) => row.essay_graded).length;
      const pendingGrading = Math.max(0, totalSubmitted - totalGraded);
      const passingGrade = 75;
      const passed = percentages.filter((score: number) => score >= passingGrade).length;
      const distribution = [
        { label: "0–59", count: percentages.filter((score: number) => score < 60).length },
        { label: "60–74", count: percentages.filter((score: number) => score >= 60 && score < 75).length },
        { label: "75–84", count: percentages.filter((score: number) => score >= 75 && score < 85).length },
        { label: "85–100", count: percentages.filter((score: number) => score >= 85).length },
      ];
      const scoreSummary = {
        totalParticipants,
        totalSubmitted,
        totalGraded,
        pendingGrading,
        averageScore: percentages.length ? Number((percentages.reduce((sum: number, score: number) => sum + score, 0) / percentages.length).toFixed(2)) : 0,
        highestScore: percentages.length ? Math.max(...percentages) : 0,
        lowestScore: percentages.length ? Math.min(...percentages) : 0,
        passed,
        notPassed: percentages.length - passed,
        passingGrade,
        distribution,
        classSummary: [],
      };

      return json(successResponse({
        stats: {
          totalExams: exams?.length || 0,
          totalParticipants,
          pendingEssayGrading: pendingEssays.filter((item: any) => item.grading_status === "pending").length,
          completedExams,
        },
        subjects,
        assigned_exams: (exams || []).map((exam: any) => ({
          id: exam.id,
          title: exam.title,
          exam_title: exam.title,
          subject_id: exam.subject_id,
          subject_name: exam.subjects?.name || "",
          status: exam.status,
          start_time: exam.starts_at,
          starts_at: exam.starts_at,
          ends_at: exam.ends_at,
        })),
        pending_essays: pendingEssays,
        recent_results: recentResults,
        score_summary: scoreSummary,
        activities: [],
        academic_period: activePeriod,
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
      .select("id,student_number,class_id,profiles(full_name),classes(name)")
      .in("room_id", roomIds)
      .eq("is_active", true);
    if (studentsError) throw studentsError;

    const roomStudentIds = (students || []).map((student: {id: string}) => student.id);
    if (roomStudentIds.length === 0 || !activePeriod) {
      return json(successResponse({
        stats: { totalParticipants: 0, activeParticipants: 0, completedParticipants: 0, disconnectedParticipants: 0, waitingParticipants: 0, totalViolations: 0 },
        participants: [], activities: [], academic_period: activePeriod, updated_at: now,
      }), origin);
    }

    const { data: eligibleAssignments, error: eligibleError } = await client
      .from("exam_assignments")
      .select("student_id,exam_id,exams!inner(id,title,subject_id,academic_year_id,subjects(name))")
      .in("student_id", roomStudentIds)
      .eq("is_eligible", true)
      .eq("exams.academic_year_id", activePeriod.id);
    if (eligibleError) throw eligibleError;

    // Simpan pasangan peserta-ujian yang benar-benar eligible.
    // Dua filter IN terpisah dapat membentuk kombinasi silang yang tidak ditugaskan.
    const eligibleStudentsByExam = new Map<string, string[]>();
    for (const row of (eligibleAssignments || []) as Array<{student_id: string; exam_id: string}>) {
      const assignedStudents = eligibleStudentsByExam.get(row.exam_id) || [];
      assignedStudents.push(row.student_id);
      eligibleStudentsByExam.set(row.exam_id, assignedStudents);
    }
    const studentIds = [...new Set((eligibleAssignments || [])
      .map((row: {student_id: string}) => row.student_id))];

    if (studentIds.length === 0) {
      return json(successResponse({
        stats: { totalParticipants: 0, activeParticipants: 0, completedParticipants: 0, disconnectedParticipants: 0, waitingParticipants: 0, totalViolations: 0 },
        participants: [], activities: [], academic_period: activePeriod, updated_at: now,
      }), origin);
    }

    // Ambil sesi per ujian hanya untuk peserta yang eligible pada ujian tersebut.
    const sessionGroups = await Promise.all(
      [...eligibleStudentsByExam.entries()].map(async ([examId, assignedStudentIds]) => {
        const { data, error } = await client
          .from("exam_sessions")
          .select("id,exam_id,student_id,status,violation_count,last_heartbeat_at,updated_at,exams!inner(title,academic_year_id,subjects(name))")
          .eq("exam_id", examId)
          .in("student_id", assignedStudentIds)
          .eq("exams.academic_year_id", activePeriod.id)
          .order("updated_at", { ascending: false })
          .limit(300);
        if (error) throw error;
        return data || [];
      }),
    );
    const sessions = sessionGroups
      .flat()
      .sort((a: any, b: any) =>
        new Date(b.updated_at || b.last_heartbeat_at || 0).getTime()
        - new Date(a.updated_at || a.last_heartbeat_at || 0).getTime()
      )
      .slice(0, 300);

    const { data: heartbeats, error: heartbeatError } = await client
      .from("session_heartbeats")
      .select("session_id,last_seen_at,connection_state")
      .in("session_id", (sessions || []).map((session: {id: string}) => session.id));
    if (heartbeatError) throw heartbeatError;

    const heartbeatMap = new Map((heartbeats || []).map((item: any) => [item.session_id, item]));
    const studentMap = new Map((students || []).map((student: any) => [student.id, student]));
    const sessionByPair = new Map<string, any>();
    for (const session of sessions || []) {
      sessionByPair.set(`${session.exam_id}:${session.student_id}`, session);
    }

    // Satu baris untuk setiap pasangan peserta-ujian yang eligible.
    // Peserta yang belum memulai tetap tampil dengan status "waiting".
    const participants = (eligibleAssignments || []).map((assignment: any) => {
      const session: any = sessionByPair.get(`${assignment.exam_id}:${assignment.student_id}`) || null;
      const student: any = studentMap.get(assignment.student_id) || {};
      const heartbeat: any = session ? heartbeatMap.get(session.id) || {} : {};
      const seenAt = heartbeat.last_seen_at || session?.last_heartbeat_at || null;
      const online = Boolean(seenAt && Date.now() - new Date(seenAt).getTime() <= 60000);
      const assignedExam: any = assignment.exams || {};
      return {
        student_id: assignment.student_id,
        session_id: session?.id || null,
        class_id: student.class_id || null,
        exam_id: assignment.exam_id,
        student_name: student.profiles?.full_name || "",
        nis: student.student_number || "",
        class_name: student.classes?.name || "",
        exam_title: session?.exams?.title || assignedExam.title || "",
        subject_name: session?.exams?.subjects?.name || assignedExam.subjects?.name || "",
        status: session?.status || "waiting",
        connection_status: session ? (online ? "online" : "offline") : "unknown",
        progress: 0,
        answered_questions: 0,
        total_questions: 0,
        violation_count: session?.violation_count || 0,
        last_seen: seenAt,
      };
    });

    const activeParticipants = participants.filter((p: any) => p.status === "started").length;
    const completedParticipants = participants.filter((p: any) => p.status === "submitted" || p.status === "auto_submitted").length;
    const disconnectedParticipants = participants.filter((p: any) => p.connection_status === "offline" && p.status === "started").length;
    const totalViolations = participants.reduce((sum: number, p: any) => sum + Number(p.violation_count || 0), 0);

    return json(successResponse({
      stats: {
        totalParticipants: participants.length,
        activeParticipants,
        completedParticipants,
        disconnectedParticipants,
        waitingParticipants: participants.filter((item: any) => item.status === "waiting").length,
        totalViolations,
      },
      participants,
      activities: [],
      academic_period: activePeriod,
      updated_at: now,
    }, "Data dashboard proktor berhasil diambil."), origin);
  } catch (error) {
    console.error("[staff-dashboard-data]", error);
    return json(errorResponse("Gagal memuat data dashboard petugas.", 500, "DASHBOARD_LOAD_FAILED"), origin);
  }
});
