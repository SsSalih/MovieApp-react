import { useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { flushSync } from "react-dom";

export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
export const FLOWS = [["pages", "Sayfa sayfa"], ["scroll", "Kaydırarak"]];
export const MOTIONS = [["turn", "Kıvır"], ["slide", "Kaydır"], ["fade", "Solma"], ["none", "Yok"]];

const TILT = 9; // kıvrımın en çok eğimi (derece)
const TIMES = { turn: 520, slide: 280, fade: 200 };
const ease = { turn: (t) => (t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2), slide: (t) => 1 - (1 - t) ** 3, fade: (t) => t };
const settle = (t) => 1 - (1 - t) ** 3; // parmaktan bırakılınca hızını kesmeden yavaşlar

/*
 * Sayfa çevirme. İki katman vardır: "live" okunan sayfadır, "ghost" çevirme sürerken eski sayfanın kopyasını gösterir.
 * capture(): eski sayfayı ghost'a koyar, koyamazsa false döner. step(yön): live'ı öteki sayfaya geçirir. edge(yön): gidilecek sayfa yok.
 * Her karede yalnızca transform değişir, sayfa yeniden dizilmez.
 */
export function usePageTurn({ motion, capture, step, edge }) {
  const paper = useRef(null);
  const live = useRef(null);
  const ghost = useRef(null);
  const flap = useRef(null); // kalkan kâğıdın arkası: [kenar gölgesi, kâğıt > ışık]
  const under = useRef(null); // kıvrımın alttaki sayfaya düşen gölgesi
  const run = useRef(null); // { by, kind, width, at: 0 başta .. 1 çevrildi }
  const touch = useRef(null);
  const now = useRef({});
  useLayoutEffect(() => { now.current = { motion, capture, step, edge }; });

  const paint = () => {
    const { by, kind, width, height, at } = run.current;
    if (kind === "fade") return void (ghost.current.style.opacity = 1 - at);
    if (kind === "slide") {
      live.current.style.transform = `translate3d(${by * (1 - at) * width}px,0,0)`;
      ghost.current.style.transform = `translate3d(${-by * at * width}px,0,0)`;
      return;
    }
    // İleri giderken eski sayfa sağ alt köşeden kıvrılıp kalkar, geri gelirken önceki sayfa aynı yoldan iner.
    const fold = by > 0 ? at : 1 - at;
    const slant = TILT * (1 - fold) * Math.min(1, fold * 6);
    const far = Math.hypot(width, height) * 1.2;
    const [sheetEdge, sheet] = flap.current.children;
    const shade = sheet.firstElementChild;
    // Kıvrım çizgisinin kendi ekseni: x çizgiden sağa, y çizgi boyunca.
    const axis = new DOMMatrix().translate(width * (1 - fold), height / 2).rotate(slant);
    const clip = axis.translate(-far, -far); // çizginin solunda kalan her şey
    const inside = clip.inverse();
    const mirror = inside.multiply(axis).scale(-1, 1).multiply(axis.inverse()); // sayfanın çizgiye göre yansıması
    const leaf = by > 0 ? ghost.current : live.current;
    for (const el of [leaf, flap.current]) {
      Object.assign(el.style, { width: `${far}px`, height: `${2 * far}px`, transform: clip });
    }
    Object.assign(leaf.firstElementChild.style, { width: `${width}px`, height: `${height}px`, transform: inside });
    sheet.style.transform = mirror;
    sheetEdge.style.transform = mirror.translate(width, 0);
    Object.assign(sheet.style, { width: `${width}px`, height: `${height}px` });
    sheetEdge.style.height = `${height}px`;
    // Işık kıvrımın yanından kâğıdın kenarına kadar yayılır.
    shade.style.transform = axis.translate(0, -far).scale((width * fold + height * 0.12) / 100, 1);
    shade.style.height = under.current.style.height = `${2 * far}px`;
    under.current.style.transform = axis.translate(-1, -far);
    under.current.style.opacity = sheetEdge.style.opacity = Math.min(1, fold * 8, (1 - fold) * 6);
  };

  const reset = () => {
    run.current = null;
    delete paper.current.dataset.turn;
    delete paper.current.dataset.by;
    for (const layer of [live.current, ghost.current])
      for (const el of [layer, layer.firstElementChild]) Object.assign(el.style, { transform: "", opacity: "", width: "", height: "" });
  };

  // Süren çevirmeyi sonuna götürür. Vazgeçildiyse okunan sayfa eski yerine döner.
  const finish = useCallback(() => {
    const r = run.current;
    if (!r) return;
    cancelAnimationFrame(r.frame);
    clearTimeout(r.guard);
    if (r.to === 0) flushSync(() => now.current.step(-r.by));
    reset();
  }, []);

  const begin = (by) => {
    finish();
    const { motion: kind, capture: copy, step: move, edge: atEdge } = now.current;
    if (atEdge(by)) return false;
    if (kind === "none" || window.matchMedia("(prefers-reduced-motion: reduce)").matches || !copy()) { move(by); return false; }
    paper.current.dataset.turn = kind;
    paper.current.dataset.by = by > 0 ? "next" : "prev";
    run.current = { by, kind, width: paper.current.clientWidth, height: paper.current.clientHeight, at: 0, to: 1 };
    paint(); // eski sayfa önce örter, yenisi altında hazırlanır
    flushSync(() => move(by));
    return true;
  };

  const play = (to, curve, time) => {
    const r = run.current;
    const from = r.at;
    let last;
    let elapsed = 0;
    r.to = to;
    const frame = (t) => {
      elapsed += Math.min(t - (last ?? t), 34); // uzun bölüm hazırlanırken geçen süre canlandırmayı yutmasın
      last = t;
      const done = Math.min(1, elapsed / time);
      r.at = from + (to - from) * curve(done);
      paint();
      if (done < 1) r.frame = requestAnimationFrame(frame);
      else finish();
    };
    r.frame = requestAnimationFrame(frame);
    r.guard = setTimeout(finish, time + 2500); // sekme arka plana geçerse kareler durur
  };

  const turn = useCallback((by) => {
    if (begin(by)) play(1, ease[run.current.kind], TIMES[run.current.kind]);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Parmakla: sayfa parmağın altında kalır, bırakınca hızına ve yerine göre döner ya da geri iner.
  const start = (e) => {
    if (touch.current?.by) end(e, true);
    touch.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  };
  const move = (e) => {
    const t = touch.current;
    if (!t || t.off || e.touches.length !== 1) return;
    const { clientX: x, clientY: y } = e.touches[0];
    if (!t.by) {
      const dx = x - t.x;
      if (Math.max(Math.abs(dx), Math.abs(y - t.y)) < 10) return;
      if (Math.abs(dx) < Math.abs(y - t.y) * 1.3 || !window.getSelection().isCollapsed) { t.off = true; return; }
      t.by = dx < 0 ? 1 : -1;
      t.from = x;
      t.free = !begin(t.by); // ilk/son sayfa ya da canlandırma kapalı
    }
    if (t.free || !run.current) return;
    t.speed = ((x - (t.last ?? x)) / Math.max(1, e.timeStamp - (t.time ?? e.timeStamp))) * -t.by; // px/ms, çevirme yönünde
    t.last = x;
    t.time = e.timeStamp;
    if (run.current.kind === "fade") return;
    run.current.at = clamp(((t.from - x) * t.by) / (run.current.width * 0.92), 0, 1);
    paint();
  };
  const end = (e, cancelled) => {
    const t = touch.current;
    touch.current = null;
    const r = run.current;
    if (!t?.by || t.free || !r) return;
    const speed = e.timeStamp - t.time > 90 ? 0 : t.speed;
    const go = !cancelled && (r.kind === "fade" || speed > 0.25 || (speed > -0.25 && r.at > 0.35));
    const left = go ? 1 - r.at : r.at;
    play(go ? 1 : 0, settle, clamp((left * r.width) / Math.max(Math.abs(speed), 1.1), 140, 420));
  };

  useEffect(() => {
    const observer = new ResizeObserver(finish); // ekran dönerse yarım sayfa kalmasın
    observer.observe(paper.current);
    return () => { observer.disconnect(); cancelAnimationFrame(run.current?.frame); clearTimeout(run.current?.guard); run.current = null; };
  }, [finish]);

  return { paper, live, ghost, flap, under, turn, finish, touch: { start, move, end } };
}
