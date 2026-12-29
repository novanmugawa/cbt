/*
==================================================
 CBT ASTS - APLIKASI UTAMA
 SMK MUHAMMADIYAH 3 WATES
 Tahun Pelajaran 2026/2027
==================================================
*/

import './styles/main.css';

import { APP_CONFIG } from './config/app-config.js';
import {
    login,
    logout,
    getSession,
    getMyProfile
} from './services/authService.js';
import {
    getStudentDashboardData,
    getExamResultDetail,
    getExamDetail,
    startExam,
    submitExam,
    syncExamStatus
} from './services/examService.js';
import { reportViolation } from './services/violationService.js';
import {
    getAdminDashboard,
    getTeacherDashboard,
    getProctorDashboard
} from './services/dashboardService.js';

import { renderDashboardAdmin } from './pages/admin/DashboardAdmin.js';
import { renderDashboardGuru } from './pages/teacher/DashboardGuru.js';
import { renderDashboardProktor } from './pages/proctor/DashboardProktor.js';

import {
    getAdminStudents, getAdminClasses, getAdminTeachers,
    getAdminSubjects, getAdminExams, getAdminQuestions,
    createAdminClass, updateAdminClass, deleteAdminClass,
    saveAdminSubject, deleteAdminSubject,
    createAdminStudent, updateAdminStudent, deleteAdminStudent,
    toggleAdminStudentStatus, importAdminStudents, resetAdminStaffPassword, updateAdminStaffAccount, toggleAdminStaffAccountStatus, deleteAdminStaffAccount,
    createAdminTeacher, updateAdminTeacher, deleteAdminTeacher,
    toggleAdminTeacherStatus, createAdminStaffAccount, getAdminStaffAccounts, saveAdminQuestion, deleteAdminQuestion,
    toggleAdminQuestionStatus, importAdminQuestions,
    saveAdminExam, deleteAdminExam, switchAcademicPeriod, getActiveAcademicPeriod,
    getAdminRoomManagementData, manageAdminRoom, getAdminAuditLogs, getAdminAuditProfiles
} from './services/adminService.js';
import {
    getTeacherExams, getPendingEssays, getTeacherResults,
    gradeEssay, getTeacherExamClasses
} from './services/teacherService.js';
import {
    getMonitoringParticipants, getProctorParticipantDetail, reopenLockedExamSession
} from './services/proctorService.js';
import { getViolations } from './services/violationService.js';
import { getAdminExamResults, getAdminResultExamOptions } from './services/resultService.js';

import { renderDataSiswa, destroyDataSiswa } from './pages/admin/DataSiswa.js';
import { renderRekapHasilAdmin } from './pages/admin/RekapHasilUjian.js';
import { renderImportSiswa } from './pages/admin/ImportSiswa.js';
import { renderImportSoal } from './pages/admin/ImportSoal.js';
import { renderDataGuru } from './pages/admin/DataGuru.js';
import { renderDataKelas } from './pages/admin/DataKelas.js';
import { renderManajemenRuang, destroyManajemenRuang } from './pages/admin/ManajemenRuang.js';
import { renderDataMapel } from './pages/admin/DataMapel.js';
import { renderBankSoal } from './pages/admin/BankSoal.js';
import { renderPengaturanUjian } from './pages/admin/PengaturanUjian.js';
import { renderPerpindahanSemester } from './pages/admin/PerpindahanSemester.js';
import { renderArsipSemester } from './pages/shared/ArsipSemester.js';
import { renderManajemenAkun } from './pages/admin/ManajemenAkun.js';
import { renderLogAktivitas } from './pages/admin/LogAktivitas.js';
import { renderDaftarUjian } from './pages/teacher/DaftarUjian.js';
import { renderKoreksiEsai } from './pages/teacher/KoreksiEsai.js';
import { renderAnalisisNilai } from './pages/teacher/AnalisisNilai.js';
import { renderMonitoringPeserta } from './pages/proctor/MonitoringPeserta.js';
import { renderDetailPeserta } from './pages/proctor/DetailPeserta.js';
import { renderRiwayatPelanggaran } from './pages/proctor/RiwayatPelanggaran.js';

import { renderLoginSiswa } from './pages/auth/LoginSiswa.js';
import { renderLoginPetugas } from './pages/auth/LoginPetugas.js';
import { renderKonfirmasiUjian } from './pages/auth/KonfirmasiUjian.js';
import { renderPetunjukUjian } from './pages/student/PetunjukUjian.js';
import { renderDashboardSiswa } from './pages/student/DashboardSiswa.js';
import { renderHalamanUjian, destroyHalamanUjian } from './pages/student/HalamanUjian.js';
import { getRecoverableExamSession, getExamQuestions } from './database/indexedDB.js';
import { renderHasilUjian } from './pages/student/HasilUjian.js';

const app = document.getElementById('app');
const loadingScreen = document.getElementById('app-loading');
const pageContainer = document.getElementById('page-container');
const notificationContainer = document.getElementById('notification-container');

function applyAppBranding() {
    const brandName = APP_CONFIG.name;
    document.title = `${brandName} | ${APP_CONFIG.school}`;

    const description = document.querySelector('meta[name="description"]');
    if (description) {
        description.content = `Sistem ${brandName} ${APP_CONFIG.school} Tahun Pelajaran ${APP_CONFIG.academicYear}`;
    }

    const headerTitle = document.querySelector('.brand-text h1');
    if (headerTitle) headerTitle.textContent = brandName;

    const headerLogo = document.querySelector('.brand-logo');
    if (headerLogo) headerLogo.alt = `Logo ${brandName}`;

    const loadingLogo = document.querySelector('.loading-logo img');
    if (loadingLogo) loadingLogo.alt = `Logo ${brandName}`;

    const footerVersion = document.querySelector('.footer-container p:last-child');
    if (footerVersion) footerVersion.textContent = `${brandName} Version ${APP_CONFIG.version}`;
}

