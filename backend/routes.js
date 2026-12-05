"use strict";
// Tüm API uç noktaları. Her rota: [yöntem, yol, yetki seviyesi, işleyici]
// Yetki: public (herkes) | optional (giriş varsa kullanılır) | user (giriş şart) | admin (yönetici)
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { hashPassword, verifyPassword, hashPasswordSync, signToken } = require("./auth");
const V = require("./validate");
const { searchText, trLower } = require("./db");
const { openapi } = require("./openapi");

const { HttpError } = V;
const DOCS_HTML = fs.readFileSync(path.join(__dirname, "docs.html"), "utf8");

const FREE_SHIPPING_CENTS = 50000;
const SHIPPING_FEE_CENTS = 4990;
const TOKEN_TTL_SECONDS = 24 * 60 * 60;
const ORDER_STATUSES = ["paid", "shipped", "delivered", "cancelled"];
const TRANSITIONS = { paid: ["shipped", "cancelled"], shipped: ["delivered"], delivered: [], cancelled: [] };
// Kullanıcı bulunamasa da aynı süreyi harcamak için (kullanıcı sayımını/zamanlama farkını gizler).
const DUMMY_HASH = hashPasswordSync("dummy-password-1");

const SORTS = {
  default: "p.id ASC",
  "price-asc": "p.price_cents ASC, p.id ASC",
  "price-desc": "p.price_cents DESC, p.id ASC",
  rating: "p.rating DESC, p.reviews DESC, p.id ASC",
  discount: "(CASE WHEN p.old_price_cents IS NULL THEN 0 ELSE (p.old_price_cents - p.price_cents) * 1.0 / p.old_price_cents END) DESC, p.id ASC",
};

const ok = (body, status = 200, headers) => ({ status, body, headers });
const tl = (cents) => cents / 100;
const iso = (sqlDate) => `${sqlDate.replace(" ", "T")}Z`;
const money = (cents) => tl(cents).toLocaleString("tr-TR", { style: "currency", currency: "TRY" });

function tx(db, fn) {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    try { db.exec("ROLLBACK"); } catch { /* işlem zaten bitmiş olabilir */ }
    throw err;
  }
}

/* ---------- DTO dönüştürücüler ---------- */
const userDto = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role });

const productDto = (r) => ({
  id: r.id,
  name: r.name,
  category: r.category_id,
  price: tl(r.price_cents),
  oldPrice: r.old_price_cents == null ? null : tl(r.old_price_cents),
  rating: r.rating,
  reviews: r.reviews,
  stock: r.stock,
  emoji: r.emoji,
  colors: [r.color1, r.color2],
  desc: r.description,
});

function orderDto(db, o) {
  const items = db.prepare(`
    SELECT oi.product_id, oi.product_name, oi.unit_price_cents, oi.qty, p.emoji
    FROM order_items oi LEFT JOIN products p ON p.id = oi.product_id
    WHERE oi.order_id = ? ORDER BY oi.id`).all(o.id);
  return {
    orderNo: o.order_no,
    status: o.status,
    createdAt: iso(o.created_at),
    customer: { name: o.customer_name, email: o.customer_email, phone: o.customer_phone, city: o.city, address: o.address },
    items: items.map((i) => ({
      productId: i.product_id,
      name: i.product_name,
      emoji: i.emoji || "📦",
      qty: i.qty,
      unitPrice: tl(i.unit_price_cents),
      lineTotal: tl(i.unit_price_cents * i.qty),
    })),
    totals: { subtotal: tl(o.subtotal_cents), discount: tl(o.discount_cents), shipping: tl(o.shipping_cents), total: tl(o.total_cents) },
    couponCode: o.coupon_code,
    cardLast4: o.card_last4,
  };
}

/* ---------- Sorgu parametresi yardımcıları ---------- */
function intQuery(query, key, def, min, max, e) {
  if (query[key] === undefined) return def;
  const n = Number(query[key]);
  if (query[key] === "" || !Number.isInteger(n) || n < min || n > max) {
    e.add(key, `${key}, ${min}-${max} arasında bir tam sayı olmalı`);
    return def;
  }
  return n;
}

