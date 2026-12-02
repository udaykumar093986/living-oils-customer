// Replace with the store's WhatsApp number, including country code, without + or spaces.
const WHATSAPP_NUMBER = "919676274545";
const SITE_URL = "https://www.livingoils.in/";

// Fallback catalog, used only if the live catalog (Firebase) and the saved copy are both unavailable.
const DEFAULT_PRODUCTS = [
 {id:"coconut",name:"కొబ్బరి నూనె",en:"Coconut Oil",prices:{1000:520,500:250,250:130},popular:true,desc:"Living Oils cold-pressed coconut oil.",image:"assets/coconut-product.jpg"},
 {id:"groundnut",name:"వేరు శనగ నూనె (పల్లిలు)",en:"Groundnut Oil",prices:{1000:350,500:180},popular:true,desc:"A traditional everyday cooking oil.",image:"assets/groundnut-product.jpg"},
 {id:"black-sesame",name:"నల్ల నువ్వుల నూనె",en:"Black Sesame Seed Oil",prices:{1000:480,500:250,250:140},popular:true,desc:"Wood-pressed black sesame seed oil.",image:"assets/black-sesame-product.jpg"},
 {id:"white-sesame",name:"తెల్ల నువ్వుల నూనె",en:"White Sesame Seed Oil",prices:{1000:480,500:250,250:140},popular:false,desc:"Wood-pressed white sesame seed oil.",image:"assets/white-sesame-product.jpg"},
 {id:"sunflower",name:"సన్‌ఫ్లవర్ నూనె",en:"Sunflower Oil",prices:{1000:500,500:250},popular:false,desc:"Living Oils cold-pressed sunflower oil.",image:"assets/sunflower-product.jpg"},
 {id:"kuridi-coconut",name:"కురిడి కొబ్బరి నూనె",en:"Kuridi Coconut Oil",prices:{1000:780,500:400,250:250},popular:false,desc:"Traditional Kuridi coconut oil.",image:"assets/kuridi-coconut-photo.jpg"}
];

// Products, prices and photos are managed in the admin app: admin.html (livingoils.in/#admin redirects there).

const CATALOG_CACHE_KEY = "living_oils_catalog_v1";
const CART_KEY = "living_oils_cart_v1";

/* ---------- Small helpers ---------- */

const escapeHtml = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function storageGet(key) {
  try { return JSON.parse(localStorage.getItem(key) || "null"); } catch (e) { return null; }
}
function storageSet(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* storage full or blocked: ignore */ }
}

// Firebase may return arrays as objects; normalise to a clean product list.
function normalizeProducts(data) {
  const list = Array.isArray(data) ? data : Object.values(data || {});
  return list.filter(p => p && p.id && p.en && p.prices && typeof p.prices === "object");
}

// Products are sold by volume (ml) or by weight (g). Honey defaults to grams until the admin sets a unit.
const unitOf = p => (p && p.unit) || (p && /honey/i.test(p.en || "") ? "g" : "ml");
const packLabel = (size, unit = "ml") => {
  if (unit === "g") return size >= 1000 && size % 1000 === 0 ? `${size / 1000} kg` : `${size} g`;
  return size >= 1000 && size % 1000 === 0 ? `${size / 1000} litre` : `${size} ml`;
};
const productPackLabel = (p, size) => packLabel(size, unitOf(p));
const packPrice = (product, size) => product.prices[size] ?? null;
const sizesOf = p => Object.keys(p.prices).map(Number).filter(n => n > 0).sort((a, b) => a - b);
const defaultSizeOf = p => { const s = sizesOf(p); return s.includes(1000) ? 1000 : (s.length ? s[s.length - 1] : 1000); };
const startingPrice = p => {
  const values = Object.values(p.prices).filter(v => v > 0);
  return values.length ? Math.min(...values) : Infinity;
};
const money = n => n == null ? "Price on request" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);

/* ---------- Catalog state ---------- */

