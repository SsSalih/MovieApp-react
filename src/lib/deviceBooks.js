import { useSyncExternalStore } from "react";
import { openEpub } from "./epub";
import { removeReading, setBookmarks } from "./reading";

/* Kullanıcının seçtiği PDF ve EPUB dosyaları. Sunucuya gitmez, bu cihazda IndexedDB'de durur. */

export const DEVICE = "cihaz";
export const FILE_TYPES = ".pdf,.epub,application/pdf,application/epub+zip";

const wait = (request) => new Promise((ok, fail) => { request.onsuccess = () => ok(request.result); request.onerror = () => fail(request.error); });
let database;
function open() {
  database ??= (() => {
    const request = indexedDB.open("deviceBooks", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("books", { keyPath: "key" });
      request.result.createObjectStore("files"); // dosyalar ayrı durur, liste okunurken yüklenmez
    };
    return wait(request);
  })().catch((e) => { database = null; throw e; });
  return database;
}
async function run(mode, work) {
  const tx = (await open()).transaction(["books", "files"], mode);
  const done = new Promise((ok, fail) => { tx.oncomplete = ok; tx.onabort = tx.onerror = () => fail(tx.error); });
  const result = await work(tx.objectStore("books"), tx.objectStore("files"));
  await done;
  return result;
}

const listeners = new Set();
let books = [];
let loaded = false;
async function refresh() {
  loaded = true;
  books = (await run("readonly", (b) => wait(b.getAll())).catch(() => [])).sort((a, b) => b.added - a.added);
  listeners.forEach((l) => l());
}
const subscribe = (l) => {
  listeners.add(l);
  if (!loaded) refresh();
  return () => listeners.delete(l);
};
export const useDeviceBooks = () => useSyncExternalStore(subscribe, () => books);

const JUNK = /^(microsoft |untitled|adsız|başlıksız|document|belge)|\.(docx?|indd|qxd|pdf|cdr|ai)$/i;
const goodTitle = (t) => t.length > 2 && !JUNK.test(t);
function titleFromName(name) {
  const text = name.replace(/\.(pdf|epub)$/i, "").replace(/\s*\(\d+\)$/, "").replace(/[-_\s]+/g, " ").replace(/ pdf$/i, "").trim();
  return text ? text[0].toLocaleUpperCase("tr") + text.slice(1) : "Adsız kitap";
}

// Dosyayı açıp dener, sağlamsa saklar. Aynı dosya yeniden seçilirse kaldığın yer korunur.
export async function addDeviceBook(file) {
  const bytes = new Uint8Array(await file.arrayBuffer().catch(() => { throw new Error("Dosya okunamadı."); }));
  const { isPdf, openPdf, pdfCover } = await import("./pdf");
  const blob = new Blob([bytes]);
  const book = { source: DEVICE, key: `${bytes.length}-${file.name}`, title: titleFromName(file.name), author: "", added: Date.now() };
  if (isPdf(bytes)) {
    const pdf = await openPdf(bytes);
    try {
      if (goodTitle(pdf.title)) Object.assign(book, { title: pdf.title, author: pdf.author });
      book.cover = await pdfCover(pdf).catch(() => undefined);
    } finally {
      pdf.close();
    }
  } else if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const epub = openEpub(bytes);
    if (epub.title) Object.assign(book, { title: epub.title, author: epub.author || "" });
    epub.close();
  } else throw new Error("Bu dosya PDF ya da EPUB değil.");
  try {
    await run("readwrite", async (b, f) => {
      const old = await wait(b.get(book.key));
      if (old) Object.assign(book, { title: old.title, author: old.author });
      b.put(book);
      f.put(blob, book.key);
    });
  } catch (e) {
    throw new Error(e?.name === "QuotaExceededError" ? "Cihazda yer kalmadı. Eski bir kitabı silip yeniden dene." : "Dosya bu cihaza kaydedilemedi.", { cause: e });
  }
  await refresh();
  return book;
}

export async function readDeviceBook(key) {
  const [book, blob] = await run("readonly", (b, f) => Promise.all([wait(b.get(key)), wait(f.get(key))]));
  if (!book || !blob) throw new Error("Bu dosya bu cihazda yok. Ücretsiz oku sayfasından yeniden seç.");
  return { ...book, bytes: new Uint8Array(await blob.arrayBuffer()) };
}

export async function renameDeviceBook(key, title) {
  await run("readwrite", async (b) => { b.put({ ...await wait(b.get(key)), title }); });
  await refresh();
}

export async function removeDeviceBook(book) {
  await run("readwrite", (b, f) => { b.delete(book.key); f.delete(book.key); });
  removeReading(book);
  setBookmarks(book, []);
  await refresh();
}

// Android'de "Movie App ile aç" denince uygulama dosyayı bu adresten verir.
export async function sharedFile() {
  const res = await fetch("/cihaz-dosyasi");
  const name = res.headers.get("X-File-Name");
  if (!res.ok || !name) throw new Error("Dosya alınamadı. Aşağıdan seçmeyi dene.");
  return new File([await res.arrayBuffer()], decodeURIComponent(name));
}
