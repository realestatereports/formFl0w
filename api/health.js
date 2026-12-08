// api/health.js - open /api/health to check your setup. It never shows the actual values.
const { isConfigured } = require('../lib/redis.js');
module.exports = function handler(req, res) {
  res.status(200).json({ ok: true, database: isConfigured(), adminPassword: Boolean(process.env.ADMIN_PASSWORD) });
};
