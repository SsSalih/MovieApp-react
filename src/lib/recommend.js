/*
 * Öneri algoritması
 *
 * 1. Her kayıt bir ağırlık alır: yüksek puan ve beğeni artı, düşük puan ve
 *    "bunu önerme" eksi. Eski kayıtların etkisi yavaşça yarıya iner.
 * 2. En güçlü kayıtların tür, anahtar kelime, yönetmen, oyuncu, dönem ve dil
 *    bilgisinden bir zevk profili çıkar.
 * 3. Adaylar, sevdiklerine yakın yapımlardan ve profildeki (ya da seçilen)
 *    türlerin iyilerinden toplanır. Kütüphanendekiler elenir.
 * 4. Adaylar önce ucuz bilgiyle, ilk 40'ı ayrıntılı bilgiyle puanlanır.
 * 5. Liste, birbirinin kopyası filmler art arda gelmeyecek şekilde sıralanır;
 *    aynı seriden en fazla iki film girer.
 */

import { isLatin } from "./tmdb";

// Dizi türleri film türlerine çevrilir; dizilerdeki zevkin filmlere de yansır.
const TV_TO_MOVIE_GENRES = { 10759: [28, 12], 10765: [878, 14], 10768: [10752] };
export const commonGenres = (ids) => [
  ...new Set(ids.flatMap((id) => TV_TO_MOVIE_GENRES[id] || [id])),
];

const WEIGHTS = { genre: 0.27, keyword: 0.18, people: 0.15, era: 0.04, lang: 0.05, seeds: 0.16, quality: 0.15 };
const DAY = 86400000;
const key = (type, id) => `${type}:${id}`;

export function entryWeight(e, now = Date.now()) {
  let w = 0;
  if (e.score) w += ((e.score - 5.5) / 4.5) * 1.2;
  else if (e.watched) w += 0.25;
  if (e.liked) w += 0.8;
  if (e.watchlisted) w += 0.4;
  if (e.dismissed) w -= 0.5;
  const age = Math.max(0, now - new Date(e.updatedAt).getTime()) / DAY;
  return w * (0.5 + 0.5 * 2 ** (-age / 365));
}

export function features(d, type) {
  const crew = d.credits?.crew || [];
  const makers =
    type === "tv" ? d.created_by || [] : crew.filter((c) => c.job === "Director");
  const year = Number((d.release_date || d.first_air_date || "").slice(0, 4));
  const people = new Map();
  (d.credits?.cast || []).slice(0, 6).forEach((p) => people.set(p.id, 0.5));
  makers.forEach((p) => people.set(p.id, 1.2));
  return {
    genre: new Map(commonGenres((d.genres || []).map((g) => g.id)).map((g) => [g, 1])),
    keyword: new Map((d.keywords?.keywords || d.keywords?.results || []).map((k) => [k.id, 1])),
    people,
    era: new Map(year ? [[Math.floor(year / 10), 1]] : []),
    lang: new Map(d.original_language ? [[d.original_language, 1]] : []),
    series: d.belongs_to_collection?.id || null,
    makers: makers.map((p) => ({ id: p.id, name: p.name })),
  };
}

const GROUPS = ["genre", "keyword", "people", "era", "lang"];

export function buildProfile(items) {
  const profile = Object.fromEntries(GROUPS.map((g) => [g, new Map()]));
  for (const { weight, feats } of items) {
    for (const g of GROUPS) {
      for (const [k, v] of feats[g]) profile[g].set(k, (profile[g].get(k) || 0) + weight * v);
    }
  }
  return profile;
}

export function cosine(a, b, scale = () => 1) {
  let dot = 0, na = 0, nb = 0;
  for (const [k, v] of a) na += (v * scale(k)) ** 2;
  for (const [k, v] of b) {
    nb += (v * scale(k)) ** 2;
    if (a.has(k)) dot += a.get(k) * v * scale(k) ** 2;
  }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}

// Az oylu yapımın puanı ortalamaya çekilir.
const quality = (c) => {
  const bayes = (c.votes * c.vote + 300 * 6.5) / (c.votes + 300);
  return Math.max(-1, Math.min(1, (bayes - 6.5) / 2));
};

async function mapLimit(list, limit, fn) {
  const out = new Array(list.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, list.length) }, async () => {
      while (next < list.length) {
        const i = next++;
        out[i] = await fn(list[i]).catch(() => null);
      }
    })
  );
  return out;
}

export function matchesGenres(genreIds, wanted, mode) {
  if (!wanted.length) return true;
  const has = (g) => genreIds.includes(g);
  return mode === "all" ? wanted.every(has) : wanted.some(has);
}

