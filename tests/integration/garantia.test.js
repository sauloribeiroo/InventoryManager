const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const {
  SENHAS,
  prepararAmbiente,
  instalarApisFalsas,
  restaurarFetch,
  limparCacheGarantia,
  iniciarServidor,
  ativarDoisFatores,
} = require('../helpers/ambiente');

const SERIAL_MONITOR_LG = 'LG27UQ-90331';
const SERIAL_MACBOOK = 'C02XK3M9MD6T';
const MONITOR_LG = 4;
const MACBOOK = 2;

let servidor;
let apis;
let ana;

before(async () => {
  prepararAmbiente();
  apis = instalarApisFalsas({ garantiasVencidas: [SERIAL_MONITOR_LG] });
  servidor = await iniciarServidor();
  ana = servidor.cliente();
  await ativarDoisFatores(ana, 'ana@inventory.local', SENHAS.tecnico);
});

after(async () => {
  restaurarFetch();
  await servidor.fechar();
});

function novoEmprestimo(equipmentId) {
  return { equipment_id: equipmentId, borrower_name: 'João Lima', destination_department: 'Financeiro', business_days: 3 };
}

async function statusDoEquipamento(id) {
  return (await ana.chamar('GET', `/api/equipment/${id}`)).corpo.status;
}

async function emprestimosAtivosDo(id) {
  const ativos = (await ana.chamar('GET', '/api/loans?status=active')).corpo;
  return ativos.filter((l) => l.equipment_id === id).length;
}

describe('WarrantyAPI no estoque', () => {
  test('o monitor LG aparece com a garantia vencida e os outros com garantia ativa', async () => {
    const r = await ana.chamar('GET', '/api/equipment');
    const porSerial = Object.fromEntries(r.corpo.map((e) => [e.serial_number, e.warranty.status]));
    assert.equal(porSerial[SERIAL_MONITOR_LG], 'expired');
    assert.equal(porSerial[SERIAL_MACBOOK], 'active');
  });
});

describe('regra do empréstimo: a garantia decide se o equipamento pode sair', () => {
  test('garantia vencida → 409 WARRANTY_EXPIRED; o equipamento continua disponível e nada é gravado', async () => {
    const feriadosAntes = apis.chamadas.feriados.length;
    const r = await ana.chamar('POST', '/api/loans', novoEmprestimo(MONITOR_LG));
    assert.equal(r.status, 409);
    assert.equal(r.corpo.error.code, 'WARRANTY_EXPIRED');
    assert.equal(r.corpo.error.message, 'Equipamento sem garantia não pode sair do setor.');
    assert.equal(await statusDoEquipamento(MONITOR_LG), 'available');
    assert.equal(await emprestimosAtivosDo(MONITOR_LG), 0);
    assert.equal(apis.chamadas.feriados.length, feriadosAntes, 'a garantia deve ser checada antes dos feriados');
  });

  test('garantia não encontrada no fornecedor → 409 WARRANTY_NOT_FOUND', async () => {
    apis.garantiasDesconhecidas.add(SERIAL_MACBOOK);
    limparCacheGarantia();
    try {
      const r = await ana.chamar('POST', '/api/loans', novoEmprestimo(MACBOOK));
      assert.equal(r.status, 409);
      assert.equal(r.corpo.error.code, 'WARRANTY_NOT_FOUND');
      assert.equal(await statusDoEquipamento(MACBOOK), 'available');
    } finally {
      apis.garantiasDesconhecidas.delete(SERIAL_MACBOOK);
      limparCacheGarantia();
    }
  });

  test('WarrantyAPI fora do ar → 503 WARRANTY_UNAVAILABLE; o equipamento continua disponível', async () => {
    apis.garantiaFora = true;
    limparCacheGarantia();
    try {
      const r = await ana.chamar('POST', '/api/loans', novoEmprestimo(MACBOOK));
      assert.equal(r.status, 503);
      assert.equal(r.corpo.error.code, 'WARRANTY_UNAVAILABLE');
      assert.equal(await statusDoEquipamento(MACBOOK), 'available');
      assert.equal(await emprestimosAtivosDo(MACBOOK), 0);
    } finally {
      apis.garantiaFora = false;
      limparCacheGarantia();
    }
  });

  test('chave de serviço recusada pela WarrantyAPI (401) → 503: nunca libera sem verificar', async () => {
    const chaveCerta = process.env.WARRANTY_API_KEY;
    process.env.WARRANTY_API_KEY = 'outra-chave-que-a-warrantyapi-espera';
    limparCacheGarantia();
    try {
      const r = await ana.chamar('POST', '/api/loans', novoEmprestimo(MACBOOK));
      assert.equal(r.status, 503);
      assert.equal(r.corpo.error.code, 'WARRANTY_UNAVAILABLE');
      assert.equal(await statusDoEquipamento(MACBOOK), 'available');
    } finally {
      process.env.WARRANTY_API_KEY = chaveCerta;
      limparCacheGarantia();
    }
  });

  test('garantia ativa → 201; a resposta traz a garantia e a consulta levou o header X-Service-Key', async () => {
    const antes = apis.chamadas.garantia.length;
    const r = await ana.chamar('POST', '/api/loans', novoEmprestimo(MACBOOK));
    assert.equal(r.status, 201);
    assert.equal(r.corpo.warranty.status, 'active');
    assert.equal(r.corpo.warranty.serial_number, SERIAL_MACBOOK);
    assert.equal(await statusDoEquipamento(MACBOOK), 'loaned');

    const consulta = apis.chamadas.garantia.slice(antes).find((c) => c.url.endsWith(`/warranties/${SERIAL_MACBOOK}`));
    assert.ok(consulta, 'deveria consultar a garantia individual do MacBook');
    assert.equal(consulta.chave, process.env.WARRANTY_API_KEY);
  });

  test('equipamento indisponível dá 409 CONFLICT antes de consultar a garantia', async () => {
    const antes = apis.chamadas.garantia.length;
    const r = await ana.chamar('POST', '/api/loans', novoEmprestimo(MACBOOK));
    assert.equal(r.status, 409);
    assert.equal(r.corpo.error.code, 'CONFLICT');
    assert.equal(apis.chamadas.garantia.length, antes);
  });
});
