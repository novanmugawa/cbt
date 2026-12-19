// Deployment trigger: dedicated admin-manage-catalog Edge Function.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { handleCors, withCors } from "../_shared/cors.ts";
import { errorResponse, successResponse } from "../_shared/response.ts";

import { authenticateRequest } from "../_shared/auth.ts";

type Resource = "class" | "subject";
type Action = "create" | "update" | "delete";

function cleanText(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const result = value.trim();
  return result.length > 0 && result.length <= max ? result : null;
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
      return withCors(errorResponse("Hanya admin aktif yang dapat mengelola data ini.", 403), origin);
    }

    const body = await req.json();
    const resource = body.resource as Resource;
    const action = body.action as Action;
    const data = body.data || {};

    if (!["class", "subject"].includes(resource) ||
        !["create", "update", "delete"].includes(action)) {
      return withCors(errorResponse("Jenis operasi tidak valid.", 400), origin);
    }

    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) {
      return withCors(errorResponse("Konfigurasi server belum lengkap.", 500), origin);
    }

    const db = createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const table = resource === "class" ? "classes" : "subjects";
    const idField = resource === "class" ? "class_id" : "subject_id";
    const id = cleanText(body[idField], 64);

    if (action !== "create" && !id) {
      return withCors(errorResponse("ID data wajib diisi.", 400), origin);
    }

    let result: any;
    if (action === "delete") {
      result = await db.from(table).delete().eq("id", id).select("id").maybeSingle();
    } else if (resource === "class") {
      const name = cleanText(data.name, 100);
      const gradeLevel = cleanText(data.grade_level ?? data.grade, 20);
      const major = data.major == null || data.major === "" ? null : cleanText(data.major, 150);
      if (!name || (data.grade_level != null && data.grade_level !== "" && !gradeLevel) || (data.major && !major)) {
        return withCors(errorResponse("Nama kelas dan tingkat wajib diisi; program keahlian maksimal 150 karakter.", 400), origin);
      }
      const payload = { name, grade_level: gradeLevel, major, is_active: data.is_active !== false };
      result = action === "create"
        ? await db.from("classes").insert(payload).select("id,name,grade_level,major,is_active").single()
        : await db.from("classes").update(payload).eq("id", id).select("id,name,grade_level,major,is_active").single();
    } else {
      const name = cleanText(data.name, 150);
      const subjectCodeInput = data.subject_code ?? data.code;
      const subjectCode = subjectCodeInput == null || subjectCodeInput === "" ? null : cleanText(subjectCodeInput, 30);
      const description = data.description == null || data.description === "" ? null : cleanText(data.description, 5000);
      if (!name || (subjectCodeInput && !subjectCode) || (data.description && !description)) {
        return withCors(errorResponse("Nama mata pelajaran wajib diisi. Kode maksimal 30 karakter dan deskripsi maksimal 5000 karakter.", 400), origin);
      }
      const payload = { name, code: subjectCode, description, is_active: data.is_active !== false };
      result = action === "create"
        ? await db.from("subjects").insert(payload).select("id,name,code,description,is_active").single()
        : await db.from("subjects").update(payload).eq("id", id).select("id,name,code,description,is_active").single();
    }

    if (result.error) {
      console.error("admin-manage-catalog database error:", result.error);
      const status = result.error.code === "23505" ? 409 : result.error.code === "23503" ? 409 : 400;
      return withCors(errorResponse(
        result.error.code === "23505" ? "Data dengan nama atau kode tersebut sudah tersedia." :
        result.error.code === "23503" ? "Data masih digunakan oleh data lain dan tidak dapat dihapus." :
        "Operasi database gagal. Periksa kembali data yang dikirim.",
        status
      ), origin);
    }

    if (action === "delete" && !result.data) {
      return withCors(errorResponse("Data tidak ditemukan atau sudah dihapus.", 404), origin);
    }

    const { error: auditError } = await db.from("audit_logs").insert({
      actor_profile_id: auth.user.id,
      action: `${action}_${resource}`,
      entity_table: table,
      entity_id: result.data?.id || id,
      details: { resource, action },
    });
    if (auditError) console.error("Catalog audit log failed:", auditError);

    return withCors(successResponse({
      resource,
      action,
      record: result.data || null,
    }, "Operasi berhasil."), origin);
  } catch (error) {
    console.error("admin-manage-catalog:", error);
    return withCors(errorResponse("Terjadi kesalahan pada layanan pengelolaan data.", 500), origin);
  }
});