applyAppBranding();

let currentStudent = null;
let currentProfile = null;
let currentExams = [];
let currentResults = [];
let activeExam = null;
let activeSession = null;
let importSiswaCleanup = null;
let importSoalActive = false;
let bankSoalCleanup = null;

function notify(message, type = 'info') {
    if (notificationContainer) {
        const item = document.createElement('div');
        item.className = `notification notification-${type}`;
        item.textContent = message;
        notificationContainer.appendChild(item);
        window.setTimeout(() => item.remove(), 4500);
        return;
    }

    console.info(message);
}

function setPage(content) {
    if (!pageContainer) throw new Error('Kontainer halaman tidak ditemukan.');
    pageContainer.replaceChildren();
    if (content instanceof Node) pageContainer.appendChild(content);
}

function showWelcome() {
    currentStudent = null;
    currentProfile = null;

    pageContainer.innerHTML = `
        <section class="welcome-section">
            <div class="welcome-card">
                <div class="welcome-icon"><img src="/cbt-logo.svg" alt="Logo ${APP_CONFIG.name}" /></div>
                <div class="welcome-text">
                    <span class="welcome-label">SISTEM ASESMEN DIGITAL</span>
                    <h2>Selamat Datang di <strong>${APP_CONFIG.name}</strong></h2>
                    <p>Sistem ${APP_CONFIG.assessmentName === "ASTS" ? "Asesmen Sumatif Tengah Semester" : "Asesmen " + APP_CONFIG.assessmentName} ${APP_CONFIG.school}.</p>
                </div>
                <div class="welcome-divider"></div>
                <div class="login-options">
                    <div class="login-option">
                        <div class="option-icon student-icon"><span>01</span></div>
                        <div class="option-description">
                            <h3>Peserta Asesmen</h3>
                            <p>Login untuk mengikuti ujian online.</p>
                        </div>
                        <button type="button" id="btn-login-student" class="btn btn-primary">Login Peserta</button>
                    </div>
                    <div class="login-option">
                        <div class="option-icon staff-icon"><span>02</span></div>
                        <div class="option-description">
                            <h3>Petugas Asesmen</h3>
                            <p>Admin, guru, dan proktor.</p>
                        </div>
                        <button type="button" id="btn-login-staff" class="btn btn-secondary">Login Petugas</button>
                    </div>
                </div>
                <div class="welcome-footer">
                    <span>Terintegrasi dengan sistem asesmen digital</span>
                    <span>© 2026 ${APP_CONFIG.name}</span>
                </div>
            </div>
        </section>
    `;

    document.getElementById('btn-login-student')
        ?.addEventListener('click', showStudentLogin);
    document.getElementById('btn-login-staff')
        ?.addEventListener('click', showStaffLogin);
}

function showStudentLogin() {
    renderLoginSiswa(pageContainer, {
        onBack: showWelcome,
        onSwitch: (mode) => mode === 'staff' ? showStaffLogin() : null,
        onSuccess: handleStudentLogin
    });
}

function showStaffLogin() {
    renderLoginPetugas(pageContainer, {
        onBack: showWelcome,
        onSwitch: (mode) => mode === 'student' ? showStudentLogin() : null,
        onSuccess: handleStaffLogin
    });
}

function showHome() {
    // Halaman awal langsung menampilkan login Peserta dengan switch ke Petugas.
    showStudentLogin();
}

async function handleStudentLogin(result) {
    if (!result?.profile || !result?.student?.id) {
        throw new Error('Data peserta belum lengkap. Pastikan akun peserta terhubung dengan data siswa.');
    }

    currentProfile = result.profile;
    currentStudent = {
        ...result.student,
        id: result.student.id,
        profile_id: result.profile.id,
        full_name: result.profile.full_name || result.student.full_name || '',
        username: result.profile.username || '',
        student_number: result.student.student_number || '',
        nis: result.student.student_number || '',
        class: result.student.classes || null
    };

    await loadStudentDashboard();
}

async function loadStudentDashboard() {
    if (!currentStudent) throw new Error('Data peserta belum tersedia.');

    pageContainer.innerHTML = '<div class="app-loading"><p>Memuat daftar ujian...</p></div>';

    try {
        const dashboardData = await getStudentDashboardData();
        currentExams = dashboardData.exams;
        currentResults = dashboardData.results;
        if (dashboardData.student) {
            currentStudent = {
                ...currentStudent,
                ...dashboardData.student,
                class: { name: dashboardData.student.class_name },
                class_name: dashboardData.student.class_name,
                major: dashboardData.student.major
            };
        }
    } catch (error) {
        console.error('Gagal memuat daftar ujian:', error);
        currentExams = [];
        currentResults = [];
        notify(error.message || 'Daftar ujian gagal dimuat. Tekan Perbarui untuk mencoba lagi.', 'error');
    }

    renderDashboardSiswa(pageContainer, {
        student: currentStudent,
        exams: currentExams,
        results: currentResults,
        onOpenExam: openExamConfirmation,
        onContinueExam: openExamConfirmation,
        onViewResult: openExamResult,
        onLogout: handleLogout,
        onRefresh: loadStudentDashboard
    });
}

