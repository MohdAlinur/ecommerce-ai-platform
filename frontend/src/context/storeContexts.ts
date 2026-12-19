import { createContext, useContext } from 'react';
import type { CartItem, Product } from '../types';
import type { ThemeMode } from '../utils/theme';

export interface ThemeContextType {
  theme: ThemeMode;
  resolvedTheme: ThemeMode;
  isDark: boolean;
  setTheme: (theme: ThemeMode) => void;
  toggleTheme: () => void;
}

export interface CartContextType {
  cartItems: CartItem[];
  totalItems: number;
  addToCart: (product: Product, quantity?: number, selectedVariants?: Record<string, string>) => void;
  removeFromCart: (productId: number) => void;
  updateQuantity: (productId: number, quantity: number) => void;
  clearCart: () => void;
  isCartOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
}

export interface CompareContextType {
  compareItems: Product[];
  addToCompare: (product: Product) => void;
  removeFromCompare: (productId: number) => void;
  clearCompare: () => void;
  isCompareOpen: boolean;
  openCompare: () => void;
  closeCompare: () => void;
}

export interface WishlistContextType {
  wishlistItems: Product[];
  toggleWishlist: (product: Product) => void;
  isSaved: (productId: number) => boolean;
}

export const CartContext = createContext<CartContextType | undefined>(undefined);
export const CompareContext = createContext<CompareContextType | undefined>(undefined);
export const WishlistContext = createContext<WishlistContextType | undefined>(undefined);
export const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const useCart = () => {
  const context = useContext(CartContext);
  if (context === undefined) throw new Error('useCart must be used within a CartProvider');
  return context;
};

export const useCompare = () => {
  const context = useContext(CompareContext);
  if (context === undefined) throw new Error('useCompare must be used within a CompareProvider');
  return context;
};

export const useWishlist = () => {
  const context = useContext(WishlistContext);
  if (!context) throw new Error('useWishlist must be used within a WishlistProvider');
  return context;
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used within a ThemeProvider');
  return context;
};
