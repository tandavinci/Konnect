import { query, withTransaction } from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { AuthPayload } from '../middleware/auth';
import { consumeDaily } from '../middleware/redisRateLimit';
import { PaginationParams } from '../utils/pagination';
import { notificationService } from './notification.service';
import { userService } from './user.service';
import { getStorage } from '../storage';
import { MAX_BRIEF_BYTES } from '../validators/crewcall.validators';
import { v4 as uuidv4 } from 'uuid';

// Crew calls per day for Free users with >= 5 Raves. Pro/Studio are unlimited.
const CREW_CALLS_PER_DAY_FREE = 10;
// Brief attachment uploads per user per day (Redis, fails closed).
const BRIEF_UPLOADS_PER_DAY = 20;
// Emergency dispatches per poster per day (Redis, fails closed) and the fixed dispatch radius.
const EMERGENCY_DISPATCHES_PER_DAY = 3;
export const EMERGENCY_RADIUS_KM = 25;

/** Screening questions get stable ids q1..q3 by position. Answers store the id and the question text. */
function withQuestionIds(questions?: { text: string }[]) {
  return (questions || []).map((q, i) => ({ id: `q${i + 1}`, text: q.text }));
}

/** Never expose the storage key; say whether a brief file is attached instead. */
function briefView<T extends Record<string, any>>(row: T) {
  const { brief_file_key, ...rest } = row;
  return { ...rest, has_brief: !!brief_file_key };
}

function magicMatches(mime: string, first: Buffer): boolean {
  switch (mime) {
    case 'application/pdf': return first.subarray(0, 5).toString('latin1') === '%PDF-';
    case 'image/png': return first.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    case 'image/jpeg': return first[0] === 0xff && first[1] === 0xd8 && first[2] === 0xff;
    case 'image/webp': return first.subarray(0, 4).toString('latin1') === 'RIFF' && first.subarray(8, 12).toString('latin1') === 'WEBP';
    default: return false;
  }
}

export class CrewCallService {
  /**
   * Create a new Crew Call and trigger matching + notifications.
   * Tier and Rave count are read live from the database, not from the JWT.
   */
  async createCrewCall(user: AuthPayload, data: {
    title: string;
    description?: string;
    target_craft_id: number;
    required_skills?: string[];
    required_equipment?: string[];
    start_date: string;
    end_date: string;
    location_city?: string;
    location_state?: string;
    latitude?: number;
    longitude?: number;
    radius_km?: number;
    day_rate?: string;
    budget_notes?: string;
    urgency?: string;
    project_type?: string;
    shift_hours?: number;
    overtime_policy?: string;
    perks?: string[];
    production_gear?: string[];
    screening_questions?: { text: string }[];
  }) {
    if (data.start_date > data.end_date) {
      throw new AppError(400, 'The end date can\'t be before the start date.', 'VALIDATION_ERROR');
    }

    // Shield check: same as job posting, on live values
    const shield = await userService.getLiveShield(user.userId);
    let refund: () => Promise<void> = async () => {};
    if (shield.accountTier === 0) {
      if (shield.totalRaves < 5) {
        throw new AppError(403, 'You need 5 Raves to post a crew call. Collect Raves on your work, or upgrade to Pro.', 'INSUFFICIENT_RAVES');
      }
      refund = await consumeDaily(
        'crew_calls',
        user.userId,
        CREW_CALLS_PER_DAY_FREE,
        'You\'ve posted 10 crew calls today. Try again tomorrow, or upgrade to Pro for no limit.'
      );
    }

    // 0 is a valid coordinate, so test for null/undefined, not truthiness.
    // Values are bound parameters; nothing user-supplied is put into the SQL text.
    const hasPoint = data.latitude != null && data.longitude != null;
    const longitude = hasPoint ? data.longitude : null;
    const latitude = hasPoint ? data.latitude : null;

    let crewCall;
    try {
      const result = await query(
        `INSERT INTO crew_calls (
          poster_id, title, description, target_craft_id,
          required_skills, required_equipment,
          start_date, end_date,
          location_city, location_state, location_coordinates, radius_km,
          day_rate, budget_notes, urgency, expires_at,
          project_type, shift_hours, overtime_policy, perks, production_gear, screening_questions
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7::date, $8::date, $9, $10,
          CASE WHEN $11::float8 IS NULL OR $12::float8 IS NULL THEN NULL
               ELSE ST_SetSRID(ST_MakePoint($11::float8, $12::float8), 4326)::geography END,
          $13, $14, $15, $16,
          ($8::date + interval '1 day'),
          $17, $18, $19, $20, $21, $22::jsonb
        ) RETURNING *`,
        [
          user.userId, data.title, data.description || null, data.target_craft_id,
          data.required_skills || [], data.required_equipment || [],
          data.start_date, data.end_date,
          data.location_city || null, data.location_state || null,
          longitude, latitude,
          data.radius_km || 50, data.day_rate || null, data.budget_notes || null,
          data.urgency || 'normal',
          data.project_type || null, data.shift_hours || null, data.overtime_policy || null,
          data.perks || [], data.production_gear || [], JSON.stringify(withQuestionIds(data.screening_questions)),
        ]
      );
      crewCall = briefView(result.rows[0]);
    } catch (err) {
      await refund();
      throw err;
    }

    // Find matching candidates and notify them (async, non-blocking)
    this.findAndNotifyMatches(crewCall).catch((err) => {
      console.error('Match notification error:', err.message);
    });

    return crewCall;
  }

