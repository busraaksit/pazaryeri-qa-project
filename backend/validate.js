"use strict";
// İstek doğrulama. Hatalar 422 + alan bazlı ayrıntı olarak döner.

class HttpError extends Error {
  constructor(status, code, message, details, headers) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    this.headers = headers;
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const str = (v) => (typeof v === "string" ? v.trim() : "");
const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function asObject(body) {
  if (!isPlainObject(body)) throw new HttpError(400, "INVALID_BODY", "İstek gövdesi bir JSON nesnesi olmalı");
  return body;
}

function collector() {
  const errors = [];
  return {
    add(field, message) { errors.push({ field, message }); },
    get count() { return errors.length; },
    done() {
      if (errors.length) throw new HttpError(422, "VALIDATION_ERROR", "Gönderilen veriler geçersiz", errors);
    },
  };
}

function luhn(num) {
  let sum = 0, alt = false;
  for (let i = num.length - 1; i >= 0; i--) {
    let d = Number(num[i]);
    if (alt) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
    alt = !alt;
  }
  return sum % 10 === 0;
}

function validateRegister(body) {
  const b = asObject(body), e = collector();
  const name = str(b.name), email = str(b.email).toLowerCase();
  const password = typeof b.password === "string" ? b.password : "";
  if (name.length < 2 || name.length > 80) e.add("name", "Ad en az 2, en fazla 80 karakter olmalı");
  if (!EMAIL_RE.test(email) || email.length > 120) e.add("email", "Geçerli bir e-posta girin");
  if (password.length < 8 || password.length > 128 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    e.add("password", "Şifre 8-128 karakter olmalı ve en az bir harf ile bir rakam içermeli");
  }
  e.done();
  return { name, email, password };
}

function validateLogin(body) {
  const b = asObject(body), e = collector();
  const email = str(b.email).toLowerCase();
  const password = typeof b.password === "string" ? b.password : "";
  if (!EMAIL_RE.test(email)) e.add("email", "Geçerli bir e-posta girin");
  if (!password || password.length > 128) e.add("password", "Şifre gerekli");
  e.done();
  return { email, password };
}

function validateOrder(body) {
  const b = asObject(body), e = collector();

  const items = new Map();
  if (!Array.isArray(b.items) || b.items.length === 0 || b.items.length > 50) {
    e.add("items", "items, 1-50 kalem içeren bir dizi olmalı");
  } else {
    b.items.forEach((it, i) => {
      const id = it && it.productId, qty = it && it.qty;
      if (!Number.isInteger(id) || id < 1) e.add(`items[${i}].productId`, "Geçerli bir ürün numarası girin");
      else if (!Number.isInteger(qty) || qty < 1 || qty > 99) e.add(`items[${i}].qty`, "Adet 1-99 arasında bir tam sayı olmalı");
      else items.set(id, (items.get(id) || 0) + qty);
    });
    for (const [id, total] of items) {
      if (total > 99) e.add("items", `Ürün ${id} için toplam adet 99'u aşamaz`);
    }
  }

  let customer = null;
  if (!isPlainObject(b.customer)) {
    e.add("customer", "Müşteri bilgileri gerekli");
  } else {
    const c = b.customer;
    customer = {
      name: str(c.name),
      email: str(c.email).toLowerCase(),
      phone: str(c.phone).replace(/\s/g, ""),
      city: str(c.city),
      address: str(c.address),
    };
    if (customer.name.split(/\s+/).filter(Boolean).length < 2 || customer.name.length < 5 || customer.name.length > 80) e.add("customer.name", "Ad ve soyadınızı girin");
    if (!EMAIL_RE.test(customer.email) || customer.email.length > 120) e.add("customer.email", "Geçerli bir e-posta girin");
    if (!/^05\d{9}$/.test(customer.phone)) e.add("customer.phone", "Telefon 05XX XXX XX XX biçiminde olmalı");
    if (customer.city.length < 2 || customer.city.length > 60) e.add("customer.city", "Şehir girin");
    if (customer.address.length < 10 || customer.address.length > 300) e.add("customer.address", "Adres 10-300 karakter olmalı");
  }

  // Kart bilgileri yalnızca doğrulanır; veritabanına sadece son 4 hane yazılır.
  let card = null;
  if (!isPlainObject(b.payment)) {
    e.add("payment", "Ödeme bilgileri gerekli");
  } else {
    const p = b.payment;
    const number = String(p.cardNumber ?? "").replace(/\s/g, "");
    if (str(p.cardName).length < 3 || str(p.cardName).length > 80) e.add("payment.cardName", "Kart üzerindeki ismi girin");
    if (!/^\d{16}$/.test(number) || !luhn(number)) e.add("payment.cardNumber", "Geçerli bir 16 haneli kart numarası girin");
    const exp = String(p.exp ?? "").trim().match(/^(\d{2})\/(\d{2})$/);
    let expOk = false;
    if (exp) {
      const mm = Number(exp[1]), yy = 2000 + Number(exp[2]), now = new Date();
      expOk = mm >= 1 && mm <= 12 && (yy > now.getFullYear() || (yy === now.getFullYear() && mm >= now.getMonth() + 1));
    }
    if (!expOk) e.add("payment.exp", "Geçerli bir son kullanma tarihi girin (AA/YY)");
    if (!/^\d{3,4}$/.test(String(p.cvv ?? ""))) e.add("payment.cvv", "CVV 3 veya 4 haneli olmalı");
    card = { last4: number.slice(-4) };
  }

  let couponCode = null;
  if (b.couponCode !== undefined && b.couponCode !== null && b.couponCode !== "") {
    if (typeof b.couponCode !== "string" || b.couponCode.length > 30) e.add("couponCode", "Geçersiz kupon kodu");
    else couponCode = b.couponCode.trim().toUpperCase();
  }

  e.done();
  return { items, customer, card, couponCode };
}

const HEX = /^#[0-9a-fA-F]{6}$/;

// Çıktı anahtarları doğrudan veritabanı sütun adlarıdır.
function validateProduct(body, { partial }) {
  const b = asObject(body), e = collector(), out = {};
  const has = (k) => Object.prototype.hasOwnProperty.call(b, k);
  const need = (k) => (partial ? has(k) : true);

  if (need("name")) {
    const v = str(b.name);
    if (v.length < 2 || v.length > 120) e.add("name", "Ürün adı 2-120 karakter olmalı"); else out.name = v;
  }
  if (need("categoryId")) {
    const v = str(b.categoryId);
    if (!v || v.length > 40) e.add("categoryId", "Kategori gerekli"); else out.category_id = v;
  }
  if (need("price")) {
    const v = b.price;
    if (typeof v !== "number" || !Number.isFinite(v) || v <= 0 || v > 1000000) e.add("price", "Fiyat 0'dan büyük, en fazla 1.000.000 olan bir sayı olmalı");
    else out.price_cents = Math.round(v * 100);
  }
  if (has("oldPrice")) {
    const v = b.oldPrice;
    if (v === null) out.old_price_cents = null;
    else if (typeof v !== "number" || !Number.isFinite(v) || v <= 0 || v > 1000000) e.add("oldPrice", "Eski fiyat null veya pozitif bir sayı olmalı");
    else out.old_price_cents = Math.round(v * 100);
  }
  if (need("stock")) {
    const v = b.stock;
    if (!Number.isInteger(v) || v < 0 || v > 100000) e.add("stock", "Stok 0-100000 arasında bir tam sayı olmalı"); else out.stock = v;
  }
  if (has("rating")) {
    const v = b.rating;
    if (typeof v !== "number" || !(v >= 0 && v <= 5)) e.add("rating", "Puan 0-5 arasında olmalı"); else out.rating = v;
  }
  if (has("reviews")) {
    const v = b.reviews;
    if (!Number.isInteger(v) || v < 0) e.add("reviews", "Değerlendirme sayısı 0 veya daha büyük bir tam sayı olmalı"); else out.reviews = v;
  }
  if (has("emoji")) {
    const v = str(b.emoji);
    if (!v || [...v].length > 4) e.add("emoji", "Emoji 1-4 karakter olmalı"); else out.emoji = v;
  }
  if (has("colors")) {
    const v = b.colors;
    if (!Array.isArray(v) || v.length !== 2 || !v.every((c) => typeof c === "string" && HEX.test(c))) e.add("colors", "colors, #RRGGBB biçiminde iki renk içermeli");
    else { out.color1 = v[0]; out.color2 = v[1]; }
  }
  if (has("desc")) {
    if (typeof b.desc !== "string" || b.desc.length > 1000) e.add("desc", "Açıklama en fazla 1000 karakter olmalı"); else out.description = b.desc.trim();
  }
  if (partial && e.count === 0 && Object.keys(out).length === 0) e.add("body", "En az bir alan gönderin");
  e.done();
  return out;
}

module.exports = { HttpError, collector, validateRegister, validateLogin, validateOrder, validateProduct };
