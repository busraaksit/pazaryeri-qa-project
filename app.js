"use strict";

/* ====== Yardımcılar ====== */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const TL = (n) => n.toLocaleString("tr-TR", { style: "currency", currency: "TRY" });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* depolama kapalı olabilir */ } };

const FREE_SHIPPING_LIMIT = 500;
const SHIPPING_FEE = 49.9;
const COUPONS = {
  INDIRIM10: { type: "percent", value: 10, label: "%10 indirim" },
  HOSGELDIN: { type: "fixed", value: 50, min: 300, label: "50 ₺ indirim (min. 300 ₺)" },
};
const CITIES = ["Adana", "Ankara", "Antalya", "Bursa", "Denizli", "Diyarbakır", "Eskişehir", "Gaziantep", "İstanbul", "İzmir", "Kayseri", "Konya", "Mersin", "Samsun", "Trabzon"];

/* ====== Durum ====== */
const state = {
  cart: load("cart", {}),            // { productId: adet }
  favs: load("favs", []),            // [productId]
  coupon: load("coupon", null),      // "INDIRIM10" | null
  theme: load("theme", "light"),
  lastOrder: load("lastOrder", null),
  filters: { category: "all", search: "", sort: "default", maxPrice: 6500, onlyFavs: false },
};
const byId = (id) => PRODUCTS.find((p) => p.id === Number(id));
const catName = (id) => CATEGORIES.find((c) => c.id === id)?.name ?? id;
const gradient = (p) => `linear-gradient(135deg, ${p.colors[0]}, ${p.colors[1]})`;

/* ====== Toast ====== */
function toast(msg, type = "") {
  const el = document.createElement("div");
  el.className = "toast " + type;
  el.textContent = msg;
  $("#toasts").append(el);
  setTimeout(() => el.remove(), 2600);
}

/* ====== Sepet hesapları ====== */
function cartLines() {
  return Object.entries(state.cart).map(([id, qty]) => ({ p: byId(id), qty })).filter((l) => l.p);
}
function calcTotals() {
  const lines = cartLines();
  const subtotal = lines.reduce((s, l) => s + l.p.price * l.qty, 0);
  let discount = 0;
  const c = state.coupon && COUPONS[state.coupon];
  if (c && (!c.min || subtotal >= c.min)) {
    discount = c.type === "percent" ? subtotal * (c.value / 100) : Math.min(c.value, subtotal);
  }
  const afterDiscount = subtotal - discount;
  const shipping = lines.length === 0 || afterDiscount >= FREE_SHIPPING_LIMIT ? 0 : SHIPPING_FEE;
  const total = afterDiscount + shipping;
  const count = lines.reduce((s, l) => s + l.qty, 0);
  return { lines, subtotal, discount, shipping, total, count };
}
function totalsHTML(t) {
  return `<div class="totals" data-testid="totals">
    <div><span>Ara toplam</span><span data-testid="subtotal">${TL(t.subtotal)}</span></div>
    ${t.discount > 0 ? `<div class="green"><span>İndirim (${esc(state.coupon)})</span><span data-testid="discount">-${TL(t.discount)}</span></div>` : ""}
    <div><span>Kargo</span><span data-testid="shipping">${t.shipping === 0 ? "Ücretsiz" : TL(t.shipping)}</span></div>
    <div class="grand"><span>Toplam</span><span data-testid="total">${TL(t.total)}</span></div>
  </div>`;
}

/* ====== Sepet işlemleri ====== */
function addToCart(id, qty = 1) {
  const p = byId(id);
  const cur = state.cart[id] || 0;
  if (cur + qty > p.stock) { toast(`Stokta en fazla ${p.stock} adet var`, "error"); return false; }
  state.cart[id] = cur + qty;
  persistCart();
  toast(`“${p.name}” sepete eklendi`);
  return true;
}
function setQty(id, qty) {
  const p = byId(id);
  if (qty <= 0) delete state.cart[id];
  else if (qty > p.stock) { toast(`Stokta en fazla ${p.stock} adet var`, "error"); return; }
  else state.cart[id] = qty;
  persistCart();
}
function persistCart() {
  save("cart", state.cart);
  renderCart();
  renderCheckoutSummary();
}
function toggleFav(id) {
  id = Number(id);
  const i = state.favs.indexOf(id);
  if (i >= 0) state.favs.splice(i, 1); else state.favs.push(id);
  save("favs", state.favs);
  $("#fav-count").textContent = state.favs.length;
  renderProducts();
  if (!$("#modal").hidden) openModal(id);
}

