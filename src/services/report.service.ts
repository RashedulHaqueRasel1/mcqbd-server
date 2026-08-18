import { Report, IReport, ReportStatus } from '../models/report.model.js';
import { Notification } from '../models/notification.model.js';
import { Post } from '../models/post.model.js';
import { AppError } from '../utils/appError.js';
import mongoose from 'mongoose';

export interface CreateReportPayload {
  postId: string;
  reason: string;
  description: string;
  suggestedCorrectOption?: string;
}

export class ReportService {
  /**
   * Create a new Report against an MCQ Question
   */
  static async createReport(reporterId: string, payload: CreateReportPayload): Promise<IReport> {
    const { postId, reason, description, suggestedCorrectOption } = payload;

    if (!mongoose.Types.ObjectId.isValid(postId)) {
      throw new AppError('Invalid post ID', 400);
    }
    if (!reason || !reason.trim()) {
      throw new AppError('Report reason is required', 400);
    }
    if (!description || !description.trim()) {
      throw new AppError('Report description is required', 400);
    }

    const post = await Post.findById(postId);
    if (!post) {
      throw new AppError('MCQ Post not found', 404);
    }

    if (post.author.toString() === reporterId) {
      throw new AppError('আপনি নিজের তৈরি করা প্রশ্ন রিপোর্ট করতে পারবেন না।', 400);
    }

    const newReport = await Report.create({
      postId,
      reporterId,
      authorId: post.author,
      reason: reason.trim(),
      description: description.trim(),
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
      .populate('reporterId', 'name username avatarUrl')
      .populate('authorId', 'name username avatarUrl')
      .lean();

    return reports as unknown as IReport[];
  }

  /**
   * ADMIN: Get all reported questions with post, reporter, and author details
   */
  static async getAllReports(query?: { status?: string }): Promise<any[]> {
    const filter: any = {};
    if (query?.status) {
      filter.status = query.status;
    }

    const reports = await Report.find(filter)
      .sort({ createdAt: -1 })
      .populate('postId', 'question options explanation subject correctOptionIndex')
      .populate('reporterId', 'name username email mobile avatarUrl points')
      .populate('authorId', 'name username email avatarUrl points')
      .lean();

    return reports.map((r: any) => ({
      _id: r._id.toString(),
      questionId: r.postId?._id?.toString() || r.postId || '',
      questionText: r.postId?.question || 'প্রশ্ন তথ্য পাওয়া যায়নি',
      questionDetails: r.postId,
      errorType: r.reason || 'অন্যান্য সমস্যা',
      userMobile: r.reporterId?.mobile || 'N/A',
      userName: r.reporterId?.name || 'শিক্ষার্থী',
      userEmail: r.reporterId?.email || '',
      reporter: r.reporterId,
      author: r.authorId,
      comment: r.description || '',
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

    const notification = await Notification.create({
      recipientId: targetUserId,
      title: title?.trim() || 'অফিসিয়াল অ্যাডমিন নোটিশ 📢',
      message: message.trim(),
      type: 'notice',
    });

    return notification;
  }
}
