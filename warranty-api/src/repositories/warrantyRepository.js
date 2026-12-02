const fs = require('node:fs');
const path = require('node:path');

const DATA_FILE = path.join(__dirname, '..', '..', 'data', 'warranties.json');

const warranties = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
const bySerial = new Map(warranties.map((w) => [w.serial_number.toUpperCase(), w]));

function findBySerial(serialNumber) {
  return bySerial.get(serialNumber.toUpperCase()) || null;
}

module.exports = { findBySerial };
