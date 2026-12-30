import { useEffect, useMemo, useRef, useState } from "react";
import { canListen, findSync, listen } from "../lib/autoSync";
import { applySync, decodeSubtitle, loadSync, NO_SYNC, parseSubtitle, RATES, saveSync, syncFrom, toVtt } from "../lib/subtitles";

// Başka adresteki videonun sesi yalnızca sunucu CORS izni veriyorsa okunabilir. Video önce bu izinle
// açılır; kaynak reddederse deny() çağrılır ve izinsiz, yani otomatik eşitleme olmadan yeniden açılır.
export function useReadableAudio(src) {
  const [denied, setDenied] = useState(null);
  return [canListen() && denied !== src, () => setDenied(src)];
}

// id: eşitlemenin hatırlandığı ad. Metin ya doğrudan (text) verilir ya da url'den indirilir.
// audio: sesi okunabilen videonun adresi; verilirse altyazı film oynarken sese göre eşitlenir.
export function useSubtitles({ id, url, text, video, audio }) {
  const [cues, setCues] = useState(null);
  const [error, setError] = useState(null);
  const [sync, setSyncState] = useState(NO_SYNC);
  const [track, setTrack] = useState(null);
  const [auto, setAuto] = useState(null); // null, "listening", "failed" ya da bulunan kayma (sn)
  const heard = useRef({ audio: null, samples: {} }); // altyazı değişince dinlenen ses yeniden kullanılır

  useEffect(() => {
    setCues(null);
    setError(null);
    const saved = id ? loadSync(id) : NO_SYNC;
    setSyncState(saved);
    setAuto(saved === NO_SYNC ? "listening" : null); // daha önce eşitlenmişse dokunulmaz
    if (!id) return;
    const controller = new AbortController();
    const load = text != null ? Promise.resolve(text) : fetch(url, { signal: controller.signal }).then(async (r) => {
      if (!r.ok) throw new Error();
      return decodeSubtitle(await r.arrayBuffer());
    });
    load.then((source) => {
      if (controller.signal.aborted) return;
      const found = parseSubtitle(source);
      if (found.length) setCues(found);
      else setError("Altyazı dosyasında okunabilir cümle bulunamadı.");
    }).catch(() => { if (!controller.signal.aborted) setError("Altyazı yüklenemedi."); });
    return () => controller.abort();
  }, [id, url, text]);

  useEffect(() => {
    if (!cues) { setTrack(null); return; }
    const blob = URL.createObjectURL(new Blob([toVtt(applySync(cues, sync))], { type: "text/vtt" }));
    setTrack(blob);
    return () => URL.revokeObjectURL(blob);
  }, [cues, sync]);

  const listening = Boolean(cues && audio && auto === "listening");
  useEffect(() => {
    if (!listening) return;
    if (heard.current.audio !== audio) heard.current = { audio, samples: {} };
    const { samples } = heard.current;
    const stopListening = listen(video.current, samples);
    const stopSearch = findSync(cues, samples, sync.rate, (found) => {
      if (!found) return setAuto("failed");
      const next = { ...sync, offset: found.offset };
      // Yarım saniyenin altındaki fark ölçüm payı içindedir.
      if (Math.abs(found.offset - sync.offset) < 0.5) return setAuto(0);
      setAuto(found.offset);
      setSyncState(next);
      saveSync(id, next);
    });
    return () => { stopSearch(); stopListening(); };
  }, [listening, cues, audio, video, id, sync]);

  // Elle yapılan ayar otomatik eşitlemeyi durdurur.
  const setSync = (next) => {
    setAuto(null);
    setSyncState(next);
    saveSync(id, next);
  };
  return { id, cues, error, sync, setSync, track, audio, auto, restartAuto: () => setAuto("listening") };
}

// <video> içine konur.
export const SubtitleTrack = ({ subtitles }) => subtitles.track && (
  <track key={subtitles.track} kind="subtitles" src={subtitles.track} label="Altyazı" ref={(el) => { if (el) el.track.mode = "showing"; }} />
);

const signed = (n) => `${n > 0 ? "+" : ""}${n.toLocaleString("tr", { maximumFractionDigits: 1 })}`;
const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

function autoText(auto) {
  if (auto === "listening") return "Altyazı sese göre denetleniyor. Film oynarken birkaç dakika sürer.";
  if (auto === "failed") return "Altyazı sesle eşleştirilemedi. Aşağıdan elle eşitleyebilirsin.";
  if (auto === 0) return "Altyazı sesle uyumlu.";
  return `Altyazı sese göre ${Math.abs(auto).toLocaleString("tr")} sn ${auto > 0 ? "geciktirildi" : "öne alındı"}.`;
}

