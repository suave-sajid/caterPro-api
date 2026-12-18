# CaterPro API

Initial backend foundation for the CaterPro modular monolith.

## Requirements

- Node.js 20.19 or newer
- MongoDB, locally or through a MongoDB connection URI

## Run locally

1. Open a terminal in `caterpro-api`.
2. Install dependencies:

   ```powershell
   npm install
   ```

3. Copy `.env.example` to `.env` and set `MONGODB_URI` to your MongoDB connection string.
4. Start the server in development mode:

   ```powershell
   npm run dev
   ```

   Use `npm start` for a normal server start.

The API connects to MongoDB before it starts listening. The default port is `3000`. Set `CORS_ORIGIN` to `*` or a comma-separated list of allowed origins.

## Verify

Request the health endpoint:

```powershell
Invoke-RestMethod http://localhost:3000/api/v1/health
```

When MongoDB is connected, the endpoint responds with HTTP 200 and a JSON envelope containing `success`, `message`, `data`, and `error`. If the database becomes unavailable after startup, it responds with HTTP 503.

Unknown routes return a standardized HTTP 404 response.
