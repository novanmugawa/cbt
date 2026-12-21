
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

type StaffRole = "admin" | "teacher" | "proctor";

type CreateAccountInput = {
  fullName: string;
  username: string;
  email: string;
  password: string;
  role: StaffRole;
};

const ALLOWED_ROLES: StaffRole[] = [
  "admin",
  "teacher",
  "proctor",
];

function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
}

function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

function validateInput(
  input: CreateAccountInput,
): string | null {
  if (
    typeof input.fullName !== "string" ||
    input.fullName.trim().length < 2 ||
    input.fullName.trim().length > 150
  ) {
    return "Nama lengkap harus berisi 2–150 karakter.";
  }

  const username = normalizeUsername(input.username || "");

  if (!/^[a-z0-9._-]{4,30}$/.test(username)) {
    return "Username harus 4–30 karakter dan hanya menggunakan huruf, angka, titik, garis bawah, atau tanda hubung.";
  }

  const email = normalizeEmail(input.email || "");

  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return "Format email tidak valid.";
  }

  if (
    typeof input.password !== "string" ||
    input.password.length < 8 ||
    input.password.length > 72
  ) {
    return "Password harus 8–72 karakter.";
  }

  if (!ALLOWED_ROLES.includes(input.role)) {
    return "Peran akun tidak valid.";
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

    // Pastikan pemanggil sudah login.
    const auth = await authenticateRequest(req);

    if (!auth?.success || !auth.user || !auth.user.isActive) {
      return withCors(
        errorResponse("Silakan login terlebih dahulu.", 401),
        origin,
      );
    }

    // Hanya admin yang boleh membuat akun petugas.
    if (auth.user.role !== "admin") {
      return withCors(
        errorResponse(
          "Hanya administrator yang dapat membuat akun petugas.",
          403,
        ),
        origin,
      );
    }

    const body = await req.json();

    const input: CreateAccountInput = {
      fullName: body.fullName,
      username: body.username,
      email: body.email,
      password: body.password,
      role: body.role,
    };

    const validationError = validateInput(input);

    if (validationError) {
      return withCors(
        errorResponse(validationError, 400),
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

    const username = normalizeUsername(input.username);
    const email = normalizeEmail(input.email);

    // Periksa apakah username sudah digunakan.
    const { data: existingUsername, error: usernameError } =
      await supabase
        .from("profiles")
        .select("id")
        .eq("username", username)
        .maybeSingle();

    if (usernameError) {
      console.error("Username lookup error:", usernameError);

      return withCors(
        errorResponse("Gagal memeriksa username.", 500),
        origin,
      );
    }

    if (existingUsername) {
      return withCors(
        errorResponse("Username sudah digunakan.", 409),
        origin,
      );
    }

    // Buat akun di Supabase Auth.
    const { data: authData, error: authError } =
      await supabase.auth.admin.createUser({
        email,
        password: input.password,
        email_confirm: true,
        user_metadata: {
          full_name: input.fullName.trim(),
          username,
          role: input.role,
        },
      });

    if (authError || !authData.user) {
      console.error("Create staff auth error:", authError);

      return withCors(
        errorResponse(
          "Gagal membuat akun autentikasi. Periksa email dan pastikan belum digunakan.",
          400,
        ),
        origin,
      );
    }

    const userId = authData.user.id;

    // Simpan profil petugas.
    const { error: profileError } = await supabase
      .from("profiles")
      .update({
        username,
        full_name: input.fullName.trim(),
        role: input.role,
        is_active: true,
      })
      .eq("id", userId);

    if (profileError) {
      console.error("Create staff profile error:", profileError);

      // Bersihkan akun Auth jika profil gagal dibuat.
      await supabase.auth.admin.deleteUser(userId);

      return withCors(
        errorResponse(
          "Gagal menyimpan profil petugas. Akun autentikasi telah dibersihkan jika penghapusan berhasil.",
          500,
        ),
        origin,
      );
    }

    // Catat aktivitas administrator.
    const { error: auditError } = await supabase
      .from("audit_logs")
      .insert({
        actor_profile_id: auth.user.id,
        action: "create_staff_account",
        entity_table: "profiles",
        entity_id: userId,
        details: {
          username,
          email,
          role: input.role,
          full_name: input.fullName.trim(),
        },
      });

    if (auditError) {
      console.error("Staff account audit error:", auditError);
      // Akun tidak dihapus hanya karena pencatatan audit gagal.
    }

    return withCors(
      successResponse({
        user: {
          id: userId,
          username,
          fullName: input.fullName.trim(),
          email,
          role: input.role,
          isActive: true,
        },
        message: "Akun petugas berhasil dibuat.",
      }),
      origin,
    );
  } catch (error) {
    console.error("Create staff account error:", error);

    return withCors(
      errorResponse(
        "Terjadi kesalahan pada server saat membuat akun petugas.",
        500,
      ),
      origin,
    );
  }
});
