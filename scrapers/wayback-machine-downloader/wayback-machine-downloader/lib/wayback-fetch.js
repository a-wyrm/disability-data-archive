const MIN_REQUEST_INTERVAL_MS = 1000;
const MAX_ATTEMPTS = 4;

let requestQueue = Promise.resolve();
let nextRequestAt = 0;

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function scheduleRequest(url, options) {
  const request = requestQueue.then(async () => {
    const wait = nextRequestAt - Date.now();
    if (wait > 0) await delay(wait);
    nextRequestAt = Date.now() + MIN_REQUEST_INTERVAL_MS;
    return fetch(url, options);
  });
  requestQueue = request.catch(() => {});
  return request;
}

function getRetryDelay(response, attempt) {
  const retryAfter = response.headers.get("retry-after");
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds)) return Math.max(0, seconds * 1000);
    const retryAt = Date.parse(retryAfter);
    if (Number.isFinite(retryAt)) return Math.max(0, retryAt - Date.now());
  }
  return 1000 * (2 ** (attempt - 1));
}

async function fetchWayback(url, options) {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    let response;
    try {
      response = await scheduleRequest(url, options);
    } catch (error) {
      if (attempt === MAX_ATTEMPTS) throw error;
      await delay(1000 * (2 ** (attempt - 1)));
      continue;
    }

    if (![429, 500, 502, 503, 504].includes(response.status) || attempt === MAX_ATTEMPTS) {
      return response;
    }
    await response.body?.cancel();
    await delay(getRetryDelay(response, attempt));
  }
}

export { fetchWayback };
