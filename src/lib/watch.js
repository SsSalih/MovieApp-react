import { useSyncExternalStore } from "react";
import { tmdb } from "./tmdb";

/* Özel API ayarları: kullanıcının elle eklediği kaynaklar bu cihazda saklanır. */

export const API_MODES = [
  { value: "embed", label: "Gömülü oynatıcı (iframe)" },
  { value: "video", label: "Doğrudan video" },
  { value: "json", label: "JSON API" },
];

export const API_PLACEHOLDERS = [
  "{tmdb}",
  "{imdb}",
  "{title}",
  "{original_title}",
  "{year}",
  "{runtime}",
  "{type}",
  "{season}",
  "{episode}",
  "{apiKey}",
];

const CUSTOM_APIS_KEY = "customApis";
const MODE_SET = new Set(API_MODES.map((m) => m.value));
const listeners = new Set();

export const DEFAULT_MEDIA_API_BASE = typeof window !== "undefined"
  ? `${window.location.protocol}//${window.location.hostname}:5180`
  : "http://localhost:5180";

export const DEFAULT_CUSTOM_APIS = [
  {
    id: "default-local-embed",
    name: "Yerel Ara API (Iframe + Kontrol)",
    mode: "embed",
    movieUrl: `${DEFAULT_MEDIA_API_BASE}/embed/movie/{tmdb}`,
    tvUrl: `${DEFAULT_MEDIA_API_BASE}/embed/tv/{tmdb}/{season}/{episode}`,
    checkUrl: `${DEFAULT_MEDIA_API_BASE}/check/{type}/{tmdb}?season={season}&episode={episode}&title={title}&year={year}&runtime={runtime}`,
    apiKey: "",
    noReferrer: true,
    enabled: true,
  },
  {
    id: "default-local-json",
    name: "Yerel Ara API (JSON Çoklu Yayın)",
    mode: "json",
    movieUrl: `${DEFAULT_MEDIA_API_BASE}/streams/movie/{tmdb}?title={title}&year={year}`,
    tvUrl: `${DEFAULT_MEDIA_API_BASE}/streams/tv/{tmdb}/{season}/{episode}?title={title}&year={year}`,
    checkUrl: "",
    apiKey: "",
    noReferrer: true,
    enabled: true,
  },
];

