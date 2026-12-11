import crypto from 'node:crypto';
import { getSupabaseAdmin } from '../services/supabaseAdmin.js';
import { createChapaClient } from '../services/chapaService.js';
import {
  initChapaSchema,
  walletPaySchema,
} from '../validators/paymentValidators.js';

/**
 * Normalizes +2519xxxxxxxx or 09xxxxxxxx into Chapa's 10-digit 09/07 format.
 */
function normalizeChapaPhone(rawPhone) {
  if (!rawPhone) return undefined;
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.startsWith('251') && digits.length === 12) {
    return `0${digits.slice(3)}`;
  }
  if (/^(09|07)\d{8}$/.test(digits)) {
    return digits;
  }
  return undefined;
}

/**
 * Shared server-side verification flow against Chapa /verify endpoint.
 * Never trusts return_url; checks amount, currency (ETB), and tx_ref.
 */
async function verifyAndFinalizeChapaPayment(supabase, chapa, txRef) {
  const { data: payment, error: payErr } = await supabase
    .from('payments')
    .select('*')
    .eq('tx_ref', txRef)
    .single();

  if (payErr || !payment) {
    const err = new Error('Payment record not found');
    err.statusCode = 404;
    throw err;
  }

  if (payment.status === 'success') {
    return { payment, alreadyVerified: true };
  }

  const verifyResult = await chapa.verifyTransaction(txRef);
  const vData = verifyResult?.data;

  const amountMatches =
    vData &&
    Math.abs(Number(vData.amount) - Number(payment.amount)) < 0.01;
  const currencyMatches = vData?.currency === 'ETB' && vData?.currency === payment.currency;
  const txRefMatches = vData?.tx_ref === payment.tx_ref;
  const statusSucceeded =
    verifyResult?.status === 'success' && vData?.status === 'success';

  if (!statusSucceeded || !amountMatches || !currencyMatches || !txRefMatches) {
    await supabase
      .from('payments')
      .update({
        status: 'failed',
        raw_response: verifyResult,
      })
      .eq('id', payment.id);

    const err = new Error('Payment verification failed or mismatched amount/currency/tx_ref');
    err.statusCode = 400;
    throw err;
  }

  const verifiedAt = new Date().toISOString();
  const { data: updatedPayment, error: updPayErr } = await supabase
    .from('payments')
    .update({
      status: 'success',
      provider_ref: vData.reference || null,
      verified_at: verifiedAt,
      raw_response: verifyResult,
    })
    .eq('id', payment.id)
    .select('*')
    .single();

  if (updPayErr) throw updPayErr;

  const { data: updatedOrder, error: updOrdErr } = await supabase
    .from('orders')
    .update({ payment_status: 'paid' })
    .eq('id', payment.order_id)
    .select('*')
    .single();

  if (updOrdErr) throw updOrdErr;

  await supabase.from('notifications').insert({
    user_id: payment.user_id,
    title: 'Payment verified',
    body: `Payment for order ${updatedOrder?.order_number || payment.order_id} (${Number(payment.amount).toFixed(2)} ETB) succeeded.`,
    type: 'payment',
    related_order_id: payment.order_id,
  });

  return { payment: updatedPayment, order: updatedOrder, alreadyVerified: false };
}

/**
 * Payment controllers (Chapa test mode & Test Wallet).
 */
