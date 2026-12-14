# Chiro Fresh Delivery

**Web-Based Fresh Delivery System for Chiro City, Ethiopia**  
Oda Bultum University — Computer Science Final Project

---

## Overview

Chiro Fresh Delivery connects local farmers, customers, delivery personnel, and administrators across Chiro City for browsing, ordering, paying for, and delivering fresh farm produce. It is designed mobile-first (from 360 px wide) with support for **English**, **Afaan Oromo**, and **Amharic**.

## Technology Stack

- **Frontend (`client/`):** React, Vite, JavaScript/JSX, Tailwind CSS, React Router, Lucide React, `react-i18next`
- **Backend (`server/`):** Node.js, Express, REST API, JavaScript, Zod, Helmet, CORS, `express-rate-limit`
- **Database & Auth:** Supabase PostgreSQL, Auth, Storage, Row Level Security (RLS), Realtime
- **Payments:** Chapa Test Mode (Telebirr, CBE Birr), Cash on Delivery, Append-Only Test-Mode Wallet Ledger
- **Testing:** Vitest, React Testing Library, Supertest, k6 (`tests/k6/load-test.js`)
- **Deployment:** Vercel (frontend and backend as two separate projects) + Supabase

## Folder Structure

```text
client/src/   components/ pages/ layouts/ routes/ context/ services/ hooks/ locales/
server/src/   routes/ controllers/ services/ middleware/ validators/ utils/
server/api/   index.js (Vercel serverless entry point)
supabase/     migrations/ seed.sql
tests/        k6/load-test.js rls-live-check.mjs concurrency-check.mjs
docs/         api.md database.md testing.md
```

---

## Local Setup

1. **Install dependencies:**
   ```bash
   npm run install:all
   ```
2. **Create environment files:**
   - Copy `client/.env.example` to `client/.env` and fill in your Supabase public URL and anon key.
   - Copy `server/.env.example` to `server/.env` and fill in your Supabase service-role key and Chapa test secret key.
3. **Apply Supabase SQL migrations:**
   - Run [0001_initial_schema.sql](file:///d:/Chiro_Fresh_Delivery/supabase/migrations/0001_initial_schema.sql) through [0004_storage_policies.sql](file:///d:/Chiro_Fresh_Delivery/supabase/migrations/0004_storage_policies.sql) in order inside your Supabase SQL Editor.
   - Optionally run [seed.sql](file:///d:/Chiro_Fresh_Delivery/supabase/seed.sql) for `[SAMPLE DATA]` (kebeles, categories, demo accounts, and sample produce).
4. **Run the backend and frontend (two terminals):**
   ```bash
   npm run dev:server
   npm run dev:client
   ```
5. **Run automated tests:**
   ```bash
   npm test
   ```

---

## Deployment Guide (Vercel Two-Project Setup + Supabase)

### 1. Supabase Setup
- Create a Supabase project, run all 4 SQL migrations in `supabase/migrations/`, and verify the `product-images` storage bucket is created.
- Enable **Authentication > Providers > Email** and confirm Realtime is active on `notifications` and `orders`.

### 2. Backend Project on Vercel (`server/`)
- Create a Vercel project with **Root Directory** set to `server`.
- Uses [server/vercel.json](file:///d:/Chiro_Fresh_Delivery/server/vercel.json) and [server/api/index.js](file:///d:/Chiro_Fresh_Delivery/server/api/index.js) (stateless Express serverless function).
- Set server-only Environment Variables in Vercel:
  - `NODE_ENV=production`
  - `CLIENT_URL=https://your-client-app.vercel.app`
  - `SERVER_PUBLIC_URL=https://your-api-app.vercel.app`
  - `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
  - `CHAPA_SECRET_KEY`, `CHAPA_WEBHOOK_SECRET`, `CHAPA_BASE_URL=https://api.chapa.co/v1`

### 3. Frontend Project on Vercel (`client/`)
- Create a second Vercel project with **Root Directory** set to `client`, Build Command `npm run build`, Output Directory `dist`.
- Uses [client/vercel.json](file:///d:/Chiro_Fresh_Delivery/client/vercel.json) for SPA client-side route rewrites.
- Set public Environment Variables in Vercel:
  - `VITE_API_BASE_URL=https://your-api-app.vercel.app/api`
  - `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`

---

## Security Notes

- Never commit `.env` files. Only `.env.example` templates belong in Git.
- `SUPABASE_SERVICE_ROLE_KEY` and `CHAPA_SECRET_KEY` must stay on the server only.
- Afaan Oromo (`client/src/locales/om/common.json`) and Amharic (`client/src/locales/am/common.json`) translations include `_reviewNote` reminders for native-speaker verification before final defense.
