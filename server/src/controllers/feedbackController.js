import { getSupabaseAdmin } from '../services/supabaseAdmin.js';
import { createFeedbackSchema } from '../validators/adminValidators.js';

/**
 * Feedback & farmer sales/settlement controllers.
 */
export function createFeedbackController(getClient = getSupabaseAdmin) {
  return {
    /**
     * POST /api/feedback (Customer rates a delivered order once)
     */
    async submitFeedback(req, res, next) {
      try {
        const parsed = createFeedbackSchema.parse(req.body);
        const supabase = getClient();

        const { data: order, error: ordErr } = await supabase
          .from('orders')
          .select('id, customer_id, farmer_id, status')
          .eq('id', parsed.order_id)
          .single();

        if (ordErr || !order) {
          return res.status(404).json({ error: 'Order not found' });
        }

        if (order.customer_id !== req.user.id) {
          return res.status(403).json({ error: 'Forbidden: you can only rate your own orders' });
        }

        if (order.status !== 'delivered') {
          return res.status(400).json({ error: 'You can only rate an order after delivery' });
        }

        const { data: existing } = await supabase
          .from('feedback')
          .select('id')
          .eq('order_id', order.id)
          .maybeSingle();

        if (existing) {
          return res.status(409).json({
            error: 'You have already rated this order',
            code: 'ALREADY_RATED',
          });
        }

        const { data: created, error: insErr } = await supabase
          .from('feedback')
          .insert({
            order_id: order.id,
            customer_id: req.user.id,
            farmer_id: order.farmer_id,
            rating: parsed.rating,
            comment: parsed.comment || null,
          })
          .select('*')
          .single();

        if (insErr) return next(insErr);

        return res.status(201).json({ feedback: created });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * GET /api/feedback/order/:orderId
     */
    async getOrderFeedback(req, res, next) {
      try {
        const { orderId } = req.params;
        const supabase = getClient();

        const { data, error } = await supabase
          .from('feedback')
          .select('*')
          .eq('order_id', orderId)
          .maybeSingle();

        if (error) return next(error);

        return res.status(200).json({ feedback: data || null });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * GET /api/farmer/settlements
     * Returns farmer's delivered sales summary and payout records.
     */
    async listFarmerSalesAndSettlements(req, res, next) {
      try {
        const supabase = getClient();

        const [{ data: deliveredOrders, error: ordErr }, { data: settlements, error: setErr }] =
          await Promise.all([
            supabase
              .from('orders')
              .select('id, order_number, subtotal, total_amount, delivered_at, created_at')
              .eq('farmer_id', req.user.id)
              .eq('status', 'delivered'),
            supabase
              .from('settlements')
              .select('*')
              .eq('farmer_id', req.user.id)
              .order('created_at', { ascending: false }),
          ]);

        if (ordErr) return next(ordErr);
        if (setErr) return next(setErr);

        const ordersList = deliveredOrders || [];
        const totalGrossSales = ordersList.reduce((sum, o) => sum + Number(o.subtotal || 0), 0);
        const totalSettled = (settlements || [])
          .filter((s) => s.status === 'paid')
          .reduce((sum, s) => sum + Number(s.net_amount || 0), 0);

        return res.status(200).json({
          summary: {
            deliveredOrdersCount: ordersList.length,
            totalGrossSales,
            totalSettled,
          },
          settlements: settlements || [],
        });
      } catch (err) {
        return next(err);
      }
    },
  };
}
