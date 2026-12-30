import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { progressOf, useProgress } from "../lib/progress";
import { useAsync } from "../lib/useAsync";
import EmbedPlayer from "./EmbedPlayer";
import {
  addCustomApi,
  API_MODES,
  API_PLACEHOLDERS,
  buildApiUrl,
  DEFAULT_CUSTOM_APIS,
  exportCustomApis,
  findFree,
  importCustomApis,
  mayBeFree,
  moveCustomApi,
  probeApiSource,
  removeCustomApi,
  restoreDefaultCustomApis,
  srtToVtt,
  toggleCustomApi,
  updateCustomApi,
  useCustomApis,
  validateApiTemplate,
} from "../lib/watch";

const EMPTY_FORM = {
  name: "",
  mode: "embed",
  movieUrl: "",
  tvUrl: "",
  checkUrl: "",
  apiKey: "",
  noReferrer: true,
};

const PLACEHOLDER_NOTES = {
  "{tmdb}": "TMDB kimliği",
  "{imdb}": "IMDb kimliği",
  "{title}": "Türkçe başlık",
  "{original_title}": "Özgün başlık",
  "{year}": "Yayın yılı",
  "{runtime}": "Süre (dk)",
  "{type}": "movie / tv",
  "{season}": "Sezon no",
  "{episode}": "Bölüm no",
  "{apiKey}": "API anahtarı",
};

const SAMPLE_MOVIE = {
  type: "movie",
  id: 550,
  imdbId: "tt0137523",
  title: "Dövüş Kulübü",
  originalTitle: "Fight Club",
  year: "1999",
  runtime: 139,
};

const SAMPLE_TV = {
  type: "tv",
  id: 1396,
  imdbId: "tt0903747",
  title: "Breaking Bad",
  originalTitle: "Breaking Bad",
  year: "2008",
  runtime: 47,
  season: 1,
  episode: 1,
};

const MODE_LABELS = Object.fromEntries(API_MODES.map((m) => [m.value, m.label]));

const STATUS_ORDER = { found: 0, ready: 1, unverified: 2 };
const STATUS_LABELS = {
  found: "Bulundu",
  ready: "Hazır",
  unverified: "Doğrulanamadı",
  not_found: "Bulunamadı",
  error: "Hata",
  unavailable: "Eksik",
};

