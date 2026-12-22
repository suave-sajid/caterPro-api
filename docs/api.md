# Catering Management API

Most routes are prefixed with `/api/v1`; the Stripe webhook and legacy Checkout alias are under `/api/payments`. Responses use this envelope:

```json
{
  "success": true,
  "message": "Category created.",
  "data": {},
  "error": null
}
```

Errors use `success: false`, `data: null`, and an `error` object containing a stable `code`. Validation failures may include path/message details.

Category and manager package routes validate the Better Auth session cookie against the configured web app's `/api/auth/get-session` endpoint. Booking, user-management, admin-package, dashboard, analytics, and transaction routes require a Better Auth JWT in `Authorization: Bearer <token>`; obtain it from the web app's authenticated `/api/auth/token` endpoint. JWT signatures are verified against `/api/auth/jwks`, including issuer and audience claims. The API also checks the current user record and role, so deactivated users or changed roles take effect immediately. Requests without a valid token/session receive `401`; authenticated users without the required role receive `403`.

## Categories

| Method | Path | Access | Behavior |
|---|---|---|---|
| GET | `/categories` | Public | Lists active categories |
| GET | `/categories/:id` | Public | Gets an active category |
| POST | `/categories` | Admin | Creates a category |
| PATCH | `/categories/:id` | Admin | Updates its name, description, or image |
| PATCH | `/categories/:id/status` | Admin | Activates/deactivates with `{ "isActive": false }` |
| DELETE | `/categories/:id` | Admin | Deletes only when no packages reference it |

Category names are case-insensitively unique. Inactive categories are hidden from public reads and cannot be assigned to new or updated packages.

Create:

```http
POST /api/v1/categories
Content-Type: application/json

{
  "name": "Buffet",
  "description": "Buffet catering options",
  "image": "https://images.example.com/buffet.jpg"
}
```

`image` is an optional HTTP(S) URL returned with category data.

## Packages

| Method | Path | Access | Behavior |
|---|---|---|---|
| GET | `/packages` | Public | Lists published packages in active categories |
| GET | `/packages/:id` | Public | Gets published package details |
| POST | `/packages` | Catering Manager | Creates a draft or published package |
| GET | `/packages/mine` | Catering Manager | Lists packages owned by the current manager |
| PATCH | `/packages/:id` | Owning Catering Manager | Updates allowed package fields |
| DELETE | `/packages/:id` | Owning Catering Manager | Archives; never hard-deletes packages |
| POST | `/packages/:id/menu-items` | Owning Catering Manager | Adds an embedded menu item |
| PATCH | `/packages/:id/menu-items/:menuItemId` | Owning Catering Manager | Updates an embedded menu item |
| DELETE | `/packages/:id/menu-items/:menuItemId` | Owning Catering Manager | Removes an embedded menu item |

Package fields:

- `name`, `description`, `categoryId`
- `pricePerPerson` (positive number), `minimumGuestCount` (positive integer)
- `images` (up to 20 URLs)
- `menuItems` (up to 100 embedded items; each has `name`, `description`, `foodCategory`, optional `image`)
- `status`: `draft`, `published`, or `archived`

The API assigns each package the authenticated manager's user ID; clients cannot override it. `/packages/mine` and all package mutations are scoped to that owner. A package can be published only when its category is active. Archived packages remain stored for historical references.

### Public listing filters and pagination

`GET /packages` supports:

| Query | Meaning |
|---|---|
| `search` | Case-insensitive package-name prefix |
| `categoryId` | Active category ID |
| `minPrice`, `maxPrice` | Inclusive price bounds |
| `sort` | `price_asc`, `price_desc`, or `newest` (default `price_asc`) |
| `page` | 1-based page number (default `1`) |
| `limit` | Page size from 1 to 100 (default `20`) |

Example:

```http
GET /api/v1/packages?search=garden&categoryId=64b64c0f9f1f1f1f1f1f1111&minPrice=20&maxPrice=75&sort=price_asc&page=1&limit=10
```

Paginated responses include total count and page metadata:

```json
{
  "success": true,
  "message": "Packages retrieved.",
  "data": {
    "items": [
      {
        "_id": "64b64c0f9f1f1f1f1f1f2222",
        "name": "Garden Buffet",
        "description": "A balanced menu for celebrations and business events.",
        "categoryId": "64b64c0f9f1f1f1f1f1f1111",
        "pricePerPerson": 42.5,
        "minimumGuestCount": 15,
        "images": [],
        "menuItems": [],
        "managerId": "manager-1",
        "status": "published",
        "createdAt": "2026-01-01T10:00:00.000Z",
        "updatedAt": "2026-01-01T10:00:00.000Z"
      }
    ],
    "pagination": {
      "totalCount": 34,
      "currentPage": 1,
      "totalPages": 4,
      "pageSize": 10
    }
  },
  "error": null
}
```

Create a package:

