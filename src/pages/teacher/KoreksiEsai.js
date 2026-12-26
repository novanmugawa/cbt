
/**
 * KOREKSI ESAI GURU
 * CBT ASTS - SMK Muhammadiyah 3 Wates
 *
 * Props:
 * essays       : daftar jawaban esai
 * exams        : daftar ujian
 * loading      : status loading
 * onSave       : menyimpan hasil koreksi
 * onRefresh    : memuat ulang data
 * onBack       : kembali
 *
 * Bentuk data essays:
 * {
 *   id,
 *   session_id,
 *   question_id,
 *   student_name,
 *   student_nis,
 *   class_name,
 *   exam_title,
 *   subject_name,
 *   question_text,
 *   answer_text,
 *   essay_rubric,
 *   max_points,
 *   score,
 *   feedback,
 *   grading_status
 * }
 */

const escapeHTML = value => {
    return String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[char]);
};

const formatDate = value => {
    if (!value) return '-';

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return '-';

    return date.toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
    });
};

const renderRubric = value => {
    let parsed = value;
    if (typeof value === 'string') {
        try { parsed = JSON.parse(value); } catch { parsed = null; }
    }
    if (!Array.isArray(parsed?.criteria) || !parsed.criteria.length) {
        return escapeHTML(typeof value === 'string' && value.trim()
            ? value
            : 'Belum ada rubrik penilaian.');
    }
    const total = parsed.criteria.reduce((sum, item) => sum + (Number(item.points) || 0), 0);
    return `
        <div class="cbt-grading-rubric-criteria">
            ${parsed.criteria.map((item, index) => `
                <div class="cbt-grading-rubric-criterion">
                    <div>
                        <strong>${index + 1}. ${escapeHTML(item.name || 'Kriteria')}</strong>
                        <p>${escapeHTML(item.description || '-')}</p>
                    </div>
                    <span>${Number(item.points) || 0} poin</span>
                </div>
            `).join('')}
            <div class="cbt-grading-rubric-total"><strong>Total bobot rubrik</strong><strong>${total} poin</strong></div>
        </div>`;
};


const getRubricCriteria = value => {
    let parsed = value;
    if (typeof value === 'string') {
        try { parsed = JSON.parse(value); } catch { parsed = null; }
    }
    if (!Array.isArray(parsed?.criteria)) return [];
    return parsed.criteria
        .filter(item => item && Number(item.points) > 0)
        .map(item => ({
            name: String(item.name || 'Kriteria'),
            description: String(item.description || ''),
            points: Number(item.points)
        }));
};


const RUBRIC_FEEDBACK_MARKER = 'Rincian penilaian rubrik:';

const getTeacherFeedback = value =>
    String(value || '').split(RUBRIC_FEEDBACK_MARKER)[0].trim();

