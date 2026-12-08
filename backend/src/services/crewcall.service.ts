import { query } from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { AuthPayload } from '../middleware/auth';
import { PaginationParams } from '../utils/pagination';
import { notificationService } from './notification.service';

export class CrewCallService {
  /**
   * Create a new Crew Call and trigger matching + notifications.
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
  }) {
    // Shield check: same as job posting
    if (user.accountTier === 0 && user.totalRaves < 5) {
      throw new AppError(403, 'You need 5 Raves to post a crew call. Collect Raves on your work, or upgrade to Pro.', 'INSUFFICIENT_RAVES');
    }

    const locationPoint = (data.latitude && data.longitude)
      ? `ST_MakePoint(${data.longitude}, ${data.latitude})::geography`
      : 'NULL';

    const result = await query(
      `INSERT INTO crew_calls (
        poster_id, title, description, target_craft_id,
        required_skills, required_equipment,
        start_date, end_date,
        location_city, location_state, location_coordinates, radius_km,
        day_rate, budget_notes, urgency, expires_at
      ) VALUES (
        $1, $2, $3, $4, $5, $6, $7, $8, $9, $10,
        ${locationPoint}, $11, $12, $13, $14,
        ($8::date + interval '1 day')
      ) RETURNING *`,
      [
        user.userId, data.title, data.description || null, data.target_craft_id,
        data.required_skills || [], data.required_equipment || [],
        data.start_date, data.end_date,
        data.location_city || null, data.location_state || null,
        data.radius_km || 50, data.day_rate || null, data.budget_notes || null,
        data.urgency || 'normal',
      ]
    );

    const crewCall = result.rows[0];

    // Find matching candidates and notify them (async, non-blocking)
    this.findAndNotifyMatches(crewCall).catch((err) => {
      console.error('Match notification error:', err.message);
    });

    return crewCall;
  }

  /**
   * Smart matching engine: find candidates matching the crew call criteria.
   * Matches on: craft + skills overlap + equipment overlap + location radius + availability
   */
  async findMatchingCandidates(crewCallId: string, limit: number = 50) {
    const callResult = await query(`SELECT * FROM crew_calls WHERE id = $1`, [crewCallId]);
    if (callResult.rows.length === 0) throw new AppError(404, 'We couldn\'t find that crew call.', 'NOT_FOUND');
    const call = callResult.rows[0];

    // Build the matching query with scoring
    let matchQuery = `
      SELECT DISTINCT u.id, u.full_name, u.total_raves,
             up.headshot_url,
             ct.craft_name, ct.department,
             ul.home_city, ul.home_state,
             -- Match scoring
             CASE WHEN up.primary_craft_id = $2 THEN 50 ELSE 0 END AS craft_score,
             COALESCE((
               SELECT COUNT(*) FROM user_skills us
               WHERE us.user_id = u.id AND LOWER(us.skill_name) = ANY($3::text[])
             ), 0) * 10 AS skill_score,
             COALESCE((
               SELECT COUNT(*) FROM user_equipment ue
               WHERE ue.user_id = u.id AND LOWER(ue.equipment_name) = ANY($4::text[])
             ), 0) * 15 AS equipment_score,
             CASE WHEN EXISTS(
               SELECT 1 FROM user_availability ua
               WHERE ua.user_id = u.id
                 AND ua.status = 'available'
                 AND ua.available_from <= $5::date
                 AND ua.available_to >= $6::date
             ) THEN 20 ELSE 0 END AS availability_score
      FROM users u
      LEFT JOIN user_profiles up ON up.user_id = u.id
      LEFT JOIN crafts_taxonomy ct ON ct.id = up.primary_craft_id
      LEFT JOIN user_locations ul ON ul.user_id = u.id
      WHERE u.id != $1
        AND up.primary_craft_id = $2`;

    const params: any[] = [
      call.poster_id,
      call.target_craft_id,
      (call.required_skills || []).map((s: string) => s.toLowerCase()),
      (call.required_equipment || []).map((e: string) => e.toLowerCase()),
      call.start_date,
      call.end_date,
    ];

    // Add location filter if coordinates provided
    if (call.location_coordinates) {
      matchQuery += ` AND ul.live_coordinates IS NOT NULL
        AND ST_DWithin(ul.live_coordinates, $${params.length + 1}::geography, $${params.length + 2})`;
      params.push(call.location_coordinates, (call.radius_km || 50) * 1000);
    }

    matchQuery += `
      ORDER BY (
        CASE WHEN up.primary_craft_id = $2 THEN 50 ELSE 0 END +
        COALESCE((SELECT COUNT(*) FROM user_skills us WHERE us.user_id = u.id AND LOWER(us.skill_name) = ANY($3::text[])), 0) * 10 +
        COALESCE((SELECT COUNT(*) FROM user_equipment ue WHERE ue.user_id = u.id AND LOWER(ue.equipment_name) = ANY($4::text[])), 0) * 15
      ) DESC, u.total_raves DESC
      LIMIT $${params.length + 1}`;
    params.push(limit);

    const result = await query(matchQuery, params);

    return result.rows.map((row) => ({
      ...row,
      match_score: Number(row.craft_score) + Number(row.skill_score) + Number(row.equipment_score) + Number(row.availability_score),
    }));
  }

