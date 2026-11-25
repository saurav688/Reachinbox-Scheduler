import nodemailer, { Transporter } from 'nodemailer';
import { prisma } from '../config/db.js';

export interface EmailContent {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export interface SendResult {
  success: boolean;
  messageId?: string;
  previewUrl?: string;
  error?: string;
}

export interface SenderConfig {
  id: string;
  email: string;
  smtpHost: string;
  smtpPort: number;
  smtpUser: string;
  smtpPass: string;
}

export class MailerService {
  private transporters: Map<string, Transporter> = new Map();

  /**
   * Get or create a Nodemailer transporter for a sender
   */
  private getTransporter(sender: SenderConfig): Transporter {
    const existing = this.transporters.get(sender.id);
    if (existing) {
      return existing;
    }

    const transporter = nodemailer.createTransport({
      host: sender.smtpHost,
      port: sender.smtpPort,
      secure: false, // Ethereal uses STARTTLS on 587
      auth: {
        user: sender.smtpUser,
        pass: sender.smtpPass, // Never log this
      },
    });

    this.transporters.set(sender.id, transporter);
    return transporter;
  }

  /**
   * Load sender configuration from database
   */
  async getSenderById(senderId: string): Promise<SenderConfig | null> {
    const sender = await prisma.sender.findUnique({
      where: { id: senderId },
      select: {
        id: true,
        email: true,
        smtpHost: true,
        smtpPort: true,
        smtpUser: true,
        smtpPass: true,
      },
    });

    return sender;
  }

  /**
   * Verify SMTP connectivity for a sender without exposing credentials
   */
  async verifySender(senderId: string): Promise<{ success: boolean; error?: string }> {
    try {
      const sender = await this.getSenderById(senderId);
      if (!sender) {
        return { success: false, error: 'Sender not found' };
      }

      const transporter = this.getTransporter(sender);
      await transporter.verify();
      
      return { success: true };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      return { success: false, error: message };
    }
  }

  /**
   * Send an email via Ethereal SMTP
   * Returns message ID and preview URL on success
   */
  async sendEmail(senderId: string, content: EmailContent): Promise<SendResult> {
    try {
      const sender = await this.getSenderById(senderId);
      if (!sender) {
        return { success: false, error: 'Sender not found' };
      }

      const transporter = this.getTransporter(sender);

      const info = await transporter.sendMail({
        from: `"${sender.email}" <${sender.email}>`,
        to: content.to,
        subject: content.subject,
        text: content.text,
        html: content.html,
      });

      // Ethereal provides a preview URL for sent emails
      const previewUrl = nodemailer.getTestMessageUrl(info);

      return {
        success: true,
        messageId: info.messageId,
        previewUrl: previewUrl || undefined,
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'SMTP send failed';
      // Never log SMTP passwords or sensitive data
      console.error('Email send error:', message);
      
      return { success: false, error: message };
    }
  }

  /**
   * Close all SMTP connections
   */
  async closeAll(): Promise<void> {
    for (const transporter of this.transporters.values()) {
      transporter.close();
    }
    this.transporters.clear();
  }
}

// Singleton instance
export const mailerService = new MailerService();
