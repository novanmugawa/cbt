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

import { renderLoginSiswa } from './pages/auth/LoginSiswa.js';
import { renderLoginPetugas } from './pages/auth/LoginPetugas.js';
import { renderKonfirmasiUjian } from './pages/auth/KonfirmasiUjian.js';
import { renderPetunjukUjian } from './pages/student/PetunjukUjian.js';
import { renderDashboardSiswa } from './pages/student/DashboardSiswa.js';
import { renderHalamanUjian } from './pages/student/HalamanUjian.js';
import { renderHasilUjian } from './pages/student/HasilUjian.js';

const app = document.getElementById('app');
const loadingScreen = document.getElementById('app-loading');
const pageContainer = document.getElementById('page-container');
const notificationContainer = document.getElementById('notification-container');

let currentStudent = null;
let currentProfile = null;
let currentExams = [];
let currentResults = [];
let activeExam = null;
let activeSession = null;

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

function showHome() {
    currentStudent = null;
    currentProfile = null;

    pageContainer.innerHTML = `
        <section class="welcome-section">
            <div class="welcome-card">
                <div class="welcome-icon"><span>CBT</span></div>
                <div class="welcome-text">
                    <span class="welcome-label">SISTEM ASESMEN DIGITAL</span>
                    <h2>Selamat Datang di <strong>CBT ASTS</strong></h2>
                    <p>Sistem Asesmen Sumatif Tengah Semester SMK Muhammadiyah 3 Wates.</p>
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
                    <span>© 2026 CBT ASTS</span>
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
        onBack: showHome,
        onSuccess: handleStudentLogin
    });
}

function showStaffLogin() {
    renderLoginPetugas(pageContainer, {
        onBack: showHome,
        onSuccess: handleStaffLogin
    });
}

async function handleStudentLogin(result) {
    if (!result?.profile || !result?.student?.id) {
        throw new Error('Data peserta belum lengkap. Pastikan akun peserta terhubung dengan data siswa.');
    }

    currentProfile = result.profile;
    currentStudent = {
        ...result.student,
        id: result.student.id,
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

async function startSelectedExam({ exam }) {
    let token = '';

    if (exam.require_token || exam.token_required || exam.token_hash) {
        token = window.prompt('Masukkan token ujian dari pengawas:') || '';
        if (!token.trim()) throw new Error('Token ujian wajib diisi.');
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
    if (!profile?.role) throw new Error('Profil petugas tidak valid.');

    currentProfile = profile;

    const roleNames = {
        admin: 'Administrator',
        teacher: 'Guru',
        proctor: 'Proktor'
    };

    pageContainer.innerHTML = `
        <section class="welcome-section">
            <div class="welcome-card">
                <div class="welcome-icon"><span>CBT</span></div>
                <div class="welcome-text">
                    <span class="welcome-label">AREA PETUGAS</span>
                    <h2>Login berhasil</h2>
                    <p>Selamat datang, <strong>${escapeHTML(profile.full_name || profile.username || 'Petugas')}</strong>.</p>
                    <p>Peran akun: <strong>${escapeHTML(roleNames[profile.role] || profile.role)}</strong></p>
                </div>
                <div class="welcome-divider"></div>
                <p>Login petugas sudah terhubung. Dashboard dan modul kerja berdasarkan peran akan diintegrasikan pada tahap berikutnya.</p>
                <button type="button" id="btn-staff-logout" class="btn btn-secondary">Keluar</button>
            </div>
        </section>
    `;

    document.getElementById('btn-staff-logout')
        ?.addEventListener('click', handleLogout);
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

function initializeApp() {
    try {
        if (!app || !pageContainer) {
            throw new Error('Elemen utama aplikasi tidak ditemukan.');
        }

        console.info(`${APP_CONFIG.name} v${APP_CONFIG.version} dimuat.`);
        showHome();
    } catch (error) {
        console.error('Application initialization error:', error);
        notify(error.message || 'Aplikasi gagal dimuat.', 'error');
    } finally {
        if (loadingScreen) loadingScreen.style.display = 'none';
    }
}

document.addEventListener('DOMContentLoaded', initializeApp);
