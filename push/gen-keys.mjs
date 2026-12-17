import { generateVapidKeys } from './crypto.js';
const k = await generateVapidKeys();
console.log('VAPID_PUBLIC=' + k.publicKey);
console.log('VAPID_PRIVATE_JWK=' + JSON.stringify(k.privateJwk));
