'use client';

import { useState, useEffect } from 'react';

interface Settings {
  _id?: string;
  platformName: string;
  platformEmail: string;
  supportEmail: string;
  maintenanceMode: boolean;
  allowNewVendors: boolean;
  allowNewBrands: boolean;
  requireEmailVerification: boolean;
  commissionRate: number;   // legacy — kept for backward compat
  buyerFeeRate: number;     // 10% charged to buyer
  sellerFeeRate: number;    // 10% deducted from seller payout
  paymentFeeRate: number;   // ~1.4% Flutterwave cost absorbed by platform
  stripeFeeRate: number;    // backward compat alias
  escrowDuration: number;
  minWithdrawal: number;
  freeShippingThreshold: number;
  defaultShippingCost: number;
  internationalShipping: boolean;
}

const DEFAULT: Settings = {
  platformName: 'CLW Marketplace', platformEmail: 'admin@clw.com', supportEmail: 'cluxurioussupportteam@gmail.com',
  maintenanceMode: false, allowNewVendors: true, allowNewBrands: true, requireEmailVerification: false,
  commissionRate: 10, buyerFeeRate: 10, sellerFeeRate: 10, paymentFeeRate: 1.4, stripeFeeRate: 1.4,
  escrowDuration: 7, minWithdrawal: 50,
  freeShippingThreshold: 100, defaultShippingCost: 9.99, internationalShipping: true,
};

type Tab = 'general' | 'payments' | 'shipping' | 'email';

interface EmailHealthReport {
  config?: Record<string, string>;
  dns?: {
    domain: string;
    nameservers: string[];
    dnsProvider: string;
    usesNetlifyDns: boolean;
    hasResendDkim: boolean;
    hasResendSendMx: boolean;
    hasResendSendSpf: boolean;
  };
  sent?: boolean;
  provider?: string;
  error?: string;
}

