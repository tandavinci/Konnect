import bcrypt from 'bcryptjs';
import { pool } from '../config/database';
import { config } from '../config';

/**
 * Realistic, idempotent dev seed. Safe to run repeatedly: users are upserted by email,
 * and seeded crew calls / teams / notifications are replaced on every run.
 * All seeded accounts share the password DEMO_PASSWORD below (development only).
 */

const DEMO_PASSWORD = 'demo123456';

interface SeedUser {
  email: string;
  name: string;
  tier: number;
  craft: string;
  secondaryCraft?: string;
  bio: string;
  city: string;
  state: string;
  lng: number;
  lat: number;
  skills: string[];
  gear: { name: string; brand: string; category: string; owns: boolean }[];
  dayRate: string;
  // Available window as day offsets from CURRENT_DATE
  availFrom: number;
  availTo: number;
}

const MUMBAI = { city: 'Mumbai', state: 'Maharashtra' };
const BENGALURU = { city: 'Bengaluru', state: 'Karnataka' };
const CHENNAI = { city: 'Chennai', state: 'Tamil Nadu' };

const users: SeedUser[] = [
  {
    email: 'director@demo.com', name: 'Arun Sharma', tier: 0, craft: 'Director', secondaryCraft: 'Screenwriter',
    bio: 'Independent filmmaker with 10 years in narrative features and branded films.',
    ...MUMBAI, lng: 72.8777, lat: 19.076, skills: ['Directing', 'Script Breakdown', 'Storyboarding'],
    gear: [], dayRate: '15000 INR', availFrom: 0, availTo: 60,
  },
  {
    email: 'dop@demo.com', name: 'Priya Nair', tier: 1, craft: 'Cinematographer', secondaryCraft: 'Camera Operator',
    bio: 'Cinematographer who shoots mostly natural light. Features, ads, and music videos.',
    ...MUMBAI, lng: 72.8656, lat: 19.1197, skills: ['Steadicam', 'Anamorphic', 'Natural Light', 'Handheld'],
    gear: [
      { name: 'Arri Alexa Mini', brand: 'Arri', category: 'camera', owns: true },
      { name: 'Zeiss Supreme Prime Set', brand: 'Zeiss', category: 'lens', owns: false },
    ],
    dayRate: '25000 INR', availFrom: 1, availTo: 30,
  },
  {
    email: 'studio@demo.com', name: 'Lantern Reel Films', tier: 2, craft: 'Producer',
    bio: 'Full-service production house in Mumbai. Features, series, and commercials.',
    ...MUMBAI, lng: 72.83, lat: 18.95, skills: ['Line Production', 'Scheduling', 'Budgeting'],
    gear: [], dayRate: '20000 INR', availFrom: 0, availTo: 90,
  },
  {
    email: 'editor@demo.com', name: 'Rahul Verma', tier: 0, craft: 'Editor', secondaryCraft: 'Colorist',
    bio: 'Editor with a documentary background. Fast turnaround on promos and shorts.',
    ...MUMBAI, lng: 72.8402, lat: 19.0544, skills: ['DaVinci Resolve', 'Premiere Pro', 'Dialogue Editing', 'Color Grading'],
    gear: [{ name: 'Mac Studio M2 Ultra', brand: 'Apple', category: 'other', owns: true }],
    dayRate: '8000 INR', availFrom: 2, availTo: 45,
  },
  {
    email: 'actor@demo.com', name: 'Meera Kapoor', tier: 0, craft: 'Actor',
    bio: 'Theatre-trained actor moving into indie cinema. Hindi, English, Marathi.',
    ...MUMBAI, lng: 72.8296, lat: 19.0596, skills: ['Improvisation', 'Voice Acting', 'Stage Combat'],
    gear: [], dayRate: '10000 INR', availFrom: 3, availTo: 40,
  },
  {
    email: 'gaffer@demo.com', name: 'Imran Sheikh', tier: 0, craft: 'Gaffer', secondaryCraft: 'Grip',
    bio: 'Gaffer with a lighting truck. Comfortable on tight location schedules.',
    ...MUMBAI, lng: 72.8479, lat: 19.1136, skills: ['Lighting Design', 'LED Rigging', 'Generator Ops'],
    gear: [
      { name: 'Arri SkyPanel S60', brand: 'Arri', category: 'lighting', owns: true },
      { name: 'Aputure 600d Pro', brand: 'Aputure', category: 'lighting', owns: true },
    ],
    dayRate: '12000 INR', availFrom: 0, availTo: 25,
  },
  {
    email: 'sound@demo.com', name: 'Kavya Reddy', tier: 0, craft: 'Sound Mixer', secondaryCraft: 'Boom Operator',
    bio: 'Location sound mixer. Sync sound features and documentaries.',
    ...BENGALURU, lng: 77.5946, lat: 12.9716, skills: ['Location Sound', 'Dante Networking', 'Boom Operation'],
    gear: [
      { name: 'Sound Devices 833', brand: 'Sound Devices', category: 'audio', owns: true },
      { name: 'Sennheiser MKH 416', brand: 'Sennheiser', category: 'audio', owns: true },
    ],
    dayRate: '9000 INR', availFrom: 1, availTo: 50,
  },
  {
    email: 'colorist@demo.com', name: 'Dev Malhotra', tier: 1, craft: 'Colorist', secondaryCraft: 'VFX Artist',
    bio: 'Colorist and finishing artist. HDR deliverables for streaming.',
    ...BENGALURU, lng: 77.6412, lat: 12.9784, skills: ['DaVinci Resolve', 'HDR Grading', 'ACES', 'Color Grading'],
    gear: [{ name: 'Blackmagic Advanced Panel', brand: 'Blackmagic', category: 'other', owns: true }],
    dayRate: '14000 INR', availFrom: 5, availTo: 60,
  },
  {
    email: 'grip@demo.com', name: 'Suresh Kumar', tier: 0, craft: 'Grip',
    bio: 'Key grip. Dolly, jib, and car rigging.',
    ...BENGALURU, lng: 77.5701, lat: 13.0072, skills: ['Dolly Work', 'Jib Operation', 'Car Rigging'],
    gear: [{ name: 'Dana Dolly', brand: 'Dana', category: 'grip', owns: true }],
    dayRate: '7000 INR', availFrom: 0, availTo: 35,
  },
  {
    email: 'costume@demo.com', name: 'Ananya Iyer', tier: 0, craft: 'Costume Designer',
    bio: 'Costume designer for period and contemporary projects.',
    ...CHENNAI, lng: 80.2707, lat: 13.0827, skills: ['Period Costume', 'Wardrobe Continuity'],
    gear: [], dayRate: '9000 INR', availFrom: 4, availTo: 70,
  },
  {
    email: 'composer@demo.com', name: 'Vikram Raghavan', tier: 0, craft: 'Composer',
    bio: 'Composer and music producer. Scores for shorts and features.',
    ...CHENNAI, lng: 80.2209, lat: 13.0418, skills: ['Orchestral Scoring', 'Ableton Live', 'Sound Design'],
    gear: [{ name: 'Native Instruments Komplete Kontrol S88', brand: 'Native Instruments', category: 'audio', owns: true }],
    dayRate: '11000 INR', availFrom: 0, availTo: 80,
  },
  {
    email: 'makeup@demo.com', name: 'Farah Khan', tier: 0, craft: 'Makeup Artist', secondaryCraft: 'Hair Stylist',
    bio: 'Makeup and prosthetics for film and ads.',
    ...MUMBAI, lng: 72.8258, lat: 19.0728, skills: ['SFX Makeup', 'Bridal Makeup', 'Continuity'],
    gear: [], dayRate: '8000 INR', availFrom: 2, availTo: 28,
  },
  {
    email: 'ad@demo.com', name: 'Rohan Desai', tier: 0, craft: 'Assistant Director',
    bio: 'Assistant director. Call sheets, scheduling, and set discipline.',
    ...MUMBAI, lng: 72.8777, lat: 19.0176, skills: ['Call Sheets', 'Scheduling', 'Set Management'],
    gear: [], dayRate: '10000 INR', availFrom: 6, availTo: 55,
  },
  {
    email: 'newcomer@demo.com', name: 'Tara Menon', tier: 0, craft: 'Camera Operator',
    bio: 'Recent film school graduate looking for first credits.',
    ...CHENNAI, lng: 80.2785, lat: 13.0569, skills: ['Handheld', 'Gimbal Operation'],
    gear: [{ name: 'DJI RS 3 Pro', brand: 'DJI', category: 'camera', owns: true }],
    dayRate: '4000 INR', availFrom: 0, availTo: 20,
  },
];

