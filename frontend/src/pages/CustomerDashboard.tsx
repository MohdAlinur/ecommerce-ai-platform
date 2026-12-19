import React, { useState, useEffect, useRef } from 'react';
import { useWishlist, useTheme } from '../context/storeContexts';
import { ProductCard } from '../components/ProductCard';
import AvatarPicker, { SeedAvatar } from '../components/kokonutui/avatar-picker';
import ParticleButton, { type ParticleButtonStatus } from '../components/kokonutui/particle-button';
import ReceiptPrinter from '../components/kokonutui/receipt-printer';
import { StackPanel, type StackPage } from '../components/kokonutui/stack-panel';
import { RevealAndCopy } from '../components/reveal-copy';
import { FeedbackComponent } from '../components/feedback';
import { LabeledProgressIndicator } from '../components/labeled-progress-indicator';
import { orderToReceiptProps } from '../utils/kokonutAdapters';
import {
  User, Package, Bookmark, Camera, CheckCircle, MapPin, Lock,
  CreditCard, Truck, XCircle, AlertCircle, SlidersHorizontal, ReceiptText
} from 'lucide-react';
import type { UserProfile, Product, OrderData } from '../types';
import api, {
  cancelCustomerOrder,
  getApiErrorMessage,
  resolveMediaUrl,
  updateProfile,
} from '../api';

type AccountTab = 'profile' | 'orders' | 'wishlist' | 'preferences';

const DELIVERY_CITIES = ['Dhaka', 'Chattogram', 'Sylhet', 'Rajshahi', 'Khulna'] as const;

function readStoredAvatarSeed(userId?: number): string {
  if (!userId) return '';
  try {
    return localStorage.getItem(`auratech_avatar_seed_${userId}`) || '';
  } catch {
    return '';
  }
}

