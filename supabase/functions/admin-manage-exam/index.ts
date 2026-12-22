import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { handleCors, withCors } from "../_shared/cors.ts";
import { errorResponse, successResponse } from "../_shared/response.ts";
import { authenticateRequest } from "../_shared/auth.ts";

type ExamStatus = "draft" | "published" | "active" | "closed" | "archived";

const isUuid = (value: unknown): value is string =>
  typeof value === "string" &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

const cleanText = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length > 0 && text.length <= max ? text : null;
};

function normalizeStatus(value: unknown, isActive: unknown): ExamStatus {
  const map: Record<string, ExamStatus> = {
    draft: "draft",
    scheduled: "published",
    published: "published",
    ongoing: "active",
    active: "active",
    completed: "closed",
    closed: "closed",
    cancelled: "archived",
    archived: "archived",
  };
  const status = typeof value === "string" ? map[value] : undefined;
  if (status) {
    if (isActive === false && (status === "published" || status === "active")) return "draft";
    return status;
  }
  return isActive === false ? "draft" : "published";
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest))
    .map(byte => byte.toString(16).padStart(2, "0"))
    .join("");
}

function isoDate(value: string): string {
  return value.slice(0, 10);
}

async function writeAudit(
  db: any,
  actorId: string,
  action: string,
  examId: string,
  details: Record<string, unknown>,
) {
  const { error } = await db.from("audit_logs").insert({
    actor_profile_id: actorId,
    action,
    entity_table: "exams",
    entity_id: examId,
    details,
  });
  if (error) console.error("Exam audit log failed:", error);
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
    if (!auth.success || !auth.user || !auth.user.isActive) {
      return withCors(errorResponse(auth.error || "Silakan login kembali.", auth.status || 401), origin);
    }
    if (auth.user.role !== "admin") {
      return withCors(errorResponse("Hanya admin yang dapat mengelola ujian.", 403), origin);
    }

    const body = await req.json().catch(() => null);
    if (!body || !["create", "update", "delete"].includes(body.action)) {
      return withCors(errorResponse("Jenis operasi ujian tidak valid.", 400), origin);
    }

    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) {
      return withCors(errorResponse("Konfigurasi server belum lengkap.", 500), origin);
    }

    const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
    const action = body.action as "create" | "update" | "delete";
    const examId = body.exam_id;

    if (action !== "create" && !isUuid(examId)) {
      return withCors(errorResponse("ID ujian tidak valid.", 400), origin);
    }

    let current: any = null;
    let existingAssignments: any[] = [];
    let sessionCount = 0;

    if (action !== "create") {
      const { data, error } = await db.from("exams").select("*").eq("id", examId).maybeSingle();
      if (error) throw error;
      if (!data) return withCors(errorResponse("Ujian tidak ditemukan.", 404), origin);
      current = data;

      const { count, error: sessionCountError } = await db
        .from("exam_sessions")
        .select("id", { count: "exact", head: true })
        .eq("exam_id", examId);
      if (sessionCountError) throw sessionCountError;
      sessionCount = count || 0;

      const { data: activePeriod, error: activePeriodError } = await db
        .from("academic_years")
        .select("id")
        .eq("is_active", true)
        .maybeSingle();
      if (activePeriodError) throw activePeriodError;
      if (!activePeriod || current.academic_year_id !== activePeriod.id) {
        return withCors(errorResponse(
          "Ujian dari semester sebelumnya merupakan arsip dan tidak dapat diubah atau dihapus melalui menu semester aktif.",
          409,
        ), origin);
      }
    }

    if (action === "delete") {
      if (sessionCount > 0) {
        const { error } = await db.from("exams").update({ status: "archived" }).eq("id", examId);
        if (error) throw error;
        await writeAudit(db, auth.user.id, "archive_exam", examId, {
          reason: "Exam has existing sessions",
          session_count: sessionCount,
        });
        return withCors(successResponse({
          exam_id: examId,
          archived: true,
          session_count: sessionCount,
        }, "Ujian sudah memiliki riwayat sesi, sehingga diarsipkan dan tidak dihapus."), origin);
      }

      // Simpan penugasan terlebih dahulu agar dapat dipulihkan bila penghapusan ujian gagal.
      const { data: assignmentRows, error: assignmentReadError } = await db
        .from("exam_assignments")
        .select("student_id,is_eligible")
        .eq("exam_id", examId);
      if (assignmentReadError) throw assignmentReadError;

      // Ujian tanpa sesi boleh dihapus; hapus relasi penugasan yang menghalangi foreign key.
      const { error: assignmentDeleteError } = await db
        .from("exam_assignments")
        .delete()
        .eq("exam_id", examId);
      if (assignmentDeleteError) {
        console.error("Delete exam assignments failed:", assignmentDeleteError);
        return withCors(errorResponse("Penugasan peserta gagal dibersihkan. Ujian belum dihapus.", 409), origin);
      }

      const { error: examDeleteError } = await db.from("exams").delete().eq("id", examId);
      if (examDeleteError) {
        console.error("Delete exam failed:", examDeleteError);

        // Pulihkan penugasan agar data tetap utuh jika masih ada relasi lain.
        const restoreRows = (assignmentRows || []).map((row: any) => ({
          exam_id: examId,
          student_id: row.student_id,
          is_eligible: row.is_eligible,
        }));
        if (restoreRows.length > 0) {
          const { error: restoreError } = await db.from("exam_assignments").insert(restoreRows);
          if (restoreError) console.error("Restore exam assignments failed:", restoreError);
        }

        return withCors(errorResponse(
          "Ujian belum dapat dihapus karena masih memiliki relasi data lain. Penugasan peserta telah dipulihkan bila diperlukan.",
          409,
        ), origin);
      }

      await writeAudit(db, auth.user.id, "delete_exam", examId, {
        removed_assignment_count: (assignmentRows || []).length,
      });
      return withCors(successResponse({ exam_id: examId, deleted: true }, "Ujian berhasil dihapus."), origin);
    }

    const data = body.data || {};
    const title = cleanText(data.title, 200);
    const instructions = typeof (data.instructions ?? data.description) === "string"
      ? String(data.instructions ?? data.description).trim().slice(0, 10000)
      : "";
    const subjectId = data.subject_id;
    const academicYearName = cleanText(data.academic_year, 30);
    const semester = cleanText(data.semester, 20);
    const startsAt = data.starts_at ?? data.start_time;
    const endsAt = data.ends_at ?? data.end_time;
    const durationMinutes = Number(data.duration_minutes);
    const classIds = Array.isArray(data.class_ids) ? [...new Set(data.class_ids)] : [];
    const maxMcq = Number(
      data.max_mcq_questions ??
      (Number(data.question_limit) > 0 ? Math.min(Number(data.question_limit), 50) : 50)
    );
    const maxEssay = Number(data.max_essay_questions ?? 10);
    const maxViolations = Number(data.max_violations ?? 3);
    const heartbeatSeconds = Number(data.heartbeat_seconds ?? 20);
    const status = normalizeStatus(data.status, data.is_active);

    const booleanFields = [
      "shuffle_questions", "shuffle_options",
      "randomize_questions", "randomize_options",
      "fullscreen_required", "show_result_immediately", "is_active",
    ];
    if (booleanFields.some(field =>
      data[field] !== undefined && typeof data[field] !== "boolean"
    )) {
      return withCors(errorResponse("Pengaturan aktif, pengacakan, dan fullscreen harus berupa nilai boolean.", 400), origin);
    }

    if (!title || !isUuid(subjectId) || !academicYearName || !semester ||
        typeof startsAt !== "string" || !Number.isFinite(Date.parse(startsAt)) ||
        typeof endsAt !== "string" || !Number.isFinite(Date.parse(endsAt)) ||
        Date.parse(endsAt) <= Date.parse(startsAt)) {
      return withCors(errorResponse("Nama, mata pelajaran, tahun ajaran, semester, dan jadwal ujian wajib valid.", 400), origin);
    }
    if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 600) {
      return withCors(errorResponse("Durasi ujian harus 1–600 menit.", 400), origin);
    }
    if (!Number.isInteger(maxMcq) || maxMcq < 0 || maxMcq > 50 ||
        !Number.isInteger(maxEssay) || maxEssay < 0 || maxEssay > 10 ||
        maxMcq + maxEssay < 1) {
      return withCors(errorResponse("Jumlah soal pilihan ganda harus 0–50 dan esai 0–10; minimal satu soal.", 400), origin);
    }
    if (!Number.isInteger(maxViolations) || maxViolations < 1 || maxViolations > 10) {
      return withCors(errorResponse("Batas pelanggaran harus 1–10.", 400), origin);
    }
    if (!Number.isInteger(heartbeatSeconds) || heartbeatSeconds < 5 || heartbeatSeconds > 120) {
      return withCors(errorResponse("Interval heartbeat harus 5–120 detik.", 400), origin);
    }
    if (data.token && !/^[A-Za-z0-9-]{4,20}$/.test(String(data.token).trim())) {
      return withCors(errorResponse("Token harus 4–20 karakter huruf, angka, atau tanda hubung.", 400), origin);
    }
    if (!classIds.length || classIds.some((id: unknown) => !isUuid(id))) {
      return withCors(errorResponse("Pilih minimal satu kelas yang valid.", 400), origin);
    }

    const { data: subject, error: subjectError } = await db.from("subjects")
      .select("id").eq("id", subjectId).eq("is_active", true).maybeSingle();
    if (subjectError) throw subjectError;
    if (!subject) return withCors(errorResponse("Mata pelajaran tidak ditemukan atau tidak aktif.", 400), origin);

    const { data: classes, error: classesError } = await db.from("classes")
      .select("id").in("id", classIds).eq("is_active", true);
    if (classesError) throw classesError;
    if ((classes || []).length !== classIds.length) {
      return withCors(errorResponse("Salah satu kelas tidak ditemukan atau tidak aktif.", 400), origin);
    }

    const [{ count: mcqAvailable, error: mcqError }, { count: essayAvailable, error: essayError }] =
      await Promise.all([
        db.from("questions").select("id", { count: "exact", head: true })
          .eq("subject_id", subjectId).eq("is_active", true).eq("question_type", "mcq"),
        db.from("questions").select("id", { count: "exact", head: true })
          .eq("subject_id", subjectId).eq("is_active", true).eq("question_type", "essay"),
      ]);
    if (mcqError || essayError) throw mcqError || essayError;
    if ((mcqAvailable || 0) < maxMcq || (essayAvailable || 0) < maxEssay) {
      return withCors(errorResponse(
        `Bank soal belum cukup. Dibutuhkan ${maxMcq} PG dan ${maxEssay} esai; tersedia ${mcqAvailable || 0} PG dan ${essayAvailable || 0} esai.`,
        400,
      ), origin);
    }

    // Ujian baru dan perubahan ujian hanya boleh berada pada periode aktif.
    // Periode akademik dibuat/diganti melalui alur perpindahan semester, bukan dari form ujian.
    const { data: academicYear, error: yearError } = await db.from("academic_years")
      .select("id,name,semester")
      .eq("is_active", true)
      .maybeSingle();
    if (yearError) throw yearError;
    if (!academicYear) {
      return withCors(errorResponse("Belum ada semester aktif. Atur periode akademik terlebih dahulu.", 409), origin);
    }
    if (academicYear.name !== academicYearName || academicYear.semester !== semester) {
      return withCors(errorResponse(
        `Periode aktif adalah ${academicYear.name} Semester ${academicYear.semester}. Ubah periode melalui menu perpindahan semester terlebih dahulu.`,
        409,
      ), origin);
    }
    if (action === "update" && current.academic_year_id !== academicYear.id) {
      return withCors(errorResponse("Ujian dari semester sebelumnya hanya dapat dilihat sebagai arsip dan tidak dapat diubah dari semester aktif.", 409), origin);
    }

    let tokenHash: string | null = current?.token_hash ?? null;
    const token = typeof data.token === "string" ? data.token.trim() : "";
    if (token) tokenHash = await sha256Hex(token);

    const examPayload = {
      academic_year_id: academicYear.id,
      subject_id: subjectId,
      title,
      instructions,
      duration_minutes: durationMinutes,
      starts_at: new Date(startsAt).toISOString(),
      ends_at: new Date(endsAt).toISOString(),
      token_hash: tokenHash,
      status,
      shuffle_questions: data.shuffle_questions ?? data.randomize_questions ?? true,
      shuffle_options: data.shuffle_options ?? data.randomize_options ?? true,
      max_mcq_questions: maxMcq,
      max_essay_questions: maxEssay,
      max_violations: maxViolations,
      fullscreen_required: data.fullscreen_required !== false,
      heartbeat_seconds: heartbeatSeconds,
      show_result_immediately: data.show_result_immediately === true,
      violation_policy: ["warn", "lock_for_proctor_review", "terminate"].includes(data.violation_policy)
        ? data.violation_policy
        : "lock_for_proctor_review",
    };

    if (sessionCount > 0) {
      const { data: existingAssignmentRows, error: existingAssignmentError } = await db
        .from("exam_assignments")
        .select("students(class_id)")
        .eq("exam_id", examId);
      if (existingAssignmentError) throw existingAssignmentError;
      const currentClassIds = [...new Set((existingAssignmentRows || [])
        .map((row: any) => row.students?.class_id)
        .filter(Boolean))].sort();
      const requestedClassIds = [...classIds].sort();
      const sameClasses = currentClassIds.length === requestedClassIds.length &&
        currentClassIds.every((id, index) => id === requestedClassIds[index]);

      const restrictedChanges =
        current.academic_year_id !== academicYear.id ||
        current.subject_id !== subjectId ||
        Date.parse(current.starts_at) !== Date.parse(new Date(startsAt).toISOString()) ||
        current.token_hash !== tokenHash ||
        !sameClasses ||
        current.duration_minutes !== durationMinutes ||
        current.max_mcq_questions !== maxMcq ||
        current.max_essay_questions !== maxEssay ||
        current.shuffle_questions !== examPayload.shuffle_questions ||
        current.shuffle_options !== examPayload.shuffle_options ||
        current.fullscreen_required !== examPayload.fullscreen_required ||
        current.heartbeat_seconds !== examPayload.heartbeat_seconds;
      if (restrictedChanges) {
        return withCors(errorResponse(
          "Ujian sudah memiliki sesi peserta. Tahun ajaran, kelas peserta, token, jadwal mulai, durasi, jumlah soal, pengacakan, fullscreen, dan interval heartbeat tidak dapat diubah.",
          409,
        ), origin);
      }

      const { error } = await db.from("exams").update({
        title,
        instructions,
        status,
        ends_at: examPayload.ends_at,
        max_violations: maxViolations,
        violation_policy: examPayload.violation_policy,
        show_result_immediately: examPayload.show_result_immediately,
      }).eq("id", examId);
      if (error) throw error;
      await writeAudit(db, auth.user.id, "update_exam", examId, {
        status,
        session_count: sessionCount,
        restricted_settings_preserved: true,
      });
      return withCors(successResponse({
        exam_id: examId,
        assigned_count: null,
        status,
      }, "Pengaturan ujian diperbarui. Pengaturan inti dipertahankan karena sudah ada sesi peserta."), origin);
    }

    const { data: students, error: studentsError } = await db.from("students")
      .select("id").in("class_id", classIds).eq("is_active", true);
    if (studentsError) throw studentsError;

    const assignments = (students || []).map((student: {id: string}) => ({
      exam_id: examId || undefined,
      student_id: student.id,
      is_eligible: true,
    }));

    let savedExamId = examId as string | undefined;
    if (action === "create") {
      const { data: created, error } = await db.from("exams")
        .insert({ ...examPayload, created_by: auth.user.id })
        .select("id").single();
      if (error || !created) throw error || new Error("Gagal membuat ujian.");
      savedExamId = created.id;
      assignments.forEach(item => item.exam_id = savedExamId);
    } else {
      const { data: oldRows, error: assignmentReadError } = await db.from("exam_assignments")
        .select("student_id,is_eligible").eq("exam_id", examId);
      if (assignmentReadError) throw assignmentReadError;
      existingAssignments = oldRows || [];

      const { error: updateError } = await db.from("exams").update(examPayload).eq("id", examId);
      if (updateError) throw updateError;

      const { error: clearError } = await db.from("exam_assignments").delete().eq("exam_id", examId);
      if (clearError) {
        await db.from("exams").update(current).eq("id", examId);
        throw clearError;
      }
    }

    let assignmentError: any = null;
    if (assignments.length > 0) {
      const { error } = await db.from("exam_assignments").insert(assignments);
      assignmentError = error;
    }

    if (assignmentError) {
      if (action === "create" && savedExamId) {
        await db.from("exams").delete().eq("id", savedExamId);
      } else if (savedExamId) {
        await db.from("exams").update(current).eq("id", savedExamId);
        const restoreRows = existingAssignments.map(row => ({
          exam_id: savedExamId,
          student_id: row.student_id,
          is_eligible: row.is_eligible,
        }));
        if (restoreRows.length) await db.from("exam_assignments").insert(restoreRows);
      }
      console.error("Exam assignment save failed:", assignmentError);
      return withCors(errorResponse("Gagal menyimpan penugasan peserta. Perubahan ujian dibatalkan atau dipulihkan.", 500), origin);
    }

    await writeAudit(db, auth.user.id, action === "create" ? "create_exam" : "update_exam", savedExamId!, {
      subject_id: subjectId,
      class_ids: classIds,
      assigned_count: assignments.length,
      max_mcq_questions: maxMcq,
      max_essay_questions: maxEssay,
      status,
    });

    return withCors(successResponse({
      exam_id: savedExamId,
      assigned_count: assignments.length,
      status,
    }, action === "create" ? "Ujian berhasil dibuat." : "Ujian berhasil diperbarui."), origin);
  } catch (error) {
    console.error("admin-manage-exam:", error);
    return withCors(errorResponse("Terjadi kesalahan saat mengelola ujian.", 500), origin);
  }
});
