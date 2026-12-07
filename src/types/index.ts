export type UserRole = 'user' | 'admin';
export type CardStatus = 'active' | 'locked';
export type TopUpStatus = 'pending' | 'approved' | 'rejected';

export type LogType =
  | 'dispense'
  | 'topup_request'
  | 'topup_approved'
  | 'topup_rejected'
  | 'credit_adjust'
  | 'register'
  | 'card_status';

export interface StoredSession {
  id: string;
  identifier: string;
  role: UserRole;
}

export interface User {
  id: string;
  fullName: string;
  identifier: string; // email or username
  mobileNumber: string;
  rfidUid: string; // uppercase colon-hex e.g. E4:7A:2B:91
  password: string;
  role: UserRole;
  credit: number;
  status: CardStatus;
  createdAt: string;
}

export type ProductIconType =
  | 'pouch'
  | 'pad'
  | 'spray'
  | 'mask'
  | 'wipes'
  | 'bandage'
  | 'sanitizer'
  | 'tissue'
  | 'vitamin';

export interface Product {
  id: string;
  slot: string; // 'A1', 'A2'
  name: string;
  category: 'Hygiene' | 'Sanitation' | 'First Aid' | 'Wellness';
  description: string;
  price: number;
  stock: number;
  maxStock: number;
  unit: string;
  iconType: ProductIconType;
  active: boolean;
}

export interface TopUpRequest {
  id: string;
  userId: string;
  userName: string;
  userIdentifier: string;
  mobileNumber: string;
  rfidUid: string;
  amount: number;
  transactionId: string; // 13-digit GCash Reference ID
  receiptDataUrl: string;
  receiptFileName: string;
  status: TopUpStatus;
  submittedAt: string;
  reviewedAt?: string;
  reviewedBy?: string;
  adminNote?: string;
}

export interface ActivityLog {
  id: string;
  timestamp: string;
  type: LogType;
  userId: string;
  userName: string;
  rfidUid: string;
  amount?: number;
  balanceAfter?: number;
  itemName?: string;
  slot?: string;
  transactionId?: string;
  details: string;
}

export interface MachineTelemetry {
  machineId: string;
  location: string;
  online: boolean;
  rfidReader: string;
  temperatureC: number;
  humidityPct: number;
  wifiSignalPct: number;
  lastScannedUid: string | null;
  lastScannedAt: string | null;
  lastHeartbeat: string;
}
