const API = "https://api.themoviedb.org/3";
const KEY = "135659214988aec301827191f27aa1e2";

const cache = new Map();

// Aynı istek oturum boyunca bir kez yapılır.
export function tmdb(path, params = {}) {
  const qs = new URLSearchParams({ api_key: KEY, language: "tr-TR", ...params });
  const url = `${API}${path}?${qs}`;
  if (!cache.has(url)) {
    const request = fetch(url).then((r) => {
      if (!r.ok) throw new Error("Film veritabanına (TMDB) ulaşılamadı.");
      return r.json();
    });
    request.catch(() => cache.delete(url));
    cache.set(url, request);
  }
  return cache.get(url);
}

export const img = (path, size = "w342") =>
  path ? `https://image.tmdb.org/t/p/${size}${path}` : null;

export const linkTo = (type, id) => `/${type === "tv" ? "tvseries" : "movies"}/${id}`;

// TMDB'nin film ve dizi nesnelerini tek biçime getirir.
export function normalize(item, type) {
  const date = item.release_date || item.first_air_date || "";
  return {
    type,
    id: item.id,
    title: item.title || item.name,
    poster: item.poster_path || null,
    backdrop: item.backdrop_path || null,
    year: date ? Number(date.slice(0, 4)) : null,
    genreIds: item.genre_ids || (item.genres || []).map((g) => g.id),
    vote: item.vote_average || 0,
    votes: item.vote_count || 0,
    lang: item.original_language,
    overview: item.overview || "",
  };
}

// Adı Latin harfiyle yazılmayan (Japonca, Korece, Kiril vb.) yapımlar uygulamada listelenmez.
export const isLatin = (title) => /\p{Script=Latin}|\d/u.test(title || "")
  && !/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(title);

export const toList = (results, type) => results.map((x) => normalize(x, type)).filter((m) => isLatin(m.title));

export const getGenres = (type) => tmdb(`/genre/${type}/list`).then((d) => d.genres);
