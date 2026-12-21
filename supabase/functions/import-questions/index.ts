
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  handleCors,
  withCors,
} from "../_shared/cors.ts";
import {
  errorResponse,
  successResponse,
} from "../_shared/response.ts";
import {
  authenticateRequest,
} from "../_shared/auth.ts";

type QuestionOptionInput = {
  label: string;
  text: string;
  media?: string | null;
  isCorrect?: boolean;
};

type QuestionInput = {
  type: "mcq" | "essay";
  text: string;
  media?: string | null;
  points: number;
  rubric?: string | null;
  options?: QuestionOptionInput[];
};

const MAX_QUESTIONS = 500;
const OPTION_LABELS = ["A", "B", "C", "D", "E"];

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      .test(value);
}

function validMedia(value: unknown): boolean {
  if (value === undefined || value === null || value === "") {
    return true;
  }

  if (typeof value !== "string" || value.length > 2000) {
    return false;
  }

  if (value.startsWith("questions/")) {
    return true;
  }

  try {
    const url = new URL(value);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

function validateQuestion(
  question: QuestionInput,
  index: number,
): string | null {
  if (!question || typeof question !== "object") {
    return `Soal nomor ${index + 1} tidak valid.`;
  }

  if (!["mcq", "essay"].includes(question.type)) {
    return `Tipe soal nomor ${index + 1} harus mcq atau essay.`;
  }

  if (
    typeof question.text !== "string" ||
    question.text.trim().length < 3 ||
    question.text.length > 20000
  ) {
    return `Teks soal nomor ${index + 1} tidak valid.`;
  }

  if (
    typeof question.points !== "number" ||
    !Number.isFinite(question.points) ||
    question.points <= 0 ||
    question.points > 100
  ) {
    return `Poin soal nomor ${index + 1} harus antara 0 dan 100.`;
  }

  if (!validMedia(question.media)) {
    return `Media soal nomor ${index + 1} tidak valid.`;
  }

  if (question.type === "mcq") {
    if (!Array.isArray(question.options) || question.options.length !== 5) {
      return `Soal pilihan ganda nomor ${index + 1} wajib memiliki 5 opsi A-E.`;
    }

    const labels = question.options.map((option) =>
      String(option.label || "").toUpperCase()
    );

    if (
      labels.length !== 5 ||
      OPTION_LABELS.some((label) => !labels.includes(label))
    ) {
      return `Label opsi soal nomor ${index + 1} harus A, B, C, D, dan E.`;
    }

    const correctCount = question.options.filter(
      (option) => option.isCorrect === true,
    ).length;

    if (correctCount !== 1) {
      return `Soal nomor ${index + 1} harus memiliki tepat satu jawaban benar.`;
    }

    for (const option of question.options) {
      if (
        typeof option.text !== "string" ||
        option.text.trim().length === 0 ||
        option.text.length > 10000
      ) {
        return `Teks opsi ${option.label} pada soal nomor ${index + 1} tidak valid.`;
      }

      if (!validMedia(option.media)) {
        return `Media opsi ${option.label} pada soal nomor ${index + 1} tidak valid.`;
      }
    }
  }

  if (question.type === "essay" && question.options?.length) {
    return `Soal esai nomor ${index + 1} tidak boleh memiliki opsi jawaban.`;
  }

  if (
    question.rubric !== undefined &&
    question.rubric !== null &&
    (
      typeof question.rubric !== "string" ||
      question.rubric.length > 10000
    )
  ) {
    return `Rubrik soal nomor ${index + 1} tidak valid.`;
  }

  return null;
}

Deno.serve(async (req: Request) => {
  const corsResponse = handleCors(req);
  if (corsResponse) return corsResponse;

  const origin = req.headers.get("origin");

  try {
    if (req.method !== "POST") {
      return withCors(
        errorResponse("Metode request tidak diizinkan.", 405),
        origin,
      );
    }

    const auth = await authenticateRequest(req);

    if (!auth?.success || !auth.user || !auth.user.isActive) {
      return withCors(
        errorResponse("Silakan login terlebih dahulu.", 401),
        origin,
      );
    }

    const profile = auth.user;
    const isAdmin = profile.role === "admin";
    const isTeacher = profile.role === "teacher";

    if (!isAdmin && !isTeacher) {
      return withCors(
        errorResponse("Anda tidak memiliki hak untuk mengimpor soal.", 403),
        origin,
      );
    }

    const body = await req.json();

    const { subjectId, questions } = body;

    if (!isUuid(subjectId)) {
      return withCors(
        errorResponse("ID mata pelajaran tidak valid.", 400),
        origin,
      );
    }

    if (
      !Array.isArray(questions) ||
      questions.length === 0 ||
      questions.length > MAX_QUESTIONS
    ) {
      return withCors(
        errorResponse(
          `Jumlah soal harus antara 1 sampai ${MAX_QUESTIONS}.`,
          400,
        ),
        origin,
      );
    }

    for (let i = 0; i < questions.length; i++) {
      const validationError = validateQuestion(questions[i], i);

      if (validationError) {
        return withCors(
          errorResponse(validationError, 400),
          origin,
        );
      }
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceRoleKey) {
      return withCors(
        errorResponse("Konfigurasi server belum lengkap.", 500),
        origin,
      );
    }

    const supabase = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      },
    );

    // Pastikan mata pelajaran tersedia.
    const { data: subject, error: subjectError } = await supabase
      .from("subjects")
      .select("id")
      .eq("id", subjectId)
      .maybeSingle();

    if (subjectError || !subject) {
      return withCors(
        errorResponse("Mata pelajaran tidak ditemukan.", 404),
        origin,
      );
    }

    // Guru hanya boleh mengelola bank soal mata pelajaran yang ditugaskan.
    if (isTeacher) {
      const { data: assignment, error: assignmentError } = await supabase
        .from("teacher_subjects")
        .select("subject_id")
        .eq("teacher_profile_id", profile.id)
        .eq("subject_id", subjectId)
        .maybeSingle();

      if (assignmentError || !assignment) {
        return withCors(
          errorResponse(
            "Anda tidak ditugaskan mengelola mata pelajaran ini.",
            403,
          ),
          origin,
        );
      }
    }

    const insertedQuestionIds: string[] = [];
    let importedCount = 0;

    for (const question of questions as QuestionInput[]) {
      const questionPayload = {
        subject_id: subjectId,
        question_type: question.type,
        question_text: question.text.trim(),
        question_media: question.media ? [{ url: question.media }] : [],
        points: question.points,
        essay_rubric: question.type === "essay"
          ? (question.rubric?.trim() ? { description: question.rubric.trim() } : null)
          : null,
        is_active: true,
        created_by: profile.id,
      };

      const { data: insertedQuestion, error: insertQuestionError } =
        await supabase
          .from("questions")
          .insert(questionPayload)
          .select("id")
          .single();

      if (insertQuestionError || !insertedQuestion) {
        // Hapus soal yang sudah dibuat dalam proses impor ini.
        if (insertedQuestionIds.length > 0) {
          await supabase
            .from("questions")
            .delete()
            .in("id", insertedQuestionIds);
        }

        return withCors(
          errorResponse(
            `Gagal menyimpan soal ke-${importedCount + 1}. Proses impor dibatalkan.`,
            500,
          ),
          origin,
        );
      }

      const questionId = insertedQuestion.id;
      insertedQuestionIds.push(questionId);

      if (question.type === "mcq") {
        const optionPayload = question.options!
          .map((option) => ({
            question_id: questionId,
            option_label: option.label.toUpperCase(),
            option_text: option.text.trim(),
            option_media: option.media ? [{ url: option.media }] : [],
            is_correct: option.isCorrect === true,
            sort_order: OPTION_LABELS.indexOf(
              option.label.toUpperCase(),
            ) + 1,
          }));

        const { error: optionError } = await supabase
          .from("question_options")
          .insert(optionPayload);

        if (optionError) {
          await supabase
            .from("questions")
            .delete()
            .in("id", insertedQuestionIds);

          return withCors(
            errorResponse(
              `Gagal menyimpan opsi soal ke-${importedCount + 1}. Proses impor dibatalkan.`,
              500,
            ),
            origin,
          );
        }
      }

      importedCount++;
    }

    // Catat aktivitas impor.
    await supabase
      .from("audit_logs")
      .insert({
        actor_profile_id: profile.id,
        action: "import_questions",
        entity_table: "questions",
        entity_id: null,
        details: {
          subject_id: subjectId,
          imported_count: importedCount,
          question_ids: insertedQuestionIds,
        },
      });

    return withCors(
      successResponse({
        importedCount,
        subjectId,
        message: `${importedCount} soal berhasil dimasukkan ke bank soal.`,
      }),
      origin,
    );
  } catch (error) {
    console.error("Import questions error:", error);

    return withCors(
      errorResponse("Terjadi kesalahan pada server saat mengimpor soal.", 500),
      origin,
    );
  }
});
