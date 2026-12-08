// api/admin.js - POST { password, action, payload } for the form owner.
// Actions: login, getForm, saveForm, getResponses, deleteResponse.
// The password (ADMIN_PASSWORD in Vercel) is only ever checked here, on the server.
const crypto = require('crypto');
const { redis, getJson, setJson, overLimit, clientIp, readBody } = require('../lib/redis.js');
const { emptyForm, cleanForm } = require('../lib/forms.js');

function samePassword(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

async function readResponses() {
  const raw = (await redis(['LRANGE', 'formflow:responses', '0', '4999'])) || [];
  return raw.map((r) => { try { return JSON.parse(r); } catch (e) { return null; } }).filter(Boolean);
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
  if (!process.env.ADMIN_PASSWORD) return res.status(500).json({ error: 'not_configured', message: 'Add ADMIN_PASSWORD in Vercel -> Settings -> Environment Variables, then redeploy.' });
  const { password, action, payload } = readBody(req);
  try {
    const failKey = `formflow:fails:${clientIp(req)}`;
    if (Number(await redis(['GET', failKey])) >= 10) return res.status(429).json({ error: 'too_many', message: 'Too many wrong passwords. Try again in 15 minutes.' });
    if (!password || !samePassword(password, process.env.ADMIN_PASSWORD)) {
      await overLimit(failKey, 10, 900);
      return res.status(401).json({ error: 'wrong_password', message: 'That password isn\'t right.' });
    }

    switch (action) {
      case 'login':
        return res.status(200).json({ ok: true });
      case 'getForm':
        return res.status(200).json({ form: (await getJson('formflow:form')) || emptyForm() });
      case 'saveForm': {
        const form = cleanForm(payload && payload.form);
        await setJson('formflow:form', form);
        return res.status(200).json({ form });
      }
      case 'getResponses':
        return res.status(200).json({ responses: await readResponses() });
      case 'deleteResponse': {
        const id = payload && payload.id;
        const list = (await redis(['LRANGE', 'formflow:responses', '0', '-1'])) || [];
        const match = list.find((r) => { try { return JSON.parse(r).id === id; } catch (e) { return false; } });
        if (match) await redis(['LREM', 'formflow:responses', '1', match]);
        return res.status(200).json({ ok: true });
      }
      default:
        return res.status(400).json({ error: 'Unknown action.' });
    }
  } catch (err) {
    res.status(err.status || 500).json({ error: 'server', message: err.message });
  }
};
