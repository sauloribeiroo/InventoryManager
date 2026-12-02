const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const CHAVE = 'chave-de-teste-com-mais-de-32-caracteres';
process.env.WARRANTY_API_KEY = CHAVE;

const app = require('../../src/app');

let servidor;
let base;

before(async () => {
  servidor = await new Promise((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  base = `http://127.0.0.1:${servidor.address().port}`;
});

after(() => new Promise((resolve) => servidor.close(resolve)));

async function chamar(caminho, chave = CHAVE) {
  const resposta = await fetch(base + caminho, { headers: chave ? { 'X-Service-Key': chave } : {} });
  return { status: resposta.status, corpo: await resposta.json(), cabecalhos: resposta.headers };
}

describe('rota pública', () => {
  test('GET /health responde sem chave', async () => {
    const r = await chamar('/health', null);
    assert.equal(r.status, 200);
    assert.deepEqual(r.corpo, { status: 'ok', service: 'WarrantyAPI' });
  });

  test('rota inexistente responde 404 no formato de erro padrão', async () => {
    const r = await chamar('/nada');
    assert.equal(r.status, 404);
    assert.equal(r.corpo.error.code, 'NOT_FOUND');
  });
});

describe('chave de serviço', () => {
  test('sem o header X-Service-Key: 401', async () => {
    const r = await chamar('/warranties/DL7440-8F2K1', null);
    assert.equal(r.status, 401);
    assert.equal(r.corpo.error.code, 'UNAUTHORIZED');
  });

  test('com chave errada, inclusive de outro tamanho: 401', async () => {
    for (const chave of ['errada', CHAVE.slice(0, -1) + 'X', CHAVE + 'a']) {
      assert.equal((await chamar('/warranties/DL7440-8F2K1', chave)).status, 401);
    }
  });

  test('a chave também protege a consulta em lote', async () => {
    assert.equal((await chamar('/warranties?serials=DL7440-8F2K1', null)).status, 401);
  });
});

describe('consultas com a chave certa', () => {
  test('garantia ativa traz todos os campos e dias restantes', async () => {
    const r = await chamar('/warranties/DL7440-8F2K1');
    assert.equal(r.status, 200);
    assert.equal(r.corpo.supplier, 'Dell Brasil');
    assert.equal(r.corpo.warranty_end, '2027-03-10');
    assert.equal(r.corpo.status, 'active');
    assert.ok(r.corpo.days_remaining > 0);
  });

  test('monitor LG da demonstração está vencido', async () => {
    const r = await chamar('/warranties/LG27UQ-90331');
    assert.equal(r.corpo.status, 'expired');
    assert.equal(r.corpo.days_remaining, 0);
  });

  test('serial inexistente: 404; serial inválido: 400', async () => {
    assert.equal((await chamar('/warranties/NAO-EXISTE')).status, 404);
    assert.equal((await chamar('/warranties/abc%20def')).status, 400);
  });

  test('consulta em lote separa encontrados e não encontrados', async () => {
    const r = await chamar('/warranties?serials=DL7440-8F2K1,LG27UQ-90331,XYZ-000');
    assert.equal(r.status, 200);
    assert.equal(r.corpo.warranties.length, 2);
    assert.deepEqual(r.corpo.not_found, ['XYZ-000']);
  });

  test('consulta em lote sem seriais: 400', async () => {
    assert.equal((await chamar('/warranties')).status, 400);
    assert.equal((await chamar('/warranties?serials=,,')).status, 400);
  });
});

describe('segurança da borda', () => {
  test('helmet esconde o X-Powered-By e envia CSP', async () => {
    const r = await chamar('/health', null);
    assert.equal(r.cabecalhos.get('x-powered-by'), null);
    assert.ok(r.cabecalhos.get('content-security-policy'));
  });

  test('rate limit informa o limite nos headers', async () => {
    const r = await chamar('/warranties/DL7440-8F2K1');
    assert.match(r.cabecalhos.get('ratelimit-policy'), /120/);
  });
});

describe('configuração', () => {
  function iniciarCom(env) {
    return spawnSync(process.execPath, ['-e', "require('./src/config/env')"], {
      cwd: path.join(__dirname, '..', '..'),
      env: { PATH: process.env.PATH, ...env },
      encoding: 'utf8',
    });
  }

  test('não inicia sem WARRANTY_API_KEY', () => {
    const r = iniciarCom({});
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /WARRANTY_API_KEY/);
  });

  test('em produção recusa a chave de exemplo e chaves curtas', () => {
    for (const chave of ['troque-por-uma-chave-aleatoria-longa', 'curta']) {
      const r = iniciarCom({ NODE_ENV: 'production', WARRANTY_API_KEY: chave });
      assert.notEqual(r.status, 0);
      assert.match(r.stderr, /inseguro/);
    }
  });

  test('em produção aceita uma chave longa', () => {
    assert.equal(iniciarCom({ NODE_ENV: 'production', WARRANTY_API_KEY: CHAVE }).status, 0);
  });
});
