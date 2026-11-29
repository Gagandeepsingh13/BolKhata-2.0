/**
 * Shared HTTP plumbing for cloud providers: timeouts and one error vocabulary,
 * so the UI can explain any provider's failure in the same words.
 */

/**
 * @typedef {"no_key"|"bad_key"|"quota"|"model"|"bad_request"|"network"
 *           |"timeout"|"server"|"bad_response"|"unsupported"} ProviderErrorCode
 */

export class ProviderError extends Error {
  /**
   * @param {ProviderErrorCode} code
   * @param {string} [detail]
   * @param {number} [status]
   */
  constructor(code, detail = "", status = 0) {
    super(detail || code);
    this.name = "ProviderError";
    this.code = code;
    this.detail = detail;
    this.status = status;
  }
}

export function codeForStatus(status) {
  if (status === 401 || status === 403) return "bad_key";
  if (status === 429) return "quota";
  if (status === 404) return "model";
  if (status === 400 || status === 413 || status === 415 || status === 422) return "bad_request";
  if (status >= 500) return "server";
  return "bad_response";
}

async function errorDetail(response) {
  try {
    const text = await response.text();
    try {
      const json = JSON.parse(text);
      return json?.error?.message || json?.message || text.slice(0, 200);
    } catch {
      return text.slice(0, 200);
    }
  } catch {
    return "";
  }
}

/**
 * fetch with a timeout, mapped onto ProviderError.
 * @returns {Promise<any>} parsed JSON body
 */
export async function requestJson(url, { timeoutMs = 20000, signal, ...init } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort("timeout"), timeoutMs);
  const onAbort = () => controller.abort("cancelled");
  signal?.addEventListener?.("abort", onAbort, { once: true });

  let response;
  try {
    response = await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (controller.signal.aborted) {
      throw new ProviderError(controller.signal.reason === "cancelled" ? "network" : "timeout");
    }
    throw new ProviderError("network", String(err?.message || err));
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener?.("abort", onAbort);
  }

  if (!response.ok) {
    throw new ProviderError(codeForStatus(response.status), await errorDetail(response), response.status);
  }
  try {
    return await response.json();
  } catch {
    throw new ProviderError("bad_response", "Response was not JSON");
  }
}

/** Parse a model's JSON text, tolerating ```json fences. */
export function parseJsonText(text) {
  const clean = String(text ?? "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/```$/, "")
    .trim();
  try {
    return JSON.parse(clean);
  } catch {
    throw new ProviderError("bad_response", "Model did not return JSON");
  }
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}