  /**
   * Matching preview for the poster of a crew call.
   */
  async getMatchesForPoster(userId: string, crewCallId: string) {
    const call = await query(`SELECT poster_id FROM crew_calls WHERE id = $1`, [crewCallId]);
    if (call.rows.length === 0) throw new AppError(404, 'We couldn\'t find that crew call.', 'NOT_FOUND');
    if (call.rows[0].poster_id !== userId) {
      throw new AppError(403, 'Only the person who posted this call can see its matches.', 'FORBIDDEN');
    }
    return this.findMatchingCandidates(crewCallId);
  }

  /**
   * Smart matching engine: find candidates matching the crew call criteria.
   * Hard filters: craft, availability covering the call dates, and (when the call
   * has a location) live coordinates inside the radius.
   * Skills and gear overlap add to the score.
   */
  async findMatchingCandidates(crewCallId: string, limit: number = 50) {
    const callResult = await query(
      `SELECT poster_id, target_craft_id, required_skills, required_equipment,
              start_date, end_date, radius_km, (location_coordinates IS NOT NULL) AS has_location
       FROM crew_calls WHERE id = $1`,
      [crewCallId]
    );
    if (callResult.rows.length === 0) throw new AppError(404, 'We couldn\'t find that crew call.', 'NOT_FOUND');
    const call = callResult.rows[0];

    const params: any[] = [
      call.poster_id,                                                         // $1
      call.target_craft_id,                                                   // $2
      (call.required_skills || []).map((s: string) => s.toLowerCase()),       // $3
      (call.required_equipment || []).map((e: string) => e.toLowerCase()),    // $4
      call.start_date,                                                        // $5
      call.end_date,                                                          // $6
    ];

    let locationFilter = '';
    if (call.has_location) {
      params.push(crewCallId, (call.radius_km || 50) * 1000);
      locationFilter = `AND ul.live_coordinates IS NOT NULL
        AND ST_DWithin(
          ul.live_coordinates,
          (SELECT location_coordinates FROM crew_calls WHERE id = $${params.length - 1}::uuid),
          $${params.length}::float8
        )`;
    }

    params.push(limit);
    const limitParam = `$${params.length}`;

    // Availability is a filter: the candidate needs an 'available' row covering every call date.
    const matchQuery = `
      SELECT s.*,
             (s.craft_score + s.skill_score + s.equipment_score + s.availability_score)::int AS match_score
      FROM (
        SELECT u.id, u.full_name, u.total_raves,
               up.headshot_url,
               ct.craft_name, ct.department,
               ul.home_city, ul.home_state,
               50 AS craft_score,
               (SELECT COUNT(*)::int FROM user_skills us
                 WHERE us.user_id = u.id AND LOWER(us.skill_name) = ANY($3::text[])) * 10 AS skill_score,
               (SELECT COUNT(*)::int FROM user_equipment ue
                 WHERE ue.user_id = u.id AND LOWER(ue.equipment_name) = ANY($4::text[])) * 15 AS equipment_score,
               20 AS availability_score
        FROM users u
        JOIN user_profiles up ON up.user_id = u.id
        LEFT JOIN crafts_taxonomy ct ON ct.id = up.primary_craft_id
        LEFT JOIN user_locations ul ON ul.user_id = u.id
        WHERE u.id != $1
          AND up.primary_craft_id = $2
          AND EXISTS (
            SELECT 1 FROM user_availability ua
            WHERE ua.user_id = u.id
              AND ua.status = 'available'
              AND ua.available_from <= $5::date
              AND ua.available_to >= $6::date
          )
          ${locationFilter}
      ) s
      ORDER BY match_score DESC, s.total_raves DESC, s.id
      LIMIT ${limitParam}`;

    const result = await query(matchQuery, params);
    return result.rows;
  }

