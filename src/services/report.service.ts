import { Report, IReport, ReportStatus } from '../models/report.model.js';
import { NotificationService } from './notification.service.js';
import { Post } from '../models/post.model.js';
import { ExamQuestion } from '../models/exam.model.js';
import { AppError } from '../utils/appError.js';
import mongoose from 'mongoose';

export interface CreateReportPayload {
  reportType?: 'post' | 'user' | 'comment' | 'support' | 'exam_question';
  postId?: string;
  questionId?: string;
  reportedUserId?: string;
  targetId?: string;
  subject?: string;
  rating?: number;
  reason: string;
  description?: string;
  suggestedCorrectOption?: string;
}

export class ReportService {
  /**
   * Create a new Report against an MCQ Question, User Profile or Support Ticket
   */
  static async createReport(reporterId: string, payload: CreateReportPayload): Promise<IReport> {
    const { reportType, postId, reportedUserId, targetId, description, suggestedCorrectOption, subject, rating } = payload;
    const { reason } = payload;
    const isUserReport = reportType === 'user' || Boolean(reportedUserId || targetId);

    if (!reason || !reason.trim()) {
      throw new AppError('Report reason is required', 400);
    }

    if (reportType === 'support') {
      const newReport = await Report.create({
        reportType: 'support',
        reporterId: new mongoose.Types.ObjectId(reporterId),
        subject: subject || 'সাপোর্ট টিকিট / ফিডব্যাক',
        rating: rating || 5,
        reason: reason.trim(),
        description: (description || reason).trim(),
        status: 'open',
      });

      await newReport.populate([
        { path: 'reporterId', select: 'name username email mobile avatarUrl points bio batch' },
      ]);

      return newReport;
    }

    if (isUserReport) {
      const targetUserObjId = reportedUserId || targetId;
      if (!targetUserObjId || !mongoose.Types.ObjectId.isValid(targetUserObjId)) {
        throw new AppError('Invalid reported user ID', 400);
      }

      if (targetUserObjId.toString() === reporterId) {
        throw new AppError('আপনি নিজেকে রিপোর্ট করতে পারবেন না।', 400);
      }

      const newReport = await Report.create({
        reportType: 'user',
        reportedUserId: new mongoose.Types.ObjectId(targetUserObjId),
        reporterId: new mongoose.Types.ObjectId(reporterId),
        reason: reason.trim(),
        description: (description || reason).trim(),
        status: 'pending',
      });

      await newReport.populate([
        { path: 'reporterId', select: 'name username email mobile avatarUrl points bio batch' },
        { path: 'reportedUserId', select: 'name username email mobile avatarUrl points bio batch' },
      ]);

      return newReport;
    } else {
      const targetId_ = reportType === 'exam_question' ? payload.questionId || postId : postId;
      if (!targetId_ || !mongoose.Types.ObjectId.isValid(targetId_)) {
        throw new AppError('Invalid post ID', 400);
      }

      // Earlier app versions report an exam question as if it were a post
      const post = reportType === 'exam_question' ? null : await Post.findById(targetId_);
      if (!post) {
        if (!(await ExamQuestion.exists({ _id: targetId_ }))) {
          throw new AppError('রিপোর্ট করা প্রশ্নটি পাওয়া যায়নি', 404);
        }
        return Report.create({
          reportType: 'exam_question',
          questionId: targetId_,
          reporterId,
          reason: reason.trim(),
          description: (description || reason).trim(),
          suggestedCorrectOption: suggestedCorrectOption?.trim() || '',
          status: 'pending',
        });
      }

      if (post.author.toString() === reporterId) {
        throw new AppError('আপনি নিজের তৈরি করা প্রশ্ন রিপোর্ট করতে পারবেন না।', 400);
      }

      const newReport = await Report.create({
        reportType: 'post',
        postId,
        reporterId,
        authorId: post.author,
        reason: reason.trim(),
        description: (description || reason).trim(),
        suggestedCorrectOption: suggestedCorrectOption?.trim() || '',
        status: 'pending',
      });

      await newReport.populate([
        { path: 'postId', select: 'question options explanation subject' },
        { path: 'reporterId', select: 'name username email mobile avatarUrl points' },
        { path: 'authorId', select: 'name username avatarUrl points' },
      ]);

      return newReport;
    }
  }

  /**
   * Get reports submitted by the logged-in user
   */
  static async getMyReports(reporterId: string): Promise<IReport[]> {
    if (!mongoose.Types.ObjectId.isValid(reporterId)) {
      throw new AppError('Invalid user ID', 400);
    }

    const reports = await Report.find({ reporterId })
      .sort({ createdAt: -1 })
      .populate('postId', 'question options explanation subject')
      .populate('questionId', 'question options explanation')
      .populate('reporterId', 'name username avatarUrl')
      .populate('reportedUserId', 'name username avatarUrl')
      .populate('authorId', 'name username avatarUrl')
      .lean();

    return reports as unknown as IReport[];
  }

