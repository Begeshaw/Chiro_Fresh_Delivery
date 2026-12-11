import crypto from 'node:crypto';

/**
 * Chapa Payment Gateway client (Test Mode).
 * Secret keys stay strictly on the server.
 */
export function createChapaClient(fetchImpl = globalThis.fetch) {
  const getConfig = () => ({
    secretKey: process.env.CHAPA_SECRET_KEY || '',
    webhookSecret: process.env.CHAPA_WEBHOOK_SECRET || process.env.CHAPA_SECRET_KEY || '',
    baseUrl: process.env.CHAPA_BASE_URL || 'https://api.chapa.co/v1',
  });

  return {
    isConfigured() {
      const { secretKey } = getConfig();
      return Boolean(secretKey) && !secretKey.includes('your-chapa-test-secret-key');
    },

    /**
     * Verifies Chapa webhook signature using HMAC-SHA256 and timing-safe comparison.
     */
    verifyWebhookSignature(rawBody, headers) {
      const { webhookSecret } = getConfig();
      if (!webhookSecret) return false;

      const xSig = headers['x-chapa-signature'];
      const chapaSig = headers['chapa-signature'];

      if (typeof xSig === 'string' && xSig.length > 0) {
        const expected = crypto
          .createHmac('sha256', webhookSecret)
          .update(rawBody)
          .digest('hex');

        const a = Buffer.from(expected, 'utf8');
        const b = Buffer.from(xSig, 'utf8');
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
          return true;
        }
      }

      if (typeof chapaSig === 'string' && chapaSig.length > 0) {
        const expectedSelf = crypto
          .createHmac('sha256', webhookSecret)
          .update(webhookSecret)
          .digest('hex');

        const a = Buffer.from(expectedSelf, 'utf8');
        const b = Buffer.from(chapaSig, 'utf8');
        if (a.length === b.length && crypto.timingSafeEqual(a, b)) {
          return true;
        }
      }

      return false;
    },

    /**
     * Calls POST /v1/transaction/initialize on Chapa.
     */
    async initializeTransaction(payload) {
      const { secretKey, baseUrl } = getConfig();
      if (!secretKey || secretKey.includes('your-chapa-test-secret-key')) {
        const err = new Error('CHAPA_SECRET_KEY is not configured on the server.');
        err.statusCode = 503;
        throw err;
      }

      const response = await fetchImpl(`${baseUrl}/transaction/initialize`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.status !== 'success') {
        const err = new Error(data.message || 'Chapa payment initialization failed');
        err.statusCode = 502;
        throw err;
      }

      return data;
    },

    /**
     * Calls GET /v1/transaction/verify/:tx_ref on Chapa.
     */
    async verifyTransaction(txRef) {
      const { secretKey, baseUrl } = getConfig();
      if (!secretKey || secretKey.includes('your-chapa-test-secret-key')) {
        const err = new Error('CHAPA_SECRET_KEY is not configured on the server.');
        err.statusCode = 503;
        throw err;
      }

      const response = await fetchImpl(
        `${baseUrl}/transaction/verify/${encodeURIComponent(txRef)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${secretKey}`,
          },
        }
      );

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        const err = new Error(data.message || 'Chapa verification request failed');
        err.statusCode = 502;
        throw err;
      }

      return data;
    },
  };
}
