import { useEffect, useState } from "react";

// Yeni APK "MovieApp/<sürüm kodu>" bilgisini tarayıcı kimliğine ekler. İlk APK'da bu yoktu.
const own = navigator.userAgent.match(/ MovieApp\/(\d+)/);
const inApp = Boolean(own) || /; wv\)/.test(navigator.userAgent);
const installed = own ? Number(own[1]) : 1;

// İlk APK kendi kendini güncelleyemez. Adresteki "indir@" sayesinde bağlantıyı
// dış bağlantı sayıp telefonun tarayıcısında açar, APK oradan iner.
const link = own ? "movieapp://guncelle" : `${location.protocol}//indir@${location.host}/app/MovieApp.apk`;

function useUpdate() {
  const [latest, setLatest] = useState(null);
  useEffect(() => {
    if (!inApp) return;
    const check = () => {
      if (document.visibilityState !== "visible") return;
      fetch("/app/latest.json", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((v) => v && setLatest(v))
        .catch(() => {}); // sunucuya ulaşılamadıysa uygulama açılınca yeniden bakılır
    };
    check();
    document.addEventListener("visibilitychange", check);
    return () => document.removeEventListener("visibilitychange", check);
  }, []);
  return latest && { ...latest, newer: latest.code > installed };
}

const HOW = own
  ? "Kurulunca uygulama kapanır, yeniden açman yeterli."
  : "APK tarayıcıda iner. İnince üstüne dokunup Güncelle'yi seç.";

export function UpdateBanner() {
  const update = useUpdate();
  const [later, setLater] = useState(() => localStorage.getItem("guncelleme-sonra"));
  if (!update?.newer) return null;
  const today = `${update.code}:${new Date().toLocaleDateString("sv")}`;
  if (later === today) return null;
  return (
    <section className="wrap update" aria-label="Uygulama güncellemesi">
      <div>
        <strong>{`Yeni sürüm hazır: ${update.name}`}</strong>
        <p>{update.notes} {HOW}</p>
      </div>
      <div className="row-actions">
        <a className="btn btn-primary" href={link}>Güncelle</a>
        <button className="btn" onClick={() => { localStorage.setItem("guncelleme-sonra", today); setLater(today); }}>Sonra</button>
      </div>
    </section>
  );
}

// Profilde her zaman durur; "Sonra" denmişse güncelleme buradan yapılır.
export function AppVersion() {
  const update = useUpdate();
  if (!update) return null;
  return (
    <p className="appversion muted">
      {update.newer ? <>Uygulamanın {update.name} sürümü hazır. <a className="btn btn-sm" href={link}>Güncelle</a></> : `Uygulama güncel, sürüm ${update.name}.`}
    </p>
  );
}
