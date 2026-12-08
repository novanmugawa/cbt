
/**
 * Validators - CBT ASTS
 * Validasi data aplikasi sebelum diproses.
 */

/**
 * Validasi username peserta.
 */
export function validateUsername(username) {
    const value = String(username || '').trim();

    if (!value) {
        return {
            valid: false,
            message: 'Username wajib diisi.'
        };
    }

    if (value.length < 3) {
        return {
            valid: false,
            message: 'Username minimal 3 karakter.'
        };
    }

    if (value.length > 50) {
        return {
            valid: false,
            message: 'Username maksimal 50 karakter.'
        };
    }

    if (!/^[a-zA-Z0-9._-]+$/.test(value)) {
        return {
            valid: false,
            message: 'Username hanya boleh berisi huruf, angka, titik, garis bawah, dan tanda hubung.'
        };
    }

    return {
        valid: true,
        message: 'Username valid.'
    };
}

/**
 * Validasi password.
 *
 * Password peserta boleh mengikuti kebijakan
 * yang ditetapkan administrator sekolah.
 */
export function validatePassword(password) {
    const value = String(password || '');

    if (!value) {
        return {
            valid: false,
            message: 'Password wajib diisi.'
        };
    }

    if (value.length < 8) {
        return {
            valid: false,
            message: 'Password minimal 8 karakter.'
        };
    }

    if (value.length > 128) {
        return {
            valid: false,
            message: 'Password maksimal 128 karakter.'
        };
    }

    return {
        valid: true,
        message: 'Password valid.'
    };
}

/**
 * Validasi email petugas.
 */
export function validateEmail(email) {
    const value = String(email || '').trim();

    if (!value) {
        return {
            valid: false,
            message: 'Email wajib diisi.'
        };
    }

    if (value.length > 254) {
        return {
            valid: false,
            message: 'Email terlalu panjang.'
        };
    }

    const emailPattern =
        /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

    if (!emailPattern.test(value)) {
        return {
            valid: false,
            message: 'Format email tidak valid.'
        };
    }

    return {
        valid: true,
        message: 'Email valid.'
    };
}

/**
 * Validasi NIS.
 */
export function validateNIS(nis) {
    const value = String(nis || '').trim();

    if (!value) {
        return {
            valid: false,
            message: 'NIS wajib diisi.'
        };
    }

    if (!/^[0-9]{4,20}$/.test(value)) {
        return {
            valid: false,
            message: 'NIS harus terdiri dari 4 sampai 20 angka.'
        };
    }

    return {
        valid: true,
        message: 'NIS valid.'
    };
}

/**
 * Validasi nama lengkap.
 */
export function validateFullName(name) {
    const value = String(name || '').trim();

    if (!value) {
        return {
            valid: false,
            message: 'Nama lengkap wajib diisi.'
        };
    }

    if (value.length < 3) {
        return {
            valid: false,
            message: 'Nama minimal 3 karakter.'
        };
    }

    if (value.length > 150) {
        return {
            valid: false,
            message: 'Nama maksimal 150 karakter.'
        };
    }

    if (/[<>]/.test(value)) {
        return {
            valid: false,
            message: 'Nama mengandung karakter yang tidak diizinkan.'
        };
    }

    return {
        valid: true,
        message: 'Nama valid.'
    };
}

/**
 * Validasi token ujian.
 */
export function validateExamToken(token) {
    const value = String(token || '').trim();

    if (!value) {
        return {
            valid: false,
            message: 'Token ujian wajib diisi.'
        };
    }

    if (value.length < 4 || value.length > 32) {
        return {
            valid: false,
            message: 'Token ujian harus terdiri dari 4 sampai 32 karakter.'
        };
    }

    if (!/^[a-zA-Z0-9-]+$/.test(value)) {
        return {
            valid: false,
            message: 'Token hanya boleh berisi huruf, angka, dan tanda hubung.'
        };
    }

    return {
        valid: true,
        message: 'Token valid.'
    };
}

/**
 * Validasi jawaban pilihan ganda.
 */
