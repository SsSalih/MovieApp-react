import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router";
import { AUTHS, checkBookApi, removeBookApi, saveBookApi, searchBookApi, useBookApis } from "../lib/bookApis";

const EMPTY = { name: "", url: "", auth: "bearer", key: "", list: "", title: "", author: "", epub: "" };
const clean = (form) => Object.fromEntries(Object.entries(form).map(([k, v]) => [k, typeof v === "string" ? v.trim() : v]));

export default function BookApis() {
  const apis = useBookApis();
  const { hash } = useLocation();
  const root = useRef(null);
  const [form, setForm] = useState(EMPTY);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (hash === "#kitap-api") root.current.scrollIntoView(); }, [hash]);

  const change = (name) => (e) => { setMessage(null); setForm({ ...form, [name]: e.target.value }); };
  const reset = () => { setForm(EMPTY); setMessage(null); };

  const test = async () => {
    const api = clean(form);
    const error = checkBookApi(api);
    if (error) return setMessage({ text: error });
    setBusy(true);
    setMessage(null);
    try {
      const needsQuery = /\{(query|searchTerms)\??\}/.test(api.url);
      const { kind, books, skipped } = await searchBookApi(api, needsQuery ? "a" : "");
      if (books.length) setMessage({ ok: true, text: `Çalışıyor. ${kind}, ${books.length} kitap: ${books.slice(0, 3).map((b) => b.title).join(", ")}` });
      else if (skipped) setMessage({ text: `${skipped} kayıt geldi ama EPUB adresi bulunamadı. Gelişmiş alanlardan EPUB alanını yaz.` });
      else setMessage({ text: `Bağlandı (${kind}) ama okunabilir kitap gelmedi. Klasör listesiyse kitapların olduğu alt adresi gir.` });
    } catch (e) {
      setMessage({ text: e.status === 401 ? "Denemek için önce giriş yap." : e.message });
    }
    setBusy(false);
  };

  const submit = (e) => {
    e.preventDefault();
    const api = clean(form);
    const error = checkBookApi(api);
    if (error) return setMessage({ text: error });
    saveBookApi(api);
    setForm(EMPTY);
    setMessage({ ok: true, text: `${api.name} kaydedildi. Kitapları "Ücretsiz oku" sayfasında çıkar.` });
  };

  const field = (name, text, props) => <label>{text}<input value={form[name]} onChange={change(name)} autoComplete="off" {...props} /></label>;

  return (
    <section className="settings settings-page book-apis" id="kitap-api" ref={root}>
      <h2>Kitap API&apos;leri</h2>
      <p className="muted api-hint">
        Kendi kitap kaynağını ekle: OPDS kataloğu (Calibre, Kavita gibi), JSON döndüren bir API ya da doğrudan bir EPUB bağlantısı. Türü kendiliğinden anlaşılır.
      </p>
      {apis.length > 0 && (
        <ul className="api-list">
          {apis.map((a) => (
            <li key={a.id} className="api-item">
              <div className="api-item-main">
                <strong>{a.name}</strong>
                <p className="api-url muted">{a.url}</p>
              </div>
              <div className="api-item-actions">
                <button type="button" className="btn btn-sm" onClick={() => { setMessage(null); setForm({ ...EMPTY, ...a }); }}>Düzenle</button>
                <button type="button" className="btn btn-sm danger" onClick={() => { removeBookApi(a.id); if (form.id === a.id) reset(); }}>Sil</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <form className="api-form" onSubmit={submit}>
        {field("name", "Ad", { required: true, maxLength: 80, placeholder: "Örn. Calibre kitaplığım" })}
        {field("url", "API adresi", { required: true, inputMode: "url", autoCapitalize: "none", spellCheck: false, placeholder: "https://ornek.com/api/kitaplar?ara={query}" })}
        <p className="muted">Aranan kelimenin geleceği yere <code>{"{query}"}</code> yaz. Yazmazsan adresteki liste gösterilir ve içinde aranır.</p>
        <div className="api-form-grid">
          {field("key", "Anahtar (isteğe bağlı)", { type: "password", autoComplete: "new-password" })}
          <label>Anahtar nasıl gönderilsin
            <select value={form.auth} onChange={change("auth")}>{AUTHS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </label>
        </div>
        <details>
          <summary>Gelişmiş: JSON alanları</summary>
          <p className="muted api-hint">Alanlar kendiliğinden bulunamazsa cevaptaki yollarını yaz, örneğin <code>data.books</code>.</p>
          <div className="api-form-grid">
            {field("list", "Kitap listesi", { placeholder: "results" })}
            {field("title", "Kitap adı", { placeholder: "title" })}
            {field("author", "Yazar", { placeholder: "authors" })}
            {field("epub", "EPUB alanı ya da adres şablonu", { placeholder: "https://ornek.com/{id}.epub" })}
          </div>
        </details>
        {message && <p className={message.ok ? "ok" : "bad"} role="status">{message.text}</p>}
        <div className="row-actions">
          <button className="btn btn-primary">{form.id ? "Değişikliği kaydet" : "Ekle"}</button>
          <button type="button" className="btn" disabled={busy} onClick={test}>{busy ? "Deneniyor" : "Dene"}</button>
          {form.id && <button type="button" className="btn" onClick={reset}>Vazgeç</button>}
        </div>
      </form>
    </section>
  );
}
