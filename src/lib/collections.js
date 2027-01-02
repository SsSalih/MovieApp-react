import { tmdb, toList } from "./tmdb";

// Ana sayfadaki öneri başlıkları. Sıra, sayfadaki sıradır.

const day = (offset = 0) => new Date(Date.now() + offset * 864e5).toISOString().slice(0, 10);
const dateField = (type) => (type === "tv" ? "first_air_date" : "primary_release_date");
const between = (type, from, to) => ({ ...(from && { [`${dateField(type)}.gte`]: from }), ...(to && { [`${dateField(type)}.lte`]: to }) });
const released = (type, days) => between(type, day(-days), day());
const years = (type, from, to) => between(type, from && `${from}-01-01`, to && `${to}-12-31`);
// Türkiye'deki abonelikler
const on = (ids) => ({ watch_region: "TR", with_watch_providers: ids, with_watch_monetization_types: "flatrate" });
const PLATFORMS = on("8|119|337|1899|1904|11|1791|1826|2235"); // Netflix, Prime Video, Disney+, HBO Max, TV+, MUBI, Exxen, TOD, tabii

const POPULAR = { sort_by: "popularity.desc" };
const TOP = { sort_by: "vote_average.desc" };
const KNOWN = { sort_by: "vote_count.desc" };

const [ACTION, ADVENTURE, ANIMATION, COMEDY, CRIME, DOCUMENTARY, DRAMA, FAMILY, FANTASY, HORROR, MUSIC, MYSTERY, ROMANCE, SCIFI, TV_MOVIE, THRILLER, WAR, WESTERN]
  = [28, 12, 16, 35, 80, 99, 18, 10751, 14, 27, 10402, 9648, 10749, 878, 10770, 53, 10752, 37];
const TV_ACTION = 10759, TV_SCIFI = 10765;
const NOT_STORY = [DOCUMENTARY, MUSIC, TV_MOVIE].join();

const CULT = 34117; // TMDB'nin "kült film" etiketi
// Kült sinemanın alt türleri: gerçeküstücülük, kara mizah, neo-noir, siberpunk, beden korkusu, B filmi, giallo, spagetti western, grindhouse, absürt, psikedelik
const CULT_LIKE = "9887|10123|207268|12190|283085|11034|361094|156212|11532|309974|184392";

const film = (key, title, text, params, rest) => ({ key, type: "movie", title, text, queries: () => [].concat(params()), ...rest });
const dizi = (key, title, text, params, rest) => ({ ...film(key, title, text, params, rest), type: "tv" });

