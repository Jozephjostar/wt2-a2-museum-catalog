import * as exhibitionsService from '../services/exhibitions.service.js';

const FLASH_MESSAGES = {
  created: 'Exhibition created successfully.',
  updated: 'Exhibition updated successfully.',
  deleted: 'Exhibition deleted successfully.'
};

export async function list(req, res) {
  const isApi = req.originalUrl.startsWith('/api/');
  const result = await exhibitionsService.listExhibitions(req.query, {
    defaultLimit: isApi ? null : 6
  });

  if (isApi) {
    return res.json(result.items);
  }

  return res.render('exhibitions/list', {
    title: 'Exhibitions Catalog',
    items: result.items,
    total: result.total,
    page: result.page,
    limit: result.limit,
    totalPages: result.totalPages,
    filters: {
      q: req.query.q || '',
      category: req.query.category || '',
      sort: req.query.sort || '',
      order: req.query.order || 'asc'
    },
    categories: exhibitionsService.EXHIBITION_CATEGORIES,
    sortFields: exhibitionsService.ALLOWED_SORT_FIELDS,
    flash: FLASH_MESSAGES[req.query.msg] || null
  });
}

export function show(req, res) {
  if (req.originalUrl.startsWith('/api/')) {
    return res.json(req.item);
  }

  return res.render('exhibitions/show', {
    title: req.item.title,
    item: req.item,
    flash: FLASH_MESSAGES[req.query.msg] || null
  });
}

export function newForm(req, res) {
  return res.render('exhibitions/form', {
    title: 'New Exhibition',
    isEdit: false,
    actionUrl: '/exhibitions',
    values: {
      catalogCode: '',
      title: '',
      curator: '',
      category: 'painting',
      status: 'upcoming',
      hallAreaSqm: '',
      maxCapacity: '',
      openingDate: '',
      closingDate: '',
      description: ''
    },
    errors: [],
    categories: exhibitionsService.EXHIBITION_CATEGORIES,
    statuses: exhibitionsService.EXHIBITION_STATUSES
  });
}

export async function create(req, res) {
  const created = await exhibitionsService.createExhibition(req.validatedBody);
  return res.redirect(303, `/exhibitions/${created.id}?msg=created`);
}

export function editForm(req, res) {
  return res.render('exhibitions/form', {
    title: `Edit: ${req.item.title}`,
    isEdit: true,
    actionUrl: `/exhibitions/${req.item.id}`,
    values: req.item,
    errors: [],
    categories: exhibitionsService.EXHIBITION_CATEGORIES,
    statuses: exhibitionsService.EXHIBITION_STATUSES
  });
}

export async function update(req, res) {
  const updated = await exhibitionsService.updateExhibition(req.params.id, req.validatedBody);
  return res.redirect(303, `/exhibitions/${updated.id}?msg=updated`);
}

export async function remove(req, res) {
  await exhibitionsService.deleteExhibition(req.params.id);
  return res.redirect(303, '/exhibitions?msg=deleted');
}
