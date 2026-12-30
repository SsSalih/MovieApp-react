import { Link, useLocation, useNavigate } from "react-router";
import { useLibrary } from "../context/LibraryContext";
import { img, linkTo } from "../lib/tmdb";

export const ACTIONS = [
  { key: "watched", icon: "eye", on: "İzlendi", off: "İzledim" },
  { key: "liked", icon: "heart", on: "Beğenildi", off: "Beğen" },
  { key: "watchlisted", icon: "bookmark", on: "Listende", off: "Listeme ekle" },
];

// Misafir bir işaret koymak isterse giriş sayfasına gider.
export function useMark() {
  const { user, update } = useLibrary();
  const navigate = useNavigate();
  const location = useLocation();
  return (media, patch) => {
    if (user) return update(media, patch);
    navigate("/login", { state: { from: location.pathname + location.search } });
  };
}

export function MediaCard({ media, reason, dismissible }) {
  const { entryOf } = useLibrary();
  const mark = useMark();
  const entry = entryOf(media.type, media.id);
  return (
    <article className="card">
      <div className="poster">
        <Link to={linkTo(media.type, media.id)} aria-label={media.title}>
          {media.poster ? <img src={img(media.poster)} alt="" loading="lazy" /> : <span className="noposter">{media.title}</span>}
        </Link>
        <div className="quick">
          {ACTIONS.map((a) => {
            const active = !!entry?.[a.key];
            return (
              <button key={a.key} type="button" className={`q-${a.key}`} aria-pressed={active}
                title={active ? a.on : a.off} aria-label={`${media.title}: ${a.off}`}
                onClick={() => mark(media, { [a.key]: !active })}>
                <i className={`bi bi-${a.icon}${active ? "-fill" : ""}`} aria-hidden="true" />
              </button>
            );
          })}
          {dismissible && (
            <button type="button" title="Bunu önerme" aria-label={`${media.title}: bunu önerme`} onClick={() => mark(media, { dismissed: true })}>
              <i className="bi bi-x-lg" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
      <h3><Link to={linkTo(media.type, media.id)}>{media.title}</Link></h3>
      <p className="meta">
        <span>{media.year || "Tarih yok"}</span>
        {entry?.score ? <span className="mine"><i className="bi bi-star-fill" aria-hidden="true" /> {(entry.score / 2).toLocaleString("tr")}</span>
          : media.vote > 0 && <span title="TMDB puanı">TMDB {media.vote.toLocaleString("tr", { maximumFractionDigits: 1 })}</span>}
      </p>
      {reason && <p className="reason">{reason}</p>}
    </article>
  );
}

export const Grid = ({ items, ...rest }) => (
  <div className="grid">{items.map((m) => <MediaCard key={`${m.type}${m.id}`} media={m} reason={m.reason} {...rest} />)}</div>
);

export const Strip = ({ title, text, to, items, ...rest }) => items?.length ? (
  <section className="section wrap">
    <div className="section-head"><div><h2>{title}</h2>{text && <p className="muted">{text}</p>}</div>{to && <Link to={to}>Tümünü gör</Link>}</div>
    <div className="strip">{items.map((m) => <MediaCard key={`${m.type}${m.id}`} media={m} reason={m.reason} {...rest} />)}</div>
  </section>
) : null;

export const entryToMedia = (e) => ({
  type: e.mediaType, id: e.externalApiId, title: e.title, poster: e.posterPath,
  year: e.releaseYear, genreIds: e.genreIds, vote: 0,
});
