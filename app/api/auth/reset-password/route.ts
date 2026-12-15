import { NextRequest } from 'next/server';
import { User, IUser } from '@/backend/models/User';
import { db, docToObject } from '@/backend/config/firebase';
import {
  sendSuccess,
  sendError,
  sendServerError,
} from '@/backend/utils/responseAppRouter';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const token = (body.token || '').trim();
    const code = (body.code || '').trim();
    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';

    if (!token && !code) {
      return sendError('Please enter your 6-digit verification code or use the password reset link.', 400);
    }

    if (code && !token) {
      if (!email || !email.includes('@')) {
        return sendError('A valid email address is required when resetting with a verification code.', 400);
      }
      if (!/^\d{6}$/.test(code)) {
        return sendError('Please enter a valid 6-digit verification code.', 400);
      }
    }

    if (!password || password.length < 8) {
      return sendError('Password must be at least 8 characters long.', 400);
    }

    // Look up user by email or token WITH password + history for reuse validation
    let user: (IUser & { id: string }) | null = null;
    if (email) {
      user = await User.findByEmail(email, { includePassword: true });
    }

    if (token) {
      if (!user || user.resetPasswordToken !== token) {
        // Fallback search across users collection by token
        const snap = await db.collection('users')
          .where('resetPasswordToken', '==', token)
          .limit(1)
          .get();
        if (!snap.empty) {
          user = docToObject<IUser>(snap.docs[0]);
        }
      }

      if (!user || !user.id || user.resetPasswordToken !== token) {
        return sendError('This password reset link is invalid or has already been used.', 400);
      }
    } else {
      if (!user || !user.id || user.resetPasswordCode !== code) {
        return sendError('Invalid or already used verification code. Please check your email and try again.', 400);
      }
    }

    // Check expiration
    if (!user.resetPasswordExpires) {
      return sendError('Reset code has expired. Please request a new one.', 400);
    }

    const expiresAt = new Date(user.resetPasswordExpires).getTime();
    if (Date.now() > expiresAt) {
      return sendError('This password reset code or link has expired. Please request a new one.', 400);
    }

    // Prevent reusing current or previously used passwords
    if (await User.isPasswordReused(user, password)) {
      return sendError(
        'You cannot reuse a password you have used before. Please choose a different password.',
        400
      );
    }

    // Pass plaintext password — User.updateOne handles hashing once and updating passwordHistory
    await User.updateOne(user.id, {
      password,
      passwordHistory: User.collectPasswordHashes(user),
      resetPasswordToken: undefined,
      resetPasswordCode: undefined,
      resetPasswordExpires: undefined,
      updatedAt: new Date(),
    });

    return sendSuccess(
      { updated: true },
      'Your password has been successfully reset! You can now log in.'
    );
  } catch (err) {
    console.error('[Reset Password Error]', err);
    return sendServerError('Failed to reset password. Please try again.');
  }
}
