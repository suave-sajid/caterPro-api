import app from './app.js';
import config from './config/env.js';
import connectDatabase from './config/database.js';

async function startServer() {
  await connectDatabase();

  app.listen(config.port, () => {
    console.log(`CaterPro API listening on port ${config.port}.`);
  });
}

startServer().catch((error) => {
  console.error('Failed to start CaterPro API:', error.message);
  process.exitCode = 1;
});
