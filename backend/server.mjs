import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createProxy } from './worker.mjs';

// The .env lives next to the server even when started from the project root.
try {
  process.loadEnvFile(fileURLToPath(new URL('.env', import.meta.url)));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
const handle = createProxy({ apiKey: process.env.COINGECKO_API_KEY });
const port = Number(process.env.PORT || 8787);
createServer(async (incoming, outgoing) => {
  // Prefix a fixed local origin. Host and incoming headers never reach upstream.
  const path = incoming.url?.startsWith('/') ? incoming.url : '/';
  const request = new Request('http://localhost' + path, { method: incoming.method === 'GET' ? 'GET' : 'POST' });
  const response = await handle(request);
  outgoing.writeHead(response.status, Object.fromEntries(response.headers));
  outgoing.end(await response.text());
}).listen(port, '127.0.0.1', () => {
  console.log('PoolHandover proxy listening on http://127.0.0.1:' + port);
});
