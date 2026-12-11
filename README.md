# Chiro Fresh Delivery

**Web-Based Fresh Delivery System for Chiro City, Ethiopia**  
Oda Bultum University — Computer Science Final Project

---

## Overview

Chiro Fresh Delivery connects local farmers, customers, delivery personnel, and administrators across Chiro City for browsing, ordering, paying for, and delivering fresh farm produce.

## Technology Stack

- **Frontend (`client/`):** React, Vite, JavaScript/JSX, Tailwind CSS, React Router, Lucide React, `react-i18next` (English, Afaan Oromo, Amharic)
- **Backend (`server/`):** Node.js, Express, REST API, JavaScript, Zod, Helmet, CORS, `express-rate-limit`
- **Database & Auth:** Supabase PostgreSQL, Auth, Storage, Row Level Security (RLS)
- **Payments:** Chapa Test Mode (Telebirr, CBE Birr), Cash on Delivery, Test-Mode Wallet Ledger
- **Testing:** Vitest, React Testing Library, Supertest, k6
- **Deployment:** Vercel (frontend & backend as two projects) + Supabase

## Folder Structure

```text
client/src/   components/ pages/ layouts/ routes/ context/ services/ hooks/ locales/
server/src/   routes/ controllers/ services/ middleware/ validators/ utils/
supabase/     migrations/ seed.sql
docs/         api.md database.md testing.md
```

## Local Setup

1. **Install dependencies:**
   ```bash
   npm run install:all
   ```
2. **Create environment files:**
   - Copy `client/.env.example` to `client/.env`
   - Copy `server/.env.example` to `server/.env`
3. **Run the backend and frontend (in two terminals):**
   ```bash
   npm run dev:server
   npm run dev:client
   ```
4. **Run tests:**
   ```bash
   npm test
   ```

## Security Notes

- Never commit `.env` files. Only `.env.example` templates belong in Git.
- `SUPABASE_SERVICE_ROLE_KEY` and `CHAPA_SECRET_KEY` must only live in `server/.env` and Vercel server environment variables.
