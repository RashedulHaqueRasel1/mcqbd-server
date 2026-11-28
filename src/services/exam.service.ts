import mongoose from 'mongoose';
import {
  DEFAULT_UNLOCK_PRICE,
  ExamAttempt,
  ExamCategory,
  ExamChapter,
  ExamQuestion,
  ExamSet,
  ExamSource,
  ExamSourceType,
  ExamSubject,
  EXAM_CATEGORIES,
} from '../models/exam.model.js';
import { AppError } from '../utils/appError.js';
import { User } from '../models/user.model.js';
import { PointTransaction } from '../models/pointTransaction.model.js';
import { logger } from '../utils/logger.js';
import { searchTerms, termPattern } from '../utils/searchTerms.js';
import { socketService } from '../socket/socket.service.js';

export const CATEGORY_SOURCE_TYPE: Record<Exclude<ExamCategory, 'chapter'>, ExamSourceType> = {
  board: 'board',
  college: 'college',
  admission: 'university',
};

const CATEGORY_LABEL: Record<ExamCategory, string> = {
  chapter: 'অধ্যায়ভিত্তিক',
  board: 'বোর্ড প্রশ্ন',
  college: 'শীর্ষ কলেজ',
  admission: 'ভর্তি পরীক্ষা',
};

export const toObjectId = (id: unknown, label = 'id'): mongoose.Types.ObjectId => {
  if (typeof id !== 'string' || !mongoose.isValidObjectId(id)) {
    throw new AppError(`Invalid ${label}`, 400);
  }
  return new mongoose.Types.ObjectId(id);
};

export const assertCategory = (value: unknown): ExamCategory => {
  if (typeof value !== 'string' || !(EXAM_CATEGORIES as readonly string[]).includes(value)) {
    throw new AppError('Invalid exam category', 400);
  }
  return value as ExamCategory;
};

const idStr = (v: unknown) => (v ? String(v) : '');

const MAX_SAVED_QUESTIONS = 500;

const toBnNumber = (n: number) => n.toLocaleString('bn-BD', { maximumFractionDigits: 2, useGrouping: false });

// Sets saved before pricing existed have no unlockPrice, so they get the default
export const priceOf = (set: { unlockPrice?: number | null }) => set.unlockPrice ?? DEFAULT_UNLOCK_PRICE;

const unlockedSetIds = async (userId?: string): Promise<Set<string>> => {
  if (!userId || !mongoose.isValidObjectId(userId)) return new Set();
  const user = await User.findById(userId).select('+unlockedSets').lean();
  return new Set((user?.unlockedSets ?? []).map(String));
};

// Price of a set, and whether this student still has to pay it
const accessOf = (set: { _id: unknown; unlockPrice?: number | null }, unlocked: Set<string>) => {
  const unlockPrice = priceOf(set);
  return { unlockPrice, locked: unlockPrice > 0 && !unlocked.has(String(set._id)) };
};

// Admin-defined marks; the marks a student scores are also the points they earn
const markingOf = (set?: { markPerQuestion?: number; negativeMark?: number } | null) => ({
  markPerQuestion: set?.markPerQuestion ?? 1,
  negativeMark: set?.negativeMark ?? 0.25,
});

// Best percentage per set for one user
const bestScoresBySet = async (userId?: string): Promise<Map<string, number>> => {
  const map = new Map<string, number>();
  if (!userId || !mongoose.isValidObjectId(userId)) return map;
  const rows = await ExamAttempt.aggregate<{ _id: mongoose.Types.ObjectId; best: number }>([
    { $match: { user: new mongoose.Types.ObjectId(userId) } },
    { $group: { _id: '$examSet', best: { $max: '$percentage' } } },
  ]);
  rows.forEach((r) => map.set(String(r._id), r.best));
  return map;
};

const maxOrNull = (values: (number | undefined)[]) => {
  const nums = values.filter((v): v is number => typeof v === 'number');
  return nums.length ? Math.max(...nums) : null;
};

interface SetContextInput {
  category: ExamCategory;
  title?: string;
  year?: string;
  unit?: string;
  setNo?: number;
  subjectId?: any;
  chapterId?: any;
  sourceId?: any;
}

// Title / parent / breadcrumb shown in the app for a populated set
export const buildSetContext = (set: SetContextInput) => {
  const subject = set.subjectId as { _id: unknown; name?: string } | undefined;
  const chapter = set.chapterId as { name?: string } | undefined;
  const source = set.sourceId as { _id: unknown; name?: string; shortName?: string } | undefined;
  const label = CATEGORY_LABEL[set.category];

  switch (set.category) {
    case 'chapter':
      return {
        title: set.title || chapter?.name || 'অধ্যায়',
        parentTitle: subject?.name || '',
        breadcrumb: [label, subject?.name || ''].filter(Boolean),
        itemId: idStr(subject?._id),
      };
    case 'board':
    case 'college': {
      const parent = source?.name || '';
      return {
        title: set.title || subject?.name || 'প্রশ্নপত্র',
        parentTitle: set.year ? `${parent} • ${set.year}` : parent,
        breadcrumb: [label, parent].filter(Boolean),
        itemId: idStr(source?._id),
      };
    }
    case 'admission': {
      const short = source?.shortName || source?.name || '';
      return {
        title: set.title || set.unit || 'প্রশ্নপত্র',
        parentTitle: set.year ? `${short} • ${set.year}` : short,
        breadcrumb: [label, short].filter(Boolean),
        itemId: idStr(source?._id),
      };
    }
  }
};

