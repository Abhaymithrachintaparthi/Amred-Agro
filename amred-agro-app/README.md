# AMRED Agro — full app (local-first, Docker-ready)

A fully working grocery storefront: Express backend + product catalog (with
images, prices, stock) + a polished HTML/CSS/JS frontend with cart,
checkout, and order confirmation — **plus customer login/signup and a
separate admin panel** for managing products and orders. Run it locally
first, then containerize and deploy to EC2 with Docker.

> This is a self-contained, simplified version of the AWS serverless
> architecture discussed earlier — same product/order data shape, but using
> a plain Node/Express server and JSON files as storage so you can run and
> demo it instantly on your laptop or a single EC2 instance.

## What's included

```
amred-agro-app/
  server.js              # Express API: auth, products, orders, admin CRUD
  lib/
    auth.js               # password hashing + JWT helpers + auth middleware
    store.js              # tiny JSON-file read/write helper
  package.json
  Dockerfile
  docker-compose.yml
  data/
    products.json          # product catalog (admin edits this via the UI, not by hand)
    orders.json              # created automatically when the first order is placed
    users.json                 # created automatically; seeds one admin account on first run
  public/                     # customer-facing storefront
    index.html                 # storefront + login/signup modal
    style.css
    app.js                      # cart, auth, checkout logic
  admin/                       # admin panel (separate mini app, served at /admin)
    index.html                  # admin login + dashboard
    style.css
    app.js                       # product CRUD + order status + delivery-staff management
  delivery/                    # delivery person app (separate mini app, served at /delivery)
    index.html                   # delivery login + dashboard
    style.css
    app.js                        # shows customer address/phone for active orders, status updates
```

## 1. Run locally (no Docker)

Requires Node.js 18+.

```bash
cd amred-agro-app
npm install
npm start
```

On first run, the server seeds one admin account and prints it to the
console:
```
Seeded admin account -> email: admin@amredagro.com  password: admin123
```
Open **http://localhost:3000** for the storefront, and
**http://localhost:3000/admin** for the admin panel.

### Customer flow
1. Click **Sign in** (top right) → **Create an account** to sign up
2. Add products to the cart, open the cart drawer, **Proceed to checkout**
3. Checkout now requires being signed in — fill in delivery details and place the order

### Admin flow
1. Go to `/admin`, sign in with the seeded admin account (or set your own —
   see below)
2. **Products tab** — Add product, Edit, or Delete. Every field (name,
   category, price, unit, stock, image URL) is editable from the form; no
   code changes are ever needed to update the catalog
3. **Orders tab** — see every order placed by customers and change its
   status (Placed → Packed → Out for delivery → Delivered, or Cancelled)
   from a dropdown

**To set a custom admin login instead of the default**, set environment
variables before the first run (the seed only happens once, when
`users.json` has no admin yet):
```bash
ADMIN_EMAIL=you@amredagro.com ADMIN_PASSWORD=a-strong-password npm start
```
Also set a real `JWT_SECRET` in production:
```bash
JWT_SECRET=$(openssl rand -hex 32) npm start
```

## 2. Run with Docker (locally, before EC2)

```bash
cd amred-agro-app
docker build -t amred-agro .
docker run -p 80:3000 \
  -e ADMIN_EMAIL=you@amredagro.com \
  -e ADMIN_PASSWORD=a-strong-password \
  -e JWT_SECRET=$(openssl rand -hex 32) \
  -v "$(pwd)/data:/app/data" \
  amred-agro
```

Or with Docker Compose — edit the `environment:` block in
`docker-compose.yml` with your own admin email/password/secret, then:
```bash
docker compose up --build
```

Open **http://localhost** for the storefront and **http://localhost/admin**
for the admin panel.

## 3. Deploy to an EC2 instance with Docker

### a) Launch the instance
- AMI: **Amazon Linux 2023** (or Ubuntu 22.04)
- Instance type: `t3.micro` is enough for a demo (free tier eligible)
- Security group: allow inbound **HTTP (port 80)** and **SSH (port 22)** from your IP

