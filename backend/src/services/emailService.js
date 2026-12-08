import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

function escapeHtml(value = '') {
  return String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function smtpFailure(kind, error) {
  const diagnosticCode = error?.code || (error?.responseCode ? `SMTP_${error.responseCode}` : 'SMTP_UNKNOWN');
  // Keep the detailed cause in the server log, but never log SMTP credentials.
  console.error(`[VisitorsMS email] ${kind} delivery failed`, {
    code: error?.code || null,
    command: error?.command || null,
    responseCode: error?.responseCode || null,
    message: String(error?.message || 'Unknown SMTP error').slice(0, 500)
  });
  return {
    status: 'failed',
    diagnosticCode,
    message: 'Email delivery failed. Check the backend terminal for the SMTP diagnostic details.'
  };
}

function createTransport() {
  const secure = env.SMTP_ENCRYPTION === 'ssl';
  const requireTLS = env.SMTP_ENCRYPTION === 'tls';
  return nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure,
    requireTLS,
    auth: { user: env.SMTP_USERNAME, pass: env.SMTP_PASSWORD },
    connectionTimeout: 12000,
    greetingTimeout: 12000,
    socketTimeout: 20000
  });
}

export async function sendVisitorInvitationEmail({
  to, visitorName, hostName, organisationName, registrationUrl, expiresAt
}) {
  const configured = env.SMTP_HOST && env.SMTP_USERNAME && env.SMTP_PASSWORD &&
    env.EMAIL_FROM_ADDRESS;
  if (!configured) {
    return { status: 'not_configured', message: 'SMTP email delivery is not configured.' };
  }

  const safeName = escapeHtml(visitorName);
  const safeHost = escapeHtml(hostName || 'Your host');
  const safeOrganisation = escapeHtml(organisationName || 'the organisation');
  const safeUrl = escapeHtml(registrationUrl);
  const expiryText = new Date(expiresAt).toLocaleString('en-NG', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Lagos'
  });
  const html = `<!doctype html>
<html><body style="margin:0;background:#f6f7fb;font-family:Arial,sans-serif;color:#202033">
  <div style="max-width:600px;margin:32px auto;background:#fff;border-radius:12px;padding:32px">
    <h2 style="color:#7026a6;margin-top:0">VisitorsMS invitation</h2>
    <p>Hello ${safeName},</p>
    <p>${safeHost} has invited you to visit <strong>${safeOrganisation}</strong>.</p>
    <p>Use the secure button below to complete your visitor registration before travelling.</p>
    <p style="margin:28px 0"><a href="${safeUrl}" style="background:#7026a6;color:#fff;padding:13px 22px;border-radius:7px;text-decoration:none;font-weight:bold">Complete visitor registration</a></p>
    <p>If the button does not work, copy this link into your browser:</p>
    <p style="word-break:break-all">${safeUrl}</p>
    <p><strong>Link expiry:</strong> ${escapeHtml(expiryText)} (West Africa Time)</p>
    <p style="color:#666;font-size:13px">Registration does not automatically approve entry. Your host must approve your visit before you travel.</p>
    <p>Regards,<br>${safeOrganisation} · VisitorsMS</p>
  </div>
</body></html>`;

  let transporter;
  try {
    transporter = createTransport();
    const result = await transporter.sendMail({
      from: { name: env.EMAIL_FROM_NAME || 'VisitorsMS', address: env.EMAIL_FROM_ADDRESS },
      to,
      subject: `Visitor invitation to ${organisationName || 'our organisation'}`,
      html,
      text: `Hello ${visitorName}, ${hostName || 'Your host'} has invited you to ${organisationName || 'the organisation'}. Complete registration: ${registrationUrl}. Link expiry: ${expiryText}.`
    });
    return { status: 'sent', messageId: result.messageId || null };
  } catch {
    return { status: 'failed', message: 'SMTP email delivery failed. You can still copy the registration link.' };
  } finally {
    if (transporter) transporter.close();
  }
}


