import { randomUUID } from 'node:crypto';
import * as repository from '../models/exhibitions.repository.js';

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

function validateExhibitionBusinessRules(data, allItems, excludeId = null) {
  const duplicate = allItems.find(
    (item) =>
      item.id !== excludeId &&
      item.catalogCode.toLowerCase() === data.catalogCode.trim().toLowerCase()
  );

  if (duplicate) {
    const msg = `Catalog code "${data.catalogCode}" is already assigned to "${duplicate.title}".`;
    throw new DomainConflictError(msg, [{ field: 'catalogCode', message: msg }]);
  }

  if (data.closingDate < data.openingDate) {
    const msg = 'Closing date must be on or after the opening date.';
    throw new DomainValidationError(msg, [{ field: 'closingDate', message: msg }]);
  }
}

export async function listExhibitions(query = {}, options = {}) {
  const { q = '', category = '', sort = '', order = 'asc', page, limit } = query;
  const { defaultLimit = null } = options;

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

  let parsedPage = null;
  let parsedLimit = null;

  if (page !== undefined && page !== '') {
    const n = Number(page);
    if (!Number.isInteger(n) || n < 1) {
      throw new DomainValidationError('Page must be a positive integer.');
    }
    parsedPage = n;
  }

  if (limit !== undefined && limit !== '') {
    const n = Number(limit);
    if (!Number.isInteger(n) || n < 1 || n > 50) {
      throw new DomainValidationError('Limit must be an integer between 1 and 50.');
    }
    parsedLimit = n;
  }

  let items = await repository.findAll();

  const searchTerm = String(q).trim().toLowerCase();
  if (searchTerm) {
    items = items.filter((item) => {
      const haystack = [item.title, item.curator, item.catalogCode, item.description]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(searchTerm);
    });
  }

  if (category) {
    items = items.filter((item) => item.category === category);
  }

  if (sort) {
    const direction = normalizedOrder === 'desc' ? -1 : 1;
    items = [...items].sort((a, b) => {
      if (sort === 'maxCapacity' || sort === 'hallAreaSqm') {
        return (Number(a[sort]) - Number(b[sort])) * direction;
      }
      return String(a[sort]).localeCompare(String(b[sort])) * direction;
    });
  }

  const total = items.length;
  const effectiveLimit = parsedLimit ?? defaultLimit;

  if (effectiveLimit !== null) {
    const currentPage = parsedPage ?? 1;
    const totalPages = Math.max(1, Math.ceil(total / effectiveLimit));
    const safePage = Math.min(currentPage, totalPages);
    const start = (safePage - 1) * effectiveLimit;
    const paginatedItems = items.slice(start, start + effectiveLimit);
    return {
      items: paginatedItems,
      total,
      page: safePage,
      limit: effectiveLimit,
      totalPages
    };
  }

  return {
    items,
    total,
    page: 1,
    limit: total || 1,
    totalPages: 1
  };
}

export async function getExhibitionById(id) {
  return repository.findById(id);
}

export async function createExhibition(data) {
  const allItems = await repository.findAll();
  validateExhibitionBusinessRules(data, allItems, null);

  const now = new Date().toISOString();
  const record = {
    id: randomUUID(),
    catalogCode: data.catalogCode,
    title: data.title,
    curator: data.curator,
    category: data.category,
    status: data.status,
    hallAreaSqm: data.hallAreaSqm,
    maxCapacity: data.maxCapacity,
    openingDate: data.openingDate,
    closingDate: data.closingDate,
    description: data.description || '',
    createdAt: now,
    updatedAt: now
  };

  return repository.create(record);
}

export async function updateExhibition(id, data) {
  const allItems = await repository.findAll();
  const existing = allItems.find((item) => item.id === id);
  if (!existing) {
    throw new DomainNotFoundError(`Exhibition with id "${id}" not found.`);
  }

  validateExhibitionBusinessRules(data, allItems, id);

  const updatedRecord = {
    ...existing,
    catalogCode: data.catalogCode,
    title: data.title,
    curator: data.curator,
    category: data.category,
    status: data.status,
    hallAreaSqm: data.hallAreaSqm,
    maxCapacity: data.maxCapacity,
    openingDate: data.openingDate,
    closingDate: data.closingDate,
    description: data.description || '',
    updatedAt: new Date().toISOString()
  };

  return repository.update(id, updatedRecord);
}

export async function deleteExhibition(id) {
  const deleted = await repository.remove(id);
  if (!deleted) {
    throw new DomainNotFoundError(`Exhibition with id "${id}" not found.`);
  }
  return true;
}
