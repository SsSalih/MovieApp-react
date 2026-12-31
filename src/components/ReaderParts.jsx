import { useState } from "react";
import { setReaderSettings, THEMES, useReaderSettings } from "../lib/reading";

// Sürüklerken yalnızca değeri gösterir, bırakınca uygular.
export function Jump({ label, value, min, max, onJump, text }) {
  const [draft, setDraft] = useState(null);
  const commit = () => { if (draft !== null) { setDraft(null); if (draft !== value) onJump(draft); } };
  return (
    <label className="rd-jump"><span>{label}<output>{text(draft ?? value)}</output></span>
      <input type="range" min={min} max={max} value={draft ?? value} onChange={(e) => setDraft(Number(e.target.value))}
        onPointerUp={commit} onKeyUp={commit} onBlur={commit} />
    </label>
  );
}

export function PageColors() {
  const settings = useReaderSettings();
  const { theme } = settings;
  const set = (name) => (value) => setReaderSettings({ [name]: value });
  return (
    <>
      <h2>Sayfa rengi</h2>
      <div className="rd-colors" role="group" aria-label="Sayfa rengi">
        {[...Object.entries(THEMES), ["custom", ["Özel", settings.page, settings.ink]]].map(([k, [label, bg, fg]]) => (
          <button key={k} type="button" aria-pressed={k === theme} onClick={() => set("theme")(k)}><span style={{ background: bg, color: fg }}>Aa</span>{label}</button>
        ))}
      </div>
      {theme === "custom" && (
        <div className="rd-custom">
          <label>Sayfa<input type="color" value={settings.page} onChange={(e) => set("page")(e.target.value)} /></label>
          <label>Yazı<input type="color" value={settings.ink} onChange={(e) => set("ink")(e.target.value)} /></label>
        </div>
      )}
    </>
  );
}

// Okunan sayfa (children), çevirirken görünen eski sayfa (ghost) ve kıvrılan kâğıt.
export function Paper({ turner, ghost, children }) {
  return (
    <div className="rd-paper" ref={turner.paper}>
      <div className="turn-layer turn-live" ref={turner.live}><div className="turn-page">{children}</div></div>
      <div className="turn-layer turn-ghost" ref={turner.ghost} aria-hidden="true" inert><div className="turn-page">{ghost}</div></div>
      <div className="turn-under" ref={turner.under} />
      <div className="turn-flap" ref={turner.flap}><div className="turn-edge" /><div className="turn-back"><div className="turn-light" /></div></div>
    </div>
  );
}
