# Catering Management API

Most routes are prefixed with `/api/v1`; the Stripe Checkout endpoint is `/api/payments/checkout`. Responses use this envelope:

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
| GET | `/bookings/received` | Catering Manager | Lists bookings assigned to the current manager |
| PATCH | `/bookings/:id/confirm` | Owning Catering Manager | Confirms a pending booking |
| PATCH | `/bookings/:id/reject` | Owning Catering Manager | Rejects a pending booking |
| PATCH | `/bookings/:id/complete` | Owning Catering Manager | Marks a confirmed booking completed |
| GET | `/bookings/admin` | Admin | Lists all bookings |
| GET | `/bookings/admin/:id` | Admin | Gets booking details |

Booking creation accepts `packageId`, `eventDate` (ISO 8601 timestamp with timezone), `eventLocation`, `guestCount`, and optional `specialRequests`. Customer and manager IDs, booking and payment statuses, and `totalPrice` are never accepted from the request. The API derives the customer from the verified JWT, the manager and package price from the selected package, and computes `totalPrice` as `pricePerPerson × guestCount`. Only published packages in active categories can be booked, guest counts must meet the package minimum, and event dates must be in the future.

Booking statuses are `pending`, `confirmed`, `rejected`, `completed`, and `cancelled`. Managers can confirm or reject only pending bookings and complete only confirmed bookings. Customers can cancel pending or confirmed bookings only before the event date. A new booking's `paymentStatus` is `not_due`; it becomes `due` only after completion. No payment endpoint or processing is implemented.

Booking lists accept `page` (default `1`) and `limit` (default `20`, maximum `100`) and return `items` with pagination metadata. Managers can only access bookings assigned to their own user ID; customer detail and cancellation operations are scoped to the requesting customer.

The admin booking list additionally supports `managerId`, `eventDateFrom`, `eventDateTo`, `bookingStatus`, `paymentStatus`, and `customerName`. Date bounds are inclusive ISO 8601 timestamps with timezone; `customerName` searches customer accounts. Pagination remains capped at 100.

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

## Admin platform management

All routes in this section require an Admin JWT.

### User management

| Method | Path | Behavior |
|---|---|---|
| GET | `/users` | Lists customers and catering managers |
| GET | `/users/:id` | Gets a user record |
| PATCH | `/users/:id/authorize-manager` | Promotes a customer to `Catering Manager` |
| PATCH | `/users/:id/role` | Changes a customer or manager role |
| PATCH | `/users/:id/status` | Activates/deactivates a manager with `{ "active": false }` (or `true` to reactivate) |

`GET /users` supports `search` (name/email), `role` (`customer` or `catering-manager`), `status` (`active` or `inactive`), `page`, and `limit` (maximum 100). Role changes accept only `Customer` or `Catering Manager`; this API cannot grant or alter administrator roles. Manager deactivation sets Better Auth's `banned` state, and reactivation clears the ban fields.

### Dashboard and analytics

| Method | Path | Behavior |
|---|---|---|
| GET | `/admin/dashboard` | Returns total customers, managers, packages, bookings, completed events, verified revenue, and completed bookings awaiting payment |
| GET | `/admin/analytics` | Returns monthly bookings, monthly verified revenue, booking status distribution, and the ten most popular packages |

Dashboard and analytics results use MongoDB aggregation pipelines. Monthly bookings are grouped by booking creation month; verified revenue is grouped by event month and includes only completed bookings marked `paymentStatus: "paid"`. The revenue total uses the same completed/paid rule. No payment processing or mark-paid endpoint exists in this API, so revenue remains zero until a trusted payment integration records paid bookings.

### Transactions and payment monitoring

| Method | Path | Behavior |
|---|---|---|
| GET | `/admin/transactions` | Lists booking payment records; supports pagination, `search` (booking ID, customer name/email, package name), and `paymentStatus` (`not_due`, `due`, or `paid`) |
| GET | `/admin/transactions/summary` | Returns successful payment count, verified revenue, pending payment count, and `failedPayments: null` |
| GET | `/admin/transactions/:id` | Gets payment details for a booking |
| GET | `/admin/transactions/awaiting-payment` | Lists completed bookings with payment due |

