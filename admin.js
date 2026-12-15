/**
 * Living Oils Admin: products & prices, installable as a phone app.
 * Orders arrive live in the Orders tab (same data the old Android admin app used).
 */

/* ---------- Helpers (kept in step with app.js) ---------- */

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

const LARGE_IMAGE_BYTES = 300 * 1024;
const $ = sel => document.querySelector(sel);
const escapeHtml = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const unitOf = p => (p && p.unit) || (p && /honey/i.test(p.en || "") ? "g" : "ml");
const packLabel = (size, unit = "ml") => {
  if (unit === "g") return size >= 1000 && size % 1000 === 0 ? `${size / 1000} kg` : `${size} g`;
  return size >= 1000 && size % 1000 === 0 ? `${size / 1000} litre` : `${size} ml`;
};
const isSoldOut = (p, size) => !!(p && p.soldOut && p.soldOut[size]);
const sizesOf = p => Object.keys(p.prices).map(Number).filter(n => n > 0).sort((a, b) => a - b);
const formatBytes = n => n > 1024 * 1024 ? `${(n / 1024 / 1024).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`;

function normalizeProducts(data) {
  const list = Array.isArray(data) ? data : Object.values(data || {});
  return list.filter(p => p && p.id && p.en && p.prices && typeof p.prices === "object");
}

// Price lookup that the database rules use to check order prices (see database.rules.json).
function buildPriceIndex(list) {
  const index = {};
  list.forEach(p => {
    index[p.id] = {};
    // Sold-out sizes are left out, so the database rules refuse orders for them.
    Object.entries(p.prices).forEach(([size, price]) => { if (price > 0 && !isSoldOut(p, size)) index[p.id]["ml" + Number(size)] = Number(price); });
  });
  return index;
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

let toastTimer;
function showToast(t) {
  const el = $("#toast");
  el.textContent = t;
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
}

function showNotice(html, kind = "error") {
  const el = $("#adminNotice");
  if (!html) { el.hidden = true; el.innerHTML = ""; return; }
  el.className = "admin-notice " + kind;
  el.innerHTML = html;
  el.hidden = false;
}

/* ---------- Install as an app ---------- */

let deferredInstallPrompt = null;
const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

function updateInstallUI() {
  const installed = isStandalone();
  $("#installBtn").hidden = installed;
  $("#installCard").hidden = installed;
}

window.addEventListener("beforeinstallprompt", e => {
  // Keep Chrome's prompt so our own Install button can show it.
  e.preventDefault();
  deferredInstallPrompt = e;
  updateInstallUI();
});

window.addEventListener("appinstalled", () => {
  deferredInstallPrompt = null;
  $("#installCard").hidden = true;
  showToast("Admin app installed ✓ Open it from your home screen.");
});

function showInstallHelp() {
  const steps = isIOS()
    ? ["Open this page in <strong>Safari</strong> (not Chrome) if you aren't already.",
       "Tap the <strong>Share</strong> button (square with an arrow ⬆️) at the bottom of the screen.",
       "Scroll down and tap <strong>Add to Home Screen</strong>, then <strong>Add</strong>."]
    : ["Open this page in <strong>Chrome</strong>.",
       "Tap the <strong>⋮ menu</strong> (top right).",
       "Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>, then <strong>Install</strong>.",
       "If you don't see it, the admin app may already be installed. Check your home screen and app list."];
  $("#installSteps").innerHTML = steps.map(s => `<li>${s}</li>`).join("");
  $("#installHelp").setAttribute("aria-hidden", "false");
}

async function installApp() {
  if (deferredInstallPrompt) {
    deferredInstallPrompt.prompt();
    const choice = await deferredInstallPrompt.userChoice.catch(() => null);
    deferredInstallPrompt = null;
    if (choice && choice.outcome === "dismissed") showToast("You can install it any time from this button.");
    return;
  }
  showInstallHelp();
}

$("#installBtn").addEventListener("click", installApp);
$("#installCardBtn").addEventListener("click", installApp);
$("#closeInstallHelp").addEventListener("click", () => $("#installHelp").setAttribute("aria-hidden", "true"));
$("#installHelp").addEventListener("click", e => { if (e.target.id === "installHelp") e.target.setAttribute("aria-hidden", "true"); });
updateInstallUI();

/* ---------- Sign in / out ---------- */

let products = [];
let catalogLoaded = false;
let productsRef = null;

function setView(view) {
  $("#loadingView").hidden = view !== "loading";
  $("#loginView").hidden = view !== "login";
  $("#appView").hidden = view !== "app";
  $("#adminLogoutBtn").hidden = view !== "app";
}

$("#toggleAdminPwdBtn").addEventListener("click", () => {
  const input = $("#adminPasswordInput");
  const show = input.type === "password";
  input.type = show ? "text" : "password";
  $("#toggleAdminPwdBtn").textContent = show ? "🙈" : "👁️";
});

$("#adminLoginForm").addEventListener("submit", async e => {
  e.preventDefault();
  const err = $("#adminLoginError");
  if (!firebaseAuth) {
    err.textContent = "Sign-in is unavailable. Check your connection.";
    err.hidden = false;
    return;
  }
  try {
    await firebaseAuth.signInWithEmailAndPassword($("#adminEmailInput").value.trim(), $("#adminPasswordInput").value);
    err.hidden = true;
    showToast("Welcome, Admin! 🔓");
  } catch (ex) {
    err.textContent = "Incorrect email or password. Please try again.";
    err.hidden = false;
    $("#adminPasswordInput").select();
  }
});

$("#adminLogoutBtn").addEventListener("click", async () => {
  try { await firebaseAuth?.signOut(); } catch (ex) { console.error(ex); }
  showToast("Logged out.");
});

/* ---------- Catalog ---------- */

function subscribeProducts() {
  if (productsRef || !firebaseDb) return;
  productsRef = firebaseDb.ref("products");
  productsRef.on("value", snap => {
    const list = normalizeProducts(snap.val());
    products = list.length ? list : JSON.parse(JSON.stringify(DEFAULT_PRODUCTS));
    catalogLoaded = true;
    const editing = $("#adminProductList").contains(document.activeElement);
    if (!editing) renderAdminProductList();
    syncPriceIndex();
  }, err => {
    console.error("Could not read products:", err);
    showNotice("Could not load products. Check your internet connection and try again.");
  });
}

function unsubscribeProducts() {
  if (productsRef) productsRef.off();
  productsRef = null;
  catalogLoaded = false;
}

// Keeps /priceIndex in step with the catalog, so order price checks work.
async function syncPriceIndex() {
  if (!catalogLoaded || !firebaseAuth?.currentUser) return;
  try {
    const snap = await firebaseDb.ref("priceIndex").once("value");
    const wanted = buildPriceIndex(products);
    if (JSON.stringify(snap.val()) !== JSON.stringify(wanted)) await firebaseDb.ref("priceIndex").set(wanted);
  } catch (err) {
    console.warn("Could not sync price index:", err);
    showNotice(`Couldn't update the price list used to check orders. Make sure the admin email in your Firebase database rules is exactly <strong>${escapeHtml(firebaseAuth.currentUser.email)}</strong>.`);
  }
}

async function saveProductsToSystem(updatedProducts) {
  products = updatedProducts;
  renderAdminProductList();
  if (!isFirebaseReady || !firebaseDb) {
    showToast("Not connected to the database. Changes were not saved.");
    return false;
  }
  try {
    // Products and the price lookup are written together so they never disagree.
    await firebaseDb.ref().update({ products: products, priceIndex: buildPriceIndex(products) });
    showNotice("");
    return true;
  } catch (err) {
    console.error("Could not save products:", err);
    showNotice(`Changes were <strong>not saved</strong>. Check your connection. If it keeps failing, make sure the admin email in your Firebase database rules is exactly <strong>${escapeHtml(firebaseAuth?.currentUser?.email || "")}</strong>.`);
    return false;
  }
}

/* ---------- Orders ---------- */

const SHOP_WHATSAPP = "919676274545";
const money = n => n == null || isNaN(n) ? "—" : new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);
const ORDER_STATUSES = ["pending", "confirmed", "delivered", "cancelled"];
const isPickup = o => o?.customer?.fulfilment === "pickup";
const statusName = (status, o) => ({ pending: "New", confirmed: "Confirmed", delivered: isPickup(o) ? "Picked up" : "Delivered", cancelled: "Cancelled" }[status] || status || "New");
const payChoiceName = o => o.paymentChoice === "cod" ? (isPickup(o) ? "Pay at store" : "Cash on delivery") : o.paymentChoice === "upi" ? "UPI now" : "";
const orderStatus = o => ORDER_STATUSES.includes(o.status) ? o.status : "pending";

