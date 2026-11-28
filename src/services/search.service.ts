import { Post } from '../models/post.model.js';
import { User } from '../models/user.model.js';
import { searchTerms, termPattern } from '../utils/searchTerms.js';
import { ExamService } from './exam.service.js';
import { countVisibleComments, PostModerationService, visiblePosts } from './postModeration.service.js';

const LIMIT = 20;
export const SEARCH_TYPES = ['all', 'exams', 'posts', 'people'] as const;

/** The app's search bar: exam sets, community questions and people in one request */
export class SearchService {
  static async search(query: any, userId?: string) {
    const text = typeof query?.q === 'string' ? query.q : '';
    const terms = searchTerms(text);
    if (!terms.length) return { sets: [], posts: [], people: [] };

    const type = SEARCH_TYPES.find((t) => t === query.type) ?? 'all';
    const wants = (kind: (typeof SEARCH_TYPES)[number]) => type === 'all' || type === kind;
    const patterns = terms.map(termPattern);

    const [sets, posts, people] = await Promise.all([
      wants('exams') ? ExamService.searchExams(text, query.category, userId) : [],
      wants('posts') ? this.posts(patterns) : [],
      wants('people') ? this.people(patterns) : [],
    ]);
    return { sets, posts, people };
  }

  private static async posts(patterns: RegExp[]) {
    await PostModerationService.releaseExpired();
    const posts: any[] = await Post.find({
      ...visiblePosts(),
      $and: patterns.map((p) => ({ $or: [{ question: p }, { subject: p }, { options: p }] })),
    })
      .sort({ createdAt: -1 })
      .limit(LIMIT)
      .select('question subject author likesCount createdAt')
      .populate('author', 'name username avatarUrl')
      .lean();

    return Promise.all(
      posts.map(async (p) => ({
        id: String(p._id),
        question: p.question,
        subject: p.subject ?? '',
        authorName: p.author?.name ?? 'শিক্ষার্থী',
        likesCount: p.likesCount ?? 0,
        commentsCount: await countVisibleComments(p._id),
        createdAt: p.createdAt,
      }))
    );
  }

  // By name or username only: nobody can be looked up by phone number or email
  private static async people(patterns: RegExp[]) {
    const users = await User.find({
      isDeleted: { $ne: true },
      isActive: { $ne: false },
      isDeactivated: { $ne: true },
      $and: patterns.map((p) => ({ $or: [{ name: p }, { username: p }] })),
    })
      .sort({ points: -1 })
      .limit(LIMIT)
      .select('name username avatarUrl')
      .lean();

    return users.map((u) => ({ id: String(u._id), name: u.name, username: u.username, avatarUrl: u.avatarUrl ?? '' }));
  }
}