  /**
   * The reverse of findMatchingCandidates: open crew calls that fit this person.
   * A call fits when its target craft is the person's primary or secondary craft, or it lists a skill
   * the person has. When both sides have coordinates the person must be inside the call's radius.
   * Calls the person posted or already applied to are left out. Availability is not a filter here;
   * the feed only suggests, and applying still goes through the normal rules.
   */
  async findCallsForUser(userId: string, limit: number = 100) {
    const who = await query(
      `SELECT up.primary_craft_id, up.secondary_craft_id,
              ST_X(ul.live_coordinates::geometry) AS lng, ST_Y(ul.live_coordinates::geometry) AS lat
       FROM users u
       LEFT JOIN user_profiles up ON up.user_id = u.id
       LEFT JOIN user_locations ul ON ul.user_id = u.id
       WHERE u.id = $1`,
      [userId]
    );
    if (who.rows.length === 0) return [];
    const me = who.rows[0];
    const crafts = [me.primary_craft_id, me.secondary_craft_id].filter((x: number | null) => typeof x === 'number');
    const skills = await query(`SELECT LOWER(skill_name) AS s FROM user_skills WHERE user_id = $1`, [userId]);
    const skillList: string[] = skills.rows.map((r: { s: string }) => r.s);
    const result = await query(
      `SELECT c.id, c.poster_id, c.title, c.target_craft_id AS craft_id, ct.department, ct.craft_name,
              c.required_skills, c.urgency, c.day_rate, c.project_type, c.shift_hours, c.start_date, c.end_date, c.created_at,
              c.location_city, c.location_state, c.radius_km,
              (SELECT COUNT(*)::int FROM crew_call_applications a WHERE a.crew_call_id = c.id) AS application_count,
              (SELECT COUNT(*)::int FROM UNNEST(c.required_skills) rs WHERE LOWER(rs) = ANY($3::text[])) AS skill_hits,
              CASE WHEN c.location_coordinates IS NOT NULL AND $4::float8 IS NOT NULL AND $5::float8 IS NOT NULL
                   THEN ST_Distance(c.location_coordinates, ST_SetSRID(ST_MakePoint($4::float8, $5::float8), 4326)::geography) / 1000
              END AS distance_km
       FROM crew_calls c
       LEFT JOIN crafts_taxonomy ct ON ct.id = c.target_craft_id
       WHERE c.status = 'OPEN'
         AND c.poster_id <> $1
         AND c.end_date >= CURRENT_DATE
         AND (c.expires_at IS NULL OR c.expires_at > NOW())
         AND (c.target_craft_id = ANY($2::int[])
              OR EXISTS (SELECT 1 FROM UNNEST(c.required_skills) rs WHERE LOWER(rs) = ANY($3::text[])))
         AND (c.location_coordinates IS NULL OR $4::float8 IS NULL OR $5::float8 IS NULL
              OR ST_DWithin(c.location_coordinates,
                            ST_SetSRID(ST_MakePoint($4::float8, $5::float8), 4326)::geography,
                            COALESCE(c.radius_km, 50) * 1000))
         AND NOT EXISTS (SELECT 1 FROM crew_call_applications a WHERE a.crew_call_id = c.id AND a.applicant_id = $1)
       ORDER BY c.created_at DESC
       LIMIT $6`,
      [userId, crafts, skillList, me.lng, me.lat, limit]
    );
    return result.rows;
  }
  /**
   * Find matches and notify them (stored notification plus live event).
   */
  private async findAndNotifyMatches(crewCall: any) {
    const matches = await this.findMatchingCandidates(crewCall.id, 20);

    for (const match of matches) {
      await notificationService.create({
        userId: match.id,
        type: 'CREW_CALL_INVITE',
        title: `Crew call near you: ${match.craft_name}`,
        body: `"${crewCall.title}" needs a ${match.craft_name}. Open it to apply with one tap.`,
        data: { crewCallId: crewCall.id, crew_call_id: crewCall.id, type: 'CREW_CALL_INVITE' },
      });
    }
  }

