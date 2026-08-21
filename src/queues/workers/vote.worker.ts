import { Worker, Job } from 'bullmq';
import { VOTE_QUEUE_NAME } from '../vote.queue.js';
import { getRedisConnectionOptions, redisClient } from '../../config/redis.config.js';
import { Post } from '../../models/post.model.js';
import { logger } from '../../utils/logger.js';
import mongoose from 'mongoose';

export interface PendingVoteItem {
  postId: string;
  userId: string;
  selectedOptionIndex: number;
  isCorrect: boolean;
  votedAt: string;
}

export const initVoteWorker = (): Worker => {
  const worker = new Worker(
    VOTE_QUEUE_NAME,
    async (job: Job) => {
      logger.info(`⚡ [VoteWorker] Draining pending vote queue (Job #${job.id})...`);

      // 1. Drain up to 1,000 pending votes from Redis List
      const rawVotes: string[] = [];
      try {
        if (redisClient.status === 'ready' || redisClient.status === 'connect') {
          while (rawVotes.length < 1000) {
            const voteStr = await redisClient.lpop('mcqbd:pending_votes');
            if (!voteStr) break;
            rawVotes.push(voteStr);
          }
        }
      } catch (err: any) {
        logger.error(`[VoteWorker] Error reading from Redis: ${err.message}`);
      }

      if (rawVotes.length === 0) {
        return { processed: 0, message: 'No votes pending in queue' };
      }

      // 2. Parse and group votes by postId
      const votesByPost: Record<string, PendingVoteItem[]> = {};
      rawVotes.forEach((raw) => {
        try {
          const item: PendingVoteItem = JSON.parse(raw);
          if (item.postId && item.userId) {
            if (!votesByPost[item.postId]) {
              votesByPost[item.postId] = [];
            }
            votesByPost[item.postId].push(item);
          }
        } catch (e) {
          // ignore corrupted item
        }
      });

      const postIds = Object.keys(votesByPost).filter((id) => mongoose.Types.ObjectId.isValid(id));
      if (postIds.length === 0) {
        return { processed: rawVotes.length, message: 'No valid post IDs found' };
      }

      // 3. Fetch all target posts from MongoDB in 1 single bulk query
      const posts = await Post.find({ _id: { $in: postIds } });

      const bulkOps: any[] = [];

      for (const post of posts) {
        const postIdStr = post._id.toString();
        const pendingList = votesByPost[postIdStr] || [];
        let modified = false;

        for (const vote of pendingList) {
          const existingVoteIndex = post.voters.findIndex(
            (v) => v.userId.toString() === vote.userId
          );

          if (existingVoteIndex !== -1) {
            // Update existing vote
            post.voters[existingVoteIndex].selectedOptionIndex = vote.selectedOptionIndex;
            post.voters[existingVoteIndex].isCorrect = vote.isCorrect;
            post.voters[existingVoteIndex].votedAt = new Date(vote.votedAt);
            modified = true;
          } else {
            // Add new vote
            post.voters.push({
              userId: new mongoose.Types.ObjectId(vote.userId),
              selectedOptionIndex: vote.selectedOptionIndex,
              isCorrect: vote.isCorrect,
              votedAt: new Date(vote.votedAt),
            });
            modified = true;
          }
        }

        if (modified) {
          bulkOps.push({
            updateOne: {
              filter: { _id: post._id },
              update: { $set: { voters: post.voters } },
            },
          });
        }
      }

      // 4. Execute MongoDB BulkWrite (Single DB Roundtrip)
      if (bulkOps.length > 0) {
        const bulkResult = await Post.bulkWrite(bulkOps);
        logger.info(
          `✅ [VoteWorker] Batch persisted ${rawVotes.length} votes across ${bulkOps.length} posts to MongoDB! (Modified: ${bulkResult.modifiedCount})`
        );
      }

      return {
        processedVotes: rawVotes.length,
        postsUpdated: bulkOps.length,
        timestamp: new Date().toISOString(),
      };
    },
    {
      connection: getRedisConnectionOptions(),
      concurrency: 5, // Concurrent worker processing capacity
    }
  );

  worker.on('completed', (job: Job) => {
    logger.info(`[VoteWorker] Job #${job.id} finished successfully`);
  });

  worker.on('failed', (job: Job | undefined, err: Error) => {
    logger.error(`[VoteWorker] Job #${job?.id} failed: ${err.message}`);
  });

  worker.on('error', (err: Error) => {
    logger.warn(`BullMQ voteWorker notice: ${err.message}`);
  });

  logger.info('🚀 BullMQ High-Concurrency Vote Worker initialized');
  return worker;
};
