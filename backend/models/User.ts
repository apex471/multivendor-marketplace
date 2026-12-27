import { db, docToObject, snapToObject } from '@/backend/config/firebase';
import { FieldValue } from 'firebase-admin/firestore';
import bcrypt from 'bcryptjs';

export enum UserRole {
  CUSTOMER  = 'customer',
  VENDOR    = 'vendor',
  BRAND     = 'brand',
  ADMIN     = 'admin',
  LOGISTICS = 'logistics',
}

export interface IUserAddress {
  id: string;
  fullName: string;
  phone: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state: string;
  zipCode: string;
  country: string;
  isDefault: boolean;
}

export interface IUser {
  id?: string;
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  passwordHistory?: string[];
  phoneNumber?: string;
  role: UserRole;
  avatar?: string;
  banner?: string;
  bio?: string;
  googleId?: string;
  oauthProvider?: 'google' | 'github' | 'facebook';
  isEmailVerified: boolean;
  isPhoneVerified: boolean;
  isActive: boolean;
  emailVerificationToken?: string;
  emailVerificationExpires?: Date;
  resetPasswordToken?: string;
  resetPasswordCode?: string;
  resetPasswordExpires?: Date;
  applicationStatus: 'none' | 'pending' | 'approved' | 'rejected';
  applicationNotes?: string;
  suspensionReason?: string;
  lastLogin?: Date;
  addresses?: IUserAddress[];
  coordinates?: { lat: number; lng: number };
  storeName?: string;
  businessDescription?: string;
  website?: string;
  taxId?: string;
  socialLinks?: Record<string, string>;
  businessCity?: string;
  businessState?: string;
  subdomain?: string;
  bankName?: string;
  accountNumber?: string;
  accountName?: string;
  bankCode?: string;
  payoutAccountVerified?: boolean;
  payoutAccountUpdatedAt?: Date;
  pushSubscriptions?: any[];
  createdAt?: Date;
  updatedAt?: Date;
}

const USERS = 'users';

/** Remove keys with undefined values — Firestore rejects them */
function stripUndefined<T extends Record<string, unknown>>(obj: T): T {
  return Object.fromEntries(
    Object.entries(obj).filter(([, v]) => v !== undefined)
  ) as T;
}

/** Strip sensitive fields from a user object unless explicitly requested */
function stripSensitiveFields(
  user: IUser & { id: string },
  options?: { includePassword?: boolean; includeVerification?: boolean }
): IUser & { id: string } {
  if (!options?.includePassword) {
    delete (user as unknown as Record<string, unknown>).password;
    delete (user as unknown as Record<string, unknown>).passwordHistory;
  }
  if (!options?.includeVerification) {
    delete (user as unknown as Record<string, unknown>).emailVerificationToken;
    delete (user as unknown as Record<string, unknown>).emailVerificationExpires;
  }
  return user;
}

const BCRYPT_HASH_RE = /^\$2[aby]\$\d{2}\$.{53}$/;
const MAX_PASSWORD_HISTORY = 20;

