const adminState = {
  token: localStorage.getItem("amred_admin_token") || null,
  user: JSON.parse(localStorage.getItem("amred_admin_user") || "null"),
  products: [],
  orders: [],
};

const loginScreen = document.getElementById("loginScreen");
const dashboard = document.getElementById("dashboard");

function authHeaders() {
  return adminState.token
    ? { Authorization: "Bearer " + adminState.token, "Content-Type": "application/json" }
    : { "Content-Type": "application/json" };
}

function setSession(token, user) {
  adminState.token = token;
  adminState.user = user;
  localStorage.setItem("amred_admin_token", token);
  localStorage.setItem("amred_admin_user", JSON.stringify(user));
}

function clearSession() {
  adminState.token = null;
  adminState.user = null;
  localStorage.removeItem("amred_admin_token");
  localStorage.removeItem("amred_admin_user");
}

function showDashboard() {
  loginScreen.classList.add("hidden");
  dashboard.classList.remove("hidden");
  document.getElementById("adminNameLabel").textContent = adminState.user.name + " (" + adminState.user.email + ")";
  loadProducts();
  loadOrders();
}

function showLogin() {
  dashboard.classList.add("hidden");
  loginScreen.classList.remove("hidden");
}

// ---------- Login ----------
document.getElementById("adminLoginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = document.getElementById("adminEmail").value;
  const password = document.getElementById("adminPassword").value;
  try {
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || "Login failed");
    if (data.user.role !== "admin") throw new Error("This account does not have admin access");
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
    if (btn.dataset.tab === "delivery") loadStaff();
  });
});

// ---------- Delivery staff ----------
async function loadStaff() {
  const res = await fetch("/api/admin/users", { headers: authHeaders() });
  if (res.status === 401 || res.status === 403) return handleAuthError();
  const data = await res.json();
  const staff = (data.items || []).filter((u) => u.role === "delivery");
  renderStaffTable(staff);
}

function renderStaffTable(staff) {
  const tbody = document.getElementById("staffTbody");
  if (!staff.length) {
    tbody.innerHTML = `<tr class="empty-row"><td colspan="4">No delivery staff yet. Click "Add delivery staff" to create one.</td></tr>`;
    return;
  }
  tbody.innerHTML = staff
    .map(
      (s) => `
      <tr>
        <td>${s.name}</td>
        <td>${s.email}</td>
        <td>${new Date(s.createdAt).toLocaleDateString("en-IN")}</td>
        <td><button class="icon-action danger" data-action="remove-staff" data-id="${s.id}">Remove</button></td>
      </tr>`
    )
    .join("");

  tbody.querySelectorAll("[data-action='remove-staff']").forEach((btn) => {
    btn.addEventListener("click", () => removeStaff(btn.dataset.id));
  });
}

const staffModal = document.getElementById("staffModal");
document.getElementById("addStaffBtn").addEventListener("click", () => staffModal.classList.add("show"));
document.getElementById("closeStaffModal").addEventListener("click", () => staffModal.classList.remove("show"));

document.getElementById("staffForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const payload = {
    name: document.getElementById("sName").value,
    email: document.getElementById("sEmail").value,
    password: document.getElementById("sPassword").value,
  };
  try {
    const res = await fetch("/api/admin/delivery-staff", {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (res.status === 401 || res.status === 403) return handleAuthError();
    if (!res.ok) throw new Error(data.message || "Could not create account");
    staffModal.classList.remove("show");
    document.getElementById("staffForm").reset();
    loadStaff();
  } catch (err) {
    alert(err.message);
  }
});

async function removeStaff(id) {
  if (!confirm("Remove this delivery staff account? They will no longer be able to sign in.")) return;
  const res = await fetch(`/api/admin/delivery-staff/${id}`, { method: "DELETE", headers: authHeaders() });
  if (res.status === 401 || res.status === 403) return handleAuthError();
  if (!res.ok) {
    const data = await res.json();
    alert(data.message || "Could not remove account");
    return;
  }
  loadStaff();
}