async function openExamResult(resultSummary) {
    if (!resultSummary?.session_id) {
        notify('ID sesi hasil tidak tersedia. Perbarui dashboard terlebih dahulu.', 'error');
        return;
    }

    pageContainer.innerHTML = '<div class="app-loading"><p>Memuat detail hasil ujian...</p></div>';

    try {
        const result = await getExamResultDetail(resultSummary.session_id);
        renderHasilUjian(pageContainer, {
            data: {
                student: currentStudent,
                exam: {
                    title: result.exam_title,
                    subject_name: result.subject_name
                },
                result: {
                    status: result.essay_graded ? 'graded' : 'submitted',
                    mcq_score: result.mcq_score,
                    objective_score: result.mcq_score,
                    essay_score: result.essay_score,
                    total_score: result.total_score,
                    final_score: result.total_score,
                    max_score: result.max_score,
                    submitted_at: result.submitted_at,
                    graded_at: result.finalized_at,
                    essay_graded: result.essay_graded
                }
            },
            onBack: loadStudentDashboard,
            onRefresh: async () => {
                const latest = await getExamResultDetail(resultSummary.session_id);
                openExamResult({ ...resultSummary, ...latest, session_id: resultSummary.session_id });
            }
        });
    } catch (error) {
        console.error('Gagal memuat hasil ujian:', error);
        notify(error.message || 'Detail hasil ujian gagal dimuat.', 'error');
        await loadStudentDashboard();
    }
}

async function openExamConfirmation(examSummary) {
    if (!examSummary?.id) throw new Error('Ujian yang dipilih tidak valid.');

    const exam = await getExamDetail(examSummary.id);
    activeExam = exam;

    renderKonfirmasiUjian(pageContainer, {
        student: currentStudent,
        exams: [exam],
        onBack: loadStudentDashboard,
        onContinue: async ({ exam: selectedExam }) => {
            activeExam = selectedExam;
            renderPetunjukUjian(pageContainer, {
                student: currentStudent,
                exam: selectedExam,
                onBack: () => openExamConfirmation(selectedExam),
                onStart: startSelectedExam
            });
        }
    });
}

async function startSelectedExam({ exam, token = '' }) {
    const hasActiveSession =
        String(exam.session_status || '').toLowerCase() === 'started';

    const tokenRequired = Boolean(exam.require_token || exam.token_required || exam.token_hash);
    if (!hasActiveSession && tokenRequired && !String(token).trim()) {
        throw new Error('Token ujian wajib diisi. Masukkan token dari pengawas.');
    }

    const started = await startExam({
        examId: exam.id,
        token: token.trim(),
        clientMetadata: {
            platform: navigator.platform || 'unknown',
            browser: navigator.userAgent,
            online: navigator.onLine
        }
    });

    activeSession = started.session;
    activeExam = started.exam || exam;

    if (!Array.isArray(started.questions) || started.questions.length === 0) {
        throw new Error('Server belum mengirimkan soal untuk sesi ini.');
    }

    await renderHalamanUjian(pageContainer, {
        student: currentStudent,
        exam: activeExam,
        session: activeSession,
        questions: started.questions,
        onSubmit: async ({ sessionId, answers }) => {
            const result = await submitExam({ sessionId, answers });
            // Hentikan timer, heartbeat, dan listener halaman ujian setelah server
            // mengonfirmasi pengiriman agar tidak ada aktivitas sesi yang tertinggal.
            destroyHalamanUjian();
            notify('Jawaban berhasil dikumpulkan.', 'success');
            activeSession = null;
            activeExam = null;
            await loadStudentDashboard();
            return result;
        },
        onViolation: async (event) => {
            const result = await reportViolation({
                sessionId: event.sessionId,
                reason: event.reason,
                count: event.count,
                limit: event.limit,
                occurredAt: event.occurredAt
            });

            if (!result.success) {
                notify(result.message || 'Peringatan gagal dikirim ke server.', 'warning');
            }
            return result;
        },
        onHeartbeat: async ({ sessionId }) => {
            const status = await syncExamStatus({
                sessionId,
                clientMetadata: {
                    platform: navigator.platform || 'unknown',
                    browser: navigator.userAgent,
                    online: navigator.onLine
                }
            });

            if (status?.shouldSubmit) {
                notify('Waktu ujian telah berakhir. Silakan kirim jawaban Anda.', 'warning');
            }
            return status;
        }
    });
}

async function handleStaffLogin(result) {
    const profile = result?.profile;

    if (!profile?.id || !profile?.role) {
        throw new Error('Profil petugas tidak valid.');
    }

    if (!['admin', 'teacher', 'proctor'].includes(profile.role)) {
        throw new Error('Peran akun tidak diizinkan masuk ke area petugas.');
    }

    if (profile.is_active === false) {
        throw new Error('Akun petugas sedang tidak aktif. Hubungi administrator.');
    }

    currentProfile = profile;
    await loadStaffDashboard();
}

