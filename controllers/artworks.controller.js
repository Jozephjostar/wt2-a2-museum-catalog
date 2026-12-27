import * as artworksService from '../services/artworks.service.js';
import * as artistsRepository from '../models/artists.repository.js';

export async function listArtworks(req, res) {
  const artworks = await artworksService.listArtworks(req.query);
  return res.status(200).json(artworks);
}

export async function getArtwork(req, res) {
  const artwork = await artworksService.getArtworkById(req.params.id);
  return res.status(200).json(artwork);
}

export async function createArtwork(req, res) {
  const created = await artworksService.createArtwork(req.validatedBody);
  return res
    .status(201)
    .location(`/api/artworks/${created.id}`)
    .json(created);
}

export async function listByExhibition(req, res) {
  const artworks = await artworksService.listExhibitionArtworks(req.params.id, req.query);
  return res.status(200).json(artworks);
}

export async function placeInExhibition(req, res) {
  const placement = await artworksService.placeArtworkInExhibition(
    req.params.id,
    req.validatedBody
  );
  return res.status(201).json(placement);
}

export async function listArtists(req, res) {
  const artists = await artistsRepository.findAll();
  return res.status(200).json(artists);
}
