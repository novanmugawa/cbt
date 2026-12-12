
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  authenticateRequest,
} from "../_shared/auth.ts";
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

function jsonResponse(
  body: Record<string, unknown>,
  status = 200,
  origin = "",
) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...getCorsHeaders(origin),
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function errorResponse(
  message: string,
  status: number,
  origin = "",
) {
  return jsonResponse(
    {
      success: false,
      message,
      timestamp: new Date().toISOString(),
    },
    status,
    origin,
  );
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") ?? "";

  if (req.method === "OPTIONS") {
    const preflight = handleCors(req);
    if (preflight) return preflight;
  }

  if (req.method !== "POST") {
    return errorResponse(
      "Metode request tidak diizinkan.",
      405,
      origin,
    );
  }

  try {
    // 1. Autentikasi pengguna
    const auth = await authenticateRequest(req);

    if (!auth.success || !auth.user || !auth.user.isActive) {
      return errorResponse(
        "Sesi login tidak valid atau sudah berakhir.",
        401,
        origin,
      );
    }

    const userId = auth.user.id;
    const role = auth.user.role;

    if (!["admin", "teacher"].includes(role)) {
      return errorResponse(
        "Hanya admin dan guru yang dapat mengoreksi esai.",
        403,
        origin,
      );
    }

    // 2. Validasi request
    const contentLength = Number(
      req.headers.get("content-length") ?? 0,
    );

    if (contentLength > 20_000) {
      return errorResponse(
        "Ukuran data terlalu besar.",
        413,
        origin,
      );
    }

    const body = await req.json();

    const sessionId = String(body.sessionId ?? "").trim();
    const questionId = String(body.questionId ?? "").trim();
    const feedback =
      typeof body.feedback === "string"
        ? body.feedback.trim()
        : "";

    const awardedPoints = Number(body.awardedPoints);

    const uuidPattern =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

    if (
      !uuidPattern.test(sessionId) ||
      !uuidPattern.test(questionId)
    ) {
      return errorResponse(
        "ID sesi atau ID soal tidak valid.",
        400,
        origin,
      );
    }

    if (
      !Number.isFinite(awardedPoints) ||
      awardedPoints < 0
    ) {
      return errorResponse(
        "Nilai yang diberikan tidak valid.",
        400,
        origin,
      );
    }

    if (feedback.length > 3000) {
      return errorResponse(
        "Umpan balik maksimal 3.000 karakter.",
        400,
        origin,
      );
    }

    // 3. Ambil sesi ujian
    const { data: session, error: sessionError } =
      await supabaseAdmin
        .from("exam_sessions")
        .select(
          "id, exam_id, student_id, status, submitted_at",
        )
        .eq("id", sessionId)
        .maybeSingle();

    if (sessionError) {
      console.error("Session query:", sessionError);
      return errorResponse(
        "Gagal memeriksa sesi ujian.",
        500,
        origin,
      );
    }

    if (!session) {
      return errorResponse(
        "Sesi ujian tidak ditemukan.",
        404,
        origin,
      );
    }

    const finalStatuses = [
      "submitted",
      "auto_submitted",
      "expired",
    ];

    if (!finalStatuses.includes(session.status)) {
      return errorResponse(
        "Koreksi hanya dapat dilakukan setelah ujian selesai.",
        409,
        origin,
      );
    }

    // 4. Periksa mata pelajaran ujian
    const { data: exam, error: examError } =
      await supabaseAdmin
        .from("exams")
        .select("id, title, subject_id")
        .eq("id", session.exam_id)
        .maybeSingle();

    if (examError || !exam) {
      console.error("Exam query:", examError);
      return errorResponse(
        "Data ujian tidak ditemukan.",
        404,
        origin,
      );
    }

    // 5. Guru hanya boleh mengoreksi mapel yang ditugaskan
    if (role === "teacher") {
      const { data: assignment, error: assignmentError } =
        await supabaseAdmin
          .from("teacher_subjects")
          .select("teacher_profile_id")
          .eq("teacher_profile_id", userId)
          .eq("subject_id", exam.subject_id)
          .maybeSingle();

      if (assignmentError) {
        console.error("Teacher assignment:", assignmentError);
        return errorResponse(
          "Gagal memeriksa kewenangan guru.",
          500,
          origin,
        );
      }

      if (!assignment) {
        return errorResponse(
          "Anda tidak memiliki kewenangan mengoreksi mata pelajaran ini.",
          403,
          origin,
        );
      }
    }

    // 6. Pastikan soal termasuk dalam urutan soal sesi tersebut
    const { data: questionOrder, error: orderError } =
      await supabaseAdmin
        .from("exam_question_orders")
        .select("question_id")
        .eq("session_id", sessionId)
        .eq("question_id", questionId)
        .maybeSingle();

    if (orderError) {
      console.error("Question order:", orderError);
      return errorResponse(
        "Gagal memeriksa soal ujian.",
        500,
        origin,
      );
    }

    if (!questionOrder) {
      return errorResponse(
        "Soal tidak termasuk dalam sesi ujian peserta ini.",
        403,
        origin,
      );
    }

    // 7. Pastikan soal benar-benar bertipe esai
    const { data: question, error: questionError } =
      await supabaseAdmin
        .from("questions")
        .select("id, subject_id, question_type, points")
        .eq("id", questionId)
        .maybeSingle();

    if (questionError || !question) {
      console.error("Question query:", questionError);
      return errorResponse(
        "Soal tidak ditemukan.",
        404,
        origin,
      );
    }

    if (question.question_type !== "essay") {
      return errorResponse(
        "Soal ini bukan soal esai.",
        400,
        origin,
      );
    }

    if (question.subject_id !== exam.subject_id) {
      return errorResponse(
        "Mata pelajaran soal tidak sesuai dengan ujian.",
        400,
        origin,
      );
    }

    const maximumPoints = Number(question.points);

    if (awardedPoints > maximumPoints) {
      return errorResponse(
        `Nilai maksimal soal ini adalah ${maximumPoints}.`,
        400,
        origin,
      );
    }

    // 8. Pastikan jawaban peserta tersedia
    const { data: answer, error: answerError } =
      await supabaseAdmin
        .from("exam_answers")
        .select("id, answer_data")
        .eq("session_id", sessionId)
        .eq("question_id", questionId)
        .maybeSingle();

    if (answerError) {
      console.error("Answer query:", answerError);
      return errorResponse(
        "Gagal mengambil jawaban peserta.",
        500,
        origin,
      );
    }

    if (!answer) {
      return errorResponse(
        "Jawaban esai peserta belum tersedia.",
        404,
        origin,
      );
    }

    // 9. Simpan hasil koreksi
    const { error: updateAnswerError } =
      await supabaseAdmin
        .from("exam_answers")
        .update({
          awarded_points: awardedPoints,
          graded_by: userId,
          graded_at: new Date().toISOString(),
          teacher_feedback: feedback || null,
        })
        .eq("id", answer.id);

    if (updateAnswerError) {
      console.error("Update answer:", updateAnswerError);
      return errorResponse(
        "Gagal menyimpan hasil koreksi.",
        500,
        origin,
      );
    }

    // 10. Ambil seluruh soal yang diberikan pada sesi ini
    const { data: questionOrders, error: allOrdersError } =
      await supabaseAdmin
        .from("exam_question_orders")
        .select("question_id")
        .eq("session_id", sessionId);

    if (allOrdersError) {
      console.error("All question orders:", allOrdersError);
      return errorResponse(
        "Koreksi tersimpan, tetapi perhitungan nilai gagal.",
        500,
        origin,
      );
    }

    const questionIds = (questionOrders ?? []).map(
      (item) => item.question_id,
    );

    if (questionIds.length === 0) {
      return errorResponse(
        "Daftar soal sesi ujian kosong.",
        500,
        origin,
      );
    }

    // 11. Ambil tipe dan poin maksimal seluruh soal
    const { data: allQuestions, error: allQuestionsError } =
      await supabaseAdmin
        .from("questions")
        .select("id, question_type, points")
        .in("id", questionIds);

    if (allQuestionsError) {
      console.error("All questions:", allQuestionsError);
      return errorResponse(
        "Gagal menghitung nilai maksimal.",
        500,
        origin,
      );
    }

    // 12. Ambil seluruh jawaban final peserta
    const { data: allAnswers, error: allAnswersError } =
      await supabaseAdmin
        .from("exam_answers")
        .select(
          "question_id, awarded_points, graded_at",
        )
        .eq("session_id", sessionId);

    if (allAnswersError) {
      console.error("All answers:", allAnswersError);
      return errorResponse(
        "Koreksi tersimpan, tetapi perhitungan nilai gagal.",
        500,
        origin,
      );
    }

    const questionMap = new Map(
      (allQuestions ?? []).map((item) => [
        item.id,
        item,
      ]),
    );

    const answerMap = new Map(
      (allAnswers ?? []).map((item) => [
        item.question_id,
        item,
      ]),
    );

    let mcqScore = 0;
    let essayScore = 0;
    let maxScore = 0;
    let essayCount = 0;
    let gradedEssayCount = 0;

    for (const id of questionIds) {
      const item = questionMap.get(id);

      if (!item) continue;

      const points = Number(item.points ?? 0);
      maxScore += points;

      const participantAnswer = answerMap.get(id);

      if (item.question_type === "mcq") {
        mcqScore += Number(
          participantAnswer?.awarded_points ?? 0,
        );
      }

      if (item.question_type === "essay" && participantAnswer) {
        // Hanya jawaban esai yang benar-benar dikirim yang masuk antrean koreksi.
        // Soal esai kosong/tidak dijawab tidak boleh membuat hasil tertahan selamanya.
        essayCount++;

        if (
          participantAnswer.graded_at &&
          participantAnswer.awarded_points !== null
        ) {
          gradedEssayCount++;
        }

        essayScore += Number(participantAnswer.awarded_points ?? 0);
      }
    }

    const totalScore = mcqScore + essayScore;

    const essayGraded =
      essayCount === 0 ||
      gradedEssayCount === essayCount;

    // 13. Simpan / perbarui rekap hasil ujian
    const { error: resultError } =
      await supabaseAdmin
        .from("exam_results")
        .upsert(
          {
            session_id: sessionId,
            mcq_score: mcqScore,
            essay_score: essayScore,
            total_score: totalScore,
            max_score: maxScore,
            essay_graded: essayGraded,
            finalized_at: essayGraded
              ? new Date().toISOString()
              : null,
            updated_at: new Date().toISOString(),
          },
          {
            onConflict: "session_id",
          },
        );

    if (resultError) {
      console.error("Update result:", resultError);
      return errorResponse(
        "Koreksi tersimpan, tetapi rekap nilai gagal diperbarui. Silakan lakukan koreksi ulang untuk sinkronisasi.",
        500,
        origin,
      );
    }

    // 14. Catat aktivitas koreksi
    const { error: auditError } =
      await supabaseAdmin
        .from("audit_logs")
        .insert({
          actor_profile_id: userId,
          action: "grade_essay",
          entity_table: "exam_answers",
          entity_id: answer.id,
          details: {
            session_id: sessionId,
            exam_id: session.exam_id,
            question_id: questionId,
            student_id: session.student_id,
            awarded_points: awardedPoints,
            maximum_points: maximumPoints,
          },
        });

    if (auditError) {
      // Nilai sudah tersimpan; kegagalan audit dicatat di log server.
      console.error("Audit log insert:", auditError);
    }

    return jsonResponse(
      {
        success: true,
        message: "Koreksi esai berhasil disimpan.",
        data: {
          sessionId,
          questionId,
          awardedPoints,
          maximumPoints,
          feedback,
          result: {
            mcqScore,
            essayScore,
            totalScore,
            maxScore,
            essayGraded,
            gradedEssayCount,
            essayCount,
          },
        },
        timestamp: new Date().toISOString(),
      },
      200,
      origin,
    );
  } catch (error) {
    console.error("Exam grading error:", error);

    return errorResponse(
      "Terjadi kesalahan pada server saat mengoreksi esai.",
      500,
      origin,
    );
  }
});