/* ====== Kategori çubuğu ====== */
function renderCategories() {
  const items = [{ id: "all", name: "Tümü", icon: "✨" }, ...CATEGORIES];
  $("#category-nav").innerHTML = items
    .map((c) => `<button class="cat-link ${state.filters.category === c.id ? "active" : ""}" data-cat="${c.id}" data-testid="category-${c.id}">${c.icon} ${c.name}</button>`)
    .join("");
}

/* ====== Ürün listesi ====== */
function filteredProducts() {
  const f = state.filters;
  const q = f.search.trim().toLocaleLowerCase("tr-TR");
  let list = PRODUCTS.filter((p) =>
    (f.category === "all" || p.category === f.category) &&
    p.price <= f.maxPrice &&
    (!f.onlyFavs || state.favs.includes(p.id)) &&
    (!q || (p.name + " " + p.desc + " " + catName(p.category)).toLocaleLowerCase("tr-TR").includes(q))
  );
  const disc = (p) => (p.oldPrice ? (p.oldPrice - p.price) / p.oldPrice : 0);
  switch (f.sort) {
    case "price-asc": list.sort((a, b) => a.price - b.price); break;
    case "price-desc": list.sort((a, b) => b.price - a.price); break;
    case "rating": list.sort((a, b) => b.rating - a.rating); break;
    case "discount": list.sort((a, b) => disc(b) - disc(a)); break;
  }
  return list;
}
function stars(r) {
  const full = Math.round(r);
  return "★".repeat(full) + "☆".repeat(5 - full);
}
function renderProducts() {
  const list = filteredProducts();
  const f = state.filters;
  $("#list-title").textContent = f.category === "all" ? "Tüm Ürünler" : catName(f.category);
  $("#result-count").textContent = `${list.length} ürün`;
  $("#empty-state").hidden = list.length > 0;
  $("#product-grid").innerHTML = list.map((p) => {
    const off = p.oldPrice ? Math.round((1 - p.price / p.oldPrice) * 100) : 0;
    const isFav = state.favs.includes(p.id);
    return `<article class="card" data-testid="product-card" data-id="${p.id}">
      <div class="card-img" style="background:${gradient(p)}" data-open="${p.id}" data-testid="product-image-${p.id}">
        ${off ? `<span class="discount">%${off}</span>` : ""}
        <button class="fav" data-fav="${p.id}" aria-label="Favoriye ekle/çıkar" aria-pressed="${isFav}" data-testid="fav-${p.id}">${isFav ? "❤️" : "🤍"}</button>
        <span aria-hidden="true">${p.emoji}</span>
      </div>
      <div class="card-body">
        <span class="card-cat">${catName(p.category)}</span>
        <h3 class="card-title" data-open="${p.id}" data-testid="product-name">${esc(p.name)}</h3>
        <div class="rating">${stars(p.rating)} <span>${p.rating} (${p.reviews})</span></div>
        ${p.stock <= 10 ? `<span class="stock-low">Son ${p.stock} ürün!</span>` : ""}
        <div class="price-row">
          <span class="price" data-testid="product-price">${TL(p.price)}</span>
          ${p.oldPrice ? `<span class="old-price">${TL(p.oldPrice)}</span>` : ""}
        </div>
        <button class="btn btn-primary" data-add="${p.id}" data-testid="add-to-cart-${p.id}">Sepete ekle</button>
      </div>
    </article>`;
  }).join("");
}

