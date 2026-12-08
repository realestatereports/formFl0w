// api/submit.js - POST { answers } from a visitor. Answers are checked against the
// form on the server, and each visitor can send at most 20 responses an hour.
const { redis, getJson, overLimit, clientIp, readBody } = require('../lib/redis.js');
const { checkAnswers, uid } = require('../lib/forms.js');

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Use POST.' });
  try {
    const form = await getJson('formflow:form');
    if (!form || !form.published) return res.status(404).json({ error: 'closed', message: 'This form isn\'t open right now.' });
    const body = readBody(req);
    if (body.website) return res.status(200).json({ ok: true }); // hidden "honeypot" field only bots fill in
    const result = checkAnswers(form, body.answers);
    if (result.error) return res.status(400).json({ error: 'invalid', message: result.error });
    if (await overLimit(`formflow:rate:${clientIp(req)}`, 20, 3600)) {
      return res.status(429).json({ error: 'too_many', message: 'Too many responses from your connection. Please try again later.' });
    }
    const response = { id: uid(), at: new Date().toISOString(), answers: result.answers };
    await redis(['RPUSH', 'formflow:responses', JSON.stringify(response)]);
    res.status(200).json({ ok: true });
  } catch (err) {
    res.status(err.status || 500).json({ error: 'server', message: err.message });
  }
};