const cachedCatalog = normalizeProducts(storageGet(CATALOG_CACHE_KEY));
let products = cachedCatalog.length ? cachedCatalog : JSON.parse(JSON.stringify(DEFAULT_PRODUCTS));
// Show real prices straight away if we have a saved copy; otherwise show placeholders until the live catalog arrives.
let catalogReady = cachedCatalog.length > 0;

const savedCart = storageGet(CART_KEY);
const cart = savedCart && typeof savedCart === "object" ? savedCart : {};
const saveCart = () => storageSet(CART_KEY, cart);

const grid = document.querySelector("#productGrid");
const search = document.querySelector("#searchInput");
const navCount = document.querySelector("#navCount");
const headerCartCount = document.querySelector("#headerCartCount");
let filter = "all", sortMode = "featured", toastTimer;

/* ---------- Storefront rendering ---------- */

function renderSkeleton() {
  grid.innerHTML = Array.from({ length: 4 }, () => `
    <article class="product-card skeleton-card" aria-hidden="true">
      <div class="product-art skeleton"></div>
      <div class="product-info"><span class="skeleton skeleton-line short"></span><span class="skeleton skeleton-line"></span><span class="skeleton skeleton-line pill"></span><span class="skeleton skeleton-line"></span><span class="skeleton skeleton-line btn"></span></div>
    </article>`).join("");
  const countEl = document.querySelector("#resultCount");
  if (countEl) countEl.textContent = "Loading today's prices…";
}

function renderProducts() {
  if (!catalogReady) { renderSkeleton(); return; }
  const q = search.value.trim().toLowerCase();
  const shown = products.filter(p => (filter !== "popular" || p.popular) && (!q || (p.name + " " + p.en + " " + (p.desc || "")).toLowerCase().includes(q)));
  const clearBtn = document.querySelector("#searchClear");
  if (clearBtn) clearBtn.hidden = !search.value;
  const sorters = {
    "price-asc": (a, b) => startingPrice(a) - startingPrice(b),
    "price-desc": (a, b) => startingPrice(b) - startingPrice(a),
    "name-asc": (a, b) => a.en.localeCompare(b.en),
    "name-desc": (a, b) => b.en.localeCompare(a.en)
  };
  if (sorters[sortMode]) shown.sort(sorters[sortMode]);
  const countEl = document.querySelector("#resultCount");
  if (countEl) countEl.textContent = `Showing ${shown.length} ${shown.length === 1 ? "product" : "products"}`;

  grid.innerHTML = shown.map(p => {
    const id = escapeHtml(p.id), en = escapeHtml(p.en);
    const sizes = sizesOf(p);
    const defaultSize = defaultSizeOf(p);
    // The price lives on the Add button and follows the selected pack size.
    // Pack size + button sit at the bottom of the card so every card's button lines up.
    return `<article class="product-card">
      <div class="product-art">
        <img class="product-image-contain" src="${escapeHtml(p.image)}" alt="${en}" loading="lazy" decoding="async" width="480" height="640">
      </div>
      <div class="product-info">
        <div class="product-meta"><span class="product-en">${en}</span>${p.popular ? '<span class="badge-popular badge-inline">★ Popular</span>' : ""}</div>
        <h3 lang="te">${escapeHtml(p.name)}</h3>
        <p>${escapeHtml(p.desc || "")}</p>
        <div class="product-bottom">
          <label class="size-label" for="size-${id}">Pack size</label>
          <select class="size-select" id="size-${id}" data-size="${id}" aria-label="Choose pack size for ${en}">
            ${sizes.map(s => `<option value="${s}"${s === defaultSize ? " selected" : ""}>${productPackLabel(p, s)} — ${money(packPrice(p, s))}</option>`).join("")}
          </select>
          <button class="add-btn" type="button" data-add="${id}" aria-label="Add ${en} to cart"><span>＋ Add</span><span class="add-price" data-card-price="${id}">${money(packPrice(p, defaultSize))}</span></button>
        </div>
      </div>
    </article>`;
  }).join("") || '<p class="empty-state">No products found. Try another search.</p>';
}

