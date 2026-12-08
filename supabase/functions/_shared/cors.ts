
/**
 * CBT ASTS - CORS Configuration
 * SMK Muhammadiyah 3 Wates
 *
 * Mengatur komunikasi antara frontend dan Supabase Edge Functions.
 *
 * PENTING:
 * - Jangan gunakan wildcard (*) untuk production.
 * - Masukkan domain Cloudflare Pages yang benar.
 * - Jangan memasukkan SUPABASE_SERVICE_ROLE_KEY ke frontend.
 */

const PRODUCTION_ORIGINS = [
    'https://cbt-asts.pages.dev'
];

/**
 * Daftar origin yang diperbolehkan.
 *
 * Tambahkan domain Cloudflare Pages milik sekolah
 * setelah nama proyek ditentukan.
 */
function getAllowedOrigins(): string[] {
    const configuredOrigins = Deno.env.get('ALLOWED_ORIGINS');

    if (configuredOrigins) {
        return configuredOrigins
            .split(',')
            .map(origin => origin.trim())
            .filter(Boolean);
    }

    return PRODUCTION_ORIGINS;
}

/**
 * Membuat header CORS.
 */
export function getCorsHeaders(origin: string | null): HeadersInit {
    const allowedOrigins = getAllowedOrigins();

    const originAllowed = Boolean(
        origin && allowedOrigins.includes(origin)
    );

    return {
        'Access-Control-Allow-Origin': originAllowed
            ? origin!
            : allowedOrigins[0],

        'Access-Control-Allow-Headers': [
            'authorization',
            'x-client-info',
            'apikey',
            'content-type',
            'x-request-id'
        ].join(', '),

        'Access-Control-Allow-Methods': [
            'GET',
            'POST',
            'PUT',
            'PATCH',
            'DELETE',
            'OPTIONS'
        ].join(', '),

        'Access-Control-Max-Age': '86400',
        'Vary': 'Origin'
    };
}

/**
 * Menangani preflight request browser.
 */
export function handleCors(req: Request): Response | null {
    if (req.method !== 'OPTIONS') {
        return null;
    }

    const origin = req.headers.get('origin');
    const allowedOrigins = getAllowedOrigins();

    if (origin && !allowedOrigins.includes(origin)) {
        return new Response(
            JSON.stringify({
                success: false,
                message: 'Origin tidak diizinkan.'
            }),
            {
                status: 403,
                headers: {
                    'Content-Type': 'application/json',
                    'Vary': 'Origin'
                }
            }
        );
    }

    return new Response('ok', {
        status: 200,
        headers: getCorsHeaders(origin)
    });
}

/**
 * Menambahkan header CORS ke response.
 */
export function withCors(
    response: Response,
    origin: string | null
): Response {
    const headers = new Headers(response.headers);
    const corsHeaders = getCorsHeaders(origin);

    Object.entries(corsHeaders).forEach(([key, value]) => {
        headers.set(key, String(value));
    });

    return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers
    });
}
