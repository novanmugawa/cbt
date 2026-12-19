/**
 * CBT ASTS - CORS Configuration
 * SMK Muhammadiyah 3 Wates
 *
 * Mengatur komunikasi antara frontend dan Supabase Edge Functions.
 * Jangan gunakan wildcard (*) dan jangan memasukkan service role key
 * ke frontend.
 */

const DEFAULT_ALLOWED_ORIGINS = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'https://cbt-asts.pages.dev',
    'https://cbt-fbpro--preview-dhzvitj3.web.app',
    'https://cbt-fbpro.web.app'
];

/**
 * ALLOWED_ORIGINS dapat berisi daftar origin dipisahkan koma.
 * Contoh:
 * ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173,https://cbt-asts.pages.dev
 */
function getAllowedOrigins(): string[] {
    const configuredOrigins = Deno.env.get('ALLOWED_ORIGINS');

    // Gabungkan origin tambahan dari environment dengan origin resmi.
    // Dengan demikian, ALLOWED_ORIGINS tidak menghapus domain Firebase.
    const origins = [
        ...DEFAULT_ALLOWED_ORIGINS,
        ...(configuredOrigins ? configuredOrigins.split(',') : [])
    ];

    return [...new Set(
        origins
            .map(origin => origin.trim().replace(/\/$/, ''))
            .filter(origin => {
                if (!origin) return false;

                try {
                    const url = new URL(origin);
                    return (
                        (url.protocol === 'https:' || url.protocol === 'http:') &&
                        url.origin === origin
                    );
                } catch {
                    return false;
                }
            })
    )];
}

/**
 * Membuat header CORS. Origin yang tidak diizinkan tidak
 * memperoleh Access-Control-Allow-Origin.
 */
export function getCorsHeaders(origin: string | null): HeadersInit {
    const allowedOrigins = getAllowedOrigins();
    const headers: Record<string, string> = {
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

    if (origin && allowedOrigins.includes(origin)) {
        headers['Access-Control-Allow-Origin'] = origin;
    }

    return headers;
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
