const CATEGORY_ICONS = {
  Vegetables: "\u{1F955}",
  Fruits: "\u{1F34E}",
  Dairy: "\u{1F95B}",
  Staples: "\u{1F33E}",
  Meat: "\u{1F356}",
};

// Cart is keyed by "productId::variantLabel" so the same product can sit
// in the cart multiple times at different pack sizes.
const state = {
  products: [],
  search: "",
  cart: JSON.parse(localStorage.getItem("amred_cart") || "{}"), // { "id::label": quantity }
  token: localStorage.getItem("amred_token") || null,
  user: JSON.parse(localStorage.getItem("amred_user") || "null"),
};

const categoryNav = document.getElementById("categoryNav");
const categoryRows = document.getElementById("categoryRows");
const searchResultsSection = document.getElementById("searchResultsSection");
const searchGrid = document.getElementById("searchGrid");
const cartCount = document.getElementById("cartCount");
const cartItemsEl = document.getElementById("cartItems");
const cartTotalEl = document.getElementById("cartTotal");
const cartDrawer = document.getElementById("cartDrawer");
const overlay = document.getElementById("overlay");
const checkoutModal = document.getElementById("checkoutModal");
const confirmModal = document.getElementById("confirmModal");
const modalTotalEl = document.getElementById("modalTotal");

function authHeaders() {
  return state.token ? { Authorization: "Bearer " + state.token } : {};
}
function setSession(token, user) {
  state.token = token;
  state.user = user;
  localStorage.setItem("amred_token", token);
  localStorage.setItem("amred_user", JSON.stringify(user));
  renderAccountBtn();
}
function clearSession() {
  state.token = null;
  state.user = null;
  localStorage.removeItem("amred_token");
  localStorage.removeItem("amred_user");
  renderAccountBtn();
}
function renderAccountBtn() {
  const label = document.getElementById("accountLabel");
  const avatar = document.getElementById("accountAvatar");
  const caret = document.getElementById("accountCaret");
  if (state.user) {
    label.textContent = state.user.name.split(" ")[0];
    avatar.textContent = state.user.name.trim().charAt(0).toUpperCase();
    caret.style.display = "inline";
    document.getElementById("menuName").textContent = state.user.name;
    document.getElementById("menuEmail").textContent = state.user.email;
  } else {
    label.textContent = "Sign in";
    avatar.innerHTML = "&#128100;";
    caret.style.display = "none";
  }
}

// ---------- Toast notifications ----------
function showToast(message, type = "info", duration = 2600) {
  const container = document.getElementById("toastContainer");
  const toast = document.createElement("div");
  toast.className = "toast " + type;
  toast.textContent = message;
  container.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add("show"));
  setTimeout(() => {
    toast.classList.remove("show");
    setTimeout(() => toast.remove(), 300);
  }, duration);
}

function saveCart() { localStorage.setItem("amred_cart", JSON.stringify(state.cart)); }
function getProduct(id) { return state.products.find((p) => p.id === id); }
function getVariant(product, label) { return product?.variants.find((v) => v.label === label); }
function cartKey(id, label) { return id + "::" + label; }

function cartLines() {
  return Object.entries(state.cart)
    .filter(([, qty]) => qty > 0)
    .map(([key, qty]) => {
      const [id, label] = key.split("::");
      const product = getProduct(id);
      const variant = getVariant(product, label);
      return { product, variant, quantity: qty };
    })
    .filter((line) => line.product && line.variant);
}
function cartTotal() { return cartLines().reduce((sum, l) => sum + l.variant.price * l.quantity, 0); }
function cartItemCount() { return cartLines().reduce((sum, l) => sum + l.quantity, 0); }
function formatRs(n) { return "\u20B9" + n.toLocaleString("en-IN"); }
function cheapestVariant(p) { return p.variants.reduce((min, v) => (v.price < min.price ? v : min), p.variants[0]); }

async function loadProducts() {
  const res = await fetch("/api/products");
  const data = await res.json();
  state.products = data.items || [];
  renderCategoryNav();
  renderHome();
  renderCart();
}