  /**
   * ADMIN: Get all reported questions & user reports with full details
   */
  static async getAllReports(query?: { status?: string; reportType?: string }): Promise<any[]> {
    const filter: any = {};
    if (query?.status) {
      filter.status = query.status;
    }
    if (query?.reportType) {
      filter.reportType = query.reportType;
    }

    const reports = await Report.find(filter)
      .sort({ createdAt: -1 })
      .populate('postId', 'question options explanation subject correctOptionIndex')
      .populate('reporterId', 'name username email mobile avatarUrl points bio batch')
      .populate('reportedUserId', 'name username email mobile avatarUrl points bio batch')
      .populate('authorId', 'name username email avatarUrl points')
      .lean();

    return reports.map((r: any) => ({
      _id: r._id.toString(),
      reportType: r.reportType || (r.reportedUserId ? 'user' : 'post'),
      questionId: r.postId?._id?.toString() || r.postId || '',
      questionText: r.postId?.question || 'প্রশ্ন তথ্য পাওয়া যায়নি',
      questionDetails: r.postId,
      errorType: r.reason || 'অন্যান্য সমস্যা',
      userMobile: r.reporterId?.mobile || 'N/A',
      userName: r.reporterId?.name || 'শিক্ষার্থী',
      userEmail: r.reporterId?.email || '',
      reporter: r.reporterId,
      reportedUser: r.reportedUserId || r.authorId,
      author: r.authorId,
      reason: r.reason || '',
      comment: r.description || r.reason || '',
      suggestedCorrectOption: r.suggestedCorrectOption || '',
      status: r.status || 'pending',
      adminReply: r.adminReply || '',
      createdAt: r.createdAt,
    }));
  }

  /**
   * ADMIN: Update report status & admin reply
   */
  static async updateReportStatus(
    reportId: string,
    status: ReportStatus,
    adminReply?: string
  ): Promise<IReport> {
    if (!mongoose.Types.ObjectId.isValid(reportId)) {
      throw new AppError('Invalid report ID', 400);
    }

    const report = await Report.findById(reportId);
    if (!report) {
      throw new AppError('Report not found', 404);
    }

    report.status = status;
    if (adminReply !== undefined) {
      report.adminReply = adminReply.trim();
    }
    if (status === 'resolved' || status === 'rejected') {
      report.resolvedAt = new Date();
    }

    await report.save();
    await report.populate([
      { path: 'postId', select: 'question options explanation subject' },
      { path: 'reporterId', select: 'name username avatarUrl' },
      { path: 'authorId', select: 'name username avatarUrl' },
    ]);

    return report;
  }

  /**
   * ADMIN: Send direct notice notification to user or author
   */
  static async sendReportNotice(payload: {
    targetUserId: string;
    title?: string;
    message: string;
  }) {
    const { targetUserId, title, message } = payload;

    if (!mongoose.Types.ObjectId.isValid(targetUserId)) {
      throw new AppError('Invalid target user ID', 400);
    }
    if (!message || !message.trim()) {
      throw new AppError('Notice message cannot be empty', 400);
    }

    return NotificationService.createAndDispatch({
      recipientId: targetUserId,
      title: title?.trim() || 'অফিসিয়াল অ্যাডমিন নোটিশ 📢',
      message: message.trim(),
      type: 'notice',
    });
  }

  /**
   * ADMIN: Get all support tickets
   */
  static async getSupportTickets(): Promise<any[]> {
    const tickets = await Report.find({ reportType: 'support' })
      .sort({ createdAt: -1 })
      .populate('reporterId', 'name username email mobile avatarUrl')
      .lean();

    return tickets.map((t: any) => ({
      _id: String(t._id),
      userName: t.reporterId?.name || 'শিক্ষার্থী',
      userMobile: t.reporterId?.mobile || '০১৭xxxxxxxx',
      userEmail: t.reporterId?.email || '',
      subject: t.subject || t.reason || 'সাপোর্ট টিকিট',
      message: t.description || t.reason || '',
      status: t.status === 'resolved' ? 'resolved' : t.status === 'in_progress' ? 'in_progress' : 'open',
      response: t.adminReply || '',
      createdAt: t.createdAt,
    }));
  }

  /**
   * ADMIN: Reply to support ticket
   */
  static async replySupportTicket(id: string, responseMessage: string): Promise<any> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid ticket ID', 400);
    }
    const ticket = await Report.findById(id);
    if (!ticket) throw new AppError('Ticket not found', 404);

    ticket.adminReply = responseMessage;
    ticket.status = 'in_progress';
    await ticket.save();

    if (ticket.reporterId) {
      await NotificationService.createAndDispatch({
        recipientId: String(ticket.reporterId),
        title: 'সাপোর্ট টিকিট আপডেট 📩',
        message: responseMessage,
        type: 'system',
      });
    }

    return ticket;
  }
}
