import crypto from 'node:crypto';
import { getSupabaseAdmin } from '../services/supabaseAdmin.js';
import {
  cancelOrderSchema,
  createOrderSchema,
  rejectOrderSchema,
} from '../validators/orderValidators.js';

function generateOrderNumber() {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = crypto.randomInt(1000, 9999);
  return `CFD-${datePart}-${randomPart}`;
}

function generateDeliveryCode() {
  return String(crypto.randomInt(100000, 1000000));
}

function roundMoney(value) {
  return Math.round(Number(value) * 100) / 100;
}

/**
 * Order lifecycle controllers for Customers and Farmers.
 * Enforces single-farmer orders, server-calculated prices, idempotency,
 * atomic stock reservation, and stock restoration on cancel.
 */
export function createOrderController(getClient = getSupabaseAdmin) {
  return {
    /**
     * POST /api/orders (Customer)
     */
    async createOrder(req, res, next) {
      try {
        const parsed = createOrderSchema.parse(req.body);
        const supabase = getClient();

        // 1. Idempotency check (Business Rule 9)
        const { data: existingOrder } = await supabase
          .from('orders')
          .select('*, items:order_items(*)')
          .eq('idempotency_key', parsed.idempotency_key)
          .eq('customer_id', req.user.id)
          .maybeSingle();

        if (existingOrder) {
          return res.status(200).json({ order: existingOrder, deduplicated: true });
        }

        // 2. Verify selected kebele & get server delivery fee (Business Rule 2)
        const { data: kebele, error: kebeleErr } = await supabase
          .from('kebeles')
          .select('id, name, delivery_fee, is_active')
          .eq('id', parsed.kebele_id)
          .single();

        if (kebeleErr || !kebele || !kebele.is_active) {
          return res.status(400).json({ error: 'Selected kebele is invalid or inactive' });
        }

        // 3. Merge duplicate product_ids in request & load authoritative DB products
        const qtyByProductId = new Map();
        for (const item of parsed.items) {
          qtyByProductId.set(
            item.product_id,
            (qtyByProductId.get(item.product_id) || 0) + item.quantity
          );
        }

        const productIds = Array.from(qtyByProductId.keys());
        const { data: dbProducts, error: prodErr } = await supabase
          .from('products')
          .select('id, farmer_id, name, unit, price, stock_qty, is_active')
          .in('id', productIds);

        if (prodErr) {
          return next(prodErr);
        }

        if (!dbProducts || dbProducts.length !== productIds.length) {
          return res.status(400).json({ error: 'One or more products were not found' });
        }

        // 4. Enforce single-farmer rule (Business Rule 1) & check stock (Rule 3)
        const farmerIds = new Set(dbProducts.map((p) => p.farmer_id));
        if (farmerIds.size !== 1) {
          return res.status(400).json({
            error: 'One order can contain products from one farmer only',
            code: 'MULTIPLE_FARMERS_NOT_ALLOWED',
          });
        }

        const farmerId = dbProducts[0].farmer_id;
        if (farmerId === req.user.id) {
          return res.status(400).json({ error: 'You cannot place an order for your own farm products' });
        }

        let subtotal = 0;
        const orderItemsPayload = [];

        for (const product of dbProducts) {
          const requestedQty = qtyByProductId.get(product.id);
          if (!product.is_active) {
            return res.status(400).json({ error: `${product.name} is currently unavailable` });
          }
          if (product.stock_qty < requestedQty) {
            return res.status(409).json({
              error: `Insufficient stock for ${product.name} (available: ${product.stock_qty})`,
              code: 'INSUFFICIENT_STOCK',
            });
          }

          const unitPrice = roundMoney(product.price);
          const lineTotal = roundMoney(unitPrice * requestedQty);
          subtotal = roundMoney(subtotal + lineTotal);

          orderItemsPayload.push({
            product_id: product.id,
            product_name: product.name,
            unit: product.unit,
            unit_price: unitPrice,
            quantity: requestedQty,
            line_total: lineTotal,
          });
        }

        const deliveryFee = roundMoney(kebele.delivery_fee);
        const totalAmount = roundMoney(subtotal + deliveryFee);

        // 5. Insert order + order_items
        const { data: createdOrder, error: orderErr } = await supabase
          .from('orders')
          .insert({
            order_number: generateOrderNumber(),
            customer_id: req.user.id,
            farmer_id: farmerId,
            kebele_id: kebele.id,
            delivery_address: parsed.delivery_address,
            customer_phone: parsed.customer_phone,
            status: 'pending',
            payment_method: parsed.payment_method,
            payment_status: 'unpaid',
            subtotal,
            delivery_fee: deliveryFee,
            total_amount: totalAmount,
            delivery_code: generateDeliveryCode(),
            idempotency_key: parsed.idempotency_key,
            notes: parsed.notes || null,
          })
          .select('*')
          .single();

        if (orderErr) {
          return next(orderErr);
        }

        const itemsWithOrderId = orderItemsPayload.map((item) => ({
          ...item,
          order_id: createdOrder.id,
        }));

        const { data: createdItems, error: itemsErr } = await supabase
          .from('order_items')
          .insert(itemsWithOrderId)
          .select('*');

        if (itemsErr) {
          return next(itemsErr);
        }

        // Notify farmer (best-effort)
        await supabase.from('notifications').insert({
          user_id: farmerId,
          title: 'New order received',
          body: `Order ${createdOrder.order_number} (${totalAmount.toFixed(2)} ETB) is waiting for your confirmation.`,
          type: 'order',
          related_order_id: createdOrder.id,
        });

        return res.status(201).json({
          order: {
            ...createdOrder,
            items: createdItems || [],
          },
        });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * GET /api/orders (Customer's order history, paginated)
     */
    async listCustomerOrders(req, res, next) {
      try {
        const supabase = getClient();
        const page = Math.max(1, Number(req.query.page) || 1);
        const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 10));
        const from = (page - 1) * limit;
        const to = from + limit - 1;

        const { data, count, error } = await supabase
          .from('orders')
          .select(
            '*, items:order_items(*), kebele:kebeles(id, name, name_om, name_am), farmer:profiles!orders_farmer_id_fkey(id, full_name, farm_name, phone)',
            { count: 'exact' }
          )
          .eq('customer_id', req.user.id)
          .order('created_at', { ascending: false })
          .range(from, to);

        if (error) return next(error);

        const total = count || 0;
        return res.status(200).json({
          orders: data || [],
          pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
        });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * GET /api/orders/:id (Customer, Farmer, Assigned Driver, or Admin)
     */
    async getOrderDetail(req, res, next) {
      try {
        const { id } = req.params;
        const supabase = getClient();

        const { data: order, error } = await supabase
          .from('orders')
          .select(
            '*, items:order_items(*), kebele:kebeles(id, name, name_om, name_am), farmer:profiles!orders_farmer_id_fkey(id, full_name, farm_name, phone), customer:profiles!orders_customer_id_fkey(id, full_name, phone), delivery:deliveries(*)'
          )
          .eq('id', id)
          .single();

        if (error || !order) {
          return res.status(404).json({ error: 'Order not found' });
        }

        const isAssignedDriver =
          order.delivery &&
          (Array.isArray(order.delivery)
            ? order.delivery.some((d) => d.driver_id === req.user.id)
            : order.delivery.driver_id === req.user.id);

        const isAllowed =
          req.profile.role === 'admin' ||
          order.customer_id === req.user.id ||
          order.farmer_id === req.user.id ||
          isAssignedDriver;

        if (!isAllowed) {
          return res.status(403).json({ error: 'Forbidden: you do not have access to this order' });
        }

        // Only the customer (and admin) should see the secret 6-digit delivery code
        const safeOrder = { ...order };
        if (req.user.id !== order.customer_id && req.profile.role !== 'admin') {
          delete safeOrder.delivery_code;
        }

        return res.status(200).json({ order: safeOrder });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * PATCH /api/orders/:id/cancel (Customer cancels before pickup)
     * Restores stock if already confirmed/assigned, and refunds paid wallet/online orders to wallet.
     */
    async cancelOrder(req, res, next) {
      try {
        const { id } = req.params;
        const parsed = cancelOrderSchema.parse(req.body || {});
        const supabase = getClient();

        const { data: order, error: fetchErr } = await supabase
          .from('orders')
          .select('*')
          .eq('id', id)
          .single();

        if (fetchErr || !order) {
          return res.status(404).json({ error: 'Order not found' });
        }

        if (order.customer_id !== req.user.id) {
          return res.status(403).json({ error: 'Forbidden: you can only cancel your own orders' });
        }

        if (!['pending', 'confirmed', 'assigned'].includes(order.status)) {
          return res.status(400).json({
            error: `Orders with status "${order.status}" cannot be cancelled`,
          });
        }

        const shouldRestoreStock = ['confirmed', 'assigned'].includes(order.status);

        // Update status first (enforced by DB trigger)
        const { data: updated, error: updateErr } = await supabase
          .from('orders')
          .update({
            status: 'cancelled',
            cancellation_reason: parsed.reason || 'Cancelled by customer',
            cancelled_at: new Date().toISOString(),
          })
          .eq('id', id)
          .select('*')
          .single();

        if (updateErr) return next(updateErr);

        if (shouldRestoreStock) {
          const { error: restoreErr } = await supabase.rpc('restore_order_stock', {
            p_order_id: id,
          });
          if (restoreErr) return next(restoreErr);
        }

        // Cancel any assigned delivery record if present
        if (order.status === 'assigned') {
          await supabase
            .from('deliveries')
            .update({ status: 'cancelled' })
            .eq('order_id', id);
        }

        // Refund paid order to test wallet (Business Rule 7)
        if (order.payment_status === 'paid') {
          const refundTx = `REFUND-${order.order_number}`;
          const { error: refundErr } = await supabase.rpc('record_wallet_entry', {
            p_user_id: order.customer_id,
            p_order_id: order.id,
            p_entry_type: 'refund',
            p_amount: Number(order.total_amount),
            p_tx_ref: refundTx,
            p_description: `Refund for cancelled order ${order.order_number}`,
          });
          if (refundErr) return next(refundErr);

          await supabase
            .from('orders')
            .update({ payment_status: 'refunded' })
            .eq('id', id);
          updated.payment_status = 'refunded';
        }

        await supabase.from('notifications').insert({
          user_id: order.farmer_id,
          title: 'Order cancelled',
          body: `Order ${order.order_number} was cancelled by the customer.`,
          type: 'order',
          related_order_id: order.id,
        });

        return res.status(200).json({ order: updated });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * GET /api/farmer/orders (Approved Farmer's incoming orders)
     */
    async listFarmerOrders(req, res, next) {
      try {
        const supabase = getClient();
        const page = Math.max(1, Number(req.query.page) || 1);
        const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 15));
        const from = (page - 1) * limit;
        const to = from + limit - 1;

        let query = supabase
          .from('orders')
          .select(
            'id, order_number, customer_id, farmer_id, kebele_id, delivery_address, customer_phone, status, payment_method, payment_status, subtotal, delivery_fee, total_amount, notes, rejection_reason, confirmed_at, created_at, items:order_items(*), kebele:kebeles(id, name, name_om, name_am), customer:profiles!orders_customer_id_fkey(id, full_name, phone)',
            { count: 'exact' }
          )
          .eq('farmer_id', req.user.id)
          .order('created_at', { ascending: false })
          .range(from, to);

        if (req.query.status) {
          query = query.eq('status', req.query.status);
        }

        const { data, count, error } = await query;
        if (error) return next(error);

        const total = count || 0;
        return res.status(200).json({
          orders: data || [],
          pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
        });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * PATCH /api/farmer/orders/:id/confirm
     * Calls PostgreSQL RPC confirm_order_and_reserve_stock atomically.
     */
    async confirmOrder(req, res, next) {
      try {
        const { id } = req.params;
        const supabase = getClient();

        const { data: confirmed, error } = await supabase.rpc('confirm_order_and_reserve_stock', {
          p_order_id: id,
          p_farmer_id: req.user.id,
        });

        if (error) {
          const msg = error.message || 'Could not confirm order';
          const status = msg.includes('Forbidden')
            ? 403
            : msg.includes('Insufficient stock')
            ? 409
            : msg.includes('not found')
            ? 404
            : 400;
          return res.status(status).json({ error: msg });
        }

        await supabase.from('notifications').insert({
          user_id: confirmed.customer_id,
          title: 'Order confirmed by farmer',
          body: `Your order ${confirmed.order_number} is confirmed!`,
          type: 'order',
          related_order_id: confirmed.id,
        });

        return res.status(200).json({ order: confirmed });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * PATCH /api/farmer/orders/:id/reject
     * Rejects a pending order (and refunds wallet if it was already paid).
     */
    async rejectOrder(req, res, next) {
      try {
        const { id } = req.params;
        const parsed = rejectOrderSchema.parse(req.body);
        const supabase = getClient();

        const { data: order, error: fetchErr } = await supabase
          .from('orders')
          .select('*')
          .eq('id', id)
          .single();

        if (fetchErr || !order) {
          return res.status(404).json({ error: 'Order not found' });
        }

        if (order.farmer_id !== req.user.id) {
          return res.status(403).json({ error: 'Forbidden: order belongs to another farmer' });
        }

        if (order.status !== 'pending') {
          return res.status(400).json({ error: 'Only pending orders can be rejected' });
        }

        const { data: updated, error: updateErr } = await supabase
          .from('orders')
          .update({
            status: 'rejected',
            rejection_reason: parsed.rejection_reason,
          })
          .eq('id', id)
          .select('*')
          .single();

        if (updateErr) return next(updateErr);

        if (order.payment_status === 'paid') {
          await supabase.rpc('record_wallet_entry', {
            p_user_id: order.customer_id,
            p_order_id: order.id,
            p_entry_type: 'refund',
            p_amount: Number(order.total_amount),
            p_tx_ref: `REFUND-${order.order_number}`,
            p_description: `Refund for rejected order ${order.order_number}`,
          });
          await supabase.from('orders').update({ payment_status: 'refunded' }).eq('id', id);
          updated.payment_status = 'refunded';
        }

        await supabase.from('notifications').insert({
          user_id: order.customer_id,
          title: 'Order rejected',
          body: `Order ${order.order_number} was rejected: ${parsed.rejection_reason}`,
          type: 'order',
          related_order_id: order.id,
        });

        return res.status(200).json({ order: updated });
      } catch (err) {
        return next(err);
      }
    },
  };
}