function updateProductSchema() {
  const el = document.querySelector("#productSchema");
  if (!el || !catalogReady) return;
  const toAbsolute = src => src && !src.startsWith("data:") ? new URL(src, SITE_URL).href : undefined;
  const schema = {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: products.map((p, i) => {
      const prices = Object.values(p.prices).filter(v => v > 0);
      return {
        "@type": "ListItem",
        position: i + 1,
        item: {
          "@type": "Product",
          name: `${p.en} (${p.name})`,
          description: p.desc || p.en,
          image: toAbsolute(p.image),
          brand: { "@type": "Brand", name: "Living Oils" },
          offers: {
            "@type": "AggregateOffer",
            priceCurrency: "INR",
            lowPrice: Math.min(...prices),
            highPrice: Math.max(...prices),
            offerCount: prices.length,
            availability: "https://schema.org/InStock",
            seller: { "@type": "LocalBusiness", name: "Living Oils" }
          }
        }
      };
    })
  };
  el.textContent = JSON.stringify(schema);
}

function showToast(t) {
  const el = document.querySelector("#toast");
  el.textContent = t;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2400);
}

function count() {
  return getOrderEntries().reduce((a, p) => a + p.qty, 0);
}

function getOrderEntries() {
  return Object.entries(cart).filter(([, qty]) => qty > 0).map(([key, qty]) => {
    const [id, sizeText] = key.split("__");
    const product = products.find(p => p.id === id);
    const ml = Number(sizeText);
    if (!product || packPrice(product, ml) == null) return null;
    return { ...product, ml, qty, key, selectedPrice: packPrice(product, ml) };
  }).filter(Boolean);
}

function renderCart() {
  const entries = getOrderEntries();

  document.querySelector("#cartItems").innerHTML = entries.length ? entries.map(p => `
    <div class="cart-row">
      <div>
        <h4 lang="te">${escapeHtml(p.name)}</h4>
        <small>${escapeHtml(p.en)} · ${productPackLabel(p, p.ml)} · ${money(p.selectedPrice)}</small>
        <div class="qty">
          <button data-qty="${escapeHtml(p.key)}" data-delta="-1" aria-label="Decrease quantity of ${escapeHtml(p.en)}">−</button>
          <b>${p.qty}</b>
          <button data-qty="${escapeHtml(p.key)}" data-delta="1" aria-label="Increase quantity of ${escapeHtml(p.en)}">+</button>
        </div>
      </div>
      <div class="cart-price">${money(p.selectedPrice * p.qty)}</div>
    </div>`).join("") : '<div class="empty">Your cart is empty.<br><br>Choose a product, pack size and quantity to get started.</div>';

  const total = entries.reduce((s, p) => s + p.selectedPrice * p.qty, 0);
  document.querySelector("#cartTotal").textContent = money(total);
  const itemCount = count();
  if (navCount) navCount.textContent = itemCount;
  if (headerCartCount) headerCartCount.textContent = itemCount;
  const label = `View shopping cart, ${itemCount} ${itemCount === 1 ? "item" : "items"}`;
  document.querySelector("#headerCart")?.setAttribute("aria-label", label);
  document.querySelector("#cartNav")?.setAttribute("aria-label", label);
  document.querySelector("#checkoutBtn").disabled = !entries.length;
}

function isCartOpen() {
  return document.body.classList.contains("cart-open");
}
function openCart() {
  document.body.classList.add("cart-open");
  document.querySelector("#cartPanel").setAttribute("aria-hidden", "false");
  renderCart();
}
function closeCart() {
  document.body.classList.remove("cart-open");
  document.querySelector("#cartPanel").setAttribute("aria-hidden", "true");
}
function toggleCart() {
  if (isCartOpen()) closeCart(); else openCart();
}

/* ---------- Storefront events ---------- */

grid.addEventListener("change", e => {
  const select = e.target.closest("[data-size]");
  if (!select) return;
  const product = products.find(p => p.id === select.dataset.size);
  const priceTag = [...grid.querySelectorAll("[data-card-price]")].find(el => el.dataset.cardPrice === select.dataset.size);
  if (!product || !priceTag) return;
  const ml = Number(select.value);
  priceTag.textContent = money(packPrice(product, ml));
});

