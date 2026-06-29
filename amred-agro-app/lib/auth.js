const crypto = require("crypto");
const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET || "amred-agro-dev-secret-change-me";
const TOKEN_EXPIRY = "7d";

// Simple salted SHA-256 hashing (no extra native dependency like bcrypt needed).
// Good enough for a self-hosted demo; swap for bcrypt/argon2 before real production use.
function hashPassword(password, salt = crypto.randomBytes(16).toString("hex")) {
  const hash = crypto.createHmac("sha256", salt).update(password).digest("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  const [salt, hash] = stored.split(":");
  const check = crypto.createHmac("sha256", salt).update(password).digest("hex");
  return check === hash;
}

function signToken(user) {
  return jwt.sign(
    { sub: user.id, email: user.email, name: user.name, role: user.role },
    JWT_SECRET,
    { expiresIn: TOKEN_EXPIRY }
  );
}

function verifyToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

// Middleware: require any logged-in user (customer or admin)
function requireAuth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: "Login required" });
  try {
    req.user = verifyToken(token);
    next();
  } catch (err) {
    return res.status(401).json({ message: "Invalid or expired session" });
  }
}

// Middleware: require an admin role
function requireAdmin(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user.role !== "admin") {
      return res.status(403).json({ message: "Admin access required" });
    }
    next();
  });
}

// Middleware: require a delivery-staff role
function requireDelivery(req, res, next) {
  requireAuth(req, res, () => {
    if (req.user.role !== "delivery") {
      return res.status(403).json({ message: "Delivery staff access required" });
    }
    next();
  });
}

module.exports = { hashPassword, verifyPassword, signToken, verifyToken, requireAuth, requireAdmin, requireDelivery };