function priceQuery(query, key, e) {
  if (query[key] === undefined) return null;
  const n = Number(query[key]);
  if (query[key] === "" || !Number.isFinite(n) || n < 0) {
    e.add(key, `${key}, negatif olmayan bir sayı olmalı`);
    return null;
  }
  return Math.round(n * 100);
}

function idParam(value, code, message) {
  if (!/^\d{1,9}$/.test(value)) throw new HttpError(404, code, message);
  return Number(value);
}
const productId = (ctx) => idParam(ctx.params.id ?? ctx.params.productId, "PRODUCT_NOT_FOUND", "Ürün bulunamadı");

/* ---------- Genel ---------- */
const health = (ctx) => ok({
  status: "ok",
  db: "sqlite",
  sqliteVersion: ctx.db.prepare("SELECT sqlite_version() AS v").get().v,
  uptimeSeconds: Math.round(process.uptime()),
  time: new Date().toISOString(),
});

const listCategories = (ctx) => ok(ctx.db.prepare(`
  SELECT c.id, c.name, c.icon, COUNT(p.id) AS productCount
  FROM categories c LEFT JOIN products p ON p.category_id = c.id
  GROUP BY c.id ORDER BY c.sort_order`).all().map((r) => ({ ...r })));

/* ---------- Ürünler ---------- */
function listProducts(ctx) {
  const q = ctx.query, e = V.collector();
  const page = intQuery(q, "page", 1, 1, 100000, e);
  const limit = intQuery(q, "limit", 50, 1, 100, e);
  const minC = priceQuery(q, "minPrice", e);
  const maxC = priceQuery(q, "maxPrice", e);
  const sort = q.sort ?? "default";
  if (!Object.hasOwn(SORTS, sort)) e.add("sort", `sort şunlardan biri olmalı: ${Object.keys(SORTS).join(", ")}`);
  e.done();

  const where = [], params = [];
  if (q.category) { where.push("p.category_id = ?"); params.push(q.category); }
  if (minC !== null) { where.push("p.price_cents >= ?"); params.push(minC); }
  if (maxC !== null) { where.push("p.price_cents <= ?"); params.push(maxC); }
  const needle = q.q ? trLower(q.q.trim()).slice(0, 100) : "";
  if (needle) {
    where.push("p.search_text LIKE ? ESCAPE '\\'");
    params.push(`%${needle.replace(/[\\%_]/g, "\\$&")}%`);
  }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const total = ctx.db.prepare(`SELECT COUNT(*) AS n FROM products p ${whereSql}`).get(...params).n;
  const rows = ctx.db.prepare(`
    SELECT p.*, c.name AS category_name FROM products p JOIN categories c ON c.id = p.category_id
    ${whereSql} ORDER BY ${SORTS[sort]} LIMIT ? OFFSET ?`).all(...params, limit, (page - 1) * limit);
  return ok({ items: rows.map(productDto), page, limit, total, totalPages: Math.ceil(total / limit) });
}

function getProduct(ctx) {
  const row = ctx.db.prepare("SELECT * FROM products WHERE id = ?").get(productId(ctx));
  if (!row) throw new HttpError(404, "PRODUCT_NOT_FOUND", "Ürün bulunamadı");
  return ok(productDto(row));
}

function categoryOrFail(db, id) {
  const cat = db.prepare("SELECT name FROM categories WHERE id = ?").get(id);
  if (!cat) throw new HttpError(422, "VALIDATION_ERROR", "Gönderilen veriler geçersiz", [{ field: "categoryId", message: "Kategori bulunamadı" }]);
  return cat;
}

