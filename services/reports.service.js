import * as reportsRepository from '../models/reports.repository.js';
import { DomainValidationError } from './exhibitions.service.js';

function parseOptionalDate(value, fieldName) {
  if (value === undefined || value === null || String(value).trim() === '') {
    return null;
  }
  const str = String(value).trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    throw new DomainValidationError(`${fieldName} must be a valid date in YYYY-MM-DD format.`, [
      { field: fieldName, message: `${fieldName} must be YYYY-MM-DD` }
    ]);
  }
  const parsed = new Date(`${str}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== str) {
    throw new DomainValidationError(`${fieldName} is not a valid calendar date.`, [
      { field: fieldName, message: `${fieldName} is not a valid calendar date` }
    ]);
  }
  return str;
}

export async function getExhibitionsSummaryReport(query = {}) {
  const from = parseOptionalDate(query.from, 'from');
  const to = parseOptionalDate(query.to, 'to');

  if (from && to && to < from) {
    throw new DomainValidationError('"to" date must be on or after "from" date.', [
      { field: 'to', message: '"to" date must be on or after "from" date.' }
    ]);
  }

  const rows = await reportsRepository.getExhibitionsSummary({ from, to });

  return {
    filters: { from, to },
    rows
  };
}
