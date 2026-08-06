const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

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

  async findNearby(latitude: number, longitude: number, radiusKm = 25, craftId?: number) {
    const params: Record<string, string> = {
      latitude: String(latitude),
      longitude: String(longitude),
      radius_km: String(radiusKm),
    };
    if (craftId) params.craft_id = String(craftId);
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
    return this.request('/crafts');
  }

  async getCraftById(id: number) {
    return this.request(`/crafts/${id}`);
  }

  // Profiles
  async getProfile(userId: string) {
    return this.request(`/profiles/${userId}`);
  }

  async updateProfile(data: any) {
    return this.request('/profiles', { method: 'PUT', body: data });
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

  // Uploads
  async uploadHeadshot(file: File) {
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
