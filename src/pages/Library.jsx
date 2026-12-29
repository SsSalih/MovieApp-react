import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { entryToMedia, Grid } from "../components/Media";
import { Empty, GenreChips, Segmented } from "../components/Ui";
import { useLibrary } from "../context/LibraryContext";

const TABS = {
  watched: ["İzlediklerim", (e) => e.watched, "Henüz izlediğin bir şey işaretlemedin."],
  liked: ["Beğendiklerim", (e) => e.liked, "Henüz bir şey beğenmedin."],
  rated: ["Puanladıklarım", (e) => e.score, "Henüz puan vermedin."],
  watchlist: ["İzleme listem", (e) => e.watchlisted, "İzleme listen boş."],
  dismissed: ["Önerilmesin", (e) => e.dismissed, "Önerilerden çıkardığın bir yapım yok."],
};
const SORTS = {
  recent: ["Son eklenen", (a, b) => (b.watchedAt || b.updatedAt).localeCompare(a.watchedAt || a.updatedAt)],
  score: ["Puanım", (a, b) => (b.score || 0) - (a.score || 0)],
  year: ["Yapım yılı", (a, b) => (b.releaseYear || 0) - (a.releaseYear || 0)],
  title: ["Ada göre", (a, b) => a.title.localeCompare(b.title, "tr")],
};

export default function Library() {
  const { list } = useLibrary();
  const [params, setParams] = useSearchParams();
  const tab = TABS[params.get("tab")] ? params.get("tab") : "watched";
  const [type, setType] = useState("movie");
  const [genres, setGenres] = useState([]);
  const [sort, setSort] = useState("recent");
  const inTab = list.filter(TABS[tab][1]);
  const ofType = inTab.filter((e) => e.mediaType === type);
  const items = ofType.filter((e) => genres.every((g) => e.genreIds.includes(g))).sort(SORTS[sort][1]);

  return (
    <div className="wrap page">
      <div className="page-head">
        <h1>Kütüphanem</h1>
        <div className="row-actions">
          <Segmented label="Yapım türü" value={type} options={[["movie", "Film"], ["tv", "Dizi"]]} onChange={(t) => { setType(t); setGenres([]); }} />
          <label className="select">Sırala
            <select value={sort} onChange={(e) => setSort(e.target.value)}>{Object.entries(SORTS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
          </label>
        </div>
      </div>
      <div className="tabs" role="group" aria-label="Liste">
        {Object.entries(TABS).map(([k, [label, test]]) => (
          <button key={k} aria-pressed={k === tab} onClick={() => { setParams({ tab: k }); setGenres([]); }}>{label} <span>{list.filter(test).length}</span></button>
        ))}
      </div>
      {ofType.length > 0 && <GenreChips type={type} selected={genres} onChange={setGenres} only={new Set(ofType.flatMap((e) => e.genreIds))} />}
      {items.length ? <Grid items={items.map(entryToMedia)} /> : (
        <Empty title={inTab.length ? "Bu seçimde yapım yok" : TABS[tab][2]} text={inTab.length ? "Film/Dizi seçimini veya türleri değiştir." : undefined}>
          {!inTab.length && tab !== "dismissed" && <Link className="btn btn-primary" to="/movies">Filmlere göz at</Link>}
        </Empty>
      )}
    </div>
  );
}
