/**
 * Authentication API
 */
import { apiClient } from './client';

export interface User {
  id: string;
  name: string;
  email: string;
  avatar: string | null;
}

export interface AuthResponse {
  user: User;
}

export const authApi = {
  /**
   * Get current authenticated user
   */
  async getMe(): Promise<User> {
    const response = await apiClient.get<AuthResponse>('/auth/me');
    return response.user;
  },

  /**
   * Logout current user
   */
  async logout(): Promise<void> {
    await apiClient.post('/auth/logout');
  },

  /**
   * Get Google OAuth URL
   */
  getGoogleLoginUrl(): string {
    return `${import.meta.env.VITE_API_URL || 'http://localhost:3000'}/auth/google`;
  },
};
