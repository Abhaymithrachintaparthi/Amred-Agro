const express = require("express");
const path = require("path");
const { randomUUID } = require("crypto");

const { readJSON, writeJSON } = require("./lib/store");
const { hashPassword, verifyPassword, signToken, requireAuth, requireAdmin, requireDelivery } = require("./lib/auth");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));
app.use("/admin", express.static(path.join(__dirname, "admin")));
app.use("/delivery", express.static(path.join(__dirname, "delivery")));

// ---------- One-time admin seed ----------
function ensureAdminSeed() {
  const users = readJSON("users.json", []);
  if (users.some((u) => u.role === "admin")) return;

  const email = process.env.ADMIN_EMAIL || "admin@amredagro.com";
  const password = process.env.ADMIN_PASSWORD || "admin123";

  users.push({
    id: randomUUID(),
    name: "AMRED Admin",
    email,
    passwordHash: hashPassword(password),
    role: "admin",
    createdAt: new Date().toISOString(),
  });
  writeJSON("users.json", users);
  console.log(`Seeded admin account -> email: ${email}  password: ${password}`);
  console.log("Change ADMIN_EMAIL / ADMIN_PASSWORD env vars before going live.");
}
ensureAdminSeed();

// =====================================================================
// AUTH (customer + admin share the same login, role decides access)
// =====================================================================

app.post("/api/auth/signup", (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ message: "Name, email and password are required" });
  }
  const users = readJSON("users.json", []);
  if (users.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
    return res.status(409).json({ message: "An account with this email already exists" });
  }

  const user = {
    id: randomUUID(),
    name,
    email,
    passwordHash: hashPassword(password),
    role: "customer",
    createdAt: new Date().toISOString(),
  };
  users.push(user);
  writeJSON("users.json", users);

  const token = signToken(user);
  res.status(201).json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});

app.post("/api/auth/login", (req, res) => {
  const { email, password } = req.body;
  const users = readJSON("users.json", []);
  const user = users.find((u) => u.email.toLowerCase() === (email || "").toLowerCase());

  if (!user || !verifyPassword(password || "", user.passwordHash)) {
    return res.status(401).json({ message: "Invalid email or password" });
  }

  const token = signToken(user);
  res.json({ token, user: { id: user.id, name: user.name, email: user.email, role: user.role } });
});

app.get("/api/auth/me", requireAuth, (req, res) => {
  res.json({ id: req.user.sub, name: req.user.name, email: req.user.email, role: req.user.role });
});

// =====================================================================
// PUBLIC STOREFRONT API
// =====================================================================

app.get("/api/products", (req, res) => {
  const products = readJSON("products.json", []);
  const category = req.query.category;
  const filtered = category ? products.filter((p) => p.category === category) : products;
  res.json({ items: filtered });
});

app.get("/api/products/:id", (req, res) => {
  const products = readJSON("products.json", []);
  const product = products.find((p) => p.id === req.params.id);
  if (!product) return res.status(404).json({ message: "Product not found" });
  res.json(product);
});

// ---------- Orders (customer must be logged in) ----------

app.post("/api/orders", requireAuth, (req, res) => {
  const { items, address, name, phone, deliverySlot } = req.body;
  if (!items || !items.length) {
    return res.status(400).json({ message: "Order must contain at least one item" });
  }

  const total = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const order = {
    orderId: randomUUID(),
    userId: req.user.sub,
    customerEmail: req.user.email,
    items,
    address,
    name,
    phone,
    deliverySlot: deliverySlot || null,
    total,
    status: "Placed",
    createdAt: new Date().toISOString(),
  };

  const orders = readJSON("orders.json", []);
  orders.unshift(order);
  writeJSON("orders.json", orders);

  console.log(`New order placed: ${order.orderId} | Total: Rs.${total}`);
  res.status(201).json({ message: "Order placed", orderId: order.orderId, total });
});

app.get("/api/orders/mine", requireAuth, (req, res) => {
  const orders = readJSON("orders.json", []).filter((o) => o.userId === req.user.sub);
  res.json({ items: orders });
});

// =====================================================================
// ADMIN API (requires role: admin)
// =====================================================================

// ---- Products ----
app.get("/api/admin/products", requireAdmin, (req, res) => {
  res.json({ items: readJSON("products.json", []) });
});

app.post("/api/admin/products", requireAdmin, (req, res) => {
  const { id, name, category, image, variants } = req.body;
  if (!id || !name || !Array.isArray(variants) || !variants.length) {
    return res.status(400).json({ message: "id, name and at least one variant (label + price) are required" });
  }
  const products = readJSON("products.json", []);
  if (products.some((p) => p.id === id)) {
    return res.status(409).json({ message: "A product with this id already exists" });
  }
  const product = {
    id,
    name,
    category: category || "Uncategorized",
    image: image || "",
    variants: variants.map((v) => ({
      label: v.label,
      price: Number(v.price),
      stock: v.stock !== undefined ? Number(v.stock) : 0,
    })),
  };
  products.push(product);
  writeJSON("products.json", products);
  res.status(201).json(product);
});

