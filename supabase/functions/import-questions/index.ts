
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  getCorsHeaders,
  handleCors,
} from "../_shared/cors.ts";

type QuestionOption = {
  label: string;
  text: string;
  media?: string | null;
};

type QuestionImport = {
  question_type: "mcq" | "essay";
  question_text: string;
  question_media?: string | null;
  points?: number;
  essay_rubric?: string | null;
  correct_option?: string;
  options?: QuestionOption[];
};

const MAX_QUESTIONS = 1000;
const MAX_TEXT_LENGTH = 20000;
const OPTION_LABELS = ["A", "B", "C", "D", "E"];

function jsonResponse(
  body: Record<string, unknown>,
  status: number,
  headers: HeadersInit,
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...Object.fromEntries(new Headers(headers).entries()),
      "Content-Type": "application/json",
    },
  });
}

function cleanText(value: unknown, maxLength = MAX_TEXT_LENGTH) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLength);
}

function isValidMedia(value: unknown): boolean {
  if (value === null || value === undefined || value === "") {
    return true;
  }

  if (typeof value !== "string" || value.length > 1000) {
    return false;
  }

  // Media hanya boleh berupa URL HTTPS atau path Storage.
  if (value.startsWith("https://")) return true;
  if (value.startsWith("questions/")) return true;

  return false;
}

function validateQuestion(
  question: QuestionImport,
  index: number,
): string | null {
  if (!question || typeof question !== "object") {
    return `Soal nomor ${index + 1} tidak valid.`;
  }

  if (!["mcq", "essay"].includes(question.question_type)) {
    return `Tipe soal nomor ${index + 1} harus mcq atau essay.`;
  }

  if (
    !cleanText(question.question_text) ||
    cleanText(question.question_text).length < 3
  ) {
    return `Teks soal nomor ${index + 1} belum diisi.`;
  }

  const points = question.points ?? 1;

  if (
    typeof points !== "number" ||
    !Number.isFinite(points) ||
    points <= 0 ||
    points > 100
  ) {
    return `Poin soal nomor ${index + 1} tidak valid.`;
  }

  if (!isValidMedia(question.question_media)) {
    return `Media soal nomor ${index + 1} tidak valid.`;
  }

  if (question.question_type === "mcq") {
    if (!Array.isArray(question.options)) {
      return `Pilihan jawaban soal nomor ${index + 1} belum diisi.`;
    }

    if (question.options.length !== 5) {
      return `Soal nomor ${index + 1} harus memiliki 5 pilihan A-E.`;
    }

    const labels = question.options.map((option) =>
      String(option.label || "").toUpperCase()
    );

    if (
      !OPTION_LABELS.every((label) => labels.includes(label)) ||
      new Set(labels).size !== 5
    ) {
      return `Label pilihan soal nomor ${index + 1} harus A, B, C, D, E.`;
    }

    if (
      !OPTION_LABELS.includes(
        String(question.correct_option || "").toUpperCase(),
      )
    ) {
      return `Kunci jawaban soal nomor ${index + 1} tidak valid.`;
    }

    for (const option of question.options) {
      if (!cleanText(option.text)) {
        return `Teks pilihan jawaban soal nomor ${index + 1} belum lengkap.`;
      }

      if (!isValidMedia(option.media)) {
        return `Media pilihan soal nomor ${index + 1} tidak valid.`;
      }
    }
  }

  if (question.question_type === "essay" && question.options?.length) {
    return `Soal esai nomor ${index + 1} tidak boleh memiliki pilihan jawaban.`;
  }

  return null;
}

