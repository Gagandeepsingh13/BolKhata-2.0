/**
 * Phone numbers are canonical or absent: "91" + ten digits.
 * The stored value is exactly what wa.me receives.
 */

export function normalizePhone(input) {
  if (input == null) return null;
  let digits = String(input).replace(/[^\d+]/g, "");
  digits = digits.replace(/^\+/, "");

  // Accept a single 91 prefix, then require exactly ten digits.
  if (digits.length === 12 && digits.startsWith("91")) {
    digits = digits.slice(2);
  } else if (digits.length === 11 && digits.startsWith("0")) {
    digits = digits.slice(1);
  }

  if (!/^\d{10}$/.test(digits)) return null;
  if (/^0/.test(digits)) return null;

  return "91" + digits;
}

export function isValidPhone(input) {
  return normalizePhone(input) !== null;
}

/** 919876543210 -> "+91 98765 43210" */
export function prettyPhone(canonical) {
  if (!canonical || !/^91\d{10}$/.test(canonical)) return "";
  const n = canonical.slice(2);
  return `+91 ${n.slice(0, 5)} ${n.slice(5)}`;
}
