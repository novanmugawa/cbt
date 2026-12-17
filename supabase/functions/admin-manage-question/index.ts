import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { handleCors, withCors } from "../_shared/cors.ts";
import { errorResponse, successResponse } from "../_shared/response.ts";
import { authenticateRequest } from "../_shared/auth.ts";

type Action = "create" | "update" | "delete" | "deactivate" | "set_status" | "import";
const uuid = (value: unknown): value is string => typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
const text = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null;
  const result = value.trim();
  return result.length > 0 && result.length <= max ? result : null;
};
const mediaValue = (value: unknown): Array<{ url: string }> | undefined => {
  if (value == null || value === "") return [];
  if (typeof value !== "string" || value.length > 2048) return undefined;
  try {
    const parsed = new URL(value);
    if (!["http:", "https:"].includes(parsed.protocol)) return undefined;
    return [{ url: parsed.toString() }];
  } catch { return undefined; }
};

const rubricValue = (value: unknown): Record<string, unknown> | null | undefined => {
  if (value == null || value === "") return null;
  if (typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  if (typeof value === "string" && value.length <= 10000) {
    try {
      const parsed: unknown = JSON.parse(value);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch { /* format JSON tidak valid */ }
  }
  return undefined;
};

Deno.serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;
  const origin = req.headers.get("origin");
  try {
    if (req.method !== "POST") return withCors(errorResponse("Metode tidak diizinkan.", 405), origin);
    const auth = await authenticateRequest(req);
    if (!auth?.success || !auth.user || !auth.user.isActive ||
        !["admin", "teacher"].includes(auth.user.role)) {
      return withCors(errorResponse("Hanya admin atau guru aktif yang dapat mengelola bank soal.", 403), origin);
    }
    const body = await req.json();
    const action = body.action as Action;
    if (!["create", "update", "delete", "deactivate", "set_status", "import"].includes(action)) {
      return withCors(errorResponse("Operasi bank soal tidak valid.", 400), origin);
    }
    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) return withCors(errorResponse("Konfigurasi server belum lengkap.", 500), origin);
    const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });

    const questionId = body.question_id;
    if (action !== "create" && action !== "import" && !uuid(questionId)) {
      return withCors(errorResponse("ID soal tidak valid.", 400), origin);
    }

    if (action === "import") {
      const rows = body.questions;
      if (!Array.isArray(rows) || rows.length < 1 || rows.length > 100) {
        return withCors(errorResponse("Impor harus berisi 1 sampai 100 soal.", 400), origin);
      }
      const report: Array<{ row: number; success: boolean; question_id?: string; message: string }> = [];
      const seen = new Set<string>();
      for (let index = 0; index < rows.length; index++) {
        const item = rows[index] || {};
        const subjectId = item.subject_id;
        const questionType = item.question_type;
        const questionText = text(item.question_text, 10000);
        const points = Number(item.points);
        const questionMedia = mediaValue(item.question_media);
        if (!uuid(subjectId) || !["mcq", "essay"].includes(questionType) ||
            !questionText || !Number.isFinite(points) || points <= 0 || points > 1000 ||
            questionMedia === undefined) {
          report.push({ row: index + 1, success: false, message: "Data soal, mata pelajaran, media, atau poin tidak valid." });
          continue;
        }
        const allowed = await canManageSubject(db, auth.user.id, auth.user.role, subjectId);
        if (!allowed) {
          report.push({ row: index + 1, success: false, message: "Tidak memiliki akses ke mata pelajaran ini." });
          continue;
        }
        const duplicateKey = subjectId + ":" + questionText.toLocaleLowerCase("id-ID").replace(/\s+/g, " ");
        if (seen.has(duplicateKey)) {
          report.push({ row: index + 1, success: false, message: "Duplikat soal ditemukan dalam file impor." });
          continue;
        }
        seen.add(duplicateKey);
        const { data: existing, error: duplicateError } = await db.from("questions")
          .select("id").eq("subject_id", subjectId).eq("question_text", questionText).limit(1);
        if (duplicateError) {
          report.push({ row: index + 1, success: false, message: "Gagal memeriksa duplikat di database." });
          continue;
        }
        if (existing?.length) {
          report.push({ row: index + 1, success: false, message: "Soal dengan teks yang sama sudah ada pada mata pelajaran ini." });
          continue;
        }
        if (item.is_active !== undefined && typeof item.is_active !== "boolean") {
          report.push({ row: index + 1, success: false, message: "Status aktif soal harus berupa boolean." });
          continue;
        }
        const options = Array.isArray(item.options) ? item.options : [];
        if (questionType === "mcq") {
          const labels = ["A", "B", "C", "D", "E"];
          const optionLabels = options.map((option: any) => option?.option_label);
          const validOptions = options.length === 5 &&
            new Set(optionLabels).size === 5 &&
            labels.every(label => options.some((option: any) =>
              option?.option_label === label && text(option.option_text, 1000)));
          if (!validOptions || options.some((option: any) =>
              !labels.includes(option?.option_label) ||
              typeof option.option_text !== "string" ||
              !text(option.option_text, 1000) ||
              (option.is_correct !== true && option.is_correct !== false) ||
              mediaValue(option.option_media) === undefined) ||
              options.filter((option: any) => option?.is_correct === true).length !== 1) {
            report.push({ row: index + 1, success: false, message: "Pilihan ganda wajib memiliki tepat lima opsi A–E yang unik, teks valid, dan satu kunci jawaban." });
            continue;
          }
        }
        const rubric = questionType === "essay" ? rubricValue(item.essay_rubric) : null;
        if (questionType === "essay" && !rubric) {
          report.push({ row: index + 1, success: false, message: "Rubrik penilaian esai wajib diisi." });
          continue;
        }
        const { data: inserted, error: insertError } = await db.from("questions").insert({
          subject_id: subjectId, question_type: questionType, question_text: questionText,
          question_media: questionMedia, points, essay_rubric: rubric,
          is_active: item.is_active !== false, created_by: auth.user.id,
        }).select("id").single();
        if (insertError || !inserted) {
          console.error("Import question insert failed:", insertError);
          report.push({ row: index + 1, success: false, message: "Gagal menyimpan data soal." });
          continue;
        }
        if (questionType === "mcq") {
          const { error: optionError } = await db.from("question_options").insert(options.map((option: any, optionIndex: number) => ({
            question_id: inserted.id, option_label: option.option_label,
            option_text: String(option.option_text).trim(), option_media: mediaValue(option.option_media) ?? [],
            is_correct: option.is_correct === true, sort_order: optionIndex + 1,
          })));
          if (optionError) {
            await db.from("questions").delete().eq("id", inserted.id);
            console.error("Import question options failed:", optionError);
            report.push({ row: index + 1, success: false, message: "Gagal menyimpan pilihan; data soal dibatalkan." });
            continue;
          }
        }
        await writeAudit(db, auth.user.id, "import_question", inserted.id, { subject_id: subjectId, question_type: questionType, row: index + 1 });
        report.push({ row: index + 1, success: true, question_id: inserted.id, message: "Berhasil diimpor." });
      }
      const succeeded = report.filter(item => item.success).length;
      const failed = report.length - succeeded;
      return withCors(successResponse({
        total: report.length, succeeded, failed, report
      }, `Impor selesai: ${succeeded} berhasil, ${failed} gagal.`), origin);
    }

    if (action === "delete") {
      const { data: current, error: findError } = await db.from("questions")
        .select("id,subject_id").eq("id", questionId).maybeSingle();
      if (findError || !current) return withCors(errorResponse("Soal tidak ditemukan.", 404), origin);

      const allowed = await canManageSubject(db, auth.user.id, auth.user.role, current.subject_id);
      if (!allowed) return withCors(errorResponse("Anda tidak berwenang menghapus soal ini.", 403), origin);

      // Lindungi soal yang pernah masuk susunan sesi ujian agar riwayat dan penilaian tidak rusak.
      const { data: used, error: usageError } = await db.from("exam_question_orders")
        .select("session_id").eq("question_id", questionId).limit(1);
      if (usageError) {
        console.error("Question usage check failed:", usageError);
        return withCors(errorResponse("Tidak dapat memastikan apakah soal pernah digunakan dalam ujian. Soal tidak dihapus.", 500), origin);
      }
      if (used?.length) {
        return withCors(errorResponse("Soal tidak dapat dihapus permanen karena sudah pernah digunakan dalam sesi ujian. Nonaktifkan soal jika tidak ingin digunakan lagi.", 409), origin);
      }

      // FK question_options.question_id menggunakan ON DELETE CASCADE.
      const { error: deleteError } = await db.from("questions").delete().eq("id", questionId);
      if (deleteError) {
        console.error("Question delete failed:", deleteError);
        return withCors(errorResponse("Soal gagal dihapus. Data terkait mungkin masih digunakan.", 409), origin);
      }
      await writeAudit(db, auth.user.id, "delete_question", questionId, { subject_id: current.subject_id });
      return withCors(successResponse({ question_id: questionId, deleted: true }, "Soal berhasil dihapus permanen."), origin);
    }

    if (action === "deactivate" || action === "set_status") {
      const isActive = action === "deactivate" ? false : body.is_active;
      if (typeof isActive !== "boolean") return withCors(errorResponse("Status soal tidak valid.", 400), origin);
      const { data: current, error: findError } = await db.from("questions")
        .select("id,subject_id").eq("id", questionId).maybeSingle();
      if (findError || !current) return withCors(errorResponse("Soal tidak ditemukan.", 404), origin);
      const allowed = await canManageSubject(db, auth.user.id, auth.user.role, current.subject_id);
      if (!allowed) return withCors(errorResponse("Anda tidak berwenang mengelola mata pelajaran ini.", 403), origin);
      const { error } = await db.from("questions").update({ is_active: isActive }).eq("id", questionId);
      if (error) return withCors(errorResponse("Gagal mengubah status soal.", 500), origin);
      await writeAudit(db, auth.user.id, action === "deactivate" ? "deactivate_question" : "change_question_status", questionId, { is_active: isActive });
      return withCors(successResponse({ question_id: questionId, is_active: isActive }, "Status soal berhasil diperbarui."), origin);
    }

    const data = body.data || {};
    const subjectId = data.subject_id;
    const questionType = data.question_type;
    const questionText = text(data.question_text, 10000);
    const points = Number(data.points);
    const questionMedia = mediaValue(data.question_media);
    if (!uuid(subjectId) || !["mcq", "essay"].includes(questionType) ||
        !questionText || !Number.isFinite(points) || points <= 0 || points > 1000 ||
        questionMedia === undefined) {
      return withCors(errorResponse("Mata pelajaran, jenis soal, teks, media, atau bobot nilai tidak valid.", 400), origin);
    }
    const allowed = await canManageSubject(db, auth.user.id, auth.user.role, subjectId);
    if (!allowed) return withCors(errorResponse("Anda tidak ditugaskan pada mata pelajaran ini.", 403), origin);

    const options = Array.isArray(data.options) ? data.options : [];
    if (questionType === "mcq") {
      const labels = ["A", "B", "C", "D", "E"];
      if (options.length !== 5 || labels.some(label => !options.some((item: any) =>
          item?.option_label === label && text(item.option_text, 1000))) ||
          options.filter((item: any) => item?.is_correct === true).length !== 1 ||
          options.some((item: any) =>
            typeof item.option_text !== "string" ||
            !text(item.option_text, 1000) ||
            (item.is_correct !== true && item.is_correct !== false) ||
            mediaValue(item.option_media) === undefined)) {
        return withCors(errorResponse("Soal pilihan ganda harus memiliki pilihan A–E dan tepat satu kunci jawaban.", 400), origin);
      }
    }

    const essayRubric = questionType === "essay" ? rubricValue(data.essay_rubric) : null;
    if (questionType === "essay" && !essayRubric) {
      return withCors(errorResponse("Rubrik esai harus berupa objek JSON yang valid.", 400), origin);
    }
    if (action === "create") {
      const { data: inserted, error } = await db.from("questions").insert({
        subject_id: subjectId, question_type: questionType, question_text: questionText,
        question_media: questionMedia, points, essay_rubric: essayRubric,
        is_active: data.is_active !== false, created_by: auth.user.id,
      }).select("id").single();
      if (error || !inserted) {
        console.error("Question insert failed:", error);
        return withCors(errorResponse("Gagal menyimpan soal.", 500), origin);
      }
      if (questionType === "mcq") {
        const { error: optionError } = await db.from("question_options").insert(options.map((item: any, index: number) => ({
          question_id: inserted.id, option_label: item.option_label,
          option_text: String(item.option_text).trim(), option_media: mediaValue(item.option_media) ?? [],
          is_correct: item.is_correct === true, sort_order: index + 1,
        })));
        if (optionError) {
          await db.from("questions").delete().eq("id", inserted.id);
          console.error("Question options insert failed:", optionError);
          return withCors(errorResponse("Pilihan jawaban gagal disimpan. Soal yang baru dibuat telah dibatalkan.", 500), origin);
        }
      }
      await writeAudit(db, auth.user.id, "create_question", inserted.id, { subject_id: subjectId, question_type: questionType });
      return withCors(successResponse({ question_id: inserted.id }, "Soal berhasil ditambahkan."), origin);
    }

    const { data: current, error: currentError } = await db.from("questions")
      .select("id,subject_id").eq("id", questionId).maybeSingle();
    if (currentError || !current) return withCors(errorResponse("Soal tidak ditemukan.", 404), origin);
    const currentAllowed = await canManageSubject(db, auth.user.id, auth.user.role, current.subject_id);
    if (!currentAllowed) return withCors(errorResponse("Anda tidak berwenang mengubah soal ini.", 403), origin);
    const { data: used } = await db.from("exam_question_orders").select("session_id")
      .eq("question_id", questionId).limit(1);
    if (used?.length) {
      return withCors(errorResponse("Soal sudah masuk sesi ujian. Untuk menjaga riwayat ujian, soal yang sudah digunakan tidak dapat diedit. Nonaktifkan dan buat salinan baru.", 409), origin);
    }
    const { error: updateError } = await db.from("questions").update({
      subject_id: subjectId, question_type: questionType, question_text: questionText,
      question_media: questionMedia, points, essay_rubric: essayRubric,
      is_active: data.is_active !== false,
    }).eq("id", questionId);
    if (updateError) return withCors(errorResponse("Gagal memperbarui soal.", 500), origin);

    const { error: clearError } = await db.from("question_options").delete().eq("question_id", questionId);
    if (clearError) return withCors(errorResponse("Soal tersimpan, tetapi pilihan lama tidak dapat diperbarui. Periksa relasi ujian sebelum mencoba kembali.", 409), origin);
    if (questionType === "mcq") {
      const { error: optionError } = await db.from("question_options").insert(options.map((item: any, index: number) => ({
        question_id: questionId, option_label: item.option_label,
        option_text: String(item.option_text).trim(), option_media: mediaValue(item.option_media) ?? [],
        is_correct: item.is_correct === true, sort_order: index + 1,
      })));
      if (optionError) return withCors(errorResponse("Soal tersimpan, tetapi pilihan jawaban gagal diperbarui.", 500), origin);
    }
    await writeAudit(db, auth.user.id, "update_question", questionId, { subject_id: subjectId, question_type: questionType });
    return withCors(successResponse({ question_id: questionId }, "Soal berhasil diperbarui."), origin);
  } catch (error) {
    console.error("admin-manage-question:", error);
    return withCors(errorResponse("Terjadi kesalahan pada layanan bank soal.", 500), origin);
  }
});

async function canManageSubject(db: any, profileId: string, role: string, subjectId: string): Promise<boolean> {
  const { data: subject } = await db.from("subjects").select("id,is_active").eq("id", subjectId).maybeSingle();
  if (!subject || subject.is_active === false) return false;
  if (role === "admin") return true;
  const { data } = await db.from("teacher_subjects").select("subject_id")
    .eq("teacher_profile_id", profileId).eq("subject_id", subjectId).maybeSingle();
  return Boolean(data);
}

async function writeAudit(db: any, actor: string, action: string, id: string, details: Record<string, unknown>) {
  const { error } = await db.from("audit_logs").insert({
    actor_profile_id: actor, action, entity_table: "questions", entity_id: id, details,
  });
  if (error) console.error("Question audit log failed:", error);
}
