const crypto = require('node:crypto');
const env = require('../config/env');
const AppError = require('../utils/AppError');

const HEADER = 'x-service-key';

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest();
}

const expectedHash = sha256(env.serviceKey);

function requireServiceKey(req, res, next) {
  const received = req.get(HEADER);
  if (!received) {
    throw new AppError(401, 'UNAUTHORIZED', 'Chave de serviço ausente: envie o header X-Service-Key.');
  }

  if (!crypto.timingSafeEqual(sha256(received), expectedHash)) {
    throw new AppError(401, 'UNAUTHORIZED', 'Chave de serviço inválida.');
  }

  next();
}

module.exports = { requireServiceKey };
