import app from './app.js';
import config from './config/env.js';
import connectDatabase from './config/database.js';
import { initializeJwtVerification } from './middleware/auth.js';

async function startServer() {
  await connectDatabase();
  await initializeJwtVerification();

  await new Promise((resolve, reject) => {
    const server = app.listen(config.port, () => {
      console.log(`CaterPro API listening on port ${config.port}.`);
      resolve(server);
    });
    server.once('error', reject);
  });
}

startServer().catch((error) => {
  console.error('Failed to start CaterPro API:', error.message);
  process.exitCode = 1;
});
