import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { authenticateRequest } from "../_shared/auth.ts";
import { getCorsHeaders, handleCors } from "../_shared/cors.ts";
import { successResponse, errorResponse } from "../_shared/response.ts";

const url = Deno.env.get("SUPABASE_URL");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const PAGE_SIZE = 500;
const MAX_ROWS = 20000;

function adminClient() {
  if (!url || !serviceKey) throw new Error("Konfigurasi database server belum lengkap.");
  return createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}
function response(res: Response, origin: string | null) {
  const headers = new Headers(res.headers);
  for (const [key, value] of Object.entries(getCorsHeaders(origin))) headers.set(key, String(value));
  headers.set("Cache-Control", "no-store");
  return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
}
async function allRows(client: any, table: string, select: string, filters: Array<[string, unknown]> = []) {
  const rows: any[] = [];
  for (let from = 0; from < MAX_ROWS; from += 1000) {
    let q = client.from(table).select(select);
    for (const [column, value] of filters) q = q.eq(column, value);
    const { data, error } = await q.order("id", { ascending: true }).range(from, Math.min(from + 999, MAX_ROWS - 1));
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < 1000) return rows;
  }
  throw new Error("Data arsip melebihi batas aman pemrosesan. Hubungi administrator untuk ekspor bertahap.");
}
async function byIds(client: any, table: string, select: string, column: string, ids: string[]) {
  const rows: any[] = [];
  for (let i = 0; i < ids.length; i += 500) {
    const chunk = ids.slice(i, i + 500);
    if (!chunk.length) continue;
    for (let from = 0; from < MAX_ROWS; from += 1000) {
      const { data, error } = await client.from(table).select(select).in(column, chunk)
        .order("id", { ascending: true }).range(from, Math.min(from + 999, MAX_ROWS - 1));
      if (error) throw error;
      rows.push(...(data || []));
      if (!data || data.length < 1000) break;
      if (from + 1000 >= MAX_ROWS) throw new Error("Data arsip melebihi batas aman pemrosesan 20.000 baris.");
    }
  }
  return rows;
}
function unique(values: unknown[]) { return [...new Set(values.filter(Boolean) as string[])]; }
function sliceResult(rows: any[], offset: number, limit: number) {
  return { rows: rows.slice(offset, offset + limit), total: rows.length, offset, limit };
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin");
  const cors = handleCors(req);
  if (cors) return cors;
  if (req.method !== "POST") return response(errorResponse("Metode tidak diizinkan.", 405, "METHOD_NOT_ALLOWED"), origin);

  try {
    const auth = await authenticateRequest(req);
    if (!auth.success || !auth.user) return response(errorResponse(auth.error || "Sesi login tidak valid.", auth.status || 401, "UNAUTHORIZED"), origin);
    const role = auth.user.role;
    if (role !== "admin" && role !== "teacher") return response(errorResponse("Arsip semester hanya dapat diakses Admin dan Guru.", 403, "FORBIDDEN"), origin);

    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "");
    const client = adminClient();

    let allowedSubjectIds: string[] | null = null;
    if (role === "teacher") {
      const { data: links, error } = await client.from("teacher_subjects").select("subject_id").eq("teacher_profile_id", auth.user.id);
      if (error) throw error;
      allowedSubjectIds = unique((links || []).map((r: any) => r.subject_id));
    }

    if (action === "list_periods") {
      const { data: periods, error } = await client.from("academic_years")
        .select("id,name,semester,starts_on,ends_on,is_active,created_at")
        .order("created_at", { ascending: false });
      if (error) throw error;
      const visible = [];
      for (const period of periods || []) {
        let q = client.from("exams").select("id", { count: "exact", head: true }).eq("academic_year_id", period.id);
        if (allowedSubjectIds) {
          if (!allowedSubjectIds.length) continue;
          q = q.in("subject_id", allowedSubjectIds);
        }
        const { count, error: countError } = await q;
        if (countError) throw countError;
        const examCount = count || 0;
        let sessionCount = 0;
        if (examCount) {
          let eq = client.from("exams").select("id").eq("academic_year_id", period.id);
          if (allowedSubjectIds) eq = eq.in("subject_id", allowedSubjectIds);
          const { data: examRows, error: examError } = await eq;
          if (examError) throw examError;
          const examIds = (examRows || []).map((r: any) => r.id);
          for (let i = 0; i < examIds.length; i += 500) {
            const { count: n, error: e } = await client.from("exam_sessions").select("id", { count: "exact", head: true }).in("exam_id", examIds.slice(i, i + 500));
            if (e) throw e;
            sessionCount += n || 0;
          }
        }
        visible.push({ ...period, exam_count: examCount, session_count: sessionCount });
      }
      return response(successResponse({ periods: visible }, "Daftar arsip semester berhasil diambil."), origin);
    }

    if (action === "summary" || action === "export_sheet") {
      const periodId = String(body.periodId || "");
      if (!periodId) return response(errorResponse("Periode arsip wajib dipilih.", 400, "INVALID_PERIOD"), origin);
      const { data: period, error: periodError } = await client.from("academic_years")
        .select("id,name,semester,starts_on,ends_on,is_active").eq("id", periodId).maybeSingle();
      if (periodError) throw periodError;
      if (!period) return response(errorResponse("Periode arsip tidak ditemukan.", 404, "NOT_FOUND"), origin);

      let examQuery = client.from("exams")
        .select("id,academic_year_id,subject_id,title,instructions,duration_minutes,starts_at,ends_at,status,shuffle_questions,shuffle_options,max_mcq_questions,max_essay_questions,max_violations,violation_policy,fullscreen_required,heartbeat_seconds,show_result_immediately,created_at")
        .eq("academic_year_id", periodId);
      if (allowedSubjectIds) {
        if (!allowedSubjectIds.length) return response(errorResponse("Anda belum memiliki mata pelajaran yang ditugaskan.", 403, "FORBIDDEN"), origin);
        examQuery = examQuery.in("subject_id", allowedSubjectIds);
      }
      const { data: exams, error: examsError } = await examQuery.order("created_at", { ascending: true }).limit(MAX_ROWS);
      if (examsError) throw examsError;
      const examRows = exams || [];
      if (examRows.length >= MAX_ROWS) throw new Error("Jumlah ujian pada periode ini mencapai batas ekspor aman 20.000 baris. Ekspor perlu dibagi per bagian.");
      const examIds = examRows.map((r: any) => r.id);
      const subjectIds = unique(examRows.map((r: any) => r.subject_id));
      const subjects = await byIds(client, "subjects", "id,code,name", "id", subjectIds);
      const subjectMap = new Map(subjects.map((r: any) => [r.id, r]));
      const examMap = new Map(examRows.map((r: any) => [r.id, r]));
      const { data: sessions, error: sessionsError } = examIds.length
        ? await client.from("exam_sessions").select("id,exam_id,student_id,status,started_at,deadline_at,submitted_at,violation_count,locked_at,lock_reason,created_at,updated_at").in("exam_id", examIds).order("started_at", { ascending: true }).limit(MAX_ROWS)
        : { data: [], error: null };
      if (sessionsError) throw sessionsError;
      const sessionRows = sessions || [];
      if (sessionRows.length >= MAX_ROWS) throw new Error("Jumlah sesi peserta mencapai batas ekspor aman 20.000 baris. Ekspor perlu dibagi per bagian.");
      const sessionIds = sessionRows.map((r: any) => r.id);
      const studentIds = unique(sessionRows.map((r: any) => r.student_id));
      const students = await byIds(client, "students", "id,profile_id,student_number,class_id", "id", studentIds);
      const profileIds = unique(students.map((r: any) => r.profile_id));
      const classIds = unique(students.map((r: any) => r.class_id));
      const profiles = await byIds(client, "profiles", "id,full_name", "id", profileIds);
      const classes = await byIds(client, "classes", "id,name,grade_level,major", "id", classIds);
      const studentMap = new Map(students.map((r: any) => [r.id, r]));
      const profileMap = new Map(profiles.map((r: any) => [r.id, r]));
      const classMap = new Map(classes.map((r: any) => [r.id, r]));
      const sessionMap = new Map(sessionRows.map((r: any) => [r.id, r]));

      const examSheet = examRows.map((r: any) => ({
        "ID Ujian": r.id, "Nama Ujian": r.title, "Kode Mapel": subjectMap.get(r.subject_id)?.code || "",
        "Mata Pelajaran": subjectMap.get(r.subject_id)?.name || "", "Status": r.status,
        "Mulai": r.starts_at, "Selesai": r.ends_at, "Durasi (menit)": r.duration_minutes,
        "Jumlah PG": r.max_mcq_questions, "Jumlah Esai": r.max_essay_questions,
        "Acak Soal": r.shuffle_questions, "Acak Opsi": r.shuffle_options,
        "Batas Pelanggaran": r.max_violations, "Kebijakan Pelanggaran": r.violation_policy,
        "Wajib Fullscreen": r.fullscreen_required, "Heartbeat (detik)": r.heartbeat_seconds,
        "Dibuat": r.created_at
      }));
      const participantSheet = sessionRows.map((r: any) => {
        const st: any = studentMap.get(r.student_id) || {};
        const pr: any = profileMap.get(st.profile_id) || {};
        const cl: any = classMap.get(st.class_id) || {};
        return {
          "ID Sesi": r.id, "Nama Peserta": pr.full_name || "", "NIS": st.student_number || "",
          "Kelas": cl.name || "", "Tingkat": cl.grade_level || "", "Jurusan": cl.major || "",
          "Ujian": examMap.get(r.exam_id)?.title || "", "Status Sesi": r.status,
          "Mulai": r.started_at, "Batas Waktu": r.deadline_at, "Dikumpulkan": r.submitted_at,
          "Jumlah Pelanggaran": r.violation_count, "Terkunci": Boolean(r.locked_at),
          "Alasan Kunci": r.lock_reason || ""
        };
      });

      const { data: results, error: resultsError } = sessionIds.length
        ? await client.from("exam_results").select("id,session_id,mcq_score,essay_score,total_score,max_score,essay_graded,finalized_at,created_at,updated_at").in("session_id", sessionIds).limit(MAX_ROWS)
        : { data: [], error: null };
      if (resultsError) throw resultsError;
      const resultSheet = (results || []).map((r: any) => {
        const s: any = sessionMap.get(r.session_id) || {};
        const st: any = studentMap.get(s.student_id) || {};
        const pr: any = profileMap.get(st.profile_id) || {};
        const cl: any = classMap.get(st.class_id) || {};
        return { "Nama Peserta": pr.full_name || "", "NIS": st.student_number || "", "Kelas": cl.name || "",
          "Ujian": examMap.get(s.exam_id)?.title || "", "Nilai PG": r.mcq_score, "Nilai Esai": r.essay_score,
          "Nilai Akhir": r.total_score, "Nilai Maksimal": r.max_score, "Esai Terkoreksi": r.essay_graded,
          "Finalisasi": r.finalized_at, "Dibuat": r.created_at };
      });

      const sheet = String(body.sheet || "");
      let rows: any[] = [];
      if (sheet === "exams") rows = examSheet;
      else if (sheet === "participants") rows = participantSheet;
      else if (sheet === "results") rows = resultSheet;
      else if (sheet === "answers" || sheet === "violations") {
        if (sheet === "answers") {
          const { data: answers, error } = sessionIds.length
            ? await client.from("exam_answers").select("id,session_id,question_id,answer_data,is_doubtful,is_correct,awarded_points,graded_at,teacher_feedback,submitted_at,updated_at").in("session_id", sessionIds).limit(MAX_ROWS)
            : { data: [], error: null };
          if (error) throw error;
          const answerRows = answers || [];
          const questionIds = unique(answerRows.map((r: any) => r.question_id));
          const questions = await byIds(client, "questions", "id,question_type,question_text,points", "id", questionIds);
          const questionMap = new Map(questions.map((r: any) => [r.id, r]));
          rows = answerRows.map((r: any) => {
            const s: any = sessionMap.get(r.session_id) || {};
            const st: any = studentMap.get(s.student_id) || {};
            const pr: any = profileMap.get(st.profile_id) || {};
            const cl: any = classMap.get(st.class_id) || {};
            const q: any = questionMap.get(r.question_id) || {};
            return { "Nama Peserta": pr.full_name || "", "NIS": st.student_number || "", "Kelas": cl.name || "",
              "Ujian": examMap.get(s.exam_id)?.title || "", "Jenis Soal": q.question_type || "",
              "Soal": q.question_text || "", "Jawaban": JSON.stringify(r.answer_data ?? null),
              "Ragu-ragu": r.is_doubtful, "Benar": r.is_correct, "Poin Diperoleh": r.awarded_points,
              "Poin Maksimal": q.points, "Umpan Balik Guru": r.teacher_feedback || "",
              "Dikoreksi": r.graded_at, "Dikirim": r.submitted_at };
          });
        } else {
          const { data: violations, error } = sessionIds.length
            ? await client.from("exam_violations").select("id,session_id,violation_type,details,occurrence_number,action_taken,occurred_at").in("session_id", sessionIds).limit(MAX_ROWS)
            : { data: [], error: null };
          if (error) throw error;
          rows = (violations || []).map((r: any) => {
            const s: any = sessionMap.get(r.session_id) || {};
            const st: any = studentMap.get(s.student_id) || {};
            const pr: any = profileMap.get(st.profile_id) || {};
            const cl: any = classMap.get(st.class_id) || {};
            return { "Nama Peserta": pr.full_name || "", "NIS": st.student_number || "", "Kelas": cl.name || "",
              "Ujian": examMap.get(s.exam_id)?.title || "", "Jenis Pelanggaran": r.violation_type,
              "Rincian": JSON.stringify(r.details ?? {}), "Urutan": r.occurrence_number,
              "Tindakan": r.action_taken, "Waktu": r.occurred_at };
          });
        }
      } else if (action === "export_sheet") {
        return response(errorResponse("Jenis lembar ekspor tidak dikenal.", 400, "INVALID_SHEET"), origin);
      }

      const countForSessions = async (table: string) => {
        let total = 0;
        for (let i = 0; i < sessionIds.length; i += 500) {
          const { count, error } = await client.from(table).select("id", { count: "exact", head: true }).in("session_id", sessionIds.slice(i, i + 500));
          if (error) throw error;
          total += count || 0;
        }
        return total;
      };
      const countForExams = async (table: string) => {
        let total = 0;
        for (let i = 0; i < examIds.length; i += 500) {
          const { count, error } = await client.from(table).select("id", { count: "exact", head: true }).in("exam_id", examIds.slice(i, i + 500));
          if (error) throw error;
          total += count || 0;
        }
        return total;
      };
      if (action === "summary") {
        const counts = {
          exams: examRows.length,
          participants: sessionRows.length,
          results: await countForSessions("exam_results"),
          answers: await countForSessions("exam_answers"),
          violations: await countForSessions("exam_violations"),
        };
        return response(successResponse({ period, counts }, "Ringkasan arsip berhasil diambil."), origin);
      }
      const offset = Math.max(0, Math.min(Number(body.offset) || 0, MAX_ROWS));
      const limit = Math.max(1, Math.min(Number(body.limit) || PAGE_SIZE, PAGE_SIZE));
      return response(successResponse({ period, ...sliceResult(rows, offset, limit) }, "Data arsip berhasil diambil."), origin);
    }

    return response(errorResponse("Aksi arsip tidak dikenal.", 400, "INVALID_ACTION"), origin);
  } catch (error) {
    console.error("semester-archive:", error);
    return response(errorResponse(error instanceof Error ? error.message : "Gagal memproses arsip semester.", 500, "ARCHIVE_ERROR"), origin);
  }
});
