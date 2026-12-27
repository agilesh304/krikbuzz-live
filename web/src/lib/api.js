/** An error from the API, with its status, its code and whatever else it sent. */
export class ApiError extends Error {
  constructor(status, body) {
    super(body?.error ?? 'Something went wrong. Try again.');
    this.status = status;
    Object.assign(this, body);
  }
}

export async function api(path, { method = 'GET', body, token } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(body && { 'Content-Type': 'application/json' }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, { error: 'You seem to be offline. Check your connection and try again.', code: 'OFFLINE' });
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, data);
  // The service worker marks copies it saved earlier. See public/sw.js.
  const savedAt = response.headers.get('x-saved-at');
  return savedAt ? { ...data, savedAt } : data;
}
