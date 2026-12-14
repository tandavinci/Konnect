// No fallback address: the backend URL must come from the environment (frontend/.env.local).
const API_BASE = process.env.NEXT_PUBLIC_API_URL || '';

// ---- Response shapes (mirror the real API, see backend/src/services) ----
export interface Paginated<T> {
  data: T[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export type Urgency = 'urgent' | 'normal' | 'planned';
export type ProjectType = 'Commercial' | 'Feature' | 'Music Video' | 'OTT' | 'Short';
export type Perk = 'travel' | 'food' | 'stay';
export interface ScreeningQuestion { id: string; text: string }
export interface ApplicationAnswer { question_id: string; question: string; answer: string }

export interface CrewCallInput {
  title: string;
  description?: string;
  target_craft_id: number;
  required_skills?: string[];
  required_equipment?: string[];
  start_date: string; // YYYY-MM-DD
  end_date: string;
  location_city?: string;
  location_state?: string;
  latitude?: number;
  longitude?: number;
  radius_km?: number;
  day_rate?: string;
  budget_notes?: string;
  urgency?: Urgency;
  project_type?: ProjectType;
  shift_hours?: 8 | 12;
  overtime_policy?: string;
  perks?: Perk[];
  production_gear?: string[];
  screening_questions?: { text: string }[];
}

export interface CrewCall {
  id: string;
  poster_id: string;
  poster_name?: string;
  poster_raves?: number;
  title: string;
  description: string | null;
  target_craft_id: number;
  target_craft: string; // always set: target_craft_id is required on create
  required_skills: string[];
  required_equipment: string[];
  start_date: string;
  end_date: string;
  location_city: string | null;
  location_state: string | null;
  radius_km: number;
  day_rate: string | null;
  budget_notes: string | null;
  status: 'OPEN' | 'FILLED' | 'CANCELLED' | 'EXPIRED';
  urgency: Urgency;
  application_count?: number | string;
  created_at: string;
  project_type: ProjectType | null;
  shift_hours: 8 | 12 | null;
  overtime_policy: string | null;
  perks: Perk[];
  production_gear: string[];
  screening_questions: ScreeningQuestion[];
  brief_file_name: string | null;
  has_brief: boolean;
}

export interface CrewCallMatch {
  id: string;
  full_name: string;
  total_raves: number;
  match_score: number;
  craft_name?: string;
  home_city?: string;
}

export interface CrewCallApplication {
  id: string;
  crew_call_id: string;
  applicant_id: string;
  day_rate: string | null;
  note: string | null;
  status: 'pending' | 'accepted' | 'rejected' | 'withdrawn';
  applied_at: string;
  responded_at: string | null;
  answers: ApplicationAnswer[];
  // poster view
  full_name?: string;
  total_raves?: number;
  headshot_url?: string | null;
  craft_name?: string | null;
  home_city?: string | null;
  // applicant view (my/applications)
  title?: string;
  start_date?: string;
  end_date?: string;
  call_status?: string;
  location_city?: string | null;
  poster_name?: string;
}

export interface Interest { id: number; slug: string; label: string; kind: 'craft' | 'genre' | 'topic' | 'format'; craft_id: number | null }
export interface UserSettings {
  intent: 'crew' | 'recruiter' | 'both';
  theme: 'system' | 'light' | 'dark';
  interests_completed_at: string | null;
  interests_skipped_at: string | null;
  tracking_consent: boolean;
  tracking_consent_at: string | null;
  updated_at: string;
}
export interface VerificationStatus {
  status: 'none' | 'pending' | 'verified' | 'rejected' | 'expired' | 'cancelled';
  verified: boolean;
  provider: string | null;
  is_stub: boolean;
  verified_at: string | null;
  reason_code: string | null;
  purpose: string;
}
export interface FollowState { following: boolean; follower_count: number; following_count: number }
export interface ProfileLink { id: string; label: string; url: string; platform: 'imdb' | 'youtube' | 'instagram' | 'vimeo' | 'website'; position: number }
export interface PostMedia { id: string; position: number; url: string; mime: string }
export interface PostTag { id: number; label: string; kind: string }
export interface Post {
  id: string;
  author_id: string;
  author_name: string;
  author_craft: string | null;
  author_verified: boolean;
  kind: 'text' | 'image' | 'link';
  body: string;
  link_url: string | null;
  media: PostMedia[];
  interests: PostTag[];
  reaction_count: number;
  comment_count: number;
  reacted: boolean;
  created_at: string;
}
export interface PostComment { id: string; post_id: string; author_id: string; author_name: string; author_verified: boolean; body: string; created_at: string }
export interface PersonCardData {
  id: string; full_name: string; headshot_url: string | null; craft_name: string | null;
  home_city: string | null; home_state: string | null; total_raves: number; verified: boolean;
}
export interface CallCardData {
  id: string; title: string; poster_id: string; poster_name: string; target_craft: string | null;
  start_date: string; end_date: string; location_city: string | null; location_state: string | null;
  day_rate: string | null; urgency: Urgency; application_count: number;
}
export interface FeedReason { code: string; text: string }
export interface AdCardData {
  id: string; advertiser_name: string; headline: string; body: string; media_url: string | null;
  cta_label: string; cta_url: string; label: 'Sponsored';
}
export interface MediaItem {
  slot: number; kind: 'still' | 'video'; url: string; thumb_url: string | null; poster_url: string | null;
  mime: string; width: number | null; height: number | null; duration_ms: number | null;
}
export type ActivityEventType =
  | 'react' | 'comment' | 'apply' | 'hide' | 'report' | 'message_start' | 'ad_click' | 'impression' | 'dwell' | 'skip';
export interface ActivityEvent {
  id: string; type: ActivityEventType; target_type: 'post' | 'profile' | 'crew_call' | 'ad' | 'job'; target_id: string; value?: number;
}
export type FeedItem =
  | { type: 'post'; id: string; reason: FeedReason; data: Post }
  | { type: 'ad'; id: string; reason: FeedReason; data: AdCardData }
  | { type: 'person'; id: string; reason: FeedReason; data: PersonCardData }
  | { type: 'call'; id: string; reason: FeedReason; data: CallCardData };
export type FeedFilter = 'for_you' | 'following' | 'rising' | 'nearby';
export interface FeedPage { items: FeedItem[]; cursor: string | null; filter: FeedFilter; caught_up: boolean }
export interface Craft { id: number; department: string; craft_name: string }
export type PackageTier = 'crew_only' | 'crew_core_kit' | 'full_turnkey';
export interface CrewPackage {
  id: string; user_id: string; title: string; tier_type: PackageTier; day_rate: number; shift_hours: 8 | 12;
  gear_included: string[]; deliverables: string | null; created_at: string;
}
export const PACKAGE_TIERS: { value: PackageTier; label: string }[] = [
  { value: 'crew_only', label: 'Crew Only' },
  { value: 'crew_core_kit', label: 'Crew + Core Kit' },
  { value: 'full_turnkey', label: 'Full Turnkey Unit' },
];
export interface Skill { id: string; skill_name: string; category: 'technical' | 'software' | 'specialty' | 'general' }
export interface Equipment {
  id: string;
  equipment_name: string;
  brand: string | null;
  category: 'camera' | 'lighting' | 'grip' | 'audio' | 'drone' | 'lens' | 'other' | null;
  owns: boolean;
}
export interface RaveRow {
  id: string; giver_id: string; context: string; verified_shoot: boolean; created_at: string;
  giver_name: string | null; giver_headshot: string | null; giver_craft: string | null;
}

export interface Availability {
  id: string;
  status: 'available' | 'busy' | 'tentative';
  available_from: string;
  available_to: string;
  day_rate: string | null;
  notes: string | null;
}

export interface ProfileUpdate {
  primary_craft_id?: number;
  secondary_craft_id?: number | null;
  bio?: string | null;
  home_city?: string;
  home_state?: string; // send with home_city
  portfolio_urls?: string[];
}

export interface Team {
  id: string;
  name: string;
  description: string | null;
  owner_id: string;
  crew_call_id: string | null;
  status: string;
  my_role?: string;
  member_count?: number | string;
  last_message?: string | null;
  last_message_at?: string | null;
}
export interface TeamMember { user_id: string; full_name: string; role: string; status: string; craft_name?: string | null; total_raves?: number }
export interface TeamMessage {
  id: string;
  team_id: string;
  sender_id: string | null;
  sender_name?: string;
  message_text: string;
  message_type: string;
  channel_id?: string | null;
  created_at: string;
  card?: { call_time?: string; place?: string; latitude?: number | null; longitude?: number | null; shoot_date?: string; text?: string } | null;
  pinned_at?: string | null;
  ack_count?: number;
  acked_by_me?: boolean;
}
export interface MakeChannel {
  id: string; team_id: string; slug: string; name: string; kind: 'general' | 'announcements' | 'department' | 'custom';
  is_readonly: boolean; allowed_departments: string[]; unread_count: number;
}
export type TaskStatus = 'todo' | 'doing' | 'blocked' | 'done';
export interface MakeTask {
  id: string; team_id: string; title: string; description: string | null; status: TaskStatus; priority: 'low' | 'normal' | 'high';
  assignee_id: string | null; assignee_name: string | null; due_date: string | null; shoot_day_id: string | null; created_by: string | null;
}
export interface ShootDay {
  id: string; team_id: string; shoot_date: string; title: string; call_time: string | null; wrap_time: string | null;
  location_name: string | null; address: string | null; notes: string | null; status: 'planned' | 'shot' | 'cancelled';
  has_call_sheet?: boolean; call_sheet_status?: 'draft' | 'published' | null;
}
export interface CallSheetEntry { id?: string; user_id: string | null; display_name: string; role: string | null; call_time: string | null; notes: string | null }
export interface CallSheetScene { scene_no: string; set?: string; pages?: string; notes?: string }
export interface CallSheet {
  id: string; shoot_day_id: string; general_call_time: string | null; hospital_name: string | null; hospital_address: string | null;
  emergency_contact: string | null; weather_note: string | null; scenes: CallSheetScene[]; notes: string | null;
  status: 'draft' | 'published'; version: number; published_at: string | null; shoot_day: ShootDay; entries: CallSheetEntry[];
}
export interface CallSheetSummary { id: string; shoot_day_id: string; status: 'draft' | 'published'; version: number; title: string; shoot_date: string }
export interface MakeFile { id: string; name: string; mime: string; bytes: number; uploaded_by: string | null; uploader_name: string | null; created_at: string }
export interface MakeCall {
  id: string; team_id: string; title: string; starts_at: string; duration_min: number; join_url: string;
  provider: 'google_meet' | 'zoom' | 'external'; notes: string | null; status: 'scheduled' | 'cancelled'; created_by: string | null;
  google_add_url: string; my_calendar_status?: string | null;
}
export interface CalendarStatus { configured: boolean; connected: boolean; google_email: string | null }
export type NotificationType =
  | 'rave_received'
  | 'comment_on_job'
  | 'message_received'
  | 'CREW_CALL_INVITE'
  | 'CREW_CALL_APPLICATION'
  | 'CREW_CALL_ACCEPTED'
  | 'CREW_CALL_REJECTED'
  | 'TEAM_FORMED'
  | 'TEAM_MEMBER_ADDED'
  | 'NEW_FOLLOWER'
  | 'POST_COMMENT_RECEIVED'
  | 'MAKE_TASK_ASSIGNED'
  | 'MAKE_SHOOT_DAY_CHANGED'
  | 'MAKE_CALL_SHEET_PUBLISHED'
  | 'MAKE_FILE_SHARED'
  | 'MAKE_CALL_SCHEDULED'
  | 'MAKE_MENTION';

export type PushPlatform = 'ios' | 'android' | 'web';

export const MISSING_API_URL = 'The app is missing NEXT_PUBLIC_API_URL. Copy frontend/.env.local.example to frontend/.env.local and restart.';

interface ApiOptions {
  method?: string;
  body?: any;
  token?: string;
  params?: Record<string, string>;
}

class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  private getToken(): string | null {
    if (typeof window === 'undefined') return null;
    return localStorage.getItem('access_token');
  }

  async request<T = any>(endpoint: string, options: ApiOptions = {}): Promise<T> {
    const { method = 'GET', body, token, params } = options;
    if (!this.baseUrl) throw new Error(MISSING_API_URL);

    let url = `${this.baseUrl}/api/v1${endpoint}`;
    if (params) {
      const searchParams = new URLSearchParams(params);
      url += `?${searchParams.toString()}`;
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    const authToken = token || this.getToken();
    if (authToken) {
      headers['Authorization'] = `Bearer ${authToken}`;
    }

    const res = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    const data = await res.json();

    if (!res.ok) {
      throw new ApiError(res.status, data.error?.message || 'Request failed', data.error?.code);
    }

    return data.data;
  }

  // Auth
  async register(email: string, password: string, fullName: string) {
    return this.request('/auth/register', {
      method: 'POST',
      body: { email, password, full_name: fullName },
    });
  }

  async login(email: string, password: string) {
    return this.request('/auth/login', {
      method: 'POST',
      body: { email, password },
    });
  }

  async refreshToken(refreshToken: string) {
    return this.request('/auth/refresh', {
      method: 'POST',
      body: { refresh_token: refreshToken },
    });
  }

  async getMe() {
    return this.request('/auth/me');
  }

  // Settings
  async getSettings() {
    return this.request('/settings');
  }
  async updateSettings(patch: { intent?: string; theme?: string; tracking_consent?: boolean }) {
    return this.request('/settings', { method: 'PUT', body: patch });
  }

  // Interests
  async getInterests() {
    return this.request<Interest[]>('/interests');
  }
  async getMyInterests() {
    return this.request<Interest[]>('/interests/me');
  }
  async setMyInterests(interestIds: number[]) {
    return this.request<{ interests: Interest[]; settings: UserSettings }>('/interests/me', { method: 'PUT', body: { interest_ids: interestIds } });
  }
  async skipInterests() {
    return this.request<UserSettings>('/interests/skip', { method: 'POST' });
  }
  // Identity verification
  async getVerificationStatus() {
    return this.request<VerificationStatus>('/verification/status');
  }
  async startVerification() {
    return this.request<VerificationStatus & { url: string }>('/verification/start', { method: 'POST', body: { consent: true } });
  }
  async completeStubVerification(outcome: 'verified' | 'rejected' = 'verified') {
    return this.request<VerificationStatus>('/verification/stub/complete', { method: 'POST', body: { outcome } });
  }
  async withdrawVerification() {
    return this.request<{ deleted: number }>('/verification', { method: 'DELETE' });
  }
  // Feed and posts
  async getFeed(filter: FeedFilter, cursor?: string | null, limit = 20, previewBoost = false) {
    const params: Record<string, string> = { filter, limit: String(limit) };
    if (cursor) params.cursor = cursor;
    // Only the demo server reads this flag; the real API ignores it.
    if (previewBoost) params.preview_boost = '1';
    return this.request<FeedPage>('/feed', { params });
  }
  private demoMode: Promise<boolean> | null = null;
  /** True when the API runs with DEMO_MODE=true (npm run demo). Read once from /health. */
  isDemoMode(): Promise<boolean> {
    if (!this.demoMode) {
      this.demoMode = this.baseUrl
        ? fetch(`${this.baseUrl}/health`).then((r) => r.json()).then((h) => h?.demo_mode === true).catch(() => false)
        : Promise.resolve(false);
    }
    return this.demoMode;
  }
  async hideFeedItem(type: 'post' | 'person' | 'call', id: string) {
    return this.request<{ hidden: boolean }>('/feed/hide', { method: 'POST', body: { type, id } });
  }
  async createPost(input: { body: string; interestIds: number[]; linkUrl?: string; images?: File[] }) {
    if (!this.baseUrl) throw new Error(MISSING_API_URL);
    const form = new FormData();
    form.append('body', input.body);
    form.append('interest_ids', input.interestIds.join(','));
    if (input.linkUrl) form.append('link_url', input.linkUrl);
    (input.images ?? []).forEach((f) => form.append('images', f));
    const token = this.getToken();
    const res = await fetch(`${this.baseUrl}/api/v1/posts`, { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form });
    const data = await res.json();
    if (!res.ok) throw new ApiError(res.status, data.error?.message || 'Could not post', data.error?.code);
    return data.data as Post;
  }
  async deletePost(id: string) {
    return this.request<{ removed: boolean }>(`/posts/${id}`, { method: 'DELETE' });
  }
  async reactToPost(id: string) {
    return this.request<{ reacted: boolean; reaction_count: number }>(`/posts/${id}/react`, { method: 'POST' });
  }
  async unreactToPost(id: string) {
    return this.request<{ reacted: boolean; reaction_count: number }>(`/posts/${id}/react`, { method: 'DELETE' });
  }
  async reportPost(id: string, reason: string) {
    return this.request<{ reported: boolean }>(`/posts/${id}/report`, { method: 'POST', body: { reason } });
  }
  async getPostComments(id: string, page = 1) {
    return this.request<Paginated<PostComment>>(`/posts/${id}/comments`, { params: { page: String(page), limit: '50' } });
  }
  async addPostComment(id: string, body: string) {
    return this.request<PostComment>(`/posts/${id}/comments`, { method: 'POST', body: { body } });
  }
  async deletePostComment(postId: string, commentId: string) {
    return this.request<{ removed: boolean }>(`/posts/${postId}/comments/${commentId}`, { method: 'DELETE' });
  }
  async reportPostComment(postId: string, commentId: string, reason: string) {
    return this.request<{ reported: boolean }>(`/posts/${postId}/comments/${commentId}/report`, { method: 'POST', body: { reason } });
  }
  // Profile media: 3 stills (slots 1-3) and one video (slot 4)
  async getMyMedia() {
    return this.request<MediaItem[]>('/profile-media');
  }
  async uploadStill(slot: number, file: File) {
    if (!this.baseUrl) throw new Error(MISSING_API_URL);
    const form = new FormData();
    form.append('file', file);
    const token = this.getToken();
    const res = await fetch(`/api/v1/profile-media/stills/${slot}`, { method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {}, body: form });
    const data = await res.json();
    if (!res.ok) throw new ApiError(res.status, data.error?.message || 'Upload failed', data.error?.code);
    return data.data as MediaItem;
  }
  async deleteMedia(slot: number) {
    return this.request<{ removed: boolean }>(`/profile-media/${slot}`, { method: 'DELETE' });
  }
  /** Video upload in three steps: ask for a signed form, send the file straight to storage with progress, then have the server check it. */
  async uploadVideo(file: File, onProgress: (fraction: number) => void): Promise<MediaItem> {
    const init = await this.request<{ key: string; upload: { url: string; fields: Record<string, string> } }>('/profile-media/video/init', {
      method: 'POST', body: { mime: file.type || 'video/mp4', bytes: file.size },
    });
    await new Promise<void>((resolve, reject) => {
      const form = new FormData();
      Object.entries(init.upload.fields).forEach(([k, v]) => form.append(k, v));
      form.append('file', file);
      const xhr = new XMLHttpRequest();
      xhr.open('POST', init.upload.url);
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
      xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new ApiError(xhr.status, 'The upload was refused. Check the file is an MP4 under 40 MB.', 'UPLOAD_REFUSED')));
      xhr.onerror = () => reject(new ApiError(0, 'The upload was interrupted. Check your connection and try again.', 'UPLOAD_FAILED'));
      xhr.send(form);
    });
    onProgress(1);
    return this.request<MediaItem>('/profile-media/video/complete', { method: 'POST', body: { key: init.key } });
  }
  // Activity
  async sendEvents(events: ActivityEvent[]) {
    return this.request<{ accepted: number; dropped: number }>('/events', { method: 'POST', body: { events } });
  }
  async resetRecommendations() {
    return this.request<{ reset: boolean }>('/settings/activity/reset', { method: 'POST' });
  }
  async deleteActivityData() {
    return this.request<{ events_deleted: number }>('/settings/activity', { method: 'DELETE' });
  }
  // Profile links
  async getMyLinks() {
    return this.request<ProfileLink[]>('/profiles/me/links');
  }
  async setMyLinks(links: { label: string; url: string }[]) {
    return this.request<ProfileLink[]>('/profiles/me/links', { method: 'PUT', body: { links } });
  }
  // Follows
  async follow(userId: string) {
    return this.request<FollowState>(`/follows/${userId}`, { method: 'POST' });
  }
  async unfollow(userId: string) {
    return this.request<FollowState>(`/follows/${userId}`, { method: 'DELETE' });
  }
  // Raves
  async giveRave(receiverId: string, context?: string) {
    return this.request(`/raves/${receiverId}`, {
      method: 'POST',
      body: { context },
    });
  }