export function ApiSettings({ standalone = false }) {
  const apis = useCustomApis();
  const fileRef = useRef(null);
  const [open, setOpen] = useState(() => apis.length === 0);
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [activeUrlField, setActiveUrlField] = useState("movieUrl");
  const [message, setMessage] = useState(null);

  const resetForm = () => {
    setEditingId(null);
    setForm(EMPTY_FORM);
  };

  const setField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setMessage(null);
  };

  const insertPlaceholder = (token) => {
    const field = form.mode !== "embed" && activeUrlField === "checkUrl" ? "movieUrl" : activeUrlField;
    setForm((prev) => ({ ...prev, [field]: `${prev[field] || ""}${token}` }));
    setMessage(null);
  };

  const onSubmit = (e) => {
    e.preventDefault();
    const name = form.name.trim();
    const movieUrl = form.movieUrl.trim();
    const tvUrl = form.tvUrl.trim();
    const checkUrl = form.mode === "embed" ? form.checkUrl.trim() : "";
    const apiKey = form.apiKey.trim();

    if (!name) {
      setMessage({ text: "Kaynak adı boş bırakılamaz." });
      return;
    }
    if (!movieUrl && !tvUrl) {
      setMessage({ text: "En az bir film veya dizi URL şablonu girmelisin." });
      return;
    }
    if (!validateApiTemplate(movieUrl)) {
      setMessage({ text: "Film URL şablonu geçerli bir http/https adresi olmalıdır." });
      return;
    }
    if (!validateApiTemplate(tvUrl)) {
      setMessage({ text: "Dizi URL şablonu geçerli bir http/https adresi olmalıdır." });
      return;
    }
    if (!validateApiTemplate(checkUrl)) {
      setMessage({ text: "Durum kontrol URL'si geçerli bir http/https adresi olmalıdır." });
      return;
    }

    const payload = {
      name,
      mode: form.mode,
      movieUrl,
      tvUrl,
      checkUrl,
      apiKey,
      noReferrer: form.noReferrer,
    };
    if (editingId) {
      const updated = updateCustomApi(editingId, payload);
      if (!updated) {
        setMessage({ text: "Kayıt güncellenemedi." });
        return;
      }
      resetForm();
      setMessage({ ok: true, text: "API kaynağı güncellendi." });
    } else {
      const added = addCustomApi(payload);
      if (!added) {
        setMessage({ text: "Kayıt eklenemedi." });
        return;
      }
      resetForm();
      setMessage({ ok: true, text: "API kaynağı eklendi." });
    }
  };

  const startEdit = (api) => {
    setEditingId(api.id);
    setForm({
      name: api.name,
      mode: api.mode,
      movieUrl: api.movieUrl || "",
      tvUrl: api.tvUrl || "",
      checkUrl: api.checkUrl || "",
      apiKey: api.apiKey || "",
      noReferrer: api.noReferrer !== false,
    });
    setOpen(true);
    setMessage(null);
  };

  const handleDelete = (api) => {
    removeCustomApi(api.id);
    if (editingId === api.id) resetForm();
    setMessage({ ok: true, text: `${api.name} silindi.` });
  };

  const handleExport = () => {
    const blob = new Blob([exportCustomApis()], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "movieapp-apis.json";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setMessage({ ok: true, text: "API listesi dışa aktarıldı." });
  };

  const handleImport = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const { count } = importCustomApis(text);
      setMessage({ ok: true, text: `${count} API kaynağı içe aktarıldı.` });
    } catch (err) {
      setMessage({ text: err.message || "Dosya içe aktarılamadı." });
    }
  };

  const moviePreview = form.movieUrl.trim()
    ? buildApiUrl(form.movieUrl, { ...SAMPLE_MOVIE, apiKey: form.apiKey.trim() })
    : null;
  const tvPreview = form.tvUrl.trim()
    ? buildApiUrl(form.tvUrl, { ...SAMPLE_TV, apiKey: form.apiKey.trim() })
    : null;
  const missingPlaceholder =
    (form.movieUrl.trim() && !/\{[a-zA-Z0-9_]+\}/.test(form.movieUrl)) ||
    (form.tvUrl.trim() && !/\{[a-zA-Z0-9_]+\}/.test(form.tvUrl));

  const body = (
    <>
      <p className="muted api-hint">Kendi medya veya API kaynaklarını buraya elle ekle. Ayarlar yalnızca bu cihazda saklanır.</p>

      {apis.length > 0 && (
        <ul className="api-list">
          {apis.map((api, idx) => (
            <li key={api.id} className={`api-item${api.enabled ? "" : " off"}`}>
              <div className="api-item-main">
                <div className="api-item-head">
                  <strong>{api.name}</strong>
                  <span className="api-badge">{MODE_LABELS[api.mode] || api.mode}</span>
                  {!api.enabled && <span className="muted">Pasif</span>}
                </div>
                {api.movieUrl && <p className="api-url muted"><span>Film:</span> {api.movieUrl}</p>}
                {api.tvUrl && <p className="api-url muted"><span>Dizi:</span> {api.tvUrl}</p>}
                {api.checkUrl && <p className="api-url muted"><span>Kontrol:</span> {api.checkUrl}</p>}
              </div>
              <div className="api-item-actions">
                <button type="button" className="btn btn-sm" onClick={() => toggleCustomApi(api.id)}>
                  {api.enabled ? "Aktif" : "Pasif"}
                </button>
                <button type="button" className="btn btn-sm" aria-label="Yukarı taşı" disabled={idx === 0} onClick={() => moveCustomApi(api.id, -1)}>↑</button>
                <button type="button" className="btn btn-sm" aria-label="Aşağı taşı" disabled={idx === apis.length - 1} onClick={() => moveCustomApi(api.id, 1)}>↓</button>
                <button type="button" className="btn btn-sm" onClick={() => startEdit(api)}>Düzenle</button>
                <button type="button" className="btn btn-sm danger" onClick={() => handleDelete(api)}>Sil</button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="api-presets">
        <span className="muted">Hızlı doldur:</span>
        {DEFAULT_CUSTOM_APIS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setEditingId(null);
              setForm({
                name: preset.name,
                mode: preset.mode,
                movieUrl: preset.movieUrl,
                tvUrl: preset.tvUrl,
                checkUrl: preset.checkUrl,
                apiKey: preset.apiKey,
                noReferrer: preset.noReferrer,
              });
              setMessage(null);
            }}
          >
            {preset.name}
          </button>
        ))}
      </div>

      <form className="api-form" onSubmit={onSubmit} noValidate>
        <div className="api-form-grid">
          <label>Kaynak adı
            <input
              type="text"
              required
              maxLength="60"
              placeholder="Örn. Medya Sunucum"
              value={form.name}
              onChange={(e) => setField("name", e.target.value)}
            />
          </label>
          <label>Kaynak türü
            <select value={form.mode} onChange={(e) => setField("mode", e.target.value)}>
              {API_MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
            </select>
          </label>
        </div>
        <label>Film URL şablonu
          <input
            type="text"
            inputMode="url"
            autoComplete="off"
            placeholder="https://ornek-api.com/embed/movie/{tmdb}"
            value={form.movieUrl}
            onFocus={() => setActiveUrlField("movieUrl")}
            onChange={(e) => setField("movieUrl", e.target.value)}
          />
        </label>
        <label>Dizi URL şablonu (isteğe bağlı)
          <input
            type="text"
            inputMode="url"
            autoComplete="off"
            placeholder="https://ornek-api.com/embed/tv/{tmdb}/{season}/{episode}"
            value={form.tvUrl}
            onFocus={() => setActiveUrlField("tvUrl")}
            onChange={(e) => setField("tvUrl", e.target.value)}
          />
        </label>
        {form.mode === "embed" && (
          <>
            <label>Durum kontrol URL&apos;si (isteğe bağlı)
              <input
                type="text"
                inputMode="url"
                autoComplete="off"
                placeholder="https://ornek-api.com/api/check/{tmdb}"
                value={form.checkUrl}
                onFocus={() => setActiveUrlField("checkUrl")}
                onChange={(e) => setField("checkUrl", e.target.value)}
              />
              <span className="muted">Gömülü oynatıcıyı göstermeden önce içeriğin bu kaynakta olup olmadığını JSON veya HTTP durumu ile kontrol etmek için kullanılır.</span>
            </label>
            <label className="api-check">
              <input
                type="checkbox"
                checked={form.noReferrer}
                onChange={(e) => setField("noReferrer", e.target.checked)}
              />
              <span>Referer bilgisini gizle (no-referrer)</span>
            </label>
          </>
        )}
        <div className="api-placeholders muted">
          <span>Ekle:</span>
          {API_PLACEHOLDERS.map((token) => (
            <button
              key={token}
              type="button"
              title={PLACEHOLDER_NOTES[token]}
              onClick={() => insertPlaceholder(token)}
            >
              {token} <span>({PLACEHOLDER_NOTES[token]})</span>
            </button>
          ))}
        </div>
        {(moviePreview?.url || tvPreview?.url) && (
          <div className="api-preview muted">
            {moviePreview?.url && <p><strong>Örnek film (Fight Club):</strong> {moviePreview.url}</p>}
            {tvPreview?.url && <p><strong>Örnek dizi (Breaking Bad S1E1):</strong> {tvPreview.url}</p>}
          </div>
        )}
        {missingPlaceholder && (
          <p className="muted">İpucu: Her filmde otomatik değişmesi için URL&apos;ye <code>{"{tmdb}"}</code>, <code>{"{imdb}"}</code> veya <code>{"{title}"}</code> ekleyebilirsin.</p>
        )}
        <label>API anahtarı / Token (isteğe bağlı)
          <input
            type="text"
            autoComplete="off"
            placeholder="İsteğe bağlı"
            value={form.apiKey}
            onChange={(e) => setField("apiKey", e.target.value)}
          />
        </label>
        <div className="row-actions">
          <button type="submit" className="btn btn-primary btn-sm">{editingId ? "Güncelle" : "API ekle"}</button>
          {editingId && <button type="button" className="btn btn-sm" onClick={resetForm}>İptal</button>}
        </div>
      </form>

      <div className="api-io">
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            const { addedCount } = restoreDefaultCustomApis();
            setMessage({
              ok: true,
              text: addedCount > 0 ? "Varsayılan API ayarları yüklendi." : "Varsayılan API ayarları zaten ekli.",
            });
          }}
        >
          Varsayılanları yükle
        </button>
        <button type="button" className="btn btn-sm" disabled={!apis.length} onClick={handleExport}>JSON dışa aktar</button>
        <button type="button" className="btn btn-sm" onClick={() => fileRef.current?.click()}>JSON içe aktar</button>
        <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={handleImport} />
      </div>

      {message && <p role="status" className={message.ok ? "ok" : "bad"}>{message.text}</p>}
    </>
  );

  if (standalone) {
    return (
      <section className="settings settings-page">
        <h2>API kaynakları{apis.length > 0 && ` (${apis.length})`}</h2>
        {body}
      </section>
    );
  }

  return (
    <details className="settings" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>API ayarları{apis.length > 0 && ` (${apis.length})`}</summary>
      {body}
    </details>
  );
}