/* ====== Ürün detay modalı ====== */
function openModal(id) {
  const p = byId(id);
  const isFav = state.favs.includes(p.id);
  $("#modal-content").innerHTML = `<div class="detail">
    <div class="detail-img" style="background:${gradient(p)}">${p.emoji}</div>
    <div class="detail-info">
      <span class="card-cat">${catName(p.category)}</span>
      <h2 id="modal-title" data-testid="modal-title">${esc(p.name)}</h2>
      <div class="rating">${stars(p.rating)} <span>${p.rating} · ${p.reviews} değerlendirme</span></div>
      <p>${esc(p.desc)}</p>
      <div class="price-row"><span class="price">${TL(p.price)}</span>${p.oldPrice ? `<span class="old-price">${TL(p.oldPrice)}</span>` : ""}</div>
      <small class="${p.stock <= 10 ? "stock-low" : "muted"}">${p.stock <= 10 ? `Son ${p.stock} ürün!` : `Stokta ${p.stock} adet var`}</small>
      <div class="detail-actions">
        <div class="qty"><button data-mqty="-1" aria-label="Azalt">−</button><span id="modal-qty" data-testid="modal-qty">1</span><button data-mqty="1" aria-label="Artır">+</button></div>
        <button class="btn btn-primary" data-madd="${p.id}" data-testid="modal-add">Sepete ekle</button>
        <button class="btn btn-ghost" data-fav="${p.id}" data-testid="modal-fav">${isFav ? "❤️ Favoride" : "🤍 Favori"}</button>
      </div>
    </div></div>`;
  $("#modal").hidden = false;
  $("#modal").dataset.id = p.id;
}
function closeModal() { $("#modal").hidden = true; }

/* ====== Sepet çekmecesi ====== */
function openCart() {
  $("#cart-drawer").classList.add("open");
  $("#cart-drawer").setAttribute("aria-hidden", "false");
  $("#overlay").hidden = false;
}
function closeCart() {
  $("#cart-drawer").classList.remove("open");
  $("#cart-drawer").setAttribute("aria-hidden", "true");
  $("#overlay").hidden = true;
}
function renderCart() {
  const t = calcTotals();
  $("#cart-count").textContent = t.count;
  const body = $("#cart-items");
  if (t.lines.length === 0) {
    body.innerHTML = `<div class="empty" data-testid="cart-empty"><div class="empty-emoji">🛒</div><h3>Sepetiniz boş</h3><p class="muted">Beğendiğiniz ürünleri sepete ekleyin.</p></div>`;
    $("#cart-foot").hidden = true;
    return;
  }
  $("#cart-foot").hidden = false;
  body.innerHTML = t.lines.map(({ p, qty }) => `<div class="cart-row" data-testid="cart-row" data-id="${p.id}">
    <div class="cart-thumb" style="background:${gradient(p)}">${p.emoji}</div>
    <div>
      <div class="cart-name">${esc(p.name)}</div>
      <div class="muted small">${TL(p.price)}</div>
      <div class="qty"><button data-dec="${p.id}" aria-label="Azalt" data-testid="dec-${p.id}">−</button><span data-testid="qty-${p.id}">${qty}</span><button data-inc="${p.id}" aria-label="Artır" data-testid="inc-${p.id}">+</button></div>
    </div>
    <div><strong>${TL(p.price * qty)}</strong><button class="remove" data-remove="${p.id}" data-testid="remove-${p.id}">Kaldır</button></div>
  </div>`).join("");
  $("#cart-totals").innerHTML = totalsHTML(t);
  const msg = $("#coupon-msg");
  if (state.coupon && COUPONS[state.coupon]) {
    const c = COUPONS[state.coupon];
    if (c.min && t.subtotal < c.min) { msg.textContent = `${state.coupon} için en az ${TL(c.min)} gerekir`; msg.className = "small bad"; }
    else { msg.textContent = `${state.coupon} uygulandı: ${c.label}`; msg.className = "small ok"; }
  } else { msg.textContent = ""; msg.className = "small"; }
}

/* ====== Ödeme özeti ====== */
function renderCheckoutSummary() {
  const t = calcTotals();
  $("#checkout-items").innerHTML = t.lines.map(({ p, qty }) =>
    `<div class="sum-row"><span>${p.emoji} ${esc(p.name)} × ${qty}</span><strong>${TL(p.price * qty)}</strong></div>`).join("");
  $("#checkout-totals").innerHTML = totalsHTML(t);
}

