/**
 * GET /api/health/email  — Admin-only live email config + DNS diagnostic report
 * POST /api/health/email — Admin-only test email sender + DNS report
 *
 * Authorization: Bearer <admin JWT>
 */
import { NextRequest, NextResponse } from 'next/server';
import dns from 'node:dns/promises';
import { verifyToken } from '@/backend/utils/jwt';
import { sendTestEmail, getEmailConfigSummary } from '@/backend/utils/email';

function requireAdmin(req: NextRequest) {
  const auth = req.headers.get('Authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : null;
  const payload = token ? verifyToken(token) : null;
  if (!payload || payload.role !== 'admin') return null;
  return payload;
}

async function inspectDns(domain: string) {
  const safeResolve = async <T>(fn: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await fn();
    } catch {
      return fallback;
    }
  };

  const [nameservers, rootTxt, dkimTxt, sendMx, sendTxt] = await Promise.all([
    safeResolve(() => dns.resolveNs(domain), []),
    safeResolve(() => dns.resolveTxt(domain), []),
    safeResolve(() => dns.resolveTxt(`resend._domainkey.${domain}`), []),
    safeResolve(() => dns.resolveMx(`send.${domain}`), []),
    safeResolve(() => dns.resolveTxt(`send.${domain}`), []),
  ]);

  const flatRootTxt = rootTxt.map(r => r.join(''));
  const flatDkimTxt = dkimTxt.map(r => r.join(''));
  const flatSendTxt = sendTxt.map(r => r.join(''));
  const usesNetlifyDns = nameservers.some(ns => ns.toLowerCase().includes('nsone.net') || ns.toLowerCase().includes('netlify'));

  return {
    domain,
    nameservers,
    dnsProvider: usesNetlifyDns ? 'Netlify DNS (nsone.net)' : (nameservers.join(', ') || 'Unknown'),
    usesNetlifyDns,
    hasResendDkim: flatDkimTxt.some(v => v.toLowerCase().includes('p=')),
    hasResendSendMx: sendMx.some(m => {
      const ex = m.exchange.toLowerCase();
      return ex.includes('amazonses') || ex.includes('resend') || ex.includes('rmta.net');
    }),
    hasResendSendSpf: flatSendTxt.some(v => v.toLowerCase().includes('spf1')),
    rootTxt: flatRootTxt,
    dkimRecordsCount: flatDkimTxt.length,
  };
}

export async function GET(req: NextRequest) {
  if (!requireAdmin(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const summary = getEmailConfigSummary();
  const domain =
    summary.resendFromEmail && summary.resendFromEmail.includes('@')
      ? summary.resendFromEmail.split('@')[1]
      : 'cluxuryworld.com';

  const dnsReport = await inspectDns(domain);

  return NextResponse.json({
    config: {
      RESEND_API_KEY: summary.resendConfigured ? '✅ set' : '❌ MISSING',
      RESEND_FROM_EMAIL: summary.resendFromEmail || '⚠️ not set (using onboarding@resend.dev — owner email only)',
      SMTP_CONFIGURED: summary.smtpConfigured ? `✅ set (${summary.smtpHost})` : '❌ not set',
    },
    dns: dnsReport,
  });
}

export async function POST(req: NextRequest) {
  if (!requireAdmin(req)) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const to: string = (body.to || '').trim();

  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    return NextResponse.json(
      { error: 'Provide a valid "to" email address in the request body.' },
      { status: 400 }
    );
  }

  const summary = getEmailConfigSummary();
  const domain =
    summary.resendFromEmail && summary.resendFromEmail.includes('@')
      ? summary.resendFromEmail.split('@')[1]
      : 'cluxuryworld.com';

  const [result, dnsReport] = await Promise.all([
    sendTestEmail(to),
    inspectDns(domain),
  ]);

  return NextResponse.json(
    {
      sent: result.sent,
      provider: result.provider,
      to,
      ...(result.error ? { error: result.error } : {}),
      config: {
        RESEND_API_KEY: summary.resendConfigured ? '✅ set' : '❌ MISSING',
        RESEND_FROM_EMAIL: summary.resendFromEmail || '⚠️ not set (using onboarding@resend.dev)',
        SMTP_CONFIGURED: summary.smtpConfigured ? `✅ set (${summary.smtpHost})` : '❌ not set',
      },
      dns: dnsReport,
    },
    { status: result.sent ? 200 : 503 }
  );
}
