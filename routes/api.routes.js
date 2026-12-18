import { Router } from 'express';
import * as exhibitionsController from '../controllers/exhibitions.controller.js';
import * as calculatorController from '../controllers/calculator.controller.js';
import { loadExhibition } from '../middlewares/load-exhibition.js';

const router = Router();

router.get('/exhibitions', exhibitionsController.list);
router.get('/exhibitions/:id', loadExhibition, exhibitionsController.show);
router.get('/calculate', calculatorController.calculateApi);

export default router;
