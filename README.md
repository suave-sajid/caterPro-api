# CaterPro API

CaterPro's Express modular monolith uses JavaScript ES modules, MongoDB, and Mongoose. Phase 2 provides category and catering-package APIs. All API routes are currently public; authentication and authorization are not implemented.

## Requirements

- Node.js 20.19 or newer
- MongoDB, including MongoDB Atlas

## Configure and run

1. Install packages:

   ```powershell
   npm install
   ```

2. Set `BETTER_AUTH_URL` to the origin serving the web app's `/api/auth` routes, and configure `CORS_ORIGIN` for the frontend origin. Keep your existing MongoDB URI.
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
