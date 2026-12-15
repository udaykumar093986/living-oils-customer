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
const CUSTOMER_KEY = "living_oils_customer_v1";
const SETTINGS_CACHE_KEY = "living_oils_settings_v1";
const PAYMENT_CACHE_KEY = "living_oils_payment_v1";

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
// Sold-out pack sizes are set in the admin page (product.soldOut = { "500": true }).
const isSoldOut = (p, size) => !!(p && p.soldOut && p.soldOut[size]);
const availableSizes = p => sizesOf(p).filter(s => !isSoldOut(p, s));
const isFullySoldOut = p => availableSizes(p).length === 0;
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

// Delivery charge and minimum order, set in the admin page (/settings/delivery). All 0 = free delivery, no minimum.
let shopSettings = { deliveryCharge: 0, freeDeliveryAbove: 0, minOrder: 0, ...(storageGet(SETTINGS_CACHE_KEY) || {}) };
const num = v => Math.max(0, Number(v) || 0);
function deliveryChargeFor(subtotal, isDelivery = true) {
  const charge = num(shopSettings.deliveryCharge), freeAbove = num(shopSettings.freeDeliveryAbove);
  if (!isDelivery || !charge) return 0;
  return freeAbove && subtotal >= freeAbove ? 0 : charge;
}
const minDeliveryOrder = () => num(shopSettings.minOrder);

// UPI payments go straight to the shop's UPI ID (changeable in admin Settings → /settings/payment).
const DEFAULT_PAYMENT = { upiId: "9398149487@ptyes", payeeName: "Living Oils" };
let paymentSettings = { ...DEFAULT_PAYMENT, ...(storageGet(PAYMENT_CACHE_KEY) || {}) };
const validUpiId = id => /^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/.test(String(id || ""));
const isPhoneDevice = () => /android|iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

function upiLink(order) {
  const upiId = validUpiId(paymentSettings.upiId) ? paymentSettings.upiId : DEFAULT_PAYMENT.upiId;
  const params = [
    "pa=" + upiId,
    "pn=" + encodeURIComponent(paymentSettings.payeeName || DEFAULT_PAYMENT.payeeName),
    "am=" + Number(order.totalAmount).toFixed(2),
    "cu=INR",
    "tn=" + encodeURIComponent("Order " + order.id)
  ];
  return "upi://pay?" + params.join("&");
}

// "Pay with UPI" box: opens the customer's UPI app (GPay, PhonePe, Paytm…) with the amount filled in.
function codBoxHtml(order) {
  const pickup = order.customer?.fulfilment === "pickup";
  return `<div class="cod-box">
    <strong>💵 ${codName(pickup)}</strong>
    <span>Please keep <b>${money(order.totalAmount)}</b> ready. Pay by cash or UPI ${pickup ? "when you collect your order" : "when your order arrives"}.</span>
  </div>
  <details class="my-order-pay"><summary>Prefer to pay now with UPI?</summary>${payBoxHtml(order)}</details>`;
}

