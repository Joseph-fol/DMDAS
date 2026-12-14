const { Resend } = require("resend");

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

async function sendWithResend({ from, to, subject, html, replyTo }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    throw new Error("RESEND_API_KEY must be configured to send email.");
  }

  const resend = new Resend(apiKey);
  const response = await resend.emails.send({
    from,
    to,
    subject,
    html,
    ...(replyTo ? { replyTo } : {}),
  });

  if (response && response.error) {
    throw new Error(response.error.message || "Failed to send email via Resend.");
  }

  return response;
}

async function sendSchoolEmailOtpEmail(email, fullName, otp) {
  const safeName = escapeHtml(fullName || "Student");
  const safeOtp = escapeHtml(otp);
  const fromAddress =
    process.env.RESEND_FROM_EMAIL || "DMDAS Verification <security@dmdas.com.ng>";

  return sendWithResend({
    from: fromAddress,
    replyTo: "support@dmdas.com.ng",
    to: email,
    subject: "Your DMDAS Institutional Email Verification Code",
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
        <h2 style="color: #381E25; margin-top: 0;">Verify Your Institutional Email</h2>
        <p style="color: #334155;">Hi ${safeName},</p>
        <p style="color: #334155;">Use the 6-digit verification code below to confirm your institutional email on DMDAS:</p>
        <div style="margin: 20px 0; padding: 16px; background: #FFF0F3; border-radius: 10px; text-align: center;">
          <span style="font-size: 30px; font-weight: 800; letter-spacing: 6px; color: #E1193E;">${safeOtp}</span>
        </div>
        <p style="color: #64748b; font-size: 13px;">This code expires in 10 minutes. Once verified, complete your live webcam face capture in the portal.</p>
      </div>
    `,
  });
}

async function sendSuperRepInviteEmail({
  email,
  fullName,
  department,
  institution,
  inviteUrl,
}) {
  const safeName = escapeHtml(fullName || "Representative");
  const safeDept = escapeHtml(department);
  const safeInst = escapeHtml(institution || "LAUTECH");
  const safeUrl = escapeHtml(inviteUrl);
  const fromAddress =
    process.env.RESEND_FROM_EMAIL || "DMDAS Admin <support@dmdas.com.ng>";

  return sendWithResend({
    from: fromAddress,
    replyTo: "support@dmdas.com.ng",
    to: email,
    subject: `Super Rep Invitation — ${department} (${institution || "LAUTECH"})`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
        <h2 style="color: #381E25; margin-top: 0;">You Are Invited as a DMDAS Super Rep</h2>
        <p style="color: #334155;">Hello ${safeName},</p>
        <p style="color: #334155;">You have been invited to serve as a Departmental Super Representative for <strong>${safeDept}</strong> at <strong>${safeInst}</strong>.</p>
        <p style="margin: 24px 0;">
          <a href="${safeUrl}" style="display: inline-block; background: #E1193E; color: #ffffff; text-decoration: none; font-weight: 700; padding: 12px 20px; border-radius: 10px;">
            Complete Super Rep Onboarding
          </a>
        </p>
        <p style="color: #64748b; font-size: 13px;">Or copy this link into your browser: <br/>${safeUrl}</p>
        <p style="color: #64748b; font-size: 13px;">This invitation link expires in 48 hours.</p>
      </div>
    `,
  });
}

async function sendCourseRepInviteEmail({
  email,
  fullName,
  department,
  level,
  inviteUrl,
}) {
  const safeName = escapeHtml(fullName || "Representative");
  const safeDepartment = escapeHtml(department);
  const safeLevel = escapeHtml(level);
  const safeUrl = escapeHtml(inviteUrl);
  const fromAddress =
    process.env.RESEND_FROM_EMAIL || "DMDAS Admin <support@dmdas.com.ng>";

  return sendWithResend({
    from: fromAddress,
    replyTo: "support@dmdas.com.ng",
    to: email,
    subject: `Course Rep Invitation - ${department} (${level} Level)`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
        <h2 style="color: #381E25; margin-top: 0;">Accept Course Rep Invitation</h2>
        <p style="color: #334155;">Hello ${safeName},</p>
        <p style="color: #334155;">You have been invited to serve as a Course Representative for <strong>${safeDepartment} - ${safeLevel} Level</strong>.</p>
        <p style="margin: 24px 0;">
          <a href="${safeUrl}" style="display: inline-block; background: #E1193E; color: #ffffff; text-decoration: none; font-weight: 700; padding: 12px 20px; border-radius: 10px;">
            Accept Course Rep Invitation
          </a>
        </p>
        <p style="color: #64748b; font-size: 13px;">Or copy this link into your browser:<br/>${safeUrl}</p>
        <p style="color: #64748b; font-size: 13px;">This single-use invitation expires in 72 hours.</p>
      </div>
    `,
  });
}

module.exports = {
  sendSchoolEmailOtpEmail,
  sendSuperRepInviteEmail,
  sendCourseRepInviteEmail,
};
