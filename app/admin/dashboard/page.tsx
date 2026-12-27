'use client';

import { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';

interface PendingPayoutItem {
  id: string;
  transactionId: string;
  amount: number;
  status: string;
  createdAt: string;
  user?: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    role: string;
    storeName?: string | null;
  } | null;
  metadata?: {
    bankName?: string;
    accountNumber?: string;
    accountHolderName?: string;
  };
}

interface PendingEscrowItem {
  id: string;
  transactionId: string;
  type: string;
  amount: number;
  orderId?: string;
  description: string;
  holdReady?: boolean;
  holdRemainingMs?: number | null;
  escrowHoldHours?: number;
  toUser?: {
    firstName: string;
    lastName: string;
    storeName?: string | null;
  } | null;
  fromUser?: {
    firstName: string;
    lastName: string;
  } | null;
}

interface StatsData {
  users: {
    total: number;
    customers: number;
    vendors: number;
    brands: number;
    logistics: number;
    admins: number;
    suspended: number;
    newToday: number;
    growthPercent: number;
  };
  pending: {
    approvals: number;
    tickets: number;
    escrow: number;
    payouts: number;
  };
  financials: {
    totalRevenue: number;
    monthRevenue: number;
    pendingEscrow: number;
    commissionEarned: number;  // platform gross (10% buyer + 10% seller)
    paymentFees: number;       // ~1.4% Flutterwave fee absorbed by platform
    stripeFees: number;        // backward compat alias
    netRevenue: number;        // platform gross − payment fees
  };
  charts: {
    weeklySignups: { date: string; count: number }[];
    courierBreakdown: { id: string; name: string; icon: string; price: number; count: number }[];
  };
}

