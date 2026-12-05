"use strict";
// OpenAPI 3 tanımı. /api/openapi.json adresinden alınır; Postman / Insomnia'ya doğrudan içe aktarılabilir.

const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const reqBody = (schema, example) => ({ required: true, content: { "application/json": { schema, ...(example ? { example } : {}) } } });
const res = (description, schema) => ({ description, ...(schema ? { content: { "application/json": { schema } } } : {}) });
const err = (description) => res(description, ref("Error"));
const bearer = [{ bearerAuth: [] }];
const q = (name, schema, description) => ({ name, in: "query", schema, ...(description ? { description } : {}) });
const pathParam = (name, description, schema = { type: "string" }) => ({ name, in: "path", required: true, schema, description });

const pageParams = [
  q("page", { type: "integer", minimum: 1, default: 1 }),
  q("limit", { type: "integer", minimum: 1, maximum: 100 }, "Ürünlerde varsayılan 50, siparişlerde 20"),
];
const idParam = pathParam("id", "Ürün numarası", { type: "integer" });
const orderNoParam = pathParam("orderNo", "Sipariş numarası (örn. SP12345678)");

const orderExample = {
  items: [{ productId: 1, qty: 1 }, { productId: 6, qty: 1 }],
  couponCode: "INDIRIM10",
  customer: { name: "Ayşe Yılmaz", email: "ayse@example.com", phone: "05321234567", city: "Denizli", address: "Örnek Mah. Test Sk. No:5" },
  payment: { cardName: "AYSE YILMAZ", cardNumber: "4242 4242 4242 4242", exp: "12/40", cvv: "123" },
};

