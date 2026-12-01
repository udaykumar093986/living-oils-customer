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

const PRESET_IMAGES = [
  { label: "Coconut", src: "assets/coconut-product.jpg" },
  { label: "Groundnut", src: "assets/groundnut-product.jpg" },
  { label: "Black Sesame", src: "assets/black-sesame-product.jpg" },
  { label: "White Sesame", src: "assets/white-sesame-product.jpg" },
  { label: "Sunflower", src: "assets/sunflower-product.jpg" },
  { label: "Kuridi", src: "assets/kuridi-coconut-photo.jpg" },
  { label: "Oil Bottle", src: "assets/oil-bottle.svg" }
];

const CATALOG_CACHE_KEY = "living_oils_catalog_v1";
const CART_KEY = "living_oils_cart_v1";
const LARGE_IMAGE_BYTES = 300 * 1024;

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

// Price lookup that the database rules use to check order prices (see database.rules.json).
function buildPriceIndex(list) {
  const index = {};
  list.forEach(p => {
    index[p.id] = {};
    Object.entries(p.prices).forEach(([size, price]) => { if (price > 0) index[p.id]["ml" + Number(size)] = Number(price); });
  });
  return index;
}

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
    const priceTag = `<span class="price-tag price-tag-inline" data-card-price="${id}">${money(packPrice(p, defaultSize))} · ${productPackLabel(p, defaultSize)}</span>`;

    const adminEditButton = isAdminLoggedIn() ? `
      <div class="product-card-admin-bar">
        <span style="font-size: 10.5px; color: var(--teal-dark); font-weight: 750;">Admin Mode</span>
        <button type="button" class="quick-edit-price-btn" data-edit-product="${id}">✏️ Edit Price</button>
      </div>` : "";

    return `<article class="product-card">
      <div class="product-art">
        <img class="product-image-contain" src="${escapeHtml(p.image)}" alt="${en}" loading="lazy" decoding="async" width="480" height="640">
      </div>
      <div class="product-info">
        <span class="product-en">${en}</span>${p.popular ? '<span class="badge-popular badge-inline">★ Popular</span>' : ""}
        <h3 lang="te">${escapeHtml(p.name)}</h3>
        ${priceTag}
        <p>${escapeHtml(p.desc || "")}</p>
        <label class="size-label" for="size-${id}">Pack size</label>
        <select class="size-select" id="size-${id}" data-size="${id}" aria-label="Choose pack size for ${en}">
          ${sizes.map(s => `<option value="${s}"${s === defaultSize ? " selected" : ""}>${productPackLabel(p, s)} — ${money(packPrice(p, s))}</option>`).join("")}
        </select>
        <div class="product-bottom">
          <button class="add-btn" type="button" data-add="${id}" aria-label="Add ${en} to cart">＋ Add to cart</button>
        </div>
        ${adminEditButton}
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
  priceTag.textContent = `${money(packPrice(product, ml))} · ${productPackLabel(product, ml)}`;
});

grid.addEventListener("click", e => {
  const editBtn = e.target.closest("[data-edit-product]");
  if (editBtn) {
    openAdminManageModal();
    switchAdminTab("prices");
    const targetCard = [...document.querySelectorAll("[data-admin-card]")].find(el => el.dataset.adminCard === editBtn.dataset.editProduct);
    if (targetCard) {
      targetCard.scrollIntoView({ behavior: "smooth", block: "center" });
      targetCard.style.borderColor = "var(--teal)";
    }
    return;
  }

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

/* ========================================================
 * ADMIN MANAGEMENT & AUTHENTICATION SYSTEM
 * Open it at https://www.livingoils.in/#admin
 * ======================================================== */

let adminSignedIn = false;

function isAdminLoggedIn() {
  return adminSignedIn;
}

function setAdminLoggedIn(status) {
  adminSignedIn = !!status;
  renderProducts();
}

// Firebase Auth keeps the admin signed in across reloads and signs them out on logout.
function watchAdminAuth() {
  if (typeof firebaseAuth === "undefined" || !firebaseAuth) return;
  firebaseAuth.onAuthStateChanged(user => {
    adminSignedIn = !!user;
    renderProducts();
    if (!user) closeAdminManageModal();
    else syncPriceIndex();
  });
}

let priceIndexSynced = false;
// Makes sure /priceIndex matches the catalog, so order price checks work (runs once per admin session).
async function syncPriceIndex() {
  if (priceIndexSynced || !adminSignedIn || !catalogFromServer || !firebaseDb) return;
  try {
    const snap = await firebaseDb.ref("priceIndex").once("value");
    const wanted = buildPriceIndex(products);
    if (JSON.stringify(snap.val()) !== JSON.stringify(wanted)) await firebaseDb.ref("priceIndex").set(wanted);
    priceIndexSynced = true;
  } catch (err) {
    console.warn("Could not sync price index:", err);
  }
}

async function saveProductsToSystem(updatedProducts) {
  products = updatedProducts;
  renderProducts();
  renderCart();
  renderAdminProductList();

  if (typeof isFirebaseReady === "undefined" || !isFirebaseReady || !firebaseDb) {
    showToast("Not connected to the database. Changes were not saved.");
    return false;
  }
  try {
    // Products and the price lookup are written together so they never disagree.
    await firebaseDb.ref().update({ products: products, priceIndex: buildPriceIndex(products) });
    return true;
  } catch (err) {
    console.error("Could not save products to Firebase:", err);
    showToast("Could not save changes. Check your connection and database rules.");
    return false;
  }
}

// Shrinks uploaded photos in the browser (max 600px, WebP/JPEG) so they don't slow down the store.
function compressImage(file, maxSize = 600) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      let data = canvas.toDataURL("image/webp", 0.8);
      if (!data.startsWith("data:image/webp")) data = canvas.toDataURL("image/jpeg", 0.82);
      resolve(data);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not read image")); };
    img.src = url;
  });
}

const formatBytes = n => n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`;

