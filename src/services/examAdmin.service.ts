import mongoose from 'mongoose';
import {
  ExamAttempt,
  ExamChapter,
  ExamQuestion,
  ExamSet,
  ExamSource,
  ExamSubject,
  EXAM_SOURCE_TYPES,
} from '../models/exam.model.js';
import { AppError } from '../utils/appError.js';
import { assertCategory, priceOf, toObjectId } from './exam.service.js';
import { CloudinaryService } from './cloudinary.service.js';

// ---- Input helpers: only whitelisted, type-checked fields reach the database ----
const str = (v: unknown, max = 2000) => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);
const num = (v: unknown) => (v === '' || v === null || v === undefined || isNaN(Number(v)) ? undefined : Number(v));
const bool = (v: unknown) => (typeof v === 'boolean' ? v : undefined);
const strList = (v: unknown) =>
  Array.isArray(v) ? v.map((x) => (typeof x === 'string' ? x.trim() : '')).filter(Boolean).slice(0, 100) : undefined;
const unlockPoints = (v: unknown) => {
  const n = num(v);
  if (n !== undefined && (!Number.isInteger(n) || n < 0)) {
    throw new AppError('আনলক পয়েন্ট ০ বা তার বেশি পূর্ণ সংখ্যা হতে হবে', 400);
  }
  return n;
};
const optId = (v: unknown, label: string) => {
  if (v === null || v === '') return null;
  if (v === undefined) return undefined;
  return toObjectId(v, label);
};
const clean = <T extends Record<string, unknown>>(obj: T) =>
  Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const requireField = (value: unknown, message: string) => {
  if (value === undefined || value === null || value === '') throw new AppError(message, 400);
};

const notFound = <T>(doc: T | null, what: string): T => {
  if (!doc) throw new AppError(`${what} not found`, 404);
  return doc;
};

// ---------------------------------------------------------------------------
// Subjects
// ---------------------------------------------------------------------------
const subjectInput = (b: any) =>
  clean({
    name: str(b?.name, 200),
    paper: str(b?.paper, 100),
    code: str(b?.code, 50),
    icon: str(b?.icon, 50),
    color: str(b?.color, 20),
    bg: str(b?.bg, 20),
    order: num(b?.order),
    isActive: bool(b?.isActive),
  });

// ---------------------------------------------------------------------------
// Chapters
// ---------------------------------------------------------------------------
const chapterInput = (b: any) =>
  clean({
    subjectId: optId(b?.subjectId, 'subject id') ?? undefined,
    name: str(b?.name, 300),
    order: num(b?.order),
    isActive: bool(b?.isActive),
  });

// ---------------------------------------------------------------------------
// Sources
// ---------------------------------------------------------------------------
const sourceInput = (b: any) => {
  const type = str(b?.type);
  if (type !== undefined && !(EXAM_SOURCE_TYPES as readonly string[]).includes(type)) {
    throw new AppError('Invalid source type', 400);
  }
  return clean({
    type,
    name: str(b?.name, 300),
    shortName: str(b?.shortName, 100),
    location: str(b?.location, 200),
    logo: str(b?.logo, 400000),
    label: str(b?.label, 200),
    badge: str(b?.badge, 100),
    years: strList(b?.years),
    units: strList(b?.units),
    order: num(b?.order),
    isActive: bool(b?.isActive),
  });
};

// ---------------------------------------------------------------------------
// Questions
// ---------------------------------------------------------------------------
const questionInput = (b: any) => {
  const options = strList(b?.options);
  const difficulty = str(b?.difficulty);
  if (difficulty !== undefined && !['easy', 'medium', 'hard'].includes(difficulty)) {
    throw new AppError('Invalid difficulty', 400);
  }
  return clean({
    question: str(b?.question, 3000),
    options: b?.options === undefined ? undefined : options,
    correctAnswer: num(b?.correctAnswer),
    explanation: str(b?.explanation, 5000),
    subjectId: optId(b?.subjectId, 'subject id'),
    chapterId: optId(b?.chapterId, 'chapter id'),
    source: str(b?.source, 300),
    topic: str(b?.topic, 300),
    difficulty,
    isActive: bool(b?.isActive),
  });
};