export function createPaymentController(
  getClient = getSupabaseAdmin,
  chapa = createChapaClient()
) {
  return {
    /**
     * POST /api/payments/chapa/initialize (Customer)
     */
    async initializeChapa(req, res, next) {
      try {
        const parsed = initChapaSchema.parse(req.body);
        const supabase = getClient();

        const { data: order, error: ordErr } = await supabase
          .from('orders')
          .select('*')
          .eq('id', parsed.order_id)
          .single();

        if (ordErr || !order) {
          return res.status(404).json({ error: 'Order not found' });
        }
        if (order.customer_id !== req.user.id) {
          return res.status(403).json({ error: 'Forbidden: you can only pay for your own order' });
        }
        if (order.payment_status === 'paid') {
          return res.status(400).json({ error: 'This order is already paid' });
        }
        if (!['pending', 'confirmed'].includes(order.status)) {
          return res.status(400).json({ error: 'Cannot pay for an order in this status' });
        }

        const txRef = `CFD-${order.order_number}-${crypto.randomBytes(3).toString('hex')}`;
        const clientBase = (process.env.CLIENT_URL || 'http://localhost:5173').split(',')[0].trim();
        const serverBase =
          process.env.SERVER_PUBLIC_URL || `http://localhost:${process.env.PORT || 5000}`;

        const nameParts = (req.profile.full_name || 'Chiro Customer').trim().split(/\s+/);
        const firstName = nameParts[0] || 'Chiro';
        const lastName = nameParts.slice(1).join(' ') || 'Customer';

        const initPayload = {
          amount: Number(order.total_amount).toFixed(2),
          currency: 'ETB',
          email: req.user.email || 'customer@chirofresh.local',
          first_name: firstName,
          last_name: lastName,
          tx_ref: txRef,
          callback_url: `${serverBase}/api/payments/chapa/webhook`,
          return_url: `${clientBase}/orders/${order.id}?payment=returned&tx_ref=${encodeURIComponent(txRef)}`,
          customization: {
            title: 'Chiro Fresh Delivery',
            description: `Order ${order.order_number}`,
          },
        };

        const phone = parsed.phone_number || normalizeChapaPhone(order.customer_phone);
        if (phone) {
          initPayload.phone_number = phone;
        }

        const chapaRes = await chapa.initializeTransaction(initPayload);
        const checkoutUrl = chapaRes?.data?.checkout_url;

        const { data: payment, error: payErr } = await supabase
          .from('payments')
          .insert({
            order_id: order.id,
            user_id: req.user.id,
            provider: 'chapa',
            tx_ref: txRef,
            amount: Number(order.total_amount),
            currency: 'ETB',
            status: 'pending',
            checkout_url: checkoutUrl || null,
            raw_response: chapaRes,
          })
          .select('*')
          .single();

        if (payErr) return next(payErr);

        return res.status(200).json({
          checkout_url: checkoutUrl,
          tx_ref: txRef,
          payment,
        });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * POST /api/payments/chapa/webhook (Public webhook from Chapa)
     * Verifies HMAC signature, then calls Chapa /verify before marking paid.
     */
    async chapaWebhook(req, res, next) {
      try {
        const rawBody = req.rawBody || JSON.stringify(req.body || {});
        if (!chapa.verifyWebhookSignature(rawBody, req.headers)) {
          return res.status(401).json({ error: 'Invalid Chapa webhook signature' });
        }

        const txRef = req.body?.tx_ref || req.body?.trx_ref;
        if (!txRef) {
          return res.status(400).json({ error: 'Missing tx_ref in webhook payload' });
        }

        const supabase = getClient();
        const result = await verifyAndFinalizeChapaPayment(supabase, chapa, txRef);
        return res.status(200).json({ received: true, payment: result.payment });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * POST /api/payments/chapa/verify/:tx_ref (Customer check after return URL)
     * Still queries Chapa's /verify endpoint — never trusts the return URL alone.
     */
    async verifyChapaPayment(req, res, next) {
      try {
        const { tx_ref: txRef } = req.params;
        const supabase = getClient();

        const { data: payment } = await supabase
          .from('payments')
          .select('id, user_id')
          .eq('tx_ref', txRef)
          .single();

        if (!payment) {
          return res.status(404).json({ error: 'Payment not found' });
        }
        if (payment.user_id !== req.user.id && req.profile.role !== 'admin') {
          return res.status(403).json({ error: 'Forbidden' });
        }

        const result = await verifyAndFinalizeChapaPayment(supabase, chapa, txRef);
        return res.status(200).json(result);
      } catch (err) {
        return next(err);
      }
    },

    /**
     * POST /api/payments/wallet (Customer pays order from test-mode wallet ledger)
     */
    async payWithWallet(req, res, next) {
      try {
        const parsed = walletPaySchema.parse(req.body);
        const supabase = getClient();

        const { data: order, error: ordErr } = await supabase
          .from('orders')
          .select('*')
          .eq('id', parsed.order_id)
          .single();

        if (ordErr || !order) {
          return res.status(404).json({ error: 'Order not found' });
        }
        if (order.customer_id !== req.user.id) {
          return res.status(403).json({ error: 'Forbidden: you can only pay for your own order' });
        }
        if (order.payment_status === 'paid') {
          return res.status(200).json({ message: 'Order is already paid', order });
        }
        if (!['pending', 'confirmed'].includes(order.status)) {
          return res.status(400).json({ error: 'Cannot pay for an order in this status' });
        }

        const txRef = `WAL-${parsed.idempotency_key}`;
        const { data: entry, error: walletErr } = await supabase.rpc('record_wallet_entry', {
          p_user_id: req.user.id,
          p_order_id: order.id,
          p_entry_type: 'debit',
          p_amount: Number(order.total_amount),
          p_tx_ref: txRef,
          p_description: `Wallet payment for order ${order.order_number}`,
        });

        if (walletErr) {
          const msg = walletErr.message || 'Wallet payment failed';
          const status = msg.includes('Insufficient wallet balance') ? 409 : 400;
          return res.status(status).json({ error: msg });
        }

        await supabase.from('payments').insert({
          order_id: order.id,
          user_id: req.user.id,
          provider: 'wallet',
          tx_ref: txRef,
          amount: Number(order.total_amount),
          currency: 'ETB',
          status: 'success',
          verified_at: new Date().toISOString(),
        });

        const { data: updatedOrder, error: updErr } = await supabase
          .from('orders')
          .update({ payment_status: 'paid' })
          .eq('id', order.id)
          .select('*')
          .single();

        if (updErr) return next(updErr);

        return res.status(200).json({
          order: updatedOrder,
          wallet_entry: entry,
        });
      } catch (err) {
        return next(err);
      }
    },
  };
}
