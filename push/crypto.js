/* Web Push (RFC 8291 aes128gcm + RFC 8292 VAPID) with no dependencies.
   Runs on WebCrypto, so the same file works in a Cloudflare Worker and in Node 18+. */

const te = new TextEncoder();
const td = new TextDecoder();

export function b64u(buf) {
  const b = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function b64uDec(str) {
  let s = String(str).replace(/-/g, '+').replace(/_/g, '/');
  while (s.length % 4) s += '=';
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concat() {
  let len = 0;
  for (let i = 0; i < arguments.length; i++) len += arguments[i].length;
  const out = new Uint8Array(len);
  let at = 0;
  for (let i = 0; i < arguments.length; i++) { out.set(arguments[i], at); at += arguments[i].length; }
  return out;
}

async function hmac(keyBytes, dataBytes) {
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', key, dataBytes));
}

export async function generateVapidKeys() {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const priv = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  return { privateJwk: priv, publicKey: b64u(pub) };
}

export async function vapidHeaders(endpoint, keys, subject) {
  const aud = new URL(endpoint).origin;
  const header = { typ: 'JWT', alg: 'ES256' };
  const claims = { aud: aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: subject };
  const input = b64u(te.encode(JSON.stringify(header))) + '.' + b64u(te.encode(JSON.stringify(claims)));
  const key = await crypto.subtle.importKey('jwk', keys.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, te.encode(input)));
  return {
    Authorization: 'vapid t=' + input + '.' + b64u(sig) + ', k=' + keys.publicKey
  };
}

/* Encrypt a push payload for one subscription (single record, rs = 4096). */
export async function encryptPayload(subscription, plaintext) {
  const uaPublic = b64uDec(subscription.keys.p256dh);
  const authSecret = b64uDec(subscription.keys.auth);

  const eph = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, eph.privateKey, 256));

  const prkKey = await hmac(authSecret, ecdh);
  const keyInfo = concat(te.encode('WebPush: info\x00'), uaPublic, asPublic);
  const ikm = await hmac(prkKey, concat(keyInfo, new Uint8Array([1])));

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(te.encode('Content-Encoding: aes128gcm\x00'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, concat(te.encode('Content-Encoding: nonce\x00'), new Uint8Array([1])))).slice(0, 12);

  const record = concat(te.encode(plaintext), new Uint8Array([2]));
  const aes = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, aes, record));

  const rs = new Uint8Array([0, 0, 16, 0]);
  const idlen = new Uint8Array([asPublic.length]);
  return { body: concat(salt, rs, idlen, asPublic, cipher), salt: salt, asPublic: asPublic, cek: cek, nonce: nonce };
}

/* Decrypt, used by the local self-test only. */
export async function decryptForTest(uaPrivateKey, uaPublicRaw, authSecretB64, message) {
  const salt = message.slice(0, 16);
  const idlen = message[20];
  const asPublic = message.slice(21, 21 + idlen);
  const cipher = message.slice(21 + idlen);

  const asKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, uaPrivateKey, 256));

  const prkKey = await hmac(b64uDec(authSecretB64), ecdh);
  const keyInfo = concat(te.encode('WebPush: info\x00'), uaPublicRaw, asPublic);
  const ikm = await hmac(prkKey, concat(keyInfo, new Uint8Array([1])));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(te.encode('Content-Encoding: aes128gcm\x00'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, concat(te.encode('Content-Encoding: nonce\x00'), new Uint8Array([1])))).slice(0, 12);

  const aes = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['decrypt']);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce, tagLength: 128 }, aes, cipher));
  let end = plain.length;
  while (end > 0 && plain[end - 1] === 0) end--;
  return td.decode(plain.slice(0, end - 1));
}

export async function sendPush(subscription, payloadObj, keys, subject, opts) {
  const plaintext = JSON.stringify(payloadObj);
  const { body } = await encryptPayload(subscription, plaintext);
  const headers = await vapidHeaders(subscription.endpoint, keys, subject);
  headers['Content-Encoding'] = 'aes128gcm';
  headers['Content-Type'] = 'application/octet-stream';
  headers['TTL'] = String((opts && opts.ttl) || 86400);
  headers['Urgency'] = (opts && opts.urgency) || 'normal';
  const res = await fetch(subscription.endpoint, { method: 'POST', headers: headers, body: body });
  return { status: res.status, ok: res.ok, text: res.ok ? '' : (await res.text()).slice(0, 300) };
}
