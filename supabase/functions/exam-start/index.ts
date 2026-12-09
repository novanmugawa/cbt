
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  handleCors,
  withCors,
} from "../_shared/cors.ts";
import {
  errorResponse,
  successResponse,
} from "../_shared/response.ts";
import {
  authenticateRequest,
} from "../_shared/auth.ts";

type ViolationInput = {
  type: string;
  details?: string;
};

const ALLOWED_VIOLATIONS = [
  "tab_switch",
  "window_blur",
  "fullscreen_exit",
  "visibility_hidden",
  "copy_attempt",
  "context_menu",
  "multiple_screen",
];

const MAX_VIOLATIONS_PER_REQUEST = 5;

Deno.serve(async (req: Request) => {
  const corsResponse = handleCors(req);
  if (corsResponse) return corsResponse;

  const origin = req.headers.get("origin");

  try {
    if (req.method !== "POST") {
      return withCors(
        errorResponse("Metode request tidak diizinkan.", 405),
        origin,
      );
    }

    const auth = await authenticateRequest(req);

    if (!auth || !auth.profile) {
      return withCors(
        errorResponse("Sesi login tidak valid.", 401),
        origin,
      );
    }

    if (
      auth.profile.role !== "student" ||
      !auth.profile.is_active
    ) {
      return withCors(
        errorResponse("Akses hanya untuk peserta ujian aktif.", 403),
        origin,
      );
    }

    const body = await req.json();

    const sessionId = body.sessionId;

    if (
      typeof sessionId !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(sessionId)
    ) {
      return withCors(
        errorResponse("ID sesi ujian tidak valid.", 400),
        origin,
      );
    }

    const violations: ViolationInput[] = Array.isArray(body.violations)
      ? body.violations.slice(0, MAX_VIOLATIONS_PER_REQUEST)
      : [];

    const connectionState =
      body.connectionState === "offline"
        ? "offline"
        : "online";

    const clientMetadata = {
      deviceType:
        typeof body.deviceType === "string"
          ? body.deviceType.slice(0, 50)
          : "unknown",
      browser:
        typeof body.browser === "string"
          ? body.browser.slice(0, 100)
          : "unknown",
      platform:
        typeof body.platform === "string"
          ? body.platform.slice(0, 100)
          : "unknown",
      fullscreen:
        typeof body.fullscreen === "boolean"
          ? body.fullscreen
          : null,
      visibilityState:
        typeof body.visibilityState === "string"
          ? body.visibilityState.slice(0, 30)
          : "unknown",
    };

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceRoleKey) {
      return withCors(
        errorResponse("Konfigurasi server belum lengkap.", 500),
        origin,
      );
    }

    const supabase = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      },
    );

    // Ambil identitas peserta.
    const { data: student, error: studentError } = await supabase
      .from("students")
      .select("id, profile_id, is_active")
      .eq("profile_id", auth.profile.id)
      .maybeSingle();

    if (studentError || !student || !student.is_active) {
      return withCors(
        errorResponse("Data peserta tidak ditemukan.", 403),
        origin,
      );
    }

    // Pastikan sesi milik peserta yang sedang login.
    const { data: session, error: sessionError } = await supabase
      .from("exam_sessions")
      .select(`
        id,
        exam_id,
        student_id,
        status,
        deadline_at,
        violation_count,
        locked_at,
        lock_reason
      `)
      .eq("id", sessionId)
      .eq("student_id", student.id)
      .maybeSingle();

    if (sessionError || !session) {
      return withCors(
        errorResponse("Sesi ujian tidak ditemukan.", 404),
        origin,
      );
    }

    const now = new Date();

    // Jangan menerima sinkronisasi untuk sesi yang sudah selesai.
    if (
      ["submitted", "auto_submitted", "expired"].includes(session.status)
    ) {
      return withCors(
        errorResponse("Ujian sudah selesai.", 409),
        origin,
      );
    }

    if (session.status === "locked" || session.locked_at) {
      return withCors(
        errorResponse(
          "Sesi ujian Anda terkunci. Hubungi proktor.",
          403,
        ),
        origin,
      );
    }

    if (
      session.deadline_at &&
      new Date(session.deadline_at).getTime() <= now.getTime()
    ) {
      const { error: expireError } = await supabase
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

      return withCors(
        errorResponse(
          "Waktu ujian telah habis. Silakan hubungi proktor.",
          409,
        ),
        origin,
      );
    }

    // Ambil batas pelanggaran dari pengaturan ujian.
    const { data: exam, error: examError } = await supabase
      .from("exams")
      .select("max_violations, violation_policy")
      .eq("id", session.exam_id)
      .single();

    if (examError || !exam) {
      return withCors(
        errorResponse("Pengaturan ujian tidak ditemukan.", 500),
        origin,
      );
    }

    const maxViolations = Math.max(
      0,
      Number(exam.max_violations ?? 3),
    );

    let violationCount = Number(session.violation_count || 0);
    const insertedViolations: {
      violation_type: string;
      occurrence_number: number;
      action_taken: string;
    }[] = [];

    // Validasi dan catat setiap pelanggaran.
    for (const violation of violations) {
      if (
        !violation ||
        !ALLOWED_VIOLATIONS.includes(violation.type)
      ) {
        continue;
      }

      violationCount++;

      const shouldLock = violationCount > maxViolations;

      insertedViolations.push({
        violation_type: violation.type,
        occurrence_number: violationCount,
        action_taken: shouldLock ? "locked" : "warning",
      });

      const details =
        typeof violation.details === "string"
          ? violation.details.slice(0, 500)
          : null;

      const { error: violationError } = await supabase
        .from("exam_violations")
        .insert({
          session_id: session.id,
          violation_type: violation.type,
          details: details
            ? { message: details }
            : {},
          occurrence_number: violationCount,
          action_taken: shouldLock ? "locked" : "warning",
          occurred_at: now.toISOString(),
          recorded_by: auth.profile.id,
        });

      if (violationError) {
        console.error("Insert violation error:", violationError);

        return withCors(
          errorResponse("Gagal mencatat pelanggaran ujian.", 500),
          origin,
        );
      }
    }

    // Periksa apakah peserta harus dikunci.
    const shouldLock = violationCount > maxViolations;

    if (shouldLock) {
      const { error: lockError } = await supabase
        .from("exam_sessions")
        .update({
          status: "locked",
          violation_count: violationCount,
          locked_at: now.toISOString(),
          lock_reason: "Melebihi batas pelanggaran ujian.",
          last_heartbeat_at: now.toISOString(),
          updated_at: now.toISOString(),
        })
        .eq("id", session.id)
        .eq("status", "in_progress");

      if (lockError) {
        console.error("Lock session error:", lockError);

        return withCors(
          errorResponse("Gagal mengunci sesi ujian.", 500),
          origin,
        );
      }

      return withCors(
        successResponse({
          sessionId: session.id,
          status: "locked",
          violationCount,
          maxViolations,
          locked: true,
          message:
            "Sesi ujian dikunci karena melewati batas pelanggaran.",
        }),
        origin,
      );
    }

    // Simpan jumlah pelanggaran dan heartbeat terbaru.
    const { error: updateSessionError } = await supabase
      .from("exam_sessions")
      .update({
        violation_count: violationCount,
        last_heartbeat_at: now.toISOString(),
        updated_at: now.toISOString(),
      })
      .eq("id", session.id)
      .eq("status", "in_progress");

    if (updateSessionError) {
      console.error("Update session error:", updateSessionError);

      return withCors(
        errorResponse("Gagal memperbarui sesi ujian.", 500),
        origin,
      );
    }

    // Perbarui catatan heartbeat peserta.
    const { error: heartbeatError } = await supabase
      .from("session_heartbeats")
      .upsert({
        session_id: session.id,
        last_seen_at: now.toISOString(),
        connection_state: connectionState,
        client_metadata: clientMetadata,
      }, {
        onConflict: "session_id",
      });

    if (heartbeatError) {
      console.error("Heartbeat error:", heartbeatError);

      return withCors(
        errorResponse("Gagal memperbarui status koneksi.", 500),
        origin,
      );
    }

    return withCors(
      successResponse({
        sessionId: session.id,
        status: "in_progress",
        serverTime: now.toISOString(),
        deadlineAt: session.deadline_at,
        violationCount,
        maxViolations,
        remainingViolations: Math.max(
          0,
          maxViolations - violationCount,
        ),
        locked: false,
        connectionState: "online",
        message: "Sinkronisasi berhasil.",
      }),
      origin,
    );
  } catch (error) {
    console.error("Exam sync error:", error);

    return withCors(
      errorResponse("Terjadi kesalahan saat sinkronisasi ujian.", 500),
      origin,
    );
  }
});
