import { failure } from '../utils/apiResponse.js';

export default function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  const candidateStatusCode = error.statusCode || error.status;
  const statusCode = Number.isInteger(candidateStatusCode)
    && candidateStatusCode >= 400
    && candidateStatusCode <= 599
    ? candidateStatusCode
    : 500;
  const isOperational = error.isOperational === true;

  if (statusCode >= 500) {
    console.error(error);
  }

  return res.status(statusCode).json(
    failure(
      isOperational
        ? error.message
        : statusCode < 500
          ? 'Invalid request.'
          : 'Internal server error.',
      {
        code: isOperational
          ? error.code
          : statusCode < 500
            ? 'BAD_REQUEST'
            : 'INTERNAL_SERVER_ERROR',
      },
    ),
  );
}
