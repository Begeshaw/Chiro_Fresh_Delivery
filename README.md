# Chiro Fresh Delivery — Web-Based Fresh Agricultural Delivery System for Chiro City

**Institution:** Oda Bultum University — Department of Computer Science  
**Location:** Chiro City, West Hararghe, Ethiopia  

A pure **HTML5, CSS3, and Vanilla JavaScript (ES6+ ES Modules)** agricultural e-commerce and delivery platform powered by **Supabase** (PostgreSQL, Auth, Storage, Row Level Security, Realtime Notifications, and Edge Functions) and ready for static hosting on **Netlify**.

---

## Architecture & Tech Stack

- **Frontend (`index.html`, `pages/`, `css/`, `js/`):** HTML5, CSS3, Vanilla ES6+ JavaScript Modules (plus Chart.js CDN on Farmer/Admin analytics dashboards). Zero React/Vite/Node/Express runtime dependencies.
- **Database, Auth, Storage & Realtime:** Supabase PostgreSQL with Row Level Security (RLS), Supabase Auth, Supabase Storage (`product-images` public bucket + `verification-docs` private bucket), and Supabase Realtime notifications.
- **Server-Side Business Logic (`supabase/functions/`):** Supabase Deno Edge Functions (`auth-register`, `orders`, `deliveries`, `payments`, `admin-ops`) using `SUPABASE_SERVICE_ROLE_KEY` exclusively server-side.
- **Multilingual UI (`js/locales/`):** English (`en`), Afaan Oromo (`om`), and Amharic (`am`) persisted across sessions.
- **Payments (`supabase/functions/payments/`):** Cash on Delivery (COD), Internal Test Wallet Ledger, and Sandbox Checkout (Chapa / Telebirr / CBE Birr sandbox mode).

---

## Project Structure

```text
Chiro_Fresh_Delivery/
├── index.html                  # Public homepage (hero, categories, harvests, feedback)
├── pages/
│   ├── products.html           # Search, filter, sort, pagination catalogue
│   ├── product-detail.html     # Produce detail + farmer info + add to cart
│   ├── market-board.html       # Chiro daily min/avg/max produce price board
│   ├── about.html / contact.html
│   ├── login.html / register.html / reset-password.html / pending-approval.html
│   ├── customer/               # dashboard, cart, orders, order-detail, wallet, favorites
│   ├── farmer/                 # dashboard, products, orders, verification, settlements
│   ├── delivery/               # dashboard, assignments, history
│   └── admin/                  # dashboard, users, farmers, products, orders, deliveries, payments, reports
├── css/                        # global.css, components.css, dashboard.css, responsive.css
├── js/
│   ├── config/                 # env.js (public anon key only), env.example.js, supabaseClient.js
│   ├── services/               # auth, product, cart, order, payment, delivery, admin, i18n
│   ├── components/             # layout (header/footer/realtime), productCard, timeline, toast, states, icons
│   ├── locales/                # en.js, om.js, am.js
│   └── utils/                  # formatters.js, freshness.js, imageCompression.js
├── supabase/
│   ├── migrations/             # 0001_initial_schema.sql ... 0005_prompt_extensions.sql
│   ├── functions/              # _shared, auth-register, orders, deliveries, payments, admin-ops
│   ├── ALL_IN_ONE_SETUP.sql    # Consolidated schema + RLS + extensions + sample seed
│   └── seed.sql                # Sample Chiro kebeles, categories, users, and harvests
├── scripts/serve.mjs           # Zero-dependency local static HTTP server
├── tests/                      # verify-vanilla-app.mjs + rls-live-check.mjs
└── netlify.toml                # Netlify static publish & security headers
```

---

## Running Locally

1. Ensure `js/config/env.js` contains your Supabase project URL and **publishable `anon` key only** (copy from `js/config/env.example.js` if setting up fresh). Never place `SUPABASE_SERVICE_ROLE_KEY` or `CHAPA_SECRET_KEY` in any frontend file.
2. Start the static dev server:
   ```bash
   node scripts/serve.mjs
   ```
   Then open `http://localhost:5173`.
3. Run static verification checks:
   ```bash
   node tests/verify-vanilla-app.mjs
   ```
4. Optionally run live database RLS checks (requires `.env` with `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`):
   ```bash
   node tests/rls-live-check.mjs
   ```

---

## Supabase Setup & Edge Function Deployment

1. **Apply SQL Schema & Extensions:**
   - If starting on an empty Supabase database, run `supabase/ALL_IN_ONE_SETUP.sql` in **Supabase Dashboard -> SQL Editor**.
   - If you already ran migrations `0001`–`0004`, run `supabase/migrations/0005_prompt_extensions.sql` in **SQL Editor**.
2. **Deploy Edge Functions:**
   ```bash
   supabase login
   supabase link --project-ref <your-project-ref>
   supabase secrets set SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key> CHAPA_SECRET_KEY=<your-chapa-test-key> PUBLIC_SITE_URL=https://your-site.netlify.app
   supabase functions deploy auth-register orders deliveries payments admin-ops
   ```
3. **Auth Redirect URLs:**
   In **Supabase Dashboard -> Authentication -> URL Configuration**, set your Site URL (`https://your-site.netlify.app`) and add `https://your-site.netlify.app/pages/reset-password.html` to Redirect URLs.

---

## Deploying to Netlify

1. Push the repository to GitHub (`.env` is gitignored; only `js/config/env.js` public `anon` key is included).
2. In **Netlify Dashboard -> Add new site -> Import an existing project**, select the GitHub repository.
3. Netlify reads `netlify.toml` automatically:
   - **Build command:** _(none — pure static HTML/CSS/JS)_
   - **Publish directory:** `.`
4. Click **Deploy site**.

---

## Sample Development Accounts (`supabase/seed.sql`)

All `[SAMPLE DATA]` accounts share password `SamplePass123!`:

| Role | Email | Approval |
| :--- | :--- | :--- |
| Administrator | `admin.sample@chirofresh.local` | Approved |
| Farmer 1 | `farmer1.sample@chirofresh.local` | Approved |
| Farmer 2 | `farmer2.sample@chirofresh.local` | Approved |
| Delivery Rider | `driver1.sample@chirofresh.local` | Approved |
| Customer | `customer1.sample@chirofresh.local` | Approved (500 ETB test wallet) |

> **Security Reminder:** Delete or rotate all `[SAMPLE DATA]` users and test balances before launching in production.
