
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

type QuestionRow = {
  id: string;
  question_type: "mcq" | "essay";
  question_text: string;
  question_media: string | null;
  points: number;
  question_options?: {
    id: string;
    option_label: string;
    option_text: string;
    option_media: string | null;
    sort_order: number;
  }[];
};

function shuffle<T>(items: T[]): T[] {
  const result = [...items];

  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
}

function normalizeToken(token: string): string {
  return token.trim().toUpperCase();
}

async function hashToken(token: string): Promise<string> {
  const data = new TextEncoder().encode(token);
  const hash = await crypto.subtle.digest("SHA-256", data);

  return Array.from(new Uint8Array(hash))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function remapOptions(
  options: NonNullable<QuestionRow["question_options"]>,
) {
  const shuffled = shuffle(options);

  return shuffled.map((option, index) => ({
    id: option.id,
    label: String.fromCharCode(65 + index),
    text: option.option_text,
    media: option.option_media,
  }));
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

    if (!auth || !auth.profile) {
      return withCors(
        errorResponse("Silakan login terlebih dahulu.", 401),
        origin,
      );
    }

    if (
      auth.profile.role !== "student" ||
      !auth.profile.is_active
    ) {
      return withCors(
        errorResponse("Hanya peserta aktif yang dapat memulai ujian.", 403),
        origin,
      );
    }

    const body = await req.json();

    const examId = body.examId;
    const submittedToken =
      typeof body.token === "string" ? body.token : "";

    if (
      typeof examId !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(examId) ||
      submittedToken.length < 3 ||
      submittedToken.length > 50
    ) {
      return withCors(
        errorResponse("ID ujian atau token tidak valid.", 400),
        origin,
      );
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

    // Pastikan profil siswa mempunyai data siswa aktif.
    const { data: student, error: studentError } = await supabase
      .from("students")
      .select("id, profile_id, class_id, is_active")
      .eq("profile_id", auth.profile.id)
      .maybeSingle();

    if (studentError || !student || !student.is_active) {
      return withCors(
        errorResponse("Data peserta tidak ditemukan atau tidak aktif.", 403),
        origin,
      );
    }

    // Ambil data ujian.
    const { data: exam, error: examError } = await supabase
      .from("exams")
      .select(`
        id,
        subject_id,
        title,
        instructions,
        duration_minutes,
        starts_at,
        ends_at,
        token_hash,
        status,
        shuffle_questions,
        shuffle_options,
        max_mcq_questions,
        max_essay_questions
      `)
      .eq("id", examId)
      .maybeSingle();

    if (examError || !exam) {
      return withCors(
        errorResponse("Ujian tidak ditemukan.", 404),
        origin,
      );
    }

    if (exam.status !== "published" && exam.status !== "ongoing") {
      return withCors(
        errorResponse("Ujian belum dibuka atau sudah ditutup.", 403),
        origin,
      );
    }

    const now = new Date();

    const startTime = new Date(exam.starts_at);
    const endTime = new Date(exam.ends_at);

    if (
      Number.isNaN(startTime.getTime()) ||
      Number.isNaN(endTime.getTime())
    ) {
      return withCors(
        errorResponse("Jadwal ujian tidak valid.", 500),
        origin,
      );
    }

    if (now < startTime) {
      return withCors(
        errorResponse("Ujian belum dimulai. Silakan tunggu jadwal ujian.", 403),
        origin,
      );
    }

    if (now >= endTime) {
      return withCors(
        errorResponse("Waktu ujian telah berakhir.", 403),
        origin,
      );
    }

    // Verifikasi token menggunakan hash SHA-256.
    const submittedTokenHash = await hashToken(
      normalizeToken(submittedToken),
    );

    if (submittedTokenHash !== exam.token_hash) {
      return withCors(
        errorResponse("Token ujian salah.", 401),
        origin,
      );
    }

    // Pastikan siswa memperoleh penugasan ujian.
    const { data: assignment, error: assignmentError } = await supabase
      .from("exam_assignments")
      .select("id, is_eligible")
      .eq("exam_id", examId)
      .eq("student_id", student.id)
      .maybeSingle();

    if (
      assignmentError ||
      !assignment ||
      !assignment.is_eligible
    ) {
      return withCors(
        errorResponse("Anda tidak terdaftar sebagai peserta ujian ini.", 403),
        origin,
      );
    }

    // Periksa apakah peserta sudah mempunyai sesi.
    const { data: existingSession, error: existingSessionError } =
      await supabase
        .from("exam_sessions")
        .select(`
          id,
          status,
          started_at,
          deadline_at,
          submitted_at,
          locked_at,
          lock_reason
        `)
        .eq("exam_id", examId)
        .eq("student_id", student.id)
        .maybeSingle();

    if (existingSessionError) {
      console.error("Session lookup error:", existingSessionError);

      return withCors(
        errorResponse("Gagal memeriksa sesi ujian.", 500),
        origin,
      );
    }

    if (existingSession) {
      if (
        ["submitted", "auto_submitted", "expired"].includes(
          existingSession.status,
        )
      ) {
        return withCors(
          errorResponse("Ujian ini sudah diselesaikan.", 409),
          origin,
        );
      }

      if (existingSession.status === "locked") {
        return withCors(
          errorResponse(
            "Sesi ujian Anda terkunci. Silakan hubungi proktor.",
            403,
          ),
          origin,
        );
      }

      if (
        existingSession.deadline_at &&
        new Date(existingSession.deadline_at).getTime() <= now.getTime()
      ) {
        return withCors(
          errorResponse("Waktu sesi ujian telah habis.", 403),
          origin,
        );
      }

      // Sesi lama dilanjutkan, bukan membuat sesi baru.
      const { data: oldOrders, error: oldOrdersError } = await supabase
        .from("exam_question_orders")
        .select("question_id, question_position")
        .eq("session_id", existingSession.id)
        .order("question_position", { ascending: true });

      if (oldOrdersError || !oldOrders || oldOrders.length === 0) {
        return withCors(
          errorResponse(
            "Urutan soal sesi sebelumnya tidak tersedia. Hubungi administrator.",
            500,
          ),
          origin,
        );
      }

      const questionIds = oldOrders.map((item) => item.question_id);

      const { data: oldQuestions, error: oldQuestionsError } =
        await supabase
          .from("questions")
          .select(`
            id,
            question_type,
            question_text,
            question_media,
            points,
            question_options (
              id,
              option_label,
              option_text,
              option_media,
              sort_order
            )
          `)
          .in("id", questionIds)
          .eq("is_active", true);

      if (oldQuestionsError || !oldQuestions) {
        return withCors(
          errorResponse("Gagal memuat soal ujian.", 500),
          origin,
        );
      }

      const questionMap = new Map(
        (oldQuestions as QuestionRow[]).map((question) => [
          question.id,
          question,
        ]),
      );

      const orderedQuestions = oldOrders
        .map((order) => questionMap.get(order.question_id))
        .filter((question): question is QuestionRow => Boolean(question));

      const { data: oldOptionOrders, error: oldOptionError } =
        await supabase
          .from("exam_option_orders")
          .select("question_id, option_id, option_position")
          .eq("session_id", existingSession.id)
          .order("option_position", { ascending: true });

      if (oldOptionError) {
        return withCors(
          errorResponse("Gagal memuat urutan pilihan jawaban.", 500),
          origin,
        );
      }

      const optionOrderMap = new Map<string, string[]>();

      for (const order of oldOptionOrders || []) {
        const current = optionOrderMap.get(order.question_id) || [];
        current.push(order.option_id);
        optionOrderMap.set(order.question_id, current);
      }

      const outputQuestions = orderedQuestions.map((question, index) => {
        const options = question.question_type === "mcq"
          ? optionOrderMap.get(question.id) || []
          : [];

        const optionMap = new Map(
          (question.question_options || []).map((option) => [
            option.id,
            option,
          ]),
        );

        return {
          id: question.id,
          number: index + 1,
          type: question.question_type,
          text: question.question_text,
          media: question.question_media,
          points: question.points,
          options: options
            .map((optionId, optionIndex) => {
              const option = optionMap.get(optionId);

              if (!option) return null;

              return {
                id: option.id,
                label: String.fromCharCode(65 + optionIndex),
                text: option.option_text,
                media: option.option_media,
              };
            })
            .filter(Boolean),
        };
      });

      return withCors(
        successResponse({
          resumed: true,
          session: {
            id: existingSession.id,
            startedAt: existingSession.started_at,
            deadlineAt: existingSession.deadline_at,
            status: existingSession.status,
          },
          exam: {
            id: exam.id,
            title: exam.title,
            instructions: exam.instructions,
            durationMinutes: exam.duration_minutes,
          },
          questions: outputQuestions,
        }),
        origin,
      );
    }

    // Ambil bank soal berdasarkan mata pelajaran ujian.
    const { data: bankQuestions, error: questionError } = await supabase
      .from("questions")
      .select(`
        id,
        question_type,
        question_text,
        question_media,
        points,
        question_options (
          id,
          option_label,
          option_text,
          option_media,
          sort_order
        )
      `)
      .eq("subject_id", exam.subject_id)
      .eq("is_active", true);

    if (questionError || !bankQuestions || bankQuestions.length === 0) {
      return withCors(
        errorResponse("Bank soal untuk mata pelajaran ini masih kosong.", 400),
        origin,
      );
    }

    const mcqQuestions = bankQuestions.filter(
      (question) => question.question_type === "mcq",
    );

    const essayQuestions = bankQuestions.filter(
      (question) => question.question_type === "essay",
    );

    if (
      exam.max_mcq_questions > mcqQuestions.length ||
      exam.max_essay_questions > essayQuestions.length
    ) {
      return withCors(
        errorResponse(
          "Jumlah soal dalam bank soal belum mencukupi pengaturan ujian.",
          400,
        ),
        origin,
      );
    }

    // Pilih jumlah soal sesuai konfigurasi ujian.
    const selectedQuestions = [
      ...shuffle(mcqQuestions).slice(0, exam.max_mcq_questions),
      ...shuffle(essayQuestions).slice(0, exam.max_essay_questions),
    ];

    const randomizedQuestions = exam.shuffle_questions
      ? shuffle(selectedQuestions)
      : selectedQuestions;

    if (randomizedQuestions.length === 0) {
      return withCors(
        errorResponse("Tidak ada soal yang dapat diberikan.", 400),
        origin,
      );
    }

    const startedAt = new Date();

    const configuredDeadline = new Date(
      startedAt.getTime() + exam.duration_minutes * 60 * 1000,
    );

    const deadlineAt = new Date(
      Math.min(configuredDeadline.getTime(), endTime.getTime()),
    );

    // Buat sesi ujian.
    const { data: session, error: sessionError } = await supabase
      .from("exam_sessions")
      .insert({
        exam_id: examId,
        student_id: student.id,
        status: "in_progress",
        started_at: startedAt.toISOString(),
        deadline_at: deadlineAt.toISOString(),
        last_heartbeat_at: startedAt.toISOString(),
        violation_count: 0,
        client_metadata: {
          started_from: "web",
        },
      })
      .select("id, started_at, deadline_at, status")
      .single();

    if (sessionError || !session) {
      console.error("Create exam session error:", sessionError);

      return withCors(
        errorResponse(
          "Gagal membuat sesi ujian. Silakan coba kembali.",
          500,
        ),
        origin,
      );
    }

    // Simpan urutan soal untuk sesi peserta.
    const questionOrderPayload = randomizedQuestions.map(
      (question, index) => ({
        session_id: session.id,
        question_id: question.id,
        question_position: index + 1,
      }),
    );

    const { error: questionOrderError } = await supabase
      .from("exam_question_orders")
      .insert(questionOrderPayload);

    if (questionOrderError) {
      console.error("Question order error:", questionOrderError);

      await supabase
        .from("exam_sessions")
        .delete()
        .eq("id", session.id);

      return withCors(
        errorResponse("Gagal menyimpan urutan soal ujian.", 500),
        origin,
      );
    }

    // Simpan urutan opsi jawaban.
    const optionOrderPayload: {
      session_id: string;
      question_id: string;
      option_id: string;
      option_position: number;
    }[] = [];

    const outputQuestions = randomizedQuestions.map(
      (question: QuestionRow, index: number) => {
        let outputOptions: {
          id: string;
          label: string;
          text: string;
          media: string | null;
        }[] = [];

        if (question.question_type === "mcq") {
          const options = question.question_options || [];

          if (options.length !== 5) {
            return null;
          }

          const orderedOptions = exam.shuffle_options
            ? shuffle(options)
            : [...options].sort(
              (a, b) => a.sort_order - b.sort_order,
            );

          outputOptions = orderedOptions.map((option, optionIndex) => {
            optionOrderPayload.push({
              session_id: session.id,
              question_id: question.id,
              option_id: option.id,
              option_position: optionIndex + 1,
            });

            return {
              id: option.id,
              label: String.fromCharCode(65 + optionIndex),
              text: option.option_text,
              media: option.option_media,
            };
          });
        }

        return {
          id: question.id,
          number: index + 1,
          type: question.question_type,
          text: question.question_text,
          media: question.question_media,
          points: question.points,
          options: outputOptions,
        };
      },
    );

    if (outputQuestions.some((question) => question === null)) {
      await supabase
        .from("exam_sessions")
        .delete()
        .eq("id", session.id);

      return withCors(
        errorResponse(
          "Terdapat soal pilihan ganda yang belum memiliki lima opsi jawaban.",
          400,
        ),
        origin,
      );
    }

    if (optionOrderPayload.length > 0) {
      const { error: optionOrderError } = await supabase
        .from("exam_option_orders")
        .insert(optionOrderPayload);

      if (optionOrderError) {
        console.error("Option order error:", optionOrderError);

        await supabase
          .from("exam_sessions")
          .delete()
          .eq("id", session.id);

        return withCors(
          errorResponse("Gagal menyimpan urutan pilihan jawaban.", 500),
          origin,
        );
      }
    }

    // Catat aktivitas awal ujian.
    await supabase
      .from("audit_logs")
      .insert({
        actor_profile_id: auth.profile.id,
        action: "start_exam",
        entity_table: "exam_sessions",
        entity_id: session.id,
        details: {
          exam_id: examId,
          question_count: randomizedQuestions.length,
        },
      });

    return withCors(
      successResponse({
        resumed: false,
        session: {
          id: session.id,
          startedAt: session.started_at,
          deadlineAt: session.deadline_at,
          status: session.status,
        },
        exam: {
          id: exam.id,
          title: exam.title,
          instructions: exam.instructions,
          durationMinutes: exam.duration_minutes,
        },
        questions: outputQuestions,
      }),
      origin,
    );
  } catch (error) {
    console.error("Exam start error:", error);

    return withCors(
      errorResponse("Terjadi kesalahan saat memulai ujian.", 500),
      origin,
    );
  }
});