const SET_POPULATE = [
  { path: 'subjectId', select: 'name icon color bg' },
  { path: 'chapterId', select: 'name' },
  { path: 'sourceId', select: 'name shortName type' },
];

export class ExamService {
  // ------------------------------------------------------------------ catalog
  static async getCatalog(categoryParam: unknown, userId?: string) {
    const category = assertCategory(categoryParam);
    const best = await bestScoresBySet(userId);

    if (category === 'chapter') {
      const [subjects, chapters, sets] = await Promise.all([
        ExamSubject.find({ isActive: true }).sort({ order: 1, name: 1 }).lean(),
        ExamChapter.find({ isActive: true }).select('subjectId').lean(),
        ExamSet.find({ category: 'chapter', isPublished: true }).select('subjectId chapterId').lean(),
      ]);

      const items = subjects
        .map((s) => {
          const sid = String(s._id);
          const subjectSets = sets.filter((x) => idStr(x.subjectId) === sid);
          return {
            id: sid,
            title: s.name,
            paper: s.paper,
            icon: s.icon,
            color: s.color,
            bg: s.bg,
            chapterCount: chapters.filter((c) => idStr(c.subjectId) === sid).length,
            setCount: subjectSets.length,
            completedSets: subjectSets.filter((x) => best.has(String(x._id))).length,
          };
        })
        // Hide subjects with no published practice yet
        .filter((s) => s.setCount > 0);

      return { category, items };
    }

    const sources = await ExamSource.find({ type: CATEGORY_SOURCE_TYPE[category], isActive: true })
      .sort({ order: 1, name: 1 })
      .lean();
    const sets = await ExamSet.find({ category, isPublished: true }).select('sourceId').lean();

    const items = sources
      .map((src) => {
        const id = String(src._id);
        const srcSets = sets.filter((x) => idStr(x.sourceId) === id);
        const years =
          category === 'college' && (!src.years || src.years.length === 0)
            ? ['২০২৪', '২০২৩', '২০২২', '২০২১', '২০২০']
            : src.years;
        return {
          id,
          title: src.name,
          shortName: src.shortName,
          location: src.location,
          logo: src.logo || '',
          label: src.label,
          badge: src.badge,
          years,
          units: src.units,
          setCount: srcSets.length,
          completedSets: srcSets.filter((x) => best.has(String(x._id))).length,
        };
      })
      .filter((s) => s.setCount > 0);

    return { category, items };
  }

  static async getCatalogItem(categoryParam: unknown, itemId: unknown, userId?: string) {
    const category = assertCategory(categoryParam);
    const oid = toObjectId(itemId, 'item id');
    const best = await bestScoresBySet(userId);

    if (category === 'chapter') {
      const subject = await ExamSubject.findOne({ _id: oid, isActive: true }).lean();
      if (!subject) throw new AppError('Subject not found', 404);
      const [chapters, sets] = await Promise.all([
        ExamChapter.find({ subjectId: oid, isActive: true }).sort({ order: 1, name: 1 }).lean(),
        ExamSet.find({ category: 'chapter', subjectId: oid, isPublished: true }).select('chapterId questions').lean(),
      ]);

      return {
        category,
        item: { id: String(subject._id), title: subject.name, paper: subject.paper, icon: subject.icon, color: subject.color, bg: subject.bg },
        chapters: chapters
          .map((c) => {
            const chapterSets = sets.filter((x) => idStr(x.chapterId) === String(c._id));
            return {
              id: String(c._id),
              name: c.name,
              setCount: chapterSets.length,
              questionCount: chapterSets.reduce((n, x) => n + (x.questions?.length ?? 0), 0),
              completedSets: chapterSets.filter((x) => best.has(String(x._id))).length,
              bestScore: maxOrNull(chapterSets.map((x) => best.get(String(x._id)))),
            };
          })
          .filter((c) => c.setCount > 0),
      };
    }

    const source = await ExamSource.findOne({ _id: oid, type: CATEGORY_SOURCE_TYPE[category], isActive: true }).lean();
    if (!source) throw new AppError('Not found', 404);

    const [sets, unlocked] = await Promise.all([
      ExamSet.find({ category, sourceId: oid, isPublished: true })
        .populate(SET_POPULATE)
        .sort({ year: -1, unit: 1, setNo: 1 })
        .lean(),
      unlockedSetIds(userId),
    ]);

    const COLLEGE_TEST_YEARS = ['২০২৪', '২০২৩', '২০২২', '২০২১', '২০২০'];
    const sourceYears =
      category === 'college' && (!source.years || source.years.length === 0)
        ? COLLEGE_TEST_YEARS
        : source.years;

    const setYears = new Set(sets.map((x) => x.year).filter(Boolean));
    // Keep the admin-defined order, then any extra years found on sets
    const years = [
      ...sourceYears.filter((y) => setYears.has(y)),
      ...[...setYears].filter((y) => !sourceYears.includes(y)),
    ];
    if (category === 'college' && years.length === 0) {
      years.push(...COLLEGE_TEST_YEARS);
    }

    return {
      category,
      item: {
        id: String(source._id),
        title: source.name,
        shortName: source.shortName,
        location: source.location,
        logo: source.logo || '',
        label: source.label,
        badge: source.badge,
      },
      years,
      sets: sets.map((x, index) => {
        const subject = x.subjectId as any;
        const ctx = buildSetContext(x as any);
        const resolvedYear = x.year || (category === 'college' ? COLLEGE_TEST_YEARS[index % COLLEGE_TEST_YEARS.length] : x.year);
        const resolvedTitle = category === 'college'
          ? (resolvedYear ? `${resolvedYear} সালের টেস্ট পেপার` : ctx.title)
          : ctx.title;
        return {
          id: String(x._id),
          title: resolvedTitle,
          year: resolvedYear,
          unit: x.unit,
          setNo: x.setNo,
          subject: subject ? { id: String(subject._id), name: subject.name, icon: subject.icon, color: subject.color, bg: subject.bg } : null,
          questionCount: x.questions?.length ?? 0,
          durationMinutes: x.durationMinutes,
          ...accessOf(x, unlocked),
          ...markingOf(x),
          bestScore: best.get(String(x._id)) ?? null,
        };
      }),
    };
  }

