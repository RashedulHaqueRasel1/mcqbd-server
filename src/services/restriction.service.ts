import mongoose from 'mongoose';
import { RESTRICTION_TYPES, RestrictionType, UserRestriction } from '../models/restriction.model.js';
import { User } from '../models/user.model.js';
import { AppError } from '../utils/appError.js';
import { logger } from '../utils/logger.js';
import { socketService } from '../socket/socket.service.js';
import { NotificationService } from './notification.service.js';

export const RESTRICTION_LABELS: Record<RestrictionType, string> = {
  login: 'লগইন করতে',
  exam: 'পরীক্ষা দিতে',
  unlock: 'প্রশ্ন সেট আনলক করতে',
  post: 'ফিডে পোস্ট করতে',
  comment: 'কমেন্ট করতে',
  like: 'লাইক দিতে',
  vote: 'পোস্টের প্রশ্নে উত্তর দিতে',
  follow: 'কাউকে ফলো করতে',
  report: 'রিপোর্ট করতে',
  profile: 'প্রোফাইল এডিট করতে',
};

const MAX_MINUTES = 5 * 365 * 24 * 60;

/** What the restricted user is told */
export interface PublicRestriction {
  id: string;
  types: RestrictionType[];
  reason: string;
  expiresAt: Date | null;
  createdAt: Date;
}

const publicOf = (r: any): PublicRestriction => ({
  id: String(r._id),
  types: r.types,
  reason: r.reason,
  expiresAt: r.expiresAt ?? null,
  createdAt: r.createdAt,
});

/** Mongo condition for bans that are in force now */
export const activeCondition = (now = new Date()) => ({
  liftedAt: null,
  $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
});

export const formatUntil = (expiresAt: Date | null) =>
  expiresAt
    ? `${new Date(expiresAt).toLocaleString('bn-BD', {
        timeZone: 'Asia/Dhaka',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      })} পর্যন্ত`
    : 'অ্যাডমিন তুলে না নেওয়া পর্যন্ত';

// Every signed-in request asks whether the user is banned, so the answer is kept briefly.
// Changes made through this service clear it at once.
const CACHE_MS = 10_000;
const cache = new Map<string, { at: number; list: PublicRestriction[] }>();

export class RestrictionService {
  /** Bans in force for a user right now */
  static async activeFor(userId: string): Promise<PublicRestriction[]> {
    if (!mongoose.isValidObjectId(userId)) return [];
    const now = Date.now();
    let entry = cache.get(userId);
    if (!entry || now - entry.at > CACHE_MS) {
      const rows = await UserRestriction.find({ user: userId, ...activeCondition() }).sort({ createdAt: -1 }).lean();
      entry = { at: now, list: rows.map(publicOf) };
      if (cache.size > 20_000) cache.clear();
      cache.set(userId, entry);
    }
    // A timed ban may have ended since it was cached
    return entry.list.filter((r) => !r.expiresAt || new Date(r.expiresAt).getTime() > now);
  }

  /** The ban that blocks this action, preferring the one that lasts longest */
  static async find(userId: string, type: RestrictionType): Promise<PublicRestriction | null> {
    const lasts = (r: PublicRestriction) => (r.expiresAt ? new Date(r.expiresAt).getTime() : Infinity);
    const matches = (await this.activeFor(userId)).filter((r) => r.types.includes(type));
    return matches.sort((a, b) => lasts(b) - lasts(a))[0] ?? null;
  }

  /** Throws a 403 that tells the app why, and for how long, the action is blocked */
  static async assertAllowed(userId: string, type: RestrictionType) {
    const restriction = await this.find(userId, type);
    if (!restriction) return;
    const what =
      type === 'login' ? 'আপনার অ্যাকাউন্ট ব্যান করা হয়েছে।' : `আপনি ব্যান হয়েছেন, তাই ${RESTRICTION_LABELS[type]} পারবেন না।`;
    throw new AppError(
      `${what} কারণ: ${restriction.reason}। মেয়াদ: ${formatUntil(restriction.expiresAt)}। অ্যাডমিনের সাথে যোগাযোগ করুন।`,
      403,
      true,
      type === 'login' ? 'ACCOUNT_BANNED' : 'RESTRICTED',
      { action: type, restriction }
    );
  }

  // ------------------------------------------------------------ admin
  static async history(userId: string) {
    if (!mongoose.isValidObjectId(userId)) throw new AppError('Invalid user ID', 400);
    const rows = await UserRestriction.find({ user: userId })
      .sort({ createdAt: -1 })
      .limit(100)
      .populate('createdBy', 'name')
      .populate('liftedBy', 'name')
      .lean();
    const now = Date.now();
    return rows.map((r: any) => ({
      ...publicOf(r),
      status: r.liftedAt ? 'lifted' : r.expiresAt && r.expiresAt.getTime() <= now ? 'expired' : 'active',
      liftedAt: r.liftedAt,
      createdBy: r.createdBy?.name ?? '',
      liftedBy: r.liftedBy?.name ?? '',
    }));
  }

