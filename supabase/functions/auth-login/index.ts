
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import {
  handleCors,
  withCors,
} from "../_shared/cors.ts";
import {
  errorResponse,
  successResponse,
} from "../_shared/response.ts";

const ALLOWED_ROLES = ["admin", "teacher", "proctor", "student"];

function normalizeUsername(value: string): string {
  return value.trim().toLowerCase();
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

    const body = await req.json();

    const identifier =
      typeof body.identifier === "string"
        ? body.identifier.trim()
        : "";

    const password =
      typeof body.password === "string"
        ? body.password
        : "";

    if (!identifier || !password) {
      return withCors(
        errorResponse("Username/email dan password wajib diisi.", 400),
        origin,
      );
    }

    if (identifier.length > 254 || password.length > 72) {
      return withCors(
        errorResponse("Username/email atau password tidak valid.", 400),
        origin,
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!supabaseUrl || !anonKey || !serviceRoleKey) {
      console.error("Supabase environment variables are incomplete.");

      return withCors(
        errorResponse("Konfigurasi autentikasi server belum lengkap.", 500),
        origin,
      );
    }

    // Client publik hanya digunakan untuk proses login.
    const authClient = createClient(
      supabaseUrl,
      anonKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      },
    );

    // Client service role hanya digunakan di sisi server
    // untuk membaca alias dan memeriksa profil.
    const adminClient = createClient(
      supabaseUrl,
      serviceRoleKey,
      {
        auth: {
          autoRefreshToken: false,
          persistSession: false,
        },
      },
    );

    let authEmail = identifier;
    let expectedProfileId: string | null = null;

    const isEmailLogin = identifier.includes("@");

    if (!isEmailLogin) {
      const username = normalizeUsername(identifier);

      if (!/^[a-z0-9._-]{4,30}$/.test(username)) {
        return withCors(
          errorResponse("Username atau password salah.", 401),
          origin,
        );
      }

      // Cari email internal berdasarkan username siswa.
      const { data: alias, error: aliasError } = await adminClient
        .from("auth_login_aliases")
        .select("profile_id, auth_email, username_normalized")
        .eq("username_normalized", username)
        .maybeSingle();

      if (aliasError) {
        console.error("Username alias lookup error:", aliasError);

        return withCors(
          errorResponse("Layanan login sedang mengalami gangguan.", 500),
          origin,
        );
      }

      if (!alias) {
        return withCors(
          errorResponse("Username atau password salah.", 401),
          origin,
        );
      }

      authEmail = alias.auth_email;
      expectedProfileId = alias.profile_id;
    } else {
      // Email digunakan untuk login petugas.
      const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

      if (!emailPattern.test(identifier)) {
        return withCors(
          errorResponse("Username/email atau password tidak valid.", 400),
          origin,
        );
      }

      authEmail = identifier.toLowerCase();
    }

    // Autentikasi ke Supabase Auth.
    const { data: loginData, error: loginError } =
      await authClient.auth.signInWithPassword({
        email: authEmail,
        password,
      });

    if (
      loginError ||
      !loginData.user ||
      !loginData.session
    ) {
      return withCors(
        errorResponse("Username atau password salah.", 401),
        origin,
      );
    }

    const userId = loginData.user.id;

    // Pastikan username alias benar-benar mengarah ke akun yang login.
    if (
      expectedProfileId &&
      expectedProfileId !== userId
    ) {
      await authClient.auth.signOut();

      return withCors(
        errorResponse("Username atau password salah.", 401),
        origin,
      );
    }

    // Ambil profil pengguna berdasarkan ID Auth.
    const { data: profile, error: profileError } =
      await adminClient
        .from("profiles")
        .select("id, username, full_name, role, is_active")
        .eq("id", userId)
        .maybeSingle();

    if (profileError) {
      console.error("Profile lookup error:", profileError);

      await authClient.auth.signOut();

      return withCors(
        errorResponse("Gagal memeriksa profil pengguna.", 500),
        origin,
      );
    }

    if (!profile || !ALLOWED_ROLES.includes(profile.role)) {
      await authClient.auth.signOut();

      return withCors(
        errorResponse("Akun tidak memiliki profil yang valid.", 403),
        origin,
      );
    }

    // Pastikan jenis login sesuai dengan peran pengguna.
    if (expectedProfileId && profile.role !== "student") {
      await authClient.auth.signOut();

      return withCors(
        errorResponse("Akun siswa tidak valid.", 403),
        origin,
      );
    }

    if (!expectedProfileId && profile.role === "student") {
      await authClient.auth.signOut();

      return withCors(
        errorResponse(
          "Akun siswa harus login menggunakan username.",
          403,
        ),
        origin,
      );
    }

    if (!profile.is_active) {
      await authClient.auth.signOut();

      return withCors(
        errorResponse(
          "Akun Anda dinonaktifkan. Silakan hubungi administrator.",
          403,
        ),
        origin,
      );
    }

    // Data tambahan khusus siswa.
    let studentData = null;

    if (profile.role === "student") {
      const { data: student, error: studentError } =
        await adminClient
          .from("students")
          .select(`
            id,
            student_number,
            class_id,
            room_id,
            is_active,
            classes (
              id,
              name,
              grade_level,
              major
            )
          `)
          .eq("profile_id", userId)
          .maybeSingle();

      if (studentError) {
        console.error("Student lookup error:", studentError);

        await authClient.auth.signOut();

        return withCors(
          errorResponse("Gagal memuat data siswa.", 500),
          origin,
        );
      }

      if (!student || !student.is_active) {
        await authClient.auth.signOut();

        return withCors(
          errorResponse(
            "Data siswa tidak ditemukan atau dinonaktifkan.",
            403,
          ),
          origin,
        );
      }

      studentData = student;
    }

    return withCors(
      successResponse({
        accessToken: loginData.session.access_token,
        refreshToken: loginData.session.refresh_token,
        expiresAt: loginData.session.expires_at,
        tokenType: loginData.session.token_type,
        user: {
          id: profile.id,
          username: profile.username,
          fullName: profile.full_name,
          role: profile.role,
        },
        student: studentData,
        message: "Login berhasil.",
      }),
      origin,
    );
  } catch (error) {
    console.error("Authentication error:", error);

    return withCors(
      errorResponse("Terjadi kesalahan pada server saat login.", 500),
      origin,
    );
  }
});