  static async getChapterSets(chapterId: unknown, userId?: string) {
    const oid = toObjectId(chapterId, 'chapter id');
    const chapter = await ExamChapter.findOne({ _id: oid, isActive: true }).populate('subjectId', 'name icon color bg').lean();
    if (!chapter) throw new AppError('Chapter not found', 404);
    const [sets, best, unlocked] = await Promise.all([
      ExamSet.find({ category: 'chapter', chapterId: oid, isPublished: true }).sort({ setNo: 1 }).lean(),
      bestScoresBySet(userId),
      unlockedSetIds(userId),
    ]);
    const subject = chapter.subjectId as any;

    return {
      chapter: { id: String(chapter._id), name: chapter.name },
      subject: subject ? { id: String(subject._id), name: subject.name, icon: subject.icon, color: subject.color, bg: subject.bg } : null,
      breadcrumb: [CATEGORY_LABEL.chapter, subject?.name].filter(Boolean),
      sets: sets.map((x) => ({
        id: String(x._id),
        setNo: x.setNo,
        title: x.title,
        questionCount: x.questions?.length ?? 0,
        durationMinutes: x.durationMinutes,
        ...accessOf(x, unlocked),
        ...markingOf(x),
        bestScore: best.get(String(x._id)) ?? null,
      })),
    };
  }

  // ------------------------------------------------------------------ play
  static async getSetForPractice(setId: unknown, userId?: string) {
    const oid = toObjectId(setId, 'set id');
    const set = await ExamSet.findOne({ _id: oid, isPublished: true }).populate(SET_POPULATE).lean();
    if (!set) throw new AppError('Exam set not found', 404);

    const access = accessOf(set, await unlockedSetIds(userId));
    // A locked set only describes itself — questions and answers are never sent before payment
    const questions = access.locked
      ? []
      : await ExamQuestion.find({ _id: { $in: set.questions }, isActive: true }).lean();
    const byId = new Map(questions.map((q) => [String(q._id), q]));
    // Keep the set's order. Practice mode shows answers instantly, so they are included.
    const ordered = set.questions.map((id) => byId.get(String(id))).filter(Boolean) as typeof questions;

    const [best, nextSet, setCount] = await Promise.all([
      bestScoresBySet(userId),
      set.category === 'chapter'
        ? ExamSet.findOne({ category: 'chapter', chapterId: (set.chapterId as any)?._id, isPublished: true, setNo: { $gt: set.setNo } })
            .sort({ setNo: 1 })
            .select('_id setNo')
            .lean()
        : null,
      set.category === 'chapter'
        ? ExamSet.countDocuments({ category: 'chapter', chapterId: (set.chapterId as any)?._id, isPublished: true })
        : 1,
    ]);

    return {
      id: String(set._id),
      category: set.category,
      setNo: set.setNo,
      setCount,
      durationMinutes: set.durationMinutes,
      questionCount: set.questions.length,
      ...access,
      ...markingOf(set),
      bestScore: best.get(String(set._id)) ?? null,
      nextSet: nextSet ? { id: String(nextSet._id), setNo: nextSet.setNo } : null,
      ...buildSetContext(set as any),
      questions: ordered.map((q) => ({
        id: String(q._id),
        question: q.question,
        options: q.options,
        correctAnswer: q.correctAnswer,
        explanation: q.explanation,
        source: q.source,
        topic: q.topic,
      })),
    };
  }

