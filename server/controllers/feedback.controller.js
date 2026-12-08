const { Resend } = require("resend");
const Feedback = require("../models/feedback.model");

const CATEGORY_LABELS = {
  suggestion: "Feature Suggestion",
  bug_report: "Report a Bug",
  payment_issue: "Payment / Settlement Issue",
  verification_help: "Verification Help",
  other: "Other",
};

const VALID_CATEGORIES = new Set(Object.keys(CATEGORY_LABELS));

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getResendClient() {
  const apiKey = String(process.env.RESEND_API_KEY || "").trim();
  if (!apiKey) return null;
  return new Resend(apiKey);
}

/**
 * POST /api/feedback
 * Saves user/visitor feedback to MongoDB and forwards notification email via Resend.
 */
const submitFeedback = async (req, res) => {
  try {
    const rawMessage = String(req.body?.message || "").trim();
    if (rawMessage.length < 5) {
      return res.status(400).json({
        success: false,
        message: "Please enter at least 5 characters for your feedback message.",
      });
    }
    if (rawMessage.length > 2000) {
      return res.status(400).json({
        success: false,
        message: "Feedback message cannot exceed 2000 characters.",
      });
    }

    const rawCategory = String(req.body?.category || "suggestion").trim();
    const category = VALID_CATEGORIES.has(rawCategory) ? rawCategory : "other";
    const categoryLabel = CATEGORY_LABELS[category];

    const authUser = req.user || null;
    const senderName =
      String(authUser?.fullName || req.body?.name || "").trim() ||
      "Anonymous User";
    const senderEmail = String(
      authUser?.email || req.body?.email || ""
    )
      .trim()
      .toLowerCase();
    const senderRole = authUser?.role || "guest";
    const pageUrl = String(req.body?.pageUrl || req.get("referer") || "").trim();

    const feedback = await Feedback.create({
      user: authUser?._id || null,
      name: senderName,
      email: senderEmail,
      role: senderRole,
      category,
      message: rawMessage,
      pageUrl,
      status: "new",
    });

    // Forward notification email via Resend without blocking 201 response on transient mail failure
    const resend = getResendClient();
    const receiverEmail =
      String(process.env.FEEDBACK_RECEIVER_EMAIL || "").trim() ||
      "olawoyinjoseph05@gmail.com";

    const fromAddress =
      String(process.env.RESEND_FROM_EMAIL || "").trim() ||
      "DMDAS <support@dmdas.com.ng>";
      
    const timestampWat = `${new Date(feedback.createdAt).toLocaleString("en-NG", {
      timeZone: "Africa/Lagos",
      dateStyle: "medium",
      timeStyle: "medium",
    })} WAT`;

    if (resend) {
      try {
        await resend.emails.send({
          from: fromAddress,
          to: receiverEmail,
          ...(senderEmail ? { reply_to: senderEmail } : {}),
          subject: `[DMDAS Feedback - ${categoryLabel}] From ${senderName} (${senderRole})`,
          text: [
            `DMDAS Feedback Submission`,
            `Category: ${categoryLabel}`,
            `Name: ${senderName}`,
            `Email: ${senderEmail || "Not provided"}`,
            `Role: ${senderRole}`,
            `Page URL: ${pageUrl || "Not specified"}`,
            `Timestamp: ${timestampWat}`,
            ``,
            `Message:`,
            rawMessage,
          ].join("\n"),
          html: `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; max-width: 620px; margin: 0 auto; background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; overflow: hidden;">
              <div style="background: linear-gradient(135deg, #10192D 0%, #E1193E 100%); padding: 24px 28px; color: #ffffff;">
                <p style="margin: 0; font-size: 11px; text-transform: uppercase; letter-spacing: 0.1em; opacity: 0.85;">DMDAS In-App Feedback</p>
                <h2 style="margin: 6px 0 0 0; font-size: 20px;">${escapeHtml(categoryLabel)}</h2>
              </div>
              <div style="padding: 24px 28px; color: #1e293b; font-size: 14px; line-height: 1.6;">
                <table style="width: 100%; border-collapse: collapse; margin-bottom: 18px;">
                  <tr><td style="padding: 6px 0; color: #64748b; width: 120px;"><strong>Name:</strong></td><td style="padding: 6px 0;">${escapeHtml(senderName)}</td></tr>
                  <tr><td style="padding: 6px 0; color: #64748b;"><strong>Email:</strong></td><td style="padding: 6px 0;">${escapeHtml(senderEmail || "Not provided")}</td></tr>
                  <tr><td style="padding: 6px 0; color: #64748b;"><strong>Role:</strong></td><td style="padding: 6px 0;">${escapeHtml(senderRole)}</td></tr>
                  <tr><td style="padding: 6px 0; color: #64748b;"><strong>Category:</strong></td><td style="padding: 6px 0;">${escapeHtml(categoryLabel)}</td></tr>
                  <tr><td style="padding: 6px 0; color: #64748b;"><strong>Page URL:</strong></td><td style="padding: 6px 0;">${escapeHtml(pageUrl || "Not specified")}</td></tr>
                  <tr><td style="padding: 6px 0; color: #64748b;"><strong>Submitted:</strong></td><td style="padding: 6px 0;">${escapeHtml(timestampWat)}</td></tr>
                </table>
                <div style="background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 16px;">
                  <p style="margin: 0 0 8px 0; font-size: 12px; font-weight: 700; text-transform: uppercase; color: #475569;">Feedback Message</p>
                  <p style="margin: 0; white-space: pre-wrap; color: #0f172a;">${escapeHtml(rawMessage)}</p>
                </div>
              </div>
            </div>
          `,
        });
      } catch (mailError) {
        console.error(
          "Resend feedback forwarding failed (feedback still saved):",
          mailError?.message || mailError
        );
      }
    } else {
      console.warn("RESEND_API_KEY is not set; feedback saved without email forwarding.");
    }

    return res.status(201).json({
      success: true,
      message: "Thank you! Your feedback has been submitted and forwarded to support.",
      feedback: {
        id: feedback._id,
        category: feedback.category,
        status: feedback.status,
        createdAt: feedback.createdAt,
      },
    });
  } catch (error) {
    console.error("submitFeedback error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to submit feedback right now.",
    });
  }
};

/**
 * GET /api/feedback
 * Lists submitted feedback sorted by newest first (Admin / Super Rep only).
 */
const listFeedback = async (req, res) => {
  try {
    const items = await Feedback.find({})
      .sort({ createdAt: -1 })
      .populate("user", "fullName email role matricNumber department")
      .lean();

    return res.status(200).json({
      success: true,
      feedback: items,
    });
  } catch (error) {
    console.error("listFeedback error:", error);
    return res.status(500).json({
      success: false,
      message: "Unable to load submitted feedback.",
    });
  }
};

module.exports = {
  submitFeedback,
  listFeedback,
};

