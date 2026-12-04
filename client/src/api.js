export async function api(path, { method = 'GET', body, keepalive } = {}) {
  const isForm = body instanceof FormData;
  let response;
  try {
    const payload = isForm || !body ? body : JSON.stringify(body);
    response = await fetch(`/api${path}`, {
      method,
      // Browsers reject keepalive requests with bodies over 64 KB.
      keepalive: keepalive && new Blob([payload]).size < 60_000,
      headers: body && !isForm ? { 'Content-Type': 'application/json' } : undefined,
      body: payload,
    });
  } catch {
    throw new Error('Cannot reach the server. Check your connection.');
  }
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) {
    const error = new Error(data?.error ?? 'Request failed.');
    error.status = response.status;
    throw error;
  }
  return data;
}