function StreamVideo({ src, title, media, autoPlay, remoteSubtitles = [] }) {
  const { restore, events: progress } = useProgress(media);
  const [selectedSub, setSelectedSub] = useState("");
  const [localSub, setLocalSub] = useState(null);
  const [track, setTrack] = useState(null);
  const [problem, setProblem] = useState(null);

  useEffect(() => {
    setSelectedSub("");
    setLocalSub(null);
    setProblem(null);
  }, [src]);

  useEffect(() => {
    setTrack(null);
    let active = true;
    let blobUrl;

    if (localSub) {
      blobUrl = URL.createObjectURL(new Blob([srtToVtt(localSub.text)], { type: "text/vtt" }));
      setTrack({ url: blobUrl, label: localSub.label });
    } else if (selectedSub) {
      fetch(selectedSub).then((r) => {
        if (!r.ok) throw new Error();
        return r.text();
      }).then((text) => {
        if (!active) return;
        blobUrl = URL.createObjectURL(new Blob([srtToVtt(text)], { type: "text/vtt" }));
        const match = remoteSubtitles.find((s) => s.url === selectedSub);
        setTrack({ url: blobUrl, label: match?.label || "Altyazı" });
      }).catch(() => {
        if (active) setProblem("Altyazı yüklenemedi.");
      });
    }

    return () => {
      active = false;
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [localSub, selectedSub, remoteSubtitles]);

  const onPickLocalSub = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      setProblem(null);
      setSelectedSub("");
      setLocalSub({ label: file.name, text });
    } catch {
      setProblem("Altyazı dosyası okunamadı.");
    }
  };

  return (
    <div className="player">
      <video key={src} src={src} controls playsInline preload="metadata" aria-label={title} {...progress}
        onLoadedMetadata={(e) => { restore(e.currentTarget); if (autoPlay) e.currentTarget.play().catch(() => {}); }}
        onError={() => setProblem("Bu video oynatılamadı. Kaynağı veya bağlantıyı kontrol et.")}>
        {track && (
          <track
            key={track.url}
            kind="subtitles"
            src={track.url}
            label={track.label}
            ref={(el) => { if (el) el.track.mode = "showing"; }}
          />
        )}
      </video>
      {problem && <p className="bad" role="alert">{problem}</p>}
      <div className="api-player-bar">
        {remoteSubtitles.length > 0 && (
          <label className="select">Altyazı
            <select
              value={localSub ? "" : selectedSub}
              onChange={(e) => { setProblem(null); setLocalSub(null); setSelectedSub(e.target.value); }}
            >
              <option value="">Kapalı</option>
              {remoteSubtitles.map((s) => <option key={s.url} value={s.url}>{s.label}</option>)}
            </select>
          </label>
        )}
        <label className="btn btn-sm file-btn">
          Altyazı yükle (.srt/.vtt)
          <input type="file" accept=".srt,.vtt" hidden onChange={onPickLocalSub} />
        </label>
        {localSub && (
          <button type="button" className="btn btn-sm" onClick={() => setLocalSub(null)}>
            {localSub.label} ×
          </button>
        )}
        <a className="link" href={src} target="_blank" rel="noreferrer">Yeni sekmede aç</a>
      </div>
    </div>
  );
}

