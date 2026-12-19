
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { authenticateRequest } from "../_shared/auth.ts";
import {
  getCorsHeaders,
  handleCors,
} from "../_shared/cors.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get(
  "SUPABASE_SERVICE_ROLE_KEY",
)!;

const supabaseAdmin = createClient(
  SUPABASE_URL,
  SUPABASE_SERVICE_ROLE_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  },
);

type SubmittedAnswer = {
  questionId: string;
  answerData: {
    selected_option_id?: string;
    text?: string;
  };
  isDoubtful?: boolean;
};

function response(
  data: Record<string, unknown>,
  status: number,
  origin: string | null,
) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...getCorsHeaders(origin ?? ""),
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
      .test(value)
  );
}

function isValidAnswerData(
  value: unknown,
): value is SubmittedAnswer["answerData"] {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }

  const data = value as Record<string, unknown>;

  return (
    Object.keys(data).every((key) =>
      ["selected_option_id", "text"].includes(key)
    ) &&
    (
      data.selected_option_id === undefined ||
      isUuid(data.selected_option_id)
    ) &&
    (
      data.text === undefined ||
      (
        typeof data.text === "string" &&
        data.text.length <= 20000
      )
    )
  );
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");

  const corsResponse = handleCors(req);
  if (corsResponse) return corsResponse;

  if (req.method !== "POST") {
    return response(
      { success: false, message: "Metode tidak diizinkan." },
      405,
      origin,
    );
  }

  try {
    // ---------------------------------------------------------
    // 1. AUTHENTICATION
    // ---------------------------------------------------------
    const auth = await authenticateRequest(req);

    if (!auth.success || !auth.user) {
      return response(
        { success: false, message: "Sesi login tidak valid." },
        401,
        origin,
      );
    }

    if (auth.user.role !== "student" || !auth.user.isActive) {
      return response(
        { success: false, message: "Hanya peserta yang dapat mengirim jawaban." },
        403,
        origin,
      );
    }

    // ---------------------------------------------------------
    // 2. VALIDATE REQUEST
    // ---------------------------------------------------------
    const body = await req.json().catch(() => null);

    if (
      !body ||
      !isUuid(body.sessionId) ||
      !Array.isArray(body.answers)
    ) {
      return response(
        { success: false, message: "Data pengiriman jawaban tidak valid." },
        400,
        origin,
      );
    }

    if (body.answers.length > 200) {
      return response(
        { success: false, message: "Jumlah jawaban melebihi batas." },
        400,
        origin,
      );
    }

    const answers = body.answers as SubmittedAnswer[];

    const seenQuestions = new Set<string>();

    for (const answer of answers) {
      if (
        !answer ||
        !isUuid(answer.questionId) ||
        !isValidAnswerData(answer.answerData)
      ) {
        return response(
          { success: false, message: "Format jawaban tidak valid." },
          400,
          origin,
        );
      }

      if (seenQuestions.has(answer.questionId)) {
        return response(
          { success: false, message: "Terdapat soal duplikat dalam pengiriman." },
          400,
          origin,
        );
      }

      seenQuestions.add(answer.questionId);
    }

    // ---------------------------------------------------------
    // 3. FIND STUDENT
    // ---------------------------------------------------------
    const { data: student, error: studentError } =
      await supabaseAdmin
        .from("students")
        .select("id, profile_id, is_active")
        .eq("profile_id", auth.user.id)
        .maybeSingle();

    if (studentError || !student || !student.is_active) {
      return response(
        { success: false, message: "Data peserta tidak ditemukan atau tidak aktif." },
        403,
        origin,
      );
    }

    // ---------------------------------------------------------
    // 4. VERIFY EXAM SESSION
    // ---------------------------------------------------------
    const { data: session, error: sessionError } =
      await supabaseAdmin
        .from("exam_sessions")
        .select(`
          id,
          exam_id,
          student_id,
          status,
          deadline_at,
          submitted_at,
          exams(show_result_immediately)
        `)
        .eq("id", body.sessionId)
        .eq("student_id", student.id)
        .maybeSingle();

    if (sessionError) {
      console.error("Session lookup:", sessionError);

      return response(
        { success: false, message: "Gagal memeriksa sesi ujian." },
        500,
        origin,
      );
    }

    if (!session) {
      return response(
        { success: false, message: "Sesi ujian tidak ditemukan." },
        404,
        origin,
      );
    }

    const resultVisible = Array.isArray(session.exams)
      ? session.exams[0]?.show_result_immediately === true
      : (session.exams as { show_result_immediately?: boolean } | null)?.show_result_immediately === true;

    if (session.status === "submitted" ||
        session.status === "auto_submitted") {
      // Permintaan ulang setelah koneksi terputus harus tetap dianggap
      // berhasil, bukan membuat peserta mengira jawabannya belum terkirim.
      const { data: existingResult, error: existingResultError } =
        await supabaseAdmin
          .from("exam_results")
          .select("session_id, mcq_score, essay_score, total_score, max_score, essay_graded")
          .eq("session_id", session.id)
          .maybeSingle();

      if (existingResultError) {
        console.error("Existing result lookup:", existingResultError);
      }

      return response(
        {
          success: true,
          submitted: true,
          code: "ALREADY_SUBMITTED",
          message: "Jawaban telah dikirim sebelumnya.",
          submittedAt: session.submitted_at,
          sessionId: session.id,
          resultAvailable: resultVisible,
          result: resultVisible && existingResult
            ? {
              sessionId: existingResult.session_id,
              mcqScore: existingResult.mcq_score,
              essayScore: existingResult.essay_score,
              totalScore: existingResult.total_score,
              maxScore: existingResult.max_score,
              essayGraded: existingResult.essay_graded,
            }
            : null,
        },
        200,
        origin,
      );
    }

    if (session.status !== "started") {
      return response(
        {
          success: false,
          message: "Sesi ujian tidak dapat menerima jawaban.",
          status: session.status,
        },
        409,
        origin,
      );
    }

    // ---------------------------------------------------------
    // 6. GET QUESTIONS ASSIGNED TO THIS SESSION
    // ---------------------------------------------------------
    const { data: questionOrders, error: orderError } =
      await supabaseAdmin
        .from("exam_question_orders")
        .select("question_id")
        .eq("session_id", session.id);

    if (orderError || !questionOrders?.length) {
      console.error("Question order lookup:", orderError);

      return response(
        { success: false, message: "Daftar soal sesi tidak ditemukan." },
        400,
        origin,
      );
    }

    const questionIds = questionOrders.map(
      (item) => item.question_id,
    );

    // Peserta hanya boleh mengirim jawaban untuk soal
    // yang memang diberikan pada sesi tersebut.
    for (const answer of answers) {
      if (!questionIds.includes(answer.questionId)) {
        return response(
          {
            success: false,
            message: "Terdapat jawaban untuk soal di luar sesi ujian.",
          },
          400,
          origin,
        );
      }
    }

    // ---------------------------------------------------------
    // 7. VALIDATE QUESTION TYPES AND BUILD ATOMIC RPC PAYLOAD
    // ---------------------------------------------------------
    const { data: questions, error: questionError } =
      await supabaseAdmin
        .from("questions")
        .select("id, question_type")
        .in("id", questionIds);

    if (questionError || !questions) {
      console.error("Question lookup:", questionError);

      return response(
        { success: false, message: "Gagal membaca data soal." },
        500,
        origin,
      );
    }

    const questionMap = new Map(
      questions.map((question) => [question.id, question]),
    );

    const rpcAnswers: Array<Record<string, unknown>> = [];

    for (const submitted of answers) {
      const question = questionMap.get(submitted.questionId);

      if (!question) {
        return response(
          { success: false, message: "Data soal sesi tidak lengkap." },
          500,
          origin,
        );
      }

      // Bentuk data penilaian dibuat ulang di server. Jangan percaya
      // properti "answer" dari browser karena dapat dimanipulasi untuk
      // menunjuk pilihan benar yang berbeda dari pilihan yang disimpan.
      if (question.question_type === "mcq") {
        const selectedOptionId = submitted.answerData.selected_option_id;

        if (!selectedOptionId || submitted.answerData.text !== undefined) {
          return response(
            { success: false, message: "Format jawaban pilihan ganda tidak valid." },
            400,
            origin,
          );
        }

        rpcAnswers.push({
          questionId: submitted.questionId,
          answerData: {
            selected_option_id: selectedOptionId,
          },
          answer: {
            optionId: selectedOptionId,
          },
          isDoubtful: submitted.isDoubtful === true,
        });
      } else if (question.question_type === "essay") {
        const essayText = submitted.answerData.text;

        if (
          typeof essayText !== "string" ||
          submitted.answerData.selected_option_id !== undefined
        ) {
          return response(
            { success: false, message: "Format jawaban esai tidak valid." },
            400,
            origin,
          );
        }

        rpcAnswers.push({
          questionId: submitted.questionId,
          answerData: {
            text: essayText.trim(),
          },
          answer: {
            text: essayText.trim(),
          },
          isDoubtful: submitted.isDoubtful === true,
        });
      } else {
        return response(
          { success: false, message: "Jenis soal tidak dikenali." },
          400,
          origin,
        );
      }
    }


    // ---------------------------------------------------------
    // 8. SUBMIT ALL ANSWERS IN ONE DATABASE TRANSACTION
    // ---------------------------------------------------------

    // Validasi deadline tetap dilakukan, tetapi keputusan apakah
    // ujian sudah berakhir sepenuhnya ditentukan oleh database.
    const deadline = session.deadline_at
      ? new Date(session.deadline_at)
      : null;

    if (!deadline || Number.isNaN(deadline.getTime())) {
      return response(
        {
          success: false,
          message: "Batas waktu sesi tidak valid. Hubungi proktor.",
        },
        500,
        origin,
      );
    }

    // Kirim sebagai manual. Fungsi SQL akan menentukan status akhir:
    // submitted atau auto_submitted berdasarkan jam database.
    // Jawaban lokal dari IndexedDB tetap dapat diproses meskipun
    // dikirim setelah deadline.
    const { data: submitResult, error: submitError } =
      await supabaseAdmin.rpc("submit_exam_answers_atomic", {
        p_session_id: session.id,
        p_actor_profile_id: auth.user.id,
        p_answers: rpcAnswers,
        p_submit_type: "manual",
      });

    if (submitError || !submitResult?.success) {
      console.error("Atomic exam submission error:", submitError);

      return response(
        {
          success: false,
          message: submitError?.message?.includes(
            "Waktu asesmen telah berakhir",
          )
            ? "Waktu ujian telah berakhir. Silakan kirim ulang jawaban agar diproses sebagai pengumpulan otomatis."
            : "Jawaban belum berhasil dikirim. Silakan coba kembali.",
        },
        409,
        origin,
      );
    }

    // Ambil waktu dan status pengumpulan yang ditetapkan database.
    const { data: completedSession, error: completedSessionError } =
      await supabaseAdmin
        .from("exam_sessions")
        .select("submitted_at, status")
        .eq("id", session.id)
        .maybeSingle();

    if (completedSessionError) {
      console.error(
        "Submitted session lookup:",
        completedSessionError,
      );
    }

    const submittedAt =
      completedSession?.submitted_at ??
      new Date().toISOString();

    // Status database menjadi sumber kebenaran.
    const finalStatus =
      completedSession?.status ?? submitResult.status;

    const publicResult = resultVisible
      ? {
        sessionId: session.id,
        status: finalStatus,
        mcqScore: submitResult.mcqScore,
        essayScore: submitResult.essayScore,
        totalScore: submitResult.totalScore,
        maxScore: submitResult.maxScore,
        essayGraded: submitResult.essayGraded,
        questionCount: submitResult.questionCount,
      }
      : null;

    const safeRpcResult = resultVisible
      ? {
        ...submitResult,
        status: finalStatus,
      }
      : {
        success: true,
        status: finalStatus,
        essayGraded: submitResult.essayGraded,
        questionCount: submitResult.questionCount,
        resultAvailable: false,
      };

    // Nilai hanya dikirim jika admin mengizinkan hasil langsung.
    return response(
      {
        success: true,
        submitted: true,
        submittedAt,
        sessionId: session.id,
        message: finalStatus === "auto_submitted"
          ? "Waktu ujian berakhir. Jawaban yang diterima telah diproses."
          : "Jawaban berhasil dikirim.",
        resultAvailable: resultVisible,
        result: publicResult,
        data: {
          sessionId: session.id,
          status: finalStatus,
          submittedAt,
          answerCount: rpcAnswers.length,
          result: safeRpcResult,
        },
      },
      200,
      origin,
    );

      } catch (error) {
    console.error("Exam submission error:", error);

    return response(
      {
        success: false,
        message: "Terjadi kesalahan saat mengirim jawaban.",
      },
      500,
      origin,
    );
  }
});
