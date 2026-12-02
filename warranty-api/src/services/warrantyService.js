const AppError = require('../utils/AppError');
const warrantyRepository = require('../repositories/warrantyRepository');

const SERIAL_PATTERN = /^[A-Za-z0-9-]{1,40}$/;
const MAX_SERIALS_PER_REQUEST = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

function toISODate(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function daysBetween(fromISO, toISO) {
  return Math.round((Date.parse(toISO) - Date.parse(fromISO)) / DAY_MS);
}

function withStatus(warranty, today = new Date()) {
  const todayISO = toISODate(today);
  const active = warranty.warranty_end >= todayISO;
  return {
    ...warranty,
    status: active ? 'active' : 'expired',
    days_remaining: active ? daysBetween(todayISO, warranty.warranty_end) : 0,
  };
}

function validateSerial(serialNumber) {
  if (!SERIAL_PATTERN.test(serialNumber)) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Número de série inválido: use letras, números e hífen (até 40 caracteres).');
  }
}

function getBySerial(serialNumber, today = new Date()) {
  validateSerial(serialNumber);
  const warranty = warrantyRepository.findBySerial(serialNumber);
  if (!warranty) {
    throw new AppError(404, 'NOT_FOUND', `Nenhuma garantia encontrada para o número de série ${serialNumber}.`);
  }
  return withStatus(warranty, today);
}

function getManyBySerial(serialsParam, today = new Date()) {
  const serials = typeof serialsParam === 'string'
    ? [...new Set(serialsParam.split(',').map((s) => s.trim()).filter(Boolean))]
    : [];
  if (serials.length === 0) {
    throw new AppError(400, 'VALIDATION_ERROR', 'Informe os números de série em ?serials=A,B,C.');
  }
  if (serials.length > MAX_SERIALS_PER_REQUEST) {
    throw new AppError(400, 'VALIDATION_ERROR', `Consulte no máximo ${MAX_SERIALS_PER_REQUEST} números de série por vez.`);
  }
  serials.forEach(validateSerial);

  const warranties = [];
  const notFound = [];
  for (const serial of serials) {
    const warranty = warrantyRepository.findBySerial(serial);
    if (warranty) warranties.push(withStatus(warranty, today));
    else notFound.push(serial);
  }

  return { warranties, not_found: notFound };
}

module.exports = { getBySerial, getManyBySerial, withStatus };
