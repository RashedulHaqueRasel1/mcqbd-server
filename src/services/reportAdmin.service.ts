import mongoose from 'mongoose';
import { Report, ReportStatus } from '../models/report.model.js';
import { Post } from '../models/post.model.js';
import { User } from '../models/user.model.js';
import { ExamQuestion, ExamSet } from '../models/exam.model.js';
import { AppError } from '../utils/appError.js';
import { logger } from '../utils/logger.js';
import { searchTerms, termPattern } from '../utils/searchTerms.js';
import { buildSetContext } from './exam.service.js';
import { NotificationService } from './notification.service.js';
import { RestrictionService } from './restriction.service.js';

/** The admin's side of everything students report: list, one report in full, and the decision */

/** What a report is about */
const KINDS = ['question', 'post', 'user', 'support'] as const;
type Kind = (typeof KINDS)[number];

const KIND_FILTERS: Record<Kind, Record<string, unknown>> = {
  question: { reportType: 'exam_question' },
  post: { reportType: { $in: ['post', 'comment'] }, reportedUserId: null },
  user: { $or: [{ reportType: 'user' }, { reportType: { $ne: 'support' }, reportedUserId: { $ne: null } }] },
  support: { reportType: 'support' },
};

/** Support tickets start as "open"; to the admin that is the same as waiting */
const STATES = ['pending', 'in_progress', 'resolved', 'rejected'] as const;
type State = (typeof STATES)[number];

const STATE_FILTERS: Record<State, Record<string, unknown>> = {
  pending: { status: { $in: ['pending', 'open'] } },
  in_progress: { status: 'in_progress' },
  resolved: { status: 'resolved' },
  rejected: { status: 'rejected' },
};

const PAGE_SIZE = 20;

const kindOf = (r: { reportType?: string; reportedUserId?: unknown }): Kind =>
  r.reportType === 'support'
    ? 'support'
    : r.reportType === 'exam_question'
      ? 'question'
      : r.reportType === 'user' || r.reportedUserId
        ? 'user'
        : 'post';

const stateOf = (status?: string): State =>
  status === 'in_progress' || status === 'resolved' || status === 'rejected' ? status : 'pending';

/** null when the account no longer exists */
const person = (u: any) =>
  u?.name ? { id: String(u._id), name: u.name, username: u.username, avatarUrl: u.avatarUrl ?? '' } : null;

const contact = (u: any) =>
  u?.name ? { ...person(u)!, mobile: u.mobile ?? '', email: u.email ?? '', points: u.points ?? 0 } : null;

const textParam = (value: unknown) => (typeof value === 'string' ? value.trim() : '');

/** The other reports about the same post, question or person */
const sameTarget = (r: any): Record<string, unknown> | null => {
  const kind = kindOf(r);
  if (kind === 'post' && r.postId) return { postId: r.postId, reportedUserId: null };
  if (kind === 'question' && r.questionId) return { questionId: r.questionId };
  if (kind === 'user' && r.reportedUserId) return { reportedUserId: r.reportedUserId };
  return null; // each support message is its own matter
};

