# CaterPro API

CaterPro's Express modular monolith uses JavaScript ES modules, MongoDB, and Mongoose. Phase 2 provides category and catering-package APIs. Authentication is performed by verifying frontend-issued bearer JWTs; the API does not issue tokens or integrate Better Auth.

## Requirements

- Node.js 20.19 or newer
- MongoDB, including MongoDB Atlas
- A JWT issuer that publishes a JWKS endpoint or provides the API with a verification key

## Configure and run

1. Install packages:

   ```powershell
   npm install
   ```

2. If `.env` does not exist, copy `.env.example` to `.env`. Otherwise, add the missing settings to your existing `.env` without overwriting its MongoDB Atlas URI. Set `JWT_ISSUER`, `JWT_AUDIENCE`, and the JWT verification source to match the frontend's token issuer. Configure `CORS_ORIGIN` for the frontend origin.
3. Ensure the JWT contains a string `sub` claim and a role claim. By default the role claim is `role`, with values `admin`, `catering_manager`, or another customer role. Set `JWT_ROLE_CLAIM`, `JWT_ADMIN_ROLE`, and `JWT_MANAGER_ROLE` if the token uses different names.
4. Start the server:

   ```powershell
   npm run dev
   ```

   `npm start` runs without the file watcher. The API connects to MongoDB before listening.

### JWT verification configuration

Set `JWT_ALGORITHM` to `RS256`, `ES256`, or `HS256`; configure exactly one verification source:

- `JWT_JWKS_URL` for an issuer's JWKS endpoint (recommended for separate frontend/backend deployments).
- `JWT_PUBLIC_KEY` for a PEM public key with RS256 or ES256.
- `JWT_SHARED_SECRET` for HS256; it must be at least 32 characters and must remain server-side. Never embed an HS256 signing secret in browser code.

`JWT_ISSUER` and `JWT_AUDIENCE` are required and checked on every token. The frontend must send `Authorization: Bearer <token>`. Public category/package reads do not require a token. Protected browser requests use the configured CORS origins; do not use `*` if the frontend needs a restricted origin policy.

Set the user's role through the trusted identity provider or trusted administrative provisioning. Never accept role or manager ownership from a request body.

## API reference

See [API documentation](docs/api.md) for endpoints, authorization rules, query options, and example requests/responses.

## Tests

Run the automated suite:

```powershell
npm test
```

The test suite uses Node's built-in test runner and does not connect to MongoDB.
