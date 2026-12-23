import { getSupabase } from './supabase.js';

async function callArchive(payload = {}) {
    const client = getSupabase();
    if (!client) throw new Error('Koneksi Supabase belum dikonfigurasi.');
    const { data, error } = await client.functions.invoke('semester-archive', { body: payload });
    if (error) throw new Error(error.message || 'Gagal menghubungi layanan arsip.');
    if (!data || data.success === false) throw new Error(data?.message || 'Layanan arsip tidak memberikan respons yang valid.');
    return data.data && typeof data.data === 'object' ? data.data : data;
}

export async function getArchivePeriods() {
    const data = await callArchive({ action: 'list_periods' });
    return data.periods || [];
}

export async function getArchiveSummary(periodId) {
    if (!periodId) throw new Error('Pilih periode arsip terlebih dahulu.');
    return callArchive({ action: 'summary', periodId });
}

export async function getArchiveSheet(periodId, sheet, offset = 0, limit = 500) {
    if (!periodId || !sheet) throw new Error('Periode dan jenis data arsip wajib diisi.');
    return callArchive({ action: 'export_sheet', periodId, sheet, offset, limit });
}