export class ReportAdminService {
  static async list(query: any) {
    const and: Record<string, unknown>[] = [];
    const kind = KINDS.find((k) => k === query?.kind);

    const terms = searchTerms(textParam(query?.search));
    for (const term of terms) {
      const pattern = termPattern(term);
      const [users, posts, questions] = await Promise.all([
        User.find({ $or: [{ name: pattern }, { username: pattern }, { mobile: pattern }] })
          .select('_id')
          .limit(200)
          .lean(),
        Post.find({ question: pattern }).select('_id').limit(200).lean(),
        ExamQuestion.find({ question: pattern }).select('_id').limit(200).lean(),
      ]);
      const userIds = users.map((u) => u._id);
      and.push({
        $or: [
          { reason: pattern },
          { description: pattern },
          { subject: pattern },
          { reporterId: { $in: userIds } },
          { reportedUserId: { $in: userIds } },
          { postId: { $in: posts.map((p) => p._id) } },
          { questionId: { $in: questions.map((q) => q._id) } },
        ],
      });
    }

    const withBase = (...extra: Record<string, unknown>[]) => {
      const all = [...and, ...extra];
      return all.length ? { $and: all } : {};
    };
    const state = STATES.find((s) => s === query?.status);
    const kindFilter = kind ? [KIND_FILTERS[kind]] : [];
    const stateFilter = state ? [STATE_FILTERS[state]] : [];
    const filter = withBase(...kindFilter, ...stateFilter);

    const total = await Report.countDocuments(filter);
    const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
    const page = Math.min(totalPages, Math.max(1, Math.floor(Number(query?.page) || 1)));

    // Each tab counts under the other tab row's choice
    const [kindCounts, stateCounts, reports] = await Promise.all([
      Promise.all(KINDS.map((k) => Report.countDocuments(withBase(KIND_FILTERS[k], ...stateFilter)))),
      Promise.all(STATES.map((s) => Report.countDocuments(withBase(...kindFilter, STATE_FILTERS[s])))),
      Report.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
        .populate('reporterId', 'name username avatarUrl')
        .populate('reportedUserId', 'name username avatarUrl')
        .populate('postId', 'question')
        .populate('questionId', 'question')
        .lean(),
    ]);

    return {
      items: reports.map((r: any) => {
        const itemKind = kindOf(r);
        const about =
          itemKind === 'post'
            ? r.postId?.question
            : itemKind === 'question'
              ? r.questionId?.question
              : itemKind === 'user'
                ? r.reportedUserId?.name
                : r.subject;
        return {
          id: String(r._id),
          kind: itemKind,
          status: stateOf(r.status),
          reason: r.reason,
          about: about ?? '',
          reporter: person(r.reporterId),
          createdAt: r.createdAt,
        };
      }),
      page,
      total,
      totalPages,
      kindCounts: Object.fromEntries(KINDS.map((k, i) => [k, kindCounts[i]])),
      stateCounts: Object.fromEntries(STATES.map((s, i) => [s, stateCounts[i]])),
    };
  }

  private static async find(reportId: unknown) {
    if (typeof reportId !== 'string' || !mongoose.isValidObjectId(reportId)) {
      throw new AppError('Invalid report ID', 400);
    }
    const report: any = await Report.findById(reportId).select('+history').lean();
    if (!report) throw new AppError('রিপোর্টটি পাওয়া যায়নি', 404);
    return report;
  }

  static async detail(reportId: unknown) {
    const report = await this.find(reportId);
    const kind = kindOf(report);
    const similarFilter = sameTarget(report);

    const [reporter, reporterTotal, similar, history] = await Promise.all([
      User.findById(report.reporterId).select('name username avatarUrl mobile email points').lean(),
      Report.countDocuments({ reporterId: report.reporterId }),
      similarFilter
        ? Report.find({ ...similarFilter, _id: { $ne: report._id } })
            .sort({ createdAt: -1 })
            .limit(50)
            .populate('reporterId', 'name username avatarUrl')
            .lean()
        : [],
      Promise.all(
        (report.history ?? []).map(async (h: any) => ({
          status: stateOf(h.status),
          reply: h.reply ?? '',
          at: h.at,
          by: h.by ? ((await User.findById(h.by).select('name').lean())?.name ?? '') : '',
        }))
      ),
    ]);

    // What the report is about; null once it has been removed from the database
    let post = null;
    let question = null;
    let user = null;
    if (kind === 'post' && report.postId) {
      const found: any = await Post.findById(report.postId)
        .populate('author', 'name username avatarUrl mobile email points')
        .lean();
      if (found) {
        post = {
          id: String(found._id),
          question: found.question,
          options: found.options ?? [],
          correctOptionIndex: found.correctOptionIndex,
          explanation: found.explanation ?? '',
          subject: found.subject ?? '',
          status: found.status ?? 'approved',
          isHidden: Boolean(found.isHidden),
          isDeleted: Boolean(found.isDeleted),
          suspendedUntil: found.suspendedUntil ?? null,
          author: contact(found.author),
        };
      }
    }
    if (kind === 'question' && report.questionId) {
      const found: any = await ExamQuestion.findById(report.questionId).lean();
      if (found) {
        const sets = await ExamSet.find({ questions: found._id })
          .populate('subjectId', 'name')
          .populate('chapterId', 'name')
          .populate('sourceId', 'name shortName')
          .lean();
        question = {
          id: String(found._id),
          question: found.question,
          options: found.options,
          correctAnswer: found.correctAnswer,
          explanation: found.explanation ?? '',
          updatedAt: found.updatedAt,
          sets: sets.map((s: any) => ({
            id: String(s._id),
            ...(({ title, parentTitle }) => ({ title, parentTitle }))(buildSetContext(s)),
            setNo: s.setNo ?? 1,
            category: s.category,
            isPublished: s.isPublished,
          })),
        };
      }
    }
    if (kind === 'user' && report.reportedUserId) {
      const found: any = await User.findById(report.reportedUserId)
        .select('name username avatarUrl mobile email points bio')
        .lean();
      if (found) {
        user = {
          ...contact(found)!,
          bio: found.bio ?? '',
          activeBans: (await RestrictionService.activeFor(String(found._id))).length,
        };
      }
    }

    return {
      report: {
        id: String(report._id),
        kind,
        status: stateOf(report.status),
        reason: report.reason,
        description: report.description ?? '',
        subject: report.subject ?? '',
        rating: report.rating ?? null,
        suggestedCorrectOption: report.suggestedCorrectOption ?? '',
        adminReply: report.adminReply ?? '',
        createdAt: report.createdAt,
        resolvedAt: report.resolvedAt ?? null,
      },
      reporter: reporter ? { ...contact(reporter)!, totalReports: reporterTotal } : null,
      post,
      question,
      user,
      similar: (similar as any[]).map((r) => ({
        id: String(r._id),
        reporter: person(r.reporterId),
        reason: r.reason,
        status: stateOf(r.status),
        createdAt: r.createdAt,
      })),
      history: history.reverse(),
    };
  }

