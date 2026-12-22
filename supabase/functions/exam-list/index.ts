/**
 * CBT ASTS - Exam List & Detail
 *
 * Mengambil daftar asesmen dan riwayat milik peserta yang sedang login.
 * Identitas peserta selalu ditentukan dari JWT, bukan dari body request.
 * Endpoint tidak pernah mengirim token_hash, kunci jawaban, atau data peserta lain.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { handleCors, withCors } from "../_shared/cors.ts";
import { errorResponse, successResponse } from "../_shared/response.ts";
import { authenticateRequest } from "../_shared/auth.ts";

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      .test(value);
}

function publicExam(exam: Record<string, unknown>, session?: Record<string, unknown>, result?: Record<string, unknown>) {
  const subject = exam.subjects as { name?: string } | null;
  return {
    id: exam.id,
    title: exam.title,
    instructions: exam.instructions ?? "",
    subject_id: exam.subject_id,
    subject_name: subject?.name ?? "-",
    duration_minutes: exam.duration_minutes,
    starts_at: exam.starts_at,
    ends_at: exam.ends_at,
    status: exam.status,
    shuffle_questions: exam.shuffle_questions,
    shuffle_options: exam.shuffle_options,
    max_violations: exam.max_violations,
    fullscreen_required: exam.fullscreen_required,
    heartbeat_seconds: exam.heartbeat_seconds,
    show_result_immediately: exam.show_result_immediately,
    require_token: Boolean(exam.token_hash),
    session_id: session?.id ?? null,
    session_status: session?.status ?? null,
    submitted_at: session?.submitted_at ?? null,
    result: result && exam.show_result_immediately === true ? {
      total_score: result.total_score,
      essay_graded: result.essay_graded,
      finalized_at: result.finalized_at
    } : null
  };
}

Deno.serve(async (req: Request) => {
  const corsResponse = handleCors(req);
  if (corsResponse) return corsResponse;

  const origin = req.headers.get("origin");
  if (req.method !== "POST") {
    return withCors(errorResponse("Metode request tidak diizinkan.", 405), origin);
  }

  try {
    const auth = await authenticateRequest(req);
    if (!auth.success || !auth.user) {
      return withCors(
        errorResponse(auth.error || "Sesi login tidak valid.", auth.status || 401),
        origin,
      );
    }

    if (auth.user.role !== "student" || !auth.user.isActive) {
      return withCors(errorResponse("Hanya peserta aktif yang dapat melihat daftar ujian.", 403), origin);
    }

    const body = await req.json().catch(() => ({}));
    if (body?.examId !== undefined && !isUuid(body.examId)) {
      return withCors(errorResponse("ID ujian tidak valid.", 400), origin);
    }

    if (body?.resultSessionId !== undefined && !isUuid(body.resultSessionId)) {
      return withCors(errorResponse("ID sesi hasil tidak valid.", 400), origin);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) {
      return withCors(errorResponse("Konfigurasi server belum lengkap.", 500), origin);
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: student, error: studentError } = await supabase
      .from("students")
      .select("id, profile_id, student_number, class_id, is_active, classes(name, major)")
      .eq("profile_id", auth.user.id)
      .maybeSingle();

    if (studentError || !student || !student.is_active) {
      console.error("Exam list student lookup:", studentError);
      return withCors(errorResponse("Data peserta tidak ditemukan atau tidak aktif.", 403), origin);
    }

    if (body?.resultSessionId) {
      const { data: activePeriod, error: activePeriodError } = await supabase
        .from("academic_years")
        .select("id")
        .eq("is_active", true)
        .maybeSingle();
      if (activePeriodError) {
        console.error("Active academic period lookup:", activePeriodError);
        return withCors(errorResponse("Gagal memeriksa semester aktif.", 500), origin);
      }
      if (!activePeriod) {
        return withCors(errorResponse("Belum ada semester aktif.", 403), origin);
      }

      const { data: resultSession, error: sessionError } = await supabase
        .from("exam_sessions")
        .select("id, exam_id, status, submitted_at")
        .eq("id", body.resultSessionId)
        .eq("student_id", student.id)
        .maybeSingle();

      if (sessionError || !resultSession ||
          !["submitted", "auto_submitted"].includes(String(resultSession.status))) {
        return withCors(errorResponse("Hasil ujian tidak ditemukan atau belum dapat dilihat.", 404), origin);
      }

      const { data: result, error: resultError } = await supabase
        .from("exam_results")
        .select("session_id, mcq_score, essay_score, total_score, max_score, essay_graded, finalized_at")
        .eq("session_id", resultSession.id)
        .maybeSingle();

      if (resultError || !result) {
        return withCors(errorResponse("Nilai ujian belum tersedia.", 404), origin);
      }

      const { data: exam, error: examError } = await supabase
        .from("exams")
        .select("id, academic_year_id, title, subject_id, show_result_immediately, subjects(name)")
        .eq("id", resultSession.exam_id)
        .maybeSingle();

      if (examError) {
        console.error("Result exam lookup:", examError);
        return withCors(errorResponse("Gagal memeriksa data hasil ujian.", 500), origin);
      }
      if (!exam || String(exam.academic_year_id) !== String(activePeriod.id)) {
        return withCors(errorResponse("Hasil ujian ini bukan bagian dari semester aktif.", 403), origin);
      }

      if (exam.show_result_immediately !== true) {
        return withCors(errorResponse("Hasil ujian belum dibuka oleh administrator.", 403), origin);
      }

      const subject = exam?.subjects as { name?: string } | null;
      return withCors(successResponse({
        result: {
          session_id: result.session_id,
          exam_id: exam?.id ?? resultSession.exam_id,
          exam_title: exam?.title ?? "Ujian",
          subject_name: subject?.name ?? "-",
          mcq_score: result.mcq_score,
          essay_score: result.essay_score,
          total_score: result.total_score,
          max_score: result.max_score,
          essay_graded: result.essay_graded,
          finalized_at: result.finalized_at,
          submitted_at: resultSession.submitted_at
        }
      }, "Detail hasil ujian berhasil diambil."), origin);
    }

    let assignmentQuery = supabase
      .from("exam_assignments")
      .select("exam_id, exams!inner(id, academic_year_id, title, instructions, subject_id, duration_minutes, starts_at, ends_at, status, shuffle_questions, shuffle_options, max_violations, token_hash, fullscreen_required, heartbeat_seconds, show_result_immediately, subjects(name))")
      .eq("student_id", student.id)
      .eq("is_eligible", true);

    if (body?.examId) {
      assignmentQuery = assignmentQuery.eq("exam_id", body.examId);
    }

    const { data: assignments, error: assignmentError } = await assignmentQuery
      .order("assigned_at", { ascending: false });

    if (assignmentError) {
      console.error("Exam list assignments:", assignmentError);
      return withCors(errorResponse("Gagal mengambil daftar ujian peserta.", 500), origin);
    }

    const { data: activePeriod, error: activePeriodError } = await supabase
      .from("academic_years")
      .select("id")
      .eq("is_active", true)
      .maybeSingle();
    if (activePeriodError) {
      console.error("Active academic period lookup:", activePeriodError);
      return withCors(errorResponse("Gagal memeriksa semester aktif.", 500), origin);
    }
    if (!activePeriod) {
      return withCors(successResponse({ exams: [], results: [], student: {
        id: student.id,
        student_number: student.student_number,
        full_name: auth.user.fullName,
        class_name: (student.classes as { name?: string } | null)?.name ?? "-",
        major: (student.classes as { major?: string } | null)?.major ?? "-",
      } }, "Belum ada semester aktif."), origin);
    }

    const exams = (assignments || [])
      .map((item: Record<string, unknown>) => item.exams as Record<string, unknown>)
      .filter((exam): exam is Record<string, unknown> =>
        Boolean(exam) && String(exam.academic_year_id) === String(activePeriod.id)
      );

    if (body?.examId && exams.length === 0) {
      return withCors(errorResponse("Ujian tidak ditemukan atau tidak ditugaskan kepada Anda.", 404), origin);
    }

    const examIds = exams.map((exam) => String(exam.id));
    let sessions: Record<string, unknown>[] = [];

    if (examIds.length) {
      const { data, error } = await supabase
        .from("exam_sessions")
        .select("id, exam_id, status, started_at, deadline_at, submitted_at, violation_count")
        .eq("student_id", student.id)
        .in("exam_id", examIds);

      if (error) {
        console.error("Exam list sessions:", error);
        return withCors(errorResponse("Gagal mengambil status sesi ujian.", 500), origin);
      }
      sessions = (data || []) as Record<string, unknown>[];
    }

    const sessionIds = sessions.map((session) => String(session.id));
    let resultRows: Record<string, unknown>[] = [];

    if (sessionIds.length) {
      const { data, error } = await supabase
        .from("exam_results")
        .select("session_id, mcq_score, essay_score, total_score, max_score, essay_graded, finalized_at")
        .in("session_id", sessionIds);

      if (error) {
        console.error("Exam list results:", error);
        return withCors(errorResponse("Gagal mengambil hasil ujian.", 500), origin);
      }
      resultRows = (data || []) as Record<string, unknown>[];
    }

    const sessionByExam = new Map(sessions.map((session) => [String(session.exam_id), session]));
    const resultBySession = new Map(resultRows.map((result) => [String(result.session_id), result]));

    const publicExams = exams.map((exam) => {
      const session = sessionByExam.get(String(exam.id));
      const result = session ? resultBySession.get(String(session.id)) : undefined;
      return publicExam(exam, session, result);
    });

    const results = sessions
      .filter((session) => ["submitted", "auto_submitted"].includes(String(session.status)))
      .map((session) => {
        const exam = exams.find((item) => String(item.id) === String(session.exam_id));
        const result = resultBySession.get(String(session.id));
        const subject = exam?.subjects as { name?: string } | null;
        return {
          session_id: session.id,
          exam_id: session.exam_id,
          exam_title: exam?.title ?? "Ujian",
          subject_name: subject?.name ?? "-",
          mcq_score: exam?.show_result_immediately === true ? (result?.mcq_score ?? null) : null,
          essay_score: exam?.show_result_immediately === true ? (result?.essay_score ?? null) : null,
          total_score: exam?.show_result_immediately === true ? (result?.total_score ?? null) : null,
          max_score: exam?.show_result_immediately === true ? (result?.max_score ?? null) : null,
          essay_graded: exam?.show_result_immediately === true ? (result?.essay_graded ?? false) : false,
          finalized_at: exam?.show_result_immediately === true ? (result?.finalized_at ?? null) : null,
          status: exam?.show_result_immediately !== true
            ? "hidden"
            : (result?.essay_graded ? "graded" : "submitted"),
          submitted_at: session.submitted_at ?? null,
        };
      })
      .sort((a, b) => String(b.submitted_at || "").localeCompare(String(a.submitted_at || "")));

    const classData = student.classes as { name?: string; major?: string } | null;
    const participant = {
      id: student.id,
      student_number: student.student_number,
      full_name: auth.user.fullName,
      class_name: classData?.name ?? "-",
      major: classData?.major ?? "-",
    };

    if (body?.examId) {
      return withCors(
        successResponse({ exam: publicExams[0], student: participant }, "Detail ujian berhasil diambil."),
        origin,
      );
    }

    return withCors(
      successResponse({ exams: publicExams, results, student: participant }, "Daftar ujian berhasil diambil."),
      origin,
    );
  } catch (error) {
    console.error("Exam list unexpected error:", error);
    return withCors(errorResponse("Terjadi kesalahan saat mengambil daftar ujian.", 500), origin);
  }
});
