import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { addDeviceBook, FILE_TYPES, removeDeviceBook, renameDeviceBook, sharedFile, useDeviceBooks } from "../lib/deviceBooks";
import { readPath } from "../lib/reading";
import { Cover } from "./Book";

// Eski Android uygulaması dosya seçme penceresini açamaz; açabilen sürümün kimliğinde "dosya" yazar.
const agent = navigator.userAgent;
const canPick = !/MovieApp\/\d|; wv\)/.test(agent) || agent.includes("dosya");

function Item({ book, bookId }) {
  const [mode, setMode] = useState(null);
  const to = readPath({ ...book, bookId });
  return (
    <article className="card">
      <Link className="cover" to={to} aria-label={`${book.title}: oku`}><Cover book={book} /></Link>
      {mode === "name" ? (
        <form className="device-name" onSubmit={(e) => {
          e.preventDefault();
          const title = new FormData(e.currentTarget).get("title").trim();
          if (title) renameDeviceBook(book.key, title);
          setMode(null);
        }}>
          <input name="title" aria-label="Kitabın adı" defaultValue={book.title} maxLength={300} required autoFocus />
          <button className="btn">Kaydet</button>
        </form>
      ) : <h3><Link to={to}>{book.title}</Link></h3>}
      {book.author && <p className="meta"><span>{book.author}</span></p>}
      {mode === "delete" ? (
        <p className="device-acts"><button type="button" className="danger" onClick={() => removeDeviceBook(book)}>Evet, sil</button><button type="button" onClick={() => setMode(null)}>Vazgeç</button></p>
      ) : mode === null && (
        <p className="device-acts"><button type="button" onClick={() => setMode("name")}>Adını değiştir</button><button type="button" onClick={() => setMode("delete")}>Sil</button></p>
      )}
    </article>
  );
}

export default function DeviceBooks({ bookId }) {
  const books = useDeviceBooks();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const shared = params.get("dosya");
  const input = useRef(null);
  const [state, setState] = useState({});

  const add = async (getFiles, replace) => {
    setState({ busy: true });
    const errors = [];
    let added = [];
    try {
      for (const file of await getFiles()) {
        try { added.push(await addDeviceBook(file)); }
        catch (e) { errors.push(`${file.name}: ${e.message}`); }
      }
    } catch (e) { errors.push(e.message); }
    setState({ errors });
    if (added.length === 1 && !errors.length) navigate(readPath({ ...added[0], bookId }), { replace });
  };
  useEffect(() => { if (shared) add(async () => [await sharedFile()], true); }, [shared]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <section className="section">
      <div className="section-head"><h2>Cihazımdan aç</h2><span className="muted">PDF veya EPUB</span></div>
      <p className="muted device-intro">İndirdiğin kitabı seç, burada açılsın. Dosya yalnızca bu cihazda saklanır.</p>
      <div className="row-actions device-pick">
        {canPick && <button type="button" className="btn btn-primary" disabled={state.busy} onClick={() => input.current.click()}><i className="bi bi-folder2-open" aria-hidden="true" /> {state.busy ? "Açılıyor" : "Dosya seç"}</button>}
        <a className="btn" href="https://ekitap.ktb.gov.tr/" target="_blank" rel="noreferrer">Bakanlık e-kitap sitesi <i className="bi bi-box-arrow-up-right" aria-hidden="true" /></a>
        <input ref={input} type="file" accept={FILE_TYPES} multiple hidden onChange={(e) => {
          const files = [...e.target.files];
          e.target.value = ""; // aynı dosya yeniden seçilebilsin
          if (files.length) add(async () => files);
        }} />
      </div>
      {!canPick && <p className="muted">Telefondaki uygulamada dosya açmak için uygulamayı güncelle. Güncelleyene kadar siteyi telefonun tarayıcısından açabilirsin.</p>}
      {state.errors?.map((e) => <p className="bad" role="alert" key={e}>{e}</p>)}
      {books.length > 0 && <div className="grid books">{books.map((b) => <Item key={b.key} book={b} bookId={bookId} />)}</div>}
    </section>
  );
}
