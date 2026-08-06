import { API_BASE_URL } from '../constants/config';
import { getAccessToken, getRefreshToken, setTokens, clearTokens } from './storage';

interface ApiOptions {
  method?: string;
  body?: any;
  params?: Record<string, string>;
  noAuth?: boolean;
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

class ApiClient {
  private baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl;
  }

  async request<T = any>(endpoint: string, options: ApiOptions = {}): Promise<T> {
    const { method = 'GET', body, params, noAuth } = options;

    let url = `${this.baseUrl}/api/v1${endpoint}`;
    if (params) {
      const searchParams = new URLSearchParams(params);
      url += `?${searchParams.toString()}`;
    }

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (!noAuth) {
      const token = await getAccessToken();
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
    }

    const res = await fetch(url, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });

    // Handle token refresh on 401
    if (res.status === 401 && !noAuth) {
      const refreshed = await this.tryRefreshToken();
      if (refreshed) {
        // Retry the original request with new token
        const newToken = await getAccessToken();
        headers['Authorization'] = `Bearer ${newToken}`;
        const retryRes = await fetch(url, { method, headers, body: body ? JSON.stringify(body) : undefined });
        const retryData = await retryRes.json();
        if (!retryRes.ok) throw new ApiError(retryRes.status, retryData.error?.message || 'Request failed', retryData.error?.code);
        return retryData.data;
      }
      throw new ApiError(401, 'Session expired. Please log in again.', 'SESSION_EXPIRED');
    }

    const data = await res.json();
    if (!res.ok) {
      throw new ApiError(res.status, data.error?.message || 'Request failed', data.error?.code);
    }

