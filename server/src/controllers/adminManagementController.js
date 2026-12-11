import { getSupabaseAdmin } from '../services/supabaseAdmin.js';
import {
  categorySchema,
  createSettlementSchema,
  kebeleSchema,
  paySettlementSchema,
  updateCategorySchema,
  updateKebeleSchema,
} from '../validators/adminValidators.js';

function roundMoney(v) {
  return Math.round(Number(v) * 100) / 100;
}

/**
 * Admin management controllers: categories, kebeles, order monitor,
 * reports, settlements, and customer feedback.
 */
export function createAdminManagementController(getClient = getSupabaseAdmin) {
  return {
    // ---- Categories ----
    async listCategories(req, res, next) {
      try {
        const supabase = getClient();
        const { data, error } = await supabase
          .from('categories')
          .select('*')
          .order('name', { ascending: true });
        if (error) return next(error);
        return res.status(200).json({ categories: data || [] });
      } catch (err) {
        return next(err);
      }
    },

    async createCategory(req, res, next) {
      try {
        const parsed = categorySchema.parse(req.body);
        const supabase = getClient();
        const { data, error } = await supabase
          .from('categories')
          .insert(parsed)
          .select('*')
          .single();
        if (error) return next(error);
        return res.status(201).json({ category: data });
      } catch (err) {
        return next(err);
      }
    },

    async updateCategory(req, res, next) {
      try {
        const parsed = updateCategorySchema.parse(req.body);
        const supabase = getClient();
        const { data, error } = await supabase
          .from('categories')
          .update(parsed)
          .eq('id', req.params.id)
          .select('*')
          .single();
        if (error || !data) return res.status(404).json({ error: 'Category not found' });
        return res.status(200).json({ category: data });
      } catch (err) {
        return next(err);
      }
    },

    // ---- Kebeles & Delivery Fees ----
    async listKebeles(req, res, next) {
      try {
        const supabase = getClient();
        const { data, error } = await supabase
          .from('kebeles')
          .select('*')
          .order('name', { ascending: true });
        if (error) return next(error);
        return res.status(200).json({ kebeles: data || [] });
      } catch (err) {
        return next(err);
      }
    },

    async createKebele(req, res, next) {
      try {
        const parsed = kebeleSchema.parse(req.body);
        const supabase = getClient();
        const { data, error } = await supabase
          .from('kebeles')
          .insert(parsed)
          .select('*')
          .single();
        if (error) return next(error);
        return res.status(201).json({ kebele: data });
      } catch (err) {
        return next(err);
      }
    },

    async updateKebele(req, res, next) {
      try {
        const parsed = updateKebeleSchema.parse(req.body);
        const supabase = getClient();
        const { data, error } = await supabase
          .from('kebeles')
          .update(parsed)
          .eq('id', req.params.id)
          .select('*')
          .single();
        if (error || !data) return res.status(404).json({ error: 'Kebele not found' });
        return res.status(200).json({ kebele: data });
      } catch (err) {
        return next(err);
      }
    },

    // ---- Order Monitor ----
    async listAllOrders(req, res, next) {
      try {
        const supabase = getClient();
        const page = Math.max(1, Number(req.query.page) || 1);
        const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
        const from = (page - 1) * limit;
        const to = from + limit - 1;

        let query = supabase
          .from('orders')
          .select(
            '*, kebele:kebeles(id, name), farmer:profiles!orders_farmer_id_fkey(id, full_name, farm_name), customer:profiles!orders_customer_id_fkey(id, full_name, phone)',
            { count: 'exact' }
          )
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

    // ---- Reports & Analytics ----
    async getReports(req, res, next) {
      try {
        const supabase = getClient();

        const [{ data: orders, error: ordErr }, { data: items, error: itemErr }] =
          await Promise.all([
            supabase
              .from('orders')
              .select('id, status, subtotal, delivery_fee, total_amount, created_at, kebele:kebeles(id, name)'),
            supabase
              .from('order_items')
              .select('product_name, quantity, line_total, order_id'),
          ]);

        if (ordErr) return next(ordErr);
        if (itemErr) return next(itemErr);

        const orderList = orders || [];
        const statusCounts = {};
        const kebeleDemandMap = new Map();
        const salesByDayMap = new Map();
        const deliveredOrderIds = new Set();
        let totalDeliveredSales = 0;

        for (const o of orderList) {
          statusCounts[o.status] = (statusCounts[o.status] || 0) + 1;
          const kebeleName = o.kebele?.name || 'Unknown';
          kebeleDemandMap.set(kebeleName, (kebeleDemandMap.get(kebeleName) || 0) + 1);

          if (o.status === 'delivered') {
            deliveredOrderIds.add(o.id);
            const amount = Number(o.total_amount || 0);
            totalDeliveredSales = roundMoney(totalDeliveredSales + amount);
            const day = (o.created_at || '').slice(0, 10) || 'Unknown';
            salesByDayMap.set(day, roundMoney((salesByDayMap.get(day) || 0) + amount));
          }
        }

        const productSalesMap = new Map();
        for (const item of items || []) {
          if (!deliveredOrderIds.has(item.order_id)) continue;
          const prev = productSalesMap.get(item.product_name) || { name: item.product_name, quantity: 0, revenue: 0 };
          prev.quantity += Number(item.quantity || 0);
          prev.revenue = roundMoney(prev.revenue + Number(item.line_total || 0));
          productSalesMap.set(item.product_name, prev);
        }

        const topProducts = Array.from(productSalesMap.values())
          .sort((a, b) => b.revenue - a.revenue)
          .slice(0, 5);

        const demandByKebele = Array.from(kebeleDemandMap.entries())
          .map(([kebele, count]) => ({ kebele, count }))
          .sort((a, b) => b.count - a.count);

        const salesByDay = Array.from(salesByDayMap.entries())
          .map(([date, sales]) => ({ date, sales }))
          .sort((a, b) => a.date.localeCompare(b.date))
          .slice(-7);

        return res.status(200).json({
          totalOrders: orderList.length,
          totalDeliveredSales,
          statusCounts,
          topProducts,
          demandByKebele,
          salesByDay,
        });
      } catch (err) {
        return next(err);
      }
    },

    // ---- Settlements ----
    async listSettlements(req, res, next) {
      try {
        const supabase = getClient();
        const { data, error } = await supabase
          .from('settlements')
          .select('*, farmer:profiles!settlements_farmer_id_fkey(id, full_name, farm_name)')
          .order('created_at', { ascending: false });
        if (error) return next(error);
        return res.status(200).json({ settlements: data || [] });
      } catch (err) {
        return next(err);
      }
    },

    async createSettlement(req, res, next) {
      try {
        const parsed = createSettlementSchema.parse(req.body);
        if (parsed.period_end < parsed.period_start) {
          return res.status(400).json({ error: 'period_end must be on or after period_start' });
        }

        const supabase = getClient();
        const { data: orders, error: ordErr } = await supabase
          .from('orders')
          .select('id, subtotal, delivered_at, created_at')
          .eq('farmer_id', parsed.farmer_id)
          .eq('status', 'delivered');

        if (ordErr) return next(ordErr);

        const inPeriod = (orders || []).filter((o) => {
          const day = (o.delivered_at || o.created_at || '').slice(0, 10);
          return day >= parsed.period_start && day <= parsed.period_end;
        });

        const grossAmount = roundMoney(
          inPeriod.reduce((sum, o) => sum + Number(o.subtotal || 0), 0)
        );
        const platformFee = roundMoney((grossAmount * parsed.platform_fee_percent) / 100);
        const netAmount = roundMoney(grossAmount - platformFee);

        const { data: created, error: insErr } = await supabase
          .from('settlements')
          .insert({
            farmer_id: parsed.farmer_id,
            period_start: parsed.period_start,
            period_end: parsed.period_end,
            gross_amount: grossAmount,
            platform_fee: platformFee,
            net_amount: netAmount,
            status: 'pending',
            reference_note: parsed.reference_note || null,
          })
          .select('*')
          .single();

        if (insErr) return next(insErr);

        return res.status(201).json({ settlement: created, ordersIncluded: inPeriod.length });
      } catch (err) {
        return next(err);
      }
    },

    async markSettlementPaid(req, res, next) {
      try {
        const parsed = paySettlementSchema.parse(req.body || {});
        const supabase = getClient();

        const { data: updated, error } = await supabase
          .from('settlements')
          .update({
            status: 'paid',
            paid_by: req.user.id,
            paid_at: new Date().toISOString(),
            ...(parsed.reference_note ? { reference_note: parsed.reference_note } : {}),
          })
          .eq('id', req.params.id)
          .select('*')
          .single();

        if (error || !updated) {
          return res.status(404).json({ error: 'Settlement not found' });
        }

        await supabase.from('audit_logs').insert({
          actor_id: req.user.id,
          action: 'settlement_paid',
          entity_type: 'settlement',
          entity_id: updated.id,
          metadata: { farmer_id: updated.farmer_id, net_amount: updated.net_amount },
        });

        await supabase.from('notifications').insert({
          user_id: updated.farmer_id,
          title: 'Settlement paid',
          body: `Your farm payout of ${Number(updated.net_amount).toFixed(2)} ETB has been settled.`,
          type: 'payment',
        });

        return res.status(200).json({ settlement: updated });
      } catch (err) {
        return next(err);
      }
    },

    // ---- Feedback Monitor ----
    async listFeedback(req, res, next) {
      try {
        const supabase = getClient();
        const { data, error } = await supabase
          .from('feedback')
          .select(
            '*, order:orders(id, order_number), customer:profiles!feedback_customer_id_fkey(id, full_name), farmer:profiles!feedback_farmer_id_fkey(id, full_name, farm_name)'
          )
          .order('created_at', { ascending: false })
          .limit(50);

        if (error) return next(error);
        return res.status(200).json({ feedback: data || [] });
      } catch (err) {
        return next(err);
      }
    },
  };
}