function renderCategoryNav() {
  const categories = [...new Set(state.products.map((p) => p.category))];
  categoryNav.innerHTML =
    `<button class="cat-btn active" data-category="all"><span class="cat-icon">\u{1F6D2}</span><span>All</span></button>` +
    categories
      .map(
        (c) =>
          `<button class="cat-btn" data-category="${c}"><span class="cat-icon">${CATEGORY_ICONS[c] || "\u{1F6CD}\uFE0F"}</span><span>${c}</span></button>`
      )
      .join("");

  categoryNav.querySelectorAll(".cat-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      categoryNav.querySelectorAll(".cat-btn").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      const cat = btn.dataset.category;
      if (cat === "all") {
        document.getElementById("bannerCarousel").scrollIntoView({ behavior: "smooth" });
        renderHome();
      } else {
        const target = document.getElementById("row-" + cat);
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
  });
}

// ---------- Product card with a variant (pack size) selector ----------
function productCardHTML(p) {
  const cardId = "card-" + p.id;
  const defaultVariant = cheapestVariant(p);
  const selectedLabel = p._selectedVariant || defaultVariant.label;
  const variant = getVariant(p, selectedLabel) || defaultVariant;
  const qty = state.cart[cartKey(p.id, variant.label)] || 0;

  const variantPills = p.variants
    .map(
      (v) => `<button type="button" class="variant-pill ${v.label === variant.label ? "active" : ""}"
                data-product="${p.id}" data-label="${v.label}">${v.label}</button>`
    )
    .join("");

  return `
    <div class="product-card" id="${cardId}">
      <div class="product-img-wrap">
        <img src="${p.image}" alt="${p.name}" loading="lazy" onerror="this.src='https://via.placeholder.com/300x200?text=${encodeURIComponent(p.name)}'" />
      </div>
      <div class="product-body">
        <p class="product-name">${p.name}</p>
        <div class="variant-pills" data-product="${p.id}">${variantPills}</div>
        <p class="product-price">${formatRs(variant.price)} <span class="product-unit-inline">/ ${variant.label}</span></p>
        ${
          qty > 0
            ? `<div class="qty-row">
                <button class="qty-btn" data-action="dec" data-id="${p.id}" data-label="${variant.label}">&minus;</button>
                <input class="qty-input" type="number" min="0" max="${variant.stock ?? 99}" value="${qty}" data-action="set" data-id="${p.id}" data-label="${variant.label}" />
                <button class="qty-btn" data-action="inc" data-id="${p.id}" data-label="${variant.label}">+</button>
              </div>`
            : `<button class="add-btn" data-action="add" data-id="${p.id}" data-label="${variant.label}">ADD</button>`
        }
      </div>
    </div>`;
}

function applyQtyChange(id, label, mutate) {
  const product = getProduct(id);
  const variant = getVariant(product, label);
  const key = cartKey(id, label);
  let qty = mutate(state.cart[key] || 0);
  if (isNaN(qty) || qty < 0) qty = 0;
  if (variant?.stock !== undefined) qty = Math.min(qty, variant.stock);
  state.cart[key] = qty;
  saveCart();
}

function wireProductActions(container) {
  // Variant pill switching (just changes which variant is shown/selected, doesn't touch cart)
  container.querySelectorAll(".variant-pill").forEach((btn) => {
    btn.addEventListener("click", () => {
      const product = getProduct(btn.dataset.product);
      if (product) product._selectedVariant = btn.dataset.label;
      rerenderAll();
    });
  });

  container.querySelectorAll("[data-action]").forEach((el) => {
    const id = el.dataset.id;
    const label = el.dataset.label;
    if (el.dataset.action === "set") {
      el.addEventListener("change", () => {
        applyQtyChange(id, label, () => parseInt(el.value, 10));
        rerenderAll();
      });
      return;
    }
    el.addEventListener("click", () => {
      const action = el.dataset.action;
      if (action === "add") {
        applyQtyChange(id, label, (q) => q + 1);
        const product = getProduct(id);
        if (product) showToast(`${product.name} (${label}) added to cart`, "success", 1800);
      } else if (action === "inc") {
        applyQtyChange(id, label, (q) => q + 1);
      } else if (action === "dec") {
        applyQtyChange(id, label, (q) => q - 1);
      }
      rerenderAll();
    });
  });
}

