"use strict";
// HTTP sunucusu: /api/* isteklerini yönlendirir, site dosyalarını sunar. Dış paket yok.
const http = require("node:http");
const fs = require("node:fs");
const path = require("node:path");
const { openDb } = require("./db");
const { loadSecret, verifyToken } = require("./auth");
const { routes } = require("./routes");
const { HttpError } = require("./validate");

const ROOT = path.join(__dirname, "..");
const BODY_LIMIT = 1024 * 1024; // 1 MiB

// Yalnızca bu dosyalar sunulur: veritabanı, gizli anahtar ve sunucu kodu asla dışarı verilmez.
const PUBLIC_FILES = {
  "index.html": "text/html; charset=utf-8",
  "style.css": "text/css; charset=utf-8",
  "products.js": "text/javascript; charset=utf-8",
  "api.js": "text/javascript; charset=utf-8",
  "app.js": "text/javascript; charset=utf-8",
};

const compiled = routes.map(([method, pattern, level, handler]) => {
  const keys = [];
  const regex = new RegExp("^" + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return "([^/]+)"; }) + "$");
  return { method, regex, keys, level, handler };
});

function createLoginGuard(max, windowMs) {
  const map = new Map();
  return {
    check(key) {
      const e = map.get(key), now = Date.now();
      if (e && now - e.first > windowMs) { map.delete(key); return; }
      if (e && e.count >= max) {
        const retry = Math.max(1, Math.ceil((windowMs - (now - e.first)) / 1000));
        throw new HttpError(429, "TOO_MANY_ATTEMPTS", "Çok fazla başarısız giriş denemesi. Lütfen biraz sonra tekrar deneyin", undefined, { "Retry-After": String(retry) });
      }
    },
    fail(key) {
      const now = Date.now(), e = map.get(key);
      if (!e || now - e.first > windowMs) map.set(key, { count: 1, first: now });
      else e.count++;
      if (map.size > 1000) for (const [k, v] of map) if (now - v.first > windowMs) map.delete(k);
    },
    reset(key) { map.delete(key); },
  };
}

function sendJson(res, status, body, headers = {}) {
  if (status === 204) { res.writeHead(204, { "Cache-Control": "no-store", ...headers }); return res.end(); }
  const payload = body === undefined ? "" : JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
    "Cache-Control": "no-store",
    ...headers,
  });
  res.end(payload);
}

function sendText(res, status, text, type = "text/plain; charset=utf-8", headers = {}) {
  res.writeHead(status, { "Content-Type": type, "Content-Length": Buffer.byteLength(text), ...headers });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (c) => {
      size += c.length;
      if (size > BODY_LIMIT * 10) return req.destroy();
      if (size <= BODY_LIMIT) chunks.push(c);
    });
    req.on("end", () => (size > BODY_LIMIT
      ? reject(new HttpError(413, "PAYLOAD_TOO_LARGE", "İstek gövdesi en fazla 1 MB olabilir"))
      : resolve(Buffer.concat(chunks))));
    req.on("error", reject);
    req.on("close", () => reject(new HttpError(400, "REQUEST_ABORTED", "İstek yarıda kesildi")));
  });
}

async function parseJson(req) {
  const raw = await readBody(req);
  if (raw.length === 0) return undefined;
  if (!/^application\/(?:[\w.+-]*\+)?json/i.test(req.headers["content-type"] || "")) {
    throw new HttpError(415, "UNSUPPORTED_MEDIA_TYPE", "Content-Type application/json olmalı");
  }
  try {
    return JSON.parse(raw.toString("utf8"));
  } catch {
    throw new HttpError(400, "INVALID_JSON", "Geçersiz JSON");
  }
}

