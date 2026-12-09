import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { handleCors, withCors } from "../_shared/cors.ts";
import { errorResponse, successResponse } from "../_shared/response.ts";
import { authenticateRequest } from "../_shared/auth.ts";

type Action = "create" | "update" | "deactivate" | "set_status";
const clean = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null;
  const v = value.trim();
  return v.length > 0 && v.length <= max ? v : null;
};
const isUuid = (v: unknown): v is string => typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);

Deno.serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;
  const origin = req.headers.get("origin");
  try {
    if (req.method !== "POST") return withCors(errorResponse("Metode tidak diizinkan.", 405), origin);
    const auth = await authenticateRequest(req);
    if (!auth?.profile) return withCors(errorResponse("Silakan login kembali.", 401), origin);
    if (auth.profile.role !== "admin" || auth.profile.is_active === false) {
      return withCors(errorResponse("Hanya admin aktif yang dapat mengelola guru.", 403), origin);
    }
    const body = await req.json();
    const action = body.action as Action;
    if (!["create", "update", "deactivate", "set_status"].includes(action)) {
      return withCors(errorResponse("Jenis operasi tidak valid.", 400), origin);
    }
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) return withCors(errorResponse("Konfigurasi server belum lengkap.", 500), origin);
    const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
    const data = body.data || {};
    const fullName = clean(data.full_name, 150);
    const email = clean(data.email, 150)?.toLowerCase() || null;
    const employeeNumber = data.nip == null || data.nip === "" ? null : clean(data.nip, 50);
    const subjects = Array.isArray(data.subject_ids) ? [...new Set(data.subject_ids)] : [];
    if (subjects.some((id: unknown) => !isUuid(id))) {
      return withCors(errorResponse("Daftar mata pelajaran tidak valid.", 400), origin);
    }
    if (action === "create") {
      const password = data.password;
      if (!fullName || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
          typeof password !== "string" || password.length < 8 || password.length > 72 ||
          (data.nip && !employeeNumber)) {
        return withCors(errorResponse("Nama, email valid, password 8–72 karakter, dan NIP yang valid wajib diisi.", 400), origin);
      }
      const { data: duplicate } = await db.from("profiles").select("id").eq("username", email).maybeSingle();
      if (duplicate) return withCors(errorResponse("Email/username sudah digunakan.", 409), origin);
      if (employeeNumber) {
        const { data: duplicateNip } = await db.from("teachers").select("id").eq("employee_number", employeeNumber).maybeSingle();
        if (duplicateNip) return withCors(errorResponse("NIP/NBM sudah digunakan.", 409), origin);
      }
      if (subjects.length) {
        const { data: activeSubjects, error } = await db.from("subjects").select("id").in("id", subjects).eq("is_active", true);
        if (error || activeSubjects?.length !== subjects.length) return withCors(errorResponse("Salah satu mata pelajaran tidak ditemukan atau tidak aktif.", 400), origin);
      }
      const { data: userData, error: authError } = await db.auth.admin.createUser({
        email, password, email_confirm: true, user_metadata: { role: "teacher", full_name: fullName },
      });
      if (authError || !userData.user) {
        console.error("Teacher Auth create failed:", authError);
        return withCors(errorResponse("Gagal membuat akun login guru. Periksa email dan password.", 400), origin);
      }
      const profileId = userData.user.id;
      let failed = false;
      const { error: profileError } = await db.from("profiles").insert({
        id: profileId, username: email, full_name: fullName, role: "teacher", is_active: data.is_active !== false,
      });
      if (profileError) failed = true;
      let teacherId: string | null = null;
      if (!failed) {
        const { data: teacher, error } = await db.from("teachers").insert({
          profile_id: profileId, employee_number: employeeNumber, is_active: data.is_active !== false,
        }).select("id").single();
        if (error || !teacher) failed = true;
        else teacherId = teacher.id;
      }
      if (!failed && subjects.length) {
        const { error } = await db.from("teacher_subjects").insert(subjects.map((subject_id: string) => ({
          teacher_profile_id: profileId, subject_id,
        })));
        if (error) failed = true;
      }
      if (failed) {
        await db.from("teacher_subjects").delete().eq("teacher_profile_id", profileId);
        if (teacherId) await db.from("teachers").delete().eq("id", teacherId);
        await db.from("profiles").delete().eq("id", profileId);
        await db.auth.admin.deleteUser(profileId);
        return withCors(errorResponse("Pembuatan data guru gagal. Perubahan yang sempat dibuat telah dibersihkan.", 500), origin);
      }
      await db.from("audit_logs").insert({
        actor_profile_id: auth.profile.id, action: "create_teacher",
        entity_table: "teachers", entity_id: teacherId,
        details: { email, employee_number: employeeNumber, subject_count: subjects.length },
      });
      return withCors(successResponse({ teacher_id: teacherId, profile_id: profileId }, "Akun dan data guru berhasil dibuat."), origin);
    }

    if (!isUuid(body.teacher_id)) return withCors(errorResponse("ID guru tidak valid.", 400), origin);
    const { data: current, error: currentError } = await db.from("teachers")
      .select("id,profile_id,employee_number,is_active,profiles!teachers_profile_id_fkey(id,username,full_name,is_active)")
      .eq("id", body.teacher_id).maybeSingle();
    if (currentError || !current) return withCors(errorResponse("Data guru tidak ditemukan.", 404), origin);
    const profile = Array.isArray(current.profiles) ? current.profiles[0] : current.profiles;
    if (!profile) return withCors(errorResponse("Profil akun guru tidak ditemukan.", 404), origin);

    if (action === "update") {
      if (!fullName || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || (data.nip && !employeeNumber)) {
        return withCors(errorResponse("Nama, email, dan NIP harus valid.", 400), origin);
      }
      if (employeeNumber && employeeNumber !== current.employee_number) {
        const { data: duplicateNip } = await db.from("teachers").select("id").eq("employee_number", employeeNumber).neq("id", current.id).maybeSingle();
        if (duplicateNip) return withCors(errorResponse("NIP/NBM sudah digunakan.", 409), origin);
      }
      if (email !== profile.username) {
        const { data: duplicate } = await db.from("profiles").select("id").eq("username", email).neq("id", current.profile_id).maybeSingle();
        if (duplicate) return withCors(errorResponse("Email/username sudah digunakan.", 409), origin);
        const { error } = await db.auth.admin.updateUserById(current.profile_id, { email, email_confirm: true });
        if (error) return withCors(errorResponse("Gagal memperbarui email login guru.", 400), origin);
      }
      if (subjects.length) {
        const { data: activeSubjects, error } = await db.from("subjects").select("id").in("id", subjects).eq("is_active", true);
        if (error || activeSubjects?.length !== subjects.length) return withCors(errorResponse("Salah satu mata pelajaran tidak ditemukan atau tidak aktif.", 400), origin);
      }
      const { error: profileError } = await db.from("profiles").update({ full_name: fullName, username: email }).eq("id", current.profile_id);
      if (profileError) return withCors(errorResponse("Gagal memperbarui profil guru.", 500), origin);
      const isActive = data.is_active !== false;
      const { error: teacherError } = await db.from("teachers").update({
        employee_number: employeeNumber, is_active: isActive,
      }).eq("id", current.id);
      if (teacherError) return withCors(errorResponse("Gagal memperbarui NIP/NBM guru.", 500), origin);
      const { error: statusError } = await db.from("profiles").update({ is_active: isActive }).eq("id", current.profile_id);
      if (statusError) return withCors(errorResponse("Data guru tersimpan, tetapi status akun gagal diperbarui.", 500), origin);
      const { error: clearError } = await db.from("teacher_subjects").delete().eq("teacher_profile_id", current.profile_id);
      if (clearError) return withCors(errorResponse("Gagal memperbarui penugasan mata pelajaran.", 500), origin);
      if (subjects.length) {
        const { error } = await db.from("teacher_subjects").insert(subjects.map((subject_id: string) => ({
          teacher_profile_id: current.profile_id, subject_id,
        })));
        if (error) return withCors(errorResponse("Profil tersimpan, tetapi penugasan mata pelajaran gagal. Simpan ulang setelah memeriksa data.", 500), origin);
      }
      await db.from("audit_logs").insert({
        actor_profile_id: auth.profile.id, action: "update_teacher",
        entity_table: "teachers", entity_id: current.id,
        details: { email, employee_number: employeeNumber, subject_count: subjects.length },
      });
      return withCors(successResponse({ teacher_id: current.id }, "Data guru berhasil diperbarui."), origin);
    }

    const isActive = action === "set_status" ? body.is_active : false;
    if (typeof isActive !== "boolean") return withCors(errorResponse("Status aktif tidak valid.", 400), origin);
    const { error: teacherError } = await db.from("teachers").update({ is_active: isActive }).eq("id", current.id);
    const { error: profileError } = await db.from("profiles").update({ is_active: isActive }).eq("id", current.profile_id);
    if (teacherError || profileError) return withCors(errorResponse("Gagal mengubah status akun guru.", 500), origin);
    await db.from("audit_logs").insert({
      actor_profile_id: auth.profile.id, action: "change_teacher_status",
      entity_table: "teachers", entity_id: current.id, details: { is_active: isActive },
    });
    return withCors(successResponse({ teacher_id: current.id, is_active: isActive }, "Status guru berhasil diperbarui."), origin);
  } catch (error) {
    console.error("admin-manage-teacher:", error);
    return withCors(errorResponse("Terjadi kesalahan pada layanan pengelolaan guru.", 500), origin);
  }
});
