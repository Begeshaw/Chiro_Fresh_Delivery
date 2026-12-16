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
  const res = await callEdgeFunction('deliveries', { method: 'GET' });
  return res.drivers || [];
}

export async function assignDriverToOrder(orderId, driverId) {
  return callEdgeFunction('deliveries', {
    method: 'POST',
    body: { action: 'assign', order_id: orderId, driver_id: driverId },
  });
}

export async function driverConfirmPickup(orderId) {
  return callEdgeFunction('deliveries', {
    method: 'POST',
    body: { action: 'pickup', order_id: orderId },
  });
}

export async function driverMarkOutForDelivery(orderId) {
  return callEdgeFunction('deliveries', {
    method: 'POST',
    body: { action: 'out_for_delivery', order_id: orderId },
  });
}

export async function driverCompleteDelivery(orderId, deliveryCode) {
  return callEdgeFunction('deliveries', {
    method: 'POST',
    body: { action: 'deliver', order_id: orderId, delivery_code: deliveryCode },
  });
}

export async function driverFailDelivery(orderId, failureReason) {
  return callEdgeFunction('deliveries', {
    method: 'POST',
    body: { action: 'fail', order_id: orderId, failure_reason: failureReason },
  });
}