/* ====== Yönlendirme ====== */
function route() {
  const h = location.hash;
  const views = { home: $("#view-home"), checkout: $("#view-checkout"), success: $("#view-success") };
  let name = "home";
  if (h === "#/checkout") name = calcTotals().lines.length ? "checkout" : "home";
  if (h === "#/success") name = state.lastOrder ? "success" : "home";
  if (h === "#/checkout" && name === "home") { toast("Önce sepete ürün ekleyin", "error"); location.hash = "#/"; return; }
  Object.entries(views).forEach(([k, el]) => (el.hidden = k !== name));
  if (name === "checkout") renderCheckoutSummary();
  if (name === "success") renderSuccess();
  if (h !== "#products") window.scrollTo({ top: 0 });
}

/* ====== Form doğrulama ====== */
function luhn(num) {
  let sum = 0, alt = false;
  for (let i = num.length - 1; i >= 0; i--) {
    let d = Number(num[i]);
    if (alt) { d *= 2; if (d > 9) d -= 9; }
    sum += d; alt = !alt;
  }
  return sum % 10 === 0;
}
function setError(id, msg) {
  const field = $("#" + id);
  const err = $(`[data-error-for="${id}"]`);
  if (err) err.textContent = msg || "";
  field.closest(".form-row")?.classList.toggle("invalid", !!msg);
  field.setAttribute("aria-invalid", msg ? "true" : "false");
  return !msg;
}
function validateForm() {
  const v = (id) => $("#" + id).value.trim();
  let ok = true;
  const check = (id, cond, msg) => { const r = setError(id, cond ? "" : msg); ok = ok && r; };

  check("f-name", v("f-name").split(/\s+/).filter(Boolean).length >= 2 && v("f-name").length >= 5, "Ad ve soyadınızı girin");
  check("f-email", /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v("f-email")), "Geçerli bir e-posta girin");
  check("f-phone", /^05\d{9}$/.test(v("f-phone").replace(/\s/g, "")), "Telefon 05XX XXX XX XX biçiminde olmalı");
  check("f-city", v("f-city") !== "", "Şehir seçin");
  check("f-address", v("f-address").length >= 10, "Adres en az 10 karakter olmalı");
  check("f-cardname", v("f-cardname").length >= 3, "Kart üzerindeki ismi girin");

  const card = v("f-card").replace(/\s/g, "");
  check("f-card", /^\d{16}$/.test(card) && luhn(card), "Geçerli bir 16 haneli kart numarası girin");

  const exp = v("f-exp").match(/^(\d{2})\/(\d{2})$/);
  let expOk = false;
  if (exp) {
    const mm = Number(exp[1]), yy = 2000 + Number(exp[2]);
    const now = new Date();
    expOk = mm >= 1 && mm <= 12 && (yy > now.getFullYear() || (yy === now.getFullYear() && mm >= now.getMonth() + 1));
  }
  check("f-exp", expOk, "Geçerli bir son kullanma tarihi girin (AA/YY)");
  check("f-cvv", /^\d{3,4}$/.test(v("f-cvv")), "CVV 3 veya 4 haneli olmalı");
  check("f-terms", $("#f-terms").checked, "Devam etmek için sözleşmeyi kabul edin");
  return ok;
}

/* ====== Sipariş ====== */
// Sunucu doğrulama hatası alan adı → formdaki input kimliği
const API_FIELD_TO_INPUT = {
  "customer.name": "f-name", "customer.email": "f-email", "customer.phone": "f-phone", "customer.city": "f-city",
  "customer.address": "f-address", "payment.cardName": "f-cardname", "payment.cardNumber": "f-card",
  "payment.exp": "f-exp", "payment.cvv": "f-cvv",
};
let submitting = false;

function buildLocalOrder(t) {
  return {
    no: "SP" + Date.now().toString().slice(-8),
    date: new Date().toLocaleString("tr-TR"),
    name: $("#f-name").value.trim(),
    email: $("#f-email").value.trim(),
    items: t.lines.map((l) => ({ name: l.p.name, emoji: l.p.emoji, qty: l.qty, price: l.p.price })),
    totals: { subtotal: t.subtotal, discount: t.discount, shipping: t.shipping, total: t.total },
    coupon: t.discount > 0 ? state.coupon : null,
  };
}