const validateQuestion = (data: ReturnType<typeof questionInput>) => {
  requireField(data.question, 'Question text is required');
  if (!data.options || data.options.length !== 4) throw new AppError('Exactly 4 options are required', 400);
  if (data.correctAnswer === undefined || ![0, 1, 2, 3].includes(data.correctAnswer)) {
    throw new AppError('Correct answer must be 0–3', 400);
  }
};

// ---------------------------------------------------------------------------
// Sets
// ---------------------------------------------------------------------------
const setInput = (b: any) =>
  clean({
    category: b?.category === undefined ? undefined : assertCategory(b.category),
    subjectId: optId(b?.subjectId, 'subject id'),
    chapterId: optId(b?.chapterId, 'chapter id'),
    sourceId: optId(b?.sourceId, 'source id'),
    year: str(b?.year, 50),
    unit: str(b?.unit, 200),
    setNo: num(b?.setNo),
    title: str(b?.title, 300),
    durationMinutes: num(b?.durationMinutes),
    markPerQuestion: num(b?.markPerQuestion),
    negativeMark: num(b?.negativeMark),
    unlockPrice: unlockPoints(b?.unlockPrice),
    isPublished: bool(b?.isPublished),
    questions: Array.isArray(b?.questions) ? b.questions.map((q: unknown) => toObjectId(q, 'question id')) : undefined,
  });

// Each category needs a specific combination of links
const validateSetShape = (s: any) => {
  switch (s.category) {
    case 'chapter':
      requireField(s.subjectId, 'Subject is required');
      requireField(s.chapterId, 'Chapter is required');
      break;
    case 'board':
      requireField(s.sourceId, 'Board is required');
      requireField(s.subjectId, 'Subject is required');
      requireField(s.year, 'Year is required');
      break;
    case 'college':
      requireField(s.sourceId, 'College is required');
      requireField(s.subjectId, 'Subject is required');
      break;
    case 'admission':
      requireField(s.sourceId, 'University is required');
      requireField(s.unit, 'Unit is required');
      requireField(s.year, 'Year is required');
      break;
  }
};

export class ExamAdminService {
  // ---------------------------------------------------------------- stats
  static async getStats() {
    const [subjects, chapters, sources, questions, sets, publishedSets, attempts] = await Promise.all([
      ExamSubject.countDocuments(),
      ExamChapter.countDocuments(),
      ExamSource.countDocuments(),
      ExamQuestion.countDocuments(),
      ExamSet.countDocuments(),
      ExamSet.countDocuments({ isPublished: true }),
      ExamAttempt.countDocuments(),
    ]);
    return { subjects, chapters, sources, questions, sets, publishedSets, attempts };
  }

  // ---------------------------------------------------------------- subjects
  static async listSubjects() {
    const [subjects, chapterCounts, questionCounts] = await Promise.all([
      ExamSubject.find().sort({ order: 1, name: 1 }).lean(),
      ExamChapter.aggregate([{ $group: { _id: '$subjectId', n: { $sum: 1 } } }]),
      ExamQuestion.aggregate([{ $group: { _id: '$subjectId', n: { $sum: 1 } } }]),
    ]);
    const cc = new Map(chapterCounts.map((r) => [String(r._id), r.n]));
    const qc = new Map(questionCounts.map((r) => [String(r._id), r.n]));
    return subjects.map((s) => ({ ...s, chapterCount: cc.get(String(s._id)) ?? 0, questionCount: qc.get(String(s._id)) ?? 0 }));
  }

  static async createSubject(body: any) {
    const data = subjectInput(body);
    requireField(data.name, 'Subject name is required');
    return ExamSubject.create(data);
  }

  static async updateSubject(id: unknown, body: any) {
    return notFound(await ExamSubject.findByIdAndUpdate(toObjectId(id), subjectInput(body), { new: true, runValidators: true }), 'Subject');
  }

  static async deleteSubject(id: unknown) {
    const oid = toObjectId(id);
    const [chapters, sets] = await Promise.all([
      ExamChapter.countDocuments({ subjectId: oid }),
      ExamSet.countDocuments({ subjectId: oid }),
    ]);
    if (chapters || sets) {
      throw new AppError(`এই বিষয়ে ${chapters}টি অধ্যায় ও ${sets}টি সেট আছে। আগে সেগুলো মুছে ফেলুন বা বিষয়টি নিষ্ক্রিয় করুন।`, 400);
    }
    notFound(await ExamSubject.findByIdAndDelete(oid), 'Subject');
  }

