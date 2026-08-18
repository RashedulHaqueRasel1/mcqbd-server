import { Request, Response, NextFunction } from 'express';
import { ReportService } from '../services/report.service.js';
import { AuthenticatedRequest } from '../middlewares/auth.middleware.js';

export const createReport = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const reporterId = req.user?.userId;
    if (!reporterId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const report = await ReportService.createReport(reporterId, req.body);
    res.status(201).json({
      success: true,
      message: 'Report submitted successfully to Admin team',
      data: report,
    });
  } catch (error) {
    next(error);
  }
};

export const getMyReports = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const reporterId = req.user?.userId;
    if (!reporterId) {
      res.status(401).json({ success: false, message: 'Unauthorized' });
      return;
    }

    const reports = await ReportService.getMyReports(reporterId);
    res.status(200).json({
      success: true,
      message: 'User reports fetched successfully',
      data: reports,
    });
  } catch (error) {
    next(error);
  }
};

export const getAllReports = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const reports = await ReportService.getAllReports(req.query);
    res.status(200).json({
      success: true,
      message: 'All system reports fetched successfully',
      data: reports,
    });
  } catch (error) {
    next(error);
  }
};

export const updateReportStatus = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const id = req.params.id as string;
    const { status, adminReply } = req.body;

    const report = await ReportService.updateReportStatus(id, status, adminReply);
    res.status(200).json({
      success: true,
      message: 'Report status updated successfully',
      data: report,
    });
  } catch (error) {
    next(error);
  }
};

export const sendReportNotice = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { targetUserId, title, message } = req.body;
    const notification = await ReportService.sendReportNotice({ targetUserId, title, message });
    res.status(200).json({
      success: true,
      message: 'Official notice notification sent successfully',
      data: notification,
    });
  } catch (error) {
    next(error);
  }
};
