# Catering Management API

All routes are prefixed with `/api/v1`. Responses use this envelope:

```json
{
  "success": true,
  "message": "Category created.",
  "data": {},
  "error": null
}
```

Errors use `success: false`, `data: null`, and an `error` object containing a stable `code`. Validation failures may include path/message details.

Protected routes accept `Authorization: Bearer <frontend-issued-jwt>`. Tokens must have a valid signature and configured `iss`/`aud` claims, a string `sub`, and a role claim. Defaults are `role=admin` for category writes and `role=catering_manager` for package management. Role claim name and required role values are configurable through environment variables.

## Categories

| Method | Path | Access | Behavior |
|---|---|---|---|
| GET | `/categories` | Public | Lists active categories |
| GET | `/categories/:id` | Public | Gets an active category |
| POST | `/categories` | Admin | Creates a category |
| PATCH | `/categories/:id` | Admin | Updates its name/description |
| PATCH | `/categories/:id/status` | Admin | Activates/deactivates with `{ "isActive": false }` |
| DELETE | `/categories/:id` | Admin | Deletes only when no packages reference it |

Category names are case-insensitively unique. Inactive categories are hidden from public reads and cannot be assigned to new or updated packages.

Create:

```http
POST /api/v1/categories
Authorization: Bearer <admin-jwt>
Content-Type: application/json

{
  "name": "Buffet",
  "description": "Buffet catering options"
}
```

## Packages

| Method | Path | Access | Behavior |
|---|---|---|---|
| GET | `/packages` | Public | Lists published packages in active categories |
| GET | `/packages/:id` | Public; owner may view own non-public package | Gets package details |
| POST | `/packages` | Catering Manager | Creates a draft or published package |
| GET | `/packages/mine` | Catering Manager | Lists packages owned by the authenticated manager |
| PATCH | `/packages/:id` | Owner Catering Manager | Updates allowed package fields |
| DELETE | `/packages/:id` | Owner Catering Manager | Archives; never hard-deletes packages |
| POST | `/packages/:id/menu-items` | Owner Catering Manager | Adds an embedded menu item |
| PATCH | `/packages/:id/menu-items/:menuItemId` | Owner Catering Manager | Updates an embedded menu item |
| DELETE | `/packages/:id/menu-items/:menuItemId` | Owner Catering Manager | Removes an embedded menu item |

Package fields:

- `name`, `description`, `categoryId`
- `pricePerPerson` (positive number), `minimumGuestCount` (positive integer)
- `images` (up to 20 URLs)
- `menuItems` (up to 100 embedded items; each has `name`, `description`, `foodCategory`, optional `image`)
- `status`: `draft`, `published`, or `archived`

The API derives `managerId` from the verified JWT `sub`; it rejects client-supplied ownership fields. A package can be published only when its category is active. Archived packages remain stored for historical references.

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
        "managerId": "trusted-jwt-subject",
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

Create a package (the manager ID is deliberately omitted):

```http
POST /api/v1/packages
Authorization: Bearer <manager-jwt>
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

## Common status codes

- `200` successful read/update/archive
- `201` created category/package/menu item
- `400` invalid input or category assignment
- `401` missing, invalid, or expired JWT
- `403` authenticated user lacks the required role
- `404` resource missing or not owned by the requester
- `409` duplicate category, category in use, or archived package mutation
- `503` remote JWKS verification temporarily unavailable
