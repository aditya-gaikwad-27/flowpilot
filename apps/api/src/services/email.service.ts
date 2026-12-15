import { env } from '../config/env';
import { EmailOutboxModel } from '../models/EmailOutbox.model';
import { logger } from '../utils/logger';

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  metadata?: Record<string, unknown>;
}

export interface EmailProvider {
  readonly name: 'mock' | 'smtp';
  send(message: EmailMessage): Promise<void>;
}

class MockEmailProvider implements EmailProvider {
  public readonly name = 'mock' as const;

  async send(message: EmailMessage): Promise<void> {
    await EmailOutboxModel.create({
      to: message.to,
      subject: message.subject,
      text: message.text,
      html: message.html,
      provider: 'mock',
      metadata: message.metadata ?? {},
    });
    logger.info('Mock email recorded in outbox', {
      to: message.to,
      subject: message.subject,
      ...(env.NODE_ENV === 'development' ? { metadata: message.metadata } : {}),
    });
  }
}

export const emailService: EmailProvider = new MockEmailProvider();

export async function listDevOutboxEmails(limit = 20) {
  return EmailOutboxModel.find().sort({ createdAt: -1 }).limit(limit).lean();
}