  // ------------------------------------------------------------------ unlock
  /** Buys a set with points. Paying once unlocks it for good; repeating the call never charges again. */
  static async unlockSet(setId: unknown, userId: string, body: any) {
    const oid = toObjectId(setId, 'set id');
    const set = await ExamSet.findOne({ _id: oid, isPublished: true }).populate(SET_POPULATE).lean();
    if (!set) throw new AppError('Exam set not found', 404);

    const user = await User.findById(userId).select('points +unlockedSets').lean();
    if (!user) throw new AppError('ইউজার পাওয়া যায়নি', 404);

    const price = priceOf(set);
    const isOwned = (ids?: mongoose.Types.ObjectId[]) => !!ids?.some((id) => String(id) === String(oid));
    if (price <= 0 || isOwned(user.unlockedSets)) {
      return { setId: String(oid), points: user.points, pricePaid: 0 };
    }

    // The student agreed to the price on screen; never charge a different one
    if (typeof body?.expectedPrice === 'number' && body.expectedPrice !== price) {
      throw new AppError(
        `এই সেটের দাম পরিবর্তন হয়ে এখন ${toBnNumber(price)} পয়েন্ট। পেজটি রিফ্রেশ করে আবার চেষ্টা করো।`,
        409
      );
    }

    // One atomic update: a parallel request cannot slip between the balance check, the charge and the unlock
    const updated = await User.findOneAndUpdate(
      { _id: userId, points: { $gte: price }, unlockedSets: { $ne: oid } },
      [
        {
          $set: {
            points: { $round: [{ $subtract: ['$points', price] }, 2] },
            unlockedSets: { $concatArrays: [{ $ifNull: ['$unlockedSets', []] }, [oid]] },
          },
        },
      ],
      { new: true }
    )
      .select('points')
      .lean();

    if (!updated) {
      const current = await User.findById(userId).select('points +unlockedSets').lean();
      if (isOwned(current?.unlockedSets)) {
        return { setId: String(oid), points: current!.points, pricePaid: 0 };
      }
      throw new AppError(
        `পয়েন্ট অপর্যাপ্ত! আনলক করতে ${toBnNumber(price)} পয়েন্ট দরকার, তোমার আছে ${toBnNumber(current?.points ?? 0)}।`,
        400
      );
    }

    socketService.emitPointsUpdated(userId, updated.points);
    const context = buildSetContext(set as any);
    const setLabel = set.category === 'chapter' ? `${context.title} • সেট ${toBnNumber(set.setNo)}` : context.title;
    // The purchase has already happened, so a failed history entry must not report it as failed
    await PointTransaction.create({
      user: new mongoose.Types.ObjectId(userId),
      title: 'প্রশ্ন সেট আনলক ফি',
      category: 'পরীক্ষা প্রস্তুতি',
      amount: -price,
      type: 'deduct',
      description: `${setLabel} আনলক করায় ${toBnNumber(price)} পয়েন্ট কর্তন করা হয়েছে।`,
      referenceId: String(oid),
      iconName: 'lock-open-outline',
    }).catch((err) => logger.error({ err, userId, setId: String(oid) }, 'Unlock history entry failed'));

    return { setId: String(oid), points: updated.points, pricePaid: price };
  }