  /**
   * One-tap apply to a crew call.
   */
  async applyToCrewCall(
    userId: string, crewCallId: string, dayRate?: string, note?: string,
    answers?: { question_id: string; answer: string }[]
  ) {
    let application: any;
    let call: any;

    try {
      ({ application, call } = await withTransaction(async (client) => {
        // Lock the call so two applicants can't both take the last slot
        const found = await client.query(
          `SELECT id, status, poster_id, title, max_applicants, expires_at, screening_questions
           FROM crew_calls WHERE id = $1 FOR UPDATE`,
          [crewCallId]
        );
        if (found.rows.length === 0) throw new AppError(404, 'We couldn\'t find that crew call.', 'NOT_FOUND');
        const row = found.rows[0];

        if (row.status !== 'OPEN') throw new AppError(400, 'This crew call is closed.', 'CREW_CALL_CLOSED');
        if (row.expires_at && new Date(row.expires_at) <= new Date()) {
          throw new AppError(400, 'This crew call has expired.', 'CREW_CALL_EXPIRED');
        }
        if (row.poster_id === userId) throw new AppError(400, 'You can\'t apply to your own crew call.', 'SELF_APPLY');

        if (row.max_applicants != null) {
          const count = await client.query(
            `SELECT COUNT(*)::int AS n FROM crew_call_applications
             WHERE crew_call_id = $1 AND status <> 'withdrawn'`,
            [crewCallId]
          );
          if (count.rows[0].n >= row.max_applicants) {
            throw new AppError(409, 'This crew call has all the applications it can take.', 'CREW_CALL_FULL');
          }
        }

        // Every screening question needs a non-empty answer. A call with no questions applies in one tap.
        const questions: { id: string; text: string }[] = row.screening_questions || [];
        const given = new Map((answers || []).map((a) => [a.question_id, a.answer.trim()]));
        for (const id of given.keys()) {
          if (!questions.some((q) => q.id === id)) {
            throw new AppError(400, 'One of the answers doesn\'t match a question on this call.', 'UNKNOWN_QUESTION');
          }
        }
        const missing = questions.filter((q) => !given.get(q.id));
        if (missing.length > 0) {
          throw new AppError(400, `Answer every screening question before applying (${missing.length} left).`, 'ANSWERS_REQUIRED');
        }
        const stored = questions.map((q) => ({ question_id: q.id, question: q.text, answer: given.get(q.id)! }));
        const inserted = await client.query(
          `INSERT INTO crew_call_applications (crew_call_id, applicant_id, day_rate, note, answers)
           VALUES ($1, $2, $3, $4, $5::jsonb) RETURNING *`,
          [crewCallId, userId, dayRate || null, note || null, JSON.stringify(stored)]
        );
        return { application: inserted.rows[0], call: row };
      }));
    } catch (err: any) {
      if (err.code === '23505') throw new AppError(409, 'You\'ve already applied to this crew call.', 'ALREADY_APPLIED');
      throw err;
    }

    // Notify the poster
    const applicant = await query(`SELECT full_name FROM users WHERE id = $1`, [userId]);
    notificationService.create({
      userId: call.poster_id,
      type: 'CREW_CALL_APPLICATION',
      title: 'New application on your crew call',
      body: `${applicant.rows[0]?.full_name || 'Someone'} applied for "${call.title}"`,
      data: {
        crewCallId, crew_call_id: crewCallId,
        applicationId: application.id, application_id: application.id,
        applicantId: userId, type: 'CREW_CALL_APPLICATION',
      },
    }).catch(() => {});

    return application;
  }

  /**
   * Get applications for a crew call (poster only).
   */
  async getApplications(crewCallId: string, userId: string) {
    // Verify poster owns this crew call
    const call = await query(`SELECT poster_id FROM crew_calls WHERE id = $1`, [crewCallId]);
    if (call.rows.length === 0) throw new AppError(404, 'We couldn\'t find that crew call.', 'NOT_FOUND');
    if (call.rows[0].poster_id !== userId) throw new AppError(403, 'Only the person who posted this call can see applications.', 'FORBIDDEN');

    const result = await query(
      `SELECT cca.*, u.full_name, u.total_raves,
              up.headshot_url, ct.craft_name, ul.home_city
       FROM crew_call_applications cca
       JOIN users u ON u.id = cca.applicant_id
       LEFT JOIN user_profiles up ON up.user_id = cca.applicant_id
       LEFT JOIN crafts_taxonomy ct ON ct.id = up.primary_craft_id
       LEFT JOIN user_locations ul ON ul.user_id = cca.applicant_id
       WHERE cca.crew_call_id = $1
       ORDER BY cca.applied_at DESC`,
      [crewCallId]
    );

    return result.rows;
  }