  async revokeRave(receiverId: string) {
    return this.request(`/raves/${receiverId}`, { method: 'DELETE' });
  }

  async getUserRaves(userId: string, page = 1) {
    return this.request(`/raves/user/${userId}`, { params: { page: String(page) } });
  }

  async getRaveFeed(page = 1, craftId?: number) {
    const params: Record<string, string> = { page: String(page) };
    if (craftId) params.craft_id = String(craftId);
    return this.request('/raves/feed', { params });
  }

  async getLeaderboard(limit = 10) {
    return this.request('/raves/leaderboard', { params: { limit: String(limit) } });
  }

  // Jobs
  async createJob(data: { title: string; description: string; target_craft_id: number; location?: string; budget_range?: string }) {
    return this.request('/jobs', { method: 'POST', body: data });
  }

  async getJobs(params?: Record<string, string>) {
    return this.request('/jobs', { params });
  }

  async getJob(jobId: string) {
    return this.request(`/jobs/${jobId}`);
  }

  async updateJob(jobId: string, data: { title?: string; description?: string; status?: string }) {
    return this.request(`/jobs/${jobId}`, { method: 'PATCH', body: data });
  }

  async addComment(jobId: string, commentText: string) {
    return this.request(`/jobs/${jobId}/comments`, {
      method: 'POST',
      body: { comment_text: commentText },
    });
  }

