import { Request, Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../middlewares/auth.middleware.js';
import { AdminUserService } from '../services/adminUser.service.js';
import { RestrictionService } from '../services/restriction.service.js';
import { PostModerationService } from '../services/postModeration.service.js';
import { ReportAdminService } from '../services/reportAdmin.service.js';

// Wraps a service call in the standard { success, message, data } response
const respond =
  (handler: (req: AuthenticatedRequest) => Promise<unknown>, message: string) =>
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const data = await handler(req as AuthenticatedRequest);
      res.status(200).json({ success: true, message, data });
    } catch (error) {
      next(error);
    }
  };

const id = (req: Request) => String(req.params.userId);

export const adminGetUserProfile = respond(
  (req) => AdminUserService.getProfile(String(req.params.username)),
  'User profile fetched'
);
export const adminUpdateUser = respond(
  (req) => AdminUserService.updateUser(req.user!.userId, id(req), req.body),
  'User updated'
);
export const adminIssueOneTimePassword = respond(
  (req) => AdminUserService.issueOneTimePassword(req.user!.userId, id(req)),
  'One-time password created'
);
export const adminGetUserAttempt = respond(
  (req) => AdminUserService.getAttemptDetail(id(req), req.params.attemptId),
  'User exam attempt fetched'
);
export const adminGetPostEngagement = respond(
  (req) => PostModerationService.engagement(req.params.postId),
  'Post likes and comments fetched'
);
export const adminListReports = respond((req) => ReportAdminService.list(req.query), 'Reports fetched');
export const adminGetReport = respond((req) => ReportAdminService.detail(req.params.reportId), 'Report fetched');
export const adminDecideReport = respond(
  (req) => ReportAdminService.decide(req.user!.userId, req.params.reportId, req.body),
  'Report updated'
);
export const adminListCommunityPosts = respond(
  (req) => PostModerationService.list(req.query),
  'Community posts fetched'
);
export const adminGetCommunityPost = respond(
  (req) => PostModerationService.detail(req.params.postId),
  'Community post fetched'
);
export const adminSuspendPost = respond(
  (req) => PostModerationService.suspend(req.user!.userId, req.params.postId, req.body),
  'Post suspended'
);
export const adminRestorePost = respond(
  (req) => PostModerationService.restore(req.user!.userId, req.params.postId),
  'Suspension lifted'
);
export const adminSetPostVisibility = respond(
  (req) => PostModerationService.setPostHidden(req.user!.userId, req.params.postId, req.body),
  'Post visibility updated'
);
export const adminSetCommentVisibility = respond(
  (req) => PostModerationService.setCommentHidden(req.user!.userId, req.params.commentId, req.body),
  'Comment visibility updated'
);
export const adminGetUserAttempts = respond(
  (req) => AdminUserService.getAttempts(id(req), req.query.page),
  'User exam attempts fetched'
);
export const adminGetUnlockedSets = respond(
  (req) => AdminUserService.getUnlockedSets(id(req)),
  'Unlocked sets fetched'
);
export const adminGrantSet = respond(
  (req) => AdminUserService.grantSet(id(req), req.body?.setId),
  'Set unlocked for user'
);
export const adminRevokeSet = respond(
  (req) => AdminUserService.revokeSet(id(req), req.params.setId),
  'Set locked for user'
);
export const adminGetRestrictions = respond((req) => RestrictionService.history(id(req)), 'Restrictions fetched');
export const adminCreateRestriction = respond(
  (req) => RestrictionService.create(req.user!.userId, id(req), req.body),
  'User restricted'
);
export const adminLiftRestriction = respond(
  (req) => RestrictionService.lift(req.user!.userId, id(req), String(req.params.restrictionId)),
  'Restriction lifted'
);
export const getMyRestrictions = respond(
  (req) => RestrictionService.activeFor(req.user!.userId),
  'Active restrictions fetched'
);
export const adminGetUserPosts = respond(
  (req) => AdminUserService.getPosts(id(req), req.query.page),
  'User posts fetched'
);
