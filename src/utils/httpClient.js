const DEFAULT_TIMEOUT_MS = 5000;

async function fetchJson(url, timeoutMs = DEFAULT_TIMEOUT_MS, headers = {}) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) {
    const error = new Error(`HTTP ${response.status} ao consultar ${url}`);
    error.status = response.status;
    throw error;
  }
  return response.json();
}

module.exports = { fetchJson };