export async function recommend({
  entries, type = "movie", genres = [], mode = "any", limit = 24, tmdb, normalize, now = Date.now(),
}) {
  const weighted = entries
    .map((entry) => ({ entry, weight: entryWeight(entry, now) }))
    .filter((x) => Math.abs(x.weight) > 0.05)
    .sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));
  if (!weighted.some((x) => x.weight > 0)) return [];

  const details = (t, id) => tmdb(`/${t}/${id}`, { append_to_response: "credits,keywords" });
  const list = (path, params) =>
    tmdb(path, params).then((d) => d.results.map((r) => normalize(r, type)));

  // Zevk profili
  const learned = (
    await mapLimit(weighted.slice(0, 40), 8, async (x) => ({
      ...x,
      feats: features(await details(x.entry.mediaType, x.entry.externalApiId), x.entry.mediaType),
    }))
  ).filter(Boolean);
  if (!learned.length) throw new Error("Film bilgileri alınamadı.");
  const profile = buildProfile(learned);

  // Adaylar
  const known = new Set(entries.map((e) => key(e.mediaType, e.externalApiId)));
  const pool = new Map();
  const add = (items, seed) => {
    for (const c of items || []) {
      if (!c.poster || !isLatin(c.title) || known.has(key(type, c.id)) || !matchesGenres(c.genreIds, genres, mode)) continue;
      const found = pool.get(c.id) || { ...c, seeds: [] };
      if (seed && !found.seeds.includes(seed)) found.seeds.push(seed);
      pool.set(c.id, found);
    }
  };

  const seeds = weighted
    .filter((x) => x.weight > 0 && x.entry.mediaType === type)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 12);
  const pages = genres.length ? [1, 2, 3] : [1, 2];
  await mapLimit(
    seeds.flatMap((seed) => pages.map((page) => ({ seed, page }))), 8,
    async ({ seed, page }) => add(await list(`/${type}/${seed.entry.externalApiId}/recommendations`, { page }), seed)
  );

  const topGenres = [...profile.genre].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([g]) => g);
  const fromTv = (g) => Number(Object.keys(TV_TO_MOVIE_GENRES).find((t) => TV_TO_MOVIE_GENRES[t].includes(g)) || g);
  const genreQueries = genres.length
    ? [genres.join(mode === "all" ? "," : "|")]
    : topGenres.map((g) => String(type === "tv" ? fromTv(g) : g));
  const sorts = [
    { sort_by: "popularity.desc", "vote_count.gte": 200 },
    { sort_by: "vote_average.desc", "vote_count.gte": 500 },
  ];
  await mapLimit(
    genreQueries.flatMap((g) => sorts.flatMap((s) => (genres.length ? [1, 2] : [1]).map((page) => ({ ...s, page, with_genres: g })))),
    8, async (params) => add(await list(`/discover/${type}`, params))
  );
  if (type === "movie") {
    const directors = new Map();
    for (const { weight, feats } of learned)
      for (const m of feats.makers) directors.set(m.id, (directors.get(m.id) || 0) + weight);
    const top = [...directors].filter(([, w]) => w > 0.8).sort((a, b) => b[1] - a[1]).slice(0, 3);
    await mapLimit(top, 3, async ([id]) =>
      add(await list("/discover/movie", { with_crew: id, sort_by: "vote_count.desc", "vote_count.gte": 100 })));
  }

  // Her yerde görülen türler (ör. dram) daha az ayırt edicidir.
  const candidates = [...pool.values()];
  const df = new Map();
  for (const c of candidates) for (const g of commonGenres(c.genreIds)) df.set(g, (df.get(g) || 0) + 1);
  const idf = (g) => Math.log(1 + candidates.length / (1 + (df.get(g) || 0)));

  const seedSupport = (c) => 1 - Math.exp(-c.seeds.reduce((s, x) => s + x.weight, 0) / 2);
  const cheap = (c) => {
    const genre = cosine(profile.genre, new Map(commonGenres(c.genreIds).map((g) => [g, 1])), idf);
    return WEIGHTS.genre * genre + WEIGHTS.seeds * seedSupport(c) + WEIGHTS.quality * quality(c);
  };
  const shortlist = candidates
    .map((c) => ({ ...c, rank: cheap(c) }))
    .sort((a, b) => b.rank - a.rank)
    .slice(0, Math.max(40, limit + 16));

  const scored = (
    await mapLimit(shortlist, 8, async (c) => {
      const feats = features(await details(type, c.id), type);
      let rank = WEIGHTS.seeds * seedSupport(c) + WEIGHTS.quality * quality(c);
      for (const g of GROUPS) rank += WEIGHTS[g] * cosine(profile[g], feats[g], g === "genre" ? idf : undefined);
      return { ...c, feats, rank, reason: explain(c, feats, learned) };
    })
  ).filter(Boolean);

  return diversify(scored, limit);
}

function explain(c, feats, learned) {
  const maker = feats.makers.find((m) =>
    learned.some((x) => x.weight > 0.5 && x.feats.makers.some((y) => y.id === m.id)));
  if (maker) return `Sevdiğin isimden: ${maker.name}`;
  const seed = [...c.seeds].sort((a, b) => b.weight - a.weight)[0];
  if (seed) return `Yakını: ${seed.entry.title}`;
  return "Sevdiğin türlerden";
}

// Maksimum marjinal uygunluk: uyum yüksek, listede olanlara benzerlik düşük olsun.
export function diversify(items, limit, lambda = 0.18) {
  const rest = [...items];
  const picked = [];
  while (rest.length && picked.length < limit) {
    let best = -1, bestValue = -Infinity;
    rest.forEach((c, i) => {
      const { series } = c.feats;
      if (series && picked.filter((p) => p.feats.series === series).length >= 2) return;
      const near = picked.slice(-8).reduce((m, p) => Math.max(m,
        0.5 * cosine(p.feats.genre, c.feats.genre) + 0.5 * Math.max(cosine(p.feats.keyword, c.feats.keyword), cosine(p.feats.people, c.feats.people))), 0);
      const value = c.rank - lambda * near;
      if (value > bestValue) { bestValue = value; best = i; }
    });
    if (best < 0) break;
    picked.push(rest.splice(best, 1)[0]);
  }
  return picked;
}