function rerenderAll() {
  renderHome();
  renderCart();
  if (!searchResultsSection.classList.contains("hidden")) renderSearch();
}

function renderHome() {
  if (state.search.trim()) {
    searchResultsSection.classList.remove("hidden");
    categoryRows.classList.add("hidden");
    renderSearch();
    return;
  }
  searchResultsSection.classList.add("hidden");
  categoryRows.classList.remove("hidden");

  const categories = [...new Set(state.products.map((p) => p.category))];
  categoryRows.innerHTML = categories
    .map(
      (cat) => `
      <section class="category-row" id="row-${cat}">
        <h2 class="section-title"><span>${CATEGORY_ICONS[cat] || ""} ${cat}</span></h2>
        <div class="row-scroll" data-category="${cat}"></div>
      </section>`
    )
    .join("");

  categories.forEach((cat) => {
    const row = categoryRows.querySelector(`.row-scroll[data-category="${cat}"]`);
    const items = state.products.filter((p) => p.category === cat);
    row.innerHTML = items.map(productCardHTML).join("");
    wireProductActions(row);
  });
}

function renderSearch() {
  const term = state.search.trim().toLowerCase();
  const filtered = state.products.filter((p) => p.name.toLowerCase().includes(term));
  searchGrid.innerHTML = filtered.length
    ? filtered.map(productCardHTML).join("")
    : `<p style="color:#6b6f6c;grid-column:1/-1;">No products found for "${state.search}".</p>`;
  wireProductActions(searchGrid);
}

function renderCart() {
  const lines = cartLines();
  cartCount.textContent = cartItemCount();

  if (!lines.length) {
    cartItemsEl.innerHTML = `<p class="empty-msg">Your cart is empty.</p>`;
  } else {
    cartItemsEl.innerHTML = lines
      .map(
        (l) => `
        <div class="cart-line">
          <img src="${l.product.image}" alt="${l.product.name}" />
          <div class="cart-line-info">
            <p class="name">${l.product.name} <span class="cart-line-variant">(${l.variant.label})</span></p>
            <p class="price">${formatRs(l.variant.price)} &times; ${l.quantity} = ${formatRs(l.variant.price * l.quantity)}</p>
            <div class="cart-line-qty">
              <button class="qty-btn" data-action="dec" data-id="${l.product.id}" data-label="${l.variant.label}">&minus;</button>
              <input class="qty-input" type="number" min="0" max="${l.variant.stock ?? 99}" value="${l.quantity}" data-action="set" data-id="${l.product.id}" data-label="${l.variant.label}" />
              <button class="qty-btn" data-action="inc" data-id="${l.product.id}" data-label="${l.variant.label}">+</button>
            </div>
          </div>
          <button class="cart-line-remove" data-id="${l.product.id}" data-label="${l.variant.label}" title="Remove">&times;</button>
        </div>`
      )
      .join("");

    wireProductActions(cartItemsEl);
    cartItemsEl.querySelectorAll(".cart-line-remove").forEach((btn) => {
      btn.addEventListener("click", () => {
        delete state.cart[cartKey(btn.dataset.id, btn.dataset.label)];
        saveCart();
        rerenderAll();
      });
    });
  }
  cartTotalEl.textContent = formatRs(cartTotal());
}

// ---------- Banner carousel ----------
(function initCarousel() {
  const track = document.getElementById("bannerTrack");
  const dotsWrap = document.getElementById("bannerDots");
  const slides = track.querySelectorAll(".banner-slide");
  let index = 0;

  slides.forEach((_, i) => {
    const dot = document.createElement("span");
    if (i === 0) dot.classList.add("active");
    dot.addEventListener("click", () => goTo(i));
    dotsWrap.appendChild(dot);
  });

  function goTo(i) {
    index = i;
    track.style.transform = `translateX(-${index * 100}%)`;
    dotsWrap.querySelectorAll("span").forEach((d, di) => d.classList.toggle("active", di === index));
  }

  setInterval(() => goTo((index + 1) % slides.length), 4000);
})();

