import { pool, query } from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { detectImageType, storeImage } from '../middleware/upload';
import { parseSafeHttpsUrl } from '../utils/url';
import { notificationService } from './notification.service';

export interface PostMediaItem { id: string; position: number; url: string; mime: string }
export interface PostInterestTag { id: number; label: string; kind: string }
export interface PostView {
  id: string;
  author_id: string;
  author_name: string;
  author_craft: string | null;
  author_verified: boolean;
  kind: 'text' | 'image' | 'link';
  body: string;
  link_url: string | null;
  media: PostMediaItem[];
  interests: PostInterestTag[];
  reaction_count: number;
  comment_count: number;
  reacted: boolean;
  created_at: string;
}
export interface PostCommentView {
  id: string;
  post_id: string;
  author_id: string;
  author_name: string;
  author_verified: boolean;
  body: string;
  created_at: string;
}

export class PostsService {
  /**
   * Posts by id, in the order given, with live counts. Removed posts are dropped,
   * so a hidden or deleted item never comes back from a stale list.
   */
  async hydrate(ids: string[], viewerId: string): Promise<PostView[]> {
    if (ids.length === 0) return [];
    const posts = await query(
      `SELECT p.id, p.author_id, u.full_name AS author_name, ct.craft_name AS author_craft,
              EXISTS (SELECT 1 FROM identity_verifications iv WHERE iv.user_id = u.id AND iv.status = 'verified') AS author_verified,
              p.kind, p.body, p.link_url, p.created_at,
              (SELECT COUNT(*)::int FROM post_reactions r WHERE r.post_id = p.id) AS reaction_count,
              (SELECT COUNT(*)::int FROM post_comments c WHERE c.post_id = p.id AND c.status = 'active') AS comment_count,
              EXISTS (SELECT 1 FROM post_reactions r WHERE r.post_id = p.id AND r.user_id = $2) AS reacted
       FROM posts p
       JOIN users u ON u.id = p.author_id
       LEFT JOIN user_profiles up ON up.user_id = u.id
       LEFT JOIN crafts_taxonomy ct ON ct.id = up.primary_craft_id
       WHERE p.id = ANY($1::uuid[]) AND p.status = 'active'`,
      [ids, viewerId]
    );
    const media = await query(
      `SELECT id, post_id, position, url, mime FROM post_media WHERE post_id = ANY($1::uuid[]) ORDER BY position`,
      [ids]
    );
    const tags = await query(
      `SELECT pi.post_id, i.id, i.label, i.kind FROM post_interests pi JOIN interests i ON i.id = pi.interest_id
       WHERE pi.post_id = ANY($1::uuid[]) ORDER BY i.kind, i.sort_order`,
      [ids]
    );
    const byId = new Map<string, PostView>();
    for (const row of posts.rows) {
      byId.set(row.id, { ...row, media: [], interests: [] });
    }
    for (const m of media.rows) byId.get(m.post_id)?.media.push({ id: m.id, position: m.position, url: m.url, mime: m.mime });
    for (const t of tags.rows) byId.get(t.post_id)?.interests.push({ id: t.id, label: t.label, kind: t.kind });
    return ids.map((id) => byId.get(id)).filter((p): p is PostView => !!p);
  }

  async get(postId: string, viewerId: string): Promise<PostView> {
    const [post] = await this.hydrate([postId], viewerId);
    if (!post) throw new AppError(404, 'That post was removed or never existed.', 'NOT_FOUND');
    return post;
  }

