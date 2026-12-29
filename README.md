# Movie App

Kişisel film ve dizi günlüğü: izlediklerini kaydet, puanla, beğen, listene ekle. Zevkine göre öneri al, önerileri türe göre süz.

React ve Vite ile yazılmıştır. Film bilgileri TMDB'den, kullanıcı kayıtları ayrı çalışan .NET API'sinden gelir.

## Geliştirme

```bash
npm install
npm run dev
```

`/api` istekleri `http://localhost:5176` adresindeki API'ye yönlendirilir (`vite.config.js`).

Öneri algoritması `src/lib/recommend.js` dosyasında, nasıl çalıştığı dosyanın başında yazar.

## Android uygulaması

`android/` klasöründeki uygulama siteyi sunucudan açar. APK, Actions sekmesindeki **APK** iş akışı elle çalıştırılarak derlenir. Gereken secret'lar: `SERVER_URL`, `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`.
