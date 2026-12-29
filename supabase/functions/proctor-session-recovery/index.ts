import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { authenticateRequest } from "../_shared/auth.ts";
import { handleCors, getCorsHeaders } from "../_shared/cors.ts";

const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = createClient(supabaseUrl, serviceKey, {
  auth: { persistSession: false, autoRefreshToken: false },
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function respond(data: Record<string, unknown>, status: number, origin: string | null) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...getCorsHeaders(origin ?? ""), "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  const cors = handleCors(req);
  if (cors) return cors;
  if (req.method !== "POST") return respond({ success: false, message: "Metode tidak diizinkan." }, 405, origin);

  try {
    const auth = await authenticateRequest(req);
    if (!auth.success || !auth.user) return respond({ success: false, message: "Sesi login tidak valid." }, 401, origin);
    if (!["admin", "proctor"].includes(auth.user.role)) return respond({ success: false, message: "Hanya Admin atau Proktor yang dapat memulihkan sesi." }, 403, origin);

    const body = await req.json().catch(() => null);
    if (!body || !UUID.test(String(body.session_id ?? ""))) return respond({ success: false, message: "ID sesi tidak valid." }, 400, origin);

    const { data: session, error: sessionError } = await admin
      .from("exam_sessions")
      .select("id, student_id, status, deadline_at, students!inner(room_id)")
      .eq("id", body.session_id)
      .maybeSingle();
    if (sessionError || !session) return respond({ success: false, message: "Sesi tidak ditemukan." }, 404, origin);

    if (auth.user.role === "proctor") {
      const roomId = (session.students as unknown as { room_id: string | null })?.room_id;
      if (!roomId) return respond({ success: false, message: "Peserta belum memiliki ruang ujian." }, 403, origin);
      const { data: assignment, error: assignmentError } = await admin
        .from("room_proctors")
        .select("room_id")
        .eq("proctor_profile_id", auth.user.id)
        .eq("room_id", roomId)
        .maybeSingle();
      if (assignmentError || !assignment) return respond({ success: false, message: "Anda tidak ditugaskan mengawasi ruang peserta ini." }, 403, origin);
    }

    const extensionMinutes = body.extension_minutes === undefined ? 0 : Number(body.extension_minutes);
    if (!Number.isInteger(extensionMinutes) || extensionMinutes < 0 || extensionMinutes > 120) {
      return respond({ success: false, message: "Waktu tambahan harus 0 sampai 120 menit." }, 400, origin);
    }
    const note = typeof body.note === "string" ? body.note.trim().slice(0, 500) : "";
    if (!note) return respond({ success: false, message: "Catatan pemeriksaan wajib diisi." }, 400, origin);
    const { data, error } = await admin.rpc("proctor_reopen_exam_session", {
      p_session_id: body.session_id,
      p_actor_profile_id: auth.user.id,
      p_note: note,
      p_extension_minutes: extensionMinutes,
    });
    if (error) {
      console.error("Session recovery RPC:", error);
      return respond({ success: false, message: "Gagal memulihkan sesi peserta." }, 500, origin);
    }
    if (!data?.success) return respond(data, 409, origin);
    return respond(data, 200, origin);
  } catch (error) {
    console.error("Proctor session recovery:", error);
    return respond({ success: false, message: "Terjadi kesalahan saat memulihkan sesi." }, 500, origin);
  }
});