// Modals
const adminLoginModal = document.querySelector("#adminLoginModal");
const adminManageModal = document.querySelector("#adminManageModal");
const adminLoginForm = document.querySelector("#adminLoginForm");
const adminPasswordInput = document.querySelector("#adminPasswordInput");
const adminLoginError = document.querySelector("#adminLoginError");
const toggleAdminPwdBtn = document.querySelector("#toggleAdminPwdBtn");
const adminLogoutBtn = document.querySelector("#adminLogoutBtn");
const adminProductListEl = document.querySelector("#adminProductList");
const adminAddProductForm = document.querySelector("#adminAddProductForm");
const presetPickerEl = document.querySelector("#presetPicker");
const newProdFileInput = document.querySelector("#newProdFileInput");
const uploadFileName = document.querySelector("#uploadFileName");
const saveAllPricesBtn = document.querySelector("#saveAllPricesBtn");
const resetProductsBtn = document.querySelector("#resetProductsBtn");
const adminChangePasswordForm = document.querySelector("#adminChangePasswordForm");

function openAdmin() {
  if (isCartOpen()) closeCart();
  if (isAdminLoggedIn()) openAdminManageModal();
  else openAdminLoginModal();
}

function openAdminLoginModal() {
  if (!adminLoginModal) return;
  adminLoginError.style.display = "none";
  adminPasswordInput.value = "";
  adminLoginModal.setAttribute("aria-hidden", "false");
  setTimeout(() => document.querySelector("#adminEmailInput")?.focus(), 50);
}

function leaveAdminHash() {
  if (location.hash === "#admin") history.replaceState(null, "", "#products");
}

function closeAdminLoginModal() {
  if (!adminLoginModal) return;
  adminLoginModal.setAttribute("aria-hidden", "true");
  leaveAdminHash();
}

function openAdminManageModal() {
  if (!adminManageModal) return;
  adminManageModal.setAttribute("aria-hidden", "false");
  renderAdminProductList();
  renderPresetPicker();
}

