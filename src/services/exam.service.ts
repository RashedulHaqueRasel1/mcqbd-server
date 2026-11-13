import mongoose from 'mongoose';
import {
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

    const sets = await ExamSet.find({ category, sourceId: oid, isPublished: true })
      .populate(SET_POPULATE)
      .sort({ year: -1, unit: 1, setNo: 1 })
      .lean();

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
          isPremium: x.isPremium,
          bestScore: best.get(String(x._id)) ?? null,
        };
      }),
    };
  }

  static async getChapterSets(chapterId: unknown, userId?: string) {
    const oid = toObjectId(chapterId, 'chapter id');
    const chapter = await ExamChapter.findOne({ _id: oid, isActive: true }).populate('subjectId', 'name icon color bg').lean();
    if (!chapter) throw new AppError('Chapter not found', 404);
    const [sets, best] = await Promise.all([
      ExamSet.find({ category: 'chapter', chapterId: oid, isPublished: true }).sort({ setNo: 1 }).lean(),
      bestScoresBySet(userId),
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
        isPremium: x.isPremium,
        bestScore: best.get(String(x._id)) ?? null,
      })),
    };
  }

  // ------------------------------------------------------------------ play
  static async getSetForPractice(setId: unknown, userId?: string) {
    const oid = toObjectId(setId, 'set id');
    const set = await ExamSet.findOne({ _id: oid, isPublished: true }).populate(SET_POPULATE).lean();
    if (!set) throw new AppError('Exam set not found', 404);
    if (set.isPremium) throw new AppError('এটি প্রিমিয়াম সেট। শীঘ্রই আনলক করা যাবে।', 403);

    const questions = await ExamQuestion.find({ _id: { $in: set.questions }, isActive: true }).lean();
    const byId = new Map(questions.map((q) => [String(q._id), q]));
    // Keep the set's order. Practice mode shows answers instantly, so they are included.
    const ordered = set.questions.map((id) => byId.get(String(id))).filter(Boolean) as typeof questions;

    const [best, nextSet, setCount] = await Promise.all([
      bestScoresBySet(userId),
      set.category === 'chapter'
        ? ExamSet.findOne({ category: 'chapter', chapterId: (set.chapterId as any)?._id, isPublished: true, setNo: { $gt: set.setNo } })
            .sort({ setNo: 1 })
            .select('_id setNo isPremium')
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
      bestScore: best.get(String(set._id)) ?? null,
      nextSet: nextSet ? { id: String(nextSet._id), setNo: nextSet.setNo, isPremium: nextSet.isPremium } : null,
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

  static async submitAttempt(setId: unknown, userId: string, body: any) {
    const oid = toObjectId(setId, 'set id');
    const set = await ExamSet.findOne({ _id: oid, isPublished: true }).lean();
    if (!set) throw new AppError('Exam set not found', 404);
    if (set.isPremium) throw new AppError('Premium set is locked', 403);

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

    const netMarks = Math.max(0, correct * 1 - wrong * 0.25);
    const percentage = total ? Math.round((netMarks / total) * 100) : 0;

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
      timeTakenSec,
      durationSec,
      timedOut: body?.timedOut === true,
    });

    return { id: String(attempt._id) };
  }

  // ------------------------------------------------------------------ results
  static async getAttempt(attemptId: unknown, userId: string) {
    const oid = toObjectId(attemptId, 'attempt id');
    const attempt = await ExamAttempt.findOne({ _id: oid, user: userId }).lean();
    if (!attempt) throw new AppError('Result not found', 404);

    const set = await ExamSet.findById(attempt.examSet).populate(SET_POPULATE).lean();
    const questions = await ExamQuestion.find({ _id: { $in: attempt.questions } }).lean();
    const byId = new Map(questions.map((q) => [String(q._id), q]));

    const previous = await ExamAttempt.find({ user: userId, examSet: attempt.examSet, createdAt: { $lt: attempt.createdAt } })
      .select('percentage')
      .lean();

    let nextSet = null;
    let setCount = 1;
    if (set?.category === 'chapter') {
      const chapterId = (set.chapterId as any)?._id;
      const [next, count] = await Promise.all([
        ExamSet.findOne({ category: 'chapter', chapterId, isPublished: true, setNo: { $gt: set.setNo } })
          .sort({ setNo: 1 })
          .select('_id setNo isPremium')
          .lean(),
        ExamSet.countDocuments({ category: 'chapter', chapterId, isPublished: true }),
      ]);
      if (next) nextSet = { id: String(next._id), setNo: next.setNo, isPremium: next.isPremium };
      setCount = count;
    }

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
      timeTakenSec: attempt.timeTakenSec,
      durationSec: attempt.durationSec,
      timedOut: attempt.timedOut,
      createdAt: attempt.createdAt,
      previousBest: maxOrNull(previous.map((p) => p.percentage)),
      nextSet,
      questions: attempt.questions.map((qid, i) => {
        const q = byId.get(String(qid));
        return {
          id: String(qid),
          question: q?.question ?? 'এই প্রশ্নটি মুছে ফেলা হয়েছে',
          options: q?.options ?? ['', '', '', ''],
          correctAnswer: q?.correctAnswer ?? -1,
          explanation: q?.explanation ?? '',
          source: q?.source ?? '',
          topic: q?.topic ?? '',
          answer: attempt.answers[i] ?? null,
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
        isPremium: false,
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
}
