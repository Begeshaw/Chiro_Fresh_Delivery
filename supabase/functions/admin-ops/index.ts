import { corsHeaders, errorResponse, jsonResponse } from '../_shared/cors.ts';
import { authenticateRequest } from '../_shared/supabase.ts';

const roundMoney = (v: number) => Math.round(Number(v) * 100) / 100;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const auth = await authenticateRequest(req, ['admin']);
    if ('error' in auth) return errorResponse(auth.error, auth.status, auth.code);
    const { supabase, user } = auth;

    if (req.method === 'GET') {
      const [{ data: users }, { data: products }, { data: orders }, { data: items }, { data: payments }] =
        await Promise.all([
          supabase.from('profiles').select('id, role, approval_status'),
          supabase.from('products').select('id, is_active, stock_qty'),
          supabase.from('orders').select('id, status, total_amount, created_at, kebele:kebeles(name)'),
          supabase.from('order_items').select('order_id, product_name, quantity, line_total'),
          supabase.from('payments').select('id, provider, status, amount'),
        ]);

      const userCounts = { total: 0, customers: 0, farmers: 0, delivery: 0, pendingApprovals: 0 };
      for (const u of users || []) {
        userCounts.total += 1;
        if (u.role === 'customer') userCounts.customers += 1;
        if (u.role === 'farmer') userCounts.farmers += 1;
        if (u.role === 'delivery') userCounts.delivery += 1;
        if (u.approval_status === 'pending') userCounts.pendingApprovals += 1;
      }

      const statusCounts: Record<string, number> = {};
      const kebeleMap = new Map<string, number>();
      const salesByDayMap = new Map<string, number>();
      const deliveredIds = new Set<string>();
      let totalDeliveredSales = 0;

      for (const o of orders || []) {
        statusCounts[o.status] = (statusCounts[o.status] || 0) + 1;
        const kName = (o.kebele as { name?: string } | null)?.name || 'Unknown';
        kebeleMap.set(kName, (kebeleMap.get(kName) || 0) + 1);
        if (o.status === 'delivered') {
          deliveredIds.add(o.id);
          const amt = Number(o.total_amount || 0);
          totalDeliveredSales = roundMoney(totalDeliveredSales + amt);
          const day = (o.created_at || '').slice(0, 10);
          salesByDayMap.set(day, roundMoney((salesByDayMap.get(day) || 0) + amt));
        }
      }

      const prodMap = new Map<string, { name: string; quantity: number; revenue: number }>();
      for (const it of items || []) {
        if (!deliveredIds.has(it.order_id)) continue;
        const prev = prodMap.get(it.product_name) || { name: it.product_name, quantity: 0, revenue: 0 };
        prev.quantity += Number(it.quantity || 0);
        prev.revenue = roundMoney(prev.revenue + Number(it.line_total || 0));
        prodMap.set(it.product_name, prev);
      }

      return jsonResponse({
        userCounts,
        totalProducts: (products || []).length,
        activeProducts: (products || []).filter((p) => p.is_active && p.stock_qty > 0).length,
        totalOrders: (orders || []).length,
        totalDeliveredSales,
        statusCounts,
        topProducts: Array.from(prodMap.values()).sort((a, b) => b.revenue - a.revenue).slice(0, 6),
        demandByKebele: Array.from(kebeleMap.entries()).map(([kebele, count]) => ({ kebele, count })),
        salesByDay: Array.from(salesByDayMap.entries())
          .map(([date, sales]) => ({ date, sales }))
          .sort((a, b) => a.date.localeCompare(b.date))
          .slice(-7),
        paymentsCount: (payments || []).length,
      });
    }

    if (req.method !== 'POST') return errorResponse('Method not allowed', 405);
    const body = await req.json();
    const action = body.action;

    if (action === 'update_user_status') {
      const targetId = body.user_id;
      const nextStatus = body.approval_status;
      if (targetId === user.id) return errorResponse('Cannot modify your own approval status', 400);
      if (!['pending', 'approved', 'suspended'].includes(nextStatus)) {
        return errorResponse('Invalid approval status', 400);
      }

      const { data: updated, error } = await supabase
        .from('profiles')
        .update({ approval_status: nextStatus })
        .eq('id', targetId)
        .select('*')
        .single();
      if (error || !updated) return errorResponse('User not found', 404);

      await supabase.from('audit_logs').insert({
        actor_id: user.id,
        action: `user_status_${nextStatus}`,
        entity_type: 'profile',
        entity_id: targetId,
        metadata: { approval_status: nextStatus, role: updated.role },
      });

      await supabase.from('notifications').insert({
        user_id: targetId,
        title: 'Account status updated',
        body: `Your ${updated.role} account status is now: ${nextStatus}.`,
        type: 'account',
      });

      return jsonResponse({ user: updated });
    }

    if (action === 'review_verification') {
      const { verification_id, decision, rejection_reason } = body;
      if (!['approved', 'rejected'].includes(decision)) return errorResponse('Invalid decision', 400);

      const { data: ver, error: vErr } = await supabase
        .from('farmer_verifications')
        .update({
          status: decision,
          reviewed_by: user.id,
          reviewed_at: new Date().toISOString(),
          rejection_reason: decision === 'rejected' ? rejection_reason || 'Needs clearer documents' : null,
        })
        .eq('id', verification_id)
        .select('*')
        .single();

      if (vErr || !ver) return errorResponse('Verification request not found', 404);

      if (decision === 'approved') {
        await supabase
          .from('profiles')
          .update({ approval_status: 'approved' })
          .eq('id', ver.farmer_id);
      }

      await supabase.from('notifications').insert({
        user_id: ver.farmer_id,
        title: `Verification ${decision}`,
        body:
          decision === 'approved'
            ? 'Your farmer verification was approved. You can now list products!'
            : `Your verification was rejected: ${ver.rejection_reason}`,
        type: 'account',
      });

      return jsonResponse({ verification: ver });
    }

    if (action === 'create_settlement') {
      const { farmer_id, period_start, period_end, platform_fee_percent = 0, reference_note } = body;
      const { data: orders } = await supabase
        .from('orders')
        .select('subtotal, delivered_at, created_at')
        .eq('farmer_id', farmer_id)
        .eq('status', 'delivered');

      const inPeriod = (orders || []).filter((o) => {
        const d = (o.delivered_at || o.created_at || '').slice(0, 10);
        return d >= period_start && d <= period_end;
      });
      const gross = roundMoney(inPeriod.reduce((s, o) => s + Number(o.subtotal || 0), 0));
      const fee = roundMoney((gross * Number(platform_fee_percent)) / 100);
      const net = roundMoney(gross - fee);

      const { data: created, error } = await supabase
        .from('settlements')
        .insert({
          farmer_id,
          period_start,
          period_end,
          gross_amount: gross,
          platform_fee: fee,
          net_amount: net,
          status: 'pending',
          reference_note: reference_note || null,
        })
        .select('*')
        .single();
      if (error) return errorResponse(error.message, 400);
      return jsonResponse({ settlement: created }, 201);
    }

    if (action === 'pay_settlement') {
      const { data: updated, error } = await supabase
        .from('settlements')
        .update({
          status: 'paid',
          paid_by: user.id,
          paid_at: new Date().toISOString(),
          ...(body.reference_note ? { reference_note: body.reference_note } : {}),
        })
        .eq('id', body.settlement_id)
        .select('*')
        .single();
      if (error || !updated) return errorResponse('Settlement not found', 404);

      await supabase.from('audit_logs').insert({
        actor_id: user.id,
        action: 'settlement_paid',
        entity_type: 'settlement',
        entity_id: updated.id,
        metadata: { farmer_id: updated.farmer_id, net_amount: updated.net_amount },
      });

      await supabase.from('notifications').insert({
        user_id: updated.farmer_id,
        title: 'Settlement paid',
        body: `Your payout of ${Number(updated.net_amount).toFixed(2)} ETB has been marked paid.`,
        type: 'payment',
      });

      return jsonResponse({ settlement: updated });
    }

    return errorResponse('Unsupported admin action', 400);
  } catch (err) {
    return errorResponse(err instanceof Error ? err.message : 'Server error', 500);
  }
});
