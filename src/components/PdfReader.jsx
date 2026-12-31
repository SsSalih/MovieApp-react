import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { outlineOf } from "../lib/pdf";
import { readingOf, saveReading, setBookmarks, setReaderSettings, THEMES, useBookmarks, useReaderSettings } from "../lib/reading";
import { clamp, FLOWS, MOTIONS, usePageTurn } from "../lib/turn";
import { Jump, PageColors, Paper } from "./ReaderParts";
import { Segmented } from "./Ui";

const ZOOMS = [1, 1.25, 1.5, 2, 2.5, 3, 4];
const MAX_WIDTH = 900; // kaydırarak okurken sayfanın eni
const light = (hex) => [1, 3, 5].reduce((sum, i, k) => sum + parseInt(hex.slice(i, i + 2), 16) * [0.3, 0.59, 0.11][k], 0);

function Page({ book, number, size, width }) {
  const holder = useRef(null);
  const [failed, setFailed] = useState(false);
  useLayoutEffect(() => {
    let gone = false;
    const job = book.take(number, width);
    const place = () => { if (!gone) holder.current.replaceChildren(job.canvas); };
    if (job.ready) place();
    else job.done.then(place, () => { if (!gone) setFailed(true); });
    return () => { gone = true; book.drop(job); };
  }, [book, number, width]);
  return (
    <div className="pdf-page" role="img" aria-label={`Sayfa ${number}`} style={{ width, height: (width * size.height) / size.width }}>
      <div ref={holder} />
      {failed && <p>Bu sayfa çizilemedi.</p>}
    </div>
  );
}

