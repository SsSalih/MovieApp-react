import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { BookForm, Cover, STATUSES } from "../components/Book";
import { Empty, ErrorBox, Loading } from "../components/Ui";
import { today, useBooks } from "../context/BooksContext";
import { api } from "../lib/api";
import { useAsync } from "../lib/useAsync";

const same = (a, b) => a.title.toLocaleLowerCase("tr") === b.title.toLocaleLowerCase("tr") && (a.author || "") === (b.author || "");

export default function BookAdd() {
  const { books, create } = useBooks();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const query = params.get("query") || "";
  const [text, setText] = useState(query);
  const [shown, setShown] = useState(query);
  const [manual, setManual] = useState(false);
  const [busy, setBusy] = useState(false);
  if (shown !== query) { // üst menüden yeni arama gelince kutu da değişsin
    setShown(query);
    setText(query);
    setManual(false);
  }
  const { loading, data, error } = useAsync(
    () => (query ? api(`/books/search?query=${encodeURIComponent(query)}`) : Promise.resolve(null)), [query]);

  const add = async (book, status) => {
    setBusy(true);
    const saved = await create({ ...book, status, finishedOn: status === "read" ? today() : null });
    setBusy(false);
    if (saved) navigate(`/books/${saved.id}`, { replace: true });
  };

  return (
    <div className="wrap page narrow">
      <h1>Kitap ekle</h1>
      <form className="booksearch" role="search" onSubmit={(e) => { e.preventDefault(); if (text.trim()) { setManual(false); setParams({ query: text.trim() }, { replace: true }); } }}>
        <input type="search" aria-label="Kitap veya yazar adı" placeholder="Kitap veya yazar adı" value={text} autoFocus onChange={(e) => setText(e.target.value)} />
        <button className="btn btn-primary">Ara</button>
      </form>
      {manual ? (
        <BookForm initial={{ title: query }} submitLabel="Kitaplığıma ekle" onSubmit={(b) => add(b, "read")} onCancel={() => setManual(false)} />
      ) : (
        <>
          <p className="muted">Aradığın kitap çıkmazsa <button className="link" onClick={() => setManual(true)}>elle ekle</button>.</p>
          {error && <ErrorBox message={error} />}
          {query && loading && <Loading text="Kitaplar aranıyor" />}
          {!loading && data && (data.length ? (
            <ul className="results">
              {data.map((r, i) => {
                const owned = books.find((b) => same(b, r));
                return (
                  <li key={i}>
                    <span className="cover"><Cover book={r} /></span>
                    <div>
                      <h2>{r.title}</h2>
                      <p className="muted">{[r.author, r.publishedYear, r.pageCount && `${r.pageCount} sayfa`].filter(Boolean).join(", ")}</p>
                      {owned ? <Link className="btn btn-sm" to={`/books/${owned.id}`}>Kitaplığında, aç</Link> : (
                        <div className="row-actions">
                          {STATUSES.map(([s, label]) => <button key={s} className="btn btn-sm" disabled={busy} onClick={() => add(r, s)}>{label}</button>)}
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : <Empty title="Kitap bulunamadı" text="Yazar adıyla aramayı dene ya da kitabı elle ekle." />)}
        </>
      )}
    </div>
  );
}