  async getComments(jobId: string, page = 1) {
    return this.request(`/jobs/${jobId}/comments`, { params: { page: String(page) } });
  }

  // Location
  async setHomeLocation(data: { home_city: string; home_state: string; home_country?: string }) {
    return this.request('/location/home', { method: 'PUT', body: data });
  }

  async updateLiveLocation(latitude: number, longitude: number) {
    return this.request('/location/live', { method: 'PUT', body: { latitude, longitude } });
  }

  async findNearby(latitude: number, longitude: number, radiusKm = 25, craftId?: number, packages?: { tier?: PackageTier; maxDayRate?: number }) {
    const params: Record<string, string> = {
      latitude: String(latitude),
      longitude: String(longitude),
      radius_km: String(radiusKm),
    };
    if (craftId) params.craft_id = String(craftId);
    if (packages?.tier) params.package_tier = packages.tier;
    if (packages?.maxDayRate) params.max_day_rate = String(packages.maxDayRate);
    return this.request('/location/nearby', { params });
  }

  async searchByCity(city?: string, state?: string, craftId?: number) {
    const params: Record<string, string> = {};
    if (city) params.city = city;
    if (state) params.state = state;
    if (craftId) params.craft_id = String(craftId);
    return this.request('/location/search', { params });
  }

  async getFilmHubs() {
    return this.request('/location/hubs');
  }

