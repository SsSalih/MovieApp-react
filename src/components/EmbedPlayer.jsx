import { useEffect, useRef } from "react";
import { useProgress } from "../lib/progress";

const PLAYER = "movieapp-player";

const originOf = (url) => {
  try { return new URL(url).origin; } catch { return null; }
};

// Gömülü sayfa dakikasını postMessage ile bildirirse kalınan yer kaydedilir (README'de anlatılır).
// Bildirmezse yalnızca son açılan film veya bölüm hatırlanır.
export default function EmbedPlayer({ src, title, media, noReferrer }) {
  const frame = useRef(null);
  const { record, finish, resumeAt, remember } = useProgress(media);

  useEffect(() => {
    const origin = originOf(src);
    const onMessage = (e) => {
      // Yalnızca bu iframe'den ve kaynağın kendi adresinden gelenler kabul edilir.
      if (!origin || e.origin !== origin || e.source !== frame.current?.contentWindow) return;
      const m = e.data;
      if (!m || typeof m !== "object" || m.source !== PLAYER) return;
      if (m.event === "ready") {
        const time = resumeAt(m.duration);
        if (time !== null) e.source.postMessage({ source: "movieapp", event: "seek", time }, origin);
      } else if (m.event === "time") record(m.time, m.duration);
      else if (m.event === "pause") record(m.time, m.duration, true);
      else if (m.event === "ended") finish();
    };
    // Oynatıcıya tıklanınca odak iframe'e geçer; sayfayı yalnızca açmak kayıt oluşturmaz.
    let timer;
    const onBlur = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { if (frame.current && document.activeElement === frame.current) remember(); });
    };
    window.addEventListener("message", onMessage);
    window.addEventListener("blur", onBlur);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
      window.removeEventListener("blur", onBlur);
    };
  }, [src, record, finish, resumeAt, remember]);

  return (
    <div className="video">
      <iframe ref={frame} src={src} title={title} allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
        allowFullScreen referrerPolicy={noReferrer ? "no-referrer" : "origin"} />
    </div>
  );
}