const ORDER_LIMIT = 500; // newest orders kept live in the app (also used by the Sales report)
let orders = [];
let ordersRef = null;
let ordersLoaded = false;
let orderFilter = "pending";
const knownOrderIds = new Set();

function whenText(iso) {
  const d = new Date(iso);
  if (isNaN(d)) return "";
  const time = d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  const today = new Date(); const yesterday = new Date(Date.now() - 864e5);
  if (d.toDateString() === today.toDateString()) return `Today, ${time}`;
  if (d.toDateString() === yesterday.toDateString()) return `Yesterday, ${time}`;
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) + `, ${time}`;
}

function phoneDigits(phone) {
  const d = String(phone || "").replace(/\D/g, "");
  if (d.length === 10) return "91" + d;
  if (d.length === 11 && d.startsWith("0")) return "91" + d.slice(1);
  return d;
}

function customerMessage(o) {
  const name = (o.customer?.name || "").split(" ")[0];
  const status = orderStatus(o);
  const total = money(o.totalAmount);
  const lines = {
    pending: `Hi ${name}, thank you for your Living Oils order ${o.id} (${total}). We'll confirm it shortly.`,
    confirmed: isPickup(o)
      ? `Hi ${name}, your Living Oils order ${o.id} (${total}) is confirmed and will be ready for pickup at our BV Nagar store.`
      : `Hi ${name}, your Living Oils order ${o.id} (${total}) is confirmed. We'll deliver it soon.`,
    delivered: `Hi ${name}, thank you for buying from Living Oils! We hope you enjoy your oils. Order ${o.id}.`,
    cancelled: `Hi ${name}, your Living Oils order ${o.id} has been cancelled. Please message us if you have any questions.`
  };
  return lines[status];
}

