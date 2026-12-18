import { failure } from '../utils/apiResponse.js';

export default function errorHandler(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  if (error.code === 11000) {
    error.statusCode = 409;
    error.code = 'DUPLICATE_RESOURCE';
    error.message = 'A resource with those values already exists.';
    error.isOperational = true;
  }

  if (error.name === 'ValidationError') {
    error.statusCode = 400;
    error.code = 'VALIDATION_ERROR';
    error.message = 'The submitted data is invalid.';
    error.isOperational = true;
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
        ...(isOperational && error.details ? { details: error.details } : {}),
      },
    ),
  );
}