function CustomPlayer({ type, id, details, title, media, resuming }) {
  const apis = useCustomApis();
  const configured = useMemo(
    () => apis.filter((a) => a.enabled && (type === "tv" ? a.tvUrl : a.movieUrl)),
    [apis, type]
  );
  const seasons = type === "tv" ? (details.seasons || []).filter((s) => s.season_number > 0) : [];
  const [season, setSeason] = useState(() => progressOf(media)?.season || seasons[0]?.season_number || 1);
  const [episode, setEpisode] = useState(() => progressOf(media)?.episode || 1);
  const [scanNonce, setScanNonce] = useState(0);
  const [scan, setScan] = useState({ loading: false, results: [] });
  const [activeId, setActiveId] = useState(null);
  const [streamIndex, setStreamIndex] = useState(0);
  const [playerOpen, setPlayerOpen] = useState(false);

  const selectedSeason = seasons.find((s) => s.season_number === season);
  const episodeCount = Math.max(1, selectedSeason?.episode_count || 30);

  const nextSeason = seasons.find((s) => s.season_number === season + 1 && s.episode_count > 0);
  const next = type !== "tv" || !selectedSeason ? null
    : episode < episodeCount ? { season, episode: episode + 1 } : nextSeason ? { season: season + 1, episode: 1 } : null;
  const playing = type === "tv" ? { ...media, season, episode, next, source: "api" } : { ...media, source: "api" };

  const imdbId = details.imdb_id || details.external_ids?.imdb_id || "";
  const year = (details.release_date || details.first_air_date || "").slice(0, 4);
  const runtime = details.runtime || details.episode_run_time?.[0] || "";
  const originalTitle = details.original_title || details.original_name || title;

  useEffect(() => {
    if (episode > episodeCount) setEpisode(1);
  }, [episode, episodeCount]);

  useEffect(() => {
    if (!configured.length) {
      setScan({ loading: false, results: [] });
      setActiveId(null);
      setPlayerOpen(false);
      return;
    }

    const controller = new AbortController();
    const ctx = { type, id, imdbId, title, originalTitle, year, runtime, season, episode };
    setScan({ loading: true, results: [] });
    setStreamIndex(0);

    Promise.all(configured.map((api) => probeApiSource(api, ctx, controller.signal)))
      .then((results) => {
        if (controller.signal.aborted) return;
        const playable = results
          .filter((r) => r.status in STATUS_ORDER)
          .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
        setScan({ loading: false, results });
        setActiveId(playable[0]?.api.id || null);
        setPlayerOpen(playable.length > 0);
        setStreamIndex(0);
      })
      .catch((err) => {
        if (err?.name === "AbortError") return;
        setScan({ loading: false, results: [] });
        setActiveId(null);
        setPlayerOpen(false);
      });

    return () => controller.abort();
  }, [configured, type, id, imdbId, title, originalTitle, year, runtime, season, episode, scanNonce]);

  if (!configured.length) {
    return (
      <div className="api-player">
        <p className="muted">Henüz bu içerik türü için etkin bir API kaynağı eklenmedi. Ayarlardan bir kez eklediğinde tüm film ve dizilerde otomatik taranır.</p>
        <div className="row-actions">
          <Link to="/settings" className="btn btn-primary btn-sm">Ayarlardan API ekle</Link>
        </div>
      </div>
    );
  }

  const playable = scan.results
    .filter((r) => r.status in STATUS_ORDER)
    .sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status]);
  const activeResult = activeId ? playable.find((r) => r.api.id === activeId) : playable[0] || null;
  const activeStream = activeResult?.streams[streamIndex] || activeResult?.streams[0] || null;

  return (
    <div className="api-player">
      {type === "tv" && (
        <div className="api-player-bar">
          <label className="select">Sezon
            <select value={season} onChange={(e) => { setSeason(Number(e.target.value)); setEpisode(1); }}>
              {seasons.length > 0
                ? seasons.map((s) => <option key={s.season_number} value={s.season_number}>{s.season_number}. sezon</option>)
                : <option value={1}>1. sezon</option>}
            </select>
          </label>
          <label className="select">Bölüm
            <select value={episode} onChange={(e) => setEpisode(Number(e.target.value))}>
              {Array.from({ length: episodeCount }, (_, i) => i + 1).map((ep) => (
                <option key={ep} value={ep}>{ep}. bölüm</option>
              ))}
            </select>
          </label>
        </div>
      )}

      {scan.loading && <p className="muted" role="status">API kaynakları taranıyor...</p>}

      {!scan.loading && playable.length === 0 && (
        <div className="api-player">
          <p className="muted">Ekli API kaynaklarında bu yapım bulunamadı.</p>
          <div className="row-actions">
            <button type="button" className="btn btn-sm" onClick={() => setScanNonce((n) => n + 1)}>Tekrar tara</button>
            <Link to="/settings" className="btn btn-sm">API ayarlarını düzenle</Link>
          </div>
        </div>
      )}

      {!scan.loading && playable.length > 0 && (
        <>
          <div className="chips" role="group" aria-label="Kaynak seç">
            {playable.map((result) => (
              <button
                key={result.api.id}
                type="button"
                aria-pressed={playerOpen && activeResult?.api.id === result.api.id}
                onClick={() => { setActiveId(result.api.id); setStreamIndex(0); setPlayerOpen(true); }}
              >
                {result.status === "found" ? "✓ " : ""}{result.api.name}
              </button>
            ))}
            <button type="button" onClick={() => setPlayerOpen((v) => !v)}>
              {playerOpen ? "Oynatıcıyı kapat" : "Oynatıcıyı aç"}
            </button>
            <button type="button" onClick={() => setScanNonce((n) => n + 1)}>Tekrar tara</button>
          </div>

          {playerOpen && activeResult && activeStream && (
            <>
              {activeResult.streams.length > 1 && (
                <div className="api-player-bar">
                  <label className="select">Yayın
                    <select value={streamIndex} onChange={(e) => setStreamIndex(Number(e.target.value))}>
                      {activeResult.streams.map((s, i) => (
                        <option key={`${s.url}-${i}`} value={i}>{s.label}</option>
                      ))}
                    </select>
                  </label>
                </div>
              )}
              {activeStream.mode === "video" ? (
                <StreamVideo
                  src={activeStream.url}
                  title={`${title} - ${activeResult.api.name}`}
                  remoteSubtitles={activeStream.subtitles}
                  media={playing}
                  autoPlay={resuming}
                />
              ) : (
                <>
                  <EmbedPlayer
                    key={activeStream.url}
                    src={activeStream.url}
                    title={`${title} - ${activeResult.api.name}`}
                    media={playing}
                    noReferrer={activeResult.api.noReferrer !== false}
                  />
                  <div className="api-player-bar">
                    <a className="link" href={activeStream.url} target="_blank" rel="noreferrer">Yeni sekmede aç</a>
                  </div>
                </>
              )}
            </>
          )}
        </>
      )}

      {!scan.loading && scan.results.length > 0 && (
        <div className="scan-meta">
          <details className="scan-log">
            <summary>
              {scan.results.length} API tarandı · {playable.length} kaynakta kullanılabilir
            </summary>
            <ul className="scan-list">
              {scan.results.map((r) => (
                <li key={r.api.id}>
                  <strong>{r.api.name}</strong>
                  <span className={`scan-badge scan-${r.status}`}>{STATUS_LABELS[r.status] || r.status}</span>
                  {r.reason && <span className="muted">{r.reason}</span>}
                </li>
              ))}
            </ul>
          </details>
        </div>
      )}
    </div>
  );
}

