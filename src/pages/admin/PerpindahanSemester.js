export const renderPerpindahanSemester = (target, {
    academicPeriod = null,
    onSwitch,
    onBack,
    onDone
} = {}) => {
    const container = typeof target === 'string' ? document.querySelector(target) : target;
    if (!container) return;

    const activeLabel = academicPeriod
        ? `${academicPeriod.name} Semester ${academicPeriod.semester}`
        : 'Belum ada semester aktif';

    container.innerHTML = `
        <section class="welcome-section">
            <div class="welcome-card">
                <div class="welcome-text">
                    <span class="welcome-label">ADMINISTRATOR</span>
                    <h2>Perpindahan Semester</h2>
                    <p>Atur periode akademik aktif untuk memulai rekap ujian semester berikutnya.</p>
                </div>
                <div class="cbt-period-current" style="padding:16px;border:1px solid var(--border-color,#dbe2ea);border-radius:12px;margin:16px 0">
                    <small>SEMESTER AKTIF SAAT INI</small>
                    <h3>${escapeHTML(activeLabel)}</h3>
                </div>
                <div class="cbt-period-warning" style="padding:14px;border-radius:10px;background:#fff7ed;color:#9a3412;margin-bottom:18px">
                    <strong>Penting sebelum melanjutkan</strong>
                    <ul>
                        <li>Perpindahan hanya mengubah semester aktif; data ujian, jawaban, nilai, dan pelanggaran lama tetap tersimpan.</li>
                        <li>Rekap dashboard dan daftar ujian peserta akan mengikuti semester aktif yang baru.</li>
                        <li>Perpindahan ditolak jika masih ada sesi ujian yang berlangsung.</li>
                        <li>Periode lama yang sudah memiliki ujian tidak dapat diaktifkan ulang melalui menu ini.</li>
                    </ul>
                </div>
                <form id="cbt-period-form">
                    <div class="cbt-exam-grid">
                        <label class="cbt-exam-field">Tahun Pelajaran
                            <input name="name" required minlength="4" maxlength="20" placeholder="2027/2028">
                        </label>
                        <label class="cbt-exam-field">Semester
                            <select name="semester" required>
                                <option value="Ganjil">Ganjil</option>
                                <option value="Genap">Genap</option>
                            </select>
                        </label>
                        <label class="cbt-exam-field">Tanggal Mulai (opsional)
                            <input type="date" name="starts_on">
                        </label>
                        <label class="cbt-exam-field">Tanggal Selesai (opsional)
                            <input type="date" name="ends_on">
                        </label>
                    </div>
                    <div id="cbt-period-message" aria-live="polite" style="margin:14px 0"></div>
                    <div class="login-options">
                        <button type="button" id="cbt-period-back" class="btn btn-secondary">Kembali</button>
                        <button type="submit" id="cbt-period-submit" class="btn btn-primary">Pindah Semester</button>
                    </div>
                </form>
            </div>
        </section>
    `;

    container.querySelector('#cbt-period-back')?.addEventListener('click', () => onBack?.());
    container.querySelector('#cbt-period-form')?.addEventListener('submit', async event => {
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form);
        const name = String(data.get('name') || '').trim();
        const semester = String(data.get('semester') || '');
        const startsOn = String(data.get('starts_on') || '') || null;
        const endsOn = String(data.get('ends_on') || '') || null;
        const message = container.querySelector('#cbt-period-message');
        const button = container.querySelector('#cbt-period-submit');

        if (!/^\d{4}\/\d{4}$/.test(name)) {
            message.textContent = 'Format tahun pelajaran harus seperti 2027/2028.';
            return;
        }
        if (startsOn && endsOn && endsOn < startsOn) {
            message.textContent = 'Tanggal selesai tidak boleh mendahului tanggal mulai.';
            return;
        }
        const confirmed = window.confirm(
            `Anda akan mengaktifkan ${name} Semester ${semester}. Seluruh rekap semester aktif akan beralih ke periode baru. Data periode lama tetap disimpan sebagai arsip. Lanjutkan?`
        );
        if (!confirmed) return;

        button.disabled = true;
        button.textContent = 'Memproses...';
        message.textContent = 'Memeriksa sesi ujian dan menyimpan perpindahan semester...';
        try {
            const result = await onSwitch?.({ name, semester, startsOn, endsOn });
            if (!result?.success) throw new Error(result?.message || 'Perpindahan semester gagal.');
            message.textContent = result.message || 'Semester aktif berhasil diperbarui.';
            form.reset();
            await onDone?.();
        } catch (error) {
            message.textContent = error.message || 'Perpindahan semester gagal.';
        } finally {
            button.disabled = false;
            button.textContent = 'Pindah Semester';
        }
    });
};

const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
})[char]);
