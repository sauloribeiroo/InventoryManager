const express = require('express');
const warrantyRoutes = require('./routes/warrantyRoutes');
const { notFound, errorHandler } = require('./middlewares/errorMiddleware');

const app = express();

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'WarrantyAPI' });
});

app.use('/warranties', warrantyRoutes);

app.use(notFound);
app.use(errorHandler);

module.exports = app;