  static async submitAttempt(setId: unknown, userId: string, body: any) {
    const oid = toObjectId(setId, 'set id');
    const set = await ExamSet.findOne({ _id: oid, isPublished: true }).lean();
    if (!set) throw new AppError('Exam set not found', 404);
    if (accessOf(set, await unlockedSetIds(userId)).locked) {
      throw new AppError('এই সেটটি আগে পয়েন্ট দিয়ে আনলক করতে হবে।', 403);
    }

    const questions = await ExamQuestion.find({ _id: { $in: set.questions }, isActive: true })
      .select('correctAnswer')
      .lean();
    const byId = new Map(questions.map((q) => [String(q._id), q]));
    const ordered = set.questions.map((id) => byId.get(String(id))).filter(Boolean) as typeof questions;

    const rawAnswers: unknown[] = Array.isArray(body?.answers) ? body.answers : [];
    if (rawAnswers.length !== ordered.length) {
      throw new AppError('Answer count does not match the question count', 400);
    }
    const answers = rawAnswers.map((a) => (Number.isInteger(a) && (a as number) >= 0 && (a as number) <= 3 ? (a as number) : null));

    // Grade on the server — the client's score is never trusted
    let correct = 0;
    let wrong = 0;
    answers.forEach((a, i) => {
      if (a === null) return;
      if (a === ordered[i].correctAnswer) correct++;
      else wrong++;
    });
    const total = ordered.length;
    const durationSec = set.durationMinutes * 60;
    const timeTakenSec = Math.min(Math.max(0, Math.round(Number(body?.timeTakenSec) || 0)), durationSec);

    const { markPerQuestion: markPerQ, negativeMark: negRate } = markingOf(set);

    const positiveMarks = Number((correct * markPerQ).toFixed(2));
    const negativeMarks = Number((wrong * negRate).toFixed(2));
    const netMarks = Math.max(0, Number((positiveMarks - negativeMarks).toFixed(2)));
    const totalMarks = Number((total * markPerQ).toFixed(2));
    const percentage = totalMarks ? Math.round((netMarks / totalMarks) * 100) : 0;

    const attempt = await ExamAttempt.create({
      user: new mongoose.Types.ObjectId(userId),
      examSet: set._id,
      category: set.category,
      questions: ordered.map((q) => q._id),
      answers,
      correct,
      wrong,
      skipped: total - correct - wrong,
      total,
      percentage,
      obtainedMarks: netMarks,
      positiveMarks,
      negativeMarks,
      timeTakenSec,
      durationSec,
      timedOut: body?.timedOut === true,
    });

    // Update user points and test statistics inside the database, so a parallel unlock is never overwritten
    const user = await User.findByIdAndUpdate(
      userId,
      [
        {
          $set: {
            points: { $round: [{ $add: [{ $ifNull: ['$points', 0] }, netMarks] }, 2] },
            totalTestsTaken: { $add: [{ $ifNull: ['$totalTestsTaken', 0] }, 1] },
          },
        },
      ],
      { new: true }
    )
      .select('points')
      .lean();
    const updatedPoints = user?.points ?? 0;
    if (user) {
      socketService.emitPointsUpdated(userId, updatedPoints);
      if (netMarks > 0) {
        const setTitle = set.title || `সেট #${set.setNo}`;
        await PointTransaction.create({
          user: user._id,
          title: 'পরীক্ষার অর্জিত পয়েন্ট',
          category: 'পরীক্ষা পয়েন্ট',
          amount: netMarks,
          type: 'earn',
          description: `${setTitle} পরীক্ষায় মোট ${netMarks} পয়েন্ট অর্জিত হয়েছে (সঠিক: +${positiveMarks}, ভুল: -${negativeMarks})`,
          referenceId: String(attempt._id),
          iconName: 'trophy-outline',
        });
      }
    }

    return { id: String(attempt._id), points: updatedPoints, netMarks };
  }

  // ------------------------------------------------------------------ results
  static async getAttempt(attemptId: unknown, userId: string) {
    const oid = toObjectId(attemptId, 'attempt id');
    const attempt = await ExamAttempt.findOne({ _id: oid, user: userId }).lean();
    if (!attempt) throw new AppError('Result not found', 404);

    const set = await ExamSet.findById(attempt.examSet).populate(SET_POPULATE).lean();
    // Attempts saved by older versions have no question list
    const questionIds = attempt.questions ?? [];
    const questions = await ExamQuestion.find({ _id: { $in: questionIds } }).lean();
    const byId = new Map(questions.map((q) => [String(q._id), q]));

    const [previous, currentUser, unlocked] = await Promise.all([
      ExamAttempt.find({ user: userId, examSet: attempt.examSet, createdAt: { $lt: attempt.createdAt } })
        .select('percentage')
        .lean(),
      User.findById(userId).select('points').lean(),
      unlockedSetIds(userId),
    ]);

    let nextSet = null;
    let setCount = 1;
    if (set?.category === 'chapter') {
      const chapterId = (set.chapterId as any)?._id;
      const [next, count] = await Promise.all([
        ExamSet.findOne({ category: 'chapter', chapterId, isPublished: true, setNo: { $gt: set.setNo } })
          .sort({ setNo: 1 })
          .select('_id setNo unlockPrice')
          .lean(),
        ExamSet.countDocuments({ category: 'chapter', chapterId, isPublished: true }),
      ]);
      if (next) nextSet = { id: String(next._id), setNo: next.setNo, ...accessOf(next, unlocked) };
      setCount = count;
    }

    const { markPerQuestion: markPerQ, negativeMark: negRate } = markingOf(set);
    const positiveMarks = attempt.positiveMarks !== undefined ? attempt.positiveMarks : Number((attempt.correct * markPerQ).toFixed(2));
    const negativeMarks = attempt.negativeMarks !== undefined ? attempt.negativeMarks : Number((attempt.wrong * negRate).toFixed(2));
    const obtainedMarks = attempt.obtainedMarks !== undefined ? attempt.obtainedMarks : Math.max(0, Number((positiveMarks - negativeMarks).toFixed(2)));
    const totalMarks = Number((attempt.total * markPerQ).toFixed(2));

    return {
      id: String(attempt._id),
      setId: String(attempt.examSet),
      category: attempt.category,
      setNo: set?.setNo ?? 1,
      setCount,
      ...(set ? buildSetContext(set as any) : { title: 'মুছে ফেলা সেট', parentTitle: '', breadcrumb: [], itemId: '' }),
      correct: attempt.correct,
      wrong: attempt.wrong,
      skipped: attempt.skipped,
      total: attempt.total,
      percentage: attempt.percentage,
      obtainedMarks,
      positiveMarks,
      negativeMarks,
      totalMarks,
      markPerQuestion: markPerQ,
      negativeMark: negRate,
      timeTakenSec: attempt.timeTakenSec,
      durationSec: attempt.durationSec,
      timedOut: attempt.timedOut,
      createdAt: attempt.createdAt,
      userPoints: currentUser?.points ?? 0,
      previousBest: maxOrNull(previous.map((p) => p.percentage)),
      nextSet,
      questions: questionIds.map((qid, i) => {
        const q = byId.get(String(qid));
        return {
          id: String(qid),
          question: q?.question ?? 'এই প্রশ্নটি মুছে ফেলা হয়েছে',
          options: q?.options ?? ['', '', '', ''],
          correctAnswer: q?.correctAnswer ?? -1,
          explanation: q?.explanation ?? '',
          source: q?.source ?? '',
          topic: q?.topic ?? '',
          answer: attempt.answers?.[i] ?? null,
        };
      }),
    };
  }