```http
POST /api/v1/packages
Content-Type: application/json

{
  "name": "Garden Buffet",
  "description": "A balanced menu for celebrations and business events.",
  "categoryId": "64b64c0f9f1f1f1f1f1f1111",
  "pricePerPerson": 42.5,
  "minimumGuestCount": 15,
  "images": [],
  "menuItems": [
    {
      "name": "Roasted vegetables",
      "description": "Seasonal vegetables with herbs",
      "foodCategory": "Side"
    }
  ],
  "status": "draft"
}
```

`DELETE /packages/:id` changes status to `archived` so package history and future booking references are not broken. Category deletion returns `409 CATEGORY_IN_USE` while any package, including an archived package, references that category.

## CaterPro Assistant

| Method | Path | Access | Behavior |
|---|---|---|---|
| POST | `/assistant/chat` | Public | Answers a customer question and recommends from published packages in active categories |

Send up to 12 recent messages (maximum 3,000 characters each) and optional event details. The latest message must be from the customer. `guestCount` and `budget` are used to filter packages by minimum guest count and total per-person price; the API computes estimated totals from stored package prices. Recommendations and suggested menu items are returned only when their IDs exist in the current package catalog. Package data is limited to the first 40 eligible packages by per-person price, and up to 20 menu items per package are considered for menu suggestions.

Example:

```http
POST /api/v1/assistant/chat
Content-Type: application/json

{
  "messages": [
    { "role": "user", "content": "I am organizing a birthday party. Can you suggest a suitable package?" }
  ],
  "eventDetails": {
    "eventType": "Birthday",
    "guestCount": 80,
    "budget": 40000,
    "foodPreferences": "Vegetarian options"
  }
}
```

Set `GEMINI_API_KEY` in the API server environment to enable the endpoint; `GEMINI_MODEL` defaults to `gemini-2.5-flash`. The key must never be sent to the frontend. The assistant does not have event-date availability data and cannot confirm dates, cancellation fees, or refund terms. Booking and payment questions are limited to verified platform behavior; unconfigured AI or provider failures return an API error rather than an invented answer.

### Admin package management

| Method | Path | Access | Behavior |
|---|---|---|---|
| GET | `/packages/admin` | Admin | Lists packages across all visibility states |
| PATCH | `/packages/admin/:id` | Admin | Updates package information |
| PATCH | `/packages/admin/:id/visibility` | Admin | Sets visibility to `draft` or `published` |
| DELETE | `/packages/admin/:id` | Admin | Archives an inappropriate package without deleting it |

Admin package listing supports the package filters and pagination documented above. Package updates cannot change `managerId`; archived packages cannot be edited or republished. Archiving preserves the package document referenced by existing bookings.

## Bookings

| Method | Path | Access | Behavior |
|---|---|---|---|
| POST | `/bookings` | Customer | Requests a booking for an available package |
| GET | `/bookings/mine` | Customer | Lists the current customer's bookings |
| GET | `/bookings/:id` | Owning Customer | Gets one of the customer's bookings |
| PATCH | `/bookings/:id/cancel` | Owning Customer | Cancels a pending or confirmed booking before its event date |
| GET | `/customer/bookings` | Customer | Lists customer bookings with filters, sorting, and pagination |
| GET | `/customer/bookings/upcoming` | Customer | Lists upcoming pending or confirmed bookings |
| GET | `/customer/bookings/:id` | Owning Customer | Gets booking details with package information |
| PATCH | `/customer/bookings/:id/cancel` | Owning Customer | Cancels an eligible unpaid booking |
| GET | `/bookings/received` | Catering Manager | Lists bookings assigned to the current manager |
| GET | `/bookings/received/:id` | Owning Catering Manager | Gets a booking request and its package menu |
| PATCH | `/bookings/:id/confirm` | Owning Catering Manager | Confirms a pending booking |
| PATCH | `/bookings/:id/reject` | Owning Catering Manager | Rejects a pending booking |
| GET | `/bookings/events` | Catering Manager | Lists the manager's confirmed and ongoing events |
| GET | `/bookings/events/:id` | Owning Catering Manager | Gets event details and its package menu |
| PATCH | `/bookings/events/:id/progress` | Owning Catering Manager | Advances an event to its next progress state |
| PATCH | `/bookings/:id/complete` | Owning Catering Manager | Completes an event currently in progress |
| GET | `/bookings/admin` | Admin | Lists all bookings |
| GET | `/bookings/admin/:id` | Admin | Gets booking details |

Booking creation accepts `packageId`, `eventDate` (ISO 8601 timestamp with timezone), `eventLocation`, `guestCount`, and optional `specialRequests`. Customer and manager IDs, booking and payment statuses, and `totalPrice` are never accepted from the request. The API derives the customer from the verified JWT, the manager and package price from the selected package, and computes `totalPrice` as `pricePerPerson × guestCount`. Only published packages in active categories can be booked, guest counts must meet the package minimum, and event dates must be in the future.