const openapi = {
  openapi: "3.0.3",
  info: {
    title: "Pazaryeri API",
    version: "1.0.0",
    description: [
      "Demo e-ticaret sitesinin REST API'si (SQLite). Tüm tutarlar TL cinsindendir.",
      "Hatalar `{ \"error\": { \"code\", \"message\", \"details\" } }` biçimindedir. Doğrulama hatası 422, stok/çakışma 409, yetkisiz 401, yasak 403, bulunamadı 404.",
      "Demo hesaplar: admin@pazaryeri.test / Admin123!  ·  musteri@pazaryeri.test / Musteri123!",
      "Test kartı: 4242 4242 4242 4242, SKT gelecekte bir tarih, CVV 123.",
    ].join("\n\n"),
  },
  servers: [{ url: "/" }],
  tags: [{ name: "Genel" }, { name: "Ürünler" }, { name: "Kimlik" }, { name: "Siparişler" }, { name: "Favoriler" }],
  paths: {
    "/api/health": { get: { tags: ["Genel"], summary: "Sunucu ve veritabanı durumu", responses: { 200: res("Sunucu çalışıyor") } } },
    "/api/categories": { get: { tags: ["Ürünler"], summary: "Kategorileri ürün sayılarıyla listele", responses: { 200: res("Kategori listesi", { type: "array", items: ref("Category") }) } } },
    "/api/products": {
      get: {
        tags: ["Ürünler"], summary: "Ürünleri filtrele, sırala, sayfala",
        parameters: [
          q("category", { type: "string" }, "Kategori kimliği (elektronik, moda, ev, spor, kitap)"),
          q("q", { type: "string" }, "Ad, açıklama ve kategoride arama"),
          q("minPrice", { type: "number" }), q("maxPrice", { type: "number" }),
          q("sort", { type: "string", enum: ["default", "price-asc", "price-desc", "rating", "discount"] }),
          ...pageParams,
        ],
        responses: { 200: res("Sayfalı ürün listesi", ref("ProductPage")), 422: err("Geçersiz sorgu parametresi") },
      },
      post: {
        tags: ["Ürünler"], summary: "Ürün ekle (yönetici)", security: bearer,
        requestBody: reqBody(ref("ProductInput"), { name: "Test Ürünü", categoryId: "elektronik", price: 99.9, oldPrice: 129.9, stock: 10, emoji: "🧪", colors: ["#6366f1", "#8b5cf6"], desc: "Açıklama" }),
        responses: { 201: res("Oluşturuldu", ref("Product")), 401: err("Giriş gerekli"), 403: err("Yönetici değil"), 422: err("Doğrulama hatası") },
      },
    },
    "/api/products/{id}": {
      get: { tags: ["Ürünler"], summary: "Tek ürün", parameters: [idParam], responses: { 200: res("Ürün", ref("Product")), 404: err("Bulunamadı") } },
      patch: {
        tags: ["Ürünler"], summary: "Ürünü kısmen güncelle (yönetici)", security: bearer, parameters: [idParam],
        requestBody: reqBody(ref("ProductInput"), { price: 89.9, stock: 25 }),
        responses: { 200: res("Güncellendi", ref("Product")), 401: err("Giriş gerekli"), 403: err("Yönetici değil"), 404: err("Bulunamadı"), 422: err("Doğrulama hatası") },
      },
      delete: { tags: ["Ürünler"], summary: "Ürünü sil (yönetici)", security: bearer, parameters: [idParam], responses: { 204: res("Silindi"), 401: err("Giriş gerekli"), 403: err("Yönetici değil"), 404: err("Bulunamadı") } },
    },
    "/api/auth/register": {
      post: {
        tags: ["Kimlik"], summary: "Kayıt ol",
        requestBody: reqBody({ type: "object", required: ["name", "email", "password"], properties: { name: { type: "string" }, email: { type: "string" }, password: { type: "string", description: "8+ karakter, harf ve rakam" } } }, { name: "Test Kullanıcı", email: "yeni@example.com", password: "Sifre1234" }),
        responses: { 201: res("Hesap oluşturuldu", ref("AuthResult")), 409: err("E-posta kayıtlı"), 422: err("Doğrulama hatası") },
      },
    },
    "/api/auth/login": {
      post: {
        tags: ["Kimlik"], summary: "Giriş yap (5 başarısız denemeden sonra 429)",
        requestBody: reqBody({ type: "object", required: ["email", "password"], properties: { email: { type: "string" }, password: { type: "string" } } }, { email: "musteri@pazaryeri.test", password: "Musteri123!" }),
        responses: { 200: res("Giriş başarılı", ref("AuthResult")), 401: err("E-posta veya şifre hatalı"), 422: err("Doğrulama hatası"), 429: err("Çok fazla deneme") },
      },
    },
    "/api/me": { get: { tags: ["Kimlik"], summary: "Oturumdaki kullanıcı", security: bearer, responses: { 200: res("Kullanıcı", ref("User")), 401: err("Giriş gerekli") } } },
    "/api/coupons/validate": {
      post: {
        tags: ["Siparişler"], summary: "Kuponu sepet tutarı için doğrula",
        requestBody: reqBody({ type: "object", required: ["code", "subtotal"], properties: { code: { type: "string" }, subtotal: { type: "number" } } }, { code: "HOSGELDIN", subtotal: 450 }),
        responses: { 200: res("Geçerli kupon"), 404: err("Kupon yok"), 422: err("Minimum sepet tutarı sağlanmadı") },
      },
    },
    "/api/orders": {
      post: {
        tags: ["Siparişler"], summary: "Sipariş oluştur (misafir veya giriş yapmış)", description: "Fiyat, indirim, kargo ve stok sunucuda hesaplanır. Kart numarası saklanmaz, yalnızca son 4 hane yazılır.",
        security: [{}, ...bearer], requestBody: reqBody(ref("OrderInput"), orderExample),
        responses: { 201: res("Sipariş alındı", ref("Order")), 401: err("Gönderilen jeton geçersiz"), 409: err("Stok yetersiz"), 422: err("Doğrulama / kupon / ürün hatası") },
      },
      get: {
        tags: ["Siparişler"], summary: "Siparişlerim (yönetici hepsini görür)", security: bearer,
        parameters: [q("status", { type: "string", enum: ["paid", "shipped", "delivered", "cancelled"] }), ...pageParams],
        responses: { 200: res("Sayfalı sipariş özeti"), 401: err("Giriş gerekli"), 422: err("Geçersiz sorgu") },
      },
    },
    "/api/orders/{orderNo}": { get: { tags: ["Siparişler"], summary: "Sipariş detayı (sahibi veya yönetici)", security: bearer, parameters: [orderNoParam], responses: { 200: res("Sipariş", ref("Order")), 401: err("Giriş gerekli"), 404: err("Bulunamadı") } } },
    "/api/orders/{orderNo}/cancel": { post: { tags: ["Siparişler"], summary: "Siparişi iptal et (yalnızca paid) ve stoğu geri ekle", security: bearer, parameters: [orderNoParam], responses: { 200: res("İptal edildi", ref("Order")), 404: err("Bulunamadı"), 409: err("İptal edilemez") } } },
    "/api/orders/{orderNo}/status": {
      patch: {
        tags: ["Siparişler"], summary: "Sipariş durumunu değiştir (yönetici). paid→shipped|cancelled, shipped→delivered", security: bearer, parameters: [orderNoParam],
        requestBody: reqBody({ type: "object", required: ["status"], properties: { status: { type: "string", enum: ["paid", "shipped", "delivered", "cancelled"] } } }, { status: "shipped" }),
        responses: { 200: res("Güncellendi", ref("Order")), 403: err("Yönetici değil"), 404: err("Bulunamadı"), 409: err("Geçersiz durum geçişi"), 422: err("Doğrulama hatası") },
      },
    },
    "/api/favorites": { get: { tags: ["Favoriler"], summary: "Favori ürünlerim", security: bearer, responses: { 200: res("Ürün listesi", { type: "array", items: ref("Product") }), 401: err("Giriş gerekli") } } },
    "/api/favorites/{productId}": {
      put: { tags: ["Favoriler"], summary: "Favoriye ekle (tekrarlanabilir)", security: bearer, parameters: [pathParam("productId", "Ürün numarası", { type: "integer" })], responses: { 200: res("Eklendi"), 401: err("Giriş gerekli"), 404: err("Ürün yok") } },
      delete: { tags: ["Favoriler"], summary: "Favoriden çıkar", security: bearer, parameters: [pathParam("productId", "Ürün numarası", { type: "integer" })], responses: { 204: res("Çıkarıldı"), 401: err("Giriş gerekli") } },
    },
  },
  components: {
    securitySchemes: { bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" } },
    schemas: {
      Error: { type: "object", properties: { error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" }, details: { type: "array", items: { type: "object" } } } } } },
      Category: { type: "object", properties: { id: { type: "string" }, name: { type: "string" }, icon: { type: "string" }, productCount: { type: "integer" } } },
      Product: {
        type: "object",
        properties: {
          id: { type: "integer" }, name: { type: "string" }, category: { type: "string" }, price: { type: "number" }, oldPrice: { type: "number", nullable: true },
          rating: { type: "number" }, reviews: { type: "integer" }, stock: { type: "integer" }, emoji: { type: "string" }, colors: { type: "array", items: { type: "string" } }, desc: { type: "string" },
        },
      },
      ProductInput: {
        type: "object", required: ["name", "categoryId", "price", "stock"],
        properties: {
          name: { type: "string" }, categoryId: { type: "string" }, price: { type: "number" }, oldPrice: { type: "number", nullable: true }, stock: { type: "integer" },
          rating: { type: "number" }, reviews: { type: "integer" }, emoji: { type: "string" }, colors: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 2 }, desc: { type: "string" },
        },
      },
      ProductPage: { type: "object", properties: { items: { type: "array", items: ref("Product") }, page: { type: "integer" }, limit: { type: "integer" }, total: { type: "integer" }, totalPages: { type: "integer" } } },
      User: { type: "object", properties: { id: { type: "integer" }, name: { type: "string" }, email: { type: "string" }, role: { type: "string", enum: ["customer", "admin"] } } },
      AuthResult: { type: "object", properties: { user: ref("User"), token: { type: "string" } } },
      OrderInput: {
        type: "object", required: ["items", "customer", "payment"],
        properties: {
          items: { type: "array", items: { type: "object", properties: { productId: { type: "integer" }, qty: { type: "integer", minimum: 1, maximum: 99 } } } },
          couponCode: { type: "string" },
          customer: { type: "object", properties: { name: { type: "string" }, email: { type: "string" }, phone: { type: "string" }, city: { type: "string" }, address: { type: "string" } } },
          payment: { type: "object", properties: { cardName: { type: "string" }, cardNumber: { type: "string" }, exp: { type: "string", example: "12/40" }, cvv: { type: "string" } } },
        },
      },
      Order: {
        type: "object",
        properties: {
          orderNo: { type: "string" }, status: { type: "string" }, createdAt: { type: "string", format: "date-time" }, couponCode: { type: "string", nullable: true }, cardLast4: { type: "string" },
          customer: { type: "object" },
          items: { type: "array", items: { type: "object", properties: { productId: { type: "integer", nullable: true }, name: { type: "string" }, qty: { type: "integer" }, unitPrice: { type: "number" }, lineTotal: { type: "number" } } } },
          totals: { type: "object", properties: { subtotal: { type: "number" }, discount: { type: "number" }, shipping: { type: "number" }, total: { type: "number" } } },
        },
      },
    },
  },
};

module.exports = { openapi };