function closeAdminManageModal() {
  if (!adminManageModal) return;
  adminManageModal.setAttribute("aria-hidden", "true");
  leaveAdminHash();
}

document.querySelector("#closeAdminLoginModal")?.addEventListener("click", closeAdminLoginModal);
document.querySelector("#closeAdminManageModal")?.addEventListener("click", closeAdminManageModal);
adminLoginModal?.addEventListener("click", e => { if (e.target.id === "adminLoginModal") closeAdminLoginModal(); });
adminManageModal?.addEventListener("click", e => { if (e.target.id === "adminManageModal") closeAdminManageModal(); });

document.addEventListener("keydown", e => {
  if (e.key === "Escape") {
    if (adminLoginModal?.getAttribute("aria-hidden") === "false") closeAdminLoginModal();
    if (adminManageModal?.getAttribute("aria-hidden") === "false") closeAdminManageModal();
  }
});

if (toggleAdminPwdBtn) {
  toggleAdminPwdBtn.addEventListener("click", () => {
    const isPassword = adminPasswordInput.type === "password";
    adminPasswordInput.type = isPassword ? "text" : "password";
    toggleAdminPwdBtn.textContent = isPassword ? "🙈" : "👁️";
  });
}

if (adminLoginForm) {
  adminLoginForm.addEventListener("submit", async e => {
    e.preventDefault();
    const email = document.querySelector("#adminEmailInput").value.trim();
    const entered = adminPasswordInput.value;
    if (!firebaseAuth) {
      adminLoginError.textContent = "Sign-in is unavailable. Check your connection.";
      adminLoginError.style.display = "block";
      return;
    }
    try {
      await firebaseAuth.signInWithEmailAndPassword(email, entered);
      adminLoginError.style.display = "none";
      adminLoginModal.setAttribute("aria-hidden", "true");
      openAdminManageModal();
      showToast("Welcome, Admin! 🔓");
    } catch (err) {
      adminLoginError.textContent = "Incorrect email or password. Please try again.";
      adminLoginError.style.display = "block";
      adminPasswordInput.select();
    }
  });
}

if (adminLogoutBtn) {
  adminLogoutBtn.addEventListener("click", async () => {
    try { await firebaseAuth?.signOut(); } catch (err) { console.error(err); }
    priceIndexSynced = false;
    setAdminLoggedIn(false);
    closeAdminManageModal();
    showToast("Logged out of Admin.");
  });
}

function switchAdminTab(tabKey) {
  document.querySelectorAll(".admin-tab").forEach(tab => tab.classList.toggle("active", tab.dataset.tab === tabKey));
  document.querySelectorAll(".admin-tab-content").forEach(c => c.classList.remove("active"));
  if (tabKey === "prices") {
    document.querySelector("#tabContentPrices")?.classList.add("active");
    renderAdminProductList();
  } else if (tabKey === "add") {
    document.querySelector("#tabContentAdd")?.classList.add("active");
  } else if (tabKey === "settings") {
    document.querySelector("#tabContentSettings")?.classList.add("active");
  }
}
document.querySelectorAll(".admin-tab").forEach(tab => tab.addEventListener("click", () => switchAdminTab(tab.dataset.tab)));

function renderPresetPicker() {
  if (!presetPickerEl) return;
  const currentVal = document.querySelector("#newProdImage")?.value;
  presetPickerEl.innerHTML = PRESET_IMAGES.map(img => `
    <button type="button" class="preset-thumb-btn ${currentVal === img.src ? "selected" : ""}" data-preset-src="${escapeHtml(img.src)}">
      <img src="${escapeHtml(img.src)}" alt="${escapeHtml(img.label)}">
      <span>${escapeHtml(img.label)}</span>
    </button>
  `).join("");

  presetPickerEl.querySelectorAll(".preset-thumb-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      presetPickerEl.querySelectorAll(".preset-thumb-btn").forEach(b => b.classList.remove("selected"));
      btn.classList.add("selected");
      document.querySelector("#newProdImage").value = btn.dataset.presetSrc;
      if (uploadFileName) uploadFileName.textContent = "";
    });
  });
}

