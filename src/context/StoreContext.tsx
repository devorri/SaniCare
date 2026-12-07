import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  INITIAL_TELEMETRY,
  SEED_LOGS,
  SEED_PRODUCTS,
  SEED_TOPUPS,
  SEED_USERS,
} from '../data/seedData';
import { isSupabaseConfigured, supabase, uploadReceiptImage } from '../lib/supabase';
import type {
  ActivityLog,
  MachineTelemetry,
  Product,
  StoredSession,
  TopUpRequest,
  User,
} from '../types';
import {
  isValidGcashRef,
  isValidRfidUid,
  normalizeGcashRef,
  normalizeRfid,
} from '../utils/format';
import { StoreContext, type StoreContextValue, type SyncStatus } from './useStore';

const SESSION_KEY = 'sanicare_session';
const LOCAL_CACHE_KEY = 'sanicare_local_fallback_v4';

interface LocalDbState {
  users: User[];
  products: Product[];
  topUps: TopUpRequest[];
  logs: ActivityLog[];
  telemetry: MachineTelemetry;
}

interface DbUserRow {
  id: string;
  full_name: string;
  identifier: string;
  mobile_number: string;
  rfid_uid: string;
  password: string;
  role: 'user' | 'admin';
  credit: number | string;
  status: 'active' | 'locked';
  created_at: string;
}

interface DbProductRow {
  id: string;
  slot: string;
  name: string;
  category: Product['category'];
  description: string;
  price: number | string;
  stock: number;
  max_stock: number;
  unit: string;
  icon_type: Product['iconType'];
  active: boolean;
}

interface DbTopUpRow {
  id: string;
  user_id: string;
  user_name: string;
  user_identifier: string;
  mobile_number: string;
  rfid_uid: string;
  amount: number | string;
  transaction_id: string;
  receipt_url: string;
  receipt_file_name: string;
  status: TopUpRequest['status'];
  submitted_at: string;
  reviewed_at: string | null;
  reviewed_by: string | null;
  admin_note: string | null;
}

interface DbLogRow {
  id: string;
  timestamp: string;
  type: ActivityLog['type'];
  user_id: string;
  user_name: string;
  rfid_uid: string;
  amount: number | string | null;
  balance_after: number | string | null;
  item_name: string | null;
  slot: string | null;
  transaction_id: string | null;
  details: string;
}

interface DbMachineRow {
  machine_id: string;
  location: string;
  online: boolean;
  rfid_reader: string;
  temperature_c: number | string;
  humidity_pct: number;
  wifi_signal_pct: number;
  last_scanned_uid?: string | null;
  last_scanned_at?: string | null;
  last_heartbeat: string;
}

function mapUser(row: DbUserRow): User {
  return {
    id: row.id,
    fullName: row.full_name,
    identifier: row.identifier,
    mobileNumber: row.mobile_number,
    rfidUid: normalizeRfid(row.rfid_uid),
    password: row.password,
    role: row.role === 'admin' ? 'admin' : 'user',
    credit: Number(row.credit),
    status: row.status === 'locked' ? 'locked' : 'active',
    createdAt: row.created_at,
  };
}

function mapProduct(row: DbProductRow): Product {
  return {
    id: row.id,
    slot: row.slot,
    name: row.name,
    category: row.category,
    description: row.description,
    price: Number(row.price),
    stock: Number(row.stock),
    maxStock: Number(row.max_stock),
    unit: row.unit,
    iconType: row.icon_type,
    active: row.active,
  };
}

function mapTopUp(row: DbTopUpRow): TopUpRequest {
  return {
    id: row.id,
    userId: row.user_id,
    userName: row.user_name,
    userIdentifier: row.user_identifier,
    mobileNumber: row.mobile_number,
    rfidUid: normalizeRfid(row.rfid_uid),
    amount: Number(row.amount),
    transactionId: row.transaction_id,
    receiptDataUrl: row.receipt_url,
    receiptFileName: row.receipt_file_name,
    status: row.status,
    submittedAt: row.submitted_at,
    reviewedAt: row.reviewed_at ?? undefined,
    reviewedBy: row.reviewed_by ?? undefined,
    adminNote: row.admin_note ?? undefined,
  };
}

function mapLog(row: DbLogRow): ActivityLog {
  return {
    id: row.id,
    timestamp: row.timestamp,
    type: row.type,
    userId: row.user_id,
    userName: row.user_name,
    rfidUid: normalizeRfid(row.rfid_uid),
    amount: row.amount !== null ? Number(row.amount) : undefined,
    balanceAfter: row.balance_after !== null ? Number(row.balance_after) : undefined,
    itemName: row.item_name ?? undefined,
    slot: row.slot ?? undefined,
    transactionId: row.transaction_id ?? undefined,
    details: row.details,
  };
}

function mapMachine(row: DbMachineRow): MachineTelemetry {
  return {
    machineId: row.machine_id,
    location: row.location,
    online: row.online,
    rfidReader: row.rfid_reader,
    temperatureC: Number(row.temperature_c),
    humidityPct: Number(row.humidity_pct),
    wifiSignalPct: Number(row.wifi_signal_pct),
    lastScannedUid: row.last_scanned_uid ? normalizeRfid(row.last_scanned_uid) : null,
    lastScannedAt: row.last_scanned_at ?? null,
    lastHeartbeat: row.last_heartbeat,
  };
}

function readStoredSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (
      typeof parsed.id === 'string' &&
      typeof parsed.identifier === 'string' &&
      (parsed.role === 'user' || parsed.role === 'admin')
    ) {
      return { id: parsed.id, identifier: parsed.identifier, role: parsed.role };
    }
  } catch {
    // ignore invalid storage
  }
  return null;
}

function writeStoredSession(session: StoredSession | null) {
  try {
    if (session) {
      localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function loadLocalFallback(): LocalDbState {
  try {
    const raw = localStorage.getItem(LOCAL_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalDbState;
      if (Array.isArray(parsed.users) && Array.isArray(parsed.products)) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return {
    users: SEED_USERS,
    products: SEED_PRODUCTS,
    topUps: SEED_TOPUPS,
    logs: SEED_LOGS,
    telemetry: INITIAL_TELEMETRY,
  };
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<StoredSession | null>(readStoredSession);
  const [sessionReady, setSessionReady] = useState<boolean>(!isSupabaseConfigured);
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    const saved = readStoredSession();
    if (!saved) return null;
    const local = loadLocalFallback();
    return local.users.find((u) => u.id === saved.id) ?? null;
  });

  // Role-scoped state (never exposes other users' records to guests or members)
  const [users, setUsers] = useState<User[]>([]);
  const [products, setProducts] = useState<Product[]>(SEED_PRODUCTS);
  const [topUps, setTopUps] = useState<TopUpRequest[]>([]);
  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [telemetry, setTelemetry] = useState<MachineTelemetry>(INITIAL_TELEMETRY);

  // Offline local fallback database
  const [localDb, setLocalDb] = useState<LocalDbState>(loadLocalFallback);
  const [backendMode, setBackendMode] = useState<'supabase' | 'local'>('local');
  const [syncStatus, setSyncStatus] = useState<SyncStatus>(
    isSupabaseConfigured ? 'connecting' : 'offline',
  );
  const [syncError, setSyncError] = useState<string | null>(null);

  const sessionRef = useRef<StoredSession | null>(session);
  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  useEffect(() => {
    try {
      localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify(localDb));
    } catch {
      // ignore
    }
  }, [localDb]);

  // Apply role-scoped view from local fallback when Supabase is unavailable
  const applyLocalScopedState = useCallback(
    (db: LocalDbState, activeSession: StoredSession | null) => {
      setProducts(db.products);
      setTelemetry(db.telemetry);

      if (!activeSession) {
        setCurrentUser(null);
        setUsers([]);
        setTopUps([]);
        setLogs([]);
        return;
      }

      const freshUser = db.users.find((u) => u.id === activeSession.id) ?? null;
      if (!freshUser) {
        writeStoredSession(null);
        setSession(null);
        setCurrentUser(null);
        setUsers([]);
        setTopUps([]);
        setLogs([]);
        return;
      }

      setCurrentUser(freshUser);
      if (freshUser.role === 'admin') {
        setUsers(db.users);
        setTopUps(db.topUps);
        setLogs(db.logs);
      } else {
        // Member sees ONLY their own record, top-ups, and logs
        setUsers([freshUser]);
        setTopUps(db.topUps.filter((t) => t.userId === freshUser.id));
        setLogs(db.logs.filter((l) => l.userId === freshUser.id));
      }
    },
    [],
  );

  // Role-scoped live fetch from Supabase `sanicare_*` tables
  const refreshData = useCallback(async () => {
    const activeSession = sessionRef.current;

    if (!supabase) {
      setBackendMode('local');
      setSyncStatus('offline');
      applyLocalScopedState(localDb, activeSession);
      setSessionReady(true);
      return;
    }

    try {
      // 1. Always fetch public read-only products + machine status
      const [productsRes, machineRes] = await Promise.all([
        supabase.from('sanicare_products').select('*').order('slot', { ascending: true }),
        supabase.from('sanicare_machines').select('*').eq('machine_id', 'SC-VENDO-01').maybeSingle(),
      ]);

      const baseErr = productsRes.error || machineRes.error;
      if (baseErr) {
        const msg = baseErr.message || '';
        const missingTable =
          baseErr.code === '42P01' ||
          baseErr.code === 'PGRST205' ||
          msg.toLowerCase().includes('does not exist') ||
          msg.toLowerCase().includes('could not find the table');

        setBackendMode('local');
        setSyncStatus(missingTable ? 'schema_missing' : 'offline');
        setSyncError(
          missingTable
            ? 'Run supabase/schema.sql in your Supabase SQL Editor to create the sanicare_* tables.'
            : msg,
        );
        applyLocalScopedState(localDb, activeSession);
        setSessionReady(true);
        return;
      }

      const liveProducts = ((productsRes.data ?? []) as DbProductRow[]).map(mapProduct);
      setProducts(liveProducts);
      if (machineRes.data) {
        setTelemetry(mapMachine(machineRes.data as DbMachineRow));
      }

      // 2. Guest (!session): stop here — NEVER fetch users, topups, or logs
      if (!activeSession) {
        setCurrentUser(null);
        setUsers([]);
        setTopUps([]);
        setLogs([]);
        setBackendMode('supabase');
        setSyncStatus('connected');
        setSyncError(null);
        setSessionReady(true);
        return;
      }

      // 3. Re-fetch live authenticated user row so `credit`, `status`, and `role` are always current
      const { data: userRow, error: userErr } = await supabase
        .from('sanicare_users')
        .select('*')
        .eq('id', activeSession.id)
        .maybeSingle();

      if (userErr) {
        setSyncError(userErr.message);
        setSessionReady(true);
        return;
      }

      if (!userRow) {
        // Stored session is stale / account deleted -> sign out cleanly
        writeStoredSession(null);
        setSession(null);
        setCurrentUser(null);
        setUsers([]);
        setTopUps([]);
        setLogs([]);
        setBackendMode('supabase');
        setSyncStatus('connected');
        setSessionReady(true);
        return;
      }

      const freshUser = mapUser(userRow as DbUserRow);
      setCurrentUser(freshUser);

      // Keep localStorage session role/identifier aligned with DB truth
      if (freshUser.role !== activeSession.role || freshUser.identifier !== activeSession.identifier) {
        const synced: StoredSession = {
          id: freshUser.id,
          identifier: freshUser.identifier,
          role: freshUser.role,
        };
        writeStoredSession(synced);
        setSession(synced);
      }

      // 4. Role-based queries
      if (freshUser.role === 'admin') {
        const [allUsersRes, allTopUpsRes, allLogsRes] = await Promise.all([
          supabase.from('sanicare_users').select('*').order('created_at', { ascending: false }),
          supabase.from('sanicare_topups').select('*').order('submitted_at', { ascending: false }),
          supabase.from('sanicare_logs').select('*').order('timestamp', { ascending: false }).limit(250),
        ]);
        if (!allUsersRes.error) {
          setUsers(((allUsersRes.data ?? []) as DbUserRow[]).map(mapUser));
        }
        if (!allTopUpsRes.error) {
          setTopUps(((allTopUpsRes.data ?? []) as DbTopUpRow[]).map(mapTopUp));
        }
        if (!allLogsRes.error) {
          setLogs(((allLogsRes.data ?? []) as DbLogRow[]).map(mapLog));
        }
      } else {
        // Member: strictly filter by user_id = session.id
        const [myTopUpsRes, myLogsRes] = await Promise.all([
          supabase
            .from('sanicare_topups')
            .select('*')
            .eq('user_id', freshUser.id)
            .order('submitted_at', { ascending: false }),
          supabase
            .from('sanicare_logs')
            .select('*')
            .eq('user_id', freshUser.id)
            .order('timestamp', { ascending: false })
            .limit(150),
        ]);
        setUsers([freshUser]);
        if (!myTopUpsRes.error) {
          setTopUps(((myTopUpsRes.data ?? []) as DbTopUpRow[]).map(mapTopUp));
        }
        if (!myLogsRes.error) {
          setLogs(((myLogsRes.data ?? []) as DbLogRow[]).map(mapLog));
        }
      }

      setBackendMode('supabase');
      setSyncStatus('connected');
      setSyncError(null);
      setSessionReady(true);
    } catch (err) {
      setBackendMode('local');
      setSyncStatus('offline');
      setSyncError(err instanceof Error ? err.message : 'Unable to reach Supabase.');
      applyLocalScopedState(localDb, activeSession);
      setSessionReady(true);
    }
  }, [applyLocalScopedState, localDb]);

  // Initial load & whenever session changes
  useEffect(() => {
    const id = window.setTimeout(() => {
      void refreshData();
    }, 0);
    return () => window.clearTimeout(id);
  }, [session, refreshData]);

  // Supabase Realtime across all 5 `sanicare_*` tables
  useEffect(() => {
    if (!supabase || backendMode !== 'supabase') return;

    const channel = supabase
      .channel('sanicare-realtime-all')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sanicare_users' }, () => {
        void refreshData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sanicare_products' }, () => {
        void refreshData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sanicare_topups' }, () => {
        void refreshData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sanicare_logs' }, () => {
        void refreshData();
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sanicare_machines' }, () => {
        void refreshData();
      })
      .subscribe();

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [backendMode, refreshData]);

  const pendingTopUpCount = useMemo(
    () => topUps.filter((t) => t.status === 'pending').length,
    [topUps],
  );

  const clearLastScannedUid = async () => {
    setTelemetry((prev) => ({ ...prev, lastScannedUid: null, lastScannedAt: null }));
    if (backendMode === 'supabase' && supabase) {
      await supabase
        .from('sanicare_machines')
        .update({ last_scanned_uid: null, last_scanned_at: null })
        .eq('machine_id', 'SC-VENDO-01');
    } else {
      setLocalDb((prev) => ({
        ...prev,
        telemetry: { ...prev.telemetry, lastScannedUid: null, lastScannedAt: null },
      }));
    }
  };

  const registerUser: StoreContextValue['registerUser'] = async (input, options) => {
    const autoSignIn = options?.autoSignIn ?? true;
    const identifier = input.identifier.trim();
    const fullName = input.fullName.trim() || identifier;
    const mobileNumber = input.mobileNumber.trim();
    const rfidUid = normalizeRfid(input.rfidUid);
    const password = input.password;
    const initialCredit = Math.max(0, Number(input.initialCredit ?? 0));

    if (!identifier || identifier.length < 3) {
      return { ok: false, error: 'Enter an email or username (at least 3 characters).' };
    }
    if (!mobileNumber || mobileNumber.replace(/\D/g, '').length < 10) {
      return { ok: false, error: 'Enter a valid mobile number (e.g. 0917-123-4567).' };
    }
    if (!isValidRfidUid(rfidUid)) {
      return {
        ok: false,
        error: 'RFID UID must be colon-separated hex matching MFRC522 (e.g. E4:7A:2B:91).',
      };
    }
    if (!password || password.length < 6) {
      return { ok: false, error: 'Password must be at least 6 characters.' };
    }

    const nowIso = new Date().toISOString();
    const newUser: User = {
      id: makeId('usr'),
      fullName,
      identifier,
      mobileNumber,
      rfidUid,
      password,
      role: 'user',
      credit: initialCredit,
      status: 'active',
      createdAt: nowIso,
    };

    const regLog: ActivityLog = {
      id: makeId('log'),
      timestamp: nowIso,
      type: 'register',
      userId: newUser.id,
      userName: newUser.fullName,
      rfidUid: newUser.rfidUid,
      balanceAfter: initialCredit,
      details: `Registered RFID member (${newUser.identifier}) linked to card ${newUser.rfidUid}.`,
    };

    if (backendMode === 'supabase' && supabase) {
      const { error: uErr } = await supabase.from('sanicare_users').insert({
        id: newUser.id,
        full_name: newUser.fullName,
        identifier: newUser.identifier,
        mobile_number: newUser.mobileNumber,
        rfid_uid: newUser.rfidUid,
        password: newUser.password,
        role: 'user',
        credit: initialCredit,
        status: 'active',
        created_at: nowIso,
      });

      if (uErr) {
        if (uErr.code === '23505') {
          return {
            ok: false,
            error: 'Email/username or RFID Card UID is already registered.',
          };
        }
        return { ok: false, error: uErr.message };
      }

      await supabase.from('sanicare_logs').insert({
        id: regLog.id,
        timestamp: regLog.timestamp,
        type: regLog.type,
        user_id: regLog.userId,
        user_name: regLog.userName,
        rfid_uid: regLog.rfidUid,
        balance_after: initialCredit,
        details: regLog.details,
      });

      if (telemetry.lastScannedUid && normalizeRfid(telemetry.lastScannedUid) === rfidUid) {
        await supabase
          .from('sanicare_machines')
          .update({ last_scanned_uid: null, last_scanned_at: null })
          .eq('machine_id', 'SC-VENDO-01');
      }

      if (autoSignIn) {
        const nextSession: StoredSession = {
          id: newUser.id,
          identifier: newUser.identifier,
          role: 'user',
        };
        writeStoredSession(nextSession);
        sessionRef.current = nextSession;
        setSession(nextSession);
        setCurrentUser(newUser);
      }

      await refreshData();
      return { ok: true, data: newUser };
    }

    if (localDb.users.some((u) => u.identifier.toLowerCase() === identifier.toLowerCase())) {
      return { ok: false, error: 'That email or username is already registered.' };
    }
    if (localDb.users.some((u) => normalizeRfid(u.rfidUid) === rfidUid)) {
      return { ok: false, error: 'That RFID Card UID is already linked to another account.' };
    }

    const updatedDb: LocalDbState = {
      ...localDb,
      users: [newUser, ...localDb.users],
      logs: [regLog, ...localDb.logs],
      telemetry:
        localDb.telemetry.lastScannedUid === rfidUid
          ? { ...localDb.telemetry, lastScannedUid: null, lastScannedAt: null }
          : localDb.telemetry,
    };
    setLocalDb(updatedDb);

    if (autoSignIn) {
      const nextSession: StoredSession = {
        id: newUser.id,
        identifier: newUser.identifier,
        role: 'user',
      };
      writeStoredSession(nextSession);
      sessionRef.current = nextSession;
      setSession(nextSession);
      applyLocalScopedState(updatedDb, nextSession);
    } else {
      applyLocalScopedState(updatedDb, sessionRef.current);
    }

    return { ok: true, data: newUser };
  };

  const login: StoreContextValue['login'] = async (identifier, password) => {
    const cleanId = identifier.trim().toLowerCase();
    const cleanRfid = normalizeRfid(identifier);

    if (backendMode === 'supabase' && supabase) {
      const { data, error } = await supabase
        .from('sanicare_users')
        .select('*')
        .eq('password', password);

      if (error) {
        return { ok: false, error: error.message };
      }

      const matched = ((data ?? []) as DbUserRow[])
        .map(mapUser)
        .find(
          (u) =>
            u.identifier.toLowerCase() === cleanId ||
            (isValidRfidUid(cleanRfid) && normalizeRfid(u.rfidUid) === cleanRfid),
        );

      if (!matched) {
        return { ok: false, error: 'Invalid email/username or password.' };
      }

      const nextSession: StoredSession = {
        id: matched.id,
        identifier: matched.identifier,
        role: matched.role,
      };
      writeStoredSession(nextSession);
      sessionRef.current = nextSession;
      setSession(nextSession);
      setCurrentUser(matched);
      await refreshData();
      return { ok: true, data: matched };
    }

    const user = localDb.users.find(
      (u) =>
        (u.identifier.toLowerCase() === cleanId ||
          (isValidRfidUid(cleanRfid) && normalizeRfid(u.rfidUid) === cleanRfid)) &&
        u.password === password,
    );
    if (!user) {
      return { ok: false, error: 'Invalid email/username or password.' };
    }

    const nextSession: StoredSession = {
      id: user.id,
      identifier: user.identifier,
      role: user.role,
    };
    writeStoredSession(nextSession);
    sessionRef.current = nextSession;
    setSession(nextSession);
    applyLocalScopedState(localDb, nextSession);
    return { ok: true, data: user };
  };

  const logout = () => {
    writeStoredSession(null);
    sessionRef.current = null;
    setSession(null);
    setCurrentUser(null);
    setUsers([]);
    setTopUps([]);
    setLogs([]);
  };

  const submitGcashTopUp: StoreContextValue['submitGcashTopUp'] = async (input) => {
    if (!currentUser || currentUser.role !== 'user') {
      return { ok: false, error: 'Only signed-in members can submit GCash top-ups.' };
    }
    if (!Number.isFinite(input.amount) || input.amount < 10) {
      return { ok: false, error: 'Minimum GCash top-up amount is ₱10.00.' };
    }
    const cleanRef = normalizeGcashRef(input.transactionId);
    if (!isValidGcashRef(cleanRef)) {
      return {
        ok: false,
        error: 'GCash Reference ID must be exactly 13 numeric digits.',
      };
    }
    if (!input.receiptDataUrl) {
      return { ok: false, error: 'Please upload your GCash payment receipt image.' };
    }

    const nowIso = new Date().toISOString();
    const cleanAmount = Math.round(input.amount * 100) / 100;
    let finalReceiptUrl = input.receiptDataUrl;

    if (backendMode === 'supabase' && supabase) {
      // Prevent duplicate non-rejected GCash Reference IDs across the table
      const { data: existingRef } = await supabase
        .from('sanicare_topups')
        .select('id, status')
        .eq('transaction_id', cleanRef)
        .neq('status', 'rejected')
        .limit(1);

      if (existingRef && existingRef.length > 0) {
        return { ok: false, error: 'This 13-digit GCash Reference ID was already submitted.' };
      }

      finalReceiptUrl = await uploadReceiptImage({
        file: input.receiptFile,
        dataUrl: input.receiptDataUrl,
        fileName: input.receiptFileName,
        userId: currentUser.id,
      });
    } else {
      const dup = localDb.topUps.some(
        (t) => t.transactionId === cleanRef && t.status !== 'rejected',
      );
      if (dup) {
        return { ok: false, error: 'This 13-digit GCash Reference ID was already submitted.' };
      }
    }

    const request: TopUpRequest = {
      id: makeId('top'),
      userId: currentUser.id,
      userName: currentUser.fullName,
      userIdentifier: currentUser.identifier,
      mobileNumber: currentUser.mobileNumber,
      rfidUid: currentUser.rfidUid,
      amount: cleanAmount,
      transactionId: cleanRef,
      receiptDataUrl: finalReceiptUrl,
      receiptFileName: input.receiptFileName || 'gcash_receipt.png',
      status: 'pending',
      submittedAt: nowIso,
    };

    const log: ActivityLog = {
      id: makeId('log'),
      timestamp: nowIso,
      type: 'topup_request',
      userId: currentUser.id,
      userName: currentUser.fullName,
      rfidUid: currentUser.rfidUid,
      amount: cleanAmount,
      transactionId: cleanRef,
      details: `Submitted GCash top-up request (₱${cleanAmount.toFixed(2)}, Ref: ${cleanRef}).`,
    };

    if (backendMode === 'supabase' && supabase) {
      const { error: tErr } = await supabase.from('sanicare_topups').insert({
        id: request.id,
        user_id: request.userId,
        user_name: request.userName,
        user_identifier: request.userIdentifier,
        mobile_number: request.mobileNumber,
        rfid_uid: request.rfidUid,
        amount: request.amount,
        transaction_id: request.transactionId,
        receipt_url: request.receiptDataUrl,
        receipt_file_name: request.receiptFileName,
        status: 'pending',
        submitted_at: nowIso,
      });

      if (tErr) return { ok: false, error: tErr.message };

      await supabase.from('sanicare_logs').insert({
        id: log.id,
        timestamp: log.timestamp,
        type: 'topup_request',
        user_id: log.userId,
        user_name: log.userName,
        rfid_uid: log.rfidUid,
        amount: log.amount,
        transaction_id: log.transactionId,
        details: log.details,
      });

      await refreshData();
      return { ok: true, data: request };
    }

    const updatedDb: LocalDbState = {
      ...localDb,
      topUps: [request, ...localDb.topUps],
      logs: [log, ...localDb.logs],
    };
    setLocalDb(updatedDb);
    applyLocalScopedState(updatedDb, sessionRef.current);
    return { ok: true, data: request };
  };

  // STRICT ATOMIC RPC APPROVAL: never manually update `credit` from the client in Supabase mode
  const approveTopUp: StoreContextValue['approveTopUp'] = async (requestId, adminNote) => {
    if (!currentUser || currentUser.role !== 'admin') {
      return { ok: false, error: 'Admin privileges required.' };
    }

    const note = adminNote?.trim() || 'Verified GCash receipt and credited to RFID.';

    if (backendMode === 'supabase' && supabase) {
      const { data, error } = await supabase.rpc('approve_gcash_topup', {
        p_request_id: requestId,
        p_admin_identifier: currentUser.identifier,
        p_admin_note: note,
      });

      if (error) return { ok: false, error: error.message };
      const payload = data as { ok: boolean; error?: string } | null;
      if (payload && !payload.ok) {
        return { ok: false, error: payload.error ?? 'RPC approval failed.' };
      }
      await refreshData();
      return { ok: true };
    }

    const req = localDb.topUps.find((t) => t.id === requestId);
    if (!req || req.status !== 'pending') return { ok: false, error: 'Request not pending.' };
    const target = localDb.users.find((u) => u.id === req.userId);
    if (!target) return { ok: false, error: 'User not found.' };

    const newBalance = Math.round((target.credit + req.amount) * 100) / 100;
    const nowIso = new Date().toISOString();
    const log: ActivityLog = {
      id: makeId('log'),
      timestamp: nowIso,
      type: 'topup_approved',
      userId: target.id,
      userName: target.fullName,
      rfidUid: target.rfidUid,
      amount: req.amount,
      balanceAfter: newBalance,
      transactionId: req.transactionId,
      details: `GCash top-up approved by ${currentUser.identifier} (Ref: ${req.transactionId}). Credited ₱${req.amount.toFixed(2)}.`,
    };

    const updatedDb: LocalDbState = {
      ...localDb,
      users: localDb.users.map((u) => (u.id === target.id ? { ...u, credit: newBalance } : u)),
      topUps: localDb.topUps.map((t) =>
        t.id === requestId
          ? {
              ...t,
              status: 'approved',
              reviewedAt: nowIso,
              reviewedBy: currentUser.identifier,
              adminNote: note,
            }
          : t,
      ),
      logs: [log, ...localDb.logs],
    };
    setLocalDb(updatedDb);
    applyLocalScopedState(updatedDb, sessionRef.current);
    return { ok: true };
  };

  const rejectTopUp: StoreContextValue['rejectTopUp'] = async (requestId, adminNote) => {
    if (!currentUser || currentUser.role !== 'admin') {
      return { ok: false, error: 'Admin privileges required.' };
    }
    const req = topUps.find((t) => t.id === requestId);
    if (!req || req.status !== 'pending') {
      return { ok: false, error: 'Pending top-up request not found.' };
    }

    const reason = adminNote.trim() || 'GCash receipt or Reference ID could not be verified.';
    const nowIso = new Date().toISOString();
    const log: ActivityLog = {
      id: makeId('log'),
      timestamp: nowIso,
      type: 'topup_rejected',
      userId: req.userId,
      userName: req.userName,
      rfidUid: req.rfidUid,
      amount: req.amount,
      transactionId: req.transactionId,
      details: `GCash top-up rejected by ${currentUser.identifier} (Ref: ${req.transactionId}). Reason: ${reason}`,
    };

    if (backendMode === 'supabase' && supabase) {
      const { error } = await supabase
        .from('sanicare_topups')
        .update({
          status: 'rejected',
          reviewed_at: nowIso,
          reviewed_by: currentUser.identifier,
          admin_note: reason,
        })
        .eq('id', requestId);

      if (error) return { ok: false, error: error.message };

      await supabase.from('sanicare_logs').insert({
        id: log.id,
        timestamp: log.timestamp,
        type: 'topup_rejected',
        user_id: log.userId,
        user_name: log.userName,
        rfid_uid: log.rfidUid,
        amount: log.amount,
        transaction_id: log.transactionId,
        details: log.details,
      });

      await refreshData();
      return { ok: true };
    }

    const updatedDb: LocalDbState = {
      ...localDb,
      topUps: localDb.topUps.map((t) =>
        t.id === requestId
          ? {
              ...t,
              status: 'rejected',
              reviewedAt: nowIso,
              reviewedBy: currentUser.identifier,
              adminNote: reason,
            }
          : t,
      ),
      logs: [log, ...localDb.logs],
    };
    setLocalDb(updatedDb);
    applyLocalScopedState(updatedDb, sessionRef.current);
    return { ok: true };
  };

  // STRICT ATOMIC RPC DISPENSE: calls `dispense_vendo_item` RPC, never client-side math in Supabase mode
  const dispenseItem: StoreContextValue['dispenseItem'] = async (rfidUid, productId) => {
    const cleanUid = normalizeRfid(rfidUid);
    if (!isValidRfidUid(cleanUid)) {
      return { ok: false, error: 'Invalid RFID format. Expected colon-hex (e.g. E4:7A:2B:91).' };
    }

    if (backendMode === 'supabase' && supabase) {
      const { data, error } = await supabase.rpc('dispense_vendo_item', {
        p_rfid_uid: cleanUid,
        p_product_id: productId,
      });

      if (error) return { ok: false, error: error.message };

      const payload = data as {
        ok: boolean;
        error?: string;
        log_id?: string;
        balance_after?: number;
        slot?: string;
        item_name?: string;
        price?: number;
      } | null;

      await refreshData();

      if (!payload || !payload.ok) {
        return { ok: false, error: payload?.error ?? 'Dispense failed.' };
      }

      return {
        ok: true,
        data: {
          itemName: payload.item_name ?? 'Item',
          slot: payload.slot ?? '',
          price: Number(payload.price ?? 0),
          balanceAfter: Number(payload.balance_after ?? 0),
          logId: payload.log_id ?? makeId('log'),
        },
      };
    }

    // Offline local fallback
    const user = localDb.users.find((u) => normalizeRfid(u.rfidUid) === cleanUid);
    if (!user) {
      const updatedDb: LocalDbState = {
        ...localDb,
        telemetry: {
          ...localDb.telemetry,
          lastScannedUid: cleanUid,
          lastScannedAt: new Date().toISOString(),
        },
      };
      setLocalDb(updatedDb);
      applyLocalScopedState(updatedDb, sessionRef.current);
      return {
        ok: false,
        error: `Unrecognized RFID card (${cleanUid}). Captured on SC-VENDO-01 for admin registration.`,
      };
    }
    if (user.status === 'locked') {
      return { ok: false, error: 'This RFID card is locked. Unlock it first.' };
    }
    const product = localDb.products.find((p) => p.id === productId || p.slot === productId);
    if (!product || !product.active) {
      return { ok: false, error: 'Selected vending slot is unavailable.' };
    }
    if (product.stock <= 0) {
      return { ok: false, error: `${product.name} (Slot ${product.slot}) is out of stock.` };
    }
    if (user.credit < product.price) {
      return {
        ok: false,
        error: `Insufficient credit (Balance: ₱${user.credit.toFixed(2)}, Item: ₱${product.price.toFixed(2)}).`,
      };
    }

    const balanceAfter = Math.round((user.credit - product.price) * 100) / 100;
    const logId = makeId('log');
    const log: ActivityLog = {
      id: logId,
      timestamp: new Date().toISOString(),
      type: 'dispense',
      userId: user.id,
      userName: user.fullName,
      rfidUid: user.rfidUid,
      amount: -product.price,
      balanceAfter,
      itemName: product.name,
      slot: product.slot,
      details: `Dispensed ${product.name} (Slot ${product.slot}) for ₱${product.price.toFixed(2)}.`,
    };

    const updatedDb: LocalDbState = {
      ...localDb,
      users: localDb.users.map((u) => (u.id === user.id ? { ...u, credit: balanceAfter } : u)),
      products: localDb.products.map((p) =>
        p.id === product.id ? { ...p, stock: p.stock - 1 } : p,
      ),
      logs: [log, ...localDb.logs],
    };
    setLocalDb(updatedDb);
    applyLocalScopedState(updatedDb, sessionRef.current);
    return {
      ok: true,
      data: {
        itemName: product.name,
        slot: product.slot,
        price: product.price,
        balanceAfter,
        logId,
      },
    };
  };

  const adjustUserCredit: StoreContextValue['adjustUserCredit'] = async (userId, delta, reason) => {
    if (!currentUser || currentUser.role !== 'admin') {
      return { ok: false, error: 'Admin privileges required.' };
    }
    const target = users.find((u) => u.id === userId);
    if (!target) return { ok: false, error: 'User not found.' };
    if (!Number.isFinite(delta) || delta === 0) {
      return { ok: false, error: 'Enter a non-zero adjustment amount.' };
    }

    const nextCredit = Math.max(0, Math.round((target.credit + delta) * 100) / 100);
    const sign = delta > 0 ? `+₱${delta.toFixed(2)}` : `-₱${Math.abs(delta).toFixed(2)}`;
    const nowIso = new Date().toISOString();
    const log: ActivityLog = {
      id: makeId('log'),
      timestamp: nowIso,
      type: 'credit_adjust',
      userId: target.id,
      userName: target.fullName,
      rfidUid: target.rfidUid,
      amount: delta,
      balanceAfter: nextCredit,
      details: `Admin (${currentUser.identifier}) credit adjustment (${sign}): ${reason.trim() || 'Manual adjustment'}.`,
    };

    if (backendMode === 'supabase' && supabase) {
      const { error } = await supabase
        .from('sanicare_users')
        .update({ credit: nextCredit })
        .eq('id', userId);
      if (error) return { ok: false, error: error.message };

      await supabase.from('sanicare_logs').insert({
        id: log.id,
        timestamp: log.timestamp,
        type: 'credit_adjust',
        user_id: log.userId,
        user_name: log.userName,
        rfid_uid: log.rfidUid,
        amount: log.amount,
        balance_after: log.balanceAfter,
        details: log.details,
      });

      await refreshData();
      return { ok: true };
    }

    const updatedDb: LocalDbState = {
      ...localDb,
      users: localDb.users.map((u) => (u.id === userId ? { ...u, credit: nextCredit } : u)),
      logs: [log, ...localDb.logs],
    };
    setLocalDb(updatedDb);
    applyLocalScopedState(updatedDb, sessionRef.current);
    return { ok: true };
  };

  const toggleUserCardStatus: StoreContextValue['toggleUserCardStatus'] = async (userId) => {
    if (!currentUser) return { ok: false, error: 'Sign in required.' };
    // Strict RBAC: members can ONLY toggle their own RFID card
    if (currentUser.role !== 'admin' && currentUser.id !== userId) {
      return { ok: false, error: 'Unauthorized.' };
    }

    const target = currentUser.id === userId ? currentUser : users.find((u) => u.id === userId);
    if (!target) return { ok: false, error: 'User not found.' };

    const nextStatus = target.status === 'active' ? 'locked' : 'active';
    const nowIso = new Date().toISOString();
    const actor = currentUser.role === 'admin' ? `Admin (${currentUser.identifier})` : 'Member';
    const log: ActivityLog = {
      id: makeId('log'),
      timestamp: nowIso,
      type: 'card_status',
      userId: target.id,
      userName: target.fullName,
      rfidUid: target.rfidUid,
      details: `${actor} set RFID ${target.rfidUid} status to ${nextStatus.toUpperCase()}.`,
    };

    if (backendMode === 'supabase' && supabase) {
      const { error } = await supabase
        .from('sanicare_users')
        .update({ status: nextStatus })
        .eq('id', userId);
      if (error) return { ok: false, error: error.message };

      await supabase.from('sanicare_logs').insert({
        id: log.id,
        timestamp: log.timestamp,
        type: 'card_status',
        user_id: log.userId,
        user_name: log.userName,
        rfid_uid: log.rfidUid,
        details: log.details,
      });

      await refreshData();
      return { ok: true };
    }

    const updatedDb: LocalDbState = {
      ...localDb,
      users: localDb.users.map((u) => (u.id === userId ? { ...u, status: nextStatus } : u)),
      logs: [log, ...localDb.logs],
    };
    setLocalDb(updatedDb);
    applyLocalScopedState(updatedDb, sessionRef.current);
    return { ok: true };
  };

  const updateUserProfile: StoreContextValue['updateUserProfile'] = async (userId, patch) => {
    if (!currentUser) return { ok: false, error: 'Sign in required.' };
    if (currentUser.role !== 'admin' && currentUser.id !== userId) {
      return { ok: false, error: 'Unauthorized.' };
    }

    const target = currentUser.id === userId ? currentUser : users.find((u) => u.id === userId);
    if (!target) return { ok: false, error: 'User not found.' };

    const nextIdentifier = patch.identifier?.trim() ?? target.identifier;
    const nextRfid = patch.rfidUid ? normalizeRfid(patch.rfidUid) : target.rfidUid;

    if (!isValidRfidUid(nextRfid)) {
      return { ok: false, error: 'RFID UID must be uppercase colon-hex (e.g. E4:7A:2B:91).' };
    }

    if (backendMode === 'supabase' && supabase) {
      const dbPatch: Record<string, string> = {
        full_name: patch.fullName?.trim() || target.fullName,
        identifier: nextIdentifier,
        mobile_number: patch.mobileNumber?.trim() || target.mobileNumber,
        rfid_uid: nextRfid,
      };
      if (patch.password) dbPatch.password = patch.password;

      const { error } = await supabase.from('sanicare_users').update(dbPatch).eq('id', userId);
      if (error) {
        if (error.code === '23505') {
          return { ok: false, error: 'Email/username or RFID UID is already in use.' };
        }
        return { ok: false, error: error.message };
      }

      await refreshData();
      return { ok: true };
    }

    const updatedDb: LocalDbState = {
      ...localDb,
      users: localDb.users.map((u) =>
        u.id === userId
          ? {
              ...u,
              ...patch,
              fullName: patch.fullName?.trim() || u.fullName,
              identifier: nextIdentifier,
              mobileNumber: patch.mobileNumber?.trim() || u.mobileNumber,
              rfidUid: nextRfid,
            }
          : u,
      ),
    };
    setLocalDb(updatedDb);
    applyLocalScopedState(updatedDb, sessionRef.current);
    return { ok: true };
  };

  const updateProduct: StoreContextValue['updateProduct'] = async (productId, patch) => {
    if (!currentUser || currentUser.role !== 'admin') {
      return { ok: false, error: 'Admin privileges required.' };
    }

    if (backendMode === 'supabase' && supabase) {
      const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (patch.name !== undefined) dbPatch.name = patch.name;
      if (patch.price !== undefined) dbPatch.price = patch.price;
      if (patch.stock !== undefined) dbPatch.stock = patch.stock;
      if (patch.maxStock !== undefined) dbPatch.max_stock = patch.maxStock;
      if (patch.unit !== undefined) dbPatch.unit = patch.unit;
      if (patch.description !== undefined) dbPatch.description = patch.description;
      if (patch.active !== undefined) dbPatch.active = patch.active;

      const { error } = await supabase
        .from('sanicare_products')
        .update(dbPatch)
        .eq('id', productId);
      if (error) return { ok: false, error: error.message };
      await refreshData();
      return { ok: true };
    }

    const updatedDb: LocalDbState = {
      ...localDb,
      products: localDb.products.map((p) => (p.id === productId ? { ...p, ...patch } : p)),
    };
    setLocalDb(updatedDb);
    applyLocalScopedState(updatedDb, sessionRef.current);
    return { ok: true };
  };

  const restockProduct: StoreContextValue['restockProduct'] = async (productId, addQty) => {
    const product = products.find((p) => p.id === productId);
    if (!product) return { ok: false, error: 'Slot not found.' };
    const nextStock = Math.min(product.maxStock, Math.max(0, product.stock + addQty));
    return updateProduct(productId, { stock: nextStock });
  };

  const resetDemoData = () => {
    const fresh: LocalDbState = {
      users: SEED_USERS,
      products: SEED_PRODUCTS,
      topUps: SEED_TOPUPS,
      logs: SEED_LOGS,
      telemetry: INITIAL_TELEMETRY,
    };
    setLocalDb(fresh);
    applyLocalScopedState(fresh, sessionRef.current);
    try {
      localStorage.removeItem(LOCAL_CACHE_KEY);
    } catch {
      // ignore
    }
  };

  const value: StoreContextValue = {
    session,
    currentUser,
    sessionReady,
    users,
    products,
    topUps,
    logs,
    telemetry,
    pendingTopUpCount,
    backendMode,
    syncStatus,
    syncError,
    refreshData,
    clearLastScannedUid,
    registerUser,
    login,
    logout,
    submitGcashTopUp,
    approveTopUp,
    rejectTopUp,
    dispenseItem,
    adjustUserCredit,
    toggleUserCardStatus,
    updateUserProfile,
    updateProduct,
    restockProduct,
    resetDemoData,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}
