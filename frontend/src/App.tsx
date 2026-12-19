import React, { useState, useEffect, useRef, useCallback, lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, useNavigate, useParams, useLocation, Link } from 'react-router-dom';
import { StorePage } from './pages/StorePage';
import { BrandLogo } from './components/BrandLogo';

const ProductDetail = lazy(() => import('./pages/ProductDetail').then((m) => ({ default: m.ProductDetail })));
const AdminDashboard = lazy(() => import('./pages/AdminDashboard').then((m) => ({ default: m.AdminDashboard })));
const CustomerDashboard = lazy(() => import('./pages/CustomerDashboard').then((m) => ({ default: m.CustomerDashboard })));
const AuthPage = lazy(() => import('./pages/AuthPage').then((m) => ({ default: m.AuthPage })));
const CarePage = lazy(() => import('./pages/CarePage').then((m) => ({ default: m.CarePage })));
import {
  fetchProfile, logoutUser, fetchCategories, fetchProducts, fetchAuthConfig,
  loginUser, signupUser, createOrder, validateDiscountCode, sendSupportChatMessage,
  GOOGLE_CLIENT_ID, googleLogin, loadGoogleGsiScript, getApiErrorMessage, resolveMediaUrl
} from './api';
import type {
  UserProfile, Category, Product, OrderData,
  GoogleAccountsWindow, GoogleCredentialResponse
} from './types';
import { CartProvider } from './context/CartContext';
import { WishlistProvider } from './context/WishlistContext';
import { CompareProvider } from './context/CompareContext';
import { ThemeProvider } from './context/ThemeContext';
import { useCart, useWishlist, useCompare, useTheme } from './context/storeContexts';
import SwitchButton from './components/kokonutui/switch-button';
import { SeedAvatar } from './components/kokonutui/avatar-picker';
import ParticleButton from './components/kokonutui/particle-button';
import ReceiptPrinter from './components/kokonutui/receipt-printer';
import AIReasoning from './components/kokonutui/ai-reasoning';
import { LabeledProgressIndicator } from './components/labeled-progress-indicator';
import { RevealAndCopy } from './components/reveal-copy';
import { FeedbackComponent } from './components/feedback';
import { orderToReceiptProps, buildAiReasoningSteps } from './utils/kokonutAdapters';
import { isSafeLinkUrl } from './utils/safeFormat';
import { tokenizeChatIcons, type ChatIconName } from './utils/chatIcons';
import {
  Search, User, Shield, LogOut, Phone, ChevronDown, X, ShoppingCart,
  CreditCard, Smartphone, Truck, Bot, Send, Bookmark, Scale,
  Eye, EyeOff, Menu, ShoppingBag, CheckCircle, Trash2, Tag,
  AlertCircle, MapPin, ExternalLink, RotateCcw, ArrowRight,
  Globe, CheckCircle2, XCircle, AlertTriangle, Package, Laptop,
  Headphones, Star, Flame, Lightbulb, ShieldCheck, ThumbsUp,
  Zap, Battery, Camera, Monitor, Lock, Award
} from 'lucide-react';

const CHAT_ICON_COMPONENTS: Record<ChatIconName, React.ComponentType<{ className?: string }>> = {
  globe: Globe,
  check: CheckCircle2,
  x: XCircle,
  alert: AlertTriangle,
  package: Package,
  truck: Truck,
  card: CreditCard,
  phone: Phone,
  smartphone: Smartphone,
  laptop: Laptop,
  headphones: Headphones,
  star: Star,
  flame: Flame,
  lightbulb: Lightbulb,
  search: Search,
  shield: ShieldCheck,
  'thumbs-up': ThumbsUp,
  bot: Bot,
  cart: ShoppingCart,
  tag: Tag,
  zap: Zap,
  battery: Battery,
  camera: Camera,
  monitor: Monitor,
  lock: Lock,
  award: Award,
};

function renderChatTextWithIcons(segment: string, isUser: boolean): React.ReactNode[] {
  const parts = tokenizeChatIcons(segment);
  return parts.map((part, idx) => {
    if (part.type === 'text') {
      return <React.Fragment key={idx}>{part.value}</React.Fragment>;
    }
    const IconComp = CHAT_ICON_COMPONENTS[part.name] || Globe;
    return (
      <IconComp
        key={idx}
        aria-hidden="true"
        className={`w-3.5 h-3.5 inline-block align-[-2px] mr-1 shrink-0 ${
          isUser ? 'text-white/90' : 'text-cobalt'
        }`}
      />
    );
  });
}

const slugify = (text: string) =>
  text.toString().toLowerCase().trim().replace(/\s+/g, '-').replace(/[^\w-]+/g, '').replace(/--+/g, '-');

