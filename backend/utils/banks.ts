export interface BankDirectoryEntry {
  code: string;
  name: string;
}

export const FALLBACK_NG_BANKS: BankDirectoryEntry[] = [
  { code: '044', name: 'Access Bank' },
  { code: '050', name: 'Ecobank Nigeria' },
  { code: '070', name: 'Fidelity Bank' },
  { code: '011', name: 'First Bank of Nigeria' },
  { code: '214', name: 'FCMB (First City Monument Bank)' },
  { code: '058', name: 'GTBank (Guaranty Trust Bank)' },
  { code: '030', name: 'Heritage Bank' },
  { code: '082', name: 'Keystone Bank' },
  { code: '090267', name: 'Kuda Bank' },
  { code: '090405', name: 'Moniepoint MFB' },
  { code: '999992', name: 'OPay Digital Services' },
  { code: '100002', name: 'Paga' },
  { code: '999991', name: 'PalmPay' },
  { code: '076', name: 'Polaris Bank' },
  { code: '090175', name: 'Rubies MFB' },
  { code: '221', name: 'Stanbic IBTC Bank' },
  { code: '068', name: 'Standard Chartered Bank' },
  { code: '232', name: 'Sterling Bank' },
  { code: '100', name: 'SunTrust Bank' },
  { code: '032', name: 'Union Bank of Nigeria' },
  { code: '033', name: 'United Bank for Africa (UBA)' },
  { code: '090110', name: 'VFD Microfinance Bank' },
  { code: '035', name: 'Wema Bank' },
  { code: '057', name: 'Zenith Bank' },
];

export function deduplicateBanks(banks: BankDirectoryEntry[]): BankDirectoryEntry[] {
  const byCode = new Map<string, BankDirectoryEntry>();
  for (const bank of banks) {
    const code = String(bank.code || '').trim();
    const name = String(bank.name || '').trim();
    if (!code || !name || byCode.has(code)) continue;
    byCode.set(code, { code, name });
  }
  return Array.from(byCode.values()).sort((a, b) => a.name.localeCompare(b.name));
}

export async function fetchNigerianBanks(flwSecretKey?: string): Promise<{
  banks: BankDirectoryEntry[];
  source: 'flutterwave' | 'fallback';
}> {
  const key = flwSecretKey || process.env.FLUTTERWAVE_SECRET_KEY || process.env.FLW_SECRET_KEY || process.env.FLUTTERWAVE_SECRET;
  if (!key) {
    return { banks: deduplicateBanks(FALLBACK_NG_BANKS), source: 'fallback' };
  }

  try {
    const res = await fetch('https://api.flutterwave.com/v3/banks/NG', {
      headers: { Authorization: `Bearer ${key}` },
      next: { revalidate: 3600 },
    });
    const data = await res.json();
    if (data?.status === 'success' && Array.isArray(data.data) && data.data.length > 0) {
      return {
        banks: deduplicateBanks(
          data.data.map((b: { code?: string; name?: string }) => ({
            code: String(b.code || '').trim(),
            name: String(b.name || '').trim(),
          }))
        ),
        source: 'flutterwave',
      };
    }
  } catch (err) {
    console.warn('[Banks Directory] Flutterwave fetch failed, using fallback:', err);
  }

  return { banks: deduplicateBanks(FALLBACK_NG_BANKS), source: 'fallback' };
}

export function findMatchingBankCode(bankName: string, banks: BankDirectoryEntry[]): string | null {
  const clean = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
  const target = clean(bankName);
  if (!target) return null;

  const exact = banks.find(b => clean(b.name) === target);
  if (exact) return exact.code;

  const partial = banks.find(b => {
    const name = clean(b.name);
    return name.includes(target) || target.includes(name);
  });
  if (partial) return partial.code;

  const stopWords = new Set(['bank', 'plc', 'ltd', 'limited', 'microfinance', 'mfb', 'mobile', 'money', 'digital', 'services']);
  const tokens = target.split(/\s+/).filter(t => t.length > 2 && !stopWords.has(t));
  if (tokens.length > 0) {
    const tokenMatch = banks.find(b => {
      const name = clean(b.name);
      return tokens.some(tok => name.includes(tok));
    });
    if (tokenMatch) return tokenMatch.code;
  }

  return null;
}

