/**
 * Operator script for content reports. Run from backend/:
 *   npm run moderate -- --list
 *   npm run moderate -- --report <report-id> --remove     hide the reported post or comment, mark the report actioned
 *   npm run moderate -- --report <report-id> --dismiss    keep the content, mark the report dismissed
 *   npm run moderate -- --media <media-id> --remove       reject one profile photo or video (status 'rejected')
 * It talks to the database in DATABASE_URL directly; there is no HTTP route for it on purpose.
 * Removing is a status change ('removed' / 'rejected'), nothing is deleted. Stored files are left in the bucket.
 */
import { pool } from '../src/config/database';

export type ModerateArgs = { list?: boolean; report?: string; media?: string; action?: 'remove' | 'dismiss' };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseArgs(argv: string[]): ModerateArgs {
  const out: ModerateArgs = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--list') out.list = true;
    else if (a === '--report') out.report = argv[++i];
    else if (a === '--media') out.media = argv[++i];
    else if (a === '--remove') out.action = 'remove';
    else if (a === '--dismiss') out.action = 'dismiss';
    else throw new Error(`Unknown argument: ${a}`);
  }
  return out;
}

/** Runs one operation and returns a line to print. Throws with a plain message when the input is wrong. */
export async function moderate(args: ModerateArgs): Promise<string> {
  if (args.list) {
    const rows = await pool.query(
      `SELECT id, target_type, target_id, reason, created_at FROM content_reports WHERE status = 'open' ORDER BY created_at LIMIT 100`
    );
    if (rows.rows.length === 0) return 'No open reports.';
    return rows.rows.map((r) => `${r.id}  ${r.target_type}  ${r.target_id}  ${r.reason}`).join('\n');
  }
  if (args.media) {
    if (!UUID.test(args.media)) throw new Error('--media needs a profile media id.');
    if (args.action !== 'remove') throw new Error('--media only supports --remove.');
    const res = await pool.query(`UPDATE profile_media SET status = 'rejected' WHERE id = $1 RETURNING id`, [args.media]);
    if (res.rowCount === 0) throw new Error('No profile media with that id.');
    return `Profile media ${args.media} rejected.`;
  }
  if (!args.report || !UUID.test(args.report)) throw new Error('Pass --report <report-id> (see --list).');
  if (!args.action) throw new Error('Pass --remove or --dismiss.');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const rep = await client.query(`SELECT id, target_type, target_id, status FROM content_reports WHERE id = $1 FOR UPDATE`, [args.report]);
    if (rep.rowCount === 0) throw new Error('No report with that id.');
    const r = rep.rows[0];
    if (r.status !== 'open') throw new Error(`That report is already ${r.status}.`);
    if (args.action === 'remove') {
      const table = r.target_type === 'post' ? 'posts' : 'post_comments';
      await client.query(`UPDATE ${table} SET status = 'removed' WHERE id = $1`, [r.target_id]);
    }
    const next = args.action === 'remove' ? 'actioned' : 'dismissed';
    // Every open report on the same item is closed together, so the queue does not keep duplicates.
    const closed = await client.query(
      `UPDATE content_reports SET status = $1 WHERE target_type = $2 AND target_id = $3 AND status = 'open'`,
      [next, r.target_type, r.target_id]
    );
    await client.query('COMMIT');
    return `${args.action === 'remove' ? 'Removed' : 'Kept'} ${r.target_type} ${r.target_id}; ${closed.rowCount} report(s) ${next}.`;
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
}

if (require.main === module) {
  (async () => {
    try {
      console.log(await moderate(parseArgs(process.argv.slice(2))));
    } catch (e: any) {
      console.error(e.message);
      process.exitCode = 1;
    } finally {
      await pool.end();
    }
  })();
}
