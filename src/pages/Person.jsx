import { useEffect, useState } from "react";
import { useParams, useSearchParams } from "react-router";
import { Grid } from "../components/Media";
import { Empty, ErrorBox, Loading, Segmented } from "../components/Ui";
import { img, isLatin, normalize, tmdb } from "../lib/tmdb";
import { useAsync } from "../lib/useAsync";

const TALK_NEWS = [10767, 10763];
const AS_SELF = /^(self|himself|herself|themselves|kendisi)\b/i;
const SORTS = {
  popular: ["En bilinen", (a, b) => b.votes - a.votes],
  new: ["En yeni", (a, b) => (b.year || 0) - (a.year || 0) || b.votes - a.votes],
  old: ["En eski", (a, b) => (a.year || 9999) - (b.year || 9999) || b.votes - a.votes],
};

const listed = (c) => isLatin(c.title || c.name);

const JOBS = { Director: "Yönetmen", Creator: "Yaratıcı", "Series Director": "Yönetmen", "Co-Director": "Yardımcı yönetmen" };

// Aynı yapımdaki birden çok görev tek kartta birleşir.
function toMade(crew) {
  const made = new Map();
  for (const c of crew) {
    const job = Object.hasOwn(JOBS, c.job || "") && JOBS[c.job];
    if (!job) continue;
    const key = `${c.media_type}${c.id}`;
    const item = made.get(key) || { ...normalize(c, c.media_type), jobs: [] };
    if (!item.jobs.includes(job)) item.jobs.push(job);
    made.set(key, item);
  }
  return [...made.values()].map((m) => ({ ...m, reason: m.jobs.join(", ") }));
}

// Konuk olduğu programlar sayılmaz; aynı yapımdaki birden çok rol tek kartta birleşir.
function toRoles(cast) {
  const roles = new Map();
  for (const c of cast) {
    if (AS_SELF.test(c.character || "") || c.genre_ids?.some((g) => TALK_NEWS.includes(g))) continue;
    const key = `${c.media_type}${c.id}`;
    const role = roles.get(key) || { ...normalize(c, c.media_type), characters: [] };
    if (c.character && !role.characters.includes(c.character)) role.characters.push(c.character);
    roles.set(key, role);
  }
  return [...roles.values()].map((r) => ({ ...r, reason: r.characters.join(", ") }));
}

function age(from, to) {
  const [y, m, d] = from.split("-").map(Number);
  const [y2, m2, d2] = to.split("-").map(Number);
  return y2 - y - (m2 < m || (m2 === m && d2 < d) ? 1 : 0);
}

const longDate = (date) => new Date(`${date}T00:00:00`).toLocaleDateString("tr", { day: "numeric", month: "long", year: "numeric" });

export default function Person() {
  const { id } = useParams();
  const [params, setParams] = useSearchParams();
  const [more, setMore] = useState(false);
  const { loading, data: p, error } = useAsync(() => tmdb(`/person/${id}`, { append_to_response: "combined_credits" }), [id]);

  useEffect(() => { if (p) document.title = `${p.name} | Movie App`; }, [p]);

  if (error) return <div className="wrap page"><ErrorBox message={error} /></div>;
  if (loading || !p) return <Loading />;

  const type = ["movie", "tv"].includes(params.get("type")) ? params.get("type") : "all";
  const sort = Object.hasOwn(SORTS, params.get("sort") || "") ? params.get("sort") : "popular";
  const acted = toRoles(p.combined_credits.cast.filter(listed));
  const made = toMade(p.combined_credits.crew.filter(listed));
  // Adresteki bölüm boşsa kişinin asıl işi gösterilir.
  const usual = made.length && (p.known_for_department !== "Acting" || !acted.length) ? "made" : "acted";
  const asked = params.get("role");
  const role = (asked === "made" && made.length) || (asked === "acted" && acted.length) ? asked : usual;
  const set = (patch) => {
    const next = { role, type, sort, ...patch };
    setParams(Object.fromEntries(Object.entries(next).filter(([k, v]) => v !== "all" && v !== "popular" && !(k === "role" && v === usual))), { replace: true, preventScrollReset: true });
  };
  const roles = role === "made" ? made : acted;
  const count = (t) => roles.filter((r) => r.type === t).length;
  const shown = roles.filter((r) => type === "all" || r.type === type).sort(SORTS[sort][1]);
  const today = new Date().toLocaleDateString("sv");
  const facts = [
    p.birthday && `Doğum: ${longDate(p.birthday)}${p.deathday ? "" : ` (${age(p.birthday, today)} yaşında)`}`,
    p.deathday && `Ölüm: ${longDate(p.deathday)}${p.birthday ? ` (${age(p.birthday, p.deathday)} yaşında)` : ""}`,
    p.place_of_birth,
  ].filter(Boolean);
  const long = p.biography?.length > 420;

  return (
    <div className="wrap page">
      <div className="person">
        {p.profile_path ? <img src={img(p.profile_path, "w342")} alt={p.name} /> : <span className="noface"><i className="bi bi-person" aria-hidden="true" /></span>}
        <div>
          <h1>{p.name}</h1>
          {facts.length > 0 && <p className="facts muted">{facts.map((f) => <span key={f}>{f}</span>)}</p>}
          {p.biography && <p className={`bio ${long && !more ? "bio-short" : ""}`}>{p.biography}</p>}
          {long && <button type="button" className="link" aria-expanded={more} onClick={() => setMore((v) => !v)}>{more ? "Daha az göster" : "Devamını oku"}</button>}
        </div>
      </div>
      <div className="page-head">
        {made.length > 0 && acted.length > 0
          ? <Segmented label="Görevi" value={role} onChange={(v) => set({ role: v, type: "all" })} options={[["made", `Yönettikleri (${made.length})`], ["acted", `Oynadıkları (${acted.length})`]]} />
          : <h2>{role === "made" ? "Yönettiği yapımlar" : "Oynadığı yapımlar"}</h2>}
        <label className="select">Sırala
          <select value={sort} onChange={(e) => set({ sort: e.target.value })}>
            {Object.entries(SORTS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
      </div>
      <Segmented label="Tür" value={type} onChange={(v) => set({ type: v })}
        options={[["all", `Hepsi (${roles.length})`], ["movie", `Film (${count("movie")})`], ["tv", `Dizi (${count("tv")})`]]} />
      {shown.length ? <Grid items={shown} /> : <Empty title="Yapım yok" text="Bu bölümde gösterilecek yapım bulunamadı." />}
    </div>
  );
}
