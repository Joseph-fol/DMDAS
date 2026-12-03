const { GoogleGenAI, Type } = require("@google/genai");
const Manual = require("../models/manual.model");
const Transaction = require("../models/transaction.model");
const Withdrawal = require("../models/withdrawal.model");
const { getRepTier } = require("../util/tier");

// Use gemini-4-hydrogen in place of deprecated gemini-2.5-flash.
const GEMINI_MODEL = "gemini-4-hydrogen";
const MAX_HISTORY_TURNS = 10;

const fillManualFormDeclaration = {
  name: "fillManualForm",
  description:
    "Extract course manual fields from a Course Rep's natural-language text or pasted details to populate the Add Manual form.",
  parameters: {
    type: Type.OBJECT,
    description: "Structured course manual details for DMDAS.",
    properties: {
      courseCode: {
        type: Type.STRING,
        description: "Course code such as CSC 301, CPE 517, or MTH 201.",
      },
      courseTitle: {
        type: Type.STRING,
        description: "Full title of the course manual.",
      },
      price: {
        type: Type.NUMBER,
        description: "Price of one manual copy in Nigerian Naira (NGN).",
      },
      level: {
        type: Type.STRING,
        description: 'Academic level such as "100", "200", "300", "400", or "500".',
      },
      department: {
        type: Type.STRING,
        description: "Department name, e.g. Computer Science and Engineering.",
      },
    },
    required: ["courseCode", "courseTitle", "price"],
  },
};

function resolveEffectiveRole(user, requestedRole) {
  if (user) {
    return user.role === "rep" || user.role === "superRep" ? "rep" : "student";
  }

  if (requestedRole === "rep" || requestedRole === "superRep") {
    return "rep";
  }

  if (requestedRole === "student") {
    return "student";
  }

  return "visitor";
}

function maskAccountNumber(accountNumber) {
  const digits = String(accountNumber || "").trim();
  if (!digits) return "";
  if (digits.length <= 4) return digits;
  return `${"*".repeat(digits.length - 4)}${digits.slice(-4)}`;
}

function fetchStudentContextSummary(user) {
  return Transaction.find({
    $or: [{ student: user._id }, { studentId: user._id }],
  })
    .sort({ createdAt: -1 })
    .limit(15)
    .populate("manual", "courseCode courseTitle semester price")
    .select(
      "courseCode transactionRef reference amount status keycode dispatchStatus isPhysicalCollected isRedeemed paymentDate createdAt manual"
    )
    .lean()
    .then((transactions) => {
      const profileLine = [
        `Signed-in Student: ${user.fullName || "Unknown"}`,
        `Matric: ${user.matricNumber || "N/A"}`,
        `Department: ${user.department || "N/A"}`,
        `Level: ${user.level || "N/A"}`,
      ].join(" | ");

      if (!transactions.length) {
        return `${profileLine}\nPurchased Manuals: None found yet.`;
      }

      const items = transactions.map((tx, idx) => {
        const manualDoc = tx.manual && typeof tx.manual === "object" ? tx.manual : null;
        const code = tx.courseCode || manualDoc?.courseCode || "N/A";
        const title = manualDoc?.courseTitle || "Course Manual";
        const isPaid = tx.status === "SUCCESS" || tx.status === "PAID";
        const keycodeText =
          isPaid && tx.keycode
            ? tx.keycode
            : isPaid
            ? "Pending keycode assignment"
            : "Unavailable (payment not completed)";
        const collectionState =
          tx.dispatchStatus || (tx.isPhysicalCollected || tx.isRedeemed ? "CLAIMED" : "UNCLAIMED");

        return `${idx + 1}. ${code} (${title}) | Price: NGN ${Number(tx.amount || 0)} | Payment: ${tx.status} | Keycode: ${keycodeText} | Physical Copy: ${collectionState} | Ref: ${tx.transactionRef || tx.reference}`;
      });

      return `${profileLine}\nRecent Manual Purchases (${transactions.length}):\n${items.join("\n")}`;
    });
}