// Backend varsa sipariş API'ye gider; fiyat, kargo, indirim ve stok sunucuda yeniden hesaplanır.
async function submitOrderToApi(t) {
  const v = (id) => $("#" + id).value.trim();
  const res = await API.createOrder({
    items: t.lines.map((l) => ({ productId: l.p.id, qty: l.qty })),
    couponCode: t.discount > 0 ? state.coupon : undefined,
    customer: { name: v("f-name"), email: v("f-email"), phone: v("f-phone"), city: v("f-city"), address: v("f-address") },
    payment: { cardName: v("f-cardname"), cardNumber: v("f-card"), exp: v("f-exp"), cvv: v("f-cvv") },
  });
  return {
    no: res.orderNo,
    date: new Date(res.createdAt).toLocaleString("tr-TR"),
    name: res.customer.name,
    email: res.customer.email,
    items: res.items.map((i) => ({ name: i.name, emoji: i.emoji, qty: i.qty, price: i.unitPrice })),
    totals: res.totals,
    coupon: res.couponCode,
  };
}

function handleOrderError(err) {
  if (err.status === 422 && Array.isArray(err.details)) {
    let mapped = false;
    for (const d of err.details) {
      const id = API_FIELD_TO_INPUT[d.field];
      if (id) { setError(id, d.message); mapped = true; }
    }
    toast(mapped ? "Lütfen formdaki hataları düzeltin" : (err.details[0]?.message || err.message), "error");
  } else if (err.status === 409 || err.code === "PRODUCT_NOT_FOUND" || err.code === "COUPON_NOT_FOUND") {
    toast(err.details?.[0]?.message || err.message, "error");
    refreshCatalog().catch(() => {}); // güncel stokları göster
  } else if (err.status === 0) {
    toast("Sunucuya ulaşılamadı. Lütfen tekrar deneyin", "error");
  } else {
    toast(err.message, "error");
  }
}

function completeOrder(order) {
  const orders = load("orders", []);
  orders.push(order);
  save("orders", orders);
  state.lastOrder = order;
  save("lastOrder", order);
  state.cart = {}; state.coupon = null;
  save("cart", state.cart); save("coupon", null);
  $("#checkout-form").reset();
  renderCart();
  location.hash = "#/success";
  if (API.connected()) refreshCatalog().catch(() => {}); // sipariş sonrası stokları tazele
}

async function placeOrder() {
  if (submitting) return; // çift tıklamayla çift sipariş verilmesin
  const t = calcTotals();
  if (!t.lines.length) { toast("Sepetiniz boş", "error"); return; }
  if (!validateForm()) {
    toast("Lütfen formdaki hataları düzeltin", "error");
    $(".form-row.invalid input, .form-row.invalid select, .form-row.invalid textarea")?.focus();
    return;
  }
  if (!API.connected()) return completeOrder(buildLocalOrder(t));

  const btn = $('[data-testid="place-order"]');
  const label = btn.textContent;
  submitting = true;
  btn.disabled = true;
  btn.textContent = "Sipariş veriliyor…";
  let order;
  try {
    order = await submitOrderToApi(t);
  } catch (err) {
    handleOrderError(err);
    return;
  } finally {
    submitting = false;
    btn.disabled = false;
    btn.textContent = label;
  }
  completeOrder(order);
}
function renderSuccess() {
  const o = state.lastOrder;
  $("#success-name").textContent = o.name;
  $("#success-email").textContent = o.email;
  $("#success-no").textContent = o.no;
  $("#success-items").innerHTML = o.items.map((i) =>
    `<div class="sum-row"><span>${i.emoji} ${esc(i.name)} × ${i.qty}</span><strong>${TL(i.price * i.qty)}</strong></div>`).join("");
  const t = o.totals;
  $("#success-totals").innerHTML = `<div class="totals">
    <div><span>Ara toplam</span><span>${TL(t.subtotal)}</span></div>
    ${t.discount > 0 ? `<div class="green"><span>İndirim (${esc(o.coupon)})</span><span>-${TL(t.discount)}</span></div>` : ""}
    <div><span>Kargo</span><span>${t.shipping === 0 ? "Ücretsiz" : TL(t.shipping)}</span></div>
    <div class="grand"><span>Ödenen</span><span>${TL(t.total)}</span></div></div>`;
}

