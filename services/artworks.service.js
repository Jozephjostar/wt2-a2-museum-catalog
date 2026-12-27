import * as artworksRepository from '../models/artworks.repository.js';
import * as exhibitionsRepository from '../models/exhibitions.repository.js';
import * as articClient from './artic.client.js';
import {
  DomainNotFoundError,
  DomainValidationError
} from './exhibitions.service.js';

export const ARTWORK_MEDIUMS = [
  'painting',
  'sculpture',
  'photography',
  'digital',
  'print',
  'ceramic',
  'textile',
  'mixed'
];

export const PLACEMENT_SCHEMA = {
  artworkId: { type: 'string', required: true, min: 1, max: 64 },
  position: { type: 'integer', required: true, min: 1, max: 500 },
  galleryRoom: { type: 'string', required: false, min: 0, max: 60 },
  curatorialNote: { type: 'string', required: false, min: 0, max: 300 }
};

export const ARTWORK_CREATE_SCHEMA = {
  inventoryCode: { type: 'string', required: true, min: 3, max: 30 },
  title: { type: 'string', required: true, min: 2, max: 160 },
  artistId: { type: 'string', required: true, min: 1, max: 64 },
  year: { type: 'integer', required: true, min: -5000, max: 2100 },
  medium: { type: 'enum', required: true, values: ARTWORK_MEDIUMS },
  dimensions: { type: 'string', required: false, min: 0, max: 120 },
  externalApiId: { type: 'integer', required: false, min: 1, max: 99999999 }
};

function parseOptionalBoolean(raw, fieldName) {
  if (raw === undefined || raw === '') return null;
  if (raw === 'true' || raw === true) return true;
  if (raw === 'false' || raw === false) return false;
  throw new DomainValidationError(`${fieldName} must be "true" or "false".`);
}

export async function listArtworks(query = {}) {
  const { q = '', medium = '', onDisplay } = query;

  if (medium && !ARTWORK_MEDIUMS.includes(medium)) {
    throw new DomainValidationError(
      `Invalid medium "${medium}". Allowed values: ${ARTWORK_MEDIUMS.join(', ')}.`
    );
  }

  const parsedOnDisplay = parseOptionalBoolean(onDisplay, 'onDisplay');
  return artworksRepository.findAll({ q, medium, onDisplay: parsedOnDisplay });
}

export async function getArtworkById(id) {
  const artwork = await artworksRepository.findById(id);
  if (!artwork) {
    throw new DomainNotFoundError(`Artwork with id "${id}" was not found.`);
  }
  return artwork;
}

export async function listExhibitionArtworks(exhibitionId, query = {}) {
  const exhibition = await exhibitionsRepository.findById(exhibitionId);
  if (!exhibition) {
    throw new DomainNotFoundError(`Exhibition with id "${exhibitionId}" was not found.`);
  }

  const { medium = '', onDisplay } = query;
  if (medium && !ARTWORK_MEDIUMS.includes(medium)) {
    throw new DomainValidationError(
      `Invalid medium "${medium}". Allowed values: ${ARTWORK_MEDIUMS.join(', ')}.`
    );
  }
  const parsedOnDisplay = parseOptionalBoolean(onDisplay, 'onDisplay');

  return artworksRepository.findByExhibitionId(exhibitionId, {
    medium,
    onDisplay: parsedOnDisplay
  });
}

export async function placeArtworkInExhibition(exhibitionId, data) {
  return artworksRepository.placeArtworkInExhibitionTx({
    exhibitionId,
    artworkId: data.artworkId,
    position: data.position,
    galleryRoom: data.galleryRoom || 'Main Hall',
    curatorialNote: data.curatorialNote || ''
  });
}

/**
 * Supports R8.4 enrichment on create: if externalApiId is provided, fetches
 * missing imageUrl / dimensions from Art Institute of Chicago API.
 */
export async function createArtwork(data) {
  let imageUrl = '';
  let dimensions = data.dimensions || '';

  if (data.externalApiId) {
    const enriched = await articClient.fetchArtworkById(data.externalApiId);
    if (enriched.artwork) {
      imageUrl = enriched.artwork.imageUrl || '';
      if (!dimensions && enriched.artwork.medium) {
        dimensions = enriched.artwork.medium;
      }
    }
  }

  return artworksRepository.create({
    ...data,
    dimensions,
    onDisplay: false,
    imageUrl
  });
}
