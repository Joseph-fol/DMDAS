const nodemailer = require("nodemailer");

function getGmailTransporter() {
  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_PASS;

  if (!user || !pass) {
    throw new Error("EMAIL_USER and EMAIL_PASS must be configured to send email.");
  }

  return nodemailer.createTransport({
    service: "gmail",
    auth: {
      user,
      pass,
    },
  });
}

async function sendSchoolEmailOtpEmail(email, fullName, otp) {
  const transporter = getGmailTransporter();
  const safeName = fullName || "Student";

  return transporter.sendMail({
    from: `"DMDAS Verification" <${process.env.EMAIL_USER}>`,
    to: email,
    subject: "Your DMDAS Institutional Email Verification Code",
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
        <h2 style="color: #381E25; margin-top: 0;">Verify Your Institutional Email</h2>
        <p style="color: #334155;">Hi ${safeName},</p>
        <p style="color: #334155;">Use the 6-digit verification code below to confirm your institutional email on DMDAS:</p>
        <div style="margin: 20px 0; padding: 16px; background: #FFF0F3; border-radius: 10px; text-align: center;">
          <span style="font-size: 30px; font-weight: 800; letter-spacing: 6px; color: #E1193E;">${otp}</span>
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
  const transporter = getGmailTransporter();

  return transporter.sendMail({
    from: `"DMDAS Admin" <${process.env.EMAIL_USER}>`,
    to: email,
    subject: `Super Rep Invitation — ${department} (${institution || "LAUTECH"})`,
    html: `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
        <h2 style="color: #381E25; margin-top: 0;">You Are Invited as a DMDAS Super Rep</h2>
        <p style="color: #334155;">Hello ${fullName},</p>
        <p style="color: #334155;">You have been invited to serve as a Departmental Super Representative for <strong>${department}</strong> at <strong>${institution || "LAUTECH"}</strong>.</p>
        <p style="margin: 24px 0;">
          <a href="${inviteUrl}" style="display: inline-block; background: #E1193E; color: #ffffff; text-decoration: none; font-weight: 700; padding: 12px 20px; border-radius: 10px;">
            Complete Super Rep Onboarding
          </a>
        </p>
        <p style="color: #64748b; font-size: 13px;">Or copy this link into your browser: <br/>${inviteUrl}</p>
        <p style="color: #64748b; font-size: 13px;">This invitation link expires in 48 hours.</p>
      </div>
    `,
  });
}

module.exports = {
  getGmailTransporter,
  sendSchoolEmailOtpEmail,
  sendSuperRepInviteEmail,
};