// ---------- Cart drawer ----------
document.getElementById("cartToggle").addEventListener("click", () => {
  cartDrawer.classList.add("open");
  overlay.classList.add("show");
});
document.getElementById("closeCart").addEventListener("click", closeDrawer);
overlay.addEventListener("click", closeDrawer);
function closeDrawer() {
  cartDrawer.classList.remove("open");
  overlay.classList.remove("show");
}

// ---------- Search ----------
document.getElementById("searchInput").addEventListener("input", (e) => {
  state.search = e.target.value;
  renderHome();
});

// ---------- Auto location & pincode detection ----------
const locValueEl = document.getElementById("locValue");
const locLabelEl = document.getElementById("locLabel");
const LOCATION_KEY = "amred_location";

// Restore a previously detected/entered location
(function restoreLocation() {
  const saved = JSON.parse(localStorage.getItem(LOCATION_KEY) || "null");
  if (saved && saved.text) {
    locLabelEl.textContent = "Delivering to";
    locValueEl.textContent = saved.text;
  }
})();

function saveLocation(text, pincode) {
  localStorage.setItem(LOCATION_KEY, JSON.stringify({ text, pincode: pincode || null }));
}

// Reverse-geocode lat/lng to an address using OpenStreetMap Nominatim (free, no key).
async function reverseGeocode(lat, lon) {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&zoom=18&addressdetails=1`;
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error("Could not look up your address");
  return res.json();
}

function pickAreaName(addr) {
  if (!addr) return "your area";
  return (
    addr.suburb || addr.neighbourhood || addr.village || addr.town ||
    addr.city_district || addr.city || addr.county || addr.state_district ||
    addr.state || "your area"
  );
}

async function detectLocation({ silent = false } = {}) {
  if (!("geolocation" in navigator)) {
    if (!silent) showToast("Location is not supported on this device", "error");
    return;
  }

  locLabelEl.textContent = "Detecting...";
  locValueEl.textContent = "please allow location access";

  navigator.geolocation.getCurrentPosition(
    async (pos) => {
      try {
        const { latitude, longitude } = pos.coords;
        const data = await reverseGeocode(latitude, longitude);
        const addr = data.address || {};
        const pincode = addr.postcode || null;
        const area = pickAreaName(addr);
        const text = pincode ? `${pincode}, ${area}` : area;

        locLabelEl.textContent = "Delivering to";
        locValueEl.textContent = text;
        saveLocation(text, pincode);
        showToast(pincode ? `Location detected: ${pincode}` : `Location detected: ${area}`, "success");
      } catch (err) {
        locLabelEl.textContent = "Delivering to";
        locValueEl.textContent = "Tap to set location";
        if (!silent) showToast(err.message || "Could not detect location", "error");
      }
    },
    (err) => {
      locLabelEl.textContent = "Delivering to";
      const saved = JSON.parse(localStorage.getItem(LOCATION_KEY) || "null");
      locValueEl.textContent = saved && saved.text ? saved.text : "Tap to set location";
      if (!silent) {
        const msg =
          err.code === err.PERMISSION_DENIED
            ? "Location permission denied. You can enter your pincode manually."
            : "Could not get your location. Try entering your pincode manually.";
        showToast(msg, "info", 3200);
      }
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
  );
}

// Clicking the pill: detect automatically, or long-flow fallback to manual entry.
document.getElementById("locationPill").addEventListener("click", () => {
  detectLocation({ silent: false });
});

// Optional manual override via double-click (e.g. to set a delivery pincode by hand)
document.getElementById("locationPill").addEventListener("dblclick", (e) => {
  e.preventDefault();
  const pin = prompt("Enter your delivery pincode:");
  if (pin && /^\d{6}$/.test(pin.trim())) {
    const text = pin.trim() + ", your area";
    locLabelEl.textContent = "Delivering to";
    locValueEl.textContent = text;
    saveLocation(text, pin.trim());
    showToast("Pincode set to " + pin.trim(), "success");
  } else if (pin) {
    showToast("Please enter a valid 6-digit pincode", "error");
  }
});

// Auto-attempt detection on first load if we have permission already and no saved location.
(function autoDetectOnLoad() {
  const saved = JSON.parse(localStorage.getItem(LOCATION_KEY) || "null");
  if (saved && saved.text) return; // already known
  if (!navigator.permissions || !navigator.geolocation) return;
  navigator.permissions
    .query({ name: "geolocation" })
    .then((status) => {
      // Only auto-detect silently if the user has already granted permission before;
      // otherwise wait for them to tap the pill so we don't prompt unexpectedly.
      if (status.state === "granted") detectLocation({ silent: true });
    })
    .catch(() => {});
})();

// ---------- Auth modal ----------
const authModal = document.getElementById("authModal");
const loginForm = document.getElementById("loginForm");
const signupForm = document.getElementById("signupForm");
const authTitle = document.getElementById("authTitle");

const accountMenu = document.getElementById("accountMenu");

document.getElementById("accountBtn").addEventListener("click", (e) => {
  e.stopPropagation();
  if (!state.user) {
    showLoginView();
    authModal.classList.add("show");
    return;
  }
  accountMenu.classList.toggle("open");
});

// Close the dropdown when clicking outside it
document.addEventListener("click", (e) => {
  if (!document.getElementById("accountWrap").contains(e.target)) {
    accountMenu.classList.remove("open");
  }
});

document.getElementById("menuSignout").addEventListener("click", () => {
  clearSession();
  accountMenu.classList.remove("open");
  showToast("Signed out", "info");
});

document.getElementById("menuMyOrders").addEventListener("click", () => {
  accountMenu.classList.remove("open");
  openMyOrders();
});

document.getElementById("closeAuth").addEventListener("click", () => authModal.classList.remove("show"));

function showLoginView() {
  loginForm.classList.remove("hidden");
  signupForm.classList.add("hidden");
  authTitle.textContent = "Sign in";
}
function showSignupView() {
  signupForm.classList.remove("hidden");
  loginForm.classList.add("hidden");
  authTitle.textContent = "Create an account";
}
document.getElementById("showSignup").addEventListener("click", (e) => { e.preventDefault(); showSignupView(); });
document.getElementById("showLogin").addEventListener("click", (e) => { e.preventDefault(); showLoginView(); });

loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("loginEmail").value;
  const password = document.getElementById("loginPassword").value;
  try {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Login failed");
    setSession(data.token, data.user);
    authModal.classList.remove("show");
    loginForm.reset();
    showToast("Welcome back, " + data.user.name.split(" ")[0] + "!", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
});

signupForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = document.getElementById("signupName").value;
  const email = document.getElementById("signupEmail").value;
  const password = document.getElementById("signupPassword").value;
  try {
    const res = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Signup failed");
    setSession(data.token, data.user);
    authModal.classList.remove("show");
    signupForm.reset();
    showToast("Account created. Welcome to AMRED Agro!", "success");
  } catch (err) {
    showToast(err.message, "error");
  }
});

renderAccountBtn();

// ---------- My Orders tracker ----------
const ORDER_STAGES = ["Placed", "Packed", "Out for delivery", "Delivered"];
const ordersModal = document.getElementById("ordersModal");
const ordersList = document.getElementById("ordersList");

async function openMyOrders() {
  if (!state.token) {
    showLoginView();
    authModal.classList.add("show");
    showToast("Please sign in to view your orders", "info");
    return;
  }
  ordersList.innerHTML = `<p class="empty-msg">Loading your orders...</p>`;
  ordersModal.classList.add("show");

  try {
    const res = await fetch("/api/orders/mine", { headers: authHeaders() });
    if (res.status === 401) {
      clearSession();
      throw new Error("Your session expired. Please sign in again.");
    }
    const data = await res.json();
    renderOrdersList(data.items || []);
  } catch (err) {
    ordersList.innerHTML = `<p class="empty-msg">${err.message}</p>`;
  }
}

document.getElementById("closeOrders").addEventListener("click", () => ordersModal.classList.remove("show"));

function renderOrdersList(orders) {
  if (!orders.length) {
    ordersList.innerHTML = `<p class="empty-msg">You haven't placed any orders yet.</p>`;
    return;
  }
  ordersList.innerHTML = orders.map(orderCardHTML).join("");
}