    return data.data;
  }

  private async tryRefreshToken(): Promise<boolean> {
    try {
      const refreshToken = await getRefreshToken();
      if (!refreshToken) return false;

      const res = await fetch(`${this.baseUrl}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });

      if (!res.ok) {
        await clearTokens();
        return false;
      }

      const data = await res.json();
      await setTokens(data.data.access_token, data.data.refresh_token);
      return true;
    } catch {
      await clearTokens();
      return false;
    }
  }

  // --- Auth ---
  async register(email: string, password: string, fullName: string) {
    return this.request('/auth/register', { method: 'POST', body: { email, password, full_name: fullName }, noAuth: true });
  }

  async login(email: string, password: string) {
    return this.request('/auth/login', { method: 'POST', body: { email, password }, noAuth: true });
  }

  async getMe() {
    return this.request('/auth/me');
  }

  async logout() {
    return this.request('/auth/logout', { method: 'POST' });
  }

  // --- Raves ---
  async giveRave(receiverId: string, context?: string) {
    return this.request(`/raves/${receiverId}`, { method: 'POST', body: { context } });
  }

  async revokeRave(receiverId: string) {
    return this.request(`/raves/${receiverId}`, { method: 'DELETE' });
  }

  async checkRave(receiverId: string) {
    return this.request(`/raves/check/${receiverId}`);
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

  // --- Jobs ---
  async createJob(data: { title: string; description: string; target_craft_id: number; location?: string; budget_range?: string }) {
    return this.request('/jobs', { method: 'POST', body: data });
  }

  async getJobs(params?: Record<string, string>) {
    return this.request('/jobs', { params });
  }

  async getJob(jobId: string) {
    return this.request(`/jobs/${jobId}`);
  }

  async updateJob(jobId: string, data: any) {
    return this.request(`/jobs/${jobId}`, { method: 'PATCH', body: data });
  }

  async addComment(jobId: string, commentText: string) {
    return this.request(`/jobs/${jobId}/comments`, { method: 'POST', body: { comment_text: commentText } });
  }

  async getComments(jobId: string, page = 1) {
    return this.request(`/jobs/${jobId}/comments`, { params: { page: String(page) } });
  }

  // --- Location ---
  async setHomeLocation(data: { home_city: string; home_state: string; home_country?: string }) {
    return this.request('/location/home', { method: 'PUT', body: data });
  }

  async updateLiveLocation(latitude: number, longitude: number) {
    return this.request('/location/live', { method: 'PUT', body: { latitude, longitude } });
  }

  async findNearby(latitude: number, longitude: number, radiusKm = 25, craftId?: number) {
    const params: Record<string, string> = { latitude: String(latitude), longitude: String(longitude), radius_km: String(radiusKm) };
    if (craftId) params.craft_id = String(craftId);
    return this.request('/location/nearby', { params });
  }

  async searchByCity(city?: string, state?: string) {
    const params: Record<string, string> = {};
    if (city) params.city = city;
    if (state) params.state = state;
    return this.request('/location/search', { params });
  }

  async getFilmHubs() {
    return this.request('/location/hubs');
  }

  // --- Profiles & Crafts ---
  async getProfile(userId: string) {
    return this.request(`/profiles/${userId}`);
  }

  async updateProfile(data: any) {
    return this.request('/profiles', { method: 'PUT', body: data });
  }

  async getCrafts() {
    return this.request('/crafts');
  }

  // --- Crew Calls ---
  async getCrewCalls(params?: Record<string, string>) {
    return this.request('/crew-calls', { params });
  }

  async getCrewCall(id: string) {
    return this.request(`/crew-calls/${id}`);
  }

  async createCrewCall(data: any) {
    return this.request('/crew-calls', { method: 'POST', body: data });
  }

  async applyToCrewCall(id: string, dayRate?: string, note?: string) {
    return this.request(`/crew-calls/${id}/apply`, { method: 'POST', body: { day_rate: dayRate, note } });
  }

  async getCrewCallApplications(id: string) {
    return this.request(`/crew-calls/${id}/applications`);
  }

  async respondToApplication(appId: string, accept: boolean) {
    return this.request(`/crew-calls/applications/${appId}`, { method: 'PATCH', body: { accept } });
  }

  async getMyCrewCallApplications() {
    return this.request('/crew-calls/my/applications');
  }

  // --- Teams ---
  async getTeams() {
    return this.request('/teams');
  }

  async getTeamDetails(teamId: string) {
    return this.request(`/teams/${teamId}`);
  }

  async getTeamMessages(teamId: string, limit = 50, before?: string) {
    const params: Record<string, string> = { limit: String(limit) };
    if (before) params.before = before;
    return this.request(`/teams/${teamId}/messages`, { params });
  }

  async sendTeamMessage(teamId: string, messageText: string) {
    return this.request(`/teams/${teamId}/messages`, { method: 'POST', body: { message_text: messageText } });
  }

  async createTeamFromCrewCall(crewCallId: string, teamName: string) {
    return this.request('/teams/from-crew-call', { method: 'POST', body: { crew_call_id: crewCallId, team_name: teamName } });
  }

  // --- Chat ---
  async createChatRoom(otherUserId: string, jobId: string) {
    return this.request('/chat/rooms', { method: 'POST', body: { other_user_id: otherUserId, job_id: jobId } });
  }

  async getChatRooms() {
    return this.request('/chat/rooms');
  }

  async getChatMessages(roomId: string, limit = 50, before?: string) {
    const params: Record<string, string> = { limit: String(limit) };
    if (before) params.before = before;
    return this.request(`/chat/rooms/${roomId}/messages`, { params });
  }

  // --- Notifications ---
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

  // --- Upload ---
  async uploadHeadshot(uri: string) {
    const token = await getAccessToken();
    const formData = new FormData();
    const filename = uri.split('/').pop() || 'photo.jpg';
    const ext = filename.split('.').pop();
    formData.append('file', { uri, name: filename, type: `image/${ext}` } as any);

    const res = await fetch(`${this.baseUrl}/api/v1/upload/headshot`, {
      method: 'POST',
      headers: token ? { 'Authorization': `Bearer ${token}` } : {},
      body: formData,
    });
    const data = await res.json();
    if (!res.ok) throw new ApiError(res.status, data.error?.message || 'Upload failed', data.error?.code);
    return data.data;
  }
}

export const api = new ApiClient(API_BASE_URL);
