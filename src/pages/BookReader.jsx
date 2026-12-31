import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import { Jump, PageColors, Paper } from "../components/ReaderParts";
import { Empty, Loading, Segmented } from "../components/Ui";
import { apiBytes } from "../lib/api";
import { isCustom, openBookApi } from "../lib/bookApis";
import { DEVICE, readDeviceBook } from "../lib/deviceBooks";
import { openEpub } from "../lib/epub";
import { readingOf, saveReading, setBookmarks, setReaderSettings, SIZES, THEMES, useBookmarks, useReaderSettings } from "../lib/reading";
import { clamp, FLOWS, MOTIONS, usePageTurn } from "../lib/turn";

const PdfReader = lazy(() => import("../components/PdfReader"));

const GAP = 48; // sütunlar (sayfalar) arası boşluk
const LINES = [[1.4, "Sık"], [1.6, "Normal"], [1.85, "Geniş"]];
const WIDTHS = [[44, "Dar"], [34, "Orta"], [26, "Geniş"]]; // satır uzunluğu (em); kısaldıkça kenar boşluğu artar
const FONTS = [["serif", "Kitap"], ["sans", "Düz"]];

export default function BookReader() {
  const { source } = useParams();
  const [params] = useSearchParams();
  const key = params.get("key") || "";
  const navigate = useNavigate();
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState({});

  useEffect(() => {
    const stop = new AbortController();
    let book;
    setState({});
    const load = async () => {
      if (source === DEVICE) return readDeviceBook(key);
      if (isCustom(source)) return { bytes: await openBookApi(source, key, stop.signal) };
      return { bytes: await apiBytes(`/books/free/file?source=${encodeURIComponent(source)}&key=${encodeURIComponent(key)}`, { signal: stop.signal }) };
    };
    load()
      .then(async ({ bytes, title, author }) => {
        const { isPdf, openPdf } = await import("../lib/pdf");
        const pdf = isPdf(bytes);
        const opened = pdf ? await openPdf(bytes) : openEpub(bytes);
        if (stop.signal.aborted) return opened.close();
        book = opened;
        setState({ book: pdf ? { ...opened, title: title || opened.title || "PDF", author: author || opened.author } : opened, pdf });
      })
      .catch((e) => { if (!stop.signal.aborted) setState({ error: e.message }); });
    return () => { stop.abort(); book?.close(); };
  }, [source, key, attempt]);

  // Bağlantıyla doğrudan açıldıysa geri gidilecek sayfa yoktur.
  const close = useCallback(() => (window.history.state?.idx > 0 ? navigate(-1) : navigate("/books/free", { replace: true })), [navigate]);

  if (state.book) {
    const View = state.pdf ? PdfReader : Reader;
    return (
      <Suspense fallback={<div className="reader reader-wait"><Loading text="Kitap hazırlanıyor" /></div>}>
        <View key={`${source}/${key}`} book={state.book} id={{ source, key }} bookId={Number(params.get("book")) || undefined} onClose={close} />
      </Suspense>
    );
  }
  return (
    <div className="reader reader-wait">
      {state.error ? (
        <Empty title="Kitap açılamadı" text={state.error}>
          <div className="row-actions">
            <button className="btn btn-primary" onClick={() => setAttempt(attempt + 1)}>Yeniden dene</button>
            <button className="btn" onClick={close}>Geri dön</button>
          </div>
        </Empty>
      ) : (
        <>
          <Loading text={source === DEVICE ? "Kitap hazırlanıyor" : "Kitap hazırlanıyor. İlk açılış yarım dakika sürebilir."} />
          <button className="btn" onClick={close}>Vazgeç</button>
        </>
      )}
    </div>
  );
}

