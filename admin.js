/**
 * Living Oils Admin: products & prices, installable as a phone app.
 * Orders are handled in the separate Living Oils Admin (Android) app.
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

/* ---------- Tabs ---------- */

function switchAdminTab(tabKey) {
  document.querySelectorAll(".admin-tab[data-tab]").forEach(tab => tab.classList.toggle("active", tab.dataset.tab === tabKey));
  document.querySelectorAll(".admin-tab-content").forEach(c => c.classList.remove("active"));
  const map = { prices: "#tabContentPrices", add: "#tabContentAdd", settings: "#tabContentSettings" };
  $(map[tabKey])?.classList.add("active");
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
      subscribeProducts();
      subscribeDeliverySettings();
    } else {
      $("#adminWho").textContent = "Products & prices";
      unsubscribeProducts();
      unsubscribeDeliverySettings();
      showNotice("");
      setView("login");
    }
  });
});

if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
}
