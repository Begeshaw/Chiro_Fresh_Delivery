import crypto from 'node:crypto';
import { getSupabaseAdmin, isSupabaseConfigured } from '../services/supabaseAdmin.js';
import {
  createProductSchema,
  updateProductSchema,
  uploadUrlSchema,
} from '../validators/productValidators.js';

const MIME_TO_EXT = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

const todayIso = () => new Date().toISOString().slice(0, 10);

const FALLBACK_SAMPLE_PRODUCTS = [
  {
    id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
    farmer_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
    category_id: '22222222-2222-4222-8222-222222222201',
    name: 'Fresh Red Tomatoes [Sample]',
    description: 'Ripe Chiro valley tomatoes picked this morning.',
    unit: 'kg',
    price: 45,
    stock_qty: 40,
    low_stock_threshold: 5,
    harvest_date: todayIso(),
    image_url: null,
    is_active: true,
    farmer: { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', full_name: 'Abebe Tadesse (Sample)', farm_name: 'Oda Green Valley Farm [Sample]' },
    category: { id: '22222222-2222-4222-8222-222222222201', name: 'Vegetables', name_om: 'Kuduraalee', name_am: 'አትክልቶች' },
  },
  {
    id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2',
    farmer_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1',
    category_id: '22222222-2222-4222-8222-222222222201',
    name: 'Red Onions [Sample]',
    description: 'Crisp organic red onions from local irrigated plots.',
    unit: 'kg',
    price: 60,
    stock_qty: 30,
    low_stock_threshold: 5,
    harvest_date: todayIso(),
    image_url: null,
    is_active: true,
    farmer: { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1', full_name: 'Abebe Tadesse (Sample)', farm_name: 'Oda Green Valley Farm [Sample]' },
    category: { id: '22222222-2222-4222-8222-222222222201', name: 'Vegetables', name_om: 'Kuduraalee', name_am: 'አትክልቶች' },
  },
  {
    id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee4',
    farmer_id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
    category_id: '22222222-2222-4222-8222-222222222202',
    name: 'Sweet Mangoes [Sample]',
    description: 'Juicy West Hararghe mangoes, naturally ripened.',
    unit: 'kg',
    price: 70,
    stock_qty: 25,
    low_stock_threshold: 5,
    harvest_date: todayIso(),
    image_url: null,
    is_active: true,
    farmer: { id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2', full_name: 'Chaltu Gemechu (Sample)', farm_name: 'Burqa Harvest Co-op [Sample]' },
    category: { id: '22222222-2222-4222-8222-222222222202', name: 'Fruits', name_om: 'Fuduraalee', name_am: 'ፍራፍሬዎች' },
  },
];

/**
 * Product catalogue, search, farmer CRUD, and signed image upload controllers.
 */
export function createProductController(
  getClient = getSupabaseAdmin,
  checkConfigured = isSupabaseConfigured
) {
  return {
    /**
     * GET /api/products
     * Public paginated catalogue. Hides sold-out (stock_qty = 0) and inactive products.
     */
    async listPublicProducts(req, res, next) {
      try {
        const page = Math.max(1, Number(req.query.page) || 1);
        const limit = Math.min(40, Math.max(1, Number(req.query.limit) || 12));
        const search = (req.query.q || '').trim();
        const categoryId = req.query.category_id || '';
        const farmerId = req.query.farmer_id || '';
        const sort = req.query.sort || 'freshness';

        if (!checkConfigured()) {
          let filtered = FALLBACK_SAMPLE_PRODUCTS.filter((p) => p.is_active && p.stock_qty > 0);
          if (search) {
            const term = search.toLowerCase();
            filtered = filtered.filter(
              (p) =>
                p.name.toLowerCase().includes(term) ||
                (p.description || '').toLowerCase().includes(term)
            );
          }
          if (categoryId) filtered = filtered.filter((p) => p.category_id === categoryId);
          if (farmerId) filtered = filtered.filter((p) => p.farmer_id === farmerId);
          if (sort === 'price_asc') filtered.sort((a, b) => a.price - b.price);
          if (sort === 'price_desc') filtered.sort((a, b) => b.price - a.price);

          const total = filtered.length;
          const items = filtered.slice((page - 1) * limit, page * limit);
          return res.status(200).json({
            products: items,
            pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
            source: 'sample',
          });
        }

        const supabase = getClient();
        const from = (page - 1) * limit;
        const to = from + limit - 1;

        let query = supabase
          .from('products')
          .select(
            '*, farmer:profiles!products_farmer_id_fkey(id, full_name, farm_name, farm_location), category:categories(id, name, name_om, name_am, slug)',
            { count: 'exact' }
          )
          .eq('is_active', true)
          .gt('stock_qty', 0);

        if (search) {
          const safe = search.replace(/[%_]/g, '');
          query = query.or(`name.ilike.%${safe}%,description.ilike.%${safe}%`);
        }
        if (categoryId) {
          query = query.eq('category_id', categoryId);
        }
        if (farmerId) {
          query = query.eq('farmer_id', farmerId);
        }

        if (sort === 'price_asc') {
          query = query.order('price', { ascending: true });
        } else if (sort === 'price_desc') {
          query = query.order('price', { ascending: false });
        } else {
          query = query.order('harvest_date', { ascending: false }).order('created_at', { ascending: false });
        }

        const { data, count, error } = await query.range(from, to);
        if (error) {
          return next(error);
        }

        const total = count || 0;
        return res.status(200).json({
          products: data || [],
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit)),
          },
          source: 'database',
        });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * GET /api/products/market-prices
     * Smart Feature 6: Today's market price board (min, avg, max per product).
     */
    async getMarketPriceBoard(req, res, next) {
      try {
        let rows = [];
        if (!checkConfigured()) {
          rows = FALLBACK_SAMPLE_PRODUCTS.filter((p) => p.is_active && p.stock_qty > 0);
        } else {
          const supabase = getClient();
          const { data, error } = await supabase
            .from('products')
            .select('name, unit, price, category:categories(name, name_om, name_am)')
            .eq('is_active', true)
            .gt('stock_qty', 0);

          if (error) return next(error);
          rows = data || [];
        }

        const groups = new Map();
        for (const p of rows) {
          const cleanName = p.name.replace(/\s*\[Sample\]\s*$/i, '').trim();
          const key = `${cleanName.toLowerCase()}::${p.unit}`;
          const price = Number(p.price);

          if (!groups.has(key)) {
            groups.set(key, {
              product_name: cleanName,
              unit: p.unit,
              category: p.category || null,
              min_price: price,
              max_price: price,
              total_price: price,
              listings_count: 1,
            });
          } else {
            const g = groups.get(key);
            g.min_price = Math.min(g.min_price, price);
            g.max_price = Math.max(g.max_price, price);
            g.total_price += price;
            g.listings_count += 1;
          }
        }

        const board = Array.from(groups.values())
          .map((g) => ({
            product_name: g.product_name,
            unit: g.unit,
            category: g.category,
            min_price: Math.round(g.min_price * 100) / 100,
            avg_price: Math.round((g.total_price / g.listings_count) * 100) / 100,
            max_price: Math.round(g.max_price * 100) / 100,
            listings_count: g.listings_count,
          }))
          .sort((a, b) => a.product_name.localeCompare(b.product_name));

        return res.status(200).json({
          date: todayIso(),
          items: board,
          source: checkConfigured() ? 'database' : 'sample',
        });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * GET /api/products/:id
     * Returns single active in-stock product details.
     */
    async getPublicProduct(req, res, next) {
      try {
        const { id } = req.params;
        if (!checkConfigured()) {
          const found = FALLBACK_SAMPLE_PRODUCTS.find((p) => p.id === id && p.is_active && p.stock_qty > 0);
          if (!found) return res.status(404).json({ error: 'Product not found' });
          return res.status(200).json({ product: found, source: 'sample' });
        }

        const supabase = getClient();
        const { data, error } = await supabase
          .from('products')
          .select(
            '*, farmer:profiles!products_farmer_id_fkey(id, full_name, farm_name, farm_location), category:categories(id, name, name_om, name_am, slug)'
          )
          .eq('id', id)
          .eq('is_active', true)
          .gt('stock_qty', 0)
          .single();

        if (error || !data) {
          return res.status(404).json({ error: 'Product not found' });
        }

        return res.status(200).json({ product: data, source: 'database' });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * GET /api/farmer/products
     * Lists all products owned by the logged-in approved farmer (including out-of-stock).
     */
    async listMyProducts(req, res, next) {
      try {
        const supabase = getClient();
        const page = Math.max(1, Number(req.query.page) || 1);
        const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
        const from = (page - 1) * limit;
        const to = from + limit - 1;

        const { data, count, error } = await supabase
          .from('products')
          .select('*, category:categories(id, name, name_om, name_am)', { count: 'exact' })
          .eq('farmer_id', req.user.id)
          .order('created_at', { ascending: false })
          .range(from, to);

        if (error) {
          return next(error);
        }

        const total = count || 0;
        return res.status(200).json({
          products: data || [],
          pagination: {
            page,
            limit,
            total,
            totalPages: Math.max(1, Math.ceil(total / limit)),
          },
        });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * POST /api/farmer/products/upload-url
     * Validates image type/size (JPG/PNG/WebP <= 2 MB) and issues a signed Supabase Storage upload URL.
     * Keeps zero image bytes in Express memory or disk (Vercel serverless safe).
     */
    async createUploadUrl(req, res, next) {
      try {
        const parsed = uploadUrlSchema.parse(req.body);
        const supabase = getClient();
        const ext = MIME_TO_EXT[parsed.mime_type];
        const objectPath = `${req.user.id}/${Date.now()}-${crypto.randomUUID()}.${ext}`;

        const { data, error } = await supabase.storage
          .from('product-images')
          .createSignedUploadUrl(objectPath);

        if (error || !data) {
          return next(error || new Error('Could not create upload URL'));
        }

        const { data: pubData } = supabase.storage
          .from('product-images')
          .getPublicUrl(objectPath);

        return res.status(200).json({
          uploadUrl: data.signedUrl,
          token: data.token,
          path: objectPath,
          publicUrl: pubData?.publicUrl || null,
        });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * POST /api/farmer/products
     * Creates a new product owned by the authenticated approved farmer.
     */
    async createProduct(req, res, next) {
      try {
        const parsed = createProductSchema.parse(req.body);
        const supabase = getClient();

        const payload = {
          ...parsed,
          farmer_id: req.user.id,
          harvest_date: parsed.harvest_date || todayIso(),
        };

        const { data, error } = await supabase
          .from('products')
          .insert(payload)
          .select('*')
          .single();

        if (error) {
          return next(error);
        }

        return res.status(201).json({ product: data });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * PATCH /api/farmer/products/:id
     * Updates a product after verifying ownership (farmer_id === req.user.id).
     */
    async updateProduct(req, res, next) {
      try {
        const { id } = req.params;
        const parsed = updateProductSchema.parse(req.body);
        const supabase = getClient();

        const { data: existing, error: fetchErr } = await supabase
          .from('products')
          .select('id, farmer_id')
          .eq('id', id)
          .single();

        if (fetchErr || !existing) {
          return res.status(404).json({ error: 'Product not found' });
        }

        if (existing.farmer_id !== req.user.id) {
          return res.status(403).json({ error: 'Forbidden: you can only edit your own products' });
        }

        const { data: updated, error } = await supabase
          .from('products')
          .update(parsed)
          .eq('id', id)
          .eq('farmer_id', req.user.id)
          .select('*')
          .single();

        if (error) {
          return next(error);
        }

        return res.status(200).json({ product: updated });
      } catch (err) {
        return next(err);
      }
    },

    /**
     * DELETE /api/farmer/products/:id
     * Deletes a product after verifying ownership.
     */
    async deleteProduct(req, res, next) {
      try {
        const { id } = req.params;
        const supabase = getClient();

        const { data: existing, error: fetchErr } = await supabase
          .from('products')
          .select('id, farmer_id')
          .eq('id', id)
          .single();

        if (fetchErr || !existing) {
          return res.status(404).json({ error: 'Product not found' });
        }

        if (existing.farmer_id !== req.user.id) {
          return res.status(403).json({ error: 'Forbidden: you can only delete your own products' });
        }

        const { error } = await supabase
          .from('products')
          .delete()
          .eq('id', id)
          .eq('farmer_id', req.user.id);

        if (error) {
          return next(error);
        }

        return res.status(200).json({ message: 'Product deleted' });
      } catch (err) {
        return next(err);
      }
    },
  };
}