function orderCardHtml(o) {
  const status = orderStatus(o);
  const c = o.customer || {};
  const id = escapeHtml(o.id);
  const items = (o.items || []).map(i => `<li><span>${escapeHtml(i.en || i.name)} · ${escapeHtml(i.packLabel || "")} × ${Number(i.qty) || 0}</span><span>${money(i.lineTotal)}</span></li>`).join("");
  const itemsTotal = o.itemsTotal ?? (o.items || []).reduce((s, i) => s + (Number(i.lineTotal) || 0), 0);
  const address = isPickup(o) ? "" : (c.address || "");
  const mapLink = address ? `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address + ", Nellore")}" target="_blank" rel="noopener">Map</a>` : "";
  const wa = `https://wa.me/${phoneDigits(c.phone)}?text=${encodeURIComponent(customerMessage(o))}`;
  const next = {
    pending: `<button type="button" class="order-act primary" data-set-status="confirmed" data-order="${id}">✓ Confirm order</button>`,
    confirmed: `<button type="button" class="order-act primary green" data-set-status="delivered" data-order="${id}">✓ Mark ${isPickup(o) ? "picked up" : "delivered"}</button>`,
    delivered: "",
    cancelled: ""
  }[status];
  return `<article class="admin-order status-${status}" data-order-card="${id}">
    <div class="admin-order-head">
      <div><strong>${escapeHtml(c.name || "Customer")}</strong><small>${escapeHtml(o.id)} · ${escapeHtml(whenText(o.createdAt))}</small></div>
      <span class="order-pill pill-${status}">${escapeHtml(statusName(status, o))}</span>
    </div>
    <div class="admin-order-contact">
      <a class="contact-btn" href="tel:${escapeHtml(c.phone || "")}">📞 ${escapeHtml(c.phone || "No phone")}</a>
      <a class="contact-btn wa" href="${wa}" target="_blank" rel="noopener">WhatsApp</a>
      <button type="button" class="contact-btn bill" data-bill="${id}">🧾 Bill</button>
    </div>
    <div class="admin-order-where">${isPickup(o) ? "🏪 <strong>Store pickup</strong>" : `🚚 <strong>Home delivery</strong><span>${escapeHtml(address)}</span> ${mapLink}`}</div>
    <ul class="admin-order-items">${items}</ul>
    <div class="admin-order-totals">
      ${o.deliveryCharge ? `<div><span>Items</span><span>${money(itemsTotal)}</span></div><div><span>Delivery</span><span>${money(o.deliveryCharge)}</span></div>` : ""}
      <div class="grand"><span>Total</span><strong>${money(o.totalAmount)}</strong></div>
    </div>
    ${status === "cancelled" ? "" : o.paid
      ? `<div class="pay-row paid">✓ Paid${o.paymentMethod ? " by " + (o.paymentMethod === "cash" ? "cash" : "UPI") : ""}${o.paidAt ? " · " + escapeHtml(whenText(o.paidAt)) : ""} <button type="button" class="link-btn" data-unpaid="${id}">Undo</button></div>`
      : `<div class="pay-row"><span>Not paid yet${payChoiceName(o) ? `<small>Customer chose: ${escapeHtml(payChoiceName(o))}</small>` : ""}</span><button type="button" class="pay-mark" data-paid="${id}" data-method="upi">Paid by UPI</button><button type="button" class="pay-mark" data-paid="${id}" data-method="cash">Paid in cash</button></div>`}
    <details class="admin-order-more"${o.adminNote ? " open" : ""}>
      <summary>Note &amp; more</summary>
      <textarea rows="2" maxlength="500" data-note-for="${id}" placeholder="Private note (only you see this)">${escapeHtml(o.adminNote || "")}</textarea>
      <div class="admin-order-more-row">
        <button type="button" class="btn-subtle" data-save-note="${id}">💾 Save note</button>
        <label>Status
          <select data-status-select="${id}">${ORDER_STATUSES.map(st => `<option value="${st}"${st === status ? " selected" : ""}>${escapeHtml(statusName(st, o))}</option>`).join("")}</select>
        </label>
        <button type="button" class="btn-danger" data-delete-order="${id}" title="Delete order">🗑️ Delete</button>
      </div>
    </details>
    <div class="admin-order-actions">
      ${next}
      ${status === "pending" || status === "confirmed" ? `<button type="button" class="order-act" data-set-status="cancelled" data-order="${id}">✕ Cancel</button>` : ""}
    </div>
  </article>`;
}

function renderOrders() {
  if (!ordersLoaded) return;
  const counts = { all: orders.length };
  ORDER_STATUSES.forEach(st => { counts[st] = orders.filter(o => orderStatus(o) === st).length; });
  document.querySelectorAll("[data-count]").forEach(b => { b.textContent = counts[b.dataset.count] || 0; });
  const badge = $("#ordersBadge");
  badge.textContent = counts.pending;
  badge.hidden = !counts.pending;
  document.title = counts.pending ? `(${counts.pending}) Living Oils Admin` : "Living Oils Admin";
  if (navigator.setAppBadge) (counts.pending ? navigator.setAppBadge(counts.pending) : navigator.clearAppBadge()).catch(() => {});

  const q = $("#orderSearch").value.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, "");
  const shown = orders.filter(o => {
    if (orderFilter !== "all" && orderStatus(o) !== orderFilter) return false;
    if (!q) return true;
    const c = o.customer || {};
    return (o.id || "").toLowerCase().includes(q) || (c.name || "").toLowerCase().includes(q) || (qDigits.length >= 3 && String(c.phone || "").replace(/\D/g, "").includes(qDigits));
  });

  const todays = orders.filter(o => new Date(o.createdAt).toDateString() === new Date().toDateString() && orderStatus(o) !== "cancelled");
  $("#ordersSummary").innerHTML = `Today: <strong>${todays.length}</strong> ${todays.length === 1 ? "order" : "orders"} · <strong>${money(todays.reduce((s, o) => s + (Number(o.totalAmount) || 0), 0))}</strong>`;

  const editing = $("#adminOrderList").contains(document.activeElement) && document.activeElement.matches("textarea, select");
  if (editing) return; // don't wipe a note being typed; the list refreshes after it's saved
  const empty = { pending: "No new orders right now. New orders appear here instantly.", confirmed: "No confirmed orders waiting.", delivered: "No completed orders yet.", cancelled: "No cancelled orders.", all: "No orders yet." }[orderFilter];
  $("#adminOrderList").innerHTML = shown.map(orderCardHtml).join("") || `<p class="admin-empty">${q ? "No orders match your search." : empty}</p>`;
}

function subscribeOrders() {
  if (ordersRef || !firebaseDb) return;
  // Order IDs start with the date (LO-YYMMDD-…), so the last keys are the newest orders.
  ordersRef = firebaseDb.ref("orders").orderByKey().limitToLast(ORDER_LIMIT);
  ordersRef.on("value", snap => {
    const list = Object.values(snap.val() || {}).filter(o => o && o.id);
    list.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    const fresh = ordersLoaded ? list.filter(o => !knownOrderIds.has(o.id) && orderStatus(o) === "pending") : [];
    list.forEach(o => knownOrderIds.add(o.id));
    orders = list;
    ordersLoaded = true;
    renderOrders();
    renderSales();
    if (fresh.length) announceNewOrders(fresh);
  }, err => {
    console.error("Could not read orders:", err);
    $("#adminOrderList").innerHTML = `<p class="admin-empty">Couldn't load orders. Make sure the admin email in your Firebase database rules is exactly <strong>${escapeHtml(firebaseAuth?.currentUser?.email || "")}</strong>.</p>`;
  });
}

