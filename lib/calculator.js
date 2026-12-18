/**
 * Pure exhibition capacity & time-slot schedule calculator.
 * No I/O or HTTP dependencies.
 */

function formatMinutesAsTime(totalMinutes) {
  const normalized = totalMinutes % (24 * 60);
  const hours = String(Math.floor(normalized / 60)).padStart(2, '0');
  const mins = String(normalized % 60).padStart(2, '0');
  return `${hours}:${mins}`;
}

export function validateCalculatorInput(raw) {
  const errors = [];

  const parseNum = (val) => {
    if (val === undefined || val === null || String(val).trim() === '') return NaN;
    return Number(val);
  };

  const areaSqm = parseNum(raw.areaSqm);
  const sqmPerVisitor = parseNum(raw.sqmPerVisitor);
  const openHours = parseNum(raw.openHours);
  const slotMinutes = parseNum(raw.slotMinutes);

  if (!Number.isFinite(areaSqm) || areaSqm < 10 || areaSqm > 10000) {
    errors.push('areaSqm must be a number between 10 and 10000');
  }
  if (!Number.isFinite(sqmPerVisitor) || sqmPerVisitor < 1 || sqmPerVisitor > 50) {
    errors.push('sqmPerVisitor must be a number between 1 and 50');
  }
  if (!Number.isFinite(openHours) || openHours < 1 || openHours > 24) {
    errors.push('openHours must be a number between 1 and 24');
  }
  if (!Number.isInteger(slotMinutes) || slotMinutes < 15 || slotMinutes > 240) {
    errors.push('slotMinutes must be an integer between 15 and 240');
  }

  return {
    valid: errors.length === 0,
    errors,
    values: { areaSqm, sqmPerVisitor, openHours, slotMinutes }
  };
}

export function calculateExhibitionCapacity(raw) {
  const { valid, errors, values } = validateCalculatorInput(raw);
  if (!valid) {
    const err = new Error(errors.join('; '));
    err.name = 'ValidationError';
    err.status = 400;
    err.fieldErrors = errors;
    throw err;
  }

  const { areaSqm, sqmPerVisitor, openHours, slotMinutes } = values;
  const maxVisitorsPerSlot = Math.floor(areaSqm / sqmPerVisitor);
  const slotsPerDay = Math.floor((openHours * 60) / slotMinutes);
  const dailyCapacity = maxVisitorsPerSlot * slotsPerDay;

  const openingStartMinutes = 10 * 60; // 10:00
  const schedule = [];
  for (let i = 0; i < slotsPerDay; i += 1) {
    const startMin = openingStartMinutes + i * slotMinutes;
    const endMin = startMin + slotMinutes;
    schedule.push({
      slotNumber: i + 1,
      startTime: formatMinutesAsTime(startMin),
      endTime: formatMinutesAsTime(endMin),
      capacity: maxVisitorsPerSlot
    });
  }

  return {
    areaSqm,
    sqmPerVisitor,
    openHours,
    slotMinutes,
    maxVisitorsPerSlot,
    slotsPerDay,
    dailyCapacity,
    schedule
  };
}
