import { supabase } from '../config/supabaseClient.js';
import { getSession } from './authService.js';

const STORAGE_KEY = 'chiro_cart_v1';
const EMPTY_CART = { farmerId: null, farmerName: '', items: [] };

export function getLocalCart() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : { ...EMPTY_CART, items: [] };
  } catch {
    return { ...EMPTY_CART, items: [] };
  }
}

function saveLocalCart(cart) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
  } catch {
    // Ignore storage quota / privacy mode blocks
  }
  window.dispatchEvent(new CustomEvent('chiro:cart-changed', { detail: cart }));
}

async function syncCartToSupabase(cart) {
  try {
    const session = await getSession();
    if (!session?.user) return;
    const customerId = session.user.id;

    if (!cart.items.length) {
      await supabase.from('carts').delete().eq('customer_id', customerId);
      return;
    }

    const { data: dbCart } = await supabase
      .from('carts')
      .upsert({ customer_id: customerId, farmer_id: cart.farmerId }, { onConflict: 'customer_id' })
      .select('id')
      .single();

    if (!dbCart) return;
    await supabase.from('cart_items').delete().eq('cart_id', dbCart.id);
    await supabase.from('cart_items').insert(
      cart.items.map((i) => ({
        cart_id: dbCart.id,
        product_id: i.productId,
        quantity: i.quantity,
      }))
    );
  } catch {
    // Non-blocking sync; local cart stays responsive
  }
}

export function getCartCount() {
  return getLocalCart().items.reduce((sum, i) => sum + i.quantity, 0);
}

export function getCartSubtotal() {
  return getLocalCart().items.reduce((sum, i) => sum + i.price * i.quantity, 0);
}

export function addToCart(product, quantity = 1) {
  const cart = getLocalCart();
  const farmerName = product.farmer?.farm_name || product.farmer?.full_name || '';

  if (cart.farmerId && cart.farmerId !== product.farmer_id && cart.items.length > 0) {
    return { added: false, conflict: true, existingFarmerName: cart.farmerName };
  }

  const existing = cart.items.find((i) => i.productId === product.id);
  const nextItems = existing
    ? cart.items.map((i) =>
        i.productId === product.id
          ? { ...i, quantity: Math.min(product.stock_qty, i.quantity + quantity) }
          : i
      )
    : [
        ...cart.items,
        {
          productId: product.id,
          name: product.name,
          unit: product.unit,
          price: Number(product.price),
          stockQty: product.stock_qty,
          imageUrl: product.image_url || null,
          quantity: Math.min(product.stock_qty, Math.max(1, quantity)),
        },
      ];

  const nextCart = {
    farmerId: product.farmer_id,
    farmerName: farmerName || cart.farmerName,
    items: nextItems,
  };
  saveLocalCart(nextCart);
  syncCartToSupabase(nextCart);
  return { added: true, conflict: false, cart: nextCart };
}

export function replaceCartWithProduct(product, quantity = 1) {
  const farmerName = product.farmer?.farm_name || product.farmer?.full_name || '';
  const nextCart = {
    farmerId: product.farmer_id,
    farmerName,
    items: [
      {
        productId: product.id,
        name: product.name,
        unit: product.unit,
        price: Number(product.price),
        stockQty: product.stock_qty,
        imageUrl: product.image_url || null,
        quantity: Math.min(product.stock_qty, Math.max(1, quantity)),
      },
    ],
  };
  saveLocalCart(nextCart);
  syncCartToSupabase(nextCart);
  return nextCart;
}

export function updateCartQuantity(productId, nextQty) {
  const cart = getLocalCart();
  const items = cart.items
    .map((i) => (i.productId === productId ? { ...i, quantity: Math.min(i.stockQty, Math.max(0, nextQty)) } : i))
    .filter((i) => i.quantity > 0);
  const nextCart = items.length ? { ...cart, items } : { ...EMPTY_CART, items: [] };
  saveLocalCart(nextCart);
  syncCartToSupabase(nextCart);
  return nextCart;
}

export function removeFromCart(productId) {
  const cart = getLocalCart();
  const items = cart.items.filter((i) => i.productId !== productId);
  const nextCart = items.length ? { ...cart, items } : { ...EMPTY_CART, items: [] };
  saveLocalCart(nextCart);
  syncCartToSupabase(nextCart);
  return nextCart;
}

export function clearCart() {
  const empty = { ...EMPTY_CART, items: [] };
  saveLocalCart(empty);
  syncCartToSupabase(empty);
}

export function loadOrderIntoCart(order) {
  if (!order?.items?.length) return;
  const farmerName = order.farmer?.farm_name || order.farmer?.full_name || '';
  const nextCart = {
    farmerId: order.farmer_id,
    farmerName,
    items: order.items.map((item) => ({
      productId: item.product_id,
      name: item.product_name,
      unit: item.unit,
      price: Number(item.unit_price),
      stockQty: Math.max(item.quantity, 50),
      imageUrl: null,
      quantity: item.quantity,
    })),
  };
  saveLocalCart(nextCart);
  syncCartToSupabase(nextCart);
}