  // Crafts
  async getCrafts() {
    return this.request<{ crafts: Craft[]; departments: Record<string, { id: number; craft_name: string }[]> }>('/crafts');
  }

  async getCraftById(id: number) {
    return this.request(`/crafts/${id}`);
  }

  // Profiles
  async getUserPackages(userId: string) {
    return this.request<CrewPackage[]>(`/packages/user/${userId}`);
  }
  async getMyPackages() {
    return this.request<CrewPackage[]>('/packages/mine');
  }
  async createPackage(data: { title: string; tier_type: PackageTier; day_rate: number; shift_hours: 8 | 12; gear_included: string[]; deliverables?: string }) {
    return this.request<CrewPackage>('/packages', { method: 'POST', body: data });
  }
  async updatePackage(id: string, data: Partial<{ title: string; day_rate: number; shift_hours: 8 | 12; gear_included: string[]; deliverables: string }>) {
    return this.request<CrewPackage>(`/packages/${id}`, { method: 'PATCH', body: data });
  }
  async deletePackage(id: string) {
    return this.request(`/packages/${id}`, { method: 'DELETE' });
  }
  async invitePackage(id: string, message?: string) {
    return this.request(`/packages/${id}/invite`, { method: 'POST', body: message ? { message } : {} });
  }

  async getProfile(userId: string) {
    return this.request(`/profiles/${userId}`);
  }

