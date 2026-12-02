const { test, describe, beforeEach, afterEach, mock } = require('node:test');
const assert = require('node:assert/strict');

Object.assign(process.env, {
  SESSION_SECRET: 'segredo-de-sessao-com-mais-de-32-caracteres',
  TOTP_ENCRYPTION_KEY: 'ab'.repeat(32),
  WARRANTY_API_URL: 'https://warranty.test/',
  WARRANTY_API_KEY: 'chave-de-servico-de-teste',
});

const realFetch = globalThis.fetch;

function respostaJson(corpo, status = 200) {
  return new Response(JSON.stringify(corpo), { status, headers: { 'Content-Type': 'application/json' } });
}

function modulo(caminho) {
  const resolvido = require.resolve(caminho);
  delete require.cache[resolvido];
  return require(caminho);
}

function garantia(serial, extra = {}) {
  return {
    serial_number: serial,
    supplier: 'Dell Brasil',
    purchase_date: '2024-03-10',
    warranty_end: '2099-03-10',
    support_level: 'ProSupport',
    status: 'active',
    days_remaining: 1000,
    ...extra,
  };
}

let chamadas;
let cenario;

beforeEach(() => {
  chamadas = [];
  cenario = { fora: false, vencidas: new Set(), desconhecidas: new Set(), resposta: null };
  mock.method(console, 'warn', () => {});

  globalThis.fetch = async (url, opcoes) => {
    const endereco = new URL(String(url));
    chamadas.push({ url: String(url), headers: opcoes.headers });
    if (cenario.fora) throw new Error('fora do ar (simulado)');
    if (cenario.resposta) return respostaJson(cenario.resposta);

    const montar = (serial) =>
      cenario.vencidas.has(serial) ? garantia(serial, { warranty_end: '2025-08-15', status: 'expired', days_remaining: 0 }) : garantia(serial);

    if (endereco.pathname === '/warranties') {
      const serials = endereco.searchParams.get('serials').split(',');
      return respostaJson({
        warranties: serials.filter((s) => !cenario.desconhecidas.has(s)).map(montar),
        not_found: serials.filter((s) => cenario.desconhecidas.has(s)),
      });
    }

    const serial = decodeURIComponent(endereco.pathname.split('/').pop());
    if (cenario.desconhecidas.has(serial)) return respostaJson({ error: { code: 'NOT_FOUND', message: 'x' } }, 404);
    return respostaJson(montar(serial));
  };
});

afterEach(() => {
  globalThis.fetch = realFetch;
  mock.timers.reset();
  mock.restoreAll();
});