if (newProdFileInput) {
  newProdFileInput.addEventListener("change", async e => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    try {
      const data = await compressImage(file);
      document.querySelector("#newProdImage").value = data;
      if (uploadFileName) uploadFileName.textContent = `${file.name} (shrunk to ${formatBytes(data.length)})`;
      presetPickerEl?.querySelectorAll(".preset-thumb-btn").forEach(b => b.classList.remove("selected"));
    } catch (err) {
      alert("Could not read that image. Please try a JPG or PNG photo.");
    }
  });
}

function renderAdminProductList() {
  if (!adminProductListEl) return;

  adminProductListEl.innerHTML = products.map(p => {
    const id = escapeHtml(p.id);
    const unit = unitOf(p);
    const imageBytes = String(p.image || "").startsWith("data:") ? p.image.length : 0;
    const heavyWarning = imageBytes > LARGE_IMAGE_BYTES
      ? `<div class="admin-warning">⚠️ This photo is ${formatBytes(imageBytes)} and slows the store down for every visitor. Click “Replace photo” and upload it again: it will be shrunk automatically.</div>`
      : "";
    return `
      <div class="admin-prod-card" data-admin-card="${id}">
        <div class="admin-prod-head">
          <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.en)}" class="admin-prod-thumb">
          <div class="admin-prod-titles">
            <h4>${escapeHtml(p.name)} (${escapeHtml(p.en)})</h4>
            <small>${escapeHtml(p.desc || "Cold-pressed natural oil.")}</small>
          </div>
          <button type="button" class="btn-danger" data-delete-prod="${id}" title="Remove product">🗑️ Delete</button>
        </div>
        ${heavyWarning}
        <div style="display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;">
          <span style="font-size: 11px; font-weight: 750; color: var(--teal-dark); text-transform: uppercase; letter-spacing: 0.5px;">Pack Prices:</span>
          <label style="font-size:12px; font-weight:650; display:flex; align-items:center; gap:6px;">Sold by
            <select data-unit-prod="${id}" class="admin-unit-select">
              <option value="ml"${unit === "ml" ? " selected" : ""}>volume (ml / litre)</option>
              <option value="g"${unit === "g" ? " selected" : ""}>weight (g / kg)</option>
            </select>
          </label>
        </div>
        <div class="admin-prices-row">
          ${sizesOf(p).map(ml => `
            <div class="admin-price-item">
              <label>${packLabel(ml, unit)}</label>
              <div class="rupee-input-wrapper">
                <span class="rupee-sym">₹</span>
                <input type="number" min="0" data-prod-id="${id}" data-prod-ml="${ml}" value="${p.prices[ml] ?? ""}" placeholder="Price">
              </div>
            </div>
          `).join("")}
        </div>
        <div class="admin-prod-actions">
          <label class="btn-subtle" style="cursor:pointer;">🖼️ Replace photo<input type="file" accept="image/*" data-photo-prod="${id}" hidden></label>
          <button type="button" class="btn-subtle" data-add-size="${id}">＋ Add Pack Size</button>
          <button type="button" class="btn-save-prod" data-save-prod="${id}">💾 Save Prices</button>
        </div>
      </div>
    `;
  }).join("") || '<p style="text-align:center; color:var(--muted); padding:20px;">No products found in store catalog.</p>';
}

function readPricesFromInputs(prodId) {
  const newPrices = {};
  adminProductListEl.querySelectorAll("input[data-prod-id]").forEach(inp => {
    if (inp.dataset.prodId !== prodId) return;
    const ml = Number(inp.dataset.prodMl);
    const val = Number(inp.value.trim());
    if (ml && val > 0) newPrices[ml] = val;
  });
  return newPrices;
}
function readUnitFromInput(prodId) {
  return [...adminProductListEl.querySelectorAll("[data-unit-prod]")].find(s => s.dataset.unitProd === prodId)?.value;
}

