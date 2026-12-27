import { NextRequest } from 'next/server';
import { Transaction } from '@/backend/models/Transaction';
import { User } from '@/backend/models/User';
import { verifyToken } from '@/backend/utils/jwt';
import { fetchNigerianBanks, findMatchingBankCode } from '@/backend/utils/banks';
import { sendSuccess, sendError, sendServerError } from '@/backend/utils/responseAppRouter';

function getAuth(req: NextRequest) {
  const h = req.headers.get('Authorization') ?? req.headers.get('authorization') ?? '';
  const tok = h.startsWith('Bearer ') ? h.slice(7) : null;
  return tok ? verifyToken(tok) : null;
}

// GET /api/withdraw - Get provider balance & payout history
export async function GET(request: NextRequest) {
  const payload = getAuth(request);
  if (!payload) return sendError('Unauthorized', 401);

  const allowedRoles = ['vendor', 'brand', 'logistics'];
  if (!allowedRoles.includes(payload.role)) {
    return sendError('Access denied', 403);
  }

  try {
    const { clearMatureEscrows } = await import('@/backend/utils/escrow');
    await clearMatureEscrows(payload.userId);

    // 1. Get incoming earnings: transactions sent to this user
    const earningTypes = payload.role === 'logistics' ? ['logistics_release'] : ['escrow_release'];
    
    // Calculate Pending Balance
    let pendingEarnings = await Transaction.find({ toUser: payload.userId, status: 'pending' });
    pendingEarnings = pendingEarnings.filter(tx => earningTypes.includes(tx.type));
    const pendingBalance = pendingEarnings.reduce((sum, tx) => sum + tx.amount, 0);

    // Calculate Completed Earnings
    let allEarnings = await Transaction.find({ toUser: payload.userId, status: 'completed' });
    allEarnings = allEarnings.filter(tx => earningTypes.includes(tx.type));
    const totalEarned = allEarnings.reduce((sum, tx) => sum + tx.amount, 0);

    // 2. Get outgoing withdrawals: transactions from this user
    const allWithdrawals = await Transaction.find({ fromUser: payload.userId, type: 'withdrawal' });
    
    // Count both completed and pending withdrawals to lock the balance in escrow
    const activeWithdrawals = allWithdrawals.filter(
      tx => tx.status === 'completed' || tx.status === 'pending' || tx.status === 'pending_manual'
    );
    const totalWithdrawn = activeWithdrawals.reduce((sum, tx) => sum + tx.amount, 0);

    const balance = Math.max(0, Number((totalEarned - totalWithdrawn).toFixed(2)));

    // 3. Combine and sort history
    const combinedHistory = [...pendingEarnings, ...allEarnings, ...allWithdrawals].sort(
      (a, b) => (b.createdAt ? new Date(b.createdAt).getTime() : 0) - (a.createdAt ? new Date(a.createdAt).getTime() : 0)
    );

    // 4. Fetch saved payout account from user profile
    const savedUser = await User.findById(payload.userId);

    return sendSuccess({
      balance,
      pendingBalance,
      totalEarned,
      totalWithdrawn,
      history: combinedHistory,
      // Return saved payout account so frontend can pre-populate the withdrawal form
      savedPayoutAccount: {
        hasAccount: !!(savedUser?.bankName && savedUser?.accountNumber && savedUser?.accountName),
        bankName:      savedUser?.bankName      ?? null,
        accountNumber: savedUser?.accountNumber ?? null,
        accountName:   savedUser?.accountName   ?? null,
        bankCode:      savedUser?.bankCode      ?? null,
        isVerified:    savedUser?.payoutAccountVerified ?? false,
      },
    });
  } catch (err) {
    console.error('[Withdraw API GET]', err);
    return sendServerError('Failed to fetch wallet information');
  }
}

