import * as apiCacheRepository from '../models/api-cache.repository.js';
import {
  DomainNotFoundError,
  DomainValidationError,
  ExternalServiceError
} from './exhibitions.service.js';

const DEFAULT_BASE_URL = 'https://api.artic.edu/api/v1';
const DEFAULT_IIIF_URL = 'https://www.artic.edu/iiif/2';
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes (R8.6)
const REQUESTED_FIELDS =
  'id,title,artist_title,date_display,date_start,medium_display,place_of_origin,image_id';

// L1 in-memory cache (Map with timestamp — R8.6) backed by L2 PostgreSQL api_cache table (Bonus)
const memoryCache = new Map();

function getConfig() {
  const baseUrl = (process.env.EXTERNAL_API_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
  const timeoutMs = Number(process.env.EXTERNAL_API_TIMEOUT_MS) || 5000;
  const apiKey = process.env.EXTERNAL_API_KEY || '';
  return { baseUrl, timeoutMs, apiKey };
}

function computeEraLabel(year) {
  if (typeof year !== 'number' || !Number.isFinite(year)) {
    return 'Unknown era';
  }
  const isBce = year < 0;
  const absYear = Math.abs(year);
  const century = Math.floor((absYear - 1) / 100) + 1;
  const mod100 = century % 100;
  let suffix = 'th';
  if (mod100 < 11 || mod100 > 13) {
    if (century % 10 === 1) suffix = 'st';
    else if (century % 10 === 2) suffix = 'nd';
    else if (century % 10 === 3) suffix = 'rd';
  }
  return `${century}${suffix} century ${isBce ? 'BCE' : 'CE'}`;
}

function cleanArtworkRecord(raw, iiifUrl = DEFAULT_IIIF_URL) {
  const currentYear = new Date().getUTCFullYear();
  const year = typeof raw.date_start === 'number' && Number.isFinite(raw.date_start)
    ? raw.date_start
    : null;
  const ageYears = year !== null ? Math.max(0, currentYear - year) : null;
  const imageUrl = raw.image_id
    ? `${iiifUrl.replace(/\/+$/, '')}/${raw.image_id}/full/843,/0/default.jpg`
    : null;

  // Exactly 10 clean fields (<= 10 per R8.3), including 3 server-computed fields:
  // imageUrl, ageYears, and eraLabel.
  return {
    externalId: raw.id,
    title: raw.title || 'Untitled',
    artist: raw.artist_title || 'Unknown Artist',
    year,
    dateDisplay: raw.date_display || 'Date unknown',
    medium: raw.medium_display || 'Unspecified medium',
    origin: raw.place_of_origin || 'Unknown origin',
    imageUrl,
    ageYears,
    eraLabel: computeEraLabel(year)
  };
}

async function readCache(cacheKey) {
  const now = Date.now();
  const memEntry = memoryCache.get(cacheKey);
  if (memEntry) {
    if (now - memEntry.cachedAt < CACHE_TTL_MS) {
      return {
        data: memEntry.data,
        cacheStatus: 'HIT_MEMORY',
        fetchedAt: new Date(memEntry.cachedAt).toISOString()
      };
    }
    memoryCache.delete(cacheKey);
  }

  try {
    const dbEntry = await apiCacheRepository.getCachedResponse(cacheKey, CACHE_TTL_MS);
    if (dbEntry) {
      memoryCache.set(cacheKey, {
        data: dbEntry.payload,
        cachedAt: new Date(dbEntry.fetchedAt).getTime()
      });
      return {
        data: dbEntry.payload,
        cacheStatus: 'HIT_DB',
        fetchedAt: dbEntry.fetchedAt
      };
    }
  } catch (err) {
    console.warn('[External Cache Read Warning]', err.message);
  }

  return null;
}

async function writeCache(cacheKey, payload) {
  const now = Date.now();
  memoryCache.set(cacheKey, { data: payload, cachedAt: now });

  try {
    await apiCacheRepository.setCachedResponse(cacheKey, payload);
  } catch (err) {
    console.warn('[External Cache Write Warning]', err.message);
  }
}

async function requestArticJson(url) {
  const { timeoutMs, apiKey } = getConfig();
  const headers = {
    Accept: 'application/json',
    'User-Agent': 'MuseumGalleryCatalog/2.0 (Educational WT2 Project)'
  };
  if (apiKey && apiKey !== 'not-required-for-artic-public-api') {
    headers['X-API-Key'] = apiKey;
  }

  let response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (err) {
    if (err && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
      console.error('[External API Timeout]', url, err.message);
      throw new ExternalServiceError(
        `Art Institute of Chicago API timed out after ${timeoutMs} ms.`,
        504
      );
    }
    console.error('[External API Network Error]', url, err?.message || err);
    throw new ExternalServiceError(
      'Failed to reach the Art Institute of Chicago API.',
      502
    );
  }

  if (response.status === 404) {
    throw new DomainNotFoundError('Requested artwork was not found in the Art Institute of Chicago API.');
  }

  if (!response.ok) {
    console.error('[External API HTTP Error]', response.status, url);
    throw new ExternalServiceError(
      `Art Institute of Chicago API returned upstream status ${response.status}.`,
      502
    );
  }

  try {
    return await response.json();
  } catch (err) {
    console.error('[External API Invalid JSON]', url, err.message);
    throw new ExternalServiceError(
      'Art Institute of Chicago API returned invalid JSON.',
      502
    );
  }
}

export async function fetchArtworkById(rawId) {
  const id = Number(rawId);
  if (!Number.isInteger(id) || id < 1) {
    throw new DomainValidationError('Parameter "id" must be a positive integer.', [
      { field: 'id', message: 'id must be a positive integer' }
    ]);
  }

  const { baseUrl } = getConfig();
  const cacheKey = `artic:id:${baseUrl}:${id}`;
  const cached = await readCache(cacheKey);
  if (cached) {
    return {
      source: 'Art Institute of Chicago API',
      cacheStatus: cached.cacheStatus,
      fetchedAt: cached.fetchedAt,
      artwork: cached.data
    };
  }

  const url = `${baseUrl}/artworks/${id}?fields=${encodeURIComponent(REQUESTED_FIELDS)}`;
  const body = await requestArticJson(url);

  if (!body || !body.data || !body.data.id) {
    throw new DomainNotFoundError(`Artwork #${id} was not found in the Art Institute of Chicago API.`);
  }

  const iiifUrl = body.config?.iiif_url || DEFAULT_IIIF_URL;
  const cleaned = cleanArtworkRecord(body.data, iiifUrl);
  await writeCache(cacheKey, cleaned);

  return {
    source: 'Art Institute of Chicago API',
    cacheStatus: 'MISS',
    fetchedAt: new Date().toISOString(),
    artwork: cleaned
  };
}

export async function searchArtworks(rawQuery, rawLimit = 5) {
  const q = String(rawQuery || '').trim();
  if (q.length < 2 || q.length > 100) {
    throw new DomainValidationError('Query parameter "q" must be between 2 and 100 characters.', [
      { field: 'q', message: 'q must be between 2 and 100 characters' }
    ]);
  }

  const limit = Number(rawLimit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 10) {
    throw new DomainValidationError('Query parameter "limit" must be an integer between 1 and 10.', [
      { field: 'limit', message: 'limit must be between 1 and 10' }
    ]);
  }

  const { baseUrl } = getConfig();
  const cacheKey = `artic:q:${baseUrl}:${q.toLowerCase()}:${limit}`;
  const cached = await readCache(cacheKey);
  if (cached) {
    return {
      source: 'Art Institute of Chicago API',
      cacheStatus: cached.cacheStatus,
      fetchedAt: cached.fetchedAt,
      query: q,
      count: cached.data.length,
      artworks: cached.data
    };
  }

  const url =
    `${baseUrl}/artworks/search?q=${encodeURIComponent(q)}` +
    `&limit=${limit}&fields=${encodeURIComponent(REQUESTED_FIELDS)}`;
  const body = await requestArticJson(url);

  if (!body || !Array.isArray(body.data)) {
    throw new ExternalServiceError(
      'Art Institute of Chicago API returned an unexpected payload shape.',
      502
    );
  }

  if (body.data.length === 0) {
    throw new DomainNotFoundError(`No artworks found in the Art Institute of Chicago API for "${q}".`);
  }

  const iiifUrl = body.config?.iiif_url || DEFAULT_IIIF_URL;
  const cleanedList = body.data.map((item) => cleanArtworkRecord(item, iiifUrl));
  await writeCache(cacheKey, cleanedList);

  return {
    source: 'Art Institute of Chicago API',
    cacheStatus: 'MISS',
    fetchedAt: new Date().toISOString(),
    query: q,
    count: cleanedList.length,
    artworks: cleanedList
  };
}

export function clearMemoryCache() {
  memoryCache.clear();
}
