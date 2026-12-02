const { Router } = require('express');
const warrantyService = require('../services/warrantyService');

const router = Router();

router.get('/', (req, res) => {
  res.json(warrantyService.getManyBySerial(req.query.serials));
});

router.get('/:serialNumber', (req, res) => {
  res.json(warrantyService.getBySerial(req.params.serialNumber));
});

module.exports = router;
