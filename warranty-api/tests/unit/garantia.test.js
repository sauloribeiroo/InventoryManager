const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const { withStatus, getBySerial, getManyBySerial } = require('../../src/services/warrantyService');

const garantia = {
  serial_number: 'TESTE-001',
  supplier: 'Fornecedor Teste',
  purchase_date: '2024-01-10',
  warranty_end: '2026-12-31',
  support_level: 'Padrão',
};

function dia(iso) {
  const [ano, mes, d] = iso.split('-').map(Number);
  return new Date(ano, mes - 1, d, 12);
}

describe('withStatus: situação calculada na hora', () => {
  test('antes do fim da garantia: active com os dias restantes', () => {
    const r = withStatus(garantia, dia('2026-12-01'));
    assert.equal(r.status, 'active');
    assert.equal(r.days_remaining, 30);
  });

  test('no próprio dia do warranty_end a garantia ainda vale', () => {
    const r = withStatus(garantia, dia('2026-12-31'));
    assert.equal(r.status, 'active');
    assert.equal(r.days_remaining, 0);
  });

  test('um dia depois do fim: expired com 0 dias restantes', () => {
    const r = withStatus(garantia, dia('2027-01-01'));
    assert.equal(r.status, 'expired');
    assert.equal(r.days_remaining, 0);
  });

  test('mantém os campos do registro e não altera o original', () => {
    const r = withStatus(garantia, dia('2026-12-01'));
    assert.equal(r.supplier, 'Fornecedor Teste');
    assert.equal(r.purchase_date, '2024-01-10');
    assert.equal(garantia.status, undefined);
  });
});

describe('getBySerial e getManyBySerial com os dados do JSON', () => {
  const hoje = dia('2026-12-02');

  test('monitor LG da demonstração está vencido', () => {
    assert.equal(getBySerial('LG27UQ-90331', hoje).status, 'expired');
  });

  test('Dell Latitude está ativo', () => {
    assert.equal(getBySerial('DL7440-8F2K1', hoje).status, 'active');
  });

  test('busca ignora maiúsculas e minúsculas', () => {
    assert.equal(getBySerial('dl7440-8f2k1', hoje).serial_number, 'DL7440-8F2K1');
  });

  test('serial inexistente gera 404 e serial inválido gera 400', () => {
    assert.throws(() => getBySerial('NAO-EXISTE', hoje), (e) => e.statusCode === 404 && e.code === 'NOT_FOUND');
    assert.throws(() => getBySerial('abc def', hoje), (e) => e.statusCode === 400 && e.code === 'VALIDATION_ERROR');
    assert.throws(() => getBySerial('A'.repeat(41), hoje), (e) => e.statusCode === 400);
  });

  test('lote separa encontrados e não encontrados, sem repetir', () => {
    const r = getManyBySerial('DL7440-8F2K1, LG27UQ-90331,XYZ-000,DL7440-8F2K1', hoje);
    assert.deepEqual(r.warranties.map((w) => w.serial_number), ['DL7440-8F2K1', 'LG27UQ-90331']);
    assert.deepEqual(r.not_found, ['XYZ-000']);
  });

  test('lote vazio, ausente ou repetido como array gera 400', () => {
    for (const valor of [undefined, '', ',,', ['A', 'B']]) {
      assert.throws(() => getManyBySerial(valor, hoje), (e) => e.statusCode === 400);
    }
  });

  test('lote com mais de 50 seriais gera 400', () => {
    const seriais = Array.from({ length: 51 }, (_, i) => `S-${i}`).join(',');
    assert.throws(() => getManyBySerial(seriais, hoje), (e) => e.statusCode === 400);
  });
});
