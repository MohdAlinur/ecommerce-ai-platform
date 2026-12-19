import React, { useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard, Package, ShoppingCart, Users, Tag,
  Plus, Trash2, Edit2, Shield, CheckCircle, Truck, X, Upload, Download,
  Layers, Info, ListTree, ImagePlus, Box, AlertTriangle, Search, CreditCard,
  Star, Bot, BookOpen, Smartphone
} from 'lucide-react';
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell
} from 'recharts';
import { useTheme } from '../context/storeContexts';
import { BrandLogo } from '../components/BrandLogo';
import MetricCard from '../components/kokonutui/metric-card';
import { TransactionList, type Transaction } from '../components/transaction-list';
import { LabeledProgressIndicator } from '../components/labeled-progress-indicator';
import { salesTrendToMetricData, ordersToTransactionItems } from '../utils/kokonutAdapters';
import type {
  AnalyticsData, Category, Product, UserProfile, OrderData,
  SupportGuide, Review, ProductVariant
} from '../types';
import api, {
  fetchAdminAnalytics, fetchCategories, createCategory, createProduct,
  updateProduct, patchProduct, deleteProduct, fetchAllUsers, deleteUserAccount,
  fetchProducts, createAdminUser, bulkImportCSV, bulkDeleteProducts,
  fetchSupportGuides, createSupportGuide, updateSupportGuide, deleteSupportGuide,
  getApiErrorMessage, resolveMediaUrl
} from '../api';

type AdminTab = 'overview' | 'orders' | 'catalog' | 'crm' | 'marketing' | 'support-kb';
type ProductFormTab = 'vital' | 'offer' | 'variants' | 'images' | 'description';

interface DiscountItem {
  id: number;
  code: string;
  discount_percent: number;
  is_active: boolean;
  times_used: number;
  usage_limit: number | null;
}

interface AdminSpecGroup {
  groupName: string;
  features: { key: string; value: string }[];
}

