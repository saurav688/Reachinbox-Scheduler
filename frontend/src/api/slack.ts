/**
 * Slack API client
 */
import { apiClient } from './client';

export interface SlackStatus {
  connected: boolean;
  channel?: string;
  connectedAt?: string;
}

export const slackApi = {
  /**
   * Get current Slack connection status
   */
  async getStatus(): Promise<SlackStatus> {
    return apiClient.get<SlackStatus>('/api/slack/status');
  },

  /**
   * Initiate Slack OAuth flow
   */
  connect(): void {
    window.location.href = `${import.meta.env.VITE_API_URL}/auth/slack`;
  },

  /**
   * Disconnect Slack integration
   */
  async disconnect(): Promise<{ success: boolean; message: string }> {
    return apiClient.post('/api/slack/disconnect');
  },
};
