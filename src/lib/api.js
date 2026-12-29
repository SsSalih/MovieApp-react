const TOKEN = "token";
export const getToken = () => localStorage.getItem(TOKEN);
export const setToken = (t) => (t ? localStorage.setItem(TOKEN, t) : localStorage.removeItem(TOKEN));

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function api(path, { method = "GET", body } = {}) {
  const token = getToken();
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: {
        ...(body && { "Content-Type": "application/json" }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError("Sunucuya bağlanılamadı.", 0);
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    // Vite proxy'si, API kapalıyken gövdesiz 500 döner.
    const message = data?.message || (data ? "İşlem yapılamadı." : "API çalışmıyor. MovieApp.API'yi başlatıp yeniden dene.");
    throw new ApiError(message, res.status);
  }
  return data?.data ?? null;
}
