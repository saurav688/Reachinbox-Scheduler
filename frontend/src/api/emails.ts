/**
 * Email API
 */
import { apiClient } from './client';

export interface Email {
  id: string;
  recipient: string;
  subject: string;
  bodyPreview?: string;
  body?: string;
  senderEmail: string;
  scheduledAt: string;
  sentAt: string | null;
  status: 'scheduled' | 'processing' | 'sent' | 'failed' | 'rate_limited';
  batchId: string | null;
  error: string | null;
  attempts?: number;
  hourlyLimit?: number;
  delayBetweenEmails?: number;
}

export interface EmailListResponse {
  emails: Email[];
  pagination: {
    total: number;
    limit: number;
    offset: number;
    hasMore: boolean;
  };
}

export interface EmailCountsResponse {
  scheduled: number;
  sent: number;
  failed: number;
  processing: number;
}

export interface ScheduleEmailRequest {
  senderId: string;
  recipients: string[];
  subject: string;
  body: string;
  scheduledStart: string; // ISO 8601
  delayBetweenEmails: number; // milliseconds
  hourlyLimit: number;
}

export interface ScheduleEmailResponse {
  success: boolean;
  batchId: string;
  scheduled: number;
  failed: number;
  message: string;
  details: Array<{
    emailId: string;
    recipient: string;
    scheduledAt: string;
    queued: boolean;
    error?: string;
  }>;
}

export const emailApi = {
  /**
   * List emails with pagination and filtering
   */
  async list(params: {
    status?: string;
    limit?: number;
    offset?: number;
  }): Promise<EmailListResponse> {
    return apiClient.get<EmailListResponse>('/api/emails', params);
  },

  /**
   * Get email counts by status
   */
  async getCounts(): Promise<EmailCountsResponse> {
    return apiClient.get<EmailCountsResponse>('/api/emails/counts');
  },

  /**
   * Get individual email details
   */
  async getById(id: string): Promise<Email> {
    return apiClient.get<Email>(`/api/emails/${id}`);
  },

  /**
   * Schedule a batch of emails
   */
  async schedule(data: ScheduleEmailRequest): Promise<ScheduleEmailResponse> {
    return apiClient.post<ScheduleEmailResponse>('/api/schedule', data);
  },

  /**
   * Search emails
   */
  async search(params: {
    q?: string;
    status?: string;
    limit?: number;
    offset?: number;
  }): Promise<EmailListResponse> {
    return apiClient.get<EmailListResponse>('/api/search', params);
  },
};
