import * as exhibitionsService from '../services/exhibitions.service.js';

export async function loadExhibition(req, res, next) {
  const isApi = req.originalUrl.startsWith('/api/');
  const includeExternal = isApi
    ? req.query.include === 'external'
    : req.method === 'GET' && !req.path.endsWith('/edit');

  const item = await exhibitionsService.getExhibitionById(req.params.id, {
    includeExternal,
    ignoreExternalErrors: !isApi
  });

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
