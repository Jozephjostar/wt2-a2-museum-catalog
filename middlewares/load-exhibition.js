import * as exhibitionsService from '../services/exhibitions.service.js';

export async function loadExhibition(req, res, next) {
  const item = await exhibitionsService.getExhibitionById(req.params.id);
  if (!item) {
    const err = new Error(`Exhibition with id "${req.params.id}" was not found.`);
    err.name = 'NotFound';
    err.status = 404;
    return next(err);
  }

  req.item = item;
  res.locals.item = item;
  return next();
}
