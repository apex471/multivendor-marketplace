'use client';

import { useState, useEffect, useMemo } from 'react';
import { getAuthToken, getStoredUser, storeUser } from '@/lib/api/auth';

export interface PayoutAccountInfo {
  hasAccount: boolean;
  bankName: string | null;
  accountNumber: string | null;
  accountName: string | null;
  bankCode: string | null;
  isVerified?: boolean;
}

interface BankItem {
  code: string;
  name: string;
}

interface PayoutAccountManagerProps {
  /** Initial saved account passed from parent if already loaded */
  initialAccount?: PayoutAccountInfo | null;
  /** 'dark' matches Brand/Vendor dashboards; 'adaptive' matches light/dark settings pages */
  variant?: 'dark' | 'adaptive';
  /** Accent palette matching Brand ('gold') or Vendor ('purple') */
  accent?: 'gold' | 'purple';
  /** Optional title override */
  title?: string;
  /** Optional subtitle override */
  subtitle?: string;
  /** Called immediately after save succeeds */
  onSaved?: (account: PayoutAccountInfo) => void;
  /** Called immediately after delete succeeds */
  onRemoved?: () => void;
  /** Optional cancel callback (renders Cancel button inside modals) */
  onCancel?: () => void;
}

/**
 * Shared bank account setup & NUBAN verification component for Brand Owners and Vendors.
 * Fetches the Nigerian bank directory, supports live search + account name resolution via
 * Flutterwave (/api/withdraw/verify-bank), and persists to /api/user/payout-account.
 */
