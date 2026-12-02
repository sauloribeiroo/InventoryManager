const rateLimit = require('express-rate-limit');
const AppError = require('../utils/AppError');

const warrantyLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (req, res, next) =>
    next(new AppError(429, 'TOO_MANY_REQUESTS', 'Muitas requisições. Aguarde e tente novamente.')),
});

module.exports = { warrantyLimiter };
