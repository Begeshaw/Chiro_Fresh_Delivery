import { getSupabaseAdmin } from '../services/supabaseAdmin.js';
import {
  assignDeliverySchema,
  completeDeliverySchema,
  failDeliverySchema,
} from '../validators/deliveryValidators.js';

/**
 * Delivery assignment (Admin) and fulfillment (Approved Driver) controllers.
 */
export function createDeliveryController(getClient = getSupabaseAdmin) {
  return {
    /**
     * GET /api/admin/deliveries/ready-orders
     * Lists confirmed orders ready for driver assignment (paid online/wallet, or COD).
     */
    async listReadyOrders(req, res, next) {
      try {
        const supabase = getClient();
        const { data, error } = await supabase
          .from('orders')
          .select(
            'id, order_number, status, payment_method, payment_status, total_amount, delivery_fee, delivery_address, created_at, kebele:kebeles(id, name), farmer:profiles!orders_farmer_id_fkey(id, full_name, farm_name), customer:profiles!orders_customer_id_fkey(id, full_name, phone)'
          )
          .eq('status', 'confirmed')
          .order('created_at', { ascending: true });

        if (error) return next(error);

        const ready = (data || []).filter(
          (o) => o.payment_method === 'cod' || o.payment_status === 'paid'
        );

        return res.status(200).json({ orders: ready });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * GET /api/admin/deliveries/suggested-drivers
     * Ranks approved, available drivers by fewest active deliveries (Smart Feature 9).
     */
    async listSuggestedDrivers(req, res, next) {
      try {
        const supabase = getClient();

        const { data: drivers, error: drvErr } = await supabase
          .from('profiles')
          .select('id, full_name, phone, vehicle_type, is_available, kebele_id')
          .eq('role', 'delivery')
          .eq('approval_status', 'approved')
          .eq('is_available', true);

        if (drvErr) return next(drvErr);

        const { data: activeDeliveries, error: delErr } = await supabase
          .from('deliveries')
          .select('driver_id, status')
          .in('status', ['assigned', 'picked_up']);

        if (delErr) return next(delErr);

        const activeCountByDriver = new Map();
        for (const d of activeDeliveries || []) {
          activeCountByDriver.set(d.driver_id, (activeCountByDriver.get(d.driver_id) || 0) + 1);
        }

        const ranked = (drivers || [])
          .map((driver) => ({
            ...driver,
            active_deliveries: activeCountByDriver.get(driver.id) || 0,
          }))
          .sort((a, b) => a.active_deliveries - b.active_deliveries)
          .map((driver, idx) => ({
            ...driver,
            suggested: idx === 0,
          }));

        return res.status(200).json({ drivers: ranked });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * POST /api/admin/deliveries/assign
     * Assigns an approved driver to a confirmed & paid/COD order.
     */
    async assignDriver(req, res, next) {
      try {
        const parsed = assignDeliverySchema.parse(req.body);
        const supabase = getClient();

        const { data: order, error: ordErr } = await supabase
          .from('orders')
          .select('*')
          .eq('id', parsed.order_id)
          .single();

        if (ordErr || !order) {
          return res.status(404).json({ error: 'Order not found' });
        }

        if (order.status !== 'confirmed') {
          return res.status(400).json({ error: 'Only confirmed orders can be assigned to a driver' });
        }

        if (order.payment_method !== 'cod' && order.payment_status !== 'paid') {
          return res.status(400).json({
            error: 'Online or wallet payment must succeed before assigning a driver',
            code: 'PAYMENT_REQUIRED_BEFORE_ASSIGNMENT',
          });
        }

        const { data: driver, error: drvErr } = await supabase
          .from('profiles')
          .select('id, full_name, role, approval_status')
          .eq('id', parsed.driver_id)
          .single();

        if (
          drvErr ||
          !driver ||
          driver.role !== 'delivery' ||
          driver.approval_status !== 'approved'
        ) {
          return res.status(400).json({ error: 'Selected driver is not an approved delivery account' });
        }

        const { data: delivery, error: delErr } = await supabase
          .from('deliveries')
          .insert({
            order_id: order.id,
            driver_id: driver.id,
            assigned_by: req.user.id,
            status: 'assigned',
            driver_earning: Number(order.delivery_fee),
          })
          .select('*')
          .single();

        if (delErr) return next(delErr);

        const { data: updatedOrder, error: updErr } = await supabase
          .from('orders')
          .update({ status: 'assigned' })
          .eq('id', order.id)
          .select('*')
          .single();

        if (updErr) return next(updErr);

        await supabase.from('notifications').insert([
          {
            user_id: driver.id,
            title: 'New delivery assigned',
            body: `Order ${order.order_number} has been assigned to you (${order.delivery_address}).`,
            type: 'delivery',
            related_order_id: order.id,
          },
          {
            user_id: order.customer_id,
            title: 'Driver assigned',
            body: `${driver.full_name} has been assigned to deliver order ${order.order_number}.`,
            type: 'delivery',
            related_order_id: order.id,
          },
        ]);

        return res.status(201).json({ delivery, order: updatedOrder });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * GET /api/driver/deliveries
     * Lists assigned deliveries and total earnings for the signed-in approved driver.
     */
    async listDriverDeliveries(req, res, next) {
      try {
        const supabase = getClient();

        const { data, error } = await supabase
          .from('deliveries')
          .select(
            '*, order:orders(id, order_number, status, payment_method, payment_status, total_amount, delivery_fee, delivery_address, customer_phone, kebele:kebeles(id, name), farmer:profiles!orders_farmer_id_fkey(id, full_name, farm_name, phone), customer:profiles!orders_customer_id_fkey(id, full_name, phone))'
          )
          .eq('driver_id', req.user.id)
          .order('assigned_at', { ascending: false });

        if (error) return next(error);

        const list = data || [];
        const totalEarnings = list
          .filter((d) => d.status === 'delivered')
          .reduce((sum, d) => sum + Number(d.driver_earning || 0), 0);

        return res.status(200).json({
          deliveries: list,
          summary: {
            totalDeliveries: list.filter((d) => d.status === 'delivered').length,
            activeDeliveries: list.filter((d) => ['assigned', 'picked_up'].includes(d.status)).length,
            totalEarnings,
          },
        });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * PATCH /api/driver/deliveries/:orderId/pickup
     * Confirms driver picked up produce from farmer (assigned -> picked_up).
     */
    async confirmPickup(req, res, next) {
      try {
        const { orderId } = req.params;
        const supabase = getClient();

        const { data: delivery, error: delErr } = await supabase
          .from('deliveries')
          .select('*')
          .eq('order_id', orderId)
          .single();

        if (delErr || !delivery) {
          return res.status(404).json({ error: 'Delivery assignment not found' });
        }
        if (delivery.driver_id !== req.user.id) {
          return res.status(403).json({ error: 'Forbidden: this delivery belongs to another driver' });
        }
        if (delivery.status !== 'assigned') {
          return res.status(400).json({ error: 'Only assigned orders can be picked up' });
        }

        const now = new Date().toISOString();
        const { data: updatedOrder, error: ordErr } = await supabase
          .from('orders')
          .update({ status: 'picked_up' })
          .eq('id', orderId)
          .select('*')
          .single();

        if (ordErr) return next(ordErr);

        const { data: updatedDelivery, error: updDelErr } = await supabase
          .from('deliveries')
          .update({ status: 'picked_up', picked_up_at: now })
          .eq('id', delivery.id)
          .select('*')
          .single();

        if (updDelErr) return next(updDelErr);

        await supabase.from('notifications').insert({
          user_id: updatedOrder.customer_id,
          title: 'Order picked up',
          body: `Your order ${updatedOrder.order_number} is on the way! Keep your 6-digit delivery code ready.`,
          type: 'delivery',
          related_order_id: orderId,
        });

        return res.status(200).json({ delivery: updatedDelivery, order: updatedOrder });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * PATCH /api/driver/deliveries/:orderId/deliver
     * Verifies customer's 6-digit delivery_code and marks order delivered.
     */
    async confirmDelivery(req, res, next) {
      try {
        const { orderId } = req.params;
        const parsed = completeDeliverySchema.parse(req.body);
        const supabase = getClient();

        const { data: delivery, error: delErr } = await supabase
          .from('deliveries')
          .select('*')
          .eq('order_id', orderId)
          .single();

        if (delErr || !delivery) {
          return res.status(404).json({ error: 'Delivery assignment not found' });
        }
        if (delivery.driver_id !== req.user.id) {
          return res.status(403).json({ error: 'Forbidden: this delivery belongs to another driver' });
        }
        if (delivery.status !== 'picked_up') {
          return res.status(400).json({ error: 'Order must be picked up before completing delivery' });
        }

        const { data: order, error: ordErr } = await supabase
          .from('orders')
          .select('*')
          .eq('id', orderId)
          .single();

        if (ordErr || !order) {
          return res.status(404).json({ error: 'Order not found' });
        }

        if (order.delivery_code !== parsed.delivery_code) {
          return res.status(400).json({
            error: 'Incorrect 6-digit delivery code. Ask the customer to read the code on their order screen.',
            code: 'INVALID_DELIVERY_CODE',
          });
        }

        const now = new Date().toISOString();
        const orderUpdate = {
          status: 'delivered',
          delivered_at: now,
        };
        // Cash on Delivery is collected upon delivery
        if (order.payment_method === 'cod' && order.payment_status === 'unpaid') {
          orderUpdate.payment_status = 'paid';
        }

        const { data: updatedOrder, error: updOrdErr } = await supabase
          .from('orders')
          .update(orderUpdate)
          .eq('id', orderId)
          .select('*')
          .single();

        if (updOrdErr) return next(updOrdErr);

        const { data: updatedDelivery, error: updDelErr } = await supabase
          .from('deliveries')
          .update({ status: 'delivered', delivered_at: now })
          .eq('id', delivery.id)
          .select('*')
          .single();

        if (updDelErr) return next(updDelErr);

        await supabase.from('notifications').insert([
          {
            user_id: order.customer_id,
            title: 'Order delivered',
            body: `Order ${order.order_number} has been delivered. Thank you for choosing Chiro Fresh Delivery!`,
            type: 'delivery',
            related_order_id: orderId,
          },
          {
            user_id: order.farmer_id,
            title: 'Order delivered',
            body: `Order ${order.order_number} was delivered to the customer.`,
            type: 'delivery',
            related_order_id: orderId,
          },
        ]);

        return res.status(200).json({ delivery: updatedDelivery, order: updatedOrder });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * PATCH /api/driver/deliveries/:orderId/fail
     * Records failure reason, restores stock, and refunds wallet if order was paid.
     */
    async failDelivery(req, res, next) {
      try {
        const { orderId } = req.params;
        const parsed = failDeliverySchema.parse(req.body);
        const supabase = getClient();

        const { data: delivery, error: delErr } = await supabase
          .from('deliveries')
          .select('*')
          .eq('order_id', orderId)
          .single();

        if (delErr || !delivery) {
          return res.status(404).json({ error: 'Delivery assignment not found' });
        }
        if (delivery.driver_id !== req.user.id) {
          return res.status(403).json({ error: 'Forbidden: this delivery belongs to another driver' });
        }
        if (!['assigned', 'picked_up'].includes(delivery.status)) {
          return res.status(400).json({ error: 'Only active deliveries can be marked failed' });
        }

        const { data: order, error: ordErr } = await supabase
          .from('orders')
          .select('*')
          .eq('id', orderId)
          .single();

        if (ordErr || !order) {
          return res.status(404).json({ error: 'Order not found' });
        }

        const now = new Date().toISOString();
        const { data: updatedOrder, error: updOrdErr } = await supabase
          .from('orders')
          .update({ status: 'failed' })
          .eq('id', orderId)
          .select('*')
          .single();

        if (updOrdErr) return next(updOrdErr);

        const { data: updatedDelivery, error: updDelErr } = await supabase
          .from('deliveries')
          .update({
            status: 'failed',
            failed_at: now,
            failure_reason: parsed.failure_reason,
          })
          .eq('id', delivery.id)
          .select('*')
          .single();

        if (updDelErr) return next(updDelErr);

        // Business Rule 4: restore stock on failed delivery
        const { error: restoreErr } = await supabase.rpc('restore_order_stock', {
          p_order_id: orderId,
        });
        if (restoreErr) return next(restoreErr);

        // Business Rule 7: refund paid orders to test wallet
        if (order.payment_status === 'paid') {
          await supabase.rpc('record_wallet_entry', {
            p_user_id: order.customer_id,
            p_order_id: order.id,
            p_entry_type: 'refund',
            p_amount: Number(order.total_amount),
            p_tx_ref: `REFUND-FAIL-${order.order_number}`,
            p_description: `Refund for failed delivery ${order.order_number}`,
          });
          await supabase.from('orders').update({ payment_status: 'refunded' }).eq('id', orderId);
          updatedOrder.payment_status = 'refunded';
        }

        await supabase.from('notifications').insert([
          {
            user_id: order.customer_id,
            title: 'Delivery failed',
            body: `Delivery for order ${order.order_number} failed: ${parsed.failure_reason}`,
            type: 'delivery',
            related_order_id: orderId,
          },
          {
            user_id: order.farmer_id,
            title: 'Delivery failed (stock restored)',
            body: `Order ${order.order_number} delivery failed (${parsed.failure_reason}). Stock has been restored.`,
            type: 'delivery',
            related_order_id: orderId,
          },
        ]);

        return res.status(200).json({ delivery: updatedDelivery, order: updatedOrder });
      } catch (err) {
        return next(err);
      }
    },
  };
}
