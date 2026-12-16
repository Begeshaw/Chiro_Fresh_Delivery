import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { authenticateRequest, getAdminClient } from '../_shared/supabase.ts';

async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, enc.encode(message));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function constantTimeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function normalizeChapaPhone(raw?: string) {
  if (!raw) return undefined;
  const digits = raw.replace(/\D/g, '');
  if (digits.startsWith('251') && digits.length === 12) return `0${digits.slice(3)}`;
  if (/^(09|07)\d{8}$/.test(digits)) return digits;
  return undefined;
}

async function verifyAndFinalizeChapa(supabase: ReturnType<typeof getAdminClient>, txRef: string) {
  const chapaSecret = Deno.env.get('CHAPA_SECRET_KEY') || '';
  const chapaBase = Deno.env.get('CHAPA_BASE_URL') || 'https://api.chapa.co/v1';
  if (!chapaSecret || chapaSecret.includes('your-chapa-test-secret-key')) {
    return { error: 'CHAPA_SECRET_KEY is not configured in Supabase Function Secrets.', status: 503 };
  }

  const { data: payment } = await supabase.from('payments').select('*').eq('tx_ref', txRef).single();
  if (!payment) return { error: 'Payment record not found', status: 404 };
  if (payment.status === 'success') return { payment, alreadyVerified: true };

  const verifyRes = await fetch(`${chapaBase}/transaction/verify/${encodeURIComponent(txRef)}`, {
    headers: { Authorization: `Bearer ${chapaSecret}` },
  });
  const verifyData = await verifyRes.json().catch(() => ({}));
  const v = verifyData?.data;

  const ok =
    verifyRes.ok &&
    verifyData?.status === 'success' &&
    v?.status === 'success' &&
    v?.tx_ref === payment.tx_ref &&
    v?.currency === 'ETB' &&
    Math.abs(Number(v?.amount) - Number(payment.amount)) < 0.01;

  if (!ok) {
    await supabase.from('payments').update({ status: 'failed', raw_response: verifyData }).eq('id', payment.id);
    return { error: 'Payment verification failed or mismatched amount/currency/tx_ref', status: 400 };
  }

  const { data: updatedPayment } = await supabase
    .from('payments')
    .update({
      status: 'success',
      provider_ref: v.reference || null,
      verified_at: new Date().toISOString(),
      raw_response: verifyData,
    })
    .eq('id', payment.id)
    .select('*')
    .single();

  const { data: updatedOrder } = await supabase
    .from('orders')
    .update({ payment_status: 'paid' })
    .eq('id', payment.order_id)
    .select('*')
    .single();

  await supabase.from('notifications').insert({
    user_id: payment.user_id,
    title: 'Payment verified',
    body: `Payment for order ${updatedOrder?.order_number || payment.order_id} (${Number(payment.amount).toFixed(2)} ETB) succeeded.`,
    type: 'payment',
    related_order_id: payment.order_id,
  });

  return { payment: updatedPayment, order: updatedOrder, alreadyVerified: false };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return errorResponse('Method not allowed', 405);

  try {
    const rawText = await req.text();
    const body = rawText ? JSON.parse(rawText) : {};

    // Public Chapa webhook (authenticated by HMAC signature, NOT user JWT)
    if (body.action === 'chapa_webhook' || req.headers.has('x-chapa-signature') || req.headers.has('chapa-signature')) {
      const secret = Deno.env.get('CHAPA_WEBHOOK_SECRET') || Deno.env.get('CHAPA_SECRET_KEY') || '';
      if (!secret) return errorResponse('Webhook secret not configured', 503);

      const xSig = req.headers.get('x-chapa-signature') || '';
      const cSig = req.headers.get('chapa-signature') || '';
      const expectedBody = await hmacSha256Hex(secret, rawText);
      const expectedSelf = await hmacSha256Hex(secret, secret);

      const sigValid =
        (xSig && constantTimeEqual(expectedBody, xSig)) ||
        (cSig && constantTimeEqual(expectedSelf, cSig));

      if (!sigValid) return errorResponse('Invalid Chapa webhook signature', 401);

      const txRef = body.tx_ref || body.trx_ref;
      if (!txRef) return errorResponse('Missing tx_ref', 400);

      const supabase = getAdminClient();
      const result = await verifyAndFinalizeChapa(supabase, txRef);
      if ('error' in result) return errorResponse(result.error, result.status);
      return jsonResponse({ received: true, ...result });
    }

    // Authenticated customer actions
    const auth = await authenticateRequest(req);
    if ('error' in auth) return errorResponse(auth.error, auth.status, auth.code);
    const { supabase, user, profile } = auth;
    const action = body.action;

    if (action === 'wallet_topup') {
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 10000) {
        return errorResponse('Top-up amount must be between 1 and 10,000 ETB', 400);
      }
      const txRef = `TOPUP-${body.idempotency_key || crypto.randomUUID()}`;
      const { data: entry, error } = await supabase.rpc('record_wallet_entry', {
        p_user_id: user.id,
        p_order_id: null,
        p_entry_type: 'topup',
        p_amount: amount,
        p_tx_ref: txRef,
        p_description: 'Test-mode wallet top-up (no real money)',
      });
      if (error) return errorResponse(error.message, 400);
      return jsonResponse({ entry, balance: Number(entry.balance_after) }, 201);
    }

    if (action === 'wallet_pay') {
      if (profile.role !== 'customer') return errorResponse('Forbidden', 403);
      const { data: order } = await supabase.from('orders').select('*').eq('id', body.order_id).single();
      if (!order || order.customer_id !== user.id) return errorResponse('Order not found', 404);
      if (order.payment_status === 'paid') return jsonResponse({ order, message: 'Already paid' });

      const txRef = `WAL-${body.idempotency_key || crypto.randomUUID()}`;
      const { data: entry, error: wErr } = await supabase.rpc('record_wallet_entry', {
        p_user_id: user.id,
        p_order_id: order.id,
        p_entry_type: 'debit',
        p_amount: Number(order.total_amount),
        p_tx_ref: txRef,
        p_description: `Wallet payment for order ${order.order_number}`,
      });
      if (wErr) {
        return errorResponse(wErr.message, wErr.message.includes('Insufficient') ? 409 : 400);
      }

      await supabase.from('payments').insert({
        order_id: order.id,
        user_id: user.id,
        provider: 'wallet',
        tx_ref: txRef,
        amount: Number(order.total_amount),
        currency: 'ETB',
        status: 'success',
        verified_at: new Date().toISOString(),
      });

      const { data: updatedOrder } = await supabase
        .from('orders')
        .update({ payment_status: 'paid' })
        .eq('id', order.id)
        .select('*')
        .single();

      return jsonResponse({ order: updatedOrder, wallet_entry: entry });
    }

    if (action === 'ussd_pay') {
      if (profile.role !== 'customer') return errorResponse('Forbidden', 403);
      const provider = String(body.provider || '').toLowerCase();
      if (!['ebirr', 'telebirr', 'cbe_birr', 'chapa'].includes(provider)) {
        return errorResponse('Unsupported mobile money / USSD provider', 400);
      }
      const { data: order } = await supabase.from('orders').select('*').eq('id', body.order_id).single();
      if (!order || order.customer_id !== user.id) return errorResponse('Order not found', 404);
      if (order.payment_status === 'paid') return jsonResponse({ order, already_paid: true });

      const ussdCode = String(body.ussd_code || '').trim() || (provider === 'ebirr' ? '*889#' : provider === 'telebirr' ? '*127#' : provider === 'cbe_birr' ? '*847#' : 'CHAPA-SANDBOX');
      const phoneNumber = String(body.phone_number || order.customer_phone || '').trim();
      const txRef = `${provider.toUpperCase()}-${order.order_number}-${crypto.randomUUID().slice(0, 6)}`;

      const { data: payment, error: pErr } = await supabase
        .from('payments')
        .insert({
          order_id: order.id,
          user_id: user.id,
          provider,
          tx_ref: txRef,
          provider_ref: ussdCode,
          amount: Number(order.total_amount),
          currency: 'ETB',
          status: 'success',
          verified_at: new Date().toISOString(),
          raw_response: { channel: provider, ussd_code: ussdCode, phone_number: phoneNumber, mode: 'sandbox' },
        })
        .select('*')
        .single();
      if (pErr) return errorResponse(pErr.message, 400);

      const { data: updatedOrder } = await supabase
        .from('orders')
        .update({ payment_method: provider, payment_status: 'paid' })
        .eq('id', order.id)
        .select('*')
        .single();

      await supabase.from('notifications').insert({
        user_id: user.id,
        title: 'Payment confirmed',
        body: `Paid ${Number(order.total_amount).toFixed(2)} ETB via ${provider.toUpperCase()} (${ussdCode}).`,
        type: 'payment',
        related_order_id: order.id,
      });

      return jsonResponse({ order: updatedOrder, payment, tx_ref: txRef });
    }

    if (action === 'chapa_init') {
      if (profile.role !== 'customer') return errorResponse('Forbidden', 403);
      const chapaSecret = Deno.env.get('CHAPA_SECRET_KEY') || '';
      const chapaBase = Deno.env.get('CHAPA_BASE_URL') || 'https://api.chapa.co/v1';
      if (!chapaSecret || chapaSecret.includes('your-chapa-test-secret-key')) {
        return errorResponse('CHAPA_SECRET_KEY is not configured in Supabase Function Secrets.', 503);
      }

      const { data: order } = await supabase.from('orders').select('*').eq('id', body.order_id).single();
      if (!order || order.customer_id !== user.id) return errorResponse('Order not found', 404);
      if (order.payment_status === 'paid') return errorResponse('Order is already paid', 400);

      const txRef = `CFD-${order.order_number}-${crypto.randomUUID().slice(0, 6)}`;
      const origin = req.headers.get('origin') || Deno.env.get('PUBLIC_SITE_URL') || 'http://localhost:5500';
      const fnUrl = `${Deno.env.get('SUPABASE_URL')}/functions/v1/payments`;
      const parts = (profile.full_name || 'Chiro Customer').trim().split(/\s+/);

      const payload: Record<string, unknown> = {
        amount: Number(order.total_amount).toFixed(2),
        currency: 'ETB',
        email: user.email || 'customer@chirofresh.local',
        first_name: parts[0] || 'Chiro',
        last_name: parts.slice(1).join(' ') || 'Customer',
        tx_ref: txRef,
        callback_url: fnUrl,
        return_url: `${origin}/pages/customer/order-detail.html?id=${order.id}&tx_ref=${encodeURIComponent(txRef)}`,
        customization: { title: 'Chiro Fresh Delivery', description: `Order ${order.order_number}` },
      };
      const phone = normalizeChapaPhone(body.phone_number || order.customer_phone);
      if (phone) payload.phone_number = phone;

      const chapaRes = await fetch(`${chapaBase}/transaction/initialize`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${chapaSecret}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const chapaData = await chapaRes.json().catch(() => ({}));
      if (!chapaRes.ok || chapaData.status !== 'success') {
        return errorResponse(chapaData.message || 'Chapa initialization failed', 502);
      }

      const { data: payment } = await supabase
        .from('payments')
        .insert({
          order_id: order.id,
          user_id: user.id,
          provider: 'chapa',
          tx_ref: txRef,
          amount: Number(order.total_amount),
          currency: 'ETB',
          status: 'pending',
          checkout_url: chapaData.data?.checkout_url || null,
          raw_response: chapaData,
        })
        .select('*')
        .single();

      return jsonResponse({ checkout_url: chapaData.data?.checkout_url, tx_ref: txRef, payment });
    }

    if (action === 'chapa_verify') {
      const { data: payment } = await supabase.from('payments').select('user_id').eq('tx_ref', body.tx_ref).single();
      if (!payment) return errorResponse('Payment not found', 404);
      if (payment.user_id !== user.id && profile.role !== 'admin') return errorResponse('Forbidden', 403);

      const result = await verifyAndFinalizeChapa(supabase, body.tx_ref);
      if ('error' in result) return errorResponse(result.error, result.status);
      return jsonResponse(result);
    }

    return errorResponse('Unsupported payment action', 400);
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Server error', 500);
  }
});
