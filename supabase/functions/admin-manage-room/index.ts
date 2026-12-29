import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { handleCors, withCors } from "../_shared/cors.ts";
import { errorResponse, successResponse } from "../_shared/response.ts";
import { authenticateRequest } from "../_shared/auth.ts";

const clean = (v: unknown, max = 120) => typeof v === "string" && v.trim() && v.trim().length <= max ? v.trim() : null;

Deno.serve(async (req: Request) => {
  const cors = handleCors(req);
  if (cors) return cors;
  const origin = req.headers.get("origin");
  try {
    if (req.method !== "POST") return withCors(errorResponse("Metode tidak diizinkan.", 405), origin);
    const auth = await authenticateRequest(req);
    if (!auth?.success || !auth.user?.isActive) return withCors(errorResponse("Silakan login kembali.", 401), origin);
    if (auth.user.role !== "admin") return withCors(errorResponse("Hanya Admin aktif yang dapat mengelola ruang ujian.", 403), origin);

    const url = Deno.env.get("SUPABASE_URL");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !key) return withCors(errorResponse("Konfigurasi server belum lengkap.", 500), origin);
    const db = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
    const body = await req.json();
    const action = String(body.action || "");

    if (action === "list") {
      const [rooms, students, proctors, assignments] = await Promise.all([
        db.from("rooms").select("id,name,location_note,capacity,is_active,created_at").order("name"),
        db.from("students").select("id,profile_id,student_number,class_id,room_id,is_active,profiles(full_name),classes(name)").eq("is_active", true).order("student_number"),
        db.from("profiles").select("id,full_name,username,is_active").eq("role", "proctor").eq("is_active", true).order("full_name"),
        db.from("room_proctors").select("room_id,proctor_profile_id,profiles:proctor_profile_id(full_name,username)")
      ]);
      const failure = rooms.error || students.error || proctors.error || assignments.error;
      if (failure) throw failure;
      return withCors(successResponse({ rooms: rooms.data || [], students: students.data || [], proctors: proctors.data || [], assignments: assignments.data || [] }), origin);
    }

    if (action === "create" || action === "update") {
      const name = clean(body.data?.name, 100);
      const location_note = body.data?.location_note == null ? null : clean(body.data.location_note, 200);
      const capacity = Number(body.data?.capacity);
      if (!name || !Number.isInteger(capacity) || capacity < 1 || capacity > 500 || (body.data?.location_note && !location_note)) {
        return withCors(errorResponse("Nama ruang wajib diisi. Kapasitas harus 1–500 dan keterangan maksimal 200 karakter.", 400), origin);
      }
      const payload = { name, location_note, capacity, is_active: body.data?.is_active !== false };
      const result = action === "create"
        ? await db.from("rooms").insert(payload).select("id,name,location_note,capacity,is_active").single()
        : await db.from("rooms").update(payload).eq("id", body.room_id).select("id,name,location_note,capacity,is_active").single();
      if (result.error) throw result.error;
      await db.from("audit_logs").insert({ actor_profile_id: auth.user.id, action: action + "_room", entity_table: "rooms", entity_id: result.data.id, details: payload });
      return withCors(successResponse({ record: result.data }, "Data ruang berhasil disimpan."), origin);
    }

    if (action === "set_status") {
      const result = await db.from("rooms").update({ is_active: body.is_active === true }).eq("id", body.room_id).select("id,is_active").single();
      if (result.error) throw result.error;
      await db.from("audit_logs").insert({ actor_profile_id: auth.user.id, action: "set_room_status", entity_table: "rooms", entity_id: body.room_id, details: { is_active: body.is_active === true } });
      return withCors(successResponse({ record: result.data }, "Status ruang diperbarui."), origin);
    }

    if (action === "assign_student") {
      const roomId = clean(body.room_id, 64), studentId = clean(body.student_id, 64);
      if (!roomId || !studentId) return withCors(errorResponse("Ruang dan siswa wajib dipilih.", 400), origin);
      const [{ data: room, error: roomError }, { data: student, error: studentError }] = await Promise.all([
        db.from("rooms").select("id,capacity,is_active").eq("id", roomId).single(),
        db.from("students").select("id,room_id,is_active").eq("id", studentId).single()
      ]);
      if (roomError || studentError || !room || !student) throw roomError || studentError || new Error("Data ruang atau siswa tidak ditemukan.");
      if (!room.is_active || !student.is_active) return withCors(errorResponse("Ruang dan siswa harus berstatus aktif.", 409), origin);
      const { count, error: countError } = await db.from("students").select("id", { count: "exact", head: true }).eq("room_id", roomId).eq("is_active", true);
      if (countError) throw countError;
      if (student.room_id !== roomId && (count || 0) >= room.capacity) return withCors(errorResponse("Kapasitas ruang sudah penuh.", 409), origin);
      const result = await db.from("students").update({ room_id: roomId }).eq("id", studentId).select("id,room_id").single();
      if (result.error) throw result.error;
      await db.from("audit_logs").insert({ actor_profile_id: auth.user.id, action: "assign_student_room", entity_table: "students", entity_id: studentId, details: { room_id: roomId } });
      return withCors(successResponse({ record: result.data }, "Siswa berhasil ditempatkan ke ruang."), origin);
    }

    if (action === "unassign_student") {
      const studentId = clean(body.student_id, 64);
      if (!studentId) return withCors(errorResponse("ID siswa wajib diisi.", 400), origin);
      const result = await db.from("students").update({ room_id: null }).eq("id", studentId).select("id,room_id").single();
      if (result.error) throw result.error;
      return withCors(successResponse({ record: result.data }, "Penempatan siswa dilepas."), origin);
    }

    if (action === "assign_proctor" || action === "unassign_proctor") {
      const roomId = clean(body.room_id, 64), proctorId = clean(body.proctor_id, 64);
      if (!roomId || !proctorId) return withCors(errorResponse("Ruang dan akun Proktor wajib dipilih.", 400), origin);
      if (action === "assign_proctor") {
        const { data: existing, error: findError } = await db.from("room_proctors").select("room_id").eq("room_id", roomId).eq("proctor_profile_id", proctorId).maybeSingle();
        if (findError) throw findError;
        if (!existing) {
          const { error } = await db.from("room_proctors").insert({ room_id: roomId, proctor_profile_id: proctorId });
          if (error) throw error;
        }
      } else {
        const { error } = await db.from("room_proctors").delete().eq("room_id", roomId).eq("proctor_profile_id", proctorId);
        if (error) throw error;
      }
      await db.from("audit_logs").insert({ actor_profile_id: auth.user.id, action, entity_table: "room_proctors", entity_id: roomId, details: { room_id: roomId, proctor_profile_id: proctorId } });
      return withCors(successResponse({}, action === "assign_proctor" ? "Proktor berhasil ditugaskan." : "Penugasan Proktor dilepas."), origin);
    }

    if (action === "delete") {
      const roomId = clean(body.room_id, 64);
      if (!roomId) return withCors(errorResponse("ID ruang wajib diisi.", 400), origin);
      const [{ count: studentCount, error: studentError }, { count: proctorCount, error: proctorError }] = await Promise.all([
        db.from("students").select("id", { count: "exact", head: true }).eq("room_id", roomId),
        db.from("room_proctors").select("room_id", { count: "exact", head: true }).eq("room_id", roomId)
      ]);
      if (studentError || proctorError) throw studentError || proctorError;
      if ((studentCount || 0) > 0 || (proctorCount || 0) > 0) return withCors(errorResponse("Ruang masih memiliki siswa atau penugasan Proktor. Kosongkan relasi atau nonaktifkan ruang.", 409), origin);
      const result = await db.from("rooms").delete().eq("id", roomId).select("id").maybeSingle();
      if (result.error) throw result.error;
      if (!result.data) return withCors(errorResponse("Ruang tidak ditemukan.", 404), origin);
      await db.from("audit_logs").insert({ actor_profile_id: auth.user.id, action: "delete_room", entity_table: "rooms", entity_id: roomId, details: {} });
      return withCors(successResponse({ record: result.data }, "Ruang berhasil dihapus."), origin);
    }

    return withCors(errorResponse("Operasi tidak dikenal.", 400), origin);
  } catch (error) {
    console.error("admin-manage-room:", error);
    const err = error as { code?: string; message?: string };
    const code = err?.code;
    const status = code === "23505" ? 409 : code === "23503" ? 409 : 400;
    return withCors(errorResponse(code === "23505" ? "Nama ruang atau penugasan sudah tersedia." : code === "23503" ? "Data ruang masih digunakan oleh data lain." : err?.message || "Operasi ruang gagal.", status), origin);
  }
});