export const User = {
  /** Collect all stored password hashes (current + history) for reuse checks */
  collectPasswordHashes(user: Partial<IUser>): string[] {
    const raw = [
      ...(user.password ? [user.password] : []),
      ...(Array.isArray(user.passwordHistory) ? user.passwordHistory : []),
    ];
    return Array.from(new Set(raw.filter((h): h is string => typeof h === 'string' && h.length > 0)));
  },

  /** Return true if plainPassword matches the current password or any stored historical password */
  async isPasswordReused(user: Partial<IUser>, plainPassword: string): Promise<boolean> {
    const hashes = this.collectPasswordHashes(user);
    for (const hash of hashes) {
      if (await bcrypt.compare(plainPassword, hash)) {
        return true;
      }
    }
    return false;
  },

  // ── Create ────────────────────────────────────────────────────────────────
  async create(data: Omit<IUser, 'id' | 'createdAt' | 'updatedAt'>): Promise<IUser & { id: string }> {
    // Hash password once unless already hashed
    const hashed = BCRYPT_HASH_RE.test(data.password)
      ? data.password
      : await bcrypt.hash(data.password, await bcrypt.genSalt(10));

    // Auto-approve all user roles to ensure no features are blocked after registration
    const applicationStatus = 'approved';

    const now = new Date();
    const doc: Record<string, unknown> = stripUndefined({
      ...data,
      password: hashed,
      passwordHistory: [hashed],
      applicationStatus,
      isEmailVerified: data.isEmailVerified ?? false,
      isPhoneVerified: data.isPhoneVerified ?? false,
      isActive: data.isActive ?? true,
      createdAt: now,
      updatedAt: now,
    });

    const ref = await db.collection(USERS).add(doc);
    return { id: ref.id, ...doc } as IUser & { id: string };
  },

  // ── Find by ID ────────────────────────────────────────────────────────────
  async findById(id: string, options?: { includePassword?: boolean; includeVerification?: boolean }): Promise<(IUser & { id: string }) | null> {
    const snap = await db.collection(USERS).doc(id).get();
    if (!snap.exists) return null;
    const user = docToObject<IUser>(snap)!;
    return stripSensitiveFields(user, options);
  },

  // ── Find one by field ─────────────────────────────────────────────────────
  async findOne(filter: Partial<IUser & { $or?: object[] }>, options?: { includePassword?: boolean; includeVerification?: boolean }): Promise<(IUser & { id: string }) | null> {
    let query = db.collection(USERS) as FirebaseFirestore.Query;

    // Handle simple equality filters
    for (const [key, value] of Object.entries(filter)) {
      if (key === '$or') continue;
      query = query.where(key, '==', value);
    }

    const snap = await query.limit(1).get();
    if (snap.empty) {
      // If we have $or filters, try them one by one
      if ((filter as any).$or) {
        const orFilters = (filter as any).$or as Array<Record<string, unknown>>;
        for (const orFilter of orFilters) {
          for (const [k, v] of Object.entries(orFilter)) {
            const s = await db.collection(USERS).where(k, '==', v).limit(1).get();
            if (!s.empty) {
              const u = docToObject<IUser>(s.docs[0])!;
              return stripSensitiveFields(u, options);
            }
          }
        }
      }
      return null;
    }

    const user = docToObject<IUser>(snap.docs[0])!;
    return stripSensitiveFields(user, options);
  },

  // ── Find by Email ─────────────────────────────────────────────────────────
  async findByEmail(email: string, options?: { includePassword?: boolean; includeVerification?: boolean }): Promise<(IUser & { id: string }) | null> {
    return this.findOne({ email }, options);
  },

  // ── Find many ────────────────────────────────────────────────────────────
  async find(filter: Record<string, unknown> = {}, opts?: { limit?: number; skip?: number; orderBy?: string; orderDir?: 'asc' | 'desc'; select?: string[] }): Promise<(IUser & { id: string })[]> {
    let query = db.collection(USERS) as FirebaseFirestore.Query;

    for (const [key, value] of Object.entries(filter)) {
      if (value !== undefined && value !== null) {
        query = query.where(key, '==', value);
      }
    }


    if (opts?.limit)   query = query.limit(opts.limit);

    const snap = await query.get();
    let results = snap.docs.map(d => docToObject<IUser>(d)!);

    // Handle skip manually (Firestore doesn't have native skip for security)
    if (opts?.skip) results = results.slice(opts.skip);

    // Remove sensitive fields
    return results.map(u => stripSensitiveFields(u));
  },

  // ── Count ────────────────────────────────────────────────────────────────
  async countDocuments(filter: Record<string, unknown> = {}): Promise<number> {
    let query = db.collection(USERS) as FirebaseFirestore.Query;
    for (const [key, value] of Object.entries(filter)) {
      if (value !== undefined && value !== null) {
        query = query.where(key, '==', value);
      }
    }
    const snap = await query.count().get();
    return snap.data().count;
  },

  // ── Update one ────────────────────────────────────────────────────────────
  async updateOne(id: string, updates: Partial<IUser>): Promise<void> {
    const data: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(updates)) {
      if (value === undefined) {
        data[key] = FieldValue.delete();
      } else {
        data[key] = value;
      }
    }
    data.updatedAt = new Date();

    // Hash password once if being updated, and maintain passwordHistory
    if (typeof data.password === 'string' && data.password.length > 0) {
      const hashed = BCRYPT_HASH_RE.test(data.password)
        ? data.password
        : await bcrypt.hash(data.password, await bcrypt.genSalt(10));

      let priorHashes: string[];
      if (Array.isArray(updates.passwordHistory)) {
        priorHashes = updates.passwordHistory;
      } else {
        const existingSnap = await db.collection(USERS).doc(id).get();
        const existingUser = existingSnap.exists ? docToObject<IUser>(existingSnap) : null;
        priorHashes = existingUser ? this.collectPasswordHashes(existingUser) : [];
      }

      data.password = hashed;
      data.passwordHistory = Array.from(new Set([hashed, ...priorHashes])).slice(0, MAX_PASSWORD_HISTORY);
    }
    await db.collection(USERS).doc(id).update(data);
  },

  // ── Update many ─────────────────────────────────────────────────────────
  async updateMany(filter: Record<string, unknown>, updates: Partial<IUser>): Promise<number> {
    let query = db.collection(USERS) as FirebaseFirestore.Query;
    for (const [key, value] of Object.entries(filter)) {
      if (value !== undefined) query = query.where(key, '==', value);
    }
    const snap = await query.get();
    const batch = db.batch();
    const data = { ...updates, updatedAt: new Date() };
    snap.docs.forEach(d => batch.update(d.ref, data as Record<string, unknown>));
    await batch.commit();
    return snap.docs.length;
  },

  // ── Delete ────────────────────────────────────────────────────────────────
  async findByIdAndDelete(id: string): Promise<(IUser & { id: string }) | null> {
    const snap = await db.collection(USERS).doc(id).get();
    if (!snap.exists) return null;
    const user = docToObject<IUser>(snap)!;
    await db.collection(USERS).doc(id).delete();
    return user;
  },

  // ── Compare password ──────────────────────────────────────────────────────
  // Accepts either:
  //   comparePassword(userId, plain)         — fetches hash from Firestore (1 read)
  //   comparePassword(userId, plain, hash)   — uses pre-fetched hash (0 reads)
  // Always prefer the 3-arg form when you already have the user document.
  async comparePassword(userId: string, plainPassword: string, preloadedHash?: string): Promise<boolean> {
    if (preloadedHash) {
      return bcrypt.compare(plainPassword, preloadedHash);
    }
    // Fallback: fetch the hash from Firestore (legacy path)
    const snap = await db.collection(USERS).doc(userId).get();
    if (!snap.exists) return false;
    const data = snap.data()!;
    return bcrypt.compare(plainPassword, data.password as string);
  },

  // ── Increment field ───────────────────────────────────────────────────────
  async increment(id: string, field: string, amount = 1): Promise<void> {
    await db.collection(USERS).doc(id).update({
      [field]: FieldValue.increment(amount),
      updatedAt: new Date(),
    });
  },
};
