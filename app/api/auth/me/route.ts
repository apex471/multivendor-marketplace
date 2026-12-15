import { NextRequest } from 'next/server';
import { User } from '@/backend/models/User';
import { verifyToken } from '@/backend/utils/jwt';
import {
  sendSuccess,
  sendUnauthorized,
  sendNotFound,
  sendServerError,
} from '@/backend/utils/responseAppRouter';

function extractBearer(request: NextRequest): string | null {
  const auth = request.headers.get('authorization');
  if (!auth?.startsWith('Bearer ')) return null;
  return auth.slice(7);
}

export async function GET(request: NextRequest) {
  try {
    const token = extractBearer(request);
    if (!token) return sendUnauthorized('No authentication token provided');

    const decoded = verifyToken(token);
    if (!decoded) return sendUnauthorized('Invalid or expired token');

    const user = await User.findById(decoded.userId);
    if (!user) return sendNotFound('User not found');

    return sendSuccess({
      user: {
        id: user.id,
        firstName: user.firstName,
        lastName: user.lastName,
        email: user.email,
        role: user.role,
        avatar: user.avatar || null,
        banner: user.banner || null,
        bio: user.bio || null,
        phoneNumber: user.phoneNumber || null,
        storeName: user.storeName || null,
        subdomain: user.subdomain || null,
        // Always return a boolean — old Firestore documents may have this field absent (undefined)
        // which serializes to missing-from-JSON and is treated as falsy on the frontend
        isEmailVerified: user.isEmailVerified ?? true,
        createdAt: user.createdAt,
        bankName: user.bankName || null,
        accountNumber: user.accountNumber || null,
        accountName: user.accountName || null,
        bankCode: user.bankCode || null,
      },
    }, 'User profile retrieved successfully');
  } catch (error) {
    console.error('Me route error:', error);
    return sendServerError('An error occurred while fetching user profile');
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const token = extractBearer(request);
    if (!token) return sendUnauthorized('Authentication required');

    const decoded = verifyToken(token);
    if (!decoded) return sendUnauthorized('Invalid or expired token');

    const user = await User.findByIdAndDelete(decoded.userId);
    if (!user) return sendNotFound('User not found');

    return sendSuccess({}, 'Account deleted successfully');
  } catch (error) {
    console.error('Delete account error:', error);
    return sendServerError('An error occurred while deleting account');
  }
}