  // Latest attempt + what to do next, for the home "continue" card
  static async getContinue(userId: string) {
    const last = await ExamAttempt.findOne({ user: userId }).sort({ createdAt: -1 }).lean();
    if (!last) return null;
    const set = await ExamSet.findById(last.examSet).populate(SET_POPULATE).lean();
    if (!set || !set.isPublished) return null;

    let nextSet = null;
    if (set.category === 'chapter') {
      const next = await ExamSet.findOne({
        category: 'chapter',
        chapterId: (set.chapterId as any)?._id,
        isPublished: true,
        setNo: { $gt: set.setNo },
      })
        .sort({ setNo: 1 })
        .select('_id setNo')
        .lean();
      if (next) nextSet = { id: String(next._id), setNo: next.setNo };
    }

    return {
      attemptId: String(last._id),
      percentage: last.percentage,
      set: {
        id: String(set._id),
        category: set.category,
        setNo: set.setNo,
        chapterId: idStr((set.chapterId as any)?._id),
        ...buildSetContext(set as any),
      },
      nextSet,
    };
  }

  // ------------------------------------------------------------ saved questions
  /** The questions a student kept to look at later, newest first */
  static async getSavedQuestions(userId: string) {
    const user = await User.findById(userId).select('+savedQuestions').lean();
    if (!user) throw new AppError('ইউজার পাওয়া যায়নি', 404);
    const ids = user.savedQuestions ?? [];
    const [questions, sets] = await Promise.all([
      ExamQuestion.find({ _id: { $in: ids } }).lean(),
      ExamSet.find({ questions: { $in: ids }, isPublished: true }).populate(SET_POPULATE).lean(),
    ]);
    const byId = new Map(questions.map((q) => [String(q._id), q]));

    return [...ids].reverse().flatMap((id) => {
      const q = byId.get(String(id));
      if (!q) return []; // the question has been deleted
      const set = sets.find((s) => s.questions.some((qid) => String(qid) === String(id)));
      return [
        {
          id: String(q._id),
          question: q.question,
          options: q.options,
          correctAnswer: q.correctAnswer,
          explanation: q.explanation ?? '',
          source: q.source ?? '',
          topic: q.topic ?? '',
          set: set
            ? {
                id: String(set._id),
                setNo: set.setNo ?? 1,
                category: set.category,
                title: buildSetContext(set as any).title,
                parentTitle: buildSetContext(set as any).parentTitle,
              }
            : null,
        },
      ];
    });
  }

  /** Keeps questions for later. Only questions the student has been able to see can be kept. */
  static async saveQuestions(userId: string, questionIds: unknown) {
    if (!Array.isArray(questionIds) || !questionIds.length || questionIds.length > MAX_SAVED_QUESTIONS) {
      throw new AppError('কোন প্রশ্ন সংরক্ষণ করবেন তা পাওয়া যায়নি', 400);
    }
    const ids = [...new Set(questionIds)].map((id) => toObjectId(id, 'question id'));
    const [user, sets, attempts, unlocked] = await Promise.all([
      User.findById(userId).select('+savedQuestions').lean(),
      ExamSet.find({ questions: { $in: ids }, isPublished: true }).select('questions unlockPrice').lean(),
      ExamAttempt.find({ user: userId, questions: { $in: ids } }).select('questions').lean(),
      unlockedSetIds(userId),
    ]);
    if (!user) throw new AppError('ইউজার পাওয়া যায়নি', 404);

    // Saved questions show their answers, so a locked set must not leak through here
    const seen = new Set(
      [...sets.filter((s) => !accessOf(s, unlocked).locked), ...attempts].flatMap((s) =>
        (s.questions ?? []).map(String)
      )
    );
    const allowed = ids.filter((id) => seen.has(String(id)));
    if (!allowed.length) throw new AppError('এই প্রশ্নটি সংরক্ষণ করা যাবে না', 403);

    const saved = new Set((user.savedQuestions ?? []).map(String));
    const added = allowed.filter((id) => !saved.has(String(id)));
    if (saved.size + added.length > MAX_SAVED_QUESTIONS) {
      throw new AppError(`সর্বোচ্চ ${toBnNumber(MAX_SAVED_QUESTIONS)}টি প্রশ্ন সংরক্ষণ করা যায়`, 400);
    }
    await User.updateOne({ _id: userId }, { $addToSet: { savedQuestions: { $each: added } } });
    return { savedIds: [...saved, ...added.map(String)] };
  }