function orderCardHTML(o) {
  const itemsSummary = o.items.map((i) => `${i.name}${i.variant ? " (" + i.variant + ")" : ""} \u00d7${i.quantity}`).join(", ");
  const isCancelled = o.status === "Cancelled";
  const currentIdx = ORDER_STAGES.indexOf(o.status);

  const steps = ORDER_STAGES.map((stage, i) => {
    let cls = "tracker-step";
    if (!isCancelled && i <= currentIdx) cls += " done";
    return `
      <div class="${cls}">
        <div class="tracker-line"></div>
        <div class="tracker-dot"></div>
        <div class="tracker-label">${stage}</div>
      </div>`;
  }).join("");

  return `
    <div class="order-card">
      <div class="order-card-head">
        <code>#${o.orderId.slice(0, 8)}</code>
        <span class="order-total">${formatRs(o.total)}</span>
      </div>
      <p class="order-items-summary">${itemsSummary}</p>
      <p class="order-date">Placed on ${new Date(o.createdAt).toLocaleString("en-IN")}${o.deliverySlot ? " &middot; Slot: " + o.deliverySlot : ""}</p>
      ${
        isCancelled
          ? `<p style="color:#d9534f;font-size:13px;font-weight:600;">Order cancelled</p>`
          : `<div class="tracker">${steps}</div>`
      }
    </div>`;
}

