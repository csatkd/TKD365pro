// Defence in depth for Node-based tests. Browser requests are separately
// intercepted by Playwright. Never use this guard for installs or audit.
import net from 'node:net';
import { syncBuiltinESMExports } from 'node:module';

export function isLoopbackHost(value) {
  if (typeof value !== 'string') return false;
  const host = value.toLowerCase().replace(/^\[|\]$/g,'');
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '::ffff:127.0.0.1';
}

const originalFetch = globalThis.fetch;
if (typeof originalFetch === 'function') {
  globalThis.fetch = function(input, init) {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url);
    if (!['http:','https:'].includes(url.protocol) || !isLoopbackHost(url.hostname)) {
      return Promise.reject(new Error('Quality test blocked non-loopback fetch'));
    }
    // Never follow an HTTP response to an external origin.
    return originalFetch.call(this,input,{...init,redirect:'error'});
  };
}

const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function(...args) {
  // net.createConnection calls Socket.connect with a normalized array; direct
  // callers can use options or port, host. Unix sockets are not allowed.
  const values = Array.isArray(args[0]) ? args[0] : args;
  const first = values[0];
  const host = typeof first === 'object' && first !== null
    ? (first.path ? null : first.host ?? 'localhost')
    : typeof first === 'number' ? (typeof values[1] === 'string' ? values[1] : 'localhost') : null;
  if (!isLoopbackHost(host)) throw new Error('Quality test blocked non-loopback socket');
  return connect.apply(this,args);
};
syncBuiltinESMExports();
