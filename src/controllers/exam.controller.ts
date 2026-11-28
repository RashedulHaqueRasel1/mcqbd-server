import { Request, Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../middlewares/auth.middleware.js';
import { ExamService } from '../services/exam.service.js';
import { ExamAdminService } from '../services/examAdmin.service.js';

type Handler = (req: AuthenticatedRequest) => Promise<unknown>;

// Wraps a service call in the standard { success, message, data } response
const respond =
  (handler: Handler, message: string, status = 200) =>
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await handler(req as AuthenticatedRequest);
      res.status(status).json({ success: true, message, data: data ?? null });
    } catch (error) {
      next(error);
    }
  };

const userId = (req: AuthenticatedRequest) => req.user?.userId;

// ---------------------------------------------------------------- student
export const getExamCatalog = respond(
  (req) => ExamService.getCatalog(req.params.category, userId(req)),
  'Exam catalog fetched'
);
export const getExamCatalogItem = respond(
  (req) => ExamService.getCatalogItem(req.params.category, req.params.itemId, userId(req)),
  'Exam catalog item fetched'
);
export const getChapterSets = respond(
  (req) => ExamService.getChapterSets(req.params.chapterId, userId(req)),
  'Chapter sets fetched'
);
export const getExamSet = respond(
  (req) => ExamService.getSetForPractice(req.params.setId, userId(req)),
  'Exam set fetched'
);
export const unlockExamSet = respond(
  (req) => ExamService.unlockSet(req.params.setId, userId(req)!, req.body),
  'Exam set unlocked'
);
export const submitExamAttempt = respond(
  (req) => ExamService.submitAttempt(req.params.setId, userId(req)!, req.body),
  'Exam submitted',
  201
);
export const getExamAttempt = respond(
  (req) => ExamService.getAttempt(req.params.attemptId, userId(req)!),
  'Exam result fetched'
);
export const getExamContinue = respond((req) => ExamService.getContinue(userId(req)!), 'Continue info fetched');
export const getMyExamHistory = respond(
  (req) => ExamService.getMyExamHistory(userId(req)!),
  'Exam history fetched'
);
export const getSavedQuestions = respond(
  (req) => ExamService.getSavedQuestions(userId(req)!),
  'Saved questions fetched'
);
export const saveQuestions = respond(
  (req) => ExamService.saveQuestions(userId(req)!, req.body?.questionIds),
  'Question saved'
);
export const removeSavedQuestion = respond(
  (req) => ExamService.removeSavedQuestion(userId(req)!, req.params.questionId),
  'Question removed from saved'
);
export const getLatestSets = respond(
  (req) => ExamService.getLatestSets(req.query.limit),
  'Latest exam sets fetched'
);
export const searchExams = respond(
  (req) =>
    ExamService.searchExams(
      (req.query.q as string) || (req.query.query as string) || '',
      req.query.category as string,
      userId(req)
    ),
  'Exams search results fetched'
);

// ---------------------------------------------------------------- admin
export const adminExamStats = respond(() => ExamAdminService.getStats(), 'Exam stats fetched');

export const adminListSubjects = respond(() => ExamAdminService.listSubjects(), 'Subjects fetched');
export const adminCreateSubject = respond((req) => ExamAdminService.createSubject(req.body), 'Subject created', 201);
export const adminUpdateSubject = respond((req) => ExamAdminService.updateSubject(req.params.id, req.body), 'Subject updated');
export const adminDeleteSubject = respond((req) => ExamAdminService.deleteSubject(req.params.id), 'Subject deleted');

export const adminListChapters = respond((req) => ExamAdminService.listChapters(req.query), 'Chapters fetched');
export const adminCreateChapter = respond((req) => ExamAdminService.createChapter(req.body), 'Chapter created', 201);
export const adminUpdateChapter = respond((req) => ExamAdminService.updateChapter(req.params.id, req.body), 'Chapter updated');
export const adminDeleteChapter = respond((req) => ExamAdminService.deleteChapter(req.params.id), 'Chapter deleted');

export const adminListSources = respond((req) => ExamAdminService.listSources(req.query), 'Sources fetched');
export const adminCreateSource = respond((req) => ExamAdminService.createSource(req.body), 'Source created', 201);
export const adminUpdateSource = respond((req) => ExamAdminService.updateSource(req.params.id, req.body), 'Source updated');
export const adminDeleteSource = respond((req) => ExamAdminService.deleteSource(req.params.id), 'Source deleted');

export const adminListQuestions = respond((req) => ExamAdminService.listQuestions(req.query), 'Questions fetched');
export const adminCreateQuestion = respond((req) => ExamAdminService.createQuestion(req.body), 'Question created', 201);
export const adminBulkCreateQuestions = respond(
  (req) => ExamAdminService.bulkCreateQuestions(req.body),
  'Questions imported',
  201
);
export const adminUpdateQuestion = respond((req) => ExamAdminService.updateQuestion(req.params.id, req.body), 'Question updated');
export const adminDeleteQuestion = respond((req) => ExamAdminService.deleteQuestion(req.params.id, req.body?.reason), 'Question deleted');

export const adminListSets = respond((req) => ExamAdminService.listSets(req.query), 'Exam sets fetched');
export const adminGetSet = respond((req) => ExamAdminService.getSet(req.params.id), 'Exam set fetched');
export const adminCreateSet = respond((req) => ExamAdminService.createSet(req.body), 'Exam set created', 201);
export const adminUpdateSet = respond((req) => ExamAdminService.updateSet(req.params.id, req.body), 'Exam set updated');
export const adminDeleteSet = respond((req) => ExamAdminService.deleteSet(req.params.id), 'Exam set deleted');
export const adminSetBulkPrice = respond((req) => ExamAdminService.setBulkPrice(req.body), 'Unlock price updated');