  async updateProfile(data: any) {
    return this.request('/profiles', { method: 'PUT', body: data });
  }

  // Profile editor
  async updateMyProfile(data: ProfileUpdate) {
    return this.request('/profiles/me', { method: 'PUT', body: data });
  }
  async clearLiveLocation() {
    return this.request<{ cleared: boolean }>('/location/live', { method: 'DELETE' });
  }
  async getSkills() {
    return this.request<Skill[]>('/crew-calls/profile/skills');
  }
  async addSkill(skillName: string, category?: Skill['category']) {
    return this.request<Skill>('/crew-calls/profile/skills', { method: 'POST', body: { skill_name: skillName, category } });
  }
  async removeSkill(skillId: string) {
    return this.request(`/crew-calls/profile/skills/${skillId}`, { method: 'DELETE' });
  }
  async getEquipment() {
    return this.request<Equipment[]>('/crew-calls/profile/equipment');
  }
  async addEquipment(data: { equipment_name: string; brand?: string; category?: Equipment['category']; owns?: boolean }) {
    return this.request<Equipment>('/crew-calls/profile/equipment', { method: 'POST', body: data });
  }
  async removeEquipment(equipmentId: string) {
    return this.request(`/crew-calls/profile/equipment/${equipmentId}`, { method: 'DELETE' });
  }
  async getAvailability() {
    return this.request<Availability[]>('/crew-calls/profile/availability');
  }
  async setAvailability(data: { available_from: string; available_to: string; status?: Availability['status']; day_rate?: string; notes?: string }) {
    return this.request<Availability>('/crew-calls/profile/availability', { method: 'POST', body: data });
  }
  async getAvailableToday() {
    return this.request<{ available_today: boolean }>('/crew-calls/profile/availability/today');
  }
  async setAvailableToday(available: boolean) {
    return this.request<{ available_today: boolean }>('/crew-calls/profile/availability/today', { method: 'PUT', body: { available } });
  }
  async dispatchEmergency(id: string) {
    return this.request<{ notified: number; radius_km: number }>(`/crew-calls/${id}/dispatch`, { method: 'POST', body: {} });
  }
  async removeAvailability(availabilityId: string) {
    return this.request<{ removed: boolean }>(`/crew-calls/profile/availability/${availabilityId}`, { method: 'DELETE' });
  }
  // Crew calls
  async getCrewCalls(params?: Record<string, string>) {
    return this.request<Paginated<CrewCall>>('/crew-calls', { params });
  }
  async getCrewCall(id: string) {
    return this.request<CrewCall>(`/crew-calls/${id}`);
  }
  async createCrewCall(data: CrewCallInput) {
    return this.request<CrewCall>('/crew-calls', { method: 'POST', body: data });
  }
  async updateCrewCall(id: string, data: Partial<CrewCallInput>) {
    return this.request<CrewCall>(`/crew-calls/${id}`, { method: 'PUT', body: data });
  }
  async cancelCrewCall(id: string) {
    return this.request<{ id: string; status: 'CANCELLED' }>(`/crew-calls/${id}`, { method: 'DELETE' });
  }
  async getCrewCallMatches(id: string) {
    return this.request<CrewCallMatch[]>(`/crew-calls/${id}/matches`);
  }
  async applyToCrewCall(id: string, dayRate?: string, note?: string, answers?: { question_id: string; answer: string }[]) {
    return this.request<CrewCallApplication>(`/crew-calls/${id}/apply`, { method: 'POST', body: { day_rate: dayRate, note, answers } });
  }
  /** Brief attachment: presigned POST to the private bucket, then a complete step that checks the file's bytes. */
  async uploadCrewCallBrief(id: string, file: File) {
    const init = await this.request<{ key: string; upload: { url: string; fields: Record<string, string> } }>(
      `/crew-calls/${id}/brief/init`,
      { method: 'POST', body: { name: file.name, mime: file.type, bytes: file.size } }
    );
    const form = new FormData();
    Object.entries(init.upload.fields).forEach(([k, v]) => form.append(k, v));
    form.append('file', file);
    const put = await fetch(init.upload.url, { method: 'POST', body: form });
    if (!put.ok) throw new ApiError(put.status, "The upload didn't finish. Try again.", 'UPLOAD_FAILED');
    return this.request<CrewCall>(`/crew-calls/${id}/brief/complete`, { method: 'POST', body: { key: init.key, name: file.name, mime: file.type } });
  }
  async crewCallBriefUrl(id: string) {
    return this.request<{ url: string; name: string; expires_in: number }>(`/crew-calls/${id}/brief/url`);
  }
  async getCrewCallApplications(id: string) {
    return this.request<CrewCallApplication[]>(`/crew-calls/${id}/applications`);
  }
  async respondToApplication(appId: string, accept: boolean) {
    return this.request<{ status: 'accepted' | 'rejected' }>(`/crew-calls/applications/${appId}`, { method: 'PATCH', body: { accept } });
  }
  async getMyCrewCallApplications() {
    return this.request<CrewCallApplication[]>('/crew-calls/my/applications');
  }
  // Teams
  async getTeams() {
    return this.request<Team[]>('/teams');
  }
  async getTeamDetails(teamId: string) {
    return this.request<Team & { members: TeamMember[] }>(`/teams/${teamId}`);
  }
  async getTeamMessages(teamId: string, limit = 50, before?: string) {
    const params: Record<string, string> = { limit: String(limit) };
    if (before) params.before = before;
    return this.request<TeamMessage[]>(`/teams/${teamId}/messages`, { params });
  }
  async sendTeamMessage(teamId: string, messageText: string) {
    return this.request<TeamMessage>(`/teams/${teamId}/messages`, { method: 'POST', body: { message_text: messageText } });
  }
  async createTeam(data: { name: string; description?: string; crew_call_id?: string; project_start?: string; project_end?: string; location?: string; member_ids?: { user_id: string; role: string }[] }) {
    return this.request<Team>('/teams', { method: 'POST', body: data });
  }
  async createTeamFromCrewCall(crewCallId: string, teamName?: string) {
    return this.request<Team>('/teams/from-crew-call', { method: 'POST', body: { crew_call_id: crewCallId, team_name: teamName } });
  }
  async addTeamMember(teamId: string, userId: string, role?: string) {
    return this.request(`/teams/${teamId}/members`, { method: 'POST', body: { user_id: userId, role } });
  }
  async removeTeamMember(teamId: string, userId: string) {
    return this.request(`/teams/${teamId}/members/${userId}`, { method: 'DELETE' });
  }
  // Push tokens
  async registerPushToken(token: string, platform: PushPlatform) {
    return this.request('/notifications/token', { method: 'POST', body: { token, platform } });
  }
  async unregisterPushToken(token: string) {
    return this.request<{ removed: boolean }>('/notifications/token', { method: 'DELETE', body: { token } });
  }
  // Chat
  async createChatRoom(otherUserId: string, jobId: string) {
    return this.request('/chat/rooms', {
      method: 'POST',
      body: { other_user_id: otherUserId, job_id: jobId },
    });
  }

