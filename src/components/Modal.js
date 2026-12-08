
/**
 * Modal Component - CBT ASTS
 * SMK Muhammadiyah 3 Wates
 *
 * Komponen modal reusable untuk seluruh aplikasi.
 */

let activeModal = null;
let previousFocusedElement = null;

/**
 * Membuat elemen HTML dengan aman.
 */
function createElement(tag, className = '', text = '') {
    const element = document.createElement(tag);

    if (className) {
        element.className = className;
    }

    if (text !== undefined && text !== null) {
        element.textContent = String(text);
    }

    return element;
}

/**
 * Menutup modal aktif.
 */
export function closeModal() {
    if (!activeModal) return;

    const modal = activeModal;

    activeModal = null;

    modal.removeEventListener(
        'click',
        modal._outsideClickHandler
    );

    modal.removeEventListener(
        'keydown',
        modal._keyHandler
    );

    modal.classList.remove('is-visible');
    modal.classList.add('is-closing');

    document.body.classList.remove('cbt-modal-open');

    window.setTimeout(() => {
        modal.remove();

        if (
            previousFocusedElement &&
            previousFocusedElement.isConnected
        ) {
            previousFocusedElement.focus();
        }

        previousFocusedElement = null;
    }, 200);
}

/**
 * Membuat modal utama.
 *
 * Options:
 * title
 * message
 * content
 * type
 * confirmText
 * cancelText
 * onConfirm
 * onCancel
 * showCancel
 * closeOnOutside
 * closeOnEscape
 */
export function showModal(options = {}) {
    // Tutup modal sebelumnya.
    if (activeModal) {
        closeModal();
    }

    const {
        title = 'Informasi',
        message = '',
        content = null,
        type = 'info',
        confirmText = 'OK',
        cancelText = 'Batal',
        showCancel = false,
        closeOnOutside = false,
        closeOnEscape = true,
        onConfirm = null,
        onCancel = null,
        width = '480px'
    } = options;

    previousFocusedElement = document.activeElement;

    const overlay = createElement(
        'div',
        'cbt-modal-overlay'
    );

    overlay.setAttribute(
        'role',
        'presentation'
    );

    const dialog = createElement(
        'div',
        `cbt-modal cbt-modal-${type}`
    );

    dialog.style.maxWidth = width;

    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'cbt-modal-title');

    const header = createElement(
        'div',
        'cbt-modal-header'
    );

    const titleElement = createElement(
        'h3',
        'cbt-modal-title',
        title
    );

    titleElement.id = 'cbt-modal-title';

    const closeButton = createElement(
        'button',
        'cbt-modal-close',
        '×'
    );

    closeButton.type = 'button';
    closeButton.setAttribute(
        'aria-label',
        'Tutup modal'
    );

    closeButton.addEventListener(
        'click',
        () => {
            if (onCancel) onCancel();
            closeModal();
        }
    );

    header.appendChild(titleElement);
    header.appendChild(closeButton);

    const body = createElement(
        'div',
        'cbt-modal-body'
    );

    if (message) {
        const messageElement = createElement(
            'p',
            'cbt-modal-message',
            message
        );

        body.appendChild(messageElement);
    }

    // content dapat berupa elemen HTML buatan,
    // bukan string HTML mentah.
    if (content instanceof Node) {
        body.appendChild(content);
    }

    const footer = createElement(
        'div',
        'cbt-modal-footer'
    );

    if (showCancel) {
        const cancelButton = createElement(
            'button',
            'cbt-modal-button cbt-modal-button-secondary',
            cancelText
        );

        cancelButton.type = 'button';

        cancelButton.addEventListener('click', () => {
            if (onCancel) onCancel();
            closeModal();
        });

        footer.appendChild(cancelButton);
    }

    const confirmButton = createElement(
        'button',
        'cbt-modal-button cbt-modal-button-primary',
        confirmText
    );

    confirmButton.type = 'button';

    confirmButton.addEventListener('click', async () => {
        confirmButton.disabled = true;

        try {
            if (onConfirm) {
                await onConfirm();
            }

            closeModal();
        } catch (error) {
            console.error('Modal action error:', error);

            confirmButton.disabled = false;
        }
    });

    footer.appendChild(confirmButton);

    dialog.appendChild(header);
    dialog.appendChild(body);
    dialog.appendChild(footer);

    overlay.appendChild(dialog);

    overlay._outsideClickHandler = event => {
        if (
            closeOnOutside &&
            event.target === overlay
        ) {
            if (onCancel) onCancel();
            closeModal();
        }
    };

    overlay._keyHandler = event => {
        if (event.key === 'Escape' && closeOnEscape) {
            if (onCancel) onCancel();
            closeModal();
        }

        if (event.key === 'Tab') {
            trapFocus(event, dialog);
        }
    };

    overlay.addEventListener(
        'click',
        overlay._outsideClickHandler
    );

    overlay.addEventListener(
        'keydown',
        overlay._keyHandler
    );

    document.body.appendChild(overlay);

    activeModal = overlay;

    document.body.classList.add('cbt-modal-open');

    requestAnimationFrame(() => {
        overlay.classList.add('is-visible');
        confirmButton.focus();
    });

    return {
        element: overlay,
        close: closeModal
    };
}