function Player({ versions, title, media, autoPlay }) {
  const { restore, events: progress } = useProgress(media);
  const video = useRef(null);
  const resume = useRef(null);
  // Kaliteler çoğu zaman ayrı yüklemelerdedir; bu yüzden önce kalite, sonra o kalitedeki sürüm seçilir.
  const heights = [...new Set(versions.flatMap((v) => v.qualities.map((q) => q.height)))].sort((a, b) => b - a);
  const withHeight = (h) => versions.filter((v) => v.qualities.some((q) => q.height === h));
  const [height, setHeight] = useState(heights[0]);
  const [versionId, setVersionId] = useState(() => withHeight(heights[0])[0].id);
  const options = withHeight(height);
  const version = options.find((v) => v.id === versionId);
  const quality = version.qualities.find((q) => q.height === height);
  const [subtitle, setSubtitle] = useState("");
  const [track, setTrack] = useState(null);
  const [problem, setProblem] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setTrack(null);
    if (!subtitle) return;
    let active = true;
    let blob;
    fetch(subtitle).then((r) => {
      if (!r.ok) throw new Error();
      return r.text();
    }).then((text) => {
      if (!active) return;
      blob = URL.createObjectURL(new Blob([srtToVtt(text)], { type: "text/vtt" }));
      setTrack(blob);
    }).catch(() => active && setProblem("Altyazı yüklenemedi."));
    return () => { active = false; if (blob) URL.revokeObjectURL(blob); };
  }, [subtitle]);

  // Kalite değişince film kaldığı yerden sürer.
  const changeQuality = (value) => {
    const v = video.current;
    resume.current ??= { time: v.currentTime, playing: !v.paused };
    setProblem(null);
    setReady(false);
    setHeight(value);
    if (!version.qualities.some((q) => q.height === value)) {
      setVersionId(withHeight(value)[0].id);
      setSubtitle("");
    }
  };
  const onLoaded = () => {
    setReady(true);
    if (!resume.current) {
      restore(video.current);
      if (autoPlay) video.current.play().catch(() => {});
      return;
    }
    const { time, playing } = resume.current;
    resume.current = null;
    video.current.currentTime = time;
    if (playing) video.current.play().catch(() => {});
  };
  const changeVersion = (value) => {
    resume.current = null;
    setProblem(null);
    setReady(false);
    setSubtitle("");
    setVersionId(value);
  };

  return (
    <div className="player">
      <video ref={video} src={quality.url} controls playsInline preload="metadata" aria-label={title}
        {...progress} onLoadedMetadata={onLoaded} onError={() => setProblem("Bu dosya oynatılamadı. Başka bir kalite veya sürüm dene.")}>
        {track && <track key={track} kind="subtitles" src={track} label="Altyazı" ref={(el) => { if (el) el.track.mode = "showing"; }} />}
      </video>
      {!ready && !problem && <p className="muted" role="status">Film yükleniyor. Internet Archive bazen yavaş açılır.</p>}
      {problem && <p className="bad" role="alert">{problem}</p>}
      <div className="player-options">
        <label className="select">Kalite
          <select value={height} disabled={heights.length < 2} onChange={(e) => changeQuality(Number(e.target.value))}>
            {heights.map((h) => <option key={h} value={h}>{h}p</option>)}
          </select>
        </label>
        {options.length > 1 && (
          <label className="select">Sürüm
            <select value={versionId} onChange={(e) => changeVersion(e.target.value)}>
              {options.map((v, i) => <option key={v.id} value={v.id}>{i + 1}. {v.title}</option>)}
            </select>
          </label>
        )}
        <label className="select">Altyazı
          <select value={subtitle} disabled={!version.subtitles.length} onChange={(e) => { setProblem(null); setSubtitle(e.target.value); }}>
            <option value="">{version.subtitles.length ? "Kapalı" : "Yok"}</option>
            {version.subtitles.map((s) => <option key={s.url} value={s.url}>{s.label}</option>)}
          </select>
        </label>
        <a className="link" href={version.page} target="_blank" rel="noreferrer">Internet Archive sayfası</a>
      </div>
    </div>
  );
}

