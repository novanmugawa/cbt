
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

import {
  authenticateRequest,
  requireStudent,
} from "../_shared/auth.ts";

import {
  getCorsHeaders,
  handleCors,
} from "../_shared/cors.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get(
  "SUPABASE_SERVICE_ROLE_KEY",
)!;

type StartRequest = {
  exam_id: string;
  token?: string;
};

type QuestionOption = {
  id: string;
  option_label: string;
  option_text: string;
  option_media: unknown;
  sort_order: number;
};

type PublicQuestion = {
  id: string;
  question_type: string;
  question_text: string;
  question_media: unknown;
  points: number;
  essay_rubric: unknown;
  options: QuestionOption[];
};

function jsonResponse(
  data: unknown,
  status = 200,
  origin?: string,
) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...getCorsHeaders(origin),
    },
  });
}

function shuffle<T>(items: T[]): T[] {
  const result = [...items];

  for (let i = result.length - 1; i > 0; i--) {
    const j = crypto.getRandomValues(
      new Uint32Array(1),
    )[0] % (i + 1);

    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
}

function safeQuestion(
  question: any,
  optionOrder: any[],
): PublicQuestion {
  const optionsById = new Map(
    (question.question_options ?? []).map((option: any) => [
      option.id,
      option,
    ]),
  );

  const orderedOptions = optionOrder
    .map((entry: any) => optionsById.get(entry.option_id))
    .filter(Boolean)
    .map((option: any, index: number) => ({
      id: option.id,
      option_label: String.fromCharCode(65 + index),
      option_text: option.option_text,
      option_media: option.option_media,
      sort_order: index + 1,
    }));

  return {
    id: question.id,
    question_type: question.question_type,
    question_text: question.question_text,
    question_media: question.question_media,
    points: Number(question.points),
    essay_rubric: null,
    options: question.question_type === "mcq"
      ? orderedOptions
      : [],
  };
}

Deno.serve(async (req: Request) => {
  const corsResponse = handleCors(req);

  if (corsResponse) {
    return corsResponse;
  }

  const origin = req.headers.get("origin") ?? undefined;

  if (req.method !== "POST") {
    return jsonResponse(
      {
        success: false,
        message: "Metode tidak diizinkan.",
      },
      405,
      origin,
    );
  }

  try {
    // --------------------------------------------------
    // 1. VALIDASI AUTENTIKASI
    // --------------------------------------------------

    const auth = await authenticateRequest(req);

    if (!auth.success || !auth.user) {
      return jsonResponse(
        {
          success: false,
          message: "Silakan login kembali.",
        },
        401,
        origin,
      );
    }

    const roleCheck = requireStudent(auth);

    if (!roleCheck.success) {
      return jsonResponse(
        {
          success: false,
          message: "Akses hanya untuk peserta didik.",
        },
        403,
        origin,
      );
    }

    const profileId = auth.user.id;

    // --------------------------------------------------
    // 2. VALIDASI REQUEST
    // --------------------------------------------------

    let body: StartRequest;

    try {
      body = await req.json();
    } catch {
      return jsonResponse(
        {
          success: false,
          message: "Format JSON tidak valid.",
        },
        400,
        origin,
      );
    }

    if (
      typeof body.exam_id !== "string" ||
      !/^[0-9a-f-]{36}$/i.test(body.exam_id)
    ) {
      return jsonResponse(
        {
          success: false,
          message: "ID asesmen tidak valid.",
        },
        400,
        origin,
      );
    }

    // --------------------------------------------------
    // 3. CLIENT BACKEND TERPERCAYA
    // --------------------------------------------------

    const supabase = createClient(
      SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      },
    );

    // --------------------------------------------------
    // 4. AMBIL DATA PESERTA
    // --------------------------------------------------

    const { data: student, error: studentError } =
      await supabase
        .from("students")
        .select(`
          id,
          profile_id,
          student_number,
          class_id,
          is_active,
          profiles!inner (
            id,
            username,
            full_name,
            role,
            is_active
          )
        `)
        .eq("profile_id", profileId)
        .maybeSingle();

    if (studentError || !student) {
      return jsonResponse(
        {
          success: false,
          message: "Data peserta tidak ditemukan.",
        },
        404,
        origin,
      );
    }

    const profile = Array.isArray(student.profiles)
      ? student.profiles[0]
      : student.profiles;

    if (
      !student.is_active ||
      !profile?.is_active ||
      profile.role !== "student"
    ) {
      return jsonResponse(
        {
          success: false,
          message: "Akun peserta tidak aktif.",
        },
        403,
        origin,
      );
    }

    // --------------------------------------------------
    // 5. AMBIL DATA ASESMEN
    // --------------------------------------------------

    const { data: exam, error: examError } =
      await supabase
        .from("exams")
        .select(`
          id,
          title,
          subject_id,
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
        .eq("id", body.exam_id)
        .maybeSingle();

    if (examError || !exam) {
      return jsonResponse(
        {
          success: false,
          message: "Asesmen tidak ditemukan.",
        },
        404,
        origin,
      );
    }

    if (exam.status !== "active") {
      return jsonResponse(
        {
          success: false,
          message: "Asesmen belum aktif atau sudah ditutup.",
        },
        403,
        origin,
      );
    }

    const now = Date.now();

    if (
      exam.starts_at &&
      now < new Date(exam.starts_at).getTime()
    ) {
      return jsonResponse(
        {
          success: false,
          message: "Waktu asesmen belum dimulai.",
        },
        403,
        origin,
      );
    }

    if (
      exam.ends_at &&
      now >= new Date(exam.ends_at).getTime()
    ) {
      return jsonResponse(
        {
          success: false,
          message: "Waktu asesmen telah berakhir.",
        },
        403,
        origin,
      );
    }

    // --------------------------------------------------
    // 6. VALIDASI TOKEN ASESMEN
    // --------------------------------------------------

    if (exam.token_hash) {
      if (
        typeof body.token !== "string" ||
        body.token.trim().length === 0
      ) {
        return jsonResponse(
          {
            success: false,
            message: "Token asesmen wajib diisi.",
          },
          400,
          origin,
        );
      }

      const tokenDigest = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(body.token.trim()),
      );

      const tokenHash = Array.from(
        new Uint8Array(tokenDigest),
      )
        .map((value) => value.toString(16).padStart(2, "0"))
        .join("");

      if (tokenHash !== exam.token_hash) {
        return jsonResponse(
          {
            success: false,
            message: "Token asesmen tidak sesuai.",
          },
          403,
          origin,
        );
      }
    }

    // --------------------------------------------------
    // 7. VALIDASI PENUGASAN PESERTA
    // --------------------------------------------------

    const { data: assignment, error: assignmentError } =
      await supabase
        .from("exam_assignments")
        .select("id, is_eligible")
        .eq("exam_id", exam.id)
        .eq("student_id", student.id)
        .maybeSingle();

    if (
      assignmentError ||
      !assignment ||
      !assignment.is_eligible
    ) {
      return jsonResponse(
        {
          success: false,
          message: "Peserta tidak memiliki penugasan asesmen.",
        },
        403,
        origin,
      );
    }

    // --------------------------------------------------
    // 8. PERIKSA SESI SEBELUMNYA
    // --------------------------------------------------

    const { data: existingSession, error: sessionLookupError } =
      await supabase
        .from("exam_sessions")
        .select(`
          id,
          status,
          started_at,
          deadline_at,
          submitted_at
        `)
        .eq("exam_id", exam.id)
        .eq("student_id", student.id)
        .maybeSingle();

    if (sessionLookupError) {
      throw sessionLookupError;
    }

    if (existingSession) {
      const resumable =
        existingSession.status === "started" &&
        new Date(existingSession.deadline_at).getTime() > now;

      if (!resumable) {
        return jsonResponse(
          {
            success: false,
            message: "Sesi asesmen sebelumnya sudah tidak dapat dimulai ulang.",
            session_status: existingSession.status,
          },
          409,
          origin,
        );
      }

      return jsonResponse(
        {
          success: false,
          message: "Sesi asesmen sudah tersedia. Gunakan prosedur pemulihan sesi.",
          session_id: existingSession.id,
          session_status: existingSession.status,
        },
        409,
        origin,
      );
    }

    // --------------------------------------------------
    // 9. AMBIL BANK SOAL SESUAI MATA PELAJARAN
    // --------------------------------------------------

    const { data: allQuestions, error: questionError } =
      await supabase
        .from("questions")
        .select(`
          id,
          subject_id,
          question_type,
          question_text,
          question_media,
          points,
          question_options (
            id,
            option_label,
            option_text,
            option_media,
            is_correct,
            sort_order
          )
        `)
        .eq("subject_id", exam.subject_id)
        .eq("is_active", true);

    if (questionError) {
      throw questionError;
    }

    const questions = allQuestions ?? [];

    const mcqQuestions = questions.filter(
      (question: any) => question.question_type === "mcq",
    );

    const essayQuestions = questions.filter(
      (question: any) => question.question_type === "essay",
    );

    if (
      mcqQuestions.length < exam.max_mcq_questions ||
      essayQuestions.length < exam.max_essay_questions
    ) {
      return jsonResponse(
        {
          success: false,
          message: "Jumlah soal aktif belum mencukupi kebutuhan asesmen.",
        },
        422,
        origin,
      );
    }

    // --------------------------------------------------
    // 10. PILIH DAN ACAK SOAL
    // --------------------------------------------------

    const selectedMcq = shuffle(mcqQuestions)
      .slice(0, exam.max_mcq_questions);

    const selectedEssay = shuffle(essayQuestions)
      .slice(0, exam.max_essay_questions);

    let selectedQuestions = [
      ...selectedMcq,
      ...selectedEssay,
    ];

    if (!exam.shuffle_questions) {
      selectedQuestions = [
        ...selectedMcq,
        ...selectedEssay,
      ].sort((a: any, b: any) =>
        a.created_at?.localeCompare?.(b.created_at ?? "") ?? 0
      );
    } else {
      selectedQuestions = shuffle(selectedQuestions);
    }

    // --------------------------------------------------
    // 11. VALIDASI OPSI PILIHAN GANDA
    // --------------------------------------------------

    for (const question of selectedQuestions) {
      if (question.question_type !== "mcq") {
        continue;
      }

      const options = question.question_options ?? [];

      if (
        options.length !== 5 ||
        options.filter((option: any) => option.is_correct).length !== 1
      ) {
        return jsonResponse(
          {
            success: false,
            message: "Terdapat soal pilihan ganda dengan struktur opsi atau kunci yang tidak valid.",
            question_id: question.id,
          },
          422,
          origin,
        );
      }
    }

    // --------------------------------------------------
    // 12. BUAT SESI UJIAN
    // --------------------------------------------------

    const startedAt = new Date();

    const scheduledDeadline = exam.ends_at
      ? new Date(exam.ends_at).getTime()
      : Number.POSITIVE_INFINITY;

    const durationDeadline =
      startedAt.getTime() + exam.duration_minutes * 60 * 1000;

    const deadlineAt = new Date(
      Math.min(scheduledDeadline, durationDeadline),
    );

    const { data: session, error: createSessionError } =
      await supabase
        .from("exam_sessions")
        .insert({
          exam_id: exam.id,
          student_id: student.id,
          status: "started",
          started_at: startedAt.toISOString(),
          deadline_at: deadlineAt.toISOString(),
          last_heartbeat_at: startedAt.toISOString(),
          client_metadata: {},
        })
        .select("id, started_at, deadline_at, status")
        .single();

    if (createSessionError || !session) {
      throw createSessionError ?? new Error("Gagal membuat sesi.");
    }

    // --------------------------------------------------
    // 13. SIMPAN URUTAN SOAL
    // --------------------------------------------------

    const questionOrderRows = selectedQuestions.map(
      (question: any, index: number) => ({
        session_id: session.id,
        question_id: question.id,
        question_position: index + 1,
      }),
    );

    const { error: questionOrderError } = await supabase
      .from("exam_question_orders")
      .insert(questionOrderRows);

    if (questionOrderError) {
      await supabase
        .from("exam_sessions")
        .delete()
        .eq("id", session.id);

      throw questionOrderError;
    }

    // --------------------------------------------------
    // 14. SIMPAN URUTAN OPSI
    // --------------------------------------------------

    const optionOrderRows: any[] = [];

    for (const question of selectedQuestions) {
      if (question.question_type !== "mcq") {
        continue;
      }

      const options = [...question.question_options];

      const orderedOptions = exam.shuffle_options
        ? shuffle(options)
        : options.sort(
          (a: any, b: any) => a.sort_order - b.sort_order,
        );

      orderedOptions.forEach((option: any, index: number) => {
        optionOrderRows.push({
          session_id: session.id,
          question_id: question.id,
          option_id: option.id,
          option_position: index + 1,
        });
      });
    }

    if (optionOrderRows.length > 0) {
      const { error: optionOrderError } = await supabase
        .from("exam_option_orders")
        .insert(optionOrderRows);

      if (optionOrderError) {
        await supabase
          .from("exam_sessions")
          .delete()
          .eq("id", session.id);

        throw optionOrderError;
      }
    }

    // --------------------------------------------------
    // 15. SIMPAN HEARTBEAT AWAL
    // --------------------------------------------------

    const { error: heartbeatError } = await supabase
      .from("session_heartbeats")
      .upsert({
        session_id: session.id,
        last_seen_at: startedAt.toISOString(),
        connection_state: "online",
        client_metadata: {},
      });

    if (heartbeatError) {
      await supabase
        .from("exam_sessions")
        .delete()
        .eq("id", session.id);

      throw heartbeatError;
    }

    // --------------------------------------------------
    // 16. SIAPKAN SOAL UNTUK PESERTA
    // --------------------------------------------------

    const publicQuestions: PublicQuestion[] = [];

    for (const question of selectedQuestions) {
      const { data: optionOrders, error: orderReadError } =
        await supabase
          .from("exam_option_orders")
          .select("option_id, option_position")
          .eq("session_id", session.id)
          .eq("question_id", question.id)
          .order("option_position", { ascending: true });

      if (orderReadError) {
        throw orderReadError;
      }

      publicQuestions.push(
        safeQuestion(question, optionOrders ?? []),
      );
    }

    // --------------------------------------------------
    // 17. RESPONSE
    // --------------------------------------------------

    return jsonResponse(
      {
        success: true,
        message: "Asesmen berhasil dimulai.",
        data: {
          session_id: session.id,
          exam_id: exam.id,
          exam_title: exam.title,
          student: {
            student_number: student.student_number,
            full_name: profile.full_name,
          },
          started_at: session.started_at,
          deadline_at: session.deadline_at,
          duration_minutes: exam.duration_minutes,
          total_questions: publicQuestions.length,
          questions: publicQuestions,
        },
      },
      200,
      origin,
    );
  } catch (error) {
    console.error("exam-start error:", error);

    return jsonResponse(
      {
        success: false,
        message: "Terjadi kesalahan saat memulai asesmen.",
      },
      500,
      origin,
    );
  }
});
