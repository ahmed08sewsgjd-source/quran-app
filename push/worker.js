import { sendPush } from './crypto.js';

function json(obj, cors, status) {
  return new Response(JSON.stringify(obj), {
    status: status || 200,
    headers: Object.assign({ 'Content-Type': 'application/json' }, cors || {})
  });
}

async function sha256hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
}

function cairoDate() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false
  }).formatToParts(new Date());
  const get = function (t) { return parts.find(function (p) { return p.type === t; }).value; };
  return { date: get('year') + '-' + get('month') + '-' + get('day'), hour: parseInt(get('hour'), 10) };
}

async function sendAll(env) {
  const now = cairoDate();
  const want = env.REMIND_HOUR ? parseInt(env.REMIND_HOUR, 10) : 20;
  if (env.ENFORCE_HOUR !== '0' && now.hour !== want) return { skipped: true, cairoHour: now.hour, cairoDate: now.date };
  const keys = { privateJwk: JSON.parse(env.VAPID_PRIVATE_JWK), publicKey: env.VAPID_PUBLIC };
  const list = await env.SUBS.list({ prefix: 'sub:' });
  const out = { sent: 0, gone: 0, failed: 0, details: [] };
  for (const k of list.keys) {
    const raw = await env.SUBS.get(k.name);
    if (!raw) continue;
    const rec = JSON.parse(raw);
    if (rec.doneDate === now.date) continue;
    const payload = {
      title: env.REMIND_TITLE || 'مسابقة ختمة',
      body: env.REMIND_BODY || 'عليك دين لازم تؤديه لربك',
      url: env.APP_URL || './'
    };
    try {
      const r = await sendPush(rec.subscription, payload, keys, env.VAPID_SUBJECT || 'mailto:noreply@example.com');
      if (r.ok) out.sent++;
      else if (r.status === 404 || r.status === 410) { await env.SUBS.delete(k.name); out.gone++; }
      else { out.failed++; out.details.push({ status: r.status, error: r.text }); }
    } catch (e) {
      out.failed++;
      out.details.push({ error: String(e && e.message || e) });
    }
  }
  return out;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = {
      'Access-Control-Allow-Origin': env.ALLOW_ORIGIN || '*',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, X-Push-Token'
    };
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });

    if (url.pathname === '/vapid') return json({ publicKey: env.VAPID_PUBLIC }, cors);

    if (url.pathname === '/subscribe' && request.method === 'POST') {
      let body;
      try { body = await request.json(); } catch (e) { return json({ ok: false, error: 'bad json' }, cors, 400); }
      const sub = body && body.subscription;
      if (!sub || !sub.endpoint || !sub.keys || !sub.keys.p256dh || !sub.keys.auth) {
        return json({ ok: false, error: 'bad subscription' }, cors, 400);
      }
      const id = 'sub:' + (await sha256hex(sub.endpoint));
      await env.SUBS.put(id, JSON.stringify({
        subscription: sub,
        name: String(body.name || '').slice(0, 60),
        perDay: parseInt(body.perDay, 10) || 0,
        added: new Date().toISOString()
      }));
      return json({ ok: true }, cors);
    }

    if (url.pathname === '/state' && request.method === 'POST') {
      let body;
      try { body = await request.json(); } catch (e) { return json({ ok: false }, cors, 400); }
      if (!body || !body.endpoint) return json({ ok: false }, cors, 400);
      const id = 'sub:' + (await sha256hex(body.endpoint));
      const raw = await env.SUBS.get(id);
      if (raw) {
        const rec = JSON.parse(raw);
        rec.doneDate = String(body.doneDate || '');
        await env.SUBS.put(id, JSON.stringify(rec));
      }
      return json({ ok: true }, cors);
    }

    if (url.pathname === '/unsubscribe' && request.method === 'POST') {
      let body;
      try { body = await request.json(); } catch (e) { return json({ ok: false }, cors, 400); }
      if (!body || !body.endpoint) return json({ ok: false }, cors, 400);
      await env.SUBS.delete('sub:' + (await sha256hex(body.endpoint)));
      return json({ ok: true }, cors);
    }

    if (url.pathname === '/send' && request.method === 'POST') {
      if (!env.PUSH_TOKEN || request.headers.get('x-push-token') !== env.PUSH_TOKEN) return json({ ok: false }, cors, 403);
      return json(Object.assign({ ok: true }, await sendAll(env)), cors);
    }

    if (url.pathname === '/count') {
      const list = await env.SUBS.list({ prefix: 'sub:' });
      return json({ count: list.keys.length }, cors);
    }

    return new Response('quran recited push endpoint', { headers: cors });
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(sendAll(env));
  }
};
