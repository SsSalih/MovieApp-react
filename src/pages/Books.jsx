import { useState } from "react";
import { Link, useSearchParams } from "react-router";
import { BookCard, ReadingRow } from "../components/Book";
import { Empty } from "../components/Ui";
import { useBooks } from "../context/BooksContext";

const TABS = {
  read: ["Okuduklarım", (b) => b.status === "read", "Henüz okuduğun bir kitap eklemedin."],
  reading: ["Okuyorum", (b) => b.status === "reading", "Şu an okuduğun bir kitap yok."],
  want: ["Okuyacağım", (b) => b.status === "want", "Okuma listen boş."],
  liked: ["Beğendiklerim", (b) => b.liked, "Henüz bir kitabı beğenmedin."],
};
const SORTS = {
  recent: ["Son okunan", (a, b) => (b.finishedOn || "").localeCompare(a.finishedOn || "") || b.id - a.id],
  score: ["Puanım", (a, b) => (b.score || 0) - (a.score || 0)],
  title: ["Ada göre", (a, b) => a.title.localeCompare(b.title, "tr")],
  author: ["Yazara göre", (a, b) => (a.author || "").localeCompare(b.author || "", "tr")],
};

export default function Books() {
  const { books } = useBooks();
  const [params, setParams] = useSearchParams();
  const [sort, setSort] = useState("recent");
  const tab = TABS[params.get("tab")] ? params.get("tab") : "read";
  const items = books.filter(TABS[tab][1]).sort(SORTS[sort][1]);

  const year = String(new Date().getFullYear());
  const thisYear = books.filter((b) => b.finishedOn?.startsWith(year));
  const pages = thisYear.reduce((s, b) => s + (b.pageCount || 0), 0);

  return (
    <div className="wrap page">
      <div className="page-head">
        <div>
          <h1>Kitaplığım</h1>
          {thisYear.length > 0 && <p className="muted">{year} yılında {thisYear.length} kitap{pages > 0 && `, ${pages.toLocaleString("tr")} sayfa`} okudun.</p>}
        </div>
        <div className="row-actions">
          <label className="select">Sırala
            <select value={sort} onChange={(e) => setSort(e.target.value)}>{Object.entries(SORTS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select>
          </label>
          <Link to="/books/free" className="btn"><i className="bi bi-book" aria-hidden="true" /> Ücretsiz oku</Link>
          <Link to="/books/add" className="btn btn-primary"><i className="bi bi-plus-lg" aria-hidden="true" /> Kitap ekle</Link>
        </div>
      </div>
      <ReadingRow />
      <div className="tabs" role="group" aria-label="Raf">
        {Object.entries(TABS).map(([k, [label, test]]) => (
          <button key={k} aria-pressed={k === tab} onClick={() => setParams({ tab: k }, { replace: true })}>{label} <span>{books.filter(test).length}</span></button>
        ))}
      </div>
      {items.length ? <div className="grid books">{items.map((b) => <BookCard key={b.id} book={b} />)}</div>
        : <Empty title={TABS[tab][2]}>{tab !== "liked" && <Link to="/books/add" className="btn btn-primary">Kitap ekle</Link>}</Empty>}
    </div>
  );
}