grid.addEventListener("click", e => {
  const b = e.target.closest("[data-add]");
  if (!b) return;
  const id = b.dataset.add;
  const product = products.find(p => p.id === id);
  if (!product) return;
  const select = [...grid.querySelectorAll("[data-size]")].find(el => el.dataset.size === id);
  const ml = Number(select?.value || defaultSizeOf(product));
  const key = `${id}__${ml}`;
  cart[key] = (cart[key] || 0) + 1;
  saveCart();
  renderCart();
  showToast(`✓ ${product.en} (${productPackLabel(product, ml)}) added to cart`);
});

document.querySelector("#cartItems").addEventListener("click", e => {
  const b = e.target.closest("[data-qty]");
  if (!b) return;
  const key = b.dataset.qty;
  cart[key] = (cart[key] || 0) + Number(b.dataset.delta);
  if (cart[key] <= 0) delete cart[key];
  saveCart();
  renderCart();
});

document.querySelector("#filters").addEventListener("click", e => {
  const b = e.target.closest("[data-filter]");
  if (!b) return;
  filter = b.dataset.filter;
  document.querySelectorAll(".filter").forEach(x => {
    const active = x === b;
    x.classList.toggle("active", active);
    x.setAttribute("aria-pressed", String(active));
  });
  renderProducts();
});

search.addEventListener("input", renderProducts);
document.querySelector("#searchClear")?.addEventListener("click", () => { search.value = ""; renderProducts(); search.focus(); });
search.addEventListener("keydown", e => { if (e.key === "Escape" && search.value) { search.value = ""; renderProducts(); } });
document.querySelector("#sortSelect")?.addEventListener("change", e => {
  sortMode = e.target.value;
  renderProducts();
});
document.querySelector("#cartNav")?.addEventListener("click", toggleCart);
document.querySelector("#headerCart")?.addEventListener("click", toggleCart);
document.querySelector("#closeCart").addEventListener("click", closeCart);
document.querySelector("#cartBackdrop").addEventListener("click", closeCart);
document.querySelectorAll(".bottom-nav a").forEach(link => {
  link.addEventListener("click", () => { if (isCartOpen()) closeCart(); });
});

/* ---------- Checkout ---------- */

const customerForm = document.querySelector("#customerDetailsForm");
const customerName = document.querySelector("#customerName");
const customerPhone = document.querySelector("#customerPhone");
const customerAddress = document.querySelector("#customerAddress");
const customerPin = document.querySelector("#customerPin");
const customerLandmark = document.querySelector("#customerLandmark");
const deliveryFields = document.querySelector("#deliveryFields");

const fulfilment = () => customerForm.querySelector('input[name="fulfilment"]:checked')?.value || "delivery";

// Accepts 98765 43210, 098765 43210, +91 98765 43210 and 91 98765 43210. Returns +91XXXXXXXXXX or null.
function normalizeIndianPhone(value) {
  let digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? "+91" + digits : null;
}

function validateCustomerForm() {
  const isDelivery = fulfilment() === "delivery";
  customerName.setCustomValidity(customerName.value.trim() ? "" : "Please enter your name.");
  customerPhone.setCustomValidity(normalizeIndianPhone(customerPhone.value) ? "" : "Enter a 10-digit mobile number, e.g. 98765 43210.");
  customerAddress.setCustomValidity(!isDelivery || customerAddress.value.trim() ? "" : "Please enter your delivery address.");
  customerPin.setCustomValidity(!isDelivery || /^\d{6}$/.test(customerPin.value.trim()) ? "" : "Enter your 6-digit PIN code.");
}

function updateFulfilmentFields() {
  const isDelivery = fulfilment() === "delivery";
  deliveryFields.hidden = !isDelivery;
  customerAddress.required = isDelivery;
  customerPin.required = isDelivery;
  validateCustomerForm();
}

[customerName, customerPhone, customerAddress, customerPin].forEach(el => el.addEventListener("input", validateCustomerForm));
customerForm.querySelectorAll('input[name="fulfilment"]').forEach(r => r.addEventListener("change", updateFulfilmentFields));