Booking statuses are `pending`, `confirmed`, `rejected`, `completed`, and `cancelled`. Managers can confirm or reject only pending bookings. Confirming initializes `eventStatus` to `confirmed`; event progress then follows `confirmed` → `preparation` → `in_progress` → `completed`, with each update restricted to the next state. Completion sets the booking status to `completed` and payment status to `due`, making the customer eligible to pay. Managers cannot set payment status to `paid`. Customers can cancel pending or confirmed bookings only before the event date.

Customer booking lists accept `page` (default `1`), `limit` (default `20`, maximum `100`), `bookingStatus`, `paymentStatus`, inclusive `eventDateFrom`/`eventDateTo` calendar dates (`YYYY-MM-DD`), and `sort` (`created_desc`, `created_asc`, `event_date_asc`, or `event_date_desc`; default `created_desc`). Results include package summary, event date and location, guest count, total amount, booking/payment status, creation date, and pagination metadata. `/customer/bookings/upcoming` accepts `limit` (default `5`, maximum `20`) and returns future pending or confirmed bookings ordered by event date. The legacy `/bookings/mine` list uses the same filters. Customer detail and cancellation operations are scoped to the requesting customer. Cancellation is limited to pending or confirmed bookings before the event date and is rejected for paid bookings; the update checks ownership, status, date, and payment state atomically.

The same customer booking dashboard routes are also available under the existing plural prefix `/customers` for compatibility with the established customer route convention.

Example:

```http
GET /api/v1/customer/bookings?bookingStatus=confirmed&paymentStatus=due&eventDateFrom=2027-01-01&sort=event_date_asc&page=1&limit=10
Authorization: Bearer <Better Auth JWT>
```

```json
{
  "success": true,
  "message": "Bookings retrieved.",
  "data": {
    "items": [
      {
        "id": "64b64c0f9f1f1f1f1f1f2222",
        "packageId": "64b64c0f9f1f1f1f1f1f1111",
        "package": {
          "id": "64b64c0f9f1f1f1f1f1f1111",
          "name": "Garden Buffet",
          "description": "A balanced menu for celebrations and business events.",
          "images": [],
          "pricePerPerson": 42.5,
          "minimumGuestCount": 15
        },
        "eventDate": "2027-06-10T10:00:00.000Z",
        "eventLocation": "Community Hall",
        "guestCount": 20,
        "totalPrice": 850,
        "bookingStatus": "confirmed",
        "paymentStatus": "due",
        "createdAt": "2027-01-01T10:00:00.000Z"
      }
    ],
    "pagination": {
      "totalCount": 1,
      "currentPage": 1,
      "totalPages": 1,
      "pageSize": 10
    }
  },
  "error": null
}
```

The admin booking list additionally supports `managerId`, `eventDateFrom`, `eventDateTo`, `bookingStatus`, `paymentStatus`, and `customerName`. Date bounds are inclusive ISO 8601 timestamps with timezone; `customerName` searches customer accounts. Pagination remains capped at 100.

## Booking issues

| Method | Path | Access | Behavior |
|---|---|---|---|
| POST | `/customer/booking-issues` | Customer | Reports an issue for the customer's own confirmed or active booking |
| GET | `/customer/booking-issues` | Customer | Lists the authenticated customer's issues with pagination |
| GET | `/customer/booking-issues/:id` | Owning Customer | Gets issue status, history, and resolution messages |
| GET | `/admin/booking-issues` | Admin | Searches and filters issues with pagination and sorting |
| GET | `/admin/booking-issues/summary` | Admin | Returns issue totals by status |
| GET | `/admin/booking-issues/:id` | Admin | Gets issue details, including private admin notes |
| PATCH | `/admin/booking-issues/:id/status` | Admin | Changes status and records status history |
| PATCH | `/admin/booking-issues/:id/notes` | Admin | Creates or replaces private admin notes |

Issue types are `Service Not Delivered`, `Service Quality`, `Incorrect Menu`, `Payment Issue`, `Manager Misconduct`, `Booking Issue`, and `Other`. Statuses are `Open`, `Under Review`, `Resolved`, and `Dismissed`. Customers cannot supply customer or manager IDs; both are derived from the authenticated customer and booking. Only bookings whose event status is `confirmed`, `preparation`, `in_progress`, or `completed` can be reported. At most one `Open` or `Under Review` issue is allowed per booking. Admins may move issues to any status; a resolution message is required for `Resolved` or `Dismissed`. Reopening clears current resolution fields but preserves the message in status history. Admin notes never appear in customer responses. Issue handling does not update booking or payment status.

Admin list filters include `search` (description, booking ID, issue ID, customer ID, or manager ID), `status`, and `type`. Sort values are `created_desc` (default), `created_asc`, `updated_desc`, `updated_asc`, `status_asc`, and `status_desc`. Both customer and admin lists accept `page` (default `1`) and `limit` (default `20`, maximum `100`).

Submit an issue:

```http
POST /api/v1/customer/booking-issues
Authorization: Bearer <Better Auth JWT>
Content-Type: application/json

{
  "bookingId": "64b64c0f9f1f1f1f1f1f2222",
  "type": "Service Quality",
  "description": "Some included menu items were missing."
}
```

Customer issue responses contain `id`, `bookingId`, `customerId`, `managerId`, `type`, `description`, `status`, `resolutionMessage`, `statusHistory`, `createdAt`, and `updatedAt`; they omit `adminNotes`, `resolvedBy`, and internal active-issue metadata:

```json
{
  "success": true,
  "message": "Booking issue submitted.",
  "data": {
    "id": "64b64c0f9f1f1f1f1f1f3333",
    "bookingId": "64b64c0f9f1f1f1f1f1f2222",
    "customerId": "customer-1",
    "managerId": "manager-1",
    "type": "Service Quality",
    "description": "Some included menu items were missing.",
    "status": "Open",
    "resolutionMessage": null,
    "statusHistory": [
      {
        "fromStatus": null,
        "toStatus": "Open",
        "changedByRole": "customer",
        "changedAt": "2026-12-02T00:00:00.000Z",
        "resolutionMessage": null
      }
    ],
    "createdAt": "2026-12-02T00:00:00.000Z",
    "updatedAt": "2026-12-02T00:00:00.000Z"
  },
  "error": null
}
```

Set an issue under review:

```http
PATCH /api/v1/admin/booking-issues/64b64c0f9f1f1f1f1f1f3333/status
Authorization: Bearer <Better Auth JWT>
Content-Type: application/json

{ "status": "Under Review" }
```

Resolve or dismiss with a customer-facing message:

```json
{
  "status": "Resolved",
  "resolutionMessage": "The missing menu items were delivered."
}
```

`GET /admin/booking-issues/summary` returns `totalIssues`, `openIssues`, `underReviewIssues`, `resolvedIssues`, and `dismissedIssues`. Customers receive in-app notifications when an issue is submitted, moved under review, resolved, or dismissed. Notification failures do not undo issue changes.

## Customer reviews and testimonials

| Method | Path | Access | Behavior |
|---|---|---|---|
| GET | `/reviews/featured` | Public | Returns up to eight visible reviews rated 4 or 5, ordered by rating and recency |
| GET | `/reviews/mine` | Customer | Lists the authenticated customer's reviews with pagination |
| GET | `/reviews/booking/:bookingId` | Owning Customer | Gets the authenticated customer's review for a booking, or `null` |
| POST | `/reviews` | Customer | Creates one review for the customer's completed booking |
| GET | `/reviews/:id` | Owning Customer | Gets one of the customer's reviews |
| PATCH | `/reviews/:id` | Owning Customer | Updates the rating and/or comment |
| DELETE | `/reviews/:id` | Owning Customer | Deletes one of the customer's reviews |
| GET | `/reviews/admin` | Admin | Lists reviews for moderation, optionally filtered by `isHidden` |
| PATCH | `/reviews/admin/:id/hide` | Admin | Hides a review from public testimonials |

Review creation accepts `bookingId`, an integer `rating` from 1 to 5, and a trimmed `comment` from 3 to 2,000 characters. The API derives customer and manager ownership from authenticated identity and the booking. Only completed bookings can be reviewed, and a unique booking index prevents duplicate reviews. Review updates accept `rating` and/or `comment`; clients cannot change booking ownership or moderation state. Featured testimonials are live records from the review collection; hidden reviews and ratings below 4 are excluded.

Example:

```http
POST /api/v1/reviews
Authorization: Bearer <Better Auth JWT>
Content-Type: application/json

{
  "bookingId": "64b64c0f9f1f1f1f1f1f2222",
  "rating": 5,
  "comment": "The menu and service made our event special."
}
```

## Manager payments and revenue

All manager payment routes require a Catering Manager JWT. The manager identity is read from the verified token; clients cannot provide a manager ID.
These manager routes are read-only; payment status can be changed to `paid` only by the verified Stripe webhook.

| Method | Path | Behavior |
|---|---|---|
| GET | `/manager/payments` | Lists this manager's payment records with pagination |
| GET | `/manager/payments/summary` | Returns verified revenue and completed-event amounts awaiting payment |
| GET | `/manager/payments/pending` | Lists completed events with payment due and no verified successful payment |
| GET | `/manager/payments/:id` | Gets a payment, related booking, and customer name |

Payment history accepts `page` (default `1`), `limit` (default `20`, maximum `100`), `status` (`pending`, `paid`, `failed`, `cancelled`, or `refunded`), `search` (customer name, payment ID, booking ID, or transaction ID), and inclusive `paymentDateFrom`/`paymentDateTo` calendar dates (`YYYY-MM-DD`). Amounts are returned in BDT; payment records store integer paisa internally. `transactionId` is the Stripe PaymentIntent ID recorded from a verified payment webhook. For new successful payments, `paymentMethod` stores the actual method type returned by the expanded PaymentIntent; older records remain `null` if that method was never saved.

