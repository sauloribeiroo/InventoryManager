const EXAMPLE_KEY = 'troque-por-uma-chave-aleatoria-longa';

if (!process.env.WARRANTY_API_KEY) {
  throw new Error('Variável de ambiente obrigatória ausente: WARRANTY_API_KEY (veja o .env.example)');
}

const isProduction = process.env.NODE_ENV === 'production';

if (isProduction && (process.env.WARRANTY_API_KEY.length < 32 || process.env.WARRANTY_API_KEY === EXAMPLE_KEY)) {
  throw new Error('WARRANTY_API_KEY inseguro para produção: use uma string aleatória com 32+ caracteres');
}

const env = {
  port: Number(process.env.PORT) || 4000,
  isProduction,
  serviceKey: process.env.WARRANTY_API_KEY,
};

module.exports = env;
