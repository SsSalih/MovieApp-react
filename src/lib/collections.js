import { normalize, tmdb } from "./tmdb";

// Ana sayfadaki öneri başlıkları. Sıra, sayfadaki sıradır.

const day = (offset = 0) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);
const released = (type, days) => {
  const field = type === "tv" ? "first_air_date" : "primary_release_date";
  return { [`${field}.gte`]: day(-days), [`${field}.lte`]: day() };
};
// Türkiye'deki büyük abonelikler: Netflix, Prime Video, Disney+, HBO Max, TV+, MUBI, Exxen, TOD, tabii
const PLATFORMS = { watch_region: "TR", with_watch_providers: "8|119|337|1899|1904|11|1791|1826|2235", with_watch_monetization_types: "flatrate" };
const ANIMATION = 16;
const CULT = 34117; // TMDB'nin "kült film" etiketi

export const COLLECTIONS = [
  { key: "platform-film", type: "movie", title: "Platformlarda yeni filmler", query: () => ({ ...PLATFORMS, ...released("movie", 180), sort_by: "popularity.desc" }) },
  { key: "platform-dizi", type: "tv", title: "Platformlarda yeni diziler", query: () => ({ ...PLATFORMS, ...released("tv", 180), sort_by: "popularity.desc" }) },
  { key: "iyi-cikis", type: "movie", title: "İyi çıkış yapan filmler", text: "Son bir yılda çıkıp yüksek puan toplayanlar",
    query: () => ({ ...released("movie", 365), "vote_count.gte": 300, "vote_average.gte": 7, sort_by: "popularity.desc" }) },
  { key: "iyi-cikis-dizi", type: "tv", title: "İyi çıkış yapan diziler", text: "Son bir yılda başlayıp yüksek puan toplayanlar",
    query: () => ({ ...released("tv", 365), "vote_count.gte": 80, "vote_average.gte": 7.3, sort_by: "popularity.desc" }) },
  { key: "mutlaka-izle", type: "movie", title: "Mutlaka izle", text: "En az 8.000 oyla TMDB'de en yüksek puanı alan filmler",
    query: () => ({ "vote_count.gte": 8000, sort_by: "vote_average.desc" }) },
  { key: "mutlaka-izle-dizi", type: "tv", title: "Mutlaka izlenecek diziler", text: "En az 3.000 oyla TMDB'de en yüksek puanı alan diziler",
    query: () => ({ "vote_count.gte": 3000, sort_by: "vote_average.desc" }) },
  { key: "cok-begenilen", type: "movie", title: "Son yılların çok beğenilenleri", text: "Son beş yılın en çok oy alan, sevilen filmleri",
    query: () => ({ ...released("movie", 5 * 365), "vote_average.gte": 7.3, sort_by: "vote_count.desc" }) },
  { key: "kult", type: "movie", title: "Kült filmler", query: () => ({ with_keywords: CULT, "vote_average.gte": 6.5, sort_by: "vote_count.desc" }) },
  { key: "animasyon", type: "movie", title: "Animasyonlar", without: "ja", query: () => ({ with_genres: ANIMATION, "vote_count.gte": 200, sort_by: "popularity.desc" }) },
  { key: "anime-dizi", type: "tv", title: "Anime diziler", query: () => ({ with_genres: ANIMATION, with_original_language: "ja", "vote_average.gte": 7.5, sort_by: "vote_count.desc" }) },
  { key: "anime-film", type: "movie", title: "Anime filmler", query: () => ({ with_genres: ANIMATION, with_original_language: "ja", "vote_count.gte": 800, sort_by: "vote_average.desc" }) },
  { key: "yerli", type: "movie", title: "Yerli filmler", query: () => ({ with_original_language: "tr", "vote_count.gte": 80, sort_by: "vote_average.desc" }) },
  { key: "kesfet", type: "movie", title: "Yeni şeyler keşfet", text: "Az bilinen ama sevilen filmler; ana sayfadaki seçki her gün değişir", daily: 20,
    query: () => ({ "vote_count.gte": 300, "vote_count.lte": 1500, "vote_average.gte": 7.2, without_genres: "99,10402,10770", sort_by: "vote_count.desc" }) },
];

// Türkçe adı olmayan ve Latin harfiyle yazılmayan yapımlar listelenmez.
const readable = (m) => m.poster && /\p{Script=Latin}|\d/u.test(m.title) && !/[^\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]/u.test(m.title);

export async function loadCollection(c, page = 1) {
  const d = await tmdb(`/discover/${c.type}`, { ...c.query(), page });
  return {
    pages: d.total_pages,
    items: d.results.map((x) => normalize(x, c.type)).filter((m) => readable(m) && m.lang !== c.without),
  };
}

export const homePage = (c) => (c.daily ? (Math.floor(Date.now() / 864e5) % c.daily) + 1 : 1);
