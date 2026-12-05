"use strict";
/* Backend (API) istemcisi.
   Backend bulunursa ürünler SQLite'tan gelir ve siparişler API'ye gider.
   Bulunamazsa site eskisi gibi tarayıcıda (statik modda) çalışmaya devam eder.

   Aranan adresler (sırayla):
   1. <meta name="api-base" content="https://..."> ile verilen adres (canlıda ayrı barındırılan API için)
   2. Aynı kaynak ("" => /api/...)  → npm start ile açılan site
   3. http://localhost:3000        → Live Server (5500) veya file:// ile açılan site */
const API = {
  base: null, // null => backend yok (statik mod). "" => aynı kaynak (geçerli bir değer!)

  // Dikkat: base === "" aynı kaynağı ifade eder, bu yüzden `if (API.base)` yerine bunu kullanın.
  connected() { return this.base !== null; },

  candidates() {
    const list = [];
    const meta = document.querySelector('meta[name="api-base"]');
    const custom = meta && meta.content ? meta.content.trim().replace(/\/+$/, "") : "";
    if (custom) list.push(custom);
    const { protocol, hostname, port } = location;
    if (protocol === "file:") {
      list.push("http://localhost:3000");
    } else {
      list.push("");
      // Yalnızca yerel geliştirmede localhost'a bakılır; canlı sitede ziyaretçiye izin penceresi çıkmaz.
      if ((hostname === "localhost" || hostname === "127.0.0.1") && port !== "3000") list.push("http://localhost:3000");
    }
    return list;
  },

  _fetch(url, options = {}, timeout = 8000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeout);
    return fetch(url, { ...options, signal: ctrl.signal }).finally(() => clearTimeout(timer));
  },

  async detect() {
    for (const base of this.candidates()) {
      try {
        const res = await this._fetch(base + "/api/health", {}, 1500);
        const data = res.ok ? await res.json() : null;
        if (data && data.status === "ok" && data.db) { this.base = base; return true; }
      } catch { /* sıradaki adayı dene */ }
    }
    this.base = null;
    return false;
  },

  async request(path, { method = "GET", body } = {}) {
    let res;
    try {
      res = await this._fetch(this.base + path, {
        method,
        headers: body === undefined ? undefined : { "Content-Type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    } catch (cause) {
      const err = new Error("Sunucuya ulaşılamadı");
      err.status = 0;
      err.cause = cause;
      throw err;
    }
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) {
      const e = data && data.error ? data.error : {};
      const err = new Error(e.message || res.statusText);
      err.status = res.status;
      err.code = e.code;
      err.details = e.details;
      throw err;
    }
    return data;
  },

  getCategories() { return this.request("/api/categories"); },
  getProducts() { return this.request("/api/products?limit=100"); },
  createOrder(payload) { return this.request("/api/orders", { method: "POST", body: payload }); },
};
