
import ExcelJS from 'exceljs';
import * as mammothModule from 'mammoth/mammoth.browser';

const mammoth = mammothModule.default || mammothModule;

const escapeHTML = (value = '') =>
    String(value).replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[char]);

const normalizeHeader = value =>
    String(value || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '_')
        .replace(/[^a-z0-9_]/g, '');

const normalizeType = value => {
    const type = String(value || '').trim().toLowerCase();

    if (['esai', 'essay', 'uraian'].includes(type)) return 'essay';
    if (['', 'mcq', 'pg', 'pilihan_ganda', 'pilihan ganda', 'multiple_choice'].includes(type)) return 'mcq';
    return 'unsupported';
};

const normalizeBoolean = value => {
    if (typeof value === 'boolean') return value;
    // Sel kosong pada spreadsheet berarti gunakan status aktif secara default.
    if (value == null || String(value).trim() === '') return true;
    return ['1', 'true', 'ya', 'aktif', 'yes'].includes(
        String(value).trim().toLowerCase()
    );
};

const normalizeQuestion = (row, subjects = []) => {
    const data = {};

    Object.entries(row).forEach(([key, value]) => {
        data[normalizeHeader(key)] = value;
    });

    const subjectName = String(
        data.subject_name || data.mapel || data.mata_pelajaran || ''
    ).trim();

    const subjectCode = String(data.subject_code || data.kode_mapel || '').trim();

    const subject = subjects.find(item =>
        (subjectCode && String(item.subject_code || item.code || '').toLowerCase() === subjectCode.toLowerCase()) ||
        (subjectName && String(item.name || '').toLowerCase() === subjectName.toLowerCase())
    );

    const questionText = String(
        data.question_text || data.pertanyaan || data.soal || ''
    ).trim();

    const questionType = normalizeType(
        data.question_type || data.jenis_soal || data.tipe || 'mcq'
    );

    const options = ['A', 'B', 'C', 'D', 'E'].map(label => ({
        option_label: label,
        option_text: String(
            data[`option_${label.toLowerCase()}`] ||
            data[`opsi_${label.toLowerCase()}`] ||
            ''
        ).trim(),
        option_media: null,
        is_correct: String(
            data.correct_option || data.kunci || data.jawaban_benar || ''
        ).trim().toUpperCase() === label
    }));

    return {
        subject_id: subject?.id || data.subject_id || null,
        subject_name: subject?.name || subjectName,
        question_type: questionType,
        question_text: questionText,
        question_media: String(data.question_media || data.media_soal || '').trim() || null,
        points: (data.points ?? data.poin) === '' || (data.points ?? data.poin) == null
            ? 1
            : Number(data.points ?? data.poin),
        is_active: data.is_active === undefined
            ? true
            : normalizeBoolean(data.is_active),
        essay_rubric: String(data.essay_rubric || data.rubrik || '').trim() || null,
        options: questionType === 'mcq' ? options : []
    };
};

