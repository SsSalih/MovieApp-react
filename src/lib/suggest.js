import { isLatin, tmdb } from "./tmdb";

/* Arama önerileri. TMDB kısa sözcükleri tam kelime sayar ("for" yazınca Forrest Gump gelmez);
   bu yüzden en bilinen yapımlar cihazda tutulur ve baş harflerine göre burada aranır. */

const KEY = "popularTitles";
const WEEK = 7 * 864e5;
const PAGES = { movie: 35, tv: 15 }; // sayfa başına 20 yapım

export const fold = (s) => String(s || "").toLocaleLowerCase("tr").replace(/ı/g, "i").normalize("NFD")
  .replace(/\p{M}/gu, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

const toTitle = (x, type) => ({
  type,
  id: x.id,
  title: x.title || x.name,
  original: x.original_title || x.original_name,
  year: (x.release_date || x.first_air_date || "").slice(0, 4),
  poster: x.poster_path,
  votes: x.vote_count || 0,
});

let index = [];
let loading = null;

// Arama kutusuna ilk girildiğinde çağrılır; liste haftada bir yenilenir.
export function prepareIndex() {
  loading ??= load().catch(() => { loading = null; });
  return loading;
}

async function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (Array.isArray(saved?.items)) index = saved.items;
    if (index.length && Date.now() - saved.at < WEEK) return;
  } catch { /* bozuk kayıt yeniden oluşturulur */ }
  const jobs = Object.entries(PAGES).flatMap(([type, n]) => Array.from({ length: n }, (_, i) => [type, i + 1]));
  const fresh = [];
  while (jobs.length) {
    const pages = await Promise.all(jobs.splice(0, 10).map(([type, page]) =>
      tmdb(`/discover/${type}`, { sort_by: "vote_count.desc", page }).then((d) => d.results.map((x) => toTitle(x, type)))));
    fresh.push(...pages.flat());
    if (fresh.length > index.length) index = fresh;
  }
  index = fresh;
  try { localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), items: fresh })); } catch { /* yer yoksa yalnızca bu oturumda kalır */ }
}

function closeness(text, q) {
  const t = fold(text);
  if (t === q) return 2.5;
  if (t.startsWith(q)) return 2;
  return ` ${t}`.includes(` ${q}`) ? 1 : 0;
}

// Adı yazılanla başlayanlar ve çok bilinenler öne geçer.
function rank(items, q, limit) {
  const best = new Map();
  for (const m of items) {
    if (!isLatin(m.title)) continue;
    const match = Math.max(closeness(m.title, q), closeness(m.original, q));
    if (match) best.set(`${m.type}${m.id}`, { ...m, score: match + Math.log10(m.votes + 1) });
  }
  return [...best.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

export const suggestLocal = (query, limit = 7) => {
  const q = fold(query);
  return q ? rank(index, q, limit) : [];
};

export async function suggestRemote(query, limit = 7) {
  const q = fold(query);
  if (q.length < 2) return { titles: suggestLocal(query, limit), people: [] };
  const find = (kind) => tmdb(`/search/${kind}`, { query: query.trim() }).then((d) => d.results).catch(() => []);
  const [movies, shows, persons] = await Promise.all([find("movie"), find("tv"), q.length > 2 ? find("person") : []]);
  const found = [...movies.map((x) => toTitle(x, "movie")), ...shows.map((x) => toTitle(x, "tv"))];
  return {
    titles: rank([...found, ...index], q, limit),
    people: persons.filter((p) => p.profile_path && closeness(p.name, q)).sort((a, b) => b.popularity - a.popularity).slice(0, 2)
      .map((p) => ({ type: "person", id: p.id, title: p.name, poster: p.profile_path })),
  };
}
