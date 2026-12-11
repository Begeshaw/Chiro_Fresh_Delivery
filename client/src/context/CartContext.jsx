import { createContext, useContext, useEffect, useState } from 'react';

const CartContext = createContext(null);
const STORAGE_KEY = 'chiro_cart_v1';

const EMPTY_CART = { farmerId: null, farmerName: '', items: [] };

function loadInitialCart() {
  if (typeof window === 'undefined') return EMPTY_CART;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : EMPTY_CART;
  } catch {
    return EMPTY_CART;
  }
}

/**
 * Manages the shopping cart and enforces the single-farmer-per-order rule.
 */
export function CartProvider({ children }) {
  const [cart, setCart] = useState(loadInitialCart);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
    }
  }, [cart]);

  const addItem = (product, qty = 1) => {
    const farmerName = product.farmer?.farm_name || product.farmer?.full_name || '';

    if (cart.farmerId && cart.farmerId !== product.farmer_id && cart.items.length > 0) {
      return {
        added: false,
        conflict: true,
        existingFarmerName: cart.farmerName,
      };
    }

    setCart((prev) => {
      const existing = prev.items.find((i) => i.productId === product.id);
      const nextItems = existing
        ? prev.items.map((i) =>
            i.productId === product.id
              ? { ...i, quantity: Math.min(product.stock_qty, i.quantity + qty) }
              : i
          )
        : [
            ...prev.items,
            {
              productId: product.id,
              name: product.name,
              unit: product.unit,
              price: Number(product.price),
              stockQty: product.stock_qty,
              imageUrl: product.image_url || null,
              quantity: Math.min(product.stock_qty, Math.max(1, qty)),
            },
          ];

      return {
        farmerId: product.farmer_id,
        farmerName: farmerName || prev.farmerName,
        items: nextItems,
      };
    });

    return { added: true, conflict: false };
  };

  const replaceCartWithItem = (product, qty = 1) => {
    const farmerName = product.farmer?.farm_name || product.farmer?.full_name || '';
    setCart({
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
          quantity: Math.min(product.stock_qty, Math.max(1, qty)),
        },
      ],
    });
  };

  const updateQuantity = (productId, nextQty) => {
    setCart((prev) => {
      const items = prev.items
        .map((item) =>
          item.productId === productId
            ? { ...item, quantity: Math.min(item.stockQty, Math.max(0, nextQty)) }
            : item
        )
        .filter((item) => item.quantity > 0);

      if (items.length === 0) return EMPTY_CART;
      return { ...prev, items };
    });
  };

  const removeItem = (productId) => {
    setCart((prev) => {
      const items = prev.items.filter((i) => i.productId !== productId);
      return items.length === 0 ? EMPTY_CART : { ...prev, items };
    });
  };

  const clearCart = () => setCart(EMPTY_CART);

  const loadOrderIntoCart = (order) => {
    if (!order?.items?.length) return;
    const farmerName = order.farmer?.farm_name || order.farmer?.full_name || '';
    setCart({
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
    });
  };

  const itemCount = cart.items.reduce((sum, i) => sum + i.quantity, 0);
  const estimatedSubtotal = cart.items.reduce((sum, i) => sum + i.price * i.quantity, 0);

  return (
    <CartContext.Provider
      value={{
        cart,
        itemCount,
        estimatedSubtotal,
        addItem,
        replaceCartWithItem,
        updateQuantity,
        removeItem,
        clearCart,
        loadOrderIntoCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) {
    throw new Error('useCart must be used within CartProvider');
  }
  return ctx;
}