export default function PdfReader({ book, id, bookId, onClose }) {
  const settings = useReaderSettings();
  const { theme, flow, motion } = settings;
  const paged = flow === "pages";
  const [, pageColor, ink] = THEMES[theme] || ["", settings.page, settings.ink];
  const last = book.count - 1;

  const view = useRef(null);
  const sheet = useRef(null);
  const [saved] = useState(() => readingOf(id));
  const [index, setIndex] = useState(() => clamp(saved?.chapter || 0, 0, last));
  const [box, setBox] = useState(null); // okuma alanının boyu
  const [sizes, setSizes] = useState({}); // sayfa boyları geldikçe dolar, gelmeyen ilk sayfa gibi sayılır
  const [seen, setSeen] = useState([index, index]); // kaydırırken ekrandaki sayfalar
  const [zoom, setZoom] = useState(1);
  const [toc, setToc] = useState([]);
  const [panel, setPanel] = useState(null);
  const [list, setList] = useState("toc");
  const [back, setBack] = useState(null); // atlamadan önce okunan sayfa
  const jumped = useRef(false);
  const [bars, setBars] = useState(true);
  const bookmarks = useBookmarks(id);

  const sizeOf = useCallback((i) => sizes[i] || book.first, [book, sizes]);
  const widthOf = useCallback((i) => {
    const { width, height } = sizeOf(i);
    const fit = paged ? Math.min(box.w / width, box.h / height) * width : Math.min(MAX_WIDTH, box.w - 12);
    return Math.max(1, Math.floor(fit * zoom));
  }, [box, paged, sizeOf, zoom]);

  useLayoutEffect(() => {
    const el = view.current;
    const measure = () => setBox((old) => (old?.w === el.offsetWidth && old.h === el.offsetHeight ? old : { w: el.offsetWidth, h: el.offsetHeight }));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Komşu sayfalar önceden hazırlanır, çevirince beklenmez.
  const [from, to] = useMemo(() => (paged ? [index - 1, index + 1] : [seen[0] - 1, seen[1] + 1]).map((i) => clamp(i, 0, last)), [index, last, paged, seen]);
  useEffect(() => {
    let gone = false;
    const missing = [];
    for (let i = from; i <= to; i++) if (!sizes[i]) missing.push(i);
    if (missing.length)
      Promise.all(missing.map(async (i) => [i, await book.size(i + 1).catch(() => book.first)]))
        .then((found) => { if (!gone) setSizes((old) => ({ ...old, ...Object.fromEntries(found) })); });
    return () => { gone = true; };
  }, [book, from, sizes, to]);
  const ahead = useRef([]);
  useEffect(() => {
    if (!box || !paged) return;
    const next = [];
    for (let i = from; i <= to; i++) if (sizes[i]) next.push(book.take(i + 1, widthOf(i)));
    ahead.current.forEach(book.drop);
    ahead.current = next;
  }, [book, box, from, paged, sizes, to, widthOf]);
  useEffect(() => () => { ahead.current.forEach(book.drop); ahead.current = []; }, [book, paged]);

  useEffect(() => { outlineOf(book.doc).then(setToc, () => {}); }, [book]);
  useEffect(() => { document.title = `${book.title} | Movie App`; }, [book]);
  useEffect(() => {
    const root = document.documentElement;
    root.style.overflow = "hidden";
    return () => { root.style.overflow = ""; };
  }, []);

  const percent = Math.round(((index + 1) / book.count) * 100);
  useEffect(() => {
    saveReading({ ...id, title: book.title, author: book.author, chapter: index, offset: 0, percent, ...(bookId && { bookId }) });
  }, [book, bookId, id.source, id.key, index, percent]); // eslint-disable-line react-hooks/exhaustive-deps

  const pageAt = (i) => sheet.current.children[i];
  const indexRef = useRef(index);
  useLayoutEffect(() => { indexRef.current = index; }, [index]);

  // Düzen değişince ya da ekran dönünce okunan sayfa yerinde kalır.
  useLayoutEffect(() => {
    if (!box) return;
    view.current.scrollTop = paged ? 0 : pageAt(indexRef.current).offsetTop;
  }, [box, paged]);

  // Yakınlaştırınca ekranın ortasındaki yer ortada kalır.
  const centre = useRef(null);
  const zoomTo = useCallback((value) => {
    const el = view.current;
    centre.current = [(el.scrollLeft + el.clientWidth / 2) / el.scrollWidth, (el.scrollTop + el.clientHeight / 2) / el.scrollHeight];
    setZoom(clamp(value, 1, ZOOMS.at(-1)));
  }, []);
  useLayoutEffect(() => {
    if (!centre.current) return;
    const el = view.current;
    el.scrollLeft = centre.current[0] * el.scrollWidth - el.clientWidth / 2;
    el.scrollTop = centre.current[1] * el.scrollHeight - el.clientHeight / 2;
    centre.current = null;
  }, [zoom]);
  const zoomIn = () => zoomTo(ZOOMS.find((z) => z > zoom + 0.01) || ZOOMS.at(-1));
  const zoomOut = () => zoomTo(ZOOMS.findLast((z) => z < zoom - 0.01) || 1);

  const go = useCallback((target) => {
    const next = clamp(target, 0, last);
    indexRef.current = next;
    setIndex(next);
    view.current.scrollTop = paged ? 0 : pageAt(next).offsetTop;
  }, [last, paged]);
  const jump = (target) => {
    turner.finish();
    if (!jumped.current) setBack(index);
    jumped.current = true;
    go(target);
  };
  // Çevirirken eski sayfanın tuvali olduğu yerde ghost katmanına geçer.
  const old = useRef(null);
  const capture = () => {
    const page = sheet.current.firstElementChild;
    const canvas = page?.querySelector("canvas");
    if (!canvas || !old.current) return false;
    const a = page.getBoundingClientRect();
    const b = view.current.getBoundingClientRect();
    Object.assign(old.current.style, { left: `${a.left - b.left}px`, top: `${a.top - b.top}px`, width: `${a.width}px`, height: `${a.height}px` });
    old.current.replaceChildren(canvas);
    return true;
  };
  const turner = usePageTurn({
    motion, capture, step: (by) => go(indexRef.current + by),
    edge: (by) => indexRef.current + by < 0 || indexRef.current + by > last,
  });
  const turnPage = turner.turn;
  const turn = useCallback((by) => {
    jumped.current = false;
    if (paged) turnPage(by);
    else view.current.scrollBy({ top: by * view.current.clientHeight * 0.9 });
  }, [paged, turnPage]);

  const onScroll = () => {
    if (paged) return;
    const el = view.current;
    const pages = sheet.current.children;
    const at = (y) => {
      let low = 0;
      let high = last;
      while (low < high) {
        const mid = (low + high + 1) >> 1;
        if (pages[mid].offsetTop <= y) low = mid;
        else high = mid - 1;
      }
      return low;
    };
    const top = at(el.scrollTop);
    const bottom = at(el.scrollTop + el.clientHeight);
    setSeen((old) => (old[0] === top && old[1] === bottom ? old : [top, bottom]));
    const now = el.scrollTop + el.clientHeight >= el.scrollHeight - 2 ? last : at(el.scrollTop + el.clientHeight / 3);
    if (now !== indexRef.current) { indexRef.current = now; setIndex(now); }
  };

  const mark = bookmarks.find((m) => m.chapter === index);
  let current = -1;
  toc.forEach((t, i) => { if (t.chapter <= index && (current < 0 || t.chapter >= toc[current].chapter)) current = i; });
  const toggleMark = () => setBookmarks(id, mark ? bookmarks.filter((m) => m !== mark)
    : [...bookmarks, { chapter: index, offset: 0, percent, label: toc[current]?.label || "", text: `Sayfa ${index + 1}`, at: Date.now() }]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape") return panel ? setPanel(null) : onClose();
      if (panel || (e.target.closest("button, input") && (e.key === " " || e.key === "Enter"))) return;
      const step = { ArrowRight: 1, PageDown: 1, " ": e.shiftKey ? -1 : 1, ArrowLeft: -1, PageUp: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      turn(step);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, panel, turn]);

  const touch = useRef(null);
  const pinched = useRef(0);
  const spread = ([a, b]) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
  const onClick = (e) => {
    if (e.timeStamp - pinched.current < 400) return;
    if (panel) return setPanel(null);
    const x = e.clientX / window.innerWidth;
    if (paged && x < 0.3) turn(-1);
    else if (paged && x > 0.7) turn(1);
    else setBars(!bars);
  };
  const swipe = paged && zoom === 1; // büyütülmüş sayfada parmak sayfayı gezdirir
  const onTouchStart = (e) => {
    touch.current = e.touches.length === 2 ? { spread: spread(e.touches), scale: 1 } : null;
    if (e.touches.length === 2) turner.finish();
    if (swipe) turner.touch.start(e);
  };
  // İki parmakla açarken sayfa gerilerek izler, parmaklar kalkınca net çizilir.
  const onTouchMove = (e) => {
    if (!touch.current || e.touches.length !== 2) return swipe ? turner.touch.move(e) : undefined;
    touch.current.scale = clamp(spread(e.touches) / touch.current.spread, 1 / zoom, ZOOMS.at(-1) / zoom);
    const el = view.current;
    sheet.current.style.transformOrigin = `${el.scrollLeft + el.clientWidth / 2}px ${el.scrollTop + el.clientHeight / 2}px`;
    sheet.current.style.transform = `scale(${touch.current.scale})`;
  };
  const onTouchEnd = (e) => {
    const start = touch.current;
    touch.current = null;
    if (!start) return swipe ? turner.touch.end(e, e.type === "touchcancel") : undefined;
    pinched.current = e.timeStamp;
    sheet.current.style.transform = "";
    zoomTo(zoom * start.scale);
  };
  const wheel = useRef(0);
  const onWheel = (e) => {
    if (!paged || zoom > 1 || e.ctrlKey || Math.abs(e.deltaY) < 8 || e.timeStamp - wheel.current < 350) return;
    wheel.current = e.timeStamp;
    turn(e.deltaY > 0 ? 1 : -1);
  };

  const toggle = (name) => setPanel(panel === name ? null : name);
  const set = (name) => (value) => setReaderSettings({ [name]: value });
  const pages = useMemo(() => Array.from({ length: paged ? 0 : book.count }, (_, i) => i), [book, paged]);

  return (
    <div className="reader" data-bars={bars || panel ? "" : undefined} data-dark={light(ink) > light(pageColor) ? "" : undefined} style={{ "--page": pageColor, "--ink": ink }}>
      <header className="rd-bar">
        <button type="button" onClick={onClose} aria-label="Okuyucuyu kapat" title="Kapat"><i className="bi bi-arrow-left" aria-hidden="true" /></button>
        <p><strong>{book.title}</strong>{current >= 0 && <span>{toc[current].label}</span>}</p>
        <button type="button" aria-pressed={Boolean(mark)} onClick={toggleMark} aria-label="Bu sayfayı işaretle" title={mark ? "İşareti kaldır" : "Bu sayfayı işaretle"}><i className={`bi bi-bookmark${mark ? "-fill" : ""}`} aria-hidden="true" /></button>
        <button type="button" aria-expanded={panel === "toc"} onClick={() => toggle("toc")} aria-label="Bölümler ve işaretler" title="Bölümler ve işaretler"><i className="bi bi-list-ul" aria-hidden="true" /></button>
        <button type="button" aria-expanded={panel === "settings"} onClick={() => toggle("settings")} aria-label="Görünüm ayarları" title="Görünüm ayarları"><i className="bi bi-zoom-in" aria-hidden="true" /></button>
      </header>

      <div className="rd-stage" onClick={onClick} onTouchStart={onTouchStart} onTouchMove={onTouchMove} onTouchEnd={onTouchEnd} onTouchCancel={onTouchEnd} onWheel={onWheel}>
        <Paper turner={turner} ghost={paged && <div className="pdf-old"><div className="pdf-page" ref={old} /></div>}>
          {mark && <i className="bi bi-bookmark-fill rd-ribbon" aria-hidden="true" />}
          <div className="pdf-view" ref={view} data-flow={flow} data-zoomed={zoom > 1 ? "" : undefined} onScroll={onScroll}>
            <div className="pdf-sheet" ref={sheet}>
              {box && paged && <Page key={index} book={book} number={index + 1} size={sizeOf(index)} width={widthOf(index)} />}
              {box && pages.map((i) => (i >= from && i <= to
                ? <Page key={i} book={book} number={i + 1} size={sizeOf(i)} width={widthOf(i)} />
                : <div key={i} className="pdf-page" style={{ width: widthOf(i), height: (widthOf(i) * sizeOf(i).height) / sizeOf(i).width }} />))}
            </div>
          </div>
        </Paper>
      </div>

      <footer className="rd-foot">
        <button type="button" onClick={() => turn(-1)} disabled={index === 0} aria-label="Önceki sayfa"><i className="bi bi-chevron-left" aria-hidden="true" /></button>
        <button type="button" className="rd-where" aria-expanded={panel === "go"} onClick={() => toggle("go")} title="Sayfaya git">{index + 1} / {book.count} · %{percent}</button>
        <button type="button" onClick={() => turn(1)} disabled={index === last} aria-label="Sonraki sayfa"><i className="bi bi-chevron-right" aria-hidden="true" /></button>
      </footer>

      {panel === "toc" && (
        <nav className="rd-panel rd-toc" aria-label="Bölümler ve işaretler">
          <Segmented label="Liste" value={list} options={[["toc", "Bölümler"], ["marks", `İşaretler (${bookmarks.length})`]]} onChange={setList} />
          {list === "marks" && (bookmarks.length ? (
            <ul>
              {bookmarks.map((m) => (
                <li key={m.chapter}>
                  <button type="button" aria-current={m === mark || undefined} onClick={() => { setPanel(null); jump(m.chapter); }}>
                    <small>%{m.percent}{m.label && ` · ${m.label}`}</small>{m.text}
                  </button>
                  <button type="button" className="rd-unmark" aria-label="İşareti sil" title="İşareti sil" onClick={() => setBookmarks(id, bookmarks.filter((x) => x !== m))}><i className="bi bi-x-lg" aria-hidden="true" /></button>
                </li>
              ))}
            </ul>
          ) : <p>Henüz işaret yok. Bir sayfayı işaretlemek için üstteki yer imi simgesine bas.</p>)}
          {list === "toc" && !toc.length && <p>Bu PDF&apos;te bölüm listesi yok. Alttaki sayfa numarasına basıp istediğin sayfaya gidebilirsin.</p>}
          {list === "toc" && <ol>
            {toc.map((t, i) => (
              <li key={i}><button type="button" ref={i === current ? (el) => el?.scrollIntoView({ block: "center" }) : undefined} aria-current={i === current || undefined}
                style={{ paddingLeft: 12 + t.depth * 16 }} onClick={() => { setPanel(null); jump(t.chapter); }}>{t.label}</button></li>
            ))}
          </ol>}
        </nav>
      )}

      {panel === "go" && (
        <section className="rd-panel rd-go" aria-label="Sayfaya git">
          {last > 0 && <Jump label="Sayfa" min={1} max={book.count} value={index + 1} text={(v) => `${v} / ${book.count}`} onJump={(v) => jump(v - 1)} />}
          <form key={index} onSubmit={(e) => {
            e.preventDefault();
            jump((Math.round(Number(new FormData(e.currentTarget).get("page"))) || 1) - 1);
          }}>
            <label>Sayfa no<input name="page" type="number" inputMode="numeric" min={1} max={book.count} defaultValue={index + 1} /></label>
            <button>Git</button>
          </form>
          {back !== null && <button type="button" className="rd-back" onClick={() => { setBack(null); jumped.current = false; go(back); }}><i className="bi bi-arrow-counterclockwise" aria-hidden="true" /> Kaldığım yere dön (sayfa {back + 1})</button>}
        </section>
      )}

      {panel === "settings" && (
        <section className="rd-panel rd-settings" aria-label="Görünüm ayarları">
          <h2 id="pdf-zoom">Yakınlaştırma</h2>
          <div className="pdf-zoom" role="group" aria-labelledby="pdf-zoom">
            <button type="button" aria-label="Uzaklaştır" disabled={zoom <= 1} onClick={zoomOut}><i className="bi bi-dash-lg" aria-hidden="true" /></button>
            <output>%{Math.round(zoom * 100)}</output>
            <button type="button" aria-label="Yakınlaştır" disabled={zoom >= ZOOMS.at(-1)} onClick={zoomIn}><i className="bi bi-plus-lg" aria-hidden="true" /></button>
            <button type="button" disabled={zoom === 1} onClick={() => zoomTo(1)}>Sığdır</button>
          </div>
          <PageColors />
          <p className="rd-note">Koyu renklerde resimler de ters döner. Resimli kitapta Beyaz&apos;ı seç.</p>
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
