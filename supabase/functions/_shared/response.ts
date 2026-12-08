
/**
 * CBT ASTS - Standard API Response
 * SMK Muhammadiyah 3 Wates
 *
 * Standar respons untuk seluruh Supabase Edge Functions.
 */

export interface ApiSuccess<T = unknown> {
    success: true;
    message: string;
    data?: T;
    timestamp: string;
}

export interface ApiError {
    success: false;
    message: string;
    code: string;
    details?: unknown;
    timestamp: string;
}

export interface Pagination {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
}

/**
 * Membuat timestamp server.
 */
function getTimestamp(): string {
    return new Date().toISOString();
}

/**
 * Respons berhasil.
 */
export function successResponse<T>(
    data?: T,
    message = 'Permintaan berhasil diproses.',
    status = 200
): Response {
    const body: ApiSuccess<T> = {
        success: true,
        message,
        ...(data !== undefined ? { data } : {}),
        timestamp: getTimestamp()
    };

    return new Response(JSON.stringify(body), {
        status,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store'
        }
    });
}

/**
 * Respons error.
 */
export function errorResponse(
    message = 'Terjadi kesalahan pada server.',
    status = 500,
    code = 'INTERNAL_SERVER_ERROR',
    details?: unknown
): Response {
    const body: ApiError = {
        success: false,
        message,
        code,
        ...(details !== undefined ? { details } : {}),
        timestamp: getTimestamp()
    };

    return new Response(JSON.stringify(body), {
        status,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store'
        }
    });
}

/**
 * Respons kesalahan autentikasi.
 */
export function unauthorizedResponse(
    message = 'Silakan login terlebih dahulu.'
): Response {
    return errorResponse(
        message,
        401,
        'UNAUTHORIZED'
    );
}

/**
 * Respons akses ditolak.
 */
export function forbiddenResponse(
    message = 'Anda tidak memiliki hak akses.'
): Response {
    return errorResponse(
        message,
        403,
        'FORBIDDEN'
    );
}

/**
 * Respons data tidak ditemukan.
 */
export function notFoundResponse(
    message = 'Data tidak ditemukan.'
): Response {
    return errorResponse(
        message,
        404,
        'NOT_FOUND'
    );
}

/**
 * Respons validasi gagal.
 */
export function validationErrorResponse(
    message = 'Data yang dikirim tidak valid.',
    details?: unknown
): Response {
    return errorResponse(
        message,
        422,
        'VALIDATION_ERROR',
        details
    );
}

/**
 * Respons konflik data.
 */
export function conflictResponse(
    message = 'Data mengalami konflik.'
): Response {
    return errorResponse(
        message,
        409,
        'CONFLICT'
    );
}

/**
 * Respons terlalu banyak permintaan.
 */
export function rateLimitResponse(
    message = 'Terlalu banyak permintaan. Silakan coba kembali.'
): Response {
    return errorResponse(
        message,
        429,
        'RATE_LIMIT_EXCEEDED'
    );
}

/**
 * Respons server tidak tersedia.
 */
export function serviceUnavailableResponse(
    message = 'Layanan sementara tidak tersedia.'
): Response {
    return errorResponse(
        message,
        503,
        'SERVICE_UNAVAILABLE'
    );
}

/**
 * Membuat metadata pagination.
 */
export function createPagination(
    total: number,
    page = 1,
    limit = 50
): Pagination {
    const safePage = Math.max(1, Math.floor(page));
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    const safeTotal = Math.max(0, total);

    return {
        page: safePage,
        limit: safeLimit,
        total: safeTotal,
        totalPages: Math.ceil(safeTotal / safeLimit)
    };
}

/**
 * Respons berhasil dengan pagination.
 */
export function paginatedResponse<T>(
    items: T[],
    pagination: Pagination,
    message = 'Data berhasil diambil.'
): Response {
    return successResponse(
        {
            items,
            pagination
        },
        message
    );
}

/**
 * Membaca JSON request dengan penanganan error.
 */
export async function readJsonBody<T = Record<string, unknown>>(
    req: Request
): Promise<T> {
    const contentType = req.headers.get('content-type') || '';

    if (!contentType.toLowerCase().includes('application/json')) {
        throw new Error('Content-Type harus application/json.');
    }

    const rawBody = await req.text();

    if (!rawBody) {
        throw new Error('Body permintaan tidak boleh kosong.');
    }

    try {
        return JSON.parse(rawBody) as T;
    } catch {
        throw new Error('Format JSON tidak valid.');
    }
}

/**
 * Membatasi panjang pesan yang ditampilkan ke pengguna.
 */
export function safeErrorMessage(
    error: unknown,
    fallback = 'Terjadi kesalahan pada server.'
): string {
    if (error instanceof Error && error.message) {
        return error.message.slice(0, 500);
    }

    return fallback;
}

/**
 * Menangani error tidak terduga.
 *
 * Jangan mengirim stack trace, query SQL, token,
 * atau informasi rahasia kepada pengguna.
 */
export function handleApiError(error: unknown): Response {
    console.error('[CBT ASTS API ERROR]', error);

    return errorResponse(
        'Terjadi kesalahan pada server. Silakan coba kembali.',
        500,
        'INTERNAL_SERVER_ERROR'
    );
}
