import { pickBestCandidate } from "./matcher.mjs";
import { patchMapping, readMappings, upsertMapping } from "./store.mjs";

export async function verifyUrlHealth(url, timeoutMs = 4000) {
  try {
    let res = await fetch(url, {
      method: "HEAD",
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status === 405) {
      res = await fetch(url, {
        method: "GET",
        redirect: "follow",
        headers: { Range: "bytes=0-0" },
        signal: AbortSignal.timeout(timeoutMs),
      });
    }
    if (res.status === 404 || res.status === 410) {
      return { ok: false, status: res.status };
    }
    return { ok: res.ok || (res.status >= 300 && res.status < 400), status: res.status };
  } catch {
    return { ok: false, status: 0 };
  }
}

export function createWorker({
  mappingsFile,
  verifyIntervalMs = 900000,
  verifyTtlMs = 3600000,
}) {
  const queue = [];
  let running = false;

  function runMatchNow(job) {
    const { media, provider = "custom", candidates = [] } = job || {};
    if (!media || !Number(media.id ?? media.tmdbId)) {
      throw new Error("Geçerli bir media.id (tmdbId) gerekli.");
    }
    const { best, scored } = pickBestCandidate(media, candidates);
    if (!best) {
      return { result: { score: 0, decision: "rejected", reason: "no_candidates" }, mapping: null, scored: [] };
    }
    if (best.decision === "rejected") {
      return {
        result: { score: best.score, decision: best.decision, reason: best.reason },
        mapping: null,
        scored,
      };
    }

    const cand = best.candidate;
    const mapping = upsertMapping(mappingsFile, {
      tmdbId: Number(media.id ?? media.tmdbId),
      imdbId: media.imdbId || null,
      mediaType: media.mediaType === "tv" ? "tv" : "movie",
      season: media.season ?? null,
      episode: media.episode ?? null,
      provider,
      externalId: cand.externalId || "",
      embedUrl: cand.embedUrl || cand.url,
      label: cand.label || cand.title || provider,
      lang: cand.lang || "",
      quality: cand.quality || "",
      type: cand.type,
      subtitles: cand.subtitles || [],
      score: best.score,
      status: best.decision,
    });

    return {
      result: { score: best.score, decision: best.decision, reason: best.reason },
      mapping,
      scored,
    };
  }

  async function drain() {
    if (running) return;
    running = true;
    try {
      while (queue.length > 0) {
        const job = queue.shift();
        try {
          runMatchNow(job);
        } catch {
          // Kuyruktaki hatalı iş sonraki işleri durdurmaz.
        }
        await Promise.resolve();
      }
    } finally {
      running = false;
    }
  }

  function enqueueMatch(job) {
    queue.push(job);
    queueMicrotask(() => {
      void drain();
    });
    return { queued: true, queueSize: queue.length };
  }

  async function verifyMappings({ force = false, onlyIds = null } = {}) {
    const now = Date.now();
    const all = readMappings(mappingsFile);
    const idSet = Array.isArray(onlyIds) ? new Set(onlyIds) : null;
    const targets = all.filter((item) => {
      if (idSet && !idSet.has(item.id)) return false;
      if (item.status !== "matched" && item.status !== "broken") return false;
      if (force) return true;
      if (!item.lastVerified) return true;
      const age = now - new Date(item.lastVerified).getTime();
      return !Number.isFinite(age) || age >= verifyTtlMs;
    });

    let checked = 0;
    let broken = 0;
    let healthy = 0;

    for (const item of targets) {
      const check = await verifyUrlHealth(item.embedUrl);
      checked += 1;
      const verifiedAt = new Date().toISOString();
      if (!check.ok) {
        broken += 1;
        patchMapping(mappingsFile, item.id, { status: "broken", lastVerified: verifiedAt });
      } else {
        healthy += 1;
        const nextStatus = item.status === "broken" && item.score >= 85 ? "matched" : item.status;
        patchMapping(mappingsFile, item.id, { status: nextStatus, lastVerified: verifiedAt });
      }
    }

    return { checked, broken, healthy };
  }

  let timer = null;
  if (verifyIntervalMs > 0) {
    timer = setInterval(() => {
      void verifyMappings({ force: false });
    }, verifyIntervalMs);
    timer.unref();
  }

  return {
    enqueueMatch,
    runMatchNow,
    verifyMappings,
    getQueueSize: () => queue.length,
    stop: () => {
      if (timer) {
        clearInterval(timer);
        timer = null;
      }
    },
  };
}
