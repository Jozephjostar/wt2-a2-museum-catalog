export function validateField(field, rawValue, rule) {
  const isEmpty =
    rawValue === undefined || rawValue === null || String(rawValue).trim() === '';

  if (isEmpty) {
    if (rule.required) {
      return { error: `${field} is required` };
    }
    return { value: rule.type === 'string' ? '' : null };
  }

  const strValue = String(rawValue).trim();

  if (rule.type === 'string') {
    if (rule.min !== undefined && strValue.length < rule.min) {
      return { error: `${field} must be at least ${rule.min} characters` };
    }
    if (rule.max !== undefined && strValue.length > rule.max) {
      return { error: `${field} must be at most ${rule.max} characters` };
    }
    return { value: strValue };
  }

  if (rule.type === 'number' || rule.type === 'integer') {
    const num = Number(strValue);
    if (!Number.isFinite(num)) {
      return { error: `${field} must be a valid number` };
    }
    if (rule.type === 'integer' && !Number.isInteger(num)) {
      return { error: `${field} must be a whole integer` };
    }
    if (rule.min !== undefined && num < rule.min) {
      return { error: `${field} must be at least ${rule.min}` };
    }
    if (rule.max !== undefined && num > rule.max) {
      return { error: `${field} must be at most ${rule.max}` };
    }
    return { value: num };
  }

  if (rule.type === 'date') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(strValue)) {
      return { error: `${field} must be a valid date (YYYY-MM-DD)` };
    }
    const parsed = new Date(`${strValue}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== strValue) {
      return { error: `${field} is not a valid calendar date` };
    }
    if (rule.min && strValue < rule.min) {
      return { error: `${field} must be on or after ${rule.min}` };
    }
    if (rule.max && strValue > rule.max) {
      return { error: `${field} must be on or before ${rule.max}` };
    }
    return { value: strValue };
  }

  if (rule.type === 'enum') {
    if (!Array.isArray(rule.values) || !rule.values.includes(strValue)) {
      return {
        error: `${field} must be one of: ${(rule.values || []).join(', ')}`
      };
    }
    return { value: strValue };
  }

  return { value: strValue };
}

export function validate(schema) {
  return (req, res, next) => {
    const source = req.body || {};
    const fieldErrors = [];
    const cleaned = {};

    for (const [field, rule] of Object.entries(schema)) {
      const result = validateField(field, source[field], rule);
      if (result.error) {
        fieldErrors.push({ field, message: result.error });
      } else {
        cleaned[field] = result.value;
      }
    }

    if (fieldErrors.length > 0) {
      const err = new Error(fieldErrors.map((e) => e.message).join('; '));
      err.name = 'ValidationError';
      err.status = 400;
      err.fieldErrors = fieldErrors;
      return next(err);
    }

    req.validatedBody = cleaned;
    return next();
  };
}