function buildProfileForm(user: UserProfile | null) {
  return {
    name: user ? (user.name || `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.username || '') : '',
    username: user?.username || '',
    email: user?.email || '',
    phone: user?.phone || '',
    default_shipping_address: user?.default_shipping_address || user?.shipping_address || '',
    city: user?.city || 'Dhaka',
    postal_code: user?.postal_code || '',
    current_password: '',
    new_password: ''
  };
}

export const CustomerDashboard: React.FC<{ user: UserProfile | null; onProfileUpdate: () => void }> = ({ user, onProfileUpdate }) => {
  const [activeTab, setActiveTab] = useState<AccountTab>('profile');
  const { wishlistItems } = useWishlist();
  const { theme, setTheme } = useTheme();

  const userSyncKey = user
    ? `${user.id}|${user.username}|${user.email || ''}|${user.phone || ''}|${user.default_shipping_address || ''}|${user.city || ''}|${user.postal_code || ''}`
    : '';
  const [prevUserSyncKey, setPrevUserSyncKey] = useState(userSyncKey);
  const [formData, setFormData] = useState(() => buildProfileForm(user));
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [localAvatarPreview, setLocalAvatarPreview] = useState<string>('');
  const [savedAvatarSeed, setSavedAvatarSeed] = useState<string>(() => readStoredAvatarSeed(user?.id));
  const [showAvatarPicker, setShowAvatarPicker] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatus, setSaveStatus] = useState<ParticleButtonStatus>('idle');
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [orders, setOrders] = useState<OrderData[]>([]);
  const [ordersError, setOrdersError] = useState<string>('');
  const [loadingOrders, setLoadingOrders] = useState(false);
  const [openReceiptId, setOpenReceiptId] = useState<number | null>(null);

  if (prevUserSyncKey !== userSyncKey) {
    setPrevUserSyncKey(userSyncKey);
    setFormData(buildProfileForm(user));
    setSavedAvatarSeed(readStoredAvatarSeed(user?.id));
  }

  useEffect(() => {
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (localAvatarPreview) URL.revokeObjectURL(localAvatarPreview);
    };
  }, [localAvatarPreview]);

  const avatarPreview = localAvatarPreview || resolveMediaUrl(user?.avatar_url);

  const loadOrders = () => {
    setLoadingOrders(true);
    setOrdersError('');
    api.get<OrderData[]>('/orders/')
      .then(res => setOrders(res.data))
      .catch(err => setOrdersError(getApiErrorMessage(err, 'Could not load your orders right now.')))
      .finally(() => setLoadingOrders(false));
  };

  useEffect(() => {
    if (activeTab !== 'orders' || !user) return;
    let cancelled = false;
    api.get<OrderData[]>('/orders/')
      .then(res => {
        if (!cancelled) {
          setOrders(res.data);
          setOrdersError('');
        }
      })
      .catch(err => {
        if (!cancelled) setOrdersError(getApiErrorMessage(err, 'Could not load your orders right now.'));
      })
      .finally(() => {
        if (!cancelled) setLoadingOrders(false);
      });
    return () => { cancelled = true; };
  }, [activeTab, user]);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const file = e.target.files[0];
      setAvatarFile(file);
      setLocalAvatarPreview(URL.createObjectURL(file));
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);

    if (formData.new_password.trim() && !formData.current_password.trim()) {
      setFeedback({ type: 'error', text: 'Enter your current password to set a new password.' });
      setSaveStatus('error');
      saveTimerRef.current = setTimeout(() => setSaveStatus('idle'), 2000);
      return;
    }

    setIsSaving(true);
    setSaveStatus('pending');

    const form = new FormData();
    form.append('name', formData.name);
    form.append('username', formData.username);
    form.append('email', formData.email);
    form.append('phone', formData.phone);
    form.append('default_shipping_address', formData.default_shipping_address);
    form.append('city', formData.city);
    form.append('postal_code', formData.postal_code);
    if (formData.new_password.trim()) {
      form.append('current_password', formData.current_password);
      form.append('new_password', formData.new_password);
    }
    if (avatarFile) form.append('avatar', avatarFile);

    try {
      await updateProfile(form);
      setFormData(prev => ({ ...prev, current_password: '', new_password: '' }));
      setAvatarFile(null);
      setLocalAvatarPreview('');
      setFeedback({ type: 'success', text: 'Profile and delivery address saved.' });
      setSaveStatus('success');
      saveTimerRef.current = setTimeout(() => setSaveStatus('idle'), 1800);
      onProfileUpdate();
    } catch (err: unknown) {
      setFeedback({ type: 'error', text: getApiErrorMessage(err, 'Could not update profile.') });
      setSaveStatus('error');
      saveTimerRef.current = setTimeout(() => setSaveStatus('idle'), 2200);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveAvatarSeed = (seed: string, displayName: string) => {
    if (!user) return;
    try {
      localStorage.setItem(`auratech_avatar_seed_${user.id}`, seed);
    } catch {
      // Ignore storage quota errors
    }
    setSavedAvatarSeed(seed);
    if (displayName && !formData.name.trim()) {
      setFormData(prev => ({ ...prev, name: displayName }));
    }
    setShowAvatarPicker(false);
    setFeedback({ type: 'success', text: 'Vector avatar updated for your account.' });
    window.dispatchEvent(new CustomEvent('avatar-seed-updated'));
  };

  const handleCancelOrder = async (orderId: number) => {
    if (!confirm(`Cancel Order #${orderId}?`)) return;
    try {
      await cancelCustomerOrder(orderId);
      loadOrders();
      window.dispatchEvent(new CustomEvent('catalog-updated'));
    } catch (err: unknown) {
      alert(getApiErrorMessage(err, 'Could not cancel order.'));
    }
  };

  if (!user) {
    return (
      <div className="max-w-md mx-auto py-24 px-4 text-center">
        <User className="w-8 h-8 text-stone-border-strong mx-auto mb-3" />
        <h2 className="text-lg font-medium text-ink">Sign in required</h2>
        <p className="text-sm text-ink-secondary mt-1">Sign in to view your account details, orders, and saved items.</p>
      </div>
    );
  }

  const inputClass =
    'w-full border border-stone-border bg-stone-ground px-3.5 py-2.5 rounded-[8px] text-base sm:text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-cobalt focus:bg-surface transition-colors';
  const labelClass = 'block text-xs font-medium text-ink-secondary mb-1.5';

  const preferencePages: Record<string, StackPage> = {
    preferences: {
      title: 'Preferences',
      sections: [
        {
          title: 'Workspace & display',
          rows: [
            {
              id: 'appearance',
              label: 'Appearance',
              detail: theme === 'dark' ? 'Dark' : 'Light',
              to: 'appearance',
            },
            {
              id: 'delivery',
              label: 'Default delivery city',
              detail: formData.city || 'Dhaka',
              to: 'delivery',
            },
          ],
          footer: 'Theme preferences persist across visits on this device.',
        },
        {
          title: 'Quick sections',
          rows: [
            {
              id: 'shortcuts',
              label: 'Account shortcuts',
              detail: `${orders.length} orders`,
              to: 'shortcuts',
            },
          ],
        },
      ],
    },
    appearance: {
      title: 'Appearance',
      sections: [
        {
          title: 'Astryx theme mode',
          rows: [
            {
              id: 'theme-light',
              label: 'Light mode',
              selected: theme === 'light',
              onSelect: () => setTheme('light'),
            },
            {
              id: 'theme-dark',
              label: 'Dark mode',
              selected: theme === 'dark',
              onSelect: () => setTheme('dark'),
            },
          ],
          footer: 'Switches the full storefront, admin console, and overlays immediately.',
        },
      ],
    },
    delivery: {
      title: 'Default city',
      sections: [
        {
          title: 'Delivery hub presets',
          rows: DELIVERY_CITIES.map((city) => ({
            id: `city-${city.toLowerCase()}`,
            label: city,
            selected: formData.city.toLowerCase() === city.toLowerCase(),
            onSelect: () => {
              setFormData(prev => ({ ...prev, city }));
              setFeedback({ type: 'success', text: `Default city updated to ${city}. Save in Profile to persist to server.` });
            },
          })),
          footer: 'Orders ৳5,000+ qualify for free nationwide delivery across Bangladesh.',
        },
      ],
    },
    shortcuts: {
      title: 'Shortcuts',
      sections: [
        {
          title: 'Jump to section',
          rows: [
            {
              id: 'go-profile',
              label: 'Edit profile & avatar',
              onSelect: () => setActiveTab('profile'),
            },
            {
              id: 'go-orders',
              label: 'Inspect orders & thermal receipts',
              onSelect: () => {
                setLoadingOrders(true);
                setActiveTab('orders');
              },
            },
            {
              id: 'go-wishlist',
              label: 'View saved wishlist',
              detail: String(wishlistItems.length),
              onSelect: () => setActiveTab('wishlist'),
            },
          ],
        },
      ],
    },
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-8 grid grid-cols-1 md:grid-cols-4 gap-6 font-sans w-full animate-hw-enter">
      {/* Left Account Navigation */}
      <aside className="md:col-span-1 space-y-3">
        <div className="bg-surface p-5 rounded-[12px] border border-stone-border flex items-center md:flex-col md:text-center gap-4">
          <div className="w-16 h-16 bg-stone-ground rounded-[10px] overflow-hidden border border-stone-border flex items-center justify-center shrink-0">
            {avatarPreview ? (
              <img src={avatarPreview} alt="Profile" className="w-full h-full object-cover" />
            ) : savedAvatarSeed ? (
              <SeedAvatar seed={savedAvatarSeed} className="w-full h-full" />
            ) : (
              <User className="w-7 h-7 text-ink-muted" />
            )}
          </div>
          <div className="min-w-0">
            <h2 className="font-medium text-ink text-base truncate">{user.name || user.username}</h2>
            <p className="text-xs text-ink-muted truncate mt-0.5">{user.email}</p>
            {user.phone && <p className="text-xs font-mono tabular-nums text-ink-secondary mt-1">{user.phone}</p>}
          </div>
        </div>

        <nav className="bg-surface p-1.5 rounded-[12px] border border-stone-border space-y-0.5">
          {([
            { id: 'profile' as const, icon: User, label: 'Profile & address' },
            { id: 'orders' as const, icon: Package, label: 'Orders & receipts' },
            { id: 'wishlist' as const, icon: Bookmark, label: 'Saved items', count: wishlistItems.length },
            { id: 'preferences' as const, icon: SlidersHorizontal, label: 'Preferences' }
          ]).map(item => (
            <button
              key={item.id}
              onClick={() => {
                if (item.id === 'orders') setLoadingOrders(true);
                setActiveTab(item.id);
              }}
              className={`w-full flex items-center gap-2.5 px-3 h-10 rounded-[8px] text-sm font-medium transition-colors ${
                activeTab === item.id
                  ? 'bg-primary text-primary-foreground'
                  : 'text-ink-secondary hover:bg-stone-ground hover:text-ink'
              }`}
            >
              <item.icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{item.label}</span>
              {item.count !== undefined && (
                <span className={`ml-auto font-mono tabular-nums text-xs px-1.5 py-0.5 rounded-[4px] ${
                  activeTab === item.id ? 'bg-surface text-ink' : 'bg-stone-ground text-ink-muted'
                }`}>
                  {item.count}
                </span>
              )}
            </button>
          ))}
        </nav>
      </aside>

      {/* Main Content Area */}
      <div className="md:col-span-3">
        {activeTab === 'profile' && (
          <div className="bg-surface rounded-[12px] border border-stone-border p-6 sm:p-8">
            <h1 className="text-2xl font-medium tracking-[-0.02em] text-ink">Profile & address book</h1>
            <p className="text-sm text-ink-secondary mt-1 mb-6">Update your contact and default shipping details for faster checkout.</p>

            {feedback && (
              <div className={`mb-6 px-4 py-3 rounded-[8px] text-xs font-medium flex items-center gap-2 border ${
                feedback.type === 'success'
                  ? 'bg-positive-tint border-positive/20 text-positive'
                  : 'bg-negative-tint border-negative/20 text-negative'
              }`}>
                {feedback.type === 'success' ? <CheckCircle className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                <span>{feedback.text}</span>
              </div>
            )}

            <form onSubmit={handleSaveProfile} className="space-y-6">
              {/* Avatar */}
              <div className="pb-6 border-b border-stone-border space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    <div className="w-14 h-14 rounded-[10px] overflow-hidden border border-stone-border bg-stone-ground flex items-center justify-center shrink-0">
                      {avatarPreview ? (
                        <img src={avatarPreview} alt="Avatar" className="w-full h-full object-cover" />
                      ) : savedAvatarSeed ? (
                        <SeedAvatar seed={savedAvatarSeed} className="w-full h-full" />
                      ) : (
                        <Camera className="w-5 h-5 text-ink-muted" />
                      )}
                    </div>
                    <div>
                      <label className={labelClass}>Profile photo</label>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleImageChange}
                        className="text-xs text-ink-secondary file:mr-3 file:py-1.5 file:px-3 file:rounded-[6px] file:border file:border-stone-border file:text-xs file:font-medium file:bg-stone-ground file:text-ink hover:file:bg-stone-raised cursor-pointer"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowAvatarPicker(prev => !prev)}
                    className="h-9 px-3.5 rounded-[8px] border border-stone-border bg-stone-ground hover:border-cobalt text-xs font-medium text-ink transition-colors"
                  >
                    {showAvatarPicker ? 'Hide avatar studio' : 'Customize vector avatar'}
                  </button>
                </div>

                {showAvatarPicker && (
                  <div className="pt-2 flex justify-center sm:justify-start">
                    <AvatarPicker
                      defaultValue={{ displayName: formData.name || user.username, variant: 0 }}
                      title="Vector profile avatar"
                      description="Generated from your name. Spin or pick a style to use when no photo is uploaded."
                      submitLabel="Use this avatar"
                      onComplete={({ seed, displayName }) => handleSaveAvatarSeed(seed, displayName)}
                    />
                  </div>
                )}
              </div>

              {/* Personal Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Full name</label>
                  <input type="text" value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Username</label>
                  <input type="text" value={formData.username} onChange={e => setFormData({ ...formData, username: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Email address</label>
                  <input type="email" value={formData.email} onChange={e => setFormData({ ...formData, email: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className={labelClass}>Phone number</label>
                  <input type="tel" value={formData.phone} onChange={e => setFormData({ ...formData, phone: e.target.value })} placeholder="017XXXXXXXX" className={`${inputClass} font-mono tabular-nums`} />
                </div>
              </div>

              {/* Shipping Address Book */}
              <div className="pt-5 border-t border-stone-border space-y-4">
                <h3 className="text-sm font-medium text-ink flex items-center gap-2">
                  <MapPin className="w-4 h-4 text-ink-muted" /> Default delivery address
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={labelClass}>City</label>
                    <input type="text" value={formData.city} onChange={e => setFormData({ ...formData, city: e.target.value })} className={inputClass} />
                  </div>
                  <div>
                    <label className={labelClass}>Postal code</label>
                    <input type="text" value={formData.postal_code} onChange={e => setFormData({ ...formData, postal_code: e.target.value })} className={`${inputClass} font-mono tabular-nums`} />
                  </div>
                </div>
                <div>
                  <label className={labelClass}>Street address</label>
                  <textarea rows={2} value={formData.default_shipping_address} onChange={e => setFormData({ ...formData, default_shipping_address: e.target.value })} placeholder="House, road, block, area" className={`${inputClass} resize-none`} />
                </div>
              </div>

              {/* Password Update */}
              <div className="pt-5 border-t border-stone-border space-y-4">
                <h3 className="text-sm font-medium text-ink flex items-center gap-2">
                  <Lock className="w-4 h-4 text-ink-muted" /> Change password (optional)
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={labelClass}>Current password</label>
                    <input
                      type="password"
                      required={Boolean(formData.new_password.trim())}
                      value={formData.current_password}
                      onChange={e => setFormData({ ...formData, current_password: e.target.value })}
                      placeholder="Current password"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>New password (min 8 characters)</label>
                    <input type="password" value={formData.new_password} onChange={e => setFormData({ ...formData, new_password: e.target.value })} placeholder="Leave blank to keep current" className={inputClass} />
                  </div>
                </div>
              </div>

              <ParticleButton
                type="submit"
                status={saveStatus}
                disabled={isSaving}
                pendingLabel="Saving..."
                successLabel="Saved"
                errorLabel="Check details"
                className="h-10 px-6 bg-primary hover:bg-primary-hover text-primary-foreground text-sm font-medium rounded-[8px]"
              >
                Save changes
              </ParticleButton>
            </form>
          </div>
        )}

        {activeTab === 'orders' && (
          <div className="bg-surface rounded-[12px] border border-stone-border p-6 sm:p-8">
            <h1 className="text-2xl font-medium tracking-[-0.02em] text-ink mb-6">Orders & receipts</h1>
            {loadingOrders ? (
              <div className="py-16 flex justify-center">
                <LabeledProgressIndicator
                  labels={['Loading order history...', 'Checking delivery status...', 'Preparing receipts...']}
                  progress="65%"
                />
              </div>
            ) : ordersError ? (
              <div className="py-12 px-4 text-center flex flex-col items-center gap-3">
                <AlertCircle className="w-8 h-8 text-negative" />
                <p className="text-sm text-negative">{ordersError}</p>
                <button
                  type="button"
                  onClick={loadOrders}
                  className="px-4 h-9 rounded-[8px] bg-primary hover:bg-primary-hover text-primary-foreground text-xs font-medium transition-colors"
                >
                  Retry
                </button>
              </div>
            ) : orders.length === 0 ? (
              <div className="py-16 text-center flex flex-col items-center">
                <Package className="w-10 h-10 text-stone-border-strong mb-3" />
                <p className="text-ink-secondary text-sm">You have not placed any orders yet.</p>
              </div>
            ) : (
              <div className="space-y-5">
                {orders.map(order => (
                  <div key={order.id} className="border border-stone-border bg-stone-ground/60 rounded-[12px] overflow-hidden">
                    <div className="px-5 py-3.5 bg-surface border-b border-stone-border flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                      <div>
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <h4 className="font-mono tabular-nums font-semibold text-sm text-ink">Order #{order.id}</h4>
                        </div>
                        <p className="text-xs text-ink-muted mt-1">
                          {new Date(order.created_at).toLocaleDateString('en-US', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`px-2.5 py-1 rounded-[6px] text-xs font-medium border ${
                          order.payment_status === 'PAID'
                            ? 'bg-positive-tint text-positive border-positive/20'
                            : order.payment_status === 'REFUNDED'
                              ? 'bg-warning-tint text-warning border-warning/20'
                              : 'bg-stone-ground text-ink-secondary border-stone-border'
                        }`}>
                          {order.payment_status} · {order.masked_card || order.payment_method.toUpperCase()}
                        </span>
                        <span className={`px-2.5 py-1 rounded-[6px] text-xs font-medium ${
                          order.status === 'DELIVERED' || order.status === 'COMPLETED'
                            ? 'bg-positive-tint text-positive border border-positive/25'
                            : order.status === 'CANCELLED'
                              ? 'bg-negative-tint text-negative border border-negative/25'
                              : 'bg-primary text-primary-foreground'
                        }`}>
                          {order.status}
                        </span>
                      </div>
                    </div>

                    <div className="p-5 space-y-4">
                      {order.transaction_id && (
                        <div className="flex flex-wrap items-center justify-between gap-2 bg-surface px-4 py-2.5 rounded-[8px] border border-stone-border">
                          <span className="text-xs text-ink-muted">Transaction reference</span>
                          <RevealAndCopy cardNumber={order.transaction_id} />
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs bg-surface p-4 rounded-[8px] border border-stone-border">
                        <div>
                          <span className="text-ink-muted block mb-1">Delivery address</span>
                          <p className="font-medium text-ink">{order.customer_name} ({order.phone})</p>
                          <p className="text-ink-secondary mt-0.5">{order.shipping_address}, {order.city}</p>
                        </div>
                        <div>
                          <span className="text-ink-muted block mb-1">Payment & dispatch</span>
                          {order.masked_card && (
                            <p className="font-medium text-ink flex items-center gap-1.5">
                              <CreditCard className="w-3.5 h-3.5 text-ink-muted" /> {order.masked_card} ({order.card_holder_name})
                            </p>
                          )}
                          {order.bkash_trx_id && (
                            <p className="font-mono text-ink">TrxID: {order.bkash_trx_id} ({order.payment_phone})</p>
                          )}
                          {order.tracking_number ? (
                            <p className="text-cobalt font-medium mt-1 flex items-center gap-1.5">
                              <Truck className="w-3.5 h-3.5" /> {order.tracking_number} ({order.courier_name || 'Courier'})
                            </p>
                          ) : (
                            <p className="text-ink-muted mt-1">Awaiting courier dispatch</p>
                          )}
                        </div>
                      </div>

                      <div className="space-y-2">
                        {order.items.map((item) => (
                          <div key={item.id} className="flex justify-between items-center text-xs bg-surface px-3.5 py-2.5 rounded-[8px] border border-stone-border">
                            <div className="min-w-0 pr-3">
                              <span className="font-mono tabular-nums font-medium text-ink mr-2">{item.quantity}x</span>
                              <span className="text-ink">{item.product_name}</span>
                              {item.selected_variants && Object.keys(item.selected_variants).length > 0 && (
                                <span className="ml-2 text-ink-muted">
                                  ({Object.entries(item.selected_variants).map(([k, v]) => `${k}: ${v}`).join(', ')})
                                </span>
                              )}
                            </div>
                            <span className="font-mono tabular-nums font-medium text-ink shrink-0">
                              ৳{Number(item.price).toLocaleString()}
                            </span>
                          </div>
                        ))}
                      </div>

                      <div className="flex flex-wrap justify-between items-center pt-3 border-t border-stone-border gap-3">
                        <div className="text-xs text-ink-secondary">
                          Order total:{' '}
                          <strong className="text-base font-mono tabular-nums font-semibold text-ink ml-1">
                            ৳{Number(order.total_amount).toLocaleString()}
                          </strong>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setOpenReceiptId(prev => (prev === order.id ? null : order.id))}
                            className="text-xs font-medium text-ink-secondary hover:text-cobalt hover:border-cobalt/40 bg-surface border border-stone-border px-3 h-8 rounded-[6px] transition-colors inline-flex items-center gap-1.5"
                          >
                            <ReceiptText className="w-3.5 h-3.5" />
                            {openReceiptId === order.id ? 'Hide receipt' : 'Thermal receipt'}
                          </button>
                          {(order.status === 'PENDING' || order.status === 'PROCESSING') && (
                            <button
                              onClick={() => handleCancelOrder(order.id)}
                              className="text-xs font-medium text-negative hover:bg-negative-tint border border-negative/25 px-3.5 h-8 rounded-[6px] transition-colors inline-flex items-center gap-1.5"
                            >
                              <XCircle className="w-3.5 h-3.5" /> Cancel order
                            </button>
                          )}
                        </div>
                      </div>

                      {openReceiptId === order.id && (
                        <div className="pt-2 flex justify-center">
                          <ReceiptPrinter
                            {...orderToReceiptProps(order)}
                            autoPrint={false}
                            compact
                          />
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'wishlist' && (
          <div>
            <h1 className="text-2xl font-medium tracking-[-0.02em] text-ink mb-6">Saved items</h1>
            {wishlistItems.length === 0 ? (
              <div className="bg-surface rounded-[12px] border border-stone-border py-20 text-center text-ink-secondary flex flex-col items-center">
                <Bookmark className="w-8 h-8 text-stone-border-strong mb-3" />
                <p className="text-sm">Your saved list is empty.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {wishlistItems.map((product: Product) => (
                  <div key={product.id} className="h-full">
                    <ProductCard product={product} />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {activeTab === 'preferences' && (
          <div className="bg-surface rounded-[12px] border border-stone-border p-6 sm:p-8 space-y-6">
            <div>
              <h1 className="text-2xl font-medium tracking-[-0.02em] text-ink">Account preferences</h1>
              <p className="text-sm text-ink-secondary mt-1">
                Switch between Astryx Light and Dark mode, pick a default delivery city, or jump straight to your orders.
              </p>
            </div>

            {feedback && (
              <div className={`px-4 py-3 rounded-[8px] text-xs font-medium flex items-center gap-2 border ${
                feedback.type === 'success'
                  ? 'bg-positive-tint border-positive/20 text-positive'
                  : 'bg-negative-tint border-negative/20 text-negative'
              }`}>
                {feedback.type === 'success' ? <CheckCircle className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
                <span>{feedback.text}</span>
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <StackPanel pages={preferencePages} root="preferences" className="max-w-none" />

              <div className="bg-stone-ground border border-stone-border rounded-[12px] p-5 space-y-3">
                <h2 className="text-sm font-medium text-ink">Help us improve AuraTech</h2>
                <p className="text-xs text-ink-secondary leading-relaxed">
                  Share quick feedback on order tracking, delivery coverage, or account management.
                </p>
                <FeedbackComponent
                  title="Account & order experience"
                  storageKey="auratech_account_feedback"
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