The summary counts `paid` Payment records only when their related booking is completed and belongs to the authenticated manager. Revenue is summed from the verified Payment amount (stored in paisa), not from the booking's price or payment-status flag, and excludes payments with a successfully confirmed refund. `monthlyRevenue` groups verified payments by payment month (UTC), covering the current month and the preceding 11 months with zero-filled months. Pending counts and outstanding totals include completed bookings with `paymentStatus: "due"` and no verified paid Payment record. The pending list's `eventName` uses the selected package name because bookings do not store a separate event name. Empty results return zero-valued summary fields and empty paginated item arrays.

The summary response includes `totalReceivedRevenue`, `totalSuccessfulPayments`, `totalPendingPayments`, `totalOutstandingAmount`, `currency`, and `monthlyRevenue`:

```http
GET /api/v1/manager/payments/summary
Authorization: Bearer <Better Auth JWT>
```

```json
{
  "success": true,
  "message": "Manager payment summary retrieved.",
  "data": {
    "totalReceivedRevenue": 123.45,
    "totalSuccessfulPayments": 2,
    "totalPendingPayments": 1,
    "totalOutstandingAmount": 450,
    "monthlyRevenue": [
      { "month": "2025-04", "revenue": 0 },
      { "month": "2025-05", "revenue": 0 },
      { "month": "2025-06", "revenue": 0 },
      { "month": "2025-07", "revenue": 0 },
      { "month": "2025-08", "revenue": 0 },
      { "month": "2025-09", "revenue": 0 },
      { "month": "2025-10", "revenue": 0 },
      { "month": "2025-11", "revenue": 0 },
      { "month": "2025-12", "revenue": 0 },
      { "month": "2026-01", "revenue": 0 },
      { "month": "2026-02", "revenue": 0 },
      { "month": "2026-03", "revenue": 123.45 }
    ],
    "currency": "BDT"
  },
  "error": null
}
```

Example:

```http
GET /api/v1/manager/payments?page=1&limit=20&status=paid
Authorization: Bearer <Better Auth JWT>
```

```json
{
  "success": true,
  "message": "Manager payments retrieved.",
  "data": {
    "items": [
      {
        "paymentId": "64b64c0f9f1f1f1f1f1f2222",
        "bookingId": "64b64c0f9f1f1f1f1f1f3333",
        "customerName": "Taylor Smith",
        "amount": 125.25,
        "currency": "BDT",
        "paymentMethod": null,
        "transactionId": "pi_example",
        "paymentStatus": "paid",
        "paymentDate": "2026-12-20T08:00:00.000Z"
      }
    ],
    "pagination": {
      "totalCount": 1,
      "currentPage": 1,
      "totalPages": 1,
      "pageSize": 20
    }
  },
  "error": null
}
```

Example:

```http
POST /api/v1/bookings
Authorization: Bearer <Better Auth JWT>
Content-Type: application/json

{
  "packageId": "64b64c0f9f1f1f1f1f1f2222",
  "eventDate": "2027-06-20T17:00:00.000Z",
  "eventLocation": "Community Hall",
  "guestCount": 40,
  "specialRequests": "Please include vegetarian options."
}
```

## Manager business profile

These endpoints require a Catering Manager JWT. The manager is resolved from the verified token; query parameters and request bodies cannot select another account.

| Method | Path | Behavior |
|---|---|---|
| GET | `/manager/profile` | Returns the authenticated manager's personal and business profile |
| PATCH | `/manager/profile` | Updates allowed personal or business profile fields |

`PATCH` accepts `name` and `image` for personal profile changes, and `businessName`, `businessDescription`, `businessContactNumber`, `businessAddress`, and `businessImage` for business changes. Email, role, account IDs, and unknown fields are read-only or rejected. Business name, contact number, and address must be provided together when updating business information. Image fields accept HTTP(S) URLs, the existing resized JPEG/PNG/WebP data URI format, or `null` to remove an image. Profile image data URIs should be resized before upload; the client image helper caps their length to stay within the API request limit.

Example:

```http
PATCH /api/v1/manager/profile
Authorization: Bearer <Better Auth JWT>
Content-Type: application/json

{
  "businessName": "Taylor Catering",
  "businessDescription": "Fresh catering for every occasion.",
  "businessContactNumber": "+880 1712345678",
  "businessAddress": "Dhaka"
}
```

## Admin platform management

All routes in this section require an Admin JWT.

### User management

| Method | Path | Behavior |
|---|---|---|
| GET | `/users` | Lists customers and catering managers |
| GET | `/users/:id` | Gets a user record |
| PATCH | `/users/:id/authorize-manager` | Promotes a customer to `Catering Manager` |
| PATCH | `/users/:id/role` | Changes a customer or manager to `Customer`, `Catering Manager`, or `Admin` |
| PATCH | `/users/:id/status` | Activates/deactivates a manager with `{ "active": false }` (or `true` to reactivate) |

