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

## Gömülü oynatıcıda kalınan yer

Tarayıcı, iframe içindeki videonun dakikasını okumaya izin vermez. Gömülen sayfa `postMessage` ile bildirirse "İzlemeye devam et" kaldığı saniyeden açılır:

- Sayfadan uygulamaya: `{ source: "movieapp-player", event, time, duration }`. `event`: `ready`, `time`, `pause` veya `ended`; süreler saniyedir.
- Uygulamadan sayfaya, `ready` gelince: `{ source: "movieapp", event: "seek", time }`.

Mesajlar yalnızca o iframe'den ve kaynağın URL'siyle aynı adresten kabul edilir; sayfa başka adrese yönleniyorsa son adres yazılmalıdır. Bildirmeyen oynatıcılarda, oynatıcıya tıklanınca yalnızca son açılan film veya bölüm hatırlanır.

## Android uygulaması

`android/` klasöründeki uygulama siteyi sunucudan açar. APK, Actions sekmesindeki **APK** iş akışı elle çalıştırılarak derlenir. Uygulama kapalıyken saatte bir `/app/latest.json` dosyasına bakar; yeni APK varsa bildirim gösterir, bildirime basılınca indirip kurar. Gereken secret'lar: `SERVER_URL`, `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`.