These admin transaction records remain read-only views over booking totals and booking payment statuses; they do not yet read the Payment collection or represent gateway-confirmed transactions. The list/detail response therefore has a null `transactionId`, `paymentMethod`, and `paymentDate`; `bookingId` identifies the source record. `bookingAmount` is the booking's stored total, not a gateway-confirmed transaction amount. Successful payments and verified revenue include only completed bookings marked `paymentStatus: "paid"`; pending payments count completed bookings marked `due`. Failed payment attempts are not tracked by the booking summary, so it returns `failedPayments: null` rather than implying a zero count. Transaction lists support `page` and `limit` (maximum 100). Payment status filters are limited to persisted booking values `not_due`, `due`, and `paid`.

## Payments

`POST /api/payments/checkout` requires a Customer JWT. Its request body accepts only a `bookingId`:

```http
POST /api/payments/checkout
Authorization: Bearer <token>
Content-Type: application/json

{
  "bookingId": "64b64c0f9f1f1f1f1f1f2222"
}
```

The booking must belong to the authenticated customer and have `bookingStatus: "completed"`. The server reads its stored total, converts it to integer paisa, and creates a BDT Stripe Checkout Session. The response includes `data.checkoutUrl`. Configure `STRIPE_SECRET_KEY`, `STRIPE_CHECKOUT_SUCCESS_URL`, and `STRIPE_CHECKOUT_CANCEL_URL` in the backend environment. Checkout creates a pending Payment record; payment confirmation and booking status updates are not implemented until webhook processing is added.

## Customer dashboard and profile

All routes in this section require a Customer JWT. Customer IDs are taken from the verified token and cannot be supplied in request bodies.

| Method | Path | Behavior |
|---|---|---|
| GET | `/customers/dashboard` | Returns booking totals, paid amount, and the five most recent bookings |
| GET | `/customers/profile` | Gets the authenticated customer's profile |
| PATCH | `/customers/profile` | Updates the customer's name, phone number, and/or address |
| PATCH | `/customers/profile/image` | Updates or clears the customer's profile image |

The dashboard uses a MongoDB aggregation scoped to the current customer. `totalAmountPaid` includes only bookings with `paymentStatus: "paid"`. Profile changes cannot update email, role, account status, or other protected Better Auth fields. Profile images accept HTTP(S) URLs or PNG/JPEG/WebP base64 data URLs; `null` clears the image. Phone number and address are customer profile fields stored alongside the Better Auth user record.

## Customer notifications

All routes in this section require a Customer JWT and operate only on that customer's notifications.

| Method | Path | Behavior |
|---|---|---|
| GET | `/notifications` | Lists notifications, newest first, with pagination |
| PATCH | `/notifications/:id/read` | Marks one owned notification as read |
| PATCH | `/notifications/read-all` | Marks all of the customer's unread notifications as read |

Notification lists accept `page` (default `1`) and `limit` (default `20`, maximum `100`). A notification contains its booking ID, type, message, read state, and timestamps. Notifications are generated for booking confirmation, rejection, and completion (used as the available event-progress update). The notification service also exposes a guarded internal payment-success hook, which only accepts a completed booking whose payment status is already `paid`. Checkout creates Stripe sessions, but there is not yet a payment-success event source in this API, so checkout does not mark bookings paid or invoke this hook.

## Common status codes

- `200` successful read/update/archive
- `201` created category/package/menu item/booking
- `400` invalid input, date range, or category assignment
- `401` missing or invalid Better Auth session or JWT
- `403` authenticated user lacks the required role or attempts a forbidden role change
- `404` resource missing
- `409` duplicate category, category in use, unavailable package, invalid booking transition, concurrent role change, or archived package mutation
- `502` Stripe Checkout API failure
- `503` Better Auth session or JWKS verification is unavailable, or Stripe Checkout is not configured
