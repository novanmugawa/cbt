
/**
 * FOOTER COMPONENT
 * CBT ASTS - SMK Muhammadiyah 3 Wates
 */

import { APP_CONFIG } from '../config/app-config.js';

/**
 * Membuat footer aplikasi.
 *
 * @param {Object} options
 * @returns {HTMLElement}
 */
export function createFooter(options = {}) {
    const {
        showAcademicInfo = true,
        showVersion = true,
        className = ''
    } = options;

    const footer = document.createElement('footer');

    footer.className = [
        'cbt-footer',
        className
    ].filter(Boolean).join(' ');

    const container = document.createElement('div');
    container.className = 'cbt-footer-container';

    // Identitas sekolah
    const schoolSection = document.createElement('div');
    schoolSection.className = 'cbt-footer-school';

    const schoolName = document.createElement('strong');
    schoolName.className = 'cbt-footer-school-name';
    schoolName.textContent = APP_CONFIG.school;

    const applicationName = document.createElement('span');
    applicationName.className = 'cbt-footer-app-name';
    applicationName.textContent = `${APP_CONFIG.name} - Sistem Asesmen Online`;

    schoolSection.append(
        schoolName,
        applicationName
    );

    container.appendChild(schoolSection);

    // Informasi akademik
    if (showAcademicInfo) {
        const academicSection = document.createElement('div');

        academicSection.className = 'cbt-footer-academic';

        const academicYear = document.createElement('span');
        academicYear.textContent =
            `Tahun Pelajaran ${APP_CONFIG.academicYear}`;

        const semester = document.createElement('span');
        semester.textContent =
            `Semester ${APP_CONFIG.semester}`;

        academicSection.append(
            academicYear,
            semester
        );

        container.appendChild(academicSection);
    }

    // Informasi hak cipta
    const copyrightSection = document.createElement('div');

    copyrightSection.className = 'cbt-footer-copyright';

    const copyright = document.createElement('span');

    copyright.textContent =
        `© ${new Date().getFullYear()} ${APP_CONFIG.school}. Hak cipta dilindungi.`;

    copyrightSection.appendChild(copyright);

    // Versi aplikasi
    if (showVersion) {
        const version = document.createElement('span');

        version.className = 'cbt-footer-version';
        version.textContent = `Versi ${APP_CONFIG.version}`;

        copyrightSection.appendChild(version);
    }

    container.appendChild(copyrightSection);

    footer.appendChild(container);

    return footer;
}

/**
 * Memasang footer pada elemen tertentu.
 *
 * @param {string|HTMLElement} target
 * @param {Object} options
 * @returns {HTMLElement|null}
 */
export function renderFooter(target, options = {}) {
    const container = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (!container) {
        console.error('Footer target tidak ditemukan.');
        return null;
    }

    const footer = createFooter(options);

    container.appendChild(footer);

    return footer;
}

/**
 * Memperbarui footer yang sudah ada.
 *
 * @param {HTMLElement} footer
 * @param {Object} options
 */
export function updateFooter(footer, options = {}) {
    if (!(footer instanceof HTMLElement)) {
        return null;
    }

    const newFooter = createFooter(options);

    footer.replaceWith(newFooter);

    return newFooter;
}

/**
 * Menghapus footer.
 *
 * @param {HTMLElement|string} target
 */
export function removeFooter(target) {
    const footer = typeof target === 'string'
        ? document.querySelector(target)
        : target;

    if (footer instanceof HTMLElement) {
        footer.remove();
    }
}