`GET /users` supports `search` (name/email), `role` (`customer` or `catering-manager`), `status` (`active` or `inactive`), `page`, and `limit` (maximum 100). Role changes accept `Customer`, `Catering Manager`, or `Admin`; only an Admin may call the endpoint, and existing Admin accounts cannot be changed through it. Manager deactivation sets Better Auth's `banned` state, and reactivation clears the ban fields.

### Dashboard and analytics

| Method | Path | Behavior |
|---|---|---|
| GET | `/admin/dashboard` | Returns total customers, managers, packages, bookings, completed events, verified revenue, and completed bookings awaiting payment |
| GET | `/admin/analytics` | Returns monthly bookings, monthly verified revenue, booking status distribution, and the ten most popular packages |

Dashboard and analytics results use MongoDB aggregation pipelines. Monthly bookings are grouped by booking creation month; verified revenue is grouped by event month and includes only completed bookings marked `paymentStatus: "paid"`, net of successfully confirmed refund amounts. The revenue total uses the same completed/paid rule. The signed Stripe webhook is the only flow that marks a completed booking paid; frontend redirects do not update payment status or verified revenue.

### Transactions and payment monitoring

| Method | Path | Behavior |
|---|---|---|
| GET | `/admin/transactions` | Lists booking payment records; supports pagination, `search` (booking ID, customer name/email, package name), and `paymentStatus` (`not_due`, `due`, or `paid`) |
| GET | `/admin/transactions/summary` | Returns successful payment count, verified revenue, pending payment count, and `failedPayments: null` |
| GET | `/admin/transactions/:id` | Gets payment details for a booking |
| POST | `/admin/transactions/:id/refund` | Admin-only full refund for a Payment record ID |
| GET | `/admin/transactions/awaiting-payment` | Lists completed bookings with payment due |

These admin transaction records join each booking to its latest Payment record when one exists. The response includes `paymentId` (the internal Payment record ID), `manager`, the PaymentIntent `transactionId`, saved `paymentMethod`, `paymentDate`, and refund fields (`refundStatus`, `refundAmount`, `refundReason`, `refundRequestedAt`, `refundedAt`); unavailable values remain `null`. `bookingId` remains available in the API and details response. `paymentAmount` is the amount recorded in Payment, in BDT; `bookingAmount` is the booking's stored total. Refunds never modify historical booking totals. Booking payment status is updated only by the verified Stripe checkout webhook; Payment status becomes `refunded` only after a full refund is confirmed by Stripe. Failed payment attempts are not tracked by the booking summary, so it returns `failedPayments: null` rather than implying a zero count. Transaction lists support `page` and `limit` (maximum 100). Payment status filters are limited to persisted booking values `not_due`, `due`, and `paid`.

Refund requests require the Payment record ID from `paymentId` and accept exactly one Stripe reason: `requested_by_customer`, `duplicate`, or `fraudulent`. The server reads the full paisa amount and PaymentIntent ID from MongoDB; clients cannot specify an amount. The API reserves a pending state atomically and sends a Stripe idempotency key. It returns `202` with `refundStatus: "pending"`; only signed Stripe refund events can complete or fail the refund. A pending or successful refund cannot be initiated again. A failed Stripe refund can be retried only when Stripe returned a refund ID; an API failure without a confirmed refund ID stays blocked for review to avoid a duplicate charge-back. Customers receive in-app notifications when a refund is initiated, completed, or fails.

```http
POST /api/v1/admin/transactions/64b64c0f9f1f1f1f1f1f2222/refund
Authorization: Bearer <Admin Better Auth JWT>
Content-Type: application/json

{
  "reason": "requested_by_customer"
}
```

## Customer payments

All customer payment endpoints require a Customer JWT. The customer ID comes from the verified token. Existing payment history and details use the plural customer route convention:

| Method | Path | Behavior |
|---|---|---|
| POST | `/customers/payments/checkout` | Creates or reuses a Stripe Checkout Session for an eligible booking |
| GET | `/customers/payments` | Lists this customer's payment attempts with pagination |
| GET | `/customers/payments/:id` | Gets one of this customer's payments and related booking details |
| GET | `/customers/bookings/:id/payment` | Returns booking payment status and checkout eligibility |

`GET /customers/payments` accepts `page` (default `1`), `limit` (default `20`, maximum `100`), `status` (`pending`, `paid`, `failed`, `cancelled`, or `refunded`), `search` (payment ID, booking ID, transaction ID, or package name), and inclusive `paymentDateFrom`/`paymentDateTo` calendar dates (`YYYY-MM-DD`). Amounts are returned in BDT; the Payment model stores integer paisa. Payment details omit Stripe secret credentials and Checkout Session IDs. `transactionId` is the PaymentIntent ID received from the verified webhook. New successful payments store the actual PaymentIntent method type; this change does not backfill methods for older records.