  /**
   * Find matches and send push notifications to them.
   */
  private async findAndNotifyMatches(crewCall: any) {
    const matches = await this.findMatchingCandidates(crewCall.id, 20);

    for (const match of matches) {
      await notificationService.create({
        userId: match.id,
        type: 'rave_received', // reusing type for now — could add 'crew_call_match'
        title: `Crew call near you: ${match.craft_name}`,
        body: `"${crewCall.title}" needs a ${match.craft_name}. Open it to apply with one tap.`,
        data: { crewCallId: crewCall.id, type: 'crew_call_match' },
      });
    }
  }

  /**
   * One-tap apply to a crew call.
   */
  async applyToCrewCall(userId: string, crewCallId: string, dayRate?: string, note?: string) {
    // Verify crew call exists and is open
    const call = await query(`SELECT id, status, poster_id, title FROM crew_calls WHERE id = $1`, [crewCallId]);
    if (call.rows.length === 0) throw new AppError(404, 'We couldn\'t find that crew call.', 'NOT_FOUND');
    if (call.rows[0].status !== 'OPEN') throw new AppError(400, 'This crew call is closed.', 'CREW_CALL_CLOSED');
    if (call.rows[0].poster_id === userId) throw new AppError(400, 'You can\'t apply to your own crew call.', 'SELF_APPLY');

    try {
      const result = await query(
        `INSERT INTO crew_call_applications (crew_call_id, applicant_id, day_rate, note)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [crewCallId, userId, dayRate || null, note || null]
      );

      // Notify the poster
      const applicant = await query(`SELECT full_name FROM users WHERE id = $1`, [userId]);
      notificationService.create({
        userId: call.rows[0].poster_id,
        type: 'comment_on_job',
        title: 'New application on your crew call',
        body: `${applicant.rows[0]?.full_name || 'Someone'} applied for "${call.rows[0].title}"`,
        data: { crewCallId, applicantId: userId, type: 'crew_call_application' },
      }).catch(() => {});

      return result.rows[0];
    } catch (err: any) {
      if (err.code === '23505') throw new AppError(409, 'You\'ve already applied to this crew call.', 'ALREADY_APPLIED');
      throw err;
    }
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
   * Accept/reject an application.
   */
  async respondToApplication(applicationId: string, userId: string, accept: boolean) {
    const app = await query(
      `SELECT cca.*, cc.poster_id, cc.title
       FROM crew_call_applications cca
       JOIN crew_calls cc ON cc.id = cca.crew_call_id
       WHERE cca.id = $1`,
      [applicationId]
    );
    if (app.rows.length === 0) throw new AppError(404, 'We couldn\'t find that application.', 'NOT_FOUND');
    if (app.rows[0].poster_id !== userId) throw new AppError(403, 'Only the person who posted this call can respond.', 'FORBIDDEN');

    const status = accept ? 'accepted' : 'rejected';
    await query(
      `UPDATE crew_call_applications SET status = $1, responded_at = NOW() WHERE id = $2`,
      [status, applicationId]
    );

    // Notify the applicant
    notificationService.create({
      userId: app.rows[0].applicant_id,
      type: 'rave_received',
      title: accept ? `You're booked: ${app.rows[0].title}` : 'Update on your application',
      body: accept
        ? `You're confirmed for "${app.rows[0].title}". The poster will be in touch with call times.`
        : `They went with someone else for "${app.rows[0].title}". New calls near you will show up here.`,
      data: { crewCallId: app.rows[0].crew_call_id, type: accept ? 'application_accepted' : 'application_rejected' },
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

    return { data: dataResult.rows, total: parseInt(countResult.rows[0].count, 10) };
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
    return result.rows[0];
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

  async getUserAvailability(userId: string) {
    const result = await query(
      `SELECT * FROM user_availability WHERE user_id = $1 AND available_to >= CURRENT_DATE ORDER BY available_from`,
      [userId]
    );
    return result.rows;
  }
}

export const crewCallService = new CrewCallService();
