import mongoose, { Document, Schema } from 'mongoose';

/**
 * Practice exam content.
 *
 *   chapter   : ExamSubject → ExamChapter → ExamSet (many sets per chapter)
 *   board     : ExamSource(board)      + year + ExamSubject → ExamSet
 *   college   : ExamSource(college)    + ExamSubject        → ExamSet
 *   admission : ExamSource(university) + year + unit        → ExamSet
 *
 * An ExamSet is an ordered list of ExamQuestion ids. ExamAttempt stores a
 * student's graded submission for one set.
 */

export const EXAM_CATEGORIES = ['chapter', 'board', 'college', 'admission'] as const;
export type ExamCategory = (typeof EXAM_CATEGORIES)[number];

export const EXAM_SOURCE_TYPES = ['board', 'college', 'university'] as const;
export type ExamSourceType = (typeof EXAM_SOURCE_TYPES)[number];

/** Points needed to unlock a set unless the admin sets another price (0 = free) */
export const DEFAULT_UNLOCK_PRICE = 10;

// ---------------------------------------------------------------------------
// Subject (Physics 1st paper, English 1st paper ...)
// ---------------------------------------------------------------------------
export interface IExamSubject extends Document {
  name: string;
  paper: string;
  code: string;
  icon: string;
  color: string;
  bg: string;
  order: number;
  isActive: boolean;
}