function renderChatMarkdown(text: string, isUser: boolean = false) {
  const formatInline = (rawLine: string): React.ReactNode[] => {
    const normalized = rawLine.replace(/\*\*(\[[^\]]+\]\([^)]+\))\*\*/g, '$1');
    const tokens = normalized.split(/(\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*)/g);

    return tokens.map((tok, idx) => {
      const linkMatch = tok.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch) {
        const label = linkMatch[1].replace(/\*\*/g, '').trim();
        const url = linkMatch[2].trim();

        if (!isSafeLinkUrl(url)) {
          return <span key={idx}>{renderChatTextWithIcons(label, isUser)}</span>;
        }

        if (url.startsWith('/')) {
          return (
            <Link
              key={idx}
              to={url}
              className={`inline-flex items-center gap-1 font-medium underline transition-colors ${
                isUser ? 'text-white hover:text-white/80' : 'text-cobalt hover:text-cobalt-hover'
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5 shrink-0 inline" />
              <span>{renderChatTextWithIcons(label, isUser)}</span>
            </Link>
          );
        }

        return (
          <a
            key={idx}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 my-0.5 rounded-[6px] text-xs font-medium bg-primary text-primary-foreground hover:bg-primary-hover transition-colors"
          >
            <span>{renderChatTextWithIcons(label, true)}</span>
            <ExternalLink className="w-3 h-3 shrink-0" />
          </a>
        );
      }

      if (tok.startsWith('**') && tok.endsWith('**') && tok.length > 4) {
        return (
          <strong key={idx} className={isUser ? 'font-semibold text-white' : 'font-semibold text-ink'}>
            {renderChatTextWithIcons(tok.slice(2, -2), isUser)}
          </strong>
        );
      }

      return <React.Fragment key={idx}>{renderChatTextWithIcons(tok, isUser)}</React.Fragment>;
    });
  };

  const lines = (text || '').split('\n');
  return (
    <div className="space-y-1.5">
      {lines.map((rawLine, idx) => {
        const trimmed = rawLine.trim();
        if (!trimmed) return <div key={idx} className="h-1" />;

        const bulletMatch = trimmed.match(/^([*-•])\s+(.*)$/);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-0.5">
              <span className={`w-1.5 h-1.5 rounded-full mt-2 shrink-0 ${isUser ? 'bg-white/70' : 'bg-cobalt'}`} />
              <span className="flex-1 leading-relaxed">{formatInline(bulletMatch[2])}</span>
            </div>
          );
        }

        const numMatch = trimmed.match(/^(\d+)\.\s+(.*)$/);
        if (numMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-0.5">
              <span className={`text-xs font-mono tabular-nums font-medium mt-0.5 shrink-0 ${isUser ? 'text-white' : 'text-cobalt'}`}>
                {numMatch[1]}.
              </span>
              <span className="flex-1 leading-relaxed">{formatInline(numMatch[2])}</span>
            </div>
          );
        }

        return (
          <p key={idx} className="leading-relaxed">
            {formatInline(trimmed)}
          </p>
        );
      })}
    </div>
  );
}

const AI_CACHE_STORAGE_KEY = 'aura_ai_chat_cache_v17';
const AI_HISTORY_STORAGE_KEY = 'aura_ai_chat_history_v17';

const getCachedAiReply = (key: string): string | null => {
  try {
    const raw = sessionStorage.getItem(AI_CACHE_STORAGE_KEY);
    if (!raw) return null;
    const map = JSON.parse(raw);
    return map[key] || null;
  } catch {
    return null;
  }
};

const setCachedAiReply = (key: string, reply: string) => {
  try {
    const raw = sessionStorage.getItem(AI_CACHE_STORAGE_KEY);
    const map = raw ? JSON.parse(raw) : {};
    map[key] = reply;
    sessionStorage.setItem(AI_CACHE_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // Ignore storage quota errors
  }
};

function useIsMobileViewport() {
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 639px)').matches : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(max-width: 639px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isMobile;
}

function useVisualViewportHeight(active: boolean) {
  const [vh, setVh] = useState<number | null>(null);

  useEffect(() => {
    if (!active || typeof window === 'undefined' || !window.visualViewport) return;
    const vv = window.visualViewport;
    const update = () => setVh(Math.round(vv.height));
    update();
    vv.addEventListener('resize', update);
    return () => {
      vv.removeEventListener('resize', update);
      setVh(null);
    };
  }, [active]);

  return vh;
}

let scrollLockCount = 0;
function useBodyScrollLock(locked: boolean) {
  useEffect(() => {
    if (!locked) return;
    scrollLockCount += 1;
    document.body.style.overflow = 'hidden';
    return () => {
      scrollLockCount -= 1;
      if (scrollLockCount <= 0) {
        scrollLockCount = 0;
        document.body.style.overflow = '';
      }
    };
  }, [locked]);
}

function useHoverDropdown() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const lastPointerType = useRef<string>('mouse');

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return {
    open,
    close: () => setOpen(false),
    containerProps: {
      ref,
      onPointerEnter: (e: React.PointerEvent) => {
        lastPointerType.current = e.pointerType;
        if (e.pointerType === 'mouse') setOpen(true);
      },
      onPointerLeave: (e: React.PointerEvent) => {
        if (e.pointerType === 'mouse') setOpen(false);
      },
    },
    onTriggerClick: (e: React.MouseEvent) => {
      const viaMouse = lastPointerType.current === 'mouse' && e.detail > 0;
      setOpen(prev => (viaMouse ? true : !prev));
    },
  };
}

const getBrandsForCategory = (products: Product[], cat: Category) => {
  const matchedProds = products.filter(p => {
    return String(p.category) === String(cat.id) || String(p.category_name || '').toLowerCase() === String(cat.name || '').toLowerCase();
  });
  return Array.from(new Set(matchedProds.map(p => p.brand).filter((b): b is string => Boolean(b) && String(b).trim() !== '')));
};

function useCatalog() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  const reloadCatalog = useCallback(() => {
    Promise.all([fetchCategories(), fetchProducts()])
      .then(([cats, prods]) => {
        setCategories(cats);
        setProducts(prods);
      })
      .catch(console.error);
  }, []);

  useEffect(() => {
    reloadCatalog();
    window.addEventListener('catalog-updated', reloadCatalog);
    return () => window.removeEventListener('catalog-updated', reloadCatalog);
  }, [reloadCatalog]);

  return { categories, products, reloadCatalog };
}

function AuthModal({ isOpen, onClose, onSuccess }: { isOpen: boolean; onClose: () => void; onSuccess: () => void }) {
  const { isDark } = useTheme();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [formData, setFormData] = useState({
    identifier: '',
    name: '',
    phone: '',
    email: '',
    shipping_address: '',
    password: '',
    confirmPassword: ''
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [googleClientId, setGoogleClientId] = useState(GOOGLE_CLIENT_ID);

  useBodyScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen || googleClientId) return;
    let active = true;
    fetchAuthConfig().then((cfg) => {
      if (active && cfg.google_client_id) {
        setGoogleClientId(cfg.google_client_id);
      }
    });
    return () => { active = false; };
  }, [isOpen, googleClientId]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !googleClientId) return;

    return loadGoogleGsiScript(() => {
      const gsi = (window as GoogleAccountsWindow).google;
      if (!gsi) return;
      gsi.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (response: GoogleCredentialResponse) => {
          setLoading(true);
          try {
            await googleLogin(response.credential);
            onSuccess();
          } catch (err: unknown) {
            setError(getApiErrorMessage(err, 'Google sign-in failed'));
          } finally {
            setLoading(false);
          }
        }
      });
      const container = document.getElementById('googleSignInDiv');
      if (container) {
        container.innerHTML = '';
        const width = Math.min(380, Math.max(220, Math.floor(container.clientWidth || 320)));
        gsi.accounts.id.renderButton(
          container,
          {
            theme: isDark ? 'filled_black' : 'outline',
            size: 'large',
            width,
            shape: 'rectangular',
            text: mode === 'signup' ? 'signup_with' : 'signin_with',
          }
        );
      }
    });
  }, [isOpen, mode, isDark, googleClientId, onSuccess]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (mode === 'signup') {
      if (formData.password.length < 8) return setError('Password must be at least 8 characters');
      if (formData.password !== formData.confirmPassword) return setError('Passwords do not match');
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        await loginUser({ identifier: formData.identifier, password: formData.password });
      } else {
        await signupUser({
          name: formData.name,
          phone: formData.phone,
          email: formData.email,
          shipping_address: formData.shipping_address,
          password: formData.password
        });
      }
      onSuccess();
    } catch (err: unknown) {
      setError(getApiErrorMessage(err, 'Could not sign in. Check your credentials and try again.'));
    } finally {
      setLoading(false);
    }
  };

  const inputClass =
    'w-full bg-stone-ground border border-stone-border px-3.5 py-2.5 rounded-[8px] text-base sm:text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-cobalt focus:bg-surface transition-colors';
  const labelClass = 'block text-xs font-medium text-ink-secondary mb-1.5';

  return (
    <div className="fixed inset-0 z-[100] bg-black/60 overflow-y-auto overscroll-contain" role="dialog" aria-modal="true" aria-label={mode === 'login' ? 'Sign in' : 'Create account'}>
      <div className="flex min-h-full items-center justify-center p-4">
        <div className="bg-surface rounded-[16px] shadow-[0_16px_40px_rgba(0,0,0,0.22)] w-full max-w-[420px] p-6 sm:p-8 relative my-6 border border-stone-border animate-hw-enter">
          <button
            onClick={onClose}
            aria-label="Close"
            className="absolute top-4 right-4 text-ink-muted hover:text-ink hover:bg-stone-raised p-2 rounded-[8px] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="mb-6">
            <div className="mb-4">
              <BrandLogo size="sm" />
            </div>
            <h2 className="text-2xl font-medium text-ink tracking-[-0.02em]">
              {mode === 'login' ? 'Sign in to your account' : 'Create an account'}
            </h2>
            <p className="text-sm text-ink-secondary mt-1">
              {mode === 'login' ? 'Use your email, phone number, or username' : 'Save delivery addresses and track orders'}
            </p>
          </div>

          {error && (
            <div role="alert" className="mb-5 px-3.5 py-2.5 bg-negative-tint text-negative text-xs font-medium rounded-[8px] border border-negative/20 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'login' ? (
              <div>
                <label className={labelClass}>Email, phone, or username</label>
                <input
                  type="text"
                  required
                  className={inputClass}
                  value={formData.identifier}
                  onChange={e => setFormData({ ...formData, identifier: e.target.value })}
                  placeholder="name@example.com or 017XXXXXXXX"
                />
              </div>
            ) : (
              <>
                <div>
                  <label className={labelClass}>Full name</label>
                  <input
                    type="text"
                    required
                    className={inputClass}
                    value={formData.name}
                    onChange={e => setFormData({ ...formData, name: e.target.value })}
                    placeholder="Full name"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>Email address</label>
                    <input
                      type="email"
                      required
                      className={inputClass}
                      value={formData.email}
                      onChange={e => setFormData({ ...formData, email: e.target.value })}
                      placeholder="name@example.com"
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Phone number</label>
                    <input
                      type="tel"
                      required
                      className={inputClass}
                      value={formData.phone}
                      onChange={e => setFormData({ ...formData, phone: e.target.value })}
                      placeholder="017XXXXXXXX"
                    />
                  </div>
                </div>
                <div>
                  <label className={labelClass}>Default delivery address (optional)</label>
                  <input
                    type="text"
                    className={inputClass}
                    value={formData.shipping_address}
                    onChange={e => setFormData({ ...formData, shipping_address: e.target.value })}
                    placeholder="House, road, area, Dhaka"
                  />
                </div>
              </>
            )}

            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label className="text-xs font-medium text-ink-secondary">Password</label>
                {mode === 'signup' && <span className="text-xs text-ink-muted">Minimum 8 characters</span>}
              </div>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  className={`${inputClass} pr-10`}
                  value={formData.password}
                  onChange={e => setFormData({ ...formData, password: e.target.value })}
                  placeholder="Enter password"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink transition-colors"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {mode === 'signup' && (
              <div>
                <label className={labelClass}>Confirm password</label>
                <div className="relative">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    className={`${inputClass} pr-10`}
                    value={formData.confirmPassword}
                    onChange={e => setFormData({ ...formData, confirmPassword: e.target.value })}
                    placeholder="Re-enter password"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    aria-label={showConfirmPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-ink-muted hover:text-ink transition-colors"
                  >
                    {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-11 bg-primary hover:bg-primary-hover text-primary-foreground rounded-[8px] text-sm font-medium transition-colors disabled:opacity-60 active:scale-[0.98]"
            >
              {loading ? 'Processing...' : mode === 'login' ? 'Sign in' : 'Create account'}
            </button>
          </form>

          {googleClientId && (
            <>
              <div className="mt-5 flex items-center gap-3">
                <span className="h-px bg-stone-border flex-1" />
                <span className="text-xs text-ink-muted">or continue with Google</span>
                <span className="h-px bg-stone-border flex-1" />
              </div>

              <div id="googleSignInDiv" className="mt-4 flex justify-center w-full min-h-[44px]" />
            </>
          )}

          <div className="mt-6 text-center text-sm text-ink-secondary">
            {mode === 'login' ? 'New to AuraTech? ' : 'Already have an account? '}
            <button
              onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setError(''); }}
              className="text-cobalt hover:text-cobalt-hover font-medium underline"
            >
              {mode === 'login' ? 'Create an account' : 'Sign in'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function CartDrawer({ user, onOpenAuth }: { user: UserProfile | null; onOpenAuth: () => void }) {
  const { cartItems, removeFromCart, updateQuantity, clearCart, isCartOpen, closeCart } = useCart();
  const [step, setStep] = useState<'cart' | 'checkout' | 'payment' | 'success'>('cart');

  const [shippingInfo, setShippingInfo] = useState({
    name: '',
    email: '',
    phone: '',
    address: '',
    city: 'Dhaka',
    postal_code: '',
    country: 'Bangladesh',
    notes: ''
  });

  const [paymentMethod, setPaymentMethod] = useState<'card' | 'bkash' | 'nagad' | 'cod'>('card');
  const [cardDetails, setCardDetails] = useState({
    card_holder_name: '',
    card_number: '',
    card_expiry: '',
    card_cvv: ''
  });
  const [mobileDetails, setMobileDetails] = useState({
    payment_phone: '',
    bkash_trx_id: ''
  });

  const [promoInput, setPromoInput] = useState('');
  const [appliedDiscount, setAppliedDiscount] = useState<{ code: string; percent: number; amount: number } | null>(null);
  const [promoError, setPromoError] = useState('');
  const [checkoutError, setCheckoutError] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [completedOrder, setCompletedOrder] = useState<OrderData | null>(null);

  useBodyScrollLock(isCartOpen);

  useEffect(() => {
    if (!isCartOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeCart();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isCartOpen, closeCart]);

  const prefillKey = user ? `${user.id}:${isCartOpen ? 'open' : 'closed'}` : '';
  const [prevPrefillKey, setPrevPrefillKey] = useState(prefillKey);
  if (user && prevPrefillKey !== prefillKey) {
    setPrevPrefillKey(prefillKey);
    setShippingInfo(prev => ({
      ...prev,
      name: prev.name || user.name || `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.username || '',
      email: prev.email || user.email || '',
      phone: prev.phone || user.phone || '',
      address: prev.address || user.default_shipping_address || user.shipping_address || '',
      city: prev.city || user.city || 'Dhaka',
      postal_code: prev.postal_code || user.postal_code || ''
    }));
    setCardDetails(prev => ({
      ...prev,
      card_holder_name: prev.card_holder_name || user.name || user.username || ''
    }));
  }

  useEffect(() => {
    let timeoutId: ReturnType<typeof setTimeout>;
    if (!isCartOpen) {
      timeoutId = setTimeout(() => {
        setStep('cart');
        setCheckoutError('');
      }, 250);
    }
    return () => { if (timeoutId) clearTimeout(timeoutId); };
  }, [isCartOpen]);

  const subtotal = cartItems.reduce(
    (total, item) => total + Number(item.product.cash_discount_price || item.product.price || 0) * item.quantity,
    0
  );
  const discountAmount = appliedDiscount ? Math.round((subtotal * appliedDiscount.percent) / 100) : 0;
  const shippingFee = subtotal >= 5000 || subtotal === 0 ? 0 : 120;
  const grandTotal = Math.max(0, subtotal - discountAmount + shippingFee);

  if (!isCartOpen) return null;

  const formatCardNumber = (val: string) => {
    const digits = val.replace(/\D/g, '').slice(0, 16);
    return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
  };

  const formatExpiry = (val: string) => {
    const digits = val.replace(/\D/g, '').slice(0, 4);
    if (digits.length >= 3) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
    return digits;
  };

  const handleApplyPromo = async () => {
    setPromoError('');
    if (!promoInput.trim()) return;
    try {
      const res = await validateDiscountCode(promoInput.trim(), subtotal);
      setAppliedDiscount({
        code: res.code,
        percent: res.discount_percent,
        amount: res.discount_amount
      });
      setPromoInput('');
    } catch (err: unknown) {
      setPromoError(getApiErrorMessage(err, 'Invalid promo code'));
    }
  };

  const handleProceedToPayment = (e: React.FormEvent) => {
    e.preventDefault();
    setCheckoutError('');
    if (!shippingInfo.name.trim() || !shippingInfo.email.trim() || !shippingInfo.phone.trim() || !shippingInfo.address.trim()) {
      setCheckoutError('Complete all required delivery fields to continue');
      return;
    }
    setStep('payment');
  };

  const handleCompleteTransaction = async () => {
    setCheckoutError('');

    if (paymentMethod === 'card') {
      const rawDigits = cardDetails.card_number.replace(/\D/g, '');
      if (!cardDetails.card_holder_name.trim()) return setCheckoutError('Enter the cardholder name');
      if (rawDigits.length < 13 || rawDigits.length > 19) return setCheckoutError('Enter a valid 13 to 19 digit card number');
      if (!/^(0[1-9]|1[0-2])\/\d{2,4}$/.test(cardDetails.card_expiry.trim())) return setCheckoutError('Enter a valid expiry date (MM/YY)');
      if (!/^\d{3,4}$/.test(cardDetails.card_cvv.trim())) return setCheckoutError('Enter a valid 3 or 4 digit CVV');
    } else if (paymentMethod === 'bkash' || paymentMethod === 'nagad') {
      if (!mobileDetails.payment_phone.trim()) return setCheckoutError(`Enter your ${paymentMethod === 'bkash' ? 'bKash' : 'Nagad'} account number`);
      if (!mobileDetails.bkash_trx_id.trim()) return setCheckoutError('Enter the payment transaction ID (TrxID)');
    }

    setIsProcessing(true);
    try {
      const orderRes = await createOrder({
        items: cartItems.map(item => ({
          product_id: item.product.id,
          quantity: item.quantity,
          selected_variants: item.selectedVariants || {}
        })),
        shipping: shippingInfo,
        payment_method: paymentMethod,
        payment_details: paymentMethod === 'card' ? cardDetails : mobileDetails,
        discount_code: appliedDiscount?.code || '',
        shipping_fee: shippingFee,
        total: grandTotal
      });
      setCompletedOrder(orderRes);
      clearCart();
      setAppliedDiscount(null);
      setStep('success');
      window.dispatchEvent(new CustomEvent('catalog-updated'));
    } catch (err: unknown) {
      setCheckoutError(getApiErrorMessage(err, 'Order could not be submitted. Verify your details and try again.'));
    } finally {
      setIsProcessing(false);
    }
  };

  const fieldClass =
    'w-full bg-stone-ground border border-stone-border px-3.5 py-2.5 rounded-[8px] text-base sm:text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-cobalt focus:bg-surface transition-colors';
  const labelClass = 'block text-xs font-medium text-ink-secondary mb-1.5';

  return (
    <div className="fixed inset-0 z-[110] flex justify-end" role="dialog" aria-modal="true" aria-label="Shopping bag">
      <div className="absolute inset-0 bg-black/60" onClick={closeCart} />
      <div className="relative w-full max-w-[480px] bg-surface h-[100dvh] border-l border-stone-border shadow-[0_0_40px_rgba(0,0,0,0.24)] flex flex-col">
        <div className="px-6 h-16 border-b border-stone-border flex items-center justify-between bg-surface shrink-0">
          <div>
            <h2 className="text-base font-semibold text-ink flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-ink-secondary" />
              {step === 'cart' && `Shopping bag (${cartItems.reduce((a, b) => a + b.quantity, 0)})`}
              {step === 'checkout' && 'Delivery details'}
              {step === 'payment' && 'Payment method'}
              {step === 'success' && 'Order receipt'}
            </h2>
            {(step === 'checkout' || step === 'payment') && (
              <div className="flex items-center gap-2 mt-0.5 text-xs text-ink-muted">
                <span className={step === 'checkout' ? 'text-ink font-medium' : 'text-positive'}>1. Delivery</span>
                <span>/</span>
                <span className={step === 'payment' ? 'text-ink font-medium' : ''}>2. Payment</span>
              </div>
            )}
          </div>
          <button onClick={closeCart} aria-label="Close bag" className="p-2 text-ink-muted hover:text-ink hover:bg-stone-raised rounded-[8px] transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4 bg-stone-ground custom-scrollbar">
          {checkoutError && (
            <div role="alert" className="p-3 bg-negative-tint border border-negative/20 text-negative text-xs font-medium rounded-[8px] flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{checkoutError}</span>
            </div>
          )}

          {step === 'cart' && (
            cartItems.length === 0 ? (
              <div className="text-center py-24 text-ink-muted flex flex-col items-center">
                <ShoppingBag className="w-10 h-10 mb-3 text-stone-border-strong" />
                <p className="text-sm font-medium text-ink">Your shopping bag is empty</p>
                <p className="text-xs text-ink-muted mt-1">Add products from the catalog to start checkout</p>
              </div>
            ) : (
              <>
                <div className="space-y-3">
                  {cartItems.map((item, idx) => (
                    <div key={idx} className="flex gap-3.5 bg-surface p-3.5 rounded-[12px] border border-stone-border">
                      <img
                        src={resolveMediaUrl(item.product.image_display_url || item.product.image_url) || '/assets/auratech-logo-mark.png'}
                        alt={item.product.name}
                        className="w-20 h-20 shrink-0 object-contain rounded-[8px] border border-stone-border bg-white p-2"
                      />
                      <div className="flex-1 flex flex-col justify-between min-w-0">
                        <div>
                          <h4 className="font-medium text-sm text-ink line-clamp-1">{item.product.name}</h4>
                          {item.selectedVariants && Object.keys(item.selectedVariants).length > 0 && (
                            <p className="text-xs text-ink-muted mt-0.5 truncate">
                              {Object.entries(item.selectedVariants).map(([k, v]) => `${k}: ${v}`).join(' · ')}
                            </p>
                          )}
                          <p className="text-ink font-mono tabular-nums font-medium text-sm mt-1">
                            ৳{Number(item.product.cash_discount_price || item.product.price || 0).toLocaleString()}
                          </p>
                        </div>
                        <div className="flex items-center justify-between mt-2">
                          <div className="flex items-center border border-stone-border rounded-[6px] bg-stone-ground">
                            <button
                              onClick={() => updateQuantity(item.product.id, item.quantity - 1)}
                              aria-label="Decrease quantity"
                              className="w-7 h-7 flex items-center justify-center text-sm text-ink-secondary hover:text-ink hover:bg-surface rounded-l-[5px] transition-colors"
                            >
                              -
                            </button>
                            <span className="px-2.5 text-xs font-mono tabular-nums font-medium text-ink">{item.quantity}</span>
                            <button
                              onClick={() => updateQuantity(item.product.id, item.quantity + 1)}
                              aria-label="Increase quantity"
                              className="w-7 h-7 flex items-center justify-center text-sm text-ink-secondary hover:text-ink hover:bg-surface rounded-r-[5px] transition-colors"
                            >
                              +
                            </button>
                          </div>
                          <button
                            onClick={() => removeFromCart(item.product.id)}
                            aria-label={`Remove ${item.product.name}`}
                            className="text-ink-muted hover:text-negative p-1.5 rounded-[6px] hover:bg-negative-tint transition-colors"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="bg-surface p-4 rounded-[12px] border border-stone-border space-y-2.5">
                  <label className="text-xs font-medium text-ink-secondary flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-ink-muted" /> Promo code
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={promoInput}
                      onChange={e => setPromoInput(e.target.value.toUpperCase())}
                      placeholder="Enter code"
                      className="flex-1 bg-stone-ground border border-stone-border px-3 py-2 rounded-[8px] text-base sm:text-xs font-mono text-ink placeholder:font-sans placeholder:text-ink-muted focus:outline-none focus:border-cobalt focus:bg-surface transition-colors"
                    />
                    <button
                      type="button"
                      onClick={handleApplyPromo}
                      className="px-4 py-2 bg-primary hover:bg-primary-hover text-primary-foreground rounded-[8px] text-xs font-medium transition-colors"
                    >
                      Apply
                    </button>
                  </div>
                  {promoError && <p className="text-xs text-negative">{promoError}</p>}
                  {appliedDiscount && (
                    <div className="flex items-center justify-between text-xs font-medium text-positive bg-positive-tint border border-positive/20 px-3 py-2 rounded-[8px]">
                      <span>{appliedDiscount.code} applied ({appliedDiscount.percent}% off)</span>
                      <button onClick={() => setAppliedDiscount(null)} className="text-ink-secondary hover:text-negative underline">
                        Remove
                      </button>
                    </div>
                  )}
                </div>
              </>
            )
          )}

          {step === 'checkout' && (
            <form id="checkout-shipping-form" onSubmit={handleProceedToPayment} className="bg-surface p-5 rounded-[12px] border border-stone-border space-y-4">
              <div className="flex items-center gap-2 pb-3 border-b border-stone-border">
                <MapPin className="w-4 h-4 text-ink-secondary" />
                <h3 className="font-medium text-ink text-sm">Recipient & shipping address</h3>
              </div>

              <div>
                <label className={labelClass}>Full name</label>
                <input
                  type="text"
                  required
                  className={fieldClass}
                  value={shippingInfo.name}
                  onChange={e => setShippingInfo({ ...shippingInfo, name: e.target.value })}
                  placeholder="Recipient full name"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Email address</label>
                  <input
                    type="email"
                    required
                    className={fieldClass}
                    value={shippingInfo.email}
                    onChange={e => setShippingInfo({ ...shippingInfo, email: e.target.value })}
                    placeholder="name@example.com"
                  />
                </div>
                <div>
                  <label className={labelClass}>Phone number</label>
                  <input
                    type="tel"
                    required
                    className={fieldClass}
                    value={shippingInfo.phone}
                    onChange={e => setShippingInfo({ ...shippingInfo, phone: e.target.value })}
                    placeholder="017XXXXXXXX"
                  />
                </div>
              </div>

              <div>
                <label className={labelClass}>Street address</label>
                <textarea
                  rows={2}
                  required
                  className={`${fieldClass} resize-none`}
                  value={shippingInfo.address}
                  onChange={e => setShippingInfo({ ...shippingInfo, address: e.target.value })}
                  placeholder="House, road, sector, or area"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>City</label>
                  <input
                    type="text"
                    required
                    className={fieldClass}
                    value={shippingInfo.city}
                    onChange={e => setShippingInfo({ ...shippingInfo, city: e.target.value })}
                    placeholder="Dhaka"
                  />
                </div>
                <div>
                  <label className={labelClass}>Postal code</label>
                  <input
                    type="text"
                    className={fieldClass}
                    value={shippingInfo.postal_code}
                    onChange={e => setShippingInfo({ ...shippingInfo, postal_code: e.target.value })}
                    placeholder="1200"
                  />
                </div>
              </div>

              <div>
                <label className={labelClass}>Delivery note (optional)</label>
                <input
                  type="text"
                  className={fieldClass}
                  value={shippingInfo.notes}
                  onChange={e => setShippingInfo({ ...shippingInfo, notes: e.target.value })}
                  placeholder="Call before arrival or gate instructions"
                />
              </div>
            </form>
          )}

          {step === 'payment' && (
            <div className="space-y-4">
              {isProcessing && (
                <div className="bg-surface p-5 rounded-[12px] border border-stone-border flex justify-center">
                  <LabeledProgressIndicator
                    labels={['Validating stock...', 'Recording order...', 'Generating thermal receipt...']}
                    progress="75%"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-2.5">
                {([
                  { id: 'card' as const, label: 'Credit or debit card', icon: CreditCard },
                  { id: 'bkash' as const, label: 'bKash transfer', icon: Smartphone },
                  { id: 'nagad' as const, label: 'Nagad transfer', icon: Smartphone },
                  { id: 'cod' as const, label: 'Cash on delivery', icon: Truck }
                ]).map(m => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setPaymentMethod(m.id)}
                    className={`p-3.5 rounded-[10px] border text-left transition-colors flex items-center gap-2.5 ${
                      paymentMethod === m.id
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'bg-surface border-stone-border text-ink-secondary hover:border-stone-border-strong hover:text-ink'
                    }`}
                  >
                    <m.icon className="w-4 h-4 shrink-0" />
                    <span className="text-xs font-medium leading-tight">{m.label}</span>
                  </button>
                ))}
              </div>

              {paymentMethod === 'card' && (
                <div className="bg-surface p-5 rounded-[12px] border border-stone-border space-y-4">
                  <div className="flex items-center justify-between border-b border-stone-border pb-3">
                    <span className="text-sm font-medium text-ink">Card details</span>
                    <span className="text-xs text-ink-muted">Recorded on order</span>
                  </div>

                  <div>
                    <label className={labelClass}>Cardholder name</label>
                    <input
                      type="text"
                      required
                      placeholder="Name on card"
                      value={cardDetails.card_holder_name}
                      onChange={e => setCardDetails({ ...cardDetails, card_holder_name: e.target.value })}
                      className={fieldClass}
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Card number</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      required
                      placeholder="4532 0000 0000 0000"
                      value={cardDetails.card_number}
                      onChange={e => setCardDetails({ ...cardDetails, card_number: formatCardNumber(e.target.value) })}
                      className={`${fieldClass} font-mono tabular-nums`}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={labelClass}>Expiry (MM/YY)</label>
                      <input
                        type="text"
                        inputMode="numeric"
                        required
                        placeholder="08/29"
                        value={cardDetails.card_expiry}
                        onChange={e => setCardDetails({ ...cardDetails, card_expiry: formatExpiry(e.target.value) })}
                        className={`${fieldClass} font-mono tabular-nums`}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>CVV</label>
                      <input
                        type="password"
                        inputMode="numeric"
                        maxLength={4}
                        required
                        placeholder="000"
                        value={cardDetails.card_cvv}
                        onChange={e => setCardDetails({ ...cardDetails, card_cvv: e.target.value.replace(/\D/g, '').slice(0, 4) })}
                        className={`${fieldClass} font-mono tabular-nums`}
                      />
                    </div>
                  </div>
                  <p className="text-xs text-ink-muted leading-relaxed">
                    Checkout saves the last four digits and payment method with your order record; no external card gateway charge is executed in local mode.
                  </p>
                </div>
              )}

              {(paymentMethod === 'bkash' || paymentMethod === 'nagad') && (
                <div className="bg-surface p-5 rounded-[12px] border border-stone-border space-y-4">
                  <div className="flex items-center justify-between border-b border-stone-border pb-3">
                    <span className="text-sm font-medium text-ink">
                      {paymentMethod === 'bkash' ? 'bKash' : 'Nagad'} merchant transfer
                    </span>
                    <span className="text-xs font-mono tabular-nums text-ink-secondary">01700-000000</span>
                  </div>
                  <div>
                    <label className={labelClass}>
                      Sender {paymentMethod === 'bkash' ? 'bKash' : 'Nagad'} number
                    </label>
                    <input
                      type="tel"
                      required
                      placeholder="017XXXXXXXX"
                      value={mobileDetails.payment_phone}
                      onChange={e => setMobileDetails({ ...mobileDetails, payment_phone: e.target.value })}
                      className={fieldClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Transaction ID (TrxID)</label>
                    <input
                      type="text"
                      required
                      placeholder="BKA82910XY"
                      value={mobileDetails.bkash_trx_id}
                      onChange={e => setMobileDetails({ ...mobileDetails, bkash_trx_id: e.target.value.toUpperCase() })}
                      className={`${fieldClass} font-mono`}
                    />
                  </div>
                </div>
              )}

              {paymentMethod === 'cod' && (
                <div className="bg-surface p-5 rounded-[12px] border border-stone-border space-y-2">
                  <h4 className="font-medium text-sm text-ink">Cash on delivery</h4>
                  <p className="text-xs text-ink-secondary leading-relaxed">
                    Pay in cash when your parcel is delivered to <span className="font-medium text-ink">{shippingInfo.address}, {shippingInfo.city}</span>.
                  </p>
                </div>
              )}
            </div>
          )}

          {step === 'success' && completedOrder && (
            <div className="bg-surface p-5 rounded-[12px] border border-stone-border space-y-5">
              <div className="flex items-start gap-3 pb-4 border-b border-stone-border">
                <div className="w-10 h-10 bg-positive-tint border border-positive/20 text-positive rounded-[8px] flex items-center justify-center shrink-0">
                  <CheckCircle className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-semibold text-ink">Order recorded</h3>
                  <p className="text-xs font-mono tabular-nums text-ink-muted mt-0.5">
                    Order #{completedOrder.id}
                  </p>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs text-ink-muted block">Transaction reference</span>
                <RevealAndCopy cardNumber={completedOrder.transaction_id || `ORD-${completedOrder.id}`} />
              </div>

              <div className="flex justify-center">
                <ReceiptPrinter
                  {...orderToReceiptProps(completedOrder)}
                  compact
                />
              </div>

              <div className="bg-stone-ground p-4 rounded-[8px] border border-stone-border space-y-2.5 text-xs">
                <div className="flex justify-between gap-4">
                  <span className="text-ink-muted">Recipient</span>
                  <span className="font-medium text-ink">{completedOrder.customer_name}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-ink-muted">Phone</span>
                  <span className="font-mono tabular-nums text-ink">{completedOrder.phone}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-ink-muted">Address</span>
                  <span className="font-medium text-ink text-right max-w-[65%]">{completedOrder.shipping_address}, {completedOrder.city}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-ink-muted">Payment</span>
                  <span className={`font-medium ${completedOrder.payment_status === 'PAID' ? 'text-positive' : 'text-warning'}`}>
                    {completedOrder.payment_status} ({completedOrder.masked_card || completedOrder.payment_method.toUpperCase()})
                  </span>
                </div>
                <div className="flex justify-between items-baseline pt-2.5 border-t border-stone-border text-sm">
                  <span className="font-medium text-ink">Total</span>
                  <span className="font-mono tabular-nums font-semibold text-ink">৳{Number(completedOrder.total_amount).toLocaleString()}</span>
                </div>
              </div>

              <button
                onClick={closeCart}
                className="w-full h-11 bg-primary hover:bg-primary-hover text-primary-foreground font-medium rounded-[8px] transition-colors text-sm"
              >
                Continue shopping
              </button>
            </div>
          )}
        </div>

        {step !== 'success' && cartItems.length > 0 && (
          <div className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] border-t border-stone-border bg-surface space-y-3.5 shrink-0">
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between text-ink-secondary">
                <span>Subtotal</span>
                <span className="font-mono tabular-nums">৳{subtotal.toLocaleString()}</span>
              </div>
              {discountAmount > 0 && (
                <div className="flex justify-between text-positive font-medium">
                  <span>Discount ({appliedDiscount?.code})</span>
                  <span className="font-mono tabular-nums">-৳{discountAmount.toLocaleString()}</span>
                </div>
              )}
              <div className="flex justify-between text-ink-secondary">
                <span>Delivery</span>
                <span className="font-mono tabular-nums">{shippingFee === 0 ? 'Free' : `৳${shippingFee}`}</span>
              </div>
              <div className="flex justify-between items-baseline text-ink pt-2.5 border-t border-stone-border">
                <span className="font-medium text-sm">Total payable</span>
                <span className="font-mono tabular-nums font-semibold text-lg">৳{grandTotal.toLocaleString()}</span>
              </div>
            </div>

            {step === 'cart' && (
              <button
                onClick={() => {
                  if (!user) {
                    closeCart();
                    onOpenAuth();
                  } else {
                    setStep('checkout');
                  }
                }}
                className="w-full h-11 bg-primary hover:bg-primary-hover text-primary-foreground rounded-[8px] font-medium text-sm transition-colors active:scale-[0.98]"
              >
                {user ? 'Proceed to checkout' : 'Sign in to checkout'}
              </button>
            )}

            {step === 'checkout' && (
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setStep('cart')}
                  className="px-4 h-11 border border-stone-border rounded-[8px] text-xs font-medium text-ink-secondary hover:text-ink hover:bg-stone-ground transition-colors"
                >
                  Back
                </button>
                <button
                  type="submit"
                  form="checkout-shipping-form"
                  className="flex-1 h-11 bg-primary hover:bg-primary-hover text-primary-foreground rounded-[8px] font-medium text-sm transition-colors active:scale-[0.98]"
                >
                  Continue to payment
                </button>
              </div>
            )}

            {step === 'payment' && (
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => setStep('checkout')}
                  className="px-4 h-11 border border-stone-border rounded-[8px] text-xs font-medium text-ink-secondary hover:text-ink hover:bg-stone-ground transition-colors"
                >
                  Back
                </button>
                <ParticleButton
                  type="button"
                  fullWidth
                  status={isProcessing ? 'pending' : 'idle'}
                  disabled={isProcessing}
                  pendingLabel="Submitting order..."
                  onClick={handleCompleteTransaction}
                  className="flex-1 h-11 bg-primary hover:bg-primary-hover text-primary-foreground rounded-[8px] font-medium text-sm"
                >
                  Place order · ৳{grandTotal.toLocaleString()}
                </ParticleButton>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function CompareDrawer() {
  const { compareItems, removeFromCompare, clearCompare, isCompareOpen, closeCompare } = useCompare();

  useBodyScrollLock(isCompareOpen);

  useEffect(() => {
    if (!isCompareOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeCompare();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isCompareOpen, closeCompare]);

  if (!isCompareOpen) return null;

  const handleAICompare = () => {
    if (compareItems.length >= 2) {
      window.dispatchEvent(new CustomEvent('open-ai-compare', { detail: compareItems }));
      closeCompare();
    } else {
      alert('Select at least 2 products to compare with Aura AI.');
    }
  };

  return (
    <div className="fixed inset-0 z-[110] flex justify-end" role="dialog" aria-modal="true" aria-label="Compare products">
      <div className="absolute inset-0 bg-black/60" onClick={closeCompare} />
      <div className="relative w-full max-w-5xl bg-stone-ground h-[100dvh] border-l border-stone-border shadow-[0_0_40px_rgba(0,0,0,0.24)] flex flex-col">
        <div className="px-6 h-16 border-b border-stone-border flex items-center justify-between bg-surface shrink-0">
          <div className="flex items-center gap-3">
            <Scale className="w-4 h-4 text-ink-secondary" />
            <h2 className="text-base font-semibold text-ink">Hardware comparison</h2>
            <span className="text-xs font-mono tabular-nums text-ink-muted bg-stone-raised px-2 py-0.5 rounded-[6px]">
              {compareItems.length}/4
            </span>
          </div>
          <button onClick={closeCompare} aria-label="Close compare" className="p-2 text-ink-muted hover:text-ink hover:bg-stone-raised rounded-[8px] transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain p-5 sm:p-6 custom-scrollbar">
          {compareItems.length === 0 ? (
            <div className="text-center mt-24 space-y-3 flex flex-col items-center">
              <Scale className="w-10 h-10 text-stone-border-strong" />
              <h3 className="text-lg font-medium text-ink">No products queued</h3>
              <p className="text-sm text-ink-secondary max-w-sm">Select the compare icon on up to four items in the catalog to inspect specs side by side.</p>
            </div>
          ) : (
            <div className="flex gap-4 min-h-full overflow-x-auto pb-4 snap-x snap-mandatory sm:snap-none">
              {compareItems.map((product) => (
                <div key={product.id} className="min-w-[260px] w-[82%] sm:min-w-[270px] sm:w-1/2 md:w-1/3 lg:w-1/4 snap-start bg-surface rounded-[12px] border border-stone-border flex flex-col relative overflow-hidden shrink-0">
                  <button
                    onClick={() => removeFromCompare(product.id)}
                    aria-label={`Remove ${product.name}`}
                    className="absolute top-3 right-3 p-1.5 bg-surface border border-stone-border text-ink-muted hover:text-negative hover:border-negative/30 rounded-[6px] transition-colors z-10"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                  <div className="p-5 h-44 sm:h-48 flex items-center justify-center border-b border-stone-border bg-white">
                    <img
                      src={resolveMediaUrl(product.image_display_url || product.image_url) || '/assets/auratech-logo-mark.png'}
                      alt={product.name}
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  {/* Signature 1px hardware datum strip */}
                  <div className="px-4 py-2 bg-stone-ground border-b border-stone-border flex items-center justify-between text-xs font-mono tabular-nums">
                    <span className="text-ink-muted truncate max-w-[55%]">{product.product_code || `AT-${product.id}`}</span>
                    <span className="flex items-center gap-1.5 text-ink">
                      <span className={`w-1.5 h-1.5 rounded-full ${product.stock === 0 ? 'bg-negative' : product.stock <= 5 ? 'bg-warning' : 'bg-positive'}`} />
                      {product.stock > 0 ? `${product.stock} in stock` : 'Out'}
                    </span>
                  </div>
                  <div className="p-4 flex-1 flex flex-col">
                    <span className="text-xs text-ink-muted mb-1">{product.brand || product.category_name}</span>
                    <h3 className="font-medium text-sm text-ink mb-2 line-clamp-2 leading-snug">{product.name}</h3>
                    <p className="text-ink font-mono tabular-nums font-semibold text-lg mb-4">
                      ৳{Number(product.cash_discount_price || product.price || 0).toLocaleString()}
                    </p>

                    <div className="mt-auto pt-3 border-t border-stone-border space-y-2">
                      <h4 className="text-xs font-medium text-ink-secondary">Key specifications</h4>
                      <ul className="text-xs text-ink-secondary space-y-1.5">
                        {Array.isArray(product.key_features) && product.key_features.length > 0 ? (
                          product.key_features.slice(0, 4).map((f, i) => (
                            <li key={i} className="line-clamp-2 flex gap-2 leading-relaxed">
                              <span className="text-stone-border-strong shrink-0">-</span>
                              <span>{typeof f === 'string' ? f : JSON.stringify(f)}</span>
                            </li>
                          ))
                        ) : (
                          <li className="text-ink-muted">Standard specification sheet</li>
                        )}
                      </ul>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {compareItems.length > 0 && (
          <div className="px-6 py-4 border-t border-stone-border bg-surface flex gap-3 shrink-0">
            <button
              onClick={clearCompare}
              className="shrink-0 px-4 h-11 text-xs border border-stone-border font-medium text-ink-secondary rounded-[8px] hover:bg-stone-ground hover:text-ink transition-colors"
            >
              Clear list
            </button>
            <button
              onClick={handleAICompare}
              disabled={compareItems.length < 2}
              className="flex-1 min-w-0 h-11 px-4 bg-primary hover:bg-primary-hover text-primary-foreground rounded-[8px] text-sm font-medium flex items-center justify-center gap-2 disabled:opacity-50 transition-colors active:scale-[0.98]"
            >
              <Bot className="w-4 h-4 shrink-0" /> Compare with Aura AI
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

const DEFAULT_WELCOME_MESSAGE = {
  role: 'ai' as const,
  content: 'Ask Aura AI to compare hardware specs, filter by budget in BDT, or get step-by-step help with accounts and orders.'
};

const AIAssistant: React.FC<{ products: Product[] }> = ({ products }) => {
  const location = useLocation();
  const isMobile = useIsMobileViewport();
  const [isOpen, setIsOpen] = useState(false);
  const mobileViewportHeight = useVisualViewportHeight(isOpen && isMobile);

  useBodyScrollLock(isOpen && isMobile);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen]);
  const [messages, setMessages] = useState<{ role: 'user' | 'ai'; content: string }[]>(() => {
    try {
      const saved = sessionStorage.getItem(AI_HISTORY_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return [DEFAULT_WELCOME_MESSAGE];
  });
  const [input, setInput] = useState('');
  const [lastUserPrompt, setLastUserPrompt] = useState('');
  const [lastAiMode, setLastAiMode] = useState<'chat' | 'compare'>('chat');
  const [isTyping, setIsTyping] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const sendingRef = useRef(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const activeViewedProduct = React.useMemo(() => {
    const match = location.pathname.match(/^\/product\/(\d+)/);
    if (!match) return null;
    const pid = Number(match[1]);
    return products.find(p => p.id === pid) || null;
  }, [location.pathname, products]);

  useEffect(() => {
    try {
      sessionStorage.setItem(AI_HISTORY_STORAGE_KEY, JSON.stringify(messages.slice(-20)));
    } catch {
      // Ignore storage errors
    }
    if (messagesEndRef.current) messagesEndRef.current.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown(c => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  useEffect(() => {
    const openHandler = () => setIsOpen(true);
    window.addEventListener('open-ai-assistant', openHandler);
    return () => window.removeEventListener('open-ai-assistant', openHandler);
  }, []);

  const handleResetChat = () => {
    try {
      sessionStorage.removeItem(AI_CACHE_STORAGE_KEY);
      sessionStorage.removeItem(AI_HISTORY_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    setMessages([DEFAULT_WELCOME_MESSAGE]);
    setInput('');
  };

  useEffect(() => {
    const handleAICompareEvent = async (e: Event) => {
      if (sendingRef.current) return;
      const items = (e as CustomEvent<Product[]>).detail;
      setIsOpen(true);

      const productNames = items.map((i, idx) => `${idx + 1}. **${i.name}** (Price: ৳${i.cash_discount_price || i.price})`).join(', ');
      const userPrompt = `Compare these ${items.length} products and tell me which one is best for my needs: ${productNames}`;

      const contextPayload = JSON.stringify({
        comparison_data: items.map(i => ({
          id: i.id,
          name: i.name,
          category: i.category_name || 'Tech',
          brand: i.brand,
          price: i.cash_discount_price,
          features: Array.isArray(i.key_features) ? i.key_features.slice(0, 3) : [],
          description: (i.description || '').slice(0, 150)
        }))
      });

      const cacheKey = `compare_v15::${items.map(i => i.id).sort().join('-')}::${userPrompt.toLowerCase()}`;
      const cached = getCachedAiReply(cacheKey);

      setMessages(prev => [...prev, { role: 'user', content: userPrompt }]);

      if (cached) {
        setMessages(prev => [...prev, { role: 'ai', content: cached }]);
        return;
      }

      sendingRef.current = true;
      setLastAiMode('compare');
      setLastUserPrompt(userPrompt);
      setIsTyping(true);
      try {
        const recentHistory = messages.slice(-4).map(m => ({
          role: m.role === 'ai' ? 'model' : 'user',
          parts: [{ text: m.content.slice(0, 250) }]
        }));
        const response = await sendSupportChatMessage(recentHistory, userPrompt, contextPayload);
        if (response.reply) {
          setCachedAiReply(cacheKey, response.reply);
        }
        setMessages(prev => [...prev, { role: 'ai', content: response.reply }]);
        setCooldown(2);
      } catch {
        setMessages(prev => [...prev, { role: 'ai', content: 'Connection error while comparing products. Try again shortly.' }]);
      } finally {
        setIsTyping(false);
        sendingRef.current = false;
      }
    };

    window.addEventListener('open-ai-compare', handleAICompareEvent);
    return () => window.removeEventListener('open-ai-compare', handleAICompareEvent);
  }, [messages]);

  const handleSend = async (messageText: string) => {
    const cleanText = messageText.trim();
    if (!cleanText || isTyping || cooldown > 0 || sendingRef.current) return;

    const currentHistorySnapshot = [...messages];
    setMessages(prev => [...prev, { role: 'user', content: cleanText }]);
    setInput('');

    let activeProductContext = '';
    if (activeViewedProduct) {
      activeProductContext = `Viewing: ${activeViewedProduct.name} | Category: ${activeViewedProduct.category_name || 'Tech'} | Brand: ${activeViewedProduct.brand || 'AuraTech'} | Price: ৳${activeViewedProduct.cash_discount_price} | Features: ${JSON.stringify((activeViewedProduct.key_features || []).slice(0, 3))}`;
    }

    const cacheKey = `chat_v15::${activeViewedProduct?.id || 'global'}::${cleanText.toLowerCase()}`;
    const cached = getCachedAiReply(cacheKey);
    if (cached && currentHistorySnapshot.length <= 2) {
      setMessages(prev => [...prev, { role: 'ai', content: cached }]);
      return;
    }

    sendingRef.current = true;
    setLastAiMode('chat');
    setLastUserPrompt(cleanText);
    setIsTyping(true);

    try {
      const recentHistory = currentHistorySnapshot.slice(-4).map(m => ({
        role: m.role === 'ai' ? 'model' : 'user',
        parts: [{ text: m.content.slice(0, 250) }]
      }));
      const response = await sendSupportChatMessage(recentHistory, cleanText, activeProductContext || undefined);
      if (response.reply) {
        setCachedAiReply(cacheKey, response.reply);
      }
      setMessages(prev => [...prev, { role: 'ai', content: response.reply }]);
      setCooldown(2);
    } catch {
      setMessages(prev => [...prev, { role: 'ai', content: 'Connection error. Try again shortly.' }]);
    } finally {
      setIsTyping(false);
      sendingRef.current = false;
    }
  };

  const quickActions = [
    'Help me choose a smartphone',
    'How to purchase a product?',
    'How to create an account?'
  ];

  return (
    <>
      <button
        onClick={() => setIsOpen(true)}
        aria-label="Open Aura AI assistant"
        className={`fixed bottom-5 right-5 sm:bottom-6 sm:right-6 z-40 bg-primary hover:bg-primary-hover text-primary-foreground h-11 px-4 rounded-[10px] border border-white/15 shadow-[0_8px_24px_rgba(0,0,0,0.22)] transition-[transform,opacity,background-color] duration-200 ease-hardware flex items-center gap-2 text-sm font-medium active:scale-[0.98] ${
          isOpen ? 'translate-y-2 opacity-0 pointer-events-none invisible' : 'translate-y-0 opacity-100 visible'
        }`}
      >
        <Bot className="w-4 h-4" />
        <span>Aura AI</span>
      </button>

      <div
        role="dialog"
        aria-modal={isOpen && isMobile ? 'true' : undefined}
        aria-hidden={!isOpen}
        inert={!isOpen}
        aria-label="Aura AI assistant"
        style={isMobile && mobileViewportHeight ? { height: `${mobileViewportHeight}px` } : undefined}
        className={`fixed z-[120] bg-surface shadow-[0_16px_48px_rgba(0,0,0,0.28)] flex flex-col border-0 sm:border border-stone-border overflow-hidden transition-[transform,opacity] duration-200 ease-hardware origin-bottom-right
        inset-0 h-[100dvh] max-h-[100dvh] rounded-none
        sm:inset-auto sm:right-6 sm:bottom-6 sm:w-[420px] sm:h-[580px] sm:max-h-[82vh] sm:rounded-[16px]
        ${isOpen ? 'translate-y-0 opacity-100 visible' : 'translate-y-4 opacity-0 pointer-events-none invisible'}`}
      >
        <div className="bg-[#141618] dark:bg-surface px-4 h-14 sm:h-15 flex justify-between items-center text-white dark:text-ink shrink-0 border-b border-white/10 dark:border-stone-border">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 shrink-0 bg-white/10 dark:bg-stone-raised rounded-[6px] flex items-center justify-center">
              <Bot className="w-4 h-4 text-white dark:text-cobalt" />
            </div>
            <div className="min-w-0">
              <h3 className="font-medium text-white dark:text-ink text-sm leading-tight">Aura AI</h3>
              <span className="text-xs text-white/65 dark:text-ink-muted block truncate">
                {activeViewedProduct ? `Context: ${activeViewedProduct.name.slice(0, 26)}` : 'Hardware & support desk'}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={handleResetChat}
              title="Reset conversation"
              aria-label="Reset conversation"
              className="hover:bg-white/10 dark:hover:bg-stone-raised w-10 h-10 sm:w-9 sm:h-9 flex items-center justify-center rounded-[8px] transition-colors text-white/75 hover:text-white dark:text-ink-muted dark:hover:text-ink"
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              aria-label="Close assistant"
              className="hover:bg-white/10 dark:hover:bg-stone-raised w-10 h-10 sm:w-9 sm:h-9 flex items-center justify-center rounded-[8px] transition-colors text-white/75 hover:text-white dark:text-ink-muted dark:hover:text-ink"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4 space-y-3 bg-stone-ground custom-scrollbar">
          {messages.map((m, idx) => (
            <div key={idx} className={`flex items-start gap-2 sm:gap-2.5 ${m.role === 'user' ? 'flex-row-reverse' : ''}`}>
              <div className={`w-6 h-6 sm:w-7 sm:h-7 rounded-[6px] flex items-center justify-center shrink-0 mt-0.5 ${m.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-surface border border-stone-border text-ink-secondary'}`}>
                {m.role === 'user' ? <User className="w-3.5 h-3.5" /> : <Bot className="w-3.5 h-3.5" />}
              </div>
              <div className={`max-w-[90%] sm:max-w-[82%] px-3 sm:px-3.5 py-2.5 text-[14px] sm:text-sm break-words [overflow-wrap:anywhere] rounded-[10px] ${m.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-surface text-ink-secondary border border-stone-border'}`}>
                {renderChatMarkdown(m.content, m.role === 'user')}
              </div>
            </div>
          ))}

          {messages.length === 1 && !isTyping && (
            <div className="flex flex-col gap-2 pt-1">
              {quickActions.map((action, idx) => (
                <button
                  key={idx}
                  disabled={isTyping || cooldown > 0}
                  onClick={() => handleSend(action)}
                  className="text-xs sm:text-[13px] min-h-11 sm:min-h-10 bg-surface border border-stone-border text-ink-secondary px-3.5 py-2.5 rounded-[8px] hover:border-cobalt hover:text-ink disabled:opacity-50 transition-colors text-left font-medium flex items-center justify-between gap-2"
                >
                  <span>{action}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                </button>
              ))}
            </div>
          )}

          {isTyping && (
            <div className="flex items-start gap-2 sm:gap-2.5">
              <div className="w-6 h-6 sm:w-7 sm:h-7 rounded-[6px] bg-surface border border-stone-border flex items-center justify-center shrink-0">
                <Bot className="w-3.5 h-3.5 text-cobalt" />
              </div>
              <div className="flex-1 min-w-0 bg-surface border border-stone-border px-3 py-2.5 rounded-[10px]">
                <AIReasoning
                  streaming
                  steps={buildAiReasoningSteps(lastAiMode, lastUserPrompt, activeViewedProduct?.name)}
                  className="max-w-none"
                />
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        <form onSubmit={(e) => { e.preventDefault(); handleSend(input); }} className="p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-surface border-t border-stone-border flex items-end gap-2 shrink-0">
          <textarea
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSend(input);
              }
            }}
            rows={Math.min(3, Math.max(1, input.split('\n').length))}
            placeholder={cooldown > 0 ? `Ready in ${cooldown}s` : 'Ask about specs, budget, or orders'}
            className="flex-1 min-w-0 bg-stone-ground border border-stone-border px-3 py-2.5 rounded-[8px] text-base sm:text-sm outline-none text-ink placeholder:text-ink-muted focus:bg-surface focus:border-cobalt transition-colors resize-none leading-snug"
          />
          <button
            type="submit"
            aria-label="Send message"
            disabled={!input.trim() || isTyping || cooldown > 0}
            className="bg-primary hover:bg-primary-hover text-primary-foreground w-11 h-11 sm:w-10 sm:h-10 rounded-[8px] disabled:opacity-40 transition-colors flex items-center justify-center shrink-0"
          >
            {cooldown > 0 ? <span className="text-xs font-mono tabular-nums">{cooldown}s</span> : <Send className="w-4 h-4" />}
          </button>
        </form>
      </div>
    </>
  );
};

function MobileMenu({ isOpen, onClose, categories, products }: { isOpen: boolean; onClose: () => void; categories: Category[]; products: Product[] }) {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  useBodyScrollLock(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[110] md:hidden" role="dialog" aria-modal="true" aria-label="Browse categories">
      <div className="absolute inset-0 bg-black/60" onClick={onClose} />
      <div className="relative w-[84%] max-w-sm h-[100dvh] bg-surface border-r border-stone-border flex flex-col">
        <div className="px-4 h-15 border-b border-stone-border flex items-center justify-between shrink-0">
          <Link to="/" onClick={onClose} className="flex items-center">
            <BrandLogo size="sm" />
          </Link>
          <button onClick={onClose} aria-label="Close menu" className="w-10 h-10 flex items-center justify-center text-ink-muted hover:text-ink hover:bg-stone-raised rounded-[8px] transition-colors">
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto overscroll-contain p-3 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <div className="px-3 py-2 text-xs font-medium text-ink-muted">Categories</div>
          <ul className="space-y-0.5">
            {categories.map(cat => {
              const brands = getBrandsForCategory(products, cat);
              const catKey = String(cat.id);
              const expanded = expandedId === catKey;
              return (
                <li key={cat.id}>
                  <div className="flex items-center rounded-[8px] hover:bg-stone-ground transition-colors">
                    <Link to={`/?category=${cat.slug}`} onClick={onClose} className="flex-1 min-w-0 px-3 py-2.5 text-sm font-medium text-ink truncate">
                      {cat.name}
                    </Link>
                    {brands.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setExpandedId(expanded ? null : catKey)}
                        aria-label={`Toggle ${cat.name} brands`}
                        className="p-2.5 text-ink-muted hover:text-ink transition-colors shrink-0"
                      >
                        <ChevronDown className={`w-4 h-4 transition-transform ${expanded ? 'rotate-180' : ''}`} />
                      </button>
                    )}
                  </div>
                  {expanded && brands.length > 0 && (
                    <ul className="ml-3 pl-3 my-1 border-l border-stone-border space-y-0.5">
                      {brands.map((brand, idx) => (
                        <li key={idx}>
                          <Link to={`/?search=${encodeURIComponent(brand)}`} onClick={onClose} className="block px-3 py-2 text-sm text-ink-secondary hover:text-ink hover:bg-stone-ground rounded-[6px] transition-colors truncate">
                            {brand}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>

          <div className="mt-4 pt-4 border-t border-stone-border">
            <div className="px-3 py-1.5 text-xs font-medium text-ink-muted">Ordering & care</div>
            <ul className="space-y-0.5">
              <li><Link to="/care/warranty" onClick={onClose} className="block px-3 py-2.5 text-sm text-ink-secondary hover:text-ink hover:bg-stone-ground rounded-[8px]">Official brand warranty</Link></li>
              <li><Link to="/care/replacement" onClick={onClose} className="block px-3 py-2.5 text-sm text-ink-secondary hover:text-ink hover:bg-stone-ground rounded-[8px]">7-day defect replacement</Link></li>
              <li><Link to="/care/delivery" onClick={onClose} className="block px-3 py-2.5 text-sm text-ink-secondary hover:text-ink hover:bg-stone-ground rounded-[8px]">Free delivery (৳5,000+)</Link></li>
              <li><Link to="/care/payments" onClick={onClose} className="block px-3 py-2.5 text-sm text-ink-secondary hover:text-ink hover:bg-stone-ground rounded-[8px]">Card, bKash, Nagad & COD</Link></li>
              <li><Link to="/care/track" onClick={onClose} className="block px-3 py-2.5 text-sm font-medium text-cobalt hover:bg-cobalt-tint rounded-[8px]">Track an order</Link></li>
              <li><Link to="/dashboard" onClick={onClose} className="block px-3 py-2.5 text-sm text-ink-secondary hover:text-ink hover:bg-stone-ground rounded-[8px]">Saved wishlist & account</Link></li>
            </ul>
          </div>
        </nav>
      </div>
    </div>
  );
}

function CategoryNavBar({ categories, products }: { categories: Category[]; products: Product[] }) {
  const allMenu = useHoverDropdown();

  const topCategories = [...categories].sort((a, b) => {
    const aCount = products.filter(p => String(p.category) === String(a.id) || p.category_name === a.name).length;
    const bCount = products.filter(p => String(p.category) === String(b.id) || p.category_name === b.name).length;
    return bCount - aCount;
  }).slice(0, 8);

  if (categories.length === 0) return null;

  return (
    <nav className="bg-stone-ground text-ink-secondary border-b border-stone-border sticky top-[60px] z-40 hidden md:block">
      <div className="max-w-[1440px] mx-auto px-6 flex items-center h-11 text-[13px] relative z-50">
        <div className="h-full flex items-center relative shrink-0" {...allMenu.containerProps}>
          <button
            type="button"
            onClick={allMenu.onTriggerClick}
            className="flex items-center gap-2 text-ink font-medium px-3 py-1.5 transition-colors mr-4 border border-stone-border rounded-[6px] bg-surface hover:border-stone-border-strong"
          >
            <Menu className="w-3.5 h-3.5 text-ink-secondary" />
            <span>All categories</span>
          </button>

          {allMenu.open && (
            <div className="absolute top-[100%] left-0 bg-surface border border-stone-border shadow-[0_8px_24px_rgba(0,0,0,0.16)] rounded-[12px] w-64 z-[100] mt-1 overflow-hidden">
              <ul className="max-h-[60vh] overflow-y-auto p-1.5 space-y-0.5 custom-scrollbar">
                {categories.map(cat => (
                  <li key={cat.id}>
                    <Link
                      to={`/?category=${cat.slug}`}
                      onClick={allMenu.close}
                      className="flex items-center justify-between px-3 py-2 text-sm text-ink-secondary hover:text-ink hover:bg-stone-ground rounded-[8px] transition-colors"
                    >
                      <span className="truncate">{cat.name}</span>
                      {cat.product_count !== undefined && (
                        <span className="text-xs font-mono tabular-nums text-ink-muted">{cat.product_count}</span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="flex-1 min-w-0 flex items-center h-full gap-1 relative z-50">
          {topCategories.map((cat, idx) => {
            const brands = getBrandsForCategory(products, cat);
            const visibility = idx < 4 ? 'flex' : idx < 6 ? 'hidden lg:flex' : 'hidden xl:flex';
            return (
              <div key={cat.id} className={`group/nav h-full items-center relative ${visibility}`}>
                <Link
                  to={`/?category=${cat.slug}`}
                  className="hover:text-ink hover:bg-surface px-3 py-1.5 rounded-[6px] transition-colors whitespace-nowrap flex items-center gap-1"
                >
                  <span>{cat.name}</span>
                  {brands.length > 0 && <ChevronDown className="w-3.5 h-3.5 text-ink-muted group-hover/nav:text-ink transition-colors" />}
                </Link>

                {brands.length > 0 && (
                  <div className="absolute hidden group-hover/nav:flex group-focus-within/nav:flex flex-col top-[100%] left-0 pt-1 z-[100]">
                    <div className="bg-surface border border-stone-border shadow-[0_8px_24px_rgba(0,0,0,0.16)] rounded-[12px] w-52 overflow-hidden">
                      <ul className="max-h-[50vh] overflow-y-auto p-1.5 space-y-0.5 custom-scrollbar">
                        {brands.map((brand, bIdx) => (
                          <li key={bIdx}>
                            <Link
                              to={`/?search=${encodeURIComponent(brand)}`}
                              className="block px-3 py-2 text-xs font-medium text-ink-secondary hover:text-ink hover:bg-stone-ground rounded-[6px] transition-colors truncate"
                            >
                              {brand}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <Link
          to="/?view=all"
          className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary hover:text-cobalt transition-colors shrink-0"
        >
          <span>Full catalog</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </nav>
  );
}

function NavigationHeader({ user, onLogout, onOpenAuth, onOpenMenu }: { user: UserProfile | null; onLogout: () => void; onOpenAuth: () => void; onOpenMenu: () => void }) {
  const { cartItems, openCart } = useCart();
  const { wishlistItems } = useWishlist();
  const { compareItems, openCompare } = useCompare();
  const { theme, setTheme } = useTheme();

  const cartItemCount = cartItems.reduce((acc, item) => acc + item.quantity, 0);
  const wishlistCount = wishlistItems.length;

  const [searchTerm, setSearchTerm] = useState('');
  const [suggestions, setSuggestions] = useState<Product[]>([]);
  const [isFocused, setIsFocused] = useState(false);
  const [avatarSeedTick, setAvatarSeedTick] = useState(0);
  const searchRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const userMenu = useHoverDropdown();

  useEffect(() => {
    const onSeedUpdate = () => setAvatarSeedTick(t => t + 1);
    window.addEventListener('avatar-seed-updated', onSeedUpdate);
    window.addEventListener('storage', onSeedUpdate);
    return () => {
      window.removeEventListener('avatar-seed-updated', onSeedUpdate);
      window.removeEventListener('storage', onSeedUpdate);
    };
  }, []);

  const avatarSeed = React.useMemo(() => {
    void avatarSeedTick;
    if (!user?.id) return '';
    try {
      return localStorage.getItem(`auratech_avatar_seed_${user.id}`) || '';
    } catch {
      return '';
    }
  }, [user?.id, avatarSeedTick]);

  useEffect(() => {
    const handler = setTimeout(async () => {
      if (searchTerm.trim().length >= 1) {
        try {
          const results = await fetchProducts(undefined, searchTerm.trim());
          setSuggestions(results.slice(0, 5));
        } catch {
          setSuggestions([]);
        }
      } else {
        setSuggestions([]);
      }
    }, 250);
    return () => clearTimeout(handler);
  }, [searchTerm]);

  useEffect(() => {
    const handleClickOutside = (event: PointerEvent) => {
      if (searchRef.current && !searchRef.current.contains(event.target as Node)) setIsFocused(false);
    };
    document.addEventListener('pointerdown', handleClickOutside);
    return () => document.removeEventListener('pointerdown', handleClickOutside);
  }, []);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (searchTerm.trim()) {
      setIsFocused(false);
      navigate(`/?search=${encodeURIComponent(searchTerm.trim())}`);
    }
  };

  const avatarDisplay = resolveMediaUrl(user?.avatar_url) || null;

  return (
    <header className="bg-surface border-b border-stone-border sticky top-0 z-50">
      <div className="max-w-[1440px] mx-auto px-3 sm:px-6 py-2 md:py-0 md:h-[60px] flex flex-wrap md:flex-nowrap items-center justify-between gap-x-2 sm:gap-x-4 lg:gap-x-8 gap-y-2">
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          <button
            onClick={onOpenMenu}
            aria-label="Open categories menu"
            className="md:hidden -ml-1 w-10 h-10 flex items-center justify-center text-ink-secondary hover:text-ink hover:bg-stone-ground rounded-[8px] transition-colors"
          >
            <Menu className="w-5 h-5" />
          </button>
          <Link to="/" className="flex items-center shrink-0">
            <BrandLogo size="md" showTag />
          </Link>
        </div>

        <div ref={searchRef} className="order-last basis-full min-w-0 md:order-none md:basis-auto md:flex-1 md:max-w-xl relative">
          <form onSubmit={handleSearchSubmit} className="relative flex items-center">
            <Search className="w-4 h-4 text-ink-muted absolute left-3 pointer-events-none" />
            <input
              type="text"
              enterKeyHint="search"
              placeholder="Search catalog, brand, or SKU"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onFocus={() => setIsFocused(true)}
              className="w-full h-10 md:h-9 pl-9 pr-16 rounded-[8px] bg-stone-ground border border-stone-border text-ink text-base sm:text-sm placeholder:text-ink-muted focus:outline-none focus:border-cobalt focus:bg-surface transition-colors"
            />
            <button
              type="submit"
              className="absolute right-1 h-8 md:h-7 px-2.5 bg-surface border border-stone-border hover:border-cobalt text-xs font-medium text-ink rounded-[6px] transition-colors"
            >
              Search
            </button>
          </form>

          {isFocused && suggestions.length > 0 && (
            <div className="absolute top-[100%] left-0 right-0 mt-1.5 bg-surface rounded-[12px] shadow-[0_12px_32px_rgba(0,0,0,0.18)] border border-stone-border overflow-hidden z-50 py-1 max-h-[70vh] overflow-y-auto custom-scrollbar">
              {suggestions.map((product) => (
                <button
                  key={product.id}
                  type="button"
                  onClick={() => {
                    setIsFocused(false);
                    setSearchTerm('');
                    navigate(`/product/${product.id}/${slugify(product.name)}`);
                  }}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-stone-ground transition-colors flex items-center gap-3 border-b border-stone-border/60 last:border-0"
                >
                  <img
                    src={resolveMediaUrl(product.image_display_url || product.image_url) || '/assets/auratech-logo-mark.png'}
                    alt={product.name}
                    className="w-10 h-10 object-contain rounded-[6px] border border-stone-border bg-white p-1 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm text-ink truncate">{product.name}</div>
                    <div className="text-xs text-ink-muted truncate">{product.brand || product.category_name}</div>
                  </div>
                  <span className="font-mono tabular-nums font-medium text-xs text-ink shrink-0">
                    ৳{Number(product.cash_discount_price || product.price || 0).toLocaleString()}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1.5 shrink-0">
          <SwitchButton
            size="default"
            showLabel={false}
            theme={theme}
            onThemeChange={setTheme}
            aria-label="Toggle color theme"
          />

          <button
            onClick={openCompare}
            aria-label="Open comparison list"
            className="relative h-9 px-2 sm:px-2.5 text-ink-secondary hover:text-ink hover:bg-stone-ground rounded-[8px] transition-colors inline-flex items-center gap-1"
          >
            <Scale className="w-[18px] h-[18px]" />
            {compareItems.length > 0 && (
              <span className="font-mono tabular-nums text-[11px] font-medium bg-primary text-primary-foreground px-1.5 py-0.5 rounded-[4px] leading-none">
                {compareItems.length}
              </span>
            )}
          </button>

          <button
            onClick={() => navigate('/dashboard')}
            aria-label="Saved wishlist"
            className="relative h-9 px-2 sm:px-2.5 text-ink-secondary hover:text-ink hover:bg-stone-ground rounded-[8px] transition-colors inline-flex items-center gap-1"
          >
            <Bookmark className="w-[18px] h-[18px]" />
            {wishlistCount > 0 && (
              <span className="font-mono tabular-nums text-[11px] font-medium bg-stone-raised text-ink px-1.5 py-0.5 rounded-[4px] leading-none">
                {wishlistCount}
              </span>
            )}
          </button>

          <button
            onClick={openCart}
            aria-label="Open shopping bag"
            className="relative h-9 px-2 sm:px-2.5 text-ink-secondary hover:text-ink hover:bg-stone-ground rounded-[8px] transition-colors inline-flex items-center gap-1"
          >
            <ShoppingCart className="w-[18px] h-[18px]" />
            {cartItemCount > 0 && (
              <span className="font-mono tabular-nums text-[11px] font-medium bg-primary text-primary-foreground px-1.5 py-0.5 rounded-[4px] leading-none">
                {cartItemCount}
              </span>
            )}
          </button>

          <div className="hidden sm:block h-5 w-px bg-stone-border mx-1" />

          {user ? (
            <div {...userMenu.containerProps} className="relative py-1">
              <button
                type="button"
                onClick={userMenu.onTriggerClick}
                className="flex items-center gap-2 text-left pl-1 pr-1.5 sm:pr-2 h-9 rounded-[8px] hover:bg-stone-ground transition-colors"
              >
                <div className="w-7 h-7 rounded-[6px] border border-stone-border bg-stone-ground flex items-center justify-center overflow-hidden shrink-0">
                  {avatarDisplay ? (
                    <img src={avatarDisplay} alt="Profile" className="w-full h-full object-cover" />
                  ) : avatarSeed ? (
                    <SeedAvatar seed={avatarSeed} className="w-full h-full" />
                  ) : (
                    <User className="w-4 h-4 text-ink-muted" />
                  )}
                </div>
                <span className="hidden lg:inline text-sm font-medium text-ink max-w-[8rem] truncate">
                  {user.name || user.username}
                </span>
              </button>

              <div className={`absolute top-full right-0 pt-1 z-50 transition-[opacity,transform] duration-150 ease-hardware ${userMenu.open ? 'opacity-100 translate-y-0 visible' : 'opacity-0 -translate-y-1 invisible'}`}>
                <div className="w-52 bg-surface rounded-[12px] shadow-[0_8px_24px_rgba(0,0,0,0.18)] border border-stone-border flex flex-col p-1.5">
                  <Link
                    to="/dashboard"
                    onClick={userMenu.close}
                    className="px-3 py-2 text-sm text-ink-secondary hover:text-ink hover:bg-stone-ground rounded-[6px] flex items-center gap-2.5 transition-colors"
                  >
                    <User className="w-4 h-4 text-ink-muted" /> Account & orders
                  </Link>
                  {user.is_staff && (
                    <Link
                      to="/admin"
                      onClick={userMenu.close}
                      className="px-3 py-2 text-sm text-cobalt hover:bg-cobalt-tint rounded-[6px] flex items-center gap-2.5 transition-colors font-medium"
                    >
                      <Shield className="w-4 h-4" /> Admin console
                    </Link>
                  )}
                  <div className="border-t border-stone-border my-1" />
                  <button
                    onClick={() => { userMenu.close(); onLogout(); }}
                    className="w-full px-3 py-2 text-sm text-negative hover:bg-negative-tint rounded-[6px] flex items-center gap-2.5 transition-colors"
                  >
                    <LogOut className="w-4 h-4" /> Sign out
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <button
              onClick={onOpenAuth}
              className="flex items-center gap-1.5 bg-primary hover:bg-primary-hover text-primary-foreground px-3 sm:px-3.5 h-9 rounded-[8px] text-xs sm:text-sm font-medium transition-colors"
            >
              <User className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span>Sign in</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="bg-surface text-ink-secondary py-12 mt-auto border-t border-stone-border">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-8 mb-8">
        <div className="space-y-3">
          <Link to="/" className="inline-flex items-center">
            <BrandLogo size="md" showTag />
          </Link>
          <p className="text-sm leading-relaxed text-ink-secondary max-w-xs">
            Authentic hardware retail in BDT with live stock verification, structured spec sheets, and side-by-side comparison.
          </p>
        </div>
        <div>
          <h3 className="text-ink font-medium text-sm mb-3">Catalog</h3>
          <ul className="space-y-2 text-sm">
            <li><Link to="/" className="hover:text-cobalt transition-colors">Store highlights</Link></li>
            <li><Link to="/?view=all" className="hover:text-cobalt transition-colors">Browse all products</Link></li>
            <li><Link to="/care/track" className="hover:text-cobalt transition-colors">Order tracking</Link></li>
          </ul>
        </div>
        <div>
          <h3 className="text-ink font-medium text-sm mb-3">Ordering & care</h3>
          <ul className="space-y-2 text-sm">
            <li><Link to="/care/warranty" className="hover:text-cobalt transition-colors">Official brand warranty</Link></li>
            <li><Link to="/care/replacement" className="hover:text-cobalt transition-colors">7-day defect replacement</Link></li>
            <li><Link to="/care/delivery" className="hover:text-cobalt transition-colors">Free delivery on orders ৳5,000+</Link></li>
            <li><Link to="/care/payments" className="hover:text-cobalt transition-colors">Card, bKash, Nagad & COD</Link></li>
          </ul>
        </div>
        <div className="space-y-3">
          <h3 className="text-ink font-medium text-sm mb-3">Support desk</h3>
          <div className="bg-stone-ground border border-stone-border p-4 rounded-[10px] flex items-center gap-3">
            <Phone className="w-4 h-4 text-ink-secondary shrink-0" />
            <div>
              <p className="text-xs text-ink-muted">Hotline · 10:00 AM – 8:00 PM</p>
              <p className="text-sm font-mono tabular-nums font-medium text-ink mt-0.5">16793 · +880 1700-000000</p>
            </div>
          </div>
          <FeedbackComponent
            title="How is AuraTech working for you?"
            storageKey="auratech_footer_feedback"
          />
        </div>
      </div>
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 pt-6 border-t border-stone-border text-xs text-ink-muted flex flex-col sm:flex-row justify-between gap-2">
        <p>© 2026 AuraTech Bangladesh</p>
        <p className="font-mono">BDT (৳) · Nationwide delivery</p>
      </div>
    </footer>
  );
}

function StorePageWrapper() {
  const navigate = useNavigate();
  return <StorePage onProductSelect={(p) => navigate(`/product/${p.id}/${slugify(p.name)}`)} />;
}

function ProductDetailPageWrapper() {
  const { id } = useParams<{ id: string }>();
  return <ProductDetail key={id} productId={id} />;
}

export function App() {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const { categories, products } = useCatalog();

  const openMenu = useCallback(() => setIsMenuOpen(true), []);
  const closeMenu = useCallback(() => setIsMenuOpen(false), []);

  const loadProfile = useCallback(() => {
    fetchProfile().then((data) => setUser(data)).catch(() => setUser(null));
  }, []);

  const handleAuthSuccess = useCallback(() => {
    setIsAuthOpen(false);
    loadProfile();
  }, [loadProfile]);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  return (
    <ThemeProvider>
      <WishlistProvider>
        <CartProvider>
          <CompareProvider>
            <Router>
              <div className="min-h-screen bg-stone-ground text-ink flex flex-col font-sans w-full max-w-[100vw] overflow-x-clip">
                <NavigationHeader
                  user={user}
                  onLogout={() => {
                    logoutUser()
                      .catch(() => undefined)
                      .finally(() => {
                        setUser(null);
                        window.location.href = '/';
                      });
                  }}
                  onOpenAuth={() => setIsAuthOpen(true)}
                  onOpenMenu={openMenu}
                />
                <CategoryNavBar categories={categories} products={products} />

                <MobileMenu isOpen={isMenuOpen} onClose={closeMenu} categories={categories} products={products} />
                <AuthModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} onSuccess={handleAuthSuccess} />
                <CartDrawer user={user} onOpenAuth={() => setIsAuthOpen(true)} />
                <CompareDrawer />
                <AIAssistant products={products} />

                <main className="flex-1 w-full flex flex-col pb-14">
                  <Suspense
                    fallback={
                      <div className="max-w-[1440px] mx-auto w-full px-4 sm:px-6 py-16 flex flex-col items-center justify-center gap-3 text-ink-muted">
                        <div className="w-8 h-8 rounded-full border-2 border-stone-border border-t-cobalt animate-spin" />
                        <span className="text-xs font-mono">Loading view...</span>
                      </div>
                    }
                  >
                    <Routes>
                      <Route path="/" element={<StorePageWrapper />} />
                      <Route path="/product/:id" element={<ProductDetailPageWrapper />} />
                      <Route path="/product/:id/:slug" element={<ProductDetailPageWrapper />} />
                      <Route path="/dashboard" element={<CustomerDashboard user={user} onProfileUpdate={loadProfile} />} />
                      <Route path="/admin" element={<AdminDashboard />} />
                      <Route path="/auth" element={<AuthPage onLoginSuccess={loadProfile} />} />
                      <Route path="/care" element={<CarePage />} />
                      <Route path="/care/:slug" element={<CarePage />} />
                    </Routes>
                  </Suspense>
                </main>
                <Footer />
              </div>
            </Router>
          </CompareProvider>
        </CartProvider>
      </WishlistProvider>
    </ThemeProvider>
  );
}

export default App;
