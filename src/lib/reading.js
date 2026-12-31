import { useSyncExternalStore } from "react";

/* Kitaplarda kalınan yer ve okuyucu ayarları. İkisi de bu cihazda saklanır. */

const listeners = new Set();
export const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };

export function stored(key, check, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return check(value) ? value : fallback;
  } catch {
    return fallback;
  }
}
export function store(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* yer yoksa yalnızca bu oturumda kalır */ }
  listeners.forEach((l) => l());
}

const LIST = "readingProgress";
let list = stored(LIST, Array.isArray, []).filter((e) => e?.source && e.key);
const same = (a, b) => a.source === b.source && a.key === b.key;

export const useReadingList = () => useSyncExternalStore(subscribe, () => list);
export const readingOf = (book) => list.find((e) => same(e, book));
export function saveReading(entry) {
  list = [{ ...readingOf(entry), ...entry, at: Date.now() }, ...list.filter((e) => !same(e, entry))].slice(0, 100);
  store(LIST, list);
}
export function removeReading(book) {
  list = list.filter((e) => !same(e, book));
  store(LIST, list);
}
// Anahtar sorguda durur: içinde nokta ya da / olan yollar sayfa yenilenince dosya sanılıyor.
export const readPath = ({ source, key, bookId }) => `/books/read/${source}?${new URLSearchParams({ key, ...(bookId && { book: bookId }) })}`;

// Yer işaretleri: { "kaynak/anahtar": [{ chapter, offset, percent, label, text, at }] }
const MARKS = "readingBookmarks";
const NONE = [];
let marks = stored(MARKS, (v) => v && typeof v === "object" && !Array.isArray(v), {});
const markKey = ({ source, key }) => `${source}/${key}`;
export const useBookmarks = (book) => useSyncExternalStore(subscribe, () => marks[markKey(book)] || NONE);
export function setBookmarks(book, items) {
  marks = { ...marks, [markKey(book)]: [...items].sort((a, b) => a.chapter - b.chapter || a.offset - b.offset) };
  if (!items.length) delete marks[markKey(book)];
  store(MARKS, marks);
}

const SETTINGS = "readerSettings";
const DEFAULTS = { size: 19, theme: "cream", page: "#dfe8dc", ink: "#26302a", font: "serif", line: 1.6, width: 34, flow: "pages", motion: "turn" };
let settings = { ...DEFAULTS, ...stored(SETTINGS, (v) => v && typeof v === "object", {}) };
export const useReaderSettings = () => useSyncExternalStore(subscribe, () => settings);
export function setReaderSettings(patch) {
  settings = { ...settings, ...patch };
  store(SETTINGS, settings);
}

export const SIZES = { min: 14, max: 36 };
// [ad, sayfa rengi, yazı rengi]
export const THEMES = {
  white: ["Beyaz", "#ffffff", "#1c1c1c"],
  cream: ["Krem", "#f6ecd6", "#3b2f20"],
  gray: ["Gri", "#4a4d50", "#f0f0ee"],
  night: ["Gece", "#14181b", "#cfd6d4"],
  black: ["Siyah", "#000000", "#b9b9b9"],
};