function unsubscribeOrders() {
  if (ordersRef) ordersRef.off();
  ordersRef = null;
  ordersLoaded = false;
  orders = [];
  knownOrderIds.clear();
}

async function updateOrder(id, changes, doneMessage) {
  try {
    await firebaseDb.ref("orders/" + id).update({ ...changes, updatedAt: new Date().toISOString() });
    if (doneMessage) showToast(doneMessage);
    return true;
  } catch (err) {
    console.error("Could not update order:", err);
    showToast("Couldn't save. Check your internet connection and try again.");
    return false;
  }
}

const orderListEl = $("#adminOrderList");
orderListEl.addEventListener("click", async e => {
  const act = e.target.closest("[data-set-status]");
  if (act) {
    const o = orders.find(x => x.id === act.dataset.order);
    if (!o) return;
    const status = act.dataset.setStatus;
    if (status === "cancelled" && !confirm(`Cancel order ${o.id} from ${o.customer?.name || "this customer"}?`)) return;
    act.disabled = true;
    const ok = await updateOrder(o.id, { status }, `${o.id}: ${statusName(status, o)} ✓`);
    if (!ok) act.disabled = false;
    return;
  }
  const paidBtn = e.target.closest("[data-paid]");
  if (paidBtn) {
    paidBtn.disabled = true;
    await updateOrder(paidBtn.dataset.paid, { paid: true, paymentMethod: paidBtn.dataset.method, paidAt: new Date().toISOString() }, `Marked paid (${paidBtn.dataset.method === "cash" ? "cash" : "UPI"}) ✓`);
    return;
  }
  const unpaidBtn = e.target.closest("[data-unpaid]");
  if (unpaidBtn) {
    if (!confirm("Mark this order as not paid?")) return;
    await updateOrder(unpaidBtn.dataset.unpaid, { paid: false, paymentMethod: null, paidAt: null }, "Marked as not paid");
    return;
  }
  const billBtn = e.target.closest("[data-bill]");
  if (billBtn) { showBill(orders.find(x => x.id === billBtn.dataset.bill)); return; }
  const noteBtn = e.target.closest("[data-save-note]");
  if (noteBtn) {
    const box = [...orderListEl.querySelectorAll("[data-note-for]")].find(t => t.dataset.noteFor === noteBtn.dataset.saveNote);
    await updateOrder(noteBtn.dataset.saveNote, { adminNote: (box?.value || "").trim() }, "Note saved ✓");
    renderOrders();
    return;
  }
  const del = e.target.closest("[data-delete-order]");
  if (del) {
    const o = orders.find(x => x.id === del.dataset.deleteOrder);
    if (!o) return;
    if (!confirm(`Delete order ${o.id} from ${o.customer?.name || "this customer"} permanently?\n\nThis can't be undone. To keep a record, use Cancel instead.`)) return;
    try {
      await firebaseDb.ref("orders/" + o.id).remove();
      showToast(`Order ${o.id} deleted.`);
    } catch (err) {
      console.error("Could not delete order:", err);
      showToast("Couldn't delete. Check your internet connection and try again.");
    }
  }
});
orderListEl.addEventListener("change", async e => {
  const sel = e.target.closest("[data-status-select]");
  if (!sel) return;
  const o = orders.find(x => x.id === sel.dataset.statusSelect);
  if (!o || sel.value === orderStatus(o)) return;
  sel.blur();
  await updateOrder(o.id, { status: sel.value }, `${o.id}: ${statusName(sel.value, o)} ✓`);
});

$("#orderFilters").addEventListener("click", e => {
  const b = e.target.closest("[data-status]");
  if (!b) return;
  orderFilter = b.dataset.status;
  document.querySelectorAll(".order-filter").forEach(x => x.classList.toggle("active", x === b));
  renderOrders();
});
$("#orderSearch").addEventListener("input", renderOrders);

/* New-order alerts: sound + notification while the admin app is open (or in the background on this device). */

const ALERTS_KEY = "living_oils_admin_alerts";
let audioCtx = null;
function playChime() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    [880, 1175, 1568].forEach((freq, i) => {
      const t = audioCtx.currentTime + i * 0.18;
      const osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
      osc.type = "sine"; osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.35, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(t); osc.stop(t + 0.4);
    });
  } catch (e) { /* sound not available */ }
}

async function announceNewOrders(fresh) {
  const o = fresh[0];
  const text = fresh.length > 1 ? `${fresh.length} new orders` : `New order from ${o.customer?.name || "a customer"} · ${money(o.totalAmount)}`;
  showToast("🔔 " + text);
  if (localStorage.getItem(ALERTS_KEY) !== "on") return;
  playChime();
  if (navigator.vibrate) navigator.vibrate([200, 100, 200]);
  if ("Notification" in window && Notification.permission === "granted") {
    const options = { body: fresh.length > 1 ? "Open the admin app to see them." : `${o.id} · ${isPickup(o) ? "Store pickup" : "Home delivery"}`, icon: "assets/admin-icon-192.png", badge: "assets/admin-icon-192.png", tag: "new-order", renotify: true };
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) reg.showNotification(text, options); else new Notification(text, options);
    } catch (e) { /* notifications not available */ }
  }
}

function updateAlertsCard() {
  $("#alertsCard").hidden = localStorage.getItem(ALERTS_KEY) === "on" && (!("Notification" in window) || Notification.permission === "granted");
}
$("#enableAlertsBtn").addEventListener("click", async () => {
  localStorage.setItem(ALERTS_KEY, "on");
  playChime(); // also unlocks sound on phones, which need a tap first
  if ("Notification" in window && Notification.permission === "default") {
    try { await Notification.requestPermission(); } catch (e) { /* ignore */ }
  }
  updateAlertsCard();
  showToast(("Notification" in window && Notification.permission === "denied")
    ? "Sound is on. Notifications are blocked: allow them in your browser's site settings."
    : "Alerts are on 🔔 Keep this app open (it can be in the background).");
});
// Phones only allow sound after a tap: unlock it on the first tap anywhere.
document.addEventListener("pointerdown", () => { if (localStorage.getItem(ALERTS_KEY) === "on" && !audioCtx) { try { audioCtx = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* ignore */ } } }, { once: true });

