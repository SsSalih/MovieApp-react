import { useEffect, useState } from "react";
import { Link, Navigate, NavLink, Outlet, ScrollRestoration, useLocation, useNavigate } from "react-router";
import { useLibrary } from "../context/LibraryContext";
import { UpdateBanner } from "./AppUpdate";
import { Empty, Loading } from "./Ui";

const LINKS = [
  { to: "/movies", icon: "film", label: "Filmler" },
  { to: "/tvseries", icon: "tv", label: "Diziler" },
  { to: "/recommend", icon: "stars", label: "Öneriler" },
  { to: "/library", icon: "collection-play", label: "Kütüphanem" },
  { to: "/books", icon: "book", label: "Kitaplar" },
  { to: "/settings", icon: "gear", label: "Ayarlar" },
];

function SearchBox() {
  const [query, setQuery] = useState("");
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const inBooks = pathname.startsWith("/books");
  const label = inBooks ? "Kitap ara" : "Film veya dizi ara";
  const submit = (e) => {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    setQuery("");
    if (inBooks) return navigate(`/books/add?query=${encodeURIComponent(q)}`);
    const base = pathname.startsWith("/tvseries") ? "/tvseries" : "/movies";
    navigate(`${base}/search?query=${encodeURIComponent(q)}`);
  };
  return (
    <form className="search" role="search" onSubmit={submit}>
      <i className="bi bi-search" aria-hidden="true" />
      <input type="search" aria-label={label} placeholder={label} value={query} onChange={(e) => setQuery(e.target.value)} />
    </form>
  );
}

export function Avatar({ user, large }) {
  return <span className={`avatar ${large ? "avatar-lg" : ""}`} aria-hidden="true">{(user.name || user.userName).slice(0, 1).toLocaleUpperCase("tr")}</span>;
}

export default function Layout() {
  const { user, status, notice } = useLibrary();
  const { pathname } = useLocation();
  useEffect(() => { document.title = "Movie App"; }, [pathname]);
  return (
    <>
      <header className="topbar">
        <div className="wrap topbar-in">
          <Link to="/" className="logo"><i className="bi bi-play-fill" aria-hidden="true" /><span>Movie App</span></Link>
          <nav className="mainnav" aria-label="Ana menü">
            {LINKS.map((l) => (
              <NavLink key={l.to} to={l.to}><i className={`bi bi-${l.icon}`} aria-hidden="true" /><span>{l.label}</span></NavLink>
            ))}
          </nav>
          <SearchBox />
          {user ? (
            <NavLink to="/profile" className="userlink" aria-label="Profilim"><Avatar user={user} /></NavLink>
          ) : status === "guest" ? (
            <Link to="/login" className="btn btn-primary btn-sm">Giriş yap</Link>
          ) : null}
        </div>
      </header>
      <UpdateBanner />
      <main><Outlet /></main>
      <footer className="wrap foot">Film ve dizi bilgileri TMDB'den gelir.</footer>
      <div className="notice-area" role="status">{notice && <div className="notice">{notice}</div>}</div>
      <ScrollRestoration />
    </>
  );
}

export function RequireUser() {
  const { status, reload } = useLibrary();
  const location = useLocation();
  if (status === "loading") return <Loading />;
  if (status === "guest") return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  if (status === "error")
    return (
      <Empty title="Kütüphanene ulaşılamadı" text="API çalışmıyor olabilir. Başlattıktan sonra yeniden dene.">
        <button className="btn btn-primary" onClick={reload}>Yeniden dene</button>
      </Empty>
    );
  return <Outlet />;
}