describe('warrantyService.getWarranty (consulta individual)', () => {
  test('garantia ativa: devolve os dados com status active e a fonte', async () => {
    const { getWarranty } = modulo('../../src/services/warrantyService');
    const r = await getWarranty('DL7440-8F2K1');
    assert.equal(r.status, 'active');
    assert.equal(r.warranty_end, '2099-03-10');
    assert.equal(r.supplier, 'Dell Brasil');
    assert.equal(r.source, 'WarrantyAPI');
  });

  test('chama a URL configurada (sem barra duplicada) e envia o header X-Service-Key', async () => {
    const { getWarranty } = modulo('../../src/services/warrantyService');
    await getWarranty('DL7440-8F2K1');
    assert.equal(chamadas[0].url, 'https://warranty.test/warranties/DL7440-8F2K1');
    assert.equal(chamadas[0].headers['X-Service-Key'], 'chave-de-servico-de-teste');
  });

  test('garantia vencida: status expired', async () => {
    cenario.vencidas.add('LG27UQ-90331');
    const { getWarranty } = modulo('../../src/services/warrantyService');
    assert.equal((await getWarranty('LG27UQ-90331')).status, 'expired');
  });

  test('404 da WarrantyAPI: status not_found (não é falha)', async () => {
    cenario.desconhecidas.add('XYZ-1');
    const { getWarranty } = modulo('../../src/services/warrantyService');
    assert.deepEqual(await getWarranty('XYZ-1'), { serial_number: 'XYZ-1', status: 'not_found' });
  });

  test('API fora do ar: devolve null (indisponível), sem lançar erro', async () => {
    cenario.fora = true;
    const { getWarranty } = modulo('../../src/services/warrantyService');
    assert.equal(await getWarranty('DL7440-8F2K1'), null);
  });

  test('resposta em formato inesperado é tratada como indisponível', async () => {
    const { getWarranty } = modulo('../../src/services/warrantyService');
    for (const resposta of [{ status: 'talvez', serial_number: 'A', warranty_end: '2099-01-01' }, { serial_number: 'A', status: 'active', warranty_end: 'amanhã' }, { ok: true }]) {
      cenario.resposta = resposta;
      const { limparCache } = require('../../src/services/warrantyService');
      limparCache();
      assert.equal(await getWarranty('A'), null, JSON.stringify(resposta));
    }
  });

  test('usa cache: duas consultas seguidas fazem uma única chamada', async () => {
    const { getWarranty } = modulo('../../src/services/warrantyService');
    await getWarranty('DL7440-8F2K1');
    await getWarranty('DL7440-8F2K1');
    assert.equal(chamadas.length, 1);
  });

  test('item em cache que venceu depois de salvo passa a ser expired (status recalculado pela data)', async () => {
    mock.timers.enable({ apis: ['Date'], now: new Date(2027, 2, 10, 23, 58).getTime() });
    cenario.resposta = garantia('DL7440-8F2K1', { warranty_end: '2027-03-10' });
    const { getWarranty } = modulo('../../src/services/warrantyService');
    assert.equal((await getWarranty('DL7440-8F2K1')).status, 'active');

    mock.timers.tick(3 * 60 * 1000);
    const r = await getWarranty('DL7440-8F2K1');
    assert.equal(chamadas.length, 1, 'deveria ter vindo do cache');
    assert.equal(r.status, 'expired');
  });

  test('depois de uma falha, não tenta de novo por 30 s; depois volta a consultar', async () => {
    mock.timers.enable({ apis: ['Date'], now: 1_000_000 });
    cenario.fora = true;
    const { getWarranty } = modulo('../../src/services/warrantyService');
    await getWarranty('A');
    await getWarranty('A');
    assert.equal(chamadas.length, 1);

    cenario.fora = false;
    mock.timers.tick(31_000);
    assert.equal((await getWarranty('A')).status, 'active');
    assert.equal(chamadas.length, 2);
  });
});

describe('warrantyService.getWarranties (consulta em lote)', () => {
  test('uma única chamada para a lista inteira, com o header da chave', async () => {
    const { getWarranties } = modulo('../../src/services/warrantyService');
    const r = await getWarranties(['A', 'B', 'C']);
    assert.equal(chamadas.length, 1);
    assert.equal(chamadas[0].url, 'https://warranty.test/warranties?serials=A,B,C');
    assert.equal(chamadas[0].headers['X-Service-Key'], 'chave-de-servico-de-teste');
    assert.deepEqual([...r.keys()], ['A', 'B', 'C']);
    assert.ok([...r.values()].every((g) => g.status === 'active'));
  });

  test('mistura ativas, vencidas e não encontradas', async () => {
    cenario.vencidas.add('B');
    cenario.desconhecidas.add('C');
    const { getWarranties } = modulo('../../src/services/warrantyService');
    const r = await getWarranties(['A', 'B', 'C']);
    assert.equal(r.get('A').status, 'active');
    assert.equal(r.get('B').status, 'expired');
    assert.equal(r.get('C').status, 'not_found');
  });

  test('só consulta os seriais que não estão em cache', async () => {
    const { getWarranties, getWarranty } = modulo('../../src/services/warrantyService');
    await getWarranty('A');
    await getWarranties(['A', 'B']);
    assert.equal(chamadas.length, 2);
    assert.ok(chamadas[1].url.endsWith('?serials=B'));
  });

  test('API fora do ar: todos os seriais ficam null (indisponível), sem lançar erro', async () => {
    cenario.fora = true;
    const { getWarranties } = modulo('../../src/services/warrantyService');
    const r = await getWarranties(['A', 'B']);
    assert.equal(r.get('A'), null);
    assert.equal(r.get('B'), null);
  });

  test('resposta em lote fora do formato é tratada como indisponível', async () => {
    cenario.resposta = { warranties: 'não é lista' };
    const { getWarranties } = modulo('../../src/services/warrantyService');
    assert.equal((await getWarranties(['A'])).get('A'), null);
  });
});
