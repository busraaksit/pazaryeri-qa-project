"use strict";
// Şifre özeti (scrypt) ve imzalı oturum jetonu (HS256 JWT). Dış paket yok, yalnızca node:crypto.
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { promisify } = require("node:util");

const scrypt = promisify(crypto.scrypt);
const KEYLEN = 64;

async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password, salt, KEYLEN);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

function hashPasswordSync(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, KEYLEN);
  return `${salt.toString("hex")}:${hash.toString("hex")}`;
}

async function verifyPassword(password, stored) {
  const [saltHex, hashHex] = String(stored).split(":");
  if (!saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = await scrypt(password, Buffer.from(saltHex, "hex"), expected.length);
  return crypto.timingSafeEqual(actual, expected);
}

const b64u = (value) => Buffer.from(value).toString("base64url");
const hmac = (data, secret) => crypto.createHmac("sha256", secret).update(data).digest();

function signToken(payload, secret, ttlSeconds = 86400) {
  const header = b64u(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const now = Math.floor(Date.now() / 1000);
  const body = b64u(JSON.stringify({ ...payload, iat: now, exp: now + ttlSeconds }));
  const sig = hmac(`${header}.${body}`, secret).toString("base64url");
  return `${header}.${body}.${sig}`;
}

// Geçerliyse payload, değilse null döner (imza, alg ve süre kontrolü).
function verifyToken(token, secret) {
  const parts = String(token).split(".");
  if (parts.length !== 3) return null;
  const [h, b, s] = parts;
  const expected = hmac(`${h}.${b}`, secret);
  const given = Buffer.from(s, "base64url");
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  try {
    const header = JSON.parse(Buffer.from(h, "base64url").toString("utf8"));
    if (header.alg !== "HS256") return null;
    const payload = JSON.parse(Buffer.from(b, "base64url").toString("utf8"));
    if (typeof payload.exp !== "number" || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

// JWT_SECRET ortam değişkeni varsa onu kullanır; yoksa data/.jwt-secret dosyasında üretip saklar.
function loadSecret(dataDir) {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  if (!dataDir) return crypto.randomBytes(32).toString("hex");
  const file = path.join(dataDir, ".jwt-secret");
  try {
    const existing = fs.readFileSync(file, "utf8").trim();
    if (existing) return existing;
  } catch { /* dosya yok, aşağıda üretilecek */ }
  const secret = crypto.randomBytes(32).toString("hex");
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(file, secret, { mode: 0o600 });
  return secret;
}

module.exports = { hashPassword, hashPasswordSync, verifyPassword, signToken, verifyToken, loadSecret };
