import * as repository from '../models/exhibitions.repository.js';
import * as articClient from './artic.client.js';

export const EXHIBITION_CATEGORIES = ['painting', 'sculpture', 'photography', 'digital', 'mixed'];
export const EXHIBITION_STATUSES = ['upcoming', 'open', 'closed'];
export const ALLOWED_SORT_FIELDS = ['title', 'maxCapacity', 'hallAreaSqm', 'openingDate'];

export const EXHIBITION_SCHEMA = {
  catalogCode: { type: 'string', required: true, min: 3, max: 20 },
  title: { type: 'string', required: true, min: 2, max: 120 },
  curator: { type: 'string', required: true, min: 2, max: 80 },
  category: { type: 'enum', required: true, values: EXHIBITION_CATEGORIES },
  status: { type: 'enum', required: true, values: EXHIBITION_STATUSES },
  hallAreaSqm: { type: 'number', required: true, min: 20, max: 5000 },
  maxCapacity: { type: 'integer', required: true, min: 5, max: 1000 },
  openingDate: { type: 'date', required: true },
  closingDate: { type: 'date', required: true },
  description: { type: 'string', required: false, min: 0, max: 500 }
};

export class DomainValidationError extends Error {
  constructor(message, fieldErrors = []) {
    super(message);
    this.name = 'DomainValidationError';
    this.fieldErrors = fieldErrors;
  }
}

export class DomainConflictError extends Error {
  constructor(message, fieldErrors = []) {
    super(message);
    this.name = 'DomainConflictError';
    this.fieldErrors = fieldErrors;
  }
}

export class DomainNotFoundError extends Error {
  constructor(message) {
    super(message);
    this.name = 'DomainNotFoundError';
  }
}

export class ExternalServiceError extends Error {
  constructor(message, status = 502) {
    super(message);
    this.name = 'ExternalServiceError';
    this.status = status;
  }
}

function validateExhibitionBusinessRules(data) {
  if (data.closingDate < data.openingDate) {
    const msg = 'Closing date must be on or after the opening date.';
    throw new DomainValidationError(msg, [{ field: 'closingDate', message: msg }]);
  }
}

export async function listExhibitions(query = {}, options = {}) {
  const { q = '', category = '', sort = '', order = 'asc', page, limit } = query;
  const { defaultLimit = 20 } = options;

  if (category && !EXHIBITION_CATEGORIES.includes(category)) {
    throw new DomainValidationError(
      `Invalid category "${category}". Allowed values: ${EXHIBITION_CATEGORIES.join(', ')}.`
    );
  }

  if (sort && !ALLOWED_SORT_FIELDS.includes(sort)) {
    throw new DomainValidationError(
      `Invalid sort field "${sort}". Allowed fields: ${ALLOWED_SORT_FIELDS.join(', ')}.`
    );
  }

  const normalizedOrder = order || 'asc';
  if (normalizedOrder !== 'asc' && normalizedOrder !== 'desc') {
    throw new DomainValidationError('Invalid sort order. Allowed values: asc, desc.');
  }

  let parsedPage = 1;
  if (page !== undefined && page !== '') {
    const n = Number(page);
    if (!Number.isInteger(n) || n < 1) {
      throw new DomainValidationError('Page must be a positive integer.');
    }
    parsedPage = n;
  }

  let parsedLimit = defaultLimit;
  if (limit !== undefined && limit !== '') {
    const n = Number(limit);
    if (!Number.isInteger(n) || n < 1 || n > 50) {
      throw new DomainValidationError('Limit must be an integer between 1 and 50.');
    }
    parsedLimit = n;
  }

  const { items, total } = await repository.findAll({
    q,
    category,
    sort,
    order: normalizedOrder,
    page: parsedPage,
    limit: parsedLimit
  });

  const effectiveLimit = parsedLimit ?? (total || 1);
  const totalPages = Math.max(1, Math.ceil(total / effectiveLimit));

  return {
    items,
    total,
    page: parsedPage,
    limit: effectiveLimit,
    totalPages
  };
}

export async function getExhibitionById(id, { includeExternal = false, ignoreExternalErrors = false } = {}) {
  const exhibition = await repository.findById(id);
  if (!exhibition) {
    return null;
  }

  if (includeExternal) {
    const linkedArtwork = (exhibition.artworks || []).find((art) => art.externalApiId);
    const cleanedTitle = exhibition.title.split(':')[0].replace(/[^a-zA-Z0-9\s-]/g, '').trim();
    if (linkedArtwork || (!ignoreExternalErrors && cleanedTitle.length >= 2)) {
      try {
        const externalData = linkedArtwork
          ? await articClient.fetchArtworkById(linkedArtwork.externalApiId)
          : await articClient.searchArtworks(cleanedTitle, 2);
        exhibition.externalEnrichment = externalData;
      } catch (err) {
        if (ignoreExternalErrors) {
          exhibition.externalEnrichment = null;
        } else {
          throw err;
        }
      }
    }
  }

  return exhibition;
}

export async function createExhibition(data) {
  validateExhibitionBusinessRules(data);
  return repository.create(data);
}

export async function updateExhibition(id, data) {
  validateExhibitionBusinessRules(data);
  const updated = await repository.update(id, data);
  if (!updated) {
    throw new DomainNotFoundError(`Exhibition with id "${id}" not found.`);
  }
  return updated;
}

export async function deleteExhibition(id) {
  const deleted = await repository.remove(id);
  if (!deleted) {
    throw new DomainNotFoundError(`Exhibition with id "${id}" not found.`);
  }
  return true;
}
