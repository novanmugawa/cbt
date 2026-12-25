// Deployment trigger: dedicated admin-manage-teacher Edge Function.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { handleCors, withCors } from "../_shared/cors.ts";
import { errorResponse, successResponse } from "../_shared/response.ts";
import { authenticateRequest } from "../_shared/auth.ts";

type Action = "create" | "update" | "deactivate" | "set_status" | "permanent_delete" | "list";
const clean = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null;
  const v = value.trim();
  return v.length > 0 && v.length <= max ? v : null;
};
const isUuid = (v: unknown): v is string => typeof v === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);

/**
 * profiles.username harus berupa identifier, bukan alamat email.
 * Buat username stabil, huruf/angka saja, dan unik untuk setiap email.
 * Email asli tetap disimpan di Supabase Auth sebagai kredensial login.
 */
async function usernameForEmail(email: string): Promise<string> {
  const normalizedEmail = email.trim().toLowerCase();
  const localPart = normalizedEmail.split("@")[0]
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 8) || "guru";
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(normalizedEmail),
  );
  const suffix = Array.from(new Uint8Array(digest))
    .slice(0, 8)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
  // Awalan huruf + karakter alfanumerik, panjang 17 karakter.
  return `g${localPart}${suffix}`;
}

async function validateSubjects(db: any, ids: string[]) {
  if (!ids.length) return true;
  const { data, error } = await db.from("subjects").select("id")
    .in("id", ids).eq("is_active", true);
  return !error && data?.length === ids.length;
}

async function writeAudit(db: any, actorId: string, action: string, profileId: string, details: Record<string, unknown>) {
  const { error } = await db.from("audit_logs").insert({
    actor_profile_id: actorId,
    action,
    entity_table: "profiles",
    entity_id: profileId,
    details,
  });
  if (error) console.error("Teacher audit log failed:", error);
}