const ExamSubjectSchema = new Schema<IExamSubject>(
  {
    name: { type: String, required: true, trim: true },
    paper: { type: String, default: '', trim: true },
    code: { type: String, default: '', trim: true },
    icon: { type: String, default: 'book' },
    color: { type: String, default: '#059669' },
    bg: { type: String, default: '#ECFDF5' },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);
ExamSubjectSchema.index({ isActive: 1, order: 1 });

// ---------------------------------------------------------------------------
// Chapter of a subject
// ---------------------------------------------------------------------------
export interface IExamChapter extends Document {
  subjectId: mongoose.Types.ObjectId;
  name: string;
  order: number;
  isActive: boolean;
}

const ExamChapterSchema = new Schema<IExamChapter>(
  {
    subjectId: { type: Schema.Types.ObjectId, ref: 'ExamSubject', required: true },
    name: { type: String, required: true, trim: true },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);
ExamChapterSchema.index({ subjectId: 1, isActive: 1, order: 1 });

// ---------------------------------------------------------------------------
// Source: education board, college or university
// ---------------------------------------------------------------------------
export interface IExamSource extends Document {
  type: ExamSourceType;
  name: string;
  shortName: string;
  location: string;
  logo: string;
  label: string;
  badge: string;
  years: string[];
  units: string[];
  order: number;
  isActive: boolean;
}

const ExamSourceSchema = new Schema<IExamSource>(
  {
    type: { type: String, enum: EXAM_SOURCE_TYPES, required: true },
    name: { type: String, required: true, trim: true },
    shortName: { type: String, default: '', trim: true },
    location: { type: String, default: '', trim: true },
    logo: { type: String, default: '' },
    label: { type: String, default: '', trim: true },
    badge: { type: String, default: '', trim: true },
    years: { type: [String], default: [] },
    units: { type: [String], default: [] },
    order: { type: Number, default: 0 },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);
ExamSourceSchema.index({ type: 1, isActive: 1, order: 1 });

// ---------------------------------------------------------------------------
// Question bank
// ---------------------------------------------------------------------------
export interface IExamQuestion extends Document {
  question: string;
  options: string[];
  correctAnswer: number;
  explanation: string;
  subjectId?: mongoose.Types.ObjectId;
  chapterId?: mongoose.Types.ObjectId;
  source: string;
  topic: string;
  difficulty: 'easy' | 'medium' | 'hard';
  isActive: boolean;
}

const ExamQuestionSchema = new Schema<IExamQuestion>(
  {
    question: { type: String, required: true, trim: true },
    options: {
      type: [String],
      required: true,
      validate: {
        validator: (v: string[]) => Array.isArray(v) && v.length === 4 && v.every((o) => !!o?.trim()),
        message: 'Exactly 4 non-empty options are required',
      },
    },
    correctAnswer: { type: Number, required: true, min: 0, max: 3 },
    explanation: { type: String, default: '' },
    subjectId: { type: Schema.Types.ObjectId, ref: 'ExamSubject' },
    chapterId: { type: Schema.Types.ObjectId, ref: 'ExamChapter' },
    source: { type: String, default: '', trim: true },
    topic: { type: String, default: '', trim: true },
    difficulty: { type: String, enum: ['easy', 'medium', 'hard'], default: 'medium' },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);
ExamQuestionSchema.index({ subjectId: 1, chapterId: 1, createdAt: -1 });
ExamQuestionSchema.index({ question: 'text', topic: 'text' });

// ---------------------------------------------------------------------------
// Exam set: one practice paper
// ---------------------------------------------------------------------------
export interface IExamSet extends Document {
  category: ExamCategory;
  subjectId?: mongoose.Types.ObjectId;
  chapterId?: mongoose.Types.ObjectId;
  sourceId?: mongoose.Types.ObjectId;
  year: string;
  unit: string;
  setNo: number;
  title: string;
  durationMinutes: number;
  markPerQuestion: number;
  negativeMark: number;
  unlockPrice: number;
  isPublished: boolean;
  questions: mongoose.Types.ObjectId[];
}

const ExamSetSchema = new Schema<IExamSet>(
  {
    category: { type: String, enum: EXAM_CATEGORIES, required: true },
    subjectId: { type: Schema.Types.ObjectId, ref: 'ExamSubject' },
    chapterId: { type: Schema.Types.ObjectId, ref: 'ExamChapter' },
    sourceId: { type: Schema.Types.ObjectId, ref: 'ExamSource' },
    year: { type: String, default: '', trim: true },
    unit: { type: String, default: '', trim: true },
    setNo: { type: Number, default: 1, min: 1 },
    title: { type: String, default: '', trim: true },
    durationMinutes: { type: Number, default: 20, min: 1 },
    markPerQuestion: { type: Number, default: 1 },
    negativeMark: { type: Number, default: 0.25 },
    unlockPrice: { type: Number, default: DEFAULT_UNLOCK_PRICE, min: 0 },
    isPublished: { type: Boolean, default: true },
    questions: [{ type: Schema.Types.ObjectId, ref: 'ExamQuestion' }],
  },
  { timestamps: true }
);
ExamSetSchema.index({ category: 1, chapterId: 1, setNo: 1 });
ExamSetSchema.index({ category: 1, sourceId: 1, year: 1 });
ExamSetSchema.index({ subjectId: 1 });

// ---------------------------------------------------------------------------
// Attempt: graded submission
// ---------------------------------------------------------------------------
export interface IExamAttempt extends Document {
  user: mongoose.Types.ObjectId;
  examSet: mongoose.Types.ObjectId;
  category: ExamCategory;
  questions: mongoose.Types.ObjectId[];
  answers: (number | null)[];
  correct: number;
  wrong: number;
  skipped: number;
  total: number;
  percentage: number;
  obtainedMarks: number;
  positiveMarks: number;
  negativeMarks: number;
  timeTakenSec: number;
  durationSec: number;
  timedOut: boolean;
  createdAt: Date;
}

const ExamAttemptSchema = new Schema<IExamAttempt>(
  {
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    examSet: { type: Schema.Types.ObjectId, ref: 'ExamSet', required: true },
    category: { type: String, enum: EXAM_CATEGORIES, required: true },
    // Snapshot of the question order at submit time, so review still works if the set is edited later
    questions: [{ type: Schema.Types.ObjectId, ref: 'ExamQuestion' }],
    answers: { type: [Schema.Types.Mixed], default: [] },
    correct: { type: Number, default: 0 },
    wrong: { type: Number, default: 0 },
    skipped: { type: Number, default: 0 },
    total: { type: Number, default: 0 },
    percentage: { type: Number, default: 0 },
    obtainedMarks: { type: Number, default: 0 },
    positiveMarks: { type: Number, default: 0 },
    negativeMarks: { type: Number, default: 0 },
    timeTakenSec: { type: Number, default: 0 },
    durationSec: { type: Number, default: 0 },
    timedOut: { type: Boolean, default: false },
  },
  { timestamps: true }
);
ExamAttemptSchema.index({ user: 1, createdAt: -1 });
ExamAttemptSchema.index({ user: 1, examSet: 1 });

export const ExamSubject = mongoose.model<IExamSubject>('ExamSubject', ExamSubjectSchema);
export const ExamChapter = mongoose.model<IExamChapter>('ExamChapter', ExamChapterSchema);
export const ExamSource = mongoose.model<IExamSource>('ExamSource', ExamSourceSchema);
export const ExamQuestion = mongoose.model<IExamQuestion>('ExamQuestion', ExamQuestionSchema);
export const ExamSet = mongoose.model<IExamSet>('ExamSet', ExamSetSchema);
export const ExamAttempt = mongoose.model<IExamAttempt>('ExamAttempt', ExamAttemptSchema);
