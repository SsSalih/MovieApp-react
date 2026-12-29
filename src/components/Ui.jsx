import { useState } from "react";
import { getGenres } from "../lib/tmdb";
import { useAsync } from "../lib/useAsync";

export const Loading = ({ text = "Yükleniyor" }) => (
  <div className="loading" role="status"><span className="spinner" />{text}</div>
);

export const Empty = ({ title, text, children }) => (
  <div className="empty"><h2>{title}</h2>{text && <p>{text}</p>}{children}</div>
);

export const ErrorBox = ({ message }) => <div className="errorbox" role="alert">{message}</div>;

export function Segmented({ label, value, options, onChange }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onChange(v)}>{text}</button>
      ))}
    </div>
  );
}

export function GenreChips({ type, selected, onChange, only }) {
  const { data } = useAsync(() => getGenres(type), [type]);
  const genres = (data || []).filter((g) => !only || only.has(g.id) || selected.includes(g.id));
  const toggle = (id) => onChange(selected.includes(id) ? selected.filter((g) => g !== id) : [...selected, id]);
  return (
    <div className="chips" role="group" aria-label="Türler">
      <button type="button" aria-pressed={!selected.length} onClick={() => onChange([])}>Tüm türler</button>
      {genres.map((g) => (
        <button key={g.id} type="button" aria-pressed={selected.includes(g.id)} onClick={() => toggle(g.id)}>{g.name}</button>
      ))}
    </div>
  );
}

// value 1-10; her yıldız iki yarımdan oluşur. Seçili puana yeniden basmak puanı siler.
export function StarRating({ value, onChange }) {
  const [hover, setHover] = useState(null);
  const shown = hover ?? value ?? 0;
  return (
    <div className="stars" role="group" aria-label="Puanın" onMouseLeave={() => setHover(null)}>
      {[1, 2, 3, 4, 5].map((star) => {
        const icon = shown >= star * 2 ? "star-fill" : shown === star * 2 - 1 ? "star-half" : "star";
        return (
          <span className="star" key={star}>
            <i className={`bi bi-${icon} ${icon !== "star" ? "on" : ""}`} aria-hidden="true" />
            {[star * 2 - 1, star * 2].map((v) => (
              <button key={v} type="button" aria-label={`${v / 2} yıldız`} aria-pressed={value === v}
                onMouseEnter={() => setHover(v)} onClick={() => { setHover(null); onChange(value === v ? null : v); }} />
            ))}
          </span>
        );
      })}
      <span className="stars-value">{shown ? (shown / 2).toLocaleString("tr") : ""}</span>
    </div>
  );
}

export function Pager({ page, total, onChange }) {
  const last = Math.min(total || 1, 500); // TMDB en fazla 500 sayfa verir
  if (last <= 1) return null;
  return (
    <nav className="pager" aria-label="Sayfalar">
      <button className="btn" disabled={page <= 1} onClick={() => onChange(page - 1)}>Önceki</button>
      <span>{page} / {last}</span>
      <button className="btn" disabled={page >= last} onClick={() => onChange(page + 1)}>Sonraki</button>
    </nav>
  );
}
