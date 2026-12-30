# media-api (Yerel Eşleştirme ve Proxy API)

Bu servis, TMDB kimliklerini kendi sağladığınız üçüncü parti embed veya video adresleriyle eşleştirmek, benzerlik skoru üretmek, arka planda link sağlığını doğrulamak ve Movie App oynatıcısına `/check`, `/embed`, `/streams` uç noktaları üzerinden güvenli şekilde sunmak için hazırlanmış sıfır bağımlılıklı bir Node.js sunucusudur.

## Başlatma ve Test

```bash
node media-api/server.mjs
node media-api/test.mjs
```

Varsayılan adres: `http://127.0.0.1:5180`

## Ortam Değişkenleri

| Değişken | Varsayılan | Açıklama |
| --- | --- | --- |
| `PORT` | `5180` | Dinleme portu |
| `API_KEY` | *(boş)* | Doluysa `Authorization: Bearer <key>` veya `?apiKey=<key>` istenir |
| `CORS_ORIGIN` | `*` | `Access-Control-Allow-Origin` başlığı |
| `VERIFY_INTERVAL_MS` | `900000` (15 dk) | Periyodik link kontrol aralığı (`0` ile kapanır) |
| `VERIFY_TTL_MS` | `3600000` (1 sa) | Kayıtların yeniden kontrol edilme süresi |
| `MAPPINGS_FILE` | `data/mappings.json` | JSON veri dosyası yolu |

## Veri Modeli (`MediaMapping`)

```json
{
  "id": "uuid",
  "tmdbId": 550,
  "imdbId": "tt0137523",
  "mediaType": "movie",
  "season": null,
  "episode": null,
  "provider": "custom-a",
  "externalId": "abc123",
  "embedUrl": "https://ornek-saglayici.com/embed/abc123",
  "label": "Kaynak A",
  "lang": "Dual",
  "quality": "1080p",
  "type": "embed",
  "subtitles": [],
  "score": 100,
  "status": "matched",
  "lastVerified": null,
  "createdAt": "2026-12-30T14:00:00.000Z"
}
```

Durumlar: `matched` (`>= 85`), `pending_review` (`65–84`), `broken`.

## Eşleştirme Kuralları (`matcher.mjs`)

- Metin normalizasyonu Türkçe karakterleri (`ç, ğ, ı, ö, ş, ü`) sadeleştirir ve `dual`, `1080p`, `720p`, `bluray`, `tr`, `dublaj`, `altyazi`, `hd` gibi etiketleri temizler.
- **Sert yıl filtresi:** Yayın yılı farkı `±1`'den fazlaysa aday doğrudan elenir (`rejected`).
- **Başlık:** Tam eşleşme `+60`, kapsama `+40`, token Jaccard `>= 0.75` ise `+35`.
- **Yıl:** Aynı yıl `+25`, `±1` yıl `+10`.
- **Süre:** `%10` ve altı fark `+15`, `%15` üstü `-10`, `%25` üstü `-20`.
- **Karar:** `>= 85` → `matched`, `65–84` → `pending_review`, `< 65` → `rejected`.

## Uç Noktalar

- `GET /health` — Durum ve özet istatistikler.
- `GET /check/:tmdb` / `/check/movie/:tmdb` / `/check/tv/:tmdb/:season/:episode` — Yalnızca `status === "matched"` kayıtlar için `200 { available: true, count, streams }` döner; `pending_review` ve `broken` kayıtlarda `404` döner. `?verify=1` ile anlık link doğrulaması yapar.
- `GET /embed/:tmdb` / `/embed/movie/:tmdb` / `/embed/tv/:tmdb/:season/:episode` — Varsayılan olarak `no-referrer` sarmalayıcı HTML döndürür. `?mode=redirect` ile `302` yönlendirmesi yapar. `?provider=<ad>` veya `?index=0` ile yayın seçilebilir.
- `GET /streams/:tmdb` / `/streams/movie/:tmdb` / `/streams/tv/:tmdb/:season/:episode` — Çoklu yayın listesi JSON döndürür (`?direct=1` ham URL döndürür).
- `GET /admin/mappings` — Kayıtları listeler (`?status=`, `?tmdbId=` destekler).
- `POST /admin/match` — `{ media, provider, candidates, async? }` gövdesiyle skorlayıp kaydeder (`async: true` ise arka plan kuyruğuna atar).
- `PUT /admin/mappings` — Elle kayıt ekler/günceller.
- `PATCH /admin/mappings/:id` — Durum (`matched` / `pending_review` / `broken`) veya alan günceller.
- `DELETE /admin/mappings/:id` — Kaydı siler.
- `POST /admin/verify` — Tüm kayıtların erişilebilirliğini şimdi kontrol eder.
