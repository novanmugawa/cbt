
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

  if (req.method === "OPTIONS") {
    return handleCors(req);
  }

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

    if (auth.user.role !== "student") {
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
          submitted_at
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
          result: existingResult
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

    if (session.status !== "in_progress") {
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
    // 5. CHECK DEADLINE
    // ---------------------------------------------------------
    const now = new Date();
    const deadline = new Date(session.deadline_at);

    const isExpired = now.getTime() >= deadline.getTime();

    // Jika waktu sudah habis, jawaban yang diterima diproses
    // sebagai pengumpulan otomatis.
    const finalStatus = isExpired
      ? "auto_submitted"
      : "submitted";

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
    // 7. LOAD QUESTION DATA
    // ---------------------------------------------------------
    const { data: questions, error: questionError } =
      await supabaseAdmin
        .from("questions")
        .select("id, question_type, points")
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
      questions.map((question) => [
        question.id,
        question,
      ]),
    );

    // ---------------------------------------------------------
    // 8. LOAD OPTIONS FOR MCQ QUESTIONS
    // ---------------------------------------------------------
    const mcqIds = questions
      .filter((question) => question.question_type === "multiple_choice")
      .map((question) => question.id);

    let options: Array<{
      id: string;
      question_id: string;
      is_correct: boolean;
    }> = [];

    if (mcqIds.length > 0) {
      const { data, error: optionError } =
        await supabaseAdmin
          .from("question_options")
          .select("id, question_id, is_correct")
          .in("question_id", mcqIds);

      if (optionError || !data) {
        console.error("Option lookup:", optionError);

        return response(
          { success: false, message: "Gagal membaca pilihan jawaban." },
          500,
          origin,
        );
      }

      options = data;
    }

    const optionMap = new Map(
      options.map((option) => [
        option.id,
        option,
      ]),
    );

    // ---------------------------------------------------------
    // 9. PREPARE FINAL ANSWERS
    // ---------------------------------------------------------
    const answerRows: Array<Record<string, unknown>> = [];

    let mcqScore = 0;
    let maxScore = 0;
    let essayCount = 0;

    for (const questionId of questionIds) {
      const question = questionMap.get(questionId);

      if (!question) {
        return response(
          { success: false, message: "Data soal sesi tidak lengkap." },
          500,
          origin,
        );
      }

      const points = Number(question.points ?? 0);

      if (!Number.isFinite(points) || points < 0) {
        return response(
          { success: false, message: "Konfigurasi nilai soal tidak valid." },
          500,
          origin,
        );
      }

      maxScore += points;

      const submitted = answers.find(
        (item) => item.questionId === questionId,
      );

      // Jawaban kosong tidak dibuat sebagai jawaban baru.
      if (!submitted) {
        if (question.question_type === "essay") {
          essayCount++;
        }

        continue;
      }

      const answerData = submitted.answerData;

      if (question.question_type === "multiple_choice") {
        const selectedOptionId = answerData.selected_option_id;

        if (!selectedOptionId) {
          return response(
            { success: false, message: "Pilihan jawaban belum dipilih." },
            400,
            origin,
          );
        }

        const selectedOption = optionMap.get(selectedOptionId);

        if (
          !selectedOption ||
          selectedOption.question_id !== questionId
        ) {
          return response(
            { success: false, message: "Pilihan jawaban tidak sesuai dengan soal." },
            400,
            origin,
          );
        }

        const correct = selectedOption.is_correct;
        const awardedPoints = correct ? points : 0;

        mcqScore += awardedPoints;

        answerRows.push({
          session_id: session.id,
          question_id: questionId,
          answer_data: {
            selected_option_id: selectedOptionId,
          },
          is_doubtful: submitted.isDoubtful === true,
          is_correct: correct,
          awarded_points: awardedPoints,
          submitted_at: now.toISOString(),
        });
      } else if (question.question_type === "essay") {
        const essayText = answerData.text;

        if (typeof essayText !== "string") {
          return response(
            { success: false, message: "Format jawaban esai tidak valid." },
            400,
            origin,
          );
        }

        essayCount++;

        answerRows.push({
          session_id: session.id,
          question_id: questionId,
          answer_data: {
            text: essayText.trim(),
          },
          is_doubtful: submitted.isDoubtful === true,
          is_correct: null,
          awarded_points: null,
          submitted_at: now.toISOString(),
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
    // 10. SAVE ANSWERS
    // ---------------------------------------------------------
    if (answerRows.length > 0) {
      const { error: saveError } = await supabaseAdmin
        .from("exam_answers")
        .upsert(answerRows, {
          onConflict: "session_id,question_id",
        });

      if (saveError) {
        console.error("Save answers error:", saveError);

        return response(
          {
            success: false,
            message: "Gagal menyimpan jawaban. Silakan coba kembali.",
          },
          500,
          origin,
        );
      }
    }

    // ---------------------------------------------------------
    // 11. UPDATE SESSION STATUS
    // ---------------------------------------------------------
    const submittedAt = now.toISOString();

    const { data: updatedSession, error: updateSessionError } =
      await supabaseAdmin
        .from("exam_sessions")
        .update({
          status: finalStatus,
          submitted_at: submittedAt,
          updated_at: submittedAt,
        })
        .eq("id", session.id)
        .eq("student_id", student.id)
        .eq("status", "in_progress")
        .select("id, status, submitted_at")
        .maybeSingle();

    if (updateSessionError || !updatedSession) {
      console.error("Update session error:", updateSessionError);

      return response(
        {
          success: false,
          message: "Jawaban tersimpan, tetapi status sesi belum berhasil diperbarui. Hubungi proktor.",
        },
        500,
        origin,
      );
    }

    // ---------------------------------------------------------
    // 12. CREATE INITIAL EXAM RESULT
    // ---------------------------------------------------------
    const hasEssay = essayCount > 0;

    const { error: resultError } = await supabaseAdmin
      .from("exam_results")
      .upsert(
        {
          session_id: session.id,
          mcq_score: mcqScore,
          essay_score: 0,
          total_score: mcqScore,
          max_score: maxScore,
          essay_graded: !hasEssay,
          finalized_at: hasEssay ? null : submittedAt,
          updated_at: submittedAt,
        },
        {
          onConflict: "session_id",
        },
      );

    if (resultError) {
      console.error("Create result error:", resultError);

      return response(
        {
          success: false,
          message: "Jawaban terkirim, tetapi rekap nilai belum berhasil dibuat. Hubungi administrator.",
          sessionId: session.id,
        },
        500,
        origin,
      );
    }

    // ---------------------------------------------------------
    // 13. AUDIT LOG
    // ---------------------------------------------------------
    const { error: auditError } = await supabaseAdmin
      .from("audit_logs")
      .insert({
        actor_profile_id: auth.user.id,
        action: "exam_submitted",
        entity_table: "exam_sessions",
        entity_id: session.id,
        details: {
          exam_id: session.exam_id,
          answer_count: answerRows.length,
          mcq_score: mcqScore,
          max_score: maxScore,
          final_status: finalStatus,
        },
      });

    if (auditError) {
      // Audit gagal tidak membatalkan jawaban yang sudah tersimpan.
      console.error("Audit log error:", auditError);
    }

    // ---------------------------------------------------------
    // 14. RESPONSE
    // ---------------------------------------------------------
    return response(
      {
        success: true,
        message: isExpired
          ? "Waktu ujian berakhir. Jawaban yang diterima telah diproses."
          : "Jawaban berhasil dikirim.",
        submitted: true,
        submittedAt,
        result: {
          sessionId: session.id,
          status: finalStatus,
          mcqScore,
          maxScore,
          essayCount,
          needsEssayGrading: hasEssay,
          resultStatus: hasEssay
            ? "waiting_for_teacher"
            : "completed",
        },
        data: {
          sessionId: session.id,
          status: finalStatus,
          submittedAt,
          answerCount: answerRows.length,
          mcqScore,
          maxScore,
          essayCount,
          needsEssayGrading: hasEssay,
          resultStatus: hasEssay
            ? "waiting_for_teacher"
            : "completed",
        },
      },
      200,
      origin,
    );
  } catch (error) {
    console.error("Exam submit error:", error);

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
