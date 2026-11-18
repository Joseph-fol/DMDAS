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

    return resend.emails.send({
        from: "DMDAS <support@dmdas.com.ng>",
        reply_to: officialGmail,
        to: "olawoyinjoseph05@gmail.com",
        subject: `DMDAS Feedback: ${subject}`,
        html: `
            <div style="font-family:Arial,sans-serif;color:#1f2937;max-width:680px">
                <h2 style="color:#381E25">New DMDAS feedback</h2>
                <p><strong>Name:</strong> ${safeName}</p>
                <p><strong>University:</strong> ${safeUniversity}</p>
                <p><strong>Email:</strong> ${safeEmail}</p>
                <p><strong>Phone:</strong> ${safePhone}</p>
                <p><strong>Subject:</strong> ${safeSubject}</p>
                <hr style="border:none;border-top:1px solid #e5e7eb;margin:20px 0">
                <p style="white-space:normal">${safeMessage}</p>
            </div>
        `,
    });
};

module.exports = { sendContactEmail };
