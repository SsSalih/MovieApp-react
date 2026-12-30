import { Link } from "react-router";
import { removeProgress, useProgressList } from "../lib/progress";
import { img, linkTo } from "../lib/tmdb";

function left(e) {
  if (e.opened) return e.type === "tv" ? "Son açtığın bölüm" : "Son açtığın film";
  if (!e.duration) return "Sıradaki bölüm";
  const minutes = Math.max(1, Math.round((e.duration - e.time) / 60));
  return minutes < 60 ? `${minutes} dk kaldı` : `${Math.floor(minutes / 60)} sa ${minutes % 60} dk kaldı`;
}

export default function ContinueRow() {
  const list = useProgressList();
  if (!list.length) return null;
  return (
    <section className="section wrap">
      <div className="section-head"><h2>İzlemeye devam et</h2></div>
      <div className="strip continue">
        {list.map((e) => (
          <article key={`${e.type}${e.id}`}>
            <Link to={`${linkTo(e.type, e.id)}?devam=1`} aria-label={`${e.title}: izlemeye devam et`}>
              {(e.backdrop || e.poster) && <img src={img(e.backdrop || e.poster, "w500")} alt="" loading="lazy" />}
              <i className="bi bi-play-circle-fill" aria-hidden="true" />
              <span className="continue-bar"><span style={{ width: `${e.duration ? (e.time / e.duration) * 100 : 0}%` }} /></span>
            </Link>
            <button type="button" title="Listeden kaldır" aria-label={`${e.title}: listeden kaldır`} onClick={() => removeProgress(e)}><i className="bi bi-x-lg" aria-hidden="true" /></button>
            <h3>{e.title}</h3>
            <p className="muted">{e.type === "tv" && `S${e.season} B${e.episode} · `}{left(e)}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