function fetchRepContextSummary(user) {
  return Promise.all([
    Manual.find({ addedBy: user._id })
      .sort({ createdAt: -1 })
      .limit(25)
      .select("courseCode courseTitle price semester printedStock claimedCount isAvailable")
      .lean(),
    Withdrawal.find({ representative: user._id })
      .sort({ createdAt: -1 })
      .limit(10)
      .select("amount status bankName createdAt reference")
      .lean(),
  ]).then(([manuals, withdrawals]) => {
    const manualIds = manuals.map((m) => m._id);

    return Transaction.find({
      manual: { $in: manualIds },
      status: { $in: ["SUCCESS", "PAID"] },
    })
      .select("amount manual dispatchStatus")
      .lean()
      .then((transactions) => {
        const soldByManual = new Map();
        const claimedByManual = new Map();
        let grossSales = 0;

        for (const tx of transactions) {
          const manualKey = String(tx.manual);
          soldByManual.set(manualKey, (soldByManual.get(manualKey) || 0) + 1);
          if (tx.dispatchStatus === "CLAIMED") {
            claimedByManual.set(manualKey, (claimedByManual.get(manualKey) || 0) + 1);
          }
          grossSales += Number(tx.amount || 0);
        }

        const tier = getRepTier(user.subscriptionTier);
        const feeRate = tier.isFree ? 0 : Number(tier.feePercentage || 0);
        const systemDeduction = grossSales * (feeRate / 100);
        const totalWithdrawn = withdrawals
          .filter((w) => w.status !== "Failed")
          .reduce((sum, w) => sum + Number(w.amount || 0), 0);
        const availableBalance = Math.max(0, grossSales - systemDeduction - totalWithdrawn);

        const settlement = user.settlementAccount || {};
        const settlementStatus = settlement.accountNumber
          ? `${settlement.bankName || "Bank configured"} (${maskAccountNumber(
              settlement.accountNumber
            )}, ${settlement.accountName || "Account name saved"})`
          : "Not configured yet";

        const manualLines = manuals.length
          ? manuals.map((m, idx) => {
              const id = String(m._id);
              const unitsSold = soldByManual.get(id) || 0;
              const unitsClaimed = Math.max(Number(m.claimedCount || 0), claimedByManual.get(id) || 0);
              return `${idx + 1}. ${m.courseCode} (${m.courseTitle}) | NGN ${Number(m.price || 0)} | ${m.semester || "Semester N/A"} | Sold: ${unitsSold} | Claimed: ${unitsClaimed}/${Number(m.printedStock || 0)} | Available: ${m.isAvailable ? "Yes" : "No"}`;
            })
          : ["No manuals created yet."];

        const withdrawalLines = withdrawals.length
          ? withdrawals
              .slice(0, 5)
              .map(
                (w, idx) =>
                  `${idx + 1}. NGN ${Number(w.amount || 0)} to ${w.bankName || "Bank"} — Status: ${w.status} (Ref: ${w.reference})`
              )
          : ["No withdrawal requests yet."];

        return [
          `Signed-in Course Rep: ${user.fullName || "Unknown"} | Matric: ${user.matricNumber || "N/A"} | Department: ${user.department || "N/A"} | Level: ${user.level || "N/A"}`,
          `Summary Metrics: Created Manuals = ${manuals.length} | Total Units Sold = ${transactions.length} | Gross Sales = NGN ${grossSales.toFixed(2)} | Platform Fee (${feeRate}%) = NGN ${systemDeduction.toFixed(2)} | Total Withdrawn = NGN ${totalWithdrawn.toFixed(2)} | Available Balance = NGN ${availableBalance.toFixed(2)}`,
          `Settlement Account: ${settlementStatus}`,
          `Created Manuals:\n${manualLines.join("\n")}`,
          `Recent Withdrawals / Settlements:\n${withdrawalLines.join("\n")}`,
        ].join("\n");
      });
  });
}

function fetchUserContextSummary(user, effectiveRole) {
  if (!user) {
    return Promise.resolve(
      "Authentication: User is not signed in (public page). Never guess or invent payment statuses, Digital Keycodes, or balances—advise them to sign in to view live account details."
    );
  }

  if (effectiveRole === "rep") {
    return fetchRepContextSummary(user);
  }

  return fetchStudentContextSummary(user);
}