/* ====== Tema ====== */
function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  $("#theme-btn").textContent = state.theme === "dark" ? "☀️" : "🌙";
}

/* ====== Olaylar ====== */
function bindEvents() {
  // Kategori
  $("#category-nav").addEventListener("click", (e) => {
    const b = e.target.closest("[data-cat]"); if (!b) return;
    state.filters.category = b.dataset.cat;
    renderCategories(); renderProducts();
    if (location.hash !== "#/" && location.hash !== "") location.hash = "#/";
  });
  // Ürün kartı
  $("#product-grid").addEventListener("click", (e) => {
    const add = e.target.closest("[data-add]");
    const fav = e.target.closest("[data-fav]");
    const open = e.target.closest("[data-open]");
    if (add) addToCart(Number(add.dataset.add));
    else if (fav) toggleFav(fav.dataset.fav);
    else if (open) openModal(Number(open.dataset.open));
  });
  // Modal
  $("#modal").addEventListener("click", (e) => {
    if (e.target === $("#modal")) return closeModal();
    const q = e.target.closest("[data-mqty]");
    const add = e.target.closest("[data-madd]");
    const fav = e.target.closest("[data-fav]");
    if (q) {
      const el = $("#modal-qty");
      el.textContent = Math.max(1, Math.min(byId($("#modal").dataset.id).stock, Number(el.textContent) + Number(q.dataset.mqty)));
    } else if (add) {
      if (addToCart(Number(add.dataset.madd), Number($("#modal-qty").textContent))) closeModal();
    } else if (fav) toggleFav(fav.dataset.fav);
  });
  $("#modal-close").addEventListener("click", closeModal);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeModal(); closeCart(); } });

  // Arama
  $("#search-form").addEventListener("submit", (e) => {
    e.preventDefault();
    state.filters.search = $("#search-input").value;
    renderProducts();
    if (location.hash !== "#/" && location.hash !== "") location.hash = "#/";
    $("#products").scrollIntoView({ behavior: "smooth" });
  });
  $("#search-input").addEventListener("input", (e) => { state.filters.search = e.target.value; renderProducts(); });

  // Filtreler
  $("#sort-select").addEventListener("change", (e) => { state.filters.sort = e.target.value; renderProducts(); });
  $("#price-range").addEventListener("input", (e) => {
    state.filters.maxPrice = Number(e.target.value);
    $("#price-label").textContent = TL(state.filters.maxPrice).replace(",00", "");
    renderProducts();
  });
  $("#only-favs").addEventListener("change", (e) => { state.filters.onlyFavs = e.target.checked; renderProducts(); });
  $("#reset-filters").addEventListener("click", () => {
    const max = Number($("#price-range").max);
    state.filters = { category: "all", search: "", sort: "default", maxPrice: max, onlyFavs: false };
    $("#search-input").value = ""; $("#sort-select").value = "default";
    $("#price-range").value = max; $("#price-label").textContent = TL(max).replace(",00", ""); $("#only-favs").checked = false;
    renderCategories(); renderProducts();
  });
  $("#fav-btn").addEventListener("click", () => {
    const cb = $("#only-favs");
    cb.checked = !cb.checked;
    state.filters.onlyFavs = cb.checked;
    renderProducts();
    location.hash = "#/";
    $("#products").scrollIntoView({ behavior: "smooth" });
  });

  // Sepet
  $("#cart-btn").addEventListener("click", openCart);
  $("#cart-close").addEventListener("click", closeCart);
  $("#overlay").addEventListener("click", closeCart);
  $("#cart-items").addEventListener("click", (e) => {
    const inc = e.target.closest("[data-inc]"), dec = e.target.closest("[data-dec]"), rm = e.target.closest("[data-remove]");
    if (inc) setQty(inc.dataset.inc, (state.cart[inc.dataset.inc] || 0) + 1);
    if (dec) setQty(dec.dataset.dec, (state.cart[dec.dataset.dec] || 0) - 1);
    if (rm) setQty(rm.dataset.remove, 0);
  });
  $("#clear-cart").addEventListener("click", () => { state.cart = {}; state.coupon = null; save("coupon", null); persistCart(); });
  $("#coupon-form").addEventListener("submit", (e) => {
    e.preventDefault();
    const code = $("#coupon-input").value.trim().toUpperCase();
    const msg = $("#coupon-msg");
    if (!COUPONS[code]) { msg.textContent = "Geçersiz kupon kodu"; msg.className = "small bad"; return; }
    state.coupon = code; save("coupon", code);
    $("#coupon-input").value = "";
    renderCart(); renderCheckoutSummary();
  });
  $("#go-checkout").addEventListener("click", () => { closeCart(); location.hash = "#/checkout"; });

  // Ödeme formu
  $("#checkout-form").addEventListener("submit", (e) => { e.preventDefault(); placeOrder(); });
  $("#f-card").addEventListener("input", (e) => {
    e.target.value = e.target.value.replace(/\D/g, "").slice(0, 16).replace(/(.{4})/g, "$1 ").trim();
  });
  $("#f-exp").addEventListener("input", (e) => {
    let d = e.target.value.replace(/\D/g, "").slice(0, 4);
    if (d.length > 2) d = d.slice(0, 2) + "/" + d.slice(2);
    e.target.value = d;
  });
  $("#f-phone").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/[^\d ]/g, "").slice(0, 14); });
  $("#f-cvv").addEventListener("input", (e) => { e.target.value = e.target.value.replace(/\D/g, ""); });

  // Tema
  $("#theme-btn").addEventListener("click", () => {
    state.theme = state.theme === "dark" ? "light" : "dark";
    save("theme", state.theme); applyTheme();
  });

  window.addEventListener("hashchange", route);
}