app.put("/api/admin/products/:id", requireAdmin, (req, res) => {
  const products = readJSON("products.json", []);
  const idx = products.findIndex((p) => p.id === req.params.id);
  if (idx === -1) return res.status(404).json({ message: "Product not found" });

  const { name, category, image, variants } = req.body;
  const updated = {
    ...products[idx],
    ...(name !== undefined ? { name } : {}),
    ...(category !== undefined ? { category } : {}),
    ...(image !== undefined ? { image } : {}),
    ...(Array.isArray(variants) && variants.length
      ? {
          variants: variants.map((v) => ({
            label: v.label,
            price: Number(v.price),
            stock: v.stock !== undefined ? Number(v.stock) : 0,
          })),
        }
      : {}),
  };
  products[idx] = updated;
  writeJSON("products.json", products);
  res.json(updated);
});

app.delete("/api/admin/products/:id", requireAdmin, (req, res) => {
  const products = readJSON("products.json", []);
  const next = products.filter((p) => p.id !== req.params.id);
  if (next.length === products.length) return res.status(404).json({ message: "Product not found" });
  writeJSON("products.json", next);
  res.json({ message: "Product deleted" });
});

// ---- Orders ----
app.get("/api/admin/orders", requireAdmin, (req, res) => {
  res.json({ items: readJSON("orders.json", []) });
});

const VALID_STATUSES = ["Placed", "Packed", "Out for delivery", "Delivered", "Cancelled"];

app.put("/api/admin/orders/:id/status", requireAdmin, (req, res) => {
  const { status } = req.body;
  if (!VALID_STATUSES.includes(status)) {
    return res.status(400).json({ message: `Status must be one of: ${VALID_STATUSES.join(", ")}` });
  }
  const orders = readJSON("orders.json", []);
  const idx = orders.findIndex((o) => o.orderId === req.params.id);
  if (idx === -1) return res.status(404).json({ message: "Order not found" });

  orders[idx].status = status;
  writeJSON("orders.json", orders);
  res.json(orders[idx]);
});

// ---- Admin users (view only, for the "who has access" panel) ----
app.get("/api/admin/users", requireAdmin, (req, res) => {
  const users = readJSON("users.json", []).map((u) => ({
    id: u.id, name: u.name, email: u.email, role: u.role, createdAt: u.createdAt,
  }));
  res.json({ items: users });
});

// ---- Admin creates delivery-staff accounts ----
app.post("/api/admin/delivery-staff", requireAdmin, (req, res) => {
  const { name, email, password } = req.body;
  if (!name || !email || !password) {
    return res.status(400).json({ message: "Name, email and password are required" });
  }
  const users = readJSON("users.json", []);
  if (users.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
    return res.status(409).json({ message: "An account with this email already exists" });
  }
  const staff = {
    id: randomUUID(),
    name,
    email,
    passwordHash: hashPassword(password),
    role: "delivery",
    createdAt: new Date().toISOString(),
  };
  users.push(staff);
  writeJSON("users.json", users);
  res.status(201).json({ id: staff.id, name: staff.name, email: staff.email, role: staff.role });
});

app.delete("/api/admin/delivery-staff/:id", requireAdmin, (req, res) => {
  const users = readJSON("users.json", []);
  const target = users.find((u) => u.id === req.params.id && u.role === "delivery");
  if (!target) return res.status(404).json({ message: "Delivery staff account not found" });
  writeJSON("users.json", users.filter((u) => u.id !== req.params.id));
  res.json({ message: "Delivery staff account removed" });
});

// =====================================================================
// DELIVERY STAFF API (requires role: delivery)
// =====================================================================

// Orders that still need to be delivered - includes customer name, phone,
// and address exactly as entered at checkout, so the delivery person can
// contact and locate the customer.
app.get("/api/delivery/orders", requireDelivery, (req, res) => {
  const orders = readJSON("orders.json", []).filter(
    (o) => o.status !== "Delivered" && o.status !== "Cancelled"
  );
  res.json({ items: orders });
});

// History of orders this delivery session has already completed (optional view)
app.get("/api/delivery/orders/completed", requireDelivery, (req, res) => {
  const orders = readJSON("orders.json", []).filter((o) => o.status === "Delivered");
  res.json({ items: orders });
});

const DELIVERY_ALLOWED_STATUSES = ["Out for delivery", "Delivered"];

app.put("/api/delivery/orders/:id/status", requireDelivery, (req, res) => {
  const { status } = req.body;
  if (!DELIVERY_ALLOWED_STATUSES.includes(status)) {
    return res.status(400).json({ message: `Delivery staff can only set status to: ${DELIVERY_ALLOWED_STATUSES.join(", ")}` });
  }
  const orders = readJSON("orders.json", []);
  const idx = orders.findIndex((o) => o.orderId === req.params.id);
  if (idx === -1) return res.status(404).json({ message: "Order not found" });

  orders[idx].status = status;
  writeJSON("orders.json", orders);
  res.json(orders[idx]);
});

app.listen(PORT, () => {
  console.log(`AMRED Agro server running at http://localhost:${PORT}`);
  console.log(`Admin panel at http://localhost:${PORT}/admin`);
});
