# SteadFast Courier API Documentation (v1)

* **Base URL:** `https://portal.packzy.com/api/v1`
* **Headers:**
  * `Api-Key`
  * `Secret-Key`
  * `Content-Type: application/json`

---

## Getting Started

### Book your first parcel

Three ways to make the same call (cURL, PHP (Laravel), Node.js). Each books a real parcel, so use an invoice you do not mind keeping.

#### Node.js

```javascript
const res = await fetch('https://portal.packzy.com/api/v1/create_order', {
  method: 'POST',
  headers: {
    'Api-Key': 'YOUR_API_KEY',
    'Secret-Key': 'YOUR_SECRET_KEY',
    'Content-Type': 'application/json',
  },
  body: JSON.stringify({
    invoice: 'ORD-10231',
    recipient_name: 'Jahid Hasan',
    recipient_phone: '01712345678',
    recipient_address: 'Dhanmondi, Dhaka',
    cod_amount: 1060,
  }),
});

const { consignment } = await res.json();
```

---

## All Endpoints

21 endpoints, each linking to its own entry below.

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | [`/ping`](#get-ping) | Are you there? No API key needed. |
| `POST` | [`/create_order`](#post-create_order) | Book one parcel. |
| `POST` | [`/create_order/bulk-order`](#post-create_orderbulk-order) | Book up to 500 parcels in one request. |
| `POST` | [`/create_order/bulk-order/extended`](#post-create_orderbulk-orderextended) | The same as above, with per-field validation messages instead of codes. |
| `GET` | [`/status_by_cid/{consignment_id}`](#get-status_by_cidconsignment_id) | Where a parcel is, by the id we gave you. |
| `GET` | [`/status_with_return_status_by_cid/{consignment_id}`](#get-status_with_return_status_by_cidconsignment_id) | As above, but for a parcel coming back it says how far back it has got. |
| `GET` | [`/status_by_invoice/{invoice}`](#get-status_by_invoiceinvoice) | The same answer, by your own order number. |
| `GET` | [`/status_by_trackingcode/{tracking_code}`](#get-status_by_trackingcodetracking_code) | The same answer, by tracking code. |
| `GET` | [`/trackings_by_invoice/{invoice}`](#get-trackings_by_invoiceinvoice) | Every step a parcel has been through, not just where it is now. |
| `GET` | [`/parcel_states`](#get-parcel_states) | How many parcels are in each dashboard state, and the cash on delivery riding on them. |
| `GET` | [`/parcel_states/{state}`](#get-parcel_statesstate) | The parcels in one state, latest first, a page at a time. |
| `GET` | [`/stats`](#get-stats) | Counts and COD per outcome for the parcels you booked between two dates. |
| `POST` | [`/create_pickup_request`](#post-create_pickup_request) | Ask for a rider to collect from one of your addresses. |
| `POST` | [`/create_return_request`](#post-create_return_request) | Ask for a parcel to be brought back to you. |
| `GET` | [`/get_return_requests`](#get-get_return_requests) | Your return requests, newest first, ten to a page. |
| `GET` | [`/get_return_request/{id}`](#get-get_return_requestid) | One return request, with the parcel it is about. |
| `GET` | [`/get_balance`](#get-get_balance) | What we currently owe you. |
| `GET` | [`/payments`](#get-payments) | Payouts we have made to you, ten to a page. |
| `GET` | [`/payments/{payment_id}`](#get-paymentspayment_id) | One payout, with every parcel it settled. |
| `GET` | [`/police_stations`](#get-police_stations) | Every thana we deliver to, with its district. |
| `GET` | [`/fraud_check/score/{phone}`](#get-fraud_checkscorephone) | A customer's delivery record: how much of it arrived, how much came back, and what other merchants have reported. |

---

## Service Check

The one call that needs no credentials. Make it first: if it answers, the address is right and your network can reach us, so anything failing after this is the keys or the request — not the connection.

### `GET /ping`

Are you there? No API key needed.

#### Response

```json
{
    "status": 200,
    "message": "pong",
    "service": "steadfast-api",
    "version": "v1",
    "time": "2026-09-20T13:45:09+06:00"
}
```

**Notes:**

* The only endpoint that takes no credentials, which is the point of it: everywhere else a wrong key, a wrong base URL, a firewall and a proxy that drops your headers all look identical — `401`. If ping answers and the rest does not, the problem is your credentials.
* It says we are reachable. It does not say your keys work — for that call `GET /get_balance`, which is cheap and answers `401` if they do not.
* It never touches our database or queues and reports nothing about them, so a `200` here is not a promise that booking is healthy. Use it as a connectivity check, not as a monitor for our service.
* `time` is ISO 8601 with our offset (`Asia/Dhaka`). Compare it with your own clock — a skewed clock is behind a surprising number of "why is my parcel dated tomorrow" questions.
* Rate limited by IP like everything else, so do not poll it in a tight loop.

---

## Authentication

### Headers on every request

* **`Api-Key`**: Your API key.
* **`Secret-Key`**: Your secret key.
* **`Content-Type`**: `application/json` on `POST`.

There is no login step and no token to refresh. Send both keys on every call.

### When it goes wrong

Missing or wrong credentials answer `401`. Repeated failures from one address and key are counted: after 10 in five minutes you are refused with `429` for 60 minutes, correct keys included. Do not retry a `401` in a loop — fix the keys first.

Rate limits are **1,000 requests a minute**, and **6,000 for booking**.

### Keys belong to one profile

If you run more than one business with us, each has its own keys. A key issued for a business books parcels onto that business and can read only that business's parcels and payouts — it cannot see your main account's, and your main account's key cannot see the business's. That is what makes a key safe to hand to one shop's developer.

You can hold several keys in each profile: one per integration, named, so that retiring your old plugin does not take your ERP down with it. Issue and revoke them on **Your API keys**.

### Two things that surprise people

1. **We strip some characters.** Before storing an address, a name or a note we replace each of `{`, `}`, `;`, `<`, `>`, `$` with a space. Text you send is not always text you get back.
2. **We truncate rather than refuse.** Over-long values are cut to fit:

| Field | Max Length |
| :--- | :--- |
| `invoice` | 100 characters |
| `recipient_name` | 100 characters |
| `recipient_phone` | 40 characters |
| `recipient_address` | 490 characters |
| `note` | 480 characters |

Check your own lengths if the exact value matters to you.

---

## Booking Parcels

Creating a parcel is the one call most integrations make. Everything else answers questions about parcels you already booked.

### `POST /create_order`

Book one parcel.

#### Fields

| Field | Required | Type | What it is |
| :--- | :--- | :--- | :--- |
| `invoice` | Required | string | Your own order number. Letters, digits, hyphens and underscores only. Must not repeat one you have already used — that is what makes a retry safe. Stored to 100 characters. |
| `recipient_name` | Required | string | Stored to 100 characters. |
| `recipient_phone` | Required | string | Eleven digits beginning `01`. |
| `recipient_address` | Required | string | Stored to 490 characters. |
| `cod_amount` | Required | number | What to collect on delivery, in BDT. `0` for a prepaid order. Maximum `1,000,000`. |
| `note` | Optional | string | Delivery instructions for the rider. Up to 480 characters. |
| `alternative_phone` | Optional | string | A second number to try. Eleven digits beginning `01`. |
| `recipient_email` | Optional | string | Must be a deliverable address — the domain is checked. |
| `item_description` | Optional | string | What is in the parcel. Up to 255 characters. |
| `total_lot` | Optional | number | How many items. Defaults to `1`. |
| `delivery_type` | Optional | number | `0` for home delivery (the default), `1` for point delivery. |
| `exchange` | Optional | boolean | `true` to book an exchange parcel — the rider delivers this one and brings back the item being exchanged. Defaults to `false`. Send `true` / `false` in JSON, or `"true"` / `"false"` (or `1` / `0`) in a form. |

#### Request

```json
{
    "invoice": "ORD-10231",
    "recipient_name": "Jahid Hasan",
    "recipient_phone": "01712345678",
    "recipient_address": "House 17/1, Road 3/A, Dhanmondi, Dhaka-1209",
    "cod_amount": 1060,
    "note": "Call before 3 PM"
}
```

#### Response

```json
{
    "status": 200,
    "message": "Consignment has been created successfully.",
    "consignment": {
        "consignment_id": 1424107,
        "invoice": "ORD-10231",
        "tracking_code": "15BAEB8A",
        "tracking_link": "https://steadfast.com.bd/tl/a1b2c3d4",
        "recipient_name": "Jahid Hasan",
        "recipient_phone": "01712345678",
        "recipient_address": "House 17/1, Road 3/A, Dhanmondi, Dhaka-1209",
        "recipient_email": null,
        "alternative_phone": null,
        "item_description": null,
        "total_lot": 1,
        "cod_amount": 1060,
        "exchange": false,
        "status": "in_review",
        "note": "Call before 3 PM",
        "created_at": "2026-09-20T07:05:31.000000Z",
        "updated_at": "2026-09-20T07:05:31.000000Z"
    }
}
```

**Notes:**

* Keep the `consignment_id` and `tracking_code`. They are how you ask about this parcel later.
* A rejected field comes back as `{"status": 400, "errors": { ... }}` with the field names — the parcel is not booked.
* Every parcel starts `in_review` and is approved by us shortly after.
* `exchange` in the response says how the parcel was booked. Any value other than `true` or `false` is refused with the other field errors.
* **Service disruptions:** When courier service to the destination is suspended (a flood, a blockade), the order is refused the same way — `{"status": 400, "code": "SERVICE_TEMPORARILY_SUSPENDED", "message": "…", "errors": {"recipient_address": ["…"]}}`. Switch on `code`; the message is for people. Do not retry until the alert is lifted.
* `"code": "SERVICE_AVAILABILITY_UNAVAILABLE"` with `"retryable": true` means we could not check availability just now — send the same order again in a moment.
* An order that is booked while a milder disruption applies carries an extra `service_alert` object (`message`, `estimated_delay_minutes`, `estimated_restoration_at`, `alerts`). It is information for your customer service; the parcel is booked.

---

### `POST /create_order/bulk-order`

Book up to 500 parcels in one request.

#### Fields

| Field | Required | Type | What it is |
| :--- | :--- | :--- | :--- |
| `data` | Required | array | The orders, each shaped exactly as a single `create_order` body. At most 500 per request. |

#### Request

```json
{
    "data": [
        {
            "invoice": "ORD-10231",
            "recipient_name": "Jahid Hasan",
            "recipient_phone": "01712345678",
            "recipient_address": "Dhanmondi, Dhaka",
            "cod_amount": 1060,
            "note": "Call first"
        },
        {
            "invoice": "ORD-10232",
            "recipient_name": "Nusrat Jahan",
            "recipient_phone": "01812345678",
            "recipient_address": "Uttara, Dhaka",
            "cod_amount": 450,
            "exchange": true
        }
    ]
}
```

#### Response

```json
{
    "status": 200,
    "message": "We have a response for you.",
    "data": [
        {
            "invoice": "ORD-10231",
            "consignment_id": 1424107,
            "tracking_code": "15BAEB8A",
            "status": "success",
            "tracking_link": "https://steadfast.com.bd/tl/a1b2c3d4"
        },
        {
            "invoice": "ORD-10232",
            "consignment_id": null,
            "tracking_code": null,
            "status": null,
            "error": "[\"THIS_INVOICE_ALREADY_EXISTS\"]"
        }
    ]
}
```

#### Error Codes

| Code | Description |
| :--- | :--- |
| `INVOICE_IS_REQUIRED` | No `invoice` on this order. |
| `INVOICE_MUST_BE_ALPHA_NUM_DASH_UNDERSCORE` | The invoice has a character other than a letter, digit, hyphen or underscore. |
| `INVOICE_LENGTH_SHOULD_BE_LESS_THAN_100_CHARS` | The invoice is too long. |
| `THIS_INVOICE_ALREADY_EXISTS` | You have already booked a parcel with this invoice. |
| `RECEIVER_NAME_IS_REQUIRED` | No `recipient_name`. |
| `RECEIVER_NAME_LENGTH_SHOULD_BE_LESS_THAN_100_CHARS` | The name is too long. |
| `RECEIVER_PHONE_IS_REQUIRED` | No `recipient_phone`. |
| `RECEIVER_PHONE_LENGTH_SHOULD_BE_LESS_THAN_40_CHARS` | The phone number is too long. |
| `RECEIVER_ADDRESS_IS_REQUIRED` | No `recipient_address`. |
| `RECEIVER_ADDRESS_LENGTH_SHOULD_BE_LESS_THAN_500_CHARS` | The address is too long. |
| `RECEIVER_NOTE_LENGTH_SHOULD_BE_LESS_THAN_500_CHARS` | The note is too long. |
| `COD_AMOUNT_ERROR` | No `cod_amount` on this order. |
| `ERROR` | `cod_amount` is not a number. |
| `EXCHANGE_MUST_BE_TRUE_OR_FALSE` | `exchange` is something other than `true` or `false`. |
| `SERVICE_TEMPORARILY_SUSPENDED` | Courier service this order needs is suspended (a service disruption). The item also carries `error_message` with the public explanation. Other items in the list are still booked. |
| `SERVICE_AVAILABILITY_UNAVAILABLE` | Availability could not be checked just now. Send this item again in a moment. |

**Notes:**

* The whole request answers `200` even when some orders failed. Read every entry.
* `data` comes back in the order you sent it, one entry per order, so you can match results to your own rows by position as well as by `invoice`.
* A successful entry carries `status: "success"` and a `consignment_id`. A failed one carries `status: null` and `error`, a JSON-encoded array of codes.
* Partial success is normal and is not an error: book the failures again after fixing them, leaving the successes alone.
* Mark an order as an exchange with `exchange: true` on that order. Orders without it are booked as ordinary parcels.

---

### `POST /create_order/bulk-order/extended`

The same as above, with per-field validation messages instead of codes.

#### Fields

| Field | Required | Type | What it is |
| :--- | :--- | :--- | :--- |
| `data` | Required | array | As above. At most 500 orders. |

#### Response

```json
{
    "status": 200,
    "message": "Processed bulk order entries.",
    "data": [
        {
            "invoice": "ORD-10232",
            "status": "error",
            "error": [
                "The recipient phone format is invalid."
            ],
            "consignment_id": null,
            "tracking_code": null
        }
    ]
}
```

**Notes:**

* Prefer this one for a new integration: the failures are sentences you can show someone, rather than codes you have to look up.
* It also accepts `recipient_email`, `alternative_phone`, `item_description` and `total_lot` per order, which the older bulk endpoint reads from the top level of the request instead.
* `exchange` is read per order on both bulk endpoints, as on `create_order`.

---

## Checking Status

Four ways to ask about one parcel, by whichever identifier you kept. Answers are cached for 60 seconds, so polling faster than that tells you nothing new — prefer a webhook.

### `GET /status_by_cid/{consignment_id}`

Where a parcel is, by the id we gave you.

#### Response

```json
{
    "status": 200,
    "delivery_status": "delivered"
}
```

---

### `GET /status_with_return_status_by_cid/{consignment_id}`

As above, but for a parcel coming back it says how far back it has got.

#### Response

```json
{
    "status": 200,
    "delivery_status": "cancelled_return_rider_assigned"
}
```

**Note:** Use this one if you reconcile stock: it is the only endpoint that tells you a returned parcel is actually back with you.

---

### `GET /status_by_invoice/{invoice}`

The same answer, by your own order number.

#### Response

```json
{
    "status": 200,
    "delivery_status": "pending"
}
```

**Note:** If you have somehow booked the same invoice twice, this answers for the most recent one.

---

### `GET /status_by_trackingcode/{tracking_code}`

The same answer, by tracking code.

#### Response

```json
{
    "status": 200,
    "delivery_status": "in_review"
}
```

---

### `GET /trackings_by_invoice/{invoice}`

Every step a parcel has been through, not just where it is now.

#### Response

```json
{
    "status": 200,
    "tracking": [
        {
            "consignment_id": 1424107,
            "tracking_type": 1,
            "text": "Consignment created by Sender(API).",
            "created_at": "2026-09-20T07:05:31.000000Z"
        },
        {
            "consignment_id": 1424107,
            "tracking_type": 2,
            "text": "Parcel received at Dhanmondi hub.",
            "created_at": "2026-09-20T11:22:04.000000Z"
        }
    ]
}
```

**Note:** This is what to show a customer asking "where is my order?".

---

## Parcels by State

The four figures at the top of your dashboard — **In review**, **Delivery processing**, **COD processing** and **Return requests** — counted the same way, and the parcels behind each. Read live, not cached.

### `GET /parcel_states`

How many parcels are in each dashboard state, and the cash on delivery riding on them.

#### Response

```json
{
    "status": 200,
    "states": {
        "in_review": {
            "count": 12,
            "cod_amount": 18450
        },
        "delivery_processing": {
            "count": 87,
            "cod_amount": 142300
        },
        "cod_processing": {
            "count": 9,
            "cod_amount": 11200
        },
        "return_requests": {
            "count": 2
        }
    }
}
```

**Notes:**

* `in_review`: booked, waiting for us to approve.
* `delivery_processing`: approved and with the rider, not yet delivered.
* `cod_processing`: the rider has finished it and it is waiting for our approval. Its `cod_amount` counts only parcels delivered or partly delivered — a cancelled one brings in no cash — so it can be less than the sum of their COD.
* `return_requests`: a hub has asked you to agree to cancel a parcel and is waiting for your answer. These are not the return requests you raise yourself, which are under **Returns**.
* Each key sees its own profile: a business key counts that business's parcels, an account key the account's.

---

### `GET /parcel_states/{state}`

The parcels in one state, latest first, a page at a time.

#### Fields

| Field | Required | Type | What it is |
| :--- | :--- | :--- | :--- |
| `state` | Required | string (path) | One of `in_review`, `delivery_processing`, `cod_processing`, `return_requests`. Anything else is a `404`. |
| `sort` | Optional | string (query) | `desc` for the latest first (the default), `asc` for the oldest first. |
| `per_page` | Optional | number (query) | How many per page, `1` to `100`. Defaults to `20`. |
| `page` | Optional | number (query) | Which page. Defaults to `1`. |

#### Response

```json
{
    "status": 200,
    "state": "delivery_processing",
    "data": [
        {
            "consignment_id": 1424107,
            "invoice": "ORD-10231",
            "tracking_code": "15BAEB8A",
            "tracking_link": "https://steadfast.com.bd/tl/a1b2c3d4",
            "recipient_name": "Jahid Hasan",
            "recipient_phone": "01712345678",
            "recipient_address": "House 17/1, Road 3/A, Dhanmondi, Dhaka-1209",
            "recipient_email": null,
            "alternative_phone": null,
            "item_description": null,
            "total_lot": 1,
            "cod_amount": 1060,
            "exchange": false,
            "status": "pending",
            "note": "Call before 3 PM",
            "created_at": "2026-11-10T07:05:31.000000Z",
            "updated_at": "2026-11-10T09:12:04.000000Z"
        }
    ],
    "meta": {
        "total": 87,
        "per_page": 20,
        "current_page": 1,
        "last_page": 5,
        "sort": "desc"
    }
}
```

**Notes:**

* Each parcel has the same fields `create_order` returns. Page through with `page` until `current_page` reaches `last_page`.
* For `return_requests`, each entry is the hub's request rather than a parcel: `{"request_id", "reason_id", "reason", "note", "requested_at", "consignment": { ...the parcel... }}`. `reason` is the reason as written in your dashboard.
* Parcels move between states while they are being worked, so paging through a busy state can show a parcel twice or miss one that has just moved on. Read the list again later to catch up.

---

## Stats

The figures on your Stats page: how the parcels you booked in a date range turned out, and the cash on delivery in each outcome.

### `GET /stats`

Counts and COD per outcome for the parcels you booked between two dates.

#### Fields

| Field | Required | Type | What it is |
| :--- | :--- | :--- | :--- |
| `from` | Optional | string (query) | First day, `YYYY-MM-DD`. Defaults to 30 days ago. |
| `to` | Optional | string (query) | Last day, `YYYY-MM-DD`, counted in full. Defaults to today. |

#### Response

```json
{
    "status": 200,
    "from": "2026-10-01",
    "to": "2026-10-31",
    "total": {
        "count": 412,
        "cod_amount": 628450
    },
    "success_rate": 84,
    "cancel_rate": 9,
    "delivered": {
        "count": 331,
        "cod_amount": 512300,
        "share": 80
    },
    "partial": {
        "count": 16,
        "cod_amount": 21400,
        "share": 4
    },
    "cancelled": {
        "count": 37,
        "cod_amount": 52650,
        "share": 9
    },
    "pending": {
        "count": 21,
        "cod_amount": 33900,
        "share": 5
    },
    "approval": {
        "count": 7,
        "cod_amount": 8200,
        "share": 2
    }
}
```

**Notes:**

* Parcels are counted by the day they were booked. Each falls in exactly one outcome: `delivered`, `partial` (partly delivered), `cancelled`, `pending` (with the rider) or `approval` (the rider has delivered it and it is waiting for our approval).
* Parcels still in review or on hold are not counted.
* `success_rate` is delivered plus partly delivered as a percentage of `total`; `cancel_rate` and each `share` are percentages of `total`, rounded.
* Any range works, back to your first parcel — older parcels are included even after they have been archived.

---

## Pickups

Ask a rider to come and collect what you have booked.

### `POST /create_pickup_request`

Ask for a rider to collect from one of your addresses.

#### Fields

| Field | Required | Type | What it is |
| :--- | :--- | :--- | :--- |
| `address_id` | Required | number | Which of your saved pickup addresses. From your Pickup Addresses page. |
| `police_station_id` | Required | number | The thana the address is in. From `/police_stations`. |
| `address` | Required | string | The address in words, up to 255 characters. |
| `contact_number` | Required | string | Who the rider should call. Eleven digits beginning `013`–`019`. |
| `note` | Optional | string | Anything the rider should know. Up to 500 characters. |
| `estim_qty` | Optional | number | Roughly how many parcels are waiting. |

#### Request

```json
{
    "address_id": 42,
    "police_station_id": 17,
    "address": "House 17/1, Road 3/A, Dhanmondi, Dhaka",
    "contact_number": "01712345678",
    "estim_qty": 25
}
```

#### Response

```json
{
    "message": "Pickup request created successfully.",
    "data": {
        "id": 9081,
        "user_id": 12345,
        "user_address_id": 42,
        "police_station_id": 17,
        "pickup_location": "House 17/1, Road 3/A, Dhanmondi, Dhaka",
        "contact_number": "01712345678",
        "note": null,
        "estim_qty": 25,
        "req_status": 0,
        "created_at": "2026-09-20T07:05:31.000000Z"
    }
}
```

**Notes:**

* Answers `201`, not `200`.
* Asking twice for the same address while one is still pending answers `409` with `PICKUP_REQUEST_EXISTS` — it is safe to retry, you simply will not get two riders.

---

## Returns

Ask for a parcel to come back to you before it is delivered.

### `POST /create_return_request`

Ask for a parcel to be brought back to you.

#### Fields

| Field | Required | Type | What it is |
| :--- | :--- | :--- | :--- |
| `consignment_id` | Optional | number | Name the parcel by one of these three. Whichever you have. |
| `invoice` | Optional | string | Your own order number. |
| `tracking_code` | Optional | string | The tracking code. |
| `reason` | Optional | string | Why. Up to 500 characters. |

#### Request

```json
{
    "invoice": "ORD-10231",
    "reason": "Customer changed their mind"
}
```

#### Response

```json
{
    "id": 1,
    "user_id": 12345,
    "consignment_id": 1424107,
    "reason": "Customer changed their mind",
    "status": "pending",
    "created_at": "2026-09-20T23:11:45.000000Z",
    "updated_at": "2026-09-20T23:11:45.000000Z"
}
```

**Notes:**

* Answers `201`.
* Refused with `422` for a parcel already delivered, or one that is already coming back.
* Asking twice for the same parcel is refused with `422` while the first request is still open.
* Statuses: `pending`, `approved`, `processing`, `completed`, `cancelled`.

---

### `GET /get_return_requests`

Your return requests, newest first, ten to a page.

**Note:** Paginated: add `?page=2` for the next ten.

---

### `GET /get_return_request/{id}`

One return request, with the parcel it is about.

---

## Balance and Payments

What we owe you, and what we have already paid.

### `GET /get_balance`

What we currently owe you.

#### Response

```json
{
    "status": 200,
    "current_balance": 12450
}
```

**Note:** Delivered COD, less delivery charges, less our 1% collection charge. It is what you could request a payout of right now.

---

### `GET /payments`

Payouts we have made to you, ten to a page.

#### Fields

| Field | Required | Type | What it is |
| :--- | :--- | :--- | :--- |
| `sort` | Optional | string (query) | `asc` for the oldest payouts first (the default), `desc` for the latest first. Ordered by when the payout was raised. Anything else is refused with a `422`. |
| `page` | Optional | number (query) | Which page of ten. Defaults to `1`. |

#### Response

```json
{
    "status": 1,
    "alertClass": "success",
    "message": "Fetched successfully!",
    "payments": [
        {
            "payment_id": "SFC-88213",
            "amount": 12450,
            "method": "bKash",
            "due_bills": 0,
            "paid_bills": 3200,
            "charges": 124,
            "total": 12450,
            "status_label": "Paid",
            "created_at": "2026-09-18 11:04:22",
            "ready_at": "2026-09-18 12:00:00",
            "paid_at": "2026-09-19 10:31:07"
        }
    ]
}
```

**Note:** Both are query parameters: `GET /payments?sort=desc&page=2` is the second page of ten, latest first.

---

### `GET /payments/{payment_id}`

One payout, with every parcel it settled.

**Notes:**

* Pass the number only. `SFC-88213` is the same payout as `88213`; non-digits are ignored.
* This is how you reconcile a payout against your own orders: each parcel comes back in full, including your `invoice`.

---

## Lookups

Reference data and customer history.

### `GET /police_stations`

Every thana we deliver to, with its district.

**Note:** Changes rarely. Fetch it occasionally and keep it, rather than on every order.

---

### `GET /fraud_check/score/{phone}`

A customer's delivery record: how much of it arrived, how much came back, and what other merchants have reported.

#### Response

```json
{
    "status": 200,
    "phone": "01712345678",
    "delivery_ratio": 92,
    "cancellation_ratio": 7,
    "volume_band": "high",
    "volume_range": "50+",
    "delivered_count": 58,
    "cancelled_count": 5,
    "total_reports": 0,
    "fraud_categories": [],
    "score": null,
    "level": null,
    "reasons": [],
    "scoring_disabled": true,
    "doubtful_reports": false
}
```

**Notes:**

* The same figures the customer check on your dashboard shows. The two cannot disagree — they read the same stored record.
* `delivery_ratio` and `cancellation_ratio` are whole percents of this customer's **FINISHED** parcels: delivered (partly delivered counts as delivered) against cancelled. Parcels still in flight are in neither.
* Both are `null` — not `0` — for a number nothing has finished for. `null` means "we do not know", and a customer nobody has delivered to yet is not the same as one who takes everything. Do not render `null` as a clean record.
* They are each rounded down on their own, so they can add up to 99 rather than 100. That is deliberate: taking one as 100 minus the other rounds the second up, and neither a delivery record nor a cancellation record should be overstated by arithmetic.
* `volume_band` is how many parcels this number has received, of those that finished: `none`, `low` (1–5), `medium` (6–20), `high` (21–200) or `very_high` (200+).
* `volume_range` is the same count as merchants are shown it: exact below ten (`"7"`), then the step reached — `"10+"`, `"25+"`, `"50+"` or `"100+"`. `null` for a number nothing has finished for. Past ten only the step is given, because the count is every merchant's history with that customer and it is not one merchant's to read.
* `delivered_count` and `cancelled_count` are the exact counts behind the ratios, as your dashboard's check shows them. They are filled in only while you are booking regularly — parcels on at least 3 of the last 7 days, or more than 3 approved in the last 24 hours — and are `null` otherwise. `null` is "not shown", not `0`.
* `fraud_categories` is what the reports against the number were about, as `code => times reported`, worst first — for example `{"no_response": 3, "refused": 1}`. Reports filed before categories existed carry none, so `total_reports` can be higher than these add up to.
* **SCORING IS DISABLED.** `score` and `level` now always answer `null`, `reasons` is always empty, and `scoring_disabled` is `true`. The keys are kept so that an integration reading them keeps parsing rather than breaking — `null` was always a documented answer here — but they will not carry a number again. Read the ratios and the band instead.
* *Why it went:* one figure out of 100 made the decision and gave you nothing to check it against. A merchant refusing an order wants to know what is wrong — the split, the reports, what those reports said — and none of that survives being compressed into a single number.
* Built from every merchant's history with that number, not only your own orders.
* Rate limited per merchant against your own parcel volume: roughly four checks for every parcel you booked on your busiest day in the last week, plus ten. Over it, you get `429`. The limit is shared with the older counts endpoint.
* A signal, not a verdict. A cancelled parcel is not proof of anything, and none of this is built to say otherwise.
* **Deprecation notice:** Already calling `GET /fraud_check/{phone}` for parcel counts? Move to this endpoint before **27 September 2026**. On that date the old path stops returning counts, so an integration reading `total_delivered` and `total_cancelled` will find them gone. It sends a `Deprecation` and `Sunset` header in the meantime.

---

## Status Reference

### Delivery Statuses

Anything ending `_approval_pending` is the rider's word, not ours yet. Do not settle your books on it — wait for `delivered`, `partial_delivered` or `cancelled`.

| Status | Description |
| :--- | :--- |
| `pending` | Booked and with us. Not yet attempted. |
| `in_review` | Just created and awaiting our approval. Every parcel starts here. |
| `hold` | Held — usually an address or a payment question. Contact support. |
| `delivered_approval_pending` | The rider marked it delivered; our accounts team has not confirmed it yet. |
| `partial_delivered_approval_pending` | The rider marked it partially delivered, awaiting confirmation. |
| `cancelled_approval_pending` | The rider marked it cancelled, awaiting confirmation. |
| `unknown_approval_pending` | Awaiting confirmation, outcome not one of the above. |
| `delivered` | Delivered and confirmed. The COD is now owed to you. |
| `partial_delivered` | Part of the order was delivered and confirmed. |
| `cancelled` | Not delivered and confirmed. The parcel comes back to you. |
| `exceptional` | Lost, damaged or otherwise off the normal path. Contact support. |
| `unknown` | Not a state this API recognises. Treat as "ask us". |

### Return Statuses

Only from `/status_with_return_status_by_cid/{id}`, and only for a parcel that did not fully arrive.

| Status | Description |
| :--- | :--- |
| `partial_delivered_return_proccessing` | Part delivered; the rest is being prepared for return. |
| `partial_delivered_return_rider_assigned` | Part delivered; a rider is bringing the rest back. |
| `partial_delivered_return_received` | Part delivered; you have the rest back. |
| `cancelled_return_proccessing` | Cancelled; the parcel is being prepared for return. |
| `cancelled_return_rider_assigned` | Cancelled; a rider is bringing it back. |
| `cancelled_return_received` | Cancelled; you have it back. |

---

## Keeping Up Without Polling

Status answers are cached for 60 seconds, so asking more often than that costs you requests and tells you nothing. Give us a webhook URL instead and we will tell you when a parcel moves, when a return list is accepted and when a payout is made.

---

## What the Response Codes Mean

| Code | What it means | What to do |
| :--- | :--- | :--- |
| `200` | Done, or answered. | Some endpoints report a per-item failure inside a `200` — always read the body. |
| `400` | The request was not understood. | Usually a malformed or missing `data` payload on a bulk call. |
| `401` | Not authenticated, or not yours. | Wrong or revoked credentials — or a parcel that belongs to another profile. See [Authentication](#authentication). |
| `403` | Authenticated, but not allowed right now. | An inactive account, or ownership (KYC) details that need resubmitting. |
| `422` | A field was rejected. | Read `errors` for the field names. |
| `429` | Too many requests, or too many failures. | Back off. Repeated bad credentials lock the client out — see [Authentication](#authentication). |
| `500` | Our fault. | Retry with the same invoice; duplicate invoices are refused, so a retry cannot double-book. |