/* ====== Backend senkronizasyonu ====== */
function setApiStatus(connected) {
  const el = $("#api-status");
  if (!el) return;
  el.textContent = connected ? "Mod: backend bağlı (SQLite API)" : "Mod: statik (backend bağlı değil)";
  el.dataset.mode = connected ? "api" : "static";
}

// Ürün ve kategorileri API'den alıp products.js verisinin yerine koyar.
async function refreshCatalog() {
  const [cats, page] = await Promise.all([API.getCategories(), API.getProducts()]);
  CATEGORIES.splice(0, CATEGORIES.length, ...cats.map((c) => ({ id: c.id, name: c.name, icon: c.icon })));
  PRODUCTS.splice(0, PRODUCTS.length, ...page.items);

  // Sepeti güncel stoğa göre düzelt (ürün silinmiş veya stok azalmış olabilir)
  for (const id of Object.keys(state.cart)) {
    const p = byId(id);
    if (!p || p.stock === 0) delete state.cart[id];
    else if (state.cart[id] > p.stock) state.cart[id] = p.stock;
  }
  save("cart", state.cart);

  // Fiyat kaydırıcısını en pahalı ürüne göre ayarla
  const top = Math.max(500, Math.ceil(Math.max(...PRODUCTS.map((p) => p.price)) / 500) * 500);
  const range = $("#price-range");
  const wasMax = Number(range.value) >= Number(range.max);
  range.max = top;
  if (wasMax) {
    range.value = top;
    state.filters.maxPrice = top;
    $("#price-label").textContent = TL(top).replace(",00", "");
  }

  renderCategories();
  renderProducts();
  renderCart();
  renderCheckoutSummary();
}

/* ====== Başlat ====== */
async function init() {
  $("#f-city").insertAdjacentHTML("beforeend", CITIES.map((c) => `<option value="${c}">${c}</option>`).join(""));
  applyTheme();
  renderCategories();
  renderProducts();
  renderCart();
  $("#fav-count").textContent = state.favs.length;
  bindEvents();
  route();

  // Önce statik verilerle hızlıca çizilir; backend varsa veriler API'den tazelenir.
  setApiStatus(false);
  if (await API.detect()) {
    try {
      await refreshCatalog();
      setApiStatus(true);
    } catch (err) {
      console.warn("API verisi alınamadı, statik moda dönüldü:", err.message);
      API.base = null;
    }
  }
}
document.addEventListener("DOMContentLoaded", init);
