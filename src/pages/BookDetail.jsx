import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { BookForm, Cover, STATUSES } from "../components/Book";
import { Empty, Segmented, StarRating } from "../components/Ui";
import { today, useBooks } from "../context/BooksContext";
import { readPath, useReadingList } from "../lib/reading";

// Yazarken kendiliğinden kaydeder. Kaydedilemeyen yazı bu cihazda taslak olarak durur.
function Thoughts({ book }) {
  const { update } = useBooks();
  const draftKey = `kitap-taslak:${book.id}`;
  const [text, setText] = useState(() => localStorage.getItem(draftKey) ?? book.review ?? "");
  const [state, setState] = useState(() => (localStorage.getItem(draftKey) !== null ? "failed" : "idle"));
  const pending = useRef(null);
  const timer = useRef(null);
  const area = useRef(null);

  const save = useCallback(async () => {
    clearTimeout(timer.current);
    const value = pending.current;
    if (value === null) return;
    pending.current = null;
    setState("saving");
    const ok = await update(book.id, { review: value.trim() ? value : null });
    if (ok && localStorage.getItem(draftKey) === value) localStorage.removeItem(draftKey);
    if (pending.current === null) setState(ok ? "saved" : "failed");
  }, [book.id, draftKey, update]);

  useEffect(() => () => { save(); }, [save]); // sayfadan çıkarken bekleyeni kaydet

  useEffect(() => {
    const el = area.current;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [text]);

  const change = (e) => {
    setText(e.target.value);
    localStorage.setItem(draftKey, e.target.value);
    pending.current = e.target.value;
    setState("typing");
    clearTimeout(timer.current);
    timer.current = setTimeout(save, 1000);
  };

  return (
    <section className="thoughts">
      <div className="section-head">
        <h2><label htmlFor="thoughts">Düşüncelerim</label></h2>
        <span className="muted" role="status">{{ saving: "Kaydediliyor", saved: "Kaydedildi" }[state]}</span>
      </div>
      <textarea id="thoughts" ref={area} rows="8" maxLength="50000" value={text} onChange={change} onBlur={save}
        placeholder="Kitap sana ne düşündürdü? Altını çizdiğin cümleleri de buraya yazabilirsin." />
      {state === "failed" && (
        <p className="bad">Bu yazı sunucuya kaydedilemedi, bu cihazda duruyor. <button className="link" onClick={() => { pending.current = text; save(); }}>Yeniden kaydet</button></p>
      )}
    </section>
  );
}

export default function BookDetail() {
  const { id } = useParams();
  const { books, update, remove } = useBooks();
  const navigate = useNavigate();
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const book = books.find((b) => b.id === Number(id));
  const reading = useReadingList().find((e) => e.bookId === Number(id));
  const title = book?.title;
  useEffect(() => { if (title) document.title = `${title} | Movie App`; }, [title]);

  if (!book) return <Empty title="Bu kitap kitaplığında yok"><Link to="/books" className="btn btn-primary">Kitaplığıma dön</Link></Empty>;

  const facts = [book.publishedYear, book.pageCount && `${book.pageCount} sayfa`].filter(Boolean);
  return (
    <div className="wrap page book">
      <div className="cover"><Cover key={book.coverId} book={book} /></div>
      <div className="book-body">
        {editing ? (
          <BookForm initial={book} submitLabel="Bilgileri kaydet" onCancel={() => setEditing(false)}
            onSubmit={async (b) => { if (await update(book.id, b)) setEditing(false); }} />
        ) : (
          <div>
            <h1>{book.title}</h1>
            {book.author && <p className="author">{book.author}</p>}
            {facts.length > 0 && <p className="facts muted">{facts.map((f) => <span key={f}>{f}</span>)}</p>}
          </div>
        )}
        <div className="row-actions">
          {reading ? (
            <Link className="btn btn-primary" to={readPath(reading)}><i className="bi bi-book" aria-hidden="true" /> Okumaya devam et (%{reading.percent})</Link>
          ) : (
            <Link className="btn" to={`/books/free?query=${encodeURIComponent(book.title)}&book=${book.id}`}><i className="bi bi-book" aria-hidden="true" /> Ücretsiz metnini ara</Link>
          )}
        </div>
        <div className="panel book-panel">
          <Segmented label="Okuma durumu" value={book.status} options={STATUSES} onChange={(status) => update(book.id, { status })} />
          <div className="rate">
            <StarRating value={book.score} onChange={(score) => update(book.id, { score })} />
            <button type="button" className="btn q-liked" aria-pressed={book.liked} onClick={() => update(book.id, { liked: !book.liked })}>
              <i className={`bi bi-heart${book.liked ? "-fill" : ""}`} aria-hidden="true" /> {book.liked ? "Beğenildi" : "Beğen"}
            </button>
          </div>
          {book.status === "read" && (
            <label className="select">Bitirdiğim gün
              <input type="date" max={today()} value={book.finishedOn || ""} onChange={(e) => update(book.id, { finishedOn: e.target.value || null })} />
            </label>
          )}
        </div>
        <Thoughts key={book.id} book={book} />
        {!editing && (
          <div className="row-actions">
            <button className="btn btn-sm" onClick={() => setEditing(true)}>Bilgileri düzenle</button>
            {confirming ? (
              <>
                <span>Puanın ve yazdıkların da silinecek.</span>
                <button className="btn btn-sm danger" onClick={async () => { if (await remove(book.id)) navigate("/books", { replace: true }); }}>Evet, sil</button>
                <button className="btn btn-sm" onClick={() => setConfirming(false)}>Vazgeç</button>
              </>
            ) : <button className="btn btn-sm" onClick={() => setConfirming(true)}>Kitaplıktan sil</button>}
          </div>
        )}
      </div>
    </div>
  );
}