export default function AdminDashboard() {
  const [stats, setStats] = useState<StatsData | null>(null);
  const [pendingPayouts, setPendingPayouts] = useState<PendingPayoutItem[]>([]);
  const [pendingEscrows, setPendingEscrows] = useState<PendingEscrowItem[]>([]);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [actionToast, setActionToast] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [lastRefresh, setLastRefresh] = useState<Date>(new Date());

  const showActionToast = (type: 'success' | 'error', msg: string) => {
    setActionToast({ type, msg });
    setTimeout(() => setActionToast(null), 4500);
  };

  const fetchDashboardData = useCallback(async () => {
    try {
      const token = typeof window !== 'undefined' ? localStorage.getItem('adminToken') : null;
      const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {};
      const [statsRes, payoutsRes, escrowRes] = await Promise.all([
        fetch('/api/admin/stats', { headers, cache: 'no-store' }),
        fetch('/api/admin/payouts?status=pending', { headers, cache: 'no-store' }),
        fetch('/api/admin/escrow?status=pending&limit=10', { headers, cache: 'no-store' }),
      ]);
      if (!statsRes.ok) throw new Error('Failed to fetch stats');
      const [statsJson, payoutsJson, escrowJson] = await Promise.all([
        statsRes.json(),
        payoutsRes.ok ? payoutsRes.json() : Promise.resolve(null),
        escrowRes.ok ? escrowRes.json() : Promise.resolve(null),
      ]);
      setStats(statsJson.data);
      setPendingPayouts(payoutsJson?.data?.payouts ?? []);
      setPendingEscrows(escrowJson?.data?.transactions ?? []);
      setLastRefresh(new Date());
    } catch {
      setError('Failed to load dashboard stats.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboardData();
    const interval = setInterval(fetchDashboardData, 60_000); // auto-refresh every minute
    return () => clearInterval(interval);
  }, [fetchDashboardData]);

  const handleQuickApprovePayout = async (payout: PendingPayoutItem, action: 'approve' | 'reject') => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('adminToken') : null;
    setProcessingId(payout.id);
    try {
      const res = await fetch('/api/admin/payouts', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          payoutId: payout.id,
          action,
          notes: action === 'approve' ? 'Approved via Admin Dashboard' : 'Rejected from Admin Dashboard',
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'Payout action failed');
      }
      showActionToast(
        'success',
        action === 'approve'
          ? `Payout of $${payout.amount.toFixed(2)} approved & processed!`
          : 'Payout request rejected.'
      );
      await fetchDashboardData();
    } catch (err) {
      showActionToast('error', err instanceof Error ? err.message : 'Failed to process payout');
    } finally {
      setProcessingId(null);
    }
  };

  const handleQuickReleaseEscrow = async (tx: PendingEscrowItem) => {
    const token = typeof window !== 'undefined' ? localStorage.getItem('adminToken') : null;
    setProcessingId(tx.id);
    try {
      const res = await fetch('/api/admin/escrow', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          transactionId: tx.id,
          action: 'release',
          releaseImmediately: true,
          reason: 'Released via Admin Dashboard',
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'Escrow release failed');
      }
      showActionToast('success', json.message || 'Escrow released to seller available balance!');
      await fetchDashboardData();
    } catch (err) {
      showActionToast('error', err instanceof Error ? err.message : 'Failed to release escrow');
    } finally {
      setProcessingId(null);
    }
  };

  const fmt = (n: number) => n?.toLocaleString() ?? '—';
  const fmtMoney = (n: number) => n != null ? `$${n.toLocaleString(undefined, { minimumFractionDigits: 0 })}` : '—';

  const maxWeekly = stats ? Math.max(...stats.charts.weeklySignups.map(d => d.count), 1) : 1;

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-gold-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-cool-gray-400">Loading dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 max-w-7xl mx-auto">
      {actionToast && (
        <div
          className={`fixed top-4 right-4 z-50 border px-5 py-3 rounded-xl shadow-2xl text-sm font-semibold backdrop-blur-sm ${
            actionToast.type === 'success'
              ? 'bg-emerald-950/90 border-emerald-500 text-emerald-200'
              : 'bg-red-950/90 border-red-500 text-red-200'
          }`}
        >
          {actionToast.msg}
        </div>
      )}

      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
        <div>
          <h1 className="text-2xl font-bold text-white">Platform Overview</h1>
          <p className="text-cool-gray-400 text-sm mt-1">
            Live data · Last updated {lastRefresh.toLocaleTimeString()}
          </p>
        </div>
        <button
          onClick={() => { setLoading(true); fetchDashboardData(); }}
          className="flex items-center gap-2 px-4 py-2 bg-charcoal-700 hover:bg-charcoal-600 text-white text-sm font-medium rounded-lg transition-colors border border-charcoal-600"
        >
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
          </svg>
          Refresh
        </button>
      </div>

      {error && (
        <div className="mb-6 p-4 bg-red-900/20 border border-red-700 rounded-xl text-red-300 text-sm">{error}</div>
      )}

      {/* KPI Cards Row 1 */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {/* Total Revenue */}
        <div className="bg-gold-600 rounded-xl p-5 text-white col-span-1">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-white/20 rounded-lg flex items-center justify-center">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <span className="text-xs bg-white/20 px-2 py-0.5 rounded-full">
              {stats?.users.growthPercent != null
                ? `${stats.users.growthPercent >= 0 ? '+' : ''}${stats.users.growthPercent}%`
                : ''}
            </span>
          </div>
          <div className="text-2xl font-bold">{fmtMoney(stats?.financials.totalRevenue ?? 0)}</div>
          <div className="text-xs mt-1 text-white/80">Total Revenue</div>
        </div>

        {/* This Month */}
        <div className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-5">
          <div className="w-10 h-10 bg-green-900/40 rounded-lg flex items-center justify-center mb-3">
            <svg className="w-5 h-5 text-green-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
            </svg>
          </div>
          <div className="text-2xl font-bold text-white">{fmtMoney(stats?.financials.monthRevenue ?? 0)}</div>
          <div className="text-xs text-cool-gray-400 mt-1">This Month</div>
        </div>

        {/* Platform Commission */}
        <div className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-5">
          <div className="w-10 h-10 bg-purple-900/40 rounded-lg flex items-center justify-center mb-3">
            <svg className="w-5 h-5 text-purple-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 14l6-6m-5.5.5h.01m4.99 5h.01M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16l3.5-2 3.5 2 3.5-2 3.5 2z" />
            </svg>
          </div>
          <div className="text-2xl font-bold text-white">{fmtMoney(stats?.financials.commissionEarned ?? 0)}</div>
          <div className="text-xs text-cool-gray-400 mt-1">Platform Fees (10% Buyer + 10% Seller)</div>
          {/* Payment fee breakdown */}
          <div className="mt-3 pt-3 border-t border-charcoal-700 space-y-1">
            <div className="flex justify-between text-xs">
              <span className="text-cool-gray-500">Payment fees (FLW ~1.4%)</span>
              <span className="text-red-400">−{fmtMoney(stats?.financials.paymentFees ?? stats?.financials.stripeFees ?? 0)}</span>
            </div>
            <div className="flex justify-between text-xs">
              <span className="text-cool-gray-400 font-medium">Net to platform</span>
              <span className="text-green-400 font-bold">{fmtMoney(stats?.financials.netRevenue ?? 0)}</span>
            </div>
          </div>
        </div>

        {/* Pending Escrow */}
        <div className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-5">
          <div className="flex items-center justify-between mb-3">
            <div className="w-10 h-10 bg-yellow-900/40 rounded-lg flex items-center justify-center">
              <svg className="w-5 h-5 text-yellow-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
            </div>
            {(stats?.pending.escrow ?? 0) > 0 && (
              <Link href="/admin/escrow" className="text-xs text-gold-500 hover:text-gold-400 font-medium">Review →</Link>
            )}
          </div>
          <div className="text-2xl font-bold text-white">{fmtMoney(stats?.financials.pendingEscrow ?? 0)}</div>
          <div className="text-xs text-cool-gray-400 mt-1">Pending Escrow</div>
        </div>
      </div>

      {/* User Stats + Pending Actions Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        {/* User Breakdown */}
        <div className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-5 lg:col-span-2">
          <div className="flex items-center justify-between mb-5">
            <h2 className="text-base font-bold text-white">User Breakdown</h2>
            <Link href="/admin/users" className="text-xs text-gold-500 hover:text-gold-400 font-medium">Manage →</Link>
          </div>
          <div className="grid grid-cols-3 gap-3 mb-4">
            <div className="bg-charcoal-700 rounded-lg p-3 text-center">
              <div className="text-xl font-bold text-white">{fmt(stats?.users.total ?? 0)}</div>
              <div className="text-xs text-cool-gray-400 mt-0.5">Total Users</div>
            </div>
            <div className="bg-blue-900/30 rounded-lg p-3 text-center">
              <div className="text-xl font-bold text-blue-300">{fmt(stats?.users.customers ?? 0)}</div>
              <div className="text-xs text-blue-400/80 mt-0.5">Customers</div>
            </div>
            <div className="bg-purple-900/30 rounded-lg p-3 text-center">
              <div className="text-xl font-bold text-purple-300">{fmt(stats?.users.vendors ?? 0)}</div>
              <div className="text-xs text-purple-400/80 mt-0.5">Vendors</div>
            </div>
            <div className="bg-gold-900/30 rounded-lg p-3 text-center">
              <div className="text-xl font-bold text-gold-400">{fmt(stats?.users.brands ?? 0)}</div>
              <div className="text-xs text-gold-500/80 mt-0.5">Brands</div>
            </div>
            <div className="bg-green-900/30 rounded-lg p-3 text-center">
              <div className="text-xl font-bold text-green-300">{fmt(stats?.users.logistics ?? 0)}</div>
              <div className="text-xs text-green-400/80 mt-0.5">Logistics</div>
            </div>
            <div className="bg-red-900/30 rounded-lg p-3 text-center">
              <div className="text-xl font-bold text-red-300">{fmt(stats?.users.suspended ?? 0)}</div>
              <div className="text-xs text-red-400/80 mt-0.5">Suspended</div>
            </div>
          </div>
          <div className="flex items-center gap-2 pt-3 border-t border-charcoal-700">
            <div className="w-2 h-2 bg-green-400 rounded-full animate-pulse" />
            <span className="text-xs text-cool-gray-400">
              <span className="text-green-400 font-semibold">{fmt(stats?.users.newToday ?? 0)}</span> new users today
            </span>
          </div>
        </div>

        {/* Pending Actions */}
        <div className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-5">
          <h2 className="text-base font-bold text-white mb-5">Pending Actions</h2>
          <div className="space-y-3">
            <Link href="/admin/approvals" className="flex items-center justify-between p-3 bg-charcoal-700 hover:bg-charcoal-600 rounded-lg transition-colors group">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-yellow-900/40 rounded-lg flex items-center justify-center">
                  <svg className="w-4 h-4 text-yellow-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <span className="text-sm text-white">Applications</span>
              </div>
              <div className="flex items-center gap-2">
                {(stats?.pending.approvals ?? 0) > 0 && (
                  <span className="bg-yellow-500 text-charcoal-900 text-xs font-bold px-2 py-0.5 rounded-full">
                    {stats?.pending.approvals}
                  </span>
                )}
                <svg className="w-4 h-4 text-cool-gray-500 group-hover:text-white transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </div>
            </Link>
            <Link href="/admin/support" className="flex items-center justify-between p-3 bg-charcoal-700 hover:bg-charcoal-600 rounded-lg transition-colors group">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-red-900/40 rounded-lg flex items-center justify-center">
                  <svg className="w-4 h-4 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z" />
                  </svg>
                </div>
                <span className="text-sm text-white">Support Tickets</span>
              </div>
              <div className="flex items-center gap-2">
                {(stats?.pending.tickets ?? 0) > 0 && (
                  <span className="bg-red-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">
                    {stats?.pending.tickets}
                  </span>
                )}
                <svg className="w-4 h-4 text-cool-gray-500 group-hover:text-white transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </div>
            </Link>
            <Link href="/admin/payouts" className="flex items-center justify-between p-3 bg-charcoal-700 hover:bg-charcoal-600 rounded-lg transition-colors group">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-emerald-900/40 rounded-lg flex items-center justify-center">
                  <svg className="w-4 h-4 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <span className="text-sm text-white">Payout Approvals</span>
              </div>
              <div className="flex items-center gap-2">
                {(stats?.pending.payouts ?? 0) > 0 && (
                  <span className="bg-emerald-500 text-charcoal-950 text-xs font-bold px-2 py-0.5 rounded-full">
                    {stats?.pending.payouts}
                  </span>
                )}
                <svg className="w-4 h-4 text-cool-gray-500 group-hover:text-white transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </div>
            </Link>
            <Link href="/admin/escrow" className="flex items-center justify-between p-3 bg-charcoal-700 hover:bg-charcoal-600 rounded-lg transition-colors group">
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 bg-blue-900/40 rounded-lg flex items-center justify-center">
                  <svg className="w-4 h-4 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 9V7a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2m2 4h10a2 2 0 002-2v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6a2 2 0 002 2zm7-5a2 2 0 11-4 0 2 2 0 014 0z" />
                  </svg>
                </div>
                <span className="text-sm text-white">Escrow Releases</span>
              </div>
              <div className="flex items-center gap-2">
                {(stats?.pending.escrow ?? 0) > 0 && (
                  <span className="bg-blue-500 text-white text-xs font-bold px-2 py-0.5 rounded-full">
                    {stats?.pending.escrow}
                  </span>
                )}
                <svg className="w-4 h-4 text-cool-gray-500 group-hover:text-white transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                </svg>
              </div>
            </Link>
          </div>
        </div>
      </div>

      {/* One-Click Payout Approvals & Escrow Releases */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
        {/* Pending Withdrawal / Payout Approvals */}
        <div className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <span>💸</span> Payout Approvals
              </h2>
              <p className="text-xs text-cool-gray-400 mt-0.5">
                Approve &amp; disburse vendor, brand, and driver withdrawals in one click
              </p>
            </div>
            <Link href="/admin/payouts" className="text-xs text-gold-500 hover:text-gold-400 font-medium whitespace-nowrap">
              All Payouts →
            </Link>
          </div>

          {pendingPayouts.length === 0 ? (
            <div className="py-8 text-center bg-charcoal-900/40 border border-charcoal-700/60 rounded-xl">
              <p className="text-sm text-cool-gray-300 font-medium">No pending payout requests</p>
              <p className="text-xs text-cool-gray-500 mt-1">New requests appear here for instant 1-click approval</p>
            </div>
          ) : (
            <div className="space-y-3">
              {pendingPayouts.slice(0, 5).map((p) => {
                const displayName = p.user?.storeName || (p.user ? `${p.user.firstName} ${p.user.lastName}`.trim() : 'Recipient');
                const ngnAmount = Math.round(p.amount * 1600).toLocaleString();
                const isBusy = processingId === p.id;
                return (
                  <div
                    key={p.id}
                    className="p-3.5 bg-charcoal-900/60 border border-charcoal-700 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-white truncate">{displayName}</span>
                        {p.user?.role && (
                          <span className="px-2 py-0.5 text-[10px] font-bold uppercase rounded-full bg-gold-900/40 text-gold-300 border border-gold-800/40">
                            {p.user.role}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-cool-gray-400 mt-0.5 truncate">
                        {p.metadata?.bankName || 'Bank'} · {p.metadata?.accountNumber || '—'} · {p.metadata?.accountHolderName || ''}
                      </p>
                      <p className="text-xs font-bold text-emerald-400 mt-1">
                        ${p.amount.toFixed(2)} <span className="text-cool-gray-500 font-normal">(≈ ₦{ngnAmount})</span>
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleQuickApprovePayout(p, 'approve')}
                        className="px-3.5 py-2 bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
                      >
                        {isBusy ? 'Processing…' : '⚡ Approve & Pay'}
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleQuickApprovePayout(p, 'reject')}
                        className="px-2.5 py-2 border border-red-900/60 text-red-400 hover:bg-red-950/40 text-xs font-semibold rounded-lg transition-colors disabled:opacity-50"
                        title="Reject payout request"
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Post-Escrow Holding Releases */}
        <div className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-5">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <span>🔒</span> Escrow Releases (36h Hold)
              </h2>
              <p className="text-xs text-cool-gray-400 mt-0.5">
                Release held order funds to seller balances after the 36-hour escrow holding timeframe
              </p>
            </div>
            <Link href="/admin/escrow" className="text-xs text-gold-500 hover:text-gold-400 font-medium whitespace-nowrap">
              Escrow Console →
            </Link>
          </div>

          {pendingEscrows.length === 0 ? (
            <div className="py-8 text-center bg-charcoal-900/40 border border-charcoal-700/60 rounded-xl">
              <p className="text-sm text-cool-gray-300 font-medium">No held escrow balances awaiting release</p>
              <p className="text-xs text-cool-gray-500 mt-1">Matured escrows automatically credit seller balances after 36h</p>
            </div>
          ) : (
            <div className="space-y-3">
              {pendingEscrows.slice(0, 5).map((tx) => {
                const sellerLabel = tx.toUser?.storeName || (tx.toUser ? `${tx.toUser.firstName} ${tx.toUser.lastName}`.trim() : null);
                const hrsLeft = tx.holdRemainingMs ? Math.ceil(tx.holdRemainingMs / (60 * 60 * 1000)) : 0;
                const isBusy = processingId === tx.id;
                return (
                  <div
                    key={tx.id}
                    className="p-3.5 bg-charcoal-900/60 border border-charcoal-700 rounded-xl flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-mono font-bold text-white">{tx.orderId || tx.transactionId}</span>
                        <span
                          className={`px-2 py-0.5 text-[10px] font-bold rounded-full ${
                            tx.holdReady
                              ? 'bg-emerald-950/60 text-emerald-300 border border-emerald-800/50'
                              : 'bg-amber-950/60 text-amber-300 border border-amber-800/50'
                          }`}
                        >
                          {tx.holdReady ? '✓ Hold Complete — Ready' : `⏳ ${hrsLeft}h hold left`}
                        </span>
                      </div>
                      <p className="text-xs text-cool-gray-400 mt-0.5 truncate">
                        {sellerLabel ? `Seller: ${sellerLabel}` : tx.description}
                      </p>
                      <p className="text-xs font-bold text-gold-400 mt-1">${tx.amount.toFixed(2)}</p>
                    </div>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleQuickReleaseEscrow(tx)}
                      className="px-3.5 py-2 bg-gold-600 hover:bg-gold-500 text-charcoal-950 text-xs font-bold rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      {isBusy ? 'Releasing…' : tx.holdReady ? '✓ Approve Release' : '⚡ Release Now'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Weekly Signups Chart */}
      <div className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-5 mb-6">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-base font-bold text-white">New Signups — Last 7 Days</h2>
            <p className="text-xs text-cool-gray-400 mt-0.5">
              Total: {stats?.charts.weeklySignups.reduce((s, d) => s + d.count, 0) ?? 0} new users
            </p>
          </div>
        </div>
        <div className="flex items-end gap-2 h-32">
          {stats?.charts.weeklySignups.map((day, i) => {
            const pct = Math.round((day.count / maxWeekly) * 100);
            const label = new Date(day.date).toLocaleDateString('en', { weekday: 'short' });
            return (
              <div key={i} className="flex-1 flex flex-col items-center gap-1 group">
                <span className="text-xs text-cool-gray-500 group-hover:text-white transition-colors opacity-0 group-hover:opacity-100">
                  {day.count}
                </span>
                <div className="w-full relative flex items-end" style={{ height: '80px' }}>
                  <div
                    className="w-full bg-gold-600 hover:bg-gold-500 rounded-t transition-all cursor-default"
                    style={{ height: `${Math.max(pct, 4)}%`, minHeight: '4px' }}
                    title={`${label}: ${day.count} signups`}
                  />
                </div>
                <span className="text-xs text-cool-gray-500">{label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Delivery Overview */}
      <div className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-5 mb-6">
        <div className="flex items-center justify-between mb-5">
          <div>
            <h2 className="text-base font-bold text-white">🚚 Delivery Overview</h2>
            <p className="text-xs text-cool-gray-400 mt-0.5">Courier usage breakdown across all orders</p>
          </div>
          <Link href="/admin/orders" className="text-xs text-gold-500 hover:text-gold-400 font-medium">All Orders →</Link>
        </div>
        <div className="space-y-3">
          {(stats?.charts.courierBreakdown ?? []).length === 0 ? (
            <p className="text-sm text-cool-gray-500 py-4 text-center">No orders placed yet.</p>
          ) : (() => {
            const maxOrders = Math.max(...(stats?.charts.courierBreakdown ?? []).map(c => c.count), 1);
            return (stats?.charts.courierBreakdown ?? []).map(courier => {
              const pct = Math.round((courier.count / maxOrders) * 100);
              const colors = ['bg-blue-500','bg-green-500','bg-gold-500','bg-orange-500','bg-red-500','bg-purple-500'];
              const idx    = (stats?.charts.courierBreakdown ?? []).indexOf(courier) % colors.length;
              return (
                <div key={courier.id} className="flex items-center gap-3">
                  <span className="text-xl w-7 text-center select-none shrink-0">{courier.icon}</span>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-medium text-white truncate">{courier.name}</span>
                      <div className="flex items-center gap-2 shrink-0 ml-2">
                        <span className="text-xs text-cool-gray-400">{courier.count} orders</span>
                        <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                          courier.price === 0 ? 'bg-green-900/50 text-green-400' : 'bg-charcoal-700 text-gold-400'
                        }`}>
                          {courier.price === 0 ? 'FREE' : `$${courier.price}`}
                        </span>
                      </div>
                    </div>
                    <div className="h-1.5 bg-charcoal-700 rounded-full overflow-hidden">
                      <div className={`h-full ${colors[idx]} rounded-full transition-all`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                  <Link
                    href={`/admin/orders?courier=${courier.id}`}
                    className="shrink-0 text-[10px] text-cool-gray-500 hover:text-gold-400 transition-colors"
                  >
                    →
                  </Link>
                </div>
              );
            });
          })()}
        </div>
      </div>

      {/* Quick Action Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {[
          { href: '/admin/users', icon: '👥', label: 'Users', sub: 'Manage accounts' },
          { href: '/admin/approvals', icon: '✅', label: 'Approvals', sub: 'Review applications' },
          { href: '/admin/payouts', icon: '💸', label: 'Payouts', sub: 'Approve & pay sellers' },
          { href: '/admin/transactions', icon: '💳', label: 'Transactions', sub: 'View all payments' },
          { href: '/admin/orders', icon: '📦', label: 'Orders', sub: 'Track orders' },
          { href: '/admin/escrow', icon: '🔒', label: 'Escrow', sub: 'Approve releases' },
          { href: '/admin/support', icon: '💬', label: 'Support', sub: 'Help customers' },
          { href: '/admin/settings', icon: '⚙️', label: 'Settings', sub: 'Configure platform' },
        ].map(({ href, icon, label, sub }) => (
          <Link
            key={href}
            href={href}
            className="p-4 bg-charcoal-800 border border-charcoal-700 rounded-xl hover:border-gold-600 hover:bg-charcoal-750 transition-all text-center group"
          >
            <span className="text-3xl mb-2 block">{icon}</span>
            <div className="text-sm font-semibold text-white group-hover:text-gold-400 transition-colors">{label}</div>
            <div className="text-xs text-cool-gray-500 mt-0.5">{sub}</div>
          </Link>
        ))}
      </div>
    </div>
  );
}
