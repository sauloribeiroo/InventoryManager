const express = require('express');

const app = express();

app.get('/health', (req, res) => {
  res.json({ status: 'ok', service: 'WarrantyAPI' });
});

module.exports = app;
