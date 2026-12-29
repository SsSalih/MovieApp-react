import { useSearchParams } from "react-router";
import { Grid } from "../components/Media";
import { Empty, ErrorBox, GenreChips, Loading, Pager } from "../components/Ui";
import { normalize, tmdb } from "../lib/tmdb";
import { useAsync } from "../lib/useAsync";

const today = () => new Date().toISOString().slice(0, 10);
const SORTS = {
  popular: ["Popüler", () => ({ sort_by: "popularity.desc" })],
  top: ["En yüksek puanlı", () => ({ sort_by: "vote_average.desc", "vote_count.gte": 500 })],
  new: ["En yeni", (type) => type === "tv"
    ? { sort_by: "first_air_date.desc", "first_air_date.lte": today(), "vote_count.gte": 10 }
    : { sort_by: "primary_release_date.desc", "primary_release_date.lte": today(), "vote_count.gte": 10 }],
};

export default function Browse({ type }) {
  const [params, setParams] = useSearchParams();
  const page = Number(params.get("page")) || 1;
  const sort = SORTS[params.get("sort")] ? params.get("sort") : "popular";
  const genres = (params.get("genres") || "").split(",").filter(Boolean).map(Number);
  const set = (patch) => {
    const next = { sort, genres: genres.join(","), page: 1, ...patch };
    setParams(Object.fromEntries(Object.entries(next).filter(([, v]) => v && v !== 1 && v !== "popular")));
  };

  const { loading, data, error } = useAsync(
    () => tmdb(`/discover/${type}`, { ...SORTS[sort][1](type), page, ...(genres.length && { with_genres: genres.join(",") }) }),
    [type, page, sort, genres.join()]
  );

  return (
    <div className="wrap page">
      <div className="page-head">
        <h1>{type === "tv" ? "Diziler" : "Filmler"}</h1>
        <label className="select">Sırala
          <select value={sort} onChange={(e) => set({ sort: e.target.value })}>
            {Object.entries(SORTS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
      </div>
      <GenreChips type={type} selected={genres} onChange={(g) => set({ genres: g.join(",") })} />
      {error && <ErrorBox message={error} />}
      {loading && !data ? <Loading /> : data && (
        <div className={loading ? "stale" : ""}>
          {data.results.length ? <Grid items={data.results.map((x) => normalize(x, type))} />
            : <Empty title="Sonuç yok" text="Seçtiğin türlerin hepsine uyan yapım bulunamadı. Bir türü kaldırmayı dene." />}
          <Pager page={page} total={data.total_pages} onChange={(p) => set({ page: p })} />
        </div>
      )}
    </div>
  );
}