async function loadStaffDashboard() {
    if (!currentProfile?.id || !['admin', 'teacher', 'proctor'].includes(currentProfile.role)) {
        throw new Error('Sesi petugas tidak valid. Silakan login kembali.');
    }

    pageContainer.innerHTML = '<div class="app-loading"><p>Memuat dashboard petugas...</p></div>';

    try {
        if (currentProfile.role === 'admin') {
            const data = await getAdminDashboard();

            renderDashboardAdmin(pageContainer, {
                admin: currentProfile,
                academicPeriod: data.academicPeriod,
                stats: {
                    students: data.stats.totalStudents,
                    teachers: data.stats.totalTeachers,
                    classes: data.stats.totalClasses,
                    exams: data.stats.totalExams,
                    activeExams: data.stats.activeExams,
                    participants: data.stats.totalSessions,
                    totalSessions: data.stats.totalSessions,
                    activeSessions: data.stats.activeSessions,
                    submittedSessions: data.stats.submittedSessions,
                    disconnectedSessions: data.stats.disconnectedSessions
                },
                activities: data.activities,
                onNavigate: handleStaffNavigation,
                onRefresh: loadStaffDashboard,
                onLogout: handleLogout
            });
            return;
        }

        if (currentProfile.role === 'teacher') {
            const data = await getTeacherDashboard();

            renderDashboardGuru(pageContainer, {
                teacher: currentProfile,
                stats: {
                    totalExams: data.stats.totalExams,
                    totalParticipants: data.stats.totalSessions,
                    pendingEssays: data.stats.pendingEssayGrading,
                    completedExams: data.stats.completedExams
                },
                exams: data.assignedExams,
                pendingGrading: data.pendingEssays,
                loading: false,
                onNavigate: handleStaffNavigation,
                onRefresh: loadStaffDashboard,
                onLogout: handleLogout
            });
            return;
        }

        const data = await getProctorDashboard();

        renderDashboardProktor(pageContainer, {
            stats: data.stats,
            activities: data.activities,
            participants: data.participants,
            loading: false,
            onNavigate: handleStaffNavigation,
            onRefresh: loadStaffDashboard,
            onLogout: handleLogout
        });
    } catch (error) {
        console.error('Gagal memuat dashboard petugas:', error);

        pageContainer.innerHTML = `
            <section class="welcome-section">
                <div class="welcome-card">
                    <div class="welcome-icon"><span>CBT</span></div>
                    <div class="welcome-text">
                        <span class="welcome-label">AREA PETUGAS</span>
                        <h2>Dashboard belum dapat dimuat</h2>
                        <p>Login berhasil, tetapi data dashboard belum berhasil diambil dari server.</p>
                        <p><strong>Pesan:</strong> ${escapeHTML(error.message || 'Kesalahan tidak diketahui.')}</p>
                    </div>
                    <div class="welcome-divider"></div>
                    <div class="login-options">
                        <button type="button" id="btn-staff-retry" class="btn btn-primary">Coba Lagi</button>
                        <button type="button" id="btn-staff-logout" class="btn btn-secondary">Keluar</button>
                    </div>
                </div>
            </section>
        `;

        document.getElementById('btn-staff-retry')
            ?.addEventListener('click', loadStaffDashboard);
        document.getElementById('btn-staff-logout')
            ?.addEventListener('click', handleLogout);
    }
}

const STAFF_PAGE_ROLES = {
    'data-siswa': ['admin'],
    'import-siswa': ['admin'],
    'data-guru': ['admin'],
    'data-kelas': ['admin'],
    'manajemen-ruang': ['admin'],
    'data-mapel': ['admin'],
    'bank-soal': ['admin', 'teacher'],
    'import-soal': ['admin', 'teacher'],
    'pengaturan-ujian': ['admin'],
    'perpindahan-semester': ['admin'],
    'arsip-semester': ['admin', 'teacher'],
    'manajemen-akun': ['admin'],
    'log-aktivitas': ['admin'],
    'daftar-ujian': ['teacher'],
    'koreksi-esai': ['teacher'],
    'analisis-nilai': ['teacher'],
    'monitoring': ['admin', 'proctor'],
    'monitoring-ujian': ['admin'],
    'hasil-ujian': ['admin'],
    'monitoring-peserta': ['admin', 'proctor'],
    'detail-peserta': ['admin', 'proctor'],
    'riwayat-pelanggaran': ['admin', 'proctor']
};

function staffActionNotice() {
    notify('Tampilan modul sudah dibuka. Fungsi tambah, ubah, hapus, dan ekspor akan diaktifkan setelah integrasi layanan CRUD dan pengujian keamanan.', 'info');
}

