import { Link } from "react-router";
import { Fragment, useMemo, useRef, useState } from "react";
import { useLibrary } from "../context/LibraryContext";
import CollectionRow, { SimilarRow } from "../components/CollectionRow";
import ContinueRow from "../components/ContinueRow";
import { entryToMedia, Strip } from "../components/Media";
import { ErrorBox, Loading, Segmented } from "../components/Ui";
import { COLLECTIONS, favorites } from "../lib/collections";
import { img, normalize, tmdb, toList } from "../lib/tmdb";
import { recommend } from "../lib/recommend";
import { useAsync } from "../lib/useAsync";

export default function Home() {
  const { user, status, list } = useLibrary();
  const [kind, setKind] = useState("all");
  const shown = useRef(new Map());
  const popular = useAsync(async () => {
    const [m, t] = await Promise.all([tmdb("/trending/movie/week"), tmdb("/trending/tv/week")]);
    return { movies: toList(m.results, "movie"), tv: toList(t.results, "tv") };
  }, []);
  // Yalnızca giriş/yükleme sonrası hesaplanır; her işarette liste zıplamasın.
  const recs = useAsync(
    () => (status === "ready" ? recommend({ entries: list, limit: 14, tmdb, normalize }) : Promise.resolve([])), [status]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const loved = useMemo(() => (status === "ready" ? favorites(list) : []), [status]);

  const hero = popular.data?.movies.find((m) => m.backdrop);
  const watched = list.filter((e) => e.watched).length;
  const watchlist = list.filter((e) => e.watchlisted).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return (
    <>
      <section className="hero" style={hero && { "--backdrop": `url(${img(hero.backdrop, "w1280")})` }}>
        <div className="wrap">
          {user ? (
            <>
              <h1>Merhaba {user.name || user.userName}</h1>
              <p>{watched ? `Bugüne kadar ${watched} yapım izledin. Sıradakini birlikte seçelim.` : "İzlediklerini işaretle ve puanla, önerilerin sana göre şekillensin."}</p>
              <Link to={list.length ? "/recommend" : "/movies"} className="btn btn-primary">{list.length ? "Bana film öner" : "İzlediklerimi işaretle"}</Link>
            </>
          ) : (
            <>
              <h1>İzlediklerin, puanların, sıradaki filmin</h1>
              <p>İzlediğin film ve dizileri kaydet, puanla. Zevkine yakın olanları türüne göre süzerek bul.</p>
              <div className="row-actions">
                <Link to="/register" className="btn btn-primary">Hesap oluştur</Link>
                <Link to="/movies" className="btn">Filmlere göz at</Link>
              </div>
            </>
          )}
        </div>
      </section>
      <ContinueRow />
      {user && recs.loading && <Loading text="Önerilerin hazırlanıyor" />}
      <Strip title="Senin için" to="/recommend" items={recs.data?.filter((m) => !list.some((e) => e.dismissed && e.mediaType === m.type && e.externalApiId === m.id))} dismissible />
      <Strip title="İzleme listen" to="/library?tab=watchlist" items={watchlist.slice(0, 14).map(entryToMedia)} />
      {popular.loading && <Loading />}
      {popular.error && <div className="wrap"><ErrorBox message={popular.error} /></div>}
      <Strip title="Bu hafta öne çıkan filmler" to="/movies" items={popular.data?.movies} />
      <Strip title="Bu hafta öne çıkan diziler" to="/tvseries" items={popular.data?.tv} />
      <div className="wrap section">
        <Segmented label="Listeler" value={kind} onChange={setKind} options={[["all", "Bütün listeler"], ["movie", "Filmler"], ["tv", "Diziler"]]} />
      </div>
      {COLLECTIONS.filter((c) => kind === "all" || c.type === kind).map((c, i) => (
        <Fragment key={c.key}>
          {/* Zevkine göre satırlar listelerin arasına dağılır. */}
          {i % 4 === 2 && loved[(i - 2) / 4] && <SimilarRow entry={loved[(i - 2) / 4]} />}
          <CollectionRow collection={c} shown={shown.current} />
        </Fragment>
      ))}
    </>
  );
}
