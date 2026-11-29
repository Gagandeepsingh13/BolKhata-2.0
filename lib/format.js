/**
 * Pure display helpers. No DOM, no storage.
 */

const inr = new Intl.NumberFormat("en-IN", {
  maximumFractionDigits: 0,
});

/** 1500 -> "₹1,500" */
export function formatRupees(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "₹0";
  return "₹" + inr.format(Math.round(n));
}

/** 1500 -> "1,500" (no symbol, for compact slots) */
export function formatNumber(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "0";
  return inr.format(Math.round(n));
}

/** Negative money reads as an advance, never as "minus". */
export function formatBalance(value, lang = "hinglish") {
  const n = Math.round(Number(value) || 0);
  if (n < 0) {
    return lang === "hi"
      ? `${formatNumber(Math.abs(n))} रुपये एडवांस`
      : `${formatRupees(Math.abs(n))} advance`;
  }
  return formatRupees(n);
}

/** Local calendar day key, e.g. "2026-11-29". Uses device local time. */
export function dayKey(ts = Date.now()) {
  const d = new Date(ts);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** "29 Nov, 7:42 pm" */
export function formatTime(ts) {
  return new Date(ts).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** Human date for the summary sheet. */
export function formatToday(ts = Date.now(), locale = "en-IN") {
  return new Date(ts).toLocaleDateString(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

export function isToday(ts, now = Date.now()) {
  return dayKey(ts) === dayKey(now);
}

/** Escape untrusted text before inserting as HTML. */
export function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
