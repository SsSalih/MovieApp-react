import http from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  deleteMapping,
  findMatched,
  getStats,
  patchMapping,
  readMappings,
  upsertMapping,
} from "./store.mjs";
import { createWorker } from "./worker.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_MAPPINGS_FILE = process.env.MAPPINGS_FILE || path.join(__dirname, "data", "mappings.json");

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function sendJson(res, status, payload, corsOrigin) {
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": corsOrigin,
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
  });
  res.end(JSON.stringify(payload));
}

function sendHtml(res, status, html, corsOrigin) {
  res.writeHead(status, {
    "Content-Type": "text/html; charset=utf-8",
    "Referrer-Policy": "no-referrer",
    "Access-Control-Allow-Origin": corsOrigin,
  });
  res.end(html);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > 2 * 1024 * 1024) {
        reject(new Error("İstek gövdesi çok büyük."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("Geçersiz JSON gövdesi."));
      }
    });
    req.on("error", reject);
  });
}

function parseMediaRoute(segments, searchParams) {
  // Supported:
  // /:tmdb
  // /movie/:tmdb
  // /tv/:tmdb
  // /tv/:tmdb/:season/:episode
  if (!segments.length) return null;
  if (segments[0] === "movie" && segments[1] && /^\d+$/.test(segments[1])) {
    return { mediaType: "movie", tmdbId: Number(segments[1]), season: null, episode: null };
  }
  if (segments[0] === "tv" && segments[1] && /^\d+$/.test(segments[1])) {
    const season = segments[2] && /^\d+$/.test(segments[2]) ? Number(segments[2]) : (Number(searchParams.get("season")) || 1);
    const episode = segments[3] && /^\d+$/.test(segments[3]) ? Number(segments[3]) : (Number(searchParams.get("episode")) || 1);
    return { mediaType: "tv", tmdbId: Number(segments[1]), season, episode };
  }
  if (/^\d+$/.test(segments[0]) && segments.length === 1) {
    const seasonParam = searchParams.get("season");
    const episodeParam = searchParams.get("episode");
    if (seasonParam || episodeParam) {
      return {
        mediaType: "tv",
        tmdbId: Number(segments[0]),
        season: Number(seasonParam) || 1,
        episode: Number(episodeParam) || 1,
      };
    }
    return { mediaType: "movie", tmdbId: Number(segments[0]), season: null, episode: null };
  }
  return null;
}

function buildEmbedUrl(req, target, provider, apiKeyParam) {
  const proto = String(req.headers["x-forwarded-proto"] || "http").split(",")[0].trim();
  const host = req.headers.host || "localhost:5180";
  const pathPart = target.mediaType === "tv"
    ? `/embed/tv/${target.tmdbId}/${target.season}/${target.episode}`
    : `/embed/movie/${target.tmdbId}`;
  const qs = new URLSearchParams();
  if (provider) qs.set("provider", provider);
  if (apiKeyParam) qs.set("apiKey", apiKeyParam);
  const query = qs.toString();
  return `${proto}://${host}${pathPart}${query ? `?${query}` : ""}`;
}

function formatStreams(req, records, target, { direct = false, apiKeyParam = "" } = {}) {
  return records.map((item) => ({
    id: item.id,
    label: item.label || item.provider,
    provider: item.provider,
    lang: item.lang || "",
    quality: item.quality || "",
    score: item.score,
    type: item.type,
    url: item.type === "video" || direct
      ? item.embedUrl
      : buildEmbedUrl(req, target, item.provider, apiKeyParam),
    subtitles: item.subtitles || [],
    lastVerified: item.lastVerified || null,
  }));
}

function renderEmbedHtml(record) {
  const safeUrl = escapeHtml(record.embedUrl);
  const safeTitle = escapeHtml(record.label || "Video");
  const player = record.type === "video"
    ? `<video src="${safeUrl}" controls playsinline autoplay style="width:100%;height:100%;background:#000"></video>`
    : `<iframe src="${safeUrl}" title="${safeTitle}" referrerpolicy="no-referrer" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen style="border:0;width:100%;height:100%"></iframe>`;

  return `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="referrer" content="no-referrer" />
  <title>${safeTitle}</title>
  <style>
    html,body{margin:0;padding:0;width:100%;height:100%;background:#000;overflow:hidden}
  </style>
</head>
<body>${player}</body>
</html>`;
}

