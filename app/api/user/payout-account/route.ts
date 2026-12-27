import { NextRequest } from 'next/server';
import { verifyToken } from '@/backend/utils/jwt';
import { User } from '@/backend/models/User';
import { fetchNigerianBanks, findMatchingBankCode } from '@/backend/utils/banks';
import { sendSuccess, sendError, sendServerError } from '@/backend/utils/responseAppRouter';

function getAuth(req: NextRequest) {
  const h = req.headers.get('Authorization') ?? '';
  const tok = h.startsWith('Bearer ') ? h.slice(7) : null;
  return tok ? verifyToken(tok) : null;
}

const ALLOWED_ROLES = ['vendor', 'brand', 'logistics'];

// GET /api/user/payout-account — fetch saved payout account
export async function GET(request: NextRequest) {
  const payload = getAuth(request);
  if (!payload) return sendError('Unauthorized', 401);
  if (!ALLOWED_ROLES.includes(payload.role)) return sendError('Access denied', 403);

  try {
    const user = await User.findById(payload.userId);
    if (!user) return sendError('User not found', 404);

    return sendSuccess({
      hasPayoutAccount: !!(user.bankName && user.accountNumber && user.accountName),
      bankName:      user.bankName      ?? null,
      accountNumber: user.accountNumber ?? null,
      accountName:   user.accountName   ?? null,
      bankCode:      user.bankCode      ?? null,
      isVerified:    user.payoutAccountVerified ?? false,
      updatedAt:     user.payoutAccountUpdatedAt ?? null,
    });
  } catch (err) {
    console.error('[payout-account GET]', err);
    return sendServerError('Failed to fetch payout account');
  }
}

// PUT /api/user/payout-account — save payout account (creates or replaces)
export async function PUT(request: NextRequest) {
  const payload = getAuth(request);
  if (!payload) return sendError('Unauthorized', 401);
  if (!ALLOWED_ROLES.includes(payload.role)) return sendError('Access denied', 403);

  try {
    const body = await request.json().catch(() => ({}));
    let bankName        = String(body.bankName      ?? '').trim();
    const accountNumber = String(body.accountNumber ?? '').trim().replace(/\s+/g, '');
    const accountName   = String(body.accountName   ?? '').trim();
    let bankCode        = String(body.bankCode      ?? '').trim();
    const isVerified    = Boolean(body.verified);

    if (!accountNumber) return sendError('Account number is required', 400);
    if (!/^\d{10}$/.test(accountNumber)) {
      return sendError('Account number must be exactly 10 digits', 400);
    }
    if (!accountName) return sendError('Account holder name is required', 400);

    // Resolve bankCode or bankName from bank directory if one is missing
    if (!bankCode || !bankName) {
      const { banks } = await fetchNigerianBanks();
      if (!bankCode && bankName) {
        bankCode = findMatchingBankCode(bankName, banks) || '';
      }
      if (!bankName && bankCode) {
        bankName = banks.find(b => b.code === bankCode)?.name || '';
      }
    }

    if (!bankName) return sendError('Please select a bank', 400);
    if (!bankCode) {
      return sendError('Could not determine bank code. Please select your bank from the bank list.', 400);
    }

    const updatedAt = new Date();
    await User.updateOne(payload.userId, {
      bankName,
      accountNumber,
      accountName,
      bankCode,
      payoutAccountVerified: isVerified,
      payoutAccountUpdatedAt: updatedAt,
    });

    return sendSuccess(
      {
        hasPayoutAccount: true,
        bankName,
        accountNumber,
        accountName,
        bankCode,
        isVerified,
        updatedAt,
      },
      'Payout account saved successfully'
    );
  } catch (err) {
    console.error('[payout-account PUT]', err);
    return sendServerError('Failed to save payout account');
  }
}

// DELETE /api/user/payout-account — remove saved payout account
export async function DELETE(request: NextRequest) {
  const payload = getAuth(request);
  if (!payload) return sendError('Unauthorized', 401);
  if (!ALLOWED_ROLES.includes(payload.role)) return sendError('Access denied', 403);

  try {
    await User.updateOne(payload.userId, {
      bankName:               undefined,
      accountNumber:          undefined,
      accountName:            undefined,
      bankCode:               undefined,
      payoutAccountVerified:  undefined,
      payoutAccountUpdatedAt: undefined,
    } as Record<string, undefined>);
    return sendSuccess({}, 'Payout account removed');
  } catch (err) {
    console.error('[payout-account DELETE]', err);
    return sendServerError('Failed to remove payout account');
  }
}
