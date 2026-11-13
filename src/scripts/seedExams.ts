/**
 * Seeds practice-exam demo content (subjects, chapters, boards, colleges,
 * universities, 20 questions and sets built from them).
 *
 *   pnpm seed:exams           → refuses if exam data already exists
 *   pnpm seed:exams --reset   → deletes ONLY exam collections (incl. attempts), then seeds
 *
 * Users, posts and every other collection are never touched.
 */
import { readFileSync } from 'fs';
import path from 'path';
import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../config/db.config.js';
import {
  ExamAttempt,
  ExamChapter,
  ExamQuestion,
  ExamSet,
  ExamSource,
  ExamSubject,
} from '../models/exam.model.js';
import { logger } from '../utils/logger.js';

interface SeedData {
  subjects: {
    id: string;
    name: string;
    paper: string;
    code: string;
    icon: string;
    color: string;
    bg: string;
    chapters: { id: string; name: string }[];
  }[];
  boards: { name: string; nameBangla: string; years: string[] }[];
  colleges: { name: string; location: string; rankBadge: string }[];
  universities: { name: string; shortName: string; category: string; units: string[]; badge: string }[];
  questions: {
    subject: string;
    source: string;
    question: string;
    options: string[];
    correctAnswer: number;
    explanation: string;
  }[];
}

const data: SeedData = JSON.parse(readFileSync(path.join(__dirname, 'data', 'examSeedData.json'), 'utf8'));

const ADMISSION_YEARS = ['২০২৪-২৫', '২০২৩-২৪'];
const CHAPTER_SETS = 3; // set 3 is premium, to show the locked state
const DEMO_SUBJECT_IDS = ['phy-1', 'chem-1', 'bio-1', 'math-1', 'ict'];
const DURATION_MINUTES = 20;

// Question subject (Bangla) → seed subject id
const SUBJECT_FOR_QUESTION: [RegExp, string][] = [
  [/পদার্থ/, 'phy-1'],
  [/রসায়ন/, 'chem-1'],
  [/জীব/, 'bio-1'],
  [/গণিত/, 'math-1'],
  [/ICT|আইসিটি/, 'ict'],
];

const shuffled = <T>(list: T[]) =>
  list
    .map((v) => ({ v, r: Math.random() }))
    .sort((a, b) => a.r - b.r)
    .map(({ v }) => v);