export default function PayoutAccountManager({
  initialAccount = null,
  variant = 'dark',
  accent = 'gold',
  title = 'Payout Bank Account',
  subtitle = 'Add your bank account to receive payouts from completed sales and escrow releases.',
  onSaved,
  onRemoved,
  onCancel,
}: PayoutAccountManagerProps) {
  const [banks, setBanks] = useState<BankItem[]>([]);
  const [loadingBanks, setLoadingBanks] = useState(true);
  const [bankFilter, setBankFilter] = useState('');

  const [bankCode, setBankCode] = useState(initialAccount?.bankCode || '');
  const [bankName, setBankName] = useState(initialAccount?.bankName || '');
  const [accountNumber, setAccountNumber] = useState(initialAccount?.accountNumber || '');
  const [accountName, setAccountName] = useState(initialAccount?.accountName || '');
  const [isVerified, setIsVerified] = useState(
    Boolean(initialAccount?.isVerified || (initialAccount?.accountName && initialAccount?.bankCode && initialAccount?.accountNumber))
  );

  const [verifying, setVerifying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [hasExistingAccount, setHasExistingAccount] = useState(Boolean(initialAccount?.hasAccount));
  const [statusMsg, setStatusMsg] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);

  // Sync if parent passes refreshed initialAccount
  useEffect(() => {
    if (!initialAccount) return;
    setHasExistingAccount(Boolean(initialAccount.hasAccount));
    if (initialAccount.bankCode) setBankCode(initialAccount.bankCode);
    if (initialAccount.bankName) setBankName(initialAccount.bankName);
    if (initialAccount.accountNumber) setAccountNumber(initialAccount.accountNumber);
    if (initialAccount.accountName) setAccountName(initialAccount.accountName);
    if (initialAccount.hasAccount) {
      setIsVerified(Boolean(initialAccount.isVerified || initialAccount.accountName));
    }
  }, [initialAccount]);

  // Load saved payout account on mount if parent didn't pass one
  useEffect(() => {
    if (initialAccount) return;
    const token = getAuthToken();
    if (!token) return;
    fetch('/api/user/payout-account', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then((r) => r.json())
      .then((json) => {
        if (json.success && json.data) {
          const d = json.data;
          setHasExistingAccount(Boolean(d.hasPayoutAccount));
          if (d.bankCode) setBankCode(d.bankCode);
          if (d.bankName) setBankName(d.bankName);
          if (d.accountNumber) setAccountNumber(d.accountNumber);
          if (d.accountName) setAccountName(d.accountName);
          if (d.hasPayoutAccount) setIsVerified(Boolean(d.isVerified || d.accountName));
        }
      })
      .catch(() => {});
  }, [initialAccount]);

  // Fetch Nigerian bank directory
  useEffect(() => {
    let active = true;
    setLoadingBanks(true);
    fetch('/api/withdraw/banks')
      .then((r) => r.json())
      .then((json) => {
        if (active && json.success && Array.isArray(json.data)) {
          setBanks(json.data);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingBanks(false);
      });
    return () => { active = false; };
  }, []);

  // Ensure bankName / bankCode stay matched when bank list loads
  useEffect(() => {
    if (banks.length === 0) return;
    if (bankCode && !bankName) {
      const match = banks.find((b) => b.code === bankCode);
      if (match) setBankName(match.name);
    } else if (!bankCode && bankName) {
      const cleanTarget = bankName.toLowerCase().trim();
      const match = banks.find((b) => b.name.toLowerCase().includes(cleanTarget) || cleanTarget.includes(b.name.toLowerCase()));
      if (match) {
        setBankCode(match.code);
        setBankName(match.name);
      }
    }
  }, [banks, bankCode, bankName]);

  const filteredBanks = useMemo(() => {
    const q = bankFilter.trim().toLowerCase();
    if (!q) return banks;
    const matched = banks.filter(
      (b) => b.name.toLowerCase().includes(q) || b.code.toLowerCase().includes(q)
    );
    // Keep currently selected bank visible even if query doesn't match
    if (bankCode && !matched.some((b) => b.code === bankCode)) {
      const current = banks.find((b) => b.code === bankCode);
      if (current) return [current, ...matched];
    }
    return matched;
  }, [banks, bankFilter, bankCode]);

  const syncCachedUser = (next: {
    bankName?: string;
    bankCode?: string;
    accountNumber?: string;
    accountName?: string;
  }) => {
    const existing = getStoredUser();
    if (existing) {
      storeUser({
        ...existing,
        bankName: next.bankName,
        bankCode: next.bankCode,
        accountNumber: next.accountNumber,
        accountName: next.accountName,
      });
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('auth-state-changed'));
      }
    }
  };

  const handleVerifyAccount = async () => {
    if (!bankCode) {
      setStatusMsg({ type: 'error', text: 'Please select your bank first.' });
      return;
    }
    if (!/^\d{10}$/.test(accountNumber)) {
      setStatusMsg({ type: 'error', text: 'Please enter a valid 10-digit account number.' });
      return;
    }

    const token = getAuthToken();
    if (!token) {
      setStatusMsg({ type: 'error', text: 'Please sign in again to verify your bank account.' });
      return;
    }

    setVerifying(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/withdraw/verify-bank', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ accountNumber, bankCode }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setIsVerified(false);
        setStatusMsg({
          type: 'error',
          text: json.message || 'Could not resolve account name automatically. Double-check the bank & account number, or enter your exact account name below.',
        });
        return;
      }

      const resolvedName = String(json.data?.accountName || '').trim();
      const isSimulated = String(json.message || '').toLowerCase().includes('simulated');
      if (resolvedName && !isSimulated) {
        setAccountName(resolvedName);
        setIsVerified(true);
        setStatusMsg({ type: 'success', text: `Account verified: ${resolvedName}` });
      } else {
        setIsVerified(false);
        setStatusMsg({
          type: 'info',
          text: 'Live bank lookup is in test mode — please enter the exact account holder name registered on your bank account.',
        });
      }
    } catch {
      setIsVerified(false);
      setStatusMsg({
        type: 'error',
        text: 'Network error during verification. You can retry or enter your exact account holder name below.',
      });
    } finally {
      setVerifying(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatusMsg(null);

    if (!bankCode || !bankName) {
      setStatusMsg({ type: 'error', text: 'Please select your bank.' });
      return;
    }
    if (!/^\d{10}$/.test(accountNumber)) {
      setStatusMsg({ type: 'error', text: 'Account number must be exactly 10 digits.' });
      return;
    }
    if (!accountName.trim()) {
      setStatusMsg({
        type: 'error',
        text: 'Please verify your account or enter the exact account holder name.',
      });
      return;
    }

    const token = getAuthToken();
    if (!token) {
      setStatusMsg({ type: 'error', text: 'Not authenticated. Please log in again.' });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/user/payout-account', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          bankName: bankName.trim(),
          bankCode: bankCode.trim(),
          accountNumber: accountNumber.trim(),
          accountName: accountName.trim(),
          verified: isVerified,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setStatusMsg({ type: 'error', text: json.message || 'Failed to save payout account.' });
        return;
      }

      const saved: PayoutAccountInfo = {
        hasAccount: true,
        bankName: json.data?.bankName || bankName.trim(),
        bankCode: json.data?.bankCode || bankCode.trim(),
        accountNumber: json.data?.accountNumber || accountNumber.trim(),
        accountName: json.data?.accountName || accountName.trim(),
        isVerified: Boolean(json.data?.isVerified ?? isVerified),
      };

      setHasExistingAccount(true);
      syncCachedUser({
        bankName: saved.bankName || undefined,
        bankCode: saved.bankCode || undefined,
        accountNumber: saved.accountNumber || undefined,
        accountName: saved.accountName || undefined,
      });

      setStatusMsg({
        type: 'success',
        text: 'Payout account saved! Future sales withdrawals will be sent to this account.',
      });
      onSaved?.(saved);
    } catch {
      setStatusMsg({ type: 'error', text: 'Network error. Please try again.' });
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async () => {
    const token = getAuthToken();
    if (!token) return;
    setRemoving(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/user/payout-account', {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setStatusMsg({ type: 'error', text: json.message || 'Failed to remove payout account.' });
        return;
      }
      setHasExistingAccount(false);
      setBankCode('');
      setBankName('');
      setAccountNumber('');
      setAccountName('');
      setIsVerified(false);
      syncCachedUser({ bankName: undefined, bankCode: undefined, accountNumber: undefined, accountName: undefined });
      setStatusMsg({ type: 'info', text: 'Payout account removed.' });
      onRemoved?.();
    } catch {
      setStatusMsg({ type: 'error', text: 'Network error while removing payout account.' });
    } finally {
      setRemoving(false);
    }
  };

  const isDark = variant === 'dark';
  const ringCls = accent === 'purple' ? 'focus:ring-purple-500' : 'focus:ring-gold-500';
  const primaryBtnCls =
    accent === 'purple'
      ? 'bg-purple-600 hover:bg-purple-500 text-white'
      : 'bg-gold-600 hover:bg-gold-500 text-white';

  const headingCls = isDark ? 'text-white' : 'text-charcoal-900 dark:text-white';
  const subCls = isDark ? 'text-cool-gray-400' : 'text-charcoal-500 dark:text-cool-gray-400';
  const labelCls = isDark
    ? 'block text-xs font-bold text-cool-gray-400 uppercase tracking-wider mb-1.5'
    : 'block text-sm font-semibold text-charcoal-700 dark:text-cool-gray-300 mb-1.5';
  const inputCls = isDark
    ? `w-full px-4 py-2.5 bg-charcoal-700 border border-charcoal-600 rounded-xl text-white placeholder:text-cool-gray-500 outline-none focus:ring-2 ${ringCls} text-sm`
    : `w-full px-4 py-2.5 bg-white dark:bg-charcoal-700 border border-cool-gray-200 dark:border-charcoal-600 rounded-xl text-charcoal-900 dark:text-white placeholder:text-charcoal-400 dark:placeholder:text-cool-gray-500 outline-none focus:ring-2 ${ringCls} text-sm`;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className={`text-lg font-bold ${headingCls}`}>{title}</h3>
          <p className={`text-xs sm:text-sm mt-0.5 ${subCls}`}>{subtitle}</p>
        </div>
        {hasExistingAccount && (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-emerald-950/60 text-emerald-300 border border-emerald-800/50">
            <span className="w-2 h-2 rounded-full bg-emerald-400" />
            Saved
          </span>
        )}
      </div>

      {hasExistingAccount && accountNumber && bankName && (
        <div
          className={
            isDark
              ? 'p-4 rounded-xl bg-charcoal-900/70 border border-charcoal-700 flex flex-wrap items-center justify-between gap-3'
              : 'p-4 rounded-xl bg-emerald-50 dark:bg-emerald-900/15 border border-emerald-200 dark:border-emerald-800/40 flex flex-wrap items-center justify-between gap-3'
          }
        >
          <div>
            <p className={`text-xs uppercase tracking-wider font-semibold ${subCls}`}>Current Payout Destination</p>
            <p className={`text-sm font-bold mt-0.5 ${headingCls}`}>
              {bankName} · <span className="font-mono">**** {accountNumber.slice(-4)}</span>
            </p>
            <p className={`text-xs mt-0.5 ${subCls}`}>
              {accountName}
              {isVerified ? ' · NUBAN Verified' : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={handleRemove}
            disabled={removing}
            className={
              isDark
                ? 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-950/50 hover:bg-red-900/60 text-red-300 border border-red-800/50 transition-colors disabled:opacity-50'
                : 'px-3 py-1.5 rounded-lg text-xs font-semibold bg-red-50 hover:bg-red-100 dark:bg-red-950/40 text-red-600 dark:text-red-300 border border-red-200 dark:border-red-800/50 transition-colors disabled:opacity-50'
            }
          >
            {removing ? 'Removing…' : 'Remove Account'}
          </button>
        </div>
      )}

      <form onSubmit={handleSave} className="space-y-4">
        {/* Bank Search + Select */}
        <div>
          <label className={labelCls}>Bank *</label>
          <div className="space-y-2">
            <input
              type="text"
              value={bankFilter}
              onChange={(e) => setBankFilter(e.target.value)}
              placeholder="Search bank name (e.g. GTBank, Zenith, Access, Kuda, OPay)…"
              className={inputCls}
            />
            {loadingBanks ? (
              <p className="text-xs text-gold-400 animate-pulse">Loading banks directory…</p>
            ) : (
              <select
                value={bankCode}
                onChange={(e) => {
                  const code = e.target.value;
                  const match = banks.find((b) => b.code === code);
                  setBankCode(code);
                  setBankName(match?.name || '');
                  setIsVerified(false);
                  setStatusMsg(null);
                }}
                required
                className={inputCls}
              >
                <option value="">-- Select Your Bank ({filteredBanks.length}) --</option>
                {filteredBanks.map((b) => (
                  <option key={b.code} value={b.code}>
                    {b.name}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        {/* Account Number + Verify */}
        <div>
          <label className={labelCls}>Account Number * (10 Digits)</label>
          <div className="flex gap-2">
            <input
              type="text"
              inputMode="numeric"
              maxLength={10}
              required
              value={accountNumber}
              onChange={(e) => {
                const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                setAccountNumber(digits);
                setIsVerified(false);
                setStatusMsg(null);
              }}
              placeholder="0123456789"
              className={`${inputCls} flex-1 font-mono tracking-wider`}
            />
            <button
              type="button"
              onClick={handleVerifyAccount}
              disabled={verifying || !bankCode || accountNumber.length !== 10}
              className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition-colors whitespace-nowrap disabled:opacity-50 ${primaryBtnCls}`}
            >
              {verifying ? 'Verifying…' : 'Verify'}
            </button>
          </div>
          <p className={`text-[11px] mt-1 ${subCls}`}>
            {accountNumber.length}/10 digits — click Verify to confirm account name automatically
          </p>
        </div>

        {/* Account Holder Name */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className={`${labelCls} mb-0`}>Account Holder Name *</label>
            {isVerified && (
              <span className="text-[11px] font-semibold text-emerald-400">✓ Verified via bank lookup</span>
            )}
          </div>
          <input
            type="text"
            required
            value={accountName}
            onChange={(e) => {
              setAccountName(e.target.value);
              if (isVerified) setIsVerified(false);
            }}
            placeholder="Exact name registered on the bank account"
            className={inputCls}
          />
        </div>

        {statusMsg && (
          <div
            className={`p-3 rounded-xl text-xs font-semibold border ${
              statusMsg.type === 'success'
                ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800/50'
                : statusMsg.type === 'info'
                ? 'bg-amber-950/50 text-amber-300 border-amber-700/50'
                : 'bg-red-950/60 text-red-300 border-red-900/50'
            }`}
          >
            {statusMsg.text}
          </div>
        )}

        <div className={`flex ${onCancel ? 'gap-3' : ''} pt-1`}>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className={
                isDark
                  ? 'flex-1 py-3 bg-charcoal-700 hover:bg-charcoal-600 text-cool-gray-300 font-semibold rounded-xl text-sm transition-colors'
                  : 'flex-1 py-3 bg-cool-gray-100 hover:bg-cool-gray-200 dark:bg-charcoal-700 dark:hover:bg-charcoal-600 text-charcoal-700 dark:text-cool-gray-200 font-semibold rounded-xl text-sm transition-colors'
              }
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={saving || !bankCode || accountNumber.length !== 10 || !accountName.trim()}
            className={`${onCancel ? 'flex-1' : 'w-full'} py-3 px-6 font-bold rounded-xl text-sm transition-colors disabled:opacity-50 ${primaryBtnCls}`}
          >
            {saving ? 'Saving Account…' : hasExistingAccount ? 'Update Payout Account' : 'Save Payout Account'}
          </button>
        </div>
      </form>
    </div>
  );
}