  /**
   * Records the admin's decision and tells the reporter. With `includeSimilar` the waiting
   * reports about the same thing are closed the same way; `targetMessage` goes to whoever
   * was reported (the post's author or the user).
   */
  static async decide(adminId: string, reportId: unknown, body: any) {
    const report = await this.find(reportId);
    const status = (['in_progress', 'resolved', 'rejected'] as const).find((s) => s === body?.status);
    if (!status) throw new AppError('রিপোর্টের নতুন অবস্থা বেছে নিন', 400);
    const reply = textParam(body?.reply);
    if (!reply) throw new AppError('রিপোর্টকারীর জন্য একটি উত্তর লিখুন', 400);
    if (reply.length > 1000) throw new AppError('উত্তর ১০০০ অক্ষরের মধ্যে লিখুন', 400);
    const targetMessage = textParam(body?.targetMessage);
    if (targetMessage.length > 1000) throw new AppError('বার্তা ১০০০ অক্ষরের মধ্যে লিখুন', 400);

    const others =
      body?.includeSimilar === true && sameTarget(report)
        ? await Report.find({
            ...sameTarget(report),
            _id: { $ne: report._id },
            status: { $in: ['pending', 'open', 'in_progress'] },
          })
            .select('reporterId')
            .lean()
        : [];
    const closing = [report, ...others];
    const at = new Date();
    const done = status === 'resolved' || status === 'rejected';
    await Report.updateMany(
      { _id: { $in: closing.map((r) => r._id) } },
      {
        $set: { status: status as ReportStatus, adminReply: reply, resolvedAt: done ? at : null },
        $push: { history: { status, reply, by: adminId, at } },
      }
    );

    const kind = kindOf(report);
    const subject = kind === 'support' ? 'সাপোর্ট বার্তা' : 'রিপোর্ট';
    const title = {
      in_progress: `আপনার ${subject} দেখা হচ্ছে 🔎`,
      resolved: `আপনার ${subject}-এর সমাধান হয়েছে ✅`,
      rejected: `আপনার ${subject} পর্যালোচনা করা হয়েছে`,
    }[status];
    // One message each, even to someone who reported the same thing twice
    const recipients = [...new Set(closing.map((r) => String(r.reporterId)))];
    const targetId =
      kind === 'user'
        ? report.reportedUserId
        : kind === 'post' && report.postId
          ? (await Post.findById(report.postId).select('author').lean())?.author
          : null;

    try {
      await Promise.all(
        recipients.map((recipientId) =>
          NotificationService.createAndDispatch({ recipientId, title, message: reply, type: 'report_update' })
        )
      );
      if (targetMessage && targetId) {
        await NotificationService.createAndDispatch({
          recipientId: String(targetId),
          title: 'অ্যাডমিনের পক্ষ থেকে বার্তা 📢',
          message: targetMessage,
          type: 'notice',
        });
      }
    } catch (err) {
      // The decision stands even if telling someone fails
      logger.error({ err, reportId }, 'Report notification failed');
    }

    return { ...(await this.detail(String(report._id))), closed: closing.length };
  }
}
