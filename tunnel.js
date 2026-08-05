const localtunnel = require('localtunnel');

(async () => {
  const tunnel = await localtunnel({ port: 3000, subdomain: 'bancolombia-ultra' });
  console.log('TUNNEL_URL=' + tunnel.url);
  tunnel.on('close', () => {});
})();