  async create(
    authorId: string,
    input: { body: string; link_url?: string; interest_ids: number[] },
    files: Express.Multer.File[]
  ): Promise<PostView> {
    const interestIds = Array.from(new Set(input.interest_ids));
    const found = await query(`SELECT id FROM interests WHERE id = ANY($1::int[])`, [interestIds]);
    if (found.rows.length !== interestIds.length) {
      throw new AppError(400, 'One of those interest tags is not on the list.', 'INVALID_INTEREST');
    }
    // Reject the whole post before storing anything if any file is not a real image.
    if (files.some((f) => !detectImageType(f.buffer))) {
      throw new AppError(400, 'One of the files is not a JPEG, PNG, WebP or GIF image.', 'INVALID_FILE_TYPE');
    }
    const link = input.link_url ? parseSafeHttpsUrl(input.link_url) : null;
    if (input.link_url && !link) throw new AppError(400, 'Use a full https:// link to a public site.', 'VALIDATION_ERROR');

    const stored = [];
    for (const f of files) stored.push(await storeImage(authorId, f));

    const kind = stored.length > 0 ? 'image' : link ? 'link' : 'text';
    const client = await pool.connect();
    let postId: string;
    try {
      await client.query('BEGIN');
      const ins = await client.query(
        `INSERT INTO posts (author_id, kind, body, link_url) VALUES ($1, $2, $3, $4) RETURNING id`,
        [authorId, kind, input.body, link?.url ?? null]
      );
      postId = ins.rows[0].id;
      for (let i = 0; i < stored.length; i++) {
        await client.query(
          `INSERT INTO post_media (post_id, position, url, mime, bytes) VALUES ($1, $2, $3, $4, $5)`,
          [postId, i + 1, stored[i].url, stored[i].mimetype, stored[i].size]
        );
      }
      await client.query(
        `INSERT INTO post_interests (post_id, interest_id) SELECT $1, UNNEST($2::int[])`,
        [postId, interestIds]
      );
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    return this.get(postId, authorId);
  }

  /** The author takes a post down. The row stays, marked removed, so reports against it still resolve. */
  async remove(postId: string, userId: string): Promise<void> {
    const r = await query(`SELECT author_id FROM posts WHERE id = $1 AND status = 'active'`, [postId]);
    if (r.rows.length === 0) throw new AppError(404, 'That post was removed or never existed.', 'NOT_FOUND');
    if (r.rows[0].author_id !== userId) throw new AppError(403, 'Only the author can delete this post.', 'FORBIDDEN');
    await query(`UPDATE posts SET status = 'removed' WHERE id = $1`, [postId]);
  }

  private async assertActive(postId: string): Promise<void> {
    const r = await query(`SELECT 1 FROM posts WHERE id = $1 AND status = 'active'`, [postId]);
    if (r.rows.length === 0) throw new AppError(404, 'That post was removed or never existed.', 'NOT_FOUND');
  }

  async react(postId: string, userId: string): Promise<{ reacted: boolean; reaction_count: number }> {
    await this.assertActive(postId);
    await query(`INSERT INTO post_reactions (post_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [postId, userId]);
    return this.reactionState(postId, userId);
  }

  async unreact(postId: string, userId: string): Promise<{ reacted: boolean; reaction_count: number }> {
    await query(`DELETE FROM post_reactions WHERE post_id = $1 AND user_id = $2`, [postId, userId]);
    return this.reactionState(postId, userId);
  }

  private async reactionState(postId: string, userId: string) {
    const r = await query(
      `SELECT (SELECT COUNT(*)::int FROM post_reactions WHERE post_id = $1) AS reaction_count,
              EXISTS (SELECT 1 FROM post_reactions WHERE post_id = $1 AND user_id = $2) AS reacted`,
      [postId, userId]
    );
    return r.rows[0];
  }

  async report(targetType: 'post' | 'post_comment', targetId: string, reporterId: string, reason: string) {
    const table = targetType === 'post' ? 'posts' : 'post_comments';
    // table name comes from the two fixed values above, never from the request
    const exists = await query(`SELECT 1 FROM ${table} WHERE id = $1 AND status = 'active'`, [targetId]);
    if (exists.rows.length === 0) throw new AppError(404, 'That item was removed or never existed.', 'NOT_FOUND');
    await query(
      `INSERT INTO content_reports (reporter_id, target_type, target_id, reason) VALUES ($1, $2, $3, $4)
       ON CONFLICT (reporter_id, target_type, target_id) DO NOTHING`,
      [reporterId, targetType, targetId, reason]
    );
    return { reported: true };
  }

  // ----- comments -----

  async listComments(postId: string, limit: number, offset: number): Promise<{ data: PostCommentView[]; total: number }> {
    await this.assertActive(postId);
    const rows = await query(
      `SELECT c.id, c.post_id, c.author_id, u.full_name AS author_name,
              EXISTS (SELECT 1 FROM identity_verifications iv WHERE iv.user_id = u.id AND iv.status = 'verified') AS author_verified,
              c.body, c.created_at
       FROM post_comments c JOIN users u ON u.id = c.author_id
       WHERE c.post_id = $1 AND c.status = 'active'
       ORDER BY c.created_at ASC LIMIT $2 OFFSET $3`,
      [postId, limit, offset]
    );
    const total = await query(`SELECT COUNT(*)::int AS n FROM post_comments WHERE post_id = $1 AND status = 'active'`, [postId]);
    return { data: rows.rows, total: total.rows[0].n };
  }

  async addComment(postId: string, authorId: string, body: string): Promise<PostCommentView> {
    await this.assertActive(postId);
    const ins = await query(
      `INSERT INTO post_comments (post_id, author_id, body) VALUES ($1, $2, $3) RETURNING id`,
      [postId, authorId, body]
    );
    const view = await query(
      `SELECT c.id, c.post_id, c.author_id, u.full_name AS author_name,
              EXISTS (SELECT 1 FROM identity_verifications iv WHERE iv.user_id = u.id AND iv.status = 'verified') AS author_verified,
              c.body, c.created_at
       FROM post_comments c JOIN users u ON u.id = c.author_id WHERE c.id = $1`,
      [ins.rows[0].id]
    );
    const post = await query(`SELECT author_id FROM posts WHERE id = $1`, [postId]);
    const postAuthor: string = post.rows[0].author_id;
    if (postAuthor !== authorId) {
      void notificationService
        .create({
          userId: postAuthor,
          type: 'POST_COMMENT_RECEIVED',
          title: 'New comment on your post',
          body: `${view.rows[0].author_name} commented: ${body.slice(0, 80)}`,
          data: { post_id: postId, comment_id: ins.rows[0].id },
        })
        .catch(() => {});
    }
    return view.rows[0];
  }

  /** The comment's author or the post's author can take a comment down. */
  async removeComment(postId: string, commentId: string, userId: string): Promise<void> {
    const r = await query(
      `SELECT c.author_id AS comment_author, p.author_id AS post_author
       FROM post_comments c JOIN posts p ON p.id = c.post_id
       WHERE c.id = $1 AND c.post_id = $2 AND c.status = 'active'`,
      [commentId, postId]
    );
    if (r.rows.length === 0) throw new AppError(404, 'That comment was removed or never existed.', 'NOT_FOUND');
    if (r.rows[0].comment_author !== userId && r.rows[0].post_author !== userId) {
      throw new AppError(403, 'Only the commenter or the post author can remove this comment.', 'FORBIDDEN');
    }
    await query(`UPDATE post_comments SET status = 'removed' WHERE id = $1`, [commentId]);
  }
}

export const postsService = new PostsService();
