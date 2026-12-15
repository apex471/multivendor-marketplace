'use client';

import Link from 'next/link';
import Image from 'next/image';
import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { buildLogisticsReferralUrl } from '@/lib/utils/referral';
import { useAuth } from '@/contexts/AuthContext';
import { getAuthToken } from '@/lib/api/auth';
import { useLocalization } from '@/contexts/LocalizationContext';

type TabType = 'overview' | 'products' | 'orders' | 'tickets' | 'logistics' | 'archives' | 'analytics' | 'payouts' | 'settings';

export default function VendorDashboard() {
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<TabType>('overview');
  const { user, isLoading, isAuthenticated, updateUser } = useAuth();
  const { formatPrice } = useLocalization();
  const [referralLink, setReferralLink] = useState('');
  const [referralCopied, setReferralCopied] = useState(false);
  const [avatar, setAvatar] = useState('');
  const [banner, setBanner] = useState('');
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isUploadingBanner, setIsUploadingBanner] = useState(false);

  // ── Archives State ────────────────────────────────────────────────────────
  type ArchiveItem = {
    id: string;
    itemType: 'story' | 'post' | 'product';
    title: string;
    thumbnail: string | null;
    status: string;
    mediaUrls?: string[];
    mediaTypes?: string[];
    viewsCount?: number;
    likesCount?: number;
    commentsCount?: number;
    price?: number;
    category?: string;
    stock?: number;
    createdAt: string | null;
    updatedAt: string | null;
  };
  const [archives, setArchives] = useState<{
    stories: ArchiveItem[];
    posts: ArchiveItem[];
    products: ArchiveItem[];
    counts: { stories: number; posts: number; products: number; total: number };
  }>({
    stories: [],
    posts: [],
    products: [],
    counts: { stories: 0, posts: 0, products: 0, total: 0 },
  });
  const [archiveFilter, setArchiveFilter] = useState<'all' | 'stories' | 'posts' | 'products'>('all');
  const [loadingArchives, setLoadingArchives] = useState(false);
  const [archiveActionLoading, setArchiveActionLoading] = useState<string | null>(null);
  const [archiveMsg, setArchiveMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => { if (user) { setAvatar(user.avatar || ''); setBanner(user.banner || ''); } }, [user]);

  type VendorOrder = { id: string; customer: string; date: string; items: number; total: number; status: string };
  type TicketRow = { id: string; ticketNumber: string; orderId: string; subject: string; status: string; createdAt: string };
  const [tickets, setTickets] = useState<TicketRow[]>([]);
  const [ticketModal, setTicketModal] = useState<{ isOpen: boolean; orderId: string; subject: string; message: string; loading: boolean }>({ isOpen: false, orderId: '', subject: '', message: '', loading: false });
  const [stats, setStats] = useState({ totalProducts: 0, totalOrders: 0, revenue: 0, monthlyRevenue: 0, avgRating: 0 });
  const [recentOrders, setRecentOrders] = useState<VendorOrder[]>([]);

  // ── Order Detail Modal ────────────────────────────────────────────────────
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [orderDetail, setOrderDetail] = useState<any>(null);
  const [orderDetailLoading, setOrderDetailLoading] = useState(false);
  const [orderDetailError, setOrderDetailError] = useState('');
  const [processingOrder, setProcessingOrder] = useState(false);
  const [processTrackingNum, setProcessTrackingNum] = useState('');
  const [orderActionMsg, setOrderActionMsg] = useState<{type:'success'|'error'; text:string}|null>(null);

  // ── Payout / Wallet ───────────────────────────────────────────────────────
  const [walletBalance, setWalletBalance] = useState(0);
  const [pendingBalance, setPendingBalance] = useState(0);
  const [totalEarned, setTotalEarned] = useState(0);
  const [totalWithdrawn, setTotalWithdrawn] = useState(0);
  const [payoutHistory, setPayoutHistory] = useState<any[]>([]);
  const [showPayoutModal, setShowPayoutModal] = useState(false);
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutBankName, setPayoutBankName] = useState('');
  const [payoutAccHolder, setPayoutAccHolder] = useState('');
  const [payoutAccNumber, setPayoutAccNumber] = useState('');
  const [payoutRouting, setPayoutRouting] = useState('');
  const [payoutError, setPayoutError] = useState('');
  const [payoutSuccess, setPayoutSuccess] = useState('');
  const [isSubmittingPayout, setIsSubmittingPayout] = useState(false);

  // Saved payout account
  const [savedPayoutAccount, setSavedPayoutAccount] = useState<{
    hasAccount: boolean; bankName: string|null; accountNumber: string|null; accountName: string|null; bankCode: string|null;
  } | null>(null);
  const [showAccountSetup, setShowAccountSetup] = useState(false);
  const [acctSetupBank, setAcctSetupBank] = useState('');
  const [acctSetupNumber, setAcctSetupNumber] = useState('');
  const [acctSetupName, setAcctSetupName] = useState('');
  const [acctSetupCode, setAcctSetupCode] = useState('');
  const [isSavingAccount, setIsSavingAccount] = useState(false);
  const [acctSetupMsg, setAcctSetupMsg] = useState<{type:'success'|'error';text:string}|null>(null);

  const handleSavePayoutAccount = async () => {
    if (!acctSetupBank.trim() || !acctSetupNumber.trim() || !acctSetupName.trim()) {
      setAcctSetupMsg({ type: 'error', text: 'Bank name, account number and account name are required' }); return;
    }
    setIsSavingAccount(true); setAcctSetupMsg(null);
    try {
      const token = getAuthToken();
      const res = await fetch('/api/user/payout-account', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ bankName: acctSetupBank, accountNumber: acctSetupNumber, accountName: acctSetupName, bankCode: acctSetupCode }),
      });
      const json = await res.json();
      if (!res.ok) { setAcctSetupMsg({ type: 'error', text: json.message || 'Failed to save' }); return; }
      setAcctSetupMsg({ type: 'success', text: '✓ Payout account saved! Future withdrawals will use this account automatically.' });
      setSavedPayoutAccount({ hasAccount: true, bankName: acctSetupBank, accountNumber: acctSetupNumber, accountName: acctSetupName, bankCode: acctSetupCode });
      // Pre-populate withdrawal form too
      setPayoutBankName(acctSetupBank); setPayoutAccHolder(acctSetupName); setPayoutAccNumber(acctSetupNumber);
      setTimeout(() => { setShowAccountSetup(false); setAcctSetupMsg(null); }, 2500);
    } catch { setAcctSetupMsg({ type: 'error', text: 'Network error. Please try again.' }); }
    finally { setIsSavingAccount(false); }
  };

  const loadPayoutData = useCallback(async () => {
    try {
      const token = getAuthToken();
      if (!token) return;
      const res = await fetch('/api/withdraw', { headers: { Authorization: `Bearer ${token}` } });
      if (!res.ok) throw new Error();
      const json = await res.json();
      if (json.success) {
        setWalletBalance(json.data.balance ?? 0);
        setPendingBalance(json.data.pendingBalance ?? 0);
        setTotalEarned(json.data.totalEarned ?? 0);
        setTotalWithdrawn(json.data.totalWithdrawn ?? 0);
        setPayoutHistory(json.data.history ?? []);
        // Pre-populate form + set saved account state
        if (json.data.savedPayoutAccount) {
          const spa = json.data.savedPayoutAccount;
          setSavedPayoutAccount(spa);
          if (spa.hasAccount) {
            setPayoutBankName(spa.bankName ?? '');
            setPayoutAccHolder(spa.accountName ?? '');
            setPayoutAccNumber(spa.accountNumber ?? '');
            // Pre-fill setup form too
            setAcctSetupBank(spa.bankName ?? '');
            setAcctSetupName(spa.accountName ?? '');
            setAcctSetupNumber(spa.accountNumber ?? '');
            setAcctSetupCode(spa.bankCode ?? '');
          }
        }
      }
    } catch { /* silent */ }
  }, []);

  // Reload payout data whenever user switches to the payouts tab
  useEffect(() => {
    if (activeTab === 'payouts') loadPayoutData();
  }, [activeTab, loadPayoutData]);

  // ── Archives Handlers ───────────────────────────────────────────────────
  const loadArchives = useCallback(async () => {
    const token = getAuthToken();
    if (!token) return;
    setLoadingArchives(true);
    setArchiveMsg(null);
    try {
      const res = await fetch('/api/vendor/archives', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (json.success && json.data) {
        setArchives({
          stories: json.data.stories || [],
          posts: json.data.posts || [],
          products: json.data.products || [],
          counts: json.data.counts || { stories: 0, posts: 0, products: 0, total: 0 },
        });
      }
    } catch {
      setArchiveMsg({ type: 'error', text: 'Failed to load archives' });
    } finally {
      setLoadingArchives(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === 'archives') {
      loadArchives();
    }
  }, [activeTab, loadArchives]);

  const handleArchiveAction = async (itemType: 'story' | 'post' | 'product', itemId: string, action: 'restore' | 'delete') => {
    if (action === 'delete' && !confirm('Are you sure you want to permanently delete this archived item? This cannot be undone.')) {
      return;
    }
    const token = getAuthToken();
    if (!token) return;
    setArchiveActionLoading(itemId);
    setArchiveMsg(null);
    try {
      const res = await fetch('/api/vendor/archives', {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ itemType, itemId, action }),
      });
      const json = await res.json();
      if (json.success) {
        setArchiveMsg({
          type: 'success',
          text: action === 'restore' ? 'Item restored to active status!' : 'Item deleted permanently.',
        });
        await loadArchives();
      } else {
        setArchiveMsg({ type: 'error', text: json.message || 'Action failed' });
      }
    } catch {
      setArchiveMsg({ type: 'error', text: 'Network error — please try again.' });
    } finally {
      setArchiveActionLoading(null);
    }
  };

  // ── Fetch a single order's full details ──────────────────────────────────
  const openOrderDetail = useCallback(async (orderId: string) => {
    setSelectedOrderId(orderId);
    setOrderDetail(null);
    setOrderDetailError('');
    setOrderActionMsg(null);
    setProcessTrackingNum('');
    setShowOrderModal(true);
    setOrderDetailLoading(true);
    try {
      const token = getAuthToken();
      const res = await fetch(`/api/vendor/orders/${orderId}`, { headers: { Authorization: `Bearer ${token}` } });
      const json = await res.json();
      if (res.ok && json.success) {
        setOrderDetail(json.data.order);
      } else {
        setOrderDetailError(json.message || 'Failed to load order details');
      }
    } catch {
      setOrderDetailError('Network error — could not load order details');
    } finally {
      setOrderDetailLoading(false);
    }
  }, []);

  // ── Update order status via PATCH ────────────────────────────────────────
  const handleUpdateOrderStatus = useCallback(async (orderId: string, newStatus: string, trackingNumber?: string) => {
    setProcessingOrder(true);
    setOrderActionMsg(null);
    try {
      const token = getAuthToken();
      const res = await fetch(`/api/vendor/orders/${orderId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ status: newStatus, trackingNumber }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setOrderActionMsg({ type: 'success', text: `Order marked as "${newStatus}" successfully!` });
        // Refresh order detail
        const detailRes = await fetch(`/api/vendor/orders/${orderId}`, { headers: { Authorization: `Bearer ${token}` } });
        const detailJson = await detailRes.json();
        if (detailJson.success) setOrderDetail(detailJson.data.order);
        // Also refresh the orders list
        setRecentOrders(prev => prev.map(o => o.id === orderId ? { ...o, status: newStatus.charAt(0).toUpperCase() + newStatus.slice(1) } : o));
      } else {
        setOrderActionMsg({ type: 'error', text: json.message || 'Failed to update order status' });
      }
    } catch {
      setOrderActionMsg({ type: 'error', text: 'Network error — could not update order' });
    } finally {
      setProcessingOrder(false);
    }
  }, []);

  const handlePayoutSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setPayoutError(''); setPayoutSuccess('');
    const amount = parseFloat(payoutAmount);
    if (!amount || amount <= 0) { setPayoutError('Enter a valid withdrawal amount'); return; }
    if (!payoutBankName.trim() || !payoutAccHolder.trim() || !payoutAccNumber.trim()) {
      setPayoutError('Bank name, account holder, and account number are required'); return;
    }
    try {
      setIsSubmittingPayout(true);
      const token = getAuthToken();
      const res = await fetch('/api/withdraw', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ amount, bankName: payoutBankName, accountHolderName: payoutAccHolder, accountNumber: payoutAccNumber, routingNumber: payoutRouting }),
      });
      const json = await res.json();
      if (!res.ok) { setPayoutError(json.message || 'Request failed'); return; }
      setPayoutSuccess('✓ Withdrawal request submitted! Admin will review and process within 2-3 business days.');
      setPayoutAmount(''); setPayoutBankName(''); setPayoutAccHolder(''); setPayoutAccNumber(''); setPayoutRouting('');
      loadPayoutData();
      setTimeout(() => { setShowPayoutModal(false); setPayoutSuccess(''); }, 3000);
    } catch (err: any) { setPayoutError(err.message || 'Failed to submit withdrawal request'); }
    finally { setIsSubmittingPayout(false); }
  };

  useEffect(() => {
    if (isLoading) return;
    if (!isAuthenticated || !user) { router.replace('/auth/vendor/login'); return; }
    if (user.isEmailVerified === false) { router.replace(`/auth/verify-email/pending?email=${encodeURIComponent(user.email)}&role=vendor`); return; }
    if (user.role !== 'vendor') {
      const paths: Record<string, string> = { brand: '/dashboard/brand', customer: '/dashboard/customer', logistics: '/dashboard/logistics', admin: '/admin/dashboard' };
      router.replace(paths[user.role] || '/');
    }
  }, [isLoading, isAuthenticated, user, router]);

  useEffect(() => {
    if (isLoading || !isAuthenticated || !user || user.role !== 'vendor') return;
    const token = getAuthToken();
    if (!token) return;
    Promise.all([
      fetch('/api/vendor/orders', { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json()),
      fetch('/api/vendor/products?limit=1', { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json()),
      fetch('/api/tickets', { headers: { Authorization: `Bearer ${token}` } }).then(r => r.json()),
    ]).then(([ordersJson, productsJson, ticketsJson]) => {
      if (ticketsJson?.success) {
        setTickets(ticketsJson.data.tickets ?? []);
      }
      if (ordersJson?.data?.orders) {
        const rows: VendorOrder[] = (ordersJson.data.orders ?? []).map((o: { id: string; customer: string | { name?: string }; date?: string; createdAt?: string; items: number | unknown[]; total: number; status: string }) => ({
          id: o.id ?? '',
          customer: typeof o.customer === 'object' ? ((o.customer as { name?: string })?.name ?? '') : (o.customer ?? ''),
          date: (() => { try { return new Date(o.createdAt ?? o.date ?? Date.now()).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }); } catch { return '—'; } })(),
          items: Array.isArray(o.items) ? o.items.length : (typeof o.items === 'number' ? o.items : 0),
          total: typeof o.total === 'number' ? o.total : 0,
          status: o.status ? (o.status.charAt(0).toUpperCase() + o.status.slice(1)) : 'Unknown',
        }));
        setRecentOrders(rows);
        setStats(prev => ({
          ...prev,
          totalOrders: ordersJson.data.stats?.totalOrders ?? ordersJson.data.totalOrders ?? rows.length,
          revenue: ordersJson.data.stats?.revenue ?? 0,
          monthlyRevenue: ordersJson.data.stats?.monthlyRevenue ?? 0,
        }));
      }
      if (productsJson?.data) setStats(prev => ({ ...prev, totalProducts: productsJson.data.total ?? productsJson.data.products?.length ?? 0 }));
    }).catch(() => {});
    loadPayoutData();
  }, [isLoading, isAuthenticated, user, loadPayoutData]);

  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = getAuthToken();
    if (!token) return;
    setTicketModal(prev => ({ ...prev, loading: true }));
    try {
      const res = await fetch('/api/tickets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ orderId: ticketModal.orderId, subject: ticketModal.subject, message: ticketModal.message })
      });
      const json = await res.json();
      if (json.success) {
        setTickets([json.data.ticket, ...tickets]);
        setTicketModal({ isOpen: false, orderId: '', subject: '', message: '', loading: false });
        alert('Ticket opened successfully');
        setActiveTab('tickets');
        setShowOrderModal(false);
      } else {
        alert(json.message || 'Failed to open ticket');
        setTicketModal(prev => ({ ...prev, loading: false }));
      }
    } catch {
      alert('Network error');
      setTicketModal(prev => ({ ...prev, loading: false }));
    }
  };

  type VendorProduct = { id: string; name: string; price: number; stock: number; sales: number; image: string; status: string };
  const [products, setProducts] = useState<VendorProduct[]>([]);
  const [productsLoading, setProductsLoading] = useState(false);

  useEffect(() => {
    if (activeTab !== 'products' || isLoading || !isAuthenticated || !user || user.role !== 'vendor') return;
    const token = getAuthToken();
    if (!token) return;
    setProductsLoading(true);
    fetch('/api/vendor/products?limit=50', { headers: { Authorization: `Bearer ${token}` } })
      .then(r => r.json())
      .then(json => {
        if (json.success && json.data?.products)
          setProducts((json.data.products as any[]).map(p => ({ id: p.id, name: p.name, price: p.price, stock: p.stock ?? 0, sales: p.totalSold ?? 0, image: p.images?.[0] ?? '/images/placeholder.jpg', status: (p.stock ?? 0) > 0 ? 'Active' : 'Out of Stock' })));
      }).catch(() => {}).finally(() => setProductsLoading(false));
  }, [activeTab, isLoading, isAuthenticated, user]);

  const [settingsForm, setSettingsForm] = useState({ storeName: '', bio: '', email: '', phone: '' });
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState('');

  useEffect(() => {
    if (user) setSettingsForm({ storeName: user.fullName || '', bio: (user as any).bio || '', email: user.email || '', phone: (user as any).phoneNumber || '' });
  }, [user]);

  const handleGenerateReferral = () => { setReferralLink(buildLogisticsReferralUrl(user?.id || 'vendor-id', 'vendor', user?.username || 'CLW Vendor')); setReferralCopied(false); };
  const handleCopyReferral = async () => {
    if (!referralLink) return;
    try { await navigator.clipboard.writeText(referralLink); } catch { const ta = document.createElement('textarea'); ta.value = referralLink; document.body.appendChild(ta); ta.select(); document.execCommand('copy'); document.body.removeChild(ta); }
    setReferralCopied(true);
    setTimeout(() => setReferralCopied(false), 2500);
  };

  if (isLoading || !isAuthenticated || !user || user.role !== 'vendor') {
    return (
      <div className="min-h-screen bg-charcoal-950 flex items-center justify-center">
        <div className="text-center"><div className="text-5xl mb-4 animate-pulse">🏪</div><p className="text-cool-gray-400">Loading your dashboard…</p></div>
      </div>
    );
  }

  const statusBadge = (status: string) => {
    const s = (status ?? '').toLowerCase();
    if (s === 'pending')    return 'bg-yellow-950/60 text-yellow-300 border border-yellow-900/40';
    if (s === 'processing') return 'bg-blue-950/60 text-blue-300 border border-blue-900/40';
    if (s === 'shipped')    return 'bg-purple-950/60 text-purple-300 border border-purple-900/40';
    if (s === 'delivered')  return 'bg-green-950/60 text-green-300 border border-green-900/40';
    if (s === 'cancelled')  return 'bg-red-950/60 text-red-300 border border-red-900/40';
    return 'bg-charcoal-700 text-cool-gray-300 border border-charcoal-600';
  };

  const tabs = [
    { id: 'overview', label: 'Overview', icon: '📊' }, { id: 'products', label: 'Products', icon: '📦' },
    { id: 'orders', label: 'Orders', icon: '🛍️' }, { id: 'tickets', label: 'Tickets', icon: '🎫' }, { id: 'logistics', label: 'Logistics', icon: '🚚' },
    { id: 'archives', label: 'Archives', icon: '🗄️' },
    { id: 'analytics', label: 'Analytics', icon: '📈' }, { id: 'payouts', label: 'Payouts', icon: '💸' },
    { id: 'settings', label: 'Settings', icon: '⚙️' },
  ];

  return (
    <div className="min-h-screen bg-charcoal-950">
      {/* Sticky Header */}
      <header className="bg-charcoal-900 border-b border-charcoal-800 shadow-lg shadow-charcoal-950/50 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Link href="/" className="shrink-0">
                <Image src="/images/brand/clw-logo.png" alt="CLW" width={40} height={28} className="h-9 w-auto object-contain" />
              </Link>
              <div className="hidden sm:block w-px h-8 bg-charcoal-700" />
              <div>
                <h1 className="text-lg sm:text-xl font-display font-bold text-white flex items-center gap-2"><span>🏪</span> Vendor Dashboard</h1>
                <p className="text-xs text-cool-gray-500">{user?.fullName || user?.email || 'My Store'}{stats.avgRating > 0 ? ` · ${stats.avgRating}★` : ''}</p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              {user?.id && (
                <Link
                  href={`/vendors/${user.id}`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-purple-600/20 hover:bg-purple-600/30 border border-purple-500/40 text-purple-300 rounded-xl text-xs sm:text-sm font-semibold transition-colors"
                >
                  <span>🏪</span>
                  <span>View Store</span>
                </Link>
              )}
              <Link href="/" className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 text-sm text-cool-gray-400 hover:text-purple-400 transition-colors">← Marketplace</Link>
              <button onClick={() => router.push('/auth/login')} className="px-4 py-2 border border-charcoal-700 hover:border-red-700/50 text-cool-gray-400 hover:text-red-400 rounded-xl text-sm font-semibold transition-colors min-h-9">Logout</button>
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {/* Identity strip */}
        <div className="mb-6 p-5 bg-charcoal-900 border border-charcoal-800 rounded-2xl flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-1 h-12 bg-linear-to-b from-purple-500 to-purple-700 rounded-full shrink-0" />
            <div>
              <p className="text-purple-400 text-xs font-semibold tracking-widest uppercase mb-0.5">Vendor Portal</p>
              <h2 className="text-xl font-display font-bold text-white">{user?.storeName || user?.fullName || 'My Store'}</h2>
            </div>
          </div>
          {user?.id && (
            <Link
              href={`/vendors/${user.id}`}
              className="inline-flex items-center gap-2 px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-xl text-xs sm:text-sm font-bold transition-colors shadow-sm"
            >
              <span>🏪</span>
              <span>Open My Store Page →</span>
            </Link>
          )}
        </div>

        {/* Stats Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5 mb-6 sm:mb-8">
          {[
            { label: 'Active Products', value: stats.totalProducts, icon: '📦', accent: 'text-purple-400', sub: 'In your catalog' },
            { label: 'Total Orders',    value: stats.totalOrders,   icon: '🛍️', accent: 'text-blue-400',   sub: 'All time' },
            { label: 'Monthly Revenue', value: formatPrice(stats.monthlyRevenue), icon: '💰', accent: 'text-green-400', sub: 'Current month (paid)' },
            { label: 'Avg Rating',      value: stats.avgRating || '—', icon: '⭐', accent: 'text-gold-400', sub: 'Out of 5.0' },
          ].map(card => (
            <div key={card.label} className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-4 sm:p-5 shadow-lg hover:border-charcoal-600 transition-colors">
              <div className="flex items-center justify-between mb-3">
                <p className="text-xs sm:text-sm font-medium text-cool-gray-400">{card.label}</p>
                <span className="text-2xl">{card.icon}</span>
              </div>
              <p className={`text-2xl sm:text-3xl font-bold ${card.accent}`}>{card.value}</p>
              <p className="text-xs text-cool-gray-600 mt-1">{card.sub}</p>
            </div>
          ))}
        </div>

        {/* Tab Navigation */}
        <div className="mb-6 sm:mb-8">
          <div className="border-b border-charcoal-800 overflow-x-auto scrollbar-hide">
            <nav className="flex gap-1 min-w-max" aria-label="Tabs">
              {tabs.map(tab => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as TabType)}
                  className={`py-3 sm:py-4 px-3 sm:px-5 border-b-2 font-medium text-sm whitespace-nowrap transition-all min-h-11 ${activeTab === tab.id ? 'border-purple-500 text-purple-400' : 'border-transparent text-cool-gray-500 hover:text-cool-gray-300 hover:border-charcoal-600'}`}
                >
                  <span className="mr-2">{tab.icon}</span>{tab.label}
                </button>
              ))}
            </nav>
          </div>
        </div>

        {/* Tab Content */}
        <div>
          {/* Overview */}
          {activeTab === 'overview' && (
            <div className="grid lg:grid-cols-2 gap-6">
              <div className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-4 sm:p-6 shadow-lg">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-xl font-display font-bold text-white">Recent Orders</h2>
                  <button onClick={() => setActiveTab('orders')} className="text-purple-400 hover:text-purple-300 text-sm font-semibold transition-colors">View All →</button>
                </div>
                <div className="space-y-3">
                  {recentOrders.length === 0 ? (
                    <div className="text-center py-10"><div className="text-4xl mb-3">🛍️</div><p className="text-cool-gray-500 text-sm">No orders yet</p></div>
                  ) : recentOrders.slice(0, 5).map(order => (
                    <div key={order.id} className="p-3 sm:p-4 bg-charcoal-700/60 border border-charcoal-600/50 rounded-xl hover:bg-charcoal-700 transition-colors">
                      <div className="flex items-center justify-between mb-2">
                        <span className="font-semibold text-sm text-white">#{order.id.slice(-8)}</span>
                        <span className={`text-xs px-2.5 py-1 rounded-full font-semibold ${statusBadge(order.status)}`}>{order.status}</span>
                      </div>
                      <p className="text-xs text-cool-gray-400 mb-2">{order.customer} · {order.date}</p>
                      <div className="flex items-center justify-between">
                        <span className="text-xs text-cool-gray-500">{order.items} item{order.items !== 1 ? 's' : ''}</span>
                        <span className="font-bold text-purple-400 text-sm">{formatPrice(order.total)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-4 sm:p-6 shadow-lg">
                <h2 className="text-xl font-display font-bold text-white mb-5">Quick Actions</h2>
                <div className="space-y-3">
                  <button onClick={() => router.push('/vendor/products/add')} className="w-full flex items-center gap-4 p-4 bg-purple-600 hover:bg-purple-500 text-white rounded-xl transition-all shadow-md hover:shadow-lg min-h-[60px] group">
                    <span className="text-2xl group-hover:scale-110 transition-transform">➕</span>
                    <div className="text-left"><div className="font-bold">Add New Product</div><div className="text-sm text-purple-200/80">List a new luxury item</div></div>
                  </button>
                  <Link href="/post/create" className="w-full flex items-center gap-4 p-4 bg-gold-600 hover:bg-gold-500 text-charcoal-950 rounded-xl transition-all shadow-md min-h-[60px] group">
                    <span className="text-2xl group-hover:scale-110 transition-transform">📸</span>
                    <div className="text-left"><div className="font-bold">Create Post</div><div className="text-sm opacity-70">Share to social feed</div></div>
                  </Link>
                  <Link href="/feed" className="w-full flex items-center gap-4 p-4 bg-charcoal-700 hover:bg-charcoal-600 border border-charcoal-600 hover:border-purple-700/50 text-white rounded-xl transition-all min-h-[60px] group">
                    <span className="text-2xl group-hover:scale-110 transition-transform">🗂️</span>
                    <div className="text-left"><div className="font-bold">View Social Feed</div><div className="text-sm text-cool-gray-400">Browse your posts</div></div>
                  </Link>
                  <button onClick={() => setActiveTab('logistics')} className="w-full flex items-center gap-4 p-4 bg-charcoal-700 hover:bg-charcoal-600 border border-charcoal-600 text-white rounded-xl transition-all min-h-[60px] group">
                    <span className="text-2xl group-hover:scale-110 transition-transform">🚚</span>
                    <div className="text-left"><div className="font-bold">Manage Logistics</div><div className="text-sm text-cool-gray-400">Configure shipping</div></div>
                  </button>
                  <button onClick={() => setActiveTab('analytics')} className="w-full flex items-center gap-4 p-4 bg-charcoal-700 hover:bg-charcoal-600 border border-charcoal-600 text-white rounded-xl transition-colors min-h-[60px] group">
                    <span className="text-2xl group-hover:scale-110 transition-transform">📊</span>
                    <div className="text-left"><div className="font-bold">View Analytics</div><div className="text-sm text-cool-gray-400">Track performance</div></div>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Products */}
          {activeTab === 'products' && (
            <div className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-4 sm:p-6 shadow-lg">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-6">
                <h2 className="text-2xl font-display font-bold text-white">My Products</h2>
                <button onClick={() => router.push('/vendor/products/add')} className="px-5 py-2.5 bg-purple-600 hover:bg-purple-500 text-white rounded-xl transition-colors font-semibold min-h-11 w-full sm:w-auto shadow-md">+ Add Product</button>
              </div>
              {productsLoading ? (
                <div className="text-center py-12"><div className="text-4xl mb-3 animate-pulse">📦</div><p className="text-cool-gray-500">Loading products…</p></div>
              ) : products.length === 0 ? (
                <div className="text-center py-12">
                  <div className="text-5xl mb-4">📦</div>
                  <h3 className="text-lg font-bold text-white mb-2">No products yet</h3>
                  <p className="text-cool-gray-400 mb-6">Add products to start selling</p>
                  <button onClick={() => router.push('/vendor/products/add')} className="px-6 py-3 bg-purple-600 hover:bg-purple-500 text-white rounded-xl transition-colors font-semibold">+ Add Your First Product</button>
                </div>
              ) : (
                <div className="space-y-3">
                  {products.map(product => (
                    <div key={product.id} className="border border-charcoal-600 bg-charcoal-700/40 rounded-xl p-4 hover:border-charcoal-500 hover:bg-charcoal-700/70 transition-all">
                      <div className="flex flex-col sm:flex-row gap-4">
                        <div className="relative w-full sm:w-20 h-28 sm:h-20 rounded-lg overflow-hidden shrink-0 bg-charcoal-600">
                          <Image src={product.image} alt={product.name} fill className="object-cover" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2 mb-3">
                            <div className="flex-1">
                              <h3 className="font-bold text-base sm:text-lg mb-1 text-white">{product.name}</h3>
                              <p className="text-xl font-bold text-purple-400">{formatPrice(product.price)}</p>
                            </div>
                            <span className={`text-xs px-3 py-1.5 rounded-full w-fit font-semibold ${product.status === 'Active' ? 'bg-green-950/60 text-green-300 border border-green-900/40' : 'bg-red-950/60 text-red-300 border border-red-900/40'}`}>{product.status}</span>
                          </div>
                          <div className="grid grid-cols-2 gap-4 mb-3">
                            <div><p className="text-xs text-cool-gray-500">Stock</p><p className="font-semibold text-cool-gray-200">{product.stock} units</p></div>
                            <div><p className="text-xs text-cool-gray-500">Total Sales</p><p className="font-semibold text-cool-gray-200">{product.sales} sold</p></div>
                          </div>
                          <div className="flex flex-col sm:flex-row gap-2">
                            <button onClick={() => router.push(`/vendor/products/${product.id}/edit`)} className="flex-1 px-4 py-2 border border-purple-600/60 text-purple-400 rounded-lg hover:bg-purple-950/40 hover:border-purple-500 transition-colors font-semibold min-h-10">Edit</button>
                            <button className="flex-1 px-4 py-2 border border-red-900/60 text-red-400 rounded-lg hover:bg-red-950/40 transition-colors font-semibold min-h-10">Delete</button>
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Orders */}
          {activeTab === 'orders' && (
            <div className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-4 sm:p-6 shadow-lg">
              <h2 className="text-2xl font-display font-bold text-white mb-6">Order Management</h2>
              <div className="space-y-4">
                {recentOrders.length === 0 && (
                  <div className="text-center py-12"><div className="text-5xl mb-4">🛍️</div><h3 className="text-lg font-bold text-white mb-2">No orders yet</h3><p className="text-sm text-cool-gray-400">Orders containing your products will appear here</p></div>
                )}
                {recentOrders.map(order => (
                  <div key={order.id} className="border border-charcoal-600 bg-charcoal-700/40 rounded-xl p-4 hover:border-charcoal-500 transition-colors">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div className="flex-1">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                          <h3 className="font-bold text-lg text-white">#{order.id.slice(-8)}</h3>
                          <span className={`text-sm px-3 py-1.5 rounded-full w-fit font-semibold ${statusBadge(order.status)}`}>{order.status}</span>
                        </div>
                        <p className="text-sm text-cool-gray-400 mb-1">Customer: <span className="text-cool-gray-300">{order.customer}</span></p>
                        <p className="text-sm text-cool-gray-400 mb-2">{order.items} item{order.items !== 1 ? 's' : ''} · {order.date}</p>
                        <p className="text-xl font-bold text-purple-400">{formatPrice(order.total)}</p>
                      </div>
                      <div className="flex flex-col sm:flex-row gap-2 lg:flex-col lg:min-w-[140px]">
                        <button
                          onClick={() => openOrderDetail(order.id)}
                          className="px-4 py-2 bg-purple-600 hover:bg-purple-500 text-white rounded-xl transition-colors font-semibold min-h-10 text-sm"
                        >
                          View Details
                        </button>
                        {order.status === 'Pending' && (
                          <button
                            onClick={() => openOrderDetail(order.id)}
                            className="px-4 py-2 bg-green-700 hover:bg-green-600 text-white rounded-xl transition-colors font-semibold min-h-10 text-sm"
                          >
                            Process Order
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── Order Detail Modal ─────────────────────────────────────────── */}
          {showOrderModal && (
            <div className="fixed inset-0 bg-black/75 flex items-start justify-center z-50 p-4 pt-16 backdrop-blur-sm overflow-y-auto">
              <div className="bg-charcoal-800 border border-charcoal-700 rounded-2xl w-full max-w-2xl shadow-2xl">
                {/* Modal Header */}
                <div className="flex items-center justify-between p-6 border-b border-charcoal-700">
                  <div>
                    <h3 className="text-xl font-display font-bold text-white">Order Details</h3>
                    {selectedOrderId && <p className="text-xs text-cool-gray-500 mt-0.5">#{selectedOrderId.slice(-12)}</p>}
                  </div>
                  <div className="flex items-center gap-3">
                    {selectedOrderId && (
                      tickets.find(t => t.orderId === selectedOrderId) ? (
                        <button onClick={() => { setShowOrderModal(false); router.push(`/dashboard/tickets/${tickets.find(t => t.orderId === selectedOrderId)?.id}`); }} className="px-3 py-1.5 bg-blue-900/40 text-blue-400 border border-blue-700/50 rounded-lg text-xs font-semibold hover:bg-blue-800/60 transition-colors">
                          View Ticket
                        </button>
                      ) : (
                        <button onClick={() => setTicketModal({ isOpen: true, orderId: selectedOrderId, subject: '', message: '', loading: false })} className="px-3 py-1.5 bg-charcoal-700 text-cool-gray-300 border border-charcoal-600 rounded-lg text-xs font-semibold hover:bg-charcoal-600 transition-colors">
                          Open Ticket
                        </button>
                      )
                    )}
                    <button
                      onClick={() => { setShowOrderModal(false); setOrderDetail(null); setOrderActionMsg(null); }}
                      className="text-cool-gray-400 hover:text-white text-3xl leading-none transition-colors w-10 h-10 flex items-center justify-center rounded-lg hover:bg-charcoal-700"
                    >
                      ×
                    </button>
                  </div>
                </div>

                <div className="p-6 space-y-6">
                  {/* Loading */}
                  {orderDetailLoading && (
                    <div className="text-center py-12">
                      <div className="w-10 h-10 border-2 border-purple-500 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
                      <p className="text-cool-gray-400">Loading order details…</p>
                    </div>
                  )}

                  {/* Error */}
                  {orderDetailError && !orderDetailLoading && (
                    <div className="p-4 bg-red-950/60 text-red-300 border border-red-900/50 rounded-xl text-sm">{orderDetailError}</div>
                  )}

                  {/* Order Content */}
                  {orderDetail && !orderDetailLoading && (
                    <>
                      {/* Action feedback */}
                      {orderActionMsg && (
                        <div className={`p-3 rounded-xl text-sm font-semibold border ${
                          orderActionMsg.type === 'success'
                            ? 'bg-green-950/60 text-green-300 border-green-900/50'
                            : 'bg-red-950/60 text-red-300 border-red-900/50'
                        }`}>{orderActionMsg.text}</div>
                      )}

                      {/* Status + Customer */}
                      <div className="grid sm:grid-cols-2 gap-4">
                        <div className="bg-charcoal-700/50 rounded-xl p-4">
                          <p className="text-xs text-cool-gray-500 uppercase tracking-wider mb-2">Status</p>
                          <span className={`inline-flex px-3 py-1.5 rounded-full text-sm font-bold ${statusBadge(orderDetail.status)}`}>{orderDetail.status}</span>
                        </div>
                        <div className="bg-charcoal-700/50 rounded-xl p-4">
                          <p className="text-xs text-cool-gray-500 uppercase tracking-wider mb-2">Customer</p>
                          <p className="font-semibold text-white">{orderDetail.customer?.name || '—'}</p>
                          <p className="text-xs text-cool-gray-400">{orderDetail.customer?.email || ''}</p>
                          {orderDetail.customer?.phone && <p className="text-xs text-cool-gray-400">{orderDetail.customer.phone}</p>}
                        </div>
                      </div>

                      {/* Shipping Address */}
                      {orderDetail.shippingAddress && (
                        <div className="bg-charcoal-700/50 rounded-xl p-4">
                          <p className="text-xs text-cool-gray-500 uppercase tracking-wider mb-2">Shipping Address</p>
                          <p className="text-cool-gray-300 text-sm">
                            {[orderDetail.shippingAddress.addressLine1, orderDetail.shippingAddress.city, orderDetail.shippingAddress.state, orderDetail.shippingAddress.zipCode, orderDetail.shippingAddress.country].filter(Boolean).join(', ')}
                          </p>
                        </div>
                      )}

                      {/* Tracking */}
                      {orderDetail.trackingNumber && (
                        <div className="bg-blue-950/40 border border-blue-900/40 rounded-xl p-4">
                          <p className="text-xs text-blue-400 uppercase tracking-wider mb-1">Tracking Number</p>
                          <p className="font-mono text-blue-300 font-semibold">{orderDetail.trackingNumber}</p>
                        </div>
                      )}

                      {/* Order Items */}
                      <div>
                        <p className="text-xs text-cool-gray-500 uppercase tracking-wider mb-3">Items Ordered</p>
                        <div className="space-y-2">
                          {(orderDetail.items ?? []).map((item: any, idx: number) => (
                            <div key={item.id ?? idx} className="flex items-center gap-3 p-3 bg-charcoal-700/40 rounded-xl border border-charcoal-600/50">
                              {item.image && (
                                <div className="relative w-12 h-12 rounded-lg overflow-hidden bg-charcoal-600 shrink-0">
                                  <Image src={item.image} alt={item.name} fill className="object-cover" />
                                </div>
                              )}
                              <div className="flex-1 min-w-0">
                                <p className="font-semibold text-white text-sm truncate">{item.name}</p>
                                <p className="text-xs text-cool-gray-400">
                                  Qty: {item.quantity}
                                  {item.size ? ` · Size: ${item.size}` : ''}
                                  {item.color ? ` · Color: ${item.color}` : ''}
                                </p>
                              </div>
                              <p className="font-bold text-purple-400 text-sm shrink-0">{formatPrice(item.price * item.quantity)}</p>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Order Total */}
                      <div className="flex items-center justify-between p-4 bg-charcoal-900/60 rounded-xl border border-charcoal-700">
                        <span className="font-semibold text-cool-gray-300">Your Total (this order)</span>
                        <span className="text-2xl font-black text-purple-400">{formatPrice(orderDetail.total ?? orderDetail.subtotal ?? 0)}</span>
                      </div>

                      {/* Status Actions */}
                      {(() => {
                        const s = (orderDetail.status ?? '').toLowerCase();
                        const canProcess = s === 'pending';
                        const canShip    = s === 'processing';
                        const canDeliver = s === 'shipped';
                        const canCancel  = ['pending', 'processing'].includes(s);
                        if (!canProcess && !canShip && !canDeliver && !canCancel) return null;
                        return (
                          <div className="border-t border-charcoal-700 pt-5">
                            <p className="text-sm font-bold text-cool-gray-300 mb-3">Update Order Status</p>
                            <div className="space-y-3">
                              {canProcess && (
                                <button
                                  disabled={processingOrder}
                                  onClick={() => handleUpdateOrderStatus(orderDetail.id, 'processing')}
                                  className="w-full py-3 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-bold transition-colors disabled:opacity-60"
                                >
                                  {processingOrder ? 'Updating…' : '▶ Mark as Processing'}
                                </button>
                              )}
                              {canShip && (
                                <div className="space-y-2">
                                  <input
                                    type="text"
                                    placeholder="Enter tracking number (required)"
                                    value={processTrackingNum}
                                    onChange={e => setProcessTrackingNum(e.target.value)}
                                    className="w-full px-4 py-2.5 bg-charcoal-700 border border-charcoal-600 text-white rounded-xl outline-none focus:ring-2 focus:ring-purple-500 text-sm placeholder:text-cool-gray-600"
                                  />
                                  <button
                                    disabled={processingOrder || !processTrackingNum.trim()}
                                    onClick={() => handleUpdateOrderStatus(orderDetail.id, 'shipped', processTrackingNum.trim())}
                                    className="w-full py-3 bg-purple-600 hover:bg-purple-500 text-white rounded-xl font-bold transition-colors disabled:opacity-60"
                                  >
                                    {processingOrder ? 'Updating…' : '🚚 Mark as Shipped'}
                                  </button>
                                </div>
                              )}
                              {canDeliver && (
                                <button
                                  disabled={processingOrder}
                                  onClick={() => handleUpdateOrderStatus(orderDetail.id, 'delivered')}
                                  className="w-full py-3 bg-green-700 hover:bg-green-600 text-white rounded-xl font-bold transition-colors disabled:opacity-60"
                                >
                                  {processingOrder ? 'Updating…' : '✅ Mark as Delivered'}
                                </button>
                              )}
                              {canCancel && (
                                <button
                                  disabled={processingOrder}
                                  onClick={() => handleUpdateOrderStatus(orderDetail.id, 'cancelled')}
                                  className="w-full py-3 border border-red-900/60 text-red-400 rounded-xl font-semibold hover:bg-red-950/40 transition-colors disabled:opacity-60 text-sm"
                                >
                                  {processingOrder ? 'Updating…' : '✕ Cancel Order'}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })()}
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Logistics */}
          {activeTab === 'logistics' && (
            <div className="space-y-6">
              <div className="bg-linear-to-br from-charcoal-950 to-charcoal-800 border border-charcoal-700 text-white rounded-2xl p-6 sm:p-8">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                  <div><h2 className="text-xl sm:text-2xl font-display font-bold mb-1">Logistics Management</h2><p className="text-cool-gray-400 text-sm">Browse trusted delivery partners and invite logistics companies to join CLW.</p></div>
                  <Link href="/logistics/providers" className="shrink-0 inline-flex items-center gap-2 px-5 py-3 bg-purple-600 hover:bg-purple-500 text-white rounded-xl font-bold text-sm transition-all"><span>🚚</span> Browse Providers</Link>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {[{ icon: '📦', label: 'Active Shipments', value: stats.totalOrders > 0 ? '—' : '0' }, { icon: '✅', label: 'Delivery Rate', value: '—' }, { icon: '⏱️', label: 'Avg Delivery', value: '—' }, { icon: '⭐', label: 'Provider Rating', value: '—' }].map(s => (
                  <div key={s.label} className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-4">
                    <div className="text-2xl mb-2">{s.icon}</div>
                    <p className="text-xs text-cool-gray-500 mb-1">{s.label}</p>
                    <p className="text-2xl font-bold text-white">{s.value}</p>
                  </div>
                ))}
              </div>
              <div className="bg-charcoal-800 border-2 border-dashed border-purple-700/50 rounded-2xl p-5 sm:p-6">
                <div className="flex items-start gap-4 mb-5">
                  <div className="w-12 h-12 bg-purple-900/30 border border-purple-700/40 rounded-xl flex items-center justify-center text-2xl shrink-0">🔗</div>
                  <div>
                    <h3 className="text-lg font-bold text-white mb-1">Invite a Logistics Provider</h3>
                    <p className="text-sm text-cool-gray-400">Know a reliable logistics company? Generate a referral link and share it with them.</p>
                  </div>
                </div>
                {!referralLink ? (
                  <button onClick={handleGenerateReferral} className="w-full sm:w-auto px-6 py-3 bg-purple-600 hover:bg-purple-500 text-white rounded-xl transition-colors font-bold">🔗 Generate Referral Link</button>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center gap-2 p-3 bg-charcoal-700 border border-charcoal-600 rounded-lg">
                      <span className="text-green-400 font-bold text-sm shrink-0">✓ Ready</span>
                      <input type="text" readOnly value={referralLink} className="flex-1 bg-transparent text-xs text-cool-gray-400 outline-none font-mono truncate" onClick={e => (e.target as HTMLInputElement).select()} />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button onClick={handleCopyReferral} className={`px-5 py-2.5 rounded-xl font-semibold text-sm transition-all ${referralCopied ? 'bg-green-700 text-white' : 'bg-purple-600 hover:bg-purple-500 text-white'}`}>{referralCopied ? '✓ Copied!' : '📋 Copy Link'}</button>
                      <button onClick={() => { const s = encodeURIComponent('Join CLW as a Logistics Provider'); const b = encodeURIComponent(`Hi,\n\nI'd like to invite you to join CLW as a logistics provider.\n\nRegister here (valid 7 days):\n${referralLink}`); window.open(`mailto:?subject=${s}&body=${b}`); }} className="px-5 py-2.5 border border-charcoal-600 text-cool-gray-300 rounded-xl font-semibold text-sm hover:bg-charcoal-700 transition-colors">📧 Send via Email</button>
                      <button onClick={() => setReferralLink('')} className="px-4 py-2.5 text-cool-gray-500 rounded-xl font-semibold text-sm hover:bg-charcoal-700 transition-colors">↺ Reset</button>
                    </div>
                    <p className="text-xs text-cool-gray-500">⏰ This link expires in 7 days. The provider must complete all registration steps to become active.</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Analytics */}
          {activeTab === 'analytics' && (
            <div className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-4 sm:p-6 shadow-lg">
              <h2 className="text-2xl font-display font-bold text-white mb-4">Sales Analytics</h2>
              {stats.totalOrders === 0 ? (
                <div className="text-center py-12"><div className="text-5xl mb-4">📊</div><h3 className="text-lg font-bold text-white mb-2">No sales data yet</h3><p className="text-cool-gray-400">Analytics will appear once you start receiving orders</p></div>
              ) : (
                <div className="grid sm:grid-cols-3 gap-4">
                  <div className="bg-purple-950/40 border border-purple-900/50 rounded-xl p-5 text-center"><p className="text-xs text-cool-gray-400 mb-1">Total Orders</p><p className="text-3xl font-bold text-purple-400">{stats.totalOrders}</p></div>
                  <div className="bg-green-950/40 border border-green-900/50 rounded-xl p-5 text-center"><p className="text-xs text-cool-gray-400 mb-1">Monthly Revenue</p><p className="text-3xl font-bold text-green-400">{formatPrice(stats.monthlyRevenue)}</p></div>
                  <div className="bg-purple-950/40 border border-purple-900/50 rounded-xl p-5 text-center"><p className="text-xs text-cool-gray-400 mb-1">Total Revenue</p><p className="text-3xl font-bold text-purple-400">{formatPrice(stats.revenue)}</p></div>
                  <div className="bg-blue-950/40 border border-blue-900/50 rounded-xl p-5 text-center"><p className="text-xs text-cool-gray-400 mb-1">Active Products</p><p className="text-3xl font-bold text-blue-400">{stats.totalProducts}</p></div>
                </div>
              )}
            </div>
          )}

          {/* Settings */}
          {activeTab === 'settings' && (
            <div className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-4 sm:p-6 shadow-lg">
              <h2 className="text-2xl font-display font-bold text-white mb-6">Store Settings</h2>
              {settingsMsg && <div className={`mb-6 px-4 py-3 rounded-xl text-sm font-semibold ${settingsMsg.startsWith('✓') ? 'bg-green-950/60 text-green-300 border border-green-900/50' : 'bg-red-950/60 text-red-300 border border-red-900/50'}`}>{settingsMsg}</div>}
              <div className="max-w-2xl space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pb-6 border-b border-charcoal-700">
                  <div>
                    <label className="block text-sm font-semibold text-cool-gray-300 mb-2">Store Logo</label>
                    <div className="flex items-center gap-4">
                      <div className="relative w-20 h-20 rounded-full overflow-hidden bg-charcoal-700 border border-charcoal-600 flex items-center justify-center shrink-0">
                        {avatar ? <Image src={avatar} alt="Logo Preview" fill className="object-cover" /> : <span className="text-2xl">🏪</span>}
                        {isUploadingAvatar && <div className="absolute inset-0 bg-black/60 flex items-center justify-center"><div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" /></div>}
                      </div>
                      <div>
                        <input type="file" accept="image/*" id="vendor-logo-file" className="hidden" onChange={async e => { const file = e.target.files?.[0]; if (!file) return; setIsUploadingAvatar(true); setSettingsMsg(''); try { const token = getAuthToken(); const fd = new FormData(); fd.append('file', file); fd.append('folder', 'profiles'); const res = await fetch('/api/upload', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd }); const json = await res.json(); if (res.ok && json.success) { setAvatar(json.data.url); setSettingsMsg('✓ Logo uploaded!'); } else { setSettingsMsg(json.message || 'Upload failed.'); } } catch { setSettingsMsg('Upload failed.'); } finally { setIsUploadingAvatar(false); } }} />
                        <label htmlFor="vendor-logo-file" className="px-4 py-2 bg-charcoal-700 hover:bg-charcoal-600 text-white rounded-lg text-sm font-semibold cursor-pointer transition-colors inline-block">Upload Logo</label>
                        <p className="text-xs text-cool-gray-500 mt-1.5">Square image. Max 10MB.</p>
                      </div>
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold text-cool-gray-300 mb-2">Store Banner</label>
                    <div className="flex flex-col gap-3">
                      <div className="relative w-full h-24 rounded-xl overflow-hidden bg-charcoal-700 border border-charcoal-600 flex items-center justify-center">
                        {banner ? <Image src={banner} alt="Banner Preview" fill className="object-cover" /> : <span className="text-cool-gray-500 text-sm">No Banner Uploaded</span>}
                        {isUploadingBanner && <div className="absolute inset-0 bg-black/60 flex items-center justify-center"><div className="w-6 h-6 border-2 border-white border-t-transparent rounded-full animate-spin" /></div>}
                      </div>
                      <div>
                        <input type="file" accept="image/*" id="vendor-banner-file" className="hidden" onChange={async e => { const file = e.target.files?.[0]; if (!file) return; setIsUploadingBanner(true); setSettingsMsg(''); try { const token = getAuthToken(); const fd = new FormData(); fd.append('file', file); fd.append('folder', 'banners'); const res = await fetch('/api/upload', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: fd }); const json = await res.json(); if (res.ok && json.success) { setBanner(json.data.url); setSettingsMsg('✓ Banner uploaded!'); } else { setSettingsMsg(json.message || 'Upload failed.'); } } catch { setSettingsMsg('Upload failed.'); } finally { setIsUploadingBanner(false); } }} />
                        <label htmlFor="vendor-banner-file" className="px-4 py-2 bg-charcoal-700 hover:bg-charcoal-600 text-white rounded-lg text-sm font-semibold cursor-pointer transition-colors inline-block">Upload Banner</label>
                        <p className="text-xs text-cool-gray-500 mt-1.5">Recommended ratio 3:1. Max 10MB.</p>
                      </div>
                    </div>
                  </div>
                </div>
                        <div className="flex flex-col sm:flex-row gap-3">
                  <button disabled={settingsSaving} onClick={async () => { const token = getAuthToken(); if (!token) return; setSettingsSaving(true); setSettingsMsg(''); const parts = settingsForm.storeName.trim().split(' '); try { const res = await fetch('/api/auth/profile', { method: 'PUT', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify({ firstName: parts[0] || '', lastName: parts.slice(1).join(' ') || '', bio: settingsForm.bio, phoneNumber: settingsForm.phone, avatar: avatar || undefined, banner: banner || undefined }) }); const d = await res.json(); if (res.ok && d.success) { setSettingsMsg('✓ Settings saved'); updateUser({ avatar: avatar || undefined, banner: banner || undefined, fullName: settingsForm.storeName, bio: settingsForm.bio, phoneNumber: settingsForm.phone }); } else { setSettingsMsg(d.message || 'Save failed'); } } catch { setSettingsMsg('Save failed — please try again'); } finally { setSettingsSaving(false); setTimeout(() => setSettingsMsg(''), 3000); } }} className="px-6 py-3 bg-purple-600 hover:bg-purple-500 text-white rounded-xl transition-colors font-bold min-h-12 disabled:opacity-60">
                    {settingsSaving ? 'Saving…' : 'Save Changes'}
                  </button>
                  <button onClick={() => { setSettingsForm({ storeName: user?.fullName || '', bio: (user as any)?.bio || '', email: user?.email || '', phone: (user as any)?.phoneNumber || '' }); setAvatar(user?.avatar || ''); setBanner(user?.banner || ''); }} className="px-6 py-3 border border-charcoal-600 text-cool-gray-300 rounded-xl hover:bg-charcoal-700 transition-colors font-semibold min-h-12">Cancel</button>
                </div>
              </div>
            </div>
          )}

          {/* Payouts */}
          {activeTab === 'payouts' && (
            <div className="space-y-6">

              {/* Payout Account Status Banner */}
              {savedPayoutAccount !== null && !savedPayoutAccount.hasAccount && (
                <div className="p-4 bg-amber-950/50 border border-amber-700/60 rounded-xl flex items-start gap-3">
                  <span className="text-2xl mt-0.5">⚠️</span>
                  <div className="flex-1">
                    <p className="text-amber-300 font-bold text-sm">Payout account not set up</p>
                    <p className="text-amber-400/80 text-xs mt-0.5">You haven&apos;t saved a bank account yet. Set one up so admin can pay you when you request a withdrawal.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAccountSetup(true)}
                    className="px-4 py-2 bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs rounded-xl whitespace-nowrap transition-colors">
                    Set Up Now
                  </button>
                </div>
              )}

              {/* Saved Payout Account Card */}
              {savedPayoutAccount?.hasAccount && (
                <div className="p-4 bg-green-950/30 border border-green-800/40 rounded-xl flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">🏦</span>
                    <div>
                      <p className="text-green-300 font-bold text-sm">Payout Account Set</p>
                      <p className="text-green-400/70 text-xs mt-0.5">
                        {savedPayoutAccount.bankName} · **** {savedPayoutAccount.accountNumber?.slice(-4)}
                        {savedPayoutAccount.accountName && ` · ${savedPayoutAccount.accountName}`}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAccountSetup(true)}
                    className="px-3 py-1.5 border border-green-700/60 text-green-300 hover:bg-green-900/30 font-semibold text-xs rounded-xl transition-colors">
                    ✏️ Edit
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <div className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-5 shadow-lg hover:border-charcoal-600 transition-colors flex flex-col justify-between">
                  <div>
                    <p className="text-xs font-semibold text-cool-gray-400 uppercase tracking-wider">Available Balance</p>
                    <h3 className="text-3xl font-black text-white mt-2">{formatPrice(walletBalance)}</h3>
                    <p className="text-[11px] text-cool-gray-500 mt-1">Cleared funds ready to withdraw</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!savedPayoutAccount?.hasAccount) { setShowAccountSetup(true); return; }
                      setPayoutError(''); setPayoutSuccess(''); setShowPayoutModal(true);
                    }}
                    disabled={walletBalance <= 0}
                    className="mt-4 w-full bg-purple-600 hover:bg-purple-500 text-white font-bold py-2.5 px-4 rounded-xl text-xs transition-colors min-h-10 disabled:opacity-50 disabled:cursor-not-allowed">
                    💳 Request Payout
                  </button>
                </div>
                <div className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-5 shadow-lg flex flex-col justify-between">
                  <div>
                    <p className="text-xs font-semibold text-cool-gray-400 uppercase tracking-wider">Pending Clearing</p>
                    <h3 className="text-3xl font-black text-purple-400 mt-2">{formatPrice(pendingBalance)}</h3>
                    <p className="text-[11px] text-cool-gray-500 mt-1">Held in escrow for 36 hours</p>
                  </div>
                </div>
                <div className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-5 shadow-lg flex flex-col justify-between">
                  <div>
                    <p className="text-xs font-semibold text-cool-gray-400 uppercase tracking-wider">Lifetime Earnings</p>
                    <h3 className="text-3xl font-black text-green-400 mt-2">{formatPrice(totalEarned)}</h3>
                    <p className="text-[11px] text-cool-gray-500 mt-1">Total revenue generated (released escrow)</p>
                  </div>
                </div>
                <div className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-5 shadow-lg flex flex-col justify-between">
                  <div>
                    <p className="text-xs font-semibold text-cool-gray-400 uppercase tracking-wider">Withdrawn / Pending</p>
                    <h3 className="text-3xl font-black text-white mt-2">{formatPrice(totalWithdrawn)}</h3>
                    <p className="text-[11px] text-cool-gray-500 mt-1">Includes both pending &amp; processed requests</p>
                  </div>
                </div>
              </div>
              <div className="bg-charcoal-800 border border-charcoal-700 rounded-xl overflow-hidden shadow-lg">
                <div className="px-5 py-4 border-b border-charcoal-700">
                  <h3 className="text-lg font-bold text-white">Transaction & Payout History</h3>
                  <p className="text-xs text-cool-gray-500 mt-0.5">List of incoming earnings and outgoing payout requests</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-charcoal-900/60 text-cool-gray-400 border-b border-charcoal-700">
                      <tr>
                        <th className="px-5 py-3.5 text-xs font-bold uppercase tracking-wider">Details</th>
                        <th className="px-5 py-3.5 text-xs font-bold uppercase tracking-wider">Type</th>
                        <th className="px-5 py-3.5 text-xs font-bold uppercase tracking-wider text-right">Amount</th>
                        <th className="px-5 py-3.5 text-xs font-bold uppercase tracking-wider">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-charcoal-700/50">
                      {payoutHistory.length === 0 ? (
                        <tr><td colSpan={4} className="px-5 py-12 text-center text-cool-gray-500">No transactions recorded yet.</td></tr>
                      ) : payoutHistory.map((tx: any, txIdx: number) => {
                        const isIncome = tx.type === 'escrow_release';
                        let txDateStr = '—', txTimeStr = '';
                        try { if (tx.createdAt) { const d = new Date(tx.createdAt); if (!isNaN(d.getTime())) { txDateStr = d.toLocaleDateString(); txTimeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); } } } catch { /* ignore */ }
                        return (
                          <tr key={tx.id ?? tx.transactionId ?? txIdx} className="hover:bg-charcoal-700/30 transition-colors">
                            <td className="px-5 py-4">
                              <div className="font-semibold text-white text-sm">{isIncome ? 'Order Escrow Release' : 'Withdrawal Request'}</div>
                              <div className="text-xs text-cool-gray-400 mt-0.5">{tx.description}</div>
                              <div className="text-[10px] text-cool-gray-500 mt-1">ID: {tx.transactionId ?? '—'} · {txDateStr}{txTimeStr ? ` ${txTimeStr}` : ''}</div>
                            </td>
                            <td className="px-5 py-4"><span className={`px-2 py-0.5 rounded-md text-[10px] font-bold uppercase ${isIncome ? 'bg-green-950/60 text-green-300 border border-green-900/50' : 'bg-yellow-950/60 text-yellow-300 border border-yellow-900/50'}`}>{isIncome ? 'Income' : 'Withdrawal'}</span></td>
                            <td className="px-5 py-4 text-right"><div className={`font-bold ${isIncome ? 'text-green-400' : 'text-white'}`}>{isIncome ? '+' : '-'}{formatPrice(tx.amount)}</div></td>
                            <td className="px-5 py-4">
                              <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${tx.status === 'completed' ? 'bg-green-950/60 text-green-300 border border-green-900/50' : tx.status === 'pending' ? 'bg-yellow-950/60 text-yellow-300 border border-yellow-900/50 animate-pulse' : 'bg-red-950/60 text-red-300 border border-red-900/50'}`}>{tx.status}</span>
                              {tx.metadata?.adminNotes && <div className="text-cool-gray-400 text-[11px] mt-1 max-w-[150px] break-words">{tx.metadata.adminNotes}</div>}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
              {/* Payout Account Setup Modal */}
              {showAccountSetup && (
                <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-[100] p-4 backdrop-blur-sm">
                  <div className="bg-charcoal-800 border border-charcoal-700 rounded-2xl w-full max-w-md shadow-2xl p-6">
                    <div className="flex items-center justify-between mb-4 pb-3 border-b border-charcoal-700">
                      <div>
                        <h3 className="text-lg font-bold text-white">🏦 Payout Account</h3>
                        <p className="text-xs text-cool-gray-500 mt-0.5">Saved once — used for all future withdrawals</p>
                      </div>
                      <button type="button" onClick={() => setShowAccountSetup(false)} className="text-cool-gray-400 hover:text-white text-2xl leading-none">×</button>
                    </div>
                    <div className="space-y-4">
                      <div>
                        <label className="block text-xs font-bold text-cool-gray-400 uppercase tracking-wider mb-1">Bank Name *</label>
                        <input type="text" placeholder="e.g. Zenith Bank, GTBank, Access Bank" value={acctSetupBank}
                          onChange={e => setAcctSetupBank(e.target.value)}
                          className="w-full px-4 py-2.5 bg-charcoal-700 border border-charcoal-600 rounded-xl text-white outline-none focus:ring-2 focus:ring-purple-500 text-sm" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-cool-gray-400 uppercase tracking-wider mb-1">Account Name *</label>
                        <input type="text" placeholder="As it appears on your bank account" value={acctSetupName}
                          onChange={e => setAcctSetupName(e.target.value)}
                          className="w-full px-4 py-2.5 bg-charcoal-700 border border-charcoal-600 rounded-xl text-white outline-none focus:ring-2 focus:ring-purple-500 text-sm" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-cool-gray-400 uppercase tracking-wider mb-1">Account Number * <span className="normal-case font-normal text-cool-gray-500">(10 digits)</span></label>
                        <input type="text" placeholder="0123456789" value={acctSetupNumber}
                          onChange={e => setAcctSetupNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
                          className="w-full px-4 py-2.5 bg-charcoal-700 border border-charcoal-600 rounded-xl text-white outline-none focus:ring-2 focus:ring-purple-500 text-sm font-mono tracking-widest" />
                        <p className="text-[10px] text-cool-gray-600 mt-1">{acctSetupNumber.length}/10 digits</p>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-cool-gray-400 uppercase tracking-wider mb-1">Bank Code <span className="normal-case font-normal">(Optional)</span></label>
                        <input type="text" placeholder="e.g. 057 (Zenith), 058 (GTBank)" value={acctSetupCode}
                          onChange={e => setAcctSetupCode(e.target.value)}
                          className="w-full px-4 py-2.5 bg-charcoal-700 border border-charcoal-600 rounded-xl text-white outline-none focus:ring-2 focus:ring-purple-500 text-sm font-mono" />
                      </div>
                      {acctSetupMsg && (
                        <div className={`p-3 rounded-xl text-xs font-semibold border ${acctSetupMsg.type === 'success' ? 'bg-green-950/60 text-green-300 border-green-900/50' : 'bg-red-950/60 text-red-300 border-red-900/50'}`}>
                          {acctSetupMsg.text}
                        </div>
                      )}
                      <div className="grid grid-cols-2 gap-3 pt-1">
                        <button type="button" onClick={() => setShowAccountSetup(false)}
                          className="py-3 bg-charcoal-700 hover:bg-charcoal-600 text-cool-gray-300 font-semibold rounded-xl text-sm transition-colors cursor-pointer">
                          Cancel
                        </button>
                        <button type="button" onClick={handleSavePayoutAccount} disabled={isSavingAccount}
                          className="py-3 bg-purple-600 hover:bg-purple-500 active:bg-purple-700 text-white font-bold rounded-xl text-sm transition-colors cursor-pointer disabled:opacity-50">
                          {isSavingAccount ? 'Saving…' : '✓ Save Account'}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {showPayoutModal && (
                <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-[100] p-4 backdrop-blur-sm">
                  <div className="bg-charcoal-800 border border-charcoal-700 rounded-2xl w-full max-w-md shadow-2xl p-6">
                    <div className="flex items-center justify-between mb-4 pb-3 border-b border-charcoal-700">
                      <h3 className="text-lg font-bold text-white">Request Payout</h3>
                      <button type="button" onClick={() => setShowPayoutModal(false)} className="text-cool-gray-400 hover:text-white text-2xl leading-none transition-colors">×</button>
                    </div>
                    <form onSubmit={handlePayoutSubmit} className="space-y-4">
                      {/* Show saved account info */}
                      {savedPayoutAccount?.hasAccount && (
                        <div className="p-3 bg-charcoal-700/60 border border-charcoal-600/60 rounded-xl flex items-center justify-between gap-3">
                          <div>
                            <p className="text-xs text-cool-gray-400">Paying out to:</p>
                            <p className="text-sm font-bold text-white mt-0.5">{savedPayoutAccount.bankName}</p>
                            <p className="text-xs text-cool-gray-400">{savedPayoutAccount.accountName} · **** {savedPayoutAccount.accountNumber?.slice(-4)}</p>
                          </div>
                          <button type="button" onClick={() => { setShowPayoutModal(false); setShowAccountSetup(true); }}
                            className="text-xs text-purple-400 hover:text-purple-300 underline whitespace-nowrap">Change</button>
                        </div>
                      )}
                      <div>
                        <label className="block text-xs font-bold text-cool-gray-400 uppercase tracking-wider mb-1">Amount to Withdraw ($)</label>
                        <div className="flex gap-2">
                          <input type="number" step="0.01" min="0" placeholder="0.00" value={payoutAmount} onChange={e => setPayoutAmount(e.target.value)}
                            className="flex-1 px-4 py-2.5 bg-charcoal-700 border border-charcoal-600 rounded-xl text-white outline-none focus:ring-2 focus:ring-purple-500 text-sm font-semibold" />
                          <button type="button" onClick={() => setPayoutAmount(walletBalance.toFixed(2))}
                            className="px-3 py-2.5 bg-charcoal-600 hover:bg-charcoal-500 text-cool-gray-300 text-xs font-bold rounded-xl transition-colors whitespace-nowrap">
                            Use Max
                          </button>
                        </div>
                        <p className="text-[11px] text-cool-gray-500 mt-1">Available: {formatPrice(walletBalance)}</p>
                      </div>
                      {/* Only show bank fields if no saved account */}
                      {!savedPayoutAccount?.hasAccount && (
                        <>
                          <div>
                            <label className="block text-xs font-bold text-cool-gray-400 uppercase tracking-wider mb-1">Bank Name *</label>
                            <input type="text" placeholder="e.g. Zenith Bank" value={payoutBankName} onChange={e => setPayoutBankName(e.target.value)}
                              className="w-full px-4 py-2.5 bg-charcoal-700 border border-charcoal-600 rounded-xl text-white outline-none focus:ring-2 focus:ring-purple-500 text-sm" />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-cool-gray-400 uppercase tracking-wider mb-1">Account Holder Name *</label>
                            <input type="text" placeholder="Full name on account" value={payoutAccHolder} onChange={e => setPayoutAccHolder(e.target.value)}
                              className="w-full px-4 py-2.5 bg-charcoal-700 border border-charcoal-600 rounded-xl text-white outline-none focus:ring-2 focus:ring-purple-500 text-sm" />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-cool-gray-400 uppercase tracking-wider mb-1">Account Number *</label>
                            <input type="text" placeholder="10-digit account number" value={payoutAccNumber} onChange={e => setPayoutAccNumber(e.target.value)}
                              className="w-full px-4 py-2.5 bg-charcoal-700 border border-charcoal-600 rounded-xl text-white outline-none focus:ring-2 focus:ring-purple-500 text-sm font-mono" />
                          </div>
                        </>
                      )}
                      {payoutError   && <div className="p-3 bg-red-950/60 text-red-300 border border-red-900/50 rounded-xl text-xs font-semibold">{payoutError}</div>}
                      {payoutSuccess && <div className="p-3 bg-green-950/60 text-green-300 border border-green-900/50 rounded-xl text-xs font-semibold">{payoutSuccess}</div>}
                      <div className="grid grid-cols-2 gap-3 pt-2">
                        <button type="button" onClick={() => setShowPayoutModal(false)} className="py-2.5 bg-charcoal-700 hover:bg-charcoal-600 text-cool-gray-300 font-semibold rounded-xl text-sm min-h-11 transition-colors">Cancel</button>
                        <button type="submit" disabled={isSubmittingPayout} className="py-2.5 bg-purple-600 hover:bg-purple-500 text-white font-semibold rounded-xl text-sm min-h-11 disabled:opacity-50 transition-colors">{isSubmittingPayout ? 'Submitting…' : 'Submit Request'}</button>
                      </div>
                    </form>
                  </div>
                </div>
              )}
            </div>
          )}
          {activeTab === 'tickets' && (
            <div className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-4 sm:p-6 shadow-lg">
              <h2 className="text-2xl font-display font-bold text-white mb-6">Support Tickets</h2>
              <div className="space-y-4">
                {tickets.length === 0 && (
                  <div className="text-center py-12">
                    <div className="text-5xl mb-4">🎫</div>
                    <h3 className="text-lg font-bold text-white mb-2">No support tickets</h3>
                    <p className="text-sm text-cool-gray-400">If you or a customer needs help with an order, tickets will appear here.</p>
                  </div>
                )}
                {tickets.map((ticket) => (
                  <div key={ticket.id} className="border border-charcoal-700 bg-charcoal-900/50 rounded-xl p-4 flex flex-col md:flex-row justify-between md:items-center gap-4 hover:border-charcoal-600 transition-colors">
                    <div>
                      <div className="flex items-center gap-3 mb-1">
                        <h3 className="font-bold text-lg text-white">{ticket.subject}</h3>
                        <span className={`text-xs px-2 py-1 rounded-full font-bold uppercase tracking-wider ${
                          ticket.status === 'open' ? 'bg-green-950/60 text-green-400 border border-green-900/40' :
                          ticket.status === 'closed' ? 'bg-charcoal-700 text-cool-gray-400 border border-charcoal-600' :
                          'bg-blue-950/60 text-blue-400 border border-blue-900/40'
                        }`}>
                          {ticket.status}
                        </span>
                      </div>
                      <p className="text-sm text-cool-gray-400">Order: <span className="font-mono">{ticket.orderId}</span> • Ticket: <span className="font-mono">{ticket.ticketNumber}</span></p>
                      <p className="text-xs text-cool-gray-500 mt-1">Opened on {new Date(ticket.createdAt).toLocaleDateString()}</p>
                    </div>
                    <button onClick={() => router.push(`/dashboard/tickets/${ticket.id}`)} className="px-5 py-2.5 bg-purple-600 text-white rounded-xl hover:bg-purple-500 transition-colors font-semibold shadow-md">
                      Resolution Center
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* ── ARCHIVES TAB ── */}
          {activeTab === 'archives' && (
            <div className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-4 sm:p-6 shadow-lg space-y-6">
              {/* Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-charcoal-700">
                <div>
                  <h2 className="text-xl sm:text-2xl font-display font-bold text-white flex items-center gap-2">
                    <span>🗄️</span> Vendor Archives
                  </h2>
                  <p className="text-xs sm:text-sm text-cool-gray-400 mt-1">
                    Manage your hidden stories, feed posts, and inactive products. Restoring an item returns it to active public view.
                  </p>
                </div>
                <button
                  onClick={loadArchives}
                  disabled={loadingArchives}
                  className="self-start sm:self-auto px-4 py-2 bg-charcoal-700 hover:bg-charcoal-600 text-cool-gray-200 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5"
                >
                  <span className={loadingArchives ? 'animate-spin' : ''}>🔄</span>
                  Refresh
                </button>
              </div>

              {/* Status Message */}
              {archiveMsg && (
                <div
                  className={`p-3.5 rounded-xl text-xs font-medium border ${
                    archiveMsg.type === 'success'
                      ? 'bg-green-950/60 border-green-800/60 text-green-300'
                      : 'bg-red-950/60 border-red-800/60 text-red-300'
                  }`}
                >
                  {archiveMsg.text}
                </div>
              )}

              {/* Filter Tabs */}
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { id: 'all', label: 'All Items', count: archives.counts.total },
                  { id: 'stories', label: 'Stories', count: archives.counts.stories },
                  { id: 'posts', label: 'Feed Posts', count: archives.counts.posts },
                  { id: 'products', label: 'Products', count: archives.counts.products },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => setArchiveFilter(f.id as typeof archiveFilter)}
                    className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 ${
                      archiveFilter === f.id
                        ? 'bg-purple-600 text-white shadow-md'
                        : 'bg-charcoal-900/80 text-cool-gray-400 hover:text-white border border-charcoal-700'
                    }`}
                  >
                    <span>{f.label}</span>
                    <span
                      className={`text-[10px] px-1.5 py-0.5 rounded-full ${
                        archiveFilter === f.id
                          ? 'bg-purple-800 text-white'
                          : 'bg-charcoal-800 text-cool-gray-400'
                      }`}
                    >
                      {f.count}
                    </span>
                  </button>
                ))}
              </div>

              {/* Archive Items Grid */}
              {loadingArchives ? (
                <div className="flex flex-col items-center justify-center py-16 gap-3">
                  <div className="w-8 h-8 border-3 border-purple-500 border-t-transparent rounded-full animate-spin" />
                  <p className="text-xs text-cool-gray-400">Loading your archives...</p>
                </div>
              ) : (() => {
                const filteredItems: ArchiveItem[] = [
                  ...(archiveFilter === 'all' || archiveFilter === 'stories' ? archives.stories : []),
                  ...(archiveFilter === 'all' || archiveFilter === 'posts' ? archives.posts : []),
                  ...(archiveFilter === 'all' || archiveFilter === 'products' ? archives.products : []),
                ];

                if (filteredItems.length === 0) {
                  return (
                    <div className="text-center py-16 border border-dashed border-charcoal-700 rounded-2xl p-6">
                      <span className="text-5xl block mb-3">📦</span>
                      <h3 className="text-base font-bold text-white mb-1">
                        No archived {archiveFilter !== 'all' ? archiveFilter : 'items'}
                      </h3>
                      <p className="text-xs text-cool-gray-400 max-w-md mx-auto">
                        When you archive stories, posts, or products from your store, they are safely preserved here and can be restored back to your catalog at any time.
                      </p>
                    </div>
                  );
                }

                return (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {filteredItems.map((item) => (
                      <div
                        key={`${item.itemType}-${item.id}`}
                        className="bg-charcoal-900/70 border border-charcoal-700 rounded-xl overflow-hidden hover:border-charcoal-600 transition-all flex flex-col justify-between"
                      >
                        {/* Media Preview */}
                        <div className="relative aspect-video w-full bg-charcoal-950 flex items-center justify-center overflow-hidden">
                          {item.thumbnail ? (
                            <Image
                              src={item.thumbnail}
                              alt={item.title}
                              fill
                              className="object-cover"
                            />
                          ) : (
                            <div className="text-4xl text-cool-gray-600">
                              {item.itemType === 'story' ? '📱' : item.itemType === 'post' ? '🖼️' : '🛍️'}
                            </div>
                          )}
                          <span
                            className={`absolute top-2.5 left-2.5 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                              item.itemType === 'story'
                                ? 'bg-pink-950/80 text-pink-300 border border-pink-700/50'
                                : item.itemType === 'post'
                                ? 'bg-blue-950/80 text-blue-300 border border-blue-700/50'
                                : 'bg-gold-950/80 text-gold-300 border border-gold-700/50'
                            }`}
                          >
                            {item.itemType}
                          </span>
                        </div>

                        {/* Card Info */}
                        <div className="p-4 flex-1 flex flex-col justify-between">
                          <div>
                            <h4 className="text-sm font-bold text-white line-clamp-1 mb-1">
                              {item.title}
                            </h4>
                            <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-cool-gray-400 mb-3">
                              {item.itemType === 'product' && item.price !== undefined && (
                                <span className="font-semibold text-gold-400">
                                  {formatPrice(item.price)}
                                </span>
                              )}
                              {item.itemType === 'story' && item.viewsCount !== undefined && (
                                <span>👁️ {item.viewsCount} views</span>
                              )}
                              {item.itemType === 'post' && item.likesCount !== undefined && (
                                <span>❤️ {item.likesCount} likes</span>
                              )}
                              {item.createdAt && (
                                <span>
                                  {new Date(item.createdAt).toLocaleDateString([], {
                                    month: 'short',
                                    day: 'numeric',
                                    year: 'numeric',
                                  })}
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Action Buttons */}
                          <div className="pt-3 border-t border-charcoal-800 flex items-center justify-between gap-2">
                            <button
                              onClick={() => handleArchiveAction(item.itemType, item.id, 'restore')}
                              disabled={archiveActionLoading === item.id}
                              className="flex-1 py-1.5 px-3 bg-purple-600/90 hover:bg-purple-600 disabled:opacity-50 text-white rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
                            >
                              {archiveActionLoading === item.id ? (
                                <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                              ) : (
                                <>
                                  <span>↩️</span>
                                  <span>Restore</span>
                                </>
                              )}
                            </button>
                            <button
                              onClick={() => handleArchiveAction(item.itemType, item.id, 'delete')}
                              disabled={archiveActionLoading === item.id}
                              className="py-1.5 px-3 bg-red-950/40 hover:bg-red-900/60 border border-red-800/40 text-red-300 rounded-lg text-xs font-semibold transition-colors"
                              title="Delete permanently"
                            >
                              🗑️
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      </main>

      {/* Ticket Modal */}
      {ticketModal.isOpen && (
        <div className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-[200] backdrop-blur-sm">
          <div className="bg-charcoal-800 border border-charcoal-700 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl">
            <div className="p-6 border-b border-charcoal-700 flex justify-between items-center">
              <h3 className="text-xl font-bold text-white">Open Support Ticket</h3>
              <button onClick={() => setTicketModal(prev => ({ ...prev, isOpen: false }))} className="text-cool-gray-400 hover:text-white text-2xl leading-none">×</button>
            </div>
            <form onSubmit={handleCreateTicket} className="p-6 space-y-4">
              <p className="text-sm text-cool-gray-400 mb-4">Opening a ticket for order <span className="font-mono font-bold text-white">{ticketModal.orderId}</span></p>
              
              <div>
                <label className="block text-sm font-semibold text-cool-gray-300 mb-2">Subject</label>
                <input
                  required
                  type="text"
                  value={ticketModal.subject}
                  onChange={e => setTicketModal(prev => ({ ...prev, subject: e.target.value }))}
                  placeholder="What is the issue about?"
                  className="w-full px-4 py-3 bg-charcoal-700 border border-charcoal-600 rounded-xl text-white outline-none focus:ring-2 focus:ring-purple-500 text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-semibold text-cool-gray-300 mb-2">Message</label>
                <textarea
                  required
                  rows={4}
                  value={ticketModal.message}
                  onChange={e => setTicketModal(prev => ({ ...prev, message: e.target.value }))}
                  placeholder="Describe the issue in detail..."
                  className="w-full px-4 py-3 bg-charcoal-700 border border-charcoal-600 rounded-xl text-white outline-none focus:ring-2 focus:ring-purple-500 text-sm resize-none"
                />
              </div>
              <div className="pt-2 flex justify-end gap-3">
                <button type="button" onClick={() => setTicketModal(prev => ({ ...prev, isOpen: false }))} className="px-5 py-2.5 bg-charcoal-700 text-cool-gray-300 font-semibold hover:bg-charcoal-600 rounded-xl transition-colors">
                  Cancel
                </button>
                <button type="submit" disabled={ticketModal.loading} className="px-5 py-2.5 bg-purple-600 text-white font-bold rounded-xl hover:bg-purple-500 disabled:opacity-60 transition-colors">
                  {ticketModal.loading ? 'Submitting...' : 'Submit Ticket'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