// One delegated listener for every admin product card button.
adminProductListEl?.addEventListener("click", e => {
  const saveBtn = e.target.closest("[data-save-prod]");
  if (saveBtn) {
    const prodId = saveBtn.dataset.saveProd;
    const product = products.find(item => item.id === prodId);
    if (!product) return;
    const newPrices = readPricesFromInputs(prodId);
    if (!Object.keys(newPrices).length) {
      showToast("Please enter at least one valid price.");
      return;
    }
    product.prices = newPrices;
    product.unit = readUnitFromInput(prodId) || unitOf(product);
    saveProductsToSystem(products).then(ok => { if (ok) showToast(`Prices updated for ${product.en}! 💰`); });
    return;
  }

  const sizeBtn = e.target.closest("[data-add-size]");
  if (sizeBtn) {
    const product = products.find(item => item.id === sizeBtn.dataset.addSize);
    if (!product) return;
    const unit = unitOf(product);
    const inputSize = prompt(`Enter pack size in ${unit} (e.g. 200, 750, 2000, 5000):`, "200");
    if (!inputSize) return;
    const ml = Number(inputSize);
    if (!ml || ml <= 0) { alert(`Please enter a valid positive number for pack size in ${unit}.`); return; }
    if (product.prices[ml]) { alert("This pack size already exists."); return; }
    const inputPrice = prompt(`Enter price in ₹ for ${packLabel(ml, unit)}:`, "100");
    if (!inputPrice) return;
    const price = Number(inputPrice);
    if (!price || price <= 0) { alert("Please enter a valid price in ₹."); return; }
    product.prices[ml] = price;
    saveProductsToSystem(products).then(ok => { if (ok) showToast(`Added ${packLabel(ml, unit)} size to ${product.en}`); });
    return;
  }

  const delBtn = e.target.closest("[data-delete-prod]");
  if (delBtn) {
    const product = products.find(item => item.id === delBtn.dataset.deleteProd);
    if (!product) return;
    if (confirm(`Are you sure you want to delete "${product.en}" from the store catalog?`)) {
      products = products.filter(item => item.id !== product.id);
      saveProductsToSystem(products).then(ok => { if (ok) showToast(`Deleted ${product.en} from store.`); });
    }
  }
});

adminProductListEl?.addEventListener("change", async e => {
  const input = e.target.closest("[data-photo-prod]");
  if (!input) return;
  const file = input.files && input.files[0];
  const product = products.find(item => item.id === input.dataset.photoProd);
  if (!file || !product) return;
  try {
    product.image = await compressImage(file);
    const ok = await saveProductsToSystem(products);
    if (ok) showToast(`New photo saved for ${product.en} (${formatBytes(product.image.length)}).`);
  } catch (err) {
    alert("Could not read that image. Please try a JPG or PNG photo.");
  }
});

if (saveAllPricesBtn) {
  saveAllPricesBtn.addEventListener("click", () => {
    products.forEach(p => {
      const newPrices = readPricesFromInputs(p.id);
      if (Object.keys(newPrices).length > 0) p.prices = newPrices;
      p.unit = readUnitFromInput(p.id) || unitOf(p);
    });
    saveProductsToSystem(products).then(ok => { if (ok) showToast("All product prices updated successfully! 💾"); });
  });
}

