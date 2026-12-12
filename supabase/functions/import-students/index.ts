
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

type StudentImportInput = {
  studentNumber: string;
  fullName: string;
  username: string;
  password: string;
  classId: string;
};

const MAX_STUDENTS = 500;
const STUDENT_EMAIL_DOMAIN = "students.cbt-asts.invalid";

function isUuid(value: unknown): value is string {
  return typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
      .test(value);
}

function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

function validateStudent(
  student: StudentImportInput,
  index: number,
): string | null {
  if (!student || typeof student !== "object") {
    return `Data siswa nomor ${index + 1} tidak valid.`;
  }

  if (
    typeof student.studentNumber !== "string" ||
    !/^[a-zA-Z0-9-]{4,30}$/.test(student.studentNumber.trim())
  ) {
    return `Nomor induk siswa nomor ${index + 1} tidak valid.`;
  }

  if (
    typeof student.fullName !== "string" ||
    student.fullName.trim().length < 2 ||
    student.fullName.trim().length > 150
  ) {
    return `Nama siswa nomor ${index + 1} tidak valid.`;
  }

  const username = normalizeUsername(student.username || "");

  if (!/^[a-z0-9._-]{4,30}$/.test(username)) {
    return `Username siswa nomor ${index + 1} harus 4–30 karakter dan hanya menggunakan huruf, angka, titik, garis bawah, atau tanda hubung.`;
  }

  if (
    typeof student.password !== "string" ||
    student.password.length < 8 ||
    student.password.length > 72
  ) {
    return `Password siswa nomor ${index + 1} minimal 8 karakter dan maksimal 72 karakter.`;
  }

  if (!isUuid(student.classId)) {
    return `ID kelas siswa nomor ${index + 1} tidak valid.`;
  }

  return null;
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

    if (!auth?.success || !auth.user || !auth.user.isActive) {
      return withCors(
        errorResponse("Silakan login terlebih dahulu.", 401),
        origin,
      );
    }

    if (auth.user.role !== "admin") {
      return withCors(
        errorResponse("Hanya admin yang dapat mengimpor data siswa.", 403),
        origin,
      );
    }

    const body = await req.json();
    const students = body.students;

    if (
      !Array.isArray(students) ||
      students.length === 0 ||
      students.length > MAX_STUDENTS
    ) {
      return withCors(
        errorResponse(
          `Jumlah siswa harus antara 1 sampai ${MAX_STUDENTS}.`,
          400,
        ),
        origin,
      );
    }

    const studentNumbers = new Set<string>();
    const usernames = new Set<string>();

    for (let i = 0; i < students.length; i++) {
      const validationError = validateStudent(students[i], i);

      if (validationError) {
        return withCors(errorResponse(validationError, 400), origin);
      }

      const studentNumber = students[i].studentNumber.trim().toLowerCase();
      const username = normalizeUsername(students[i].username);

      if (studentNumbers.has(studentNumber)) {
        return withCors(
          errorResponse(
            `Nomor induk ${students[i].studentNumber} muncul lebih dari sekali dalam file impor.`,
            400,
          ),
          origin,
        );
      }

      if (usernames.has(username)) {
        return withCors(
          errorResponse(
            `Username ${username} muncul lebih dari sekali dalam file impor.`,
            400,
          ),
          origin,
        );
      }

      studentNumbers.add(studentNumber);
      usernames.add(username);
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

    // Pastikan seluruh kelas tersedia dan aktif.
    const classIds = [
      ...new Set(students.map((student: StudentImportInput) => student.classId)),
    ];

    const { data: classes, error: classError } = await supabase
      .from("classes")
      .select("id")
      .in("id", classIds)
      .eq("is_active", true);

    if (classError) {
      console.error("Class lookup error:", classError);

      return withCors(
        errorResponse("Gagal memeriksa data kelas.", 500),
        origin,
      );
    }

    const activeClassIds = new Set(
      (classes || []).map((item: { id: string }) => item.id),
    );

    for (const student of students as StudentImportInput[]) {
      if (!activeClassIds.has(student.classId)) {
        return withCors(
          errorResponse(
            `Kelas untuk siswa ${student.fullName} tidak ditemukan atau tidak aktif.`,
            400,
          ),
          origin,
        );
      }
    }

    const normalizedUsernames = [...usernames];
    const normalizedStudentNumbers = [...studentNumbers];

    // Periksa nomor induk yang sudah terdaftar.
    const { data: existingNumbers, error: numberError } = await supabase
      .from("students")
      .select("student_number")
      .in("student_number", normalizedStudentNumbers);

    if (numberError) {
      console.error("Student number lookup error:", numberError);

      return withCors(
        errorResponse("Gagal memeriksa nomor induk siswa.", 500),
        origin,
      );
    }

    if (existingNumbers && existingNumbers.length > 0) {
      return withCors(
        errorResponse(
          `Nomor induk ${existingNumbers[0].student_number} sudah terdaftar.`,
          409,
        ),
        origin,
      );
    }

    // Periksa username pada profil.
    const { data: existingProfiles, error: profileLookupError } =
      await supabase
        .from("profiles")
        .select("username")
        .in("username", normalizedUsernames);

    if (profileLookupError) {
      console.error("Profile lookup error:", profileLookupError);

      return withCors(
        errorResponse("Gagal memeriksa username.", 500),
        origin,
      );
    }

    if (existingProfiles && existingProfiles.length > 0) {
      return withCors(
        errorResponse(
          `Username ${existingProfiles[0].username} sudah digunakan.`,
          409,
        ),
        origin,
      );
    }

    // Periksa juga tabel alias autentikasi.
    const { data: existingAliases, error: aliasLookupError } =
      await supabase
        .from("auth_login_aliases")
        .select("username_normalized")
        .in("username_normalized", normalizedUsernames);

    if (aliasLookupError) {
      console.error("Alias lookup error:", aliasLookupError);

      return withCors(
        errorResponse(
          "Gagal memeriksa data username autentikasi. Pastikan migration auth sudah diterapkan.",
          500,
        ),
        origin,
      );
    }

    if (existingAliases && existingAliases.length > 0) {
      return withCors(
        errorResponse(
          `Username ${existingAliases[0].username_normalized} sudah digunakan.`,
          409,
        ),
        origin,
      );
    }

    const createdUserIds: string[] = [];
    let importedCount = 0;

    async function rollbackCreatedUsers() {
      for (const userId of [...createdUserIds].reverse()) {
        // Hapus data siswa dan alias secara eksplisit.
        await supabase
          .from("students")
          .delete()
          .eq("profile_id", userId);

        await supabase
          .from("auth_login_aliases")
          .delete()
          .eq("profile_id", userId);

        await supabase
          .from("profiles")
          .delete()
          .eq("id", userId);

        await supabase.auth.admin.deleteUser(userId);
      }
    }

    for (let i = 0; i < students.length; i++) {
      const student = students[i] as StudentImportInput;
      const username = normalizeUsername(student.username);
      const authEmail = `${username}@${STUDENT_EMAIL_DOMAIN}`;

      // Buat akun autentikasi.
      const { data: authData, error: authError } =
        await supabase.auth.admin.createUser({
          email: authEmail,
          password: student.password,
          email_confirm: true,
          user_metadata: {
            username,
            full_name: student.fullName.trim(),
            role: "student",
          },
        });

      if (authError || !authData.user) {
        console.error("Create auth user error:", authError);

        await rollbackCreatedUsers();

        return withCors(
          errorResponse(
            `Gagal membuat akun siswa nomor ${i + 1}. Proses impor dibatalkan.`,
            500,
          ),
          origin,
        );
      }

      const userId = authData.user.id;
      createdUserIds.push(userId);

      // Trigger auth.users sudah membuat profil. Perbarui profil tersebut,
      // jangan INSERT duplikat.
      const { error: profileError } = await supabase
        .from("profiles")
        .update({
          username,
          full_name: student.fullName.trim(),
          role: "student",
          is_active: true,
        })
        .eq("id", userId);

      if (profileError) {
        console.error("Create profile error:", profileError);

        await rollbackCreatedUsers();

        return withCors(
          errorResponse(
            `Gagal menyimpan profil siswa nomor ${i + 1}. Proses impor dibatalkan.`,
            500,
          ),
          origin,
        );
      }

      // Buat data siswa.
      const { error: studentError } = await supabase
        .from("students")
        .insert({
          profile_id: userId,
          student_number: student.studentNumber.trim(),
          class_id: student.classId,
          is_active: true,
        });

      if (studentError) {
        console.error("Create student record error:", studentError);

        await rollbackCreatedUsers();

        return withCors(
          errorResponse(
            `Gagal menyimpan data siswa nomor ${i + 1}. Proses impor dibatalkan.`,
            500,
          ),
          origin,
        );
      }

      // Hubungkan username dengan email internal Supabase Auth.
      const { error: aliasError } = await supabase
        .from("auth_login_aliases")
        .insert({
          profile_id: userId,
          username_normalized: username,
          auth_email: authEmail,
        });

      if (aliasError) {
        console.error("Create login alias error:", aliasError);

        await rollbackCreatedUsers();

        return withCors(
          errorResponse(
            `Gagal menyimpan alias login siswa nomor ${i + 1}. Proses impor dibatalkan.`,
            500,
          ),
          origin,
        );
      }

      importedCount++;
    }

    // Catat aktivitas impor.
    const { error: auditError } = await supabase
      .from("audit_logs")
      .insert({
        actor_profile_id: auth.user.id,
        action: "import_students",
        entity_table: "students",
        entity_id: null,
        details: {
          imported_count: importedCount,
          class_ids: classIds,
          usernames: normalizedUsernames,
        },
      });

    if (auditError) {
      console.error("Import audit log error:", auditError);
      // Data siswa tetap dipertahankan jika pencatatan audit gagal.
    }

    return withCors(
      successResponse({
        importedCount,
        message: `${importedCount} akun siswa berhasil dibuat.`,
      }),
      origin,
    );
  } catch (error) {
    console.error("Import students error:", error);

    return withCors(
      errorResponse(
        "Terjadi kesalahan pada server saat mengimpor data siswa.",
        500,
      ),
      origin,
    );
  }
});
