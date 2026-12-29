import { useState } from "react";
import { Link } from "react-router";

export const STATUSES = [["read", "Okudum"], ["reading", "Okuyorum"], ["want", "Okuyacağım"]];

export function Cover({ book }) {
  const [broken, setBroken] = useState(false);
  return book.coverId && !broken
    ? <img src={`/api/books/covers/${book.coverId}`} alt="" loading="lazy" onError={() => setBroken(true)} />
    : <span className="nocover"><strong>{book.title}</strong>{book.author && <span>{book.author}</span>}</span>;
}

export function BookCard({ book }) {
  return (
    <article className="card">
      <Link className="cover" to={`/books/${book.id}`} aria-label={book.title}><Cover key={book.coverId} book={book} /></Link>
      <h3><Link to={`/books/${book.id}`}>{book.title}</Link></h3>
      <p className="meta">
        <span>{book.author || "Yazar yok"}</span>
        {(book.score || book.liked) && (
          <span className="marks">
            {book.liked && <i className="bi bi-heart-fill liked" aria-label="Beğendin" />}
            {book.score && <span className="mine"><i className="bi bi-star-fill" aria-hidden="true" /> {(book.score / 2).toLocaleString("tr")}</span>}
          </span>
        )}
      </p>
      {book.review && <p className="excerpt">{book.review}</p>}
    </article>
  );
}

const numberOrNull = (v) => (v === "" ? null : Number(v));

export function BookForm({ initial, submitLabel, onSubmit, onCancel }) {
  const [form, setForm] = useState({
    title: initial?.title || "", author: initial?.author || "",
    pageCount: initial?.pageCount ?? "", publishedYear: initial?.publishedYear ?? "",
  });
  const [busy, setBusy] = useState(false);
  const field = (name, label, props) => (
    <label>{label}<input value={form[name]} onChange={(e) => setForm({ ...form, [name]: e.target.value })} {...props} /></label>
  );
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    await onSubmit({
      title: form.title.trim(), author: form.author.trim() || null,
      pageCount: numberOrNull(form.pageCount), publishedYear: numberOrNull(form.publishedYear),
    });
    setBusy(false);
  };
  return (
    <form className="bookform" onSubmit={submit}>
      {field("title", "Kitabın adı", { required: true, maxLength: 300, pattern: ".*\\S.*" })}
      {field("author", "Yazarı", { maxLength: 300 })}
      <div className="pair">
        {field("pageCount", "Sayfa sayısı", { type: "number", min: 1, max: 50000, inputMode: "numeric" })}
        {field("publishedYear", "Yayın yılı", { type: "number", min: -3000, max: 3000 })}
      </div>
      <div className="row-actions">
        <button className="btn btn-primary" disabled={busy}>{submitLabel}</button>
        {onCancel && <button type="button" className="btn" onClick={onCancel}>Vazgeç</button>}
      </div>
    </form>
  );
}