  static async create(adminId: string, userId: string, body: any) {
    if (!mongoose.isValidObjectId(userId)) throw new AppError('Invalid user ID', 400);
    const user = await User.findById(userId).select('role').lean();
    if (!user) throw new AppError('ইউজার পাওয়া যায়নি', 404);
    if (userId === adminId) throw new AppError('নিজের অ্যাকাউন্ট ব্যান করা যাবে না', 400);
    if (user.role === 'admin') throw new AppError('অ্যাডমিন অ্যাকাউন্ট ব্যান করা যাবে না', 400);

    const requested: unknown[] = Array.isArray(body?.types) ? body.types : [];
    const types = RESTRICTION_TYPES.filter((t) => requested.includes(t));
    if (!types.length || requested.some((t) => !(RESTRICTION_TYPES as readonly unknown[]).includes(t))) {
      throw new AppError('কী কী বন্ধ হবে তা ঠিকভাবে বেছে নিন', 400);
    }
    const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
    if (!reason) throw new AppError('ব্যানের কারণ লিখতে হবে', 400);
    if (reason.length > 500) throw new AppError('কারণ ৫০০ অক্ষরের মধ্যে লিখুন', 400);

    // Either a length of time, or an end date, or neither (until lifted)
    let expiresAt: Date | null = null;
    if (body?.durationMinutes !== undefined && body.durationMinutes !== null) {
      const minutes = Number(body.durationMinutes);
      if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_MINUTES) {
        throw new AppError('ব্যানের সময় সঠিক নয়', 400);
      }
      expiresAt = new Date(Date.now() + minutes * 60_000);
    } else if (body?.expiresAt) {
      expiresAt = new Date(body.expiresAt);
      if (Number.isNaN(expiresAt.getTime()) || expiresAt.getTime() <= Date.now()) {
        throw new AppError('ব্যান শেষ হওয়ার সময় ভবিষ্যতের হতে হবে', 400);
      }
    }

    await UserRestriction.create({ user: userId, types, reason, expiresAt, createdBy: adminId });
    const blocked = types.map((t) => RESTRICTION_LABELS[t]).join(', ');
    await this.announce(
      userId,
      'আপনার অ্যাকাউন্টে ব্যান দেওয়া হয়েছে ⛔',
      `আপনি ${blocked} পারবেন না।\nকারণ: ${reason}\nমেয়াদ: ${formatUntil(expiresAt)}`
    );
    return this.history(userId);
  }

  static async lift(adminId: string, userId: string, restrictionId: string) {
    if (!mongoose.isValidObjectId(userId) || !mongoose.isValidObjectId(restrictionId)) {
      throw new AppError('Invalid ID', 400);
    }
    const lifted = await UserRestriction.findOneAndUpdate(
      { _id: restrictionId, user: userId, ...activeCondition() },
      { $set: { liftedAt: new Date(), liftedBy: adminId } }
    ).lean();
    if (!lifted) throw new AppError('এই ব্যানটি আর চালু নেই', 404);

    const allowed = lifted.types.map((t) => RESTRICTION_LABELS[t]).join(', ');
    await this.announce(
      userId,
      'আপনার ব্যান তুলে নেওয়া হয়েছে ✅',
      `অ্যাডমিন একটি ব্যান তুলে নিয়েছেন (${allowed})।`
    );
    return this.history(userId);
  }

  /** Clears the cached answer and tells the user; the ban stands even if telling them fails */
  private static async announce(userId: string, title: string, message: string) {
    cache.delete(userId);
    try {
      await NotificationService.createAndDispatch({ recipientId: userId, title, message, type: 'restriction' });
      socketService.emitRestrictionsUpdated(userId);
    } catch (err) {
      logger.error({ err, userId }, 'Restriction notification failed');
    }
  }

  /** Ids of users with a ban in force, split into "cannot log in" and "limited in other ways" */
  static async bannedUserIds() {
    const rows = await UserRestriction.find(activeCondition()).select('user types').lean();
    const login = new Map<string, mongoose.Types.ObjectId>();
    const all = new Map<string, mongoose.Types.ObjectId>();
    for (const r of rows) {
      all.set(String(r.user), r.user);
      if (r.types.includes('login')) login.set(String(r.user), r.user);
    }
    return {
      login: [...login.values()],
      limited: [...all.entries()].filter(([id]) => !login.has(id)).map(([, id]) => id),
    };
  }
}
