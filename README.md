# CaterPro API

CaterPro's Express modular monolith uses JavaScript ES modules, MongoDB, and Mongoose. It provides public and role-protected APIs; authentication and route access are described in the API documentation.

## Requirements

- Node.js 20.19 or newer
- MongoDB, including MongoDB Atlas

## Configure and run

1. Install packages:

   ```powershell
   npm install
   ```

2. Copy `.env.example` to `.env` in this directory. Set `BETTER_AUTH_URL` to the origin serving the web app's `/api/auth` routes, and configure `CORS_ORIGIN` for the frontend origin. Keep your existing MongoDB URI. For Stripe Checkout and webhook verification, configure `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_CHECKOUT_SUCCESS_URL`, and `STRIPE_CHECKOUT_CANCEL_URL`; the redirect URLs must point to the frontend's `/payment/success` and `/payment/cancel` pages. To enable CaterPro Assistant, set `GEMINI_API_KEY` on the API server; `GEMINI_MODEL` defaults to `gemini-2.5-flash`. The API loads this `.env` file relative to its own source, regardless of the process working directory. Never expose or commit secrets.
3. Start the server:

   ```powershell
   npm run dev
   ```

   `npm start` runs without the file watcher. The API connects to MongoDB before listening.

Public category and published-package reads remain unauthenticated. Category writes require an Admin session; package writes and `/api/v1/packages/mine` require a Catering Manager session and are scoped to that manager's user ID. Authentication is verified against the configured Better Auth server on each protected request. Keep `CORS_ORIGIN` restricted to trusted frontend origins when browser requests include session cookies.

## API reference

See [API documentation](docs/api.md) for endpoints, access behavior, query options, and example requests/responses.

## Tests

Run the automated suite:

```powershell
npm test
```

The test suite uses Node's built-in test runner and does not connect to MongoDB.
