
/**
 * CONFIRM DIALOG COMPONENT
 * CBT ASTS
 * SMK Muhammadiyah 3 Wates
 *
 * Dialog konfirmasi untuk tindakan penting.
 */

let activeDialog = null;

/**
 * Membuat elemen teks dengan aman.
 */
function createTextElement(tag, className, text) {
    const element = document.createElement(tag);

    element.className = className;
    element.textContent = text;

    return element;
}

/**
 * Menutup dialog aktif.
 */
export function closeConfirmDialog(result = false) {
    if (!activeDialog) return;

    const dialog = activeDialog;
    activeDialog = null;

    document.removeEventListener(
        'keydown',
        dialog.keyHandler
    );

    dialog.overlay.remove();

    if (dialog.previousFocus?.isConnected) {
        dialog.previousFocus.focus();
    }

    dialog.resolve(result);
}

/**
 * Menampilkan dialog konfirmasi.
 *
 * @param {Object} options
 * @returns {Promise<boolean>}
 */
export function showConfirmDialog(options = {}) {
    const {
        title = 'Konfirmasi',
        message = 'Apakah Anda yakin ingin melanjutkan?',
        confirmText = 'Ya, Lanjutkan',
        cancelText = 'Batal',
        type = 'default',
        icon = '❔',
        closeOnBackdrop = true,
        closeOnEscape = true,
        onConfirm = null,
        onCancel = null
    } = options;

    // Tutup dialog sebelumnya jika masih terbuka.
    if (activeDialog) {
        closeConfirmDialog(false);
    }

    const previousFocus = document.activeElement;

    return new Promise((resolve) => {
        // Overlay
        const overlay = document.createElement('div');

        overlay.className = 'cbt-confirm-overlay';

        // Dialog
        const dialog = document.createElement('div');

        dialog.className = `cbt-confirm-dialog cbt-confirm-${type}`;
        dialog.setAttribute('role', 'alertdialog');
        dialog.setAttribute('aria-modal', 'true');
        dialog.setAttribute('aria-labelledby', 'cbt-confirm-title');
        dialog.setAttribute('aria-describedby', 'cbt-confirm-message');

        // Header
        const header = document.createElement('div');
        header.className = 'cbt-confirm-header';

        const iconElement = createTextElement(
            'div',
            'cbt-confirm-icon',
            icon
        );

        iconElement.setAttribute('aria-hidden', 'true');

        const titleElement = createTextElement(
            'h2',
            'cbt-confirm-title',
            title
        );

        titleElement.id = 'cbt-confirm-title';

        header.append(
            iconElement,
            titleElement
        );

        // Isi pesan
        const body = document.createElement('div');

        body.className = 'cbt-confirm-body';

        const messageElement = createTextElement(
            'p',
            'cbt-confirm-message',
            message
        );

        messageElement.id = 'cbt-confirm-message';

        body.appendChild(messageElement);

        // Tombol
        const footer = document.createElement('div');

        footer.className = 'cbt-confirm-footer';

        const cancelButton = document.createElement('button');

        cancelButton.type = 'button';
        cancelButton.className = 'cbt-confirm-btn cbt-confirm-cancel';
        cancelButton.textContent = cancelText;

        const confirmButton = document.createElement('button');

        confirmButton.type = 'button';
        confirmButton.className = 'cbt-confirm-btn cbt-confirm-accept';
        confirmButton.textContent = confirmText;

        footer.append(
            cancelButton,
            confirmButton
        );

        dialog.append(
            header,
            body,
            footer
        );

        overlay.appendChild(dialog);

        // Simpan referensi dialog aktif.
        const dialogState = {
            overlay,
            previousFocus,
            resolve,
            keyHandler: null
        };

        activeDialog = dialogState;

        /**
         * Membatalkan dialog.
         */
        const cancel = () => {
            if (typeof onCancel === 'function') {
                try {
                    onCancel();
                } catch (error) {
                    console.error('Confirm cancel error:', error);
                }
            }

            closeConfirmDialog(false);
        };

        /**
         * Menjalankan konfirmasi.
         */
        const confirm = async () => {
            if (confirmButton.disabled) return;

            confirmButton.disabled = true;
            cancelButton.disabled = true;

            confirmButton.textContent = 'Memproses...';

            try {
                if (typeof onConfirm === 'function') {
                    await onConfirm();
                }

                closeConfirmDialog(true);
            } catch (error) {
                console.error('Confirm action error:', error);

                confirmButton.disabled = false;
                cancelButton.disabled = false;
                confirmButton.textContent = confirmText;

                const errorElement = createTextElement(
                    'p',
                    'cbt-confirm-error',
                    error?.message || 'Terjadi kesalahan. Silakan coba kembali.'
                );

                const oldError = body.querySelector('.cbt-confirm-error');

                oldError?.remove();
                body.appendChild(errorElement);
            }
        };

        cancelButton.addEventListener('click', cancel);
        confirmButton.addEventListener('click', confirm);

        // Klik area luar dialog.
        overlay.addEventListener('click', (event) => {
            if (
                closeOnBackdrop &&
                event.target === overlay
            ) {
                cancel();
            }
        });

        // Keyboard Escape dan navigasi fokus.
        dialogState.keyHandler = (event) => {
            if (!activeDialog || activeDialog !== dialogState) {
                return;
            }

            if (event.key === 'Escape' && closeOnEscape) {
                event.preventDefault();
                cancel();
                return;
            }

            if (event.key === 'Tab') {
                event.preventDefault();

                if (event.shiftKey) {
                    cancelButton.focus();
                } else {
                    confirmButton.focus();
                }
            }
        };

        document.addEventListener(
            'keydown',
            dialogState.keyHandler
        );

        document.body.appendChild(overlay);

        // Fokus awal pada tombol batal.
        cancelButton.focus();
    });
}

/**
 * Konfirmasi penghapusan data.
 */
export function confirmDelete(message = 'Data yang dihapus tidak dapat dikembalikan.') {
    return showConfirmDialog({
        title: 'Hapus Data?',
        message,
        confirmText: 'Ya, Hapus',
        cancelText: 'Batal',
        type: 'danger',
        icon: '🗑️'
    });
}

/**
 * Konfirmasi mengakhiri ujian.
 */
export function confirmFinishExam(message = 'Pastikan seluruh jawaban sudah diperiksa sebelum mengakhiri ujian.') {
    return showConfirmDialog({
        title: 'Akhiri Ujian?',
        message,
        confirmText: 'Ya, Akhiri Ujian',
        cancelText: 'Kembali ke Ujian',
        type: 'warning',
        icon: '⚠️'
    });
}

/**
 * Konfirmasi mengirim jawaban.
 */
export function confirmSubmitAnswers(message = 'Jawaban akan dikirim untuk diproses. Pastikan semua jawaban sudah benar.') {
    return showConfirmDialog({
        title: 'Kirim Jawaban?',
        message,
        confirmText: 'Ya, Kirim Jawaban',
        cancelText: 'Periksa Kembali',
        type: 'success',
        icon: '📨'
    });
}

/**
 * Konfirmasi keluar akun.
 */
export function confirmLogout() {
    return showConfirmDialog({
        title: 'Keluar dari Akun?',
        message: 'Apakah Anda yakin ingin keluar dari aplikasi CBT ASTS?',
        confirmText: 'Ya, Keluar',
        cancelText: 'Batal',
        type: 'default',
        icon: '🚪'
    });
}

/**
 * Memeriksa apakah dialog sedang terbuka.
 */
export function isConfirmDialogOpen() {
    return activeDialog !== null;
}
