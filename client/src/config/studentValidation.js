/**
 * Single editable configuration file for student identifier validation.
 * Keep min/max length and allowed characters aligned with apps-script/Config.gs (STUDENT_ID_RULES).
 */
export const STUDENT_VALIDATION_CONFIG = {
  rollNo: {
    label: 'Roll Number',
    placeholder: 'e.g. 2024CS015',
    minLength: 3,
    maxLength: 24,
    allowedPattern: /^[A-Za-z0-9-]+$/,
    allowedHint: 'letters, numbers, and hyphens (-)',
  },
  registrationNo: {
    label: 'Registration Number',
    placeholder: 'e.g. REG/2024/00123',
    minLength: 4,
    maxLength: 28,
    allowedPattern: /^[A-Za-z0-9/-]+$/,
    allowedHint: 'letters, numbers, slashes (/), and hyphens (-)',
  },
};

/**
 * Validates and trims a single student identifier against its config rule.
 *
 * @param {string} rawValue
 * @param {Object} rule
 * @return {{ valid: boolean, value: string, error: string }}
 */
export function validateStudentField(rawValue, rule) {
  const trimmed = String(rawValue ?? '').trim();

  if (!trimmed) {
    return { valid: false, value: '', error: `${rule.label} is required.` };
  }

  if (trimmed.length < rule.minLength || trimmed.length > rule.maxLength) {
    return {
      valid: false,
      value: trimmed,
      error: `${rule.label} must be between ${rule.minLength} and ${rule.maxLength} characters.`,
    };
  }

  if (!rule.allowedPattern.test(trimmed)) {
    return {
      valid: false,
      value: trimmed,
      error: `${rule.label} may only contain ${rule.allowedHint}.`,
    };
  }

  return { valid: true, value: trimmed.toUpperCase(), error: '' };
}

/**
 * Validates both roll number and registration number before calling studentSession.
 */
export function validateStudentIdentifiers(rollNo, registrationNo) {
  const rollResult = validateStudentField(rollNo, STUDENT_VALIDATION_CONFIG.rollNo);
  const regResult = validateStudentField(
    registrationNo,
    STUDENT_VALIDATION_CONFIG.registrationNo
  );

  return {
    valid: rollResult.valid && regResult.valid,
    roll_no: rollResult.value,
    registration_no: regResult.value,
    errors: {
      rollNo: rollResult.error,
      registrationNo: regResult.error,
    },
  };
}