// ---------- Checkout flow ----------
document.getElementById("checkoutBtn").addEventListener("click", () => {
  if (!cartLines().length) {
    showToast("Your cart is empty", "info");
    return;
  }
  if (!state.token) {
    closeDrawer();
    showLoginView();
    authModal.classList.add("show");
    showToast("Please sign in to checkout", "info");
    return;
  }
  modalTotalEl.textContent = formatRs(cartTotal());
  checkoutModal.classList.add("show");
});
document.getElementById("closeCheckout").addEventListener("click", () => {
  checkoutModal.classList.remove("show");
});

document.getElementById("checkoutForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const name = document.getElementById("custName").value;
  const phone = document.getElementById("custPhone").value;
  const address = document.getElementById("custAddress").value;
  const deliverySlot = document.getElementById("custSlot").value;

  const items = cartLines().map((l) => ({
    id: l.product.id,
    name: l.product.name,
    variant: l.variant.label,
    price: l.variant.price,
    quantity: l.quantity,
  }));

  try {
    const res = await fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ items, name, phone, address, deliverySlot }),
    });
    const data = await res.json();
    if (res.status === 401) {
      clearSession();
      throw new Error("Your session expired. Please sign in again.");
    }
    if (!res.ok) throw new Error(data.message || "Order failed");

    checkoutModal.classList.remove("show");
    document.getElementById("confirmOrderId").textContent = data.orderId;
    document.getElementById("confirmTotal").textContent = "Total paid: " + formatRs(data.total);
    document.getElementById("confirmSlot").textContent = "Delivery slot: " + deliverySlot;
    confirmModal.classList.add("show");
    showToast("Order placed successfully!", "success");

    state.cart = {};
    saveCart();
    rerenderAll();
    closeDrawer();
    document.getElementById("checkoutForm").reset();
  } catch (err) {
    showToast("Could not place order: " + err.message, "error");
  }
});

document.getElementById("confirmCloseBtn").addEventListener("click", () => {
  confirmModal.classList.remove("show");
});

loadProducts();