  // ---------------------------------------------------------------- chapters
  static async listChapters(query: any) {
    const filter: Record<string, unknown> = {};
    if (query?.subjectId) filter.subjectId = toObjectId(String(query.subjectId), 'subject id');
    const [chapters, setCounts] = await Promise.all([
      ExamChapter.find(filter).populate('subjectId', 'name').sort({ order: 1, name: 1 }).lean(),
      ExamSet.aggregate([{ $match: { category: 'chapter' } }, { $group: { _id: '$chapterId', n: { $sum: 1 } } }]),
    ]);
    const sc = new Map(setCounts.map((r) => [String(r._id), r.n]));
    return chapters.map((c) => ({ ...c, setCount: sc.get(String(c._id)) ?? 0 }));
  }

  static async createChapter(body: any) {
    const data = chapterInput(body);
    requireField(data.subjectId, 'Subject is required');
    requireField(data.name, 'Chapter name is required');
    notFound(await ExamSubject.findById(data.subjectId), 'Subject');
    return ExamChapter.create(data);
  }

  static async updateChapter(id: unknown, body: any) {
    return notFound(await ExamChapter.findByIdAndUpdate(toObjectId(id), chapterInput(body), { new: true, runValidators: true }), 'Chapter');
  }

  static async deleteChapter(id: unknown) {
    const oid = toObjectId(id);
    const sets = await ExamSet.countDocuments({ chapterId: oid });
    if (sets) throw new AppError(`এই অধ্যায়ে ${sets}টি সেট আছে। আগে সেটগুলো মুছে ফেলুন।`, 400);
    notFound(await ExamChapter.findByIdAndDelete(oid), 'Chapter');
  }

  // ---------------------------------------------------------------- sources
  static async listSources(query: any) {
    const filter: Record<string, unknown> = {};
    if (query?.type) {
      if (!(EXAM_SOURCE_TYPES as readonly string[]).includes(String(query.type))) throw new AppError('Invalid source type', 400);
      filter.type = String(query.type);
    }
    const [sources, setCounts] = await Promise.all([
      ExamSource.find(filter).sort({ type: 1, order: 1, name: 1 }).lean(),
      ExamSet.aggregate([{ $match: { sourceId: { $ne: null } } }, { $group: { _id: '$sourceId', n: { $sum: 1 } } }]),
    ]);
    const sc = new Map(setCounts.map((r) => [String(r._id), r.n]));
    return sources.map((s) => ({ ...s, setCount: sc.get(String(s._id)) ?? 0 }));
  }

  static async createSource(body: any) {
    const data = sourceInput(body);
    requireField(data.type, 'Type is required');
    requireField(data.name, 'Name is required');
    if (data.logo && (data.logo.startsWith('data:') || data.logo.startsWith('blob:'))) {
      data.logo = await CloudinaryService.uploadImage(data.logo, `mcqbd/sources/${data.type}`);
    }
    return ExamSource.create(data);
  }

  static async updateSource(id: unknown, body: any) {
    const data = sourceInput(body);
    if (data.logo && (data.logo.startsWith('data:') || data.logo.startsWith('blob:'))) {
      data.logo = await CloudinaryService.uploadImage(data.logo, `mcqbd/sources/${data.type || 'source'}`);
    }
    return notFound(await ExamSource.findByIdAndUpdate(toObjectId(id), data, { new: true, runValidators: true }), 'Source');
  }

  static async deleteSource(id: unknown) {
    const oid = toObjectId(id);
    const sets = await ExamSet.countDocuments({ sourceId: oid });
    if (sets) throw new AppError(`এখানে ${sets}টি সেট আছে। আগে সেটগুলো মুছে ফেলুন বা এটি নিষ্ক্রিয় করুন।`, 400);
    notFound(await ExamSource.findByIdAndDelete(oid), 'Source');
  }

