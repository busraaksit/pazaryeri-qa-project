// 5 kategori x 5 ürün = 25 ürün. Görseller emoji + gradyan ile üretilir (dış kaynak yok).
const CATEGORIES = [
  { id: "elektronik", name: "Elektronik", icon: "💻" },
  { id: "moda", name: "Moda", icon: "👕" },
  { id: "ev", name: "Ev & Yaşam", icon: "🏠" },
  { id: "spor", name: "Spor & Outdoor", icon: "⚽" },
  { id: "kitap", name: "Kitap & Hobi", icon: "📚" },
];

const PRODUCTS = [
  // ---- Elektronik ----
  { id: 1, name: "Kablosuz Kulaklık Pro", category: "elektronik", price: 1299.9, oldPrice: 1599.9, rating: 4.6, reviews: 328, stock: 25, emoji: "🎧", colors: ["#6366f1", "#8b5cf6"], desc: "Aktif gürültü engelleme, 30 saat pil ömrü ve hızlı şarj desteği." },
  { id: 2, name: "Akıllı Saat X2", category: "elektronik", price: 2199.0, oldPrice: 2499.0, rating: 4.4, reviews: 211, stock: 12, emoji: "⌚", colors: ["#0ea5e9", "#6366f1"], desc: "Nabız, uyku takibi, GPS ve 7 gün pil ömrü." },
  { id: 3, name: "Bluetooth Hoparlör Mini", category: "elektronik", price: 549.5, oldPrice: null, rating: 4.3, reviews: 154, stock: 40, emoji: "🔊", colors: ["#f97316", "#ef4444"], desc: "Suya dayanıklı, 12 saat çalma süresi, güçlü bas." },
  { id: 4, name: "Mekanik Klavye RGB", category: "elektronik", price: 899.0, oldPrice: 1099.0, rating: 4.7, reviews: 489, stock: 18, emoji: "⌨️", colors: ["#14b8a6", "#0ea5e9"], desc: "Mavi switch, RGB aydınlatma, tam boy Türkçe Q düzeni." },
  { id: 5, name: "Taşınabilir Powerbank 20000mAh", category: "elektronik", price: 449.9, oldPrice: 549.9, rating: 4.5, reviews: 602, stock: 60, emoji: "🔋", colors: ["#22c55e", "#14b8a6"], desc: "Çift çıkış, 22.5W hızlı şarj, LED göstergeli." },

  // ---- Moda ----
  { id: 6, name: "Pamuklu Basic Tişört", category: "moda", price: 199.9, oldPrice: 249.9, rating: 4.2, reviews: 870, stock: 120, emoji: "👕", colors: ["#3b82f6", "#06b6d4"], desc: "%100 pamuk, rahat kesim, yıkamada formunu korur." },
  { id: 7, name: "Slim Fit Kot Pantolon", category: "moda", price: 599.0, oldPrice: 749.0, rating: 4.4, reviews: 412, stock: 55, emoji: "👖", colors: ["#1e3a8a", "#3b82f6"], desc: "Esnek kumaş, slim fit kalıp, günlük kullanıma uygun." },
  { id: 8, name: "Kışlık Mont", category: "moda", price: 1499.0, oldPrice: 1899.0, rating: 4.6, reviews: 236, stock: 20, emoji: "🧥", colors: ["#475569", "#0f172a"], desc: "Su itici yüzey, kapüşonlu, -10°C'ye kadar sıcak tutar." },
  { id: 9, name: "Spor Ayakkabı Runner", category: "moda", price: 1149.9, oldPrice: null, rating: 4.5, reviews: 698, stock: 35, emoji: "👟", colors: ["#ec4899", "#f97316"], desc: "Hafif taban, nefes alan file yüzey, günlük koşu için ideal." },
  { id: 10, name: "Deri Cüzdan", category: "moda", price: 349.0, oldPrice: 429.0, rating: 4.3, reviews: 143, stock: 48, emoji: "👛", colors: ["#92400e", "#b45309"], desc: "Hakiki deri, 8 kartlık bölme ve bozuk para gözü." },

  // ---- Ev & Yaşam ----
  { id: 11, name: "Seramik Kupa Seti (4'lü)", category: "ev", price: 279.9, oldPrice: 349.9, rating: 4.5, reviews: 190, stock: 70, emoji: "☕", colors: ["#f59e0b", "#d97706"], desc: "Bulaşık makinesinde yıkanabilir, 350 ml, 4 renk." },
  { id: 12, name: "Dekoratif Masa Lambası", category: "ev", price: 389.0, oldPrice: null, rating: 4.4, reviews: 97, stock: 30, emoji: "💡", colors: ["#fbbf24", "#f97316"], desc: "Dokunmatik, 3 ışık tonu, USB şarjlı." },
  { id: 13, name: "Yün Battaniye", category: "ev", price: 459.9, oldPrice: 559.9, rating: 4.7, reviews: 301, stock: 26, emoji: "🛋️", colors: ["#a855f7", "#ec4899"], desc: "Yumuşak dokulu, 150x200 cm, makinede yıkanabilir." },
  { id: 14, name: "Cam Saklama Kabı Seti", category: "ev", price: 329.0, oldPrice: 399.0, rating: 4.6, reviews: 254, stock: 44, emoji: "🥣", colors: ["#10b981", "#14b8a6"], desc: "Kapaklı, mikrodalga ve fırın uyumlu, 6 parça." },
  { id: 15, name: "Akıllı Robot Süpürge", category: "ev", price: 5499.0, oldPrice: 6499.0, rating: 4.5, reviews: 118, stock: 8, emoji: "🤖", colors: ["#64748b", "#334155"], desc: "Haritalama, uygulama kontrolü, otomatik şarj istasyonu." },

  // ---- Spor & Outdoor ----
  { id: 16, name: "Yoga Matı", category: "spor", price: 249.9, oldPrice: 299.9, rating: 4.5, reviews: 376, stock: 90, emoji: "🧘", colors: ["#84cc16", "#22c55e"], desc: "6 mm kalınlık, kaymaz yüzey, taşıma askılı." },
  { id: 17, name: "Ayarlanabilir Dambıl Seti", category: "spor", price: 1299.0, oldPrice: 1599.0, rating: 4.6, reviews: 164, stock: 15, emoji: "🏋️", colors: ["#ef4444", "#b91c1c"], desc: "2-20 kg ayarlanabilir, çift dambıl, kolay kilit sistemi." },
  { id: 18, name: "2 Kişilik Kamp Çadırı", category: "spor", price: 1749.9, oldPrice: null, rating: 4.4, reviews: 88, stock: 14, emoji: "⛺", colors: ["#16a34a", "#065f46"], desc: "Su geçirmez, kolay kurulum, taşıma çantalı." },
  { id: 19, name: "Paslanmaz Çelik Termos 1L", category: "spor", price: 319.9, oldPrice: 379.9, rating: 4.7, reviews: 523, stock: 65, emoji: "🥤", colors: ["#06b6d4", "#0ea5e9"], desc: "24 saat sıcak, 48 saat soğuk tutar, sızdırmaz kapak." },
  { id: 20, name: "Trekking Sırt Çantası 40L", category: "spor", price: 899.0, oldPrice: 1099.0, rating: 4.5, reviews: 201, stock: 22, emoji: "🎒", colors: ["#f97316", "#ea580c"], desc: "Ergonomik taşıma sistemi, yağmurluk dahil, 40 litre." },

  // ---- Kitap & Hobi ----
  { id: 21, name: "Yazılım Test Mühendisliği Kitabı", category: "kitap", price: 189.0, oldPrice: 229.0, rating: 4.8, reviews: 76, stock: 50, emoji: "📘", colors: ["#2563eb", "#1d4ed8"], desc: "Test senaryoları, otomasyon ve kalite süreçleri üzerine kapsamlı rehber." },
  { id: 22, name: "Roman Seti (3'lü)", category: "kitap", price: 239.9, oldPrice: 299.9, rating: 4.6, reviews: 312, stock: 38, emoji: "📖", colors: ["#9333ea", "#7e22ce"], desc: "Çağdaş edebiyattan seçilmiş üç roman." },
  { id: 23, name: "Sulu Boya Seti 24 Renk", category: "kitap", price: 159.9, oldPrice: null, rating: 4.4, reviews: 129, stock: 80, emoji: "🎨", colors: ["#ec4899", "#f43f5e"], desc: "Profesyonel pigmentler, 2 fırça hediyeli." },
  { id: 24, name: "1000 Parça Puzzle", category: "kitap", price: 219.0, oldPrice: 259.0, rating: 4.5, reviews: 144, stock: 33, emoji: "🧩", colors: ["#eab308", "#f59e0b"], desc: "Kaliteli karton, İstanbul manzaralı, 68x48 cm." },
  { id: 25, name: "Akustik Gitar Başlangıç Seti", category: "kitap", price: 1899.0, oldPrice: 2299.0, rating: 4.3, reviews: 67, stock: 10, emoji: "🎸", colors: ["#b45309", "#78350f"], desc: "Çanta, tuner, pena ve yedek tel hediyeli." },
];