// daily: ana sayfadaki seçki her gün listenin ilk bu kadar sayfasından birini gösterir.
export const COLLECTIONS = [
  film("platform-film", "Platformlarda yeni filmler", null, () => ({ ...PLATFORMS, ...released("movie", 180), ...POPULAR })),
  dizi("platform-dizi", "Platformlarda yeni diziler", null, () => ({ ...PLATFORMS, ...released("tv", 180), ...POPULAR })),
  dizi("iyi-cikis-dizi", "İyi çıkış yapan diziler", "Son bir yılda başlayıp yüksek puan toplayanlar",
    () => ({ ...released("tv", 365), "vote_count.gte": 80, "vote_average.gte": 7.3, ...POPULAR })),
  film("iyi-cikis", "İyi çıkış yapan filmler", "Son bir yılda çıkıp yüksek puan toplayanlar",
    () => ({ ...released("movie", 365), "vote_count.gte": 300, "vote_average.gte": 7, ...POPULAR })),
  dizi("yeni-bolum-dizi", "Yeni bölümü yayınlananlar", "Son iki haftada bölümü çıkan sevilen diziler", () => ({ "air_date.gte": day(-14), "air_date.lte": day(), without_genres: ANIMATION, "vote_count.gte": 150, "vote_average.gte": 7, ...POPULAR })),
  dizi("disney-dizi", "Disney+'ta sevilen diziler", null, () => ({ ...on("337"), "vote_count.gte": 150, "vote_average.gte": 7.2, ...POPULAR }), { daily: 3 }),
  film("yakinda", "Yakında çıkacak filmler", "Önümüzdeki altı ayın merakla beklenenleri", () => ({ ...between("movie", day(1), day(180)), ...POPULAR })),
  dizi("netflix-dizi", "Netflix'te sevilen diziler", null, () => ({ ...on("8"), "vote_count.gte": 200, "vote_average.gte": 7.3, ...POPULAR }), { daily: 3 }),
  dizi("yakinda-dizi", "Yakında başlayacak diziler", "Önümüzdeki altı ayın yeni dizileri", () => ({ ...between("tv", day(1), day(180)), ...POPULAR })),
  film("netflix-film", "Netflix'te sevilen filmler", null, () => ({ ...on("8"), "vote_count.gte": 500, "vote_average.gte": 6.8, ...POPULAR }), { daily: 3 }),
  dizi("yerli-platform-dizi", "Yerli platform dizileri", "Exxen, tabii, TOD ve TV+'tan", () => ({ ...on("1791|2235|1826|1904"), with_original_language: "tr", ...POPULAR })),
  dizi("mutlaka-izle-dizi", "Mutlaka izlenecek diziler", "En az 3.000 oyla TMDB'de en yüksek puanı alan diziler", () => ({ "vote_count.gte": 3000, ...TOP })),
  film("mutlaka-izle", "Mutlaka izle", "En az 8.000 oyla TMDB'de en yüksek puanı alan filmler", () => ({ "vote_count.gte": 8000, ...TOP })),
  dizi("gizem-dizi", "Gizem dizileri", "Her bölümü yeni bir soru", () => ({ with_genres: MYSTERY, without_genres: ANIMATION, "vote_count.gte": 200, "vote_average.gte": 7.5, ...KNOWN }), { daily: 6 }),
  dizi("dedektif-dizi", "Dedektifler iş başında", null, () => ({ with_keywords: "703|15167|268067", without_genres: ANIMATION, "vote_count.gte": 80, "vote_average.gte": 7.2, ...KNOWN }), { daily: 6 }),
  film("prime-film", "Prime Video'da sevilen filmler", null, () => ({ ...on("119"), "vote_count.gte": 500, "vote_average.gte": 6.8, ...POPULAR }), { daily: 3 }),
  dizi("prime-dizi", "Prime Video'da sevilen diziler", null, () => ({ ...on("119"), "vote_count.gte": 100, "vote_average.gte": 7.2, ...POPULAR })),
  dizi("gercek-dizi", "Gerçek olaylardan diziler", null, () => ({ with_keywords: "9672", without_genres: ANIMATION, "vote_count.gte": 60, "vote_average.gte": 7.2, ...KNOWN }), { daily: 3 }),
  film("hbo-film", "HBO Max'te sevilen filmler", null, () => ({ ...on("1899"), "vote_count.gte": 500, "vote_average.gte": 6.8, ...POPULAR }), { daily: 3 }),
  dizi("psikolojik-dizi", "Psikolojik gerilim ve komplo dizileri", null, () => ({ with_keywords: "12565|10410", without_genres: ANIMATION, "vote_count.gte": 60, "vote_average.gte": 7, ...KNOWN }), { daily: 3 }),
  dizi("hbo-dizi", "HBO Max'te sevilen diziler", null, () => ({ ...on("1899"), "vote_count.gte": 100, "vote_average.gte": 7.3, ...POPULAR })),
  film("disney-film", "Disney+'ta sevilen filmler", null, () => ({ ...on("337"), "vote_count.gte": 500, "vote_average.gte": 6.8, ...POPULAR }), { daily: 3 }),
  dizi("tarihi-dizi", "Tarihi diziler", "Saraylar, savaşlar, eski dünyalar", () => ({ with_keywords: "15060|192772|161257", without_genres: ANIMATION, "vote_count.gte": 60, "vote_average.gte": 7.3, ...KNOWN }), { daily: 5 }),
  dizi("romantik-dizi", "Romantik diziler", null, () => ({ with_keywords: "9840", without_genres: ANIMATION, "vote_count.gte": 80, "vote_average.gte": 7.5, ...KNOWN }), { daily: 5 }),
  film("mubi", "MUBI'de sevilen filmler", null, () => ({ ...on("11"), "vote_count.gte": 100, "vote_average.gte": 6.8, ...POPULAR })),
  dizi("suc-dizi", "Suç ve polisiye dizileri", null, () => ({ with_genres: CRIME, without_genres: ANIMATION, "vote_count.gte": 300, "vote_average.gte": 7.8, ...KNOWN }), { daily: 4 }),
  dizi("dogaustu-dizi", "Vampirler, cadılar ve doğaüstü", null, () => ({ with_keywords: "3133|616|6152", without_genres: ANIMATION, "vote_count.gte": 80, "vote_average.gte": 7.2, ...KNOWN }), { daily: 5 }),
  film("kult", "Kült filmler", "Kült klasikler, ardından kara mizah, neo-noir ve gerçeküstü sinemanın sevilenleri", () => [
    { with_keywords: CULT, "vote_count.gte": 30, "with_runtime.gte": 60, ...KNOWN },
    { with_keywords: CULT_LIKE, without_keywords: CULT, ...years("movie", null, 2015), "vote_count.gte": 120, "vote_count.lte": 6000, "vote_average.gte": 6.4, "with_runtime.gte": 60, ...KNOWN },
  ], { daily: 10 }),
  dizi("distopya-dizi", "Distopya, kıyamet ve zombi dizileri", null, () => ({ with_keywords: "4565|4458|12377", without_genres: ANIMATION, "vote_count.gte": 80, "vote_average.gte": 7, ...KNOWN }), { daily: 2 }),
  dizi("mini-dizi", "Bir hafta sonunda biten mini diziler", null, () => ({ with_type: 2, "vote_count.gte": 200, "vote_average.gte": 7.5, ...KNOWN }), { daily: 4 }),
  film("cok-begenilen", "Son yılların çok beğenilenleri", "Son beş yılın en çok oy alan, sevilen filmleri",
    () => ({ ...released("movie", 5 * 365), "vote_average.gte": 7.3, ...KNOWN })),
  dizi("zaman-dizi", "Zaman yolculuğu ve paralel evren dizileri", null, () => ({ with_keywords: "4379|33465", without_genres: ANIMATION, "vote_count.gte": 60, "vote_average.gte": 7, ...KNOWN }), { daily: 3 }),
  dizi("genclik-dizi", "Lise ve gençlik dizileri", null, () => ({ with_keywords: "6270|10683", without_genres: ANIMATION, "vote_count.gte": 100, "vote_average.gte": 7.3, ...KNOWN }), { daily: 5 }),
  film("ters-kose", "Ters köşe yapan gerilimler", "Gizem ve gerilimi sonuna kadar taşıyanlar",
    () => ({ with_genres: [THRILLER, MYSTERY].join(), "vote_count.gte": 1000, "vote_average.gte": 7, ...KNOWN }), { daily: 5 }),
  dizi("bilimkurgu-dizi", "Bilim kurgu ve fantastik diziler", null, () => ({ with_genres: TV_SCIFI, without_genres: ANIMATION, "vote_count.gte": 300, "vote_average.gte": 7.6, ...KNOWN }), { daily: 5 }),
  dizi("kahraman-dizi", "Süper kahraman dizileri", null, () => ({ with_keywords: "9715|155030", without_genres: ANIMATION, "vote_count.gte": 80, "vote_average.gte": 6.8, ...KNOWN }), { daily: 3 }),
  film("gercek-hikaye", "Gerçek hikâyeden uyarlananlar", null, () => ({ with_keywords: 9672, "vote_count.gte": 500, "vote_average.gte": 7, ...KNOWN }), { daily: 8 }),
  dizi("uzay-dizi", "Uzay ve uzaylı dizileri", null, () => ({ with_keywords: "9882|3801|3388|9951", without_genres: ANIMATION, "vote_count.gte": 80, "vote_average.gte": 7, ...KNOWN }), { daily: 3 }),
  dizi("komedi-dizi", "Komedi dizileri", null, () => ({ with_genres: COMEDY, without_genres: ANIMATION, "vote_count.gte": 200, "vote_average.gte": 7.6, ...KNOWN }), { daily: 5 }),
  film("bilimkurgu", "Bilim kurgunun iyileri", null, () => ({ with_genres: SCIFI, without_genres: ANIMATION, "vote_count.gte": 1000, "vote_average.gte": 7, ...KNOWN }), { daily: 6 }),
  dizi("hastane-dizi", "Hastane dizileri", null, () => ({ with_keywords: "11612|258786", without_genres: ANIMATION, "vote_count.gte": 40, "vote_average.gte": 7, ...KNOWN }), { daily: 2 }),
  dizi("hukuk-dizi", "Mahkeme ve avukat dizileri", null, () => ({ with_keywords: "10909|33519|214780", without_genres: ANIMATION, "vote_count.gte": 40, "vote_average.gte": 7, ...KNOWN }), { daily: 3 }),
  film("zaman-yolculugu", "Zaman yolculuğu", null, () => ({ with_keywords: 4379, "vote_count.gte": 200, "vote_average.gte": 6.3, ...KNOWN }), { daily: 4 }),
  dizi("aksiyon-dizi", "Aksiyon ve macera dizileri", null, () => ({ with_genres: TV_ACTION, without_genres: ANIMATION, "vote_count.gte": 300, "vote_average.gte": 7.5, ...KNOWN }), { daily: 4 }),
  dizi("mafya-dizi", "Mafya, kartel ve hapishane dizileri", null, () => ({ with_keywords: "10391|10175|378", without_genres: ANIMATION, "vote_count.gte": 50, "vote_average.gte": 7.2, ...KNOWN }), { daily: 2 }),
  film("distopya", "Distopya ve kıyamet sonrası", null, () => ({ with_keywords: "4565|4458", "vote_count.gte": 300, "vote_average.gte": 6.3, ...KNOWN }), { daily: 6 }),
  dizi("seri-katil-dizi", "Seri katil dizileri", null, () => ({ with_keywords: "10714", without_genres: ANIMATION, "vote_count.gte": 60, "vote_average.gte": 7, ...KNOWN }), { daily: 3 }),
  dizi("anime-dizi", "Anime diziler", null, () => ({ with_genres: ANIMATION, with_original_language: "ja", "vote_average.gte": 7.5, ...KNOWN })),
  film("korku", "Geceye korku", "Puanı yüksek korku filmleri", () => ({ with_genres: HORROR, "vote_count.gte": 500, "vote_average.gte": 6.7, ...KNOWN }), { daily: 8 }),
  dizi("casus-dizi", "Casusluk ve siyaset dizileri", null, () => ({ with_keywords: "470|6078", without_genres: ANIMATION, "vote_count.gte": 50, "vote_average.gte": 7.2, ...KNOWN }), { daily: 3 }),
  film("komedi", "Kafa dağıtan komediler", null, () => ({ with_genres: COMEDY, without_genres: [ANIMATION, DRAMA, HORROR].join(), "vote_count.gte": 800, "vote_average.gte": 6.6, ...KNOWN }), { daily: 8 }),
  dizi("sitcom", "Sitcomlar", "20 dakikalık keyif", () => ({ with_keywords: "193171", without_genres: ANIMATION, "vote_count.gte": 60, "vote_average.gte": 7, ...KNOWN }), { daily: 8 }),
  film("romantik", "Romantik filmler", null, () => ({ with_genres: ROMANCE, without_genres: ANIMATION, "vote_count.gte": 800, "vote_average.gte": 7, ...KNOWN }), { daily: 8 }),
  dizi("animasyon-dizi", "Animasyon diziler", "Anime dışındaki sevilen çizgi diziler", () => ({ with_genres: ANIMATION, "vote_count.gte": 200, "vote_average.gte": 7.3, ...KNOWN }), { without: "ja" }),
  film("aksiyon", "Nefes kesen aksiyon", null, () => ({ with_genres: ACTION, without_genres: ANIMATION, "vote_count.gte": 2000, "vote_average.gte": 7, ...KNOWN }), { daily: 7 }),
  dizi("kara-mizah-dizi", "Kara mizah dizileri", null, () => ({ with_keywords: "10123", without_genres: ANIMATION, "vote_count.gte": 60, "vote_average.gte": 7.3, ...KNOWN }), { daily: 3 }),
  film("soygun", "Soygun filmleri", null, () => ({ with_keywords: "10051|191845", "vote_count.gte": 200, "vote_average.gte": 6.3, ...KNOWN }), { daily: 4 }),
  dizi("is-yeri-dizi", "İş yeri komedileri", null, () => ({ with_keywords: "210605", without_genres: ANIMATION, "vote_count.gte": 50, "vote_average.gte": 7, ...KNOWN }), { daily: 2 }),
  film("mafya", "Mafya ve suç dünyası", null, () => ({ with_keywords: "10391|155538", "vote_count.gte": 100, "vote_average.gte": 6.5, ...KNOWN })),
  dizi("yerli-dizi", "Yerli diziler", null, () => ({ with_original_language: "tr", "vote_count.gte": 15, ...KNOWN })),
  film("seri-katil", "Seri katilin izinde", null, () => ({ with_keywords: 10714, "vote_count.gte": 300, "vote_average.gte": 6.5, ...KNOWN }), { daily: 5 }),
  dizi("kasaba-dizi", "Küçük kasaba, büyük sırlar", null, () => ({ with_keywords: "1415", without_genres: ANIMATION, "vote_count.gte": 50, "vote_average.gte": 7, ...KNOWN }), { daily: 3 }),
  film("savas", "Savaş filmleri", null, () => ({ with_genres: WAR, "vote_count.gte": 400, "vote_average.gte": 7, ...KNOWN }), { daily: 6 }),
  dizi("hayatta-kalma-dizi", "Hayatta kalma dizileri", null, () => ({ with_keywords: "10349", without_genres: ANIMATION, "vote_count.gte": 60, "vote_average.gte": 7, ...KNOWN }), { daily: 2 }),
  film("fantastik", "Fantastik dünyalar", null, () => ({ with_genres: [FANTASY, ADVENTURE].join(), without_genres: ANIMATION, "vote_count.gte": 1000, "vote_average.gte": 6.7, ...KNOWN }), { daily: 4 }),
  dizi("kore-dizi", "Kore dizileri", null, () => ({ with_original_language: "ko", with_genres: DRAMA, "vote_count.gte": 80, "vote_average.gte": 7.8, ...KNOWN })),
  film("western", "Vahşi Batı", null, () => ({ with_genres: WESTERN, "vote_count.gte": 200, "vote_average.gte": 6.8, ...KNOWN }), { daily: 4 }),
  dizi("antoloji-dizi", "Antoloji diziler", "Her bölümü ya da sezonu ayrı hikâye", () => ({ with_keywords: "9706|250593", without_genres: ANIMATION, "vote_count.gte": 50, "vote_average.gte": 7, ...KNOWN }), { daily: 3 }),
  film("animasyon", "Animasyonlar", null, () => ({ with_genres: ANIMATION, "vote_count.gte": 200, ...POPULAR }), { without: "ja" }),
  dizi("yapay-zeka-dizi", "Yapay zekâ ve robot dizileri", null, () => ({ with_keywords: "310", without_genres: ANIMATION, "vote_count.gte": 40, "vote_average.gte": 6.8, ...KNOWN })),
  film("aile", "Ailece izlenecekler", null, () => ({ with_genres: FAMILY, without_genres: ANIMATION, "vote_count.gte": 500, "vote_average.gte": 6.5, ...KNOWN }), { daily: 6 }),
  dizi("ingiliz-dizi", "İngiliz dizileri", null, () => ({ with_origin_country: "GB", "vote_count.gte": 150, "vote_average.gte": 7.5, ...KNOWN }), { daily: 4 }),
  film("anime-film", "Anime filmler", null, () => ({ with_genres: ANIMATION, with_original_language: "ja", "vote_count.gte": 800, ...TOP })),
  dizi("uyarlama-dizi", "Kitaptan uyarlanan diziler", null, () => ({ with_keywords: "818", without_genres: ANIMATION, "vote_count.gte": 150, "vote_average.gte": 7.4, ...KNOWN }), { daily: 10 }),
  film("yerli", "Yerli filmler", null, () => ({ with_original_language: "tr", "vote_count.gte": 80, ...TOP })),
  dizi("aile-dizi", "Ailece izlenecek diziler", null, () => ({ with_genres: FAMILY, without_genres: ANIMATION, "vote_count.gte": 80, "vote_average.gte": 7.2, ...KNOWN }), { daily: 5 }),
  film("kore", "Kore sineması", null, () => ({ with_original_language: "ko", "vote_count.gte": 150, "vote_average.gte": 7, ...KNOWN })),
  dizi("belgesel-dizi", "Belgesel diziler", null, () => ({ with_genres: DOCUMENTARY, "vote_count.gte": 50, "vote_average.gte": 7.3, ...KNOWN })),
  film("fransiz", "Fransız sineması", null, () => ({ with_original_language: "fr", "vote_count.gte": 300, "vote_average.gte": 7, ...KNOWN }), { daily: 5 }),
  dizi("ispanyol-dizi", "İspanyolca diziler", "İspanya ve Latin Amerika'dan", () => ({ with_original_language: "es", without_genres: ANIMATION, "vote_count.gte": 100, "vote_average.gte": 7.3, ...KNOWN }), { daily: 4 }),
  film("italyan", "İtalyan sineması", null, () => ({ with_original_language: "it", "vote_count.gte": 200, "vote_average.gte": 7, ...KNOWN }), { daily: 4 }),
  dizi("iskandinav-dizi", "İskandinav dizileri", "Kuzeyin soğuk polisiyeleri ve dramaları", () => ({ with_original_language: "sv|da|no|is|fi", without_genres: ANIMATION, "vote_count.gte": 25, "vote_average.gte": 7, ...KNOWN }), { daily: 3 }),
  film("ispanyolca", "İspanyolca filmler", "İspanya ve Latin Amerika'dan", () => ({ with_original_language: "es", "vote_count.gte": 200, "vote_average.gte": 7, ...KNOWN }), { daily: 4 }),
  dizi("kesfet-dizi", "Gözden kaçan diziler", "Az bilinen ama sevilen diziler",
    () => ({ "vote_count.gte": 80, "vote_count.lte": 400, "vote_average.gte": 7.8, without_genres: [ANIMATION, 10763, 10764, 10767].join(), ...KNOWN }), { daily: 15 }),
  film("japon", "Japon sineması", "Anime dışındaki filmler", () => ({ with_original_language: "ja", without_genres: ANIMATION, "vote_count.gte": 100, "vote_average.gte": 7, ...KNOWN }), { daily: 3 }),
  dizi("fransiz-dizi", "Fransız dizileri", null, () => ({ with_original_language: "fr", without_genres: ANIMATION, "vote_count.gte": 40, "vote_average.gte": 7, ...KNOWN }), { daily: 3 }),
  film("klasik", "Sinema klasikleri", "1970'ten önce çekilen başyapıtlar", () => ({ ...years("movie", null, 1969), "vote_count.gte": 400, "vote_average.gte": 7.5, ...KNOWN }), { daily: 8 }),
  dizi("alman-dizi", "Alman dizileri", null, () => ({ with_original_language: "de", without_genres: ANIMATION, "vote_count.gte": 25, "vote_average.gte": 7, ...KNOWN }), { daily: 2 }),
  film("seksenler", "80'lerden unutulmayanlar", null, () => ({ ...years("movie", 1980, 1989), "vote_count.gte": 500, "vote_average.gte": 6.8, ...KNOWN }), { daily: 7 }),
  dizi("italyan-dizi", "İtalyan dizileri", null, () => ({ with_original_language: "it", without_genres: ANIMATION, "vote_count.gte": 20, "vote_average.gte": 7, ...KNOWN }), { daily: 2 }),
  film("doksanlar", "90'ların efsaneleri", null, () => ({ ...years("movie", 1990, 1999), "vote_count.gte": 800, "vote_average.gte": 7, ...KNOWN }), { daily: 8 }),
  dizi("japon-dizi", "Japon dizileri", "Anime dışındaki diziler", () => ({ with_original_language: "ja", without_genres: ANIMATION, "vote_count.gte": 15, "vote_average.gte": 7.2, ...KNOWN })),
  film("ikibinler", "2000'lerin sevilenleri", null, () => ({ ...years("movie", 2000, 2009), "vote_count.gte": 1000, "vote_average.gte": 7, ...KNOWN }), { daily: 10 }),
  dizi("doksanlar-dizi", "90'ların ve öncesinin dizileri", null, () => ({ ...years("tv", null, 1999), without_genres: ANIMATION, "vote_count.gte": 100, "vote_average.gte": 7.3, ...KNOWN }), { daily: 6 }),
  film("kisa", "Kısa süren filmler", "Vakti az olana, bir buçuk saat civarı", () => ({ "with_runtime.gte": 60, "with_runtime.lte": 90, without_genres: [ANIMATION, NOT_STORY].join(), "vote_count.gte": 300, "vote_average.gte": 6.7, ...KNOWN }), { daily: 6 }),
  dizi("ikibinler-dizi", "2000'lerin dizileri", null, () => ({ ...years("tv", 2000, 2009), without_genres: ANIMATION, "vote_count.gte": 150, "vote_average.gte": 7.5, ...KNOWN }), { daily: 6 }),
  film("uzun", "Uzun ve görkemli", "Yaklaşık iki buçuk saat ve üstü büyük hikâyeler", () => ({ "with_runtime.gte": 150, "with_runtime.lte": 300, without_genres: NOT_STORY, "vote_count.gte": 500, "vote_average.gte": 7.3, ...KNOWN }), { daily: 6 }),
  dizi("onlar-dizi", "2010'ların dizileri", null, () => ({ ...years("tv", 2010, 2019), without_genres: ANIMATION, "vote_count.gte": 500, "vote_average.gte": 7.9, ...KNOWN }), { daily: 8 }),
  film("belgesel", "Belgeseller", null, () => ({ with_genres: DOCUMENTARY, without_genres: MUSIC, "vote_count.gte": 100, "vote_average.gte": 7.2, ...KNOWN }), { daily: 4 }),
  dizi("gercek-suc-dizi", "Gerçek suç belgeselleri", null, () => ({ with_genres: DOCUMENTARY, with_keywords: "33722", without_genres: ANIMATION, "vote_count.gte": 15, "vote_average.gte": 6.8, ...KNOWN }), { daily: 2 }),
  film("muzik", "Müzik dolu filmler", null, () => ({ with_genres: MUSIC, without_genres: [ANIMATION, DOCUMENTARY].join(), "vote_count.gte": 300, "vote_average.gte": 6.8, ...KNOWN }), { daily: 4 }),
  dizi("doga-dizi", "Doğa ve gezegen belgeselleri", null, () => ({ with_genres: DOCUMENTARY, with_keywords: "18330|221355", without_genres: ANIMATION, "vote_count.gte": 10, "vote_average.gte": 7.3, ...KNOWN })),
  film("kesfet", "Yeni şeyler keşfet", "Az bilinen ama sevilen filmler; ana sayfadaki seçki her gün değişir",
    () => ({ "vote_count.gte": 300, "vote_count.lte": 1500, "vote_average.gte": 7.2, without_genres: NOT_STORY, ...KNOWN }), { daily: 20 }),
  dizi("mutfak-dizi", "Mutfaktan", "Yemek yarışmaları, şefler ve restoranlar", () => ({ with_keywords: "1918", without_genres: ANIMATION, "vote_count.gte": 10, "vote_average.gte": 6.8, ...KNOWN })),
];

