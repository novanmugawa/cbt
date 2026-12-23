import { zipSync, strToU8 } from 'fflate';
import { getArchivePeriods, getArchiveSummary, getArchiveSheet } from '../../services/semesterArchiveService.js';

const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
})[c]);

const numberID = value => new Intl.NumberFormat('id-ID').format(Number(value) || 0);

const xmlEscape = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;'
})[ch]).replace(/[\\u0000-\\u0008\\u000B\\u000C\\u000E-\\u001F]/g, '');

const columnName = index => {
    let name = '';
    while (index > 0) {
        const remainder = (index - 1) % 26;
        name = String.fromCharCode(65 + remainder) + name;
        index = Math.floor((index - 1) / 26);
    }
    return name;
};

function worksheetXml(rows) {
    const headers = rows.length ? Object.keys(rows[0]) : ['Informasi'];
    const rowXml = [];
    const makeCell = (value, reference) => {
        if (value === null || value === undefined) return '';
        if (typeof value === 'number' && Number.isFinite(value)) {
            return `<c r="${reference}"><v>${value}</v></c>`;
        }
        if (typeof value === 'boolean') {
            return `<c r="${reference}" t="b"><v>${value ? 1 : 0}</v></c>`;
        }
        return `<c r="${reference}" t="inlineStr"><is><t xml:space="preserve">${xmlEscape(value)}</t></is></c>`;
    };
    const appendRow = (values, rowNumber) => {
        const cells = values.map((value, index) => makeCell(value, columnName(index + 1) + rowNumber)).join('');
        rowXml.push(`<row r="${rowNumber}">${cells}</row>`);
    };
    appendRow(headers, 1);
    rows.forEach((row, index) => appendRow(headers.map(key => row[key]), index + 2));
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowXml.join('')}</sheetData></worksheet>`;
}

function makeXlsxBlob(sheets) {
    const files = {};
    const sheetEntries = sheets.map((sheet, index) => {
        const sheetId = index + 1;
        return { ...sheet, sheetId, relationshipId: `rId${sheetId}` };
    });
    const contentOverrides = sheetEntries.map(sheet =>
        `<Override PartName="/xl/worksheets/sheet${sheet.sheetId}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`
    ).join('');
    files['[Content_Types].xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>${contentOverrides}</Types>`);
    files['_rels/.rels'] = strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
    files['xl/workbook.xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheetEntries.map(sheet => `<sheet name="${xmlEscape(sheet.name)}" sheetId="${sheet.sheetId}" r:id="${sheet.relationshipId}"/>`).join('')}</sheets></workbook>`);
    files['xl/_rels/workbook.xml.rels'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheetEntries.map(sheet => `<Relationship Id="${sheet.relationshipId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${sheet.sheetId}.xml"/>`).join('')}</Relationships>`);
    sheetEntries.forEach(sheet => {
        files[`xl/worksheets/sheet${sheet.sheetId}.xml`] = strToU8(worksheetXml(sheet.rows || []));
    });
    return new Blob([zipSync(files, { level: 6 })], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    });
}

export async function renderArsipSemester(target, { role = 'admin', onBack = () => {} } = {}) {
    const container = typeof target === 'string' ? document.querySelector(target) : target;
    if (!container) return null;

    let periods = [];
    let selectedId = '';
    let busy = false;
    let currentSummary = null;
    let currentMessage = '';

    const render = (summary = null, message = '') => {
        const selected = periods.find(p => p.id === selectedId);
        container.innerHTML = `
            <section class="archive-page">
                <header class="archive-header">
                    <div>
                        <span class="archive-eyebrow">DOKUMEN DAN RIWAYAT AKADEMIK</span>
                        <h1>Arsip Semester</h1>
                        <p>Data semester sebelumnya tersimpan sebagai arsip dan hanya dapat dibaca.</p>
                    </div>
                    <button type="button" class="btn btn-secondary" data-action="back">Kembali</button>
                </header>
                <div class="archive-notice">
                    <strong>Mode aman: hanya baca dan ekspor</strong>
                    <span>Tidak ada data yang diubah atau dihapus melalui halaman ini. Penghapusan permanen belum tersedia.</span>
                </div>
                <section class="archive-panel">
                    <label for="archive-period">Pilih tahun pelajaran / semester</label>
                    <select id="archive-period" ${busy ? 'disabled' : ''}>
                        <option value="">-- Pilih periode --</option>
                        ${periods.map(p => `<option value="${escapeHTML(p.id)}" ${p.id === selectedId ? 'selected' : ''}>${escapeHTML(p.name)} · Semester ${escapeHTML(p.semester)}${p.is_active ? ' (Aktif)' : ''}</option>`).join('')}
                    </select>
                    ${selected ? `
                        <div class="archive-period-meta">
                            <span><b>${escapeHTML(selected.name)}</b> · Semester ${escapeHTML(selected.semester)}</span>
                            <span>${selected.is_active ? 'Periode aktif' : 'Arsip periode sebelumnya'}</span>
                        </div>
                    ` : ''}
                    ${summary ? `
                        <div class="archive-count-grid">
                            ${[
                                ['Ujian', summary.counts.exams],
                                ['Peserta Ditugaskan', summary.counts.participants],
                                ['Hasil Nilai', summary.counts.results],
                                ['Jawaban', summary.counts.answers],
                                ['Pelanggaran', summary.counts.violations]
                            ].map(([label, value]) => `<article><span>${label}</span><strong>${numberID(value)}</strong></article>`).join('')}
                        </div>
                        <div class="archive-export-row">
                            <div><strong>Ekspor arsip ke Excel</strong><small>Berisi Ringkasan, Data Ujian, Peserta, Hasil Nilai, Jawaban, dan Pelanggaran.</small></div>
                            <button type="button" class="btn btn-primary" data-action="export" ${busy ? 'disabled' : ''}>${busy ? 'Menyiapkan Excel...' : 'Unduh Excel (.xlsx)'}</button>
                        </div>
                    ` : selected ? '<p class="archive-empty">Ringkasan arsip belum dimuat.</p>' : '<p class="archive-empty">Pilih periode untuk melihat jumlah data arsip.</p>'}
                    <p class="archive-status" role="status">${escapeHTML(message)}</p>
                </section>
                <footer class="archive-footer">Akses ${role === 'teacher' ? 'Guru terbatas pada mata pelajaran yang ditugaskan.' : 'Admin mencakup seluruh mata pelajaran dan periode.'}</footer>
            </section>
        `;
    };

    const loadSummary = async () => {
        const select = container.querySelector('#archive-period');
        selectedId = select?.value || '';
        currentSummary = null;
        currentMessage = selectedId ? 'Memuat ringkasan arsip...' : '';
        render(null, currentMessage);
        if (!selectedId) return;
        try {
            currentSummary = await getArchiveSummary(selectedId);
            currentMessage = 'Ringkasan arsip berhasil dimuat.';
            render(currentSummary, currentMessage);
        } catch (error) {
            currentMessage = error.message || 'Gagal memuat ringkasan arsip.';
            render(null, currentMessage);
        }
    };

    const download = async () => {
        if (!selectedId || busy) return;
        busy = true;
        currentMessage = 'Menyiapkan data dan memeriksa kelengkapan ekspor...';
        render(null, currentMessage);
        try {
            const summary = await getArchiveSummary(selectedId);
            currentSummary = summary;
            const expected = summary.counts || {};
            const definitions = [
                ['exams', 'Data Ujian'],
                ['participants', 'Peserta'],
                ['results', 'Hasil Nilai'],
                ['answers', 'Jawaban'],
                ['violations', 'Pelanggaran']
            ];
            const summaryRows = [
                { Keterangan: 'Tahun Pelajaran', Nilai: summary.period.name },
                { Keterangan: 'Semester', Nilai: summary.period.semester },
                { Keterangan: 'Status Periode', Nilai: summary.period.is_active ? 'Aktif' : 'Arsip' },
                ...definitions.map(([key, label]) => ({ Keterangan: 'Jumlah ' + label, Nilai: expected[key] ?? 0 }))
            ];
            const workbookSheets = [{ name: 'Ringkasan', rows: summaryRows }];

            for (const [key, title] of definitions) {
                const all = [];
                const total = Number(expected[key] || 0);
                for (let offset = 0; offset < total; offset += 500) {
                    const page = await getArchiveSheet(selectedId, key, offset, 500);
                    all.push(...(page.rows || []));
                    render(null, `Mengambil lembar ${title}: ${Math.min(all.length, total)} dari ${total}...`);
                }
                if (all.length !== total) {
                    throw new Error(`Ekspor ${title} tidak lengkap (server: ${total}, terambil: ${all.length}). Berkas tidak dibuat agar tidak menghasilkan arsip parsial.`);
                }
                workbookSheets.push({ name: title, rows: all });
            }

            const periodLabel = `${summary.period.name}-Semester-${summary.period.semester}`.replace(/[^a-zA-Z0-9_-]+/g, '-');
            const blob = makeXlsxBlob(workbookSheets);
            const downloadUrl = URL.createObjectURL(blob);
            const anchor = document.createElement('a');
            anchor.href = downloadUrl;
            anchor.download = `Arsip-CBT-ASTS-${periodLabel}.xlsx`;
            document.body.appendChild(anchor);
            anchor.click();
            anchor.remove();
            URL.revokeObjectURL(downloadUrl);
            currentMessage = 'Ekspor selesai. Jumlah setiap lembar sudah cocok dengan ringkasan server.';
        } catch (error) {
            currentSummary = null;
            currentMessage = error.message || 'Ekspor arsip gagal.';
        } finally {
            busy = false;
            render(currentSummary, currentMessage);
        }
    };

    const clickHandler = event => {
        const button = event.target.closest('[data-action]');
        if (!button || !container.contains(button)) return;
        if (button.dataset.action === 'back') onBack();
        if (button.dataset.action === 'export') download();
    };
    const changeHandler = event => {
        if (event.target?.id === 'archive-period') loadSummary();
    };
    container.addEventListener('click', clickHandler);
    container.addEventListener('change', changeHandler);

    try {
        periods = await getArchivePeriods();
        render();
    } catch (error) {
        render(null, error.message || 'Gagal memuat daftar periode.');
    }

    return {
        destroy() {
            container.removeEventListener('click', clickHandler);
            container.removeEventListener('change', changeHandler);
            container.innerHTML = '';
        }
    };
}