Deno.serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;
  const origin = req.headers.get("origin");

  try {
    if (req.method !== "POST") {
      return withCors(errorResponse("Metode tidak diizinkan.", 405), origin);
    }

    const auth = await authenticateRequest(req);
    if (!auth?.success || !auth.user || !auth.user.isActive) {
      return withCors(errorResponse("Silakan login kembali.", 401), origin);
    }
    if (auth.user.role !== "admin") {
      return withCors(errorResponse("Hanya admin aktif yang dapat mengelola guru.", 403), origin);
    }

    const body = await req.json();
    const action = body.action as Action;
    if (!["create", "update", "deactivate", "set_status", "permanent_delete", "list"].includes(action)) {
      return withCors(errorResponse("Jenis operasi tidak valid.", 400), origin);
    }

    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) {
      return withCors(errorResponse("Konfigurasi server belum lengkap.", 500), origin);
    }
    const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

    if (action === "list") {
      const { data: profiles, error: profilesError } = await db.from("profiles")
        .select(`
          id, username, full_name, role, is_active, created_at,
          teacher_subjects (
            subject_id,
            subjects (id, code, name)
          )
        `)
        .eq("role", "teacher")
        .order("created_at", { ascending: false });
      if (profilesError) {
        console.error("Teacher list profiles failed:", profilesError);
        return withCors(errorResponse("Gagal mengambil daftar guru.", 500), origin);
      }

      const { data: authData, error: authListError } = await db.auth.admin.listUsers({
        page: 1,
        perPage: 1000,
      });
      if (authListError) {
        console.error("Teacher list auth users failed:", authListError);
        return withCors(errorResponse("Gagal mengambil email akun guru.", 500), origin);
      }

      const emailById = new Map(
        (authData?.users || []).map((user: any) => [user.id, user.email || ""]),
      );
      const teachers = (profiles || []).map((profile: any) => ({
        id: profile.id,
        profile_id: profile.id,
        full_name: profile.full_name || "",
        username: profile.username || "",
        email: emailById.get(profile.id) || "",
        nip: "",
        is_active: profile.is_active !== false,
        subjects: (profile.teacher_subjects || []).map((link: any) => {
          const subject = Array.isArray(link.subjects) ? link.subjects[0] : link.subjects;
          return subject ? { id: subject.id, code: subject.code, name: subject.name } : null;
        }).filter(Boolean),
      }));
      return withCors(successResponse(teachers, "Daftar guru berhasil diambil."), origin);
    }

    const data = body.data || {};
    const fullName = clean(data.full_name, 150);
    const email = clean(data.email, 254)?.toLowerCase() || null;
    const password = data.password;
    const subjects = Array.isArray(data.subject_ids)
      ? [...new Set(data.subject_ids)]
      : [];

    if (subjects.some((id: unknown) => !isUuid(id))) {
      return withCors(errorResponse("Daftar mata pelajaran tidak valid.", 400), origin);
    }
    if (!(await validateSubjects(db, subjects as string[]))) {
      return withCors(errorResponse("Salah satu mata pelajaran tidak ditemukan atau tidak aktif.", 400), origin);
    }

    if (action === "create") {
      if (!fullName || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
          typeof password !== "string" || password.length < 8 || password.length > 72) {
        return withCors(errorResponse("Nama, email valid, dan password 8–72 karakter wajib diisi.", 400), origin);
      }

      const username = await usernameForEmail(email);
      const { data: duplicate, error: duplicateError } = await db.from("profiles")
        .select("id").eq("username", username).maybeSingle();
      if (duplicateError) {
        console.error("Teacher duplicate lookup:", duplicateError);
        return withCors(errorResponse("Gagal memeriksa email guru.", 500), origin);
      }
      if (duplicate) return withCors(errorResponse("Email/username sudah digunakan.", 409), origin);

      const { data: created, error: authError } = await db.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: { username, full_name: fullName, role: "teacher" },
      });
      if (authError || !created.user) {
        console.error("Teacher Auth create failed:", authError);
        return withCors(errorResponse("Gagal membuat akun login guru.", 400), origin);
      }

      const profileId = created.user.id;
      const { error: profileError } = await db.from("profiles").update({
        username,
        full_name: fullName,
        role: "teacher",
        is_active: data.is_active !== false,
      }).eq("id", profileId);

      let assignmentError: unknown = null;
      if (!profileError && subjects.length) {
        const { error } = await db.from("teacher_subjects").insert(
          (subjects as string[]).map((subject_id) => ({
            teacher_profile_id: profileId,
            subject_id,
          })),
        );
        assignmentError = error;
      }

      if (profileError || assignmentError) {
        const { error: cleanupAssignmentsError } = await db.from("teacher_subjects")
          .delete().eq("teacher_profile_id", profileId);
        const { error: cleanupAuthError } = await db.auth.admin.deleteUser(profileId);
        if (cleanupAssignmentsError || cleanupAuthError) {
          console.error("Teacher create rollback incomplete:", {
            profileId,
            assignmentCleanup: cleanupAssignmentsError,
            authCleanup: cleanupAuthError,
          });
        }
        console.error("Teacher profile/assignment create failed:", profileError || assignmentError);
        return withCors(errorResponse(
          "Pembuatan akun guru gagal. Sistem telah mencoba membersihkan data parsial; periksa log administrator jika perlu.",
          500,
        ), origin);
      }

      await writeAudit(db, auth.user.id, "create_teacher", profileId, {
        email,
        subject_count: subjects.length,
      });
      return withCors(successResponse({
        teacher_id: profileId,
        profile_id: profileId,
        email,
        full_name: fullName,
        subject_ids: subjects,
        is_active: data.is_active !== false,
      }, "Akun guru berhasil dibuat."), origin);
    }

    if (!isUuid(body.teacher_id)) {
      return withCors(errorResponse("ID guru tidak valid.", 400), origin);
    }

    // Pada skema aktual tidak ada tabel teachers. Identitas guru adalah
    // profiles.id dengan role='teacher'; teacher_subjects menyimpan penugasan.
    const profileId = body.teacher_id as string;
    const { data: current, error: currentError } = await db.from("profiles")
      .select("id,username,full_name,role,is_active")
      .eq("id", profileId).eq("role", "teacher").maybeSingle();

    if (currentError) {
      console.error("Teacher profile lookup:", currentError);
      return withCors(errorResponse("Gagal mengambil data guru.", 500), origin);
    }
    if (!current) return withCors(errorResponse("Data guru tidak ditemukan.", 404), origin);

    if (action === "permanent_delete") {
      if (current.is_active !== false) {
        return withCors(errorResponse("Nonaktifkan akun guru terlebih dahulu sebelum menghapus permanen.", 409), origin);
      }

      // Riwayat ujian/proktor/penilaian/pelanggaran tetap dilindungi.
      // Penugasan mapel dilepas dan soal dipertahankan dengan created_by = NULL.
      const protectedDependencies = [
        { table: "room_proctors", column: "proctor_profile_id", label: "penugasan ruang/proktor" },
        { table: "exams", column: "created_by", label: "ujian yang dibuat" },
        { table: "exam_answers", column: "graded_by", label: "penilaian jawaban esai" },
        { table: "exam_violations", column: "recorded_by", label: "catatan pelanggaran" },
      ];
      const dependencyResults = await Promise.all(protectedDependencies.map(async (item) => {
        const result = await db.from(item.table).select("*", { count: "exact", head: true })
          .eq(item.column, profileId);
        return { ...item, count: result.count || 0, error: result.error };
      }));
      const failedCheck = dependencyResults.find((item) => item.error);
      if (failedCheck) {
        console.error("Teacher permanent-delete dependency check failed:", failedCheck.table, failedCheck.error);
        return withCors(errorResponse("Pemeriksaan keamanan penghapusan gagal. Tidak ada data yang dihapus; periksa skema database.", 500), origin);
      }
      const linked = dependencyResults.filter((item) => item.count > 0);
      if (linked.length) {
        const labels = linked.map((item) => item.label + " (" + item.count + ")").join(", ");
        return withCors(errorResponse("Guru masih terkait dengan data yang harus dipertahankan: " + labels + ". Alihkan tanggung jawab terlebih dahulu.", 409), origin);
      }

      // Ambil data yang akan dilepas agar dapat dipulihkan bila proses Auth gagal.
      const { data: questionRows, error: questionReadError } = await db.from("questions")
        .select("id").eq("created_by", profileId);
      if (questionReadError) {
        console.error("Teacher question reference lookup failed:", questionReadError);
        return withCors(errorResponse("Gagal memeriksa soal buatan guru. Tidak ada data yang diubah.", 500), origin);
      }
      const { data: assignments, error: assignmentReadError } = await db.from("teacher_subjects")
        .select("subject_id").eq("teacher_profile_id", profileId);
      if (assignmentReadError) {
        console.error("Teacher assignment lookup failed:", assignmentReadError);
        return withCors(errorResponse("Gagal membaca penugasan mata pelajaran. Tidak ada data yang diubah.", 500), origin);
      }

      const questionIds = (questionRows || []).map((row: { id: string }) => row.id);
      const restoreDetachedData = async () => {
        let restoreFailed = false;
        if (questionIds.length) {
          const { error } = await db.from("questions").update({ created_by: profileId })
            .in("id", questionIds).is("created_by", null);
          if (error) {
            restoreFailed = true;
            console.error("Question creator rollback failed:", error);
          }
        }
        if (assignments?.length) {
          const { error } = await db.from("teacher_subjects").insert(
            assignments.map((item: { subject_id: string }) => ({
              teacher_profile_id: profileId,
              subject_id: item.subject_id,
            })),
          );
          if (error) {
            restoreFailed = true;
            console.error("Teacher assignment rollback failed:", error);
          }
        }
        return !restoreFailed;
      };

      if (questionIds.length) {
        const { error: detachQuestionsError } = await db.from("questions")
          .update({ created_by: null }).eq("created_by", profileId);
        if (detachQuestionsError) {
          console.error("Could not detach question creator:", detachQuestionsError);
          return withCors(errorResponse("Soal tidak dapat dipertahankan tanpa referensi akun pembuat. Akun guru tidak dihapus.", 500), origin);
        }
      }

      const { error: removeAssignmentsError } = await db.from("teacher_subjects")
        .delete().eq("teacher_profile_id", profileId);
      if (removeAssignmentsError) {
        const restored = await restoreDetachedData();
        console.error("Could not remove teacher assignments:", removeAssignmentsError);
        return withCors(errorResponse(
          restored
            ? "Penugasan mata pelajaran gagal dilepas. Perubahan soal telah dipulihkan; akun guru tidak dihapus."
            : "Penugasan gagal dilepas dan pemulihan sebagian gagal. Hentikan proses dan periksa data guru.",
          500,
        ), origin);
      }

      const { error: deleteError } = await db.auth.admin.deleteUser(profileId);
      if (deleteError) {
        const restored = await restoreDetachedData();
        console.error("Teacher permanent delete failed:", deleteError);
        return withCors(errorResponse(
          restored
            ? "Akun guru gagal dihapus. Penugasan dan referensi pembuat soal telah dipulihkan."
            : "Akun guru gagal dihapus dan pemulihan sebagian gagal. Hentikan proses dan periksa data guru.",
          500,
        ), origin);
      }

      await writeAudit(db, auth.user.id, "permanently_delete_teacher", profileId, {
        full_name: current.full_name,
        username: current.username,
        deleted_by: auth.user.id,
        detached_subject_assignments: assignments?.length || 0,
        preserved_questions: questionIds.length,
        question_creator_set_null: true,
        preserved_audit_history: true,
      });
      return withCors(successResponse({
        teacher_id: profileId,
        permanently_deleted: true,
        detached_subject_assignments: assignments?.length || 0,
        preserved_questions: questionIds.length,
      }, "Akun guru berhasil dihapus permanen. Penugasan dilepas, soal tetap tersimpan, dan riwayat audit dipertahankan."), origin);
    }

    if (action === "update") {
      if (!fullName || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return withCors(errorResponse("Nama lengkap dan email harus valid.", 400), origin);
      }

      const username = await usernameForEmail(email);
      if (username !== current.username) {
        const { data: duplicate, error: duplicateError } = await db.from("profiles")
          .select("id").eq("username", username).neq("id", profileId).maybeSingle();
        if (duplicateError) return withCors(errorResponse("Gagal memeriksa email guru.", 500), origin);
        if (duplicate) return withCors(errorResponse("Email/username sudah digunakan.", 409), origin);

        const { error: emailError } = await db.auth.admin.updateUserById(profileId, {
          email,
          email_confirm: true,
        });
        if (emailError) {
          console.error("Teacher Auth email update failed:", emailError);
          return withCors(errorResponse("Gagal memperbarui email login guru.", 400), origin);
        }
      }

      const { data: oldAssignments, error: oldAssignmentsError } = await db.from("teacher_subjects")
        .select("subject_id").eq("teacher_profile_id", profileId);
      if (oldAssignmentsError) {
        return withCors(errorResponse("Gagal membaca penugasan mata pelajaran saat ini.", 500), origin);
      }

      const { error: profileError } = await db.from("profiles").update({
        username,
        full_name: fullName,
        is_active: data.is_active !== false,
      }).eq("id", profileId);
      if (profileError) return withCors(errorResponse("Gagal memperbarui profil guru.", 500), origin);

      const { error: clearError } = await db.from("teacher_subjects").delete()
        .eq("teacher_profile_id", profileId);
      if (clearError) {
        await db.from("profiles").update({
          username: current.username,
          full_name: current.full_name,
          is_active: current.is_active,
        }).eq("id", profileId);
        return withCors(errorResponse("Gagal memperbarui penugasan mata pelajaran; profil dikembalikan.", 500), origin);
      }

      if (subjects.length) {
        const { error: insertError } = await db.from("teacher_subjects").insert(
          (subjects as string[]).map((subject_id) => ({
            teacher_profile_id: profileId,
            subject_id,
          })),
        );
        if (insertError) {
          const { error: restoreError } = await db.from("teacher_subjects").insert(
            (oldAssignments || []).map((item: { subject_id: string }) => ({
              teacher_profile_id: profileId,
              subject_id: item.subject_id,
            })),
          );
          await db.from("profiles").update({
            username: current.username,
            full_name: current.full_name,
            is_active: current.is_active,
          }).eq("id", profileId);
          console.error("Teacher assignment replacement failed:", { insertError, restoreError });
          return withCors(errorResponse(
            restoreError
              ? "Perubahan penugasan gagal dan pemulihan otomatis tidak tuntas. Perlu pemeriksaan administrator."
              : "Penugasan baru gagal disimpan; data lama telah dipulihkan.",
            500,
          ), origin);
        }
      }

      await writeAudit(db, auth.user.id, "update_teacher", profileId, {
        email,
        subject_count: subjects.length,
      });
      return withCors(successResponse({
        teacher_id: profileId,
        profile_id: profileId,
        email,
        full_name: fullName,
        subject_ids: subjects,
        is_active: data.is_active !== false,
      }, "Data guru berhasil diperbarui."), origin);
    }

    const isActive = action === "set_status" ? body.is_active : false;
    if (typeof isActive !== "boolean") {
      return withCors(errorResponse("Status aktif tidak valid.", 400), origin);
    }
    const { error: statusError } = await db.from("profiles")
      .update({ is_active: isActive }).eq("id", profileId);
    if (statusError) {
      return withCors(errorResponse("Gagal mengubah status akun guru.", 500), origin);
    }

    await writeAudit(db, auth.user.id, "change_teacher_status", profileId, {
      is_active: isActive,
    });
    return withCors(successResponse({
      teacher_id: profileId,
      profile_id: profileId,
      is_active: isActive,
    }, "Status guru berhasil diperbarui."), origin);
  } catch (error) {
    console.error("admin-manage-teacher:", error);
    return withCors(errorResponse("Terjadi kesalahan pada layanan pengelolaan guru.", 500), origin);
  }
});
