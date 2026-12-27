export const APP_CONFIG = {
    // Ubah assessmentName di sini jika nama asesmen berubah (misalnya ASTS menjadi ASAS).
    productName: 'CBT',
    assessmentName: 'ASTS',
    get name() {
        return `${this.productName} ${this.assessmentName}`;
    },
    version: '1.0.0',
    school: 'SMK Muhammadiyah 3 Wates',
    academicYear: '2026/2027',
    semester: 'Genap',
    environment: import.meta.env.VITE_APP_ENV || 'development'
};