/* ---------- Printable bill ---------- */

function showBill(o) {
  if (!o) return;
  const c = o.customer || {};
  const when = new Date(o.createdAt);
  const date = isNaN(when) ? "" : when.toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  const itemsTotal = o.itemsTotal ?? (o.items || []).reduce((s, i) => s + (Number(i.lineTotal) || 0), 0);
  const rows = (o.items || []).map((i, n) => `<tr><td>${n + 1}</td><td>${escapeHtml(i.en || i.name)}<small>${escapeHtml(i.name && i.en ? i.name : "")}</small></td><td>${escapeHtml(i.packLabel || "")}</td><td class="num">${Number(i.qty) || 0}</td><td class="num">${money(i.unitPrice)}</td><td class="num">${money(i.lineTotal)}</td></tr>`).join("");
  $("#billSheet").innerHTML = `
    <div class="bill-head">
      <img src="assets/living-oils-logo.jpg" alt="" width="64" height="64">
      <div><h2>Living Oils</h2><p>Wood-pressed cooking oils<br>25/13/88, BV Nagar, Nellore, Andhra Pradesh<br>Phone: +91 96762 74545 · www.livingoils.in<br>FSSAI Reg. No. 20126181001504</p></div>
    </div>
    <h3 class="bill-title">Bill / Receipt</h3>
    <div class="bill-meta">
      <div><span>Order</span><strong>${escapeHtml(o.id)}</strong></div>
      <div><span>Date</span><strong>${escapeHtml(date)}</strong></div>
      <div><span>Customer</span><strong>${escapeHtml(c.name || "")}</strong><small>${escapeHtml(c.phone || "")}</small></div>
      <div><span>${isPickup(o) ? "Store pickup" : "Deliver to"}</span><strong>${escapeHtml(isPickup(o) ? "BV Nagar store" : (c.address || ""))}</strong></div>
    </div>
    <table class="bill-table">
      <thead><tr><th>#</th><th>Item</th><th>Pack</th><th class="num">Qty</th><th class="num">Rate</th><th class="num">Amount</th></tr></thead>
      <tbody>${rows}</tbody>
      <tfoot>
        ${o.deliveryCharge ? `<tr><td></td><td colspan="4">Items total</td><td class="num">${money(itemsTotal)}</td></tr><tr><td></td><td colspan="4">Delivery charge</td><td class="num">${money(o.deliveryCharge)}</td></tr>` : ""}
        <tr class="bill-grand"><td></td><td colspan="4">Total</td><td class="num">${money(o.totalAmount)}</td></tr>
      </tfoot>
    </table>
    <p class="bill-paid${o.paid ? "" : " due"}">${o.paid ? `✓ PAID${o.paymentMethod ? " by " + (o.paymentMethod === "cash" ? "cash" : "UPI") : ""}` : orderStatus(o) === "cancelled" ? "CANCELLED" : `Payment due${payChoiceName(o) ? " · " + escapeHtml(payChoiceName(o)) : ""}`}</p>
    <p class="bill-thanks">Thank you for choosing Living Oils! Pure by Nature. Blessed by Grace.</p>`;
  $("#billOverlay").hidden = false;
  document.body.classList.add("bill-open");
}
function closeBill() {
  $("#billOverlay").hidden = true;
  document.body.classList.remove("bill-open");
}
$("#printBillBtn").addEventListener("click", () => window.print());
$("#closeBillBtn").addEventListener("click", closeBill);
document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("#billOverlay").hidden) closeBill(); });

/* ---------- Sales report ---------- */

let salesPeriod = "today";

function periodRange(period) {
  const now = new Date();
  const startOfDay = d => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  if (period === "today") return [startOfDay(now), null, "Today"];
  if (period === "7") return [new Date(startOfDay(now) - 6 * 864e5), null, "Last 7 days"];
  if (period === "month") return [new Date(now.getFullYear(), now.getMonth(), 1), null, now.toLocaleDateString("en-IN", { month: "long", year: "numeric" })];
  if (period === "lastmonth") {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return [start, new Date(now.getFullYear(), now.getMonth(), 1), start.toLocaleDateString("en-IN", { month: "long", year: "numeric" })];
  }
  return [null, null, "All orders"];
}

function ordersInPeriod(period) {
  const [from, to] = periodRange(period);
  return orders.filter(o => {
    const d = new Date(o.createdAt);
    if (isNaN(d)) return false;
    return (!from || d >= from) && (!to || d < to);
  });
}

