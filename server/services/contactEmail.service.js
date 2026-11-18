const { Resend } = require("resend");

const resend = new Resend(process.env.RESEND_API_KEY);

const escapeHtml = (value) => String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");

const sendContactEmail = async ({
    fullName,
    universityName,
    officialGmail,
    phoneNumber,
    subject,
    message,
}) => {
    if (!process.env.RESEND_API_KEY) {
        console.error("RESEND_API_KEY not configured in environment variables");
        return {
            success: false,
            error: "Resend API key not configured",
        };
    }

    const safeName = escapeHtml(fullName);
    const safeUniversity = escapeHtml(universityName);
    const safeEmail = escapeHtml(officialGmail);
    const safePhone = escapeHtml(phoneNumber);
    const safeSubject = escapeHtml(subject);
    const safeMessage = escapeHtml(message).replace(/\n/g, "<br>");
    const safeSubjectHeader = String(subject ?? "")
        .replace(/[\r\n]+/g, " ")
        .trim()
        .slice(0, 200);

    return resend.emails.send({
        from: "DMDAS <support@dmdas.com.ng>",
        reply_to: officialGmail,
        to: "olawoyinjoseph05@gmail.com",
        subject: `DMDAS feedback: ${safeSubjectHeader}`,
        html: `
            <!doctype html>
            <html lang="en">
            <head>
                <meta charset="UTF-8">
                <meta name="viewport" content="width=device-width, initial-scale=1.0">
                <title>New DMDAS Feedback</title>
            </head>
            <body style="margin:0;padding:0;background:#f7f8fa;font-family:Arial,Helvetica,sans-serif;">
                <div style="width:100%;padding:32px 12px;background:#f7f8fa;box-sizing:border-box;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:620px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 10px 30px rgba(56,30,37,0.10);">
                        <tr>
                            <td style="padding:30px 36px;background:#381E25;">
                                <div style="color:#F43F5E;font-size:13px;font-weight:700;letter-spacing:2px;text-transform:uppercase;">DMDAS</div>
                                <h1 style="margin:8px 0 0;color:#ffffff;font-size:28px;line-height:1.25;">New feedback received</h1>
                            </td>
                        </tr>

                        <tr>
                            <td style="padding:34px 36px 18px;">
                                <div style="margin:0 0 8px;color:#94a3b8;font-size:12px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;">Subject</div>
                                <div style="margin:0 0 28px;color:#381E25;font-size:20px;font-weight:700;line-height:1.4;">${safeSubject}</div>

                                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:separate;border-spacing:0 10px;">
                                    <tr>
                                        <td width="50%" style="padding:16px;border:1px solid #e8eaed;border-radius:10px;background:#fafafa;vertical-align:top;">
                                            <div style="color:#94a3b8;font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;">Name</div>
                                            <div style="margin-top:6px;color:#1f2937;font-size:15px;font-weight:700;">${safeName}</div>
                                        </td>
                                        <td width="12" style="padding:0;"></td>
                                        <td width="50%" style="padding:16px;border:1px solid #e8eaed;border-radius:10px;background:#fafafa;vertical-align:top;">
                                            <div style="color:#94a3b8;font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;">University</div>
                                            <div style="margin-top:6px;color:#1f2937;font-size:15px;font-weight:700;">${safeUniversity}</div>
                                        </td>
                                    </tr>
                                    <tr>
                                        <td width="50%" style="padding:16px;border:1px solid #e8eaed;border-radius:10px;background:#fafafa;vertical-align:top;">
                                            <div style="color:#94a3b8;font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;">Email</div>
                                            <a href="mailto:${safeEmail}" style="display:inline-block;margin-top:6px;color:#F43F5E;font-size:15px;font-weight:700;text-decoration:none;">${safeEmail}</a>
                                        </td>
                                        <td width="12" style="padding:0;"></td>
                                        <td width="50%" style="padding:16px;border:1px solid #e8eaed;border-radius:10px;background:#fafafa;vertical-align:top;">
                                            <div style="color:#94a3b8;font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;">Phone</div>
                                            <a href="tel:${safePhone}" style="display:inline-block;margin-top:6px;color:#1f2937;font-size:15px;font-weight:700;text-decoration:none;">${safePhone}</a>
                                        </td>
                                    </tr>
                                </table>
                            </td>
                        </tr>

                        <tr>
                            <td style="padding:12px 36px 36px;">
                                <div style="padding:22px;border-left:4px solid #F43F5E;border-radius:8px;background:#fff1f2;">
                                    <div style="margin-bottom:10px;color:#be123c;font-size:12px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;">Message</div>
                                    <div style="color:#3f3f46;font-size:16px;line-height:1.7;">${safeMessage}</div>
                                </div>
                            </td>
                        </tr>

                        <tr>
                            <td style="padding:20px 36px;background:#fafafa;border-top:1px solid #e8eaed;text-align:center;">
                                <div style="color:#94a3b8;font-size:12px;line-height:1.6;">Sent from the DMDAS contact form</div>
                            </td>
                        </tr>
                    </table>
                </div>
            </body>
            </html>
        `,
    });
};

module.exports = { sendContactEmail };