function isHttpUrl(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

function createApiId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `api-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function validateApiTemplate(template) {
  const trimmed = String(template || "").trim();
  if (!trimmed) return true;
  const probe = trimmed.replace(/\{[a-zA-Z0-9_]+\}/g, "sample");
  return isHttpUrl(probe);
}

export function sanitizeApiEntry(raw) {
  if (!raw || typeof raw !== "object") return null;
  const name = String(raw.name || "").trim().slice(0, 60);
  const mode = MODE_SET.has(raw.mode) ? raw.mode : "embed";
  const movieUrl = String(raw.movieUrl || "").trim();
  const tvUrl = String(raw.tvUrl || "").trim();
  const checkUrl = String(raw.checkUrl || "").trim();
  const apiKey = String(raw.apiKey || "").trim();
  if (!name) return null;
  if (!movieUrl && !tvUrl) return null;
  if (!validateApiTemplate(movieUrl) || !validateApiTemplate(tvUrl) || !validateApiTemplate(checkUrl)) return null;
  const id = typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : createApiId();
  return {
    id,
    name,
    mode,
    movieUrl,
    tvUrl,
    checkUrl,
    apiKey,
    noReferrer: raw.noReferrer !== false,
    enabled: raw.enabled !== false,
  };
}

function readCustomApis() {
  try {
    const raw = localStorage.getItem(CUSTOM_APIS_KEY);
    if (raw === null) {
      return DEFAULT_CUSTOM_APIS.map(sanitizeApiEntry).filter(Boolean);
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return DEFAULT_CUSTOM_APIS.map(sanitizeApiEntry).filter(Boolean);
    }
    return parsed.map(sanitizeApiEntry).filter(Boolean);
  } catch {
    return DEFAULT_CUSTOM_APIS.map(sanitizeApiEntry).filter(Boolean);
  }
}

let customApis = readCustomApis();

export function restoreDefaultCustomApis() {
  const existingIds = new Set(customApis.map((a) => a.id));
  const missing = DEFAULT_CUSTOM_APIS
    .filter((entry) => !existingIds.has(entry.id))
    .map(sanitizeApiEntry)
    .filter(Boolean);
  if (missing.length) {
    saveCustomApis([...customApis, ...missing]);
  }
  return { addedCount: missing.length };
}

export function saveCustomApis(list) {
  customApis = list.map(sanitizeApiEntry).filter(Boolean);
  try {
    localStorage.setItem(CUSTOM_APIS_KEY, JSON.stringify(customApis));
  } catch {
    // Depolama alanı doluysa yalnızca bellek içi durum güncellenir.
  }
  listeners.forEach((l) => l());
}

export function addCustomApi(entry) {
  const sanitized = sanitizeApiEntry({ ...entry, id: entry?.id || createApiId() });
  if (!sanitized) return null;
  saveCustomApis([...customApis, sanitized]);
  return sanitized;
}

export function updateCustomApi(id, patch) {
  const idx = customApis.findIndex((a) => a.id === id);
  if (idx === -1) return null;
  const updated = sanitizeApiEntry({ ...customApis[idx], ...patch, id });
  if (!updated) return null;
  const next = [...customApis];
  next[idx] = updated;
  saveCustomApis(next);
  return updated;
}

export function removeCustomApi(id) {
  saveCustomApis(customApis.filter((a) => a.id !== id));
}

export function toggleCustomApi(id) {
  const next = customApis.map((a) => (a.id === id ? { ...a, enabled: !a.enabled } : a));
  saveCustomApis(next);
}

export function moveCustomApi(id, delta) {
  const idx = customApis.findIndex((a) => a.id === id);
  const target = idx + delta;
  if (idx === -1 || target < 0 || target >= customApis.length) return;
  const next = [...customApis];
  const [item] = next.splice(idx, 1);
  next.splice(target, 0, item);
  saveCustomApis(next);
}

export function exportCustomApis() {
  return JSON.stringify(customApis, null, 2);
}

export function importCustomApis(jsonText) {
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("Geçerli bir JSON dosyası okunamadı.");
  }
  if (!Array.isArray(parsed)) {
    throw new Error("JSON dosyası bir API listesi (dizi) içermelidir.");
  }
  const existingIds = new Set(customApis.map((a) => a.id));
  const imported = [];
  for (const item of parsed) {
    const clean = sanitizeApiEntry(item);
    if (!clean) continue;
    if (existingIds.has(clean.id)) {
      clean.id = createApiId();
    }
    existingIds.add(clean.id);
    imported.push(clean);
  }
  if (!imported.length) {
    throw new Error("Dosyada geçerli bir API kaydı bulunamadı.");
  }
  saveCustomApis([...customApis, ...imported]);
  return { count: imported.length };
}

const subscribe = (listener) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

export const useCustomApis = () => useSyncExternalStore(subscribe, () => customApis);

export function buildApiUrl(template, ctx) {
  const raw = String(template || "").trim();
  if (!raw) {
    return { url: null, reason: "Bu içerik türü için URL tanımlanmamış." };
  }
  if (/\{imdb\}/i.test(raw) && !ctx.imdbId) {
    return { url: null, reason: "Bu yapım için IMDb kimliği bulunamadı." };
  }
  const map = {
    tmdb: String(ctx.id ?? ""),
    imdb: String(ctx.imdbId ?? ""),
    title: encodeURIComponent(ctx.title ?? ""),
    original_title: encodeURIComponent(ctx.originalTitle ?? ""),
    year: String(ctx.year ?? ""),
    runtime: String(ctx.runtime ?? ""),
    type: String(ctx.type ?? ""),
    season: String(ctx.season ?? ""),
    episode: String(ctx.episode ?? ""),
    apikey: encodeURIComponent(ctx.apiKey ?? ""),
  };
  const resolved = raw.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key) => {
    const lower = key.toLowerCase();
    return Object.prototype.hasOwnProperty.call(map, lower) ? map[lower] : match;
  });
  if (!isHttpUrl(resolved)) {
    return { url: null, reason: "Geçersiz API adresi." };
  }
  return { url: resolved, reason: null };
}

const VIDEO_EXT = /\.(mp4|webm|m4v|ogg)(\?|#|$)/i;

function normalizeStreamsPayload(data) {
  let candidates = [];
  if (Array.isArray(data)) {
    candidates = data;
  } else if (data && typeof data === "object") {
    if (Array.isArray(data.streams)) candidates = data.streams;
    else if (Array.isArray(data.sources)) candidates = data.sources;
    else if (Array.isArray(data.results)) candidates = data.results;
    else if (Array.isArray(data.items)) candidates = data.items;
    else if (Array.isArray(data.data)) candidates = data.data;
    else if (data.data && typeof data.data === "object") candidates = [data.data];
    else candidates = [data];
  }

  return candidates
    .map((item, index) => {
      if (!item || typeof item !== "object") return null;
      const streamUrl = String(item.url || item.src || item.embedUrl || item.file || item.streamUrl || "").trim();
      if (!isHttpUrl(streamUrl)) return null;
      const mode = item.type === "video" || VIDEO_EXT.test(streamUrl) ? "video" : "embed";
      const label = [item.label || item.name || item.title, item.quality, item.lang || item.language]
        .filter(Boolean)
        .join(" · ") || `Kaynak ${index + 1}`;
      const subtitles = Array.isArray(item.subtitles)
        ? item.subtitles
          .map((sub, subIndex) => {
            if (!sub || typeof sub !== "object") return null;
            const subUrl = String(sub.url || sub.src || sub.file || "").trim();
            if (!isHttpUrl(subUrl)) return null;
            return {
              label: String(sub.label || sub.lang || sub.language || `Altyazı ${subIndex + 1}`),
              url: subUrl,
            };
          })
          .filter(Boolean)
        : [];
      return { url: streamUrl, mode, label, subtitles };
    })
    .filter(Boolean);
}

export async function fetchJsonApiStreams(url, apiKey, templateHasApiKey, signal) {
  const headers = { Accept: "application/json" };
  if (apiKey && !templateHasApiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  }
  let res;
  try {
    res = await fetch(url, { headers, signal });
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    throw new Error("API adresine bağlanılamadı. CORS veya ağ ayarlarını kontrol et.");
  }
  if (!res.ok) {
    const err = new Error(
      res.status === 404 || res.status === 410
        ? `Kaynakta bulunamadı (HTTP ${res.status}).`
        : `API yanıt vermedi (HTTP ${res.status}).`
    );
    err.status = res.status;
    throw err;
  }
  let data;
  try {
    data = await res.json();
  } catch {
    throw new Error("API geçerli bir JSON yanıtı döndürmedi.");
  }

  const streams = normalizeStreamsPayload(data);
  if (!streams.length) {
    const err = new Error("API yanıtında oynatılabilir bir kaynak bulunamadı.");
    err.notFound = true;
    throw err;
  }
  return streams;
}

export async function probeApiSource(api, ctx, signal) {
  const template = ctx.type === "tv" ? api.tvUrl : api.movieUrl;
  const resolved = buildApiUrl(template, { ...ctx, apiKey: api.apiKey });
  if (!resolved.url) {
    return { api, status: "unavailable", url: null, streams: [], reason: resolved.reason };
  }

  if (api.mode === "json") {
    try {
      const streams = await fetchJsonApiStreams(
        resolved.url,
        api.apiKey,
        /\{apiKey\}/i.test(template),
        signal
      );
      return { api, status: "found", url: resolved.url, streams, reason: null };
    } catch (err) {
      if (err?.name === "AbortError") throw err;
      const isNotFound = err?.status === 404 || err?.status === 410 || err?.notFound;
      return {
        api,
        status: isNotFound ? "not_found" : "error",
        url: resolved.url,
        streams: [],
        reason: err?.message || "Kaynak taranamadı.",
      };
    }
  }

  if (api.mode === "video") {
    const fallbackStream = [{ url: resolved.url, mode: "video", label: api.name, subtitles: [] }];
    try {
      const res = await fetch(resolved.url, { method: "HEAD", signal });
      if (res.ok) {
        return { api, status: "found", url: resolved.url, streams: fallbackStream, reason: null };
      }
      if (res.status === 404 || res.status === 410) {
        return { api, status: "not_found", url: resolved.url, streams: [], reason: `Kaynakta bulunamadı (HTTP ${res.status}).` };
      }
      return { api, status: "unverified", url: resolved.url, streams: fallbackStream, reason: "Ön kontrol yapılamadı, doğrudan denenebilir." };
    } catch (err) {
      if (err?.name === "AbortError") throw err;
      return { api, status: "unverified", url: resolved.url, streams: fallbackStream, reason: "Ön kontrol yapılamadı (CORS), doğrudan denenebilir." };
    }
  }

  const embedStream = [{ url: resolved.url, mode: "embed", label: api.name, subtitles: [] }];
  if (!api.checkUrl) {
    return { api, status: "ready", url: resolved.url, streams: embedStream, reason: null };
  }

  const checkResolved = buildApiUrl(api.checkUrl, { ...ctx, apiKey: api.apiKey });
  if (!checkResolved.url) {
    return { api, status: "unavailable", url: resolved.url, streams: [], reason: checkResolved.reason };
  }

  const headers = { Accept: "application/json" };
  if (api.apiKey && !/\{apiKey\}/i.test(api.checkUrl)) {
    headers.Authorization = `Bearer ${api.apiKey}`;
  }

  try {
    const res = await fetch(checkResolved.url, { headers, signal });
    if (res.status === 404 || res.status === 410) {
      return { api, status: "not_found", url: resolved.url, streams: [], reason: "Kaynakta bulunamadı." };
    }
    if (res.ok) {
      const contentType = res.headers.get("content-type") || "";
      if (contentType.includes("json")) {
        const data = await res.json().catch(() => null);
        const negative =
          data === false ||
          data?.exists === false ||
          data?.available === false ||
          data?.found === false ||
          (Array.isArray(data) && data.length === 0) ||
          (Array.isArray(data?.results) && data.results.length === 0) ||
          (Array.isArray(data?.streams) && data.streams.length === 0) ||
          (Array.isArray(data?.sources) && data.sources.length === 0) ||
          (Array.isArray(data?.items) && data.items.length === 0);
        if (negative) {
          return { api, status: "not_found", url: resolved.url, streams: [], reason: "Kaynakta bulunamadı." };
        }
        const detectedStreams = normalizeStreamsPayload(data);
        if (detectedStreams.length > 0) {
          return { api, status: "found", url: resolved.url, streams: detectedStreams, reason: null };
        }
      }
      return { api, status: "found", url: resolved.url, streams: embedStream, reason: null };
    }
    return { api, status: "unverified", url: resolved.url, streams: embedStream, reason: "Ön kontrol yapılamadı, doğrudan denenebilir." };
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    return { api, status: "unverified", url: resolved.url, streams: embedStream, reason: "Ön kontrol yapılamadı, doğrudan denenebilir." };
  }
}

/* Ücretsiz filmler: Internet Archive
   Lisans etiketini yükleyen kişi koyduğu için tek başına yetmez. Yalnızca 1964 öncesi filmler
   aranır; yüklemenin lisansı açık, yılı ve süresi filmle aynı olmalıdır. */

const ARCHIVE = "https://archive.org";
const LAST_YEAR = 1963;

export const mayBeFree = (type, d) =>
  type === "movie" && d.runtime >= 40 && Number(d.release_date?.slice(0, 4)) <= LAST_YEAR;

// Disk kopyaları alınmaz: restorasyonların ayrı hakları olabilir.
const RIP = /blu-?\.?-?ray|remux|b[rd]-?rip|web-?(rip|dl)|criterion|yify|\byts\b|\bfgt\b/i;

const plain = (s) => String(s).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();

async function json(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error("Internet Archive'a ulaşılamadı.");
  return r.json();
}

const seconds = (length) => String(length || 0).split(":").reduce((sum, part) => sum * 60 + Number(part), 0);

function subtitleLabel(name) {
  if (/\.asr\.srt$/i.test(name)) return "Otomatik (özgün dil)";
  const code = name.match(/[._-]([a-z]{2,3}|turkish|english)\.(srt|vtt)$/i)?.[1].toLowerCase();
  if (["tr", "tur", "turkish"].includes(code)) return "Türkçe";
  if (["en", "eng", "english"].includes(code)) return "İngilizce";
  return name.replace(/\.(srt|vtt)$/i, "");
}

export function toVersion(item, meta, runtime) {
  if (meta.is_dark || !meta.files || meta.files.some((f) => RIP.test(f.name))) return null;
  const url = (name, path = "download") => `${ARCHIVE}/${path}/${item.identifier}/${name.split("/").map(encodeURIComponent).join("/")}`;
  const films = meta.files.filter((f) => f.private !== "true" && /\.(mp4|m4v)$/i.test(f.name) && Number(f.height) >= 200
    && Math.abs(seconds(f.length) - runtime * 60) <= runtime * 60 * 0.12);
  // Eski "512Kb" dosyaları tarayıcıda çok geç açılır; başka dosya varsa gösterilmez.
  const quick = films.filter((f) => !/^512kb/i.test(f.format));
  const best = new Map(); // her yükseklik için en büyük dosya
  for (const f of quick.length ? quick : films) {
    const height = Number(f.height);
    if (!best.has(height) || Number(f.size) > Number(best.get(height).size)) best.set(height, f);
  }
  if (!best.size) return null;
  return {
    id: item.identifier,
    title: item.title,
    page: `${ARCHIVE}/details/${item.identifier}`,
    qualities: [...best].sort((a, b) => b[0] - a[0]).map(([height, f]) => ({ height, url: url(f.name) })),
    subtitles: meta.files.filter((f) => f.private !== "true" && /\.(srt|vtt)$/i.test(f.name))
      .map((f) => ({ label: subtitleLabel(f.name), url: url(f.name, "cors") })) // /download altyazıyı okumaya izin vermiyor
      .filter((s, i, all) => all.findIndex((x) => x.label === s.label) === i),
  };
}

export async function findFree(id, d) {
  const year = Number(d.release_date.slice(0, 4));
  const english = await tmdb(`/movie/${id}`, { language: "en-US" }).catch(() => d);
  const titles = [...new Set([english.title, d.original_title, d.title].map((t) => t.replace(/["\\]/g, " ").trim()))].filter(Boolean);
  const q = `title:(${titles.map((t) => `"${t}"`).join(" OR ")}) AND mediatype:movies AND collection:(feature_films OR moviesandfilms) AND licenseurl:(*publicdomain* OR *creativecommons*)`;
  const params = new URLSearchParams({ q, rows: 20, output: "json", "sort[]": "downloads desc" });
  ["identifier", "title", "year"].forEach((f) => params.append("fl[]", f));
  const found = await json(`${ARCHIVE}/advancedsearch.php?${params}`);
  const wanted = titles.map(plain);
  const items = found.response.docs.filter((x) => {
    const itemYear = Number(x.year || String(x.title).match(/\b(18|19|20)\d\d\b/)?.[0]);
    return !RIP.test(`${x.identifier} ${x.title}`) && Math.abs(itemYear - year) <= 1 && wanted.some((t) => plain(x.title).startsWith(t));
  }).slice(0, 6);
  const metas = await Promise.all(items.map((x) => json(`${ARCHIVE}/metadata/${x.identifier}`).catch(() => ({}))));
  return items.map((x, i) => toVersion(x, metas[i], d.runtime)).filter(Boolean);
}

export const srtToVtt = (text) =>
  /^\uFEFF?WEBVTT/.test(text) ? text : `WEBVTT\n\n${text.replace(/^\uFEFF/, "").replace(/\r/g, "").replace(/(\d\d:\d\d:\d\d)[,.](\d{1,3})/g, (_, time, ms) => `${time}.${ms.padEnd(3, "0")}`)}`;
