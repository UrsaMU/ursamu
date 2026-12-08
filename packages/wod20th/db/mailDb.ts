// db/mailDb.ts -- Thin wrapper for sending @mail from native command code.
//
// The canonical mailbox is the @ursamu/mail plugin's `mailDb` (collection
// resolved from `plugins.mail.db`, default `mail.messages`). The plugin
// exports mailDb as a plain DBO usable directly from native addCmd handlers
// — the earlier workaround writing to a raw DBO by hand pointed at a
// hardcoded namespace that silently drifted from the plugin's config
// resolution. Precedent: packages/jobs/src/mail.ts.

import { type IMail, mailDb } from "@ursamu/mail";

export interface IMailRecord extends IMail {}

export interface SendMailInput {
  from: string;
  to: string[];
  cc?: string[];
  bcc?: string[];
  subject: string;
  message: string;
  read?: boolean;
  date?: number;
}

export async function sendMail(msg: SendMailInput): Promise<void> {
  const rec: IMail = {
    id: crypto.randomUUID(),
    from: msg.from,
    to: msg.to,
    cc: msg.cc,
    bcc: msg.bcc,
    subject: msg.subject,
    message: msg.message,
    date: msg.date ?? Date.now(),
    read: msg.read ?? false,
    folder: "inbox",
  };
  await mailDb.create(rec);
}
