import { readSheet } from 'read-excel-file/browser';

const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
}[char]));

const normalizeHeader = value => String(value || '')
    .trim().toLowerCase().replace(/\s+/g, '_').replace(/[^a-z0-9_]/g, '');

const parseCsvRows = text => {
    const rows = [];
    let row = [];
    let value = '';
    let quoted = false;

    for (let index = 0; index < text.length; index++) {
        const char = text[index];
        if (char === '"') {
            if (quoted && text[index + 1] === '"') {
                value += '"';
                index++;
            } else {
                quoted = !quoted;
            }
        } else if (char === ',' && !quoted) {
            row.push(value);
            value = '';
        } else if ((char === '\n' || char === '\r') && !quoted) {
            if (char === '\r' && text[index + 1] === '\n') index++;
            row.push(value);
            if (row.some(cell => String(cell).trim() !== '')) rows.push(row);
            row = [];
            value = '';
        } else {
            value += char;
        }
    }

    row.push(value);
    if (row.some(cell => String(cell).trim() !== '')) rows.push(row);
    return rows;
};

const getValue = (row, keys) => {
    for (const key of keys) {
        if (row[key] !== undefined && row[key] !== null && String(row[key]).trim() !== '') {
            return String(row[key]).trim();
        }
    }
    return '';
};