  /**
   * Accept/reject an application. Only a pending application can be answered, once.
   */
  async respondToApplication(applicationId: string, userId: string, accept: boolean) {
    if (typeof accept !== 'boolean') {
      throw new AppError(400, 'Say whether to accept or decline.', 'VALIDATION_ERROR');
    }

    const app = await query(
      `SELECT cca.id, cca.applicant_id, cca.crew_call_id, cc.poster_id, cc.title
       FROM crew_call_applications cca
       JOIN crew_calls cc ON cc.id = cca.crew_call_id
       WHERE cca.id = $1`,
      [applicationId]
    );
    if (app.rows.length === 0) throw new AppError(404, 'We couldn\'t find that application.', 'NOT_FOUND');
    if (app.rows[0].poster_id !== userId) throw new AppError(403, 'Only the person who posted this call can respond.', 'FORBIDDEN');

    const status = accept ? 'accepted' : 'rejected';
    const updated = await query(
      `UPDATE crew_call_applications SET status = $1, responded_at = NOW()
       WHERE id = $2 AND status = 'pending' RETURNING id`,
      [status, applicationId]
    );
    if (updated.rows.length === 0) {
      throw new AppError(409, 'You\'ve already responded to this application.', 'ALREADY_RESPONDED');
    }

    const type = accept ? 'CREW_CALL_ACCEPTED' : 'CREW_CALL_REJECTED';
    notificationService.create({
      userId: app.rows[0].applicant_id,
      type,
      title: accept ? `You're booked: ${app.rows[0].title}` : 'Update on your application',
      body: accept
        ? `You're confirmed for "${app.rows[0].title}". The poster will be in touch with call times.`
        : `They went with someone else for "${app.rows[0].title}". New calls near you will show up here.`,
      data: {
        crewCallId: app.rows[0].crew_call_id, crew_call_id: app.rows[0].crew_call_id,
        applicationId, application_id: applicationId, type,
      },
    }).catch(() => {});

    return { status };
  }
  /**
   * Get open crew calls (filterable by craft, location, date).
   */
  async getCrewCalls(pagination: PaginationParams, filters?: { craft_id?: number; city?: string; urgency?: string }) {
    let whereClause = `WHERE cc.status = 'OPEN' AND (cc.expires_at IS NULL OR cc.expires_at > NOW())`;
    const params: any[] = [];
    let paramIndex = 1;

    if (filters?.craft_id) {
      whereClause += ` AND cc.target_craft_id = $${paramIndex++}`;
      params.push(filters.craft_id);
    }
    if (filters?.city) {
      whereClause += ` AND LOWER(cc.location_city) LIKE LOWER($${paramIndex++})`;
      params.push(`%${filters.city}%`);
    }
    if (filters?.urgency) {
      whereClause += ` AND cc.urgency = $${paramIndex++}`;
      params.push(filters.urgency);
    }

    const countResult = await query(`SELECT COUNT(*) FROM crew_calls cc ${whereClause}`, params);

    const dataResult = await query(
      `SELECT cc.*, u.full_name AS poster_name, u.total_raves AS poster_raves,
              ct.craft_name AS target_craft, ct.department,
              (SELECT COUNT(*) FROM crew_call_applications WHERE crew_call_id = cc.id) AS application_count
       FROM crew_calls cc
       JOIN users u ON u.id = cc.poster_id
       LEFT JOIN crafts_taxonomy ct ON ct.id = cc.target_craft_id
       ${whereClause}
       ORDER BY
         CASE cc.urgency WHEN 'urgent' THEN 0 WHEN 'normal' THEN 1 ELSE 2 END,
         cc.created_at DESC
       LIMIT $${paramIndex++} OFFSET $${paramIndex++}`,
      [...params, pagination.limit, pagination.offset]
    );

    return { data: dataResult.rows.map(briefView), total: parseInt(countResult.rows[0].count, 10) };
  }

  /**
   * Get a single crew call with full details.
   */
  async getCrewCallById(crewCallId: string) {
    const result = await query(
      `SELECT cc.*, u.full_name AS poster_name, u.total_raves AS poster_raves,
              up.headshot_url AS poster_headshot,
              ct.craft_name AS target_craft, ct.department,
              (SELECT COUNT(*) FROM crew_call_applications WHERE crew_call_id = cc.id) AS application_count
       FROM crew_calls cc
       JOIN users u ON u.id = cc.poster_id
       LEFT JOIN user_profiles up ON up.user_id = cc.poster_id
       LEFT JOIN crafts_taxonomy ct ON ct.id = cc.target_craft_id
       WHERE cc.id = $1`,
      [crewCallId]
    );
    if (result.rows.length === 0) throw new AppError(404, 'We couldn\'t find that crew call.', 'NOT_FOUND');
    return briefView(result.rows[0]);
  }

  /**
   * Get crew calls the user has applied to.
   */
  async getMyApplications(userId: string) {
    const result = await query(
      `SELECT cca.*, cc.title, cc.start_date, cc.end_date, cc.status AS call_status,
              cc.location_city, ct.craft_name,
              u.full_name AS poster_name
       FROM crew_call_applications cca
       JOIN crew_calls cc ON cc.id = cca.crew_call_id
       JOIN users u ON u.id = cc.poster_id
       LEFT JOIN crafts_taxonomy ct ON ct.id = cc.target_craft_id
       WHERE cca.applicant_id = $1
       ORDER BY cca.applied_at DESC`,
      [userId]
    );
    return result.rows;
  }

  // --- User Profile: Skills & Equipment management ---

  async addSkill(userId: string, skillName: string, category: string = 'general') {
    try {
      const result = await query(
        `INSERT INTO user_skills (user_id, skill_name, category) VALUES ($1, $2, $3) RETURNING *`,
        [userId, skillName, category]
      );
      return result.rows[0];
    } catch (err: any) {
      if (err.code === '23505') throw new AppError(409, 'You\'ve already added that skill.', 'DUPLICATE');
      throw err;
    }
  }

  async removeSkill(userId: string, skillId: string) {
    await query(`DELETE FROM user_skills WHERE id = $1 AND user_id = $2`, [skillId, userId]);
    return { removed: true };
  }

