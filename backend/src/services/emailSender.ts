import { SESClient, SendEmailCommand } from '@aws-sdk/client-ses';

export interface EmailMessage {
  to: string;
  from: string;
  subject: string;
  htmlBody: string;
  textBody: string;
}

export interface EmailSendResult {
  messageId: string;
}

export interface EmailSender {
  send(message: EmailMessage): Promise<EmailSendResult>;
}

export class SesEmailSender implements EmailSender {
  private readonly client: SESClient;

  constructor(region: string) {
    this.client = new SESClient({ region });
  }

  async send(message: EmailMessage): Promise<EmailSendResult> {
    const res = await this.client.send(
      new SendEmailCommand({
        Source: message.from,
        Destination: { ToAddresses: [message.to] },
        Message: {
          Subject: { Data: message.subject, Charset: 'UTF-8' },
          Body: {
            Html: { Data: message.htmlBody, Charset: 'UTF-8' },
            Text: { Data: message.textBody, Charset: 'UTF-8' },
          },
        },
      }),
    );
    return { messageId: res.MessageId || `ses-${Date.now()}` };
  }
}

export class MemoryEmailSender implements EmailSender {
  public readonly sent: EmailMessage[] = [];
  public failNextCount = 0;

  async send(message: EmailMessage): Promise<EmailSendResult> {
    if (this.failNextCount > 0) {
      this.failNextCount -= 1;
      throw new Error('Falha simulada no envio de e-mail');
    }
    this.sent.push(message);
    return { messageId: `local-msg-${this.sent.length}` };
  }
}
