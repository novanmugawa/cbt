
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { authenticateRequest } from "../_shared/auth.ts";
import {
  getCorsHeaders,
  handleCors,
} from "../_shared/cors.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get(
  "SUPABASE_SERVICE_ROLE_KEY",
)!;

const supabaseAdmin = createClient(
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  },
);

function jsonResponse(
  data: Record<string, unknown>,
  status: number,
  origin: string | null,
) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...getCorsHeaders(origin ?? ""),
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      .test(value)
  );
}

function getConnectionState(
  lastSeenAt: string | null,
  now: number,
): "online" | "offline" | "unknown" {
  if (!lastSeenAt) return "unknown";

  const elapsed = now - new Date(lastSeenAt).getTime();

  if (!Number.isFinite(elapsed) || elapsed < 0) {
    return "unknown";
  }

  // Heartbeat dikirim setiap 20 detik.
  // Toleransi 60 detik untuk jaringan yang tidak stabil.
  return elapsed <= 60000 ? "online" : "offline";
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");

  const corsResponse = handleCors(req);
  if (corsResponse) return corsResponse;

  if (req.method !== "POST") {
    return jsonResponse(
      { success: false, message: "Metode tidak diizinkan." },
      405,
      origin,
    );
  }

  try {
    // -------------------------------------------------------
    // 1. AUTHENTICATION
    // -------------------------------------------------------
    const auth = await authenticateRequest(req);

    if (!auth.success || !auth.user) {
      return jsonResponse(
        { success: false, message: "Sesi login tidak valid." },
        401,
        origin,
      );
    }

    const role = auth.user.role;

    if (!["admin", "proctor", "teacher"].includes(role)) {
      return jsonResponse(
        { success: false, message: "Anda tidak memiliki akses monitoring." },
        403,
        origin,
      );
    }

    // -------------------------------------------------------
    // 2. VALIDATE REQUEST
    // -------------------------------------------------------
    const body = await req.json().catch(() => null);

    if (!body || !isUuid(body.examId)) {
      return jsonResponse(
        { success: false, message: "ID ujian tidak valid." },
        400,
        origin,
      );
    }

    const examId = body.examId;

    const page = Math.max(
      1,
      Math.min(1000, Number(body.page) || 1),
    );

    const limit = Math.max(
      1,
      Math.min(100, Number(body.limit) || 50),
    );

    const offset = (page - 1) * limit;

    // -------------------------------------------------------
    // 3. VERIFY EXAM ACCESS
    // -------------------------------------------------------
    const { data: exam, error: examError } =
      await supabaseAdmin
        .from("exams")
        .select("id, title, subject_id, status, starts_at, ends_at")
        .eq("id", examId)
        .maybeSingle();

    if (examError || !exam) {
      console.error("Exam lookup:", examError);

      return jsonResponse(
        { success: false, message: "Ujian tidak ditemukan." },
        404,
        origin,
      );
    }

    if (role === "teacher") {
      const { data: assignment, error: assignmentError } =
        await supabaseAdmin
          .from("teacher_subjects")
          .select("teacher_profile_id")
          .eq("teacher_profile_id", auth.user.id)
          .eq("subject_id", exam.subject_id)
          .maybeSingle();

      if (assignmentError || !assignment) {
        return jsonResponse(
          { success: false, message: "Anda tidak ditugaskan pada mata pelajaran ini." },
          403,
          origin,
        );
      }
    }

    if (role === "proctor") {
      const { data: proctorRooms, error: roomError } =
        await supabaseAdmin
          .from("room_proctors")
          .select("room_id")
          .eq("proctor_profile_id", auth.user.id);

      if (roomError) {
        return jsonResponse(
          { success: false, message: "Gagal memeriksa penugasan proktor." },
          500,
          origin,
        );
      }

      const roomIds = (proctorRooms ?? []).map(
        (item) => item.room_id,
      );

      if (roomIds.length === 0) {
        return jsonResponse(
          { success: false, message: "Anda belum ditugaskan ke ruang ujian." },
          403,
          origin,
        );
      }

      const { data: assignedStudents, error: studentRoomError } =
        await supabaseAdmin
          .from("students")
          .select("id")
          .in("room_id", roomIds);

      if (studentRoomError) {
        return jsonResponse(
          { success: false, message: "Gagal memeriksa peserta ruang." },
          500,
          origin,
        );
      }

      const studentIds = (assignedStudents ?? []).map(
        (item) => item.id,
      );

      if (studentIds.length === 0) {
        return jsonResponse(
          {
            success: true,
            data: {
              exam,
              participants: [],
              pagination: {
                page,
                limit,
                total: 0,
                totalPages: 0,
              },
              summary: {
                total: 0,
                started: 0,
                submitted: 0,
                locked: 0,
                expired: 0,
                online: 0,
                offline: 0,
              },
            },
          },
          200,
          origin,
        );
      }

      // Simpan daftar siswa yang diizinkan untuk filter berikutnya.
      body.allowedStudentIds = studentIds;
    }

    // -------------------------------------------------------
    // 4. GET EXAM SESSIONS
    // -------------------------------------------------------
    let sessionQuery = supabaseAdmin
      .from("exam_sessions")
      .select(`
        id,
        exam_id,
        student_id,
        status,
        started_at,
        deadline_at,
        submitted_at,
        last_heartbeat_at,
        violation_count,
        locked_at,
        lock_reason
      `, { count: "exact" })
      .eq("exam_id", examId)
      .order("started_at", { ascending: false });

    if (role === "proctor") {
      sessionQuery = sessionQuery.in(
        "student_id",
        body.allowedStudentIds,
      );
    }

    const {
      data: sessions,
      error: sessionError,
      count,
    } = await sessionQuery.range(
      offset,
      offset + limit - 1,
    );

    if (sessionError) {
      console.error("Session lookup:", sessionError);

      return jsonResponse(
        { success: false, message: "Gagal mengambil data sesi ujian." },
        500,
        origin,
      );
    }

    const sessionRows = sessions ?? [];

    if (sessionRows.length === 0) {
      return jsonResponse(
        {
          success: true,
          data: {
            exam,
            participants: [],
            pagination: {
              page,
              limit,
              total: count ?? 0,
              totalPages: Math.ceil((count ?? 0) / limit),
            },
            summary: {
              total: count ?? 0,
              started: 0,
              submitted: 0,
              locked: 0,
              expired: 0,
              online: 0,
              offline: 0,
            },
          },
        },
        200,
        origin,
      );
    }

    // -------------------------------------------------------
    // 5. GET STUDENT DATA
    // -------------------------------------------------------
    const studentIds = [
      ...new Set(sessionRows.map((item) => item.student_id)),
    ];

    const { data: students, error: studentsError } =
      await supabaseAdmin
        .from("students")
        .select(`
          id,
          student_number,
          class_id,
          profile_id
        `)
        .in("id", studentIds);

    if (studentsError) {
      console.error("Students lookup:", studentsError);

      return jsonResponse(
        { success: false, message: "Gagal mengambil data peserta." },
        500,
        origin,
      );
    }

    const profileIds = [
      ...new Set((students ?? []).map((item) => item.profile_id)),
    ];

    const classIds = [
      ...new Set((students ?? []).map((item) => item.class_id)),
    ];

    const { data: profiles } = await supabaseAdmin
      .from("profiles")
      .select("id, username, full_name")
      .in("id", profileIds);

    const { data: classes } = await supabaseAdmin
      .from("classes")
      .select("id, name, grade_level, major")
      .in("id", classIds);

    const studentMap = new Map(
      (students ?? []).map((item) => [item.id, item]),
    );

    const profileMap = new Map(
      (profiles ?? []).map((item) => [item.id, item]),
    );

    const classMap = new Map(
      (classes ?? []).map((item) => [item.id, item]),
    );

    // -------------------------------------------------------
    // 6. GET HEARTBEATS
    // -------------------------------------------------------
    const sessionIds = sessionRows.map((item) => item.id);

    const { data: heartbeats, error: heartbeatError } =
      await supabaseAdmin
        .from("session_heartbeats")
        .select("session_id, last_seen_at, connection_state")
        .in("session_id", sessionIds);

    if (heartbeatError) {
      console.error("Heartbeat lookup:", heartbeatError);
    }

    const heartbeatMap = new Map(
      (heartbeats ?? []).map((item) => [
        item.session_id,
        item,
      ]),
    );

    // -------------------------------------------------------
    // 7. GET ANSWER COUNTS
    // -------------------------------------------------------
    const { data: answerRows, error: answerError } =
      await supabaseAdmin
        .from("exam_answers")
        .select("session_id, question_id")
        .in("session_id", sessionIds);

    if (answerError) {
      console.error("Answer lookup:", answerError);
    }

    const answerCountMap = new Map<string, number>();

    for (const answer of answerRows ?? []) {
      answerCountMap.set(
        answer.session_id,
        (answerCountMap.get(answer.session_id) ?? 0) + 1,
      );
    }

    // -------------------------------------------------------
    // 8. GET TOTAL QUESTIONS PER SESSION
    // -------------------------------------------------------
    const { data: orderRows, error: orderError } =
      await supabaseAdmin
        .from("exam_question_orders")
        .select("session_id, question_id")
        .in("session_id", sessionIds);

    if (orderError) {
      console.error("Question order lookup:", orderError);
    }

    const totalQuestionMap = new Map<string, number>();

    for (const item of orderRows ?? []) {
      totalQuestionMap.set(
        item.session_id,
        (totalQuestionMap.get(item.session_id) ?? 0) + 1,
      );
    }

    // -------------------------------------------------------
    // 9. GET VIOLATION DETAILS
    // -------------------------------------------------------
    const { data: violations, error: violationError } =
      await supabaseAdmin
        .from("exam_violations")
        .select(`
          id,
          session_id,
          violation_type,
          occurrence_number,
          action_taken,
          occurred_at,
          details
        `)
        .in("session_id", sessionIds)
        .order("occurred_at", { ascending: false });

    if (violationError) {
      console.error("Violation lookup:", violationError);
    }

    const violationMap = new Map<string, Array<Record<string, unknown>>>();

    for (const violation of violations ?? []) {
      const list = violationMap.get(violation.session_id) ?? [];

      list.push({
        id: violation.id,
        type: violation.violation_type,
        occurrenceNumber: violation.occurrence_number,
        actionTaken: violation.action_taken,
        occurredAt: violation.occurred_at,
        details: violation.details,
      });

      violationMap.set(violation.session_id, list);
    }

    // -------------------------------------------------------
    // 10. BUILD PARTICIPANT MONITORING DATA
    // -------------------------------------------------------
    const now = Date.now();

    const participants = sessionRows.map((session) => {
      const student = studentMap.get(session.student_id);
      const profile = student
        ? profileMap.get(student.profile_id)
        : null;

      const classData = student
        ? classMap.get(student.class_id)
        : null;

      const heartbeat = heartbeatMap.get(session.id);

      const lastSeenAt =
        heartbeat?.last_seen_at ??
        session.last_heartbeat_at ??
        null;

      const connection = getConnectionState(
        lastSeenAt,
        now,
      );

      const answered = answerCountMap.get(session.id) ?? 0;
      const total = totalQuestionMap.get(session.id) ?? 0;

      const progress = total > 0
        ? Math.min(100, Math.round((answered / total) * 100))
        : 0;

      const remainingSeconds =
        session.status === "started"
          ? Math.max(
              0,
              Math.ceil(
                (
                  new Date(session.deadline_at).getTime() - now
                ) / 1000,
              ),
            )
          : 0;

      return {
        sessionId: session.id,
        student: {
          id: student?.id ?? null,
          studentNumber: student?.student_number ?? "-",
          username: profile?.username ?? "-",
          fullName: profile?.full_name ?? "Peserta tidak ditemukan",
          class: classData?.name ?? "-",
          gradeLevel: classData?.grade_level ?? "-",
          major: classData?.major ?? "-",
        },
        status: session.status,
        startedAt: session.started_at,
        deadlineAt: session.deadline_at,
        submittedAt: session.submitted_at,
        remainingSeconds,
        connection: {
          state: connection,
          lastSeenAt,
        },
        progress: {
          answered,
          total,
          percentage: progress,
        },
        violations: {
          count: session.violation_count,
          items: violationMap.get(session.id) ?? [],
          lockedAt: session.locked_at,
          lockReason: session.lock_reason,
        },
      };
    });

    // -------------------------------------------------------
    // 11. BUILD SUMMARY FOR CURRENT PAGE
    // -------------------------------------------------------
    const summary = {
      total: participants.length,
      started: participants.filter(
        (p) => p.status === "started",
      ).length,
      submitted: participants.filter(
        (p) => p.status === "submitted" ||
          p.status === "auto_submitted",
      ).length,
      locked: participants.filter(
        (p) => p.status === "locked",
      ).length,
      expired: participants.filter(
        (p) => p.status === "expired",
      ).length,
      online: participants.filter(
        (p) => p.connection.state === "online",
      ).length,
      offline: participants.filter(
        (p) => p.connection.state === "offline",
      ).length,
    };

    // -------------------------------------------------------
    // 12. RESPONSE
    // -------------------------------------------------------
    return jsonResponse(
      {
        success: true,
        data: {
          exam: {
            id: exam.id,
            title: exam.title,
            status: exam.status,
            startsAt: exam.starts_at,
            endsAt: exam.ends_at,
          },
          participants,
          pagination: {
            page,
            limit,
            total: count ?? 0,
            totalPages: Math.ceil((count ?? 0) / limit),
          },
          summary,
          refreshedAt: new Date().toISOString(),
        },
      },
      200,
      origin,
    );
  } catch (error) {
    console.error("Exam monitor error:", error);

    return jsonResponse(
      {
        success: false,
        message: "Terjadi kesalahan saat memuat monitoring ujian.",
      },
      500,
      origin,
    );
  }
});