// Receivers with 5+ raves (can post jobs on the free tier). Others get fewer.
const ESTABLISHED = new Set([
  'director@demo.com', 'dop@demo.com', 'editor@demo.com', 'gaffer@demo.com', 'sound@demo.com', 'colorist@demo.com',
]);

async function seed() {
  if (config.nodeEnv === 'production') {
    console.error('Refusing to seed: NODE_ENV=production.');
    process.exit(1);
  }

  const client = await pool.connect();
  try {
    console.log('Seeding database...\n');
    await client.query('BEGIN');

    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 10);

    const craftRows = await client.query('SELECT id, craft_name FROM crafts_taxonomy');
    const craftId = new Map<string, number>(craftRows.rows.map((r) => [r.craft_name, r.id]));
    const craft = (name: string): number => {
      const id = craftId.get(name);
      if (!id) throw new Error(`Craft not found in taxonomy: ${name}`);
      return id;
    };

    // Users, profiles, locations, skills, gear, availability
    const ids = new Map<string, string>();
    for (const u of users) {
      const res = await client.query(
        `INSERT INTO users (email, password_hash, full_name, account_tier)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (email) DO UPDATE SET full_name = EXCLUDED.full_name, account_tier = EXCLUDED.account_tier
         RETURNING id`,
        [u.email, passwordHash, u.name, u.tier]
      );
      const userId: string = res.rows[0].id;
      ids.set(u.email, userId);

      await client.query(
        `INSERT INTO user_profiles (user_id, primary_craft_id, secondary_craft_id, bio)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (user_id) DO UPDATE SET
           primary_craft_id = EXCLUDED.primary_craft_id,
           secondary_craft_id = EXCLUDED.secondary_craft_id,
           bio = EXCLUDED.bio`,
        [userId, craft(u.craft), u.secondaryCraft ? craft(u.secondaryCraft) : null, u.bio]
      );

      await client.query(
        `INSERT INTO user_locations (user_id, home_city, home_state, live_coordinates)
         VALUES ($1, $2, $3, ST_SetSRID(ST_MakePoint($4, $5), 4326)::geography)
         ON CONFLICT (user_id) DO UPDATE SET
           home_city = EXCLUDED.home_city,
           home_state = EXCLUDED.home_state,
           live_coordinates = EXCLUDED.live_coordinates,
           last_updated_at = CURRENT_TIMESTAMP`,
        [userId, u.city, u.state, u.lng, u.lat]
      );

      for (const skill of u.skills) {
        await client.query(
          `INSERT INTO user_skills (user_id, skill_name) VALUES ($1, $2)
           ON CONFLICT (user_id, skill_name) DO NOTHING`,
          [userId, skill]
        );
      }

      for (const g of u.gear) {
        await client.query(
          `INSERT INTO user_equipment (user_id, equipment_name, brand, category, owns)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (user_id, equipment_name) DO UPDATE SET
             brand = EXCLUDED.brand, category = EXCLUDED.category, owns = EXCLUDED.owns`,
          [userId, g.name, g.brand, g.category, g.owns]
        );
      }

      // Availability is relative to today so matching always has live data. Replace on each run.
      await client.query('DELETE FROM user_availability WHERE user_id = $1', [userId]);
      await client.query(
        `INSERT INTO user_availability (user_id, status, available_from, available_to, day_rate, notes)
         VALUES ($1, 'available', CURRENT_DATE + $2::int, CURRENT_DATE + $3::int, $4, 'Seeded availability')`,
        [userId, u.availFrom, u.availTo, u.dayRate]
      );
    }
    console.log(`  Upserted ${users.length} users with profiles, locations, skills, gear, availability`);

    const uid = (email: string): string => {
      const id = ids.get(email);
      if (!id) throw new Error(`Unknown seed user: ${email}`);
      return id;
    };

    // Raves. The database trigger keeps users.total_raves in step.
    let raveCount = 0;
    for (let r = 0; r < users.length; r++) {
      const receiver = users[r];
      const wanted = ESTABLISHED.has(receiver.email) ? 6 : (r % 3);
      let given = 0;
      for (let step = 1; given < wanted && step < users.length; step++) {
        const giver = users[(r + step) % users.length];
        const res = await client.query(
          `INSERT INTO raves_log (giver_id, receiver_id, context)
           VALUES ($1, $2, 'Worked together')
           ON CONFLICT (giver_id, receiver_id) DO NOTHING`,
          [uid(giver.email), uid(receiver.email)]
        );
        raveCount += res.rowCount ?? 0;
        given++;
      }
    }
    console.log(`  Created ${raveCount} new raves`);

    // Intent and interests: own craft, secondary craft and two genre/topic picks per user. Idempotent.
    const intents: Record<string, 'crew' | 'recruiter' | 'both'> = {
      'director@demo.com': 'recruiter', 'studio@demo.com': 'recruiter', 'ad@demo.com': 'both',
      'newcomer@demo.com': 'crew', 'actor@demo.com': 'crew',
    };
    const extraInterests: Record<string, string[]> = {
      'director@demo.com': ['genre-drama', 'genre-short-film'],
      'dop@demo.com': ['topic-lighting', 'genre-ad-film'],
      'studio@demo.com': ['topic-budgeting', 'genre-web-series'],
      'editor@demo.com': ['genre-documentary', 'topic-showreels'],
      'actor@demo.com': ['genre-indie', 'topic-casting'],
      'gaffer@demo.com': ['topic-lighting', 'topic-gear'],
      'sound@demo.com': ['topic-sound-design', 'genre-documentary'],
      'colorist@demo.com': ['topic-colour-and-grade', 'genre-web-series'],
      'grip@demo.com': ['topic-gear', 'genre-ad-film'],
      'costume@demo.com': ['genre-drama', 'topic-regional-cinema'],
      'composer@demo.com': ['topic-sound-design', 'genre-music-video'],
      'makeup@demo.com': ['genre-fashion', 'topic-behind-the-scenes'],
      'ad@demo.com': ['topic-budgeting', 'genre-drama'],
      'newcomer@demo.com': ['topic-student-films', 'topic-showreels'],
    };
    for (const u of users) {
      const userId = uid(u.email);
      await client.query(
        `INSERT INTO user_settings (user_id, intent, interests_completed_at) VALUES ($1, $2, NOW())
         ON CONFLICT (user_id) DO UPDATE SET intent = EXCLUDED.intent,
           interests_completed_at = COALESCE(user_settings.interests_completed_at, NOW())`,
        [userId, intents[u.email] ?? 'both']
      );
      const crafts = [craft(u.craft), ...(u.secondaryCraft ? [craft(u.secondaryCraft)] : [])];
      await client.query(
        `INSERT INTO user_interests (user_id, interest_id, weight, source)
         SELECT $1, i.id, 1.0, 'onboarding' FROM interests i
         WHERE i.craft_id = ANY($2::int[]) OR i.slug = ANY($3::text[])
         ON CONFLICT (user_id, interest_id) DO NOTHING`,
        [userId, crafts, extraInterests[u.email] ?? []]
      );
    }
    console.log(`  Set intent and interests for ${users.length} users`);
    // Replace seeded crew calls, teams, and notifications
    const seedUserIds = users.map((u) => uid(u.email));
    await client.query('DELETE FROM project_teams WHERE owner_id = ANY($1::uuid[])', [seedUserIds]);
    await client.query('DELETE FROM crew_calls WHERE poster_id = ANY($1::uuid[])', [seedUserIds]);
    await client.query(`DELETE FROM notifications WHERE user_id = ANY($1::uuid[]) AND data->>'seed' = 'true'`, [seedUserIds]);

    interface SeedCall {
      key: string;
      poster: string;
      title: string;
      description: string;
      craft: string;
      skills: string[];
      gear: string[];
      startOffset: number;
      endOffset: number;
      city: string;
      state: string;
      lng: number;
      lat: number;
      radius: number;
      dayRate: string;
      urgency: string;
      status: string;
    }

    const calls: SeedCall[] = [
      {
        key: 'dop', poster: 'director@demo.com', title: 'DOP for 3-day ad shoot, Andheri',
        description: 'Product film for a beverage brand. Studio day plus two location days. Own camera preferred.',
        craft: 'Cinematographer', skills: ['Steadicam', 'Natural Light'], gear: ['Arri'],
        startOffset: 3, endOffset: 5, ...MUMBAI, lng: 72.8656, lat: 19.1197, radius: 30,
        dayRate: '25000 INR', urgency: 'urgent', status: 'OPEN',
      },
      {
        key: 'gaffer', poster: 'studio@demo.com', title: 'Gaffer for feature unit, Film City',
        description: 'Two weeks on a studio floor. Crew of six electrics. LED fixtures and own generator ops a plus.',
        craft: 'Gaffer', skills: ['Lighting Design', 'LED Rigging'], gear: [],
        startOffset: 7, endOffset: 20, ...MUMBAI, lng: 72.8777, lat: 19.1622, radius: 40,
        dayRate: '12000 INR', urgency: 'planned', status: 'OPEN',
      },
      {
        key: 'sound', poster: 'colorist@demo.com', title: 'Sound mixer for 2-day documentary shoot',
        description: 'Interview-heavy shoot in Indiranagar and Whitefield. Boom and lav setups.',
        craft: 'Sound Mixer', skills: ['Location Sound'], gear: ['Sound Devices'],
        startOffset: 2, endOffset: 3, ...BENGALURU, lng: 77.6408, lat: 12.9719, radius: 25,
        dayRate: '9000 INR', urgency: 'urgent', status: 'OPEN',
      },
      {
        key: 'color', poster: 'studio@demo.com', title: 'Colorist for web series finale',
        description: 'Finishing three episodes in Resolve. Remote sessions OK, grading suite in Bengaluru.',
        craft: 'Colorist', skills: ['DaVinci Resolve', 'Color Grading'], gear: [],
        startOffset: 5, endOffset: 9, ...BENGALURU, lng: 77.5946, lat: 12.9716, radius: 50,
        dayRate: '14000 INR', urgency: 'normal', status: 'FILLED',
      },
    ];

    const callIds = new Map<string, string>();
    for (const c of calls) {
      const res = await client.query(
        `INSERT INTO crew_calls
           (poster_id, title, description, target_craft_id, required_skills, required_equipment,
            start_date, end_date, location_city, location_state, location_coordinates,
            radius_km, day_rate, urgency, status, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6,
                 CURRENT_DATE + $7::int, CURRENT_DATE + $8::int, $9, $10,
                 ST_SetSRID(ST_MakePoint($11, $12), 4326)::geography,
                 $13, $14, $15, $16, (CURRENT_DATE + $8::int + 1)::timestamptz)
         RETURNING id`,
        [
          uid(c.poster), c.title, c.description, craft(c.craft), c.skills, c.gear,
          c.startOffset, c.endOffset, c.city, c.state, c.lng, c.lat,
          c.radius, c.dayRate, c.urgency, c.status,
        ]
      );
      callIds.set(c.key, res.rows[0].id);
    }
    console.log(`  Created ${calls.length} crew calls`);

    const applications: { call: string; applicant: string; status: string; rate: string; note: string }[] = [
      { call: 'dop', applicant: 'dop@demo.com', status: 'pending', rate: '25000 INR', note: 'Free those dates. Alexa Mini and a Steadicam rig on hand.' },
      { call: 'dop', applicant: 'newcomer@demo.com', status: 'pending', rate: '5000 INR', note: 'Happy to operate B-cam.' },
      { call: 'gaffer', applicant: 'gaffer@demo.com', status: 'accepted', rate: '12000 INR', note: 'Own SkyPanels and a 20kVA gen.' },
      { call: 'sound', applicant: 'sound@demo.com', status: 'pending', rate: '9000 INR', note: 'Available both days with 833 kit.' },
      { call: 'color', applicant: 'colorist@demo.com', status: 'accepted', rate: '14000 INR', note: 'Can start Monday.' },
      { call: 'color', applicant: 'editor@demo.com', status: 'accepted', rate: '8000 INR', note: 'Can grade and conform in Resolve.' },
      { call: 'color', applicant: 'newcomer@demo.com', status: 'rejected', rate: '4000 INR', note: 'Keen to assist.' },
    ];

    const appIds = new Map<string, string>();
    for (const a of applications) {
      const res = await client.query(
        `INSERT INTO crew_call_applications (crew_call_id, applicant_id, day_rate, note, status, responded_at)
         VALUES ($1, $2, $3, $4, $5::varchar, CASE WHEN $5::varchar = 'pending' THEN NULL ELSE CURRENT_TIMESTAMP END)
         RETURNING id`,
        [callIds.get(a.call), uid(a.applicant), a.rate, a.note, a.status]
      );
      appIds.set(`${a.call}:${a.applicant}`, res.rows[0].id);
    }
    console.log(`  Created ${applications.length} applications`);

    // Team formed from the filled colour call
    const teamRes = await client.query(
      `INSERT INTO project_teams (name, description, owner_id, crew_call_id, status, project_start, project_end, location)
       VALUES ($1, $2, $3, $4, 'active', CURRENT_DATE + 5, CURRENT_DATE + 9, 'Bengaluru')
       RETURNING id`,
      ['Web series finale: finishing crew', 'Colour and conform for episodes 6 to 8.', uid('studio@demo.com'), callIds.get('color')]
    );
    const teamId: string = teamRes.rows[0].id;
    const members: [string, string][] = [
      ['studio@demo.com', 'Producer'],
      ['colorist@demo.com', 'Colorist'],
      ['editor@demo.com', 'Editor'],
    ];
    for (const [email, role] of members) {
      await client.query(
        `INSERT INTO team_members (team_id, user_id, role) VALUES ($1, $2, $3)
         ON CONFLICT (team_id, user_id) DO UPDATE SET status = 'active'`,
        [teamId, uid(email), role]
      );
    }
    const msgs: [string, string, string][] = [
      ['studio@demo.com', 'Welcome. Grading suite is booked from Monday 10am.', 'announcement'],
      ['colorist@demo.com', 'I will send the LUT package tonight.', 'text'],
      ['editor@demo.com', 'Conform XMLs for episodes 6 and 7 are ready.', 'text'],
    ];
    for (const [email, text, type] of msgs) {
      await client.query(
        `INSERT INTO team_messages (team_id, sender_id, message_text, message_type) VALUES ($1, $2, $3, $4)`,
        [teamId, uid(email), text, type]
      );
    }
    console.log('  Created 1 team with 3 members and 3 messages');

    // Notifications use the distinct crew call / team types (guardrail 3)
    const notes: { to: string; type: string; title: string; body: string; data: object }[] = [
      {
        to: 'dop@demo.com', type: 'CREW_CALL_INVITE', title: 'Crew call near you',
        body: 'DOP for 3-day ad shoot, Andheri. 25000 INR/day.', data: { crew_call_id: callIds.get('dop') },
      },
      {
        to: 'director@demo.com', type: 'CREW_CALL_APPLICATION', title: 'New application',
        body: 'Priya Nair applied to DOP for 3-day ad shoot.', data: { crew_call_id: callIds.get('dop'), application_id: appIds.get('dop:dop@demo.com') },
      },
      {
        to: 'colorist@demo.com', type: 'CREW_CALL_ACCEPTED', title: 'You are in',
        body: 'Colorist for web series finale: application accepted.', data: { crew_call_id: callIds.get('color'), application_id: appIds.get('color:colorist@demo.com') },
      },
      {
        to: 'newcomer@demo.com', type: 'CREW_CALL_REJECTED', title: 'Application not selected',
        body: 'Colorist for web series finale went to another applicant.', data: { crew_call_id: callIds.get('color'), application_id: appIds.get('color:newcomer@demo.com') },
      },
      {
        to: 'editor@demo.com', type: 'TEAM_FORMED', title: 'Team formed',
        body: 'Web series finale: finishing crew is ready.', data: { team_id: teamId },
      },
    ];
    for (const n of notes) {
      await client.query(
        `INSERT INTO notifications (user_id, type, title, body, data) VALUES ($1, $2, $3, $4, $5::jsonb)`,
        [uid(n.to), n.type, n.title, n.body, JSON.stringify({ ...n.data, seed: 'true' })]
      );
    }
    console.log(`  Created ${notes.length} notifications`);

    // House ads: sample advertisers with invented names. No billing, no network. Idempotent by name + headline.
    const adSeeds = [
      { advertiser: 'Sample Lens Rentals', headline: 'Cine primes, weekly rates', body: 'Full-frame primes and a camera package for short shoots. Sample ad.', cta: 'See the kit list', url: 'https://example.com/sample-lens-rentals', interests: ['topic-gear', 'topic-lighting'], city: null },
      { advertiser: 'Sample Colour Lab', headline: 'Book a grade slot before the festival deadline', body: 'Two-day turnaround on shorts under 20 minutes. Sample ad.', cta: 'Check availability', url: 'https://example.com/sample-colour-lab', interests: ['topic-colour-and-grade', 'topic-festivals'], city: null },
      { advertiser: 'Sample Frame Festival', headline: 'Submissions close in three weeks', body: 'Short films, music videos and web series welcome. Sample ad.', cta: 'Read the rules', url: 'https://example.com/sample-frame-festival', interests: ['genre-short-film', 'topic-festivals'], city: null },
      { advertiser: 'Sample Sound Stage', headline: 'Quiet stage in Andheri, by the day', body: 'Treated room with a control booth and parking. Sample ad.', cta: 'See photos and rates', url: 'https://example.com/sample-sound-stage', interests: ['topic-sound-design'], city: 'Mumbai' },
      { advertiser: 'Sample Film Insurance', headline: 'Equipment cover for short shoots', body: 'Day-by-day cover for cameras, lights and sound kit. Sample ad.', cta: 'Get a sample quote', url: 'https://example.com/sample-film-insurance', interests: [] as string[], city: null },
      { advertiser: 'Sample Gaffer Supply', headline: 'Grip and lighting kit, delivered to set', body: 'Stands, flags, diffusion and cables. Sample ad.', cta: 'Browse the catalogue', url: 'https://example.com/sample-gaffer-supply', interests: ['topic-lighting', 'topic-gear'], city: null },
    ];
    for (const ad of adSeeds) {
      await client.query(
        `INSERT INTO ad_campaigns (advertiser_name, headline, body, cta_label, cta_url, interest_ids, city)
         SELECT $1::varchar, $2::varchar, $3::varchar, $4::varchar, $5::varchar, COALESCE((SELECT array_agg(id) FROM interests WHERE slug = ANY($6::text[])), '{}'), $7::varchar
         WHERE NOT EXISTS (SELECT 1 FROM ad_campaigns WHERE advertiser_name = $1::varchar AND headline = $2::varchar)`,
        [ad.advertiser, ad.headline, ad.body, ad.cta, ad.url, ad.interests, ad.city]
      );
    }
    console.log(`  Ensured ${adSeeds.length} sample house ads`);
    await client.query('COMMIT');
    console.log(`\nSeed completed successfully. Log in with any seeded email and password "${DEMO_PASSWORD}".`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

seed().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
