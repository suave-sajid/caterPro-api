export function success(message, data = null) {
  return {
    success: true,
    message,
    data,
    error: null,
  };
}

export function failure(message, error) {
  return {
    success: false,
    message,
    data: null,
    error,
  };
}
