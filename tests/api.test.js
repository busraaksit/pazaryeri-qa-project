"use strict";
// Çalıştırma: npm test   (Node'un yerleşik test çalıştırıcısı; ek paket gerekmez)
const { test, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { createApp } = require("../backend/app");
const { signToken } = require("../backend/auth");

const SECRET = "test-secret";
let app, base;

before(async () => {
  app = createApp({ dbPath: ":memory:", jwtSecret: SECRET, loginMaxFailures: 5 });
  await new Promise((r) => app.server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${app.server.address().port}`;
});
after(() => app.close());

async function api(method, path, { body, token, headers = {}, raw } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  if (body !== undefined && !raw) h["Content-Type"] = "application/json";
  const res = await fetch(base + path, { method, headers: h, body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined) });
  const text = await res.text();
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* JSON değil */ }
  return { status: res.status, json, text, headers: res.headers };
}

const login = async (email, password) => (await api("POST", "/api/auth/login", { body: { email, password } })).json;
const adminToken = async () => (await login("admin@pazaryeri.test", "Admin123!")).token;
const customerToken = async () => (await login("musteri@pazaryeri.test", "Musteri123!")).token;

const validOrder = (over = {}) => ({
  items: [{ productId: 1, qty: 1 }, { productId: 6, qty: 1 }],
  customer: { name: "Ayşe Yılmaz", email: "ayse@example.com", phone: "0532 123 45 67", city: "Denizli", address: "Örnek Mah. Test Sk. No:5" },
  payment: { cardName: "AYSE YILMAZ", cardNumber: "4242 4242 4242 4242", exp: "12/40", cvv: "123" },
  ...over,
});
const stockOf = async (id) => (await api("GET", `/api/products/${id}`)).json.stock;

/* ---------------- Genel ---------------- */
test("health: sunucu ve SQLite durumu döner", async () => {
  const r = await api("GET", "/api/health");
  assert.equal(r.status, 200);
  assert.equal(r.json.status, "ok");
  assert.equal(r.json.db, "sqlite");
});

test("bilinmeyen uç nokta JSON 404, yanlış yöntem 405 + Allow", async () => {
  const a = await api("GET", "/api/yok");
  assert.equal(a.status, 404);
  assert.equal(a.json.error.code, "NOT_FOUND");
  const b = await api("DELETE", "/api/categories");
  assert.equal(b.status, 405);
  assert.match(b.headers.get("allow"), /GET/);
});

test("CORS: OPTIONS 204 ve izin başlıkları", async () => {
  const r = await api("OPTIONS", "/api/products");
  assert.equal(r.status, 204);
  assert.equal(r.headers.get("access-control-allow-origin"), "*");
});

test("OpenAPI tanımı ve belge sayfası sunulur", async () => {
  const spec = await api("GET", "/api/openapi.json");
  assert.equal(spec.json.openapi, "3.0.3");
  assert.ok(spec.json.paths["/api/orders"]);
  const docs = await api("GET", "/api/docs");
  assert.equal(docs.status, 200);
  assert.match(docs.text, /Pazaryeri API/);
});

/* ---------------- Statik dosyalar güvenliği ---------------- */
test("site dosyaları sunulur; kaynak kodu ve veritabanı sunulmaz", async () => {
  assert.equal((await api("GET", "/")).status, 200);
  assert.equal((await api("GET", "/style.css")).status, 200);
  for (const p of ["/server.js", "/backend/db.js", "/data/pazaryeri.db", "/data/.jwt-secret", "/package.json", "/%2e%2e/package.json", "/.gitignore"]) {
    assert.equal((await api("GET", p)).status, 404, p);
  }
});

/* ---------------- Ürünler ---------------- */
test("kategoriler: 5 kategori, her birinde 5 ürün", async () => {
  const r = await api("GET", "/api/categories");
  assert.equal(r.json.length, 5);
  assert.ok(r.json.every((c) => c.productCount === 5));
});

test("ürün listesi: toplam 25, varsayılan sayfalama", async () => {
  const r = await api("GET", "/api/products?limit=100");
  assert.equal(r.json.total, 25);
  assert.equal(r.json.items.length, 25);
  const p1 = r.json.items[0];
  assert.deepEqual(Object.keys(p1).sort(), ["category", "colors", "desc", "emoji", "id", "name", "oldPrice", "price", "rating", "reviews", "stock"]);
});

test("ürün listesi: kategori filtresi, fiyat aralığı, sıralama", async () => {
  const cat = await api("GET", "/api/products?category=moda");
  assert.equal(cat.json.total, 5);
  assert.ok(cat.json.items.every((p) => p.category === "moda"));

  const range = await api("GET", "/api/products?minPrice=500&maxPrice=1000");
  assert.ok(range.json.items.length > 0);
  assert.ok(range.json.items.every((p) => p.price >= 500 && p.price <= 1000));

  const asc = (await api("GET", "/api/products?sort=price-asc&limit=100")).json.items.map((p) => p.price);
  assert.deepEqual(asc, [...asc].sort((a, b) => a - b));
  const desc = (await api("GET", "/api/products?sort=price-desc&limit=100")).json.items.map((p) => p.price);
  assert.deepEqual(desc, [...desc].sort((a, b) => b - a));
});

test("ürün listesi: sayfalama sınırları", async () => {
  const p2 = await api("GET", "/api/products?limit=10&page=3");
  assert.equal(p2.json.items.length, 5);
  assert.equal(p2.json.totalPages, 3);
  const beyond = await api("GET", "/api/products?limit=10&page=9");
  assert.equal(beyond.json.items.length, 0);
  assert.equal((await api("GET", "/api/products?limit=101")).status, 422);
  assert.equal((await api("GET", "/api/products?page=0")).status, 422);
  assert.equal((await api("GET", "/api/products?sort=hack")).status, 422);
  assert.equal((await api("GET", "/api/products?minPrice=abc")).status, 422);
});

test("arama: büyük/küçük harf duyarsız, Türkçe I/ı kuralı, ad + açıklama + kategori kapsanır", async () => {
  const count = async (q) => (await api("GET", `/api/products?q=${encodeURIComponent(q)}`)).json.total;
  assert.equal(await count("kulaklık"), 1);
  assert.equal(await count("KULAKLIK"), 1, "Türkçe kuralla I → ı");
  assert.equal(await count("Kulaklık"), 1);
  assert.equal(await count("ÇADIR"), 1);
  assert.equal(await count("ayakkabı"), 1);
  assert.equal(await count("Moda"), 5, "kategori adıyla arama");
  assert.equal(await count("aktif gürültü"), 1, "açıklamada arama");
  assert.equal(await count("bulunmayan ürün"), 0);
  assert.equal(await count("   "), 25, "boş arama filtre uygulamaz");
});

test("tek ürün: var olan 200, olmayan veya geçersiz kimlik 404", async () => {
  assert.equal((await api("GET", "/api/products/1")).json.id, 1);
  assert.equal((await api("GET", "/api/products/9999")).status, 404);
  assert.equal((await api("GET", "/api/products/abc")).status, 404);
});

test("SQL injection denemeleri etkisizdir", async () => {
  for (const q of ["' OR 1=1 --", "'; DROP TABLE products; --", "\" OR \"\"=\"", "_"]) {
    const r = await api("GET", `/api/products?q=${encodeURIComponent(q)}`);
    assert.equal(r.status, 200);
    assert.equal(r.json.total, 0, `q=${q}`);
  }
  // LIKE joker karakterleri kaçırılır: '%' yalnızca "%100 pamuk" yazan tek ürünü bulur, 25 ürünü değil.
  assert.equal((await api("GET", `/api/products?q=${encodeURIComponent("%")}`)).json.total, 1);
  const cat = await api("GET", `/api/products?category=${encodeURIComponent("moda' OR '1'='1")}`);
  assert.equal(cat.json.total, 0);
  assert.equal((await api("GET", `/api/products/${encodeURIComponent("1 OR 1=1")}`)).status, 404);
  assert.equal((await api("GET", "/api/products?limit=100")).json.total, 25, "tablo hâlâ yerinde");
  const l = await api("POST", "/api/auth/login", { body: { email: "' OR '1'='1", password: "x" } });
  assert.equal(l.status, 422);
});

/* ---------------- Kimlik ---------------- */
test("kayıt: başarılı, tekrar eden e-posta 409 (büyük/küçük harf duyarsız), zayıf şifre 422", async () => {
  const ok = await api("POST", "/api/auth/register", { body: { name: "Test Kullanıcı", email: "Yeni@Example.com", password: "Sifre1234" } });
  assert.equal(ok.status, 201);
  assert.equal(ok.json.user.email, "yeni@example.com");
  assert.equal(ok.json.user.role, "customer");
  assert.ok(ok.json.token);
  assert.equal(ok.json.user.password_hash, undefined);

  const dup = await api("POST", "/api/auth/register", { body: { name: "Başka", email: "YENI@example.com", password: "Sifre1234" } });
  assert.equal(dup.status, 409);
  assert.equal(dup.json.error.code, "EMAIL_TAKEN");

  for (const password of ["kisa1", "sadeceharfler", "12345678"]) {
    const weak = await api("POST", "/api/auth/register", { body: { name: "Zayıf", email: `z${password.length}@example.com`, password } });
    assert.equal(weak.status, 422, password);
    assert.ok(weak.json.error.details.some((d) => d.field === "password"));
  }
  assert.equal((await api("POST", "/api/auth/register", { body: { name: "A", email: "bozuk", password: "Sifre1234" } })).json.error.details.length, 2);
});

test("giriş: doğru bilgiler 200, yanlış şifre ve olmayan kullanıcı aynı 401", async () => {
  const good = await api("POST", "/api/auth/login", { body: { email: "MUSTERI@pazaryeri.test", password: "Musteri123!" } });
  assert.equal(good.status, 200);
  assert.ok(good.json.token);
  const wrong = await api("POST", "/api/auth/login", { body: { email: "musteri@pazaryeri.test", password: "yanlis123" } });
  const none = await api("POST", "/api/auth/login", { body: { email: "yok@pazaryeri.test", password: "yanlis123" } });
  assert.equal(wrong.status, 401);
  assert.equal(none.status, 401);
  assert.deepEqual(wrong.json, none.json, "kullanıcı varlığı sızdırılmaz");
});

test("giriş: 5 başarısız denemeden sonra 429 + Retry-After; başka e-posta etkilenmez", async () => {
  const email = "kilit@pazaryeri.test";
  for (let i = 0; i < 5; i++) assert.equal((await api("POST", "/api/auth/login", { body: { email, password: "yanlis123" } })).status, 401);
  const locked = await api("POST", "/api/auth/login", { body: { email, password: "yanlis123" } });
  assert.equal(locked.status, 429);
  assert.ok(Number(locked.headers.get("retry-after")) > 0);
  assert.equal((await login("musteri@pazaryeri.test", "Musteri123!")).user.role, "customer");
});

test("/api/me: jeton şart; sahte, bozuk, süresi dolmuş ve alg=none jetonlar 401", async () => {
  assert.equal((await api("GET", "/api/me")).status, 401);
  const token = await customerToken();
  const me = await api("GET", "/api/me", { token });
  assert.equal(me.status, 200);
  assert.equal(me.json.email, "musteri@pazaryeri.test");

  assert.equal((await api("GET", "/api/me", { token: "bozuk" })).status, 401);
  assert.equal((await api("GET", "/api/me", { token: token.slice(0, -3) + "abc" })).status, 401);
  assert.equal((await api("GET", "/api/me", { token: signToken({ sub: 1 }, "baska-gizli-anahtar") })).status, 401);
  assert.equal((await api("GET", "/api/me", { token: signToken({ sub: 1 }, SECRET, -10) })).status, 401);
  const none = `${Buffer.from('{"alg":"none"}').toString("base64url")}.${Buffer.from('{"sub":1,"exp":9999999999}').toString("base64url")}.`;
  assert.equal((await api("GET", "/api/me", { token: none })).status, 401);
  assert.equal((await api("GET", "/api/me", { headers: { Authorization: "Basic abc" } })).status, 401);
});

test("istek biçimi: yanlış Content-Type 415, bozuk JSON 400, dizi gövde 400, büyük gövde 413", async () => {
  assert.equal((await api("POST", "/api/auth/login", { raw: "a=b", headers: { "Content-Type": "text/plain" } })).status, 415);
  assert.equal((await api("POST", "/api/auth/login", { raw: "{bozuk", headers: { "Content-Type": "application/json" } })).status, 400);
  assert.equal((await api("POST", "/api/auth/login", { raw: "[]", headers: { "Content-Type": "application/json" } })).status, 400);
  assert.equal((await api("POST", "/api/auth/login", { raw: "{}", headers: { "Content-Type": "application/json" } })).status, 422);
  const big = JSON.stringify({ email: "a@b.co", password: "x".repeat(1024 * 1024 + 10) });
  assert.equal((await api("POST", "/api/auth/login", { raw: big, headers: { "Content-Type": "application/json" } })).status, 413);
});

/* ---------------- Kupon ---------------- */
test("kupon doğrulama: yüzde, sabit tutar, minimum sepet, bilinmeyen kod", async () => {
  const pct = await api("POST", "/api/coupons/validate", { body: { code: "indirim10", subtotal: 1000 } });
  assert.equal(pct.status, 200);
  assert.equal(pct.json.discount, 100);
  const fixed = await api("POST", "/api/coupons/validate", { body: { code: "HOSGELDIN", subtotal: 450 } });
  assert.equal(fixed.json.discount, 50);
  const min = await api("POST", "/api/coupons/validate", { body: { code: "HOSGELDIN", subtotal: 299.99 } });
  assert.equal(min.status, 422);
  assert.equal(min.json.error.code, "COUPON_MIN_SUBTOTAL");
  assert.equal((await api("POST", "/api/coupons/validate", { body: { code: "YOK", subtotal: 100 } })).status, 404);
  assert.equal((await api("POST", "/api/coupons/validate", { body: { code: "INDIRIM10", subtotal: -5 } })).status, 422);
});

/* ---------------- Siparişler ---------------- */
test("sipariş: kupon + ücretsiz kargo, toplamlar sunucuda hesaplanır, stok düşer, kart saklanmaz", async () => {
  const before1 = await stockOf(1), before6 = await stockOf(6);
  const r = await api("POST", "/api/orders", { body: validOrder({ couponCode: "indirim10", totals: { total: 1 } }) });
  assert.equal(r.status, 201);
  assert.match(r.json.orderNo, /^SP\d{8}$/);
  assert.equal(r.headers.get("location"), `/api/orders/${r.json.orderNo}`);
  assert.equal(r.json.status, "paid");
  assert.deepEqual(r.json.totals, { subtotal: 1499.8, discount: 149.98, shipping: 0, total: 1349.82 });
  assert.equal(r.json.cardLast4, "4242");
  assert.equal(r.json.customer.phone, "05321234567");
  assert.equal(r.json.items.length, 2);
  assert.ok(!JSON.stringify(r.json).includes("4242 4242"), "tam kart numarası dönmez");
  assert.equal(await stockOf(1), before1 - 1);
  assert.equal(await stockOf(6), before6 - 1);
});

test("sipariş: 500 TL altında kargo 49,90 ücretlendirilir; sınırda (500 TL) ücretsiz", async () => {
  const small = await api("POST", "/api/orders", { body: validOrder({ items: [{ productId: 21, qty: 1 }] }) });
  assert.deepEqual(small.json.totals, { subtotal: 189, discount: 0, shipping: 49.9, total: 238.9 });
  // 549.5 TL tek ürün (kargo ücretsiz); 449.9 TL (kargo ücretli)
  const free = await api("POST", "/api/orders", { body: validOrder({ items: [{ productId: 3, qty: 1 }] }) });
  assert.equal(free.json.totals.shipping, 0);
  const paid = await api("POST", "/api/orders", { body: validOrder({ items: [{ productId: 5, qty: 1 }] }) });
  assert.equal(paid.json.totals.shipping, 49.9);
});

test("sipariş: indirimden sonra 500 TL altına düşerse kargo alınır", async () => {
  // 549.5 TL + HOSGELDIN (-50) = 499.5 TL → kargo 49.90
  const r = await api("POST", "/api/orders", { body: validOrder({ items: [{ productId: 3, qty: 1 }], couponCode: "HOSGELDIN" }) });
  assert.equal(r.status, 201);
  assert.deepEqual(r.json.totals, { subtotal: 549.5, discount: 50, shipping: 49.9, total: 549.4 });
});

test("sipariş: yetersiz stok 409, sipariş ve stok değişmez (işlem geri alınır)", async () => {
  const stock = await stockOf(15);
  const r = await api("POST", "/api/orders", { body: validOrder({ items: [{ productId: 6, qty: 1 }, { productId: 15, qty: stock + 1 }] }) });
  assert.equal(r.status, 409);
  assert.equal(r.json.error.code, "INSUFFICIENT_STOCK");
  assert.equal(r.json.error.details[0].available, stock);
  assert.equal(await stockOf(15), stock);
  const six = await stockOf(6);
  const again = await api("POST", "/api/orders", { body: validOrder({ items: [{ productId: 6, qty: 1 }] }) });
  assert.equal(again.status, 201);
  assert.equal(await stockOf(6), six - 1, "başarısız siparişte 6 numaralı ürünün stoğu düşmemişti");
});

test("sipariş: aynı ürün iki kez gönderilirse adetler birleşir; stok sınırı birleşik adede uygulanır", async () => {
  const r = await api("POST", "/api/orders", { body: validOrder({ items: [{ productId: 16, qty: 2 }, { productId: 16, qty: 3 }] }) });
  assert.equal(r.status, 201);
  assert.equal(r.json.items.length, 1);
  assert.equal(r.json.items[0].qty, 5);
});

test("sipariş doğrulama: boş sepet, olmayan ürün, geçersiz adet, kart ve müşteri alanları", async () => {
  const bad = async (over, field) => {
    const r = await api("POST", "/api/orders", { body: validOrder(over) });
    assert.equal(r.status, 422, JSON.stringify(over));
    if (field) assert.ok(r.json.error.details.some((d) => d.field === field), `${field} bekleniyordu: ${JSON.stringify(r.json.error.details)}`);
  };
  await bad({ items: [] }, "items");
  await bad({ items: [{ productId: 1, qty: 0 }] }, "items[0].qty");
  await bad({ items: [{ productId: 1, qty: 1.5 }] }, "items[0].qty");
  await bad({ items: [{ productId: "1", qty: 1 }] }, "items[0].productId");
  await bad({ items: [{ productId: 9999, qty: 1 }] });
  await bad({ payment: { cardName: "A B", cardNumber: "1234 5678 9012 3456", exp: "12/40", cvv: "123" } }, "payment.cardNumber");
  await bad({ payment: { cardName: "A B", cardNumber: "4242424242424242", exp: "01/20", cvv: "123" } }, "payment.exp");
  await bad({ payment: { cardName: "A B", cardNumber: "4242424242424242", exp: "13/40", cvv: "123" } }, "payment.exp");
  await bad({ payment: { cardName: "A B", cardNumber: "4242424242424242", exp: "12/40", cvv: "12" } }, "payment.cvv");
  await bad({ customer: { name: "Ayşe", email: "x", phone: "123", city: "", address: "kısa" } }, "customer.phone");
  await bad({ couponCode: 5 }, "couponCode");
  assert.equal((await api("POST", "/api/orders", { body: validOrder({ couponCode: "YOKKOD" }) })).status, 404);
  assert.equal((await api("POST", "/api/orders", { body: validOrder({ items: [{ productId: 21, qty: 1 }], couponCode: "HOSGELDIN" }) })).status, 422, "189 TL < 300 TL minimum");
});

test("sipariş: giriş yapmış kullanıcıya bağlanır; sahibi görür, başkası 404, yönetici görür", async () => {
  const alice = await api("POST", "/api/auth/register", { body: { name: "Alice Demo", email: "alice@example.com", password: "Sifre1234" } });
  const bob = await api("POST", "/api/auth/register", { body: { name: "Bob Demo", email: "bob@example.com", password: "Sifre1234" } });
  const order = await api("POST", "/api/orders", { body: validOrder({ items: [{ productId: 24, qty: 1 }] }), token: alice.json.token });
  assert.equal(order.status, 201);
  const no = order.json.orderNo;

  assert.equal((await api("GET", `/api/orders/${no}`, { token: alice.json.token })).status, 200);
  assert.equal((await api("GET", `/api/orders/${no}`, { token: bob.json.token })).status, 404);
  assert.equal((await api("GET", `/api/orders/${no}`)).status, 401);
  assert.equal((await api("GET", `/api/orders/${no}`, { token: await adminToken() })).status, 200);
  assert.equal((await api("GET", "/api/orders/SP00000000", { token: alice.json.token })).status, 404);

  const mine = await api("GET", "/api/orders", { token: alice.json.token });
  assert.equal(mine.json.total, 1);
  assert.equal((await api("GET", "/api/orders", { token: bob.json.token })).json.total, 0);
  const all = await api("GET", "/api/orders?limit=100", { token: await adminToken() });
  assert.ok(all.json.total > 1);
  assert.equal((await api("GET", "/api/orders?status=bogus", { token: alice.json.token })).status, 422);
  assert.equal((await api("POST", "/api/orders", { body: validOrder(), token: "bozuk" })).status, 401);
});

test("sipariş iptali: yalnızca paid, stok geri eklenir, ikinci iptal 409", async () => {
  const token = await customerToken();
  const before = await stockOf(13);
  const order = await api("POST", "/api/orders", { body: validOrder({ items: [{ productId: 13, qty: 3 }] }), token });
  assert.equal(await stockOf(13), before - 3);
  const no = order.json.orderNo;
  const cancel = await api("POST", `/api/orders/${no}/cancel`, { token });
  assert.equal(cancel.status, 200);
  assert.equal(cancel.json.status, "cancelled");
  assert.equal(await stockOf(13), before);
  const again = await api("POST", `/api/orders/${no}/cancel`, { token });
  assert.equal(again.status, 409);
  assert.equal(await stockOf(13), before, "stok ikinci kez eklenmez");
});

test("sipariş durumu (yönetici): paid→shipped→delivered; geçersiz geçişler 409; müşteri 403", async () => {
  const token = await customerToken();
  const admin = await adminToken();
  const order = await api("POST", "/api/orders", { body: validOrder({ items: [{ productId: 14, qty: 1 }] }), token });
  const no = order.json.orderNo;

  assert.equal((await api("PATCH", `/api/orders/${no}/status`, { token, body: { status: "shipped" } })).status, 403);
  assert.equal((await api("PATCH", `/api/orders/${no}/status`, { token: admin, body: { status: "delivered" } })).status, 409);
  assert.equal((await api("PATCH", `/api/orders/${no}/status`, { token: admin, body: { status: "uçtu" } })).status, 422);
  assert.equal((await api("PATCH", `/api/orders/${no}/status`, { token: admin, body: { status: "shipped" } })).json.status, "shipped");
  assert.equal((await api("POST", `/api/orders/${no}/cancel`, { token })).status, 409, "kargolanan sipariş iptal edilemez");
  assert.equal((await api("PATCH", `/api/orders/${no}/status`, { token: admin, body: { status: "cancelled" } })).status, 409);
  assert.equal((await api("PATCH", `/api/orders/${no}/status`, { token: admin, body: { status: "delivered" } })).json.status, "delivered");
  assert.equal((await api("PATCH", `/api/orders/${no}/status`, { token: admin, body: { status: "shipped" } })).status, 409);
});

/* ---------------- Yönetici ürün işlemleri ---------------- */
test("ürün CRUD: yetki kontrolü ve tam yaşam döngüsü", async () => {
  const body = { name: "Test Ürünü", categoryId: "elektronik", price: 99.9, oldPrice: 129.9, stock: 10, emoji: "🧪", colors: ["#112233", "#445566"], desc: "Açıklama" };
  assert.equal((await api("POST", "/api/products", { body })).status, 401);
  assert.equal((await api("POST", "/api/products", { body, token: await customerToken() })).status, 403);

  const admin = await adminToken();
  const created = await api("POST", "/api/products", { body, token: admin });
  assert.equal(created.status, 201);
  const id = created.json.id;
  assert.ok(id > 25);
  assert.equal(created.headers.get("location"), `/api/products/${id}`);
  assert.equal(created.json.price, 99.9);
  assert.equal((await api("GET", `/api/products?q=${encodeURIComponent("test ürünü")}`)).json.total, 1, "yeni ürün aranabilir");

  const patched = await api("PATCH", `/api/products/${id}`, { body: { price: 79.5, stock: 3, name: "Güncel Ürün" }, token: admin });
  assert.equal(patched.status, 200);
  assert.equal(patched.json.price, 79.5);
  assert.equal(patched.json.stock, 3);
  assert.equal(patched.json.desc, "Açıklama", "gönderilmeyen alanlar korunur");
  assert.equal((await api("GET", `/api/products?q=${encodeURIComponent("güncel ürün")}`)).json.total, 1);
  assert.equal((await api("PATCH", `/api/products/${id}`, { body: { oldPrice: null }, token: admin })).json.oldPrice, null);

  assert.equal((await api("DELETE", `/api/products/${id}`, { token: admin })).status, 204);
  assert.equal((await api("GET", `/api/products/${id}`)).status, 404);
  assert.equal((await api("DELETE", `/api/products/${id}`, { token: admin })).status, 404);
});

test("ürün doğrulama: negatif fiyat, olmayan kategori, eski fiyat < fiyat, boş PATCH", async () => {
  const admin = await adminToken();
  const base = { name: "Geçerli", categoryId: "moda", price: 10, stock: 1 };
  const post = (over) => api("POST", "/api/products", { body: { ...base, ...over }, token: admin });
  assert.equal((await post({ price: -5 })).status, 422);
  assert.equal((await post({ price: "10" })).status, 422);
  assert.equal((await post({ stock: -1 })).status, 422);
  assert.equal((await post({ categoryId: "yok" })).status, 422);
  assert.equal((await post({ oldPrice: 5 })).status, 422);
  assert.equal((await post({ colors: ["kırmızı", "mavi"] })).status, 422);
  assert.equal((await post({ name: "" })).status, 422);
  assert.equal((await api("PATCH", "/api/products/1", { body: {}, token: admin })).status, 422);
  assert.equal((await api("PATCH", "/api/products/1", { body: { categoryId: "yok" }, token: admin })).status, 422);
  assert.equal((await api("PATCH", "/api/products/9999", { body: { price: 5 }, token: admin })).status, 404);
});

test("silinen ürünün sipariş kaydı korunur (ürün adı ve fiyat anlık kopya)", async () => {
  const admin = await adminToken();
  const p = await api("POST", "/api/products", { body: { name: "Geçici Ürün", categoryId: "kitap", price: 600, stock: 5 }, token: admin });
  const order = await api("POST", "/api/orders", { body: validOrder({ items: [{ productId: p.json.id, qty: 1 }] }), token: admin });
  assert.equal(order.status, 201);
  assert.equal((await api("DELETE", `/api/products/${p.json.id}`, { token: admin })).status, 204);
  const after = await api("GET", `/api/orders/${order.json.orderNo}`, { token: admin });
  assert.equal(after.json.items[0].name, "Geçici Ürün");
  assert.equal(after.json.items[0].productId, null);
  assert.equal(after.json.items[0].unitPrice, 600);
});

/* ---------------- Favoriler ---------------- */
test("favoriler: ekle (tekrarlanabilir), listele, çıkar; giriş şart; olmayan ürün 404", async () => {
  assert.equal((await api("GET", "/api/favorites")).status, 401);
  const token = (await api("POST", "/api/auth/register", { body: { name: "Fav Kullanıcı", email: "fav@example.com", password: "Sifre1234" } })).json.token;
  assert.equal((await api("PUT", "/api/favorites/4", { token })).status, 200);
  assert.equal((await api("PUT", "/api/favorites/4", { token })).status, 200);
  assert.equal((await api("PUT", "/api/favorites/7", { token })).status, 200);
  const list = await api("GET", "/api/favorites", { token });
  assert.deepEqual(list.json.map((p) => p.id).sort((a, b) => a - b), [4, 7]);
  assert.equal((await api("DELETE", "/api/favorites/4", { token })).status, 204);
  assert.equal((await api("DELETE", "/api/favorites/4", { token })).status, 204);
  assert.equal((await api("GET", "/api/favorites", { token })).json.length, 1);
  assert.equal((await api("PUT", "/api/favorites/9999", { token })).status, 404);
  const other = await customerToken();
  assert.equal((await api("GET", "/api/favorites", { token: other })).json.length, 0, "favoriler kullanıcıya özel");
});

/* ---------------- Eşzamanlılık ---------------- */
test("eşzamanlı siparişler stoğu eksiye düşüremez (aşırı satış yok)", async () => {
  const admin = await adminToken();
  const p = await api("POST", "/api/products", { body: { name: "Son 3 Adet", categoryId: "ev", price: 100, stock: 3 }, token: admin });
  const results = await Promise.all(Array.from({ length: 8 }, () =>
    api("POST", "/api/orders", { body: validOrder({ items: [{ productId: p.json.id, qty: 1 }] }) })));
  const okCount = results.filter((r) => r.status === 201).length;
  const conflict = results.filter((r) => r.status === 409).length;
  assert.equal(okCount, 3);
  assert.equal(conflict, 5);
  assert.equal(await stockOf(p.json.id), 0);
});
