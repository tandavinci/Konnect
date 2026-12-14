import { query } from '../config/database';
import { AppError } from '../middleware/errorHandler';
import { PaginationParams } from '../utils/pagination';

export class LocationService {
  /**
   * Set or update the user's home location (onboarding phase).
   * Static city/state/country selection.
   */
  async setHomeLocation(userId: string, data: { home_city: string; home_state: string; home_country?: string }) {
    const result = await query(
      `INSERT INTO user_locations (user_id, home_city, home_state, home_country)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id) DO UPDATE SET
         home_city = $2,
         home_state = $3,
         home_country = $4,
         last_updated_at = NOW()
       RETURNING *`,
      [userId, data.home_city, data.home_state, data.home_country || 'India']
    );

    return result.rows[0];
  }

  /**
   * Update live GPS coordinates (live discovery phase).
   * Called periodically from mobile client.
   */
  async updateLiveLocation(userId: string, latitude: number, longitude: number) {
    const result = await query(
      `UPDATE user_locations
       SET live_coordinates = ST_MakePoint($2, $3)::geography,
           last_updated_at = NOW()
       WHERE user_id = $1
       RETURNING user_id, home_city, home_state,
                 ST_Y(live_coordinates::geometry) AS latitude,
                 ST_X(live_coordinates::geometry) AS longitude,
                 last_updated_at`,
      [userId, longitude, latitude]  // PostGIS: ST_MakePoint(lng, lat)
    );

    if (result.rows.length === 0) {
      // User hasn't set home location yet - create with coordinates
      const insertResult = await query(
        `INSERT INTO user_locations (user_id, home_city, home_state, live_coordinates)
         VALUES ($1, 'Unknown', 'Unknown', ST_MakePoint($2, $3)::geography)
         RETURNING user_id, home_city, home_state,
                   ST_Y(live_coordinates::geometry) AS latitude,
                   ST_X(live_coordinates::geometry) AS longitude,
                   last_updated_at`,
        [userId, longitude, latitude]
      );
      return insertResult.rows[0];
    }

    return result.rows[0];
  }

  /**
   * Live location opt-out: clear the stored GPS point, keep the home city.
   */
  async clearLiveLocation(userId: string) {
    await query(
      `UPDATE user_locations SET live_coordinates = NULL, last_updated_at = NOW() WHERE user_id = $1`,
      [userId]
    );
    return { cleared: true };
  }

  /**
   * Find nearby filmmakers using PostGIS ST_DWithin.
   * Returns users within radius_km of given coordinates, sorted by distance.
   */
  async findNearby(
    latitude: number,
    longitude: number,
    radiusKm: number,
    pagination: PaginationParams,
    craftId?: number,
    packageFilter?: { tier?: string; maxDayRate?: number }
  ) {
    const radiusMeters = radiusKm * 1000;

    // $1 lng, $2 lat, $3 radius in meters; filters append positional params after those
    const filterParams: any[] = [longitude, latitude, radiusMeters];
    let filters = '';
    if (craftId) {
      filterParams.push(craftId);
      filters += ` AND up.primary_craft_id = $${filterParams.length}`;
    }
    if (packageFilter?.tier || packageFilter?.maxDayRate !== undefined) {
      let exists = 'SELECT 1 FROM crew_packages cp WHERE cp.user_id = l.user_id';
      if (packageFilter.tier) {
        filterParams.push(packageFilter.tier);
        exists += ` AND cp.tier_type = $${filterParams.length}`;
      }
      if (packageFilter.maxDayRate !== undefined) {
        filterParams.push(packageFilter.maxDayRate);
        exists += ` AND cp.day_rate <= $${filterParams.length}`;
      }
      filters += ` AND EXISTS (${exists})`;
    }

    const countResult = await query(
      `SELECT COUNT(*)
       FROM user_locations l
       JOIN users u ON u.id = l.user_id
       LEFT JOIN user_profiles up ON up.user_id = l.user_id
       WHERE l.live_coordinates IS NOT NULL
         AND ST_DWithin(l.live_coordinates, ST_MakePoint($1, $2)::geography, $3)
         ${filters}`,
      filterParams
    );

    const limitIdx = filterParams.length + 1;
    const result = await query(
      `SELECT u.id, u.full_name, u.total_raves, u.account_tier,
              up.bio, up.headshot_url,
              ct.craft_name, ct.department,
              l.home_city, l.home_state,
              ST_Distance(l.live_coordinates, ST_MakePoint($1, $2)::geography) / 1000.0 AS distance_km,
              ST_Y(l.live_coordinates::geometry) AS latitude,
              ST_X(l.live_coordinates::geometry) AS longitude,
              l.last_updated_at,
              COALESCE((SELECT json_agg(json_build_object('id', cp.id, 'tier_type', cp.tier_type, 'day_rate', cp.day_rate, 'shift_hours', cp.shift_hours, 'title', cp.title)
                                        ORDER BY cp.day_rate)
                        FROM crew_packages cp WHERE cp.user_id = l.user_id), '[]'::json) AS packages
       FROM user_locations l
       JOIN users u ON u.id = l.user_id
       LEFT JOIN user_profiles up ON up.user_id = l.user_id
       LEFT JOIN crafts_taxonomy ct ON ct.id = up.primary_craft_id
       WHERE l.live_coordinates IS NOT NULL
         AND ST_DWithin(l.live_coordinates, ST_MakePoint($1, $2)::geography, $3)
         ${filters}
       ORDER BY distance_km ASC
       LIMIT $${limitIdx} OFFSET $${limitIdx + 1}`,
      [...filterParams, pagination.limit, pagination.offset]
    );
    return {
      data: result.rows,
      total: parseInt(countResult.rows[0].count, 10),
    };
  }