function renderSales() {
  const el = $("#salesReport");
  if (!el || !ordersLoaded) return;
  const [, , label] = periodRange(salesPeriod);
  const inPeriod = ordersInPeriod(salesPeriod);
  const live = inPeriod.filter(o => orderStatus(o) !== "cancelled");
  const takings = live.reduce((s, o) => s + (Number(o.totalAmount) || 0), 0);
  const paid = live.filter(o => o.paid).reduce((s, o) => s + (Number(o.totalAmount) || 0), 0);
  const delivery = live.reduce((s, o) => s + (Number(o.deliveryCharge) || 0), 0);
  const products = {};
  live.forEach(o => (o.items || []).forEach(i => {
    const key = `${i.en || i.name} · ${i.packLabel || ""}`;
    products[key] = products[key] || { qty: 0, amount: 0 };
    products[key].qty += Number(i.qty) || 0;
    products[key].amount += Number(i.lineTotal) || 0;
  }));
  const top = Object.entries(products).sort((a, b) => b[1].amount - a[1].amount);
  const pickups = live.filter(isPickup).length;
  el.innerHTML = `
    <h3 class="sales-title">${escapeHtml(label)}</h3>
    <div class="sales-stats">
      <div><span>Orders</span><strong>${live.length}</strong></div>
      <div><span>Takings</span><strong>${money(takings)}</strong></div>
      <div><span>Received</span><strong>${money(paid)}</strong></div>
      <div><span>Still to collect</span><strong>${money(takings - paid)}</strong></div>
    </div>
    <p class="admin-muted">${live.length ? `Average order ${money(Math.round(takings / live.length))} · ${live.length - pickups} delivery, ${pickups} pickup${delivery ? ` · delivery charges ${money(delivery)}` : ""}` : "No orders in this period."}${inPeriod.length - live.length ? ` · ${inPeriod.length - live.length} cancelled (not counted)` : ""}</p>
    ${top.length ? `<div class="sales-top"><h4>Best sellers</h4><table><thead><tr><th>Product</th><th class="num">Sold</th><th class="num">Amount</th></tr></thead><tbody>${top.map(([name, v]) => `<tr><td>${escapeHtml(name)}</td><td class="num">${v.qty}</td><td class="num">${money(v.amount)}</td></tr>`).join("")}</tbody></table></div>` : ""}
    <button type="button" class="btn-save-prod" id="downloadCsvBtn"${inPeriod.length ? "" : " disabled"}>⬇️ Download for Excel (${inPeriod.length} orders)</button>
    ${orders.length >= ORDER_LIMIT ? `<p class="admin-muted">Based on your latest ${ORDER_LIMIT} orders.</p>` : ""}`;
}

function downloadCsv() {
  const list = ordersInPeriod(salesPeriod).slice().reverse();
  const cell = v => {
    let t = String(v ?? "");
    if (/^[=+\-@]/.test(t)) t = "'" + t; // stop Excel treating text as a formula
    return `"${t.replace(/"/g, '""')}"`;
  };
  const header = ["Date", "Time", "Order ID", "Customer", "Phone", "Delivery/Pickup", "Address", "Items", "Items total", "Delivery charge", "Total", "Payment choice", "Status", "Paid", "Paid by", "Note"];
  const rows = list.map(o => {
    const d = new Date(o.createdAt);
    const c = o.customer || {};
    return [
      isNaN(d) ? "" : d.toLocaleDateString("en-GB"), isNaN(d) ? "" : d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }),
      o.id, c.name, String(c.phone || "").replace(/\D/g, "").slice(-10), isPickup(o) ? "Pickup" : "Delivery", isPickup(o) ? "" : c.address,
      (o.items || []).map(i => `${i.en || i.name} ${i.packLabel || ""} x${i.qty}`).join("; "),
      o.itemsTotal ?? (o.items || []).reduce((s, i) => s + (Number(i.lineTotal) || 0), 0),
      o.deliveryCharge || 0, o.totalAmount, payChoiceName(o), statusName(orderStatus(o), o), o.paid ? "Yes" : "No", o.paid ? (o.paymentMethod || "") : "", o.adminNote || ""
    ].map(cell).join(",");
  });
  const csv = "\ufeff" + [header.map(cell).join(","), ...rows].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  a.download = `living-oils-orders-${salesPeriod}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

$("#salesPeriods").addEventListener("click", e => {
  const b = e.target.closest("[data-period]");
  if (!b) return;
  salesPeriod = b.dataset.period;
  document.querySelectorAll("#salesPeriods .order-filter").forEach(x => x.classList.toggle("active", x === b));
  renderSales();
});
$("#salesReport").addEventListener("click", e => { if (e.target.closest("#downloadCsvBtn")) downloadCsv(); });

/* ---------- Tabs ---------- */

function switchAdminTab(tabKey) {
  document.querySelectorAll(".admin-tab[data-tab]").forEach(tab => tab.classList.toggle("active", tab.dataset.tab === tabKey));
  document.querySelectorAll(".admin-tab-content").forEach(c => c.classList.remove("active"));
  const map = { orders: "#tabContentOrders", sales: "#tabContentSales", prices: "#tabContentPrices", add: "#tabContentAdd", settings: "#tabContentSettings" };
  $(map[tabKey])?.classList.add("active");
  if (tabKey === "orders") renderOrders();
  if (tabKey === "sales") renderSales();
  if (tabKey === "prices") renderAdminProductList();
  if (tabKey === "add") renderPresetPicker();
}
document.querySelectorAll(".admin-tab[data-tab]").forEach(tab => tab.addEventListener("click", () => switchAdminTab(tab.dataset.tab)));

/* ---------- Prices tab ---------- */

const adminProductListEl = $("#adminProductList");

function renderAdminProductList() {
  if (!catalogLoaded) return;
  adminProductListEl.innerHTML = products.map(p => {
    const id = escapeHtml(p.id);
    const unit = unitOf(p);
    const imageBytes = String(p.image || "").startsWith("data:") ? p.image.length : 0;
    const heavyWarning = imageBytes > LARGE_IMAGE_BYTES
      ? `<div class="admin-warning">⚠️ This photo is ${formatBytes(imageBytes)} and slows the store down for every visitor. Tap “Replace photo” and upload it again: it will be shrunk automatically.</div>`
      : "";
    const allSoldOut = sizesOf(p).length > 0 && sizesOf(p).every(ml => isSoldOut(p, ml));
    return `
      <div class="admin-prod-card${allSoldOut ? " is-sold-out" : ""}" data-admin-card="${id}">
        <div class="admin-prod-head">
          <img src="${escapeHtml(p.image)}" alt="${escapeHtml(p.en)}" class="admin-prod-thumb">
          <div class="admin-prod-titles">
            <h4>${escapeHtml(p.name)} (${escapeHtml(p.en)})${allSoldOut ? ' <span class="admin-soldout-badge">Out of stock</span>' : ""}</h4>
            <small>${escapeHtml(p.desc || "")}</small>
          </div>
          <button type="button" class="btn-danger" data-delete-prod="${id}" title="Remove product">🗑️</button>
        </div>
        ${heavyWarning}
        <div class="admin-unit-row">
          <span class="admin-label">Pack prices</span>
          <label>Sold by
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
                <input type="number" inputmode="numeric" min="0" data-prod-id="${id}" data-prod-ml="${ml}" value="${p.prices[ml] ?? ""}" placeholder="Price">
              </div>
              <label class="soldout-toggle"><input type="checkbox" data-soldout-prod="${id}" data-soldout-ml="${ml}"${isSoldOut(p, ml) ? " checked" : ""}> Sold out</label>
            </div>`).join("")}
        </div>
        <div class="admin-prod-actions">
          <label class="btn-subtle" style="cursor:pointer;">🖼️ Replace photo<input type="file" accept="image/*" data-photo-prod="${id}" hidden></label>
          <button type="button" class="btn-subtle" data-add-size="${id}">＋ Pack size</button>
          <button type="button" class="btn-save-prod" data-save-prod="${id}">💾 Save</button>
        </div>
      </div>`;
  }).join("") || '<p class="admin-muted">No products in the store catalog.</p>';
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
function readSoldOutFromInputs(prodId) {
  const soldOut = {};
  adminProductListEl.querySelectorAll("[data-soldout-prod]").forEach(box => {
    if (box.dataset.soldoutProd === prodId && box.checked) soldOut[box.dataset.soldoutMl] = true;
  });
  return soldOut;
}
function applySoldOut(product) {
  const soldOut = readSoldOutFromInputs(product.id);
  if (Object.keys(soldOut).length) product.soldOut = soldOut; else delete product.soldOut;
}
function readUnitFromInput(prodId) {
  return [...adminProductListEl.querySelectorAll("[data-unit-prod]")].find(s => s.dataset.unitProd === prodId)?.value;
}