function Reader({ book, id, bookId, onClose }) {
  const settings = useReaderSettings();
  const { size, theme, font, line, width, flow, motion } = settings;
  const paged = flow === "pages";
  const [, pageColor, ink] = THEMES[theme] || ["", settings.page, settings.ink];

  const view = useRef(null);
  const body = useRef(null);
  const nodes = useRef([]); // bölümün yazı parçaları ve başlangıç harfleri
  const place = useRef(null); // okunan yer: { offset }, ya da sayfa çevrilene kadar { anchor } / { end } / { fraction }
  const columns = useRef(0); // bir sayfanın eni, boşluk dahil
  const drawn = useRef(-1);
  const pageRef = useRef(0);
  const [saved] = useState(() => readingOf(id));
  const [chapter, setChapter] = useState(() => clamp(saved?.chapter || 0, 0, book.chapters.length - 1));
  const [page, setPage] = useState({ index: 0, count: 1 });
  const [percent, setPercent] = useState(saved?.percent || 0);
  const [current, setCurrent] = useState(-1); // içindekilerde bulunulan başlık
  const [panel, setPanel] = useState(null);
  const [list, setList] = useState("toc"); // içindekiler panelinde açık olan liste
  const [span, setSpan] = useState({ start: 0, end: 0 }); // ekrandaki harf aralığı
  const [back, setBack] = useState(null); // atlamadan önce okunan yer
  const jumped = useRef(false);
  const finishTurn = useRef(null);
  const bookmarks = useBookmarks(id);
  const [bars, setBars] = useState(true);
  if (!place.current) place.current = { offset: saved?.offset || 0 };

  const pageOf = useCallback((rect) => Math.floor((rect.left - body.current.getBoundingClientRect().left + 1) / columns.current), []);

  const charRect = useCallback((offset) => {
    const list = nodes.current;
    if (!list.length) return null;
    let i = list.length - 1;
    while (i > 0 && list[i].start > offset) i--;
    const { node } = list[i];
    // Daraltılmış boşlukların yeri olmaz, ilk görünen harf aranır.
    for (let at = clamp(offset - list[i].start, 0, node.length - 1); at < node.length; at++) {
      const range = document.createRange();
      range.setStart(node, at);
      range.setEnd(node, at + 1);
      const rect = range.getClientRects()[0];
      if (rect) return rect;
    }
    return null;
  }, []);

  // Ekranda görünen ilk harf (ahead: ekrandan sonraki ilk harf). Yazılar sırayla dizildiği için ikili arama yeter.
  const firstVisible = useCallback((ahead = false) => {
    const list = nodes.current;
    if (!list.length) return 0;
    const { top, bottom } = view.current.getBoundingClientRect();
    const reached = (offset) => {
      const rect = charRect(offset);
      return !rect || (paged ? pageOf(rect) >= pageRef.current + (ahead ? 1 : 0) : ahead ? rect.top >= bottom : rect.bottom > top + 1);
    };
    let low = 0;
    let high = list.at(-1).start + list.at(-1).node.length;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (reached(mid)) high = mid;
      else low = mid + 1;
    }
    return low;
  }, [charRect, pageOf, paged]);

  // Sayfa numarasını, yüzdeyi ve içindekiler başlığını tazeler; istenirse yeri kaydeder.
  const report = useCallback((count) => {
    const el = view.current;
    const max = el.scrollHeight - el.clientHeight;
    const done = paged ? (pageRef.current + 1) / count : max > 0 ? Math.min(1, el.scrollTop / max) : 1;
    const total = book.chapters.reduce((s, c) => s + c.size, 0);
    const before = book.chapters.slice(0, chapter).reduce((s, c) => s + c.size, 0);
    const next = Math.round(((before + book.chapters[chapter].size * done) / total) * 100);

    let heading = -1;
    const top = el.getBoundingClientRect().top;
    book.toc.forEach((t, i) => {
      if (t.chapter > chapter) return;
      if (t.chapter === chapter && t.anchor) {
        const target = body.current.querySelector(`[data-id="${CSS.escape(t.anchor)}"]`);
        const rect = target?.getBoundingClientRect();
        if (rect && (paged ? pageOf(rect) > pageRef.current : rect.top > top + 80)) return;
      }
      heading = i;
    });
    setPage({ index: pageRef.current, count });
    setSpan({ start: firstVisible(), end: firstVisible(true) });
    setPercent(next);
    setCurrent(heading);
    saveReading({ ...id, title: book.title, author: book.author, chapter, offset: place.current.offset ?? firstVisible(), percent: next, ...(bookId && { bookId }) });
  }, [book, bookId, chapter, firstVisible, id.source, id.key, pageOf, paged]); // eslint-disable-line react-hooks/exhaustive-deps

  const show = useCallback((index) => {
    pageRef.current = index;
    body.current.style.transform = `translateX(${-index * columns.current}px)`;
  }, []);

  const countPages = () => Math.max(1, Math.round((body.current.scrollWidth + GAP) / columns.current));

  // Bölümü yerleştirir ve okunan yeri yeniden bulur. Yazı ayarı ya da ekran değişince de çalışır.
  const arrange = useCallback(() => {
    const el = view.current;
    const text = body.current;
    text.style.transform = "";
    if (paged) {
      const w = Math.floor(el.clientWidth);
      columns.current = w + GAP;
      Object.assign(text.style, { width: `${w}px`, height: `${el.clientHeight}px`, columnWidth: `${w}px`, columnGap: `${GAP}px` });
      text.style.setProperty("--fit", `${el.clientHeight}px`);
    } else {
      Object.assign(text.style, { width: "", height: "", columnWidth: "", columnGap: "" });
      text.style.setProperty("--fit", "80vh");
    }

    const { offset, anchor, end, fraction } = place.current;
    const count = paged ? countPages() : 1;
    const target = anchor && text.querySelector(`[data-id="${CSS.escape(anchor)}"]`);
    const rect = target ? target.getBoundingClientRect() : offset ? charRect(offset) : null;
    if (paged) {
      show(end ? count - 1 : fraction ? clamp(Math.floor(fraction * count), 0, count - 1) : rect ? clamp(pageOf(rect), 0, count - 1) : 0);
    } else {
      pageRef.current = 0;
      el.scrollTop = end ? el.scrollHeight : fraction ? fraction * (el.scrollHeight - el.clientHeight) : rect ? rect.top - el.getBoundingClientRect().top + el.scrollTop - 4 : 0;
    }
    report(count);
  }, [charRect, pageOf, paged, report, show]);

  useLayoutEffect(() => {
    let active = true;
    if (drawn.current !== chapter) {
      drawn.current = chapter;
      body.current.replaceChildren(book.render(chapter));
      const walker = document.createTreeWalker(body.current, NodeFilter.SHOW_TEXT);
      nodes.current = [];
      for (let start = 0; walker.nextNode();) {
        const node = walker.currentNode;
        if (!node.data.trim()) continue;
        nodes.current.push({ node, start });
        start += node.length;
      }
    }
    arrange();
    // Resimler ve yazı tipi yüklenince sayfa sayısı değişir.
    const images = [...body.current.querySelectorAll("img")].filter((i) => !i.complete).map((i) => i.decode().catch(() => {}));
    Promise.all([document.fonts.ready, ...images]).then(() => { if (active) arrange(); });
    return () => { active = false; };
  }, [arrange, book, chapter, size, font, line, width]);

  useEffect(() => {
    let w = view.current.clientWidth;
    let h = view.current.clientHeight;
    const observer = new ResizeObserver(() => {
      if (!view.current || (view.current.clientWidth === w && view.current.clientHeight === h)) return;
      w = view.current.clientWidth;
      h = view.current.clientHeight;
      arrange();
    });
    observer.observe(view.current);
    return () => observer.disconnect();
  }, [arrange]);

  useEffect(() => { document.title = `${book.title} | Movie App`; }, [book]);
  useEffect(() => {
    const root = document.documentElement;
    root.style.overflow = "hidden";
    return () => { root.style.overflow = ""; };
  }, []);

  const go = useCallback((target, where = { offset: 0 }) => {
    if (target < 0 || target >= book.chapters.length) return;
    place.current = where;
    if (target === chapter) arrange();
    else setChapter(target);
  }, [arrange, book, chapter]);

  // Uzağa atlar; okunan yere tek dokunuşla dönülebilir.
  const jump = useCallback((target, where) => {
    finishTurn.current?.();
    // Art arda atlamalarda ilk yer korunur; sayfa çevrilince okunan yer yenilenir.
    if (!jumped.current || !paged) setBack({ chapter, offset: place.current.offset ?? firstVisible(), percent });
    jumped.current = true;
    go(target, where);
  }, [chapter, firstVisible, go, paged, percent]);

  const total = book.chapters.reduce((s, c) => s + c.size, 0);
  const spotAt = (value) => {
    let rest = (value / 100) * total;
    let i = 0;
    while (i < book.chapters.length - 1 && rest >= book.chapters[i].size) rest -= book.chapters[i++].size;
    return { chapter: i, fraction: Math.min(1, rest / book.chapters[i].size) };
  };

  const isHere = (m) => m.chapter === chapter && m.offset >= span.start && m.offset < Math.max(span.end, span.start + 1);
  const marked = bookmarks.some(isHere);
  const toggleMark = () => {
    if (marked) return setBookmarks(id, bookmarks.filter((m) => !isHere(m)));
    let text = "";
    for (const { node, start } of nodes.current) {
      if (start + node.length <= span.start) continue;
      text += ` ${node.data.slice(Math.max(0, span.start - start))}`;
      if (text.length > 200) break;
    }
    text = text.replace(/\s+/g, " ").trim().slice(0, 110);
    setBookmarks(id, [...bookmarks, { chapter, offset: span.start, percent, label: book.toc[current]?.label || "", text, at: Date.now() }]);
  };

  const step = useCallback((step) => {
    jumped.current = false;
    if (!paged) {
      const el = view.current;
      const room = step > 0 ? el.scrollHeight - el.clientHeight - el.scrollTop : el.scrollTop;
      if (room > 2) el.scrollBy({ top: step * el.clientHeight * 0.9 });
      else go(chapter + step, step > 0 ? { offset: 0 } : { end: true });
      return;
    }
    const count = countPages();
    const next = pageRef.current + step;
    if (next < 0) return go(chapter - 1, { end: true });
    if (next >= count) return go(chapter + 1);
    show(next);
    place.current = { offset: firstVisible() };
    report(count);
  }, [chapter, firstVisible, go, paged, report, show]);

  // Bölümün kopyası boş zamanda hazırlanır; çevirirken eski sayfayı o gösterir.
  const copy = useRef(null);
  const copied = useRef({});
  const mirror = useCallback(() => {
    if (!copy.current || !paged) return false;
    if (copied.current.el !== copy.current || copied.current.chapter !== drawn.current) {
      copy.current.replaceChildren(...body.current.cloneNode(true).childNodes);
      copied.current = { el: copy.current, chapter: drawn.current };
    }
    copy.current.style.cssText = body.current.style.cssText;
    return true;
  }, [paged]);
  useEffect(() => {
    if (motion === "none") return;
    const timer = setTimeout(mirror, 350);
    return () => clearTimeout(timer);
  }, [mirror, motion, chapter, page.count, size, font, line, width]);

  const turner = usePageTurn({
    motion, step, capture: mirror,
    edge: (by) => (by < 0 ? chapter === 0 && pageRef.current === 0 : chapter === book.chapters.length - 1 && pageRef.current >= page.count - 1),
  });
  const turnPage = turner.turn;
  useLayoutEffect(() => { finishTurn.current = turner.finish; }, [turner.finish]);
  const turn = useCallback((by) => (paged ? turnPage(by) : step(by)), [paged, step, turnPage]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape") return panel ? setPanel(null) : onClose();
      if (panel || e.target.closest("button, input, [role=link]")) {
        if (e.key === " " || e.key === "Enter" || panel) return;
      }
      const step = { ArrowRight: 1, PageDown: 1, " ": e.shiftKey ? -1 : 1, ArrowLeft: -1, PageUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      turn(step);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, panel, turn]);

  const scrollTimer = useRef(null);
  useEffect(() => () => clearTimeout(scrollTimer.current), [chapter, arrange]);
  const onScroll = () => {
    if (paged) { view.current.scrollLeft = 0; return; } // tarayıcının "bul" özelliği kutuyu kaydırabilir
    clearTimeout(scrollTimer.current);
    scrollTimer.current = setTimeout(() => {
      place.current = { offset: firstVisible() };
      report(1);
    }, 200);
  };

  const follow = (link) => jump(Number(link.dataset.chapter), link.dataset.anchor ? { anchor: link.dataset.anchor } : { offset: 0 });
  const onClick = (e) => {
    const link = e.target.closest("[data-chapter]");
    if (link) return follow(link);
    if (!window.getSelection().isCollapsed) return;
    if (panel) return setPanel(null);
    const x = e.clientX / window.innerWidth;
    if (paged && x < 0.3) turn(-1);
    else if (paged && x > 0.7) turn(1);
    else setBars(!bars);
  };

  const wheel = useRef(0);
  const onWheel = (e) => {
    if (!paged || e.ctrlKey || Math.abs(e.deltaY) < 8 || e.timeStamp - wheel.current < 350) return;
    wheel.current = e.timeStamp;
    turn(e.deltaY > 0 ? 1 : -1);
  };

  const toggle = (name) => setPanel(panel === name ? null : name);
  const set = (name) => (value) => setReaderSettings({ [name]: value });
  const first = chapter === 0;
  const last = chapter === book.chapters.length - 1;

  return (
    <div className="reader" data-bars={bars || panel ? "" : undefined} style={{ "--page": pageColor, "--ink": ink }}>
      <header className="rd-bar">
        <button type="button" onClick={onClose} aria-label="Okuyucuyu kapat" title="Kapat"><i className="bi bi-arrow-left" aria-hidden="true" /></button>
        <p><strong>{book.title}</strong>{current >= 0 && book.toc[current].label !== book.title && <span>{book.toc[current].label}</span>}</p>
        <button type="button" aria-pressed={marked} onClick={toggleMark} aria-label="Bu sayfayı işaretle" title={marked ? "İşareti kaldır" : "Bu sayfayı işaretle"}><i className={`bi bi-bookmark${marked ? "-fill" : ""}`} aria-hidden="true" /></button>
        <button type="button" aria-expanded={panel === "toc"} onClick={() => toggle("toc")} aria-label="Bölümler ve işaretler" title="Bölümler ve işaretler"><i className="bi bi-list-ul" aria-hidden="true" /></button>
        <button type="button" aria-expanded={panel === "settings"} onClick={() => toggle("settings")} aria-label="Görünüm ayarları" title="Görünüm ayarları"><i className="bi bi-type" aria-hidden="true" /></button>
      </header>

      <div className="rd-stage" onClick={onClick} onWheel={onWheel} {...(paged && { onTouchStart: turner.touch.start, onTouchMove: turner.touch.move, onTouchEnd: turner.touch.end, onTouchCancel: (e) => turner.touch.end(e, true) })}>
        <Paper turner={turner} ghost={paged && motion !== "none" && (
          <div className="rd-view" data-flow="pages" style={{ fontSize: size, lineHeight: line, "--measure": `${width}em` }}>
            <div className="rd-text" ref={copy} lang={book.lang} data-font={font} />
          </div>
        )}>
        {marked && <i className="bi bi-bookmark-fill rd-ribbon" aria-hidden="true" />}
        <div className="rd-view" ref={view} data-flow={flow} onScroll={onScroll}
          style={{ fontSize: size, lineHeight: line, "--measure": `${width}em` }}>
          <div className="rd-text" ref={body} lang={book.lang} data-font={font}
            onKeyDown={(e) => { if (e.key === "Enter" && e.target.dataset.chapter) follow(e.target); }} />
          {!paged && (
            <div className="rd-ends" onClick={(e) => e.stopPropagation()}>
              <button type="button" disabled={first} onClick={() => go(chapter - 1)}>Önceki bölüm</button>
              <button type="button" disabled={last} onClick={() => go(chapter + 1)}>Sonraki bölüm</button>
            </div>
          )}
        </div>
        </Paper>
      </div>

      <footer className="rd-foot">
        <button type="button" onClick={() => turn(-1)} disabled={first && page.index === 0 && paged} aria-label="Önceki sayfa"><i className="bi bi-chevron-left" aria-hidden="true" /></button>
        <button type="button" className="rd-where" aria-expanded={panel === "go"} onClick={() => toggle("go")} title="Sayfaya git">{paged && `Bu bölümde ${page.index + 1} / ${page.count} · `}%{percent}</button>
        <button type="button" onClick={() => turn(1)} disabled={last && page.index === page.count - 1 && paged} aria-label="Sonraki sayfa"><i className="bi bi-chevron-right" aria-hidden="true" /></button>
      </footer>

      {panel === "toc" && (
        <nav className="rd-panel rd-toc" aria-label="Bölümler ve işaretler">
          <Segmented label="Liste" value={list} options={[["toc", "Bölümler"], ["marks", `İşaretler (${bookmarks.length})`]]} onChange={setList} />
          {list === "marks" && (bookmarks.length ? (
            <ul>
              {bookmarks.map((m) => (
                <li key={`${m.chapter}/${m.offset}`}>
                  <button type="button" aria-current={isHere(m) || undefined} onClick={() => { setPanel(null); jump(m.chapter, { offset: m.offset }); }}>
                    <small>%{m.percent}{m.label && ` · ${m.label}`}</small>{m.text || "Resimli sayfa"}
                  </button>
                  <button type="button" className="rd-unmark" aria-label="İşareti sil" title="İşareti sil" onClick={() => setBookmarks(id, bookmarks.filter((x) => x !== m))}><i className="bi bi-x-lg" aria-hidden="true" /></button>
                </li>
              ))}
            </ul>
          ) : <p>Henüz işaret yok. Bir sayfayı işaretlemek için üstteki yer imi simgesine bas.</p>)}
          {list === "toc" && !book.toc.length && <p>Bu kitapta bölüm listesi yok.</p>}
          {list === "toc" && <ol>
            {book.toc.map((t, i) => (
              <li key={i}><button type="button" ref={i === current ? (el) => el?.scrollIntoView({ block: "center" }) : undefined} aria-current={i === current || undefined}
                style={{ paddingLeft: 12 + t.depth * 16 }} onClick={() => { setPanel(null); jump(t.chapter, t.anchor ? { anchor: t.anchor } : { offset: 0 }); }}>{t.label}</button></li>
            ))}
          </ol>}
        </nav>
      )}

      {panel === "go" && (
        <section className="rd-panel rd-go" aria-label="Sayfaya git">
          {paged && page.count > 1 && (
            <>
              <Jump label="Bu bölümde sayfa" min={1} max={page.count} value={page.index + 1} text={(v) => `${v} / ${page.count}`}
                onJump={(v) => jump(chapter, { fraction: (v - 0.5) / page.count })} />
              <form key={`${chapter}/${page.index}`} onSubmit={(e) => {
                e.preventDefault();
                const v = clamp(Math.round(Number(new FormData(e.currentTarget).get("page"))) || 1, 1, page.count);
                jump(chapter, { fraction: (v - 0.5) / page.count });
              }}>
                <label>Sayfa no<input name="page" type="number" inputMode="numeric" min={1} max={page.count} defaultValue={page.index + 1} /></label>
                <button>Git</button>
              </form>
            </>
          )}
          <Jump label="Kitabın tamamında" min={0} max={100} value={percent} text={(v) => `%${v}`}
            onJump={(v) => { const spot = spotAt(v); jump(spot.chapter, spot.fraction ? { fraction: spot.fraction } : { offset: 0 }); }} />
          <div className="rd-steps">
            <button type="button" disabled={first} onClick={() => jump(chapter - 1, { offset: 0 })}>Önceki bölüm</button>
            <button type="button" disabled={last} onClick={() => jump(chapter + 1, { offset: 0 })}>Sonraki bölüm</button>
          </div>
          {back && <button type="button" className="rd-back" onClick={() => { setBack(null); jumped.current = false; go(back.chapter, { offset: back.offset }); }}><i className="bi bi-arrow-counterclockwise" aria-hidden="true" /> Kaldığım yere dön (%{back.percent})</button>}
        </section>
      )}

      {panel === "settings" && (
        <section className="rd-panel rd-settings" aria-label="Görünüm ayarları">
          <h2 id="rd-size">Yazı boyutu</h2>
          <div className="rd-size" role="group" aria-labelledby="rd-size">
            <button type="button" aria-label="Yazıyı küçült" disabled={size <= SIZES.min} onClick={() => set("size")(size - 1)}><small>A</small></button>
            <input type="range" aria-label="Yazı boyutu" min={SIZES.min} max={SIZES.max} value={size} onChange={(e) => set("size")(Number(e.target.value))} />
            <button type="button" aria-label="Yazıyı büyüt" disabled={size >= SIZES.max} onClick={() => set("size")(size + 1)}><big>A</big></button>
            <output>{size}</output>
          </div>
          <PageColors />
          <h2>Yazı tipi</h2>
          <Segmented label="Yazı tipi" value={font} options={FONTS} onChange={set("font")} />
          <h2>Satır aralığı</h2>
          <Segmented label="Satır aralığı" value={line} options={LINES} onChange={set("line")} />
          <h2>Kenar boşluğu</h2>
          <Segmented label="Kenar boşluğu" value={width} options={WIDTHS} onChange={set("width")} />
          <h2>Sayfa düzeni</h2>
          <Segmented label="Sayfa düzeni" value={flow} options={FLOWS} onChange={set("flow")} />
          {paged && (
            <>
              <h2>Sayfa geçişi</h2>
              <Segmented label="Sayfa geçişi" value={motion} options={MOTIONS} onChange={set("motion")} />
            </>
          )}
        </section>
      )}
    </div>
  );
}