async function handleStaffNavigation(page, params = {}) {
    // Lepaskan listener modul Data Siswa sebelum mengganti halaman.
    destroyDataSiswa();
    destroyManajemenRuang();
    if (bankSoalCleanup) {
        bankSoalCleanup.destroy?.();
        bankSoalCleanup = null;
    }
    if (importSiswaCleanup) {
        importSiswaCleanup();
        importSiswaCleanup = null;
    }
    if (importSoalActive) {
        pageContainer.replaceChildren();
        importSoalActive = false;
    }
    const role = currentProfile?.role;
    const allowedRoles = STAFF_PAGE_ROLES[page];

    if (!role || !allowedRoles?.includes(role)) {
        notify('Akses ke modul tersebut tidak diizinkan untuk akun ini.', 'error');
        return;
    }

    pageContainer.innerHTML = '<div class="app-loading"><p>Memuat modul...</p></div>';
    const onBack = loadStaffDashboard;
    const readOnlyActions = {
        onAdd: staffActionNotice,
        onUpdate: staffActionNotice,
        onDelete: staffActionNotice,
        onToggleStatus: staffActionNotice,
        onImport: staffActionNotice,
        onResetPassword: staffActionNotice
    };

    try {
        if (page === 'log-aktivitas') {
            const [profileResult] = await Promise.all([getAdminAuditProfiles()]);
            if (!profileResult.success) throw new Error(profileResult.message || 'Gagal memuat daftar pengguna audit.');
            renderLogAktivitas(pageContainer, {
                profiles: profileResult.data || [],
                onLoad: getAdminAuditLogs,
                onBack
            });
            return;
        }
        if (page === 'data-siswa') {
            const [result, classResult] = await Promise.all([
                getAdminStudents({ limit: 200 }),
                getAdminClasses({ limit: 200, active: true })
            ]);
            if (!result.success || !classResult.success) {
                throw new Error(result.message || classResult.message || 'Gagal mengambil data siswa dan kelas.');
            }
            renderDataSiswa(pageContainer, {
                students: result.data || [],
                classes: classResult.data || [],
                onAdd: async (data) => {
                    const response = await createAdminStudent(data);
                    if (!response?.success) throw new Error(response?.message || 'Gagal membuat akun siswa.');
                    await handleStaffNavigation(page);
                },
                onUpdate: async (id, data) => {
                    const response = await updateAdminStudent(id, data);
                    if (!response?.success) throw new Error(response?.message || 'Gagal memperbarui data siswa.');
                    await handleStaffNavigation(page);
                },
                onDelete: async (id) => {
                    const response = await deleteAdminStudent(id);
                    if (!response?.success) throw new Error(response?.message || 'Gagal menonaktifkan siswa.');
                    await handleStaffNavigation(page);
                },
                onToggleStatus: async (id, isActive) => {
                    const response = await toggleAdminStudentStatus(id, isActive);
                    if (!response?.success) throw new Error(response?.message || 'Gagal mengubah status akun siswa.');
                    await handleStaffNavigation(page);
                },
                onImport: () => handleStaffNavigation('import-siswa'),
                onRefresh: () => handleStaffNavigation(page),
                onBack
            });
            return;
        }
        if (page === 'import-siswa') {
            const classResult = await getAdminClasses({ limit: 200, active: true });
            if (!classResult.success) throw new Error(classResult.message || 'Gagal mengambil daftar kelas.');
            importSiswaCleanup = renderImportSiswa(pageContainer, {
                classes: classResult.data || [],
                onImport: async (rows) => {
                    const response = await importAdminStudents(rows);
                    if (!response?.success) throw new Error(response?.message || 'Layanan impor gagal.');
                    return response;
                },
                onBack: () => handleStaffNavigation('data-siswa')
            });
            return;
        }

        if (page === 'import-soal') {
            const subjectResult = await getAdminSubjects({ limit: 500, active: true });
            if (!subjectResult.success) throw new Error(subjectResult.message || 'Gagal mengambil daftar mata pelajaran.');
            importSoalActive = true;
            renderImportSoal(pageContainer, {
                subjects: subjectResult.data || [],
                onImport: async (questions) => {
                    const response = await importAdminQuestions(questions);
                    if (!response?.success) throw new Error(response?.message || 'Layanan impor soal gagal.');
                    return response;
                },
                onRefresh: async () => {
                    const refreshed = await getAdminQuestions({ limit: 200 });
                    if (!refreshed.success) throw new Error(refreshed.message || 'Gagal memuat ulang Bank Soal.');
                    return refreshed.data || [];
                },
                onBack: () => handleStaffNavigation('bank-soal')
            });
            return;
        }

        if (page === 'data-guru') {
            const [teachers, subjects] = await Promise.all([getAdminTeachers(), getAdminSubjects({ active: true, limit: 500 })]);
            if (!teachers.success || !subjects.success) throw new Error(teachers.message || subjects.message || 'Gagal mengambil data guru.');
            renderDataGuru(pageContainer, {
                teachers: teachers.data || [],
                subjects: subjects.data || [],
                onAdd: async (data) => {
                    const response = await createAdminTeacher(data);
                    if (!response?.success) throw new Error(response?.message || 'Gagal membuat akun guru.');
                },
                onUpdate: async (id, data) => {
                    const response = await updateAdminTeacher(id, data);
                    if (!response?.success) throw new Error(response?.message || 'Gagal memperbarui data guru.');
                },
                onPermanentDelete: async (id) => {
                    const response = await deleteAdminTeacher(id);
                    if (!response?.success) throw new Error(response?.message || 'Gagal menghapus permanen guru.');
                },
                onToggleStatus: async (id, isActive) => {
                    const response = await toggleAdminTeacherStatus(id, isActive);
                    if (!response?.success) throw new Error(response?.message || 'Gagal mengubah status guru.');
                },
                onRefresh: async () => {
                    const refreshed = await getAdminTeachers();
                    if (!refreshed.success) throw new Error(refreshed.message || 'Gagal memuat ulang data guru.');
                    return refreshed.data || [];
                },
                onBack
            });
            return;
        }
        if (page === 'data-kelas') {
            const result = await getAdminClasses({ limit: 200 });
            if (!result.success) throw new Error(result.message || 'Gagal mengambil data kelas.');
            renderDataKelas(pageContainer, {
                classes: result.data || [],
                onAdd: async (data) => {
                    const response = await createAdminClass(data);
                    if (!response?.success) throw new Error(response?.message || 'Gagal membuat kelas.');
                    await handleStaffNavigation(page);
                },
                onUpdate: async (id, data) => {
                    const response = await updateAdminClass(id, data);
                    if (!response?.success) throw new Error(response?.message || 'Gagal memperbarui kelas.');
                    await handleStaffNavigation(page);
                },
                onDelete: async (id) => {
                    const response = await deleteAdminClass(id);
                    if (!response?.success) throw new Error(response?.message || 'Gagal menghapus kelas.');
                    await handleStaffNavigation(page);
                },
                onRefresh: () => handleStaffNavigation(page),
                onBack
            });
            return;
        }
        if (page === 'manajemen-ruang') {
            const result = await getAdminRoomManagementData();
            if (!result.success) throw new Error(result.message || 'Gagal memuat manajemen ruang.');
            const refresh = async () => {
                const latest = await getAdminRoomManagementData();
                if (!latest.success) throw new Error(latest.message || 'Gagal memuat ulang data ruang.');
                renderManajemenRuang(pageContainer, {
                    data: latest.data || {},
                    onBack,
                    onAction: async (action, payload) => {
                        if (action === 'refresh') return refresh();
                        const response = await manageAdminRoom(action, payload);
                        if (!response.success) throw new Error(response.message || 'Operasi ruang gagal.');
                        notify(response.message || 'Perubahan ruang berhasil disimpan.', 'success');
                        await refresh();
                        return response;
                    }
                });
            };
            renderManajemenRuang(pageContainer, {
                data: result.data || {},
                onBack,
                onAction: async (action, payload) => {
                    if (action === 'refresh') return refresh();
                    const response = await manageAdminRoom(action, payload);
                    if (!response.success) throw new Error(response.message || 'Operasi ruang gagal.');
                    notify(response.message || 'Perubahan ruang berhasil disimpan.', 'success');
                    await refresh();
                    return response;
                }
            });
            return;
        }
        if (page === 'data-mapel') {
            const result = await getAdminSubjects({ limit: 200 });
            if (!result.success) throw new Error(result.message || 'Gagal mengambil mata pelajaran.');
            renderDataMapel(pageContainer, {
                subjects: result.data || [],
                onAdd: async (data) => {
                    const response = await saveAdminSubject(data);
                    if (!response?.success) throw new Error(response?.message || 'Gagal menambahkan mata pelajaran.');
                    await handleStaffNavigation(page);
                },
                onUpdate: async (id, data) => {
                    const response = await saveAdminSubject({ ...data, id });
                    if (!response?.success) throw new Error(response?.message || 'Gagal memperbarui mata pelajaran.');
                    await handleStaffNavigation(page);
                },
                onDelete: async (id) => {
                    const response = await deleteAdminSubject(id);
                    if (!response?.success) throw new Error(response?.message || 'Gagal menghapus mata pelajaran.');
                    await handleStaffNavigation(page);
                },
                onToggleStatus: async (id, is_active) => {
                    const subject = (result.data || []).find(item => item.id === id);
                    const response = await saveAdminSubject({ ...subject, id, is_active });
                    if (!response?.success) throw new Error(response?.message || 'Gagal mengubah status mata pelajaran.');
                    await handleStaffNavigation(page);
                },
                onRefresh: () => handleStaffNavigation(page),
                onBack
            });
            return;
        }
        if (page === 'bank-soal') {
            const [questions, subjects] = await Promise.all([
                getAdminQuestions({ limit: 200 }),
                getAdminSubjects({ limit: 500, active: true })
            ]);
            if (!questions.success || !subjects.success) {
                throw new Error(questions.message || subjects.message || 'Gagal mengambil bank soal.');
            }
            bankSoalCleanup = renderBankSoal(pageContainer, {
                questions: questions.data || [],
                subjects: subjects.data || [],
                onAdd: async (data) => {
                    const response = await saveAdminQuestion(data);
                    if (!response?.success) throw new Error(response?.message || 'Gagal menyimpan soal.');
                },
                onUpdate: async (id, data) => {
                    const response = await saveAdminQuestion({ ...data, id });
                    if (!response?.success) throw new Error(response?.message || 'Gagal memperbarui soal.');
                },
                onDelete: async (id) => {
                    const response = await deleteAdminQuestion(id);
                    if (!response?.success) throw new Error(response?.message || 'Gagal menonaktifkan soal.');
                },
                onToggleStatus: async (id, isActive) => {
                    const response = await toggleAdminQuestionStatus(id, isActive);
                    if (!response?.success) throw new Error(response?.message || 'Gagal mengubah status soal.');
                },
                onImport: () => handleStaffNavigation('import-soal'),
                onRefresh: async () => {
                    const response = await getAdminQuestions({ limit: 200 });
                    if (!response.success) throw new Error(response.message || 'Gagal memuat ulang bank soal.');
                    return response.data || [];
                },
                onBack
            });
            return;
        }
        if (page === 'pengaturan-ujian') {
            const [exams, subjects, classes] = await Promise.all([
                getAdminExams({ limit: 200, excludeArchived: true }),
                getAdminSubjects({ limit: 200, active: true }),
                getAdminClasses({ limit: 500, active: true })
            ]);
            if (!exams.success || !subjects.success || !classes.success) {
                throw new Error(exams.message || subjects.message || classes.message || 'Gagal mengambil data ujian.');
            }

            const periodResult = await getActiveAcademicPeriod();
            if (!periodResult.success) {
                throw new Error(periodResult.message || 'Gagal mengambil periode akademik aktif.');
            }
            renderPengaturanUjian(pageContainer, {
                exams: exams.data || [],
                subjects: subjects.data || [],
                classes: classes.data || [],
                academicPeriod: periodResult.data,
                onAdd: async (data) => {
                    const response = await saveAdminExam(data);
                    if (!response?.success) throw new Error(response?.message || 'Gagal membuat ujian.');
                    return response;
                },
                onUpdate: async (id, data) => {
                    const response = await saveAdminExam({ ...data, id });
                    if (!response?.success) throw new Error(response?.message || 'Gagal memperbarui ujian.');
                    return response;
                },
                onDelete: async (id) => {
                    const response = await deleteAdminExam(id);
                    if (!response?.success) throw new Error(response?.message || 'Gagal menghapus atau mengarsipkan ujian.');
                    return response;
                },
                onRefresh: async () => {
                    const response = await getAdminExams({ limit: 200, excludeArchived: true });
                    if (!response.success) throw new Error(response.message || 'Gagal memuat ulang daftar ujian.');
                    return response.data || [];
                },
                onBack
            });
            return;
        }
        if (page === 'arsip-semester') {
            renderArsipSemester(pageContainer, { role, onBack });
            return;
        }
        if (page === 'perpindahan-semester') {
            const dashboard = await getAdminDashboard();
            renderPerpindahanSemester(pageContainer, {
                academicPeriod: dashboard.academicPeriod,
                onSwitch: switchAcademicPeriod,
                onDone: loadStaffDashboard,
                onBack
            });
            return;
        }
        if (page === 'manajemen-akun') {
            const accountResult = await getAdminStaffAccounts();
            if (!accountResult.success) {
                throw new Error(accountResult.message || 'Gagal memuat daftar akun petugas.');
            }
            renderManajemenAkun(pageContainer, {
                accounts: accountResult.data || [],
                onAdd: async (data) => {
                    const response = await createAdminStaffAccount(data);
                    if (!response?.success) {
                        throw new Error(response?.message || 'Gagal membuat akun petugas.');
                    }
                    notify('Akun petugas berhasil dibuat. Login dapat menggunakan email dan password awal.', 'success');
                    return response;
                },
                onUpdate: async (userId, data) => {
                    const response = await updateAdminStaffAccount(userId, data);
                    if (!response?.success) throw new Error(response?.message || 'Gagal memperbarui akun.');
                    notify('Data akun berhasil diperbarui.', 'success');
                    return response;
                },
                onToggleStatus: async (userId, isActive) => {
                    const response = await toggleAdminStaffAccountStatus(userId, isActive);
                    if (!response?.success) throw new Error(response?.message || 'Gagal mengubah status akun.');
                    notify(isActive ? 'Akun berhasil diaktifkan.' : 'Akun berhasil dinonaktifkan.', 'success');
                    return response;
                },
                onDelete: async (userId) => {
                    const response = await deleteAdminStaffAccount(userId);
                    if (!response?.success) throw new Error(response?.message || 'Gagal menghapus akun.');
                    notify('Akun berhasil dihapus permanen.', 'success');
                    return response;
                },
                onResetPassword: async (userId, newPassword) => {
                    const response = await resetAdminStaffPassword(userId, newPassword);
                    if (!response?.success) throw new Error(response?.message || 'Reset password gagal.');
                    notify('Password akun berhasil diperbarui.', 'success');
                    return response;
                },
                onRefresh: async () => {
                    const refreshed = await getAdminStaffAccounts();
                    if (!refreshed.success) throw new Error(refreshed.message || 'Gagal memuat ulang akun petugas.');
                    return refreshed.data || [];
                },
                onBack
            });
            return;
        }
        if (page === 'daftar-ujian') {
            const exams = await getTeacherExams();
            renderDaftarUjian(pageContainer, { exams, onView: (id) => notify('Detail ujian ' + id + ' akan dibuka pada integrasi berikutnya.'), onMonitor: (id) => notify('Monitoring ujian ' + id + ' akan dibuka melalui modul proktor.'), onResults: () => handleStaffNavigation('analisis-nilai'), onRefresh: () => handleStaffNavigation(page), onBack });
            return;
        }
        if (page === 'koreksi-esai') {
            const [essays, exams] = await Promise.all([getPendingEssays(), getTeacherExams()]);
            renderKoreksiEsai(pageContainer, { essays, exams, onSave: gradeEssay, onRefresh: () => handleStaffNavigation(page), onBack });
            return;
        }
        if (page === 'analisis-nilai') {
            const [resultData, exams, classes] = await Promise.all([getTeacherResults({ limit: 100 }), getTeacherExams(), getTeacherExamClasses()]);
            renderAnalisisNilai(pageContainer, { results: resultData.results || [], exams, classes, onRefresh: () => handleStaffNavigation(page), onBack });
            return;
        }
        if (page === 'monitoring-ujian' || page === 'monitoring' || page === 'monitoring-peserta') {
            const result = await getMonitoringParticipants({ limit: 300 });
            if (!result.success) throw new Error(result.message || 'Gagal mengambil data monitoring.');
            renderMonitoringPeserta(pageContainer, {
                participants: result.data || [],
                onRefresh: () => handleStaffNavigation(page),
                onBack,
                onDetail: (id) => handleStaffNavigation('detail-peserta', { sessionId: id })
            });
            return;
        }
        if (page === 'detail-peserta') {
            const sessionId = typeof params === 'string' ? params : params.sessionId;
            const returnTo = typeof params === 'object' ? params.returnTo : null;
            const result = await getProctorParticipantDetail(sessionId);
            if (!result.success) throw new Error(result.message || 'Detail peserta tidak ditemukan.');
            renderDetailPeserta(pageContainer, {
                participant: result.data,
                violations: result.data?.violations || [],
                answers: result.data?.answers || [],
                onBack: () => handleStaffNavigation(returnTo || 'monitoring-peserta'),
                onRefresh: () => handleStaffNavigation('detail-peserta', { sessionId, returnTo }),
                onRecover: async (targetSessionId, note, extensionMinutes = 0) => {
                    const recovery = await reopenLockedExamSession(targetSessionId, note, extensionMinutes);
                    if (!recovery.success) {
                        notify(recovery.message || 'Sesi gagal dibuka kembali.', 'error');
                        return;
                    }
                    notify(recovery.message || 'Sesi berhasil dibuka kembali.', 'success');
                    await handleStaffNavigation('detail-peserta', { sessionId: targetSessionId, returnTo });
                }
            });
            return;
        }
        if (page === 'riwayat-pelanggaran') {
            const result = await getViolations({ limit: 500 });
            if (!result.success) throw new Error(result.message || 'Gagal mengambil riwayat pelanggaran.');
            renderRiwayatPelanggaran(pageContainer, {
                violations: result.data || [],
                onRefresh: () => handleStaffNavigation(page),
                onBack,
                onDetail: (item) => {
                    if (!item?.session_id) {
                        notify('ID sesi tidak tersedia untuk membuka detail peserta.', 'error');
                        return;
                    }
                    handleStaffNavigation('detail-peserta', {
                        sessionId: item.session_id,
                        returnTo: 'riwayat-pelanggaran'
                    });
                }
            });
            return;
        }
        if (page === 'import-soal') {
            notify('Modul import soal akan diaktifkan setelah endpoint import yang aman divalidasi.', 'info');
            onBack();
            return;
        }
        if (page === 'hasil-ujian') {
            if (role !== 'admin') {
                throw new Error('Rekap hasil seluruh sekolah hanya dapat diakses Admin.');
            }
            const exams = await getAdminResultExamOptions();
            const requestedId = typeof params === 'object' ? params.examId : null;
            const selectedExamId = exams.some(item => String(item.id) === String(requestedId))
                ? requestedId
                : (exams[0]?.id || '');
            const results = selectedExamId ? await getAdminExamResults(selectedExamId) : [];
            renderRekapHasilAdmin(pageContainer, {
                exams,
                results,
                selectedExamId,
                onExamChange: (examId) => handleStaffNavigation('hasil-ujian', { examId }),
                onRefresh: () => handleStaffNavigation('hasil-ujian', { examId: selectedExamId }),
                onBack
            });
            return;
        }
    } catch (error) {
        console.error('Gagal membuka modul petugas:', error);
        pageContainer.innerHTML = `
            <section class="welcome-section">
                <div class="welcome-card">
                    <div class="welcome-text">
                        <span class="welcome-label">MODUL PETUGAS</span>
                        <h2>Data belum dapat dimuat</h2>
                        <p>${escapeHTML(error.message || 'Terjadi kesalahan saat memuat modul.')}</p>
                    </div>
                    <div class="login-options">
                        <button type="button" id="btn-module-retry" class="btn btn-primary">Coba Lagi</button>
                        <button type="button" id="btn-module-back" class="btn btn-secondary">Kembali</button>
                    </div>
                </div>
            </section>`;
        document.getElementById('btn-module-retry')?.addEventListener('click', () => handleStaffNavigation(page, params));
        document.getElementById('btn-module-back')?.addEventListener('click', onBack);
    }
}
function escapeHTML(value) {
    return String(value ?? '').replace(/[&<>"']/g, character => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#039;'
    })[character]);
}