const seedExams = async () => {
  const reset = process.argv.includes('--reset');
  await connectDB();

  try {
    const existing = await ExamSubject.countDocuments();
    if (existing && !reset) {
      logger.warn(`Exam data already exists (${existing} subjects). Run with --reset to replace it.`);
      return;
    }
    if (reset) {
      await Promise.all([
        ExamAttempt.deleteMany({}),
        ExamSet.deleteMany({}),
        ExamQuestion.deleteMany({}),
        ExamChapter.deleteMany({}),
        ExamSource.deleteMany({}),
        ExamSubject.deleteMany({}),
      ]);
      logger.info('🧹 Cleared exam collections');
    }

    // Subjects + chapters
    const subjectIds = new Map<string, mongoose.Types.ObjectId>();
    const chaptersBySubject = new Map<string, mongoose.Types.ObjectId[]>();
    for (const [i, s] of data.subjects.entries()) {
      const subject = await ExamSubject.create({
        name: s.name,
        paper: s.paper,
        code: s.code,
        icon: s.icon,
        color: s.color,
        bg: s.bg,
        order: i + 1,
      });
      subjectIds.set(s.id, subject._id as mongoose.Types.ObjectId);
      const chapters = await ExamChapter.insertMany(
        s.chapters.map((c, j) => ({ subjectId: subject._id, name: c.name, order: j + 1 }))
      );
      chaptersBySubject.set(s.id, chapters.map((c) => c._id as mongoose.Types.ObjectId));
    }

    // Questions
    const questions = await ExamQuestion.insertMany(
      data.questions.map((q) => {
        const key = SUBJECT_FOR_QUESTION.find(([re]) => re.test(q.subject))?.[1];
        const topic = q.source.match(/অধ্যায়:\s*(.+)$/)?.[1]?.trim() ?? '';
        return {
          question: q.question,
          options: q.options,
          correctAnswer: q.correctAnswer,
          explanation: q.explanation,
          subjectId: key ? subjectIds.get(key) : undefined,
          source: q.source,
          topic,
          difficulty: 'medium',
        };
      })
    );
    const subjectOf = new Map(questions.map((q) => [String(q._id), String(q.subjectId ?? '')]));

    // Subject's own questions first, then the rest — every set has all 20 demo questions
    const questionOrder = (subjectId?: mongoose.Types.ObjectId) => {
      const mixed = shuffled(questions.map((q) => q._id as mongoose.Types.ObjectId));
      if (!subjectId) return mixed;
      const sid = String(subjectId);
      return [...mixed.filter((id) => subjectOf.get(String(id)) === sid), ...mixed.filter((id) => subjectOf.get(String(id)) !== sid)];
    };

    const sets: Record<string, unknown>[] = [];

    // Chapter-wise sets
    for (const s of data.subjects) {
      const subjectId = subjectIds.get(s.id)!;
      for (const chapterId of chaptersBySubject.get(s.id) ?? []) {
        for (let setNo = 1; setNo <= CHAPTER_SETS; setNo++) {
          sets.push({
            category: 'chapter',
            subjectId,
            chapterId,
            setNo,
            durationMinutes: DURATION_MINUTES,
            isPremium: setNo === CHAPTER_SETS,
            questions: questionOrder(subjectId),
          });
        }
      }
    }

    const demoSubjects = DEMO_SUBJECT_IDS.map((id) => subjectIds.get(id)).filter(Boolean) as mongoose.Types.ObjectId[];

    // Boards: latest two years × demo subjects
    for (const [i, b] of data.boards.entries()) {
      const source = await ExamSource.create({
        type: 'board',
        name: b.nameBangla,
        shortName: b.name,
        years: b.years,
        order: i + 1,
      });
      for (const year of b.years.slice(0, 2)) {
        for (const subjectId of demoSubjects) {
          sets.push({ category: 'board', sourceId: source._id, subjectId, year, durationMinutes: DURATION_MINUTES, questions: questionOrder(subjectId) });
        }
      }
    }

    // Colleges × demo subjects with test years
    const COLLEGE_TEST_YEARS = ['২০২৪', '২০২৩', '২০২২', '২০২১', '২০২০'];
    for (const [i, c] of data.colleges.entries()) {
      const source = await ExamSource.create({
        type: 'college',
        name: c.name,
        location: c.location,
        badge: c.rankBadge,
        years: COLLEGE_TEST_YEARS,
        order: i + 1,
      });
      for (const [sIdx, subjectId] of demoSubjects.entries()) {
        const year = COLLEGE_TEST_YEARS[sIdx % COLLEGE_TEST_YEARS.length];
        sets.push({ category: 'college', sourceId: source._id, subjectId, year, durationMinutes: DURATION_MINUTES, questions: questionOrder(subjectId) });
      }
    }

    // Universities: every unit × two admission years
    for (const [i, u] of data.universities.entries()) {
      const source = await ExamSource.create({
        type: 'university',
        name: u.name,
        shortName: u.shortName,
        label: u.category,
        badge: u.badge,
        units: u.units,
        years: ADMISSION_YEARS,
        order: i + 1,
      });
      for (const year of ADMISSION_YEARS) {
        for (const unit of u.units) {
          sets.push({ category: 'admission', sourceId: source._id, unit, year, durationMinutes: DURATION_MINUTES, questions: questionOrder() });
        }
      }
    }

    await ExamSet.insertMany(sets);

    logger.info(
      `🎉 Exam seed done: ${subjectIds.size} subjects, ${[...chaptersBySubject.values()].flat().length} chapters, ` +
        `${data.boards.length + data.colleges.length + data.universities.length} sources, ${questions.length} questions, ${sets.length} sets`
    );
  } finally {
    await disconnectDB();
  }
};

seedExams()
  .then(() => process.exit(0))
  .catch((err) => {
    logger.error(`Exam seed failed: ${(err as Error).message}`);
    process.exit(1);
  });
