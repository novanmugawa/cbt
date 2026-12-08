
import { APP_CONFIG } from '../../config/app-config.js';

let dashboardCleanup = null;

/**
 * Mengamankan teks sebelum dimasukkan ke HTML.
 */
function escapeHTML(value = '') {
    return String(value).replace(/[&<>"']/g, (char) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[char]);
}

function formatDate(value) {
    if (!value) return 'Jadwal belum ditentukan';

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Jadwal belum ditentukan';

    return new Intl.DateTimeFormat('id-ID', {
        day: '2-digit',
        month: 'long',
        year: 'numeric'
    }).format(date);
}

function formatTime(value) {
    if (!value) return '';

    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return '';

    return new Intl.DateTimeFormat('id-ID', {
        hour: '2-digit',
        minute: '2-digit',
        hour12: false
    }).format(date);
}

function getStudentName(student = {}) {
    return (
        student.full_name ||
        student.name ||
        student.nama ||
        student.profile?.full_name ||
        'Peserta'
    );
}

function getStudentNumber(student = {}) {
    return (
        student.nis ||
        student.nisn ||
        student.student_number ||
        student.username ||
        '-'
    );
}

function getClassName(student = {}) {
    if (student.class_name) return student.class_name;
    if (student.classes?.name) return student.classes.name;
    if (student.class?.name) return student.class.name;
    return student.class || '-';
}

function getExamTitle(exam = {}) {
    return exam.title || exam.exam_name || exam.name || 'Ujian';
}

function getSubjectName(exam = {}) {
    return (
        exam.subject_name ||
        exam.subject?.name ||
        exam.subjects?.name ||
        exam.subject ||
        'Mata pelajaran'
    );
}

function getExamDuration(exam = {}) {
    const duration = Number(
        exam.duration_minutes ?? exam.duration ?? exam.duration_minute
    );

    return Number.isFinite(duration) && duration > 0
        ? `${duration} menit`
        : 'Belum ditentukan';
}

function getExamSchedule(exam = {}) {
    const start = exam.start_at || exam.start_time || exam.exam_start;
    const end = exam.end_at || exam.end_time || exam.exam_end;

    if (!start && !end) return 'Jadwal belum ditentukan';

    if (start && end) {
        return `${formatDate(start)} · ${formatTime(start)}–${formatTime(end)}`;
    }

    return start
        ? `${formatDate(start)} · ${formatTime(start)}`
        : formatDate(end);
}

function getExamStatus(exam = {}) {
    const status = String(exam.status || '').toLowerCase();

    if (['completed', 'finished', 'selesai'].includes(status)) {
        return { label: 'Selesai', className: 'completed' };
    }

    if (['ongoing', 'active', 'berlangsung'].includes(status)) {
        return { label: 'Berlangsung', className: 'ongoing' };
    }

    if (['closed', 'inactive', 'ditutup'].includes(status)) {
        return { label: 'Ditutup', className: 'closed' };
    }

    const now = Date.now();
    const start = new Date(
        exam.start_at || exam.start_time || exam.exam_start
    ).getTime();
    const end = new Date(
        exam.end_at || exam.end_time || exam.exam_end
    ).getTime();

    if (Number.isFinite(end) && end > 0 && now > end) {
        return { label: 'Waktu berakhir', className: 'closed' };
    }

    if (Number.isFinite(start) && start > 0 && now < start) {
        return { label: 'Belum dimulai', className: 'upcoming' };
    }

    return { label: 'Tersedia', className: 'available' };
}

function isExamAvailable(exam = {}) {
    const status = getExamStatus(exam);
    return ['available', 'ongoing'].includes(status.className);
}

function renderExamCard(exam, index, student) {
    const status = getExamStatus(exam);
    const title = escapeHTML(getExamTitle(exam));
    const subject = escapeHTML(getSubjectName(exam));
    const duration = escapeHTML(getExamDuration(exam));
    const schedule = escapeHTML(getExamSchedule(exam));
    const description = escapeHTML(
        exam.description || 'Silakan baca petunjuk sebelum memulai ujian.'
    );

    const available = isExamAvailable(exam);
    const examId = escapeHTML(exam.id || '');

    return `
        <article class="student-exam-card">
            <div class="student-exam-card-top">
                <span class="student-exam-subject">${subject}</span>
                <span class="student-exam-status ${status.className}">
                    ${status.label}
                </span>
            </div>

            <h3>${title}</h3>
            <p class="student-exam-description">${description}</p>

            <div class="student-exam-details">
                <div>
                    <span class="exam-detail-icon">◷</span>
                    <span>${duration}</span>
                </div>
                <div>
                    <span class="exam-detail-icon">▦</span>
                    <span>${schedule}</span>
                </div>
            </div>

            <button
                type="button"
                class="student-exam-start"
                data-exam-index="${index}"
                data-exam-id="${examId}"
                ${available ? '' : 'disabled'}
            >
                ${available ? 'Lihat Petunjuk Ujian' : 'Belum Dapat Diikuti'}
                <span aria-hidden="true">→</span>
            </button>
        </article>
    `;
}

/**
 * Menampilkan dashboard peserta.
 *
 * @param {HTMLElement} target Elemen tempat dashboard ditampilkan.
 * @param {Object} options Data dan callback dashboard.
 * @param {Object} options.student Data peserta.
 * @param {Array} options.exams Daftar ujian yang tersedia.
 * @param {Function} options.onStartExam Callback saat peserta memilih ujian.
 * @param {Function} options.onLogout Callback logout.
 */
export function renderDashboardSiswa(
    target,
    {
        student = {},
        exams = [],
        onStartExam = () => {},
        onLogout = () => {}
    } = {}
) {
    if (!target) {
        throw new Error('Elemen dashboard tidak ditemukan.');
    }

    destroyDashboardSiswa();

    const studentName = escapeHTML(getStudentName(student));
    const studentNumber = escapeHTML(getStudentNumber(student));
    const className = escapeHTML(getClassName(student));
    const initial = escapeHTML(
        getStudentName(student).trim().charAt(0).toUpperCase() || 'P'
    );

    const examList = Array.isArray(exams) ? exams : [];

    const availableCount = examList.filter(isExamAvailable).length;
    const completedCount = examList.filter(
        (exam) => getExamStatus(exam).className === 'completed'
    ).length;

    target.innerHTML = `
        <section class="student-dashboard">
            <div class="student-dashboard-welcome">
                <div class="student-welcome-content">
                    <span class="student-welcome-label">
                        DASHBOARD PESERTA
                    </span>
                    <h1>Selamat datang, ${studentName}!</h1>
                    <p>
                        Selamat datang di sistem Asesmen Sumatif Tengah Semester.
                        Pastikan Anda mengikuti ujian sesuai jadwal.
                    </p>
                    <div class="student-academic-info">
                        <span>${escapeHTML(APP_CONFIG.school)}</span>
                        <span class="academic-separator">•</span>
                        <span>Tahun Pelajaran ${escapeHTML(APP_CONFIG.academicYear)}</span>
                        <span class="academic-separator">•</span>
                        <span>Semester ${escapeHTML(APP_CONFIG.semester)}</span>
                    </div>
                </div>
                <div class="student-welcome-decoration" aria-hidden="true">
                    <div class="welcome-decoration-circle">✓</div>
                    <span>Siap untuk berprestasi?</span>
                </div>
            </div>

            <div class="student-profile-card">
                <div class="student-profile-avatar">${initial}</div>
                <div class="student-profile-info">
                    <span class="student-profile-label">IDENTITAS PESERTA</span>
                    <h2>${studentName}</h2>
                    <p>NIS/NISN: ${studentNumber}</p>
                    <p>Kelas: ${className}</p>
                </div>
                <button
                    type="button"
                    class="student-logout-button"
                    id="student-dashboard-logout"
                >
                    Keluar
                </button>
            </div>

            <div class="student-dashboard-stats">
                <div class="student-stat-card">
                    <div class="student-stat-icon blue">▤</div>
                    <div>
                        <strong>${examList.length}</strong>
                        <span>Total Ujian</span>
                    </div>
                </div>
                <div class="student-stat-card">
                    <div class="student-stat-icon green">✓</div>
                    <div>
                        <strong>${availableCount}</strong>
                        <span>Ujian Tersedia</span>
                    </div>
                </div>
                <div class="student-stat-card">
                    <div class="student-stat-icon purple">▣</div>
                    <div>
                        <strong>${completedCount}</strong>
                        <span>Ujian Selesai</span>
                    </div>
                </div>
            </div>

            <div class="student-exam-section">
                <div class="student-section-heading">
                    <div>
                        <span class="student-section-eyebrow">ASESMEN</span>
                        <h2>Daftar Ujian</h2>
                        <p>Pilih ujian sesuai jadwal yang telah ditentukan.</p>
                    </div>
                </div>

                <div class="student-exam-grid" id="student-exam-grid">
                    ${
                        examList.length
                            ? examList.map((exam, index) =>
                                renderExamCard(exam, index, student)
                            ).join('')
                            : `
                                <div class="student-empty-exams">
                                    <div class="student-empty-icon">▤</div>
                                    <h3>Belum Ada Ujian</h3>
                                    <p>
                                        Saat ini belum ada ujian yang ditugaskan
                                        kepada Anda. Silakan hubungi petugas
                                        apabila informasi ini tidak sesuai.
                                    </p>
                                </div>
                            `
                    }
                </div>
            </div>

            <div class="student-dashboard-notice">
                <span class="student-notice-icon">i</span>
                <div>
                    <strong>Informasi penting</strong>
                    <p>
                        Pastikan koneksi internet stabil dan perangkat memiliki
                        daya yang cukup. Jangan menutup halaman ujian sebelum
                        jawaban berhasil dikirim.
                    </p>
                </div>
            </div>
        </section>
    `;

    const handleExamClick = (event) => {
        const button = event.target.closest('[data-exam-index]');
        if (!button || button.disabled) return;

        const index = Number(button.dataset.examIndex);
        const selectedExam = examList[index];

        if (!selectedExam) return;

        onStartExam({
            student,
            exam: selectedExam
        });
    };

    const handleLogout = () => {
        onLogout();
    };

    const examGrid = target.querySelector('#student-exam-grid');
    const logoutButton = target.querySelector('#student-dashboard-logout');

    examGrid?.addEventListener('click', handleExamClick);
    logoutButton?.addEventListener('click', handleLogout);

    dashboardCleanup = () => {
        examGrid?.removeEventListener('click', handleExamClick);
        logoutButton?.removeEventListener('click', handleLogout);
    };

    return {
        student,
        exams: examList,
        refresh() {
            renderDashboardSiswa(target, {
                student,
                exams: examList,
                onStartExam,
                onLogout
            });
        },
        destroy: destroyDashboardSiswa
    };
}

export function destroyDashboardSiswa() {
    if (typeof dashboardCleanup === 'function') {
        dashboardCleanup();
        dashboardCleanup = null;
    }
}
