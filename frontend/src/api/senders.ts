/**
 * Sender API
 */
import { apiClient } from './client';

export interface Sender {
  id: string;
  email: string;
  smtpHost: string;
  smtpPort: number;
  createdAt: string;
}

export interface SendersResponse {
  senders: Sender[];
}

export const senderApi = {
  /**
   * List available sender accounts
   */
  async list(): Promise<Sender[]> {
    const response = await apiClient.get<SendersResponse>('/api/senders');
    return response.senders;
  },
};
