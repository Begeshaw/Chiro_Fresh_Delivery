import { callEdgeFunction, supabase } from '../config/supabaseClient.js';

export async function getWalletData(userId) {
  const { data, error } = await supabase
    .from('wallet_entries')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(30);
  if (error) throw new Error(error.message);
  const entries = data || [];
  const balance = entries.length ? Number(entries[0].balance_after) : 0;
  return { balance, entries };
}

export async function topupTestWallet(amount, idempotencyKey) {
  return callEdgeFunction('payments', {
    method: 'POST',
    body: { action: 'wallet_topup', amount: Number(amount), idempotency_key: idempotencyKey },
  });
}

export async function payOrderWithWallet(orderId, idempotencyKey) {
  return callEdgeFunction('payments', {
    method: 'POST',
    body: { action: 'wallet_pay', order_id: orderId, idempotency_key: idempotencyKey },
  });
}

export async function initializeChapaPayment(orderId, phoneNumber) {
  return callEdgeFunction('payments', {
    method: 'POST',
    body: { action: 'chapa_init', order_id: orderId, phone_number: phoneNumber },
  });
}

export async function verifyChapaPayment(txRef) {
  return callEdgeFunction('payments', {
    method: 'POST',
    body: { action: 'chapa_verify', tx_ref: txRef },
  });
}

export async function completeUssdPayment(orderId, provider, phoneNumber, ussdCode) {
  try {
    return await callEdgeFunction('payments', {
      method: 'POST',
      body: { action: 'ussd_pay', order_id: orderId, provider, phone_number: phoneNumber, ussd_code: ussdCode },
    });
  } catch (err) {
    if (err?.status && err.status !== 404) throw err;
    const { data, error } = await supabase.rpc('complete_mobile_payment_rpc', {
      p_order_id: orderId,
      p_provider: provider,
      p_phone_number: phoneNumber,
      p_ussd_code: ussdCode,
    });
    if (error) throw new Error(error.message);
    return data;
  }
}

export async function listMyPayments(userId) {
  const { data, error } = await supabase
    .from('payments')
    .select('*, order:orders(order_number)')
    .eq('user_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data || [];
}