Deno.serve(async (req: Request) => {
  const corsResponse = handleCors(req);
  if (corsResponse) return corsResponse;

  const headers = getCorsHeaders(req.headers.get("origin"));

  if (req.method !== "POST") {
    return jsonResponse(
      { success: false, message: "Metode request tidak diizinkan." },
      405,
      headers,
    );
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !serviceRoleKey) {
      throw new Error("Konfigurasi Supabase belum lengkap.");
    }

    const authorization = req.headers.get("Authorization");

    if (!authorization?.startsWith("Bearer ")) {
      return jsonResponse(
        { success: false, message: "Token login tidak ditemukan." },
        401,
        headers,
      );
    }

    const token = authorization.replace("Bearer ", "").trim();

    const supabase = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    // Verifikasi identitas pengguna.
    const { data: userData, error: userError } =
      await supabase.auth.getUser(token);

    if (userError || !userData.user) {
      return jsonResponse(
        { success: false, message: "Sesi login tidak valid." },
        401,
        headers,
      );
    }

    // Hanya admin yang boleh mengimpor soal.
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("id, role, is_active")
      .eq("id", userData.user.id)
      .maybeSingle();

    if (
      profileError ||
      !profile ||
      profile.role !== "admin" ||
      profile.is_active !== true
    ) {
      return jsonResponse(
        { success: false, message: "Akses hanya untuk administrator." },
        403,
        headers,
      );
    }

    const body = await req.json();

    const examId = String(body.examId || "").trim();
    const questions = body.questions;

    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
        .test(examId)
    ) {
      return jsonResponse(
        { success: false, message: "ID ujian tidak valid." },
        400,
        headers,
      );
    }

    if (!Array.isArray(questions) || questions.length === 0) {
      return jsonResponse(
        { success: false, message: "Data soal belum dikirim." },
        400,
        headers,
      );
    }

    if (questions.length > MAX_QUESTIONS) {
      return jsonResponse(
        {
          success: false,
          message: `Maksimal ${MAX_QUESTIONS} soal dalam satu proses impor.`,
        },
        400,
        headers,
      );
    }

    // Pastikan ujian tersedia.
    const { data: exam, error: examError } = await supabase
      .from("exams")
      .select("id, title")
      .eq("id", examId)
      .maybeSingle();

    if (examError || !exam) {
      return jsonResponse(
        { success: false, message: "Data ujian tidak ditemukan." },
        404,
        headers,
      );
    }

    // Validasi seluruh data sebelum menyimpan.
    const validationErrors: string[] = [];

    for (let i = 0; i < questions.length; i++) {
      const error = validateQuestion(questions[i], i);

      if (error) {
        validationErrors.push(error);
      }
    }

    if (validationErrors.length > 0) {
      return jsonResponse(
        {
          success: false,
          message: "Terdapat data soal yang belum valid.",
          errors: validationErrors.slice(0, 100),
          total_errors: validationErrors.length,
        },
        400,
        headers,
      );
    }

    let successCount = 0;
    const failedRows: Array<{
      number: number;
      message: string;
    }> = [];

    // Simpan soal satu per satu agar kesalahan satu soal
    // tidak otomatis menggagalkan seluruh proses impor.
    for (let i = 0; i < questions.length; i++) {
      const question = questions[i] as QuestionImport;

      const questionPayload = {
        exam_id: examId,
        question_type: question.question_type,
        question_text: cleanText(question.question_text),
        question_media: question.question_media || null,
        points: question.points ?? 1,
        essay_rubric:
          question.question_type === "essay"
            ? cleanText(question.essay_rubric, 5000) || null
            : null,
        is_active: true,
      };

      const { data: savedQuestion, error: insertError } =
        await supabase
          .from("questions")
          .insert(questionPayload)
          .select("id")
          .single();

      if (insertError || !savedQuestion) {
        failedRows.push({
          number: i + 1,
          message: "Gagal menyimpan data soal.",
        });
        continue;
      }

      // Simpan opsi jawaban untuk soal pilihan ganda.
      if (question.question_type === "mcq") {
        const optionPayload = (question.options || []).map((option) => {
          const label = option.label.toUpperCase();

          return {
            question_id: savedQuestion.id,
            option_label: label,
            option_text: cleanText(option.text),
            option_media: option.media || null,
            is_correct:
              label === question.correct_option?.toUpperCase(),
            sort_order: OPTION_LABELS.indexOf(label) + 1,
          };
        });

        const { error: optionError } = await supabase
          .from("question_options")
          .insert(optionPayload);

        if (optionError) {
          // Hapus soal jika penyimpanan pilihan gagal.
          await supabase
            .from("questions")
            .delete()
            .eq("id", savedQuestion.id);

          failedRows.push({
            number: i + 1,
            message: "Gagal menyimpan pilihan jawaban.",
          });

          continue;
        }
      }

      successCount++;
    }

    return jsonResponse(
      {
        success: failedRows.length === 0,
        message:
          failedRows.length === 0
            ? "Impor soal berhasil."
            : "Impor selesai dengan beberapa soal gagal.",
        exam: {
          id: exam.id,
          title: exam.title,
        },
        summary: {
          total: questions.length,
          imported: successCount,
          failed: failedRows.length,
        },
        failed_rows: failedRows,
      },
      200,
      headers,
    );
  } catch (error) {
    console.error("IMPORT QUESTIONS ERROR:", error);

    return jsonResponse(
      {
        success: false,
        message: "Terjadi kesalahan saat mengimpor soal.",
      },
      500,
      headers,
    );
  }
});
