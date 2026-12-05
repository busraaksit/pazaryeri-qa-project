# 🛍️ Pazaryeri – Demo E-Ticaret Sitesi (Frontend + SQLite API)

5 kategori, 25 ürün, sepet, kupon, favoriler, ödeme ve sipariş akışı olan demo e-ticaret sitesi.
**Dış paket / dış servis yoktur**: frontend saf HTML + CSS + JS, backend Node.js'in yerleşik `http` ve `sqlite` modülleriyle yazılmıştır.

## Gereksinim
**Node.js 22.5 veya üstü** (yerleşik `node:sqlite` için). Kontrol: `node -v`

## Çalıştırma

```bash
npm start
```
Site `http://localhost:3000` adresinde açılır. İlk açılışta `data/pazaryeri.db` (SQLite) otomatik oluşur ve ürünlerle doldurulur.

| Adres | Ne |
|---|---|
| `http://localhost:3000` | Site |
| `http://localhost:3000/api/docs` | Tarayıcıda denenebilen API belgesi |
| `http://localhost:3000/api/openapi.json` | OpenAPI 3 tanımı (Postman / Insomnia'ya import edilir) |

VS Code'da: klasörü **File → Open Folder** ile açın, `` Ctrl+` `` ile terminal açıp `npm start` yazın. Ya da **F5** → *Sunucuyla başlat (npm start)*.

**Live Server kullanıyorsanız:** önce terminalde `npm start` ile backend'i çalıştırın; Live Server'dan (5500) açılan site API'yi `localhost:3000`'de kendiliğinden bulur.
Backend çalışmıyorsa site **statik modda** (eski davranış, veriler tarayıcıda) çalışmaya devam eder. Sayfa altındaki satır hangi modda olduğunuzu gösterir.

| Komut | Ne yapar |
|---|---|
| `npm start` | Siteyi ve API'yi başlatır |
| `npm run dev` | Dosya değişince otomatik yeniden başlatır |
| `npm test` | 32 API testini çalıştırır (ek paket gerekmez) |
| `npm run db:reset` | Veritabanını siler; sonraki başlatmada sıfırdan kurulur |

Ortam değişkenleri: `PORT` (3000), `HOST` (127.0.0.1), `DB_PATH`, `JWT_SECRET`, `ADMIN_PASSWORD`, `NO_OPEN=1` (tarayıcıyı otomatik açma).

## Demo hesaplar
| Rol | E-posta | Şifre |
|---|---|---|
| Yönetici | `admin@pazaryeri.test` | `Admin123!` |
| Müşteri | `musteri@pazaryeri.test` | `Musteri123!` |

## API özeti
Hata biçimi: `{ "error": { "code", "message", "details" } }` · Kimlik: `Authorization: Bearer <jeton>`

| Yöntem | Yol | Yetki | Açıklama |
|---|---|---|---|
| GET | `/api/health` | – | Durum |
| GET | `/api/categories` | – | Kategoriler + ürün sayısı |
| GET | `/api/products` | – | `category`, `q`, `minPrice`, `maxPrice`, `sort`, `page`, `limit` |
| GET | `/api/products/:id` | – | Tek ürün |
| POST / PATCH / DELETE | `/api/products[/:id]` | yönetici | Ürün ekle / güncelle / sil |
| POST | `/api/auth/register` | – | Kayıt (201 + jeton) |
| POST | `/api/auth/login` | – | Giriş (5 başarısız denemeden sonra 429) |
| GET | `/api/me` | giriş | Oturumdaki kullanıcı |
| POST | `/api/coupons/validate` | – | Kupon kontrolü |
| POST | `/api/orders` | opsiyonel | Sipariş (misafir de verebilir) |
| GET | `/api/orders`, `/api/orders/:no` | giriş | Kendi siparişleri (yönetici hepsini görür) |
| POST | `/api/orders/:no/cancel` | giriş | İptal (yalnızca `paid`), stok geri eklenir |
| PATCH | `/api/orders/:no/status` | yönetici | `paid→shipped→delivered`, `paid→cancelled` |
| GET / PUT / DELETE | `/api/favorites[/:productId]` | giriş | Favoriler |

Durum kodları: `200/201/204` başarılı · `400` bozuk JSON · `401` giriş yok/jeton geçersiz · `403` yetki yok · `404` yok · `405` yanlış yöntem · `409` stok yetersiz / geçersiz durum geçişi / e-posta kayıtlı · `413` gövde 1 MB'tan büyük · `415` Content-Type JSON değil · `422` doğrulama hatası · `429` çok fazla giriş denemesi.

Örnek (terminal):
```bash
curl "http://localhost:3000/api/products?category=moda&sort=price-asc&limit=3"

curl -X POST http://localhost:3000/api/auth/login -H "Content-Type: application/json" \
     -d '{"email":"musteri@pazaryeri.test","password":"Musteri123!"}'
```

## Veritabanı (SQL pratiği için)
Dosya: `data/pazaryeri.db`. VS Code'da **SQLite Viewer** veya **SQLite** eklentisiyle açıp sorgu yazabilirsiniz.
Tablolar: `categories`, `products`, `users`, `coupons`, `orders`, `order_items`, `favorites` (şema: `backend/db.js`).
Tutarlar **kuruş (tam sayı)** olarak saklanır: `price_cents = 129990` → 1.299,90 ₺.

```sql
-- Kategori başına ürün sayısı ve ortalama fiyat
SELECT c.name, COUNT(*) AS adet, ROUND(AVG(p.price_cents) / 100.0, 2) AS ort_fiyat
FROM products p JOIN categories c ON c.id = p.category_id GROUP BY c.id;

-- En çok satan ürünler
SELECT product_name, SUM(qty) AS satilan, SUM(qty * unit_price_cents) / 100.0 AS ciro
FROM order_items GROUP BY product_name ORDER BY satilan DESC;

-- Stoğu azalan ürünler
SELECT id, name, stock FROM products WHERE stock <= 10 ORDER BY stock;
```

## Yazılım test pratiği için fikirler
- **Fonksiyonel / UI:** sepet, kupon, ödeme doğrulamaları (sınır değerler: 499,90 ₺ ↔ 500 ₺ kargo eşiği, 299,99 ₺ ↔ 300 ₺ `HOSGELDIN`).
- **API:** Postman koleksiyonu için `openapi.json`'ı import edin; hazır testler `tests/api.test.js` içinde (örnek olarak inceleyin).
- **Negatif / güvenlik:** SQL injection (`q=' OR 1=1 --`), yetkisiz erişim (başkasının siparişi → 404), sahte/süresi dolmuş jeton, brute-force kilidi (429), aşırı büyük gövde (413).
- **Eşzamanlılık:** aynı anda gelen siparişlerde stok eksiye düşmez (testi mevcut).
- **E2E:** `data-testid` nitelikleri Selenium / Playwright / Cypress için hazırdır: `search-input`, `product-card`, `add-to-cart-<id>`, `cart-button`, `coupon-input`, `go-checkout`, `input-*`, `place-order`, `order-number`, `api-status`, `total` …
- **Test verileri:** kart `4242 4242 4242 4242`, SKT gelecekte bir tarih (`12/40`), CVV `123`, telefon `05321234567`; kupon `INDIRIM10` (%10), `HOSGELDIN` (50 ₺, min. 300 ₺); geçersiz kart `1234 5678 9012 3456`.

## Canlıya alma
- **GitHub Pages / Netlify / Vercel (statik):** yalnızca frontend yayınlanır; site **statik modda** çalışır (API yok). Ek ayar gerekmez.
- **API ile birlikte yayınlamak** için Node.js çalıştıran bir servis gerekir (Render, Railway, Fly.io…). Başlatma komutu `npm start`; ortam değişkenleri: `HOST=0.0.0.0`, `JWT_SECRET=<uzun rastgele metin>`, `ADMIN_PASSWORD=<güçlü şifre>`. Veritabanı dosya tabanlı olduğu için kalıcı disk (volume) bağlamanız gerekir.
  Frontend'i ayrı barındırıyorsanız `index.html` içine `<meta name="api-base" content="https://api-adresiniz">` ekleyin.

> ⚠️ Bu bir **demo**dur: ödeme gerçek değildir. Kart bilgileri API'ye gönderilip doğrulanır ama **saklanmaz** (yalnızca son 4 hane yazılır). Statik modda hiçbir şey sunucuya gitmez. Canlıya alırsanız demo hesap şifrelerini mutlaka değiştirin (`ADMIN_PASSWORD`).

## Dosya yapısı
```
index.html, style.css, app.js     → site (arayüz ve iş mantığı)
products.js                       → 25 ürün + 5 kategori (başlangıç verisi, statik mod verisi)
api.js                            → backend'i bulan ve çağıran istemci
server.js                         → giriş noktası (npm start)
backend/db.js                     → SQLite şeması ve başlangıç verisi
backend/routes.js                 → API uç noktaları
backend/app.js                    → HTTP sunucusu, yönlendirme, CORS, hata yönetimi
backend/auth.js, validate.js      → şifre/JWT, girdi doğrulama
backend/openapi.js, docs.html     → API belgeleri
tests/api.test.js                 → API testleri (npm test)
data/                             → veritabanı ve gizli anahtar (git'e girmez)
```
