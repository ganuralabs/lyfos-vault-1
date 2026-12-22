// Display helpers for phone numbers. Pure, so they run under node:test.

const NBSP = "\u00A0";

/**
 * "+919876543210" -> "+91 98765 43210" with non-breaking spaces, so the number never wraps mid-number.
 * Anything that is not +91 and ten digits is returned unchanged.
 */
export function formatPhoneNoBreak(full: string): string {
  return full.replace(/^(\+91)(\d{5})(\d{5})$/, `$1${NBSP}$2${NBSP}$3`);
}