  async getChatRooms() {
    return this.request('/chat/rooms');
  }

  async getChatMessages(roomId: string, limit = 50, before?: string) {
    const params: Record<string, string> = { limit: String(limit) };
    if (before) params.before = before;
    return this.request(`/chat/rooms/${roomId}/messages`, { params });
  }

  // Notifications
  async getNotifications(page = 1) {
    return this.request('/notifications', { params: { page: String(page) } });
  }

  async getUnreadCount() {
    return this.request('/notifications/unread-count');
  }

  async markNotificationRead(id: string) {
    return this.request(`/notifications/${id}/read`, { method: 'PATCH' });
  }

  async markAllNotificationsRead() {
    return this.request('/notifications/read-all', { method: 'POST' });
  }

  // Make
  private make(teamId: string, path: string) { return `/make/teams/${teamId}${path}`; }
  async makeChannels(teamId: string) { return this.request<MakeChannel[]>(this.make(teamId, '/channels')); }
  async makeCreateChannel(teamId: string, name: string) { return this.request<MakeChannel>(this.make(teamId, '/channels'), { method: 'POST', body: { name } }); }
  async makeAck(teamId: string, messageId: string) { return this.request<{ message_id: string; acked: boolean; ack_count: number }>(`/teams/${teamId}/messages/${messageId}/ack`, { method: 'POST' }); }
  async makeMarkRead(teamId: string, channelId: string) { return this.request(this.make(teamId, `/channels/${channelId}/read`), { method: 'POST' }); }
  async makeMessages(teamId: string, channelId: string) { return this.request<TeamMessage[]>(this.make(teamId, '/messages'), { params: { channel_id: channelId, limit: '100' } }); }
  async makeSend(teamId: string, channelId: string, text: string) {
    return this.request<TeamMessage>(this.make(teamId, '/messages'), { method: 'POST', body: { message_text: text, channel_id: channelId } });
  }
  async makeTasks(teamId: string) { return this.request<MakeTask[]>(this.make(teamId, '/tasks')); }
  async makeCreateTask(teamId: string, body: Partial<MakeTask> & { title: string }) { return this.request<MakeTask>(this.make(teamId, '/tasks'), { method: 'POST', body }); }
  async makeUpdateTask(teamId: string, id: string, body: Partial<MakeTask>) { return this.request<MakeTask>(this.make(teamId, `/tasks/${id}`), { method: 'PATCH', body }); }
  async makeDeleteTask(teamId: string, id: string) { return this.request(this.make(teamId, `/tasks/${id}`), { method: 'DELETE' }); }
  async makeShootDays(teamId: string) { return this.request<ShootDay[]>(this.make(teamId, '/shoot-days')); }
  async makeCreateShootDay(teamId: string, body: Partial<ShootDay> & { shoot_date: string; title: string }) { return this.request<ShootDay>(this.make(teamId, '/shoot-days'), { method: 'POST', body }); }
  async makeUpdateShootDay(teamId: string, id: string, body: Partial<ShootDay>) { return this.request<ShootDay>(this.make(teamId, `/shoot-days/${id}`), { method: 'PATCH', body }); }
  async makeDeleteShootDay(teamId: string, id: string) { return this.request(this.make(teamId, `/shoot-days/${id}`), { method: 'DELETE' }); }
  async makeDaySheet(teamId: string, dayId: string) { return this.request<CallSheet | null>(this.make(teamId, `/shoot-days/${dayId}/call-sheet`)); }
  async makeSaveSheet(teamId: string, dayId: string, body: Partial<Omit<CallSheet, 'shoot_day' | 'entries'>> & { entries?: CallSheetEntry[] }) {
    return this.request<CallSheet>(this.make(teamId, `/shoot-days/${dayId}/call-sheet`), { method: 'PUT', body });
  }
  async makeSheets(teamId: string) { return this.request<CallSheetSummary[]>(this.make(teamId, '/call-sheets')); }
  async makeSheet(teamId: string, id: string) { return this.request<CallSheet>(this.make(teamId, `/call-sheets/${id}`)); }
  async makePublishSheet(teamId: string, id: string) { return this.request<CallSheet>(this.make(teamId, `/call-sheets/${id}/publish`), { method: 'POST' }); }
  async makeFiles(teamId: string) { return this.request<MakeFile[]>(this.make(teamId, '/files')); }
  async makeDeleteFile(teamId: string, id: string) { return this.request(this.make(teamId, `/files/${id}`), { method: 'DELETE' }); }
  async makeFileUrl(teamId: string, id: string) { return this.request<{ url: string; name: string }>(this.make(teamId, `/files/${id}/url`)); }
  /** Private-bucket upload: ask for a presigned POST, send the bytes straight to storage, then confirm. */
  async makeUploadFile(teamId: string, file: File, channelId?: string) {
    const init = await this.request<{ file_id: string; upload: { url: string; fields: Record<string, string> } }>(
      this.make(teamId, '/files/init'),
      { method: 'POST', body: { name: file.name, mime: file.type, bytes: file.size, channel_id: channelId } }
    );
    const form = new FormData();
    Object.entries(init.upload.fields).forEach(([k, v]) => form.append(k, v));
    form.append('file', file);
    const put = await fetch(init.upload.url, { method: 'POST', body: form });
    if (!put.ok) throw new ApiError(put.status, "The upload didn't finish. Try again.", 'UPLOAD_FAILED');
    return this.request<MakeFile>(this.make(teamId, '/files/complete'), { method: 'POST', body: { file_id: init.file_id } });
  }
  async makeCalls(teamId: string) { return this.request<MakeCall[]>(this.make(teamId, '/calls')); }
  async makeCreateCall(teamId: string, body: { title: string; starts_at: string; duration_min: number; join_url: string; notes?: string }) {
    return this.request<MakeCall>(this.make(teamId, '/calls'), { method: 'POST', body });
  }
  async makeCancelCall(teamId: string, id: string) { return this.request<MakeCall>(this.make(teamId, `/calls/${id}`), { method: 'DELETE' }); }
  /** Fetch the .ics with the Bearer token and hand it to the browser as a download. */
  async makeDownloadIcs(teamId: string, id: string) {
    if (!this.baseUrl) throw new Error(MISSING_API_URL);
    const res = await fetch(`${this.baseUrl}/api/v1${this.make(teamId, `/calls/${id}/ics`)}`, { headers: { Authorization: `Bearer ${this.getToken()}` } });
    if (!res.ok) throw new ApiError(res.status, "Couldn't download the calendar file. Try again.", 'ICS_FAILED');
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = 'konnect-call.ics';
    a.click();
    URL.revokeObjectURL(url);
  }
  async calendarStatus() { return this.request<CalendarStatus>('/calendar/status'); }
  async calendarConnect() { return this.request<{ url: string }>('/calendar/google/connect', { method: 'POST', body: { return_to: 'web' } }); }
  async calendarDisconnect() { return this.request('/calendar/google', { method: 'DELETE' }); }