function createProduct(ctx) {
  const f = V.validateProduct(ctx.body, { partial: false });
  const cat = categoryOrFail(ctx.db, f.category_id);
  const row = {
    rating: 0, reviews: 0, emoji: "📦", color1: "#6366f1", color2: "#8b5cf6", description: "", old_price_cents: null, ...f,
  };
  if (row.old_price_cents != null && row.old_price_cents < row.price_cents) {
    throw new HttpError(422, "VALIDATION_ERROR", "Gönderilen veriler geçersiz", [{ field: "oldPrice", message: "Eski fiyat, güncel fiyattan küçük olamaz" }]);
  }
  const r = ctx.db.prepare(`INSERT INTO products
    (name, category_id, price_cents, old_price_cents, rating, reviews, stock, emoji, color1, color2, description, search_text)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
    row.name, row.category_id, row.price_cents, row.old_price_cents, row.rating, row.reviews, row.stock,
    row.emoji, row.color1, row.color2, row.description, searchText(row.name, row.description, cat.name));
  const created = ctx.db.prepare("SELECT * FROM products WHERE id = ?").get(Number(r.lastInsertRowid));
  return ok(productDto(created), 201, { Location: `/api/products/${created.id}` });
}

function patchProduct(ctx) {
  const id = productId(ctx);
  const cur = ctx.db.prepare("SELECT * FROM products WHERE id = ?").get(id);
  if (!cur) throw new HttpError(404, "PRODUCT_NOT_FOUND", "Ürün bulunamadı");
  const f = V.validateProduct(ctx.body, { partial: true });
  const merged = { ...cur, ...f };
  const cat = categoryOrFail(ctx.db, merged.category_id);
  if (merged.old_price_cents != null && merged.old_price_cents < merged.price_cents) {
    throw new HttpError(422, "VALIDATION_ERROR", "Gönderilen veriler geçersiz", [{ field: "oldPrice", message: "Eski fiyat, güncel fiyattan küçük olamaz" }]);
  }
  merged.search_text = searchText(merged.name, merged.description, cat.name);
  // Sütun adları doğrulayıcıdan gelen sabit anahtarlardır; kullanıcı girdisi SQL'e yazılmaz.
  const cols = [...Object.keys(f), "search_text"];
  ctx.db.prepare(`UPDATE products SET ${cols.map((c) => `${c} = ?`).join(", ")} WHERE id = ?`).run(...cols.map((c) => merged[c]), id);
  return ok(productDto(ctx.db.prepare("SELECT * FROM products WHERE id = ?").get(id)));
}

function deleteProduct(ctx) {
  const r = ctx.db.prepare("DELETE FROM products WHERE id = ?").run(productId(ctx));
  if (r.changes === 0) throw new HttpError(404, "PRODUCT_NOT_FOUND", "Ürün bulunamadı");
  return { status: 204 };
}

/* ---------- Kimlik doğrulama ---------- */
async function register(ctx) {
  const input = V.validateRegister(ctx.body);
  const taken = () => new HttpError(409, "EMAIL_TAKEN", "Bu e-posta ile kayıtlı bir hesap zaten var");
  if (ctx.db.prepare("SELECT 1 FROM users WHERE email = ?").get(input.email)) throw taken();
  const hash = await hashPassword(input.password);
  let r;
  try {
    r = ctx.db.prepare("INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)").run(input.name, input.email, hash);
  } catch (err) {
    if (/UNIQUE/.test(String(err.message))) throw taken();
    throw err;
  }
  const user = { id: Number(r.lastInsertRowid), name: input.name, email: input.email, role: "customer" };
  return ok({ user, token: signToken({ sub: user.id }, ctx.config.secret, TOKEN_TTL_SECONDS) }, 201);
}

async function login(ctx) {
  const input = V.validateLogin(ctx.body);
  const key = `${ctx.ip}|${input.email}`;
  ctx.guard.check(key);
  const row = ctx.db.prepare("SELECT * FROM users WHERE email = ?").get(input.email);
  const valid = await verifyPassword(input.password, row ? row.password_hash : DUMMY_HASH);
  if (!row || !valid) {
    ctx.guard.fail(key);
    throw new HttpError(401, "INVALID_CREDENTIALS", "E-posta veya şifre hatalı");
  }
  ctx.guard.reset(key);
  return ok({ user: userDto(row), token: signToken({ sub: row.id }, ctx.config.secret, TOKEN_TTL_SECONDS) });
}

const me = (ctx) => ok(userDto(ctx.user));

/* ---------- Kupon ve sipariş ---------- */
function applyCoupon(db, code, subtotalCents) {
  const c = db.prepare("SELECT * FROM coupons WHERE code = ? AND active = 1").get(code);
  if (!c) throw new HttpError(404, "COUPON_NOT_FOUND", "Geçersiz kupon kodu");
  if (subtotalCents < c.min_subtotal_cents) {
    throw new HttpError(422, "COUPON_MIN_SUBTOTAL", `${c.code} için en az ${money(c.min_subtotal_cents)} tutarında sepet gerekir`);
  }
  const discountCents = c.type === "percent" ? Math.round((subtotalCents * c.value) / 100) : Math.min(c.value, subtotalCents);
  return { code: c.code, type: c.type, value: c.type === "percent" ? c.value : tl(c.value), label: c.label, discountCents };
}

function validateCoupon(ctx) {
  const b = ctx.body && typeof ctx.body === "object" && !Array.isArray(ctx.body) ? ctx.body : null;
  if (!b) throw new HttpError(400, "INVALID_BODY", "İstek gövdesi bir JSON nesnesi olmalı");
  const e = V.collector();
  const code = typeof b.code === "string" ? b.code.trim().toUpperCase() : "";
  if (!code || code.length > 30) e.add("code", "Kupon kodu gerekli");
  if (typeof b.subtotal !== "number" || !Number.isFinite(b.subtotal) || b.subtotal < 0) e.add("subtotal", "subtotal, negatif olmayan bir sayı olmalı");
  e.done();
  const r = applyCoupon(ctx.db, code, Math.round(b.subtotal * 100));
  return ok({ valid: true, code: r.code, type: r.type, value: r.value, label: r.label, discount: tl(r.discountCents) });
}

function createOrder(ctx) {
  const { db } = ctx;
  const input = V.validateOrder(ctx.body);
  const ids = [...input.items.keys()];

  const orderRow = tx(db, () => {
    const rows = db.prepare(`SELECT id, name, price_cents, stock FROM products WHERE id IN (${ids.map(() => "?").join(",")})`).all(...ids);
    const byId = new Map(rows.map((r) => [r.id, r]));
    const missing = ids.filter((id) => !byId.has(id));
    if (missing.length) {
      throw new HttpError(422, "PRODUCT_NOT_FOUND", "Bazı ürünler bulunamadı", missing.map((id) => ({ field: "items", productId: id, message: `Ürün ${id} bulunamadı` })));
    }

    let subtotal = 0;
    const shortages = [];
    for (const [id, qty] of input.items) {
      const p = byId.get(id);
      if (p.stock < qty) {
        shortages.push({
          field: "items", productId: id, available: p.stock,
          message: p.stock === 0 ? `“${p.name}” tükendi` : `“${p.name}” için stokta en fazla ${p.stock} adet var`,
        });
      }
      subtotal += p.price_cents * qty;
    }
    if (shortages.length) throw new HttpError(409, "INSUFFICIENT_STOCK", "Stok yetersiz", shortages);

    const discount = input.couponCode ? applyCoupon(db, input.couponCode, subtotal).discountCents : 0;
    const shipping = subtotal - discount >= FREE_SHIPPING_CENTS ? 0 : SHIPPING_FEE_CENTS;
    const total = subtotal - discount + shipping;
    const c = input.customer;

    let orderId = null, orderNo = null;
    for (let attempt = 0; attempt < 5 && orderId === null; attempt++) {
      orderNo = `SP${crypto.randomInt(10000000, 100000000)}`;
      try {
        const r = db.prepare(`INSERT INTO orders
          (order_no, user_id, customer_name, customer_email, customer_phone, city, address,
           subtotal_cents, discount_cents, shipping_cents, total_cents, coupon_code, card_last4)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(
          orderNo, ctx.user ? ctx.user.id : null, c.name, c.email, c.phone, c.city, c.address,
          subtotal, discount, shipping, total, discount > 0 ? input.couponCode : null, input.card.last4);
        orderId = Number(r.lastInsertRowid);
      } catch (err) {
        if (!/UNIQUE/.test(String(err.message))) throw err;
      }
    }
    if (orderId === null) throw new Error("Sipariş numarası üretilemedi");

    const insItem = db.prepare("INSERT INTO order_items (order_id, product_id, product_name, unit_price_cents, qty) VALUES (?, ?, ?, ?, ?)");
    const decStock = db.prepare("UPDATE products SET stock = stock - ? WHERE id = ? AND stock >= ?");
    for (const [id, qty] of input.items) {
      const p = byId.get(id);
      insItem.run(orderId, id, p.name, p.price_cents, qty);
      if (decStock.run(qty, id, qty).changes !== 1) throw new HttpError(409, "INSUFFICIENT_STOCK", "Stok yetersiz");
    }
    return db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId);
  });

  return ok(orderDto(db, orderRow), 201, { Location: `/api/orders/${orderRow.order_no}` });
}

