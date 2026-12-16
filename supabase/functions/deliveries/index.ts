import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { authenticateRequest } from '../_shared/supabase.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const auth = await authenticateRequest(req);
    if ('error' in auth) return errorResponse(auth.error, auth.status, auth.code);
    const { supabase, user, profile } = auth;

    // GET: Admin suggested-drivers ranking
    if (req.method === 'GET') {
      if (profile.role !== 'admin') return errorResponse('Admin required', 403);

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

      if (dErr) return errorResponse(dErr.message, 500);
      if (aErr) return errorResponse(aErr.message, 500);

      const counts = new Map<string, number>();
      for (const row of active || []) {
        counts.set(row.driver_id, (counts.get(row.driver_id) || 0) + 1);
      }

      const ranked = (drivers || [])
        .map((d) => ({ ...d, active_deliveries: counts.get(d.id) || 0 }))
        .sort((a, b) => a.active_deliveries - b.active_deliveries)
        .map((d, idx) => ({ ...d, suggested: idx === 0 }));

      return jsonResponse({ drivers: ranked });
    }

    if (req.method !== 'POST') return errorResponse('Method not allowed', 405);
    const body = await req.json();
    const action = body.action;

    // Admin assigns driver
    if (action === 'assign') {
      if (profile.role !== 'admin') return errorResponse('Admin required', 403);
      const { order_id, driver_id } = body;

      const { data: order } = await supabase.from('orders').select('*').eq('id', order_id).single();
      if (!order) return errorResponse('Order not found', 404);
      if (!['confirmed', 'preparing'].includes(order.status)) {
        return errorResponse('Only confirmed or preparing orders can be assigned', 400);
      }
      if (order.payment_method !== 'cod' && order.payment_status !== 'paid') {
        return errorResponse('Online or wallet payment must succeed before assigning a driver', 400);
      }

      const { data: driver } = await supabase
        .from('profiles')
        .select('id, full_name, role, approval_status')
        .eq('id', driver_id)
        .single();

      if (!driver || driver.role !== 'delivery' || driver.approval_status !== 'approved') {
        return errorResponse('Selected driver is not an approved delivery account', 400);
      }

      const { data: delivery, error: delErr } = await supabase
        .from('deliveries')
        .insert({
          order_id: order.id,
          driver_id: driver.id,
          assigned_by: user.id,
          status: 'assigned',
          driver_earning: Number(order.delivery_fee),
        })
        .select('*')
        .single();
      if (delErr) return errorResponse(delErr.message, 400);

      const { data: updatedOrder, error: ordErr } = await supabase
        .from('orders')
        .update({ status: 'assigned' })
        .eq('id', order.id)
        .select('*')
        .single();
      if (ordErr) return errorResponse(ordErr.message, 400);

      await supabase.from('notifications').insert([
        {
          user_id: driver.id,
          title: 'New delivery assigned',
          body: `Order ${order.order_number} assigned (${order.delivery_address}).`,
          type: 'delivery',
          related_order_id: order.id,
        },
        {
          user_id: order.customer_id,
          title: 'Driver assigned',
          body: `${driver.full_name} will deliver order ${order.order_number}.`,
          type: 'delivery',
          related_order_id: order.id,
        },
      ]);

      return jsonResponse({ delivery, order: updatedOrder }, 201);
    }

    // Driver actions require approved delivery account
    if (profile.role !== 'delivery' || profile.approval_status !== 'approved') {
      return errorResponse('Approved delivery account required', 403);
    }

    const { data: delivery } = await supabase
      .from('deliveries')
      .select('*')
      .eq('order_id', body.order_id)
      .single();

    if (!delivery) return errorResponse('Delivery assignment not found', 404);
    if (delivery.driver_id !== user.id) return errorResponse('Forbidden', 403);

    if (action === 'pickup') {
      if (delivery.status !== 'assigned') return errorResponse('Order must be assigned first', 400);
      const now = new Date().toISOString();
      const { data: updatedOrder, error: oErr } = await supabase
        .from('orders')
        .update({ status: 'picked_up' })
        .eq('id', delivery.order_id)
        .select('*')
        .single();
      if (oErr) return errorResponse(oErr.message, 400);

      const { data: updatedDel } = await supabase
        .from('deliveries')
        .update({ status: 'picked_up', picked_up_at: now })
        .eq('id', delivery.id)
        .select('*')
        .single();

      await supabase.from('notifications').insert({
        user_id: updatedOrder.customer_id,
        title: 'Order picked up',
        body: `Order ${updatedOrder.order_number} has been picked up.`,
        type: 'delivery',
        related_order_id: delivery.order_id,
      });

      return jsonResponse({ delivery: updatedDel, order: updatedOrder });
    }

    if (action === 'out_for_delivery') {
      const { data: updatedOrder, error: oErr } = await supabase
        .from('orders')
        .update({ status: 'out_for_delivery' })
        .eq('id', delivery.order_id)
        .select('*')
        .single();
      if (oErr) return errorResponse(oErr.message, 400);

      await supabase.from('notifications').insert({
        user_id: updatedOrder.customer_id,
        title: 'Out for delivery',
        body: `Order ${updatedOrder.order_number} is out for delivery! Keep your 6-digit code ready.`,
        type: 'delivery',
        related_order_id: delivery.order_id,
      });

      return jsonResponse({ order: updatedOrder });
    }

    if (action === 'deliver') {
      const code = String(body.delivery_code || '').trim();
      if (!/^\d{6}$/.test(code)) return errorResponse('Enter a 6-digit delivery code', 400);

      const { data: order } = await supabase.from('orders').select('*').eq('id', delivery.order_id).single();
      if (!order) return errorResponse('Order not found', 404);
      if (!['picked_up', 'out_for_delivery'].includes(order.status)) {
        return errorResponse('Order must be picked up before completing delivery', 400);
      }
      if (order.delivery_code !== code) {
        return errorResponse('Incorrect 6-digit delivery code', 400, 'INVALID_DELIVERY_CODE');
      }

      const now = new Date().toISOString();
      const patch: Record<string, string> = { status: 'delivered', delivered_at: now };
      if (order.payment_method === 'cod' && order.payment_status === 'unpaid') {
        patch.payment_status = 'paid';
      }

      const { data: updatedOrder, error: oErr } = await supabase
        .from('orders')
        .update(patch)
        .eq('id', order.id)
        .select('*')
        .single();
      if (oErr) return errorResponse(oErr.message, 400);

      const { data: updatedDel } = await supabase
        .from('deliveries')
        .update({ status: 'delivered', delivered_at: now })
        .eq('id', delivery.id)
        .select('*')
        .single();

      await supabase.from('notifications').insert([
        {
          user_id: order.customer_id,
          title: 'Order delivered',
          body: `Order ${order.order_number} delivered. Thank you!`,
          type: 'delivery',
          related_order_id: order.id,
        },
        {
          user_id: order.farmer_id,
          title: 'Order delivered',
          body: `Order ${order.order_number} was delivered to the customer.`,
          type: 'delivery',
          related_order_id: order.id,
        },
      ]);

      return jsonResponse({ delivery: updatedDel, order: updatedOrder });
    }

    if (action === 'fail') {
      const reason = String(body.failure_reason || '').trim();
      if (reason.length < 3) return errorResponse('Failure reason is required', 400);

      const { data: order } = await supabase.from('orders').select('*').eq('id', delivery.order_id).single();
      if (!order) return errorResponse('Order not found', 404);

      const now = new Date().toISOString();
      const { data: updatedOrder, error: oErr } = await supabase
        .from('orders')
        .update({ status: 'failed' })
        .eq('id', order.id)
        .select('*')
        .single();
      if (oErr) return errorResponse(oErr.message, 400);

      const { data: updatedDel } = await supabase
        .from('deliveries')
        .update({ status: 'failed', failed_at: now, failure_reason: reason })
        .eq('id', delivery.id)
        .select('*')
        .single();

      await supabase.rpc('restore_order_stock', { p_order_id: order.id });

      if (order.payment_status === 'paid') {
        await supabase.rpc('record_wallet_entry', {
          p_user_id: order.customer_id,
          p_order_id: order.id,
          p_entry_type: 'refund',
          p_amount: Number(order.total_amount),
          p_tx_ref: `REFUND-FAIL-${order.order_number}`,
          p_description: `Refund for failed delivery ${order.order_number}`,
        });
        await supabase.from('orders').update({ payment_status: 'refunded' }).eq('id', order.id);
        updatedOrder.payment_status = 'refunded';
      }

      await supabase.from('notifications').insert([
        {
          user_id: order.customer_id,
          title: 'Delivery failed',
          body: `Delivery for ${order.order_number} failed: ${reason}`,
          type: 'delivery',
          related_order_id: order.id,
        },
        {
          user_id: order.farmer_id,
          title: 'Delivery failed (stock restored)',
          body: `Order ${order.order_number} failed (${reason}). Stock restored.`,
          type: 'delivery',
          related_order_id: order.id,
        },
      ]);

      return jsonResponse({ delivery: updatedDel, order: updatedOrder });
    }

    return errorResponse('Unsupported delivery action', 400);
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Server error', 500);
  }
});
