/**
 * Validators return an i18n key on failure, or null when valid.
 * Callers render the key through t() so messages stay localised.
 */
export type ValidationResult = string | null;

export function validateRequired(value: unknown): ValidationResult {
  return value === null || value === undefined || String(value).trim() === ""
    ? "common.required"
    : null;
}

export function validateEmail(value: string): ValidationResult {
  if (!value.trim()) return "common.required";
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) ? null : "common.invalid_email";
}

export function validatePassword(value: string): ValidationResult {
  if (!value) return "common.required";
  return value.length >= 8 ? null : "common.password_short";
}

export function validatePh(value: number | string): ValidationResult {
  if (value === "" || value === null || value === undefined) return "common.required";
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 && n <= 14 ? null : "common.invalid_ph";
}

export function validatePositiveNumber(value: number | string): ValidationResult {
  if (value === "" || value === null || value === undefined) return "common.required";
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? null : "common.invalid_number";
}

export function firstError(results: ValidationResult[]): ValidationResult {
  return results.find((r) => r !== null) ?? null;
}