// Birden çok sorgusu olan listede sorgular art arda sayfalanır: biri bitince öbürü başlar.
export async function loadCollection(c, page = 1) {
  const queries = c.queries();
  const get = (q, p) => tmdb(`/discover/${c.type}`, { ...q, page: p });
  const totals = queries.length > 1 ? (await Promise.all(queries.map((q) => get(q, 1)))).map((d) => d.total_pages) : [];
  let index = 0, local = page;
  while (index < queries.length - 1 && local > totals[index]) local -= totals[index++];
  const d = await get(queries[index], local);
  return {
    pages: totals.length ? totals.reduce((a, b) => a + b) : d.total_pages,
    items: toList(d.results, c.type).filter((m) => m.poster && m.lang !== c.without),
  };
}

// Ana sayfa seçkisi. Günün sayfasında az yapım kaldıysa ilk sayfa kullanılır.
// shown: yapım -> ilk göründüğü satır. Üstteki satırlarda görünenler sona kayar, böylece satırlar birbirini tekrarlamaz.
export async function loadHome(c, shown, hidden) {
  const visible = async (page) => (await loadCollection(c, page)).items.filter((m) => !hidden.has(`${m.type}${m.id}`));
  const today = c.daily ? (Math.floor(Date.now() / 864e5) % c.daily) + 1 : 1;
  let items = await visible(today);
  if (today > 1 && items.length < 8) items = await visible(1);
  const repeated = (m) => (shown.get(`${m.type}${m.id}`) ?? c.key) !== c.key;
  items = [...items.filter((m) => !repeated(m)), ...items.filter(repeated)];
  for (const m of items.slice(0, 8)) if (!repeated(m)) shown.set(`${m.type}${m.id}`, c.key);
  return items;
}

// "Bunu sevdiğin için" satırlarının çıkış noktası: en son beğenilen ya da 8 ve üstü puan alan yapımlar.
export const favorites = (entries, limit = 3) => entries
  .filter((e) => !e.dismissed && (e.liked || e.score >= 8))
  .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  .slice(0, limit);

export const loadSimilar = (e) => tmdb(`/${e.mediaType}/${e.externalApiId}/recommendations`)
  .then((d) => toList(d.results, e.mediaType).filter((m) => m.poster));