  async getUserSkills(userId: string) {
    const result = await query(`SELECT * FROM user_skills WHERE user_id = $1 ORDER BY category, skill_name`, [userId]);
    return result.rows;
  }

  async addEquipment(userId: string, data: { equipment_name: string; brand?: string; category?: string; owns?: boolean }) {
    try {
      const result = await query(
        `INSERT INTO user_equipment (user_id, equipment_name, brand, category, owns) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
        [userId, data.equipment_name, data.brand || null, data.category || 'other', data.owns !== false]
      );
      return result.rows[0];
    } catch (err: any) {
      if (err.code === '23505') throw new AppError(409, 'You\'ve already added that gear.', 'DUPLICATE');
      throw err;
    }
  }

  async removeEquipment(userId: string, equipmentId: string) {
    await query(`DELETE FROM user_equipment WHERE id = $1 AND user_id = $2`, [equipmentId, userId]);
    return { removed: true };
  }

  async getUserEquipment(userId: string) {
    const result = await query(`SELECT * FROM user_equipment WHERE user_id = $1 ORDER BY category, equipment_name`, [userId]);
    return result.rows;
  }

  async setAvailability(userId: string, data: { available_from: string; available_to: string; status?: string; day_rate?: string; notes?: string }) {
    const result = await query(
      `INSERT INTO user_availability (user_id, available_from, available_to, status, day_rate, notes)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
      [userId, data.available_from, data.available_to, data.status || 'available', data.day_rate || null, data.notes || null]
    );
    return result.rows[0];
  }

  /**
   * Available Today toggle. On writes a one-day 'available' row marked available_today;
   * off removes that marker. Returns the live state (any 'available' row covering today).
   */
  async getAvailableToday(userId: string) {
    const r = await query(
      `SELECT EXISTS (SELECT 1 FROM user_availability WHERE user_id = $1 AND status = 'available'
         AND available_from <= CURRENT_DATE AND available_to >= CURRENT_DATE) AS available_today`,
      [userId]
    );
    return { available_today: r.rows[0].available_today as boolean };
  }

  async setAvailableToday(userId: string, available: boolean) {
    if (available) {
      await query(`DELETE FROM user_availability WHERE user_id = $1 AND notes = 'available_today'`, [userId]);
      await query(
        `INSERT INTO user_availability (user_id, available_from, available_to, status, notes)
         VALUES ($1, CURRENT_DATE, CURRENT_DATE, 'available', 'available_today')`,
        [userId]
      );
    } else {
      await query(`DELETE FROM user_availability WHERE user_id = $1 AND notes = 'available_today'`, [userId]);
    }
    return this.getAvailableToday(userId);
  }

  /**
   * Next-24h emergency dispatch. Poster only, urgent calls that start today or tomorrow, call needs a map point.
   * Targets matching-craft users who are Available Today with live coordinates within 25 km.
   */
  async dispatchEmergency(userId: string, crewCallId: string) {
    const callResult = await query(
      `SELECT poster_id, title, status, urgency, target_craft_id, start_date,
              ST_X(location_coordinates::geometry) AS lng, ST_Y(location_coordinates::geometry) AS lat
       FROM crew_calls WHERE id = $1`,
      [crewCallId]
    );
    if (callResult.rows.length === 0) throw new AppError(404, 'We couldn\'t find that crew call.', 'NOT_FOUND');
    const call = callResult.rows[0];
    if (call.poster_id !== userId) {
      throw new AppError(403, 'Only the person who posted this call can dispatch it.', 'FORBIDDEN');
    }
    if (call.status !== 'OPEN') throw new AppError(400, 'This call is closed.', 'CALL_CLOSED');
    if (call.urgency !== 'urgent') {
      throw new AppError(400, 'Emergency dispatch is only for calls marked urgent.', 'NOT_URGENT');
    }
    const soon = await query(
      `SELECT ($1::date BETWEEN CURRENT_DATE AND CURRENT_DATE + 1) AS ok`,
      [call.start_date]
    );
    if (!soon.rows[0].ok) {
      throw new AppError(400, 'Emergency dispatch is for calls starting within the next 24 hours.', 'NOT_WITHIN_24H');
    }
    if (call.lng == null || call.lat == null) {
      throw new AppError(400, 'Add a map location to this call so we know who is within 25 km.', 'NO_LOCATION');
    }
    await consumeDaily(
      'emergency_dispatch',
      userId,
      EMERGENCY_DISPATCHES_PER_DAY,
      `You've sent ${EMERGENCY_DISPATCHES_PER_DAY} emergency dispatches today. Try again tomorrow.`
    );
    const targets = await query(
      `SELECT u.id, ct.craft_name
       FROM users u
       JOIN user_profiles up ON up.user_id = u.id
       JOIN user_locations ul ON ul.user_id = u.id
       LEFT JOIN crafts_taxonomy ct ON ct.id = up.primary_craft_id
       WHERE u.id <> $1
         AND up.primary_craft_id = $2
         AND ul.live_coordinates IS NOT NULL
         AND ST_DWithin(ul.live_coordinates, ST_SetSRID(ST_MakePoint($3::float8, $4::float8), 4326)::geography, $5::float8)
         AND EXISTS (
           SELECT 1 FROM user_availability ua
           WHERE ua.user_id = u.id AND ua.status = 'available'
             AND ua.available_from <= CURRENT_DATE AND ua.available_to >= CURRENT_DATE
         )`,
      [userId, call.target_craft_id, call.lng, call.lat, EMERGENCY_RADIUS_KM * 1000]
    );
    for (const t of targets.rows) {
      await notificationService.create({
        userId: t.id,
        type: 'CREW_CALL_EMERGENCY',
        title: `Urgent: ${t.craft_name || 'crew'} needed within 24 hours`,
        body: `"${call.title}" is within ${EMERGENCY_RADIUS_KM} km of you. Open it to apply with one tap.`,
        data: { crewCallId, crew_call_id: crewCallId, type: 'CREW_CALL_EMERGENCY' },
      });
    }
    return { notified: targets.rows.length, radius_km: EMERGENCY_RADIUS_KM };
  }
  async getUserAvailability(userId: string) {
    const result = await query(
      `SELECT * FROM user_availability WHERE user_id = $1 AND available_to >= CURRENT_DATE ORDER BY available_from`,
      [userId]
    );
    return result.rows;
  }

  /**
   * Edit an OPEN crew call. Only the poster can edit; only keys that are sent change.
   * Column names come from a fixed list, values are bound parameters.
   */
  async updateCrewCall(userId: string, crewCallId: string, data: Record<string, any>) {
    const existing = await query(`SELECT poster_id, status, start_date, end_date FROM crew_calls WHERE id = $1`, [crewCallId]);
    if (existing.rows.length === 0) throw new AppError(404, 'We couldn\'t find that crew call.', 'NOT_FOUND');
    const row = existing.rows[0];
    if (row.poster_id !== userId) throw new AppError(403, 'Only the person who posted this crew call can edit it.', 'FORBIDDEN');
    if (row.status !== 'OPEN') throw new AppError(400, 'This crew call is closed, so it can\'t be edited.', 'CREW_CALL_CLOSED');

    const iso = (d: Date | string) => (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10));
    const start = data.start_date ?? iso(row.start_date);
    const end = data.end_date ?? iso(row.end_date);
    if (start > end) throw new AppError(400, 'The end date can\'t be before the start date.', 'VALIDATION_ERROR');

    const sets: string[] = [];
    const values: any[] = [crewCallId];
    const add = (column: string, value: any, cast = '') => {
      values.push(value);
      sets.push(`${column} = $${values.length}${cast}`);
    };
    const plain = ['title', 'description', 'target_craft_id', 'required_skills', 'required_equipment',
      'location_city', 'location_state', 'radius_km', 'day_rate', 'budget_notes', 'urgency',
      'project_type', 'shift_hours', 'overtime_policy', 'perks', 'production_gear'];
    for (const column of plain) {
      if (data[column] !== undefined) add(column, data[column]);
    }
    if (data.screening_questions !== undefined) {
      add('screening_questions', JSON.stringify(withQuestionIds(data.screening_questions)), '::jsonb');
    }
    if (data.start_date !== undefined) add('start_date', data.start_date, '::date');
    if (data.end_date !== undefined) {
      add('end_date', data.end_date, '::date');
      values.push(data.end_date);
      sets.push(`expires_at = ($${values.length}::date + interval '1 day')`);
    }
    if (data.latitude != null && data.longitude != null) {
      values.push(data.longitude, data.latitude);
      sets.push(
        `location_coordinates = ST_SetSRID(ST_MakePoint($${values.length - 1}::float8, $${values.length}::float8), 4326)::geography`
      );
    }
    if (sets.length === 0) throw new AppError(400, 'Nothing to change.', 'VALIDATION_ERROR');

    await query(`UPDATE crew_calls SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $1`, values);
    return this.getCrewCallById(crewCallId);
  }

