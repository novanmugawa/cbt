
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

    // 8. Koreksi, hitung ulang rekap, dan audit dalam satu transaksi database
    const { data: gradeResult, error: gradeError } =
      await supabaseAdmin.rpc("grade_essay_atomic", {
        p_session_id: sessionId,
        p_question_id: questionId,
        p_awarded_points: awardedPoints,
        p_feedback: feedback || null,
        p_actor_profile_id: userId,
      });

    if (gradeError) {
      console.error("Atomic essay grading:", gradeError);

      const statusByCode: Record<string, number> = {
        "42501": 403,
        "P0002": 404,
        "22023": 400,
        "55000": 409,
      };

      const status = statusByCode[gradeError.code ?? ""] ?? 500;
      const messages: Record<number, string> = {
        400: "Data koreksi tidak valid atau nilai melebihi batas.",
        403: "Akun tidak memiliki kewenangan untuk mengoreksi jawaban ini.",
        404: "Sesi, soal, atau jawaban peserta tidak ditemukan.",
        409: "Koreksi hanya dapat dilakukan setelah ujian selesai.",
        500: "Gagal menyimpan koreksi dan memperbarui rekap nilai.",
      };

      return errorResponse(
        messages[status],
        status,
        origin,
      );
    }

    const result = gradeResult as Record<string, unknown>;

    return jsonResponse(
      {
        success: true,
        message: "Koreksi esai dan rekap nilai berhasil disimpan.",
        data: {
          sessionId,
          questionId,
          awardedPoints,
          maximumPoints,
          feedback,
          result: {
            mcqScore: Number(result.mcq_score ?? 0),
            essayScore: Number(result.essay_score ?? 0),
            totalScore: Number(result.total_score ?? 0),
            maxScore: Number(result.max_score ?? 0),
            essayGraded: Boolean(result.essay_graded),
            gradedEssayCount: Number(result.graded_essay_count ?? 0),
            essayCount: Number(result.essay_count ?? 0),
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
