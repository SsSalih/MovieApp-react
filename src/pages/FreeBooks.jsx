import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Cover, ReadingRow } from "../components/Book";
import DeviceBooks from "../components/DeviceBooks";
import { Empty, ErrorBox, Loading } from "../components/Ui";
import { useBooks } from "../context/BooksContext";
import { api } from "../lib/api";
import { searchBookApi, useBookApis } from "../lib/bookApis";
import { readPath } from "../lib/reading";
import { useAsync } from "../lib/useAsync";

const SOURCES = [["vikikaynak", "Türkçe metinler", "Vikikaynak"], ["gutenberg", "Yabancı dildeki klasikler", "Project Gutenberg"]];

function Shelf({ heading, note, items, bookId, children }) {
  return (
    <section className="section">
      <div className="section-head"><h2>{heading}</h2>{note && <span className="muted">{note}</span>}</div>
      {children}
      {items?.length > 0 && (
        <div className="grid books">
          {items.map((b) => {
            const to = readPath({ ...b, bookId });
            return (
              <article className="card" key={b.key}>
                <Link className="cover" to={to} aria-label={`${b.title}: oku`}><Cover book={b} /></Link>
                <h3><Link to={to}>{b.title}</Link></h3>
                {b.author && <p className="meta"><span>{b.author}</span></p>}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}

function CustomShelf({ api, query, bookId }) {
  const { loading, data, error } = useAsync(() => searchBookApi(api, query), [api, query]);
  return (
    <Shelf heading={api.name} note="Senin API'n" bookId={bookId} items={!loading && data?.books.map((b) => ({ ...b, source: api.id }))}>
      {loading ? <p className="muted" role="status">Yükleniyor</p> : error ? <p className="bad">{error}</p>
        : !data.books.length && <p className="muted">{data.kind ? "Kitap çıkmadı." : "Bu kaynakta kitap görmek için yukarıdan ara."}</p>}
    </Shelf>
  );
}

export default function FreeBooks() {
  const { books } = useBooks();
  const [params, setParams] = useSearchParams();
  const query = params.get("query") || "";
  const apis = useBookApis();
  const owned = books.find((b) => b.id === Number(params.get("book")));
  const [text, setText] = useState(query);
  useEffect(() => setText(query), [query]);
  const { loading, data, error } = useAsync(() => api(`/books/free?query=${encodeURIComponent(query)}`), [query]);

  const search = (e) => {
    e.preventDefault();
    const next = {};
    if (text.trim()) next.query = text.trim();
    if (owned) next.book = owned.id;
    setParams(next, { replace: true });
  };

  return (
    <div className="wrap page">
      <div className="page-head">
        <h1>Ücretsiz kitaplar</h1>
        <Link className="btn" to="/settings#kitap-api"><i className="bi bi-plus-lg" aria-hidden="true" /> Kitap API&apos;si ekle</Link>
      </div>
      <p className="muted free-intro">
        {owned ? `"${owned.title}" için okuyacağın metni seç; kaldığın yer kitabın sayfasında da görünür.` : "Telif süresi dolmuş kitaplar. Seçtiğin kitap burada açılır."}
      </p>
      <form className="booksearch narrow" role="search" onSubmit={search}>
        <input type="search" aria-label="Kitap veya yazar adı" placeholder="Kitap veya yazar adı" value={text} onChange={(e) => setText(e.target.value)} />
        <button className="btn btn-primary">Ara</button>
      </form>
      {!query && <ReadingRow />}
      {!query && <DeviceBooks bookId={owned?.id} />}
      {error && <ErrorBox message={error} />}
      {loading && <Loading text="Kitaplar aranıyor" />}
      {!loading && data && SOURCES.map(([source, heading, name]) => {
        const items = data.filter((b) => b.source === source);
        return items.length > 0 && <Shelf key={source} heading={heading} note={name} items={items} bookId={owned?.id} />;
      })}
      {apis.map((a) => <CustomShelf key={a.id} api={a} query={query} bookId={owned?.id} />)}
      {!loading && data?.length === 0 && (
        <Empty title="Ücretsiz metin bulunamadı" text="Yabancı eserleri özgün ya da İngilizce adıyla ara: Suç ve Ceza yerine Crime and Punishment gibi. Yeni çeviriler telifli olduğu için burada çıkmaz." />
      )}
    </div>
  );
}