function findOrderFor(ctx) {
  const no = ctx.params.orderNo;
  const o = /^SP\d{8}$/.test(no) ? ctx.db.prepare("SELECT * FROM orders WHERE order_no = ?").get(no) : undefined;
  // Başkasının siparişi için de 404 döner (sipariş numarası tahminini zorlaştırır).
  if (!o || (ctx.user.role !== "admin" && o.user_id !== ctx.user.id)) throw new HttpError(404, "ORDER_NOT_FOUND", "Sipariş bulunamadı");
  return o;
}

function changeOrderStatus(db, order, next) {
  if (!(TRANSITIONS[order.status] || []).includes(next)) {
    throw new HttpError(409, "INVALID_STATUS_TRANSITION", `“${order.status}” durumundan “${next}” durumuna geçilemez`);
  }
  tx(db, () => {
    const upd = db.prepare("UPDATE orders SET status = ? WHERE id = ? AND status = ?").run(next, order.id, order.status);
    if (upd.changes !== 1) throw new HttpError(409, "CONFLICT", "Sipariş durumu eş zamanlı olarak değişti");
    if (next === "cancelled") {
      const items = db.prepare("SELECT product_id, qty FROM order_items WHERE order_id = ? AND product_id IS NOT NULL").all(order.id);
      for (const it of items) db.prepare("UPDATE products SET stock = stock + ? WHERE id = ?").run(it.qty, it.product_id);
    }
  });
  return db.prepare("SELECT * FROM orders WHERE id = ?").get(order.id);
}

