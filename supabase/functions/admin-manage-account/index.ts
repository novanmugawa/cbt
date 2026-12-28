import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { handleCors, withCors } from "../_shared/cors.ts";
import { errorResponse, successResponse } from "../_shared/response.ts";
import { authenticateRequest } from "../_shared/auth.ts";

const STAFF_ROLES = ["admin", "teacher", "proctor"];
const isUuid = (value: unknown): value is string => typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const validEmail = (value: string) => value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
async function audit(db: any, actorId: string, action: string, accountId: string, details: Record<string, unknown>) {
  const { error } = await db.from("audit_logs").insert({
    actor_profile_id: actorId, action, entity_table: "profiles", entity_id: accountId, details,
  });
  if (error) console.error("Account management audit log failed:", error);
}

Deno.serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;
  const origin = req.headers.get("origin");
  try {
    if (req.method !== "POST") return withCors(errorResponse("Metode request tidak diizinkan.", 405), origin);
    const auth = await authenticateRequest(req);
    if (!auth?.success || !auth.user || !auth.user.isActive) return withCors(errorResponse("Silakan login kembali.", 401), origin);
    if (auth.user.role !== "admin") return withCors(errorResponse("Hanya Admin aktif yang dapat mengelola akun.", 403), origin);

    const body = await req.json();
    const action = body.action;
    if (!["list", "update", "set_status", "permanent_delete"].includes(action)) {
      return withCors(errorResponse("Jenis operasi akun tidak valid.", 400), origin);
    }
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) return withCors(errorResponse("Konfigurasi server belum lengkap.", 500), origin);
    const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

    if (action === "list") {
      const [{ data: profiles, error: profileError }, { data: authUsers, error: usersError }] = await Promise.all([
        db.from("profiles").select("id, username, full_name, role, is_active, created_at")
          .in("role", STAFF_ROLES).order("created_at", { ascending: false }).limit(1000),
        db.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      ]);
      if (profileError || usersError) {
        console.error("Account list error:", profileError || usersError);
        return withCors(errorResponse("Gagal mengambil daftar akun petugas.", 500), origin);
      }
      const emails = new Map((authUsers?.users || []).map((user: any) => [user.id, user.email || ""]));
      const result = (profiles || []).map((profile: any) => ({
        id: profile.id, profile_id: profile.id, username: profile.username || "",
        full_name: profile.full_name || "", role: profile.role,
        is_active: profile.is_active !== false, email: emails.get(profile.id) || "",
        class_name: "", identity_number: "",
      }));
      return withCors(successResponse(result, "Daftar akun petugas berhasil dimuat."), origin);
    }

    const accountId = body.account_id;
    if (!isUuid(accountId)) return withCors(errorResponse("ID akun tidak valid.", 400), origin);
    if (accountId === auth.user.id && action !== "update") {
      return withCors(errorResponse("Anda tidak dapat menonaktifkan atau menghapus akun yang sedang digunakan.", 409), origin);
    }

    const { data: current, error: currentError } = await db.from("profiles")
      .select("id, username, full_name, role, is_active")
      .eq("id", accountId).maybeSingle();
    if (currentError) {
      console.error("Account lookup failed:", currentError);
      return withCors(errorResponse("Gagal memeriksa akun tujuan.", 500), origin);
    }
    if (!current || !STAFF_ROLES.includes(current.role)) {
      return withCors(errorResponse("Akun petugas tidak ditemukan.", 404), origin);
    }

    if (action === "update") {
      const data = body.data || {};
      const fullName = typeof data.full_name === "string" ? data.full_name.trim() : "";
      const username = typeof data.username === "string" ? data.username.trim().toLowerCase() : "";
      const email = typeof data.email === "string" ? data.email.trim().toLowerCase() : "";
      const role = data.role;
      if (fullName.length < 3 || fullName.length > 150) return withCors(errorResponse("Nama lengkap harus 3–150 karakter.", 400), origin);
      if (!/^[a-z0-9._-]{4,30}$/.test(username)) return withCors(errorResponse("Username harus 4–30 karakter dan hanya menggunakan huruf, angka, titik, garis bawah, atau tanda hubung.", 400), origin);
      if (!validEmail(email)) return withCors(errorResponse("Format email tidak valid.", 400), origin);
      if (!STAFF_ROLES.includes(role)) return withCors(errorResponse("Peran akun tidak valid.", 400), origin);
      if (typeof data.is_active !== "boolean") return withCors(errorResponse("Status akun tidak valid.", 400), origin);
      if (accountId === auth.user.id && role !== "admin") return withCors(errorResponse("Peran akun Admin yang sedang digunakan tidak dapat diubah.", 409), origin);

      const [{ data: duplicateUsername, error: usernameError }, { data: duplicateEmail, error: emailError }] = await Promise.all([
        db.from("profiles").select("id").eq("username", username).neq("id", accountId).maybeSingle(),
        db.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      ]);
      if (usernameError || emailError) return withCors(errorResponse("Gagal memeriksa duplikasi username atau email.", 500), origin);
      if (duplicateUsername) return withCors(errorResponse("Username sudah digunakan akun lain.", 409), origin);
      const emailOwner = (duplicateEmail?.users || []).find((user: any) => user.email?.toLowerCase() === email && user.id !== accountId);
      if (emailOwner) return withCors(errorResponse("Email sudah digunakan akun lain.", 409), origin);

      if (current.role === "admin" && (role !== "admin" || data.is_active === false) && current.is_active !== false) {
        const { count, error } = await db.from("profiles").select("*", { count: "exact", head: true })
          .eq("role", "admin").eq("is_active", true);
        if (error) return withCors(errorResponse("Gagal memeriksa jumlah Admin aktif.", 500), origin);
        if ((count || 0) <= 1) return withCors(errorResponse("Minimal harus ada satu akun Admin aktif.", 409), origin);
      }

      const { data: authUser, error: authLookupError } = await db.auth.admin.getUserById(accountId);
      if (authLookupError || !authUser?.user) return withCors(errorResponse("Akun autentikasi tidak ditemukan.", 404), origin);
      const oldEmail = authUser.user.email || "";
      if (oldEmail.toLowerCase() !== email) {
        const { error } = await db.auth.admin.updateUserById(accountId, { email, email_confirm: true });
        if (error) {
          console.error("Account email update failed:", error);
          return withCors(errorResponse("Gagal memperbarui email login di Supabase Auth.", 400), origin);
        }
      }
      const { error: profileUpdateError } = await db.from("profiles").update({
        username, full_name: fullName, role, is_active: data.is_active,
      }).eq("id", accountId);
      if (profileUpdateError) {
        if (oldEmail.toLowerCase() !== email) {
          const { error: rollbackError } = await db.auth.admin.updateUserById(accountId, { email: oldEmail, email_confirm: true });
          if (rollbackError) console.error("Email rollback failed after profile update error:", rollbackError);
        }
        console.error("Account profile update failed:", profileUpdateError);
        return withCors(errorResponse("Gagal memperbarui profil akun. Perubahan email telah dicoba dipulihkan.", 500), origin);
      }
      await audit(db, auth.user.id, "update_staff_account", accountId, {
        old_role: current.role, role, username, email, is_active: data.is_active,
      });
      return withCors(successResponse({ account_id: accountId }, "Data akun berhasil diperbarui."), origin);
    }

    if (action === "set_status") {
      const isActive = body.is_active;
      if (typeof isActive !== "boolean") return withCors(errorResponse("Status aktif tidak valid.", 400), origin);
      if (current.role === "admin" && !isActive && current.is_active !== false) {
        const { count, error } = await db.from("profiles").select("*", { count: "exact", head: true })
          .eq("role", "admin").eq("is_active", true);
        if (error) return withCors(errorResponse("Gagal memeriksa jumlah Admin aktif.", 500), origin);
        if ((count || 0) <= 1) return withCors(errorResponse("Minimal harus ada satu akun Admin aktif.", 409), origin);
      }
      const { error } = await db.from("profiles").update({ is_active: isActive }).eq("id", accountId);
      if (error) {
        console.error("Account status update failed:", error);
        return withCors(errorResponse("Gagal mengubah status akun.", 500), origin);
      }
      await audit(db, auth.user.id, isActive ? "activate_staff_account" : "deactivate_staff_account", accountId, { is_active: isActive });
      return withCors(successResponse({ account_id: accountId, is_active: isActive }, isActive ? "Akun berhasil diaktifkan." : "Akun berhasil dinonaktifkan."), origin);
    }

    if (current.is_active !== false) {
      return withCors(errorResponse("Nonaktifkan akun terlebih dahulu sebelum menghapus permanen.", 409), origin);
    }
    if (current.role === "admin") {
      const { count, error } = await db.from("profiles").select("*", { count: "exact", head: true })
        .eq("role", "admin").eq("is_active", true);
      if (error) return withCors(errorResponse("Gagal memeriksa jumlah Admin aktif.", 500), origin);
      if ((count || 0) === 0) return withCors(errorResponse("Tidak boleh menghapus Admin terakhir. Buat Admin pengganti terlebih dahulu.", 409), origin);
    }

    const dependencies = [
      { table: "room_proctors", column: "proctor_profile_id", label: "penugasan ruang/proktor" },
      { table: "exams", column: "created_by", label: "ujian yang dibuat" },
      { table: "exam_answers", column: "graded_by", label: "penilaian esai" },
      { table: "exam_violations", column: "recorded_by", label: "catatan pelanggaran" },
      { table: "questions", column: "created_by", label: "soal yang dibuat" },
      { table: "teacher_subjects", column: "teacher_profile_id", label: "penugasan mata pelajaran" },
      { table: "audit_logs", column: "actor_profile_id", label: "riwayat aktivitas administrator" },
    ];
    const checks = await Promise.all(dependencies.map(async (item) => {
      const result = await db.from(item.table).select("*", { count: "exact", head: true }).eq(item.column, accountId);
      return { ...item, count: result.count || 0, error: result.error };
    }));
    const failed = checks.find((item) => item.error);
    if (failed) {
      console.error("Account permanent-delete dependency check failed:", failed.table, failed.error);
      return withCors(errorResponse("Pemeriksaan relasi akun gagal. Tidak ada data yang dihapus; periksa struktur database.", 500), origin);
    }
    const linked = checks.filter((item) => item.count > 0);
    if (linked.length) {
      const summary = linked.map((item) => item.label + " (" + item.count + ")").join(", ");
      return withCors(errorResponse("Akun masih terkait dengan data yang harus dipertahankan: " + summary + ". Nonaktifkan akun dan pertahankan riwayatnya, atau lepaskan relasi melalui prosedur yang aman terlebih dahulu.", 409), origin);
    }

    const { error: deleteError } = await db.auth.admin.deleteUser(accountId);
    if (deleteError) {
      console.error("Permanent account deletion failed:", deleteError);
      return withCors(errorResponse("Supabase Auth gagal menghapus akun. Tidak ada konfirmasi penghapusan.", 400), origin);
    }
    await audit(db, auth.user.id, "permanently_delete_staff_account", accountId, {
      former_username: current.username, former_full_name: current.full_name, former_role: current.role,
    });
    return withCors(successResponse({ account_id: accountId, permanently_deleted: true }, "Akun berhasil dihapus permanen."), origin);
  } catch (error) {
    console.error("admin-manage-account:", error);
    return withCors(errorResponse("Terjadi kesalahan pada layanan pengelolaan akun.", 500), origin);
  }
});
