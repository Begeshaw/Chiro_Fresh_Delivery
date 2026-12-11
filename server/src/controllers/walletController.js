import { getSupabaseAdmin } from '../services/supabaseAdmin.js';
import { walletTopupSchema } from '../validators/paymentValidators.js';

/**
 * Test-mode wallet ledger controllers.
 * Append-only ledger; no real money.
 */
export function createWalletController(getClient = getSupabaseAdmin) {
  return {
    /**
     * GET /api/wallet
     * Returns current balance and paginated ledger history for the signed-in user.
     */
    async getWallet(req, res, next) {
      try {
        const supabase = getClient();
        const page = Math.max(1, Number(req.query.page) || 1);
        const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 15));
        const from = (page - 1) * limit;
        const to = from + limit - 1;

        const { data: latest } = await supabase
          .from('wallet_entries')
          .select('balance_after')
          .eq('user_id', req.user.id)
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        const { data: entries, count, error } = await supabase
          .from('wallet_entries')
          .select('*', { count: 'exact' })
          .eq('user_id', req.user.id)
          .order('created_at', { ascending: false })
          .range(from, to);

        if (error) return next(error);

        const total = count || 0;
        return res.status(200).json({
          balance: Number(latest?.balance_after || 0),
          currency: 'ETB',
          entries: entries || [],
          pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
        });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * POST /api/wallet/topup
     * Adds test-mode funds to the user's append-only wallet ledger.
     */
    async topupTestWallet(req, res, next) {
      try {
        const parsed = walletTopupSchema.parse(req.body);
        const supabase = getClient();

        const txRef = `TOPUP-${parsed.idempotency_key}`;
        const { data: entry, error } = await supabase.rpc('record_wallet_entry', {
          p_user_id: req.user.id,
          p_order_id: null,
          p_entry_type: 'topup',
          p_amount: parsed.amount,
          p_tx_ref: txRef,
          p_description: 'Test-mode wallet top-up (no real money)',
        });

        if (error) return next(error);

        return res.status(201).json({
          entry,
          balance: Number(entry.balance_after),
        });
      } catch (err) {
        return next(err);
      }
    },
  };
}