/**
 * Membatasi fokus keyboard di dalam modal.
 */
function trapFocus(event, dialog) {
    const focusable = dialog.querySelectorAll(
        'button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])'
    );

    const items = [...focusable];

    if (items.length === 0) {
        event.preventDefault();
        return;
    }

    const first = items[0];
    const last = items[items.length - 1];

    if (
        event.shiftKey &&
        document.activeElement === first
    ) {
        event.preventDefault();
        last.focus();
    } else if (
        !event.shiftKey &&
        document.activeElement === last
    ) {
        event.preventDefault();
        first.focus();
    }
}

/**
 * Modal informasi.
 */
export function showInfoModal(title, message, options = {}) {
    return showModal({
        ...options,
        title,
        message,
        type: 'info',
        confirmText: options.confirmText || 'Mengerti'
    });
}

/**
 * Modal peringatan.
 */
export function showWarningModal(title, message, options = {}) {
    return showModal({
        ...options,
        title,
        message,
        type: 'warning',
        confirmText: options.confirmText || 'Mengerti'
    });
}

/**
 * Modal kesalahan.
 */
export function showErrorModal(title, message, options = {}) {
    return showModal({
        ...options,
        title,
        message,
        type: 'error',
        confirmText: options.confirmText || 'Tutup'
    });
}

/**
 * Modal konfirmasi.
 */
export function showConfirmModal({
    title = 'Konfirmasi',
    message = 'Apakah Anda yakin?',
    confirmText = 'Ya',
    cancelText = 'Batal',
    type = 'warning'
} = {}) {
    return new Promise(resolve => {
        let resolved = false;

        const finish = value => {
            if (resolved) return;

            resolved = true;
            resolve(value);
        };

        showModal({
            title,
            message,
            confirmText,
            cancelText,
            type,
            showCancel: true,
            closeOnOutside: false,
            closeOnEscape: true,
            onConfirm: () => finish(true),
            onCancel: () => finish(false)
        });
    });
}

/**
 * Modal konfirmasi mulai ujian.
 */
export function confirmStartExam(examName) {
    return showConfirmModal({
        title: 'Mulai Ujian?',
        message:
            `Anda akan memulai ujian ${examName}. ` +
            'Pastikan Anda sudah siap. Waktu ujian akan mulai berjalan setelah sesi berhasil dimulai.',
        confirmText: 'Ya, Mulai Ujian',
        cancelText: 'Periksa Kembali',
        type: 'info'
    });
}

/**
 * Modal konfirmasi mengakhiri ujian.
 */
export function confirmSubmitExam() {
    return showConfirmModal({
        title: 'Kumpulkan Jawaban?',
        message:
            'Apakah Anda yakin ingin mengakhiri ujian? ' +
            'Pastikan seluruh jawaban sudah diperiksa. ' +
            'Jawaban yang sudah dikumpulkan tidak dapat diubah.',
        confirmText: 'Ya, Kumpulkan',
        cancelText: 'Kembali ke Ujian',
        type: 'warning'
    });
}

/**
 * Memeriksa apakah modal sedang terbuka.
 */
export function isModalOpen() {
    return Boolean(activeModal);
}
