import { getDocument, PDFWorker } from "pdfjs-dist/legacy/build/pdf.min.mjs";
import Worker from "pdfjs-dist/legacy/build/pdf.worker.min.mjs?worker";

const MAX_PIXELS = 12e6; // telefonların tuval sınırı ve belleği için
const ERRORS = { PasswordException: "Bu PDF parolalı, açılamıyor.", InvalidPDFException: "Bu PDF bozuk ya da yarım inmiş. Yeniden indirip dene." };

export const isPdf = (bytes) => new TextDecoder("latin1").decode(bytes.subarray(0, 1024)).includes("%PDF-");

// Dosyanın baytları işçiye taşınır, çağıran bir daha kullanamaz.
export async function openPdf(bytes) {
  const port = new Worker();
  const worker = new PDFWorker({ port });
  const task = getDocument({ data: bytes, worker, isEvalSupported: false, verbosity: 0 });
  const close = () => { task.destroy().catch(() => {}).finally(() => { worker.destroy(); port.terminate(); }); };
  try {
    const doc = await task.promise;
    const [first, info] = await Promise.all([doc.getPage(1), doc.getMetadata().catch(() => null)]);
    return { doc, close, count: doc.numPages, first: sizeOf(first), title: info?.info?.Title?.trim() || "", author: info?.info?.Author?.trim() || "", ...painter(doc) };
  } catch (e) {
    close();
    throw new Error(ERRORS[e.name] || "PDF açılamadı.", { cause: e });
  }
}

const sizeOf = (page) => {
  const { width, height } = page.getViewport({ scale: 1 });
  return { width, height };
};

// Sayfaları tuvale çizer. Aynı sayfayı isteyenler tek tuvali paylaşır, kimse kullanmayınca çizim bırakılır.
function painter(doc) {
  const jobs = new Map();
  const draw = async (job, number, width) => {
    const page = await doc.getPage(number);
    if (!job.users) return;
    const size = sizeOf(page);
    const scale = Math.min((width * Math.min(window.devicePixelRatio || 1, 3)) / size.width, Math.sqrt(MAX_PIXELS / (size.width * size.height)));
    const viewport = page.getViewport({ scale });
    job.canvas.width = Math.round(viewport.width);
    job.canvas.height = Math.round(viewport.height);
    job.task = page.render({ canvasContext: job.canvas.getContext("2d"), viewport });
    await job.task.promise;
    job.ready = true;
    if (!job.users) page.cleanup();
  };
  return {
    size: async (number) => sizeOf(await doc.getPage(number)),
    take(number, width) {
      const key = `${number}/${width}`;
      let job = jobs.get(key);
      if (!job) {
        job = { key, users: 1, ready: false, canvas: document.createElement("canvas") };
        jobs.set(key, job);
        job.done = draw(job, number, width);
        job.done.catch(() => {}); // bırakılan çizim hata verir
      } else job.users++;
      return job;
    },
    drop(job) {
      if (--job.users) return;
      jobs.delete(job.key);
      if (!job.ready) job.task?.cancel();
    },
  };
}

// Bölüm listesi: [{ label, depth, chapter }], chapter sıfırdan başlayan sayfa sırasıdır.
export async function outlineOf(doc) {
  const flat = [];
  const walk = (items, depth) => items?.forEach((i) => { flat.push({ label: i.title.trim(), depth, dest: i.dest }); walk(i.items, depth + 1); });
  walk(await doc.getOutline(), 0);
  const list = await Promise.all(flat.slice(0, 1000).map(async ({ dest, ...item }) => {
    try {
      const target = typeof dest === "string" ? await doc.getDestination(dest) : dest;
      return { ...item, chapter: typeof target[0] === "number" ? target[0] : await doc.getPageIndex(target[0]) };
    } catch {
      return null; // dış bağlantı ya da kırık hedef
    }
  }));
  return list.filter((i) => i?.label);
}

export async function pdfCover(pdf) {
  const job = pdf.take(1, 240 / Math.min(window.devicePixelRatio || 1, 3));
  try {
    await job.done;
    return job.canvas.toDataURL("image/jpeg", 0.8);
  } finally {
    pdf.drop(job);
  }
}
