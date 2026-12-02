const express = require('express');
const helmet = require('helmet');
const env = require('./config/env');
const warrantyRoutes = require('./routes/warrantyRoutes');
const { requireServiceKey } = require('./middlewares/serviceKeyMiddleware');
const { warrantyLimiter } = require('./middlewares/rateLimitMiddleware');
const { notFound, errorHandler } = require('./middlewares/errorMiddleware');

const app = express();

if (env.isProduction) app.set('trust proxy', 1);

app.use(helmet());

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'WarrantyAPI' });
});

app.use('/warranties', warrantyLimiter, requireServiceKey, warrantyRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