function openModal(id) {
  document.querySelector(id)?.setAttribute("aria-hidden", "false");
}
function closeModal(id) {
  document.querySelector(id)?.setAttribute("aria-hidden", "true");
}

function openCustomerModal() {
  updateFulfilmentFields();
  openModal("#customerModal");
  customerName.focus();
}
function closeCustomerModal() {
  closeModal("#customerModal");
  document.querySelector("#checkoutBtn").focus();
}

document.querySelector("#checkoutBtn").addEventListener("click", () => {
  if (!getOrderEntries().length) return;
  openCustomerModal();
});
document.querySelector("#closeCustomerModal").addEventListener("click", closeCustomerModal);

// Close any open modal by clicking its backdrop, its close button, or pressing Escape.
["#customerModal", "#orderSuccessModal", "#orderErrorModal"].forEach(id => {
  document.querySelector(id)?.addEventListener("click", e => { if (e.target.matches(id)) closeModal(id); });
});
document.querySelector("#closeSuccessBtn")?.addEventListener("click", () => closeModal("#orderSuccessModal"));
document.querySelector("#closeErrorBtn")?.addEventListener("click", () => closeModal("#orderErrorModal"));
document.addEventListener("keydown", e => {
  if (e.key !== "Escape") return;
  ["#customerModal", "#orderSuccessModal", "#orderErrorModal"].forEach(id => {
    if (document.querySelector(id)?.getAttribute("aria-hidden") === "false") closeModal(id);
  });
});

function makeOrderId(now) {
  const dateStr = now.toISOString().slice(2, 10).replace(/-/g, "");
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);
  (window.crypto || window.msCrypto).getRandomValues(bytes);
  return `LO-${dateStr}-${[...bytes].map(b => alphabet[b % alphabet.length]).join("")}`;
}

function whatsappOrderLink(order, intro) {
  const c = order.customer;
  const lines = [
    intro,
    `Order ID: ${order.id}`,
    "",
    ...order.items.map(i => `• ${i.en} ${i.packLabel} × ${i.qty} = ${money(i.lineTotal)}`),
    "",
    `Total: ${money(order.totalAmount)}`,
    `Name: ${c.name}`,
    `Phone: ${c.phone}`,
    c.fulfilment === "pickup" ? "Store pickup" : `Delivery: ${c.address}`
  ];
  return `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join("\n"))}`;
}

function withTimeout(promise, ms) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);
}

customerForm.addEventListener("submit", async e => {
  e.preventDefault();
  validateCustomerForm();
  if (!customerForm.reportValidity()) return;

  const entries = getOrderEntries();
  if (!entries.length) {
    closeCustomerModal();
    showToast("Your cart is empty.");
    return;
  }

  const submitBtn = customerForm.querySelector(".customer-submit");
  submitBtn.disabled = true;
  submitBtn.textContent = "Placing order…";

  const now = new Date();
  const isDelivery = fulfilment() === "delivery";
  const order = {
    id: makeOrderId(now),
    createdAt: now.toISOString(),
    status: "pending",
    customer: {
      name: customerName.value.trim(),
      phone: normalizeIndianPhone(customerPhone.value),
      fulfilment: isDelivery ? "delivery" : "pickup",
      // The admin app shows only "address", so PIN and landmark are included in it as well.
      address: isDelivery
        ? `${customerAddress.value.trim()}${customerLandmark.value.trim() ? ", near " + customerLandmark.value.trim() : ""} - PIN ${customerPin.value.trim()}`
        : "Store pickup",
      pinCode: isDelivery ? customerPin.value.trim() : "",
      landmark: isDelivery ? customerLandmark.value.trim() : ""
    },
    items: entries.map(p => ({
      id: p.id,
      name: p.name,
      en: p.en,
      ml: p.ml,
      mlKey: "ml" + p.ml,
      unit: unitOf(p),
      packLabel: productPackLabel(p, p.ml),
      qty: p.qty,
      unitPrice: p.selectedPrice,
      lineTotal: p.selectedPrice * p.qty
    })),
    totalAmount: entries.reduce((s, p) => s + p.selectedPrice * p.qty, 0),
    hasUnknownPrice: false,
    notes: ""
  };

  let saved = false;
  try {
    await withTimeout(saveOrderToSystem(order), 15000);
    saved = true;
  } catch (err) {
    console.error("Order could not be saved:", err);
  }

  submitBtn.disabled = false;
  submitBtn.innerHTML = "Place Order <span>✓</span>";

  if (saved) {
    Object.keys(cart).forEach(k => delete cart[k]);
    saveCart();
    renderCart();
    closeCustomerModal();
    closeCart();
    customerForm.reset();
    document.querySelector("#successOrderId").textContent = order.id;
    document.querySelector("#successOrderTotal").textContent = `Total: ${money(order.totalAmount)}`;
    document.querySelector("#successPhone").textContent = order.customer.phone;
    document.querySelector("#successWhatsApp").href = whatsappOrderLink(order, "Hi Living Oils, I just placed this order on your website:");
    openModal("#orderSuccessModal");
  } else {
    // Keep the cart so nothing is lost, and offer WhatsApp so the order still reaches the shop.
    closeCustomerModal();
    document.querySelector("#errorOrderId").textContent = order.id;
    document.querySelector("#errorWhatsApp").href = whatsappOrderLink(order, "Hi Living Oils, I'd like to place this order (the website could not send it):");
    openModal("#orderErrorModal");
  }
});

