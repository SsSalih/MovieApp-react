import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isHttpUrl } from "./matcher.mjs";

export { isHttpUrl };

const VIDEO_EXT = /\.(mp4|webm|m4v|ogg)(\?|#|$)/i;
const VALID_STATUSES = new Set(["matched", "pending_review", "broken"]);
const VALID_MEDIA_TYPES = new Set(["movie", "tv"]);

function detectStreamType(url, explicitType) {
  if (explicitType === "video" || explicitType === "embed") return explicitType;
  return VIDEO_EXT.test(String(url || "")) ? "video" : "embed";
}

function normalizeSubtitles(list) {
  if (!Array.isArray(list)) return [];
  return list
    .map((sub, i) => {
      if (!sub || typeof sub !== "object") return null;
      const url = String(sub.url || sub.src || sub.file || "").trim();
      if (!isHttpUrl(url)) return null;
      return {
        label: String(sub.label || sub.lang || sub.language || `Altyazı ${i + 1}`).trim(),
        url,
      };
    })
    .filter(Boolean);
}

function compositeKey(entry) {
  const tmdbId = Number(entry.tmdbId);
  const mediaType = entry.mediaType === "tv" ? "tv" : "movie";
  const season = mediaType === "tv" ? Number(entry.season) || 0 : 0;
  const episode = mediaType === "tv" ? Number(entry.episode) || 0 : 0;
  const provider = String(entry.provider || "custom").trim().toLowerCase();
  return `${tmdbId}:${mediaType}:${season}:${episode}:${provider}`;
}

function ensureFile(filePath) {
  const dir = path.dirname(filePath);
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  if (!existsSync(filePath)) writeFileSync(filePath, "[]\n", "utf8");
}

export function readMappings(filePath) {
  ensureFile(filePath);
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8"));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeMappings(filePath, list) {
  ensureFile(filePath);
  writeFileSync(filePath, `${JSON.stringify(list, null, 2)}\n`, "utf8");
}

export function upsertMapping(filePath, input) {
  const tmdbId = Number(input?.tmdbId);
  const mediaType = VALID_MEDIA_TYPES.has(input?.mediaType) ? input.mediaType : "movie";
  const embedUrl = String(input?.embedUrl || input?.url || "").trim();
  const provider = String(input?.provider || "custom").trim().toLowerCase();

  if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
    throw new Error("Geçerli bir tmdbId gerekli.");
  }
  if (!isHttpUrl(embedUrl)) {
    throw new Error("embedUrl geçerli bir http/https adresi olmalıdır.");
  }

  const season = mediaType === "tv" ? Number(input?.season) || 1 : null;
  const episode = mediaType === "tv" ? Number(input?.episode) || 1 : null;
  const status = VALID_STATUSES.has(input?.status) ? input.status : "matched";
  const score = Number.isFinite(Number(input?.score)) ? Math.max(0, Math.min(100, Number(input.score))) : 100;

  const list = readMappings(filePath);
  const targetKey = compositeKey({ tmdbId, mediaType, season, episode, provider });
  const existingIdx = list.findIndex((item) => compositeKey(item) === targetKey);
  const now = new Date().toISOString();

  const record = {
    id: existingIdx >= 0 ? list[existingIdx].id : randomUUID(),
    tmdbId,
    imdbId: input?.imdbId ? String(input.imdbId).trim() : (existingIdx >= 0 ? list[existingIdx].imdbId : null),
    mediaType,
    season,
    episode,
    provider,
    externalId: String(input?.externalId || (existingIdx >= 0 ? list[existingIdx].externalId : "")).trim(),
    embedUrl,
    label: String(input?.label || input?.provider || "Kaynak").trim(),
    lang: String(input?.lang || "").trim(),
    quality: String(input?.quality || "").trim(),
    type: detectStreamType(embedUrl, input?.type),
    subtitles: normalizeSubtitles(input?.subtitles),
    score,
    status,
    lastVerified: input?.lastVerified !== undefined ? input.lastVerified : (existingIdx >= 0 ? list[existingIdx].lastVerified : null),
    createdAt: existingIdx >= 0 ? list[existingIdx].createdAt : now,
  };

  if (existingIdx >= 0) {
    list[existingIdx] = record;
  } else {
    list.push(record);
  }
  writeMappings(filePath, list);
  return record;
}

export function patchMapping(filePath, id, patch) {
  const list = readMappings(filePath);
  const idx = list.findIndex((item) => item.id === id);
  if (idx === -1) return null;

  const current = { ...list[idx] };
  if (patch.status !== undefined) {
    if (!VALID_STATUSES.has(patch.status)) {
      throw new Error("Geçersiz durum değeri.");
    }
    current.status = patch.status;
  }
  if (patch.embedUrl !== undefined) {
    const nextUrl = String(patch.embedUrl).trim();
    if (!isHttpUrl(nextUrl)) {
      throw new Error("embedUrl geçerli bir http/https adresi olmalıdır.");
    }
    current.embedUrl = nextUrl;
    current.type = detectStreamType(nextUrl, patch.type ?? current.type);
  }
  if (patch.label !== undefined) current.label = String(patch.label).trim();
  if (patch.lang !== undefined) current.lang = String(patch.lang).trim();
  if (patch.quality !== undefined) current.quality = String(patch.quality).trim();
  if (patch.type === "video" || patch.type === "embed") current.type = patch.type;
  if (patch.subtitles !== undefined) current.subtitles = normalizeSubtitles(patch.subtitles);
  if (patch.lastVerified !== undefined) current.lastVerified = patch.lastVerified;
  if (patch.score !== undefined && Number.isFinite(Number(patch.score))) {
    current.score = Math.max(0, Math.min(100, Number(patch.score)));
  }

  list[idx] = current;
  writeMappings(filePath, list);
  return current;
}

export function deleteMapping(filePath, id) {
  const list = readMappings(filePath);
  const idx = list.findIndex((item) => item.id === id);
  if (idx === -1) return false;
  list.splice(idx, 1);
  writeMappings(filePath, list);
  return true;
}

export function findMatched(filePath, { tmdbId, mediaType = "movie", season = null, episode = null }) {
  const targetId = Number(tmdbId);
  const targetType = mediaType === "tv" ? "tv" : "movie";
  const targetSeason = targetType === "tv" ? Number(season) || 1 : null;
  const targetEpisode = targetType === "tv" ? Number(episode) || 1 : null;

  return readMappings(filePath)
    .filter((item) => {
      if (item.status !== "matched") return false;
      if (Number(item.tmdbId) !== targetId) return false;
      if (item.mediaType !== targetType) return false;
      if (targetType === "tv") {
        return Number(item.season) === targetSeason && Number(item.episode) === targetEpisode;
      }
      return true;
    })
    .sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
}

export function getStats(list) {
  const stats = { total: list.length, matched: 0, pending_review: 0, broken: 0 };
  for (const item of list) {
    if (item.status in stats) stats[item.status] += 1;
  }
  return stats;
}
