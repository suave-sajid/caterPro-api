import mongoose from 'mongoose';
import { failure, success } from '../../utils/apiResponse.js';

export function getHealth(req, res) {
  const databaseConnected = mongoose.connection.readyState === 1;

  if (!databaseConnected) {
    return res.status(503).json(
      failure('Service unavailable.', {
        code: 'DATABASE_UNAVAILABLE',
      }),
    );
  }

  return res.status(200).json(
    success('Service is healthy.', {
      status: 'ok',
      database: 'connected',
    }),
  );
}
