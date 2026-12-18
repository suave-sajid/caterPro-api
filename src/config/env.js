import dotenv from 'dotenv';

dotenv.config();

function parsePort(value) {
  const port = Number(value || 3000);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.');
  }

  return port;
}

const mongoUri = process.env.MONGODB_URI;

if (!mongoUri) {
  throw new Error('MONGODB_URI is required.');
}

const corsOrigins = (process.env.CORS_ORIGIN || '*')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

const config = {
  port: parsePort(process.env.PORT),
  mongoUri,
  corsOrigins: corsOrigins.includes('*') ? '*' : corsOrigins,
};

export default config;
