import { z } from 'zod';
import { getSupabaseAdmin } from '../services/supabaseAdmin.js';

const toggleFavoriteSchema = z.object({
  product_id: z.string().uuid('Invalid product id'),
});

/**
 * Customer favorites controllers.
 */
export function createFavoriteController(getClient = getSupabaseAdmin) {
  return {
    async listFavorites(req, res, next) {
      try {
        const supabase = getClient();
        const { data, error } = await supabase
          .from('favorites')
          .select(
            'id, product_id, created_at, product:products(*, farmer:profiles!products_farmer_id_fkey(id, full_name, farm_name), category:categories(id, name, name_om, name_am))'
          )
          .eq('customer_id', req.user.id)
          .order('created_at', { ascending: false });

        if (error) return next(error);
        return res.status(200).json({ favorites: data || [] });
      } catch (err) {
        return next(err);
      }
    },

    async addFavorite(req, res, next) {
      try {
        const parsed = toggleFavoriteSchema.parse(req.body);
        const supabase = getClient();

        const { data, error } = await supabase
          .from('favorites')
          .upsert(
            { customer_id: req.user.id, product_id: parsed.product_id },
            { onConflict: 'customer_id,product_id' }
          )
          .select('*')
          .single();

        if (error) return next(error);
        return res.status(201).json({ favorite: data });
      } catch (err) {
        return next(err);
      }
    },

    async removeFavorite(req, res, next) {
      try {
        const { productId } = req.params;
        const supabase = getClient();

        const { error } = await supabase
          .from('favorites')
          .delete()
          .eq('customer_id', req.user.id)
          .eq('product_id', productId);

        if (error) return next(error);
        return res.status(200).json({ message: 'Removed from favorites' });
      } catch (err) {
        return next(err);
      }
    },
  };
}