  // ---------------------------------------------------------------- questions
  static async listQuestions(query: any) {
    const page = Math.max(1, Math.floor(Number(query?.page) || 1));
    const limit = Math.min(100, Math.max(1, Math.floor(Number(query?.limit) || 20)));
    const filter: Record<string, unknown> = {};
    if (query?.subjectId) filter.subjectId = toObjectId(String(query.subjectId), 'subject id');
    if (query?.chapterId) filter.chapterId = toObjectId(String(query.chapterId), 'chapter id');
    if (query?.difficulty && ['easy', 'medium', 'hard'].includes(String(query.difficulty))) filter.difficulty = String(query.difficulty);
    if (query?.status === 'published' || query?.isActive === 'true') {
      filter.isActive = true;
    } else if (query?.status === 'draft' || query?.isActive === 'false') {
      filter.isActive = false;
    }
    if (typeof query?.search === 'string' && query.search.trim()) {
      const re = new RegExp(escapeRegex(query.search.trim().slice(0, 100)), 'i');
      filter.$or = [{ question: re }, { topic: re }, { source: re }];
    }
    if (typeof query?.exclude === 'string' && query.exclude) {
      const ids = query.exclude.split(',').filter((x: string) => mongoose.isValidObjectId(x));
      if (ids.length) filter._id = { $nin: ids.map((x: string) => new mongoose.Types.ObjectId(x)) };
    }

    const [items, total, totalPublished, totalDraft] = await Promise.all([
      ExamQuestion.find(filter)
        .populate('subjectId', 'name')
        .populate('chapterId', 'name')
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      ExamQuestion.countDocuments(filter),
      ExamQuestion.countDocuments({ isActive: true }),
      ExamQuestion.countDocuments({ isActive: false }),
    ]);
    return {
      items,
      total,
      totalPublished,
      totalDraft,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit))
    };
  }

  static async createQuestion(body: any) {
    const data = questionInput(body);
    validateQuestion(data);
    return ExamQuestion.create(data);
  }

  static async bulkCreateQuestions(body: any) {
    const list = Array.isArray(body?.questions) ? body.questions : [];
    if (!list.length) throw new AppError('No questions provided', 400);
    if (list.length > 500) throw new AppError('Maximum 500 questions per import', 400);
    const docs = list.map((q: any, i: number) => {
      try {
        const data = questionInput(q);
        validateQuestion(data);
        return data;
      } catch (e) {
        throw new AppError(`Question ${i + 1}: ${(e as Error).message}`, 400);
      }
    });
    const created = await ExamQuestion.insertMany(docs);
    return { created: created.length };
  }

  static async updateQuestion(id: unknown, body: any) {
    const data = questionInput(body);
    if (data.options && data.options.length !== 4) throw new AppError('Exactly 4 options are required', 400);
    if (data.correctAnswer !== undefined && ![0, 1, 2, 3].includes(data.correctAnswer)) {
      throw new AppError('Correct answer must be 0–3', 400);
    }
    const oid = toObjectId(id);
    const question = notFound(await ExamQuestion.findByIdAndUpdate(oid, data, { new: true, runValidators: true }), 'Question');
    // A corrected question counts as an update of its sets, so they show under the app's latest updates
    await ExamSet.updateMany({ questions: oid }, { $set: { updatedAt: new Date() } });
    return question;
  }

  static async deleteQuestion(id: unknown, reason?: string) {
    const oid = toObjectId(id);
    notFound(await ExamQuestion.findByIdAndDelete(oid), 'Question');
    // Remove it from any set that used it
    await ExamSet.updateMany({ questions: oid }, { $pull: { questions: oid } });
    return { deleted: true, id: oid, reason: reason || 'Not specified' };
  }

  // ---------------------------------------------------------------- sets
  static async listSets(query: any) {
    const filter: Record<string, unknown> = {};
    if (query?.category) filter.category = assertCategory(query.category);
    if (query?.subjectId) filter.subjectId = toObjectId(String(query.subjectId), 'subject id');
    if (query?.chapterId) filter.chapterId = toObjectId(String(query.chapterId), 'chapter id');
    if (query?.sourceId) filter.sourceId = toObjectId(String(query.sourceId), 'source id');
    if (query?.year && String(query.year).trim()) filter.year = String(query.year).trim();
    if (query?.unit && String(query.unit).trim()) filter.unit = String(query.unit).trim();
    if (query?.isPublished !== undefined && query?.isPublished !== '') {
      filter.isPublished = query.isPublished === 'true' || query.isPublished === true;
    }
    if (query?.search && String(query.search).trim()) {
      const s = String(query.search).trim();
      // A set number may be typed with Bengali digits; brackets and the like are searched as typed
      const num = Number(s.replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))));
      const pattern = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      if (!isNaN(num)) {
        filter.$or = [
          { title: { $regex: pattern, $options: 'i' } },
          { setNo: num },
        ];
      } else {
        filter.title = { $regex: pattern, $options: 'i' };
      }
    }

    const isPaginated = query?.paginated === 'true' || query?.page !== undefined;
    const page = Math.max(1, Number(query?.page) || 1);
    const limit = Math.max(1, Math.min(100, Number(query?.limit) || 10));

    const total = await ExamSet.countDocuments(filter);

    let dbQuery = ExamSet.find(filter)
      .populate('subjectId', 'name color paper')
      .populate('chapterId', 'name order')
      .populate('sourceId', 'name shortName type')
      .sort({ updatedAt: -1 });

    if (isPaginated) {
      dbQuery = dbQuery.skip((page - 1) * limit).limit(limit);
    } else {
      dbQuery = dbQuery.limit(500);
    }

    const sets = await dbQuery.lean();
    const attemptCounts = await ExamAttempt.aggregate([
      { $match: { examSet: { $in: sets.map((s) => s._id) } } },
      { $group: { _id: '$examSet', n: { $sum: 1 } } },
    ]);
    const ac = new Map(attemptCounts.map((r) => [String(r._id), r.n]));
    const items = sets.map(({ questions, ...s }) => ({
      ...s,
      unlockPrice: priceOf(s),
      questionCount: questions?.length ?? 0,
      attemptCount: ac.get(String(s._id)) ?? 0,
    }));

    if (isPaginated) {
      return {
        items,
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      };
    }

    return items;
  }

  static async getSet(id: unknown) {
    const set = await ExamSet.findById(toObjectId(id))
      .populate('subjectId', 'name')
      .populate('chapterId', 'name')
      .populate('sourceId', 'name shortName type years units')
      .lean();
    notFound(set, 'Exam set');
    const questions = await ExamQuestion.find({ _id: { $in: set!.questions } }).lean();
    const byId = new Map(questions.map((q) => [String(q._id), q]));
    return {
      ...set,
      unlockPrice: priceOf(set!),
      questions: set!.questions.map((qid) => byId.get(String(qid))).filter(Boolean),
    };
  }

  static async createSet(body: any) {
    const data = setInput(body);
    requireField(data.category, 'Category is required');
    validateSetShape(data);
    if (data.category === 'chapter' && data.setNo === undefined) {
      // Next free set number in this chapter
      const last = await ExamSet.findOne({ chapterId: data.chapterId }).sort({ setNo: -1 }).select('setNo').lean();
      data.setNo = (last?.setNo ?? 0) + 1;
    }
    return ExamSet.create(data);
  }

  static async updateSet(id: unknown, body: any) {
    const oid = toObjectId(id);
    const existing = notFound(await ExamSet.findById(oid).lean(), 'Exam set');
    const data = setInput(body);
    validateSetShape({ ...existing, ...data });
    return ExamSet.findByIdAndUpdate(oid, data, { new: true, runValidators: true });
  }

  /** Gives many sets one unlock price: every set, or only one category's. Past purchases stay unlocked. */
  static async setBulkPrice(body: any) {
    const unlockPrice = unlockPoints(body?.unlockPrice);
    if (unlockPrice === undefined) throw new AppError('আনলক পয়েন্ট দিন', 400);
    const filter = body?.category ? { category: assertCategory(body.category) } : {};
    const result = await ExamSet.updateMany(filter, { $set: { unlockPrice } }, { runValidators: true });
    return { updated: result.matchedCount, unlockPrice };
  }

  static async deleteSet(id: unknown) {
    const oid = toObjectId(id);
    notFound(await ExamSet.findByIdAndDelete(oid), 'Exam set');
  }
}
