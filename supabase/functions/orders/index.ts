import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { authenticateRequest } from '../_shared/supabase.ts';

const roundMoney = (v: number) => Math.round(Number(v) * 100) / 100;

function generateOrderNumber() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `CFD-${datePart}-${rand}`;
}

function generateDeliveryCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const auth = await authenticateRequest(req);
    if ('error' in auth) return errorResponse(auth.error, auth.status, auth.code);
    const { supabase, user, profile } = auth;

    if (req.method === 'GET') {
      const url = new URL(req.url);
      const orderId = url.searchParams.get('order_id');
      if (!orderId) return errorResponse('order_id is required', 400);

      const { data: order, error } = await supabase
        .from('orders')
        .select(
          '*, items:order_items(*), kebele:kebeles(id, name, name_om, name_am), farmer:profiles!orders_farmer_id_fkey(id, full_name, farm_name, phone), customer:profiles!orders_customer_id_fkey(id, full_name, phone), delivery:deliveries(*), history:order_status_history(*)'
        )
        .eq('id', orderId)
        .single();

      if (error || !order) return errorResponse('Order not found', 404);

      const isDriver = Array.isArray(order.delivery)
        ? order.delivery.some((d: { driver_id: string }) => d.driver_id === user.id)
        : order.delivery?.driver_id === user.id;

      const allowed =
        profile.role === 'admin' ||
        order.customer_id === user.id ||
        order.farmer_id === user.id ||
        isDriver;

      if (!allowed) return errorResponse('Forbidden', 403);

      const safeOrder = { ...order };
      if (user.id !== order.customer_id && profile.role !== 'admin') {
        delete safeOrder.delivery_code;
      }
      return jsonResponse({ order: safeOrder });
    }

    if (req.method !== 'POST') return errorResponse('Method not allowed', 405);
    const body = await req.json();
    const action = body.action;

    // 1. Customer places an order
    if (action === 'create') {
      if (profile.role !== 'customer') return errorResponse('Only customers can place orders', 403);

      const { kebele_id, delivery_address, customer_phone, payment_method, idempotency_key, notes, items } = body;
      if (!kebele_id || !delivery_address || !customer_phone || !idempotency_key || !Array.isArray(items) || items.length === 0) {
        return errorResponse('Missing required checkout fields', 400);
      }
      if (!['chapa', 'telebirr', 'ebirr', 'cbe_birr', 'wallet', 'cod'].includes(payment_method)) {
        return errorResponse('Invalid payment method', 400);
      }

      const { data: existingOrder } = await supabase
        .from('orders')
        .select('*, items:order_items(*)')
        .eq('idempotency_key', idempotency_key)
        .eq('customer_id', user.id)
        .maybeSingle();

      if (existingOrder) return jsonResponse({ order: existingOrder, deduplicated: true });

      const { data: kebele } = await supabase
        .from('kebeles')
        .select('id, delivery_fee, is_active')
        .eq('id', kebele_id)
        .single();

      if (!kebele || !kebele.is_active) return errorResponse('Invalid or inactive kebele', 400);

      const qtyMap = new Map<string, number>();
      for (const item of items) {
        const q = Number(item.quantity);
        if (!item.product_id || !Number.isInteger(q) || q < 1) {
          return errorResponse('Invalid item quantity', 400);
        }
        qtyMap.set(item.product_id, (qtyMap.get(item.product_id) || 0) + q);
      }

      const productIds = Array.from(qtyMap.keys());
      const { data: dbProducts, error: prodErr } = await supabase
        .from('products')
        .select('id, farmer_id, name, unit, price, stock_qty, is_active')
        .in('id', productIds);

      if (prodErr) return errorResponse(prodErr.message, 500);
      if (!dbProducts || dbProducts.length !== productIds.length) {
        return errorResponse('One or more products were not found', 400);
      }

      const farmerIds = new Set(dbProducts.map((p) => p.farmer_id));
      if (farmerIds.size !== 1) {
        return errorResponse('One order can contain products from one farmer only', 400, 'MULTIPLE_FARMERS_NOT_ALLOWED');
      }

      const farmerId = dbProducts[0].farmer_id;
      if (farmerId === user.id) return errorResponse('You cannot order your own farm products', 400);

      let subtotal = 0;
      const orderItemsPayload = [];
      for (const p of dbProducts) {
        const reqQty = qtyMap.get(p.id)!;
        if (!p.is_active) return errorResponse(`${p.name} is unavailable`, 400);
        if (p.stock_qty < reqQty) {
          return errorResponse(`Insufficient stock for ${p.name} (available: ${p.stock_qty})`, 409, 'INSUFFICIENT_STOCK');
        }
        const unitPrice = roundMoney(p.price);
        const lineTotal = roundMoney(unitPrice * reqQty);
        subtotal = roundMoney(subtotal + lineTotal);
        orderItemsPayload.push({
          product_id: p.id,
          product_name: p.name,
          unit: p.unit,
          unit_price: unitPrice,
          quantity: reqQty,
          line_total: lineTotal,
        });
      }

      const deliveryFee = roundMoney(kebele.delivery_fee);
      const totalAmount = roundMoney(subtotal + deliveryFee);

      const { data: createdOrder, error: ordErr } = await supabase
        .from('orders')
        .insert({
          order_number: generateOrderNumber(),
          customer_id: user.id,
          farmer_id: farmerId,
          kebele_id: kebele.id,
          delivery_address: String(delivery_address).trim(),
          customer_phone: String(customer_phone).trim(),
          status: 'pending',
          payment_method,
          payment_status: 'unpaid',
          subtotal,
          delivery_fee: deliveryFee,
          total_amount: totalAmount,
          delivery_code: generateDeliveryCode(),
          idempotency_key,
          notes: notes ? String(notes).trim() : null,
        })
        .select('*')
        .single();

      if (ordErr) return errorResponse(ordErr.message, 500);

      const { data: createdItems, error: itemsErr } = await supabase
        .from('order_items')
        .insert(orderItemsPayload.map((i) => ({ ...i, order_id: createdOrder.id })))
        .select('*');

      if (itemsErr) return errorResponse(itemsErr.message, 500);

      // Clear customer's persistent Supabase cart if present
      await supabase.from('carts').delete().eq('customer_id', user.id);

      await supabase.from('notifications').insert({
        user_id: farmerId,
        title: 'New order received',
        body: `Order ${createdOrder.order_number} (${totalAmount.toFixed(2)} ETB) is awaiting confirmation.`,
        type: 'order',
        related_order_id: createdOrder.id,
      });

      return jsonResponse({ order: { ...createdOrder, items: createdItems || [] } }, 201);
    }

    // 2. Customer cancels order before pickup
    if (action === 'cancel') {
      if (profile.role !== 'customer') return errorResponse('Forbidden', 403);
      const orderId = body.order_id;
      const { data: order } = await supabase.from('orders').select('*').eq('id', orderId).single();
      if (!order) return errorResponse('Order not found', 404);
      if (order.customer_id !== user.id) return errorResponse('Forbidden', 403);
      if (!['pending', 'confirmed', 'preparing', 'assigned'].includes(order.status)) {
        return errorResponse(`Orders with status "${order.status}" cannot be cancelled`, 400);
      }

      const restoreStock = ['confirmed', 'preparing', 'assigned'].includes(order.status);
      const { data: updated, error: updErr } = await supabase
        .from('orders')
        .update({
          status: 'cancelled',
          cancellation_reason: body.reason || 'Cancelled by customer',
          cancelled_at: new Date().toISOString(),
        })
        .eq('id', orderId)
        .select('*')
        .single();

      if (updErr) return errorResponse(updErr.message, 400);

      if (restoreStock) {
        await supabase.rpc('restore_order_stock', { p_order_id: orderId });
      }
      if (order.status === 'assigned') {
        await supabase.from('deliveries').update({ status: 'cancelled' }).eq('order_id', orderId);
      }
      if (order.payment_status === 'paid') {
        await supabase.rpc('record_wallet_entry', {
          p_user_id: order.customer_id,
          p_order_id: order.id,
          p_entry_type: 'refund',
          p_amount: Number(order.total_amount),
          p_tx_ref: `REFUND-${order.order_number}`,
          p_description: `Refund for cancelled order ${order.order_number}`,
        });
        await supabase.from('orders').update({ payment_status: 'refunded' }).eq('id', orderId);
        updated.payment_status = 'refunded';
      }

      await supabase.from('notifications').insert({
        user_id: order.farmer_id,
        title: 'Order cancelled',
        body: `Order ${order.order_number} was cancelled by the customer.`,
        type: 'order',
        related_order_id: order.id,
      });

      return jsonResponse({ order: updated });
    }

    // 3. Farmer confirms order (atomic stock reservation)
    if (action === 'farmer_confirm') {
      if (profile.role !== 'farmer' || profile.approval_status !== 'approved') {
        return errorResponse('Approved farmer account required', 403);
      }
      const { data: confirmed, error } = await supabase.rpc('confirm_order_and_reserve_stock', {
        p_order_id: body.order_id,
        p_farmer_id: user.id,
      });
      if (error) {
        const msg = error.message || 'Could not confirm order';
        return errorResponse(msg, msg.includes('Insufficient') ? 409 : 400);
      }
      await supabase.from('notifications').insert({
        user_id: confirmed.customer_id,
        title: 'Order confirmed',
        body: `Your order ${confirmed.order_number} has been confirmed by the farmer!`,
        type: 'order',
        related_order_id: confirmed.id,
      });
      return jsonResponse({ order: confirmed });
    }

    // 4. Farmer marks order preparing
    if (action === 'farmer_preparing') {
      if (profile.role !== 'farmer' || profile.approval_status !== 'approved') {
        return errorResponse('Approved farmer account required', 403);
      }
      const { data: order } = await supabase.from('orders').select('*').eq('id', body.order_id).single();
      if (!order || order.farmer_id !== user.id) return errorResponse('Order not found', 404);
      const { data: updated, error } = await supabase
        .from('orders')
        .update({ status: 'preparing' })
        .eq('id', order.id)
        .select('*')
        .single();
      if (error) return errorResponse(error.message, 400);
      return jsonResponse({ order: updated });
    }

    // 5. Farmer rejects pending order
    if (action === 'farmer_reject') {
      if (profile.role !== 'farmer' || profile.approval_status !== 'approved') {
        return errorResponse('Approved farmer account required', 403);
      }
      const reason = String(body.rejection_reason || '').trim();
      if (reason.length < 3) return errorResponse('Rejection reason is required', 400);

      const { data: order } = await supabase.from('orders').select('*').eq('id', body.order_id).single();
      if (!order) return errorResponse('Order not found', 404);
      if (order.farmer_id !== user.id) return errorResponse('Forbidden', 403);
      if (order.status !== 'pending') return errorResponse('Only pending orders can be rejected', 400);

      const { data: updated, error } = await supabase
        .from('orders')
        .update({ status: 'rejected', rejection_reason: reason })
        .eq('id', order.id)
        .select('*')
        .single();

      if (error) return errorResponse(error.message, 400);

      if (order.payment_status === 'paid') {
        await supabase.rpc('record_wallet_entry', {
          p_user_id: order.customer_id,
          p_order_id: order.id,
          p_entry_type: 'refund',
          p_amount: Number(order.total_amount),
          p_tx_ref: `REFUND-${order.order_number}`,
          p_description: `Refund for rejected order ${order.order_number}`,
        });
        await supabase.from('orders').update({ payment_status: 'refunded' }).eq('id', order.id);
        updated.payment_status = 'refunded';
      }

      await supabase.from('notifications').insert({
        user_id: order.customer_id,
        title: 'Order rejected',
        body: `Order ${order.order_number} was rejected: ${reason}`,
        type: 'order',
        related_order_id: order.id,
      });

      return jsonResponse({ order: updated });
    }

    return errorResponse('Unsupported order action', 400);
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Server error', 500);
  }
});
