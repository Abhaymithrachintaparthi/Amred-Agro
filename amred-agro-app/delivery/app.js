const delState = {
  token: localStorage.getItem("amred_delivery_token") || null,
  user: JSON.parse(localStorage.getItem("amred_delivery_user") || "null"),
};

const loginScreen = document.getElementById("loginScreen");
const dashboard = document.getElementById("dashboard");

function authHeaders() {
  return delState.token
    ? { Authorization: "Bearer " + delState.token, "Content-Type": "application/json" }
    : { "Content-Type": "application/json" };
}

function setSession(token, user) {
  delState.token = token;
  delState.user = user;
  localStorage.setItem("amred_delivery_token", token);
  localStorage.setItem("amred_delivery_user", JSON.stringify(user));
}
function clearSession() {
  delState.token = null;
  delState.user = null;
  localStorage.removeItem("amred_delivery_token");
  localStorage.removeItem("amred_delivery_user");
}

function showDashboard() {
  loginScreen.classList.add("hidden");
  dashboard.classList.remove("hidden");
  document.getElementById("delNameLabel").textContent = delState.user.name;
  loadPending();
}
function showLogin() {
  dashboard.classList.add("hidden");
  loginScreen.classList.remove("hidden");
}

document.getElementById("deliveryLoginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("delEmail").value;
  const password = document.getElementById("delPassword").value;
  try {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Login failed");
    if (data.user.role !== "delivery") throw new Error("This account does not have delivery access");
    setSession(data.token, data.user);
    showDashboard();
  } catch (err) {
    alert(err.message);
  }
});

document.getElementById("logoutBtn").addEventListener("click", () => {
  clearSession();
  showLogin();
});

// ---------- Tabs ----------
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.add("hidden"));
    document.getElementById("tab-" + btn.dataset.tab).classList.remove("hidden");
    if (btn.dataset.tab === "completed") loadCompleted();
  });
});

function handleAuthError() {
  clearSession();
  showLogin();
  alert("Your session expired. Please sign in again.");
}

// ---------- Pending (to deliver) ----------
async function loadPending() {
  const list = document.getElementById("pendingList");
  list.innerHTML = `<p class="empty-msg">Loading...</p>`;
  const res = await fetch("/api/delivery/orders", { headers: authHeaders() });
  if (res.status === 401 || res.status === 403) return handleAuthError();
  const data = await res.json();
  renderOrders(list, data.items || [], true);
}
document.getElementById("refreshPending").addEventListener("click", loadPending);

// ---------- Completed ----------
async function loadCompleted() {
  const list = document.getElementById("completedList");
  list.innerHTML = `<p class="empty-msg">Loading...</p>`;
  const res = await fetch("/api/delivery/orders/completed", { headers: authHeaders() });
  if (res.status === 401 || res.status === 403) return handleAuthError();
  const data = await res.json();
  renderOrders(list, data.items || [], false);
}
document.getElementById("refreshCompleted").addEventListener("click", loadCompleted);

function statusClass(status) {
  return "status-" + status.replace(/\s+/g, "-");
}

function renderOrders(container, orders, actionable) {
  if (!orders.length) {
    container.innerHTML = `<p class="empty-msg">${actionable ? "No orders waiting for delivery right now." : "No deliveries completed yet."}</p>`;
    return;
  }
  container.innerHTML = orders.map((o) => orderCardHTML(o, actionable)).join("");

  if (actionable) {
    container.querySelectorAll("[data-action='out']").forEach((btn) => {
      btn.addEventListener("click", () => updateStatus(btn.dataset.id, "Out for delivery"));
    });
    container.querySelectorAll("[data-action='delivered']").forEach((btn) => {
      btn.addEventListener("click", () => updateStatus(btn.dataset.id, "Delivered"));
    });
  }
}

function orderCardHTML(o, actionable) {
  const itemsSummary = o.items.map((i) => `${i.name}${i.variant ? " (" + i.variant + ")" : ""} \u00d7${i.quantity}`).join(", ");
  const phoneDigits = (o.phone || "").replace(/\D/g, "");

  const actions = `
    <div class="order-actions">
      ${phoneDigits ? `<a class="btn-call" href="tel:${phoneDigits}">&#128222; Call customer</a>` : ""}
      ${o.status !== "Out for delivery" ? `<button class="btn-out" data-action="out" data-id="${o.orderId}">Mark out for delivery</button>` : ""}
      <button class="btn-delivered" data-action="delivered" data-id="${o.orderId}">Mark delivered</button>
    </div>`;

  return `
    <div class="order-card">
      <div class="order-card-head">
        <code>#${o.orderId.slice(0, 8)}</code>
        <span class="order-total">\u20B9${o.total}</span>
      </div>
      <span class="status-pill ${statusClass(o.status)}">${o.status}</span>

      <div class="customer-block">
        <p class="cust-name">${o.name || "Unknown customer"} ${phoneDigits ? `&middot; <a href="tel:${phoneDigits}">${o.phone}</a>` : ""}</p>
        <p class="cust-address">${o.address || "No address provided"}</p>
        ${o.deliverySlot ? `<p class="cust-slot">Requested slot: ${o.deliverySlot}</p>` : ""}
      </div>

      <p class="order-items-summary">${itemsSummary}</p>

      ${actionable ? actions : ""}
    </div>`;
}

async function updateStatus(orderId, status) {
  const res = await fetch(`/api/delivery/orders/${orderId}/status`, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify({ status }),
  });
  if (res.status === 401 || res.status === 403) return handleAuthError();
  if (!res.ok) {
    const data = await res.json();
    alert(data.message || "Could not update status");
    return;
  }
  loadPending();
}

// ---------- Boot ----------
if (delState.token && delState.user) {
  showDashboard();
} else {
  showLogin();
}
