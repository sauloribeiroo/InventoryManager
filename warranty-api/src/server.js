const app = require('./app');
const env = require('./config/env');

app.listen(env.port, () => {
  console.log(`WarrantyAPI rodando em http://localhost:${env.port}`);
});