export const AdminDashboard: React.FC = () => {
  const { isDark } = useTheme();
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [data, setData] = useState<AnalyticsData | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [orders, setOrders] = useState<OrderData[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [discounts, setDiscounts] = useState<DiscountItem[]>([]);
  const [supportGuides, setSupportGuides] = useState<SupportGuide[]>([]);

  const [catalogSearch, setCatalogSearch] = useState('');
  const [selectedCategoryFilter, setSelectedCategoryFilter] = useState<string>('ALL');
  const [orderFilter, setOrderFilter] = useState<string>('ALL');

  const [showAddModal, setShowAddModal] = useState(false);
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [editingProductId, setEditingProductId] = useState<number | null>(null);
  const [showAddAdminModal, setShowAddAdminModal] = useState(false);
  const [newAdmin, setNewAdmin] = useState({ name: '', phone: '', email: '', password: '' });

  const [showGuideModal, setShowGuideModal] = useState(false);
  const [editingGuideId, setEditingGuideId] = useState<number | null>(null);
  const [guideForm, setGuideForm] = useState({
    title: '',
    keywords: '',
    response_markdown: '',
    is_active: true
  });

  const [selectedProductIds, setSelectedProductIds] = useState<number[]>([]);
  const [productFormTab, setProductFormTab] = useState<ProductFormTab>('vital');

  const [showCatInput, setShowCatInput] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [showBrandInput, setShowBrandInput] = useState(false);
  const existingBrands = Array.from(new Set(products.map(p => p.brand).filter((b): b is string => typeof b === 'string' && b.trim() !== '')));

  const defaultSpecs = [
    { groupName: 'Additional details', features: [{ key: 'Operating System', value: '' }, { key: 'RAM', value: '' }] },
    { groupName: 'Display', features: [{ key: 'Size', value: '' }, { key: 'Resolution', value: '' }] },
    { groupName: 'Battery', features: [{ key: 'Capacity', value: '' }] },
    { groupName: 'Connectivity', features: [{ key: 'Network', value: '' }] },
    { groupName: 'Measurements', features: [{ key: 'Dimensions', value: '' }, { key: 'Weight', value: '' }] },
    { groupName: 'Item details', features: [{ key: 'Manufacturer', value: '' }, { key: 'Model', value: '' }] },
    { groupName: 'Navigation', features: [{ key: 'GPS', value: '' }] }
  ];

  const [newProd, setNewProd] = useState({
    name: '', category: '', brand: '', product_code: '', description: '', whats_in_box: '',
    cash_discount_price: '0', regular_price: '0', stock: 10, is_featured: false,
    image_url: '', image_gallery: [] as string[],
    variants: [] as { name: string; options: string }[],
    key_features_text: '',
    specifications: defaultSpecs
  });

  const [refreshTick, setRefreshTick] = useState(0);
  const loadAdminData = () => setRefreshTick(t => t + 1);

  useEffect(() => {
    let cancelled = false;
    const fetchAll = async () => {
      try {
        const [analyticsRes, catsRes, usersRes, prodsRes, ordersRes, reviewsRes, discountRes, guidesRes] = await Promise.all([
          fetchAdminAnalytics(),
          fetchCategories() as Promise<Category[]>,
          fetchAllUsers(),
          fetchProducts() as Promise<Product[]>,
          api.get<OrderData[]>('/orders/').then(r => r.data),
          api.get<Review[]>('/reviews/').then(r => r.data),
          api.get<DiscountItem[]>('/discounts/').then(r => r.data),
          fetchSupportGuides().catch(() => [])
        ]);
        if (cancelled) return;

        setData(analyticsRes);
        setCategories(catsRes);
        setUsers(usersRes);
        setProducts(prodsRes);
        setOrders(ordersRes);
        setReviews(reviewsRes);
        setDiscounts(discountRes);
        setSupportGuides(guidesRes);
        setError(null);
        window.dispatchEvent(new CustomEvent('catalog-updated'));
      } catch {
        if (!cancelled) setError('Administrator privileges are required to view this console.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void fetchAll();
    return () => { cancelled = true; };
  }, [refreshTick]);

  const handleInlineCreateCategory = async () => {
    if (!newCatName.trim()) return;
    try {
      const created = await createCategory(newCatName.trim());
      setCategories([...categories, created]);
      setNewProd({ ...newProd, category: String(created.id) });
      setNewCatName('');
      setShowCatInput(false);
    } catch {
      alert('Failed to create category.');
    }
  };

  const handleToggleFeatured = async (product: Product, e: React.MouseEvent) => {
    e.stopPropagation();
    const nextState = !product.is_featured;
    try {
      await patchProduct(product.id, { is_featured: nextState });
      setProducts(prev => prev.map(p => (p.id === product.id ? { ...p, is_featured: nextState } : p)));
      window.dispatchEvent(new CustomEvent('catalog-updated'));
    } catch {
      alert('Failed to update featured status.');
    }
  };

  const handleOpenEditModal = (p: Product) => {
    setEditingProductId(p.id);
    const featuresStr = Array.isArray(p.key_features) ? p.key_features.join('\n') : '';
    setNewProd({
      name: p.name || '',
      category: String(p.category || ''),
      brand: p.brand || '',
      product_code: p.product_code || '',
      description: p.description || '',
      whats_in_box: '',
      cash_discount_price: String(p.cash_discount_price || '0'),
      regular_price: String(p.regular_price || '0'),
      stock: p.stock ?? 10,
      is_featured: Boolean(p.is_featured),
      image_url: p.image_url || '',
      image_gallery: p.image_gallery || [],
      variants: p.variants ? p.variants.map((v: ProductVariant) => ({ name: v.name, options: v.options.join(', ') })) : [],
      key_features_text: featuresStr,
      specifications: Array.isArray(p.specifications) && p.specifications.length > 0
        ? p.specifications.map((g): AdminSpecGroup => ({
            groupName: g.groupName || g.group || '',
            features: (g.features || g.attributes || []).map(f => ({
              key: f.key || f.name || '',
              value: f.value || ''
            }))
          }))
        : defaultSpecs
    });
    if (p.brand && !existingBrands.includes(p.brand)) setShowBrandInput(true);
    setProductFormTab('vital');
    setShowAddModal(true);
  };

  const handleDeleteProduct = async (id: number) => {
    if (!confirm('Delete this product? If it is the last product in its category, the empty category will also be removed.')) return;
    try {
      const res = await deleteProduct(id);
      if (res?.category_auto_deleted && res?.deleted_category_name) {
        alert(`Product deleted. Empty category "${res.deleted_category_name}" was removed.`);
      }
      loadAdminData();
    } catch {
      alert('Failed to delete product.');
    }
  };

  const handleBulkDelete = async () => {
    if (selectedProductIds.length === 0) return;
    if (!confirm(`Delete ${selectedProductIds.length} selected products? Any categories left empty will also be removed.`)) return;
    try {
      const res = await bulkDeleteProducts(selectedProductIds);
      if (res?.deleted_categories?.length > 0) {
        alert(`Deleted products and removed empty categories: ${res.deleted_categories.join(', ')}`);
      }
      setSelectedProductIds([]);
      loadAdminData();
    } catch {
      alert('Failed to delete selected products.');
    }
  };

  const handleQuickStockUpdate = async (productId: number, newStock: number) => {
    if (newStock < 0) return;
    try {
      await patchProduct(productId, { stock: newStock });
      setProducts(prev => prev.map(p => (p.id === productId ? { ...p, stock: newStock } : p)));
    } catch {
      alert('Failed to update stock.');
    }
  };

  const handleDownloadCSV = () => {
    if (products.length === 0) return alert('No products available to export.');
    const escapeCsvCell = (raw: unknown): string => {
      const str = String(raw ?? '');
      const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
      return `"${neutralized.replace(/"/g, '""')}"`;
    };
    const headers = ['id', 'name', 'brand', 'product_code', 'category', 'regular_price', 'discount_price', 'stock', 'is_featured', 'description', 'image_url', 'images', 'features', 'variants', 'specifications'];
    const csvRows = [headers.join(',')];
    products.forEach(p => {
      const row = [
        p.id,
        escapeCsvCell(p.name || ''),
        escapeCsvCell(p.brand || ''),
        escapeCsvCell(p.product_code || ''),
        escapeCsvCell(p.category_name || ''),
        p.regular_price || 0,
        p.cash_discount_price || 0,
        p.stock || 0,
        p.is_featured ? 'True' : 'False',
        escapeCsvCell(p.description || ''),
        escapeCsvCell(p.image_url || ''),
        escapeCsvCell(JSON.stringify(p.image_gallery || [])),
        escapeCsvCell(JSON.stringify(p.key_features || [])),
        escapeCsvCell(JSON.stringify(p.variants || [])),
        escapeCsvCell(JSON.stringify(p.specifications || []))
      ];
      csvRows.push(row.join(','));
    });
    const blob = new Blob([csvRows.join('\n')], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'auratech_catalog_export.csv';
    document.body.appendChild(a);
    a.click();
    window.URL.revokeObjectURL(url);
    document.body.removeChild(a);
  };

  const handleCsvUploadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!csvFile) return alert('Select a CSV file first.');
    try {
      await bulkImportCSV(csvFile);
      alert('Products imported from CSV.');
      setShowCsvModal(false);
      setCsvFile(null);
      loadAdminData();
    } catch {
      alert('Failed to import CSV file.');
    }
  };

  const handleUpdateOrderStatus = async (orderId: number, status: string, paymentStatus?: string, tracking?: string, courier?: string) => {
    try {
      const payload: Record<string, unknown> = { status };
      if (paymentStatus) payload.payment_status = paymentStatus;
      if (tracking !== undefined) payload.tracking_number = tracking;
      if (courier !== undefined) payload.courier_name = courier;
      await api.patch(`/orders/${orderId}/`, payload);
      loadAdminData();
    } catch {
      alert('Failed to update order status.');
    }
  };

  const handleCreateDiscount = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    try {
      await api.post('/discounts/', {
        code: String(fd.get('code') || '').toUpperCase().trim(),
        discount_percent: Number(fd.get('percent') || 10),
        usage_limit: Number(fd.get('limit') || 100)
      });
      loadAdminData();
      (e.target as HTMLFormElement).reset();
    } catch {
      alert('Failed to create discount code.');
    }
  };

  const handleModerateReview = async (reviewId: number, is_approved: boolean) => {
    try {
      await api.patch(`/reviews/${reviewId}/`, { is_approved });
      loadAdminData();
    } catch {
      alert('Failed to moderate review.');
    }
  };

  const handleOpenNewGuideModal = () => {
    setEditingGuideId(null);
    setGuideForm({ title: '', keywords: '', response_markdown: '', is_active: true });
    setShowGuideModal(true);
  };

  const handleOpenEditGuideModal = (guide: SupportGuide) => {
    setEditingGuideId(guide.id);
    setGuideForm({
      title: guide.title,
      keywords: guide.keywords,
      response_markdown: guide.response_markdown,
      is_active: guide.is_active
    });
    setShowGuideModal(true);
  };

  const handleSaveSupportGuide = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guideForm.title.trim() || !guideForm.keywords.trim() || !guideForm.response_markdown.trim()) {
      return alert('Fill in the title, trigger keywords, and response text.');
    }
    try {
      if (editingGuideId !== null) {
        await updateSupportGuide(editingGuideId, guideForm);
      } else {
        await createSupportGuide(guideForm);
      }
      setShowGuideModal(false);
      const updated = await fetchSupportGuides();
      setSupportGuides(updated);
    } catch {
      alert('Failed to save support guide.');
    }
  };

  const handleToggleGuideActive = async (guide: SupportGuide) => {
    try {
      const updated = await updateSupportGuide(guide.id, { is_active: !guide.is_active });
      setSupportGuides(prev => prev.map(g => (g.id === guide.id ? updated : g)));
    } catch {
      alert('Failed to update guide status.');
    }
  };

  const handleDeleteSupportGuide = async (id: number) => {
    if (!confirm('Delete this support guide?')) return;
    try {
      await deleteSupportGuide(id);
      setSupportGuides(prev => prev.filter(g => g.id !== id));
    } catch {
      alert('Failed to delete guide.');
    }
  };

  const handleProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const formData = new FormData();
    formData.append('name', newProd.name);
    formData.append('category', String(newProd.category));
    formData.append('brand', newProd.brand);
    formData.append('product_code', newProd.product_code);
    formData.append('is_featured', newProd.is_featured ? 'true' : 'false');

    const boxLines = newProd.whats_in_box
      .split('\n')
      .map(line => line.trim())
      .filter(Boolean);
    const finalDesc = boxLines.length > 0
      ? `${newProd.description.trim()}\n\nWhat is in the box:\n${boxLines.map(line => `- ${line}`).join('\n')}`
      : newProd.description;
    formData.append('description', finalDesc);
    formData.append('cash_discount_price', newProd.cash_discount_price);
    formData.append('regular_price', newProd.regular_price);
    formData.append('stock', String(newProd.stock));
    formData.append('image_url', newProd.image_url);
    formData.append('key_features', JSON.stringify(newProd.key_features_text.split('\n').filter(f => f.trim() !== '')));
    formData.append('specifications', JSON.stringify(newProd.specifications));
    formData.append('image_gallery', JSON.stringify(newProd.image_gallery.filter(url => url.trim() !== '')));

    const formattedVariants = newProd.variants.filter(v => v.name.trim() !== '').map(v => ({
      name: v.name,
      options: v.options.split(',').map(o => o.trim()).filter(o => o !== '')
    }));
    formData.append('variants', JSON.stringify(formattedVariants));

    try {
      if (editingProductId !== null) await updateProduct(editingProductId, formData);
      else await createProduct(formData);
      setShowAddModal(false);
      loadAdminData();
    } catch {
      alert('Error saving product. Verify all required fields.');
    }
  };

  const addSpecGroup = () => setNewProd({ ...newProd, specifications: [...newProd.specifications, { groupName: 'New group', features: [{ key: '', value: '' }] }] });
  const removeSpecGroup = (idx: number) => setNewProd({ ...newProd, specifications: newProd.specifications.filter((_, i) => i !== idx) });
  const addSpecFeature = (idx: number) => {
    setNewProd(prev => ({
      ...prev,
      specifications: prev.specifications.map((g, i) =>
        i === idx ? { ...g, features: [...g.features, { key: '', value: '' }] } : g
      ),
    }));
  };
  const removeSpecFeature = (gIdx: number, fIdx: number) => {
    setNewProd(prev => ({
      ...prev,
      specifications: prev.specifications.map((g, i) =>
        i === gIdx ? { ...g, features: g.features.filter((_, fi) => fi !== fIdx) } : g
      ),
    }));
  };

  const addVariant = () => setNewProd({ ...newProd, variants: [...newProd.variants, { name: '', options: '' }] });
  const removeVariant = (idx: number) => setNewProd({ ...newProd, variants: newProd.variants.filter((_, i) => i !== idx) });
  const addGalleryImage = () => setNewProd({ ...newProd, image_gallery: [...newProd.image_gallery, ''] });
  const removeGalleryImage = (idx: number) => setNewProd({ ...newProd, image_gallery: newProd.image_gallery.filter((_, i) => i !== idx) });

  const filteredCatalog = products.filter(p => {
    const matchesSearch =
      p.name.toLowerCase().includes(catalogSearch.toLowerCase()) ||
      (p.brand || '').toLowerCase().includes(catalogSearch.toLowerCase()) ||
      (p.category_name || '').toLowerCase().includes(catalogSearch.toLowerCase()) ||
      (p.product_code || '').toLowerCase().includes(catalogSearch.toLowerCase());

    if (!matchesSearch) return false;
    if (selectedCategoryFilter === 'FEATURED') return Boolean(p.is_featured);
    if (selectedCategoryFilter !== 'ALL') return String(p.category) === selectedCategoryFilter;
    return true;
  });

  const filteredOrders = orders.filter(o => (orderFilter === 'ALL' ? true : o.status === orderFilter));
  const totalZeroTokenHits = supportGuides.reduce((sum, g) => sum + (g.hit_count || 0), 0);

  const tabTitles: Record<typeof activeTab, { title: string; subtitle: string }> = {
    overview: { title: 'Store overview', subtitle: 'Revenue, order queue, and inventory status' },
    orders: { title: 'Orders', subtitle: 'Fulfillment, dispatch tracking, and cancellations' },
    catalog: { title: 'Catalog', subtitle: 'Inventory levels, pricing, specs, and CSV import' },
    crm: { title: 'Customers', subtitle: 'Registered accounts and staff administrators' },
    marketing: { title: 'Promos & reviews', subtitle: 'Discount codes and buyer review moderation' },
    'support-kb': { title: 'Support knowledge base', subtitle: 'PostgreSQL guides served directly with 0 AI tokens' },
  };

  const inputClass =
    'w-full border border-stone-border bg-stone-ground px-3 py-2 rounded-[8px] text-base sm:text-xs text-ink placeholder:text-ink-muted focus:bg-surface focus:outline-none focus:border-cobalt transition-colors';
  const labelClass = 'block text-xs font-medium text-ink-secondary mb-1.5';

  const salesTrend = data?.sales_trend;
  const metricData = useMemo(
    () => (salesTrend ? salesTrendToMetricData(salesTrend) : []),
    [salesTrend]
  );

  const recentTransactions: Transaction[] = useMemo(
    () =>
      ordersToTransactionItems(orders.slice(0, 5)).map(item => ({
        id: item.id,
        name: item.name,
        category: item.category,
        amount: item.amount,
        date: item.date,
        time: item.time,
        transactionId: item.transactionId,
        paymentMethod: item.paymentMethod,
        cardNumber: item.cardNumber,
        cardType: item.cardType,
        icon:
          item.methodKey === 'card' ? (
            <CreditCard className="w-4 h-4" />
          ) : item.methodKey === 'cod' ? (
            <Truck className="w-4 h-4" />
          ) : (
            <Smartphone className="w-4 h-4" />
          ),
      })),
    [orders]
  );

  if (loading) {
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center px-4">
        <LabeledProgressIndicator
          labels={['Loading analytics...', 'Syncing catalog inventory...', 'Fetching order queue...']}
          progress="68%"
        />
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-md mx-auto py-24 px-4 text-center">
        <Shield className="w-8 h-8 text-negative mx-auto mb-3" />
        <h2 className="text-lg font-medium text-ink">Access denied</h2>
        <p className="text-sm text-ink-secondary mt-1">{error}</p>
      </div>
    );
  }

  const peakRev = data?.sales_trend ? Math.max(...data.sales_trend.map(d => d.revenue), 0) : 0;

  return (
    <div className="flex flex-col md:flex-row flex-1 w-full bg-stone-ground font-sans min-h-[85vh]">
      {/* Carbon Operations Sidebar */}
      <aside className="w-full md:w-60 bg-[#141618] dark:bg-surface text-white/75 dark:text-ink-secondary flex flex-col shrink-0 border-r border-white/10 dark:border-stone-border">
        <div className="px-5 py-4 border-b border-white/10 dark:border-stone-border hidden md:block">
          <BrandLogo size="sm" onDark subtitle="Store operations" />
        </div>

        <nav className="flex flex-row md:flex-col overflow-x-auto p-2 md:p-3 gap-1 no-scrollbar">
          {([
            { id: 'overview' as const, icon: LayoutDashboard, label: 'Overview' },
            { id: 'orders' as const, icon: ShoppingCart, label: 'Orders', count: orders.length },
            { id: 'catalog' as const, icon: Package, label: 'Catalog', count: products.length },
            { id: 'crm' as const, icon: Users, label: 'Customers', count: users.length },
            { id: 'marketing' as const, icon: Tag, label: 'Promos & reviews' },
            { id: 'support-kb' as const, icon: Bot, label: 'Support KB', count: supportGuides.length },
          ]).map(item => {
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setSelectedProductIds([]);
                }}
                className={`shrink-0 md:w-full flex items-center gap-2.5 px-3 h-9 rounded-[8px] text-[13px] font-medium transition-colors ${
                  active
                    ? 'bg-primary text-primary-foreground shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]'
                    : 'text-white/70 hover:bg-white/10 hover:text-white dark:text-ink-secondary dark:hover:bg-stone-raised dark:hover:text-ink'
                }`}
              >
                <item.icon className="w-4 h-4 shrink-0" />
                <span className="whitespace-nowrap">{item.label}</span>
                {item.count !== undefined && (
                  <span className={`ml-auto font-mono tabular-nums text-[11px] ${active ? 'text-white/90' : 'text-white/65 dark:text-ink-muted'}`}>
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Main Fluid Content */}
      <div className="flex-1 p-4 sm:p-6 md:p-8 overflow-y-auto w-full max-w-[1440px] space-y-6">
        {/* Top Header */}
        <header className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4 pb-4 border-b border-stone-border">
          <div>
            <h1 className="text-2xl font-medium text-ink tracking-[-0.02em]">
              {tabTitles[activeTab].title}
            </h1>
            <p className="text-sm text-ink-secondary mt-0.5">
              {tabTitles[activeTab].subtitle}
            </p>
          </div>

          {activeTab === 'catalog' && (
            <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto">
              {selectedProductIds.length > 0 && (
                <button
                  onClick={handleBulkDelete}
                  className="bg-[#d1242f] hover:bg-[#b51d27] text-white px-3.5 h-9 rounded-[8px] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete ({selectedProductIds.length})
                </button>
              )}
              <button
                onClick={handleDownloadCSV}
                className="bg-surface border border-stone-border hover:border-stone-border-strong text-ink px-3.5 h-9 rounded-[8px] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5 text-ink-muted" /> Export CSV
              </button>
              <button
                onClick={() => setShowCsvModal(true)}
                className="bg-surface border border-stone-border hover:border-stone-border-strong text-ink px-3.5 h-9 rounded-[8px] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <Upload className="w-3.5 h-3.5 text-ink-muted" /> Import CSV
              </button>
              <button
                onClick={() => {
                  setEditingProductId(null);
                  setProductFormTab('vital');
                  setNewProd({
                    name: '', category: '', brand: '', product_code: '', description: '', whats_in_box: '',
                    cash_discount_price: '0', regular_price: '0', stock: 10, is_featured: false, image_url: '', image_gallery: [],
                    variants: [], key_features_text: '', specifications: defaultSpecs
                  });
                  setShowAddModal(true);
                }}
                className="bg-primary hover:bg-primary-hover text-primary-foreground px-4 h-9 rounded-[8px] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" /> Add product
              </button>
            </div>
          )}

          {activeTab === 'crm' && (
            <button
              onClick={() => setShowAddAdminModal(true)}
              className="bg-primary hover:bg-primary-hover text-primary-foreground px-4 h-9 rounded-[8px] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
            >
              <Shield className="w-3.5 h-3.5" /> Add staff admin
            </button>
          )}

          {activeTab === 'support-kb' && (
            <button
              onClick={handleOpenNewGuideModal}
              className="bg-primary hover:bg-primary-hover text-primary-foreground px-4 h-9 rounded-[8px] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> Add support guide
            </button>
          )}
        </header>

        {/* TAB 1: OVERVIEW */}
        {activeTab === 'overview' && data && (
          <div className="space-y-6">
            {/* 4 Clean Stat Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-surface p-5 rounded-[12px] border border-stone-border">
                <div className="text-xs text-ink-muted">Collected revenue</div>
                <div className="text-[28px] font-mono tabular-nums font-medium text-ink leading-none mt-2">
                  ৳{data.metrics.total_revenue.toLocaleString()}
                </div>
                <div className="text-xs text-ink-secondary mt-2">Paid & delivered orders</div>
              </div>

              <div className="bg-surface p-5 rounded-[12px] border border-stone-border">
                <div className="text-xs text-ink-muted">Total orders</div>
                <div className="text-[28px] font-mono tabular-nums font-medium text-ink leading-none mt-2">
                  {data.metrics.total_orders}
                </div>
                <div className="text-xs text-ink-secondary mt-2 font-mono tabular-nums">
                  {data.metrics.pending_orders ?? 0} pending action
                </div>
              </div>

              <div className="bg-surface p-5 rounded-[12px] border border-stone-border">
                <div className="text-xs text-ink-muted">Catalog inventory</div>
                <div className="text-[28px] font-mono tabular-nums font-medium text-ink leading-none mt-2">
                  {data.metrics.total_products}
                </div>
                <div className="text-xs text-ink-secondary mt-2 font-mono tabular-nums">
                  Across {categories.length} categories
                </div>
              </div>

              <div className={`p-5 rounded-[12px] border ${
                (data.metrics.low_stock_alerts ?? 0) > 0
                  ? 'bg-negative-tint border-negative/25'
                  : 'bg-surface border-stone-border'
              }`}>
                <div className={`text-xs ${(data.metrics.low_stock_alerts ?? 0) > 0 ? 'text-negative' : 'text-ink-muted'}`}>
                  Low stock (&lt;5 units)
                </div>
                <div className={`text-[28px] font-mono tabular-nums font-medium leading-none mt-2 flex items-center gap-2 ${
                  (data.metrics.low_stock_alerts ?? 0) > 0 ? 'text-negative' : 'text-ink'
                }`}>
                  <span>{data.metrics.low_stock_alerts ?? 0}</span>
                  {(data.metrics.low_stock_alerts ?? 0) > 0 && <AlertTriangle className="w-5 h-5" />}
                </div>
                <div className="text-xs text-ink-secondary mt-2 font-mono tabular-nums">
                  {data.metrics.out_of_stock_products ?? 0} out of stock
                </div>
              </div>
            </div>

            {/* Interactive Revenue Trajectory + Recent Orders Feed */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
              <MetricCard
                label="Revenue trajectory"
                data={metricData}
                segments={['Daily revenue']}
                periods={[3, 7]}
                defaultPeriod={7}
                currencySymbol="৳"
                events={[]}
                className="max-w-none"
              />

              <TransactionList
                transactions={recentTransactions}
                title="Recent orders"
                onViewAll={() => setActiveTab('orders')}
              />
            </div>

            {/* 2/3 Primary Recharts Chart + 1/3 Ranked List */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 bg-surface p-6 rounded-[12px] border border-stone-border">
                <div className="flex items-baseline justify-between mb-5">
                  <div>
                    <h2 className="text-base font-medium text-ink">Last 7 days revenue</h2>
                    <p className="text-xs text-ink-muted mt-0.5">Daily BDT order volume excluding cancellations</p>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-ink-muted">BDT (৳)</span>
                </div>

                <div className="h-[280px] w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.sales_trend} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isDark ? '#2e3035' : '#dce1e7'} />
                      <XAxis
                        dataKey="date"
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: isDark ? '#8a8d93' : '#5b6066', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                      />
                      <YAxis
                        axisLine={false}
                        tickLine={false}
                        tick={{ fill: isDark ? '#8a8d93' : '#5b6066', fontSize: 11, fontFamily: 'JetBrains Mono' }}
                        tickFormatter={(val: number) => (val >= 1000 ? `${(val / 1000).toFixed(0)}k` : String(val))}
                      />
                      <Tooltip
                        cursor={{ fill: isDark ? '#28292c' : '#f2f4f6' }}
                        contentStyle={{
                          backgroundColor: isDark ? '#28292c' : '#111315',
                          border: isDark ? '1px solid #3c3f46' : 'none',
                          borderRadius: '8px',
                          color: '#ffffff',
                          fontSize: '12px',
                          fontFamily: 'JetBrains Mono'
                        }}
                        formatter={(value) => [`৳${Number(value ?? 0).toLocaleString()}`, 'Revenue']}
                      />
                      <Bar dataKey="revenue" radius={[4, 4, 0, 0]} maxBarSize={42}>
                        {data.sales_trend.map((entry, idx) => (
                          <Cell
                            key={idx}
                            fill={
                              peakRev > 0 && entry.revenue === peakRev
                                ? (isDark ? '#2694fe' : '#0064e0')
                                : (isDark ? '#6e747c' : '#111315')
                            }
                          />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="bg-surface p-6 rounded-[12px] border border-stone-border flex flex-col">
                <h2 className="text-base font-medium text-ink mb-1">Top selling products</h2>
                <p className="text-xs text-ink-muted mb-5">Ranked by units sold</p>

                {data.top_selling_products && data.top_selling_products.length > 0 ? (
                  <div className="divide-y divide-stone-border">
                    {data.top_selling_products.map((tp, i) => (
                      <div key={i} className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0 text-xs">
                        <div className="min-w-0">
                          <p className="font-medium text-ink truncate">{tp.name}</p>
                          <p className="text-ink-muted font-mono tabular-nums mt-0.5">{tp.units_sold} units</p>
                        </div>
                        <span className="font-mono tabular-nums font-medium text-ink shrink-0">
                          ৳{tp.revenue.toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-ink-muted py-12 text-center my-auto">No sales recorded yet.</p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: ORDERS */}
        {activeTab === 'orders' && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {['ALL', 'PENDING', 'PROCESSING', 'SHIPPED', 'DELIVERED', 'CANCELLED'].map(st => (
                <button
                  key={st}
                  onClick={() => setOrderFilter(st)}
                  className={`px-3 h-8 rounded-[6px] text-xs font-medium border transition-colors ${
                    orderFilter === st
                      ? 'bg-primary border-primary text-primary-foreground'
                      : 'bg-surface border-stone-border text-ink-secondary hover:border-stone-border-strong hover:text-ink'
                  }`}
                >
                  {st === 'ALL' ? 'All statuses' : st.charAt(0) + st.slice(1).toLowerCase()}
                </button>
              ))}
            </div>

            <div className="bg-surface rounded-[12px] border border-stone-border overflow-hidden overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[900px]">
                <thead className="bg-stone-ground text-ink-secondary border-b border-stone-border">
                  <tr>
                    <th className="p-4 font-medium">Order</th>
                    <th className="p-4 font-medium">Recipient & address</th>
                    <th className="p-4 font-medium">Payment</th>
                    <th className="p-4 font-medium">Items & total</th>
                    <th className="p-4 font-medium">Status</th>
                    <th className="p-4 font-medium text-right">Fulfillment</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-border">
                  {filteredOrders.map(order => (
                    <tr key={order.id} className="hover:bg-stone-ground/50 transition-colors align-top">
                      <td className="p-4">
                        <div className="font-mono tabular-nums font-medium text-ink text-sm">#{order.id}</div>
                        <div className="font-mono text-[11px] text-ink-muted mt-0.5">{order.transaction_id}</div>
                        <div className="text-[11px] text-ink-muted mt-0.5">{new Date(order.created_at).toLocaleDateString()}</div>
                      </td>
                      <td className="p-4">
                        <div className="font-medium text-ink">{order.customer_name}</div>
                        <div className="text-ink-secondary">{order.customer_email}</div>
                        <div className="font-mono tabular-nums text-ink mt-0.5">{order.phone}</div>
                        <div className="text-ink-muted mt-1 max-w-xs">{order.shipping_address}, {order.city}</div>
                      </td>
                      <td className="p-4">
                        <span className={`inline-block px-2 py-0.5 rounded-[4px] text-[11px] font-medium border mb-1 ${
                          order.payment_status === 'PAID'
                            ? 'bg-positive-tint text-positive border-positive/20'
                            : 'bg-warning-tint text-warning border-warning/20'
                        }`}>
                          {order.payment_status} · {order.payment_method.toUpperCase()}
                        </span>
                        {order.masked_card && (
                          <div className="text-[11px] text-ink-secondary mt-1">
                            <CreditCard className="w-3 h-3 inline mr-1" />
                            <span className="font-medium text-ink">{order.masked_card}</span>
                            <div className="text-ink-muted">{order.card_holder_name} · {order.card_expiry}</div>
                          </div>
                        )}
                        {order.bkash_trx_id && (
                          <div className="text-[11px] text-ink-secondary mt-1">
                            <span className="font-mono text-ink">TrxID: {order.bkash_trx_id}</span>
                            <div className="text-ink-muted font-mono">{order.payment_phone}</div>
                          </div>
                        )}
                      </td>
                      <td className="p-4">
                        <div className="font-mono tabular-nums font-semibold text-ink text-sm mb-1">
                          ৳{Number(order.total_amount).toLocaleString()}
                        </div>
                        <div className="space-y-0.5 text-[11px] text-ink-secondary">
                          {order.items.map(it => (
                            <div key={it.id}>{it.quantity}x {it.product_name}</div>
                          ))}
                        </div>
                      </td>
                      <td className="p-4">
                        <span className={`px-2 py-0.5 rounded-[4px] text-[11px] font-medium border ${
                          order.status === 'DELIVERED' || order.status === 'COMPLETED'
                            ? 'bg-positive-tint text-positive border-positive/20'
                            : order.status === 'CANCELLED'
                              ? 'bg-negative-tint text-negative border-negative/20'
                              : 'bg-cobalt-tint text-cobalt border-cobalt/20'
                        }`}>
                          {order.status}
                        </span>
                      </td>
                      <td className="p-4 text-right space-y-2">
                        {order.status === 'PENDING' && (
                          <button
                            onClick={() => handleUpdateOrderStatus(order.id, 'PROCESSING', 'PAID')}
                            className="bg-primary hover:bg-primary-hover text-primary-foreground px-3 h-8 rounded-[6px] text-xs font-medium transition-colors"
                          >
                            Verify & process
                          </button>
                        )}
                        {order.status === 'PROCESSING' && (
                          <div className="flex flex-col gap-1.5 items-end">
                            <input
                              id={`track-${order.id}`}
                              type="text"
                              placeholder="Tracking #"
                              aria-label={`Tracking number for order ${order.id}`}
                              className="border border-stone-border bg-stone-ground text-ink rounded-[6px] px-2.5 h-8 text-base sm:text-xs font-mono w-32 focus:bg-surface focus:border-cobalt outline-none"
                            />
                            <button
                              onClick={() => handleUpdateOrderStatus(order.id, 'SHIPPED', order.payment_status, (document.getElementById(`track-${order.id}`) as HTMLInputElement)?.value, 'Courier')}
                              className="bg-primary hover:bg-primary-hover text-primary-foreground px-3 h-8 rounded-[6px] text-xs font-medium transition-colors inline-flex items-center gap-1"
                            >
                              <Truck className="w-3.5 h-3.5" /> Dispatch
                            </button>
                          </div>
                        )}
                        {order.status === 'SHIPPED' && (
                          <button
                            onClick={() => handleUpdateOrderStatus(order.id, 'DELIVERED', 'PAID')}
                            className="bg-[#15803d] hover:bg-[#166534] text-white px-3 h-8 rounded-[6px] text-xs font-medium transition-colors"
                          >
                            Mark delivered
                          </button>
                        )}
                        {order.status !== 'CANCELLED' && order.status !== 'DELIVERED' && (
                          <div>
                            <button
                              onClick={() => handleUpdateOrderStatus(order.id, 'CANCELLED')}
                              className="text-xs text-negative font-medium hover:underline"
                            >
                              Cancel & restore stock
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: CATALOG */}
        {activeTab === 'catalog' && (
          <div className="space-y-4">
            <div className="bg-surface p-4 rounded-[12px] border border-stone-border space-y-3.5">
              <div className="flex flex-col sm:flex-row justify-between items-stretch sm:items-center gap-3">
                <div className="flex items-center gap-2 text-xs text-ink-secondary">
                  <span>
                    Showing <strong className="font-mono tabular-nums text-ink">{filteredCatalog.length}</strong> of{' '}
                    <span className="font-mono tabular-nums">{products.length}</span> products
                  </span>
                  <span className="text-stone-border-strong">·</span>
                  <span className="text-ink-secondary font-mono tabular-nums">
                    {products.filter(p => p.is_featured).length} featured
                  </span>
                </div>

                <div className="relative w-full sm:w-80 shrink-0">
                  <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    placeholder="Filter by name, brand, or SKU"
                    value={catalogSearch}
                    onChange={e => setCatalogSearch(e.target.value)}
                    className="w-full h-9 pl-9 pr-8 bg-stone-ground border border-stone-border rounded-[8px] text-base sm:text-xs text-ink placeholder:text-ink-muted focus:bg-surface focus:outline-none focus:border-cobalt transition-colors"
                  />
                  {catalogSearch && (
                    <button
                      type="button"
                      onClick={() => setCatalogSearch('')}
                      aria-label="Clear search"
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-ink-muted hover:text-ink"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-stone-border">
                <button
                  type="button"
                  onClick={() => setSelectedCategoryFilter('ALL')}
                  className={`px-3 h-8 rounded-[6px] text-xs font-medium border transition-colors ${
                    selectedCategoryFilter === 'ALL'
                      ? 'bg-primary border-primary text-primary-foreground'
                      : 'bg-stone-ground border-stone-border text-ink-secondary hover:text-ink'
                  }`}
                >
                  All ({products.length})
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedCategoryFilter('FEATURED')}
                  className={`px-3 h-8 rounded-[6px] text-xs font-medium border transition-colors inline-flex items-center gap-1.5 ${
                    selectedCategoryFilter === 'FEATURED'
                      ? 'bg-primary border-primary text-primary-foreground'
                      : 'bg-stone-ground border-stone-border text-ink-secondary hover:text-ink'
                  }`}
                >
                  <Star className="w-3.5 h-3.5" /> Featured ({products.filter(p => p.is_featured).length})
                </button>
                {categories.map(c => {
                  const count = c.product_count ?? products.filter(p => p.category === c.id).length;
                  const active = selectedCategoryFilter === String(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCategoryFilter(active ? 'ALL' : String(c.id))}
                      className={`px-3 h-8 rounded-[6px] text-xs font-medium border transition-colors ${
                        active
                          ? 'bg-primary border-primary text-primary-foreground'
                          : 'bg-stone-ground border-stone-border text-ink-secondary hover:text-ink'
                      }`}
                    >
                      {c.name} <span className="font-mono tabular-nums opacity-70">({count})</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="bg-surface rounded-[12px] border border-stone-border overflow-hidden overflow-x-auto">
              <table className="w-full text-left text-xs min-w-[820px]">
                <thead className="bg-stone-ground text-ink-secondary border-b border-stone-border">
                  <tr>
                    <th className="p-4 w-10">
                      <input
                        type="checkbox"
                        aria-label="Select all products"
                        onChange={e => setSelectedProductIds(e.target.checked ? filteredCatalog.map(p => p.id) : [])}
                        checked={filteredCatalog.length > 0 && selectedProductIds.length === filteredCatalog.length}
                        className="accent-cobalt w-4 h-4 rounded cursor-pointer"
                      />
                    </th>
                    <th className="p-4 font-medium">Product</th>
                    <th className="p-4 font-medium">Homepage</th>
                    <th className="p-4 font-medium">Category & brand</th>
                    <th className="p-4 font-medium">Stock</th>
                    <th className="p-4 font-medium text-right">Price</th>
                    <th className="p-4 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-border">
                  {filteredCatalog.map(p => (
                    <tr key={p.id} className="hover:bg-stone-ground/50 transition-colors">
                      <td className="p-4">
                        <input
                          type="checkbox"
                          aria-label={`Select ${p.name}`}
                          checked={selectedProductIds.includes(p.id)}
                          onChange={() =>
                            setSelectedProductIds(prev =>
                              prev.includes(p.id) ? prev.filter(id => id !== p.id) : [...prev, p.id]
                            )
                          }
                          className="accent-cobalt w-4 h-4 rounded cursor-pointer"
                        />
                      </td>
                      <td className="p-4 flex items-center gap-3 max-w-md">
                        <img src={resolveMediaUrl(p.image_display_url || p.image_url) || '/assets/auratech-logo-mark.png'} alt={p.name} className="w-10 h-10 object-contain border border-stone-border rounded-[6px] p-1 bg-white shrink-0" />
                        <div className="min-w-0">
                          <span className="font-medium text-ink line-clamp-1 block">{p.name}</span>
                          {p.product_code && <span className="text-[11px] text-ink-muted font-mono">{p.product_code}</span>}
                        </div>
                      </td>

                      <td className="p-4">
                        <button
                          type="button"
                          onClick={(e) => handleToggleFeatured(p, e)}
                          className={`inline-flex items-center gap-1.5 px-2.5 h-7 rounded-[6px] text-xs font-medium border transition-colors ${
                            p.is_featured
                              ? 'bg-cobalt-tint border-cobalt/30 text-cobalt'
                              : 'bg-surface border-dashed border-stone-border-strong text-ink-muted hover:border-cobalt hover:text-ink'
                          }`}
                        >
                          <Star className={`w-3.5 h-3.5 ${p.is_featured ? 'fill-current' : ''}`} />
                          {p.is_featured ? 'Featured' : 'Feature'}
                        </button>
                      </td>

                      <td className="p-4 text-ink">
                        <div>{p.category_name}</div>
                        <div className="text-[11px] text-ink-muted">{p.brand}</div>
                      </td>
                      <td className="p-4">
                        <div className="inline-flex items-center border border-stone-border rounded-[6px] bg-stone-ground">
                          <button
                            onClick={() => handleQuickStockUpdate(p.id, p.stock - 1)}
                            aria-label="Decrease stock"
                            className="w-6 h-7 text-ink-secondary hover:text-ink hover:bg-surface rounded-l-[5px] transition-colors"
                          >
                            -
                          </button>
                          <span className={`font-mono tabular-nums font-medium px-2 min-w-[2.2rem] text-center ${p.stock <= 5 ? 'text-negative' : 'text-ink'}`}>
                            {p.stock}
                          </span>
                          <button
                            onClick={() => handleQuickStockUpdate(p.id, p.stock + 1)}
                            aria-label="Increase stock"
                            className="w-6 h-7 text-ink-secondary hover:text-ink hover:bg-surface rounded-r-[5px] transition-colors"
                          >
                            +
                          </button>
                        </div>
                      </td>
                      <td className="p-4 text-right font-mono tabular-nums font-medium text-ink">
                        ৳{Number(p.cash_discount_price).toLocaleString()}
                      </td>
                      <td className="p-4 text-right space-x-1.5 whitespace-nowrap">
                        <button
                          onClick={() => handleOpenEditModal(p)}
                          title="Edit product"
                          aria-label={`Edit ${p.name}`}
                          className="text-ink-secondary hover:text-cobalt bg-surface border border-stone-border hover:border-cobalt/40 p-2 rounded-[6px] transition-colors"
                        >
                          <Edit2 className="w-3.5 h-3.5 inline" />
                        </button>
                        <button
                          onClick={() => handleDeleteProduct(p.id)}
                          title="Delete product"
                          aria-label={`Delete ${p.name}`}
                          className="text-ink-secondary hover:text-negative bg-surface border border-stone-border hover:border-negative/40 p-2 rounded-[6px] transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5 inline" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: CRM */}
        {activeTab === 'crm' && (
          <div className="bg-surface rounded-[12px] border border-stone-border overflow-hidden overflow-x-auto">
            <table className="w-full text-left text-xs min-w-[600px]">
              <thead className="bg-stone-ground text-ink-secondary border-b border-stone-border">
                <tr>
                  <th className="p-4 font-medium">Account</th>
                  <th className="p-4 font-medium">Contact</th>
                  <th className="p-4 font-medium">Role</th>
                  <th className="p-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-border">
                {users.map(u => (
                  <tr key={u.id} className="hover:bg-stone-ground/50 transition-colors">
                    <td className="p-4">
                      <div className="font-medium text-ink">{u.name}</div>
                      <div className="font-mono text-[11px] text-ink-muted">@{u.username}</div>
                    </td>
                    <td className="p-4 text-ink">
                      <div>{u.email}</div>
                      <div className="font-mono text-ink-muted">{u.phone || 'No phone'}</div>
                    </td>
                    <td className="p-4">
                      <span className={`px-2 py-0.5 rounded-[4px] text-[11px] font-medium border ${
                        u.is_staff
                          ? 'bg-cobalt-tint text-cobalt border-cobalt/20'
                          : 'bg-stone-ground text-ink-secondary border-stone-border'
                      }`}>
                        {u.is_staff ? 'Staff' : 'Customer'}
                      </span>
                    </td>
                    <td className="p-4 text-right">
                      {!u.is_superuser && (
                        <button
                          onClick={() => {
                            if (!confirm(`Remove account "${u.username}"?`)) return;
                            deleteUserAccount(u.id)
                              .then(loadAdminData)
                              .catch((err: unknown) => alert(getApiErrorMessage(err, 'Could not remove user account.')));
                          }}
                          className="text-negative font-medium hover:underline"
                        >
                          Remove
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* TAB 5: MARKETING */}
        {activeTab === 'marketing' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-surface p-6 rounded-[12px] border border-stone-border">
              <h2 className="text-base font-medium text-ink mb-4 flex items-center gap-2">
                <Tag className="w-4 h-4 text-ink-muted" /> Promo codes
              </h2>
              <form onSubmit={handleCreateDiscount} className="flex flex-col sm:flex-row gap-2 mb-5">
                <input name="code" type="text" placeholder="Code (AURA10)" required className={`${inputClass} sm:w-1/3 font-mono`} />
                <input name="percent" type="number" placeholder="% off" required className={`${inputClass} sm:w-1/4 font-mono tabular-nums`} />
                <input name="limit" type="number" placeholder="Limit" defaultValue={100} className={`${inputClass} sm:w-1/4 font-mono tabular-nums`} />
                <button type="submit" className="bg-primary hover:bg-primary-hover text-primary-foreground font-medium rounded-[8px] px-4 h-9 text-xs transition-colors shrink-0">
                  Add
                </button>
              </form>
              <ul className="divide-y divide-stone-border border-t border-stone-border">
                {discounts.map(d => (
                  <li key={d.id} className="flex justify-between items-center py-3">
                    <div className="flex items-center gap-2.5">
                      <span className="text-ink text-sm font-mono font-medium">{d.code}</span>
                      <span className="text-xs font-mono tabular-nums font-medium text-positive bg-positive-tint border border-positive/20 px-2 py-0.5 rounded-[4px]">
                        {d.discount_percent}% off
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-xs font-mono tabular-nums text-ink-muted">
                        {d.times_used}/{d.usage_limit}
                      </span>
                      <button
                        onClick={() =>
                          api
                            .delete(`/discounts/${d.id}/`)
                            .then(loadAdminData)
                            .catch((err: unknown) => alert(getApiErrorMessage(err, 'Could not delete discount code.')))
                        }
                        aria-label={`Delete ${d.code}`}
                        className="text-ink-muted hover:text-negative transition-colors"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            <div className="bg-surface p-6 rounded-[12px] border border-stone-border">
              <h2 className="text-base font-medium text-ink mb-4 flex items-center gap-2">
                <CheckCircle className="w-4 h-4 text-ink-muted" /> Review moderation
              </h2>
              <div className="space-y-3 max-h-[460px] overflow-y-auto pr-1 custom-scrollbar">
                {reviews.map(r => (
                  <div key={r.id} className={`p-4 border rounded-[10px] ${r.is_approved ? 'border-stone-border bg-surface' : 'bg-warning-tint border-warning/25'}`}>
                    <div className="flex justify-between items-center mb-1.5 gap-2">
                      <span className="font-medium text-ink text-xs">
                        {r.user_name} <span className="text-ink-muted font-normal">on {r.product_name}</span>
                      </span>
                      <span className="font-mono tabular-nums font-medium text-ink text-xs shrink-0">{r.rating}/5</span>
                    </div>
                    <p className="text-xs text-ink-secondary mb-3 leading-relaxed">{r.comment}</p>
                    <div className="flex gap-2">
                      {!r.is_approved && r.id !== undefined && (
                        <button
                          onClick={() => handleModerateReview(r.id as number, true)}
                          className="text-xs bg-[#15803d] hover:bg-[#166534] text-white px-3 h-7 rounded-[6px] font-medium transition-colors"
                        >
                          Approve
                        </button>
                      )}
                      {r.id !== undefined && (
                        <button
                          onClick={() =>
                            api
                              .delete(`/reviews/${r.id}/`)
                              .then(loadAdminData)
                              .catch((err: unknown) => alert(getApiErrorMessage(err, 'Could not delete review.')))
                          }
                          className="text-xs border border-stone-border text-negative hover:bg-negative-tint px-3 h-7 rounded-[6px] font-medium transition-colors"
                        >
                          Delete
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: SUPPORT KB */}
        {activeTab === 'support-kb' && (
          <div className="space-y-5">
            <div className="bg-surface p-5 rounded-[12px] border border-stone-border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-[8px] bg-stone-ground border border-stone-border flex items-center justify-center text-ink-secondary shrink-0">
                  <BookOpen className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-medium text-ink">Zero-token customer support engine</h2>
                  <p className="text-xs text-ink-secondary mt-0.5 max-w-xl">
                    Queries matching trigger phrases below are answered directly from PostgreSQL without calling an external AI provider.
                  </p>
                </div>
              </div>
              <div className="bg-stone-ground border border-stone-border px-4 py-2.5 rounded-[8px] text-right shrink-0">
                <div className="text-xl font-mono tabular-nums font-medium text-ink leading-none">{totalZeroTokenHits}</div>
                <div className="text-xs text-ink-muted mt-1">Direct replies served</div>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {supportGuides.map(guide => (
                <div
                  key={guide.id}
                  className={`bg-surface rounded-[12px] border border-stone-border p-5 flex flex-col justify-between transition-opacity ${
                    guide.is_active ? 'opacity-100' : 'opacity-60'
                  }`}
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <span className="text-[11px] font-mono text-ink-muted">#{guide.topic_slug}</span>
                        <h3 className="font-medium text-base text-ink mt-0.5">{guide.title}</h3>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <span className="px-2 py-0.5 rounded-[4px] bg-stone-ground border border-stone-border text-ink-secondary font-mono tabular-nums text-[11px]">
                          {guide.hit_count} hits
                        </span>
                        <button
                          type="button"
                          onClick={() => handleToggleGuideActive(guide)}
                          className={`px-2 py-0.5 rounded-[4px] text-[11px] font-medium border transition-colors ${
                            guide.is_active
                              ? 'bg-positive-tint text-positive border-positive/20'
                              : 'bg-stone-ground text-ink-muted border-stone-border'
                          }`}
                        >
                          {guide.is_active ? 'Active' : 'Paused'}
                        </button>
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs text-ink-muted mb-1.5">Trigger phrases</span>
                      <div className="flex flex-wrap gap-1.5">
                        {guide.keywords.split(',').slice(0, 8).map((kw, i) => (
                          <span key={i} className="px-2 py-0.5 bg-stone-ground border border-stone-border text-ink-secondary rounded-[4px] text-[11px]">
                            {kw.trim()}
                          </span>
                        ))}
                      </div>
                    </div>

                    <div className="bg-stone-ground border border-stone-border rounded-[8px] p-3 text-xs text-ink-secondary whitespace-pre-wrap max-h-40 overflow-y-auto leading-relaxed custom-scrollbar">
                      {guide.response_markdown}
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-4 mt-4 border-t border-stone-border">
                    <button
                      type="button"
                      onClick={() => handleOpenEditGuideModal(guide)}
                      className="px-3 h-8 rounded-[6px] border border-stone-border hover:border-cobalt text-ink hover:text-cobalt text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Edit2 className="w-3.5 h-3.5" /> Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteSupportGuide(guide.id)}
                      className="px-3 h-8 rounded-[6px] border border-stone-border hover:border-negative text-ink-secondary hover:text-negative text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Support FAQ Guide Modal */}
      {showGuideModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleSaveSupportGuide} className="bg-surface rounded-[16px] p-6 w-full max-w-2xl border border-stone-border shadow-[0_16px_48px_rgba(0,0,0,0.28)] space-y-5">
            <div className="flex justify-between items-start border-b border-stone-border pb-4">
              <div>
                <h3 className="text-lg font-medium text-ink">
                  {editingGuideId !== null ? 'Edit support guide' : 'New support guide'}
                </h3>
                <p className="text-xs text-ink-secondary mt-0.5">Stored in PostgreSQL and matched at 0 AI tokens</p>
              </div>
              <button type="button" onClick={() => setShowGuideModal(false)} className="text-ink-muted hover:text-ink p-1.5 rounded-[6px]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <label className={labelClass}>Guide title</label>
              <input
                type="text"
                required
                placeholder="How to create an account & sign in"
                value={guideForm.title}
                onChange={e => setGuideForm({ ...guideForm, title: e.target.value })}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Trigger keywords (comma-separated)</label>
              <input
                type="text"
                required
                placeholder="create account, sign up, register, login"
                value={guideForm.keywords}
                onChange={e => setGuideForm({ ...guideForm, keywords: e.target.value })}
                className={inputClass}
              />
            </div>

            <div>
              <label className={labelClass}>Markdown response</label>
              <textarea
                rows={8}
                required
                placeholder="1. Click Sign in at the top right..."
                value={guideForm.response_markdown}
                onChange={e => setGuideForm({ ...guideForm, response_markdown: e.target.value })}
                className={`${inputClass} font-mono leading-relaxed`}
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={guideForm.is_active}
                  onChange={e => setGuideForm({ ...guideForm, is_active: e.target.checked })}
                  className="w-4 h-4 accent-cobalt rounded cursor-pointer"
                />
                <span className="text-xs font-medium text-ink">Active in Aura AI</span>
              </label>

              <div className="flex gap-2">
                <button type="button" onClick={() => setShowGuideModal(false)} className="px-4 h-9 border border-stone-border rounded-[8px] text-xs font-medium text-ink-secondary hover:text-ink">
                  Cancel
                </button>
                <button type="submit" className="px-5 h-9 bg-primary hover:bg-primary-hover text-primary-foreground rounded-[8px] text-xs font-medium transition-colors">
                  {editingGuideId !== null ? 'Save changes' : 'Publish guide'}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* CSV Upload Modal */}
      {showCsvModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form onSubmit={handleCsvUploadSubmit} className="bg-surface rounded-[16px] p-6 w-full max-w-md border border-stone-border shadow-[0_16px_48px_rgba(0,0,0,0.28)] space-y-5">
            <div className="flex justify-between items-center border-b border-stone-border pb-3">
              <h3 className="text-lg font-medium text-ink">Bulk CSV import</h3>
              <button type="button" onClick={() => setShowCsvModal(false)} className="text-ink-muted hover:text-ink p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="file"
              accept=".csv"
              required
              onChange={e => setCsvFile(e.target.files?.[0] || null)}
              className="w-full text-xs text-ink-secondary file:mr-3 file:py-2 file:px-3.5 file:rounded-[6px] file:border file:border-stone-border file:text-xs file:font-medium file:bg-stone-ground file:text-ink cursor-pointer"
            />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setShowCsvModal(false)} className="px-4 h-9 border border-stone-border rounded-[8px] text-xs font-medium text-ink-secondary">
                Cancel
              </button>
              <button type="submit" className="px-5 h-9 bg-primary hover:bg-primary-hover text-primary-foreground rounded-[8px] text-xs font-medium transition-colors">
                Import CSV
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Create Staff Admin Modal */}
      {showAddAdminModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await createAdminUser(newAdmin);
                setNewAdmin({ name: '', phone: '', email: '', password: '' });
                setShowAddAdminModal(false);
                loadAdminData();
              } catch (err: unknown) {
                alert(getApiErrorMessage(err, 'Error creating staff admin.'));
              }
            }}
            className="bg-surface rounded-[16px] p-6 w-full max-w-md border border-stone-border shadow-[0_16px_48px_rgba(0,0,0,0.28)] space-y-4"
          >
            <div className="flex justify-between items-center border-b border-stone-border pb-3">
              <h3 className="text-lg font-medium text-ink">Add staff admin</h3>
              <button type="button" aria-label="Close modal" onClick={() => { setShowAddAdminModal(false); setNewAdmin({ name: '', phone: '', email: '', password: '' }); }} className="text-ink-muted hover:text-ink p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input type="text" required placeholder="Full name" value={newAdmin.name} className={inputClass} onChange={e => setNewAdmin({ ...newAdmin, name: e.target.value })} />
            <input type="tel" required placeholder="Phone number" value={newAdmin.phone} className={inputClass} onChange={e => setNewAdmin({ ...newAdmin, phone: e.target.value })} />
            <input type="email" required placeholder="Email address" value={newAdmin.email} className={inputClass} onChange={e => setNewAdmin({ ...newAdmin, email: e.target.value })} />
            <input type="password" required placeholder="Password" value={newAdmin.password} className={inputClass} onChange={e => setNewAdmin({ ...newAdmin, password: e.target.value })} />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => { setShowAddAdminModal(false); setNewAdmin({ name: '', phone: '', email: '', password: '' }); }} className="px-4 h-9 border border-stone-border rounded-[8px] text-xs font-medium text-ink-secondary">
                Cancel
              </button>
              <button type="submit" className="px-5 h-9 bg-primary hover:bg-primary-hover text-primary-foreground rounded-[8px] text-xs font-medium transition-colors">
                Create admin
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add / Edit Product Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
          <form onSubmit={handleProductSubmit} className="bg-surface rounded-[16px] w-full max-w-4xl my-8 border border-stone-border shadow-[0_16px_48px_rgba(0,0,0,0.28)] flex flex-col max-h-[90vh] overflow-hidden">
            <div className="bg-surface border-b border-stone-border px-6 py-4 flex justify-between items-center shrink-0">
              <h3 className="text-lg font-medium text-ink">{editingProductId !== null ? 'Edit product' : 'Add product'}</h3>
              <button type="button" onClick={() => setShowAddModal(false)} className="text-ink-muted hover:text-ink p-1.5 rounded-[6px]">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex border-b border-stone-border overflow-x-auto px-4 bg-stone-ground shrink-0 no-scrollbar">
              {([
                { id: 'vital' as const, icon: Info, label: 'General' },
                { id: 'offer' as const, icon: Tag, label: 'Pricing & stock' },
                { id: 'variants' as const, icon: Layers, label: 'Variations' },
                { id: 'images' as const, icon: ImagePlus, label: 'Media' },
                { id: 'description' as const, icon: ListTree, label: 'Specs & copy' }
              ]).map(tab => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setProductFormTab(tab.id)}
                  className={`flex items-center gap-2 px-4 py-3 text-xs font-medium border-b-2 transition-colors whitespace-nowrap ${
                    productFormTab === tab.id ? 'border-cobalt text-ink bg-surface' : 'border-transparent text-ink-muted hover:text-ink'
                  }`}
                >
                  <tab.icon className="w-3.5 h-3.5" /> {tab.label}
                </button>
              ))}
            </div>

            <div className="p-6 overflow-y-auto flex-1 bg-surface space-y-6 custom-scrollbar">
              {productFormTab === 'vital' && (
                <div className="space-y-4">
                  <div>
                    <label className={labelClass}>Product title</label>
                    <input type="text" required className={inputClass} value={newProd.name} onChange={e => setNewProd({ ...newProd, name: e.target.value })} />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <div className="flex justify-between items-center mb-1.5">
                        <label className="text-xs font-medium text-ink-secondary">Category</label>
                        <button type="button" onClick={() => setShowCatInput(!showCatInput)} className="text-xs text-cobalt font-medium hover:underline">
                          + New category
                        </button>
                      </div>
                      {showCatInput ? (
                        <div className="flex gap-2">
                          <input type="text" placeholder="Category name" className={`${inputClass} flex-1`} value={newCatName} onChange={e => setNewCatName(e.target.value)} />
                          <button type="button" onClick={handleInlineCreateCategory} className="bg-primary text-primary-foreground px-4 rounded-[8px] text-xs font-medium">
                            Save
                          </button>
                        </div>
                      ) : (
                        <select required className={inputClass} value={newProd.category} onChange={e => setNewProd({ ...newProd, category: e.target.value })}>
                          <option value="">Select category</option>
                          {categories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                        </select>
                      )}
                    </div>
                    <div>
                      <div className="flex justify-between items-center mb-1.5">
                        <label className="text-xs font-medium text-ink-secondary">Brand</label>
                        <button type="button" onClick={() => setShowBrandInput(!showBrandInput)} className="text-xs text-cobalt font-medium hover:underline">
                          {showBrandInput && existingBrands.length > 0 ? 'Select existing' : '+ New brand'}
                        </button>
                      </div>
                      {showBrandInput || existingBrands.length === 0 ? (
                        <input type="text" placeholder="Apple, Sony, Asus" required className={inputClass} value={newProd.brand} onChange={e => setNewProd({ ...newProd, brand: e.target.value })} />
                      ) : (
                        <select required className={inputClass} value={newProd.brand} onChange={e => setNewProd({ ...newProd, brand: e.target.value })}>
                          <option value="">Select brand</option>
                          {existingBrands.map((b, i) => <option key={i} value={b}>{b}</option>)}
                        </select>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
                    <div>
                      <label className={labelClass}>Product code / SKU</label>
                      <input type="text" className={`${inputClass} font-mono`} value={newProd.product_code} onChange={e => setNewProd({ ...newProd, product_code: e.target.value })} />
                    </div>
                    <div>
                      <button
                        type="button"
                        onClick={() => setNewProd({ ...newProd, is_featured: !newProd.is_featured })}
                        className={`inline-flex items-center gap-2 px-3.5 h-9 rounded-[8px] text-xs font-medium border transition-colors ${
                          newProd.is_featured
                            ? 'bg-cobalt-tint border-cobalt/30 text-cobalt'
                            : 'bg-stone-ground border-stone-border text-ink-secondary hover:text-ink'
                        }`}
                      >
                        <Star className={`w-4 h-4 ${newProd.is_featured ? 'fill-current' : ''}`} />
                        {newProd.is_featured ? 'Featured on homepage' : 'Feature on homepage'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {productFormTab === 'offer' && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className={labelClass}>Selling price (৳)</label>
                    <input type="number" step="0.01" required className={`${inputClass} font-mono tabular-nums`} value={newProd.cash_discount_price} onChange={e => setNewProd({ ...newProd, cash_discount_price: e.target.value })} />
                  </div>
                  <div>
                    <label className={labelClass}>Regular price (৳)</label>
                    <input type="number" step="0.01" className={`${inputClass} font-mono tabular-nums`} value={newProd.regular_price} onChange={e => setNewProd({ ...newProd, regular_price: e.target.value })} />
                  </div>
                  <div>
                    <label className={labelClass}>Stock quantity</label>
                    <input type="number" required className={`${inputClass} font-mono tabular-nums`} value={newProd.stock} onChange={e => setNewProd({ ...newProd, stock: Number(e.target.value) })} />
                  </div>
                </div>
              )}

              {productFormTab === 'variants' && (
                <div className="space-y-4">
                  <div className="flex justify-between items-center">
                    <span className="text-xs font-medium text-ink-secondary">Options such as color, RAM, or storage</span>
                    <button type="button" onClick={addVariant} className="bg-primary hover:bg-primary-hover text-primary-foreground px-3.5 h-8 rounded-[6px] text-xs font-medium">
                      + Add variation
                    </button>
                  </div>
                  {newProd.variants.map((variant, idx) => (
                    <div key={idx} className="flex gap-2 items-center">
                      <input type="text" placeholder="Name (Color)" className={`${inputClass} w-1/3`} value={variant.name} onChange={e => setNewProd(prev => ({ ...prev, variants: prev.variants.map((v, i) => (i === idx ? { ...v, name: e.target.value } : v)) }))} />
                      <input type="text" placeholder="Comma-separated (Black, Silver)" className={`${inputClass} flex-1`} value={variant.options} onChange={e => setNewProd(prev => ({ ...prev, variants: prev.variants.map((v, i) => (i === idx ? { ...v, options: e.target.value } : v)) }))} />
                      <button type="button" onClick={() => removeVariant(idx)} className="text-ink-muted hover:text-negative p-2">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {productFormTab === 'images' && (
                <div className="space-y-4">
                  <div>
                    <label className={labelClass}>Primary image URL</label>
                    <input type="url" required placeholder="https://..." className={inputClass} value={newProd.image_url} onChange={e => setNewProd({ ...newProd, image_url: e.target.value })} />
                  </div>
                  <div>
                    <div className="flex justify-between items-center mb-2">
                      <label className="text-xs font-medium text-ink-secondary">Gallery URLs</label>
                      <button type="button" onClick={addGalleryImage} className="text-xs font-medium text-cobalt hover:underline">+ Add URL</button>
                    </div>
                    <div className="space-y-2">
                      {newProd.image_gallery.map((url, idx) => (
                        <div key={idx} className="flex gap-2">
                          <input type="url" placeholder="https://..." className={`${inputClass} flex-1`} value={url} onChange={e => { const updated = [...newProd.image_gallery]; updated[idx] = e.target.value; setNewProd({ ...newProd, image_gallery: updated }); }} />
                          <button type="button" onClick={() => removeGalleryImage(idx)} className="text-ink-muted hover:text-negative p-2">
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {productFormTab === 'description' && (
                <div className="space-y-5">
                  <div>
                    <label className={labelClass}><Box className="w-3.5 h-3.5 inline mr-1" /> Box contents (one per line)</label>
                    <textarea rows={2} placeholder="Charger&#10;USB-C cable" className={`${inputClass} font-mono`} value={newProd.whats_in_box} onChange={e => setNewProd({ ...newProd, whats_in_box: e.target.value })} />
                  </div>
                  <div>
                    <label className={labelClass}>Key features (one per line)</label>
                    <textarea rows={3} placeholder="Display: 120Hz AMOLED" className={`${inputClass} font-mono`} value={newProd.key_features_text} onChange={e => setNewProd({ ...newProd, key_features_text: e.target.value })} />
                  </div>
                  <div>
                    <label className={labelClass}>Description</label>
                    <textarea rows={4} required className={inputClass} value={newProd.description} onChange={e => setNewProd({ ...newProd, description: e.target.value })} />
                  </div>

                  <div className="space-y-3 pt-4 border-t border-stone-border">
                    <div className="flex justify-between items-center">
                      <label className="text-xs font-medium text-ink">Specifications builder</label>
                      <button type="button" onClick={addSpecGroup} className="text-xs font-medium text-ink bg-stone-ground border border-stone-border px-3 h-8 rounded-[6px] hover:bg-stone-raised transition-colors">
                        + Add spec group
                      </button>
                    </div>
                    {newProd.specifications.map((group, gIdx) => (
                      <div key={gIdx} className="p-4 bg-stone-ground border border-stone-border rounded-[10px] space-y-3">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            className="flex-1 bg-surface border border-stone-border px-3 py-2 rounded-[6px] text-xs font-medium text-ink"
                            value={group.groupName}
                            onChange={e => {
                              const value = e.target.value;
                              setNewProd(prev => ({
                                ...prev,
                                specifications: prev.specifications.map((g, i) =>
                                  i === gIdx ? { ...g, groupName: value } : g
                                ),
                              }));
                            }}
                            placeholder="Group name (Display)"
                          />
                          <button type="button" onClick={() => removeSpecGroup(gIdx)} className="text-ink-muted hover:text-negative p-2 rounded-[6px]">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                        <div className="space-y-2">
                          {group.features.map((feat, fIdx) => (
                            <div key={fIdx} className="flex flex-col sm:flex-row items-start sm:items-center gap-2">
                              <input
                                type="text"
                                placeholder="Key"
                                className="w-full sm:w-1/3 border border-stone-border px-3 py-2 rounded-[6px] text-xs bg-surface text-ink"
                                value={feat.key}
                                onChange={e => {
                                  const value = e.target.value;
                                  setNewProd(prev => ({
                                    ...prev,
                                    specifications: prev.specifications.map((g, i) =>
                                      i === gIdx
                                        ? { ...g, features: g.features.map((f, fi) => (fi === fIdx ? { ...f, key: value } : f)) }
                                        : g
                                    ),
                                  }));
                                }}
                              />
                              <textarea
                                rows={1}
                                placeholder="Value"
                                className="w-full flex-1 border border-stone-border px-3 py-2 rounded-[6px] text-xs bg-surface text-ink resize-y"
                                value={feat.value}
                                onChange={e => {
                                  const value = e.target.value;
                                  setNewProd(prev => ({
                                    ...prev,
                                    specifications: prev.specifications.map((g, i) =>
                                      i === gIdx
                                        ? { ...g, features: g.features.map((f, fi) => (fi === fIdx ? { ...f, value } : f)) }
                                        : g
                                    ),
                                  }));
                                }}
                              />
                              <button type="button" onClick={() => removeSpecFeature(gIdx, fIdx)} className="text-ink-muted hover:text-negative p-1.5">
                                <X className="w-4 h-4" />
                              </button>
                            </div>
                          ))}
                          <button type="button" onClick={() => addSpecFeature(gIdx)} className="text-xs font-medium text-cobalt hover:underline pt-1 inline-flex items-center gap-1">
                            <Plus className="w-3.5 h-3.5" /> Add row
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="bg-surface border-t border-stone-border px-6 py-4 flex justify-end gap-2 shrink-0">
              <button type="button" onClick={() => setShowAddModal(false)} className="px-4 h-9 border border-stone-border rounded-[8px] text-xs font-medium text-ink-secondary">
                Cancel
              </button>
              <button type="submit" className="px-5 h-9 bg-primary hover:bg-primary-hover text-primary-foreground rounded-[8px] text-xs font-medium transition-colors">
                {editingProductId !== null ? 'Save changes' : 'Publish product'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