export function createServer({
  mappingsFile = DEFAULT_MAPPINGS_FILE,
  apiKey = process.env.API_KEY || "",
  corsOrigin = process.env.CORS_ORIGIN || "*",
  verifyIntervalMs = Number(process.env.VERIFY_INTERVAL_MS ?? 900000),
  verifyTtlMs = Number(process.env.VERIFY_TTL_MS ?? 3600000),
} = {}) {
  const worker = createWorker({ mappingsFile, verifyIntervalMs, verifyTtlMs });

  const isAuthorized = (req, url) => {
    if (!apiKey) return true;
    const auth = req.headers.authorization || "";
    const bearer = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    const queryKey = url.searchParams.get("apiKey") || "";
    return bearer === apiKey || queryKey === apiKey;
  };

  const server = http.createServer(async (req, res) => {
    if (req.method === "OPTIONS") {
      res.writeHead(204, {
        "Access-Control-Allow-Origin": corsOrigin,
        "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization",
      });
      res.end();
      return;
    }

    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    const segments = url.pathname.split("/").filter(Boolean);
    const method = req.method || "GET";

    try {
      if (method === "GET" && segments.length === 1 && segments[0] === "health") {
        const list = readMappings(mappingsFile);
        sendJson(res, 200, { ok: true, stats: getStats(list), queueSize: worker.getQueueSize() }, corsOrigin);
        return;
      }

      if (!isAuthorized(req, url)) {
        sendJson(res, 401, { error: "Yetkisiz istek. Geçerli API anahtarı gerekli." }, corsOrigin);
        return;
      }

      if (method === "GET" && (segments[0] === "check" || segments[0] === "streams")) {
        const target = parseMediaRoute(segments.slice(1), url.searchParams);
        if (!target) {
          sendJson(res, 400, { error: "Geçersiz yol." }, corsOrigin);
          return;
        }
        let records = findMatched(mappingsFile, target);
        if (segments[0] === "check" && url.searchParams.get("verify") === "1" && records.length) {
          await worker.verifyMappings({ force: true, onlyIds: records.map((r) => r.id) });
          records = findMatched(mappingsFile, target);
        }
        if (!records.length) {
          sendJson(res, 404, segments[0] === "streams" ? { available: false, streams: [] } : { available: false }, corsOrigin);
          return;
        }
        const direct = url.searchParams.get("direct") === "1";
        const apiKeyParam = apiKey ? (url.searchParams.get("apiKey") || "") : "";
        const streams = formatStreams(req, records, target, { direct, apiKeyParam });
        sendJson(res, 200, { available: true, count: streams.length, streams }, corsOrigin);
        return;
      }

      if (method === "GET" && segments[0] === "embed") {
        const target = parseMediaRoute(segments.slice(1), url.searchParams);
        if (!target) {
          sendHtml(res, 400, "<!doctype html><html><body>Geçersiz istek</body></html>", corsOrigin);
          return;
        }
        const records = findMatched(mappingsFile, target);
        const providerParam = (url.searchParams.get("provider") || "").trim().toLowerCase();
        const indexParam = Number(url.searchParams.get("index")) || 0;
        const selected = providerParam
          ? records.find((r) => r.provider === providerParam)
          : records[indexParam];

        if (!selected) {
          sendHtml(
            res,
            404,
            "<!doctype html><html lang='tr'><body style='background:#000;color:#eef1ef;font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0'>Video bulunamadı</body></html>",
            corsOrigin
          );
          return;
        }

        if (url.searchParams.get("mode") === "redirect") {
          res.writeHead(302, {
            Location: selected.embedUrl,
            "Referrer-Policy": "no-referrer",
            "Access-Control-Allow-Origin": corsOrigin,
          });
          res.end();
          return;
        }

        sendHtml(res, 200, renderEmbedHtml(selected), corsOrigin);
        return;
      }

      if (segments[0] === "admin") {
        if (method === "GET" && segments[1] === "mappings" && segments.length === 2) {
          const statusFilter = url.searchParams.get("status");
          const tmdbFilter = url.searchParams.get("tmdbId");
          const all = readMappings(mappingsFile);
          const filtered = all.filter((item) => {
            if (statusFilter && item.status !== statusFilter) return false;
            if (tmdbFilter && String(item.tmdbId) !== String(tmdbFilter)) return false;
            return true;
          });
          sendJson(res, 200, { mappings: filtered, stats: getStats(all), queueSize: worker.getQueueSize() }, corsOrigin);
          return;
        }

        if (method === "POST" && segments[1] === "match" && segments.length === 2) {
          const body = await readBody(req);
          if (body.async) {
            const queued = worker.enqueueMatch(body);
            sendJson(res, 202, queued, corsOrigin);
            return;
          }
          const outcome = worker.runMatchNow(body);
          sendJson(res, 200, outcome, corsOrigin);
          return;
        }

        if (method === "PUT" && segments[1] === "mappings" && segments.length === 2) {
          const body = await readBody(req);
          const mapping = upsertMapping(mappingsFile, body);
          sendJson(res, 200, { mapping }, corsOrigin);
          return;
        }

        if (method === "PATCH" && segments[1] === "mappings" && segments[2]) {
          const body = await readBody(req);
          const updated = patchMapping(mappingsFile, segments[2], body);
          if (!updated) {
            sendJson(res, 404, { error: "Kayıt bulunamadı." }, corsOrigin);
            return;
          }
          sendJson(res, 200, { mapping: updated }, corsOrigin);
          return;
        }

        if (method === "DELETE" && segments[1] === "mappings" && segments[2]) {
          const deleted = deleteMapping(mappingsFile, segments[2]);
          if (!deleted) {
            sendJson(res, 404, { error: "Kayıt bulunamadı." }, corsOrigin);
            return;
          }
          sendJson(res, 200, { deleted: true }, corsOrigin);
          return;
        }

        if (method === "POST" && segments[1] === "verify" && segments.length === 2) {
          const summary = await worker.verifyMappings({ force: true });
          sendJson(res, 200, summary, corsOrigin);
          return;
        }
      }

      sendJson(res, 404, { error: "Uç nokta bulunamadı." }, corsOrigin);
    } catch (err) {
      sendJson(res, 400, { error: err?.message || "İşlem başarısız." }, corsOrigin);
    }
  });

  server.on("close", () => worker.stop());
  return { server, worker };
}

const isDirectRun = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isDirectRun) {
  const port = Number(process.env.PORT || 5180);
  const host = process.env.HOST || "127.0.0.1";
  const { server } = createServer();
  server.listen(port, host, () => {
    console.log(`media-api listening on http://${host}:${port}`);
  });
}