export default function SettingsPage() {
  const [settings, setSettings] = useState<Settings>(DEFAULT);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [tab, setTab] = useState<Tab>('general');
  const [emailReport, setEmailReport] = useState<EmailHealthReport | null>(null);
  const [emailChecking, setEmailChecking] = useState(false);
  const [testEmailTo, setTestEmailTo] = useState('certifiedluxuryworld@gmail.com');
  const [sendingTestEmail, setSendingTestEmail] = useState(false);

  const checkEmailDiagnostics = async () => {
    setEmailChecking(true);
    try {
      const res = await fetch('/api/health/email', {
        headers: { Authorization: `Bearer ${getToken()}` },
      });
      const json = await res.json();
      setEmailReport(json);
    } catch {
      showToast('Failed to inspect email configuration');
    } finally {
      setEmailChecking(false);
    }
  };

  const handleSendTestEmail = async () => {
    if (!testEmailTo.trim()) return;
    setSendingTestEmail(true);
    try {
      const res = await fetch('/api/health/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ to: testEmailTo.trim() }),
      });
      const json = await res.json();
      setEmailReport(json);
      if (json.sent) showToast('✅ Test email sent successfully!');
      else showToast(json.error || 'Email send failed — see diagnostics below');
    } catch {
      showToast('Failed to send test email');
    } finally {
      setSendingTestEmail(false);
    }
  };

  const getToken = () => typeof window !== 'undefined' ? localStorage.getItem('adminToken') : null;
  const showToast = (msg: string) => { setToast(msg); setTimeout(() => setToast(''), 3000); };

  useEffect(() => {
    fetch('/api/admin/settings', { headers: { Authorization: `Bearer ${getToken()}` } })
      .then(r => r.json())
      .then(d => { if (d.success) setSettings(d.data); else setError(d.message || 'Failed to load'); })
      .catch(() => setError('Failed to load settings.'))
      .finally(() => setLoading(false));
  }, []);

  const save = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify(settings),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed');
      showToast(data.message || 'Settings saved');
    } catch (e: unknown) { showToast(e instanceof Error ? e.message : 'Failed to save'); }
    finally { setSaving(false); }
  };

  const Toggle = ({ field }: { field: keyof Settings }) => (
    <button onClick={() => setSettings(s => ({ ...s, [field]: !s[field] }))}
      className={`relative w-10 h-5 rounded-full transition-colors ${settings[field] ? 'bg-gold-500' : 'bg-charcoal-500'}`}>
      <span className={`absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-all ${settings[field] ? 'left-5' : 'left-0.5'}`} />
    </button>
  );

  const Field = ({ label, field, type = 'text', placeholder = '' }: { label: string; field: keyof Settings; type?: string; placeholder?: string }) => (
    <div>
      <label className="block text-xs font-semibold text-cool-gray-400 mb-1.5">{label}</label>
      <input type={type} value={String(settings[field])} placeholder={placeholder}
        onChange={e => setSettings(s => ({ ...s, [field]: type === 'number' ? parseFloat(e.target.value) || 0 : e.target.value }))}
        className="w-full px-4 py-2.5 bg-charcoal-700 border border-charcoal-600 text-white placeholder-cool-gray-500 rounded-lg text-sm outline-none focus:ring-2 focus:ring-gold-500"
      />
    </div>
  );

  const ToggleRow = ({ label, desc, field }: { label: string; desc: string; field: keyof Settings }) => (
    <div className="flex items-center justify-between p-4 bg-charcoal-700 rounded-xl">
      <div>
        <div className="text-sm font-medium text-white">{label}</div>
        <div className="text-xs text-cool-gray-500 mt-0.5">{desc}</div>
      </div>
      <Toggle field={field} />
    </div>
  );

  if (loading) return <div className="p-6 text-center py-20 text-cool-gray-500">Loading settings...</div>;

  return (
    <div className="p-6 max-w-3xl mx-auto">
      {toast && <div className="fixed top-4 right-4 z-50 bg-charcoal-800 border border-gold-600 text-white px-5 py-3 rounded-xl shadow-2xl text-sm font-medium">{toast}</div>}
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-white">Platform Settings</h1>
        <p className="text-cool-gray-400 text-sm mt-1">Configure global marketplace settings</p>
      </div>

      {error && <div className="mb-4 p-4 bg-red-900/20 border border-red-700 rounded-xl text-red-300 text-sm">{error}</div>}

      {/* Tabs */}
      <div className="flex gap-1 bg-charcoal-800 border border-charcoal-700 rounded-xl p-1 mb-6">
        {(['general', 'payments', 'shipping', 'email'] as Tab[]).map(t => (
          <button key={t} onClick={() => { setTab(t); if (t === 'email' && !emailReport) checkEmailDiagnostics(); }}
            className={`flex-1 py-2 rounded-lg text-sm font-semibold transition-all capitalize ${tab === t ? 'bg-gold-600 text-white' : 'text-cool-gray-400 hover:text-white'}`}>
            {t === 'email' ? 'Email & DNS' : t}
          </button>
        ))}
      </div>

      <div className="space-y-4">
        {tab === 'general' && (
          <>
            <Field label="Platform Name" field="platformName" placeholder="CLW Marketplace" />
            <Field label="Admin Email" field="platformEmail" type="email" placeholder="admin@clw.com" />
            <Field label="Support Email" field="supportEmail" type="email" placeholder="cluxurioussupportteam@gmail.com" />
            <ToggleRow label="Maintenance Mode" desc="Temporarily disable access for non-admin users" field="maintenanceMode" />
            <ToggleRow label="Allow New Vendors" desc="Allow vendor registrations" field="allowNewVendors" />
            <ToggleRow label="Allow New Brands" desc="Allow brand registrations" field="allowNewBrands" />
            <ToggleRow label="Require Email Verification" desc="Users must verify email before accessing the platform" field="requireEmailVerification" />
          </>
        )}
        {tab === 'payments' && (
          <>
            {/* Live fee margin display */}
            <div className="bg-charcoal-700 rounded-xl p-4 border border-gold-800/30">
              <div className="text-xs font-bold text-gold-400 uppercase mb-3">Fee Structure</div>
              <div className="grid grid-cols-3 gap-3 text-center mb-3">
                <div className="bg-charcoal-800 rounded-lg p-3">
                  <div className="text-xs text-cool-gray-500">Buyer pays</div>
                  <div className="text-xl font-bold text-blue-400">0%</div>
                  <div className="text-[10px] text-cool-gray-600">no service fee</div>
                </div>
                <div className="bg-charcoal-800 rounded-lg p-3">
                  <div className="text-xs text-cool-gray-500">Seller pays</div>
                  <div className="text-xl font-bold text-purple-400">{settings.sellerFeeRate}%</div>
                  <div className="text-[10px] text-cool-gray-600">at payout</div>
                </div>
                <div className="bg-green-900/30 border border-green-800/30 rounded-lg p-3">
                  <div className="text-xs text-green-500">Platform net</div>
                  <div className="text-xl font-bold text-green-400">
                    {Math.max(0, settings.sellerFeeRate - (settings.paymentFeeRate ?? settings.stripeFeeRate)).toFixed(1)}%
                  </div>
                  <div className="text-[10px] text-green-600">after FLW fee</div>
                </div>
              </div>
              <div className="text-xs text-cool-gray-500 text-center">
                Seller fee: {settings.sellerFeeRate}% &nbsp;−&nbsp; Flutterwave: {settings.paymentFeeRate ?? settings.stripeFeeRate}% &nbsp;=&nbsp;
                <span className="text-green-400 font-semibold">{(settings.sellerFeeRate - (settings.paymentFeeRate ?? settings.stripeFeeRate)).toFixed(1)}% net margin</span>
              </div>
            </div>
            <Field label="Seller Commission (%)" field="sellerFeeRate" type="number" placeholder="10" />
            <div>
              <label className="block text-xs font-semibold text-cool-gray-400 mb-1.5">Flutterwave Processing Rate (%)</label>
              <input type="number" value={settings.paymentFeeRate ?? settings.stripeFeeRate} readOnly
                className="w-full px-4 py-2.5 bg-charcoal-900 border border-charcoal-600 text-cool-gray-500 rounded-lg text-sm cursor-not-allowed" />
              <p className="text-[10px] text-cool-gray-600 mt-1">~1.4% (Flutterwave&apos;s NGN rate). Platform absorbs this from gross revenue.</p>
            </div>
            <Field label="Escrow Duration (days)" field="escrowDuration" type="number" placeholder="7" />
          </>
        )}
        {tab === 'shipping' && (
          <>
            <Field label="Free Shipping Threshold ($)" field="freeShippingThreshold" type="number" placeholder="100" />
            <Field label="Default Shipping Cost ($)" field="defaultShippingCost" type="number" placeholder="9.99" />
            <ToggleRow label="International Shipping" desc="Enable shipping to international addresses" field="internationalShipping" />
          </>
        )}
        {tab === 'email' && (
          <div className="space-y-4">
            <div className="bg-charcoal-800 border border-charcoal-700 rounded-xl p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-white">Live Email &amp; DNS Diagnostics</h2>
                  <p className="text-xs text-cool-gray-400 mt-0.5">Verify Resend keys, sender address, and live Netlify/Namecheap DNS propagation.</p>
                </div>
                <button
                  type="button"
                  onClick={checkEmailDiagnostics}
                  disabled={emailChecking}
                  className="px-3.5 py-2 bg-charcoal-700 hover:bg-charcoal-600 text-white text-xs font-semibold rounded-lg transition-colors disabled:opacity-50"
                >
                  {emailChecking ? 'Checking…' : '↻ Refresh Check'}
                </button>
              </div>

              {emailReport?.config && (
                <div className="grid sm:grid-cols-3 gap-3 text-xs">
                  {Object.entries(emailReport.config).map(([k, v]) => (
                    <div key={k} className="p-3 rounded-lg bg-charcoal-700/70 border border-charcoal-600">
                      <div className="text-cool-gray-400 font-mono text-[10px] mb-1">{k}</div>
                      <div className="text-white font-semibold break-all">{v}</div>
                    </div>
                  ))}
                </div>
              )}

              {emailReport?.dns && (
                <div className="p-4 rounded-xl bg-charcoal-900/70 border border-charcoal-700 space-y-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gold-400">DNS Status for {emailReport.dns.domain}</span>
                    <span className="text-cool-gray-400">DNS Host: <strong className="text-white">{emailReport.dns.dnsProvider}</strong></span>
                  </div>
                  {emailReport.dns.usesNetlifyDns && (!emailReport.dns.hasResendDkim || !emailReport.dns.hasResendSendMx || !emailReport.dns.hasResendSendSpf) && (
                    <div className="p-3 rounded-lg bg-amber-900/30 border border-amber-600/40 text-amber-200 leading-relaxed">
                      <strong>⚠️ Important:</strong> Your domain nameservers point to <strong>Netlify DNS ({emailReport.dns.nameservers.join(', ')})</strong>, so DNS records added in Namecheap are ignored. Add Resend&apos;s DNS records inside <strong>Netlify Dashboard → Domains → {emailReport.dns.domain} → DNS records</strong>.
                    </div>
                  )}
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    <div className="p-2.5 rounded-lg bg-charcoal-800 border border-charcoal-700">
                      <div className="text-cool-gray-500 text-[10px]">Resend DKIM</div>
                      <div className={emailReport.dns.hasResendDkim ? 'text-green-400 font-bold' : 'text-red-400 font-bold'}>
                        {emailReport.dns.hasResendDkim ? '✅ Verified' : '❌ Missing'}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-charcoal-800 border border-charcoal-700">
                      <div className="text-cool-gray-500 text-[10px]">Resend SPF (send)</div>
                      <div className={emailReport.dns.hasResendSendSpf ? 'text-green-400 font-bold' : 'text-red-400 font-bold'}>
                        {emailReport.dns.hasResendSendSpf ? '✅ Verified' : '❌ Missing'}
                      </div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-charcoal-800 border border-charcoal-700">
                      <div className="text-cool-gray-500 text-[10px]">Resend MX (send)</div>
                      <div className={emailReport.dns.hasResendSendMx ? 'text-green-400 font-bold' : 'text-red-400 font-bold'}>
                        {emailReport.dns.hasResendSendMx ? '✅ Verified' : '❌ Missing'}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              <div className="pt-2 border-t border-charcoal-700">
                <label className="block text-xs font-semibold text-cool-gray-400 mb-1.5">Send Live Test Email</label>
                <div className="flex gap-2">
                  <input
                    type="email"
                    value={testEmailTo}
                    onChange={e => setTestEmailTo(e.target.value)}
                    placeholder="recipient@example.com"
                    className="flex-1 px-4 py-2.5 bg-charcoal-700 border border-charcoal-600 text-white rounded-lg text-sm outline-none focus:ring-2 focus:ring-gold-500"
                  />
                  <button
                    type="button"
                    onClick={handleSendTestEmail}
                    disabled={sendingTestEmail}
                    className="px-4 py-2.5 bg-gold-600 hover:bg-gold-500 text-white text-xs font-bold rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap"
                  >
                    {sendingTestEmail ? 'Sending…' : 'Send Test Email'}
                  </button>
                </div>
                {emailReport?.error && (
                  <div className="mt-3 p-3 rounded-lg bg-red-900/30 border border-red-700/50 text-red-300 text-xs break-words">
                    <strong>Provider Response:</strong> {emailReport.error}
                  </div>
                )}
                {emailReport?.sent && (
                  <div className="mt-3 p-3 rounded-lg bg-green-900/30 border border-green-700/50 text-green-300 text-xs">
                    ✅ Delivered successfully via <strong>{emailReport.provider}</strong>!
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="mt-8">
        <button onClick={save} disabled={saving}
          className="w-full py-3 bg-gold-600 hover:bg-gold-500 text-white font-semibold rounded-xl transition-colors disabled:opacity-50">
          {saving ? 'Saving...' : 'Save Settings'}
        </button>
      </div>
    </div>
  );
}