  /**
   * Cancel an OPEN crew call and mark its pending applications withdrawn.
   */
  async cancelCrewCall(userId: string, crewCallId: string) {
    return withTransaction(async (client) => {
      const existing = await client.query(`SELECT poster_id, status FROM crew_calls WHERE id = $1 FOR UPDATE`, [crewCallId]);
      if (existing.rows.length === 0) throw new AppError(404, 'We couldn\'t find that crew call.', 'NOT_FOUND');
      if (existing.rows[0].poster_id !== userId) {
        throw new AppError(403, 'Only the person who posted this crew call can cancel it.', 'FORBIDDEN');
      }
      if (existing.rows[0].status !== 'OPEN') {
        throw new AppError(409, 'This crew call is already closed.', 'CREW_CALL_CLOSED');
      }
      await client.query(`UPDATE crew_calls SET status = 'CANCELLED', updated_at = NOW() WHERE id = $1`, [crewCallId]);
      await client.query(
        `UPDATE crew_call_applications SET status = 'withdrawn', responded_at = NOW()
         WHERE crew_call_id = $1 AND status = 'pending'`,
        [crewCallId]
      );
      return { id: crewCallId, status: 'CANCELLED' };
    });
  }

  // ---------- Brief attachment (private bucket, signed reads) ----------
  private async ownOpenCall(userId: string, crewCallId: string) {
    const r = await query(`SELECT poster_id, status FROM crew_calls WHERE id = $1`, [crewCallId]);
    if (r.rows.length === 0) throw new AppError(404, 'We couldn\'t find that crew call.', 'NOT_FOUND');
    if (r.rows[0].poster_id !== userId) throw new AppError(403, 'Only the person who posted this crew call can attach a brief.', 'FORBIDDEN');
    if (r.rows[0].status !== 'OPEN') throw new AppError(400, 'This crew call is closed, so it can\'t be edited.', 'CREW_CALL_CLOSED');
  }

