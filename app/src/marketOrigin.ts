export function backendOrigin(raw: string): string {
  if (!raw.trim()) return '';
  try {
    const u = new URL(raw.trim());
    const local = u.protocol === 'http:' && u.hostname === '127.0.0.1' && !!u.port;
    if ((u.protocol === 'https:' || local) && u.hostname && !u.username && !u.password &&
        u.pathname === '/' && !u.search && !u.hash) return u.origin;
  } catch {}
  throw Error('Enter an HTTPS Worker origin or a local loopback server.');
}
