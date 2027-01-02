import { useNavigate, useSearchParams } from "react-router";
import { Grid } from "../components/Media";
import { Empty, ErrorBox, Loading, Pager, Segmented } from "../components/Ui";
import { tmdb, toList } from "../lib/tmdb";
import { useAsync } from "../lib/useAsync";

export default function Search({ type }) {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const query = params.get("query") || "";
  const page = Number(params.get("page")) || 1;
  const { loading, data, error } = useAsync(
    () => (query ? tmdb(`/search/${type}`, { query, page }) : Promise.resolve({ results: [], total_pages: 1 })), [type, query, page]);
  const items = data && toList(data.results, type);
  return (
    <div className="wrap page">
      <div className="page-head">
        <h1>“{query}” sonuçları</h1>
        <Segmented label="Yapım türü" value={type} options={[["movie", "Film"], ["tv", "Dizi"]]}
          onChange={(t) => navigate(`/${t === "tv" ? "tvseries" : "movies"}/search?query=${encodeURIComponent(query)}`)} />
      </div>
      {error && <ErrorBox message={error} />}
      {loading ? <Loading /> : items && (
        <>
          {items.length ? <Grid items={items} /> : <Empty title="Sonuç yok" text="Yazımı kontrol et ya da orijinal adıyla ara." />}
          <Pager page={page} total={data.total_pages} onChange={(p) => setParams({ query, page: p })} />
        </>
      )}
    </div>
  );
}