async function handleLogout() {
    try {
        await logout();
    } catch (error) {
        console.error('Logout error:', error);
        notify(error.message || 'Gagal keluar dari sistem.', 'error');
        return;
    }

    currentStudent = null;
    currentProfile = null;
    currentExams = [];
    currentResults = [];
    activeExam = null;
    activeSession = null;
    showHome();
    notify('Anda berhasil keluar.', 'success');
}

/**
 * Pulihkan sesi ujian dari cache lokal ketika browser dibuka tanpa internet.
 * Cache hanya boleh dibuka oleh akun Supabase yang sama. Pengumpulan akhir
 * tetap harus melewati Edge Function dan validasi server.
 */
async function restoreOfflineExam(profileId) {
    if (!profileId) return false;

    const cachedSession = await getRecoverableExamSession(profileId);
    if (!cachedSession) return false;

    const questions = await getExamQuestions(cachedSession.sessionId);
    if (!Array.isArray(questions) || questions.length === 0) return false;

    currentProfile = {
        id: profileId,
        role: 'student',
        is_active: true,
        offline_recovery: true
    };

    currentStudent = {
        ...(cachedSession.studentSnapshot || {}),
        id: cachedSession.studentSnapshot?.id || null,
        profile_id: profileId,
        full_name: cachedSession.studentSnapshot?.full_name || 'Peserta',
        username: cachedSession.studentSnapshot?.username || ''
    };

    activeSession = {
        ...cachedSession,
        id: cachedSession.sessionId
    };
    activeExam = cachedSession.examSnapshot;

    notify(
        'Mode pemulihan offline aktif. Jawaban tetap tersimpan di perangkat; pengumpulan akhir memerlukan koneksi internet.',
        'warning'
    );

    await renderHalamanUjian(pageContainer, {
        student: currentStudent,
        exam: activeExam,
        session: activeSession,
        questions,
        onSubmit: async ({ sessionId, answers }) => {
            const result = await submitExam({ sessionId, answers });
            destroyHalamanUjian();
            notify('Jawaban berhasil dikumpulkan.', 'success');
            activeSession = null;
            activeExam = null;
            await loadStudentDashboard();
            return result;
        },
        onViolation: async (event) => {
            const result = await reportViolation({
                sessionId: event.sessionId,
                reason: event.reason,
                count: event.count,
                limit: event.limit,
                occurredAt: event.occurredAt
            });

            if (!result.success) {
                notify(result.message || 'Peringatan belum dapat dikirim ke server.', 'warning');
            }
            return result;
        },
        onHeartbeat: async ({ sessionId }) => syncExamStatus({
            sessionId,
            clientMetadata: {
                platform: navigator.platform || 'unknown',
                browser: navigator.userAgent,
                online: navigator.onLine
            }
        })
    });

    return true;
}

