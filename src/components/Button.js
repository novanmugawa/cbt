
/**
 * BUTTON COMPONENT
 * Sistem CBT ASTS
 * SMK Muhammadiyah 3 Wates
 *
 * Fitur:
 * - Berbagai variasi tombol
 * - Ukuran tombol
 * - Ikon kiri dan kanan
 * - Loading state
 * - Disabled state
 * - Mendukung callback async
 * - Aksesibilitas
 */

const BUTTON_VARIANTS = [
    'primary',
    'secondary',
    'success',
    'danger',
    'warning',
    'outline',
    'ghost'
];

const BUTTON_SIZES = [
    'small',
    'medium',
    'large'
];

/**
 * Membuat elemen ikon.
 * Ikon dapat berupa DOM Node.
 */
function createIcon(icon) {
    if (!icon) return null;

    if (icon instanceof Node) {
        return icon.cloneNode(true);
    }

    const span = document.createElement('span');
    span.className = 'btn-icon';
    span.textContent = String(icon);
    span.setAttribute('aria-hidden', 'true');

    return span;
}

/**
 * Membuat spinner loading sederhana.
 */
function createButtonSpinner() {
    const spinner = document.createElement('span');

    spinner.className = 'btn-spinner';
    spinner.setAttribute('aria-hidden', 'true');

    return spinner;
}

/**
 * Mengatur status loading tombol.
 */
export function setButtonLoading(button, loading = true) {
    if (!(button instanceof HTMLButtonElement)) {
        return;
    }

    if (loading) {
        if (button.dataset.loading === 'true') {
            return;
        }

        button.dataset.loading = 'true';
        button.dataset.previousDisabled = String(button.disabled);
        button.disabled = true;

        const spinner = createButtonSpinner();

        button.prepend(spinner);
        button.classList.add('is-loading');

        button.setAttribute('aria-busy', 'true');
    } else {
        if (button.dataset.loading !== 'true') {
            return;
        }

        button.querySelector('.btn-spinner')?.remove();

        button.classList.remove('is-loading');
        button.removeAttribute('aria-busy');

        button.disabled =
            button.dataset.previousDisabled === 'true';

        delete button.dataset.loading;
        delete button.dataset.previousDisabled;
    }
}

/**
 * Membuat tombol CBT ASTS.
 *
 * @param {Object} options
 * @returns {HTMLButtonElement}
 */
export function createButton(options = {}) {
    const {
        text = 'Tombol',
        variant = 'primary',
        size = 'medium',
        type = 'button',
        icon = null,
        rightIcon = null,
        disabled = false,
        loading = false,
        fullWidth = false,
        className = '',
        title = '',
        ariaLabel = '',
        onClick = null
    } = options;

    const button = document.createElement('button');

    button.type = ['button', 'submit', 'reset'].includes(type)
        ? type
        : 'button';

    const safeVariant = BUTTON_VARIANTS.includes(variant)
        ? variant
        : 'primary';

    const safeSize = BUTTON_SIZES.includes(size)
        ? size
        : 'medium';

    button.className = [
        'cbt-btn',
        `cbt-btn-${safeVariant}`,
        `cbt-btn-${safeSize}`,
        fullWidth ? 'cbt-btn-full' : '',
        className
    ].filter(Boolean).join(' ');

    if (title) {
        button.title = title;
    }

    if (ariaLabel) {
        button.setAttribute('aria-label', ariaLabel);
    }

    if (disabled) {
        button.disabled = true;
    }

    // Ikon sebelah kiri
    const leftIcon = createIcon(icon);

    if (leftIcon) {
        button.appendChild(leftIcon);
    }

    // Teks tombol
    const label = document.createElement('span');

    label.className = 'btn-label';
    label.textContent = text;

    button.appendChild(label);

    // Ikon sebelah kanan
    const endIcon = createIcon(rightIcon);

    if (endIcon) {
        button.appendChild(endIcon);
    }

    // Event klik
    if (typeof onClick === 'function') {
        button.addEventListener('click', async (event) => {
            if (button.disabled) return;

            try {
                const result = onClick(event, button);

                if (result && typeof result.then === 'function') {
                    setButtonLoading(button, true);

                    try {
                        await result;
                    } finally {
                        setButtonLoading(button, false);
                    }
                }
            } catch (error) {
                console.error('Button action error:', error);
            }
        });
    }

    if (loading) {
        setButtonLoading(button, true);
    }

    return button;
}

/**
 * Membuat tombol utama.
 */
export function createPrimaryButton(text, onClick, options = {}) {
    return createButton({
        ...options,
        text,
        onClick,
        variant: 'primary'
    });
}

/**
 * Membuat tombol sekunder.
 */
export function createSecondaryButton(text, onClick, options = {}) {
    return createButton({
        ...options,
        text,
        onClick,
        variant: 'secondary'
    });
}

/**
 * Membuat tombol sukses.
 */
export function createSuccessButton(text, onClick, options = {}) {
    return createButton({
        ...options,
        text,
        onClick,
        variant: 'success'
    });
}

/**
 * Membuat tombol hapus.
 */
export function createDangerButton(text, onClick, options = {}) {
    return createButton({
        ...options,
        text,
        onClick,
        variant: 'danger'
    });
}

/**
 * Membuat tombol outline.
 */
export function createOutlineButton(text, onClick, options = {}) {
    return createButton({
        ...options,
        text,
        onClick,
        variant: 'outline'
    });
}

/**
 * Mengaktifkan atau menonaktifkan tombol.
 */
export function setButtonDisabled(button, disabled = true) {
    if (!(button instanceof HTMLButtonElement)) {
        return;
    }

    button.disabled = disabled;

    button.setAttribute(
        'aria-disabled',
        String(disabled)
    );
}

/**
 * Mengubah teks tombol.
 */
export function setButtonText(button, text) {
    if (!(button instanceof HTMLButtonElement)) {
        return;
    }

    const label = button.querySelector('.btn-label');

    if (label) {
        label.textContent = text;
    }
}

/**
 * Menghapus tombol dari DOM.
 */
export function removeButton(button) {
    if (button instanceof HTMLButtonElement) {
        button.remove();
    }
}