const cellToText = value => {
    if (value == null) return '';
    if (value instanceof Date) return value.toISOString();
    if (typeof value === 'object') {
        if (Array.isArray(value.richText)) return value.richText.map(part => part.text || '').join('');
        if (value.text != null) return String(value.text);
        if (value.result != null) return String(value.result);
        if (value.hyperlink) return String(value.text || value.hyperlink);
        return '';
    }
    return String(value);
};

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
        } else if ((char === '\\n' || char === '\\r') && !quoted) {
            if (char === '\\r' && text[index + 1] === '\\n') index++;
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

const rowsToQuestions = (rows, subjects) => {
    if (!rows.length) return [];
    const headers = rows[0].map(normalizeHeader);
    return rows.slice(1)
        .filter(row => row.some(value => String(value ?? '').trim() !== ''))
        .map(row => {
            const data = {};
            headers.forEach((header, index) => {
                if (header) data[header] = row[index] ?? '';
            });
            return normalizeQuestion(data, subjects);
        });
};

const parseExcel = async (file, subjects) => {
    const extension = file.name.split('.').pop().toLowerCase();
    if (extension === 'csv') {
        return rowsToQuestions(parseCsvRows(await file.text()), subjects);
    }

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(await file.arrayBuffer());
    const worksheet = workbook.worksheets[0];
    if (!worksheet) throw new Error('Workbook tidak memiliki lembar kerja.');

    const rows = [];
    for (let rowNumber = 1; rowNumber <= worksheet.rowCount; rowNumber++) {
        const row = worksheet.getRow(rowNumber);
        rows.push(row.values.slice(1).map(cell => cellToText(cell)));
    }
    return rowsToQuestions(rows, subjects);
};

const parseTextQuestions = (text, subjects) => {
    const blocks = text
        .split(/(?=^\s*SOAL\s*:\s*)/gim)
        .map(block => block.trim())
        .filter(Boolean);

    return blocks.map(block => {
        const lines = block.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
        const row = {
            question_type: 'mcq',
            question_text: '',
            points: 1
        };

        let currentField = '';

        for (const line of lines) {
            const match = line.match(/^([A-Z_]+)\s*:\s*(.*)$/i);

            if (match) {
                const key = match[1].toUpperCase();
                const value = match[2].trim();

                if (key === 'SOAL') {
                    row.question_text = value;
                    currentField = 'question_text';
                } else if (key === 'JENIS') {
                    row.question_type = value;
                    currentField = '';
                } else if (key === 'MAPEL') {
                    row.subject_name = value;
                    currentField = '';
                } else if (key === 'POIN') {
                    row.points = value;
                    currentField = '';
                } else if (key === 'KUNCI') {
                    row.correct_option = value;
                    currentField = '';
                } else if (key === 'RUBRIK') {
                    row.essay_rubric = value;
                    currentField = 'essay_rubric';
                } else if (key === 'MEDIA') {
                    row.question_media = value;
                    currentField = '';
                }

                continue;
            }

            const optionMatch = line.match(/^([A-E])[\.\)]\s*(.*)$/i);

            if (optionMatch) {
                row[`option_${optionMatch[1].toLowerCase()}`] = optionMatch[2].trim();
                currentField = '';
                continue;
            }

            if (currentField === 'question_text') {
                row.question_text += ` ${line}`;
            } else if (currentField === 'essay_rubric') {
                row.essay_rubric += ` ${line}`;
            }
        }

        return normalizeQuestion(row, subjects);
    });
};

const validateQuestions = questions => {
    const errors = [];
    const seen = new Set();

    if (questions.length > 100) {
        errors.push('Maksimal 100 soal dalam satu proses impor. Pecah file menjadi beberapa bagian.');
    }

    questions.forEach((question, index) => {
        const duplicateKey = `${question.subject_id || ''}:${String(question.question_text || '').trim().toLocaleLowerCase('id-ID').replace(/\s+/g, ' ')}`;
        if (seen.has(duplicateKey)) {
            errors.push(`Soal ${index + 1}: duplikat soal ditemukan di dalam file.`);
        }
        seen.add(duplicateKey);
        const number = index + 1;

        if (!question.question_text) {
            errors.push(`Soal ${number}: teks pertanyaan masih kosong.`);
        }

        if (!question.subject_id) {
            errors.push(`Soal ${number}: mata pelajaran belum cocok dengan data mapel.`);
        }

        if (!Number.isFinite(question.points) || question.points <= 0) {
            errors.push(`Soal ${number}: poin harus berupa angka lebih dari 0.`);
        }

        if (!['mcq', 'essay'].includes(question.question_type)) {
            errors.push(`Soal ${number}: jenis soal tidak dikenali. Gunakan mcq atau essay.`);
        }

        if (question.question_type === 'mcq') {
            const filledOptions = question.options.filter(option => option.option_text);
            const correctOptions = question.options.filter(option => option.is_correct);

            if (filledOptions.length !== 5) {
                errors.push(`Soal ${number}: pilihan ganda harus memiliki opsi A sampai E.`);
            }

            if (correctOptions.length !== 1) {
                errors.push(`Soal ${number}: harus memiliki tepat satu kunci jawaban A-E.`);
            }
        }

        if (question.question_type === 'essay' && !question.essay_rubric) {
            errors.push(`Soal ${number}: rubrik penilaian esai belum diisi.`);
        }
    });

    return errors;
};

