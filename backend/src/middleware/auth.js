const crypto = require('crypto');

function verifySignature(req, res, next) {
  const signatureHeader = req.headers['x-hub-signature-256'];
  const secret = process.env.WEBHOOK_SECRET;

  if (!secret) {
    console.error('WEBHOOK_SECRET is not configured.');
    return res.status(500).json({ error: 'Server configuration error.' });
  }

  if (!signatureHeader) {
    return res.status(403).json({ error: 'Missing signature header.' });
  }

  const parts = signatureHeader.split('=');
  if (parts.length !== 2 || parts[0] !== 'sha256') {
    return res.status(403).json({ error: 'Invalid signature format.' });
  }

  const signature = parts[1];
  const payload = req.rawBody ? req.rawBody.toString() : '';

  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(payload);
  const digest = hmac.digest('hex');

  // Time-safe comparison to prevent timing attacks
  try {
    if (crypto.timingSafeEqual(Buffer.from(signature, 'hex'), Buffer.from(digest, 'hex'))) {
      return next();
    }
  } catch (err) {
    // Catch length mismatches or formatting errors
  }

  return res.status(403).json({ error: 'Invalid signature.' });
}

module.exports = { verifySignature };