// ---------- Products ----------
async function loadProducts() {
  const res = await fetch("/api/admin/products", { headers: authHeaders() });
  if (res.status === 401 || res.status === 403) return handleAuthError();
  const data = await res.json();
  adminState.products = data.items || [];
  renderProductsTable();
}

function renderProductsTable() {
  const tbody = document.getElementById("productsTbody");
  if (!adminState.products.length) {
    tbody.innerHTML = `<tr class="empty-row"><td colspan="5">No products yet. Click "Add product" to create one.</td></tr>`;
    return;
  }
  tbody.innerHTML = adminState.products
    .map((p) => {
      const variantsSummary = (p.variants || [])
        .map((v) => `${v.label}: &#8377;${v.price} (stock ${v.stock})`)
        .join("<br/>");
      return `
      <tr>
        <td><img src="${p.image}" alt="${p.name}" onerror="this.style.opacity=0.2" /></td>
        <td>${p.name}</td>
        <td>${p.category}</td>
        <td style="font-size:11px;">${variantsSummary}</td>
        <td>
          <div class="row-actions">
            <button class="icon-action" data-action="edit" data-id="${p.id}">Edit</button>
            <button class="icon-action danger" data-action="delete" data-id="${p.id}">Delete</button>
          </div>
        </td>
      </tr>`;
    })
    .join("");

  tbody.querySelectorAll("[data-action='edit']").forEach((btn) => {
    btn.addEventListener("click", () => openProductModal(btn.dataset.id));
  });
  tbody.querySelectorAll("[data-action='delete']").forEach((btn) => {
    btn.addEventListener("click", () => deleteProduct(btn.dataset.id));
  });
}

const productModal = document.getElementById("productModal");
const productForm = document.getElementById("productForm");
const productModalTitle = document.getElementById("productModalTitle");
const pIdHidden = document.getElementById("pId");
const pIdInput = document.getElementById("pIdInput");

document.getElementById("addProductBtn").addEventListener("click", () => openProductModal(null));
document.getElementById("closeProductModal").addEventListener("click", () => productModal.classList.remove("show"));

const variantRowsEl = document.getElementById("variantRows");

function variantRowHTML(v = { label: "", price: "", stock: "" }) {
  return `
    <div class="variant-row">
      <input type="text" class="v-label" placeholder="e.g. 500g" value="${v.label}" required />
      <input type="number" class="v-price" placeholder="Price (&#8377;)" min="0" step="0.01" value="${v.price}" required />
      <input type="number" class="v-stock" placeholder="Stock" min="0" value="${v.stock}" required />
      <button type="button" class="remove-variant" title="Remove this size">&times;</button>
    </div>`;
}

function addVariantRow(variant) {
  variantRowsEl.insertAdjacentHTML("beforeend", variantRowHTML(variant));
  const row = variantRowsEl.lastElementChild;
  row.querySelector(".remove-variant").addEventListener("click", () => {
    if (variantRowsEl.children.length > 1) row.remove();
    else alert("A product needs at least one pack size.");
  });
}

document.getElementById("addVariantRow").addEventListener("click", () => addVariantRow());

function openProductModal(productId) {
  const product = productId ? adminState.products.find((p) => p.id === productId) : null;
  productModalTitle.textContent = product ? "Edit product" : "Add product";
  pIdHidden.value = product ? product.id : "";
  pIdInput.value = product ? product.id : "";
  pIdInput.disabled = !!product;
  document.getElementById("pName").value = product ? product.name : "";
  document.getElementById("pCategory").value = product ? product.category : "";
  document.getElementById("pImage").value = product ? product.image : "";

  variantRowsEl.innerHTML = "";
  if (product && product.variants && product.variants.length) {
    product.variants.forEach((v) => addVariantRow(v));
  } else {
    addVariantRow();
  }

  productModal.classList.add("show");
}

productForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const isEdit = !!pIdHidden.value;

  const variants = Array.from(variantRowsEl.querySelectorAll(".variant-row")).map((row) => ({
    label: row.querySelector(".v-label").value.trim(),
    price: parseFloat(row.querySelector(".v-price").value),
    stock: parseInt(row.querySelector(".v-stock").value, 10),
  }));

  if (!variants.length || variants.some((v) => !v.label || isNaN(v.price))) {
    alert("Every pack size needs a label and a valid price.");
    return;
  }

  const payload = {
    id: pIdInput.value.trim(),
    name: document.getElementById("pName").value,
    category: document.getElementById("pCategory").value,
    image: document.getElementById("pImage").value,
    variants,
  };

  try {
    const res = await fetch(isEdit ? `/api/admin/products/${pIdHidden.value}` : "/api/admin/products", {
      method: isEdit ? "PUT" : "POST",
      headers: authHeaders(),
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (res.status === 401 || res.status === 403) return handleAuthError();
    if (!res.ok) throw new Error(data.message || "Could not save product");

    productModal.classList.remove("show");
    pIdInput.disabled = false;
    await loadProducts();
  } catch (err) {
    alert(err.message);
  }
});

async function deleteProduct(id) {
  if (!confirm("Delete this product? This cannot be undone.")) return;
  const res = await fetch(`/api/admin/products/${id}`, { method: "DELETE", headers: authHeaders() });
  if (res.status === 401 || res.status === 403) return handleAuthError();
  if (!res.ok) {
    const data = await res.json();
    alert(data.message || "Could not delete product");
    return;
  }
  loadProducts();
}

// ---------- Orders ----------
const STATUS_OPTIONS = ["Placed", "Packed", "Out for delivery", "Delivered", "Cancelled"];

async function loadOrders() {
  const res = await fetch("/api/admin/orders", { headers: authHeaders() });
  if (res.status === 401 || res.status === 403) return handleAuthError();
  const data = await res.json();
  adminState.orders = data.items || [];
  renderOrdersTable();
}

function renderOrdersTable() {
  const tbody = document.getElementById("ordersTbody");
  if (!adminState.orders.length) {
    tbody.innerHTML = `<tr class="empty-row"><td colspan="6">No orders placed yet.</td></tr>`;
    return;
  }
  tbody.innerHTML = adminState.orders
    .map((o) => {
      const itemsSummary = o.items.map((i) => `${i.name}${i.variant ? " (" + i.variant + ")" : ""} &times;${i.quantity}`).join(", ");
      const options = STATUS_OPTIONS.map(
        (s) => `<option value="${s}" ${s === o.status ? "selected" : ""}>${s}</option>`
      ).join("");
      return `
        <tr>
          <td><code>${o.orderId.slice(0, 8)}</code></td>
          <td>${o.name || "-"}<br/><span style="color:#999;font-size:11px">${o.customerEmail || ""}</span></td>
          <td style="max-width:220px">${itemsSummary}</td>
          <td style="font-size:11px;">${o.deliverySlot || "-"}</td>
          <td>&#8377;${o.total}</td>
          <td>${new Date(o.createdAt).toLocaleString("en-IN")}</td>
          <td>
            <select class="status-select" data-id="${o.orderId}">${options}</select>
          </td>
        </tr>`;
    })
    .join("");

  tbody.querySelectorAll(".status-select").forEach((sel) => {
    sel.addEventListener("change", () => updateOrderStatus(sel.dataset.id, sel.value));
  });
}

async function updateOrderStatus(orderId, status) {
  const res = await fetch(`/api/admin/orders/${orderId}/status`, {
    method: "PUT",
    headers: authHeaders(),
    body: JSON.stringify({ status }),
  });
  if (res.status === 401 || res.status === 403) return handleAuthError();
  if (!res.ok) {
    const data = await res.json();
    alert(data.message || "Could not update status");
    loadOrders();
    return;
  }
  loadOrders();
}

function handleAuthError() {
  clearSession();
  showLogin();
  alert("Your admin session expired. Please sign in again.");
}

// ---------- Boot ----------
if (adminState.token && adminState.user) {
  showDashboard();
} else {
  showLogin();
}