export async function sendNewUserActivationEmail({
  to, fullName, role, organisationName, activationUrl, expiresAt
}) {
  const configured = env.SMTP_HOST && env.SMTP_USERNAME && env.SMTP_PASSWORD &&
    env.EMAIL_FROM_ADDRESS;
  if (!configured) {
    return { status: 'not_configured', message: 'SMTP email delivery is not configured.' };
  }

  const roleLabels = {
    tenant_admin: 'Organisation Administrator',
    resident: 'Resident',
    employee: 'Employee',
    receptionist: 'Receptionist',
    security: 'Security Officer'
  };
  const safeName = escapeHtml(fullName);
  const safeRole = escapeHtml(roleLabels[role] || role || 'Organisation user');
  const safeOrganisation = escapeHtml(organisationName || 'your organisation');
  const safeUrl = escapeHtml(activationUrl);
  const expiryText = new Date(expiresAt).toLocaleString('en-NG', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Africa/Lagos'
  });

  const html = `<!doctype html>
<html><body style="margin:0;background:#f6f7fb;font-family:Arial,sans-serif;color:#202033">
  <div style="max-width:600px;margin:32px auto;background:#fff;border-radius:12px;padding:32px">
    <h2 style="color:#7026a6;margin-top:0">Welcome to VisitorsMS</h2>
    <p>Hello ${safeName},</p>
    <p>An account has been created for you in <strong>${safeOrganisation}</strong>.</p>
    <p><strong>Assigned role:</strong> ${safeRole}</p>
    <p>To get started, securely activate your account and create your own password using the button below.</p>
    <p style="margin:28px 0"><a href="${safeUrl}" style="background:#7026a6;color:#fff;padding:13px 22px;border-radius:7px;text-decoration:none;font-weight:bold">Activate my account</a></p>
    <p>If the button does not work, copy this link into your browser:</p>
    <p style="word-break:break-all">${safeUrl}</p>
    <p><strong>Link expires:</strong> ${escapeHtml(expiryText)} (West Africa Time)</p>
    <p style="color:#666;font-size:13px">For your security, this link can only be used once. Never share your password with anyone. VisitorsMS administrators cannot see the password you create.</p>
    <p>Regards,<br>${safeOrganisation} · VisitorsMS</p>
  </div>
</body></html>`;

  let transporter;
  try {
    transporter = createTransport();
    const result = await transporter.sendMail({
      from: { name: env.EMAIL_FROM_NAME || 'VisitorsMS', address: env.EMAIL_FROM_ADDRESS },
      to,
      subject: `Your ${safeOrganisation} VisitorsMS account`,
      html,
      text: `Hello ${fullName}, an account has been created for you in ${organisationName || 'your organisation'}. Assigned role: ${roleLabels[role] || role}. Activate your account and create your password: ${activationUrl}. This link expires ${expiryText} (West Africa Time) and can only be used once.`
    });
    return { status: 'sent', messageId: result.messageId || null };
  } catch {
    return { status: 'failed', message: 'The activation email could not be delivered. You can still copy the activation link.' };
  } finally {
    if (transporter) transporter.close();
  }
}


export async function sendPasswordResetEmail({ to, fullName, resetUrl }) {
  const configured = env.SMTP_HOST && env.SMTP_USERNAME && env.SMTP_PASSWORD && env.EMAIL_FROM_ADDRESS;
  if (!configured) return { status: 'not_configured', message: 'SMTP email delivery is not configured.' };
  const safeName = escapeHtml(fullName || 'there');
  const safeUrl = escapeHtml(resetUrl);
  const html = `<!doctype html><html><body style="margin:0;background:#f6f7fb;font-family:Arial,sans-serif;color:#202033">
    <div style="max-width:600px;margin:32px auto;background:#fff;border-radius:12px;padding:32px">
      <h2 style="color:#7026a6;margin-top:0">Reset your VisitorsMS password</h2>
      <p>Hello ${safeName},</p>
      <p>We received a request to reset the password for your VisitorsMS account.</p>
      <p style="margin:28px 0"><a href="${safeUrl}" style="background:#7026a6;color:#fff;padding:13px 22px;border-radius:7px;text-decoration:none;font-weight:bold">Reset password</a></p>
      <p>This link expires in 30 minutes and can only be used once. If you did not request this, you can ignore this email.</p>
      <p style="word-break:break-all">${safeUrl}</p>
      <p>Regards,<br>VisitorsMS Support</p>
    </div></body></html>`;
  let transporter;
  try {
    transporter = createTransport();
    const result = await transporter.sendMail({
      from: { name: env.EMAIL_FROM_NAME || 'VisitorsMS', address: env.EMAIL_FROM_ADDRESS },
      to,
      subject: 'Reset your VisitorsMS password',
      html,
      text: `Hello ${fullName || 'there'}, reset your VisitorsMS password using this one-time link: ${resetUrl}. It expires in 30 minutes.`
    });
    return { status: 'sent', messageId: result.messageId || null };
  } catch (error) {
    return smtpFailure('password reset', error);
  } finally {
    if (transporter) transporter.close();
  }
}
