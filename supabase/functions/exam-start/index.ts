/**
 * CBT ASTS - Exam Start
 * Memulai atau memulihkan sesi ujian peserta.
 *
 * Jawaban sementara tetap berada di IndexedDB.
 * Pembuatan sesi dan pengacakan urutan dilakukan secara atomik
 * oleh public.start_exam_session (migration rekonsiliasi).
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { handleCors, withCors } from "../_shared/cors.ts";
import { errorResponse, successResponse } from "../_shared/response.ts";
import { authenticateRequest } from "../_shared/auth.ts";

type ClientMetadata = {
  deviceType?: string;
  browser?: string;
  platform?: string;
  online?: boolean;
};

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}

function cleanText(value: unknown, maxLength: number, fallback: string) {
  return typeof value === "string" && value.trim()
    ? value.trim().slice(0, maxLength)
    : fallback;
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function safeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i++) {
    difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return difference === 0;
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
      return withCors(
        errorResponse("Hanya peserta aktif yang dapat memulai ujian.", 403),
        origin,
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || !isUuid(body.examId)) {
      return withCors(errorResponse("ID ujian tidak valid.", 400), origin);
    }

    const token = typeof body.token === "string" ? body.token.trim() : "";
    const rawMetadata = (body.clientMetadata || {}) as ClientMetadata;
    const clientMetadata = {
      deviceType: cleanText(rawMetadata.deviceType, 50, "unknown"),
      browser: cleanText(rawMetadata.browser, 100, "unknown"),
      platform: cleanText(rawMetadata.platform, 100, "unknown"),
      online: typeof rawMetadata.online === "boolean" ? rawMetadata.online : true,
    };

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) {
      return withCors(errorResponse("Konfigurasi server belum lengkap.", 500), origin);
    }

    // Service role hanya digunakan di lingkungan Edge Function, tidak pernah di browser.
    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Pastikan akun memiliki data siswa aktif.
    const { data: student, error: studentError } = await supabase
      .from("students")
      .select("id, profile_id, student_number, class_id, is_active")
      .eq("profile_id", auth.user.id)
      .maybeSingle();

    if (studentError) {
      console.error("Student lookup:", studentError);
      return withCors(errorResponse("Gagal memeriksa data peserta.", 500), origin);
    }
    if (!student || !student.is_active) {
      return withCors(
        errorResponse("Data peserta tidak ditemukan atau tidak aktif.", 403),
        origin,
      );
    }

    // Ambil konfigurasi ujian; kolom sensitif tidak dikirim ke browser.
    const { data: exam, error: examError } = await supabase
      .from("exams")
      .select(
        "id, academic_year_id, title, instructions, subject_id, duration_minutes, starts_at, ends_at, token_hash, status, max_violations, fullscreen_required, heartbeat_seconds, show_result_immediately",
      )
      .eq("id", body.examId)
      .maybeSingle();

    if (examError) {
      console.error("Exam lookup:", examError);
      return withCors(errorResponse("Gagal memeriksa data ujian.", 500), origin);
    }
    if (!exam) {
      return withCors(errorResponse("Ujian tidak ditemukan.", 404), origin);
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
    if (!activePeriod || String(exam.academic_year_id) !== String(activePeriod.id)) {
      return withCors(errorResponse("Ujian ini bukan bagian dari semester aktif.", 403), origin);
    }

    if (!["published", "active"].includes(String(exam.status))) {
      return withCors(
        errorResponse("Ujian belum dipublikasikan atau sudah ditutup.", 409),
        origin,
      );
    }

    const nowMs = Date.now();
    const startsAt = exam.starts_at ? Date.parse(exam.starts_at) : null;
    const endsAt = exam.ends_at ? Date.parse(exam.ends_at) : null;

    if (startsAt !== null && !Number.isFinite(startsAt)) {
      return withCors(errorResponse("Waktu mulai ujian tidak valid.", 500), origin);
    }
    if (endsAt !== null && !Number.isFinite(endsAt)) {
      return withCors(errorResponse("Waktu akhir ujian tidak valid.", 500), origin);
    }
    if (startsAt !== null && nowMs < startsAt) {
      return withCors(errorResponse("Ujian belum memasuki waktu mulai.", 409), origin);
    }

    // Token wajib saat membuat sesi baru. Peserta yang sudah memiliki
    // sesi started boleh memulihkannya tanpa memasukkan token ulang.
    // RPC start_exam_session tetap menjadi otoritas untuk resume sesi.
    const { data: resumableSession, error: resumableSessionError } = await supabase
      .from("exam_sessions")
      .select("id")
      .eq("exam_id", exam.id)
      .eq("student_id", student.id)
      .eq("status", "started")
      .limit(1)
      .maybeSingle();

    if (resumableSessionError) {
      console.error("Resumable session lookup:", resumableSessionError);
      return withCors(errorResponse("Gagal memeriksa sesi ujian sebelumnya.", 500), origin);
    }

    const hasResumableSession = Boolean(resumableSession?.id);

    // Token disimpan sebagai SHA-256 hex dan diverifikasi server.
    if (exam.token_hash && !hasResumableSession) {
      if (!token) {
        return withCors(errorResponse("Token ujian wajib diisi.", 400), origin);
      }
      const suppliedHash = await sha256Hex(token);
      if (!safeEqual(suppliedHash.toLowerCase(), String(exam.token_hash).toLowerCase())) {
        return withCors(errorResponse("Token ujian tidak sesuai.", 403), origin);
      }
    }

    // Periksa penugasan sebelum memanggil RPC. RPC juga wajib mengulang
    // pemeriksaan ini di dalam transaksi untuk mencegah race condition.
    const { data: assignment, error: assignmentError } = await supabase
      .from("exam_assignments")
      .select("id, is_eligible")
      .eq("exam_id", exam.id)
      .eq("student_id", student.id)
      .maybeSingle();

    if (assignmentError) {
      console.error("Assignment lookup:", assignmentError);
      return withCors(errorResponse("Gagal memeriksa penugasan ujian.", 500), origin);
    }
    if (!assignment || !assignment.is_eligible) {
      return withCors(
        errorResponse("Anda tidak terdaftar sebagai peserta ujian ini.", 403),
        origin,
      );
    }

    // Jangan membuat sesi langsung di Edge Function. RPC harus menangani
    // create/resume, deadline_at, randomisasi, dan heartbeat secara atomik.
    const { data: startResult, error: startError } = await supabase.rpc(
      "start_exam_session",
      {
        p_exam_id: exam.id,
        p_student_id: student.id,
        p_actor_profile_id: auth.user.id,
        p_client_metadata: clientMetadata,
      },
    );

    if (startError) {
      console.error("start_exam_session RPC:", startError);
      return withCors(
        errorResponse("Layanan memulai ujian belum siap. Hubungi administrator.", 503),
        origin,
      );
    }

    const rpcResult = Array.isArray(startResult) ? startResult[0] : startResult;
    if (!rpcResult || rpcResult.success !== true || !isUuid(rpcResult.session_id)) {
      console.error("start_exam_session rejected:", rpcResult);
      const message = typeof rpcResult?.message === "string"
        ? rpcResult.message
        : "Sesi ujian tidak dapat dimulai.";
      return withCors(errorResponse(message, 409), origin);
    }

    const sessionId = rpcResult.session_id as string;

    // Pastikan RPC mengembalikan sesi dengan status ENUM database aktual.
    const { data: activeSession, error: activeSessionError } = await supabase
      .from("exam_sessions")
      .select(
        "id, exam_id, student_id, status, started_at, deadline_at, submitted_at, violation_count, locked_at, lock_reason",
      )
      .eq("id", sessionId)
      .eq("exam_id", exam.id)
      .eq("student_id", student.id)
      .maybeSingle();

    if (activeSessionError) {
      console.error("Active session lookup:", activeSessionError);
      return withCors(errorResponse("Gagal memuat sesi ujian.", 500), origin);
    }
    if (!activeSession || activeSession.status !== "started" || !activeSession.deadline_at) {
      return withCors(
        errorResponse("Sesi ujian tidak aktif atau batas waktunya belum ditetapkan.", 409),
        origin,
      );
    }

    const deadlineMs = Date.parse(activeSession.deadline_at);
    if (!Number.isFinite(deadlineMs)) {
      return withCors(errorResponse("Batas waktu sesi tidak valid.", 500), origin);
    }

    // Sesi started tetap dapat dipulihkan setelah deadline agar browser
    // dapat membaca jawaban IndexedDB. Timer halaman akan langsung
    // mengirim jawaban tersebut sebagai auto-submit; RPC tetap menolak
    // sesi terminal dan menentukan status berdasarkan deadline server.

    // Heartbeat awal. Jawaban peserta tidak pernah ditulis di sini.
    const heartbeatAt = new Date().toISOString();
    const { error: heartbeatError } = await supabase
      .from("session_heartbeats")
      .upsert({
        session_id: sessionId,
        last_seen_at: heartbeatAt,
        connection_state: clientMetadata.online ? "online" : "offline",
        client_metadata: clientMetadata,
      }, { onConflict: "session_id" });

    if (heartbeatError) {
      console.error("Heartbeat upsert:", heartbeatError);
      return withCors(errorResponse("Gagal memperbarui status koneksi.", 500), origin);
    }

    // View ini hanya boleh memuat kolom aman; jangan pernah menambahkan
    // is_correct, explanation, atau essay_rubric ke proyeksi peserta.
    const { data: questionRows, error: questionsError } = await supabase
      .from("v_exam_participant_questions")
      .select(
        "question_position, question_id, question_type, question_text, question_media, points, option_id, option_position, option_label, option_text, option_media",
      )
      .eq("session_id", sessionId)
      .order("question_position", { ascending: true })
      .order("option_position", { ascending: true });

    if (questionsError) {
      console.error("Participant questions:", questionsError);
      return withCors(
        errorResponse("Layanan pengambilan soal belum siap. Hubungi administrator.", 503),
        origin,
      );
    }
    if (!questionRows?.length) {
      return withCors(errorResponse("Daftar soal ujian belum tersedia.", 409), origin);
    }

    const questionMap = new Map<string, {
      id: string;
      question_type: string;
      question_text: string;
      question_media: unknown;
      points: number;
      options: Array<{
        id: string;
        option_label: string;
        option_text: string;
        option_media: unknown;
      }>;
    }>();

    for (const row of questionRows) {
      let question = questionMap.get(row.question_id);
      if (!question) {
        question = {
          id: row.question_id,
          question_type: row.question_type,
          question_text: row.question_text,
          question_media: row.question_media,
          points: Number(row.points || 0),
          options: [],
        };
        questionMap.set(row.question_id, question);
      }
      if (row.option_id) {
        question.options.push({
          id: row.option_id,
          option_label: row.option_label || "",
          option_text: row.option_text || "",
          option_media: row.option_media || null,
        });
      }
    }

    const questions = Array.from(questionMap.values());
    const resumed = rpcResult.resumed === true || rpcResult.already_started === true;

    return withCors(
      successResponse({
        session: {
          id: activeSession.id,
          exam_id: activeSession.exam_id,
          status: activeSession.status,
          started_at: activeSession.started_at,
          deadline_at: activeSession.deadline_at,
          submitted_at: activeSession.submitted_at,
          violation_count: activeSession.violation_count,
          locked_at: activeSession.locked_at,
          lock_reason: activeSession.lock_reason,
          max_violations: exam.max_violations,
        },
        exam: {
          id: exam.id,
          title: exam.title,
          instructions: exam.instructions,
          subject_id: exam.subject_id,
          duration_minutes: exam.duration_minutes,
          starts_at: exam.starts_at,
          ends_at: exam.ends_at,
          max_violations: exam.max_violations,
          fullscreen_required: exam.fullscreen_required,
          heartbeat_seconds: exam.heartbeat_seconds,
          show_result_immediately: exam.show_result_immediately,
        },
        student: {
          id: student.id,
          student_number: student.student_number,
          full_name: auth.user.fullName,
        },
        questions,
        resumed,
        server_time: new Date().toISOString(),
      }, resumed ? "Sesi ujian berhasil dipulihkan." : "Ujian berhasil dimulai."),
      origin,
    );
  } catch (error) {
    console.error("Exam start error:", error);
    return withCors(
      errorResponse("Terjadi kesalahan saat memulai ujian.", 500),
      origin,
    );
  }
});
