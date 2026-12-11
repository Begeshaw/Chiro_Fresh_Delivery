# API Documentation — Chiro Fresh Delivery

> Updated phase by phase as endpoints are implemented.

## Base URL
- Local: `http://localhost:5000/api`

## Health Check
### `GET /api/health`
Returns API availability status.

**Response `200 OK`:**
```json
{
  "status": "ok",
  "service": "Chiro Fresh Delivery API",
  "city": "Chiro City, Ethiopia",
  "timestamp": "2026-12-11T14:00:00.000Z"
}
```

## Kebeles
### `GET /api/kebeles`
Public list of active Chiro City kebeles and their delivery fees.

## Authentication & Profiles
### `POST /api/auth/register`
Registers a `customer`, `farmer`, or `delivery` account (never `admin`). Customers start `approved`; farmers and delivery riders start `pending`.

### `GET /api/auth/me` *(Bearer Token Required)*
Returns the authenticated user's profile (`role`, `approval_status`, `kebele_id`, etc.). Suspended accounts receive `403`.

### `PATCH /api/auth/me` *(Bearer Token Required)*
Updates allowed profile fields (`full_name`, `phone`, `kebele_id`, `farm_name`, `farm_location`, `vehicle_type`, `is_available`). Role and approval changes are stripped/forbidden.

## Admin User Management
### `GET /api/admin/users` *(Admin Only)*
Paginated list of user profiles filterable by `?role=` and `?approval_status=`.

### `PATCH /api/admin/users/:id/status` *(Admin Only)*
Updates `approval_status` (`pending`, `approved`, or `suspended`), writes an `audit_logs` record, and creates a `notifications` entry.

## Categories & Public Catalogue
### `GET /api/categories`
Lists active produce categories.

### `GET /api/products`
Paginated public produce catalogue (`?q=`, `?category_id=`, `?farmer_id=`, `?sort=freshness|price_asc|price_desc`, `?page=`, `?limit=`). Automatically hides sold-out (`stock_qty = 0`) and inactive listings.

### `GET /api/products/:id`
Returns details for a single active, in-stock product.

## Farmer Product Management *(Approved Farmer Only)*
### `GET /api/farmer/products`
Lists all products owned by the logged-in farmer (including sold-out items).

### `POST /api/farmer/products/upload-url`
Validates `mime_type` (`image/jpeg`, `image/png`, `image/webp`) and `file_size` (`<= 2 MB`), returning a signed Supabase Storage upload URL and `publicUrl`.

### `POST /api/farmer/products`
Creates a new produce listing owned by the authenticated farmer.

### `PATCH /api/farmer/products/:id`
Updates a produce listing after verifying `farmer_id` ownership.

### `DELETE /api/farmer/products/:id`
Deletes a produce listing after verifying `farmer_id` ownership.

## Orders & Farmer Confirmation
### `POST /api/orders` *(Customer Only)*
Creates a single-farmer order with `idempotency_key`, server-verified `unit_price`, `delivery_fee`, `subtotal`, `total_amount`, stock check, and 6-digit `delivery_code`.

### `GET /api/orders` *(Customer Only)*
Paginated customer order history.

