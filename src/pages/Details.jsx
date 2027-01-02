import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { ACTIONS, Strip, useMark } from "../components/Media";
import { ErrorBox, Loading, StarRating } from "../components/Ui";
import Watch from "../components/Watch";
import { useLibrary } from "../context/LibraryContext";
import { img, normalize, tmdb, toList } from "../lib/tmdb";
import { useAsync } from "../lib/useAsync";

function Note({ media, entry }) {
  const mark = useMark();
  const [text, setText] = useState(entry?.note || "");
  const [saved, setSaved] = useState(false);
  const dirty = text.trim() !== (entry?.note || "");
  const save = async (e) => {
    e.preventDefault();
    setSaved(await mark(media, { note: text.trim() || null }));
  };
  return (
    <form className="note" onSubmit={save}>
      <label htmlFor="note">Notun</label>
      <textarea id="note" rows="3" maxLength="4000" placeholder="Aklında ne kaldı?" value={text} onChange={(e) => { setText(e.target.value); setSaved(false); }} />
      {dirty ? <button className="btn btn-sm">Notu kaydet</button> : saved && <span className="muted">Kaydedildi</span>}
    </form>
  );
}

// Her yapım kendi sayfasıyla açılır; yoksa filmden diziye geçince eski filmin verisi dizi gibi çizilir ve sayfa çöker.
export default function Details({ type }) {
  const { id } = useParams();
  return <Title key={`${type}${id}`} type={type} id={id} />;
}

function Title({ type, id }) {
  const { user, entryOf } = useLibrary();
  const mark = useMark();
  const [showTrailer, setShowTrailer] = useState(false);
  const { loading, data, error } = useAsync(async () => {
    const [d, trVideos, enVideos] = await Promise.all([
      tmdb(`/${type}/${id}`, { append_to_response: "credits,recommendations,external_ids" }),
      tmdb(`/${type}/${id}/videos`).catch(() => ({ results: [] })),
      tmdb(`/${type}/${id}/videos`, { language: "en-US" }).catch(() => ({ results: [] })),
    ]);
    const videos = [...trVideos.results, ...enVideos.results].filter((v) => v.site === "YouTube");
    return { d, trailer: (videos.find((v) => v.type === "Trailer") || videos[0])?.key };
  }, [type, id]);

  useEffect(() => { if (data) document.title = `${data.d.title || data.d.name} | Movie App`; }, [data]);

  if (error) return <div className="wrap page"><ErrorBox message={error} /></div>;
  if (loading || !data) return <Loading />;

  const { d, trailer } = data;
  const media = normalize(d, type);
  const entry = entryOf(type, media.id);
  const makers = type === "tv" ? d.created_by : d.credits.crew.filter((c) => c.job === "Director");
  const facts = [
    media.year,
    type === "movie" && d.runtime > 0 && `${Math.floor(d.runtime / 60)} sa ${d.runtime % 60} dk`,
    type === "tv" && d.number_of_seasons > 0 && `${d.number_of_seasons} sezon, ${d.number_of_episodes} bölüm`,
    media.votes > 0 && `TMDB ${media.vote.toLocaleString("tr", { maximumFractionDigits: 1 })}`,
  ].filter(Boolean);

  return (
    <>
      <section className="detail" style={media.backdrop && { "--backdrop": `url(${img(media.backdrop, "w1280")})` }}>
        <div className="wrap detail-in">
          <div className="detail-poster">{media.poster && <img src={img(media.poster, "w500")} alt={`${media.title} afişi`} />}</div>
          <div className="detail-body">
            <h1>{media.title}</h1>
            <p className="facts">{facts.map((f) => <span key={f}>{f}</span>)}</p>
            {makers.length > 0 && <p className="muted">{type === "tv" ? "Yaratıcı" : "Yönetmen"}: {makers.map((m, i) => <span key={m.id}>{i > 0 && ", "}<Link className="maker" to={`/person/${m.id}?role=made`}>{m.name}</Link></span>)}</p>}
            <p className="tags">{d.genres.map((g) => <span key={g.id}>{g.name}</span>)}</p>
            <p className="overview">{media.overview || "Bu yapım için Türkçe özet yok."}</p>
            {trailer && <button className="btn" onClick={() => setShowTrailer((v) => !v)}><i className="bi bi-play-fill" aria-hidden="true" /> {showTrailer ? "Fragmanı kapat" : "Fragmanı izle"}</button>}
          </div>
          <aside className="panel" aria-label="Kaydın">
            <div className="actions">
              {ACTIONS.map((a) => {
                const active = !!entry?.[a.key];
                return (
                  <button key={a.key} type="button" className={`q-${a.key}`} aria-pressed={active} onClick={() => mark(media, { [a.key]: !active })}>
                    <i className={`bi bi-${a.icon}${active ? "-fill" : ""}`} aria-hidden="true" />{active ? a.on : a.off}
                  </button>
                );
              })}
            </div>
            <StarRating value={entry?.score ?? null} onChange={(score) => mark(media, { score })} />
            {entry?.watchedAt && <p className="muted">{new Date(entry.watchedAt).toLocaleDateString("tr", { day: "numeric", month: "long", year: "numeric" })} tarihinde işaretledin</p>}
            {entry?.dismissed && <button className="btn btn-sm" onClick={() => mark(media, { dismissed: false })}>Yeniden önerilebilir yap</button>}
            {user && <Note key={`${type}${id}`} media={media} entry={entry} />}
          </aside>
        </div>
      </section>
      {showTrailer && <div className="wrap"><div className="video"><iframe src={`https://www.youtube-nocookie.com/embed/${trailer}`} title={`${media.title} fragmanı`} allowFullScreen /></div></div>}
      <Watch key={`${type}${media.id}`} type={type} id={media.id} details={d} title={media.title} />
      {d.credits.cast.length > 0 && (
        <section className="section wrap">
          <div className="section-head"><h2>Oyuncular</h2></div>
          <div className="strip cast">
            {d.credits.cast.slice(0, 16).map((a) => (
              <Link key={a.credit_id} to={`/person/${a.id}`}>
                <figure>
                  {a.profile_path ? <img src={img(a.profile_path, "w185")} alt="" loading="lazy" /> : <span className="noface"><i className="bi bi-person" aria-hidden="true" /></span>}
                  <figcaption><strong>{a.name}</strong><span>{a.character}</span></figcaption>
                </figure>
              </Link>
            ))}
          </div>
        </section>
      )}
      <Strip title="Bunu sevenler için" items={toList(d.recommendations.results, type)} />
    </>
  );
}