async function initializeApp() {
    let authSession = null;

    try {
        if (!app || !pageContainer) {
            throw new Error('Elemen utama aplikasi tidak ditemukan.');
        }

        console.info(`${APP_CONFIG.name} v${APP_CONFIG.version} dimuat.`);

        // Supabase menyimpan sesi autentikasi secara persisten.
        // Pulihkan identitas pengguna sebelum menentukan halaman awal.
        authSession = await getSession();

        if (!authSession?.user) {
            showHome();
            return;
        }

        if (!navigator.onLine) {
            const restored = await restoreOfflineExam(authSession.user.id);
            if (restored) return;

            showHome();
            notify('Tidak ada koneksi internet dan tidak ditemukan sesi ujian lokal yang dapat dipulihkan.', 'warning');
            return;
        }

        const profile = await getMyProfile();

        if (!profile?.is_active) {
            await logout();
            showHome();
            notify('Akun tidak aktif. Silakan hubungi administrator.', 'error');
            return;
        }

        currentProfile = profile;

        if (profile.role === 'student') {
            // Data siswa lengkap (ID siswa, kelas, dan jurusan) dimuat
            // melalui endpoint peserta yang memvalidasi JWT di server.
            currentStudent = {
                id: profile.id,
                profile_id: profile.id,
                full_name: profile.full_name || profile.username || 'Peserta',
                username: profile.username || ''
            };
            await loadStudentDashboard();
            return;
        }

        if (['admin', 'teacher', 'proctor'].includes(profile.role)) {
            await loadStaffDashboard();
            return;
        }

        await logout();
        showHome();
        notify('Peran akun tidak dikenali. Silakan hubungi administrator.', 'error');
    } catch (error) {
        console.error('Application initialization error:', error);

        if (!navigator.onLine && authSession?.user?.id) {
            try {
                if (await restoreOfflineExam(authSession.user.id)) return;
            } catch (recoveryError) {
                console.error('Pemulihan ujian offline gagal:', recoveryError);
            }
        }

        showHome();
        notify(
            error.message || 'Sesi login tidak dapat dipulihkan. Silakan login kembali.',
            'error'
        );
    } finally {
        if (loadingScreen) loadingScreen.style.display = 'none';
    }
}

document.addEventListener('DOMContentLoaded', () => {
    void initializeApp();
});
