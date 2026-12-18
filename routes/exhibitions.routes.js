import { Router } from 'express';
import * as exhibitionsController from '../controllers/exhibitions.controller.js';
import { loadExhibition } from '../middlewares/load-exhibition.js';
import { validate } from '../middlewares/validate.js';
import { EXHIBITION_SCHEMA } from '../services/exhibitions.service.js';

const router = Router();

router.get('/', exhibitionsController.list);
router.get('/new', exhibitionsController.newForm);
router.post('/', validate(EXHIBITION_SCHEMA), exhibitionsController.create);

router.get('/:id', loadExhibition, exhibitionsController.show);
router.get('/:id/edit', loadExhibition, exhibitionsController.editForm);
router.post('/:id', loadExhibition, validate(EXHIBITION_SCHEMA), exhibitionsController.update);
router.post('/:id/delete', loadExhibition, exhibitionsController.remove);

export default router;