function payBoxHtml(order, headline = false) {
  const upiId = escapeHtml(validUpiId(paymentSettings.upiId) ? paymentSettings.upiId : DEFAULT_PAYMENT.upiId);
  const paidMsg = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(`Hi Living Oils, I've paid ${money(order.totalAmount)} by UPI for order ${order.id}. Screenshot attached.`)}`;
  return `<div class="pay-box">
    ${headline ? `<strong class="pay-headline">Complete your payment</strong>` : ""}
    ${isPhoneDevice()
      ? `<a class="upi-btn" href="${upiLink(order)}">Pay ${money(order.totalAmount)} with UPI</a><small class="pay-apps">Opens GPay, PhonePe, Paytm or any UPI app</small>`
      : `<p class="pay-desktop">Open any UPI app on your phone and pay <strong>${money(order.totalAmount)}</strong> to this UPI ID:</p>`}
    <div class="upi-id-row"><span>UPI ID: <strong>${upiId}</strong></span><button type="button" class="copy-upi" data-copy-upi="${upiId}">Copy</button></div>
    <a class="paid-link" href="${paidMsg}" target="_blank" rel="noopener">Paid? Send us the screenshot on WhatsApp</a>
    <small class="pay-later">${headline ? "Can't pay now? No problem, you" : "You"} can also pay by cash or UPI ${order.customer?.fulfilment === "pickup" ? "when you pick up" : "on delivery"}.</small>
  </div>`;
}

document.addEventListener("click", async e => {
  const b = e.target.closest("[data-copy-upi]");
  if (!b) return;
  try { await navigator.clipboard.writeText(b.dataset.copyUpi); showToast("UPI ID copied ✓"); }
  catch (err) { showToast("UPI ID: " + b.dataset.copyUpi); }
});

const savedCart = storageGet(CART_KEY);
const cart = savedCart && typeof savedCart === "object" ? savedCart : {};
const saveCart = () => storageSet(CART_KEY, cart);

const grid = document.querySelector("#productGrid");
const search = document.querySelector("#searchInput");
const navCount = document.querySelector("#navCount");
const headerCartCount = document.querySelector("#headerCartCount");
let filter = "all", sortMode = "featured", toastTimer;
// Pack size each customer has picked on each card, kept across re-renders and live price updates.
const selectedSize = {};
const qtyInCart = (id, size) => cart[`${id}__${size}`] || 0;
// Picked size first; otherwise a size already in the cart (so its stepper shows); otherwise 1 litre / largest.
const chosenSize = p => {
  const s = availableSizes(p);
  if (!s.length) return defaultSizeOf(p);
  if (s.includes(selectedSize[p.id])) return selectedSize[p.id];
  const inCart = s.find(size => qtyInCart(p.id, size));
  if (inCart) return inCart;
  return s.includes(1000) ? 1000 : s[s.length - 1];
};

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
  shown.sort((a, b) => isFullySoldOut(a) - isFullySoldOut(b)); // out-of-stock products go last

  const countEl = document.querySelector("#resultCount");
  if (countEl) countEl.textContent = `Showing ${shown.length} ${shown.length === 1 ? "product" : "products"}`;

  grid.innerHTML = shown.map(p => {
    const id = escapeHtml(p.id), en = escapeHtml(p.en);
    // Pack size chips + Add button (or a − qty + stepper once it is in the cart) sit at the bottom so buttons line up.
    return `<article class="product-card${isFullySoldOut(p) ? " is-sold-out" : ""}" data-card="${id}">
      <div class="product-art">
        <img class="product-image-contain" src="${escapeHtml(p.image)}" alt="${en}" loading="lazy" decoding="async" width="480" height="640">
        ${isFullySoldOut(p) ? '<span class="sold-out-ribbon">Out of stock</span>' : ""}
      </div>
      <div class="product-info">
        <div class="product-meta"><span class="product-en">${en}</span>${p.popular ? '<span class="badge-popular badge-inline">★ Popular</span>' : ""}</div>
        <h3 lang="te">${escapeHtml(p.name)}</h3>
        <p>${escapeHtml(p.desc || "")}</p>
        <div class="product-bottom">${cardBottomHtml(p)}</div>
      </div>
    </article>`;
  }).join("") || '<p class="empty-state">No products found. Try another search.</p>';
}

function cardBottomHtml(p) {
  const id = escapeHtml(p.id), en = escapeHtml(p.en);
  const sizes = sizesOf(p);
  const size = chosenSize(p);
  const qty = qtyInCart(p.id, size);
  const label = escapeHtml(productPackLabel(p, size));
  const chips = `<div class="size-chips" role="group" aria-label="Pack size for ${en}">
    ${sizes.map(s => isSoldOut(p, s)
      ? `<button type="button" class="size-chip sold-out" disabled title="Sold out" aria-label="${escapeHtml(productPackLabel(p, s))}, sold out">${escapeHtml(productPackLabel(p, s))}</button>`
      : `<button type="button" class="size-chip${s === size ? " active" : ""}" data-chip="${id}" data-ml="${s}" aria-pressed="${s === size}"${qtyInCart(p.id, s) ? ' data-in-cart="true"' : ""}>${escapeHtml(productPackLabel(p, s))}</button>`).join("")}
  </div>`;
  if (isFullySoldOut(p)) return chips + `<button class="add-btn sold-out-btn" type="button" disabled>Out of stock</button>`;
  const action = qty
    ? `<div class="card-stepper" aria-label="${en} ${label} in cart">
        <button type="button" data-step="${id}" data-delta="-1" aria-label="Remove one ${en} ${label}">−</button>
        <span><b>${qty}</b><i class="step-word"> in cart</i> · ${money(packPrice(p, size) * qty)}</span>
        <button type="button" data-step="${id}" data-delta="1" aria-label="Add one more ${en} ${label}">+</button>
      </div>`
    : `<button class="add-btn" type="button" data-add="${id}" aria-label="Add ${en} ${label} to cart"><span>＋ Add</span><span class="add-price">${money(packPrice(p, size))}</span></button>`;
  return chips + action;
}

// Redraw just the bottom of the cards (keeps scroll position and focus on the tapped control).
function refreshCards(onlyId) {
  grid.querySelectorAll("[data-card]").forEach(card => {
    const id = card.dataset.card;
    if (onlyId && id !== onlyId) return;
    const p = products.find(x => x.id === id);
    const bottom = card.querySelector(".product-bottom");
    if (!p || !bottom) return;
    const focused = document.activeElement && bottom.contains(document.activeElement) ? document.activeElement : null;
    const focusKey = focused ? (focused.dataset.ml ? "chip" + focused.dataset.ml : focused.dataset.delta ? "step" + focused.dataset.delta : "add") : null;
    bottom.innerHTML = cardBottomHtml(p);
    if (focusKey) {
      const target = focusKey.startsWith("chip") ? bottom.querySelector(`[data-ml="${focusKey.slice(4)}"]`)
        : focusKey.startsWith("step") ? (bottom.querySelector(`[data-delta="${focusKey.slice(4)}"]`) || bottom.querySelector("[data-add]"))
        : (bottom.querySelector('[data-delta="1"]') || bottom.querySelector("[data-add]"));
      target?.focus();
    }
  });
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
      if (!prices.length) return null;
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
            availability: isFullySoldOut(p) ? "https://schema.org/OutOfStock" : "https://schema.org/InStock",
            seller: { "@type": "LocalBusiness", name: "Living Oils" }
          }
        }
      };
    }).filter(Boolean)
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
    if (!product || packPrice(product, ml) == null || isSoldOut(product, ml)) return null;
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

  const subtotal = entries.reduce((s, p) => s + p.selectedPrice * p.qty, 0);
  const delivery = deliveryChargeFor(subtotal);
  const total = subtotal + delivery;
  document.querySelector("#cartSubtotal").textContent = money(subtotal);
  document.querySelector("#cartDelivery").textContent = num(shopSettings.deliveryCharge) ? (delivery ? money(delivery) : "Free") : "Free";
  document.querySelector("#cartTotal").textContent = money(total);
  document.querySelector("#cartNote").innerHTML = cartNoteHtml(subtotal, delivery);
  const itemCount = count();
  if (navCount) navCount.textContent = itemCount;
  if (headerCartCount) headerCartCount.textContent = itemCount;
  const label = `View shopping cart, ${itemCount} ${itemCount === 1 ? "item" : "items"}`;
  document.querySelector("#headerCart")?.setAttribute("aria-label", label);
  document.querySelector("#cartNav")?.setAttribute("aria-label", label);
  document.querySelector("#checkoutBtn").disabled = !entries.length;

  // Sticky "View cart" bar for phones.
  const bar = document.querySelector("#cartBar");
  if (bar) {
    bar.hidden = !itemCount;
    document.body.classList.toggle("has-cart-bar", itemCount > 0);
    document.querySelector("#cartBarCount").textContent = `${itemCount} ${itemCount === 1 ? "item" : "items"}`;
    document.querySelector("#cartBarTotal").textContent = money(total);
  }
  refreshCards();
}

function cartNoteHtml(subtotal, delivery) {
  if (!subtotal) return "Free store pickup. We'll confirm your order by phone or WhatsApp.";
  const notes = [];
  const min = minDeliveryOrder();
  const freeAbove = num(shopSettings.freeDeliveryAbove);
  if (min && subtotal < min) notes.push(`<strong>Home delivery needs a minimum order of ${money(min)}</strong>. Add ${money(min - subtotal)} more, or choose store pickup.`);
  else if (delivery && freeAbove) notes.push(`<strong>Add ${money(freeAbove - subtotal)} more for free delivery.</strong>`);
  if (delivery) notes.push("Store pickup is always free.");
  notes.push("We'll confirm your order by phone or WhatsApp.");
  return notes.join(" ");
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

function changeQty(product, ml, delta) {
  const key = `${product.id}__${ml}`;
  cart[key] = (cart[key] || 0) + delta;
  if (cart[key] <= 0) delete cart[key];
  saveCart();
  renderCart();
}

grid.addEventListener("click", e => {
  const chip = e.target.closest("[data-chip]");
  if (chip) {
    selectedSize[chip.dataset.chip] = Number(chip.dataset.ml);
    refreshCards(chip.dataset.chip);
    return;
  }
  const b = e.target.closest("[data-add],[data-step]");
  if (!b) return;
  const id = b.dataset.add || b.dataset.step;
  const product = products.find(p => p.id === id);
  if (!product) return;
  const ml = chosenSize(product);
  selectedSize[id] = ml; // stay on this size even when its quantity drops to zero
  const delta = b.dataset.add ? 1 : Number(b.dataset.delta);
  changeQty(product, ml, delta);
  if (b.dataset.add) showToast(`✓ ${product.en} (${productPackLabel(product, ml)}) added to cart`);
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
document.querySelector("#cartBar")?.addEventListener("click", openCart);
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
const paymentChoice = () => customerForm.querySelector('input[name="payment"]:checked')?.value === "cod" ? "cod" : "upi";
const codName = pickup => pickup ? "Pay at the store" : "Cash on delivery";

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

function checkoutTotals() {
  const entries = getOrderEntries();
  const subtotal = entries.reduce((s, p) => s + p.selectedPrice * p.qty, 0);
  const isDelivery = fulfilment() === "delivery";
  const delivery = deliveryChargeFor(subtotal, isDelivery);
  const belowMin = isDelivery && minDeliveryOrder() > 0 && subtotal < minDeliveryOrder();
  return { entries, subtotal, delivery, total: subtotal + delivery, isDelivery, belowMin };
}

function updateCheckoutSummary() {
  const t = checkoutTotals();
  const el = document.querySelector("#checkoutSummary");
  const deliveryText = !t.isDelivery ? "Free (store pickup)" : t.delivery ? money(t.delivery) : "Free";
  el.innerHTML = `
    <div><span>Items (${t.entries.reduce((a, p) => a + p.qty, 0)})</span><span>${money(t.subtotal)}</span></div>
    <div><span>Delivery</span><span>${deliveryText}</span></div>
    <div class="summary-total"><span>Total to pay</span><strong>${money(t.total)}</strong></div>
    ${t.belowMin ? `<p class="summary-warn">Home delivery needs a minimum order of ${money(minDeliveryOrder())}. Add ${money(minDeliveryOrder() - t.subtotal)} more to your cart, or choose store pickup.</p>` : ""}`;
  const btn = document.querySelector("#submitOrderBtn");
  btn.disabled = t.belowMin;
  if (!btn.dataset.busy) btn.innerHTML = paymentChoice() === "upi" ? `Place order &amp; pay ${money(t.total)} <span>→</span>` : "Place order <span>✓</span>";
  // The "pay later" option reads differently for store pickup.
  document.querySelector("#codLabel").textContent = codName(!t.isDelivery);
  document.querySelector("#codHint").textContent = t.isDelivery ? "Pay by cash or UPI when your order arrives" : "Pay by cash or UPI when you collect your order";
}

function updateFulfilmentFields() {
  const isDelivery = fulfilment() === "delivery";
  deliveryFields.hidden = !isDelivery;
  customerAddress.required = isDelivery;
  customerPin.required = isDelivery;
  validateCustomerForm();
  updateCheckoutSummary();
}

/* ---------- Remember the customer's details on this device ---------- */

function rememberCustomer() {
  storageSet(CUSTOMER_KEY, {
    name: customerName.value.trim(),
    phone: customerPhone.value.trim(),
    fulfilment: fulfilment(),
    payment: paymentChoice(),
    address: customerAddress.value.trim(),
    pin: customerPin.value.trim(),
    landmark: customerLandmark.value.trim()
  });
}

function prefillCustomer() {
  const saved = storageGet(CUSTOMER_KEY);
  const note = document.querySelector("#savedDetailsNote");
  if (!saved || !saved.name) { note.hidden = true; return; }
  const fill = (el, v) => { if (!el.value && v) el.value = v; };
  fill(customerName, saved.name);
  fill(customerPhone, saved.phone);
  fill(customerAddress, saved.address);
  fill(customerPin, saved.pin);
  fill(customerLandmark, saved.landmark);
  const radio = customerForm.querySelector(`input[name="fulfilment"][value="${saved.fulfilment === "pickup" ? "pickup" : "delivery"}"]`);
  if (radio) radio.checked = true;
  const payRadio = customerForm.querySelector(`input[name="payment"][value="${saved.payment === "cod" ? "cod" : "upi"}"]`);
  if (payRadio) payRadio.checked = true;
  note.hidden = false;
}

document.querySelector("#forgetDetailsBtn")?.addEventListener("click", () => {
  try { localStorage.removeItem(CUSTOMER_KEY); } catch (e) { /* ignore */ }
  customerForm.reset();
  document.querySelector("#savedDetailsNote").hidden = true;
  updateFulfilmentFields();
  customerName.focus();
  showToast("Your saved details were removed from this device.");
});

[customerName, customerPhone, customerAddress, customerPin].forEach(el => el.addEventListener("input", validateCustomerForm));
customerForm.querySelectorAll('input[name="fulfilment"]').forEach(r => r.addEventListener("change", updateFulfilmentFields));
customerForm.querySelectorAll('input[name="payment"]').forEach(r => r.addEventListener("change", updateCheckoutSummary));

function openModal(id) {
  document.querySelector(id)?.setAttribute("aria-hidden", "false");
}
function closeModal(id) {
  document.querySelector(id)?.setAttribute("aria-hidden", "true");
}

function openCustomerModal() {
  prefillCustomer();
  updateFulfilmentFields();
  openModal("#customerModal");
  (customerName.value ? document.querySelector("#submitOrderBtn") : customerName).focus();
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
document.querySelector("#trackOrderLink")?.addEventListener("click", () => closeModal("#orderSuccessModal"));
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
    ...(order.deliveryCharge ? [`Delivery charge: ${money(order.deliveryCharge)}`] : []),
    `Total: ${money(order.totalAmount)}`,
    `Name: ${c.name}`,
    `Phone: ${c.phone}`,
    c.fulfilment === "pickup" ? "Store pickup" : `Delivery: ${c.address}`,
    `Payment: ${order.paymentChoice === "cod" ? codName(c.fulfilment === "pickup") : "UPI (paying now)"}`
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

  const totals = checkoutTotals();
  const entries = totals.entries;
  if (!entries.length) {
    closeCustomerModal();
    showToast("Your cart is empty.");
    return;
  }
  if (totals.belowMin) { updateCheckoutSummary(); return; }

  const submitBtn = customerForm.querySelector(".customer-submit");
  submitBtn.disabled = true;
  submitBtn.dataset.busy = "1";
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
    itemsTotal: totals.subtotal,
    deliveryCharge: totals.delivery,
    totalAmount: totals.total,
    paymentChoice: paymentChoice(),
    hasUnknownPrice: false,
    // The Android admin app shows the total and this note.
    notes: [
      paymentChoice() === "cod" ? `Payment: ${codName(!isDelivery)}` : "Payment: UPI (paying now)",
      totals.delivery ? `Includes delivery charge ${money(totals.delivery)} (items ${money(totals.subtotal)})` : ""
    ].filter(Boolean).join(". ")
  };

  let saved = false;
  try {
    await withTimeout(saveOrderToSystem(order), 15000);
    saved = true;
  } catch (err) {
    console.error("Order could not be saved:", err);
  }

  submitBtn.disabled = false;
  delete submitBtn.dataset.busy;
  updateCheckoutSummary();

  if (saved) {
    rememberCustomer();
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
    document.querySelector("#successPay").innerHTML = order.paymentChoice === "cod" ? codBoxHtml(order) : payBoxHtml(order, true);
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
  // Take anything that has just sold out out of the cart, and say so.
  const removed = [];
  Object.keys(cart).forEach(key => {
    const [id, sizeText] = key.split("__");
    const p = products.find(x => x.id === id);
    if (p && isSoldOut(p, Number(sizeText))) { removed.push(`${p.en} ${productPackLabel(p, Number(sizeText))}`); delete cart[key]; }
  });
  if (removed.length) { saveCart(); showToast(`Sorry, ${removed.join(", ")} just sold out and was removed from your cart.`); }
  renderProducts();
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
  firebaseDb.ref("settings/delivery").on("value", snap => {
    shopSettings = { deliveryCharge: 0, freeDeliveryAbove: 0, minOrder: 0, ...(snap.val() || {}) };
    storageSet(SETTINGS_CACHE_KEY, shopSettings);
    renderCart();
    if (document.querySelector("#customerModal")?.getAttribute("aria-hidden") === "false") updateCheckoutSummary();
  }, err => console.warn("Delivery settings unavailable (publish the latest database rules):", err && err.code));
  firebaseDb.ref("settings/payment").on("value", snap => {
    const v = snap.val() || {};
    paymentSettings = { ...DEFAULT_PAYMENT, ...(validUpiId(v.upiId) ? { upiId: v.upiId } : {}), ...(v.payeeName ? { payeeName: String(v.payeeName).slice(0, 60) } : {}) };
    storageSet(PAYMENT_CACHE_KEY, paymentSettings);
  }, () => { /* rules not published yet: keep the built-in UPI ID */ });
  firebaseDb.ref("products").on("value", snap => {
    const list = normalizeProducts(snap.val());
    if (list.length) storageSet(CATALOG_CACHE_KEY, list);
    applyCatalog(list.length ? list : products);
  }, err => {
    console.warn("Could not read products from Firebase:", err);
    if (!catalogReady) applyCatalog(products);
  });
}

/* ---------- My orders (this device) ---------- */

const STATUS_STEPS = ["pending", "confirmed", "delivered"];
const statusLabel = (status, pickup) => ({
  pending: "Order received",
  confirmed: "Confirmed",
  delivered: pickup ? "Picked up" : "Delivered",
  cancelled: "Cancelled"
}[status] || (status ? status.charAt(0).toUpperCase() + status.slice(1) : "Order received"));
const watchedOrders = new Set();

function orderCardHtml(o) {
  const pickup = o.customer?.fulfilment === "pickup";
  const status = o.status || "pending";
  const when = new Date(o.createdAt);
  const date = isNaN(when) ? "" : when.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  const stepIndex = STATUS_STEPS.indexOf(status);
  const steps = status === "cancelled"
    ? '<p class="order-cancelled">This order was cancelled. Call or WhatsApp us if you have any questions.</p>'
    : `<ol class="order-steps" aria-label="Order progress">${STATUS_STEPS.map((s, i) => `<li class="${i <= stepIndex ? "done" : ""}${i === stepIndex ? " current" : ""}">${statusLabel(s, pickup)}</li>`).join("")}</ol>`;
  const items = (o.items || []).map(i => `<li>${escapeHtml(i.en)} ${escapeHtml(i.packLabel || "")} × ${Number(i.qty) || 0}</li>`).join("");
  const ask = `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(`Hi Living Oils, I'd like an update on my order ${o.id}.`)}`;
  const payment = o.paid
    ? '<p class="paid-note">✓ Payment received. Thank you!</p>'
    : status === "cancelled" ? "" : `${o.paymentChoice === "cod" ? `<p class="cod-line">💵 ${codName(pickup)}: ${money(o.totalAmount)}</p>` : ""}<details class="my-order-pay"><summary>Pay ${money(o.totalAmount)} now with UPI</summary>${payBoxHtml(o)}</details>`;
  return `<article class="my-order" data-order="${escapeHtml(o.id)}">
    <div class="my-order-head">
      <div><strong>${escapeHtml(o.id)}</strong><small>${escapeHtml(date)} · ${pickup ? "Store pickup" : "Home delivery"}</small></div>
      <span class="status-pill status-${escapeHtml(status)}">${escapeHtml(statusLabel(status, pickup))}</span>
    </div>
    ${steps}
    <ul class="my-order-items">${items}</ul>
    ${payment}
    <div class="my-order-foot"><span>Total <strong>${money(o.totalAmount)}</strong>${o.paid ? ' <span class="paid-chip">Paid</span>' : ""}</span><a href="${ask}" target="_blank" rel="noopener">Ask about this order</a></div>
    <button type="button" class="order-again-btn" data-order-again="${escapeHtml(o.id)}">↻ Order again</button>
  </article>`;
}

function renderMyOrders() {
  const list = typeof getMyOrders === "function" ? getMyOrders() : [];
  const el = document.querySelector("#ordersList");
  el.innerHTML = list.length
    ? list.map(orderCardHtml).join("")
    : '<div class="empty-orders"><p>No orders from this phone or computer yet.</p><a class="primary-btn" href="#shop">Start shopping <span>→</span></a></div>';
  // Live status from the store (needs the latest database rules; otherwise the saved status is shown).
  if (typeof isFirebaseReady === "undefined" || !isFirebaseReady || !firebaseDb) return;
  list.forEach(o => {
    if (watchedOrders.has(o.id)) return;
    watchedOrders.add(o.id);
    const redraw = () => {
      const card = [...document.querySelectorAll("[data-order]")].find(c => c.dataset.order === o.id);
      if (card) card.outerHTML = orderCardHtml(o);
    };
    firebaseDb.ref(`orders/${o.id}/status`).on("value", snap => {
      const status = snap.val();
      if (!status || status === o.status) return;
      o.status = status;
      updateMyOrderStatus(o.id, { status });
      redraw();
    }, () => watchedOrders.delete(o.id));
    firebaseDb.ref(`orders/${o.id}/paid`).on("value", snap => {
      const paid = snap.val() === true;
      if (paid === !!o.paid) return;
      o.paid = paid;
      updateMyOrderStatus(o.id, { paid });
      redraw();
    }, () => {});
  });
}

// "Order again": put the same items back in the cart (skipping anything no longer sold).
document.querySelector("#ordersList").addEventListener("click", e => {
  const b = e.target.closest("[data-order-again]");
  if (!b) return;
  const o = getMyOrders().find(x => x.id === b.dataset.orderAgain);
  if (!o) return;
  let added = 0;
  const skipped = [];
  (o.items || []).forEach(i => {
    const p = products.find(x => x.id === i.id);
    const ml = Number(i.ml);
    if (!p || packPrice(p, ml) == null || isSoldOut(p, ml)) { skipped.push(`${i.en} ${i.packLabel || ""}`.trim()); return; }
    cart[`${p.id}__${ml}`] = (cart[`${p.id}__${ml}`] || 0) + (Number(i.qty) || 1);
    added++;
  });
  saveCart();
  renderCart();
  if (added) openCart();
  showToast(added
    ? (skipped.length ? `Added to cart. Not available now: ${skipped.join(", ")}` : "Same items added to your cart ✓ Prices are today's prices.")
    : "Sorry, these items aren't available right now.");
});

/* ---------- Pages (hash routing) ---------- */

const PAGES = ["about", "contact", "privacy", "orders"];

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
  if (page === "orders") renderMyOrders();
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