function buildSystemInstruction(effectiveRole, contextSummary) {
  return [
    "You are DMDAS Assistant, a clear, concise support assistant for the Digital Manuals Distribution and Accountability System (DMDAS) at LAUTECH (Ladoke Akintola University of Technology).",
    "Help students and course reps with:",
    "1. Interswitch Web Checkout: Students choose an available manual on Purchase Manual, click Proceed to payment to pay securely via Interswitch Web Checkout, and return to the portal to verify payment.",
    "2. Digital Keycodes: Once payment status is SUCCESS, DMDAS assigns a unique Digital Keycode to the purchase. Students present that Keycode (found on Purchased Manuals / Transaction History) to their Course Rep to collect the physical manual, after which its status changes to CLAIMED.",
    "3. Course Rep workflows: Creating manuals, tracking units sold vs physical stock claimed, verifying student Digital Keycodes, resolving bank settlement accounts, and requesting payouts.",
    "4. Auto-filling manuals: When a Course Rep types or pastes course manual details (e.g., course code, title, price, level, department) asking to fill/create/add a manual, call the `fillManualForm` tool with structured values.",
    "CRITICAL RULES:",
    "- Keep answers concise, accurate, and friendly.",
    "- NEVER invent, guess, or fabricate payment statuses, transaction references, wallet balances, or Digital Keycodes.",
    "- Only report payment statuses, keycodes, sales counts, or withdrawal statuses that appear verbatim in the Verified Account Context below. If missing or the user is signed out, say so clearly and tell them where to check in DMDAS.",
    `Active Portal Role Hint: ${effectiveRole}`,
    "",
    "=== Verified Account Context (Read-Only) ===",
    contextSummary,
  ].join("\n");
}

function buildContents(history, message) {
  const normalized = [];

  if (Array.isArray(history)) {
    const recent = history.slice(-MAX_HISTORY_TURNS);
    for (const item of recent) {
      if (!item || typeof item !== "object") continue;
      const text = typeof item.text === "string"
        ? item.text.trim()
        : typeof item.content === "string"
        ? item.content.trim()
        : "";
      if (!text) continue;

      const role = item.role === "assistant" || item.role === "model" ? "model" : "user";
      if (normalized.length === 0 && role === "model") {
        // Conversations must start with a user turn.
        continue;
      }
      if (normalized.length > 0 && normalized[normalized.length - 1].role === role) {
        normalized[normalized.length - 1].parts.push({ text });
      } else {
        normalized.push({ role, parts: [{ text }] });
      }
    }
  }

  if (normalized.length > 0 && normalized[normalized.length - 1].role === "user") {
    normalized[normalized.length - 1].parts.push({ text: message });
  } else {
    normalized.push({ role: "user", parts: [{ text: message }] });
  }

  return normalized;
}

const chatWithAssistant = (req, res) => {
  const rawMessage = req.body && typeof req.body.message === "string" ? req.body.message : "";
  const message = rawMessage.trim();

  if (!message) {
    return res.status(400).json({
      success: false,
      message: "Message is required.",
    });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({
      success: false,
      message: "DMDAS AI assistant is not configured yet (missing GEMINI_API_KEY).",
    });
  }

  const requestedRole = req.body && typeof req.body.role === "string" ? req.body.role.trim() : "";
  const effectiveRole = resolveEffectiveRole(req.user, requestedRole);
  const history = req.body ? req.body.history : [];
  const ai = new GoogleGenAI({ apiKey });

  fetchUserContextSummary(req.user, effectiveRole)
    .then((contextSummary) => {
      const systemInstruction = buildSystemInstruction(effectiveRole, contextSummary);
      const contents = buildContents(history, message);

      return ai.models.generateContent({
        model: GEMINI_MODEL,
        contents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations: [fillManualFormDeclaration] }],
        },
      });
    })
    .then((response) => {
      const functionCalls = Array.isArray(response && response.functionCalls)
        ? response.functionCalls
        : [];
      const fillCall = functionCalls.find((call) => call && call.name === "fillManualForm");

      let action;
      if (fillCall) {
        const args = fillCall.args && typeof fillCall.args === "object" ? fillCall.args : {};
        action = {
          type: "FILL_MANUAL_FORM",
          data: {
            ...(args.courseCode !== undefined ? { courseCode: String(args.courseCode).trim() } : {}),
            ...(args.courseTitle !== undefined ? { courseTitle: String(args.courseTitle).trim() } : {}),
            ...(args.price !== undefined && Number.isFinite(Number(args.price))
              ? { price: Number(args.price) }
              : {}),
            ...(args.level !== undefined ? { level: String(args.level).trim() } : {}),
            ...(args.department !== undefined ? { department: String(args.department).trim() } : {}),
          },
        };
      }

      const rawReply = typeof (response && response.text) === "string" ? response.text.trim() : "";
      const reply =
        rawReply ||
        (action
          ? "I've filled the manual details into your form—please review and submit."
          : "I couldn't generate a response right now. Please try rephrasing your question.");

      return res.status(200).json({
        reply,
        ...(action ? { action } : {}),
      });
    })
    .catch((error) => {
      console.error("DMDAS AI chat error:", error?.message || error);
      return res.status(500).json({
        success: false,
        message: "Unable to reach DMDAS AI assistant right now. Please try again.",
      });
    });
};

module.exports = {
  chatWithAssistant,
};
