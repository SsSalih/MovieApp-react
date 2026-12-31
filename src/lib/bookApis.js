import { useSyncExternalStore } from "react";
import { apiBytes } from "./api";
import { store, stored, subscribe } from "./reading";

/* Kullanıcının eklediği kitap API'leri. Bu cihazda saklanır, istekler sunucu üzerinden gider.
   Cevabın türü kendiliğinden anlaşılır: OPDS kataloğu (Calibre, Kavita...), JSON listesi ya da doğrudan EPUB. */

const KEY = "bookApis";
let apis = stored(KEY, Array.isArray, []).filter((a) => a?.id && a.url);
const commit = (next) => { apis = next; store(KEY, next); };

export const useBookApis = () => useSyncExternalStore(subscribe, () => apis);
export const isCustom = (source) => source.startsWith("api-");
export const bookApi = (id) => apis.find((a) => a.id === id);
export const saveBookApi = (api) => commit(bookApi(api.id) ? apis.map((a) => (a.id === api.id ? api : a)) : [...apis, { ...api, id: `api-${Date.now().toString(36)}` }]);
export const removeBookApi = (id) => commit(apis.filter((a) => a.id !== id));

export const AUTHS = [["bearer", "Authorization: Bearer"], ["header", "X-API-Key başlığı"], ["basic", "Kullanıcı adı:parola"], ["url", "Adresteki {apikey}"]];
const LIMIT = 60;
const SEARCH = /\{(query|searchTerms)\??\}/g;

export function checkBookApi({ name, url, auth, key }) {
  if (!name.trim()) return "Bir ad yaz.";
  if (!/^https?:\/\/[^/\s]+/i.test(url.trim())) return "Adres http:// ya da https:// ile başlamalı.";
  if (auth === "url" && key && !url.includes("{apikey}")) return "Adreste anahtarın geleceği yere {apikey} yaz.";
  return null;
}

const origin = (url) => { try { return new URL(url).origin; } catch { return null; } };

// Anahtar yalnızca API'nin kendi sitesine gönderilir.
function load(api, url, signal) {
  const own = origin(url) === origin(api.url);
  const target = own ? url.replaceAll("{apikey}", encodeURIComponent(api.key || "")) : url;
  return apiBytes("/books/source", { method: "POST", signal, body: { url: target, ...(own && api.key && { auth: api.auth, key: api.key }) } });
}

