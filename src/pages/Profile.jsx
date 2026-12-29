import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { AppVersion } from "../components/AppUpdate";
import { Avatar } from "../components/Layout";
import { entryToMedia, Strip } from "../components/Media";
import { useLibrary } from "../context/LibraryContext";
import { api } from "../lib/api";
import { getGenres } from "../lib/tmdb";
import { useAsync } from "../lib/useAsync";

function Bars({ rows }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="bars">{rows.map((r) => (
      <li key={r.id}><span>{r.label}</span><div><i style={{ width: `${(r.value / max) * 100}%` }} /></div><b>{r.value}</b></li>
    ))}</ul>
  );
}

function Settings() {
  const { user, setUser } = useLibrary();
  const [name, setName] = useState(user.name || "");
  const [pass, setPass] = useState({ currentPassword: "", newPassword: "" });
  const [message, setMessage] = useState(null);
  const run = (fn, ok) => async (e) => {
    e.preventDefault();
    try { await fn(); setMessage({ ok: true, text: ok }); }
    catch (err) { setMessage({ text: err.message }); }
  };
  return (
    <details className="settings">
      <summary>Hesap ayarları</summary>
      <div className="settings-in">
        <form onSubmit={run(async () => setUser(await api("/account", { method: "PUT", body: { name } })), "Adın kaydedildi.")}>
          <label>Görünen ad<input value={name} maxLength="60" autoComplete="name" placeholder={user.userName} onChange={(e) => setName(e.target.value)} /></label>
          <button className="btn">Adı kaydet</button>
        </form>
        <form onSubmit={run(async () => { await api("/account/password", { method: "POST", body: pass }); setPass({ currentPassword: "", newPassword: "" }); }, "Şifren değişti.")}>
          <label>Mevcut şifre<input type="password" required autoComplete="current-password" value={pass.currentPassword} onChange={(e) => setPass({ ...pass, currentPassword: e.target.value })} /></label>
          <label>Yeni şifre<input type="password" required minLength="6" autoComplete="new-password" value={pass.newPassword} onChange={(e) => setPass({ ...pass, newPassword: e.target.value })} /></label>
          <button className="btn">Şifreyi değiştir</button>
        </form>
      </div>
      {message && <p role="status" className={message.ok ? "ok" : "bad"}>{message.text}</p>}
    </details>
  );
}

export default function Profile() {
  const { user, list, logout } = useLibrary();
  const navigate = useNavigate();
  const names = useAsync(async () => {
    const all = await Promise.all([getGenres("movie"), getGenres("tv")]);
    return Object.fromEntries(all.flat().map((g) => [g.id, g.name]));
  }, []);

  const watched = list.filter((e) => e.watched);
  const rated = list.filter((e) => e.score);
  const average = rated.length ? rated.reduce((s, e) => s + e.score, 0) / rated.length / 2 : null;
  const genreCount = {};
  watched.forEach((e) => e.genreIds.forEach((g) => { genreCount[g] = (genreCount[g] || 0) + 1; }));
  const topGenres = Object.entries(genreCount).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([g, value]) => ({ id: g, label: names.data?.[g] || "Diğer", value }));
  const histogram = [5, 4, 3, 2, 1].map((s) => ({ id: s, label: `${(s - 0.5).toLocaleString("tr")}–${s} yıldız`, value: rated.filter((e) => Math.ceil(e.score / 2) === s).length }));
  const best = [...rated].sort((a, b) => b.score - a.score || Number(b.liked) - Number(a.liked)).slice(0, 10);
  const recent = [...watched].sort((a, b) => (b.watchedAt || b.updatedAt).localeCompare(a.watchedAt || a.updatedAt)).slice(0, 10);

  const stats = [
    ["Film", watched.filter((e) => e.mediaType === "movie").length, "/library?tab=watched"],
    ["Dizi", watched.filter((e) => e.mediaType === "tv").length, "/library?tab=watched"],
    ["Beğeni", list.filter((e) => e.liked).length, "/library?tab=liked"],
    ["Listemde", list.filter((e) => e.watchlisted).length, "/library?tab=watchlist"],
    ["Ortalama puan", average ? average.toLocaleString("tr", { maximumFractionDigits: 1 }) : "–", "/library?tab=rated"],
  ];

  return (
    <>
      <div className="wrap page">
        <div className="profile-head">
          <Avatar user={user} large />
          <div>
            <h1>{user.name || user.userName}</h1>
            <p className="muted">@{user.userName}, {new Date(user.createdAt).toLocaleDateString("tr", { month: "long", year: "numeric" })} tarihinden beri üye</p>
          </div>
          <button className="btn" onClick={() => { logout(); navigate("/"); }}>Çıkış yap</button>
        </div>
        <div className="stats">{stats.map(([label, value, to]) => <Link key={label} to={to}><b>{value}</b><span>{label}</span></Link>)}</div>
        {watched.length > 0 && (
          <div className="two">
            <section><h2>En çok izlediğin türler</h2>{names.data && <Bars rows={topGenres} />}</section>
            <section><h2>Puan dağılımın</h2><Bars rows={histogram} /></section>
          </div>
        )}
      </div>
      <Strip title="En yüksek puan verdiklerin" items={best.map(entryToMedia)} to="/library?tab=rated" />
      <Strip title="Son izlediklerin" items={recent.map(entryToMedia)} to="/library?tab=watched" />
      <div className="wrap"><Settings /><AppVersion /></div>
    </>
  );
}
