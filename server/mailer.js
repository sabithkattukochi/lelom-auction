import nodemailer from 'nodemailer';
import { escapeHtml } from './security.js';

function getSmtpConfig() {
  const user = String(process.env.SMTP_USER || '').trim();
  const pass = String(process.env.SMTP_PASS || '').replace(/\s+/g, '');
  const host = String(process.env.SMTP_HOST || 'smtp.gmail.com').trim();
  const port = Number(process.env.SMTP_PORT || 465);
  const secure = process.env.SMTP_SECURE !== undefined
    ? process.env.SMTP_SECURE === 'true'
    : port === 465;
  const from = String(process.env.SMTP_FROM || (user ? `LELOM Auction <${user}>` : '')).trim();
  const rejectUnauthorized = process.env.SMTP_ALLOW_SELF_SIGNED === 'true' ? false : true;
  return { user, pass, host, port, secure, from, rejectUnauthorized };
}

export function isEmailOtpConfigured() {
  const cfg = getSmtpConfig();
  return Boolean(cfg.user && cfg.pass);
}

export async function sendEmailOtp({ to, name, otp, purpose = 'complete your organiser sign up' }) {
  const cfg = getSmtpConfig();
  if (!cfg.user || !cfg.pass) {
    throw new Error('SMTP_USER and SMTP_PASS are not configured.');
  }

  const transporter = nodemailer.createTransport({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: {
      user: cfg.user,
      pass: cfg.pass,
    },
    tls: {
      rejectUnauthorized: cfg.rejectUnauthorized,
    },
  });

  const safeName = String(name || 'Organiser').trim();
  const safeHtmlName = escapeHtml(safeName);
  const safeHtmlOtp = escapeHtml(otp);
  const safePurpose = String(purpose || 'complete your organiser sign up').trim();
  const safeHtmlPurpose = escapeHtml(safePurpose);
  await transporter.sendMail({
    from: cfg.from,
    to,
    subject: `${otp} is your LELOM Auction verification code`,
    text: `Hi ${safeName},\n\nYour 6-digit LELOM Auction verification code to ${safePurpose} is: ${otp}\n\nThis code expires in 10 minutes. Do not share it with anyone.\n`,
    html: `
      <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; background: #0b0d12; color: #f8fafc; padding: 28px; border-radius: 16px; border: 1px solid #1e293b;">
        <div style="font-size: 20px; font-weight: 900; color: #facc15; letter-spacing: 1px; text-transform: uppercase;">LELOM AUCTION</div>
        <p style="margin-top: 16px; font-size: 14px; color: #cbd5e1;">Hi <strong>${safeHtmlName}</strong>,</p>
        <p style="font-size: 14px; color: #cbd5e1;">Use this 6-digit code to verify your email and ${safeHtmlPurpose}:</p>
        <div style="margin: 22px 0; padding: 16px; text-align: center; background: #131722; border: 1px solid #facc15; border-radius: 12px; font-size: 32px; font-weight: 900; letter-spacing: 8px; color: #facc15;">
          ${safeHtmlOtp}
        </div>
        <p style="font-size: 12px; color: #94a3b8;">This OTP expires in 10 minutes. If you didn't request this, you can safely ignore this email.</p>
      </div>
    `,
  });
}
