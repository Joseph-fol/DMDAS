// TypeScript models for DMDAS Course Rep Portal

export type UserRole = "student" | "rep" | "super_rep" | "superRep" | "admin";

export type VerificationMethod = "matric" | "school_email" | "id_card" | null;

export type VerificationStatus =
  | "unverified"
  | "pending_review"
  | "verified"
  | "rejected";

export type RepUpgradeStatus = "none" | "pending" | "approved" | "rejected";

export interface RepRequestDetails {
  courseCodes: string[];
  level: string;
  reason: string;
}

export interface AuthUser {
  id?: string;
  _id?: string;
  name?: string;
  fullName?: string;
  email?: string;
  schoolEmail?: string | null;
  matricNumber?: string | null;
  department?: string;
  faculty?: string;
  level?: string;
  phoneNumber?: string;
  role: UserRole;
  completedTours?: {
    student?: boolean;
    rep?: boolean;
    super_rep?: boolean;
  };
  repApprovalStatus?: "pending" | "approved" | "suspended";
  verificationMethod?: VerificationMethod;
  verificationStatus?: VerificationStatus;
  isVerified?: boolean;
  idCardUrl?: string | null;
  faceCaptureUrl?: string | null;
  faceConsentAcceptedAt?: string | null;
  repUpgradeStatus?: RepUpgradeStatus;
  repRequestDetails?: RepRequestDetails;
  settlementAccount?: BankAccount;
  token?: string;
}

export interface Student {
  id: string;
  name: string;
  matric: string;
  department: string;
  level: string;
  manualsCount: number;
  keycodesCount: number | null;
  status: 'Active' | 'Inactive';
}

export interface Manual {
  id: string;
  courseTitle: string;
  printedStock: string;
  courseCode: string;
  department: string;
  semester: string;
  level: string;
  price: number;
  status: 'Available' | 'Unavailable';
  courseRep: string;
  claimedCount?: number;
  totalCopies?: number;
}

export interface KeycodeItem {
  id: string;
  keycode: string;
  studentName: string;
  matric: string;
  courseCode: string;
  courseTitle: string;
  transactionRef: string;
  amount: number;
  status: 'Ready for Pickup' | 'Collected';
  representativeName?: string;
  department?: string;
  issuedAt?: string;
  collectedAt?: string;
}

export interface ActivityEvent {
  id: string;
  type: 'payment_confirmed' | 'keycode_generated' | 'payment_failed' | 'manual_collected' | 'withdrawal_processed';
  title: string;
  subtitle: string;
  timestamp: string;
  color: 'green' | 'blue' | 'red' | 'purple' | 'amber';
}

export interface WithdrawalRecord {
  id: string;
  reference: string;
  transactionReference?: string;
  bankName: string;
  bankCode?: string;
  accountNumber: string;
  accountName: string;
  amount: number;
  fee?: number;
  netAmount?: number;
  failureReason?: string | null;
  dateTime: string;
  status:
    | 'Completed'
    | 'Pending'
    | 'Failed'
    | 'success'
    | 'processing'
    | 'failed'
    | 'pending';
}

export interface PaymentTransaction {
  id: string;
  transactionRef: string;
  studentName: string;
  matric: string;
  courseCode: string;
  courseTitle: string;
  amount: number;
  date: string;
  keycode: string;
}

export interface BankAccount {
  accountName: string;
  bankName: string;
  accountNumber: string;
  isVerified: boolean;
  bankCode?: string;
  updatedAt?: string | null;
}

export interface SubscriptionTier {
  name: 'Free tier' | 'Paid tier';
  feePercentage: number;
  isFree: boolean;
  activeSemester: 'Harmattan' | 'Rain';
}

export interface DashboardStats {
  subscriptionTier: SubscriptionTier;
  grossSales: number;
  systemDeduction: number;
  systemDeductionRate: number; // e.g. 1.37
  availableBalance: number;
  settlementAccount: BankAccount;
  confirmedToday: number;
  keycodesIssued: number;
  awaitingPickup: number;
  manualsDistributed: number;
  weeklyConfirmations: {
    day: string;
    count: number;
  }[];
  recentActivity: ActivityEvent[];
  distributionProgress: {
    courseCode: string;
    courseTitle: string;
    distributed: number;
    total: number;
    percentage: number;
  }[];
}

export interface SettlementSummary {
  subscriptionTier: SubscriptionTier;
  totalSales?: number;
  grossSales: number;
  collectedRevenue?: number;
  systemDeduction: number;
  systemDeductionRate: number;
  withdrawableBalance?: number;
  availableBalance: number;
  totalTransactions: number;
  totalWithdrawn: number;
  settlementAccount: BankAccount;
  withdrawalHistory: WithdrawalRecord[];
  transactions: PaymentTransaction[];
}

export interface ReportsData {
  grossSales: number;
  deductions: number;
  deductionRate: number;
  withdrawn: number;
  available: number;
  manualPerformance: {
    courseCode: string;
    courseTitle: string;
    percentage: number;
  }[];
}

export interface MessageItem {
  id: string;
  sender: string;
  matric?: string;
  role: string;
  avatar: string;
  subject: string;
  snippet: string;
  fullMessage: string;
  timestamp: string;
  unread: boolean;
  courseCode?: string;
}