Checkout accepts only the booking ID. The booking must belong to the customer, have `bookingStatus: "completed"` and `paymentStatus: "due"`, and must not be cancelled or already paid. The server reads `totalPrice` from MongoDB, converts it to integer paisa, and creates a BDT Checkout Session; client-supplied amounts are rejected. An open session is reused, an expired session is cancelled and retried, and failed attempts can be retried. The response contains the Stripe-hosted `checkoutUrl`.

```http
POST /api/v1/customers/payments/checkout
Authorization: Bearer <Better Auth JWT>
Content-Type: application/json

{
  "bookingId": "64b64c0f9f1f1f1f1f1f2222"
}
```

```json
{
  "success": true,
  "message": "Checkout session created.",
  "data": {
    "checkoutUrl": "https://checkout.stripe.com/c/pay/cs_test_example"
  },
  "error": null
}
```

Payment history uses the same standard response envelope with `data.items` and `data.pagination`. Each item includes `paymentId`, `bookingId`, `amount`, `currency`, `paymentMethod`, `transactionId`, `paymentStatus`, `paymentDate`, and a safe booking summary. The booking status endpoint includes `paymentStatus`, `eligibleForPayment`, and the latest payment attempt, if one exists. A verified paid Payment record takes precedence if a booking status update is temporarily delayed. Outstanding bookings can be retrieved through `GET /customer/bookings?paymentStatus=due`; this reuses booking records and does not create another payment implementation.

### Payment lifecycle and Stripe webhook

The public webhook remains `POST /api/payments/webhook`. Stripe signs the raw JSON request; the API verifies the `Stripe-Signature` header with `STRIPE_WEBHOOK_SECRET`. Checkout events remain `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, and `checkout.session.expired`. Refund events handled are `refund.created`, `refund.updated`, and `refund.failed`. The API verifies a refund against its stored PaymentIntent, internal Payment ID, request ID, full amount, and currency. Duplicate and stale events cannot change a completed refund back to pending or failed. A full refund marks Payment `refunded` only after Stripe reports `succeeded`; a failed refund leaves the Payment `paid`. The webhook records the Stripe refund ID and refund timestamp. Frontend success redirects never verify or mark a payment.

The same Payment records power manager payment history and revenue. Verified paid records contribute to manager revenue and are excluded from pending payments; confirmed refunded records are excluded from admin and manager revenue. Booking totals remain unchanged.

### Environment variables and Stripe test mode

Copy `.env.example` to `.env` and set:

| Variable | Required for | Example |
|---|---|---|
| `STRIPE_SECRET_KEY` | Creating Checkout Sessions and refunds | `sk_test_...` |
| `STRIPE_WEBHOOK_SECRET` | Verifying checkout and refund webhook events | `whsec_...` |
| `STRIPE_CHECKOUT_SUCCESS_URL` | Checkout redirect configuration | `http://localhost:3000/payment/success?session_id={CHECKOUT_SESSION_ID}` |
| `STRIPE_CHECKOUT_CANCEL_URL` | Checkout redirect configuration | `http://localhost:3000/payment/cancel` |

Use Stripe test-mode keys only in local development. In Stripe Dashboard, configure the webhook endpoint `https://<api-host>/api/payments/webhook` to subscribe to the four existing checkout events and `refund.created`, `refund.updated`, and `refund.failed`. Run the API on the port configured by `PORT` (the example is `3001`), then forward signed test events to that same port with the Stripe CLI:

```sh
stripe listen --events checkout.session.completed,checkout.session.async_payment_succeeded,checkout.session.async_payment_failed,checkout.session.expired,refund.created,refund.updated,refund.failed --forward-to localhost:3001/api/payments/webhook
```

Set the backend's `STRIPE_WEBHOOK_SECRET` to the signing secret printed by the currently running `stripe listen` process, then restart the API so it loads that value. Stripe CLI generates a listener signing secret for each new `stripe listen` session; if it does not match the backend value, the API rejects deliveries with `400 INVALID_STRIPE_SIGNATURE` and leaves payment status unchanged. Use Stripe's test card `4242 4242 4242 4242` with a future expiry and any CVC to complete a test Checkout, then use an Admin account to initiate a full refund from `/dashboard/admin/transactions`. Verify the pending state and customer in-app notification, then confirm the Stripe refund webhook changes Payment to `refunded` and excludes its amount from admin and manager revenue. The automated suite covers unpaid and unauthorized requests, duplicate/concurrent requests, Stripe API failures, pending/success/failed events, stale/partial event rejection, analytics, and customer notification delivery: run `npm test` from `caterpro-api`. Never place secret keys in frontend code or commit them to the repository. The legacy `POST /api/payments/checkout` alias remains available for compatibility.

## Customer dashboard and profile

All routes in this section require a Customer JWT. Customer IDs are taken from the verified token and cannot be supplied in request bodies.