  async briefInit(userId: string, crewCallId: string, data: { name: string; mime: string; bytes: number }) {
    await this.ownOpenCall(userId, crewCallId);
    await consumeDaily('brief_uploads', userId, BRIEF_UPLOADS_PER_DAY, `You've uploaded ${BRIEF_UPLOADS_PER_DAY} brief files today. Try again tomorrow.`);
    const ext = (data.name.match(/\.([A-Za-z0-9]{1,8})$/)?.[1] || 'bin').toLowerCase();
    const key = `briefs/${crewCallId}/${uuidv4()}.${ext}`;
    const upload = await getStorage('private').presignPost(key, { maxBytes: MAX_BRIEF_BYTES, contentType: data.mime, expiresSeconds: 600 });
    return { key, upload, max_bytes: MAX_BRIEF_BYTES, expires_in: 600 };
  }

  async briefComplete(userId: string, crewCallId: string, key: string, name: string, mime: string) {
    await this.ownOpenCall(userId, crewCallId);
    if (!key.startsWith(`briefs/${crewCallId}/`)) {
      throw new AppError(400, 'That upload doesn\'t belong to this crew call.', 'INVALID_KEY');
    }
    const priv = getStorage('private');
    const reject = async (message: string, code: string): Promise<never> => {
      await priv.delete(key).catch(() => {});
      throw new AppError(400, message, code);
    };
    const head = await priv.head(key);
    if (!head) throw new AppError(400, 'We didn\'t receive that file. Upload it again.', 'UPLOAD_MISSING');
    if (head.size > MAX_BRIEF_BYTES) await reject('That file is over the 15 MB limit.', 'FILE_TOO_LARGE');
    const first = await priv.getRange(key, 0, 11).catch(() => Buffer.alloc(0));
    if (!magicMatches(mime, first)) await reject('That file is not the type it says it is.', 'INVALID_FILE_TYPE');
    const previous = await query(`SELECT brief_file_key FROM crew_calls WHERE id = $1`, [crewCallId]);
    await query(
      `UPDATE crew_calls SET brief_file_key = $2, brief_file_name = $3, updated_at = NOW() WHERE id = $1`,
      [crewCallId, key, name]
    );
    const old = previous.rows[0]?.brief_file_key;
    if (old && old !== key) await priv.delete(old).catch(() => {});
    return this.getCrewCallById(crewCallId);
  }

  /** Signed GET (300 s) for any signed-in user. The call itself is public, so its brief is too. */
  async briefUrl(crewCallId: string) {
    const r = await query(`SELECT brief_file_key, brief_file_name FROM crew_calls WHERE id = $1`, [crewCallId]);
    if (r.rows.length === 0) throw new AppError(404, 'We couldn\'t find that crew call.', 'NOT_FOUND');
    if (!r.rows[0].brief_file_key) throw new AppError(404, 'This crew call has no brief file.', 'NOT_FOUND');
    const url = await getStorage('private').presignGet(r.rows[0].brief_file_key, 300);
    return { url, name: r.rows[0].brief_file_name, expires_in: 300 };
  }

  async removeAvailability(userId: string, availabilityId: string) {
    const result = await query(`DELETE FROM user_availability WHERE id = $1 AND user_id = $2`, [availabilityId, userId]);
    if ((result.rowCount ?? 0) === 0) throw new AppError(404, 'We couldn\'t find that availability entry.', 'NOT_FOUND');
    return { removed: true };
  }
}

export const crewCallService = new CrewCallService();