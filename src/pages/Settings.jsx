import { useCallback, useEffect, useState } from "react";
import BookApis from "../components/BookApis";
import { ApiSettings } from "../components/Watch";
import { DEFAULT_MEDIA_API_BASE } from "../lib/watch";

const MAPPING_BASE_KEY = "mappingApiBase";
const DEFAULT_BASE = DEFAULT_MEDIA_API_BASE;

const STATUS_TABS = [
  ["all", "Tümü"],
  ["matched", "Onaylı"],
  ["pending_review", "İncelemede"],
  ["broken", "Kırık"],
];

const STATUS_LABELS = {
  matched: "Onaylı",
  pending_review: "İncelemede",
  broken: "Kırık",
  rejected: "Eşleşmedi",
};

const EMPTY_MATCH = {
  tmdbId: "",
  mediaType: "movie",
  season: "1",
  episode: "1",
  provider: "custom",
  mediaTitle: "",
  mediaYear: "",
  runtimeMin: "",
  candidateTitle: "",
  candidateYear: "",
  durationMin: "",
  lang: "",
  quality: "",
  embedUrl: "",
};

function normalizeBase(value) {
  return String(value || "").trim().replace(/\/+$/, "");
}

function MappingManager() {
  const [baseUrl, setBaseUrl] = useState(() => {
    try {
      return localStorage.getItem(MAPPING_BASE_KEY) || DEFAULT_BASE;
    } catch {
      return DEFAULT_BASE;
    }
  });
  const [apiKey, setApiKey] = useState("");
  const [filter, setFilter] = useState("all");
  const [data, setData] = useState({ mappings: [], stats: { total: 0, matched: 0, pending_review: 0, broken: 0 } });
  const [status, setStatus] = useState("idle"); // idle | loading | connected | offline
  const [message, setMessage] = useState(null);
  const [form, setForm] = useState(EMPTY_MATCH);

  const callMappingApi = useCallback(async (path, { method = "GET", body } = {}) => {
    const cleanBase = normalizeBase(baseUrl);
    if (!cleanBase) throw new Error("Ara API adresi boş olamaz.");
    const headers = {};
    if (body) headers["Content-Type"] = "application/json";
    if (apiKey.trim()) headers.Authorization = `Bearer ${apiKey.trim()}`;
    const res = await fetch(`${cleanBase}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(json?.error || `HTTP ${res.status}`);
    }
    return json;
  }, [baseUrl, apiKey]);

  const loadMappings = useCallback(async () => {
    setStatus("loading");
    setMessage(null);
    try {
      const qs = filter !== "all" ? `?status=${encodeURIComponent(filter)}` : "";
      const json = await callMappingApi(`/admin/mappings${qs}`);
      setData({
        mappings: Array.isArray(json.mappings) ? json.mappings : [],
        stats: json.stats || { total: 0, matched: 0, pending_review: 0, broken: 0 },
      });
      setStatus("connected");
    } catch {
      setStatus("offline");
      setData({ mappings: [], stats: { total: 0, matched: 0, pending_review: 0, broken: 0 } });
    }
  }, [callMappingApi, filter]);

  useEffect(() => {
    void loadMappings();
  }, [loadMappings]);

  const saveBase = () => {
    const clean = normalizeBase(baseUrl) || DEFAULT_BASE;
    setBaseUrl(clean);
    try {
      localStorage.setItem(MAPPING_BASE_KEY, clean);
    } catch {
      // Depolama kullanılamıyorsa sessizce devam edilir.
    }
    void loadMappings();
  };

  const handleVerifyAll = async () => {
    setMessage(null);
    try {
      const summary = await callMappingApi("/admin/verify", { method: "POST" });
      setMessage({ ok: true, text: `${summary.checked} kayıt kontrol edildi (${summary.healthy} sağlam, ${summary.broken} kırık).` });
      await loadMappings();
    } catch (err) {
      setMessage({ text: err.message || "Doğrulama yapılamadı." });
    }
  };

  const handlePatchStatus = async (item, nextStatus) => {
    setMessage(null);
    try {
      await callMappingApi(`/admin/mappings/${encodeURIComponent(item.id)}`, {
        method: "PATCH",
        body: { status: nextStatus },
      });
      setMessage({ ok: true, text: `Durum güncellendi: ${STATUS_LABELS[nextStatus] || nextStatus}.` });
      await loadMappings();
    } catch (err) {
      setMessage({ text: err.message || "Durum güncellenemedi." });
    }
  };

  const handleDelete = async (item) => {
    setMessage(null);
    try {
      await callMappingApi(`/admin/mappings/${encodeURIComponent(item.id)}`, { method: "DELETE" });
      setMessage({ ok: true, text: "Eşleştirme silindi." });
      await loadMappings();
    } catch (err) {
      setMessage({ text: err.message || "Kayıt silinemedi." });
    }
  };

  const handleMatchSubmit = async (e) => {
    e.preventDefault();
    setMessage(null);
    const tmdbId = Number(form.tmdbId);
    if (!Number.isInteger(tmdbId) || tmdbId <= 0) {
      setMessage({ text: "Geçerli bir TMDB ID gir." });
      return;
    }
    if (!form.embedUrl.trim() || !form.candidateTitle.trim() || !form.mediaTitle.trim()) {
      setMessage({ text: "Film başlığı, aday başlığı ve embed URL alanları zorunludur." });
      return;
    }

    const payload = {
      media: {
        id: tmdbId,
        mediaType: form.mediaType,
        season: form.mediaType === "tv" ? Number(form.season) || 1 : null,
        episode: form.mediaType === "tv" ? Number(form.episode) || 1 : null,
        title: form.mediaTitle.trim(),
        originalTitle: form.mediaTitle.trim(),
        year: Number(form.mediaYear) || undefined,
        runtimeMin: Number(form.runtimeMin) || undefined,
      },
      provider: form.provider.trim() || "custom",
      candidates: [
        {
          externalId: `${form.provider.trim() || "custom"}-${tmdbId}`,
          title: form.candidateTitle.trim(),
          year: Number(form.candidateYear) || undefined,
          durationMin: Number(form.durationMin) || undefined,
          lang: form.lang.trim(),
          quality: form.quality.trim(),
          embedUrl: form.embedUrl.trim(),
        },
      ],
    };

    try {
      const outcome = await callMappingApi("/admin/match", { method: "POST", body: payload });
      const res = outcome.result || {};
      const label = STATUS_LABELS[res.decision] || res.decision;
      setMessage({
        ok: res.decision !== "rejected",
        text: `Skor: ${res.score ?? 0} → ${label}${res.reason ? ` (${res.reason})` : ""}.`,
      });
      if (res.decision !== "rejected") {
        setForm(EMPTY_MATCH);
      }
      await loadMappings();
    } catch (err) {
      setMessage({ text: err.message || "Eşleştirme çalıştırılamadı." });
    }
  };

  return (
    <section className="settings settings-page mapping-panel">
      <h2>Eşleştirme ve İnceleme Panosu</h2>
      <p className="muted api-hint">
        Yerel ara API sunucusuna bağlanıp otomatik eşleştirme skorlarını (`≥85` Onaylı, `65–84` İncelemede, `&lt;65` Red) yönetebilir ve kırık linkleri kontrol edebilirsin.
      </p>

      <div className="mapping-bar">
        <label>Ara API adresi
          <input
            type="text"
            value={baseUrl}
            onChange={(e) => setBaseUrl(e.target.value)}
            placeholder={DEFAULT_BASE}
          />
        </label>
        <label>API anahtarı (isteğe bağlı)
          <input
            type="text"
            value={apiKey}
            onChange={(e) => setApiKey(e.target.value)}
            placeholder="İsteğe bağlı"
          />
        </label>
        <button type="button" className="btn btn-sm" onClick={saveBase}>Bağlan / Yenile</button>
        {status === "connected" && (
          <button type="button" className="btn btn-sm" onClick={handleVerifyAll}>Linkleri doğrula</button>
        )}
      </div>

      {status === "loading" && <p className="muted">Yerel ara API kontrol ediliyor...</p>}
      {status === "offline" && (
        <p className="muted">
          Ara API sunucusuna ulaşılamadı ({normalizeBase(baseUrl)}). Başlatmak için proje klasöründe <code>node media-api/server.mjs</code> çalıştırabilirsin.
        </p>
      )}

      {status === "connected" && (
        <>
          <div className="mapping-stats">
            <span className="scan-badge scan-found">Onaylı: {data.stats.matched}</span>
            <span className="scan-badge scan-unverified">İncelemede: {data.stats.pending_review}</span>
            <span className="scan-badge scan-error">Kırık: {data.stats.broken}</span>
          </div>

          <div className="chips" role="group" aria-label="Durum filtresi">
            {STATUS_TABS.map(([key, label]) => (
              <button key={key} type="button" aria-pressed={filter === key} onClick={() => setFilter(key)}>
                {label}
              </button>
            ))}
          </div>

          {!data.mappings.length ? (
            <p className="muted">Bu görünümde eşleştirme kaydı yok.</p>
          ) : (
            <ul className="mapping-list">
              {data.mappings.map((item) => (
                <li key={item.id} className="mapping-item">
                  <div className="api-item-main">
                    <div className="api-item-head">
                      <strong>TMDB #{item.tmdbId}</strong>
                      <span className="api-badge">{item.mediaType === "tv" ? `S${item.season}E${item.episode}` : "Film"}</span>
                      <span className="api-badge">{item.provider}</span>
                      <span className="api-badge">Skor: {item.score}</span>
                      <span className={`scan-badge scan-${item.status === "matched" ? "found" : item.status === "pending_review" ? "unverified" : "error"}`}>
                        {STATUS_LABELS[item.status] || item.status}
                      </span>
                    </div>
                    <p className="api-url muted">
                      {item.label}{item.lang ? ` · ${item.lang}` : ""}{item.quality ? ` · ${item.quality}` : ""}
                    </p>
                    <p className="api-url muted">{item.embedUrl}</p>
                  </div>
                  <div className="api-item-actions">
                    {item.status !== "matched" && (
                      <button type="button" className="btn btn-sm" onClick={() => handlePatchStatus(item, "matched")}>Onayla</button>
                    )}
                    {item.status !== "broken" && (
                      <button type="button" className="btn btn-sm" onClick={() => handlePatchStatus(item, "broken")}>Kırık işaretle</button>
                    )}
                    <button type="button" className="btn btn-sm danger" onClick={() => handleDelete(item)}>Sil</button>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <form className="api-form mapping-form" onSubmit={handleMatchSubmit}>
            <h3>Aday eşleştirme / skor testi</h3>
            <div className="api-form-grid">
              <label>TMDB ID
                <input type="number" min="1" required placeholder="Örn. 550" value={form.tmdbId} onChange={(e) => setForm({ ...form, tmdbId: e.target.value })} />
              </label>
              <label>Tür
                <select value={form.mediaType} onChange={(e) => setForm({ ...form, mediaType: e.target.value })}>
                  <option value="movie">Film</option>
                  <option value="tv">Dizi</option>
                </select>
              </label>
            </div>
            {form.mediaType === "tv" && (
              <div className="api-form-grid">
                <label>Sezon
                  <input type="number" min="1" value={form.season} onChange={(e) => setForm({ ...form, season: e.target.value })} />
                </label>
                <label>Bölüm
                  <input type="number" min="1" value={form.episode} onChange={(e) => setForm({ ...form, episode: e.target.value })} />
                </label>
              </div>
            )}
            <div className="api-form-grid">
              <label>Yapım başlığı (TMDB)
                <input type="text" required placeholder="Örn. Fight Club" value={form.mediaTitle} onChange={(e) => setForm({ ...form, mediaTitle: e.target.value })} />
              </label>
              <label>Sağlayıcı adı
                <input type="text" placeholder="Örn. custom" value={form.provider} onChange={(e) => setForm({ ...form, provider: e.target.value })} />
              </label>
            </div>
            <div className="api-form-grid">
              <label>Yapım yılı
                <input type="number" placeholder="Örn. 1999" value={form.mediaYear} onChange={(e) => setForm({ ...form, mediaYear: e.target.value })} />
              </label>
              <label>Süre (dk)
                <input type="number" placeholder="Örn. 139" value={form.runtimeMin} onChange={(e) => setForm({ ...form, runtimeMin: e.target.value })} />
              </label>
            </div>
            <div className="api-form-grid">
              <label>Aday başlık
                <input type="text" required placeholder="Örn. Fight Club 1080p Dual" value={form.candidateTitle} onChange={(e) => setForm({ ...form, candidateTitle: e.target.value })} />
              </label>
              <label>Aday yılı / Süre (dk)
                <div className="pair">
                  <input type="number" placeholder="Yıl" value={form.candidateYear} onChange={(e) => setForm({ ...form, candidateYear: e.target.value })} />
                  <input type="number" placeholder="Dk" value={form.durationMin} onChange={(e) => setForm({ ...form, durationMin: e.target.value })} />
                </div>
              </label>
            </div>
            <div className="api-form-grid">
              <label>Dil etiketi (isteğe bağlı)
                <input type="text" placeholder="Örn. Dual / Altyazılı" value={form.lang} onChange={(e) => setForm({ ...form, lang: e.target.value })} />
              </label>
              <label>Kalite (isteğe bağlı)
                <input type="text" placeholder="Örn. 1080p" value={form.quality} onChange={(e) => setForm({ ...form, quality: e.target.value })} />
              </label>
            </div>
            <label>Embed veya Video URL
              <input type="text" inputMode="url" required placeholder="https://ornek-saglayici.com/embed/123" value={form.embedUrl} onChange={(e) => setForm({ ...form, embedUrl: e.target.value })} />
            </label>
            <button type="submit" className="btn btn-primary btn-sm">Skorla ve kaydet</button>
          </form>
        </>
      )}

      {message && <p role="status" className={message.ok ? "ok" : "bad"}>{message.text}</p>}
    </section>
  );
}

export default function Settings() {
  useEffect(() => {
    document.title = "Ayarlar | Movie App";
  }, []);

  return (
    <div className="wrap page narrow">
      <div className="page-head">
        <div>
          <h1>Ayarlar</h1>
          <p className="muted">
            Kitap ve film kaynaklarını buradan yönetirsin. Eklediğin film API&apos;leri tüm film ve diziler için geçerlidir. Bir yapım sayfasına girdiğinde bu kaynaklar otomatik taranır ve içerik hangisinde varsa oynatıcıda getirilir.
          </p>
        </div>
      </div>
      <div className="settings-stack">
        <BookApis />
        <ApiSettings standalone />
        <MappingManager />
      </div>
    </div>
  );
}