adminProductListEl.addEventListener("click", e => {
  const saveBtn = e.target.closest("[data-save-prod]");
  if (saveBtn) {
    const product = products.find(item => item.id === saveBtn.dataset.saveProd);
    if (!product) return;
    const newPrices = readPricesFromInputs(product.id);
    if (!Object.keys(newPrices).length) { showToast("Please enter at least one valid price."); return; }
    product.prices = newPrices;
    product.unit = readUnitFromInput(product.id) || unitOf(product);
    applySoldOut(product);
    saveProductsToSystem(products).then(ok => { if (ok) showToast(`Prices updated for ${product.en} 💰`); });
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
    saveProductsToSystem(products).then(ok => { if (ok) showToast(`Added ${packLabel(ml, unit)} to ${product.en}`); });
    return;
  }

  const delBtn = e.target.closest("[data-delete-prod]");
  if (delBtn) {
    const product = products.find(item => item.id === delBtn.dataset.deleteProd);
    if (!product) return;
    if (confirm(`Delete "${product.en}" from the store catalog?`)) {
      products = products.filter(item => item.id !== product.id);
      saveProductsToSystem(products).then(ok => { if (ok) showToast(`Deleted ${product.en}.`); });
    }
  }
});

adminProductListEl.addEventListener("change", async e => {
  // Ticking "Sold out" saves straight away (together with any prices typed on that card).
  const box = e.target.closest("[data-soldout-prod]");
  if (box) {
    const product = products.find(item => item.id === box.dataset.soldoutProd);
    if (!product) return;
    const newPrices = readPricesFromInputs(product.id);
    if (Object.keys(newPrices).length) product.prices = newPrices;
    product.unit = readUnitFromInput(product.id) || unitOf(product);
    applySoldOut(product);
    const label = `${product.en} ${packLabel(Number(box.dataset.soldoutMl), unitOf(product))}`;
    saveProductsToSystem(products).then(ok => { if (ok) showToast(box.checked ? `${label} marked sold out` : `${label} is back in stock ✓`); });
    return;
  }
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

$("#saveAllPricesBtn").addEventListener("click", () => {
  products.forEach(p => {
    const newPrices = readPricesFromInputs(p.id);
    if (Object.keys(newPrices).length > 0) p.prices = newPrices;
    p.unit = readUnitFromInput(p.id) || unitOf(p);
    applySoldOut(p);
  });
  saveProductsToSystem(products).then(ok => { if (ok) showToast("All prices saved 💾"); });
});

/* ---------- Add product tab ---------- */

const presetPickerEl = $("#presetPicker");
const uploadFileName = $("#uploadFileName");

function renderPresetPicker() {
  const currentVal = $("#newProdImage").value;
  presetPickerEl.innerHTML = PRESET_IMAGES.map(img => `
    <button type="button" class="preset-thumb-btn ${currentVal === img.src ? "selected" : ""}" data-preset-src="${escapeHtml(img.src)}">
      <img src="${escapeHtml(img.src)}" alt="${escapeHtml(img.label)}">
      <span>${escapeHtml(img.label)}</span>
    </button>`).join("");
}

presetPickerEl.addEventListener("click", e => {
  const btn = e.target.closest(".preset-thumb-btn");
  if (!btn) return;
  presetPickerEl.querySelectorAll(".preset-thumb-btn").forEach(b => b.classList.remove("selected"));
  btn.classList.add("selected");
  $("#newProdImage").value = btn.dataset.presetSrc;
  uploadFileName.textContent = "";
});

$("#newProdFileInput").addEventListener("change", async e => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  try {
    const data = await compressImage(file);
    $("#newProdImage").value = data;
    uploadFileName.textContent = `${file.name} (shrunk to ${formatBytes(data.length)})`;
    presetPickerEl.querySelectorAll(".preset-thumb-btn").forEach(b => b.classList.remove("selected"));
  } catch (err) {
    alert("Could not read that image. Please try a JPG or PNG photo.");
  }
});

$("#adminAddProductForm").addEventListener("submit", e => {
  e.preventDefault();
  const en = $("#newProdEn").value.trim();
  const name = $("#newProdName").value.trim();
  const desc = $("#newProdDesc").value.trim();
  const image = $("#newProdImage").value.trim() || "assets/oil-bottle.svg";
  const popular = $("#newProdPopular").checked;
  const unit = $("#newProdUnit").value === "g" ? "g" : "ml";
  const prices = {};
  [1000, 500, 250].forEach(size => {
    const v = Number($(`#newPrice${size}`).value.trim());
    if (v > 0) prices[size] = v;
  });
  if (!Object.keys(prices).length) { alert("Please enter a price for at least one pack size."); return; }

  const id = en.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") + "-" + Math.floor(100 + Math.random() * 900);
  products.push({ id, name, en, desc: desc || `Living Oils ${en.toLowerCase()}.`, image, prices, popular, unit });
  saveProductsToSystem(products).then(ok => { if (ok) showToast(`✨ ${en} added to the store`); });

  e.currentTarget.reset();
  uploadFileName.textContent = "";
  $("#newProdImage").value = "assets/coconut-product.jpg";
  switchAdminTab("prices");
});

/* ---------- Settings tab ---------- */

// UPI ID shown to customers (/settings/payment). The shop falls back to its built-in UPI ID if this is empty.
let paymentRef = null;
function subscribePaymentSettings() {
  if (paymentRef || !firebaseDb) return;
  paymentRef = firebaseDb.ref("settings/payment");
  paymentRef.on("value", snap => {
    const v = snap.val() || {};
    if (document.activeElement !== $("#setUpiId")) $("#setUpiId").value = v.upiId || "9398149487@ptyes";
    if (document.activeElement !== $("#setPayeeName")) $("#setPayeeName").value = v.payeeName || "Living Oils";
  }, err => console.warn("Could not read payment settings:", err && err.code));
}
function unsubscribePaymentSettings() {
  if (paymentRef) paymentRef.off();
  paymentRef = null;
}
$("#paymentSettingsForm").addEventListener("submit", async e => {
  e.preventDefault();
  const upiId = $("#setUpiId").value.trim();
  const payeeName = $("#setPayeeName").value.trim() || "Living Oils";
  if (!/^[a-zA-Z0-9._-]{2,256}@[a-zA-Z]{2,64}$/.test(upiId)) { alert("That doesn't look like a UPI ID. It should look like 9398149487@ptyes."); return; }
  try {
    await firebaseDb.ref("settings/payment").set({ upiId, payeeName: payeeName.slice(0, 60) });
    showNotice("");
    showToast("UPI settings saved 💳");
  } catch (err) {
    console.error("Could not save payment settings:", err);
    showNotice("UPI settings were <strong>not saved</strong>. Publish the latest <strong>database.rules.json</strong> in the Firebase console, then try again.");
  }
});


// Delivery charge and minimum order, read by the shop from /settings/delivery.
const deliveryFields = { deliveryCharge: "#setDeliveryCharge", freeDeliveryAbove: "#setFreeAbove", minOrder: "#setMinOrder" };
let deliveryRef = null;
function subscribeDeliverySettings() {
  if (deliveryRef || !firebaseDb) return;
  deliveryRef = firebaseDb.ref("settings/delivery");
  deliveryRef.on("value", snap => {
    const v = snap.val() || {};
    Object.entries(deliveryFields).forEach(([key, sel]) => {
      if (document.activeElement !== $(sel)) $(sel).value = v[key] ? v[key] : "";
    });
  }, err => console.warn("Could not read delivery settings:", err && err.code));
}
function unsubscribeDeliverySettings() {
  if (deliveryRef) deliveryRef.off();
  deliveryRef = null;
}
$("#deliverySettingsForm").addEventListener("submit", async e => {
  e.preventDefault();
  const data = {};
  Object.entries(deliveryFields).forEach(([key, sel]) => { data[key] = Math.max(0, Math.round(Number($(sel).value) || 0)); });
  if (data.deliveryCharge > 1000 || data.freeDeliveryAbove > 100000 || data.minOrder > 100000) { alert("Those amounts look too large. Please check them."); return; }
  try {
    await firebaseDb.ref("settings/delivery").set(data);
    showNotice("");
    showToast("Delivery settings saved 🚚");
  } catch (err) {
    console.error("Could not save delivery settings:", err);
    showNotice("Delivery settings were <strong>not saved</strong>. Publish the latest <strong>database.rules.json</strong> in the Firebase console (it adds the <code>settings</code> section), then try again.");
  }
});

$("#adminChangePasswordForm").addEventListener("submit", async e => {
  e.preventDefault();
  const cur = $("#currentAdminPwd").value;
  const nxt = $("#newAdminPwd").value;
  const user = firebaseAuth?.currentUser;
  if (!user) { alert("Please sign in again."); return; }
  if (nxt.length < 8) { alert("New password must be at least 8 characters."); return; }
  try {
    const cred = firebase.auth.EmailAuthProvider.credential(user.email, cur);
    await user.reauthenticateWithCredential(cred);
    await user.updatePassword(nxt);
    e.target.reset();
    showToast("Password updated 🔑");
  } catch (err) {
    alert("Could not update password. Check your current password.");
  }
});

$("#resetProductsBtn").addEventListener("click", () => {
  if (confirm("Reset the catalog to the original 6 default products? Custom products will be removed.")) {
    saveProductsToSystem(JSON.parse(JSON.stringify(DEFAULT_PRODUCTS))).then(ok => { if (ok) showToast("Catalog reset to defaults ↺"); });
  }
});

/* ---------- Start ---------- */

window.addEventListener("DOMContentLoaded", () => {
  // firebase-config.js initialises Firebase on DOMContentLoaded, before this runs.
  if (!firebaseAuth) {
    setView("login");
    showNotice("Can't reach the sign-in service. Check your internet connection and reload.");
    return;
  }
  firebaseAuth.onAuthStateChanged(user => {
    if (user) {
      $("#adminWho").textContent = user.email;
      setView("app");
      subscribeOrders();
      subscribeProducts();
      subscribeDeliverySettings();
      subscribePaymentSettings();
      updateAlertsCard();
    } else {
      $("#adminWho").textContent = "Orders, products & prices";
      unsubscribeOrders();
      unsubscribeProducts();
      unsubscribeDeliverySettings();
      unsubscribePaymentSettings();
      showNotice("");
      setView("login");
    }
  });
});

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
