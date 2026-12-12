/**
 * CBT ASTS - Exam Sync
 * Heartbeat dan sinkronisasi waktu peserta.
 *
 * Endpoint ini TIDAK menerima atau menyimpan jawaban.
 * Jawaban sementara tetap berada di IndexedDB sampai submit final.
 */

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { authenticateRequest } from "../_shared/auth.ts";
import { getCorsHeaders, handleCors } from "../_shared/cors.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

function jsonResponse(
  data: Record<string, unknown>,
  status: number,
  origin: string | null,
) {
  const headers = new Headers(getCorsHeaders(origin));
  headers.set("Content-Type", "application/json");
  headers.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(data), { status, headers });
}

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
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
    const auth = await authenticateRequest(req);
    if (!auth.success || !auth.user) {
      return jsonResponse(
        { success: false, message: auth.error || "Sesi login tidak valid." },
        auth.status || 401,
        origin,
      );
    }
    if (auth.user.role !== "student" || !auth.user.isActive) {
      return jsonResponse(
        { success: false, message: "Akses khusus peserta aktif." },
        403,
        origin,
      );
    }

    const body = await req.json().catch(() => null);
    if (!body || !isUuid(body.sessionId)) {
      return jsonResponse(
        { success: false, message: "ID sesi ujian tidak valid." },
        400,
        origin,
      );
    }

    const metadata = body.metadata && typeof body.metadata === "object" &&
        !Array.isArray(body.metadata)
      ? body.metadata as Record<string, unknown>
      : {};

    const safeMetadata = {
      platform: typeof metadata.platform === "string"
        ? metadata.platform.slice(0, 50)
        : "unknown",
      browser: typeof metadata.browser === "string"
        ? metadata.browser.slice(0, 50)
        : "unknown",
      online: metadata.online !== false,
    };

    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      console.error("Missing Supabase server environment variables.");
      return jsonResponse(
        { success: false, message: "Konfigurasi server belum lengkap." },
        500,
        origin,
      );
    }

    const supabaseAdmin = createClient(
      SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY,
      { auth: { autoRefreshToken: false, persistSession: false } },
    );

    // Identitas peserta berasal dari JWT terverifikasi, bukan dari body.
    const { data: student, error: studentError } = await supabaseAdmin
      .from("students")
      .select("id, is_active")
      .eq("profile_id", auth.user.id)
      .maybeSingle();

    if (studentError) {
      console.error("Student lookup error:", studentError);
      return jsonResponse(
        { success: false, message: "Gagal memeriksa data peserta." },
        500,
        origin,
      );
    }
    if (!student || !student.is_active) {
      return jsonResponse(
        { success: false, message: "Data peserta tidak ditemukan atau tidak aktif." },
        403,
        origin,
      );
    }

    const { data: session, error: sessionError } = await supabaseAdmin
      .from("exam_sessions")
      .select(
        "id, exam_id, student_id, status, started_at, deadline_at, submitted_at, last_heartbeat_at, locked_at, violation_count",
      )
      .eq("id", body.sessionId)
      .eq("student_id", student.id)
      .maybeSingle();

    if (sessionError) {
      console.error("Session lookup error:", sessionError);
      return jsonResponse(
        { success: false, message: "Gagal memeriksa sesi ujian." },
        500,
        origin,
      );
    }
    if (!session) {
      return jsonResponse(
        { success: false, message: "Sesi ujian tidak ditemukan." },
        404,
        origin,
      );
    }

    // Status database aktual: started, submitted, auto_submitted,
    // locked, expired, cancelled. Tidak ada in_progress.
    if (session.status !== "started") {
      const finished = ["submitted", "auto_submitted", "expired", "cancelled"]
        .includes(session.status);
      return jsonResponse(
        {
          success: false,
          code: finished ? "SESSION_FINISHED" : "SESSION_NOT_ACTIVE",
          message: finished
            ? "Ujian telah selesai atau dibatalkan."
            : "Sesi terkunci. Hubungi proktor.",
          status: session.status,
        },
        finished ? 409 : 423,
        origin,
      );
    }

    // Ambil data ujian lebih awal. max_violations digunakan baik pada
    // respons deadline maupun respons heartbeat normal.
    const { data: exam, error: examError } = await supabaseAdmin
      .from("exams")
      .select("id, status, ends_at, max_violations")
      .eq("id", session.exam_id)
      .maybeSingle();

    if (examError) {
      console.error("Exam lookup error:", examError);
      return jsonResponse(
        { success: false, message: "Gagal memeriksa data ujian." },
        500,
        origin,
      );
    }
    if (!exam) {
      return jsonResponse(
        { success: false, message: "Data ujian tidak ditemukan." },
        404,
        origin,
      );
    }
    if (!["published", "active"].includes(exam.status)) {
      return jsonResponse(
        {
          success: false,
          code: "EXAM_NOT_ACTIVE",
          message: "Ujian sedang tidak aktif.",
        },
        409,
        origin,
      );
    }

    const now = new Date();
    const nowIso = now.toISOString();

    if (!session.deadline_at) {
      return jsonResponse(
        {
          success: false,
          code: "INVALID_DEADLINE",
          message: "Deadline sesi belum ditetapkan.",
        },
        409,
        origin,
      );
    }

    const deadlineMs = Date.parse(session.deadline_at);
    if (!Number.isFinite(deadlineMs)) {
      return jsonResponse(
        {
          success: false,
          code: "INVALID_DEADLINE",
          message: "Deadline sesi tidak valid.",
        },
        409,
        origin,
      );
    }

    const remainingMs = deadlineMs - now.getTime();

    // Jangan memperbarui heartbeat untuk sesi yang sudah mencapai deadline.
    // Klien harus mengirim jawaban lokal melalui exam-submit.
    if (remainingMs <= 0) {
      return jsonResponse(
        {
          success: true,
          message: "Waktu ujian telah berakhir. Kirim jawaban dari IndexedDB.",
          data: {
            sessionId: session.id,
            status: session.status,
            serverTime: nowIso,
            deadlineAt: session.deadline_at,
            remainingSeconds: 0,
            violationCount: session.violation_count,
            maxViolations: exam.max_violations,
            shouldSubmit: true,
          },
        },
        200,
        origin,
      );
    }

    // Perbarui heartbeat sesi dengan kondisi status agar tidak menghidupkan
    // kembali sesi yang berubah status di antara SELECT dan UPDATE.
    const { data: updatedSession, error: sessionUpdateError } =
      await supabaseAdmin
        .from("exam_sessions")
        .update({ last_heartbeat_at: nowIso })
        .eq("id", session.id)
        .eq("student_id", student.id)
        .eq("status", "started")
        .select("id")
        .maybeSingle();

    if (sessionUpdateError) {
      console.error("Session heartbeat update error:", sessionUpdateError);
      return jsonResponse(
        { success: false, message: "Gagal memperbarui aktivitas ujian." },
        500,
        origin,
      );
    }
    if (!updatedSession) {
      return jsonResponse(
        {
          success: false,
          code: "SESSION_STATE_CHANGED",
          message: "Status sesi berubah. Heartbeat tidak diterapkan.",
        },
        409,
        origin,
      );
    }

    const { error: heartbeatError } = await supabaseAdmin
      .from("session_heartbeats")
      .upsert(
        {
          session_id: session.id,
          last_seen_at: nowIso,
          connection_state: safeMetadata.online ? "online" : "offline",
          client_metadata: safeMetadata,
        },
        { onConflict: "session_id" },
      );

    if (heartbeatError) {
      console.error("Heartbeat table update error:", heartbeatError);
      return jsonResponse(
        { success: false, message: "Gagal menyimpan heartbeat peserta." },
        500,
        origin,
      );
    }

    return jsonResponse(
      {
        success: true,
        message: "Sinkronisasi berhasil.",
        data: {
          sessionId: session.id,
          status: "started",
          serverTime: nowIso,
          deadlineAt: session.deadline_at,
          remainingSeconds: Math.max(0, Math.ceil(remainingMs / 1000)),
          violationCount: session.violation_count,
          maxViolations: exam.max_violations,
          shouldSubmit: false,
        },
      },
      200,
      origin,
    );
  } catch (error) {
    console.error("Exam sync error:", error);
    return jsonResponse(
      { success: false, message: "Terjadi kesalahan saat sinkronisasi ujian." },
      500,
      origin,
    );
  }
});
