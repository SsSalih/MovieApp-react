const TOKEN = "token";
export const getToken = () => localStorage.getItem(TOKEN);
export const setToken = (t) => (t ? localStorage.setItem(TOKEN, t) : localStorage.removeItem(TOKEN));

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

async function request(path, { method = "GET", body, signal } = {}) {
  const token = getToken();
  try {
    return await fetch(`/api${path}`, {
      method,
      signal,
      headers: {
        ...(body && { "Content-Type": "application/json" }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Sunucuya bağlanılamadı.", 0);
  }
}

function check(res, data) {
  if (res.ok) return;
  // Vite proxy'si, API kapalıyken gövdesiz 500 döner.
  const message = data?.message || (data ? "İşlem yapılamadı." : "API çalışmıyor. MovieApp.API'yi başlatıp yeniden dene.");
  throw new ApiError(message, res.status);
}

export async function api(path, options) {
  const res = await request(path, options);
  const data = await res.json().catch(() => null);
  check(res, data);
  return data?.data ?? null;
}

export async function apiBytes(path, options) {
  const res = await request(path, options);
  if (!res.ok) check(res, await res.json().catch(() => null));
  return new Uint8Array(await res.arrayBuffer());
}
