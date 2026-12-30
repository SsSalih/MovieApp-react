/* Altyazı okuma, süre düzeltme ve eşitleme. Bütün süreler saniyedir. */

const KEY = "subtitleSync";
const LIMIT = 60;
const MIN_ON_SCREEN = 1.2;
const CHARS_PER_SECOND = 15;
const GAP = 0.04;

export const NO_SYNC = { offset: 0, rate: 1 };
// Altyazı başka kare hızındaki bir sürüm için hazırlandıysa kayma giderek artar.
export const RATES = [
  [1, "Normal"],
  [25 / (24000 / 1001), "25 → 23,976 kare"],
  [24000 / 1001 / 25, "23,976 → 25 kare"],
];

// Eski Türkçe altyazılar çoğu zaman UTF-8 değildir.
export function decodeSubtitle(buffer) {
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(buffer);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(buffer);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder("windows-1254").decode(buffer);
  }
}

const TIME = String.raw`(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[,.:](\d{1,3}))?`;
const LINE = new RegExp(String.raw`^\s*${TIME}\s*-+>\s*${TIME}`);
// "5,5" beş buçuk saniyedir: eksik haneler sağdan tamamlanır.
const toSeconds = ([h, m, s, ms]) => Number(h || 0) * 3600 + Number(m) * 60 + Number(s) + Number((ms || "0").padEnd(3, "0")) / 1000;

export function parseSubtitle(source) {
  const lines = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  const cues = [];
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(LINE);
    if (!m) continue;
    const body = [];
    while (i + 1 < lines.length && lines[i + 1].trim() && !LINE.test(lines[i + 1])) body.push(lines[++i]);
    // Boş satır atlanmışsa sonraki cümlenin sıra numarası metne karışır.
    if (i + 1 < lines.length && LINE.test(lines[i + 1]) && /^\s*\d+\s*$/.test(body.at(-1) || "")) body.pop();
    const text = body.join("\n").replace(/\{\\[^}]*\}/g, "").replace(/<(?!\/?[biu]>)[^>]*>/gi, "").trim();
    if (text) cues.push({ start: toSeconds(m.slice(1, 5)), end: toSeconds(m.slice(5, 9)), text });
  }
  return cues.sort((a, b) => a.start - b.start);
}

// Eşitlemeyi uygular; okunamadan silinecek cümleyi, sonrakine çarpmadan uzatır.
export function applySync(cues, { offset, rate } = NO_SYNC) {
  const moved = cues.map((c) => ({ ...c, start: c.start * rate + offset, end: c.end * rate + offset }));
  return moved.map((c, i) => {
    const length = c.text.replace(/<[^>]*>/g, "").length;
    const wanted = c.start + Math.max(MIN_ON_SCREEN, length / CHARS_PER_SECOND);
    const next = moved.slice(i + 1, i + 6).find((n) => n.start > c.start);
    const end = Math.max(c.end, Math.min(wanted, next ? next.start - GAP : Infinity));
    return { ...c, start: Math.max(0, c.start), end };
  }).filter((c) => c.end > c.start);
}

function stamp(t) {
  const ms = Math.round(t * 1000);
  const two = (n) => String(n).padStart(2, "0");
  return `${two(Math.floor(ms / 3600000))}:${two(Math.floor(ms / 60000) % 60)}:${two(Math.floor(ms / 1000) % 60)}.${String(ms % 1000).padStart(3, "0")}`;
}

export const toVtt = (cues) =>
  `WEBVTT\n\n${cues.map((c) => `${stamp(c.start)} --> ${stamp(c.end)}\n${c.text.replace(/-->/g, "→")}`).join("\n\n")}\n`;

// İşaretlenen cümlelerden eşitlemeyi bulur. points: [{ cue: altyazıdaki süre, video: filmdeki süre }]
// Tek işaret yalnızca kaydırır; aralarında en az 5 dakika olan iki işaret hızı da düzeltir.
export function syncFrom(points, rate) {
  const last = points.at(-1);
  const far = points.slice(0, -1).filter((p) => Math.abs(p.cue - last.cue) >= 300)
    .sort((a, b) => Math.abs(b.cue - last.cue) - Math.abs(a.cue - last.cue))[0];
  if (!far) return { offset: last.video - last.cue * rate, rate };
  const found = (last.video - far.video) / (last.cue - far.cue);
  if (!(found > 0.9 && found < 1.1)) return null;
  return { offset: last.video - last.cue * found, rate: found };
}

function readAll() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
}

export function loadSync(id) {
  const saved = readAll().find((x) => x?.id === id);
  return saved && Number.isFinite(saved.offset) && saved.rate > 0 ? { offset: saved.offset, rate: saved.rate } : NO_SYNC;
}

export function saveSync(id, sync) {
  const rest = readAll().filter((x) => x?.id !== id);
  const next = sync.offset === 0 && sync.rate === 1 ? rest : [{ id, ...sync }, ...rest].slice(0, LIMIT);
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* yer yoksa yalnızca bu oturumda kalır */ }
}
