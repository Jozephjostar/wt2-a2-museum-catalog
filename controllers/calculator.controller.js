import {
  calculateExhibitionCapacity,
  validateCalculatorInput
} from '../lib/calculator.js';

export function calculateApi(req, res) {
  const result = calculateExhibitionCapacity(req.query);
  return res.json(result);
}

export function calculatePage(req, res) {
  const hasParams =
    req.query.areaSqm !== undefined ||
    req.query.sqmPerVisitor !== undefined ||
    req.query.openHours !== undefined ||
    req.query.slotMinutes !== undefined;

  if (!hasParams) {
    return res.render('calculator', {
      title: 'Exhibition Capacity & Slot Calculator',
      values: {
        areaSqm: 400,
        sqmPerVisitor: 4,
        openHours: 8,
        slotMinutes: 60
      },
      result: null,
      errors: []
    });
  }

  const validation = validateCalculatorInput(req.query);
  if (!validation.valid) {
    return res.status(400).render('calculator', {
      title: 'Exhibition Capacity & Slot Calculator',
      values: {
        areaSqm: req.query.areaSqm ?? '',
        sqmPerVisitor: req.query.sqmPerVisitor ?? '',
        openHours: req.query.openHours ?? '',
        slotMinutes: req.query.slotMinutes ?? ''
      },
      result: null,
      errors: validation.errors
    });
  }

  const result = calculateExhibitionCapacity(req.query);
  return res.render('calculator', {
    title: 'Exhibition Capacity & Slot Calculator',
    values: req.query,
    result,
    errors: []
  });
}