function createApp(options = {}) {
  const dbPath = options.dbPath || process.env.DB_PATH || path.join(ROOT, "data", "pazaryeri.db");
  const db = openDb(dbPath);
  const secret = options.jwtSecret || loadSecret(dbPath === ":memory:" ? null : path.dirname(dbPath));
  const config = { secret };
  const guard = createLoginGuard(options.loginMaxFailures ?? 5, 60 * 1000);

  function setCors(res) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET,POST,PATCH,PUT,DELETE,OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  }

  async function handleApi(req, res, url) {
    setCors(res);
    if (req.method === "OPTIONS") {
      res.writeHead(204, { "Access-Control-Max-Age": "600" });
      return res.end();
    }

    const pathname = url.pathname.replace(/\/+$/, "") || "/";
    let match = null;
    const allowed = new Set();
    for (const r of compiled) {
      const m = r.regex.exec(pathname);
      if (!m) continue;
      allowed.add(r.method);
      if (r.method === req.method) { match = { r, m }; break; }
    }
    if (!match) {
      if (allowed.size) throw new HttpError(405, "METHOD_NOT_ALLOWED", "Bu yol için yöntem desteklenmiyor", undefined, { Allow: [...allowed].join(", ") });
      throw new HttpError(404, "NOT_FOUND", "Uç nokta bulunamadı");
    }

    const params = {};
    match.r.keys.forEach((k, i) => {
      try { params[k] = decodeURIComponent(match.m[i + 1]); } catch { throw new HttpError(404, "NOT_FOUND", "Uç nokta bulunamadı"); }
    });

    // Kimlik: başlık varsa geçerli olmak zorunda; kullanıcı her istekte veritabanından okunur (rol/silinme anında yansır).
    let user = null;
    const authz = req.headers.authorization;
    if (authz !== undefined) {
      const [scheme, token] = authz.split(" ");
      const payload = scheme && scheme.toLowerCase() === "bearer" && token ? verifyToken(token, secret) : null;
      user = payload ? db.prepare("SELECT id, name, email, role FROM users WHERE id = ?").get(payload.sub) : null;
      if (!user) throw new HttpError(401, "INVALID_TOKEN", "Oturum geçersiz veya süresi dolmuş", undefined, { "WWW-Authenticate": 'Bearer error="invalid_token"' });
    }
    const { level } = match.r;
    if ((level === "user" || level === "admin") && !user) {
      throw new HttpError(401, "UNAUTHORIZED", "Bu işlem için giriş yapmalısınız", undefined, { "WWW-Authenticate": "Bearer" });
    }
    if (level === "admin" && user.role !== "admin") throw new HttpError(403, "FORBIDDEN", "Bu işlem için yönetici yetkisi gerekir");

    const body = ["POST", "PUT", "PATCH"].includes(req.method) ? await parseJson(req) : undefined;
    const query = Object.fromEntries(url.searchParams);
    const ctx = { db, params, query, body, user, config, guard, ip: req.socket.remoteAddress || "unknown" };
    const result = await match.r.handler(ctx);

    if (result.raw !== undefined) return sendText(res, result.status, result.raw, result.contentType);
    return sendJson(res, result.status, result.body, result.headers);
  }

  function serveStatic(req, res, url) {
    if (req.method !== "GET" && req.method !== "HEAD") return sendText(res, 405, "Method Not Allowed", undefined, { Allow: "GET, HEAD" });
    let rel;
    try { rel = decodeURIComponent(url.pathname); } catch { return sendText(res, 400, "Bad Request"); }
    if (rel === "/favicon.ico") { res.writeHead(204); return res.end(); }
    rel = rel === "/" ? "index.html" : rel.replace(/^\/+/, "");
    if (!Object.hasOwn(PUBLIC_FILES, rel)) return sendText(res, 404, "404 Bulunamadı");
    fs.readFile(path.join(ROOT, rel), (err, data) => {
      if (err) return sendText(res, 404, "404 Bulunamadı");
      res.writeHead(200, { "Content-Type": PUBLIC_FILES[rel], "Content-Length": data.length, "Cache-Control": "no-cache" });
      res.end(req.method === "HEAD" ? undefined : data);
    });
  }

  const server = http.createServer(async (req, res) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    try {
      const url = new URL(req.url, "http://localhost");
      if (url.pathname === "/api" || url.pathname.startsWith("/api/")) return await handleApi(req, res, url);
      return serveStatic(req, res, url);
    } catch (err) {
      if (res.headersSent) return res.end();
      if (err instanceof HttpError) {
        return sendJson(res, err.status, { error: { code: err.code, message: err.message, details: err.details } }, err.headers);
      }
      console.error("Beklenmeyen hata:", err);
      return sendJson(res, 500, { error: { code: "INTERNAL_ERROR", message: "Sunucu hatası" } });
    }
  });

  return {
    server,
    db,
    close() {
      return new Promise((resolve) => {
        server.close(() => { try { db.close(); } catch { /* zaten kapalı */ } resolve(); });
        if (server.closeAllConnections) server.closeAllConnections();
      });
    },
  };
}

module.exports = { createApp };