/* ---------- Live catalog ---------- */

function applyCatalog(list) {
  products = list;
  catalogReady = true;
  const selectedSizes = {};
  grid.querySelectorAll("[data-size]").forEach(s => { selectedSizes[s.dataset.size] = s.value; });
  renderProducts();
  Object.entries(selectedSizes).forEach(([id, value]) => {
    const sel = [...grid.querySelectorAll("[data-size]")].find(el => el.dataset.size === id);
    if (sel && [...sel.options].some(o => o.value === value)) {
      sel.value = value;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
  });
  renderCart();
  updateProductSchema();
}

// Every visitor sees admin changes instantly, on any device.
function subscribeToProducts() {
  // If the database can't be reached, fall back to the saved/default catalog after a few seconds.
  setTimeout(() => { if (!catalogReady) applyCatalog(products); }, 5000);
  if (typeof isFirebaseReady === "undefined" || !isFirebaseReady || !firebaseDb) {
    applyCatalog(products);
    return;
  }
  firebaseDb.ref("products").on("value", snap => {
    const list = normalizeProducts(snap.val());
    if (list.length) storageSet(CATALOG_CACHE_KEY, list);
    applyCatalog(list.length ? list : products);
  }, err => {
    console.warn("Could not read products from Firebase:", err);
    if (!catalogReady) applyCatalog(products);
  });
}

/* ---------- Pages (hash routing) ---------- */

const PAGES = ["about", "contact", "privacy"];

function showPage() {
  const id = location.hash.replace("#", "");
  if (id === "admin") { location.replace("admin.html"); return; }
  const page = PAGES.includes(id) ? id : "products";
  document.querySelectorAll(".page").forEach(p => { p.hidden = p.dataset.page !== page; });
  document.querySelectorAll(".tab-link").forEach(a => {
    const on = a.dataset.page === page;
    a.classList.toggle("active", on);
    if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  document.querySelectorAll(".bottom-nav-btn").forEach(a => {
    const h = a.getAttribute("href");
    if (h && h.startsWith("#")) a.classList.toggle("active", h === "#" + page || (page === "products" && h === "#shop"));
  });
  if (id === "shop" || id === "faq") {
    document.querySelector(id === "shop" ? "#products" : "#faq")?.scrollIntoView({ behavior: "smooth" });
  } else {
    window.scrollTo({ top: 0 });
  }
}
window.addEventListener("hashchange", showPage);

window.addEventListener("DOMContentLoaded", () => {
  showPage();
  subscribeToProducts();
});

// Initialize storefront
renderProducts();
renderCart();
if (catalogReady) updateProductSchema();

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