const getSavedRubricScores = (feedback, criteria) => {
    const text = String(feedback || '');
    const markerIndex = text.indexOf(RUBRIC_FEEDBACK_MARKER);
    if (markerIndex < 0) return [];
    const lines = text.slice(markerIndex + RUBRIC_FEEDBACK_MARKER.length).split(/\r?\n/);
    return criteria.map(criterion => {
        const line = lines.find(entry => entry.trim().startsWith(criterion.name + ':'));
        const match = line?.match(/:\s*(-?\d+(?:\.\d+)?)\s*\//);
        return match ? match[1] : '';
    });
};

const renderRubricScoring = (criteria, maxPoints, score, feedback = '') => {
    if (!criteria.length) {
        return `
            <label for="cbt-grading-score">
                Skor Jawaban
                <span>Maksimal ${maxPoints} poin</span>
            </label>
            <div class="cbt-grading-score-input">
                <input id="cbt-grading-score" name="score" type="number"
                    min="0" max="${maxPoints}" step="0.1"
                    value="${score}" placeholder="Masukkan skor" required>
                <span>/ ${maxPoints}</span>
            </div>
        `;
    }

    const savedScores = getSavedRubricScores(feedback, criteria);
    const initialTotal = savedScores.reduce((sum, value) => sum + (Number(value) || 0), 0);
    return `
        <div class="cbt-grading-criteria-inputs">
            <div class="cbt-grading-criteria-heading">
                <strong>Skor per Kriteria</strong>
                <span>Isi nilai sesuai capaian peserta.</span>
            </div>
            ${criteria.map((criterion, index) => `
                <div class="cbt-grading-criteria-row">
                    <div class="cbt-grading-criteria-description">
                        <strong>${index + 1}. ${escapeHTML(criterion.name)}</strong>
                        <p>${escapeHTML(criterion.description || 'Tidak ada deskripsi.')}</p>
                        <small>Maksimal ${criterion.points} poin</small>
                    </div>
                    <div class="cbt-grading-criteria-score">
                        <input type="number" name="criterion_score_${index}"
                            min="0" max="${criterion.points}" step="0.1"
                            inputmode="decimal" placeholder="0" value="${savedScores[index]}"
                            aria-label="Skor ${escapeHTML(criterion.name)}" required>
                        <span>/ ${criterion.points}</span>
                    </div>
                </div>
            `).join('')}
            <div class="cbt-grading-calculated-total">
                <span>Total nilai otomatis</span>
                <strong><span id="cbt-grading-calculated-score">${Number(initialTotal.toFixed(2))}</span> / ${maxPoints}</strong>
            </div>
            <input type="hidden" id="cbt-grading-score" name="score" value="${Number(initialTotal.toFixed(2))}">
        </div>
    `;
};

const statusInfo = status => {
    const map = {
        pending: ['Belum Dikoreksi', 'pending'],
        ungraded: ['Belum Dikoreksi', 'pending'],
        graded: ['Sudah Dikoreksi', 'graded'],
        reviewed: ['Sudah Dikoreksi', 'graded'],
        revision: ['Perlu Ditinjau', 'revision']
    };

    return map[status] || ['Belum Dikoreksi', 'pending'];
};

export function renderKoreksiEsai(target, {
    essays = [],
    exams = [],
    loading = false,
    onSave = async () => {},
    onRefresh = () => {},
    onBack = () => {}
} = {}) {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (!container) {
        console.error('Koreksi Esai: target tidak ditemukan.');
        return null;
    }

    let essayData = Array.isArray(essays) ? [...essays] : [];
    let selectedExam = 'all';
    let selectedStatus = 'pending';
    let searchText = '';
    let selectedEssayId = null;
    let saving = false;
    let gradingDirty = false;
    let saveMessage = '';

    const getFiltered = () => {
        return essayData.filter(item => {
            const keyword = searchText.toLowerCase();

            const matchesSearch =
                !keyword ||
                String(item.student_name || '').toLowerCase().includes(keyword) ||
                String(item.student_nis || '').toLowerCase().includes(keyword) ||
                String(item.exam_title || '').toLowerCase().includes(keyword) ||
                String(item.question_text || '').toLowerCase().includes(keyword);

            const matchesExam =
                selectedExam === 'all' ||
                String(item.exam_id || '') === selectedExam;

            const status = item.grading_status || 'pending';

            const matchesStatus =
                selectedStatus === 'all' ||
                (selectedStatus === 'pending' &&
                    ['pending', 'ungraded', '', null].includes(status)) ||
                (selectedStatus === 'graded' &&
                    ['graded', 'reviewed'].includes(status));

            return matchesSearch && matchesExam && matchesStatus;
        });
    };

    const getSelectedEssay = () =>
        essayData.find(item => String(item.id) === String(selectedEssayId));

    const renderList = filtered => {
        if (!filtered.length) {
            return `
                <div class="cbt-grading-empty">
                    <div>✓</div>
                    <strong>Tidak ada jawaban ditemukan</strong>
                    <span>Periksa filter atau kata kunci pencarian.</span>
                </div>
            `;
        }

        return filtered.map(item => {
            const [label, cssClass] = statusInfo(item.grading_status || 'pending');

            return `
                <button class="cbt-grading-list-item
                    ${String(item.id) === String(selectedEssayId) ? 'selected' : ''}"
                    data-action="select"
                    data-id="${escapeHTML(item.id)}">

                    <div class="cbt-grading-student-avatar">
                        ${escapeHTML(
                            String(item.student_name || 'P')
                                .trim()
                                .charAt(0)
                                .toUpperCase()
                        )}
                    </div>

                    <div class="cbt-grading-list-info">
                        <strong>${escapeHTML(item.student_name || 'Peserta')}</strong>
                        <span>${escapeHTML(item.exam_title || 'Ujian')}</span>
                        <small>
                            ${escapeHTML(item.student_nis || '-')}
                            ${item.class_name ? ' • ' + escapeHTML(item.class_name) : ''}
                        </small>
                    </div>

                    <span class="cbt-grading-status ${cssClass}">
                        ${label}
                    </span>
                </button>
            `;
        }).join('');
    };

    const renderDetail = item => {
        if (!item) {
            return `
                <div class="cbt-grading-detail-empty">
                    <div>✎</div>
                    <strong>Pilih jawaban peserta</strong>
                    <span>Pilih salah satu jawaban di sebelah kiri untuk memulai koreksi.</span>
                </div>
            `;
        }

        const maxPoints = Math.max(0, Number(item.max_points) || 0);
        const score = item.score === null || item.score === undefined
            ? ''
            : Number(item.score);

        const isGraded = ['graded', 'reviewed'].includes(item.grading_status);

        return `
            <div class="cbt-grading-detail">

                <div class="cbt-grading-detail-header">
                    <div>
                        <span class="cbt-grading-eyebrow">LEMBAR JAWABAN ESAI</span>
                        <h2>${escapeHTML(item.student_name || 'Peserta')}</h2>
                        <p>
                            ${escapeHTML(item.student_nis || '-')}
                            • ${escapeHTML(item.class_name || '-')}
                        </p>
                    </div>

                    <span class="cbt-grading-status ${isGraded ? 'graded' : 'pending'}">
                        ${isGraded ? 'Sudah Dikoreksi' : 'Belum Dikoreksi'}
                    </span>
                </div>

                <div class="cbt-grading-exam-info">
                    <div>
                        <span>Ujian</span>
                        <strong>${escapeHTML(item.exam_title || '-')}</strong>
                    </div>
                    <div>
                        <span>Mata Pelajaran</span>
                        <strong>${escapeHTML(item.subject_name || '-')}</strong>
                    </div>
                    <div>
                        <span>Bobot Maksimal</span>
                        <strong>${maxPoints} poin</strong>
                    </div>
                </div>

                <section class="cbt-grading-question-box">
                    <div class="cbt-grading-section-title">
                        <span>01</span>
                        <h3>Pertanyaan</h3>
                    </div>

                    <div class="cbt-grading-question-text">
                        ${escapeHTML(item.question_text || 'Pertanyaan tidak tersedia.')}
                    </div>
                </section>

                <section class="cbt-grading-answer-box">
                    <div class="cbt-grading-section-title">
                        <span>02</span>
                        <h3>Jawaban Peserta</h3>
                    </div>

                    <div class="cbt-grading-answer-text">
                        ${item.answer_text
                            ? escapeHTML(item.answer_text)
                            : '<em>Peserta tidak mengisi jawaban.</em>'}
                    </div>
                </section>

                <section class="cbt-grading-rubric-box">
                    <div class="cbt-grading-section-title">
                        <span>03</span>
                        <h3>Rubrik Penilaian</h3>
                    </div>

                    <div class="cbt-grading-rubric-text">
                        ${renderRubric(item.essay_rubric)}
                    </div>
                </section>

                <section class="cbt-grading-score-box">
                    <div class="cbt-grading-section-title">
                        <span>04</span>
                        <h3>Penilaian Guru</h3>
                    </div>

                    <form id="cbt-grading-form">
                        ${renderRubricScoring(getRubricCriteria(item.essay_rubric), maxPoints, score, item.feedback)}

                        <label for="cbt-grading-feedback">
                            Catatan / Umpan Balik Guru
                        </label>

                        <textarea
                            id="cbt-grading-feedback"
                            name="feedback"
                            rows="4"
                            placeholder="Tuliskan catatan atau masukan untuk peserta...">${escapeHTML(getTeacherFeedback(item.feedback))}</textarea>

                        <div class="cbt-grading-save-message"
                            id="cbt-grading-save-message">
                            ${escapeHTML(saveMessage)}
                        </div>

                        <div class="cbt-grading-save-actions">
                            <button type="button"
                                class="cbt-grading-secondary-button"
                                data-action="next">
                                Jawaban Berikutnya →
                            </button>

                            <button type="submit"
                                class="cbt-grading-save-button"
                                ${saving ? 'disabled' : ''}>
                                ${saving ? 'Menyimpan...' : 'Simpan Penilaian'}
                            </button>
                        </div>
                    </form>
                </section>

            </div>
        `;
    };

    const render = () => {
        const filtered = getFiltered();

        if (
            selectedEssayId &&
            !filtered.some(item => String(item.id) === String(selectedEssayId))
        ) {
            selectedEssayId = null;
        }

        const pendingCount = essayData.filter(item =>
            !['graded', 'reviewed'].includes(item.grading_status)
        ).length;

        const gradedCount = essayData.length - pendingCount;

        const examOptions = exams.map(exam => `
            <option value="${escapeHTML(exam.id)}"
                ${selectedExam === String(exam.id) ? 'selected' : ''}>
                ${escapeHTML(exam.title || exam.name || 'Ujian')}
            </option>
        `).join('');

        container.innerHTML = `
            <section class="cbt-grading-page">

                <header class="cbt-grading-header">
                    <div>
                        <button class="cbt-grading-back"
                            data-action="back">
                            ← Kembali
                        </button>
                        <h1>Koreksi Jawaban Esai</h1>
                        <p>Periksa jawaban dan berikan penilaian kepada peserta asesmen.</p>
                    </div>

                    <button class="cbt-grading-refresh"
                        data-action="refresh">
                        ↻ Muat Ulang
                    </button>
                </header>

                <div class="cbt-grading-summary">
                    <div class="cbt-grading-summary-card">
                        <span>Total Jawaban</span>
                        <strong>${essayData.length}</strong>
                    </div>
                    <div class="cbt-grading-summary-card pending">
                        <span>Belum Dikoreksi</span>
                        <strong>${pendingCount}</strong>
                    </div>
                    <div class="cbt-grading-summary-card graded">
                        <span>Sudah Dikoreksi</span>
                        <strong>${gradedCount}</strong>
                    </div>
                </div>

                <div class="cbt-grading-workspace">

                    <aside class="cbt-grading-sidebar">
                        <div class="cbt-grading-sidebar-heading">
                            <h2>Daftar Jawaban</h2>
                            <span>${filtered.length} data</span>
                        </div>

                        <input
                            type="search"
                            id="cbt-grading-search"
                            placeholder="Cari nama/NIS peserta..."
                            value="${escapeHTML(searchText)}">

                        <select id="cbt-grading-exam-filter">
                            <option value="all">Semua Ujian</option>
                            ${examOptions}
                        </select>

                        <select id="cbt-grading-status-filter">
                            <option value="pending" ${selectedStatus === 'pending' ? 'selected' : ''}>
                                Belum Dikoreksi
                            </option>
                            <option value="graded" ${selectedStatus === 'graded' ? 'selected' : ''}>
                                Sudah Dikoreksi
                            </option>
                            <option value="all" ${selectedStatus === 'all' ? 'selected' : ''}>
                                Semua Status
                            </option>
                        </select>

                        <div class="cbt-grading-list">
                            ${renderList(filtered)}
                        </div>
                    </aside>

                    <main class="cbt-grading-main">
                        ${renderDetail(getSelectedEssay())}
                    </main>

                </div>

                <footer class="cbt-grading-footer">
                    CBT ASTS • SMK Muhammadiyah 3 Wates
                </footer>

                ${loading ? `
                    <div class="cbt-grading-loading">
                        <span></span> Memuat data...
                    </div>
                ` : ''}

            </section>
        `;

        bindInputs();
    };

    const bindInputs = () => {
        const search = container.querySelector('#cbt-grading-search');
        const exam = container.querySelector('#cbt-grading-exam-filter');
        const status = container.querySelector('#cbt-grading-status-filter');

        search?.addEventListener('input', event => {
            searchText = event.target.value;
            render();
            const input = container.querySelector('#cbt-grading-search');
            input?.focus();
            input?.setSelectionRange(searchText.length, searchText.length);
        });

        exam?.addEventListener('change', event => {
            selectedExam = event.target.value;
            render();
        });

        status?.addEventListener('change', event => {
            selectedStatus = event.target.value;
            render();
        });

        const form = container.querySelector('#cbt-grading-form');

        const lockNavigation = locked => {
            ['#cbt-grading-search', '#cbt-grading-exam-filter', '#cbt-grading-status-filter']
                .forEach(selector => {
                    const control = container.querySelector(selector);
                    if (control) control.disabled = locked;
                });
            container.querySelectorAll('[data-action="select"], [data-action="next"]')
                .forEach(control => { control.disabled = locked; });
            const message = container.querySelector('#cbt-grading-save-message');
            if (locked && message) {
                message.textContent = 'Ada perubahan yang belum disimpan. Simpan penilaian sebelum berpindah jawaban.';
            }
        };

        form?.addEventListener('input', () => {
            gradingDirty = true;
            lockNavigation(true);
        });

        form?.querySelectorAll('input[name^="criterion_score_"]').forEach(input => {
            input.addEventListener('input', () => {
                const item = getSelectedEssay();
                const criteria = getRubricCriteria(item?.essay_rubric);
                let total = 0;
                criteria.forEach((criterion, index) => {
                    const field = form.querySelector(`[name="criterion_score_${index}"]`);
                    const value = Number(field?.value || 0);
                    if (Number.isFinite(value) && value >= 0 && value <= criterion.points) total += value;
                });
                const totalField = form.querySelector('#cbt-grading-calculated-score');
                const hiddenScore = form.querySelector('#cbt-grading-score');
                if (totalField) totalField.textContent = Number(total.toFixed(2));
                if (hiddenScore) hiddenScore.value = Number(total.toFixed(2));
            });
        });

        form?.addEventListener('submit', async event => {
            event.preventDefault();

            if (saving) return;

            const item = getSelectedEssay();
            if (!item) return;

            const scoreInput = form.querySelector('[name="score"]');
            const feedbackInput = form.querySelector('[name="feedback"]');

            const maxPoints = Math.max(0, Number(item.max_points) || 0);
            const criteria = getRubricCriteria(item.essay_rubric);
            let score = 0;
            let rubricFeedback = '';

            if (criteria.length) {
                const criterionScores = [];
                for (let index = 0; index < criteria.length; index += 1) {
                    const field = form.querySelector(`[name="criterion_score_${index}"]`);
                    const raw = field?.value ?? '';
                    const value = Number(raw);
                    if (raw.trim() === '' || !Number.isFinite(value) ||
                        value < 0 || value > criteria[index].points) {
                        alert(`Skor untuk "${criteria[index].name}" harus diisi antara 0 sampai ${criteria[index].points}.`);
                        field?.focus();
                        return;
                    }
                    score += value;
                    criterionScores.push(`${criteria[index].name}: ${value}/${criteria[index].points}`);
                }
                if (score > maxPoints + 0.001) {
                    alert(`Total skor tidak boleh melebihi ${maxPoints} poin.`);
                    return;
                }
                rubricFeedback = `${RUBRIC_FEEDBACK_MARKER}\n${criterionScores.join('\n')}`;
            } else {
                score = Number(scoreInput.value);
                if (
                    scoreInput.value.trim() === '' ||
                    !Number.isFinite(score) ||
                    score < 0 ||
                    score > maxPoints
                ) {
                    alert(`Skor harus di antara 0 sampai ${maxPoints}.`);
                    scoreInput.focus();
                    return;
                }
            }

            const teacherFeedback = feedbackInput.value.trim();
            const savedFeedback = [teacherFeedback, rubricFeedback].filter(Boolean).join('\n\n');

            saving = true;
            saveMessage = 'Menyimpan penilaian...';
            render();

            try {
                await onSave({
                    id: item.id,
                    session_id: item.session_id,
                    question_id: item.question_id,
                    score,
                    feedback: savedFeedback,
                    grading_status: 'graded'
                });

                const index = essayData.findIndex(
                    row => String(row.id) === String(item.id)
                );

                if (index !== -1) {
                    essayData[index] = {
                        ...essayData[index],
                        score,
                        feedback: savedFeedback,
                        grading_status: 'graded'
                    };
                }

                gradingDirty = false;
                saveMessage = 'Penilaian berhasil disimpan.';
            } catch (error) {
                console.error('Gagal menyimpan koreksi:', error);
                gradingDirty = false;
                saveMessage = error?.message || 'Gagal menyimpan penilaian. Silakan masukkan kembali skor sebelum mencoba lagi.';
            } finally {
                saving = false;
                render();
            }
        });
    };

    const clickHandler = event => {
        const button = event.target.closest('[data-action]');
        if (!button || !container.contains(button)) return;

        const action = button.dataset.action;

        if (['back', 'refresh', 'select', 'next'].includes(action) &&
            gradingDirty &&
            !window.confirm('Ada perubahan penilaian yang belum disimpan. Buang perubahan tersebut dan lanjutkan?')) {
            return;
        }

        if (action === 'back') {
            gradingDirty = false;
            onBack();
        }

        if (action === 'refresh') {
            gradingDirty = false;
            onRefresh();
        }

        if (action === 'select') {
            gradingDirty = false;
            selectedEssayId = button.dataset.id;
            saveMessage = '';
            render();
        }

        if (action === 'next') {
            gradingDirty = false;
            const filtered = getFiltered();
            const index = filtered.findIndex(
                item => String(item.id) === String(selectedEssayId)
            );

            if (index >= 0 && index < filtered.length - 1) {
                selectedEssayId = filtered[index + 1].id;
                saveMessage = '';
                render();
            }
        }
    };

    container.addEventListener('click', clickHandler);

    render();

    return {
        update(newData = {}) {
            if (Array.isArray(newData.essays)) {
                essayData = [...newData.essays];
            }

            if (Array.isArray(newData.exams)) {
                exams = newData.exams;
            }

            if (typeof newData.loading === 'boolean') {
                loading = newData.loading;
            }

            render();
        },

        destroy() {
            container.removeEventListener('click', clickHandler);
            container.innerHTML = '';
        }
    };
}

export function destroyKoreksiEsai(target) {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (container) container.innerHTML = '';
}
