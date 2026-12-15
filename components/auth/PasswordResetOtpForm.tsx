'use client';

import { useState, useRef } from 'react';
import Link from 'next/link';

interface PasswordResetOtpFormProps {
  initialEmail?: string;
  initialCode?: string;
  lockEmail?: boolean;
  role?: string;
  loginLink: string;
  onResendCode?: () => Promise<void>;
  onResetEmail?: () => void;
}

/**
 * Shared 6-digit OTP + new password form used after requesting a reset code
 * on /auth/forgot-password and when visiting /auth/reset-password without a link token.
 */
export default function PasswordResetOtpForm({
  initialEmail = '',
  initialCode = '',
  lockEmail = false,
  role = '',
  loginLink,
  onResendCode,
  onResetEmail,
}: PasswordResetOtpFormProps) {
  const cleanInitCode = initialCode.replace(/\D/g, '').slice(0, 6);
  const [email, setEmail] = useState(initialEmail);
  const [digits, setDigits] = useState<string[]>(() => {
    const arr = ['', '', '', '', '', ''];
    cleanInitCode.split('').forEach((c, i) => { arr[i] = c; });
    return arr;
  });
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [resendMessage, setResendMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [success, setSuccess] = useState(false);

  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);

  const handleDigitChange = (index: number, value: string) => {
    const char = value.replace(/\D/g, '').slice(-1);
    const next = [...digits];
    next[index] = char;
    setDigits(next);
    if (errorMessage) setErrorMessage('');
    if (char && index < 5) inputRefs.current[index + 1]?.focus();
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  const handlePaste = (e: React.ClipboardEvent) => {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (pasted.length > 0) {
      const next = ['', '', '', '', '', ''];
      pasted.split('').forEach((ch, idx) => { next[idx] = ch; });
      setDigits(next);
      inputRefs.current[Math.min(pasted.length, 5)]?.focus();
    }
    e.preventDefault();
  };

  const handleResend = async () => {
    setErrorMessage('');
    setResendMessage('');
    setIsResending(true);
    try {
      if (onResendCode) {
        await onResendCode();
      } else {
        const res = await fetch('/api/auth/forgot-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email: email.trim().toLowerCase(), role: role || undefined }),
        });
        const data = await res.json();
        if (!res.ok || !data.success) {
          setErrorMessage(data.message || 'Could not resend reset code.');
          return;
        }
      }
      setDigits(['', '', '', '', '', '']);
      setResendMessage('A fresh 6-digit code and reset link have been sent.');
      setTimeout(() => inputRefs.current[0]?.focus(), 50);
    } catch {
      setErrorMessage('Network error while resending code.');
    } finally {
      setIsResending(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setResendMessage('');

    const code = digits.join('');
    const normalizedEmail = email.trim().toLowerCase();

    if (!normalizedEmail || !normalizedEmail.includes('@')) {
      setErrorMessage('Please enter the email address associated with your account.');
      return;
    }

    if (!/^\d{6}$/.test(code)) {
      setErrorMessage('Please enter the complete 6-digit verification code from your email.');
      return;
    }

    if (password.length < 8) {
      setErrorMessage('Password must be at least 8 characters long.');
      return;
    }

    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.');
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: normalizedEmail, code, password }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMessage(data.message || 'Invalid or expired verification code.');
      } else {
        setSuccess(true);
      }
    } catch {
      setErrorMessage('A network error occurred. Please check your connection and try again.');
    } finally {
      setIsLoading(false);
    }
  };

  if (success) {
    return (
      <div className="space-y-6">
        <div className="p-4 bg-green-50 dark:bg-green-900/20 border border-green-200 dark:border-green-800 rounded-xl text-center">
          <span className="text-4xl block mb-2">🎉</span>
          <p className="text-sm text-green-900 dark:text-green-200 font-semibold">
            Password Reset Complete! Your password has been updated.
          </p>
        </div>

        <Link
          href={loginLink}
          className="block w-full py-3.5 px-4 bg-gold-600 hover:bg-gold-700 text-white text-center rounded-xl text-sm font-semibold transition-colors shadow-lg shadow-gold-600/20"
        >
          Sign In with New Password &rarr;
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {errorMessage && (
        <div className="p-3 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-xl text-red-600 dark:text-red-400 text-xs">
          {errorMessage}
        </div>
      )}

      {resendMessage && (
        <div className="p-3 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-xl text-emerald-700 dark:text-emerald-300 text-xs">
          {resendMessage}
        </div>
      )}

      {!lockEmail && (
        <div>
          <label
            htmlFor="otp-reset-email"
            className="block text-xs font-bold uppercase tracking-wider text-charcoal-700 dark:text-cool-gray-300 mb-1.5"
          >
            Account Email
          </label>
          <input
            id="otp-reset-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="name@example.com"
            className="w-full px-4 py-3 bg-cool-gray-50 dark:bg-charcoal-900 border border-cool-gray-300 dark:border-charcoal-700 rounded-xl text-sm text-charcoal-900 dark:text-white placeholder-cool-gray-400 focus:outline-none focus:ring-2 focus:ring-gold-500"
          />
        </div>
      )}

      <div>
        <div className="flex items-center justify-between mb-1.5">
          <label className="block text-xs font-bold uppercase tracking-wider text-charcoal-700 dark:text-cool-gray-300">
            6-Digit Verification Code
          </label>
          {email.trim().includes('@') && (
            <button
              type="button"
              onClick={handleResend}
              disabled={isResending}
              className="text-xs font-semibold text-gold-600 dark:text-gold-400 hover:underline disabled:opacity-50"
            >
              {isResending ? 'Sending...' : 'Resend code'}
            </button>
          )}
        </div>
        <div className="grid grid-cols-6 gap-2" onPaste={handlePaste}>
          {digits.map((digit, index) => (
            <input
              key={index}
              ref={(el) => { inputRefs.current[index] = el; }}
              type="text"
              inputMode="numeric"
              maxLength={1}
              aria-label={`Verification code digit ${index + 1}`}
              value={digit}
              onChange={(e) => handleDigitChange(index, e.target.value)}
              onKeyDown={(e) => handleKeyDown(index, e)}
              className="h-12 text-center text-lg font-bold bg-cool-gray-50 dark:bg-charcoal-900 border border-cool-gray-300 dark:border-charcoal-700 rounded-xl text-charcoal-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-gold-500"
            />
          ))}
        </div>
      </div>

      <div>
        <label
          htmlFor="otp-new-password"
          className="block text-xs font-bold uppercase tracking-wider text-charcoal-700 dark:text-cool-gray-300 mb-1.5"
        >
          New Password
        </label>
        <div className="relative">
          <input
            id="otp-new-password"
            type={showPassword ? 'text' : 'password'}
            required
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="At least 8 characters"
            className="w-full px-4 py-3 bg-cool-gray-50 dark:bg-charcoal-900 border border-cool-gray-300 dark:border-charcoal-700 rounded-xl text-sm text-charcoal-900 dark:text-white placeholder-cool-gray-400 focus:outline-none focus:ring-2 focus:ring-gold-500 pr-12"
          />
          <button
            type="button"
            onClick={() => setShowPassword(!showPassword)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-cool-gray-400 hover:text-charcoal-600 dark:hover:text-cool-gray-200 text-xs"
          >
            {showPassword ? 'Hide' : 'Show'}
          </button>
        </div>
      </div>

      <div>
        <label
          htmlFor="otp-confirm-password"
          className="block text-xs font-bold uppercase tracking-wider text-charcoal-700 dark:text-cool-gray-300 mb-1.5"
        >
          Confirm New Password
        </label>
        <input
          id="otp-confirm-password"
          type={showPassword ? 'text' : 'password'}
          required
          minLength={8}
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          placeholder="Re-enter your new password"
          className="w-full px-4 py-3 bg-cool-gray-50 dark:bg-charcoal-900 border border-cool-gray-300 dark:border-charcoal-700 rounded-xl text-sm text-charcoal-900 dark:text-white placeholder-cool-gray-400 focus:outline-none focus:ring-2 focus:ring-gold-500"
        />
      </div>

      <button
        type="submit"
        disabled={isLoading}
        className="w-full py-3.5 px-4 bg-gold-600 hover:bg-gold-700 disabled:opacity-50 text-white rounded-xl text-sm font-semibold transition-colors shadow-lg shadow-gold-600/20 flex items-center justify-center gap-2"
      >
        {isLoading ? (
          <>
            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            <span>Resetting Password...</span>
          </>
        ) : (
          'Verify Code & Reset Password'
        )}
      </button>

      <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2 text-xs">
        {onResetEmail ? (
          <button
            type="button"
            onClick={onResetEmail}
            className="font-semibold text-cool-gray-500 dark:text-cool-gray-400 hover:underline"
          >
            &larr; Use another email
          </button>
        ) : (
          <span />
        )}
        <Link
          href={loginLink}
          className="font-semibold text-gold-600 dark:text-gold-400 hover:underline"
        >
          Back to Sign In
        </Link>
      </div>
    </form>
  );
}

