import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { handleCors, withCors } from "../_shared/cors.ts";
import { errorResponse, successResponse } from "../_shared/response.ts";
import { authenticateRequest } from "../_shared/auth.ts";

Deno.serve(async (req: Request) => {
  const corsResponse = handleCors(req);
  if (corsResponse) return corsResponse;
  const origin = req.headers.get("origin");
  try {
    if (req.method !== "POST") return withCors(errorResponse("Metode request tidak diizinkan.", 405), origin);
    const auth = await authenticateRequest(req);
    if (!auth?.success || !auth.user || !auth.user.isActive) return withCors(errorResponse("Silakan login terlebih dahulu.", 401), origin);
    if (auth.user.role !== "admin") return withCors(errorResponse("Hanya administrator yang dapat mereset password akun.", 403), origin);

    const body = await req.json();
    const userId = typeof body.userId === "string" ? body.userId.trim() : "";
    const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
    if (!userId) return withCors(errorResponse("ID akun wajib diisi.", 400), origin);
    if (newPassword.length < 8 || newPassword.length > 72) return withCors(errorResponse("Password harus 8–72 karakter.", 400), origin);

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!supabaseUrl || !serviceRoleKey) return withCors(errorResponse("Konfigurasi server belum lengkap.", 500), origin);

    const supabase = createClient(supabaseUrl, serviceRoleKey, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: targetProfile, error: profileError } = await supabase
      .from("profiles").select("id, username, full_name, role").eq("id", userId).maybeSingle();
    if (profileError) {
      console.error("Reset password profile lookup error:", profileError);
      return withCors(errorResponse("Gagal memeriksa akun tujuan.", 500), origin);
    }
    if (!targetProfile) return withCors(errorResponse("Akun tidak ditemukan.", 404), origin);
    if (!["admin", "teacher", "proctor"].includes(targetProfile.role)) {
      return withCors(errorResponse("Reset dari menu ini hanya berlaku untuk akun petugas.", 400), origin);
    }

    const { error: updateError } = await supabase.auth.admin.updateUserById(userId, { password: newPassword });
    if (updateError) {
      console.error("Supabase Auth password update error:", updateError);
      return withCors(errorResponse("Supabase Auth gagal memperbarui password akun.", 400), origin);
    }

    const { error: auditError } = await supabase.from("audit_logs").insert({
      actor_profile_id: auth.user.id,
      action: "reset_staff_password",
      entity_table: "profiles",
      entity_id: userId,
      details: { username: targetProfile.username, full_name: targetProfile.full_name, role: targetProfile.role },
    });
    if (auditError) console.error("Reset password audit error:", auditError);
    return withCors(successResponse({ message: "Password akun berhasil diperbarui melalui Supabase Auth.", userId }), origin);
  } catch (error) {
    console.error("Admin reset password error:", error);
    return withCors(errorResponse("Terjadi kesalahan pada server saat mereset password.", 500), origin);
  }
});
