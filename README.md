# OrderFlow — Expo Mobile App + Direct MongoDB + SteadFast Courier V1

A fast, Google Material Design 3 mobile app built with the latest **Expo (SDK 58 + Expo Router)** for call-center and message-center teams to capture orders, manage products & users, and dispatch shipments directly through **SteadFast Courier Limited API V1** — with **MongoDB** connected directly inside Expo Router API routes (no separate backend server required).

## Key Features

- **Admin & Staff Roles (No Self-Signup)**
  - Only **Admin** can create, edit, disable, or delete user accounts (`Settings → Team & Users`).
  - Staff agents sign in using credentials created by Admin.
  - Default seeded accounts on first boot:
    - **Admin:** `admin@orderflow.app` / `admin123`
    - **Staff Agent:** `agent@orderflow.app` / `agent123`
- **Fast Multi-Mode Order Entry (Customizable in Settings)**
  - **Quick Paste Textarea (Default):** Paste call/chat order details line by line (supports English/Bengali labels, unlabeled line order, Bengali digits `০-৯`, `+880` phones, and multi-order batches separated by blank lines) with a live parsed preview and 1-tap **Accept & Save**.
  - **General Input Form:** Structured Material 3 fields with inline 11-digit phone validation and live fraud check.
  - **Flexible Product Attachment:** Multi-select catalog products with quantities + optional manual text — switchable in Settings (`Multi-Select + Text`, `Multi-Select Only`, or `Manual Text Only`).
- **Role-Based Order Locking**
  - Any user can create, edit, and delete **pending** orders.
  - Once **Admin** places an order to SteadFast Courier, it locks automatically — staff can view & track it, while **only Admin** can edit or delete it.
- **Full SteadFast Courier Limited API V1 Integration**
  - Single Order Placement (`POST /create_order`) — Admin only
  - Bulk Order Placement up to 500 orders (`POST /create_order/bulk-order`) — Admin only
  - Live Delivery Status Check by Consignment ID, Invoice ID, or Tracking Code (`GET /status_by_cid`, `/status_by_invoice`, `/status_by_trackingcode`) + bulk sync for active shipments
  - Live Account Balance (`GET /get_balance`) — Admin only
  - Customer Fraud Check (`GET /fraud_check/{phone}`) with risk meter & delivery success rate
- **Direct MongoDB Integration (Zero Separate Backend Server)**
  - Uses Expo Router built-in API routes (`src/app/api/*+api.ts`) with the official `mongodb` Node.js driver.
  - Works out of the box immediately with local JSON storage fallback until `MONGODB_URI` is configured in `.env`.

## Quick Start

### 1. Connect MongoDB (Optional for first test, recommended for production)
Copy `.env.example` to `.env` and set your MongoDB Atlas or local MongoDB URI:

```env
MONGODB_URI=mongodb+srv://<username>:<password>@<cluster>.mongodb.net/?retryWrites=true&w=majority
MONGODB_DB_NAME=order_automation
AUTH_SECRET=your-long-random-secret
```

> If `MONGODB_URI` is left unset, the app runs automatically in Local Mode (`.order-automation-data.json`) so you can test every feature immediately.

### 2. Run the Expo App

```bash
npm start          # Launch Expo Dev Server (Android, iOS, Web + built-in MongoDB API routes)
npm run android    # Open on Android emulator / device
npm run ios        # Open on iOS simulator (macOS)
npm run web        # Open in browser
```

### 3. Configure SteadFast API Keys
Sign in as **Admin**, open the **Settings** tab, and paste your SteadFast `Api-Key` and `Secret-Key` under **SteadFast Courier API V1** (or set `STEADFAST_API_KEY` / `STEADFAST_SECRET_KEY` in `.env`).
