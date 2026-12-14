export interface SuperRepCourseProgressItem {
  manualId: string;
  courseCode: string;
  title: string;
  repName: string;
  level: string;
  isPaused: boolean;
  paidCount: number;
  collectedCount: number;
  collectionRate: number;
}

export interface SuperRepPendingRepSummary {
  id: string;
  fullName: string;
  matricNumber: string;
  level: string;
  isVerified: boolean;
  repApprovalStatus: "pending" | "approved" | "suspended";
  createdAt: string;
}

export interface SuperRepDisputeSummary {
  id: string;
  reason: string;
  status: "open" | "resolved" | "escalated";
  studentName: string;
  matricNumber: string;
  courseCode: string;
  createdAt: string;
}

export interface SuperRepOverviewData {
  department: string;
  level: string;
  verifiedRepsCount: number;
  pendingRepsCount: number;
  activeManualsCount: number;
  totalPaidOrders: number;
  totalCollectedItems: number;
  collectionRate: number;
  openDisputesCount: number;
  courseProgress: SuperRepCourseProgressItem[];
  pendingReps: SuperRepPendingRepSummary[];
  recentOpenDisputes: SuperRepDisputeSummary[];
}

export interface SuperRepCourseRepItem {
  id: string;
  fullName: string;
  email: string;
  matricNumber: string;
  department: string;
  level: string;
  phoneNumber: string;
  faceCaptureUrl: string | null;
  isVerified: boolean;
  verificationStatus: "unverified" | "pending_review" | "verified" | "rejected";
  repApprovalStatus: "pending" | "approved" | "suspended";
  bankLinked: boolean;
  bankVerified: boolean;
  manualsCount: number;
  createdAt: string;
}

export interface SuperRepInviteItem {
  id: string;
  fullName: string;
  matricNumber: string;
  email: string;
  department: string;
  level: string;
  status: "pending" | "accepted" | "expired" | "revoked";
  expiresAt: string;
  createdAt: string;
  inviteLink: string | null;
}

export interface SuperRepManualItem {
  id: string;
  courseCode: string;
  courseTitle: string;
  price: number;
  semester: string;
  department: string;
  level: string;
  printedStock: number;
  claimedCount: number;
  paidCount: number;
  isAvailable: boolean;
  isPaused: boolean;
  status: "active" | "paused";
  moderationReason: string;
  moderatedAt: string | null;
  repName: string;
  repMatric: string;
  repId: string;
  createdAt: string;
}

export interface SuperRepAuditItem {
  id: string;
  studentId: string;
  transactionRef: string;
  fullName: string;
  matricNumber: string;
  isVerified: boolean;
  courseCode: string;
  courseTitle: string;
  level: string;
  repName: string;
  amountPaid: number;
  keycode: string;
  paidAt: string;
  isCollected: boolean;
  collectedAt: string | null;
}

export interface SuperRepDisputeItem {
  id: string;
  department: string;
  reason: string;
  status: "open" | "resolved" | "escalated";
  resolutionNote: string;
  resolvedAt: string | null;
  createdAt: string;
  student: {
    id: string;
    fullName: string;
    matricNumber: string;
    email: string;
    level: string;
    isVerified: boolean;
  };
  rep: {
    id: string;
    fullName: string;
    matricNumber: string;
    email: string;
  };
  manual: {
    id: string;
    courseCode: string;
    courseTitle: string;
    price: number;
  };
  transaction: {
    id: string;
    reference: string;
    amount: number;
    keycode: string;
    paidAt: string | null;
    isCollected: boolean;
    collectedAt: string | null;
  } | null;
}
