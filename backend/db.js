"use strict";
// SQLite şeması ve başlangıç verisi. node:sqlite (Node 22.5+) kullanılır, dış paket gerekmez.
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const { DatabaseSync } = require("node:sqlite");
const { hashPasswordSync } = require("./auth");

// Para değerleri kuruş (tam sayı) olarak saklanır; yuvarlama hatası olmaz.
const SCHEMA = `
CREATE TABLE IF NOT EXISTS categories (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  icon       TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS products (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  name            TEXT NOT NULL,
  category_id     TEXT NOT NULL REFERENCES categories(id),
  price_cents     INTEGER NOT NULL CHECK (price_cents > 0),
  old_price_cents INTEGER CHECK (old_price_cents IS NULL OR old_price_cents > 0),
  rating          REAL NOT NULL DEFAULT 0 CHECK (rating BETWEEN 0 AND 5),
  reviews         INTEGER NOT NULL DEFAULT 0 CHECK (reviews >= 0),
  stock           INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  emoji           TEXT NOT NULL DEFAULT '📦',
  color1          TEXT NOT NULL DEFAULT '#6366f1',
  color2          TEXT NOT NULL DEFAULT '#8b5cf6',
  description     TEXT NOT NULL DEFAULT '',
  search_text     TEXT NOT NULL DEFAULT '',
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_price ON products(price_cents);

CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT NOT NULL,
  email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'admin')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- percent: value = yüzde (10 => %10). fixed: value = kuruş (5000 => 50 TL).
CREATE TABLE IF NOT EXISTS coupons (
  code               TEXT PRIMARY KEY,
  type               TEXT NOT NULL CHECK (type IN ('percent', 'fixed')),
  value              INTEGER NOT NULL CHECK (value > 0),
  min_subtotal_cents INTEGER NOT NULL DEFAULT 0,
  label              TEXT NOT NULL,
  active             INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS orders (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  order_no       TEXT NOT NULL UNIQUE,
  user_id        INTEGER REFERENCES users(id) ON DELETE SET NULL,
  customer_name  TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  city           TEXT NOT NULL,
  address        TEXT NOT NULL,
  subtotal_cents INTEGER NOT NULL CHECK (subtotal_cents >= 0),
  discount_cents INTEGER NOT NULL DEFAULT 0 CHECK (discount_cents >= 0),
  shipping_cents INTEGER NOT NULL DEFAULT 0 CHECK (shipping_cents >= 0),
  total_cents    INTEGER NOT NULL CHECK (total_cents >= 0),
  coupon_code    TEXT,
  card_last4     TEXT,
  status         TEXT NOT NULL DEFAULT 'paid' CHECK (status IN ('paid', 'shipped', 'delivered', 'cancelled')),
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_orders_user ON orders(user_id);

CREATE TABLE IF NOT EXISTS order_items (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id         INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id       INTEGER REFERENCES products(id) ON DELETE SET NULL,
  product_name     TEXT NOT NULL,
  unit_price_cents INTEGER NOT NULL CHECK (unit_price_cents >= 0),
  qty              INTEGER NOT NULL CHECK (qty > 0)
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

CREATE TABLE IF NOT EXISTS favorites (
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, product_id)
);
`;

const trLower = (s) => String(s).toLocaleLowerCase("tr-TR");
const searchText = (name, desc, categoryName) => trLower(`${name} ${desc} ${categoryName}`);

// Ürün/kategori verisinin tek kaynağı products.js; ilk açılışta oradan okunur.
function loadCatalog() {
  const src = fs.readFileSync(path.join(__dirname, "..", "products.js"), "utf8");
  return vm.runInNewContext(`${src}\n;({ PRODUCTS, CATEGORIES })`);
}

function seed(db) {
  if (db.prepare("SELECT COUNT(*) AS n FROM categories").get().n === 0) {
    const { PRODUCTS, CATEGORIES } = loadCatalog();
    const catName = new Map(CATEGORIES.map((c) => [c.id, c.name]));
    db.exec("BEGIN");
    try {
      const insCat = db.prepare("INSERT INTO categories (id, name, icon, sort_order) VALUES (?, ?, ?, ?)");
      CATEGORIES.forEach((c, i) => insCat.run(c.id, c.name, c.icon, i));
      const insProd = db.prepare(`INSERT INTO products
        (id, name, category_id, price_cents, old_price_cents, rating, reviews, stock, emoji, color1, color2, description, search_text)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
      for (const p of PRODUCTS) {
        insProd.run(
          p.id, p.name, p.category, Math.round(p.price * 100), p.oldPrice == null ? null : Math.round(p.oldPrice * 100),
          p.rating, p.reviews, p.stock, p.emoji, p.colors[0], p.colors[1], p.desc, searchText(p.name, p.desc, catName.get(p.category))
        );
      }
      db.exec("COMMIT");
    } catch (err) {
      db.exec("ROLLBACK");
      throw err;
    }
  }

  const insCoupon = db.prepare("INSERT OR IGNORE INTO coupons (code, type, value, min_subtotal_cents, label) VALUES (?, ?, ?, ?, ?)");
  insCoupon.run("INDIRIM10", "percent", 10, 0, "%10 indirim");
  insCoupon.run("HOSGELDIN", "fixed", 5000, 30000, "50 ₺ indirim (min. 300 ₺)");

  if (db.prepare("SELECT COUNT(*) AS n FROM users").get().n === 0) {
    const insUser = db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)");
    insUser.run("Yönetici", "admin@pazaryeri.test", hashPasswordSync(process.env.ADMIN_PASSWORD || "Admin123!"), "admin");
    insUser.run("Demo Müşteri", "musteri@pazaryeri.test", hashPasswordSync("Musteri123!"), "customer");
  }
}

function openDb(dbPath) {
  if (dbPath !== ":memory:") fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec("PRAGMA foreign_keys = ON;");
  if (dbPath !== ":memory:") db.exec("PRAGMA journal_mode = WAL;");
  db.exec(SCHEMA);
  seed(db);
  return db;
}

module.exports = { openDb, trLower, searchText };
