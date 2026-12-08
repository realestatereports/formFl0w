// api/form.js - GET: the published form, for visitors.
const { getJson } = require('../lib/redis.js');
const { publicForm } = require('../lib/forms.js');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Use GET.' });
  try {
    const form = await getJson('formflow:form');
    res.setHeader('Cache-Control', 'no-store');
    if (!form || !form.published || !form.questions.length) return res.status(404).json({ error: 'closed', message: 'This form isn\'t open right now.' });
    res.status(200).json(publicForm(form));
  } catch (err) {
    res.status(err.status || 500).json({ error: 'server', message: err.message });
  }
};