if (adminAddProductForm) {
  adminAddProductForm.addEventListener("submit", e => {
    e.preventDefault();
    const en = document.querySelector("#newProdEn").value.trim();
    const name = document.querySelector("#newProdName").value.trim();
    const desc = document.querySelector("#newProdDesc").value.trim();
    const imgUrl = document.querySelector("#newProdImage").value.trim() || "assets/oil-bottle.svg";
    const popular = document.querySelector("#newProdPopular").checked;
    const unit = document.querySelector("#newProdUnit")?.value === "g" ? "g" : "ml";

    const prices = {};
    [1000, 500, 250].forEach(size => {
      const v = Number(document.querySelector(`#newPrice${size}`).value.trim());
      if (v > 0) prices[size] = v;
    });
    if (!Object.keys(prices).length) {
      alert("Please enter a valid price for at least one pack size.");
      return;
    }

    const id = en.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") + "-" + Math.floor(100 + Math.random() * 900);
    products.push({ id, name, en, desc: desc || `Living Oils ${en.toLowerCase()}.`, image: imgUrl, prices, popular, unit });
    saveProductsToSystem(products).then(ok => { if (ok) showToast(`✨ ${en} added to store catalog!`); });

    adminAddProductForm.reset();
    if (uploadFileName) uploadFileName.textContent = "";
    document.querySelector("#newProdImage").value = "assets/coconut-product.jpg";
    switchAdminTab("prices");
  });
}

if (adminChangePasswordForm) {
  adminChangePasswordForm.addEventListener("submit", async e => {
    e.preventDefault();
    const cur = document.querySelector("#currentAdminPwd").value;
    const nxt = document.querySelector("#newAdminPwd").value;
    const user = firebaseAuth?.currentUser;
    if (!user) { alert("Please sign in again."); return; }
    if (nxt.length < 8) { alert("New password must be at least 8 characters."); return; }
    try {
      const cred = firebase.auth.EmailAuthProvider.credential(user.email, cur);
      await user.reauthenticateWithCredential(cred);
      await user.updatePassword(nxt);
      adminChangePasswordForm.reset();
      showToast("Admin password updated successfully! 🔑");
    } catch (err) {
      alert("Could not update password. Check your current password.");
    }
  });
}

if (resetProductsBtn) {
  resetProductsBtn.addEventListener("click", () => {
    if (confirm("Reset the product catalog to the original 6 default products? Custom products will be removed.")) {
      products = JSON.parse(JSON.stringify(DEFAULT_PRODUCTS));
      saveProductsToSystem(products).then(ok => { if (ok) showToast("Store catalog reset to default products. ↺"); });
    }
  });
}

/* ---------- Live catalog ---------- */

let catalogFromServer = false;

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
  const editing = adminProductListEl?.contains(document.activeElement);
  if (adminManageModal?.getAttribute("aria-hidden") === "false" && !editing) renderAdminProductList();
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
    catalogFromServer = true;
    if (list.length) storageSet(CATALOG_CACHE_KEY, list);
    applyCatalog(list.length ? list : products);
    syncPriceIndex();
  }, err => {
    console.warn("Could not read products from Firebase:", err);
    if (!catalogReady) applyCatalog(products);
  });
}

/* ---------- Pages (hash routing) ---------- */

const PAGES = ["about", "contact", "privacy"];

function showPage() {
  const id = location.hash.replace("#", "");
  if (id === "admin") { openAdmin(); }
  const page = PAGES.includes(id) ? id : "products";
  document.querySelectorAll(".page").forEach(p => { p.hidden = p.dataset.page !== page; });
  document.querySelectorAll(".tab-link").forEach(a => {
    const on = a.dataset.page === page;
    a.classList.toggle("active", on);
    if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  document.querySelectorAll(".bottom-nav-btn").forEach(a => {
    const h = a.getAttribute("href");
    if (h) a.classList.toggle("active", h === "#" + page);
  });
  if (id === "shop" || id === "faq") {
    document.querySelector(id === "shop" ? "#products" : "#faq")?.scrollIntoView({ behavior: "smooth" });
  } else if (id !== "admin") {
    window.scrollTo({ top: 0 });
  }
}
window.addEventListener("hashchange", showPage);

window.addEventListener("DOMContentLoaded", () => {
  showPage();
  subscribeToProducts();
  watchAdminAuth();
});

// Initialize storefront
renderProducts();
renderCart();
if (catalogReady) updateProductSchema();

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
