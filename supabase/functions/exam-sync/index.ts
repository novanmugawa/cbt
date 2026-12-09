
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

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");

  if (req.method === "OPTIONS") {
    return handleCors(req);
  }

  if (req.method !== "POST") {
    return jsonResponse(
      { success: false, message: "Metode tidak diizinkan." },
      405,
      origin,
    );
  }

  try {
    // 1. Verifikasi token login peserta
    const auth = await authenticateRequest(req);

    if (!auth?.user || !auth?.profile) {
      return jsonResponse(
        { success: false, message: "Sesi login tidak valid." },
        401,
        origin,
      );
    }

    if (auth.profile.role !== "student") {
      return jsonResponse(
        { success: false, message: "Akses khusus peserta ujian." },
        403,
        origin,
      );
    }

    // 2. Ambil data permintaan
    const body = await req.json().catch(() => null);

    if (!body || typeof body.sessionId !== "string") {
      return jsonResponse(
        { success: false, message: "ID sesi ujian tidak valid." },
        400,
        origin,
      );
    }

    const sessionId = body.sessionId.trim();

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
        .test(sessionId)
    ) {
      return jsonResponse(
        { success: false, message: "Format ID sesi tidak valid." },
        400,
        origin,
      );
    }

    // Metadata dibatasi agar tidak menerima data berlebihan.
    const metadata =
      body.metadata && typeof body.metadata === "object"
        ? body.metadata
        : {};

    const safeMetadata = {
      platform: String(metadata.platform ?? "unknown").slice(0, 50),
      browser: String(metadata.browser ?? "unknown").slice(0, 50),
      online: metadata.online !== false,
    };

    // 3. Cari identitas siswa berdasarkan profile login
    const { data: student, error: studentError } =
      await supabaseAdmin
        .from("students")
        .select("id, profile_id, is_active")
        .eq("profile_id", auth.user.id)
        .maybeSingle();

    if (studentError || !student || !student.is_active) {
      return jsonResponse(
        { success: false, message: "Data peserta tidak ditemukan atau tidak aktif." },
        403,
        origin,
      );
    }

    // 4. Ambil sesi ujian dan pastikan sesi milik peserta
    const { data: session, error: sessionError } =
      await supabaseAdmin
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
          locked_at,
          violation_count
        `)
        .eq("id", sessionId)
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

    // 5. Pastikan sesi masih dapat digunakan
    if (
      session.status === "submitted" ||
      session.status === "auto_submitted" ||
      session.status === "expired"
    ) {
      return jsonResponse(
        {
          success: false,
          code: "SESSION_FINISHED",
          message: "Ujian telah selesai atau dibatalkan.",
          status: session.status,
        },
        409,
        origin,
      );
    }

    if (session.status === "locked") {
      return jsonResponse(
        {
          success: false,
          code: "SESSION_LOCKED",
          message: "Sesi ujian terkunci. Hubungi proktor.",
          status: session.status,
        },
        423,
        origin,
      );
    }

    // 6. Periksa deadline menggunakan waktu server
    const now = new Date();
    const deadline = new Date(session.deadline_at);
    const remainingMs = deadline.getTime() - now.getTime();

    if (remainingMs <= 0) {
      const { error: expireError } = await supabaseAdmin
        .from("exam_sessions")
        .update({
          status: "expired",
          updated_at: now.toISOString(),
        })
        .eq("id", session.id)
        .eq("status", "in_progress");

      if (expireError) {
        console.error("Expire session error:", expireError);
      }

      return jsonResponse(
        {
          success: false,
          code: "TIME_EXPIRED",
          message: "Waktu ujian telah berakhir.",
          status: "expired",
          remainingSeconds: 0,
          shouldSubmit: true,
        },
        409,
        origin,
      );
    }

    // 7. Periksa status ujian
    const { data: exam, error: examError } =
      await supabaseAdmin
        .from("exams")
        .select("id, status, ends_at")
        .eq("id", session.exam_id)
        .maybeSingle();

    if (examError || !exam) {
      console.error("Exam lookup error:", examError);

      return jsonResponse(
        { success: false, message: "Data ujian tidak ditemukan." },
        404,
        origin,
      );
    }

    if (exam.status !== "published" && exam.status !== "ongoing") {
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

    // 8. Perbarui heartbeat sesi
    const nowIso = now.toISOString();

    const { error: sessionUpdateError } =
      await supabaseAdmin
        .from("exam_sessions")
        .update({
          last_heartbeat_at: nowIso,
          updated_at: nowIso,
        })
        .eq("id", session.id)
        .eq("student_id", student.id)
        .eq("status", "in_progress");

    if (sessionUpdateError) {
      console.error("Session heartbeat update error:", sessionUpdateError);

      return jsonResponse(
        { success: false, message: "Gagal memperbarui aktivitas ujian." },
        500,
        origin,
      );
    }

    // 9. Simpan status koneksi peserta
    const { error: heartbeatError } = await supabaseAdmin
      .from("session_heartbeats")
      .upsert(
        {
          session_id: session.id,
          last_seen_at: nowIso,
          connection_state: safeMetadata.online ? "online" : "offline",
          client_metadata: safeMetadata,
        },
        {
          onConflict: "session_id",
        },
      );

    if (heartbeatError) {
      console.error("Heartbeat table update error:", heartbeatError);

      return jsonResponse(
        { success: false, message: "Gagal menyimpan heartbeat peserta." },
        500,
        origin,
      );
    }

    // 10. Hitung sisa waktu berdasarkan deadline database
    const remainingSeconds = Math.max(
      0,
      Math.ceil(remainingMs / 1000),
    );

    return jsonResponse(
      {
        success: true,
        message: "Sinkronisasi berhasil.",
        data: {
          sessionId: session.id,
          status: session.status,
          serverTime: nowIso,
          deadlineAt: session.deadline_at,
          remainingSeconds,
          violationCount: session.violation_count,
          maxViolations: 3,
          shouldSubmit: false,
        },
      },
      200,
      origin,
    );
  } catch (error) {
    console.error("Exam sync error:", error);

    return jsonResponse(
      {
        success: false,
        message: "Terjadi kesalahan saat sinkronisasi ujian.",
      },
      500,
      origin,
    );
  }
});
