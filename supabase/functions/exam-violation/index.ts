import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { authenticateRequest } from "../_shared/auth.ts";
import { getCorsHeaders, handleCors } from "../_shared/cors.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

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

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CLIENT_VIOLATIONS = new Set([
  "tab_switch",
  "window_blur",
  "fullscreen_exit",
  "visibility_hidden",
  "page_exit",
  "copy_attempt",
  "context_menu",
  "multiple_screen",
  // Nama enum database juga diterima untuk kompatibilitas klien.
  "tab_hidden",
  "viewport_change",
  "other",
]);

function jsonResponse(
  payload: Record<string, unknown>,
  status: number,
  origin: string | null,
) {
  return new Response(JSON.stringify(payload), {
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
        { success: false, message: "Sesi login tidak valid." },
        401,
        origin,
      );
    }

    if (auth.user.role !== "student" || !auth.user.isActive) {
      return jsonResponse(
        { success: false, message: "Hanya peserta yang dapat melaporkan pelanggaran sesi sendiri." },
        403,
        origin,
      );
    }

    const body = await req.json().catch(() => null);

    if (
      !body ||
      !UUID_PATTERN.test(String(body.session_id ?? "")) ||
      typeof body.violation_type !== "string"
    ) {
      return jsonResponse(
        { success: false, message: "Data pelanggaran tidak valid." },
        400,
        origin,
      );
    }

    // Terjemahkan event UI ke enum violation_type yang benar di database.
    const originalViolationType = body.violation_type;
    if (!CLIENT_VIOLATIONS.has(originalViolationType)) {
      return jsonResponse(
        { success: false, message: "Jenis pelanggaran tidak dikenali." },
        400,
        origin,
      );
    }

    const violationTypeMap: Record<string, string> = {
      tab_switch: "tab_hidden",
      visibility_hidden: "tab_hidden",
      tab_hidden: "tab_hidden",
      window_blur: "window_blur",
      fullscreen_exit: "fullscreen_exit",
      page_exit: "page_exit",
      copy_attempt: "other",
      context_menu: "other",
      multiple_screen: "viewport_change",
      viewport_change: "viewport_change",
      other: "other",
    };
    const violationType = violationTypeMap[originalViolationType];

    const { data: student, error: studentError } = await supabaseAdmin
      .from("students")
      .select("id, is_active")
      .eq("profile_id", auth.user.id)
      .maybeSingle();

    if (studentError || !student || !student.is_active) {
      return jsonResponse(
        { success: false, message: "Data peserta tidak ditemukan atau tidak aktif." },
        403,
        origin,
      );
    }

    const { data: session, error: sessionError } = await supabaseAdmin
      .from("exam_sessions")
      .select("id, student_id, status")
      .eq("id", body.session_id)
      .eq("student_id", student.id)
      .maybeSingle();

    if (sessionError) {
      console.error("Violation session lookup:", sessionError);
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

    if (session.status !== "started") {
      return jsonResponse(
        { success: false, code: "SESSION_NOT_ACTIVE", message: "Sesi tidak sedang berlangsung." },
        409,
        origin,
      );
    }

    const metadata =
      body.metadata &&
      typeof body.metadata === "object" &&
      !Array.isArray(body.metadata)
        ? body.metadata
        : {};

    if (JSON.stringify(metadata).length > 3000) {
      return jsonResponse(
        { success: false, message: "Metadata pelanggaran terlalu besar." },
        413,
        origin,
      );
    }

    const details = {
      description: String(body.description ?? "").slice(0, 500),
      original_event: originalViolationType,
      metadata,
      source: "student_client",
    };

    const { data: result, error: rpcError } = await supabaseAdmin.rpc(
      "record_exam_violation",
      {
        p_session_id: session.id,
        p_actor_profile_id: auth.user.id,
        p_violation_type: violationType,
        p_details: details,
      },
    );

    if (rpcError) {
      console.error("Record violation RPC:", rpcError);
      return jsonResponse(
        { success: false, message: "Pelanggaran gagal dicatat." },
        409,
        origin,
      );
    }

    if (!result?.success) {
      return jsonResponse(
        { success: false, message: result?.message ?? "Pelanggaran tidak dapat dicatat." },
        409,
        origin,
      );
    }

    return jsonResponse(
      {
        success: true,
        message: result.message ?? "Pelanggaran berhasil dicatat.",
        data: result,
      },
      200,
      origin,
    );
  } catch (error) {
    console.error("Exam violation error:", error);
    return jsonResponse(
      { success: false, message: "Terjadi kesalahan saat mencatat pelanggaran." },
      500,
      origin,
    );
  }
});