| Method | Path | Behavior |
|---|---|---|
| GET | `/customer/dashboard/overview` | Returns booking statistics, verified paid/outstanding amounts, and recent/upcoming bookings |
| GET | `/customers/dashboard/overview` | Plural-prefix alias for the customer dashboard overview |
| GET | `/customers/dashboard` | Legacy dashboard response with the expanded overview fields |
| GET | `/customers/profile` | Gets the authenticated customer's profile |
| PATCH | `/customers/profile` | Updates the customer's name, phone number, and/or address |
| PATCH | `/customers/profile/image` | Updates or clears the customer's profile image |

The overview uses a MongoDB aggregation scoped to the current customer and returns `totalBookings`, `pendingBookingRequests`, `confirmedBookings`, `completedBookings`, `cancelledBookings`, `totalAmountPaid`, `outstandingPaymentAmount`, `upcomingBookings`, and `recentBookings`. Paid revenue is summed from `Payment` records with `status: "paid"` only; outstanding amounts include completed bookings due for payment without a paid record. Each booking preview includes a safe package summary. Empty dashboards return zero statistics and empty lists. The legacy field aliases `pendingRequests` and `completedEvents` are also returned for existing dashboard clients.

Example:

```http
GET /api/v1/customer/dashboard/overview
Authorization: Bearer <Better Auth JWT>
```

```json
{
  "success": true,
  "message": "Customer dashboard overview retrieved.",
  "data": {
    "totalBookings": 4,
    "pendingBookingRequests": 1,
    "confirmedBookings": 1,
    "completedBookings": 2,
    "cancelledBookings": 0,
    "totalAmountPaid": 1250,
    "outstandingPaymentAmount": 400,
    "upcomingBookings": [],
    "recentBookings": []
  },
  "error": null
}
```

Profile changes cannot update email, role, account status, or other protected Better Auth fields. Profile images accept HTTP(S) URLs or PNG/JPEG/WebP base64 data URLs; `null` clears the image. Phone number and address are customer profile fields stored alongside the Better Auth user record.

## In-app notifications

All routes require an authenticated Customer, Catering Manager, or Admin JWT. Reads, unread counts, updates, and deletes are scoped to the authenticated recipient; managers cannot read another manager's notifications.

| Method | Path | Behavior |
|---|---|---|
| GET | `/notifications` | Lists the authenticated recipient's notifications, newest first, with pagination |
| GET | `/notifications/unread-count` | Returns the authenticated recipient's unread notification count |
| PATCH | `/notifications/:id/read` | Marks one owned notification as read |
| PATCH | `/notifications/read-all` | Marks all of the authenticated recipient's unread notifications as read |
| DELETE | `/notifications/:id` | Deletes one owned notification |

Notification lists accept `page` (default `1`) and `limit` (default `20`, maximum `100`). Records include recipient role, type, message, optional booking/application IDs, read state, and timestamps. Customers receive booking and event updates plus verified payment confirmation. Managers receive new booking requests, customer cancellations, event status changes, and verified payment confirmation. Admins receive manager applications, customer cancellations, and failed or expired checkout alerts. These are event-driven in-app notices; no scheduled reminder, email, or push delivery is configured. Notifications are idempotent per recipient and event, and persistence is best-effort so it does not fail a booking or payment operation.

## Manager applications

| Method | Path | Access | Behavior |
|---|---|---|---|
| GET | `/manager-applications/mine` | Customer or Catering Manager | Gets the authenticated user's application status |
| POST | `/manager-applications` | Customer | Submits business details for manager review |
| GET | `/manager-applications/admin?page=1&limit=20` | Admin | Lists pending applications; optional `search` matches applicant or business details |
| PATCH | `/manager-applications/admin/:userId` | Admin | Approves or rejects an application |

Submission body:

```json
{
  "businessName": "Maple Catering",
  "businessDescription": "Seasonal event catering.",
  "businessContactNumber": "+880 1712 345678",
  "businessAddress": "Dhaka, Bangladesh"
}
```

Decision body: `{ "decision": "approved" }` or `{ "decision": "rejected" }`. The API uses the authenticated customer ID on submission. Approval promotes that same Better Auth user and copies the reviewed business details into the existing manager profile fields; rejection leaves the user as a customer and allows a later resubmission. Admins and applicants receive in-app notifications on application submission and decision.

Before deploying the expanded notification schema, stop old API writers and run `npm run migrate:notification-recipients` once. The migration backfills existing customer notifications, removes the old booking/type unique index, and creates recipient/event and manager-application queue indexes.

## Common status codes

- `200` successful read/update/archive
- `201` created category/package/menu item/booking/checkout session
- `400` invalid input, date range, category assignment, or Stripe webhook signature/session data
- `401` missing or invalid Better Auth session or JWT
- `403` authenticated user lacks the required role or attempts a forbidden role change
- `404` resource missing
- `409` duplicate category, category in use, unavailable package, invalid booking transition, completed/cancelled booking not payable or already paid, active checkout session, concurrent role change, or archived package mutation
- `502` Stripe Checkout API failure
- `503` Better Auth session or JWKS verification is unavailable, or Stripe Checkout/webhook verification is not configured
