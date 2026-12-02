const { fetchJson } = require('../utils/httpClient');
const { toISODate } = require('../utils/formatDate');
const env = require('../config/env');

const TIMEOUT_MS = 5000;
const CACHE_TTL_MS = 5 * 60 * 1000;
const ESPERA_APOS_FALHA_MS = 30 * 1000;
const DATA_ISO = /^\d{4}-\d{2}-\d{2}$/;

const cache = new Map();
let ultimaFalhaEm = null;

function headers() {
  return { 'X-Service-Key': env.warrantyApiKey };
}

function respostaValida(garantia) {
  return (
    garantia !== null &&
    typeof garantia === 'object' &&
    typeof garantia.serial_number === 'string' &&
    ['active', 'expired'].includes(garantia.status) &&
    DATA_ISO.test(garantia.warranty_end) &&
    !Number.isNaN(Date.parse(garantia.warranty_end))
  );
}

function paraGarantia(serial, dados) {
  if (!dados) return { serial_number: serial, status: 'not_found' };

  const vencida = dados.status === 'expired' || dados.warranty_end < toISODate(new Date());
  return {
    serial_number: dados.serial_number,
    status: vencida ? 'expired' : 'active',
    warranty_end: dados.warranty_end,
    purchase_date: dados.purchase_date ?? null,
    supplier: dados.supplier ?? null,
    support_level: dados.support_level ?? null,
    source: 'WarrantyAPI',
  };
}

function chave(serial) {
  return serial.toUpperCase();
}

function lerCache(serial) {
  const item = cache.get(chave(serial));
  if (!item || Date.now() - item.salvoEm > CACHE_TTL_MS) return undefined;
  return paraGarantia(serial, item.dados);
}

function salvarCache(serial, dados) {
  cache.set(chave(serial), { dados, salvoEm: Date.now() });
}

function emEsperaAposFalha() {
  return ultimaFalhaEm !== null && Date.now() - ultimaFalhaEm < ESPERA_APOS_FALHA_MS;
}

function registrarFalha(err) {
  ultimaFalhaEm = Date.now();
  console.warn('WarrantyAPI indisponível:', err.message);
}

async function getWarranty(serial) {
  const emCache = lerCache(serial);
  if (emCache !== undefined) return emCache;
  if (emEsperaAposFalha()) return null;

  try {
    const dados = await fetchJson(`${env.warrantyApiUrl}/warranties/${encodeURIComponent(serial)}`, TIMEOUT_MS, headers());
    if (!respostaValida(dados)) throw new Error('resposta da WarrantyAPI em formato inesperado');
    salvarCache(serial, dados);
    ultimaFalhaEm = null;
    return paraGarantia(serial, dados);
  } catch (err) {
    if (err.status === 404) {
      salvarCache(serial, null);
      ultimaFalhaEm = null;
      return paraGarantia(serial, null);
    }
    registrarFalha(err);
    return null;
  }
}

async function getWarranties(serials) {
  const resultado = new Map();
  const faltando = [];

  for (const serial of new Set(serials)) {
    const emCache = lerCache(serial);
    if (emCache !== undefined) resultado.set(serial, emCache);
    else faltando.push(serial);
  }
  if (faltando.length === 0) return resultado;

  if (emEsperaAposFalha()) {
    faltando.forEach((serial) => resultado.set(serial, null));
    return resultado;
  }

  try {
    const query = faltando.map(encodeURIComponent).join(',');
    const dados = await fetchJson(`${env.warrantyApiUrl}/warranties?serials=${query}`, TIMEOUT_MS, headers());
    if (!dados || !Array.isArray(dados.warranties) || !dados.warranties.every(respostaValida)) {
      throw new Error('resposta da WarrantyAPI em formato inesperado');
    }

    const encontradas = new Map(dados.warranties.map((g) => [chave(g.serial_number), g]));
    for (const serial of faltando) {
      const garantia = encontradas.get(chave(serial)) || null;
      salvarCache(serial, garantia);
      resultado.set(serial, paraGarantia(serial, garantia));
    }
    ultimaFalhaEm = null;
  } catch (err) {
    registrarFalha(err);
    faltando.forEach((serial) => resultado.set(serial, null));
  }

  return resultado;
}

function limparCache() {
  cache.clear();
  ultimaFalhaEm = null;
}

module.exports = { getWarranty, getWarranties, limparCache };
