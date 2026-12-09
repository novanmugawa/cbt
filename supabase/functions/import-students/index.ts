
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  authenticateRequest,
} from "../_shared/auth.ts";
import {
  getCorsHeaders,
  handleCors,
} from "../_shared/cors.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE_KEY = Deno.env.get(
  "SUPABASE_SERVICE_ROLE_KEY",
)!;

const EMAIL_DOMAIN = Deno.env.get(
  "STUDENT_AUTH_EMAIL_DOMAIN",
);

const supabaseAdmin = createClient(
  SUPABASE_URL,
  SERVICE_ROLE_KEY,
  {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  },
);

type StudentImportRow = {
  student_number: string;
  full_name: string;
  username: string;
  password: string;
  class_id: string;
};

type ImportResult = {
  row: number;
  student_number: string;
  full_name: string;
  success: boolean;
  message: string;
};

function response(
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

function validUUID(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

function normalizeUsername(value: string) {
  return value.trim().toLowerCase();
}

function normalizeStudentNumber(value: string) {
  return value.trim();
}

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("origin") ?? "";

  if (req.method === "OPTIONS") {
    const preflight = handleCors(req);
    if (preflight) return preflight;
  }

  if (req.method !== "POST") {
    return response(
      {
        success: false,
        message: "Metode request tidak diizinkan.",
      },
      405,
      origin,
    );
  }

  try {
    // 1. Autentikasi admin
    const auth = await authenticateRequest(req);

    if (!auth?.user || !auth?.profile) {
      return response(
        {
          success: false,
          message: "Sesi login tidak valid.",
        },
        401,
        origin,
      );
    }

    if (auth.profile.role !== "admin") {
      return response(
        {
          success: false,
          message: "Hanya admin yang dapat mengimpor siswa.",
        },
        403,
        origin,
      );
    }

    // 2. Periksa konfigurasi email alias
    if (
      !EMAIL_DOMAIN ||
      !/^[a-z0-9.-]+$/i.test(EMAIL_DOMAIN)
    ) {
      return response(
        {
          success: false,
          message:
            "Konfigurasi STUDENT_AUTH_EMAIL_DOMAIN belum benar.",
        },
        500,
        origin,
      );
    }

    // 3. Batasi ukuran request
    const contentLength = Number(
      req.headers.get("content-length") ?? 0,
    );

    if (contentLength > 5_000_000) {
      return response(
        {
          success: false,
          message: "Ukuran file impor terlalu besar.",
        },
        413,
        origin,
      );
    }

    const body = await req.json();

    if (
      !Array.isArray(body.students) ||
      body.students.length === 0
    ) {
      return response(
        {
          success: false,
          message: "Data siswa tidak ditemukan.",
        },
        400,
        origin,
      );
    }

    const students: StudentImportRow[] = body.students;

    if (students.length > 500) {
      return response(
        {
          success: false,
          message:
            "Maksimal 500 siswa dalam satu proses impor.",
        },
        400,
        origin,
      );
    }

    // 4. Validasi semua data sebelum membuat akun
    const validationErrors: string[] = [];
    const studentNumbers = new Set<string>();
    const usernames = new Set<string>();

    for (let i = 0; i < students.length; i++) {
      const row = students[i];
      const rowNumber = i + 2;

      if (
        !row ||
        typeof row !== "object"
      ) {
        validationErrors.push(
          `Baris ${rowNumber}: data tidak valid.`,
        );
        continue;
      }

      row.student_number = normalizeStudentNumber(
        String(row.student_number ?? ""),
      );

      row.username = normalizeUsername(
        String(row.username ?? ""),
      );

      row.full_name = String(
        row.full_name ?? "",
      ).trim();

      row.password = String(
        row.password ?? "",
      );

      row.class_id = String(
        row.class_id ?? "",
      ).trim();

      if (
        !/^[A-Za-z0-9-]{4,30}$/.test(
          row.student_number,
        )
      ) {
        validationErrors.push(
          `Baris ${rowNumber}: NIS tidak valid.`,
        );
      }

      if (
        row.full_name.length < 3 ||
        row.full_name.length > 150
      ) {
        validationErrors.push(
          `Baris ${rowNumber}: nama siswa harus 3-150 karakter.`,
        );
      }

      if (
        !/^[a-z0-9._-]{3,50}$/.test(
          row.username,
        )
      ) {
        validationErrors.push(
          `Baris ${rowNumber}: username tidak valid.`,
        );
      }

      if (
        row.password.length < 8 ||
        row.password.length > 72
      ) {
        validationErrors.push(
          `Baris ${rowNumber}: password harus 8-72 karakter.`,
        );
      }

      if (!validUUID(row.class_id)) {
        validationErrors.push(
          `Baris ${rowNumber}: ID kelas tidak valid.`,
        );
      }

      if (
        studentNumbers.has(row.student_number)
      ) {
        validationErrors.push(
          `Baris ${rowNumber}: NIS duplikat dalam file.`,
        );
      }

      if (usernames.has(row.username)) {
        validationErrors.push(
          `Baris ${rowNumber}: username duplikat dalam file.`,
        );
      }

      studentNumbers.add(row.student_number);
      usernames.add(row.username);
    }

    if (validationErrors.length > 0) {
      return response(
        {
          success: false,
          message: "Validasi data impor gagal.",
          errors: validationErrors.slice(0, 100),
          totalErrors: validationErrors.length,
        },
        400,
        origin,
      );
    }

    // 5. Periksa kelas yang digunakan
    const classIds = [
      ...new Set(students.map((s) => s.class_id)),
    ];

    const { data: classes, error: classError } =
      await supabaseAdmin
        .from("classes")
        .select("id, name, is_active")
        .in("id", classIds);

    if (classError) {
      console.error("Class query:", classError);

      return response(
        {
          success: false,
          message: "Gagal memeriksa data kelas.",
        },
        500,
        origin,
      );
    }

    const classMap = new Map(
      (classes ?? []).map((item) => [
        item.id,
        item,
      ]),
    );

    for (let i = 0; i < students.length; i++) {
      const classItem = classMap.get(
        students[i].class_id,
      );

      if (!classItem || !classItem.is_active) {
        validationErrors.push(
          `Baris ${i + 2}: kelas tidak ditemukan atau tidak aktif.`,
        );
      }
    }

    if (validationErrors.length > 0) {
      return response(
        {
          success: false,
          message: "Terdapat kelas yang tidak valid.",
          errors: validationErrors,
        },
        400,
        origin,
      );
    }

    // 6. Periksa NIS yang sudah terdaftar
    const { data: existingStudents, error: existingError } =
      await supabaseAdmin
        .from("students")
        .select("student_number")
        .in(
          "student_number",
          students.map((s) => s.student_number),
        );

    if (existingError) {
      console.error("Existing students:", existingError);

      return response(
        {
          success: false,
          message: "Gagal memeriksa NIS.",
        },
        500,
        origin,
      );
    }

    const existingNumbers = new Set(
      (existingStudents ?? []).map(
        (s) => s.student_number,
      ),
    );

    // 7. Periksa username yang sudah terdaftar
    const { data: existingProfiles, error: profileCheckError } =
      await supabaseAdmin
        .from("profiles")
        .select("username")
        .in(
          "username",
          students.map((s) => s.username),
        );

    if (profileCheckError) {
      console.error(
        "Existing profiles:",
        profileCheckError,
      );

      return response(
        {
          success: false,
          message: "Gagal memeriksa username.",
        },
        500,
        origin,
      );
    }

    const existingUsernames = new Set(
      (existingProfiles ?? []).map(
        (p) => String(p.username).toLowerCase(),
      ),
    );

    // 8. Tolak data yang sudah digunakan
    for (let i = 0; i < students.length; i++) {
      const row = students[i];

      if (existingNumbers.has(row.student_number)) {
        validationErrors.push(
          `Baris ${i + 2}: NIS ${row.student_number} sudah terdaftar.`,
        );
      }

      if (existingUsernames.has(row.username)) {
        validationErrors.push(
          `Baris ${i + 2}: username ${row.username} sudah digunakan.`,
        );
      }
    }

    if (validationErrors.length > 0) {
      return response(
        {
          success: false,
          message: "Terdapat data siswa yang sudah terdaftar.",
          errors: validationErrors,
        },
        409,
        origin,
      );
    }

    // 9. Proses pembuatan akun dan data siswa
    const results: ImportResult[] = [];

    let successCount = 0;
    let failedCount = 0;

    for (let i = 0; i < students.length; i++) {
      const row = students[i];

      const email =
        `${row.username}@${EMAIL_DOMAIN}`;

      let authUserId: string | null = null;

      try {
        // Buat akun autentikasi
        const { data: authData, error: authError } =
          await supabaseAdmin.auth.admin.createUser({
            email,
            password: row.password,
            email_confirm: true,
            user_metadata: {
              username: row.username,
              full_name: row.full_name,
              account_type: "student",
            },
          });

        if (authError || !authData.user) {
          throw new Error(
            authError?.message ??
              "Gagal membuat akun autentikasi.",
          );
        }

        authUserId = authData.user.id;

        // Trigger database dapat membuat profil awal.
        // Upsert memperbarui data profil tersebut.
        const { error: profileError } =
          await supabaseAdmin
            .from("profiles")
            .upsert(
              {
                id: authUserId,
                username: row.username,
                full_name: row.full_name,
                role: "student",
                is_active: true,
              },
              {
                onConflict: "id",
              },
            );

        if (profileError) {
          throw new Error(
            `Gagal membuat profil: ${profileError.message}`,
          );
        }

        // Simpan data siswa
        const { error: studentError } =
          await supabaseAdmin
            .from("students")
            .insert({
              profile_id: authUserId,
              student_number: row.student_number,
              class_id: row.class_id,
              is_active: true,
            });

        if (studentError) {
          throw new Error(
            `Gagal menyimpan data siswa: ${studentError.message}`,
          );
        }

        successCount++;

        results.push({
          row: i + 2,
          student_number: row.student_number,
          full_name: row.full_name,
          success: true,
          message: "Berhasil diimpor.",
        });
      } catch (error) {
        console.error(
          `Import row ${i + 2}:`,
          error,
        );

        // Hapus akun Auth jika proses penyimpanan gagal.
        if (authUserId) {
          const { error: deleteError } =
            await supabaseAdmin.auth.admin.deleteUser(
              authUserId,
            );

          if (deleteError) {
            console.error(
              "Rollback Auth user:",
              deleteError,
            );
          }
        }

        failedCount++;

        results.push({
          row: i + 2,
          student_number: row.student_number,
          full_name: row.full_name,
          success: false,
          message:
            error instanceof Error
              ? error.message
              : "Gagal mengimpor siswa.",
        });
      }
    }

    // 10. Audit aktivitas impor
    const { error: auditError } =
      await supabaseAdmin
        .from("audit_logs")
        .insert({
          actor_profile_id: auth.user.id,
          action: "import_students",
          entity_table: "students",
          entity_id: null,
          details: {
            total: students.length,
            success: successCount,
            failed: failedCount,
          },
        });

    if (auditError) {
      console.error("Import audit:", auditError);
    }

    return response(
      {
        success: failedCount === 0,
        message:
          failedCount === 0
            ? "Seluruh siswa berhasil diimpor."
            : "Impor selesai dengan beberapa kegagalan.",
        summary: {
          total: students.length,
          success: successCount,
          failed: failedCount,
        },
        results,
      },
      200,
      origin,
    );
  } catch (error) {
    console.error("Student import error:", error);

    return response(
      {
        success: false,
        message: "Terjadi kesalahan pada proses impor siswa.",
      },
      500,
      origin,
    );
  }
});
