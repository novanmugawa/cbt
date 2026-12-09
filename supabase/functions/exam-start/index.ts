/**
 * CBT ASTS - Exam Start
 * Memulai atau memulihkan sesi ujian peserta.
 *
 * Jawaban sementara tidak pernah dikirim atau disimpan oleh endpoint ini.
 * Jawaban disimpan di IndexedDB dan dikirim hanya saat submit final.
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
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      .test(value);
}

function cleanText(value: unknown, maxLength: number, fallback: string) {
  return typeof value === "string" && value.trim()
    ? value.trim().slice(0, maxLength)
    : fallback;
}

async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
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
    return withCors(
      errorResponse("Metode request tidak diizinkan.", 405),
      origin,
    );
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
      return withCors(
        errorResponse("ID ujian tidak valid.", 400),
        origin,
      );
    }

    const token = typeof body.token === "string" ? body.token.trim() : "";
    const rawMetadata = (body.clientMetadata || {}) as ClientMetadata;
    const clientMetadata = {
      deviceType: cleanText(rawMetadata.deviceType, 50, "unknown"),
      browser: cleanText(rawMetadata.browser, 100, "unknown"),
      platform: cleanText(rawMetadata.platform, 100, "unknown"),
      online: typeof rawMetadata.online === "boolean"
        ? rawMetadata.online
        : true,
    };

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceRoleKey) {
      return withCors(
        errorResponse("Konfigurasi server belum lengkap.", 500),
        origin,
      );
    }

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    // 1. Pastikan akun peserta terhubung dengan data siswa aktif.
    const { data: student, error: studentError } = await supabase
      .from("students")
      .select("id, profile_id, student_number, class_id, is_active")
      .eq("profile_id", auth.user.id)
      .maybeSingle();

    if (studentError || !student || !student.is_active) {
      console.error("Student lookup:", studentError);
      return withCors(
        errorResponse("Data peserta tidak ditemukan atau tidak aktif.", 403),
        origin,
      );
    }

    // 2. Ambil pengaturan ujian. Jangan pernah mengirim token_hash
    // atau kunci jawaban ke browser.
    const { data: exam, error: examError } = await supabase
      .from("exams")
      .select(
        "id, title, instructions, subject_id, duration_minutes, starts_at, ends_at, token_hash, status, shuffle_questions, shuffle_options, max_mcq_questions, max_essay_questions, max_violations, violation_policy",
      )
      .eq("id", body.examId)
      .maybeSingle();

    if (examError || !exam) {
      console.error("Exam lookup:", examError);
      return withCors(
        errorResponse("Ujian tidak ditemukan.", 404),
        origin,
      );
    }

    if (!["published", "ongoing"].includes(String(exam.status))) {
      return withCors(
        errorResponse("Ujian belum dipublikasikan atau sudah ditutup.", 409),
        origin,
      );
    }

    const now = new Date();
    const startsAt = new Date(exam.starts_at).getTime();
    const endsAt = new Date(exam.ends_at).getTime();

    if (!Number.isFinite(startsAt) || !Number.isFinite(endsAt)) {
      return withCors(
        errorResponse("Jadwal ujian belum dikonfigurasi dengan benar.", 500),
        origin,
      );
    }

    if (now.getTime() < startsAt) {
      return withCors(
        errorResponse("Ujian belum memasuki waktu mulai.", 409),
        origin,
      );
    }

    // Token disimpan sebagai SHA-256 hex pada exams.token_hash.
    if (exam.token_hash) {
      if (!token) {
        return withCors(
          errorResponse("Token ujian wajib diisi.", 400),
          origin,
        );
      }

      const suppliedHash = await sha256Hex(token);
      if (!safeEqual(suppliedHash.toLowerCase(), String(exam.token_hash).toLowerCase())) {
        return withCors(
          errorResponse("Token ujian tidak sesuai.", 403),
          origin,
        );
      }
    }

    // 3. Pastikan peserta ditugaskan dan masih eligible.
    const { data: assignment, error: assignmentError } = await supabase
      .from("exam_assignments")
      .select("id, is_eligible")
      .eq("exam_id", exam.id)
      .eq("student_id", student.id)
      .maybeSingle();

    if (assignmentError || !assignment || !assignment.is_eligible) {
      return withCors(
        errorResponse("Anda tidak terdaftar sebagai peserta ujian ini.", 403),
        origin,
      );
    }

    // 4. Ambil sesi yang sudah ada. Satu peserta hanya memiliki
    // satu sesi untuk satu ujian (UNIQUE exam_id, student_id).
    let { data: session, error: sessionError } = await supabase
      .from("exam_sessions")
      .select("id, exam_id, student_id, status, started_at, deadline_at, submitted_at, violation_count, locked_at, lock_reason")
      .eq("exam_id", exam.id)
      .eq("student_id", student.id)
      .maybeSingle();

    if (sessionError) {
      console.error("Session lookup:", sessionError);
      return withCors(
        errorResponse("Gagal memeriksa sesi ujian.", 500),
        origin,
      );
    }

    // Peserta yang belum memulai tidak boleh masuk setelah jadwal ujian berakhir.
    // Sesi in_progress tetap boleh dipulihkan agar jawaban IndexedDB dapat
    // dikirim sebagai auto-submit; deadline sesi tetap ditegakkan oleh server.
    if (
      now.getTime() >= endsAt &&
      (!session || session.status !== "in_progress")
    ) {
      return withCors(
        errorResponse("Waktu pelaksanaan ujian telah berakhir.", 409),
        origin,
      );
    }

    // 5. Buat sesi awal jika peserta belum pernah memulai ujian.
    if (!session) {
      const { error: createSessionError } = await supabase
        .from("exam_sessions")
        .insert({
          exam_id: exam.id,
          student_id: student.id,
          status: "not_started",
          client_metadata: clientMetadata,
        });

      if (createSessionError && createSessionError.code !== "23505") {
        console.error("Create session:", createSessionError);
        return withCors(
          errorResponse("Gagal membuat sesi ujian.", 500),
          origin,
        );
      }

      const { data: createdSession, error: reloadSessionError } = await supabase
        .from("exam_sessions")
        .select("id, exam_id, student_id, status, started_at, deadline_at, submitted_at, violation_count, locked_at, lock_reason")
        .eq("exam_id", exam.id)
        .eq("student_id", student.id)
        .single();

      if (reloadSessionError || !createdSession) {
        console.error("Reload session:", reloadSessionError);
        return withCors(
          errorResponse("Sesi ujian gagal disiapkan.", 500),
          origin,
        );
      }
      session = createdSession;
    }

    if (session.status === "submitted" || session.status === "auto_submitted") {
      return withCors(
        errorResponse("Ujian ini sudah pernah dikumpulkan.", 409),
        origin,
      );
    }

    if (session.status === "expired") {
      return withCors(
        errorResponse("Sesi ujian telah kedaluwarsa dan tidak dapat dimulai ulang.", 409),
        origin,
      );
    }

    if (session.status === "locked" || session.locked_at) {
      return withCors(
        errorResponse("Sesi ujian terkunci. Silakan hubungi proktor.", 403),
        origin,
      );
    }

    // 6. Mulai sesi secara atomik atau pulihkan sesi yang sedang berjalan.
    let resumed = false;

    if (session.status === "not_started") {
      const { data: startResult, error: startError } = await supabase.rpc(
        "start_exam_session",
        { p_session_id: session.id },
      );

      if (startError || !startResult?.success) {
        console.error("Start session RPC:", startError || startResult);
        return withCors(
          errorResponse(
            startError?.message || "Sesi ujian tidak dapat dimulai.",
            409,
          ),
          origin,
        );
      }

      resumed = Boolean(startResult.already_started);
    } else if (session.status === "in_progress") {
      const { data: resumeResult, error: resumeError } = await supabase.rpc(
        "resume_exam_session",
        { p_session_id: session.id },
      );

      if (resumeError || !resumeResult?.success) {
        console.error("Resume session RPC:", resumeError || resumeResult);
        return withCors(
          errorResponse(
            resumeResult?.message || "Sesi ujian tidak dapat dipulihkan.",
            409,
          ),
          origin,
        );
      }

      resumed = true;
    } else {
      return withCors(
        errorResponse("Status sesi ujian tidak dapat diproses.", 409),
        origin,
      );
    }

    // 7. Baca kembali sesi setelah fungsi database menetapkan deadline.
    const { data: activeSession, error: activeSessionError } = await supabase
      .from("exam_sessions")
      .select("id, exam_id, student_id, status, started_at, deadline_at, submitted_at, violation_count, locked_at, lock_reason")
      .eq("id", session.id)
      .single();

    if (activeSessionError || !activeSession || activeSession.status !== "in_progress") {
      console.error("Active session lookup:", activeSessionError);
      return withCors(
        errorResponse("Sesi ujian belum berstatus aktif.", 409),
        origin,
      );
    }

    // 8. Perbarui metadata perangkat dan heartbeat.
    const heartbeatAt = new Date().toISOString();
    const { error: metadataError } = await supabase
      .from("exam_sessions")
      .update({
        client_metadata: clientMetadata,
        last_heartbeat_at: heartbeatAt,
      })
      .eq("id", activeSession.id)
      .eq("status", "in_progress");

    if (metadataError) {
      console.error("Session metadata update:", metadataError);
      return withCors(
        errorResponse("Gagal memperbarui metadata sesi.", 500),
        origin,
      );
    }

    const { error: heartbeatError } = await supabase
      .from("session_heartbeats")
      .upsert({
        session_id: activeSession.id,
        last_seen_at: heartbeatAt,
        connection_state: clientMetadata.online ? "online" : "offline",
        client_metadata: clientMetadata,
      }, { onConflict: "session_id" });

    if (heartbeatError) {
      console.error("Heartbeat upsert:", heartbeatError);
      return withCors(
        errorResponse("Gagal memperbarui status koneksi.", 500),
        origin,
      );
    }

    // 9. Ambil soal berdasarkan urutan khusus sesi. View ini tidak
    // menyertakan is_correct sehingga kunci tidak bocor ke peserta.
    const { data: questionRows, error: questionsError } = await supabase
      .from("v_exam_participant_questions")
      .select("question_position, question_id, question_type, question_text, question_media, points, option_id, option_position, option_label, option_text, option_media")
      .eq("session_id", activeSession.id)
      .order("question_position", { ascending: true })
      .order("option_position", { ascending: true });

    if (questionsError || !questionRows?.length) {
      console.error("Participant questions:", questionsError);
      return withCors(
        errorResponse("Daftar soal ujian tidak tersedia.", 500),
        origin,
      );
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