export const renderImportSoal = (target, {
    subjects = [],
    onImport,
    onBack,
    onRefresh
} = {}) => {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (!container) return;

    let importedQuestions = [];
    let importErrors = [];
    let selectedFileName = '';

    container.innerHTML = `
        <section class="cbt-import-question">
            <div class="cbt-import-header">
                <div>
                    <span class="cbt-import-eyebrow">BANK SOAL</span>
                    <h2>Import Soal</h2>
                    <p>Tambahkan banyak soal sekaligus melalui file Excel, CSV, Word, atau TXT.</p>
                </div>
                <button type="button" class="cbt-import-back">Kembali</button>
            </div>

            <div class="cbt-import-guide">
                <strong>Alur import soal</strong>
                <div class="cbt-import-steps">
                    <span>1. Pilih file</span>
                    <span>2. Periksa pratinjau</span>
                    <span>3. Validasi soal</span>
                    <span>4. Simpan ke bank soal</span>
                </div>
            </div>

            <div class="cbt-import-upload">
                <div class="cbt-import-upload-icon">⇧</div>
                <h3>Pilih file soal</h3>
                <p>Format yang didukung: .xlsx, .xls, .csv, .docx, dan .txt</p>
                <label class="cbt-import-file-button">
                    Pilih File
                    <input type="file" class="cbt-import-file"
                        accept=".xlsx,.csv,.docx,.txt">
                </label>
                <div class="cbt-import-file-name">Belum ada file dipilih</div>
            </div>

            <div class="cbt-import-format">
                <div class="cbt-import-format-heading">
                    <h3>Format file yang digunakan</h3>
                    <button type="button" class="cbt-import-template">
                        Unduh Template Excel
                    </button>
                </div>
                <p>Untuk Excel, gunakan baris pertama sebagai judul kolom.</p>
                <div class="cbt-import-table-wrap">
                    <table>
                        <thead>
                            <tr>
                                <th>Kolom</th>
                                <th>Keterangan</th>
                                <th>Contoh</th>
                            </tr>
                        </thead>
                        <tbody>
                            <tr><td>subject_code</td><td>Kode mata pelajaran</td><td>DDTJKT</td></tr>
                            <tr><td>subject_name</td><td>Nama mata pelajaran</td><td>Dasar-Dasar TJKT</td></tr>
                            <tr><td>question_type</td><td>mcq atau essay</td><td>mcq</td></tr>
                            <tr><td>question_text</td><td>Isi pertanyaan</td><td>Apa fungsi router?</td></tr>
                            <tr><td>option_A sampai option_E</td><td>Pilihan jawaban A-E</td><td>Menghubungkan jaringan</td></tr>
                            <tr><td>correct_option</td><td>Kunci jawaban PG</td><td>A</td></tr>
                            <tr><td>points</td><td>Bobot nilai</td><td>2</td></tr>
                            <tr><td>essay_rubric</td><td>Rubrik penilaian esai</td><td>Ketepatan konsep dan analisis</td></tr>
                            <tr><td>question_media</td><td>URL media soal (opsional)</td><td>https://...</td></tr>
                        </tbody>
                    </table>
                </div>
                <p class="cbt-import-note">
                    Nama mata pelajaran atau kodenya harus cocok dengan data mata pelajaran di sistem.
                    Untuk soal esai, isi kolom essay_rubric.
                </p>
            </div>

            <div class="cbt-import-preview">
                <div class="cbt-import-preview-heading">
                    <div>
                        <h3>Pratinjau soal</h3>
                        <p class="cbt-import-count">Belum ada soal yang dibaca.</p>
                    </div>
                    <button type="button" class="cbt-import-validate" disabled>
                        Validasi Soal
                    </button>
                </div>
                <div class="cbt-import-results"></div>
                <div class="cbt-import-errors"></div>
                <div class="cbt-import-actions">
                    <button type="button" class="cbt-import-save" disabled>
                        Import ke Bank Soal
                    </button>
                </div>
            </div>
        </section>
    `;

    const fileInput = container.querySelector('.cbt-import-file');
    const fileName = container.querySelector('.cbt-import-file-name');
    const countText = container.querySelector('.cbt-import-count');
    const preview = container.querySelector('.cbt-import-results');
    const errorsBox = container.querySelector('.cbt-import-errors');
    const validateButton = container.querySelector('.cbt-import-validate');
    const saveButton = container.querySelector('.cbt-import-save');

    const renderPreview = () => {
        countText.textContent = `${importedQuestions.length} soal berhasil dibaca.`;

        if (!importedQuestions.length) {
            preview.innerHTML = '<p class="cbt-import-empty">Belum ada data soal untuk ditampilkan.</p>';
            return;
        }

        preview.innerHTML = `
            <div class="cbt-import-table-wrap">
                <table>
                    <thead>
                        <tr>
                            <th>No.</th>
                            <th>Mata Pelajaran</th>
                            <th>Jenis</th>
                            <th>Pertanyaan</th>
                            <th>Opsi / Rubrik</th>
                            <th>Poin</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${importedQuestions.map((question, index) => `
                            <tr>
                                <td>${index + 1}</td>
                                <td>${escapeHTML(question.subject_name || '-')}</td>
                                <td>${question.question_type === 'mcq' ? 'Pilihan ganda' : 'Esai'}</td>
                                <td>${escapeHTML(question.question_text)}</td>
                                <td>
                                    ${question.question_type === 'mcq'
                                        ? question.options.map(option =>
                                            `<div>${option.option_label}. ${escapeHTML(option.option_text)} ${option.is_correct ? '✓' : ''}</div>`
                                        ).join('')
                                        : escapeHTML(question.essay_rubric || '-')
                                    }
                                </td>
                                <td>${question.points}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    };

    const showErrors = errors => {
        importErrors = errors;

        if (!errors.length) {
            errorsBox.innerHTML = '<div class="cbt-import-success">Semua soal lolos validasi. Silakan lanjutkan import.</div>';
            saveButton.disabled = importedQuestions.length === 0;
            return;
        }

        errorsBox.innerHTML = `
            <div class="cbt-import-error">
                <strong>Ditemukan ${errors.length} masalah:</strong>
                <ul>${errors.slice(0, 50).map(error => `<li>${escapeHTML(error)}</li>`).join('')}</ul>
                ${errors.length > 50 ? `<p>Dan ${errors.length - 50} masalah lainnya.</p>` : ''}
            </div>
        `;

        saveButton.disabled = true;
    };

    const readFile = async file => {
        importedQuestions = [];
        importErrors = [];
        selectedFileName = file.name;
        fileName.textContent = file.name;
        errorsBox.innerHTML = '';
        saveButton.disabled = true;
        validateButton.disabled = true;

        try {
            const MAX_FILE_SIZE = 10 * 1024 * 1024;
            if (file.size > MAX_FILE_SIZE) {
                throw new Error('Ukuran file maksimal 10 MB. Silakan pecah file menjadi beberapa bagian.');
            }
            if (file.size === 0) {
                throw new Error('File kosong. Pilih file yang berisi data soal.');
            }

            const extension = file.name.split('.').pop().toLowerCase();

            if (['xlsx', 'csv'].includes(extension)) {
                importedQuestions = await parseExcel(file, subjects);
            } else if (extension === 'docx') {
                const arrayBuffer = await file.arrayBuffer();
                const result = await mammoth.extractRawText({ arrayBuffer });
                importedQuestions = parseTextQuestions(result.value, subjects);
            } else if (extension === 'txt') {
                importedQuestions = parseTextQuestions(await file.text(), subjects);
            } else {
                throw new Error('Format file tidak didukung.');
            }

            if (!importedQuestions.length) {
                throw new Error('Tidak ditemukan soal. Periksa format file dan susunan kolomnya.');
            }

            renderPreview();
            validateButton.disabled = false;
            errorsBox.innerHTML = '<div class="cbt-import-info">File berhasil dibaca. Klik Validasi Soal sebelum menyimpan.</div>';
        } catch (error) {
            preview.innerHTML = '';
            countText.textContent = 'Gagal membaca file.';
            errorsBox.innerHTML = `<div class="cbt-import-error">${escapeHTML(error.message || 'Terjadi kesalahan saat membaca file.')}</div>`;
        }
    };

    fileInput.addEventListener('change', event => {
        const file = event.target.files?.[0];
        if (file) readFile(file);
    });

    validateButton.addEventListener('click', () => {
        const errors = validateQuestions(importedQuestions);
        showErrors(errors);
    });

    saveButton.addEventListener('click', async () => {
        if (!importedQuestions.length || importErrors.length) return;

        if (typeof onImport !== 'function') {
            errorsBox.innerHTML = '<div class="cbt-import-error">Fungsi penyimpanan belum dihubungkan ke backend.</div>';
            return;
        }

        saveButton.disabled = true;
        saveButton.textContent = 'Menyimpan...';

        try {
            const result = await onImport(importedQuestions);

            if (result === false || result?.success === false) {
                throw new Error(result?.message || 'Import belum berhasil.');
            }

            const report = result?.data?.report || result?.report || [];
            if (report.length) {
                const succeeded = report.filter(item => item.success).length;
                const failed = report.filter(item => !item.success);
                errorsBox.innerHTML = `
                    <div class="${failed.length ? 'cbt-import-info' : 'cbt-import-success'}">
                        <strong>Hasil impor: ${succeeded} berhasil, ${failed.length} gagal.</strong>
                        <div>File: ${escapeHTML(selectedFileName)}</div>
                        ${failed.length ? `<ul>${failed.map(item => `<li>Baris ${item.row}: ${escapeHTML(item.message)}</li>`).join('')}</ul>` : ''}
                    </div>
                `;
                if (failed.length) {
                    const failedRows = new Set(failed.map(item => Number(item.row)));
                    importedQuestions = importedQuestions.filter((question, index) => failedRows.has(index + 1));
                    renderPreview();
                    countText.textContent = `${importedQuestions.length} soal gagal dan masih tersedia untuk diperbaiki.`;
                    importErrors = ['Periksa laporan kegagalan sebelum mencoba kembali.'];
                } else {
                    importedQuestions = [];
                    renderPreview();
                    countText.textContent = 'Import selesai.';
                }
            } else {
                errorsBox.innerHTML = `<div class="cbt-import-success">Berhasil mengimpor ${importedQuestions.length} soal. ${escapeHTML(selectedFileName)}</div>`;
                importedQuestions = [];
                renderPreview();
                countText.textContent = 'Import selesai.';
            }
            if (typeof onRefresh === 'function') await onRefresh();
        } catch (error) {
            errorsBox.innerHTML = `<div class="cbt-import-error">${escapeHTML(error.message || 'Gagal menyimpan soal.')}</div>`;
        } finally {
            // Izinkan percobaan ulang setelah kegagalan jaringan/server.
            // Jika ada baris gagal, pengguna perlu memvalidasi ulang sebelum retry.
            saveButton.disabled = importedQuestions.length === 0 || importErrors.length > 0;
            saveButton.textContent = 'Import ke Bank Soal';
        }
    });

    container.querySelector('.cbt-import-template').addEventListener('click', async () => {
        const headers = [
            'subject_code', 'subject_name', 'question_type', 'question_text',
            'option_A', 'option_B', 'option_C', 'option_D', 'option_E',
            'correct_option', 'points', 'essay_rubric', 'question_media', 'is_active'
        ];

        const examples = [
            ['DDTJKT', 'Dasar-Dasar TJKT', 'mcq', 'Apa fungsi utama router?',
                'Menghubungkan jaringan berbeda', 'Mencetak dokumen', 'Menyimpan file',
                'Menampilkan gambar', 'Memutar audio', 'A', 2, '', '', true],
            ['DDTJKT', 'Dasar-Dasar TJKT', 'essay', 'Jelaskan perbedaan switch dan router!',
                '', '', '', '', '', '', 5, 'Ketepatan konsep, perbedaan fungsi, dan contoh penerapan.', '', true]
        ];

        const workbook = new ExcelJS.Workbook();
        const worksheet = workbook.addWorksheet('Template Soal');
        worksheet.addRows([headers, ...examples]);
        const buffer = await workbook.xlsx.writeBuffer();
        const blob = new Blob([buffer], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'template-import-soal-cbt-asts.xlsx';
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);
    });

    container.querySelector('.cbt-import-back').addEventListener('click', () => {
        if (typeof onBack === 'function') onBack();
    });
};

export const destroyImportSoal = target => {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (container) container.innerHTML = '';
};

export default renderImportSoal;