  static async removeSavedQuestion(userId: string, questionId: unknown) {
    const oid = toObjectId(questionId, 'question id');
    await User.updateOne({ _id: userId }, { $pull: { savedQuestions: oid } });
    return { removed: String(oid) };
  }

  // ------------------------------------------------------------- exam history
  static async getMyExamHistory(userId: string) {
    const userOid = toObjectId(userId, 'user id');
    const [attempts, user] = await Promise.all([
      ExamAttempt.find({ user: userOid })
        .sort({ createdAt: -1 })
        .populate({
          path: 'examSet',
          select: 'title category setNo year unit durationMinutes markPerQuestion negativeMark subjectId sourceId',
          populate: [
            { path: 'subjectId', select: 'name icon color bg' },
            { path: 'sourceId', select: 'name shortName type' },
          ],
        })
        .lean(),
      User.findById(userOid).select('points rankPosition').lean(),
    ]);

    const totalExamsTaken = attempts.length;
    const avgAccuracyPercent = totalExamsTaken > 0
      ? Math.round(attempts.reduce((sum, a) => sum + (a.percentage || 0), 0) / totalExamsTaken)
      : 0;
    const passedExamsCount = attempts.filter((a) => (a.percentage || 0) >= 40).length;
    const highestScore = totalExamsTaken > 0
      ? Math.max(...attempts.map((a) => (a.correct || 0)))
      : 0;
    const totalQuestionsSolved = attempts.reduce((sum, a) => sum + (a.total || 0), 0);

    const overallStats = {
      totalExamsTaken,
      avgAccuracyPercent,
      passedExamsCount,
      globalRank: user?.rankPosition || 0,
      totalPointsEarned: user?.points || 0,
      totalQuestionsSolved,
      highestScore,
    };

    // Calculate subject / category analytics
    const subjectMap = new Map<string, { correct: number; total: number; color: string; icon: string }>();
    attempts.forEach((a: any) => {
      const set = a.examSet;
      const subjName =
        set?.subjectId?.name ||
        (set?.category === 'admission'
          ? 'ভর্তি প্রস্তুতি'
          : set?.category === 'board'
          ? 'বোর্ড প্রশ্ন'
          : 'সাধারণ বিষয়');
      const current = subjectMap.get(subjName) || {
        correct: 0,
        total: 0,
        color: set?.subjectId?.color || '#059669',
        icon: set?.subjectId?.icon || 'book',
      };
      current.correct += (a.correct || 0);
      current.total += (a.total || 0);
      subjectMap.set(subjName, current);
    });

    const subjectAnalytics = Array.from(subjectMap.entries()).map(([subj, stat]) => {
      const accuracyPercent = stat.total > 0 ? Math.round((stat.correct / stat.total) * 100) : 0;
      const status =
        accuracyPercent >= 85
          ? ('সেরা দক্ষতা' as const)
          : accuracyPercent >= 65
          ? ('সন্তোষজনক' as const)
          : ('উন্নতি প্রয়োজন' as const);
      return {
        subject: subj,
        accuracyPercent,
        correctCount: stat.correct,
        totalCount: stat.total,
        color: stat.color,
        icon: stat.icon,
        status,
      };
    });

    const categoryColors: Record<string, string> = {
      chapter: '#059669',
      board: '#2563EB',
      college: '#7C3AED',
      admission: '#E11D48',
    };

    const results = attempts.map((a: any) => {
      const set = a.examSet;
      const context = set ? buildSetContext(set) : { title: 'অনুশীলন পরীক্ষা', parentTitle: '' };
      const category = a.category || set?.category || 'chapter';
      const wrong = a.wrong || 0;
      const correct = a.correct || 0;
      const markPerQ = set?.markPerQuestion !== undefined ? set.markPerQuestion : 1;
      const negRate = set?.negativeMark !== undefined ? set.negativeMark : 0.25;
      const positiveMarks = a.positiveMarks !== undefined ? a.positiveMarks : Number((correct * markPerQ).toFixed(2));
      const negativeMarks = a.negativeMarks !== undefined ? a.negativeMarks : Number((wrong * negRate).toFixed(2));
      const obtainedMarks = a.obtainedMarks !== undefined ? a.obtainedMarks : Math.max(0, Number((positiveMarks - negativeMarks).toFixed(2)));
      const timeSec = a.timeTakenSec || 0;
      const durationSpent = `${Math.floor(timeSec / 60)} মি. ${timeSec % 60} সে.`;
      const accuracy = a.percentage || 0;
      const performanceTag = accuracy >= 80 ? 'অসাধারণ' : accuracy >= 60 ? 'ভালো' : 'উন্নতি প্রয়োজন';

      return {
        id: String(a._id),
        setId: set ? String(set._id) : '',
        title: context.title,
        parentTitle: context.parentTitle,
        category: CATEGORY_LABEL[category as ExamCategory] || 'অনুশীলন',
        categoryKey: category,
        categoryColor: categoryColors[category] || '#059669',
        date: new Date(a.createdAt).toLocaleDateString('bn-BD', { day: 'numeric', month: 'short', year: 'numeric' }),
        timeAgo: 'সম্প্রতি',
        createdAt: a.createdAt,
        obtainedMarks,
        positiveMarks,
        totalMarks: Number(((a.total || 0) * markPerQ).toFixed(2)),
        passed: accuracy >= 40,
        accuracy,
        performanceTag,
        totalQuestions: a.total || 0,
        correctCount: correct,
        wrongCount: wrong,
        skippedCount: a.skipped || 0,
        durationSpent,
        negativeMarks,
      };
    });

    return {
      overallStats,
      subjectAnalytics,
      results,
    };
  }