// POST /api/withdraw - Submit a payout withdrawal request
export async function POST(request: NextRequest) {
  const payload = getAuth(request);
  if (!payload) return sendError('Unauthorized', 401);

  const allowedRoles = ['vendor', 'brand', 'logistics'];
  if (!allowedRoles.includes(payload.role)) {
    return sendError('Access denied', 403);
  }

  try {
    const { clearMatureEscrows } = await import('@/backend/utils/escrow');
    await clearMatureEscrows(payload.userId);

    const body = await request.json().catch(() => ({}));
    const amount = Number(body.amount);

    // Fetch saved payout account
    const vendor = await User.findById(payload.userId);
    const bankName          = String(body.bankName          ?? vendor?.bankName      ?? '').trim();
    const accountNumber     = String(body.accountNumber     ?? vendor?.accountNumber ?? '').trim().replace(/\s+/g, '');
    const accountHolderName = String(body.accountHolderName ?? vendor?.accountName   ?? '').trim();
    let bankCode            = String(body.bankCode          ?? vendor?.bankCode      ?? '').trim();

    if (!amount || amount <= 0 || isNaN(amount)) {
      return sendError('Please specify a valid withdrawal amount', 400);
    }

    if (!bankCode && bankName) {
      const { banks } = await fetchNigerianBanks();
      bankCode = findMatchingBankCode(bankName, banks) || '';
    }

    if (!bankName || !accountNumber || !accountHolderName || !bankCode) {
      return sendError(
        'No payout account found. Please add your bank account details in the Payouts or Settings tab before requesting a withdrawal.',
        400
      );
    }

    // Fetch current balance
    const earningTypes = payload.role === 'logistics' ? ['logistics_release'] : ['escrow_release'];
    let allEarnings = await Transaction.find({ toUser: payload.userId, status: 'completed' });
    allEarnings = allEarnings.filter(tx => earningTypes.includes(tx.type));
    const totalEarned = allEarnings.reduce((sum, tx) => sum + tx.amount, 0);

    const allWithdrawals = await Transaction.find({ fromUser: payload.userId, type: 'withdrawal' });
    const activeWithdrawals = allWithdrawals.filter(
      tx => tx.status === 'completed' || tx.status === 'pending' || tx.status === 'pending_manual'
    );
    const totalWithdrawn = activeWithdrawals.reduce((sum, tx) => sum + tx.amount, 0);
    const balance = Math.max(0, Number((totalEarned - totalWithdrawn).toFixed(2)));

    if (amount > balance) {
      return sendError(`Insufficient balance. Available: $${balance.toFixed(2)}`, 400);
    }

    const NGN_RATE = Number(process.env.USD_TO_NGN_RATE ?? 1600);
    const payoutAmountNGN = Math.round(amount * NGN_RATE);
    const lastDigits = accountNumber.slice(-4);
    const txId = `WDL-${Date.now()}`;

    // Create pending withdrawal request — admin reviews and approves with 1 click from /admin/dashboard or /admin/payouts
    const withdrawalTx = await Transaction.create({
      transactionId: txId,
      type:          'withdrawal',
      amount,
      currency:      'USD',
      status:        'pending',
      fromUser:      payload.userId,
      description:   `Withdrawal to bank account: ${bankName} (*${lastDigits})`,
      metadata: {
        bankName,
        accountNumber,
        accountHolderName,
        bankCode,
        routingNumber: body.routingNumber ? String(body.routingNumber).trim() : undefined,
        role: payload.role,
        payoutAmountNGN,
        exchangeRate: NGN_RATE,
        submittedAt: new Date().toISOString(),
      },
    });

    // Notify admin asynchronously
    try {
      const { sendAdminNotificationEmail } = await import('@/backend/utils/email');
      sendAdminNotificationEmail({
        subject: `💸 New Payout Request: $${amount.toFixed(2)} (${bankName})`,
        title: 'New Withdrawal / Payout Request Awaiting Approval',
        message: `${vendor?.storeName || accountHolderName} (${payload.role}) requested a payout of $${amount.toFixed(2)} (≈ ₦${payoutAmountNGN.toLocaleString()}). Approve it directly from the Admin Dashboard.`,
        details: {
          'Request ID': txId,
          'Recipient': accountHolderName,
          'Role': payload.role,
          'Bank': bankName,
          'Account Number': `****${lastDigits}`,
          'Amount': `$${amount.toFixed(2)} (₦${payoutAmountNGN.toLocaleString()})`,
        },
      }).catch(err => console.warn('[Withdraw API] Admin notification email failed:', err));
    } catch { /* non-blocking */ }

    return sendSuccess(
      { transaction: withdrawalTx },
      'Withdrawal request submitted! Pending admin approval.'
    );

  } catch (err) {
    console.error('[Withdraw API POST]', err);
    return sendServerError('Failed to submit withdrawal request');
  }
}