export function renderImportSiswa(target, options = {}) {
    if (!target) return;
    const { classes = [], onImport = async () => {}, onBack = () => {} } = options;
    let parsedRows = [];
    let validRows = [];
    let busy = false;

    target.innerHTML = `
      <section class="cbt-student-page">
        <div class="cbt-student-page-header">
          <div>
            <button type="button" class="cbt-student-back" data-action="back">‹ Kembali</button>
            <span class="cbt-student-eyebrow">ADMINISTRASI SEKOLAH</span>
            <h1>Impor Data Siswa</h1>
            <p>Unggah Excel untuk membuat akun peserta secara massal.</p>
          </div>
          <div class="cbt-student-header-actions">
            <button class="cbt-student-btn secondary" type="button" data-action="template">Unduh Template</button>
          </div>
        </div>

        <div class="cbt-student-table-panel" style="padding:24px">
          <h2>1. Siapkan file Excel</h2>
          <p>Gunakan kolom NIS, Nama Lengkap, Kelas, dan Password. Nama kelas harus sama dengan data kelas aktif di sistem.</p>
          <p><strong>Keamanan:</strong> Password dipakai hanya untuk membuat akun Supabase Auth. Password tidak disimpan ke tabel siswa maupun laporan impor. Simpan file Excel secara aman dan hapus setelah proses selesai.</p>
          <div style="margin:18px 0">
            <label for="student-import-file">Pilih file .xlsx atau .csv</label>
            <input id="student-import-file" type="file" accept=".xlsx,.csv" />
          </div>
          <div id="student-import-feedback" aria-live="polite"></div>
        </div>

        <div class="cbt-student-table-panel" style="padding:24px;margin-top:18px">
          <h2>2. Pratinjau dan validasi</h2>
          <div id="student-import-preview"><p>Belum ada file yang dipilih.</p></div>
          <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:18px">
            <button class="cbt-student-btn primary" type="button" data-action="import" disabled>Impor Siswa Valid</button>
          </div>
        </div>
      </section>
    `;

    const feedback = target.querySelector('#student-import-feedback');
    const preview = target.querySelector('#student-import-preview');
    const importButton = target.querySelector('[data-action="import"]');

    const showPreview = () => {
        const validCount = validRows.length;
        const invalidCount = parsedRows.length - validCount;
        const rows = parsedRows.slice(0, 100).map(row => `
          <tr>
            <td>${row.row_number}</td>
            <td>${escapeHtml(row.nis)}</td>
            <td>${escapeHtml(row.full_name)}</td>
            <td>${escapeHtml(row.class_name)}</td>
            <td>${row.error ? '<span style="color:#b42318">Tidak valid</span>' : row.manual_intervention ? '<span style="color:#b42318">Perlu pemeriksaan admin</span>' : row.server_error ? '<span style="color:#b54708">Perlu dicoba lagi</span>' : '<span style="color:#067647">Valid</span>'}</td>
            <td>${escapeHtml(row.error || (row.manual_intervention ? `Jangan impor ulang. Hubungi administrator. ${row.server_error || ''}` : row.server_error || 'Siap diimpor'))}</td>
          </tr>
        `).join('');
        preview.innerHTML = parsedRows.length ? `
          <p><strong>${parsedRows.length}</strong> baris ditemukan. <strong>${validCount}</strong> valid dan <strong>${invalidCount}</strong> perlu diperbaiki.</p>
          <div style="overflow:auto">
            <table style="width:100%;border-collapse:collapse">
              <thead><tr><th>Baris</th><th>NIS</th><th>Nama</th><th>Kelas</th><th>Status</th><th>Keterangan</th></tr></thead>
              <tbody>${rows}</tbody>
            </table>
          </div>
          ${parsedRows.length > 100 ? '<p>Pratinjau dibatasi 100 baris. Maksimal impor per proses adalah 100 siswa.</p>' : ''}
        ` : '<p>Tidak ada data yang dapat dibaca.</p>';
        importButton.disabled = validCount === 0 || validCount > 100 || busy;
        importButton.textContent = validCount > 100 ? 'Pisahkan file menjadi maksimal 100 siswa' : `Impor ${validCount} Siswa Valid`;
    };

    const parseFile = async file => {
        feedback.textContent = 'Membaca dan memvalidasi file...';
        parsedRows = [];
        validRows = [];
        try {
            const extension = file?.name?.split('.').pop().toLowerCase();
            if (!file || !['xlsx', 'csv'].includes(extension)) throw new Error('Pilih file Excel .xlsx atau CSV.');
            if (file.size === 0) throw new Error('File kosong.');
            if (file.size > 10 * 1024 * 1024) throw new Error('Ukuran file maksimal 10 MB.');
            const sheetRows = extension === 'csv'
                ? parseCsvRows(await file.text())
                : await readSheet(file);
            if (!sheetRows.length) throw new Error('Data lembar kerja tidak ditemukan.');
            const headers = sheetRows[0].map(normalizeHeader);
            const sourceRows = sheetRows.slice(1)
                .filter(cells => cells.some(value => String(value ?? '').trim() !== ''))
                .map(cells => Object.fromEntries(
                    headers.map((header, index) => [header, cells[index] ?? '']).filter(([header]) => header)
                ));
            if (!sourceRows.length) throw new Error('File tidak berisi baris data.');

            const seen = new Set();
            parsedRows = sourceRows.map((source, index) => {
                const row = {};
                Object.entries(source).forEach(([key, value]) => { row[normalizeHeader(key)] = value; });
                const nis = getValue(row, ['nis', 'student_number', 'nomor_induk']);
                const full_name = getValue(row, ['nama_lengkap', 'nama', 'full_name']);
                const class_name = getValue(row, ['kelas', 'class', 'class_name']);
                const password = getValue(row, ['password', 'kata_sandi']);
                const klass = classes.find(item => String(item.name || '').trim().toLowerCase() === class_name.toLowerCase());
                let error = '';
                const normalizedNis = nis.toLowerCase();
                if (!/^[a-z0-9-]{4,30}$/i.test(nis)) error = 'NIS wajib 4–30 karakter (huruf, angka, tanda -).';
                else if (seen.has(normalizedNis)) error = 'NIS duplikat di dalam file.';
                else if (!full_name || full_name.length > 150) error = 'Nama lengkap wajib diisi (maksimal 150 karakter).';
                else if (!klass) error = 'Nama kelas tidak cocok dengan kelas aktif di sistem.';
                else if (password.length < 8 || password.length > 72) error = 'Password wajib 8–72 karakter.';
                seen.add(normalizedNis);
                return {
                    row_number: index + 2, nis, full_name, class_name,
                    class_id: klass?.id || null, password, error
                };
            });
            validRows = parsedRows.filter(row => !row.error).map(({ error, class_name, ...row }) => row);
            feedback.textContent = 'Validasi selesai. Periksa daftar sebelum memulai impor.';
            showPreview();
        } catch (error) {
            feedback.textContent = error.message || 'File tidak dapat dibaca.';
            preview.innerHTML = '';
            importButton.disabled = true;
        }
    };

    const downloadTemplate = () => {
        const rows = [
            ['NIS', 'Nama Lengkap', 'Kelas', 'Password'],
            ['20260001', 'Nama Peserta Contoh', classes[0]?.name || 'X TKJ 1', 'GantiPassword123']
        ];
        const escapeCsv = value => {
            const text = String(value ?? '');
            return /[",\r\n]/.test(text)
                ? '"' + text.replace(/"/g, '""') + '"'
                : text;
        };
        const csv = rows.map(row => row.map(escapeCsv).join(',')).join('\r\n');
        const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'template-import-siswa-cbt-asts.csv';
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
    };

    const clickHandler = async event => {
        const button = event.target.closest('[data-action]');
        if (!button) return;
        if (button.dataset.action === 'back') onBack();
        if (button.dataset.action === 'template') downloadTemplate();
        if (button.dataset.action === 'import') {
            if (busy || !validRows.length || validRows.length > 100) return;
            busy = true;
            importButton.disabled = true;
            importButton.textContent = 'Sedang mengimpor...';
            feedback.textContent = 'Sedang membuat akun. Jangan menutup halaman.';
            try {
                const result = await onImport(validRows);
                if (result?.success === false) {
                    throw new Error(result.message || 'Permintaan impor ditolak oleh server.');
                }
                const data = result?.data || result;
                const total = Number(data?.total ?? validRows.length);
                const succeeded = Number(data?.succeeded ?? 0);
                const failed = Number(data?.failed ?? (total - succeeded));
                const details = Array.isArray(data?.results) ? data.results : [];
                feedback.innerHTML = `<p><strong>Impor selesai.</strong> Berhasil: ${succeeded}; gagal: ${failed}.</p>` +
                    (details.length ? `<ul>${details.filter(item => !item.success).map(item => `<li>Baris ${item.row_number}: ${escapeHtml(item.nis)} — ${escapeHtml(item.message)}</li>`).join('')}</ul>` : '');
                if (details.length) {
                    const resultByRow = new Map(details.map(item => [Number(item.row_number), item]));
                    parsedRows = parsedRows
                        .filter(row => {
                            const outcome = resultByRow.get(Number(row.row_number));
                            return row.error || !outcome?.success;
                        })
                        .map(row => {
                            const outcome = resultByRow.get(Number(row.row_number));
                            if (outcome?.success) return row;
                            return outcome
                                ? {
                                    ...row,
                                    server_error: outcome.message || 'Impor baris ini gagal.',
                                    manual_intervention: outcome.manual_intervention === true
                                }
                                : row;
                        });
                    validRows = parsedRows
                        .filter(row => !row.error && !row.manual_intervention)
                        .map(({ error, class_name, server_error, manual_intervention, ...row }) => row);
                    if (!parsedRows.length) {
                        const fileInput = target.querySelector('#student-import-file');
                        if (fileInput) fileInput.value = '';
                    }
                    showPreview();
                }
            } catch (error) {
                feedback.textContent = error?.message || 'Impor gagal. Periksa koneksi dan coba kembali.';
            } finally {
                busy = false;
                showPreview();
            }
        }
    };

    const changeHandler = event => {
        if (event.target.id === 'student-import-file') {
            parseFile(event.target.files?.[0]);
        }
    };

    target.addEventListener('click', clickHandler);
    target.addEventListener('change', changeHandler);
    return () => {
        target.removeEventListener('click', clickHandler);
        target.removeEventListener('change', changeHandler);
    };
}