### `GET /api/orders/:id` *(Customer, Farmer, Assigned Driver, or Admin)*
Order details (`delivery_code` is only exposed to the order's customer and admin).

### `PATCH /api/orders/:id/cancel` *(Customer Only, Before Pickup)*
Cancels `pending`, `confirmed`, or `assigned` orders, restores reserved stock via `restore_order_stock`, and refunds `paid` orders to the test wallet.

### `GET /api/farmer/orders` *(Approved Farmer Only)*
Paginated list of incoming orders for the farmer's products.

### `PATCH /api/farmer/orders/:id/confirm` *(Approved Farmer Only)*
Calls PostgreSQL RPC `confirm_order_and_reserve_stock` to lock rows, re-check stock, decrement `stock_qty`, and confirm atomically.

### `PATCH /api/farmer/orders/:id/reject` *(Approved Farmer Only)*
Rejects a `pending` order with `rejection_reason` and refunds the customer's wallet if already paid.

## Payments & Test Wallet
### `POST /api/payments/chapa/initialize` *(Customer Only)*
Starts a Chapa test-mode checkout session (`currency: "ETB"`, unique `tx_ref`) from the server and returns `checkout_url`.

### `POST /api/payments/chapa/webhook` *(Chapa Webhook)*
Verifies `x-chapa-signature` / `chapa-signature` HMAC-SHA256 signature, calls Chapa `/v1/transaction/verify/:tx_ref`, compares `amount`, `currency`, and `tx_ref`, and marks the order `paid`.

### `POST /api/payments/chapa/verify/:tx_ref` *(Customer / Admin)*
Triggers server-side verification against Chapa `/v1/transaction/verify/:tx_ref` after returning from checkout (return URL never marks orders paid by itself).

### `POST /api/payments/wallet` *(Customer Only)*
Debits the append-only test wallet ledger atomically (`record_wallet_entry`) and marks the order `paid`.

### `GET /api/wallet` & `POST /api/wallet/topup` *(Authenticated)*
Reads current test wallet balance + paginated ledger entries, and adds test-mode funds (`no real money`).

## Delivery Assignment, Driver Fulfillment & Notifications
### `GET /api/admin/deliveries/ready-orders` *(Admin Only)*
Lists `confirmed` orders eligible for assignment (paid online/wallet, or Cash on Delivery).

### `GET /api/admin/deliveries/suggested-drivers` *(Admin Only)*
Lists available approved delivery drivers ranked by fewest active deliveries (`suggested: true` on the top driver).

### `POST /api/admin/deliveries/assign` *(Admin Only)*
Assigns a driver (`confirmed -> assigned`) after enforcing payment-before-assignment for online/wallet orders.

### `GET /api/driver/deliveries` *(Approved Driver Only)*
Lists assigned deliveries and driver earnings summary.

### `PATCH /api/driver/deliveries/:orderId/pickup` *(Approved Driver Only)*
Confirms pickup (`assigned -> picked_up`).

### `PATCH /api/driver/deliveries/:orderId/deliver` *(Approved Driver Only)*
Verifies the customer's 6-digit `delivery_code` and marks the order `delivered` (also marks COD `payment_status = 'paid'`).

### `PATCH /api/driver/deliveries/:orderId/fail` *(Approved Driver Only)*
Records `failure_reason`, marks order `failed`, restores reserved stock, and refunds paid orders to the test wallet.

### `GET /api/notifications`, `PATCH /api/notifications/:id/read`, `PATCH /api/notifications/read-all` *(Authenticated)*
Reads and marks in-app notifications read (paired with Supabase Realtime subscriptions on the client).

## Feedback, Settlements & Admin Reports
### `POST /api/feedback` *(Customer Only)*
Submits a 1–5 star rating and optional comment once per `delivered` order.

### `GET /api/feedback/order/:orderId` *(Authenticated)*
Fetches the submitted rating for a given order if present.

### `GET /api/farmer/settlements` *(Approved Farmer Only)*
Returns the farmer's delivered sales summary and settlement payouts.

### `GET/POST/PATCH /api/admin/categories` & `/api/admin/kebeles` *(Admin Only)*
Creates and updates produce categories and Chiro kebele delivery fees.

### `GET /api/admin/orders` & `GET /api/admin/reports` *(Admin Only)*
Lists paginated orders across the platform and aggregates sales, status counts, top products, and demand by kebele.

### `GET/POST /api/admin/settlements`, `PATCH /api/admin/settlements/:id/pay`, `GET /api/admin/feedback` *(Admin Only)*
Calculates farmer payouts for a date range, marks settlements paid (with audit log + notification), and lists customer feedback.

## Smart Features Endpoints
### `GET /api/products/market-prices`
Returns Today's Market Price Board with lowest (`min_price`), average (`avg_price`), and highest (`max_price`) prices per active in-stock product.

### `GET /api/favorites`, `POST /api/favorites`, `DELETE /api/favorites/:productId` *(Customer Only)*
Manages a customer's saved favorite products.
