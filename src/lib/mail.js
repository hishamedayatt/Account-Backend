import nodemailer from 'nodemailer';
import { prisma } from '@/lib/db/prisma';

let cachedTransporter = null;
let cachedConfigKey = '';

function envSmtpConfig() {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) return null;

  const port = Number(process.env.SMTP_PORT) || 587;
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  const fromEmail = process.env.PORTAL_FROM_EMAIL?.trim() || process.env.ALERT_FROM_EMAIL?.trim() || '';
  return { host, port, secure, auth: { user, pass }, fromEmail };
}

export async function getDbSmtpConfig() {
  if (!process.env.DATABASE_URL) return null;
  try {
    const row = await prisma.portalSetting.findUnique({ where: { key: 'portal.mail' } });
    const val = row?.value;
    if (!val || typeof val !== 'object') return null;
    const host = String(val.host || '').trim();
    const user = String(val.user || '').trim();
    const pass = String(val.pass || '');
    if (!host || !user || !pass) return null;
    const port = Number(val.port) || 587;
    const secure = Boolean(val.secure) || port === 465;
    const fromEmail = String(val.fromEmail || '').trim();
    return { host, port, secure, auth: { user, pass }, fromEmail };
  } catch {
    return null;
  }
}

async function resolveSmtpConfig() {
  return envSmtpConfig() || (await getDbSmtpConfig());
}

function getTransporter(config) {
  const key = `${config.host}:${config.port}:${config.secure}:${config.auth.user}:${config.auth.pass}`;
  if (!cachedTransporter || cachedConfigKey !== key) {
    cachedTransporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.secure,
      auth: config.auth,
    });
    cachedConfigKey = key;
  }
  return cachedTransporter;
}

export async function verifySmtpConfig(config) {
  const transporter = getTransporter(config);
  await transporter.verify();
}

export async function isPortalMailConfigured() {
  const smtp = await resolveSmtpConfig();
  return Boolean(smtp || process.env.RESEND_API_KEY?.trim());
}

export async function sendPortalEmail({ to, cc, from: customFrom, replyTo, subject, text, html }) {
  const recipients = Array.isArray(to) ? to : [to];
  const smtp = await resolveSmtpConfig();
  const from =
    customFrom ||
    smtp?.fromEmail ||
    process.env.PORTAL_FROM_EMAIL?.trim() ||
    process.env.ALERT_FROM_EMAIL?.trim() ||
    (smtp ? `Washnah Portal <${smtp.auth.user}>` : 'Washnah Portal <alerts@washnah.com>');

  if (smtp) {
    try {
      const transporter = getTransporter(smtp);
      const info = await transporter.sendMail({
        from,
        to: recipients.join(', '),
        ...(cc?.length ? { cc: cc.join(', ') } : {}),
        ...(replyTo ? { replyTo } : {}),
        subject,
        text,
        ...(html ? { html } : {}),
      });
      return { sent: true, id: info.messageId || '' };
    } catch (error) {
      return { sent: false, configured: true, error: error?.message || 'SMTP delivery failed.' };
    }
  }

  const apiKey = process.env.RESEND_API_KEY?.trim();
  if (!apiKey) {
    return {
      sent: false,
      configured: false,
      error: 'No server mail provider configured; use the Send Email button or Copy credentials.',
    };
  }

  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: recipients,
        ...(cc?.length ? { cc } : {}),
        ...(replyTo ? { reply_to: replyTo } : {}),
        subject,
        text,
        ...(html ? { html } : {}),
      }),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      return { sent: false, configured: true, error: data.message || 'Email delivery failed.' };
    }
    return { sent: true, id: data.id || '' };
  } catch {
    return { sent: false, configured: true, error: 'Email service unavailable.' };
  }
}
