import { callEdgeFunction, supabase } from '../config/supabaseClient.js';

export async function listDriverDeliveries(driverId) {
  const { data, error } = await supabase
    .from('deliveries')
    .select('*, order:orders(id, order_number, status, payment_method, payment_status, total_amount, delivery_fee, delivery_address, customer_phone, kebele:kebeles(name))')
    .eq('driver_id', driverId)
    .order('assigned_at', { ascending: false });
  if (error) throw new Error(error.message);

  const list = data || [];
  const totalEarnings = list
    .filter((d) => d.status === 'delivered')
    .reduce((sum, d) => sum + Number(d.driver_earning || 0), 0);
  const completedCount = list.filter((d) => d.status === 'delivered').length;
  const activeCount = list.filter((d) => ['assigned', 'picked_up'].includes(d.status)).length;
  return { deliveries: list, summary: { totalEarnings, completedCount, activeCount } };
}

export async function getSuggestedDrivers() {
  try {
    const res = await callEdgeFunction('deliveries', { method: 'GET' });
    return res.drivers || [];
  } catch (err) {
    if (err?.status && err.status !== 404) throw err;
    const [{ data: drivers, error: dErr }, { data: active, error: aErr }] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, full_name, phone, vehicle_type, is_available, kebele_id')
        .eq('role', 'delivery')
        .eq('approval_status', 'approved')
        .eq('is_available', true),
      supabase
        .from('deliveries')
        .select('driver_id')
        .in('status', ['assigned', 'picked_up']),
    ]);
    if (dErr) throw new Error(dErr.message);
    if (aErr) throw new Error(aErr.message);

    const counts = new Map();
    for (const row of active || []) {
      counts.set(row.driver_id, (counts.get(row.driver_id) || 0) + 1);
    }
    return (drivers || [])
      .map((d) => ({ ...d, active_deliveries: counts.get(d.id) || 0 }))
      .sort((a, b) => a.active_deliveries - b.active_deliveries)
      .map((d, idx) => ({ ...d, suggested: idx === 0 }));
  }
}

export async function assignDriverToOrder(orderId, driverId) {
  try {
    return await callEdgeFunction('deliveries', {
      method: 'POST',
      body: { action: 'assign', order_id: orderId, driver_id: driverId },
    });
  } catch (err) {
    if (err?.status && err.status !== 404) throw err;
    const { data, error } = await supabase.rpc('assign_driver_rpc', {
      p_order_id: orderId,
      p_driver_id: driverId,
    });
    if (error) throw new Error(error.message);
    return data;
  }
}

async function driverActionFallback(action, orderId, deliveryCode = null, failureReason = null) {
  const { data, error } = await supabase.rpc('driver_delivery_action_rpc', {
    p_action: action,
    p_order_id: orderId,
    p_delivery_code: deliveryCode,
    p_failure_reason: failureReason,
  });
  if (error) throw new Error(error.message);
  return data;
}

export async function driverConfirmPickup(orderId) {
  try {
    return await callEdgeFunction('deliveries', {
      method: 'POST',
      body: { action: 'pickup', order_id: orderId },
    });
  } catch (err) {
    if (err?.status && err.status !== 404) throw err;
    return driverActionFallback('pickup', orderId);
  }
}

export async function driverMarkOutForDelivery(orderId) {
  try {
    return await callEdgeFunction('deliveries', {
      method: 'POST',
      body: { action: 'out_for_delivery', order_id: orderId },
    });
  } catch (err) {
    if (err?.status && err.status !== 404) throw err;
    return driverActionFallback('out_for_delivery', orderId);
  }
}

export async function driverCompleteDelivery(orderId, deliveryCode) {
  try {
    return await callEdgeFunction('deliveries', {
      method: 'POST',
      body: { action: 'deliver', order_id: orderId, delivery_code: deliveryCode },
    });
  } catch (err) {
    if (err?.status && err.status !== 404) throw err;
    return driverActionFallback('deliver', orderId, deliveryCode, null);
  }
}

export async function driverFailDelivery(orderId, failureReason) {
  try {
    return await callEdgeFunction('deliveries', {
      method: 'POST',
      body: { action: 'fail', order_id: orderId, failure_reason: failureReason },
    });
  } catch (err) {
    if (err?.status && err.status !== 404) throw err;
    return driverActionFallback('fail', orderId, null, failureReason);
  }
}
