import { strFromU8, unzipSync } from "fflate";

/* EPUB dosyasını açar. Kitabın kendi stilleri ve betikleri kullanılmaz: bölümler izinli
   etiketlerle baştan kurulur, böylece dosyadan gelen hiçbir kod uygulamada çalışamaz. */

const KEEP = new Set(("p div section span h1 h2 h3 h4 h5 h6 em i strong b small sup sub u s cite code br hr blockquote pre "
  + "ul ol li dl dt dd table caption thead tbody tfoot tr td th figure figcaption a img").split(" "));
const DROP = new Set("script style head title link meta template iframe object embed form input button select textarea audio video noscript math".split(" "));
const DROP_CLASS = /(^|\s)(noprint|pagenum|x-ebookmaker-pageno|mw-editsection|ws-noexport)(\s|$)/;
const TYPES = { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", gif: "image/gif", webp: "image/webp" };

const decode = (s) => { try { return decodeURIComponent(s); } catch { return s; } };

// "OPS/a.xhtml" içindeki "../img/b.png#x" → { path: "img/b.png", anchor: "x" }
function resolve(base, href) {
  const [file, anchor = ""] = href.split("#");
  const parts = file ? base.split("/").slice(0, -1) : base.split("/");
  for (const part of file ? decode(file).split("/") : []) {
    if (part === "..") parts.pop();
    else if (part && part !== ".") parts.push(part);
  }
  return { path: parts.join("/"), anchor: decode(anchor) };
}

function parse(text, type = "application/xhtml+xml") {
  const doc = new DOMParser().parseFromString(text, type);
  // &nbsp; gibi adlar XML'de hata verir; o zaman HTML olarak okunur.
  return type.includes("xhtml") && doc.getElementsByTagName("parsererror").length ? parse(text, "text/html") : doc;
}

const all = (node, name) => [...node.getElementsByTagNameNS("*", name)];
const text = (node) => node?.textContent.replace(/\s+/g, " ").trim() || "";

export function openEpub(bytes) {
  let files;
  try {
    files = unzipSync(bytes, { filter: (f) => !/\.(ttf|otf|woff2?)$/i.test(f.name) });
  } catch {
    throw new Error("Kitap dosyası bozuk, açılamıyor.");
  }
  const read = (path) => (files[path] ? strFromU8(files[path]) : null);
  const xml = (path) => parse(read(path) || "<x/>", "application/xml");

  const opfPath = all(xml("META-INF/container.xml"), "rootfile")[0]?.getAttribute("full-path");
  if (!opfPath || !files[opfPath]) throw new Error("Bu dosya okunabilir bir kitap değil.");
  const opf = xml(opfPath);
  const items = new Map(all(opf, "item").map((i) => [i.getAttribute("id"), {
    path: resolve(opfPath, i.getAttribute("href") || "").path,
    type: i.getAttribute("media-type"),
    props: i.getAttribute("properties") || "",
  }]));
  const isNav = (item) => item.props.split(" ").includes("nav");
  const chapters = all(opf, "itemref").map((r) => items.get(r.getAttribute("idref")))
    .filter((i) => i && files[i.path] && !isNav(i))
    .map(({ path }) => ({ path, size: files[path].length }));
  if (!chapters.length) throw new Error("Kitabın içinde okunacak metin yok.");
  const chapterAt = (path) => chapters.findIndex((c) => c.path === path);

  const entry = (base, label, href, depth) => {
    const { path, anchor } = resolve(base, href || "");
    return { label, chapter: chapterAt(path), anchor, depth };
  };
  function readToc() {
    const nav = [...items.values()].find((i) => isNav(i) && files[i.path]);
    if (nav) {
      const navs = all(parse(read(nav.path)), "nav");
      const root = navs.find((n) => /toc/.test(n.getAttribute("epub:type") || n.getAttribute("role") || "")) || navs[0];
      const depth = (el) => { let d = -1; for (let n = el; n && n !== root; n = n.parentNode) if (n.localName === "ol") d++; return Math.max(0, d); };
      if (root) return all(root, "a").map((a) => entry(nav.path, text(a), a.getAttribute("href"), depth(a)));
    }
    const ncx = [...items.values()].find((i) => i.type === "application/x-dtbncx+xml" && files[i.path]);
    return ncx ? all(xml(ncx.path), "navPoint").map((p) => entry(ncx.path, text(all(p, "text")[0]), all(p, "content")[0]?.getAttribute("src"), 0)) : [];
  }

  const urls = new Map();
  const imageUrl = (path) => {
    const type = TYPES[path.split(".").pop().toLowerCase()] || (/\.png/i.test(path) ? "image/png" : /\.jpe?g/i.test(path) ? "image/jpeg" : null);
    if (!type || !files[path]) return null;
    if (!urls.has(path)) urls.set(path, URL.createObjectURL(new Blob([files[path]], { type })));
    return urls.get(path);
  };

  function copy(node, base, target) {
    for (const child of node.childNodes) {
      if (child.nodeType === 3 || child.nodeType === 4) { target.append(child.data); continue; }
      if (child.nodeType !== 1) continue;
      const tag = child.localName.toLowerCase();
      if (DROP.has(tag) || DROP_CLASS.test(child.getAttribute("class") || "")) continue;
      const isImage = tag === "img" || tag === "image";
      if (!isImage && !KEEP.has(tag)) { copy(child, base, target); continue; }

      const el = document.createElement(isImage ? "img" : tag);
      const id = child.getAttribute("id") || (tag === "a" && child.getAttribute("name"));
      if (id) el.dataset.id = id;
      if (isImage) {
        const src = child.getAttribute("src") || child.getAttribute("href") || child.getAttributeNS("http://www.w3.org/1999/xlink", "href");
        const url = src && imageUrl(resolve(base, src).path);
        if (!url) continue;
        el.src = url;
        el.alt = child.getAttribute("alt") || "";
      } else {
        const href = tag === "a" && child.getAttribute("href");
        if (href && !/^[a-z][a-z0-9+.-]*:|^\/\//i.test(href)) { // yalnızca kitabın içine giden bağlantılar çalışır
          const { path, anchor } = resolve(base, href);
          if (chapterAt(path) >= 0) { el.dataset.chapter = chapterAt(path); el.dataset.anchor = anchor; el.setAttribute("role", "link"); el.tabIndex = 0; }
        }
        for (const span of ["colspan", "rowspan"]) if (child.hasAttribute(span)) el.setAttribute(span, child.getAttribute(span));
        if (/text-align:\s*center/.test(child.getAttribute("style") || "") || child.getAttribute("align") === "center") el.style.textAlign = "center";
        copy(child, base, el);
      }
      target.append(el);
    }
  }

  return {
    title: text(all(opf, "title")[0]),
    author: text(all(opf, "creator")[0]) || null,
    lang: text(all(opf, "language")[0]) || "tr",
    chapters,
    toc: readToc().filter((t) => t.label && t.chapter >= 0),
    render(index) {
      const doc = parse(read(chapters[index].path));
      const out = document.createDocumentFragment();
      copy(all(doc, "body")[0] || doc.documentElement, chapters[index].path, out);
      return out;
    },
    close() { urls.forEach((url) => URL.revokeObjectURL(url)); urls.clear(); },
  };
}
