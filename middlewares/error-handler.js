import {
  EXHIBITION_CATEGORIES,
  EXHIBITION_STATUSES
} from '../services/exhibitions.service.js';

function resolveStatus(err) {
  if (err.status && [400, 404, 409].includes(err.status)) {
    return err.status;
  }
  if (err.name === 'DomainValidationError' || err.name === 'ValidationError') return 400;
  if (err.name === 'DomainNotFoundError' || err.name === 'NotFound') return 404;
  if (err.name === 'DomainConflictError') return 409;
  return 500;
}

export function errorHandler(err, req, res, _next) {
  const status = resolveStatus(err);

  if (status === 500) {
    console.error(err.stack || err);
  }

  const isApi = req.originalUrl.startsWith('/api/');
  const details = Array.isArray(err.fieldErrors) ? err.fieldErrors : [];

  if (isApi) {
    const errorLabel =
      status === 404 ? 'NotFound' : status === 409 ? 'Conflict' : status === 400 ? 'BadRequest' : 'InternalServerError';
    return res.status(status).json({
      error: errorLabel,
      message: status === 500 ? 'An unexpected server error occurred.' : err.message,
      ...(details.length > 0 ? { details } : {})
    });
  }

  // Re-render the exhibition form with entered values and errors on POST validation/conflict errors
  if ((status === 400 || status === 409) && req.method === 'POST' && req.baseUrl === '/exhibitions') {
    const isEdit = Boolean(req.params && req.params.id);
    const errorMessages = details.length > 0 ? details.map((d) => d.message) : [err.message];
    return res.status(status).render('exhibitions/form', {
      title: isEdit ? 'Edit Exhibition' : 'New Exhibition',
      isEdit,
      actionUrl: isEdit ? `/exhibitions/${req.params.id}` : '/exhibitions',
      values: { ...(req.item || {}), ...(req.body || {}) },
      errors: errorMessages,
      categories: EXHIBITION_CATEGORIES,
      statuses: EXHIBITION_STATUSES
    });
  }

  return res.status(status).render('error', {
    title: `${status} — ${status === 404 ? 'Not Found' : status === 409 ? 'Conflict' : status === 400 ? 'Bad Request' : 'Server Error'}`,
    status,
    message: status === 500 ? 'An unexpected server error occurred. Please try again later.' : err.message,
    details: details.map((d) => d.message)
  });
}
