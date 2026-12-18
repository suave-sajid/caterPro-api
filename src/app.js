import cors from 'cors';
import express from 'express';
import config from './config/env.js';
import errorHandler from './middleware/errorHandler.js';
import notFound from './middleware/notFound.js';
import healthRoutes from './modules/health/health.routes.js';

const app = express();

app.use(cors({ origin: config.corsOrigins }));
app.use(express.json());

app.use('/api/v1/health', healthRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