function listOrders(ctx) {
  const q = ctx.query, e = V.collector();
  const page = intQuery(q, "page", 1, 1, 100000, e);
  const limit = intQuery(q, "limit", 20, 1, 100, e);
  if (q.status !== undefined && !ORDER_STATUSES.includes(q.status)) e.add("status", `status şunlardan biri olmalı: ${ORDER_STATUSES.join(", ")}`);
  e.done();

  const where = [], params = [];
  if (ctx.user.role !== "admin") { where.push("o.user_id = ?"); params.push(ctx.user.id); }
  if (q.status) { where.push("o.status = ?"); params.push(q.status); }
  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : "";
  const total = ctx.db.prepare(`SELECT COUNT(*) AS n FROM orders o ${whereSql}`).get(...params).n;
  const rows = ctx.db.prepare(`
    SELECT o.*, (SELECT COALESCE(SUM(qty), 0) FROM order_items WHERE order_id = o.id) AS item_count
    FROM orders o ${whereSql} ORDER BY o.id DESC LIMIT ? OFFSET ?`).all(...params, limit, (page - 1) * limit);
  return ok({
    items: rows.map((o) => ({
      orderNo: o.order_no, status: o.status, createdAt: iso(o.created_at),
      customerEmail: o.customer_email, itemCount: o.item_count, total: tl(o.total_cents),
    })),
    page, limit, total, totalPages: Math.ceil(total / limit),
  });
}

