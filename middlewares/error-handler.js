import {
  EXHIBITION_CATEGORIES,
  EXHIBITION_STATUSES
} from '../services/exhibitions.service.js';

const PG_UNIQUE_MESSAGES = {
  idx_exhibitions_catalog_code_lower: 'An exhibition with this catalog code already exists.',
  exhibitions_catalog_code_key: 'An exhibition with this catalog code already exists.',
  uq_exhibition_artwork: 'This artwork is already assigned to the exhibition.',
  uq_exhibition_position: 'This wall position is already occupied in the exhibition.',
  artworks_inventory_code_key: 'An artwork with this inventory code already exists.',
  artworks_external_api_id_key: 'An artwork with this external API ID already exists.',
  artists_full_name_key: 'An artist with this name already exists.'
};

function mapDatabaseError(err, req) {
  if (!err || typeof err.code !== 'string') {
    return null;
  }

  // Log raw PostgreSQL details on the server only (never expose raw DB messages to clients)
  console.error('[DB Error]', {
    code: err.code,
    constraint: err.constraint || null,
    table: err.table || null,
    message: err.message,
    detail: err.detail || null
  });

  if (err.code === '23505') {
    const message =
      PG_UNIQUE_MESSAGES[err.constraint] || 'A record with this unique value already exists.';
    return { status: 409, message };
  }

  if (err.code === '23503' || err.code === '23001') {
    const isDeleteAttempt =
      err.code === '23001' || req.method === 'DELETE' || req.originalUrl.includes('/delete');
    if (isDeleteAttempt) {
      return {
        status: 409,
        message: 'Cannot delete this record because related records still reference it.'
      };
    }
    return {
      status: 400,
      message: 'Referenced record does not exist.'
    };
  }

  if (err.code === '23514') {
    return {
      status: 400,
      message: 'Submitted values violate a data integrity rule.'
    };
  }

  if (err.code === '22P02') {
    return {
      status: 400,
      message: 'Invalid identifier or input syntax.'
    };
  }

  return null;
}

function resolveStatus(err) {
  if (err.status && [400, 404, 409, 502, 504].includes(err.status)) {
    return err.status;
  }
  if (err.name === 'DomainValidationError' || err.name === 'ValidationError') return 400;
  if (err.name === 'DomainNotFoundError' || err.name === 'NotFound') return 404;
  if (err.name === 'DomainConflictError') return 409;
  if (err.name === 'ExternalServiceError') return err.status || 502;
  if (err.type === 'entity.parse.failed') return 400;
  return 500;
}

function labelForStatus(status) {
  switch (status) {
    case 400:
      return 'BadRequest';
    case 404:
      return 'NotFound';
    case 409:
      return 'Conflict';
    case 502:
      return 'BadGateway';
    case 504:
      return 'GatewayTimeout';
    default:
      return 'InternalServerError';
  }
}

export function errorHandler(err, req, res, _next) {
  const mappedDb = mapDatabaseError(err, req);
  const status = mappedDb ? mappedDb.status : resolveStatus(err);
  const safeMessage = mappedDb
    ? mappedDb.message
    : status === 500
      ? 'An unexpected server error occurred.'
      : err.type === 'entity.parse.failed'
        ? 'Malformed JSON request body.'
        : err.message;

  if (status === 500) {
    console.error(err.stack || err);
  }

  const isApi = req.originalUrl.startsWith('/api/');
  const details = Array.isArray(err.fieldErrors) ? err.fieldErrors : [];

  if (isApi) {
    return res.status(status).json({
      error: labelForStatus(status),
      message: safeMessage,
      ...(details.length > 0 ? { details } : {})
    });
  }

  // Re-render the exhibition form with entered values and errors on POST validation/conflict errors
  if ((status === 400 || status === 409) && req.method === 'POST' && req.baseUrl === '/exhibitions') {
    const isEdit = Boolean(req.params && req.params.id);
    const errorMessages = details.length > 0 ? details.map((d) => d.message) : [safeMessage];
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
    title: `${status} — ${labelForStatus(status)}`,
    status,
    message: status === 500
      ? 'An unexpected server error occurred. Please try again later.'
      : safeMessage,
    details: details.map((d) => d.message)
  });
}