  // Uploads
  async uploadHeadshot(file: File) {
    if (!this.baseUrl) throw new Error(MISSING_API_URL);
    const formData = new FormData();
    formData.append('file', file);

    const token = this.getToken();
    const res = await fetch(`${this.baseUrl}/api/v1/upload/headshot`, {
      method: 'POST',
      headers: token ? { 'Authorization': `Bearer ${token}` } : {},
      body: formData,
    });

    const data = await res.json();
    if (!res.ok) throw new ApiError(res.status, data.error?.message || 'Upload failed', data.error?.code);
    return data.data;
  }

  async uploadPortfolioImages(files: File[]) {
    if (!this.baseUrl) throw new Error(MISSING_API_URL);
    const formData = new FormData();
    files.forEach((file) => formData.append('files', file));

    const token = this.getToken();
    const res = await fetch(`${this.baseUrl}/api/v1/upload/portfolio`, {
      method: 'POST',
      headers: token ? { 'Authorization': `Bearer ${token}` } : {},
      body: formData,
    });

    const data = await res.json();
    if (!res.ok) throw new ApiError(res.status, data.error?.message || 'Upload failed', data.error?.code);
    return data.data;
  }
}

export class ApiError extends Error {
  status: number;
  code: string;

  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code || 'UNKNOWN';
  }
}

export const api = new ApiClient(API_BASE);
