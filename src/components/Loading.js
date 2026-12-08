
/**
 * Loading Component - CBT ASTS
 * SMK Muhammadiyah 3 Wates
 *
 * Komponen loading untuk berbagai proses aplikasi.
 */

/**
 * Membuat elemen HTML.
 */
function createElement(tag, className = '', text = '') {
    const element = document.createElement(tag);

    if (className) {
        element.className = className;
    }

    if (text) {
        element.textContent = text;
    }

    return element;
}

/**
 * Membuat spinner loading.
 */
export function createSpinner(size = 'medium') {
    const spinner = createElement(
        'span',
        `cbt-spinner cbt-spinner-${size}`
    );

    spinner.setAttribute('role', 'status');
    spinner.setAttribute('aria-label', 'Memuat');

    return spinner;
}

/**
 * Membuat loading kecil.
 *
 * Contoh:
 * const loading = createInlineLoading('Memuat data...');
 * container.appendChild(loading);
 */
export function createInlineLoading(
    message = 'Memuat...',
    size = 'small'
) {
    const wrapper = createElement(
        'div',
        'cbt-inline-loading'
    );

    wrapper.appendChild(createSpinner(size));

    const text = createElement(
        'span',
        'cbt-loading-text',
        message
    );

    wrapper.appendChild(text);

    return wrapper;
}

/**
 * Membuat loading layar penuh.
 *
 * Contoh:
 * showLoading('Menyiapkan ujian...');
 * hideLoading();
 */
export function showLoading(
    message = 'Mohon tunggu...',
    options = {}
) {
    const {
        subtitle = 'Sistem sedang memproses permintaan Anda.',
        target = document.body,
        dismissible = false
    } = options;

    hideLoading();

    const overlay = createElement(
        'div',
        'cbt-loading-overlay'
    );

    overlay.id = 'cbt-loading-overlay';

    overlay.setAttribute('role', 'status');
    overlay.setAttribute('aria-live', 'polite');

    const card = createElement(
        'div',
        'cbt-loading-card'
    );

    const logo = createElement(
        'div',
        'cbt-loading-logo',
        'CBT'
    );

    const spinner = createSpinner('large');

    const title = createElement(
        'h3',
        'cbt-loading-title',
        message
    );

    title.id = 'cbt-loading-message';

    const description = createElement(
        'p',
        'cbt-loading-subtitle',
        subtitle
    );

    description.id = 'cbt-loading-subtitle';

    card.appendChild(logo);
    card.appendChild(spinner);
    card.appendChild(title);
    card.appendChild(description);

    if (dismissible) {
        const closeButton = createElement(
            'button',
            'cbt-loading-close',
            'Tutup'
        );

        closeButton.type = 'button';
        closeButton.addEventListener(
            'click',
            hideLoading
        );

        card.appendChild(closeButton);
    }

    overlay.appendChild(card);

    target.appendChild(overlay);

    document.body.classList.add('cbt-loading-active');

    return overlay;
}

/**
 * Mengubah pesan loading yang sedang tampil.
 */
export function updateLoading(
    message,
    subtitle = null
) {
    const titleElement = document.getElementById(
        'cbt-loading-message'
    );

    const subtitleElement = document.getElementById(
        'cbt-loading-subtitle'
    );

    if (titleElement && message) {
        titleElement.textContent = message;
    }

    if (subtitleElement && subtitle) {
        subtitleElement.textContent = subtitle;
    }
}

/**
 * Menghilangkan loading layar penuh.
 */
export function hideLoading() {
    const overlay = document.getElementById(
        'cbt-loading-overlay'
    );

    if (overlay) {
        overlay.remove();
    }

    document.body.classList.remove(
        'cbt-loading-active'
    );
}

/**
 * Menampilkan loading pada tombol.
 *
 * Contoh:
 * const restore = setButtonLoading(button, 'Memproses...');
 * ...
 * restore();
 */
export function setButtonLoading(
    button,
    message = 'Memproses...'
) {
    if (!button) {
        throw new Error('Tombol tidak ditemukan.');
    }

    const originalHTML = button.innerHTML;
    const originalDisabled = button.disabled;

    button.disabled = true;
    button.classList.add('is-loading');

    button.innerHTML = '';

    button.appendChild(
        createSpinner('small')
    );

    const text = createElement(
        'span',
        'cbt-button-loading-text',
        message
    );

    button.appendChild(text);

    return function restoreButton() {
        button.innerHTML = originalHTML;
        button.disabled = originalDisabled;
        button.classList.remove('is-loading');
    };
}

/**
 * Menampilkan loading di dalam container.
 */
export function showContainerLoading(
    container,
    message = 'Memuat data...'
) {
    if (!container) {
        throw new Error('Container tidak ditemukan.');
    }

    container.innerHTML = '';

    const loading = createInlineLoading(
        message,
        'medium'
    );

    loading.classList.add(
        'cbt-container-loading'
    );

    container.appendChild(loading);

    return loading;
}

/**
 * Menampilkan skeleton loading.
 *
 * Digunakan untuk placeholder dashboard.
 */
export function createSkeleton(
    type = 'card',
    count = 1
) {
    const wrapper = createElement(
        'div',
        `cbt-skeleton-wrapper cbt-skeleton-${type}`
    );

    const safeCount = Math.max(
        1,
        Math.min(Number(count) || 1, 20)
    );

    for (let i = 0; i < safeCount; i++) {
        const skeleton = createElement(
            'div',
            'cbt-skeleton-item'
        );

        if (type === 'text') {
            skeleton.classList.add(
                'cbt-skeleton-text'
            );
        }

        if (type === 'avatar') {
            skeleton.classList.add(
                'cbt-skeleton-avatar'
            );
        }

        wrapper.appendChild(skeleton);
    }

    return wrapper;
}

/**
 * Memeriksa apakah loading layar penuh aktif.
 */
export function isLoadingVisible() {
    return Boolean(
        document.getElementById(
            'cbt-loading-overlay'
        )
    );
}
