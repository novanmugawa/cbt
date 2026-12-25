
import { getSupabase } from './supabase.js';

/**
 * Storage Service - CBT ASTS
 * Pengelolaan file melalui Supabase Storage.
 */

const BUCKETS = {
    QUESTIONS: 'question-media',
    SCHOOL: 'school-assets'
};

const MAX_FILE_SIZE = 5 * 1024 * 1024; // 5 MB

const ALLOWED_IMAGE_TYPES = [
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif'
];

/**
 * Memvalidasi file sebelum upload.
 */
export function validateFile(file, {
    maxSize = MAX_FILE_SIZE,
    allowedTypes = ALLOWED_IMAGE_TYPES
} = {}) {
    if (!file) {
        throw new Error('File belum dipilih.');
    }

    if (!allowedTypes.includes(file.type)) {
        throw new Error(
            'Format file tidak didukung. Gunakan JPG, PNG, WEBP, atau GIF.'
        );
    }

    if (file.size > maxSize) {
        throw new Error(
            `Ukuran file maksimal ${maxSize / 1024 / 1024} MB.`
        );
    }

    return true;
}

/**
 * Membuat nama file yang aman.
 */
function createSafeFileName(file) {
    const extension = file.name.split('.').pop()?.toLowerCase() || 'bin';

    const randomId = crypto.randomUUID();

    return `${randomId}.${extension}`;
}

/**
 * Upload media soal.
 *
 * Contoh:
 * uploadQuestionMedia(file, questionId)
 */
export async function uploadQuestionMedia(file, questionId) {
    if (!questionId) {
        throw new Error('ID soal wajib diisi.');
    }

    validateFile(file);

    const supabase = getSupabase();
    const fileName = createSafeFileName(file);
    const filePath = `${questionId}/${fileName}`;

    const { data, error } = await supabase.storage
        .from(BUCKETS.QUESTIONS)
        .upload(filePath, file, {
            cacheControl: '3600',
            upsert: false,
            contentType: file.type
        });

    if (error) {
        throw new Error(
            error.message || 'Gagal mengunggah media soal.'
        );
    }

    return {
        path: data.path,
        bucket: BUCKETS.QUESTIONS,
        fileName
    };
}

/**
 * Mengambil URL media soal.
 *
 * Bucket publik:
 * gunakan getPublicUrl.
 *
 * Bucket privat:
 * gunakan createSignedUrl.
 */
/**
 * Mengambil URL publik media soal yang disimpan di bucket question-media.
 * Bucket ini hanya mengizinkan upload dari akun Admin/Guru.
 */
export function getQuestionMediaPublicUrl(filePath) {
    if (!filePath) throw new Error('Lokasi file wajib diisi.');
    const supabase = getSupabase();
    const { data } = supabase.storage
        .from(BUCKETS.QUESTIONS)
        .getPublicUrl(filePath);
    return data.publicUrl;
}

export async function getQuestionMediaUrl(filePath, {
    expiresIn = 3600,
    isPublic = false
} = {}) {
    if (!filePath) {
        throw new Error('Lokasi file wajib diisi.');
    }

    const supabase = getSupabase();

    if (isPublic) {
        const { data } = supabase.storage
            .from(BUCKETS.QUESTIONS)
            .getPublicUrl(filePath);

        return data.publicUrl;
    }

    const { data, error } = await supabase.storage
        .from(BUCKETS.QUESTIONS)
        .createSignedUrl(filePath, expiresIn);

    if (error) {
        throw new Error(
            error.message || 'Gagal membuat URL media soal.'
        );
    }

    return data.signedUrl;
}

/**
 * Menghapus media soal.
 */
export async function deleteQuestionMedia(filePath) {
    if (!filePath) {
        throw new Error('Lokasi file wajib diisi.');
    }

    const supabase = getSupabase();

    const { error } = await supabase.storage
        .from(BUCKETS.QUESTIONS)
        .remove([filePath]);

    if (error) {
        throw new Error(
            error.message || 'Gagal menghapus media soal.'
        );
    }

    return true;
}

/**
 * Upload logo atau aset sekolah.
 */
export async function uploadSchoolAsset(file, folder = 'images') {
    validateFile(file);

    const supabase = getSupabase();
    const fileName = createSafeFileName(file);
    const filePath = `${folder}/${fileName}`;

    const { data, error } = await supabase.storage
        .from(BUCKETS.SCHOOL)
        .upload(filePath, file, {
            cacheControl: '3600',
            upsert: false,
            contentType: file.type
        });

    if (error) {
        throw new Error(
            error.message || 'Gagal mengunggah aset sekolah.'
        );
    }

    return {
        path: data.path,
        bucket: BUCKETS.SCHOOL,
        fileName
    };
}

/**
 * Mengambil URL aset sekolah.
 */
export function getSchoolAssetUrl(filePath) {
    if (!filePath) {
        throw new Error('Lokasi file wajib diisi.');
    }

    const supabase = getSupabase();

    const { data } = supabase.storage
        .from(BUCKETS.SCHOOL)
        .getPublicUrl(filePath);

    return data.publicUrl;
}

/**
 * Menghapus aset sekolah.
 */
export async function deleteSchoolAsset(filePath) {
    if (!filePath) {
        throw new Error('Lokasi file wajib diisi.');
    }

    const supabase = getSupabase();

    const { error } = await supabase.storage
        .from(BUCKETS.SCHOOL)
        .remove([filePath]);

    if (error) {
        throw new Error(
            error.message || 'Gagal menghapus aset sekolah.'
        );
    }

    return true;
}

/**
 * Mengambil daftar file dalam folder.
 */
export async function listStorageFiles(
    bucket,
    folder = '',
    {
        limit = 100,
        offset = 0
    } = {}
) {
    const allowedBuckets = Object.values(BUCKETS);

    if (!allowedBuckets.includes(bucket)) {
        throw new Error('Bucket penyimpanan tidak dikenal.');
    }

    const supabase = getSupabase();

    const { data, error } = await supabase.storage
        .from(bucket)
        .list(folder, {
            limit,
            offset,
            sortBy: {
                column: 'created_at',
                order: 'desc'
            }
        });

    if (error) {
        throw new Error(
            error.message || 'Gagal mengambil daftar file.'
        );
    }

    return data || [];
}

/**
 * Informasi bucket yang digunakan aplikasi.
 */
export function getStorageBuckets() {
    return { ...BUCKETS };
}
