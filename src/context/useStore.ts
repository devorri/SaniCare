import { createContext, useContext } from 'react';
import type {
  ActivityLog,
  MachineTelemetry,
  Product,
  StoredSession,
  TopUpRequest,
  User,
} from '../types';

export interface ActionResult<T = undefined> {
  ok: boolean;
  error?: string;
  data?: T;
}

export type SyncStatus = 'connecting' | 'connected' | 'schema_missing' | 'offline';

export interface StoreContextValue {
  session: StoredSession | null;
  currentUser: User | null;
  sessionReady: boolean;
  users: User[];
  products: Product[];
  topUps: TopUpRequest[];
  logs: ActivityLog[];
  telemetry: MachineTelemetry;
  pendingTopUpCount: number;
  backendMode: 'supabase' | 'local';
  syncStatus: SyncStatus;
  syncError: string | null;
  refreshData: () => Promise<void>;
  clearLastScannedUid: () => Promise<void>;
  registerUser: (
    input: {
      fullName: string;
      identifier: string;
      mobileNumber: string;
      rfidUid: string;
      password: string;
      initialCredit?: number;
    },
    options?: { autoSignIn?: boolean },
  ) => Promise<ActionResult<User>>;
  login: (identifier: string, password: string) => Promise<ActionResult<User>>;
  logout: () => void;
  submitGcashTopUp: (input: {
    amount: number;
    transactionId: string;
    receiptDataUrl: string;
    receiptFile?: File | null;
    receiptFileName: string;
  }) => Promise<ActionResult<TopUpRequest>>;
  approveTopUp: (requestId: string, adminNote?: string) => Promise<ActionResult>;
  rejectTopUp: (requestId: string, adminNote: string) => Promise<ActionResult>;
  dispenseItem: (
    rfidUid: string,
    productId: string,
  ) => Promise<ActionResult<{ itemName: string; slot: string; price: number; balanceAfter: number; logId: string }>>;
  adjustUserCredit: (userId: string, delta: number, reason: string) => Promise<ActionResult>;
  toggleUserCardStatus: (userId: string) => Promise<ActionResult>;
  updateUserProfile: (
    userId: string,
    patch: Partial<Pick<User, 'fullName' | 'identifier' | 'mobileNumber' | 'rfidUid' | 'password'>>,
  ) => Promise<ActionResult>;
  updateProduct: (productId: string, patch: Partial<Product>) => Promise<ActionResult>;
  restockProduct: (productId: string, addQty: number) => Promise<ActionResult>;
  resetDemoData: () => void;
}

export const StoreContext = createContext<StoreContextValue | null>(null);

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}
