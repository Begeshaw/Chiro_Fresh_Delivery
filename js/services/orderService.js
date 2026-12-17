import { callEdgeFunction, supabase } from '../config/supabaseClient.js';

export async function placeOrder(payload) {
  try {
    return await callEdgeFunction('orders', { method: 'POST', body: { action: 'create', ...payload } });
  } catch (err) {
    if (err?.status && err.status !== 404) throw err;
    const { data, error } = await supabase.rpc('place_customer_order_rpc', {
      p_kebele_id: payload.kebele_id,
      p_delivery_address: payload.delivery_address,
      p_customer_phone: payload.customer_phone,
      p_payment_method: payload.payment_method,
      p_idempotency_key: payload.idempotency_key,
      p_notes: payload.notes || null,
      p_items: payload.items,
    });
    if (error) throw new Error(error.message);
    return { order: data };
  }
}

export async function getOrderDetail(orderId) {
  try {
    const res = await callEdgeFunction('orders', { method: 'GET', query: `order_id=${encodeURIComponent(orderId)}` });
    return res.order;
  } catch (err) {
    if (err?.status && err.status !== 404) throw err;
    const { data, error } = await supabase
      .from('orders')
      .select('*, items:order_items(*), kebele:kebeles(id, name, name_om, name_am, delivery_fee), delivery:deliveries(*)')
      .eq('id', orderId)
      .single();
    if (error || !data) throw new Error(error?.message || 'Order not found');
    let farmer = null;
    try {
      const { data: farmerRow } = await supabase
        .from('public_farmer_profiles')
        .select('*')
        .eq('id', data.farmer_id)
        .maybeSingle();
      farmer = farmerRow || null;
    } catch {
      farmer = null;
    }
    return { ...data, farmer };
  }
}

async function orderActionFallback(action, orderId, reason = null) {
  const { data, error } = await supabase.rpc('order_workflow_action_rpc', {
    p_action: action,
    p_order_id: orderId,
    p_reason: reason,
  });
  if (error) throw new Error(error.message);
  return { order: data };
}

export async function cancelCustomerOrder(orderId, reason) {
  try {
    return await callEdgeFunction('orders', {
      method: 'POST',
      body: { action: 'cancel', order_id: orderId, reason },
    });
  } catch (err) {
    if (err?.status && err.status !== 404) throw err;
    return orderActionFallback('cancel', orderId, reason);
  }
}

export async function farmerConfirmOrder(orderId) {
  try {
    return await callEdgeFunction('orders', { method: 'POST', body: { action: 'farmer_confirm', order_id: orderId } });
  } catch (err) {
    if (err?.status && err.status !== 404) throw err;
    return orderActionFallback('farmer_confirm', orderId);
  }
}

export async function farmerMarkPreparing(orderId) {
  try {
    return await callEdgeFunction('orders', { method: 'POST', body: { action: 'farmer_preparing', order_id: orderId } });
  } catch (err) {
    if (err?.status && err.status !== 404) throw err;
    return orderActionFallback('farmer_preparing', orderId);
  }
}

export async function farmerRejectOrder(orderId, rejectionReason) {
  try {
    return await callEdgeFunction('orders', {
      method: 'POST',
      body: { action: 'farmer_reject', order_id: orderId, rejection_reason: rejectionReason },
    });
  } catch (err) {
    if (err?.status && err.status !== 404) throw err;
    return orderActionFallback('farmer_reject', orderId, rejectionReason);
  }
}

export async function listCustomerOrders(customerId) {
  const { data, error } = await supabase
    .from('orders')
    .select('*, items:order_items(*), kebele:kebeles(id, name, name_om, name_am)')
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data || [];
}

export async function listFarmerOrders(farmerId) {
  const { data, error } = await supabase
    .from('orders')
    .select('id, order_number, customer_id, farmer_id, kebele_id, delivery_address, customer_phone, status, payment_method, payment_status, subtotal, delivery_fee, total_amount, notes, rejection_reason, created_at, items:order_items(*), kebele:kebeles(id, name)')
    .eq('farmer_id', farmerId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return data || [];
}

export async function submitOrderFeedback(customerId, farmerId, orderId, rating, comment) {
  const { data, error } = await supabase
    .from('feedback')
    .insert({
      order_id: orderId,
      customer_id: customerId,
      farmer_id: farmerId,
      rating: Number(rating),
      comment: comment ? comment.trim() : null,
    })
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return data;
}

export async function getOrderFeedback(orderId) {
  const { data } = await supabase
    .from('feedback')
    .select('*')
    .eq('order_id', orderId)
    .maybeSingle();
  return data || null;
}

// Favorites
export async function listFavoriteIds(customerId) {
  const { data, error } = await supabase
    .from('favorites')
    .select('product_id')
    .eq('customer_id', customerId);
  if (error) return new Set();
  return new Set((data || []).map((f) => f.product_id));
}

export async function listFavoriteProducts(customerId) {
  const { data, error } = await supabase
    .from('favorites')
    .select('product_id, product:products(*, category:categories(id, name, name_om, name_am))')
    .eq('customer_id', customerId)
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []).map((f) => f.product).filter((p) => p && p.is_active && p.stock_qty > 0);
}

export async function toggleFavorite(customerId, productId, currentlyFav) {
  if (currentlyFav) {
    const { error } = await supabase
      .from('favorites')
      .delete()
      .eq('customer_id', customerId)
      .eq('product_id', productId);
    if (error) throw new Error(error.message);
    return false;
  }
  const { error } = await supabase
    .from('favorites')
    .insert({ customer_id: customerId, product_id: productId });
  if (error) throw new Error(error.message);
  return true;
}

// Notifications
export async function listNotifications(userId) {
  const { data, error } = await supabase
    .from('notifications')
    .select('*')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(20);
  if (error) return [];
  return data || [];
}

export async function markNotificationRead(id) {
  await supabase.from('notifications').update({ is_read: true }).eq('id', id);
}