function Free({ id, details, title, media, resuming }) {
  const [open, setOpen] = useState(resuming);
  const { loading, data, error } = useAsync(() => findFree(id, details), [id]);
  if (loading) return <p className="muted">Ücretsiz sürüm aranıyor</p>;
  if (error) return <p className="muted">Ücretsiz sürümlere bakılamadı.</p>;
  if (!data.length) return null;
  return (
    <div className="free">
      <button className="btn btn-primary" type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <i className="bi bi-play-fill" aria-hidden="true" /> {open ? "Oynatıcıyı kapat" : "Ücretsiz izle"}
      </button>
      {open && <Player versions={data} title={title} media={{ ...media, source: "free" }} autoPlay={resuming} />}
    </div>
  );
}

export default function Watch({ type, id, details, title }) {
  const [params] = useSearchParams();
  const section = useRef(null);
  const media = { type, id, title, poster: details.poster_path, backdrop: details.backdrop_path };
  // "İzlemeye devam et"ten gelince en son hangi oynatıcıda kalındıysa o açılır.
  const [resuming] = useState(() => (params.get("devam") === "1" && progressOf(media)?.source) || null);
  useEffect(() => {
    if (!resuming) return;
    const timer = setTimeout(() => section.current?.scrollIntoView(), 100); // sayfanın başa sarmasından sonra
    return () => clearTimeout(timer);
  }, [resuming]);
  return (
    <section className="section wrap watch" ref={section}>
      <div className="section-head">
        <h2>İzle</h2>
        <Link to="/settings">API ayarları</Link>
      </div>
      <CustomPlayer type={type} id={id} details={details} title={title} media={media} resuming={resuming === "api"} />
      {mayBeFree(type, details) && <Free id={id} details={details} title={title} media={media} resuming={resuming === "free"} />}
    </section>
  );
}
