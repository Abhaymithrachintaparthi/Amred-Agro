const fs = require("fs");
const path = require("path");

const DATA_DIR = path.join(__dirname, "..", "data");

function filePath(name) {
  return path.join(DATA_DIR, name);
}

function readJSON(name, fallback) {
  const p = filePath(name);
  if (!fs.existsSync(p)) return fallback;
  const raw = fs.readFileSync(p, "utf-8").trim();
  if (!raw) return fallback;
  return JSON.parse(raw);
}

function writeJSON(name, data) {
  fs.writeFileSync(filePath(name), JSON.stringify(data, null, 2));
}

module.exports = { readJSON, writeJSON };