export function validateMultipleChoiceAnswer(
    selectedOptionId,
    availableOptions = []
) {
    if (!selectedOptionId) {
        return {
            valid: false,
            message: 'Silakan pilih salah satu jawaban.'
        };
    }

    if (!Array.isArray(availableOptions)) {
        return {
            valid: false,
            message: 'Daftar pilihan jawaban tidak valid.'
        };
    }

    const exists = availableOptions.some(
        option => option.id === selectedOptionId
    );

    if (!exists) {
        return {
            valid: false,
            message: 'Pilihan jawaban tidak tersedia.'
        };
    }

    return {
        valid: true,
        message: 'Jawaban valid.'
    };
}

/**
 * Validasi jawaban esai.
 */
export function validateEssayAnswer(
    answer,
    {
        minLength = 0,
        maxLength = 10000
    } = {}
) {
    const value = String(answer ?? '').trim();

    if (value.length < minLength) {
        return {
            valid: false,
            message: `Jawaban minimal ${minLength} karakter.`
        };
    }

    if (value.length > maxLength) {
        return {
            valid: false,
            message: `Jawaban maksimal ${maxLength} karakter.`
        };
    }

    return {
        valid: true,
        message: 'Jawaban esai valid.'
    };
}

/**
 * Validasi durasi ujian.
 */
export function validateExamDuration(duration) {
    const value = Number(duration);

    if (!Number.isInteger(value) || value <= 0) {
        return {
            valid: false,
            message: 'Durasi ujian harus berupa angka positif.'
        };
    }

    if (value > 600) {
        return {
            valid: false,
            message: 'Durasi ujian maksimal 600 menit.'
        };
    }

    return {
        valid: true,
        message: 'Durasi ujian valid.'
    };
}

/**
 * Validasi nilai.
 */
export function validateScore(score, maxScore = 100) {
    const value = Number(score);
    const maximum = Number(maxScore);

    if (
        !Number.isFinite(value) ||
        !Number.isFinite(maximum) ||
        maximum < 0
    ) {
        return {
            valid: false,
            message: 'Nilai harus berupa angka yang valid.'
        };
    }

    if (value < 0 || value > maximum) {
        return {
            valid: false,
            message: `Nilai harus berada antara 0 sampai ${maximum}.`
        };
    }

    return {
        valid: true,
        message: 'Nilai valid.'
    };
}

/**
 * Validasi formulir login peserta.
 */
export function validateStudentLogin({
    username,
    password
} = {}) {
    const usernameResult = validateUsername(username);
    const passwordResult = validatePassword(password);

    return {
        valid: usernameResult.valid && passwordResult.valid,
        errors: {
            username: usernameResult.valid
                ? null
                : usernameResult.message,

            password: passwordResult.valid
                ? null
                : passwordResult.message
        }
    };
}

/**
 * Validasi formulir login petugas.
 */
export function validateStaffLogin({
    email,
    password
} = {}) {
    const emailResult = validateEmail(email);
    const passwordResult = validatePassword(password);

    return {
        valid: emailResult.valid && passwordResult.valid,
        errors: {
            email: emailResult.valid
                ? null
                : emailResult.message,

            password: passwordResult.valid
                ? null
                : passwordResult.message
        }
    };
}

/**
 * Validasi data siswa sebelum disimpan.
 */
export function validateStudentData(student = {}) {
    const errors = {};

    const name = validateFullName(student.full_name);
    const nis = validateNIS(student.nis);

    if (!name.valid) {
        errors.full_name = name.message;
    }

    if (!nis.valid) {
        errors.nis = nis.message;
    }

    if (!student.class_id) {
        errors.class_id = 'Kelas wajib dipilih.';
    }

    return {
        valid: Object.keys(errors).length === 0,
        errors
    };
}

/**
 * Validasi objek jawaban sebelum pengiriman.
 */
export function validateExamAnswers(answers) {
    if (!Array.isArray(answers)) {
        return {
            valid: false,
            message: 'Format jawaban tidak valid.'
        };
    }

    const questionIds = new Set();

    for (const answer of answers) {
        if (!answer.questionId) {
            return {
                valid: false,
                message: 'Terdapat jawaban tanpa ID soal.'
            };
        }

        if (questionIds.has(answer.questionId)) {
            return {
                valid: false,
                message: 'Terdapat jawaban ganda untuk satu soal.'
            };
        }

        questionIds.add(answer.questionId);

        if (
            answer.answerData === undefined ||
            answer.answerData === null
        ) {
            return {
                valid: false,
                message: 'Terdapat data jawaban yang kosong atau tidak valid.'
            };
        }
    }

    return {
        valid: true,
        message: 'Data jawaban valid.'
    };
}
