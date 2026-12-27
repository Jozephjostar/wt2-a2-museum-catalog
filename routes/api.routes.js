import { Router } from 'express';
import * as exhibitionsController from '../controllers/exhibitions.controller.js';
import * as artworksController from '../controllers/artworks.controller.js';
import * as reportsController from '../controllers/reports.controller.js';
import * as externalController from '../controllers/external.controller.js';
import * as calculatorController from '../controllers/calculator.controller.js';
import { loadExhibition } from '../middlewares/load-exhibition.js';
import { validate } from '../middlewares/validate.js';
import { EXHIBITION_SCHEMA } from '../services/exhibitions.service.js';
import {
  ARTWORK_CREATE_SCHEMA,
  PLACEMENT_SCHEMA
} from '../services/artworks.service.js';

const router = Router();

// Exhibitions CRUD (R5)
router.get('/exhibitions', exhibitionsController.list);
router.post('/exhibitions', validate(EXHIBITION_SCHEMA), exhibitionsController.create);
router.get('/exhibitions/:id', loadExhibition, exhibitionsController.show);
router.put('/exhibitions/:id', validate(EXHIBITION_SCHEMA), exhibitionsController.update);
router.delete('/exhibitions/:id', exhibitionsController.remove);

// Exhibition -> Artworks M:N child endpoints & R6 two-table transaction
router.get('/exhibitions/:id/artworks', artworksController.listByExhibition);
router.post(
  '/exhibitions/:id/artworks',
  validate(PLACEMENT_SCHEMA),
  artworksController.placeInExhibition
);

// Supporting catalog endpoints (artists & artworks with optional external enrichment on create)
router.get('/artworks', artworksController.listArtworks);
router.get('/artworks/:id', artworksController.getArtwork);
router.post('/artworks', validate(ARTWORK_CREATE_SCHEMA), artworksController.createArtwork);
router.get('/artists', artworksController.listArtists);

// R7 Report endpoint (JOIN + GROUP BY + aggregates)
router.get('/reports/exhibitions-summary', reportsController.exhibitionsSummary);

// R8 External API proxy (Art Institute of Chicago)
router.get('/external/artic', externalController.lookupArtic);

// A1/A2 Exhibition Capacity & Time-Slot Calculator
router.get('/calculate', calculatorController.calculateApi);

export default router;