export function SubtitleSync({ subtitles, video }) {
  const { id, cues, sync, setSync, audio, auto, restartAuto } = subtitles;
  const [now, setNow] = useState(null); // cümle seçimi açıldığında filmin süresi
  const [chosen, setChosen] = useState("");
  const [points, setPoints] = useState([]);
  const [message, setMessage] = useState(null);

  useEffect(() => { setNow(null); setPoints([]); setMessage(null); }, [id]);

  const near = useMemo(() => (now === null || !cues ? [] : cues.map((c, i) => ({ ...c, i, distance: Math.abs(c.start * sync.rate + sync.offset - now) }))
    .sort((a, b) => a.distance - b.distance).slice(0, 40).sort((a, b) => a.i - b.i)), [cues, now, sync]);

  if (!cues) return null;

  const shift = (by) => { setMessage(null); setSync({ ...sync, offset: Math.round((sync.offset + by) * 1000) / 1000 }); };
  const pick = () => {
    video.current.pause();
    const time = video.current.currentTime;
    const closest = cues.reduce((best, c, i) => (Math.abs(c.start * sync.rate + sync.offset - time) < Math.abs(cues[best].start * sync.rate + sync.offset - time) ? i : best), 0);
    setMessage(null);
    setNow(time);
    setChosen(String(closest));
  };
  const mark = () => {
    const next = [...points, { cue: cues[Number(chosen)].start, video: now }].slice(-6);
    const found = syncFrom(next, sync.rate);
    setNow(null);
    if (!found) return setMessage("Bu iki işaret birbirini tutmuyor. Cümleyi yeniden seç.");
    setPoints(next);
    setSync(found);
    setMessage(found.rate !== sync.rate ? "Kayma ve hız düzeltildi."
      : "Altyazı kaydırıldı. İleride yine kayarsa filmin sonuna doğru bir cümle daha işaretle.");
  };
  const reset = () => { setPoints([]); setNow(null); setMessage(null); setSync(NO_SYNC); };
  const known = RATES.findIndex(([r]) => Math.abs(r - sync.rate) < 0.00005);

  return (
    <>
    {audio && auto !== null && <p className="muted" role="status">{autoText(auto)}</p>}
    <details className="settings subsync">
      <summary>Altyazıyı eşitle{(sync.offset !== 0 || sync.rate !== 1) && ` (${signed(sync.offset)} sn)`}</summary>
      <div className="row-actions">
        <span className="muted">Yazı geç geliyorsa</span>
        <button type="button" className="btn btn-sm" onClick={() => shift(-0.5)}>0,5 sn öne al</button>
        <button type="button" className="btn btn-sm" onClick={() => shift(-0.1)}>0,1 sn öne al</button>
      </div>
      <div className="row-actions">
        <span className="muted">Yazı erken geliyorsa</span>
        <button type="button" className="btn btn-sm" onClick={() => shift(0.5)}>0,5 sn geciktir</button>
        <button type="button" className="btn btn-sm" onClick={() => shift(0.1)}>0,1 sn geciktir</button>
      </div>
      <div className="subsync-mark">
        <p className="muted">Kayma büyükse ya da giderek artıyorsa: bir cümle söylenmeye başlayınca düğmeye bas ve o cümleyi seç. Filmin sonuna doğru bir kez daha yaparsan hız da düzelir.</p>
        {now === null ? <button type="button" className="btn btn-sm" onClick={pick}>Şimdi söylenen cümleyi seç</button> : (
          <div className="row-actions">
            <select aria-label="Söylenen cümle" value={chosen} onChange={(e) => setChosen(e.target.value)}>
              {near.map((c) => <option key={c.i} value={c.i}>{clock(c.start)} {c.text.replace(/<[^>]*>/g, "").replace(/\s+/g, " ").slice(0, 80)}</option>)}
            </select>
            <button type="button" className="btn btn-primary btn-sm" onClick={mark}>Bu cümle</button>
            <button type="button" className="btn btn-sm" onClick={() => setNow(null)}>Vazgeç</button>
          </div>
        )}
      </div>
      <div className="row-actions">
        <label className="select">Hız
          <select value={known} onChange={(e) => { setPoints([]); setMessage(null); setSync({ ...sync, rate: RATES[Number(e.target.value)][0] }); }}>
            {known < 0 && <option value={-1}>Hesaplandı (%{(sync.rate * 100).toLocaleString("tr", { maximumFractionDigits: 2 })})</option>}
            {RATES.map(([, label], i) => <option key={label} value={i}>{label}</option>)}
          </select>
        </label>
        {audio && auto !== "listening" && <button type="button" className="btn btn-sm" onClick={() => { setMessage(null); restartAuto(); }}>Sese göre eşitle</button>}
        <button type="button" className="btn btn-sm" onClick={reset}>Sıfırla</button>
      </div>
      {!audio && <p className="muted">Bu kaynak sesin okunmasına izin vermediği için altyazı kendiliğinden eşitlenemiyor.</p>}
      {message && <p className="muted" role="status">{message}</p>}
    </details>
    </>
  );
}