  /**
   * Search filmmakers by city/state (static location).
   * For users without live GPS or for browse-by-city feature.
   */
  async searchByCity(
    pagination: PaginationParams,
    filters: { city?: string; state?: string; craftId?: number }
  ) {
    let whereClause = 'WHERE 1=1';
    const params: any[] = [];
    let paramIndex = 1;

    if (filters.city) {
      whereClause += ` AND LOWER(l.home_city) LIKE LOWER($${paramIndex++})`;
      params.push(`%${filters.city}%`);
    }
    if (filters.state) {
      whereClause += ` AND LOWER(l.home_state) LIKE LOWER($${paramIndex++})`;
      params.push(`%${filters.state}%`);
    }
    if (filters.craftId) {
      whereClause += ` AND up.primary_craft_id = $${paramIndex++}`;
      params.push(filters.craftId);
    }

    const countResult = await query(
      `SELECT COUNT(*)
       FROM user_locations l
       JOIN users u ON u.id = l.user_id
       LEFT JOIN user_profiles up ON up.user_id = l.user_id
       ${whereClause}`,
      params
    );

    const dataResult = await query(
      `SELECT u.id, u.full_name, u.total_raves, u.account_tier,
              up.bio, up.headshot_url,
              ct.craft_name, ct.department,
              l.home_city, l.home_state, l.home_country
       FROM user_locations l
       JOIN users u ON u.id = l.user_id
       LEFT JOIN user_profiles up ON up.user_id = l.user_id
       LEFT JOIN crafts_taxonomy ct ON ct.id = up.primary_craft_id
       ${whereClause}
       ORDER BY u.total_raves DESC
       LIMIT $${paramIndex++} OFFSET $${paramIndex++}`,
      [...params, pagination.limit, pagination.offset]
    );

    return {
      data: dataResult.rows,
      total: parseInt(countResult.rows[0].count, 10),
    };
  }

  /**
   * Get the current user's location info.
   */
  async getUserLocation(userId: string) {
    const result = await query(
      `SELECT l.user_id, l.home_city, l.home_state, l.home_country,
              ST_Y(l.live_coordinates::geometry) AS latitude,
              ST_X(l.live_coordinates::geometry) AS longitude,
              l.last_updated_at
       FROM user_locations l
       WHERE l.user_id = $1`,
      [userId]
    );

    if (result.rows.length === 0) {
      throw new AppError(404, 'No location set yet. Pick your city to continue.', 'LOCATION_NOT_FOUND');
    }

    return result.rows[0];
  }

  /**
   * Get list of available film hub cities for onboarding dropdown.
   */
  async getFilmHubs() {
    const result = await query(
      `SELECT home_city, home_state, COUNT(*) AS filmmaker_count
       FROM user_locations
       GROUP BY home_city, home_state
       ORDER BY filmmaker_count DESC
       LIMIT 50`
    );

    return result.rows;
  }
}

export const locationService = new LocationService();
