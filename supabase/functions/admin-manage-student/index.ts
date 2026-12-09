import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { handleCors, withCors } from "../_shared/cors.ts";
import { errorResponse, successResponse } from "../_shared/response.ts";
import { authenticateRequest } from "../_shared/auth.ts";

const EMAIL_DOMAIN = "students.cbt-asts.invalid";
type Action = "create" | "update" | "deactivate" | "set_status" | "import";

function textValue(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const valueTrimmed = value.trim();
  return valueTrimmed.length > 0 && valueTrimmed.length <= max ? valueTrimmed : null;
}
function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

Deno.serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;
  const origin = req.headers.get("origin");

  try {
    if (req.method !== "POST") return withCors(errorResponse("Metode tidak diizinkan.", 405), origin);
    const auth = await authenticateRequest(req);
    if (!auth?.success || !auth.user) return withCors(errorResponse(auth?.error || "Silakan login kembali.", auth?.status || 401), origin);
    if (auth.user.role !== "admin" || !auth.user.isActive) {
      return withCors(errorResponse("Hanya admin aktif yang dapat mengelola siswa.", 403), origin);
    }

    const body = await req.json();
    const action = body.action as Action;
    if (!["create", "update", "deactivate", "set_status", "import"].includes(action)) {
      return withCors(errorResponse("Jenis operasi tidak valid.", 400), origin);
    }

    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) return withCors(errorResponse("Konfigurasi server belum lengkap.", 500), origin);
    const db = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

    if (action === "import") {
      const rows = body.students;
      if (!Array.isArray(rows) || rows.length < 1 || rows.length > 100) {
        return withCors(errorResponse("Impor harus berisi 1 sampai 100 baris data.", 400), origin);
      }

      const results: Array<Record<string, unknown>> = [];
      const seenUsernames = new Set<string>();
      for (let index = 0; index < rows.length; index++) {
        const row = rows[index] || {};
        const studentNumber = textValue(row.nis ?? row.student_number, 50);
        const fullName = textValue(row.full_name, 150);
        const classId = row.class_id;
        const password = row.password;
        const username = (studentNumber || "").toLowerCase();
        const rowNumber = Number(row.row_number) || index + 2;

        if (!studentNumber || !fullName || !isUuid(classId) ||
            !/^[a-z0-9-]{4,30}$/.test(username) ||
            typeof password !== "string" || password.length < 8 || password.length > 72) {
          results.push({ row_number: rowNumber, nis: studentNumber || "", success: false,
            message: "NIS harus 4–30 karakter, nama dan kelas wajib valid, password 8–72 karakter." });
          continue;
        }
        if (seenUsernames.has(username)) {
          results.push({ row_number: rowNumber, nis: studentNumber, success: false,
            message: "NIS duplikat di dalam file impor." });
          continue;
        }
        seenUsernames.add(username);

        const { data: klass, error: classLookupError } = await db.from("classes").select("id")
          .eq("id", classId).eq("is_active", true).maybeSingle();
        if (classLookupError) {
          console.error("Student import class lookup error:", classLookupError);
          results.push({ row_number: rowNumber, nis: studentNumber, success: false, message: "Gagal memeriksa kelas. Silakan ulangi baris ini." });
          continue;
        }
        if (!klass) {
          results.push({ row_number: rowNumber, nis: studentNumber, success: false, message: "Kelas tidak ditemukan atau tidak aktif." });
          continue;
        }

        const [
          { data: existingStudent, error: studentLookupError },
          { data: existingProfile, error: profileLookupError },
        ] = await Promise.all([
          db.from("students").select("id").eq("student_number", studentNumber).maybeSingle(),
          db.from("profiles").select("id").eq("username", username).maybeSingle(),
        ]);
        if (studentLookupError || profileLookupError) {
          console.error("Student import duplicate lookup error:", studentLookupError || profileLookupError);
          results.push({ row_number: rowNumber, nis: studentNumber, success: false, message: "Gagal memeriksa duplikasi NIS. Silakan ulangi baris ini." });
          continue;
        }
        if (existingStudent || existingProfile) {
          results.push({ row_number: rowNumber, nis: studentNumber, success: false, message: "NIS atau username sudah digunakan." });
          continue;
        }

        const authEmail = `${username}@${EMAIL_DOMAIN}`;
        const { data: authData, error: authError } = await db.auth.admin.createUser({
          email: authEmail, password, email_confirm: true,
          user_metadata: { username, role: "student" },
        });
        if (authError || !authData.user) {
          results.push({ row_number: rowNumber, nis: studentNumber, success: false, message: "Gagal membuat akun autentikasi." });
          continue;
        }

        const userId = authData.user.id;
        let failure = "";
        const { error: profileError } = await db.from("profiles").insert({
          id: userId, username, full_name: fullName, role: "student", is_active: true,
        });
        if (profileError) failure = "Gagal menyimpan profil siswa.";
        let studentId: string | null = null;
        if (!failure) {
          const { data: student, error } = await db.from("students").insert({
            profile_id: userId, student_number: studentNumber, class_id: classId, is_active: true,
          }).select("id").single();
          if (error || !student) failure = "Gagal menyimpan data siswa.";
          else studentId = student.id;
        }
        if (!failure) {
          const { error } = await db.from("auth_login_aliases").insert({
            profile_id: userId, username_normalized: username, auth_email: authEmail,
          });
          if (error) failure = "Gagal menyiapkan username login.";
        }

        if (failure) {
          if (studentId) await db.from("students").delete().eq("id", studentId);
          await db.from("profiles").delete().eq("id", userId);
          await db.auth.admin.deleteUser(userId);
          results.push({ row_number: rowNumber, nis: studentNumber, success: false, message: failure });
          continue;
        }

        await db.from("audit_logs").insert({
          actor_profile_id: auth.user.id, action: "import_student",
          entity_table: "students", entity_id: studentId,
          details: { student_number: studentNumber, username, row_number: rowNumber },
        });
        results.push({ row_number: rowNumber, nis: studentNumber, success: true, message: "Akun berhasil dibuat." });
      }

      const succeeded = results.filter(item => item.success).length;
      return withCors(successResponse({
        total: results.length, succeeded, failed: results.length - succeeded, results,
      }, "Proses impor selesai."), origin);
    }

    if (action === "create") {
      const studentNumber = textValue(body.data?.nis ?? body.data?.student_number, 50);
      const fullName = textValue(body.data?.full_name, 150);
      const classId = body.data?.class_id;
      const password = body.data?.password;
      const username = (studentNumber || "").toLowerCase();

      if (!studentNumber || !fullName || !isUuid(classId) ||
          !/^[a-z0-9-]{4,30}$/.test(username) ||
          typeof password !== "string" || password.length < 8 || password.length > 72) {
        return withCors(errorResponse("NIS harus 4–30 karakter alfanumerik, nama dan kelas wajib diisi, serta password 8–72 karakter.", 400), origin);
      }

      const { data: klass, error: classError } = await db.from("classes")
        .select("id").eq("id", classId).eq("is_active", true).maybeSingle();
      if (classError || !klass) return withCors(errorResponse("Kelas tidak ditemukan atau tidak aktif.", 400), origin);

      const { data: existingStudent } = await db.from("students").select("id")
        .eq("student_number", studentNumber).maybeSingle();
      const { data: existingProfile } = await db.from("profiles").select("id")
        .eq("username", username).maybeSingle();
      if (existingStudent || existingProfile) return withCors(errorResponse("NIS atau username sudah digunakan.", 409), origin);

      const authEmail = `${username}@${EMAIL_DOMAIN}`;
      const { data: authData, error: authError } = await db.auth.admin.createUser({
        email: authEmail, password, email_confirm: true,
        user_metadata: { username, role: "student" },
      });
      if (authError || !authData.user) {
        console.error("Student Auth create error:", authError);
        return withCors(errorResponse("Gagal membuat akun autentikasi siswa.", 400), origin);
      }

      const userId = authData.user.id;
      const { error: profileError } = await db.from("profiles").insert({
        id: userId, username, full_name: fullName, role: "student", is_active: true,
      });
      if (profileError) {
        await db.auth.admin.deleteUser(userId);
        console.error("Student profile insert error:", profileError);
        return withCors(errorResponse("Gagal menyimpan profil siswa.", 500), origin);
      }

      const { data: student, error: studentError } = await db.from("students").insert({
        profile_id: userId, student_number: studentNumber, class_id: classId, is_active: true,
      }).select("id,profile_id,student_number,class_id,is_active").single();
      if (studentError) {
        await db.from("profiles").delete().eq("id", userId);
        await db.auth.admin.deleteUser(userId);
        console.error("Student insert error:", studentError);
        return withCors(errorResponse("Gagal menyimpan data siswa.", 500), origin);
      }

      const { error: aliasError } = await db.from("auth_login_aliases").insert({
        profile_id: userId, username_normalized: username, auth_email: authEmail,
      });
      if (aliasError) {
        await db.from("students").delete().eq("id", student.id);
        await db.from("profiles").delete().eq("id", userId);
        await db.auth.admin.deleteUser(userId);
        console.error("Student alias insert error:", aliasError);
        return withCors(errorResponse("Gagal menyiapkan username untuk login siswa.", 500), origin);
      }

      await db.from("audit_logs").insert({
        actor_profile_id: auth.user.id, action: "create_student",
        entity_table: "students", entity_id: student.id,
        details: { student_number: studentNumber, username },
      });
      return withCors(successResponse({ student }, "Akun siswa berhasil dibuat."), origin);
    }

    if (!isUuid(body.student_id)) return withCors(errorResponse("ID siswa tidak valid.", 400), origin);
    const { data: current, error: currentError } = await db.from("students")
      .select("id,profile_id,student_number,class_id,is_active").eq("id", body.student_id).maybeSingle();
    if (currentError || !current) return withCors(errorResponse("Data siswa tidak ditemukan.", 404), origin);

    let updated: Record<string, unknown> = {};
    if (action === "update") {
      const data = body.data || {};
      const studentNumber = textValue(data.nis ?? data.student_number, 50);
      const fullName = textValue(data.full_name, 150);
      const classId = data.class_id;
      if (!studentNumber || !fullName || !isUuid(classId) || !/^[a-zA-Z0-9-]{4,50}$/.test(studentNumber)) {
        return withCors(errorResponse("NIS, nama lengkap, dan kelas harus valid.", 400), origin);
      }
      if (studentNumber.toLowerCase() !== current.student_number.toLowerCase()) {
        return withCors(errorResponse("NIS tidak dapat diubah setelah akun dibuat karena menjadi username login.", 400), origin);
      }
      const { data: klass } = await db.from("classes").select("id").eq("id", classId).eq("is_active", true).maybeSingle();
      if (!klass) return withCors(errorResponse("Kelas tidak ditemukan atau tidak aktif.", 400), origin);

      const { error: profileError } = await db.from("profiles").update({ full_name: fullName }).eq("id", current.profile_id);
      if (profileError) return withCors(errorResponse("Gagal memperbarui nama siswa.", 500), origin);
      const { data: student, error } = await db.from("students").update({ class_id: classId }).eq("id", current.id)
        .select("id,profile_id,student_number,class_id,is_active").single();
      if (error) return withCors(errorResponse("Gagal memperbarui kelas siswa.", 500), origin);
      updated = student;
    } else {
      const isActive = action === "set_status" ? body.is_active : false;
      if (typeof isActive !== "boolean") return withCors(errorResponse("Status aktif tidak valid.", 400), origin);
      const { error: studentError } = await db.from("students").update({ is_active: isActive }).eq("id", current.id);
      const { error: profileError } = await db.from("profiles").update({ is_active: isActive }).eq("id", current.profile_id);
      if (studentError || profileError) return withCors(errorResponse("Gagal mengubah status akun siswa.", 500), origin);
      updated = { ...current, is_active: isActive };
    }

    await db.from("audit_logs").insert({
      actor_profile_id: auth.user.id,
      action: action === "update" ? "update_student" : "change_student_status",
      entity_table: "students", entity_id: current.id,
      details: { action, is_active: updated.is_active ?? current.is_active },
    });
    return withCors(successResponse({ student: updated }, "Data siswa berhasil diperbarui."), origin);
  } catch (error) {
    console.error("admin-manage-student:", error);
    return withCors(errorResponse("Terjadi kesalahan pada layanan data siswa.", 500), origin);
  }
});