const getOrder = (ctx) => ok(orderDto(ctx.db, findOrderFor(ctx)));

function cancelOrder(ctx) {
  const order = findOrderFor(ctx);
  if (order.status !== "paid") throw new HttpError(409, "ORDER_NOT_CANCELLABLE", "Yalnızca ödenmiş (paid) durumundaki siparişler iptal edilebilir");
  return ok(orderDto(ctx.db, changeOrderStatus(ctx.db, order, "cancelled")));
}

function setOrderStatus(ctx) {
  const order = findOrderFor(ctx);
  const b = ctx.body && typeof ctx.body === "object" && !Array.isArray(ctx.body) ? ctx.body : null;
  if (!b) throw new HttpError(400, "INVALID_BODY", "İstek gövdesi bir JSON nesnesi olmalı");
  if (!ORDER_STATUSES.includes(b.status)) {
    throw new HttpError(422, "VALIDATION_ERROR", "Gönderilen veriler geçersiz", [{ field: "status", message: `status şunlardan biri olmalı: ${ORDER_STATUSES.join(", ")}` }]);
  }
  return ok(orderDto(ctx.db, changeOrderStatus(ctx.db, order, b.status)));
}

/* ---------- Favoriler ---------- */
const listFavorites = (ctx) => ok(ctx.db.prepare(`
  SELECT p.* FROM favorites f JOIN products p ON p.id = f.product_id
  WHERE f.user_id = ? ORDER BY f.created_at DESC, p.id`).all(ctx.user.id).map(productDto));

function addFavorite(ctx) {
  const id = productId(ctx);
  if (!ctx.db.prepare("SELECT 1 FROM products WHERE id = ?").get(id)) throw new HttpError(404, "PRODUCT_NOT_FOUND", "Ürün bulunamadı");
  ctx.db.prepare("INSERT OR IGNORE INTO favorites (user_id, product_id) VALUES (?, ?)").run(ctx.user.id, id);
  return ok({ productId: id, favorite: true });
}

function removeFavorite(ctx) {
  ctx.db.prepare("DELETE FROM favorites WHERE user_id = ? AND product_id = ?").run(ctx.user.id, productId(ctx));
  return { status: 204 };
}

const routes = [
  ["GET", "/api/health", "public", health],
  ["GET", "/api/openapi.json", "public", () => ok(openapi)],
  ["GET", "/api/docs", "public", () => ({ status: 200, raw: DOCS_HTML, contentType: "text/html; charset=utf-8" })],
  ["GET", "/api/categories", "public", listCategories],
  ["GET", "/api/products", "public", listProducts],
  ["GET", "/api/products/:id", "public", getProduct],
  ["POST", "/api/products", "admin", createProduct],
  ["PATCH", "/api/products/:id", "admin", patchProduct],
  ["DELETE", "/api/products/:id", "admin", deleteProduct],
  ["POST", "/api/auth/register", "public", register],
  ["POST", "/api/auth/login", "public", login],
  ["GET", "/api/me", "user", me],
  ["POST", "/api/coupons/validate", "public", validateCoupon],
  ["POST", "/api/orders", "optional", createOrder],
  ["GET", "/api/orders", "user", listOrders],
  ["GET", "/api/orders/:orderNo", "user", getOrder],
  ["POST", "/api/orders/:orderNo/cancel", "user", cancelOrder],
  ["PATCH", "/api/orders/:orderNo/status", "admin", setOrderStatus],
  ["GET", "/api/favorites", "user", listFavorites],
  ["PUT", "/api/favorites/:productId", "user", addFavorite],
  ["DELETE", "/api/favorites/:productId", "user", removeFavorite],
];

module.exports = { routes };