const isZip = (bytes) => bytes[0] === 0x50 && bytes[1] === 0x4b;
const absolute = (href, base) => {
  try {
    const url = new URL(href, base);
    return /^https?:$/.test(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
};

const nodes = (root, name) => [...root.getElementsByTagNameNS("*", name)];
const text = (node) => node?.textContent.replace(/\s+/g, " ").trim() || null;

function readOpds(doc, base) {
  const books = nodes(doc, "entry").map((entry) => {
    const links = nodes(entry, "link");
    const rel = (l) => l.getAttribute("rel") || "";
    const epub = links.find((l) => rel(l).includes("opds-spec.org/acquisition") && /epub/i.test(l.getAttribute("type") || ""));
    const cover = links.find((l) => /image\/thumbnail/.test(rel(l))) || links.find((l) => /opds-spec.org\/image/.test(rel(l)));
    const author = nodes(entry, "author")[0];
    return epub && {
      key: absolute(epub.getAttribute("href"), base),
      title: text(nodes(entry, "title")[0]),
      author: author ? text(nodes(author, "name")[0]) : null,
      cover: cover && absolute(cover.getAttribute("href"), base),
    };
  }).filter(Boolean);
  const search = nodes(doc, "link").find((l) => l.getAttribute("rel") === "search");
  return { kind: "OPDS kataloğu", books, search: search && { href: search.getAttribute("href"), type: search.getAttribute("type") || "" } };
}

// "formats.application/epub+zip" gibi yolları okur; anahtar adındaki noktalar da denenir.
function at(value, path) {
  if (value == null || !path) return value;
  if (typeof value === "object" && path in value) return value[path];
  const [head, ...rest] = path.split(".");
  return typeof value === "object" && rest.length ? at(value[head], rest.join(".")) : undefined;
}
const pick = (item, paths) => { for (const p of paths) { const v = at(item, p); if (v != null && v !== "") return v; } return null; };
const label = (v) => {
  if (Array.isArray(v)) return v.map(label).filter(Boolean).join(", ") || null;
  if (v && typeof v === "object") return label(v.name ?? v.title ?? null);
  return v == null ? null : String(v);
};

const LISTS = ["results", "books", "items", "data", "docs", "data.books", "data.items", "kitaplar"];
const EPUBS = ["epub", "epub_url", "epubUrl", "formats.application/epub+zip", "formats.epub", "download_url", "downloadUrl", "download", "file", "url"];

function readJson(json, api, base) {
  const own = api.list ? at(json, api.list) : Array.isArray(json) ? json : LISTS.map((p) => at(json, p)).find(Array.isArray);
  if (!Array.isArray(own)) throw new Error("JSON cevabında kitap listesi bulunamadı. Gelişmiş alanlardan liste yolunu yaz.");
  const books = own.map((item) => {
    // Şablonsa ("https://.../{id}.epub") alanlar yerine konur, değilse cevaptaki yoldur.
    const address = api.epub?.includes("{")
      ? api.epub.replace(/\{([^}]+)\}/g, (all, p) => (p === "apikey" ? all : encodeURIComponent(label(at(item, p)) ?? "")))
      : api.epub ? at(item, api.epub) : pick(item, EPUBS);
    const cover = pick(item, ["cover", "cover_url", "coverUrl", "image", "thumbnail", "formats.image/jpeg"]);
    return {
      key: typeof address === "string" && address ? absolute(address, base)?.replaceAll("%7Bapikey%7D", "{apikey}") : null,
      title: label(pick(item, api.title ? [api.title] : ["title", "name", "baslik", "ad"])),
      author: label(pick(item, api.author ? [api.author] : ["author", "authors", "author_name", "yazar"])),
      cover: typeof cover === "string" ? absolute(cover, base) : null,
    };
  });
  return { kind: "JSON listesi", books };
}

function parse(bytes, api, url) {
  if (isZip(bytes)) return { kind: "Tek kitap (EPUB)", books: [{ key: url, title: api.name, author: null }] };
  const body = new TextDecoder().decode(bytes).trim();
  if (/^[[{]/.test(body)) {
    let json;
    try { json = JSON.parse(body); } catch { throw new Error("API'nin JSON cevabı bozuk."); }
    return readJson(json, api, url);
  }
  const doc = new DOMParser().parseFromString(body, "application/xml");
  if (doc.documentElement.localName !== "feed") throw new Error("Bu adres kitap listesi döndürmüyor. OPDS, JSON ya da EPUB adresi gerekiyor.");
  return readOpds(doc, url);
}

const finish = ({ kind, books }) => ({
  kind,
  books: books.filter((b) => b.key && b.title).filter((b, i, l) => l.findIndex((x) => x.key === b.key) === i).slice(0, LIMIT),
  skipped: books.filter((b) => !b.key).length,
});

export async function searchBookApi(api, query, signal) {
  const fill = (template) => template.replace(SEARCH, encodeURIComponent(query)).replace(/\{[^}]*\?\}/g, "");
  if (/\.epub$/i.test(api.url.split(/[?#]/)[0])) // tek kitap: listelemek için dosyayı indirmeye gerek yok
    return { kind: "Tek kitap (EPUB)", books: matches([{ key: api.url, title: api.name, author: null }], query), skipped: 0 };
  const searchable = api.url.search(SEARCH) >= 0;
  if (searchable && !query) return { kind: null, books: [], skipped: 0 };

  const url = fill(api.url);
  const first = parse(await load(api, url, signal), api, url);
  if (searchable || !query) return finish(first);

  // Adreste {query} yoksa kataloğun kendi araması kullanılır.
  let template = first.search && { href: first.search.href, base: url };
  if (template && /opensearchdescription/.test(first.search.type)) {
    const address = absolute(template.href, url);
    const doc = new DOMParser().parseFromString(new TextDecoder().decode(await load(api, address, signal)), "application/xml");
    const found = nodes(doc, "Url").find((u) => /atom/.test(u.getAttribute("type") || ""));
    template = found && { href: found.getAttribute("template"), base: address };
  }
  if (template?.href && template.href.search(SEARCH) >= 0) {
    const address = absolute(fill(template.href), template.base);
    return finish(parse(await load(api, address, signal), api, address));
  }
  const { kind, books, skipped } = finish(first);
  return { kind, skipped, books: matches(books, query) };
}

function matches(books, query) {
  const q = query.toLocaleLowerCase("tr");
  return books.filter((b) => `${b.title} ${b.author || ""}`.toLocaleLowerCase("tr").includes(q));
}

export async function openBookApi(source, key, signal) {
  const api = bookApi(source);
  if (!api) throw new Error("Bu kitabın geldiği API silinmiş. Ayarlar'dan yeniden ekleyebilirsin.");
  const bytes = await load(api, key, signal);
  if (!isZip(bytes)) throw new Error("API bu kitap için EPUB dosyası göndermedi.");
  return bytes;
}
