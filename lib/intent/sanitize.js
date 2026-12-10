
/**
 * BolKhata 2.0
 * Local text sanitization utilities.
 * No external API, LLM or internet dependency.
 */

export function cleanWords(value) {
  return String(value ?? "")
    .replace(/[^\p{L}\p{M}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

export function cleanItems(items) {
  return Array.isArray(items)
    ? items
        .map(cleanWords)
        .filter((w) => w && !/\d/.test(w))
        .slice(0, 5)
    : [];
}
