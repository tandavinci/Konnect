import bcrypt from 'bcryptjs';
import { pool } from '../config/database';

async function seed() {
  const client = await pool.connect();

  try {
    console.log('Seeding database...\n');

    // Create demo users
    const passwordHash = await bcrypt.hash('demo123456', 10);

    const users = [
      { email: 'director@demo.com', name: 'Arun Sharma', tier: 0 },
      { email: 'dop@demo.com', name: 'Priya Nair', tier: 1 },
      { email: 'studio@demo.com', name: 'Lantern Reel Films', tier: 2 },
      { email: 'editor@demo.com', name: 'Rahul Verma', tier: 0 },
      { email: 'actor@demo.com', name: 'Meera Kapoor', tier: 0 },
    ];

    const userIds: string[] = [];

    for (const user of users) {
      const result = await client.query(
        `INSERT INTO users (email, password_hash, full_name, account_tier)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO UPDATE SET full_name = $3
         RETURNING id`,
        [user.email, passwordHash, user.name, user.tier]
      );
      userIds.push(result.rows[0].id);
      console.log(`  Created user: ${user.name} (${user.email})`);
    }

    // Create user profiles
    const profiles = [
      { userId: userIds[0], primaryCraft: 1, bio: 'Independent filmmaker with 10 years of experience in narrative features.' },
      { userId: userIds[1], primaryCraft: 3, bio: 'Award-winning cinematographer specializing in natural light.' },
      { userId: userIds[2], primaryCraft: 13, bio: 'Full-service production house based in Mumbai.' },
      { userId: userIds[3], primaryCraft: 10, bio: 'Editor with a passion for documentary storytelling.' },
      { userId: userIds[4], primaryCraft: 23, bio: 'Theatre-trained actor transitioning to indie cinema.' },
    ];

    for (const profile of profiles) {
      await client.query(
        `INSERT INTO user_profiles (user_id, primary_craft_id, bio)
         VALUES ($1, $2, $3)
         ON CONFLICT (user_id) DO UPDATE SET bio = $3`,
        [profile.userId, profile.primaryCraft, profile.bio]
      );
    }
    console.log('  Created user profiles');

    // Create user locations
    const locations = [
      { userId: userIds[0], city: 'Mumbai', state: 'Maharashtra', lng: 72.8777, lat: 19.0760 },
      { userId: userIds[1], city: 'Chennai', state: 'Tamil Nadu', lng: 80.2707, lat: 13.0827 },
      { userId: userIds[2], city: 'Mumbai', state: 'Maharashtra', lng: 72.8300, lat: 18.9500 },
      { userId: userIds[3], city: 'Hyderabad', state: 'Telangana', lng: 78.4867, lat: 17.3850 },
      { userId: userIds[4], city: 'Delhi', state: 'Delhi', lng: 77.2090, lat: 28.6139 },
    ];

    for (const loc of locations) {
      await client.query(
        `INSERT INTO user_locations (user_id, home_city, home_state, live_coordinates)
         VALUES ($1, $2, $3, ST_MakePoint($4, $5)::geography)
         ON CONFLICT (user_id) DO UPDATE SET
           home_city = $2, home_state = $3,
           live_coordinates = ST_MakePoint($4, $5)::geography`,
        [loc.userId, loc.city, loc.state, loc.lng, loc.lat]
      );
    }
    console.log('  Created user locations');

    // Give some raves
    await client.query(
      `INSERT INTO raves_log (giver_id, receiver_id, context) VALUES
        ($1, $2, 'Amazing reel work'),
        ($3, $2, 'Great collaboration'),
        ($4, $1, 'Inspiring direction'),
        ($5, $4, 'Clean edit'),
        ($1, $5, 'Natural performance')
       ON CONFLICT DO NOTHING`,
      [userIds[0], userIds[1], userIds[2], userIds[3], userIds[4]]
    );
    console.log('  Created sample raves');

    console.log('\nSeed completed successfully.');
  } finally {
    client.release();
    await pool.end();
  }
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
