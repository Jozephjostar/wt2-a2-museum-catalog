import * as articClient from '../services/artic.client.js';
import { DomainValidationError } from '../services/exhibitions.service.js';

export async function lookupArtic(req, res) {
  const { q, id, limit } = req.query;

  if (id !== undefined && String(id).trim() !== '') {
    const result = await articClient.fetchArtworkById(id);
    return res.status(200).json(result);
  }

  if (q !== undefined && String(q).trim() !== '') {
    const result = await articClient.searchArtworks(q, limit || 5);
    return res.status(200).json(result);
  }

  throw new DomainValidationError(
    'Provide either "q" (search query) or "id" (Art Institute artwork ID).',
    [{ field: 'q', message: 'Provide either "q" or "id" query parameter.' }]
  );
}
