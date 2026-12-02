const required = ['SESSION_SECRET', 'TOTP_ENCRYPTION_KEY'];

for (const name of required) {
  if (!process.env[name]) {
    throw new Error(`Variável de ambiente obrigatória ausente: ${name} (veja o .env.example)`);
  }
}

if (!/^[0-9a-fA-F]{64}$/.test(process.env.TOTP_ENCRYPTION_KEY)) {
  throw new Error('TOTP_ENCRYPTION_KEY deve ter 64 caracteres hexadecimais (32 bytes)');
}

if (process.env.NODE_ENV === 'production') {
  if (process.env.SESSION_SECRET.length < 32 || process.env.SESSION_SECRET === 'troque-por-uma-string-aleatoria-longa') {
    throw new Error('SESSION_SECRET inseguro para produção: use uma string aleatória com 32+ caracteres');
  }
  if (/^0+$/.test(process.env.TOTP_ENCRYPTION_KEY)) {
    throw new Error('TOTP_ENCRYPTION_KEY inseguro para produção: não use a chave de exemplo (só zeros)');
  }
  for (const name of ['WARRANTY_API_URL', 'WARRANTY_API_KEY']) {
    if (!process.env[name]) {
      throw new Error(`Variável de ambiente obrigatória em produção ausente: ${name} (veja o .env.example)`);
    }
  }
  if (process.env.WARRANTY_API_KEY.length < 32 || process.env.WARRANTY_API_KEY === 'troque-por-uma-chave-aleatoria-longa') {
    throw new Error('WARRANTY_API_KEY inseguro para produção: use a mesma chave aleatória (32+ caracteres) da WarrantyAPI');
  }
}

const env = {
  port: Number(process.env.PORT) || 3000,
  isProduction: process.env.NODE_ENV === 'production',
  sessionSecret: process.env.SESSION_SECRET,
  totpEncryptionKey: process.env.TOTP_ENCRYPTION_KEY,
  mfaTtlMinutes: Number(process.env.MFA_TTL_MINUTES) || 30,
  databasePath: process.env.DATABASE_PATH || './data/inventory.db',
  warrantyApiUrl: (process.env.WARRANTY_API_URL || 'http://localhost:4000').replace(/\/+$/, ''),
  warrantyApiKey: process.env.WARRANTY_API_KEY || '',
};

module.exports = env;
