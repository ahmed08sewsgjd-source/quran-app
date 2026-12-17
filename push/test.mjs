import { generateVapidKeys, encryptPayload, decryptForTest, b64u, sendPush } from './crypto.js';

const assert = (c, m) => { if (!c) { console.error('FAIL: ' + m); process.exit(1); } console.log('ok  ' + m); };

// 1) VAPID keys
const keys = await generateVapidKeys();
assert(keys.publicKey.length === 87, 'VAPID public key is a 65-byte P-256 point (' + keys.publicKey.length + ' chars)');

// 2) encrypt/decrypt round trip against a real browser-style subscription
const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
const uaRaw = new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey));
const auth = crypto.getRandomValues(new Uint8Array(16));
const sub = { endpoint: 'https://example.com/push/abc', keys: { p256dh: b64u(uaRaw), auth: b64u(auth) } };
const text = JSON.stringify({ title: 'مسابقة ختمة', body: 'عليك دين لازم تؤديه لربك' });
const { body } = await encryptPayload(sub, text);
const back = await decryptForTest(ua.privateKey, uaRaw, b64u(auth), body);
assert(back === text, 'aes128gcm payload decrypts back to the exact Arabic text');
assert(body.length === 16 + 4 + 1 + 65 + new TextEncoder().encode(text).length + 1 + 16, 'body layout salt|rs|idlen|key|cipher+tag');

// 3) VAPID JWT signature verifies with the public key
const { vapidHeaders } = await import('./crypto.js');
const h = await vapidHeaders('https://fcm.googleapis.com/fcm/send/xyz', keys, 'mailto:test@example.com');
const jwt = h.Authorization.match(/t=([^,]+), k=(.+)/);
const [hdr, clm, sig] = jwt[1].split('.');
const verifyKey = await crypto.subtle.importKey('jwk',
  Object.assign({}, keys.privateJwk, { d: undefined, key_ops: ['verify'], ext: true }),
  { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, verifyKey,
  new Uint8Array(Buffer.from(sig.replace(/-/g, '+').replace(/_/g, '/'), 'base64')),
  new TextEncoder().encode(hdr + '.' + clm));
assert(ok, 'VAPID JWT signature verifies (ES256)');
const claims = JSON.parse(Buffer.from(clm.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString());
assert(claims.aud === 'https://fcm.googleapis.com', 'JWT aud is the push service origin');
assert(claims.exp > Date.now() / 1000, 'JWT exp is in the future');
assert(jwt[2] === keys.publicKey, 'JWT carries the public key (k=)');

// 4) the actual HTTP request shape, echoed back by httpbin
const echo = await fetch('https://httpbin.org/post', {
  method: 'POST',
  headers: Object.assign(await vapidHeaders('https://fcm.googleapis.com/fcm/send/xyz', keys, 'mailto:test@example.com'), {
    'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', 'TTL': '86400'
  }),
  body: body
});
const seen = await echo.json();
assert(seen.headers['Content-Encoding'] === 'aes128gcm', 'request sends Content-Encoding: aes128gcm');
assert(/^vapid t=ey/.test(seen.headers.Authorization || ''), 'request sends a vapid Authorization header');
assert(seen.headers.Ttl === '86400', 'request sends TTL');
assert(String(seen.headers['Content-Length']) === String(body.length), 'body arrives with the encrypted length (' + body.length + ' bytes)');
console.log('\nall local push checks passed');