### b) Install Docker on the instance
```bash
# Amazon Linux 2023
sudo dnf install -y docker
sudo systemctl enable --now docker
sudo usermod -aG docker ec2-user
# log out and back in for the group change to apply
```
```bash
# Ubuntu
sudo apt update && sudo apt install -y docker.io docker-compose-plugin
sudo systemctl enable --now docker
sudo usermod -aG docker ubuntu
```

### c) Copy the project to the instance
```bash
scp -r amred-agro-app ec2-user@<EC2_PUBLIC_IP>:~/amred-agro-app
```
(use `ubuntu@` instead of `ec2-user@` for Ubuntu AMIs)

### d) Set real secrets, then build and run
Edit `docker-compose.yml` on the instance to set `ADMIN_EMAIL`,
`ADMIN_PASSWORD`, and `JWT_SECRET` to real values — don't keep the defaults
on a public IP. Then:
```bash
ssh ec2-user@<EC2_PUBLIC_IP>
cd amred-agro-app
docker compose up -d --build
```

Visit `http://<EC2_PUBLIC_IP>` for the storefront and
`http://<EC2_PUBLIC_IP>/admin` for the admin panel.

### e) Keep it running across reboots
`restart: unless-stopped` is already set in `docker-compose.yml`.

### f) Updating the app later
```bash
cd amred-agro-app
git pull   # or scp the updated files again
docker compose up -d --build
```

## 4. How auth works

- One shared `/api/auth/login` and `/api/auth/signup` endpoint for everyone;
  the account's `role` (`customer` or `admin`) decides what it can access
- Passwords are stored as salted SHA-256 hashes in `data/users.json` (fine
  for a self-hosted demo; swap in bcrypt/argon2 before handling real
  customer data at scale)
- Sessions are JWTs stored in the browser's `localStorage`
  (`amred_token`/`amred_user` for customers, `amred_admin_token` for the
  admin panel — separate keys so a customer and an admin session can
  coexist in the same browser if needed)
- `requireAuth` middleware protects `/api/orders` and `/api/orders/mine`
- `requireAdmin` middleware protects every `/api/admin/*` route

## 5. Moving toward the AWS serverless architecture

This Express/Docker version maps closely to the Lambda + DynamoDB + Cognito
architecture discussed earlier:

| This app | AWS equivalent |
|---|---|
| `POST /api/auth/login`, `/signup` | Cognito `InitiateAuth` / `SignUp` |
| `GET /api/products` | `GET /products` (Lambda + DynamoDB) |
| `POST /api/orders` | `POST /orders` (Lambda + DynamoDB + SES) |
| `/api/admin/*` routes | Separate admin-only API Gateway routes, guarded by a Cognito admin group |
| `data/*.json` | DynamoDB single-table items |

The `public/` and `admin/` frontends can be reused largely as-is — point
`fetch()` calls at the API Gateway URL instead of `/api/...`, and swap the
JWT login for Cognito's hosted UI or SDK.

## 6. Weight/pack-size variants and the Meat section

Products now support multiple pack sizes with independent prices and stock
— e.g. Tomatoes can be bought as 250g / 500g / 1kg, each priced separately.
This applies to every category, including a new **Meat** section (chicken,
mutton, fish, prawns) where pack size matters even more.

- Each product in `data/products.json` has a `variants` array instead of a
  single `price`/`unit`/`stock`:
  ```json
  { "id": "tomato", "name": "Fresh Tomatoes", "category": "Vegetables",
    "variants": [ {"label":"250g","price":11,"stock":80}, {"label":"500g","price":20,"stock":70}, {"label":"1kg","price":40,"stock":50} ] }
  ```
- On the storefront, each product card shows pill buttons for its available
  sizes; tapping one updates the price shown and which size gets added to
  the cart. The same product can sit in the cart at multiple sizes at once
  (cart entries are keyed by `productId::sizeLabel`).
- In the admin panel, the "Add/Edit product" form has a repeatable
  **Pack sizes & prices** section — click "+ Add size" to add a row, or the
  &times; on a row to remove it. No code changes needed to add a new size
  or adjust a price.

## 7. Nature-themed design and delivery slots

The storefront now uses an earthy green/cream palette with real farm/nature
photography in the hero banner (instead of flat gradients), and prominently
surfaces two daily delivery windows:

- **Morning: 8:00 AM &ndash; 10:00 AM**
- **Evening: 6:00 PM &ndash; 8:00 PM**

This shows up in four places: the top promo strip, a dedicated "delivery
slots" info row under the banner, a required dropdown on the checkout form,
and the footer. The chosen slot is saved with the order (`deliverySlot`
field) and visible to the customer in **My Orders** and to the admin in the
**Orders** tab.

If your actual delivery windows differ, update:
- `public/index.html` — top strip text, the two `.slot-card` blocks, the
  `<select id="custSlot">` options, and the footer line
- The `<option>` values in `custSlot` are the exact strings stored on each
  order, so keep them human-readable

## 8. Delivery person app

A third mini-app at **`/delivery`** lets delivery staff see exactly what
they need to complete a drop-off: the customer's name, phone number, and
the delivery address typed in at checkout — pulled straight from the order,
no extra data entry.

**Creating a delivery staff account** (admin-only, no code involved):
1. Sign in to `/admin`
2. Go to the **Delivery Staff** tab → **+ Add delivery staff**
3. Enter their name, email, and a temporary password, then share those
   credentials with them
4. They sign in at `/delivery` with that email/password

**What the delivery person sees:**
- **To deliver** tab — every order that isn't yet Delivered or Cancelled,
  each showing: order ID, total, current status, customer name, a tap-to-call
  phone link, full delivery address, requested delivery slot, and the item
  list
- A **Call customer** button (uses `tel:` links — works on phones, opens
  the default calling app)
- **Mark out for delivery** / **Mark delivered** buttons that update the
  order status immediately — the customer sees this reflected in their
  **My Orders** tracker, and the admin sees it in the Orders tab
- **Completed** tab — a simple log of everything this account has marked
  Delivered

Delivery accounts can only move an order to `Out for delivery` or
`Delivered` — they can't edit products, see other customers' accounts, or
access the admin panel. This is enforced server-side (`requireDelivery`
middleware on `/api/delivery/*` routes), not just hidden in the UI.

## 9. Automatic location & pincode detection

The location pill in the header detects the customer's location and pincode
automatically:

- Tapping the pill calls the browser's **Geolocation API** to get the
  device's latitude/longitude, then reverse-geocodes it to a pincode and
  area name using **OpenStreetMap's Nominatim** service (free, no API key).
- The detected location is remembered in `localStorage`, so returning
  visitors see it immediately; if they granted permission before, it
  re-detects silently on load.
- Double-tapping the pill lets them type a 6-digit pincode manually as a
  fallback.

**Important deployment caveat:** browsers only allow the Geolocation API on
**`https://` origins or `localhost`**. It works during local testing
(`http://localhost:3000`), but on a plain-HTTP EC2 instance reached by IP
(`http://13.x.x.x`) the browser will silently block location access. To use
auto-detection in production you must serve the site over HTTPS — e.g. put
it behind an Application Load Balancer with an ACM certificate, or run
Caddy/Nginx with a Let's Encrypt certificate on the instance (see the HTTPS
note in section 10). Until then, the manual pincode entry (double-tap) still
works everywhere.

Nominatim's usage policy asks for light, non-bulk use (max ~1 request/sec);
that's fine for real customer traffic but if you expect heavy volume, switch
to a dedicated geocoding provider (Google, Mapbox, etc.) with an API key.

## 10. Notes and limitations of this local/EC2 version



- **Password hashing** is salted SHA-256, not bcrypt/argon2 — adequate for
  a demo, upgrade before storing real customer passwords long-term
- **No payment gateway wired in** — `placeOrder` records the order but does
  not charge anyone; integrate Razorpay/Stripe in `server.js` before going live
- **Single-instance storage** — all `data/*.json` files live on one EC2
  instance's disk; they won't survive instance termination unless you mount
  an EBS volume or move to RDS/DynamoDB
- **No HTTPS** — for a real domain, put this behind an Application Load
  Balancer + ACM certificate, or use Caddy/Nginx with Let's Encrypt on the
  instance itself
- **No password reset flow** — add one (email-based reset link) before
  opening signup to real users

