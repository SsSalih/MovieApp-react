const TR_CHAR_MAP = {
  İ: "i",
  I: "i",
  ı: "i",
  ğ: "g",
  Ğ: "g",
  ü: "u",
  Ü: "u",
  ş: "s",
  Ş: "s",
  ö: "o",
  Ö: "o",
  ç: "c",
  Ç: "c",
};

const TAG_REGEX = /\b(dual|1080p|720p|2160p|4k|bluray|bdrip|brrip|webrip|webdl|tr|turkce|dublaj|altyazi|altyazili|full|hd|izle)\b/gi;

export function isHttpUrl(value) {
  try {
    const parsed = new URL(String(value || "").trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function normalizeTitle(input) {
  const mapped = String(input || "").replace(/[İIığĞüÜşŞöÖçÇ]/g, (ch) => TR_CHAR_MAP[ch] || ch);
  return mapped
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(TAG_REGEX, " ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function jaccardSimilarity(a, b) {
  const tokensA = new Set(a.split(" ").filter(Boolean));
  const tokensB = new Set(b.split(" ").filter(Boolean));
  if (!tokensA.size || !tokensB.size) return 0;
  let intersection = 0;
  for (const token of tokensA) {
    if (tokensB.has(token)) intersection += 1;
  }
  const union = tokensA.size + tokensB.size - intersection;
  return union ? intersection / union : 0;
}

export function scoreMatch(media, candidate) {
  const mediaYear = Number(media?.year) || 0;
  const candYear = Number(candidate?.year) || 0;

  if (mediaYear && candYear && Math.abs(mediaYear - candYear) > 1) {
    return { score: 0, decision: "rejected", reason: "year_mismatch" };
  }

  const targetA = normalizeTitle(media?.title);
  const targetB = normalizeTitle(media?.originalTitle || media?.title);
  const cand = normalizeTitle(candidate?.title);

  let score = 0;

  if (cand && (cand === targetA || cand === targetB)) {
    score += 60;
  } else if (cand && ((targetA && cand.includes(targetA)) || (targetB && cand.includes(targetB)))) {
    score += 40;
  } else if (cand) {
    const sim = Math.max(
      targetA ? jaccardSimilarity(targetA, cand) : 0,
      targetB ? jaccardSimilarity(targetB, cand) : 0
    );
    if (sim >= 0.75) score += 35;
  }

  if (mediaYear && candYear) {
    const diff = Math.abs(mediaYear - candYear);
    if (diff === 0) score += 25;
    else if (diff === 1) score += 10;
  }

  const runtimeMin = Number(media?.runtimeMin) || 0;
  const candMin = Number(candidate?.durationMin) || (Number(candidate?.durationSec) ? Number(candidate.durationSec) / 60 : 0);
  if (runtimeMin && candMin) {
    const ratio = Math.abs(runtimeMin - candMin) / runtimeMin;
    if (ratio <= 0.1) score += 15;
    else if (ratio > 0.25) score -= 20;
    else if (ratio > 0.15) score -= 10;
  }

  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const decision = clamped >= 85 ? "matched" : clamped >= 65 ? "pending_review" : "rejected";
  return { score: clamped, decision, reason: null };
}

export function pickBestCandidate(media, candidates) {
  const valid = (Array.isArray(candidates) ? candidates : []).filter(
    (c) => c && typeof c === "object" && isHttpUrl(c.embedUrl || c.url)
  );
  const scored = valid
    .map((candidate) => ({
      candidate,
      ...scoreMatch(media, candidate),
    }))
    .sort((a, b) => b.score - a.score);

  return {
    best: scored[0] || null,
    scored,
  };
}
