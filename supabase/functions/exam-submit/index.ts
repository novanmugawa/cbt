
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
    optionId?: string;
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
    // 1. Autentikasi peserta
    const auth = await authenticateRequest(req);

    if (!auth?.user || !auth?.profile) {
      return response(
        { success: false, message: "Sesi login tidak valid." },
        401,
        origin,
      );
    }

    if (auth.profile.role !== "student") {
      return response(
        { success: false, message: "Akses khusus peserta ujian." },
        403,
        origin,
      );
    }

    // 2. Validasi permintaan
    const body = await req.json().catch(() => null);

    if (
      !body ||
      !isUuid(body.sessionId) ||
      !Array.isArray(body.answers)
    ) {
      return response(
        { success: false, message: "Data pengumpulan jawaban tidak valid." },
        400,
        origin,
      );
    }

    const sessionId = body.sessionId as string;
    const answers = body.answers as SubmittedAnswer[];

    if (answers.length > 100) {
      return response(
        { success: false, message: "Jumlah jawaban melebihi batas." },
        400,
        origin,
      );
    }

    // 3. Pastikan akun terhubung dengan data peserta aktif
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

    // 4. Ambil sesi dan periksa kepemilikannya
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
        .eq("id", sessionId)
        .eq("student_id", student.id)
        .maybeSingle();

    if (sessionError) {
      console.error("Session query error:", sessionError);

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

    if (session.status !== "started") {
      return response(
        {
          success: false,
          code: "SESSION_NOT_ACTIVE",
          message: "Sesi ujian sudah tidak dapat menerima jawaban.",
          status: session.status,
        },
        409,
        origin,
      );
    }

    // 5. Periksa batas waktu berdasarkan waktu server
    const now = new Date();
    const deadline = new Date(session.deadline_at);

    if (now.getTime() > deadline.getTime()) {
      await supabaseAdmin
        .from("exam_sessions")
        .update({
          status: "expired",
          updated_at: now.toISOString(),
        })
        .eq("id", session.id)
        .eq("status", "started");

      return response(
        {
          success: false,
          code: "TIME_EXPIRED",
          message: "Waktu ujian telah berakhir. Hubungi petugas ujian.",
        },
        409,
        origin,
      );
    }

    // 6. Pastikan semua soal yang dikirim memang milik sesi ini
    const questionIds = answers.map((item) => item?.questionId);

    if (
      questionIds.some((id) => !isUuid(id)) ||
      new Set(questionIds).size !== questionIds.length
    ) {
      return response(
        {
          success: false,
          message: "Terdapat ID soal tidak valid atau jawaban ganda.",
        },
        400,
        origin,
      );
    }

    const { data: questionOrders, error: orderError } =
      await supabaseAdmin
        .from("exam_question_orders")
        .select("question_id")
        .eq("session_id", session.id);

    if (orderError) {
      console.error("Question order error:", orderError);

      return response(
        { success: false, message: "Gagal memeriksa daftar soal ujian." },
        500,
        origin,
      );
    }

    const allowedQuestionIds = new Set(
      (questionOrders ?? []).map((item) => item.question_id),
    );

    for (const id of questionIds as string[]) {
      if (!allowedQuestionIds.has(id)) {
        return response(
          {
            success: false,
            message: "Terdapat soal yang tidak termasuk dalam sesi ujian.",
          },
          400,
          origin,
        );
      }
    }

    // 7. Ambil data soal dari database
    const { data: questions, error: questionError } =
      await supabaseAdmin
        .from("questions")
        .select(`
          id,
          question_type,
          points
        `)
        .in("id", questionIds as string[]);

    if (questionError) {
      console.error("Question query error:", questionError);

      return response(
        { success: false, message: "Gagal memeriksa data soal." },
        500,
        origin,
      );
    }

    const questionMap = new Map(
      (questions ?? []).map((question) => [
        question.id,
        question,
      ]),
    );

    if (questionMap.size !== questionIds.length) {
      return response(
        { success: false, message: "Sebagian soal tidak ditemukan." },
        400,
        origin,
      );
    }

    // 8. Ambil pilihan jawaban yang benar dari database
    const mcqIds = (questions ?? [])
      .filter((question) => question.question_type === "mcq")
      .map((question) => question.id);

    let optionMap = new Map<
      string,
      { id: string; question_id: string; is_correct: boolean }
    >();

    if (mcqIds.length > 0) {
      const { data: options, error: optionError } =
        await supabaseAdmin
          .from("question_options")
          .select("id, question_id, is_correct")
          .in("question_id", mcqIds);

      if (optionError) {
        console.error("Option query error:", optionError);

        return response(
          { success: false, message: "Gagal memeriksa pilihan jawaban." },
          500,
          origin,
        );
      }

      optionMap = new Map(
        (options ?? []).map((option) => [option.id, option]),
      );
    }

    // 9. Validasi dan koreksi otomatis jawaban pilihan ganda
    const answerRecords = [];
    let mcqScore = 0;
    let essayCount = 0;
    let maxScore = 0;

    for (const item of answers) {
      if (
        !item ||
        typeof item !== "object" ||
        !isUuid(item.questionId) ||
        !item.answerData ||
        typeof item.answerData !== "object" ||
        Array.isArray(item.answerData)
      ) {
        return response(
          { success: false, message: "Format jawaban tidak valid." },
          400,
          origin,
        );
      }

      const question = questionMap.get(item.questionId);

      if (!question) {
        return response(
          { success: false, message: "Soal tidak ditemukan." },
          400,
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

      let answerData: Record<string, unknown>;
      let isCorrect: boolean | null = null;
      let awardedPoints = 0;

      if (question.question_type === "mcq") {
        const optionId = item.answerData.optionId;

        if (optionId !== undefined && !isUuid(optionId)) {
          return response(
            { success: false, message: "ID pilihan jawaban tidak valid." },
            400,
            origin,
          );
        }

        if (typeof optionId === "string") {
          const selectedOption = optionMap.get(optionId);

          if (
            !selectedOption ||
            selectedOption.question_id !== question.id
          ) {
            return response(
              {
                success: false,
                message: "Pilihan jawaban tidak sesuai dengan soal.",
              },
              400,
              origin,
            );
          }

          isCorrect = selectedOption.is_correct;
          awardedPoints = isCorrect ? points : 0;
        } else {
          awardedPoints = 0;
        }

        answerData = {
          optionId: optionId ?? null,
        };

        mcqScore += awardedPoints;
      } else if (question.question_type === "essay") {
        const essayText = item.answerData.text;

        if (
          essayText !== undefined &&
          typeof essayText !== "string"
        ) {
          return response(
            { success: false, message: "Jawaban esai harus berupa teks." },
            400,
            origin,
          );
        }

        const cleanText = String(essayText ?? "").slice(0, 20000);

        answerData = {
          text: cleanText,
        };

        // Esai menunggu koreksi guru.
        isCorrect = null;
        awardedPoints = 0;
        essayCount++;
      } else {
        return response(
          { success: false, message: "Tipe soal tidak didukung." },
          400,
          origin,
        );
      }

      answerRecords.push({
        session_id: session.id,
        question_id: question.id,
        answer_data: answerData,
        is_doubtful: item.isDoubtful === true,
        is_correct: isCorrect,
        awarded_points: awardedPoints,
        submitted_at: now.toISOString(),
        updated_at: now.toISOString(),
      });
    }

    // 10. Simpan seluruh jawaban akhir
    if (answerRecords.length > 0) {
      const { error: saveError } = await supabaseAdmin
        .from("exam_answers")
        .upsert(answerRecords, {
          onConflict: "session_id,question_id",
        });

      if (saveError) {
        console.error("Save answers error:", saveError);

        return response(
          { success: false, message: "Gagal menyimpan jawaban ujian." },
          500,
          origin,
        );
      }
    }

    // 11. Tandai sesi sebagai selesai
    const submittedAt = new Date().toISOString();

    const { data: updatedSession, error: updateError } =
      await supabaseAdmin
        .from("exam_sessions")
        .update({
          status: "submitted",
          submitted_at: submittedAt,
          updated_at: submittedAt,
        })
        .eq("id", session.id)
        .eq("student_id", student.id)
        .eq("status", "started")
        .select("id, status, submitted_at")
        .maybeSingle();

    if (updateError || !updatedSession) {
      console.error("Submit session update error:", updateError);

      return response(
        {
          success: false,
          message: "Jawaban tersimpan, tetapi status sesi belum berhasil diperbarui. Hubungi proktor.",
          code: "SESSION_UPDATE_FAILED",
        },
        500,
        origin,
      );
    }

    // 12. Simpan rekap nilai sementara
    const { error: resultError } = await supabaseAdmin
      .from("exam_results")
      .upsert(
        {
          session_id: session.id,
          mcq_score: mcqScore,
          essay_score: 0,
          total_score: mcqScore,
          max_score: maxScore,
          essay_graded: essayCount === 0,
          finalized_at: essayCount === 0 ? submittedAt : null,
          updated_at: submittedAt,
        },
        {
          onConflict: "session_id",
        },
      );

    if (resultError) {
      console.error("Save result error:", resultError);

      // Sesi sudah berhasil dikirim. Nilai dapat dihitung ulang
      // melalui proses administrasi tanpa meminta peserta mengirim ulang.
    }

    return response(
      {
        success: true,
        message: "Jawaban ujian berhasil dikirim.",
        data: {
          sessionId: session.id,
          status: "submitted",
          submittedAt,
          totalAnswered: answerRecords.length,
          mcqScore,
          essayWaitingForGrading: essayCount,
          maxScore,
          resultSaved: !resultError,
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
        message: "Terjadi kesalahan saat mengirim jawaban ujian.",
      },
      500,
      origin,
    );
  }
});
