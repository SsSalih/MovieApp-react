import { useState } from "react";
import { Link } from "react-router";
import { Grid } from "../components/Media";
import { Empty, ErrorBox, GenreChips, Loading, Segmented } from "../components/Ui";
import { useLibrary } from "../context/LibraryContext";
import { recommend } from "../lib/recommend";
import { normalize, tmdb } from "../lib/tmdb";
import { useAsync } from "../lib/useAsync";

export default function Recommend() {
  const { list, entryOf } = useLibrary();
  const [type, setType] = useState("movie");
  const [genres, setGenres] = useState([]);
  const [mode, setMode] = useState("any");
  const [round, setRound] = useState(0);
  const { loading, data, error } = useAsync(
    () => recommend({ entries: list, type, genres, mode, limit: 30, tmdb, normalize }), [type, genres.join(), mode, round]);
  const items = data?.filter((m) => !entryOf(m.type, m.id)?.dismissed);
  const hasTaste = list.some((e) => e.watched || e.liked || e.watchlisted);

  if (!hasTaste)
    return (
      <Empty title="Önce zevkini öğrenelim" text="Sevdiğin birkaç filmi puanla veya beğen. Beş film iyi bir başlangıç, sayı arttıkça öneriler sana daha çok benzer.">
        <Link to="/movies?sort=top" className="btn btn-primary">Film puanla</Link>
      </Empty>
    );

  return (
    <div className="wrap page">
      <div className="page-head">
        <div>
          <h1>Senin için</h1>
          <p className="muted">Puanladığın, beğendiğin, izlediğin ve listene aldığın yapımlara göre sıralandı.</p>
        </div>
        <div className="row-actions">
          <Segmented label="Yapım türü" value={type} options={[["movie", "Film"], ["tv", "Dizi"]]} onChange={(t) => { setType(t); setGenres([]); }} />
          <button className="btn" onClick={() => setRound((r) => r + 1)} disabled={loading}><i className="bi bi-arrow-clockwise" aria-hidden="true" /> Yenile</button>
        </div>
      </div>
      <GenreChips type={type} selected={genres} onChange={setGenres} />
      {genres.length > 1 && (
        <Segmented label="Tür eşleşmesi" value={mode} options={[["any", "Herhangi biri"], ["all", "Hepsi birden"]]} onChange={setMode} />
      )}
      {error && <ErrorBox message={error} />}
      {loading && !data ? <Loading text="Önerilerin hazırlanıyor" /> : items && (
        <div className={loading ? "stale" : ""}>
          {items.length ? <Grid items={items} dismissible /> : <Empty title="Uygun öneri bulunamadı" text="Daha az tür seç ya da birkaç yapım daha puanla." />}
        </div>
      )}
    </div>
  );
}