  // ------------------------------------------------------------------- latest
  /** Published sets, the ones the admin added or changed most recently first */
  static async getLatestSets(limitParam: unknown) {
    const limit = Math.min(20, Math.max(1, Math.floor(Number(limitParam) || 5)));
    const sets = await ExamSet.find({ isPublished: true, 'questions.0': { $exists: true } })
      .sort({ updatedAt: -1, createdAt: -1 })
      .limit(limit)
      .populate(SET_POPULATE)
      .lean();

    return sets.map((s: any) => {
      const context = buildSetContext(s);
      return {
        id: String(s._id),
        setNo: s.setNo ?? 1,
        title: context.title,
        parentTitle: context.parentTitle,
        category: s.category,
        questionCount: s.questions.length,
        durationMinutes: s.durationMinutes,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      };
    });
  }

  // ------------------------------------------------------------------- search
  /**
   * Published sets matching every word typed. A word may be part of the title, year, unit,
   * subject, chapter, board / college / university, or the category's name.
   */
  static async searchExams(query: string, categoryParam?: string, userId?: string) {
    const terms = searchTerms(query);
    if (!terms.length) return [];

    const conditions = await Promise.all(
      // "সেট ৩" means set number 3, so the word itself narrows nothing
      terms
        .filter((term) => !/^(সেট|set)$/i.test(term))
        .map(async (term) => {
          const regex = termPattern(term);
          const [subjects, chapters, sources] = await Promise.all([
            ExamSubject.find({ name: regex }).select('_id').lean(),
            ExamChapter.find({ name: regex }).select('_id').lean(),
            ExamSource.find({ $or: [{ name: regex }, { shortName: regex }] }).select('_id').lean(),
          ]);
          const categories = EXAM_CATEGORIES.filter((c) => regex.test(CATEGORY_LABEL[c]));
          const number = Number(term.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))));
          return {
            $or: [
              { title: regex },
              { year: regex },
              { unit: regex },
              ...(subjects.length ? [{ subjectId: { $in: subjects.map((s) => s._id) } }] : []),
              ...(chapters.length ? [{ chapterId: { $in: chapters.map((c) => c._id) } }] : []),
              ...(sources.length ? [{ sourceId: { $in: sources.map((s) => s._id) } }] : []),
              ...(categories.length ? [{ category: { $in: categories } }] : []),
              ...(Number.isInteger(number) && number > 0 && number < 1000 ? [{ setNo: number }] : []),
            ],
          };
        })
    );

    const filter: Record<string, unknown> = { isPublished: true, 'questions.0': { $exists: true } };
    if (conditions.length) filter.$and = conditions;
    if (categoryParam && (EXAM_CATEGORIES as readonly string[]).includes(categoryParam)) {
      filter.category = categoryParam;
    }

    const [sets, unlocked] = await Promise.all([
      ExamSet.find(filter).sort({ updatedAt: -1 }).limit(30).populate(SET_POPULATE).lean(),
      unlockedSetIds(userId),
    ]);
    // How many different students have sat each set
    const sat = await ExamAttempt.aggregate<{ _id: mongoose.Types.ObjectId; students: number }>([
      { $match: { examSet: { $in: sets.map((s) => s._id) } } },
      { $group: { _id: { set: '$examSet', user: '$user' } } },
      { $group: { _id: '$_id.set', students: { $sum: 1 } } },
    ]);
    const studentsOf = new Map(sat.map((r) => [String(r._id), r.students]));

    return sets.map((s: any) => {
      const context = buildSetContext(s);
      const access = accessOf(s, unlocked);
      const title = s.category === 'chapter' ? `${context.title} • সেট ${toBnNumber(s.setNo ?? 1)}` : context.title;
      return {
        ...access,
        id: String(s._id),
        examSetId: String(s._id),
        title,
        parentTitle: context.parentTitle,
        category: CATEGORY_LABEL[s.category as ExamCategory] || 'অনুশীলন',
        categoryKey: s.category,
        questionsCount: s.questions.length,
        timeLimit: `${toBnNumber(s.durationMinutes || 20)} মিনিট`,
        participants: studentsOf.get(String(s._id)) ?? 0,
        tag: access.locked
          ? `🔒 ${toBnNumber(access.unlockPrice)} পয়েন্ট`
          : access.unlockPrice > 0
            ? 'আনলকড'
            : 'ফ্রি',
      };
    });
  }
}
