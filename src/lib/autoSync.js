/* Altyazıyı filmin sesine göre eşitler: konuşmanın duyulduğu anlarla cümlelerin süreleri karşılaştırılır. */

const STEP = 0.1; // saniye
const RANGE = 60; // en çok bu kadar kayma aranır
const CHARS_PER_SECOND = 15;
// Eşikler gerçek film sesleriyle ölçülerek seçildi: daha kısa dinlemede yanlış yere oturabiliyor.
const ENOUGH = 180; // saniye
const LATEST = 720; // hesap bu kadar saniyelik en yeni sesle yapılır
const GIVE_UP = 900;
const MIN_SCORE = 4;
const MIN_MARGIN = 1;

// Konuşmanın bulunduğu 300-3000 Hz aralığının gücü (dB)
function loudness(analyser, bins) {
  analyser.getFloatFrequencyData(bins);
  const width = analyser.context.sampleRate / analyser.fftSize;
  const from = Math.round(300 / width);
  const to = Math.min(bins.length, Math.round(3000 / width));
  let sum = 0;
  for (let i = from; i < to; i++) sum += 10 ** (bins[i] / 10);
  return sum > 0 ? Math.max(-100, 10 * Math.log10(sum)) : null; // tam sessizlik: ses okunamıyor olabilir
}

// Video oynarken sesini ölçer, heard[0,1 saniyelik dilim] = dB. Çalan sese dokunmaz.
export function listen(video, heard) {
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  analyser.fftSize = 2048;
  analyser.smoothingTimeConstant = 0;
  const bins = new Float32Array(analyser.frequencyBinCount);
  let source = null;
  let track = null;

  const connect = () => {
    context.resume().catch(() => {});
    if (track?.readyState === "live") return;
    try {
      track = video.captureStream().getAudioTracks()[0] || null;
      source?.disconnect();
      source = track && context.createMediaStreamSource(new MediaStream([track]));
      source?.connect(analyser);
    } catch { track = null; } // kaynak sesin okunmasına izin vermiyor
  };
  const timer = setInterval(() => {
    if (video.paused || video.seeking || video.readyState < 3) return;
    connect();
    if (!track || context.state !== "running") return;
    const db = loudness(analyser, bins);
    const at = Math.round(video.currentTime / STEP);
    if (db !== null) heard[at] = at in heard ? (heard[at] + db) / 2 : db;
  }, 50);
  return () => {
    clearInterval(timer);
    source?.disconnect();
    context.close().catch(() => {});
  };
}

// Müzik ve sahne gürültüsü yavaş değişir; çevresine göre yüksek olan anlar konuşmadır.
function flatten(heard) {
  const at = Object.keys(heard).map(Number).slice(-LATEST / STEP); // sayısal anahtarlar sıralı gelir
  const half = 5 / STEP;
  const out = [];
  let lo = 0, hi = 0, sum = 0;
  for (const i of at) {
    while (hi < at.length && at[hi] <= i + half) sum += heard[at[hi++]];
    while (at[lo] < i - half) sum -= heard[at[lo++]];
    out.push([i, Math.max(-15, Math.min(15, heard[i] - sum / (hi - lo)))]);
  }
  return out;
}

// { offset, score, margin, seconds } ya da null. score: en iyi kaymanın öbürlerinden kaç sapma uzakta olduğu.
export function measure(cues, heard, rate = 1) {
  const points = flatten(heard);
  if (points.length < 100) return null;
  const reach = RANGE / STEP;
  const size = points.at(-1)[0] + reach * 2 + 2;
  const spoken = new Uint8Array(size); // dizin reach kadar kaydırılmıştır
  for (const c of cues) {
    // Yazı çoğu zaman konuşma bittikten sonra da ekranda kalır; o bölüm sayılmaz.
    const start = c.start * rate;
    const end = Math.min(c.end * rate, start + Math.max(0.6, c.text.length / CHARS_PER_SECOND));
    spoken.fill(1, Math.max(0, Math.min(size, Math.round(start / STEP) + reach)), Math.max(0, Math.min(size, Math.round(end / STEP) + reach)));
  }
  const n = points.length;
  let sv = 0, svv = 0;
  for (const [, v] of points) { sv += v; svv += v * v; }
  const spread = Math.sqrt(n * svv - sv * sv);
  const scores = [];
  for (let k = -reach; k <= reach; k++) {
    let s = 0, sx = 0;
    for (const [i, v] of points) if (spoken[i - k + reach]) { s++; sx += v; }
    const d = Math.sqrt(s * (n - s)) * spread;
    scores.push(s > 20 && d > 0 ? (n * sx - s * sv) / d : 0);
  }
  const mean = scores.reduce((a, b) => a + b) / scores.length;
  const dev = Math.sqrt(scores.reduce((a, b) => a + (b - mean) ** 2, 0) / scores.length) || 1;
  let best = 0;
  scores.forEach((x, i) => { if (x > scores[best]) best = i; });
  const rival = Math.max(...scores.filter((_, i) => Math.abs(i - best) > 2 / STEP));
  return { offset: (best - reach) * STEP, score: (scores[best] - mean) / dev, margin: (scores[best] - rival) / dev, seconds: n * STEP };
}

// Ses biriktikçe dener. Art arda iki ölçüm aynı yeri göstermeden sonuç vermez.
// done({ offset }) ya da done(null): eşleştirilemedi.
export function findSync(cues, heard, rate, done) {
  let previous = null;
  const timer = setInterval(() => {
    const seconds = Object.keys(heard).length * STEP;
    if (seconds < ENOUGH) return;
    const found = measure(cues, heard, rate);
    const sure = found && found.score >= MIN_SCORE && found.margin >= MIN_MARGIN;
    const same = sure && previous !== null && Math.abs(found.offset - previous) <= 0.3;
    previous = sure ? found.offset : null;
    if (!same && seconds < GIVE_UP) return;
    clearInterval(timer);
    done(same ? { offset: Math.round(found.offset * 10) / 10 } : null);
  }, 8000);
  return () => clearInterval(timer);
}

export const canListen = () => Boolean(window.AudioContext && HTMLMediaElement.prototype.captureStream);
