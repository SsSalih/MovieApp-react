import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { prepareIndex, suggestLocal, suggestRemote } from "../lib/suggest";
import { img, linkTo } from "../lib/tmdb";

const KIND = { movie: "Film", tv: "Dizi", person: "Oyuncu" };
const pathOf = (s) => (s.type === "person" ? `/person/${s.id}` : linkTo(s.type, s.id));

export default function SearchBox() {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const box = useRef(null);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const inBooks = pathname.startsWith("/books");
  const label = inBooks ? "Kitap ara" : "Film veya dizi ara";
  const q = query.trim();

  // Cihazdaki liste hemen, TMDB sonuçları yazmaya ara verilince gelir.
  useEffect(() => {
    setActive(-1);
    if (!q || inBooks) { setItems([]); return; }
    let current = true;
    let answered = false;
    setItems(suggestLocal(q));
    prepareIndex().then(() => current && !answered && setItems(suggestLocal(q)));
    const timer = setTimeout(async () => {
      const { titles, people } = await suggestRemote(q);
      if (!current) return;
      answered = true;
      setActive(-1);
      setItems([...titles, ...people]);
    }, 220);
    return () => { current = false; clearTimeout(timer); };
  }, [q, inBooks]);

  const leave = (to) => {
    setQuery("");
    setOpen(false);
    navigate(to);
  };
  const submit = (e) => {
    e.preventDefault();
    if (!q) return;
    if (shown && items[active]) return leave(pathOf(items[active]));
    if (inBooks) return leave(`/books/add?query=${encodeURIComponent(q)}`);
    leave(`${pathname.startsWith("/tvseries") ? "/tvseries" : "/movies"}/search?query=${encodeURIComponent(q)}`);
  };
  const shown = open && items.length > 0;
  const onKeyDown = (e) => {
    if (e.key === "Escape" && shown) { e.preventDefault(); setOpen(false); setActive(-1); }
    if (!shown || (e.key !== "ArrowDown" && e.key !== "ArrowUp")) return;
    e.preventDefault();
    const n = items.length + 1; // -1: hiçbiri seçili değil
    setActive((a) => ((a + 1 + (e.key === "ArrowDown" ? 1 : n - 1)) % n) - 1);
  };

  return (
    <form className="search" role="search" ref={box} onSubmit={submit}
      onBlur={(e) => { if (!box.current.contains(e.relatedTarget)) setOpen(false); }}>
      <i className="bi bi-search" aria-hidden="true" />
      <input type="search" aria-label={label} placeholder={label} value={query} autoComplete="off" role="combobox"
        aria-expanded={shown} aria-controls="search-suggestions" aria-autocomplete="list" aria-activedescendant={shown && active >= 0 ? `suggestion-${active}` : undefined}
        onFocus={() => { setOpen(true); if (!inBooks) prepareIndex(); }} onKeyDown={onKeyDown}
        onChange={(e) => { setQuery(e.target.value); setOpen(true); }} />
      {shown && (
        <ul className="suggestions" id="search-suggestions" role="listbox" aria-label="Öneriler">
          {items.map((s, i) => (
            <li key={`${s.type}${s.id}`} id={`suggestion-${i}`} role="option" aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()} onMouseEnter={() => setActive(i)} onClick={() => leave(pathOf(s))}>
              {s.poster ? <img src={img(s.poster, "w92")} alt="" /> : <span className="nothumb" />}
              <span><strong>{s.title}</strong><small>{[KIND[s.type], s.year, s.original !== s.title && s.original].filter(Boolean).join(" · ")}</small></span>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
