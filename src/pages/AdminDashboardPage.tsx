import React, { useMemo, useState } from 'react';
import {
  ActivityIcon,
  AlertTriangleIcon,
  BarChartIcon,
  BrandLogo,
  CheckCircleIcon,
  ClockIcon,
  CpuIcon,
  DownloadIcon,
  EyeIcon,
  LockIcon,
  PackageIcon,
  PlusIcon,
  ProductGlyph,
  ReceiptIcon,
  RefreshIcon,
  SearchIcon,
  ShieldCheckIcon,
  UnlockIcon,
  UsersIcon,
  WifiRfidIcon,
  XCircleIcon,
} from '../components/Icons';
import { useStore } from '../context/useStore';
import type { Product, TopUpRequest, User } from '../types';
import {
  formatDateTime,
  formatPeso,
  formatRelativeTime,
  generateRandomRfidUid,
  normalizeRfid,
} from '../utils/format';

type AdminTab = 'overview' | 'gcash' | 'users' | 'inventory' | 'logs';

export function AdminDashboardPage() {
  const {
    users,
    products,
    topUps,
    logs,
    telemetry,
    currentUser,
    pendingTopUpCount,
    backendMode,
    syncStatus,
    syncError,
    refreshData,
    clearLastScannedUid,
    registerUser,
    approveTopUp,
    rejectTopUp,
    dispenseItem,
    adjustUserCredit,
    toggleUserCardStatus,
    updateUserProfile,
    updateProduct,
    restockProduct,
    resetDemoData,
  } = useStore();

  const [tab, setTab] = useState<AdminTab>('overview');
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // GCash verification queue
  const [gcashFilter, setGcashFilter] = useState<'pending' | 'approved' | 'rejected' | 'all'>(
    'pending',
  );
  const [gcashSearch, setGcashSearch] = useState('');
  const [reviewingReq, setReviewingReq] = useState<TopUpRequest | null>(null);
  const [reviewNote, setReviewNote] = useState('');
  const [processingReq, setProcessingReq] = useState(false);

  // User management
  const [userSearch, setUserSearch] = useState('');
  const [showAddUser, setShowAddUser] = useState(false);
  const [newUserName, setNewUserName] = useState('');
  const [newUserId, setNewUserId] = useState('');
  const [newUserMobile, setNewUserMobile] = useState('');
  const [newUserRfid, setNewUserRfid] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('password123');
  const [newUserCredit, setNewUserCredit] = useState('0');
  const [adjustingUser, setAdjustingUser] = useState<User | null>(null);
  const [adjustDelta, setAdjustDelta] = useState('20');
  const [adjustReason, setAdjustReason] = useState('Counter cash top-up');
  const [editingRfidUser, setEditingRfidUser] = useState<User | null>(null);
  const [newRfidValue, setNewRfidValue] = useState('');
  const [viewingUserLogs, setViewingUserLogs] = useState<User | null>(null);

  // Inventory & RPC Dispense Test
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [testRfid, setTestRfid] = useState('E4:7A:2B:91');
  const [testSlotId, setTestSlotId] = useState('prod-a1');
  const [testingDispense, setTestingDispense] = useState(false);

  // Global Audit Ledger
  const [logSearch, setLogSearch] = useState('');
  const [logTypeFilter, setLogTypeFilter] = useState<string>('all');

  const notify = (type: 'ok' | 'err', msg: string) => {
    setToast({ type, msg });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 5000);
  };

  // KPI calculations directly from `sanicare_logs` & `sanicare_topups`
  const members = useMemo(() => users.filter((u) => u.role === 'user'), [users]);

  const dispenseLogs = useMemo(() => logs.filter((l) => l.type === 'dispense'), [logs]);

  const totalRevenue = useMemo(
    () => dispenseLogs.reduce((sum, l) => sum + Math.abs(l.amount ?? 0), 0),
    [dispenseLogs],
  );

  const todaySales = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayItems = dispenseLogs.filter((l) => new Date(l.timestamp) >= startOfToday);
    return {
      count: todayItems.length,
      revenue: todayItems.reduce((sum, l) => sum + Math.abs(l.amount ?? 0), 0),
    };
  }, [dispenseLogs]);

  const approvedGcashTotal = useMemo(
    () =>
      topUps
        .filter((t) => t.status === 'approved')
        .reduce((sum, t) => sum + t.amount, 0),
    [topUps],
  );

  const dailySales7d = useMemo(() => {
    const days: { key: string; label: string; revenue: number; count: number }[] = [];
    const base = new Date();
    base.setHours(0, 0, 0, 0);
    for (let offset = 6; offset >= 0; offset--) {
      const d = new Date(base);
      d.setDate(base.getDate() - offset);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
        d.getDate(),
      ).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-PH', { weekday: 'short' });
      days.push({ key, label, revenue: 0, count: 0 });
    }
    const byKey = new Map(days.map((d) => [d.key, d]));
    dispenseLogs.forEach((l) => {
      const dt = new Date(l.timestamp);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(
        dt.getDate(),
      ).padStart(2, '0')}`;
      const bucket = byKey.get(key);
      if (bucket) {
        bucket.revenue += Math.abs(l.amount ?? 0);
        bucket.count += 1;
      }
    });
    const maxRev = Math.max(20, ...days.map((d) => d.revenue));
    return days.map((d) => ({
      ...d,
      pct: d.revenue > 0 ? Math.max(12, Math.round((d.revenue / maxRev) * 100)) : 0,
    }));
  }, [dispenseLogs]);

  const inventoryStats = useMemo(() => {
    const totalUnits = products.reduce((sum, p) => sum + p.stock, 0);
    const totalCapacity = products.reduce((sum, p) => sum + p.maxStock, 0);
    const stockValue = products.reduce((sum, p) => sum + p.stock * p.price, 0);
    return { totalUnits, totalCapacity, stockValue };
  }, [products]);

  const pendingTopUpTotal = useMemo(
    () =>
      topUps
        .filter((t) => t.status === 'pending')
        .reduce((sum, t) => sum + t.amount, 0),
    [topUps],
  );

  const totalMemberCredit = useMemo(
    () => members.reduce((sum, u) => sum + u.credit, 0),
    [members],
  );

  const lowStockProducts = useMemo(
    () => products.filter((p) => p.active && p.stock <= 5),
    [products],
  );

  const slotBreakdown = useMemo(() => {
    const items = products.map((p) => {
      const slotDispenses = dispenseLogs.filter(
        (l) => l.slot === p.slot || l.itemName === p.name,
      );
      const value = slotDispenses.reduce((sum, l) => sum + Math.abs(l.amount ?? p.price), 0);
      return {
        label: `Slot ${p.slot} — ${p.name}`,
        count: slotDispenses.length,
        value,
      };
    });
    const maxVal = Math.max(20, ...items.map((i) => i.value));
    return items.map((i) => ({
      ...i,
      pct: Math.round((i.value / maxVal) * 100),
    }));
  }, [products, dispenseLogs]);

  const filteredTopUps = useMemo(() => {
    const q = gcashSearch.trim().toLowerCase();
    const qRfid = normalizeRfid(gcashSearch);
    return topUps.filter((t) => {
      if (gcashFilter !== 'all' && t.status !== gcashFilter) return false;
      if (!q) return true;
      return (
        t.transactionId.toLowerCase().includes(q) ||
        t.userName.toLowerCase().includes(q) ||
        t.userIdentifier.toLowerCase().includes(q) ||
        t.rfidUid.includes(qRfid)
      );
    });
  }, [topUps, gcashFilter, gcashSearch]);

  const filteredMembers = useMemo(() => {
    const q = userSearch.trim().toLowerCase();
    const qRfid = normalizeRfid(userSearch);
    return members.filter((u) => {
      if (!q) return true;
      return (
        u.fullName.toLowerCase().includes(q) ||
        u.identifier.toLowerCase().includes(q) ||
        u.mobileNumber.toLowerCase().includes(q) ||
        u.rfidUid.includes(qRfid)
      );
    });
  }, [members, userSearch]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    const qRfid = normalizeRfid(logSearch);
    return logs.filter((l) => {
      if (logTypeFilter !== 'all' && l.type !== logTypeFilter) return false;
      if (!q) return true;
      return (
        l.userName.toLowerCase().includes(q) ||
        l.details.toLowerCase().includes(q) ||
        l.rfidUid.includes(qRfid) ||
        (l.transactionId ?? '').toLowerCase().includes(q)
      );
    });
  }, [logs, logSearch, logTypeFilter]);

  if (!currentUser || currentUser.role !== 'admin') {
    return null;
  }

  const openRegisterUserModal = (prefillUid?: string | null) => {
    setNewUserName('');
    setNewUserId('');
    setNewUserMobile('');
    setNewUserRfid(prefillUid ? normalizeRfid(prefillUid) : telemetry.lastScannedUid ?? '');
    setNewUserPassword('password123');
    setNewUserCredit('0');
    setShowAddUser(true);
  };

  // Atomic RPC Approval (`approve_gcash_topup`)
  const handleApprove = async (req: TopUpRequest, note?: string) => {
    setProcessingReq(true);
    const res = await approveTopUp(req.id, note);
    setProcessingReq(false);
    if (!res.ok) {
      notify('err', res.error ?? 'RPC approval failed.');
      return;
    }
    notify(
      'ok',
      `Approved ${formatPeso(req.amount)} via approve_gcash_topup RPC for ${req.userName} (${req.rfidUid}).`,
    );
    setReviewingReq(null);
    setReviewNote('');
  };

  const handleReject = async (req: TopUpRequest) => {
    setProcessingReq(true);
    const res = await rejectTopUp(
      req.id,
      reviewNote.trim() || 'GCash receipt or 13-digit Reference ID could not be verified.',
    );
    setProcessingReq(false);
    if (!res.ok) {
      notify('err', res.error ?? 'Rejection failed.');
      return;
    }
    notify('ok', `Rejected GCash request ${req.transactionId} and logged to audit ledger.`);
    setReviewingReq(null);
    setReviewNote('');
  };

  const handleAdminCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await registerUser(
      {
        fullName: newUserName,
        identifier: newUserId,
        mobileNumber: newUserMobile,
        rfidUid: normalizeRfid(newUserRfid),
        password: newUserPassword,
        initialCredit: Number(newUserCredit) || 0,
      },
      { autoSignIn: false },
    );
    if (!res.ok || !res.data) {
      notify('err', res.error ?? 'Could not register RFID user.');
      return;
    }
    notify('ok', `Registered ${res.data.fullName} with RFID ${res.data.rfidUid}.`);
    setShowAddUser(false);
  };

  const handleAdjustCreditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustingUser) return;
    const res = await adjustUserCredit(adjustingUser.id, Number(adjustDelta), adjustReason);
    if (!res.ok) {
      notify('err', res.error ?? 'Adjustment failed.');
      return;
    }
    notify('ok', `Logged credit adjustment for ${adjustingUser.fullName}.`);
    setAdjustingUser(null);
  };

  const handleRfidUpdateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingRfidUser) return;
    const cleanUid = normalizeRfid(newRfidValue);
    const res = await updateUserProfile(editingRfidUser.id, { rfidUid: cleanUid });
    if (!res.ok) {
      notify('err', res.error ?? 'Could not update RFID UID.');
      return;
    }
    notify('ok', `Updated RFID UID for ${editingRfidUser.fullName} to ${cleanUid}.`);
    setEditingRfidUser(null);
  };

  const handleSaveProductEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProduct) return;
    const res = await updateProduct(editingProduct.id, {
      name: editingProduct.name,
      price: Number(editingProduct.price),
      maxStock: Number(editingProduct.maxStock),
      stock: Math.min(Number(editingProduct.stock), Number(editingProduct.maxStock)),
      unit: editingProduct.unit,
      description: editingProduct.description,
      active: editingProduct.active,
    });
    if (!res.ok) {
      notify('err', res.error ?? 'Could not save slot.');
      return;
    }
    notify('ok', `Updated Slot ${editingProduct.slot} (${editingProduct.name}).`);
    setEditingProduct(null);
  };

  const handleAdminTestDispense = async (e: React.FormEvent) => {
    e.preventDefault();
    setTestingDispense(true);
    const cleanUid = normalizeRfid(testRfid);
    setTestRfid(cleanUid);
    const res = await dispenseItem(cleanUid, testSlotId);
    setTestingDispense(false);
    if (!res.ok || !res.data) {
      notify('err', res.error ?? 'Dispense RPC rejected.');
      return;
    }
    notify(
      'ok',
      `RPC dispensed ${res.data.itemName} (Slot ${res.data.slot}) for ${formatPeso(res.data.price)}. New balance: ${formatPeso(res.data.balanceAfter)}.`,
    );
  };

  const handleExportSalesCsv = () => {
    const headers = ['Date & Time', 'Slot', 'Item', 'Price (PHP)', 'Member', 'RFID UID'];
    const rows = dispenseLogs.map((l) => [
      l.timestamp,
      l.slot ?? '',
      `"${(l.itemName ?? '').replace(/"/g, '""')}"`,
      Math.abs(l.amount ?? 0).toFixed(2),
      `"${l.userName.replace(/"/g, '""')}"`,
      l.rfidUid,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sanicare_sales_report_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('ok', `Exported ${dispenseLogs.length} sales records to CSV.`);
  };

  const handleExportLogsCsv = () => {
    const headers = [
      'Timestamp',
      'Type',
      'User',
      'RFID UID',
      'Amount',
      'Balance After',
      'Ref/Slot',
      'Details',
    ];
    const rows = filteredLogs.map((l) => [
      l.timestamp,
      l.type,
      `"${l.userName.replace(/"/g, '""')}"`,
      l.rfidUid,
      l.amount ?? '',
      l.balanceAfter ?? '',
      l.transactionId ?? l.slot ?? '',
      `"${l.details.replace(/"/g, '""')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sanicare_audit_logs_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify('ok', `Exported ${filteredLogs.length} audit log records.`);
  };

  return (
    <div className="admin-layout">
      {/* Admin-Only Sidebar */}
      <aside className="admin-sidebar">
        <div className="admin-sidebar-head">
          <BrandLogo size={38} />
          <div>
            <strong>SaniCare Admin</strong>
            <span>{telemetry.machineId}</span>
          </div>
        </div>

        <nav className="admin-nav">
          <button
            type="button"
            className={`admin-nav-btn ${tab === 'overview' ? 'active' : ''}`}
            onClick={() => setTab('overview')}
          >
            <BarChartIcon size={16} />
            <span>Sales &amp; Telemetry</span>
          </button>

          <button
            type="button"
            className={`admin-nav-btn ${tab === 'gcash' ? 'active' : ''}`}
            onClick={() => setTab('gcash')}
          >
            <ReceiptIcon size={16} />
            <span>GCash Verification</span>
            {pendingTopUpCount > 0 && <span className="nav-badge">{pendingTopUpCount}</span>}
          </button>

          <button
            type="button"
            className={`admin-nav-btn ${tab === 'inventory' ? 'active' : ''}`}
            onClick={() => setTab('inventory')}
          >
            <PackageIcon size={16} />
            <span>Slot &amp; Inventory</span>
            {lowStockProducts.length > 0 && (
              <span className="nav-badge warn">{lowStockProducts.length}</span>
            )}
          </button>

          <button
            type="button"
            className={`admin-nav-btn ${tab === 'users' ? 'active' : ''}`}
            onClick={() => setTab('users')}
          >
            <UsersIcon size={16} />
            <span>RFID Users</span>
          </button>

          <button
            type="button"
            className={`admin-nav-btn ${tab === 'logs' ? 'active' : ''}`}
            onClick={() => setTab('logs')}
          >
            <ActivityIcon size={16} />
            <span>Global Audit Ledger</span>
          </button>
        </nav>

        <div className="admin-sidebar-footer">
          <div className="telemetry-mini">
            <div className="telemetry-mini-row">
              <span className="status-dot-green" />
              <strong>
                {backendMode === 'supabase' ? 'Supabase Realtime' : 'Local Fallback'}
              </strong>
            </div>
            <span>{telemetry.machineId}</span>
            <span className="tabular">
              {telemetry.temperatureC}°C · {telemetry.humidityPct}% RH
            </span>
          </div>
          <button
            type="button"
            className="btn btn-outline-light btn-xs btn-full mt-2"
            onClick={() => void refreshData()}
          >
            <RefreshIcon size={13} /> Sync Now
          </button>
          {backendMode === 'local' && (
            <button
              type="button"
              className="btn btn-outline-light btn-xs btn-full mt-2"
              onClick={() => {
                if (window.confirm('Reset local demo data?')) resetDemoData();
              }}
            >
              Reset Local Demo
            </button>
          )}
        </div>
      </aside>

      {/* Main Operations Panel */}
      <main className="admin-main">
        {syncStatus === 'schema_missing' && (
          <div
            className="alert alert-info mb-4"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <span>
              <strong>Supabase Schema Needed:</strong> Run <code>supabase/schema.sql</code> in your
              Supabase SQL Editor to activate the <code>sanicare_*</code> tables and RPCs.
            </span>
            <button
              type="button"
              className="btn btn-primary btn-xs"
              onClick={() => void refreshData()}
            >
              Retry Sync
            </button>
          </div>
        )}

        {syncStatus === 'offline' && syncError && (
          <div className="alert alert-danger mb-4">
            <strong>Supabase Offline:</strong> {syncError}
          </div>
        )}

        {/* ESP32 Live Unregistered RFID Capture Banner */}
        {telemetry.lastScannedUid && (
          <div
            className="alert alert-info mb-4"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <span>
              <strong>Unregistered RFID Tapped on {telemetry.machineId}:</strong>{' '}
              <span className="mono-badge">{telemetry.lastScannedUid}</span>
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                type="button"
                className="btn btn-primary btn-xs"
                onClick={() => {
                  setTab('users');
                  openRegisterUserModal(telemetry.lastScannedUid);
                }}
              >
                <PlusIcon size={13} /> Register This Card
              </button>
              <button
                type="button"
                className="btn btn-outline btn-xs"
                onClick={() => void clearLastScannedUid()}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {toast && (
          <div className={`alert ${toast.type === 'ok' ? 'alert-success' : 'alert-danger'} mb-4`}>
            {toast.msg}
          </div>
        )}

        {/* TAB 1: SALES & TELEMETRY */}
        {tab === 'overview' && (
          <div className="admin-section-stack">
            <div className="admin-page-head">
              <div>
                <h1>Sales &amp; Telemetry Overview</h1>
                <p className="muted-sm">
                  {telemetry.location} · Unit <strong>{telemetry.machineId}</strong>
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={handleExportSalesCsv}
                >
                  <DownloadIcon size={14} /> Export Sales CSV
                </button>
                {pendingTopUpCount > 0 && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      setGcashFilter('pending');
                      setTab('gcash');
                    }}
                  >
                    <ReceiptIcon size={14} />
                    Verify {pendingTopUpCount} Pending GCash
                  </button>
                )}
              </div>
            </div>

            <div className="kpi-grid-4">
              <div className="kpi-card">
                <div className="kpi-icon teal">
                  <BarChartIcon size={18} />
                </div>
                <span className="kpi-label">Total Dispense Revenue</span>
                <div className="kpi-value">{formatPeso(totalRevenue)}</div>
                <span className="kpi-sub">Sum of dispense logs</span>
              </div>

              <div className="kpi-card">
                <div className="kpi-icon green">
                  <PackageIcon size={18} />
                </div>
                <span className="kpi-label">Total Dispenses</span>
                <div className="kpi-value">{dispenseLogs.length}</div>
                <span className="kpi-sub">Slot A1 &amp; Slot A2 items</span>
              </div>

              <div className="kpi-card highlight-gcash" onClick={() => setTab('gcash')}>
                <div className="kpi-icon blue">
                  <ReceiptIcon size={18} />
                </div>
                <span className="kpi-label">Pending GCash Top-Ups</span>
                <div className="kpi-value text-teal">{pendingTopUpCount}</div>
                <span className="kpi-sub tabular">{formatPeso(pendingTopUpTotal)} awaiting review</span>
              </div>

              <div className="kpi-card">
                <div className="kpi-icon warn">
                  <AlertTriangleIcon size={18} />
                </div>
                <span className="kpi-label">Active RFID Members</span>
                <div className="kpi-value">{members.length}</div>
                <span className="kpi-sub tabular">
                  {formatPeso(totalMemberCredit)} total credit held
                </span>
              </div>
            </div>

            <div className="overview-grid-2">
              <div className="panel-card">
                <div className="panel-head">
                  <div>
                    <h3>7-Day Sales Performance</h3>
                    <p className="muted-sm">Daily dispense revenue &amp; approved GCash totals</p>
                  </div>
                </div>
                <div className="sales-summary-strip">
                  <div className="sales-stat-mini">
                    <span>Today&apos;s Sales</span>
                    <strong>{formatPeso(todaySales.revenue)}</strong>
                    <span className="muted-xs">{todaySales.count} dispensed</span>
                  </div>
                  <div className="sales-stat-mini">
                    <span>7-Day Sales</span>
                    <strong>
                      {formatPeso(dailySales7d.reduce((sum, d) => sum + d.revenue, 0))}
                    </strong>
                    <span className="muted-xs">
                      {dailySales7d.reduce((sum, d) => sum + d.count, 0)} dispensed
                    </span>
                  </div>
                  <div className="sales-stat-mini">
                    <span>Approved GCash</span>
                    <strong>{formatPeso(approvedGcashTotal)}</strong>
                    <span className="muted-xs">Loaded to RFIDs</span>
                  </div>
                </div>
                <div className="sales-chart-7d" aria-label="7-day daily sales chart">
                  {dailySales7d.map((day) => (
                    <div key={day.key} className="sales-day-col">
                      <span className="sales-day-val">
                        {day.revenue > 0 ? `₱${Math.round(day.revenue)}` : '—'}
                      </span>
                      <div className="sales-day-track">
                        <div className="sales-day-fill" style={{ height: `${day.pct}%` }} />
                      </div>
                      <span className="sales-day-label">{day.label}</span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="panel-card">
                <div className="panel-head">
                  <div>
                    <h3>Revenue by Vendo Slot</h3>
                    <p className="muted-sm">Slot A1 (Sanitary Pouch) vs Slot A2 (Sanitary Pad)</p>
                  </div>
                </div>
                <div className="bar-chart-list">
                  {slotBreakdown.map((item) => (
                    <div key={item.label} className="bar-row">
                      <div className="bar-row-meta">
                        <span>
                          {item.label} <span className="muted-xs">({item.count} dispenses)</span>
                        </span>
                        <strong>{formatPeso(item.value)}</strong>
                      </div>
                      <div className="bar-track">
                        <div className="bar-fill" style={{ width: `${Math.max(6, item.pct)}%` }} />
                      </div>
                    </div>
                  ))}
                </div>

                <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
                  <div className="panel-head" style={{ marginBottom: 10 }}>
                    <div>
                      <h3>Live Machine Telemetry</h3>
                    </div>
                    <span
                      className={`stock-status-badge ${telemetry.online ? 'in-stock' : 'out-stock'}`}
                    >
                      {telemetry.online ? 'Online' : 'Offline'}
                    </span>
                  </div>
                  <div className="telemetry-grid">
                    <div className="tele-item">
                      <CpuIcon size={16} />
                      <div>
                        <span>Unit ID</span>
                        <strong className="mono-sm">{telemetry.machineId}</strong>
                      </div>
                    </div>
                    <div className="tele-item">
                      <ShieldCheckIcon size={16} />
                      <div>
                        <span>RFID Reader</span>
                        <strong>MFRC522 Ready</strong>
                      </div>
                    </div>
                    <div className="tele-item">
                      <ActivityIcon size={16} />
                      <div>
                        <span>Climate &amp; Wi-Fi</span>
                        <strong className="tabular">
                          {telemetry.temperatureC}°C · {telemetry.wifiSignalPct}%
                        </strong>
                      </div>
                    </div>
                    <div className="tele-item">
                      <ClockIcon size={16} />
                      <div>
                        <span>Last Heartbeat</span>
                        <strong>{formatRelativeTime(telemetry.lastHeartbeat)}</strong>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: GCASH VERIFICATION QUEUE */}
        {tab === 'gcash' && (
          <div className="admin-section-stack">
            <div className="admin-page-head">
              <div>
                <h1>GCash Verification Queue</h1>
                <p className="muted-sm">
                  Approve executes atomic <code>approve_gcash_topup</code> RPC; Reject updates
                  status and writes <code>topup_rejected</code> to audit logs.
                </p>
              </div>
            </div>

            <div className="panel-card">
              <div className="toolbar-row">
                <div className="filter-pills">
                  {(['pending', 'approved', 'rejected', 'all'] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      className={`pill-btn ${gcashFilter === status ? 'active' : ''}`}
                      onClick={() => setGcashFilter(status)}
                    >
                      {status.charAt(0).toUpperCase() + status.slice(1)} (
                      {status === 'all'
                        ? topUps.length
                        : topUps.filter((t) => t.status === status).length}
                      )
                    </button>
                  ))}
                </div>
                <div className="search-box">
                  <SearchIcon size={15} />
                  <input
                    type="text"
                    placeholder="Search 13-digit Ref, user, RFID..."
                    value={gcashSearch}
                    onChange={(e) => setGcashSearch(e.target.value)}
                  />
                </div>
              </div>

              {filteredTopUps.length === 0 ? (
                <div className="empty-state">No GCash requests match this filter.</div>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Submitted</th>
                        <th>Member &amp; RFID</th>
                        <th>13-Digit Ref ID</th>
                        <th>Amount</th>
                        <th>Receipt</th>
                        <th>Status</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredTopUps.map((req) => (
                        <tr key={req.id}>
                          <td className="nowrap">{formatDateTime(req.submittedAt)}</td>
                          <td>
                            <strong>{req.userName}</strong>
                            <div className="mono-xs">
                              {req.rfidUid} · {req.mobileNumber}
                            </div>
                          </td>
                          <td className="mono-cell">{req.transactionId}</td>
                          <td className="font-bold">{formatPeso(req.amount)}</td>
                          <td>
                            <button
                              type="button"
                              className="receipt-thumb-btn"
                              onClick={() => {
                                setReviewingReq(req);
                                setReviewNote(req.adminNote ?? '');
                              }}
                            >
                              <img src={req.receiptDataUrl} alt="Receipt" />
                              <span>Preview</span>
                            </button>
                          </td>
                          <td>
                            <span className={`status-pill status-${req.status}`}>
                              {req.status === 'pending' && <ClockIcon size={12} />}
                              {req.status === 'approved' && <CheckCircleIcon size={12} />}
                              {req.status === 'rejected' && <XCircleIcon size={12} />}
                              {req.status}
                            </span>
                          </td>
                          <td>
                            {req.status === 'pending' ? (
                              <div className="action-btn-group">
                                <button
                                  type="button"
                                  className="btn btn-success btn-xs"
                                  disabled={processingReq}
                                  onClick={() => void handleApprove(req)}
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-outline btn-xs"
                                  onClick={() => {
                                    setReviewingReq(req);
                                    setReviewNote('');
                                  }}
                                >
                                  Inspect
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                className="btn btn-ghost btn-xs"
                                onClick={() => {
                                  setReviewingReq(req);
                                  setReviewNote(req.adminNote ?? '');
                                }}
                              >
                                <EyeIcon size={13} /> Details
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3: SLOT & INVENTORY MANAGER */}
        {tab === 'inventory' && (
          <div className="admin-section-stack">
            <div className="admin-page-head">
              <div>
                <h1>Slot &amp; Inventory Manager</h1>
                <p className="muted-sm">
                  Edit price, stock, and active state for Slot A1 (Sanitary Pouch) and Slot A2
                  (Sanitary Pad).
                </p>
              </div>
            </div>

            <div className="sales-summary-strip">
              <div className="sales-stat-mini">
                <span>Total Units in Machine</span>
                <strong>
                  {inventoryStats.totalUnits} / {inventoryStats.totalCapacity}
                </strong>
              </div>
              <div className="sales-stat-mini">
                <span>Remaining Stock Value</span>
                <strong>{formatPeso(inventoryStats.stockValue)}</strong>
              </div>
              <div className="sales-stat-mini">
                <span>Low-Stock Alerts (≤ 5)</span>
                <strong className={lowStockProducts.length > 0 ? 'text-warn' : ''}>
                  {lowStockProducts.length} slot{lowStockProducts.length === 1 ? '' : 's'}
                </strong>
              </div>
            </div>

            <div className="inventory-admin-grid">
              {products.map((p) => {
                const pct = Math.round((p.stock / p.maxStock) * 100);
                const isOut = p.stock === 0;
                const isLow = p.stock > 0 && p.stock <= 5;
                return (
                  <div key={p.id} className={`inv-card ${!p.active ? 'disabled' : ''}`}>
                    <div className="inv-card-top">
                      <span className="slot-badge">SLOT {p.slot}</span>
                      <span
                        className={`stock-status-badge ${
                          !p.active
                            ? 'out-stock'
                            : isOut
                              ? 'out-stock'
                              : isLow
                                ? 'low-stock'
                                : 'in-stock'
                        }`}
                      >
                        {!p.active
                          ? 'Disabled'
                          : isOut
                            ? 'Out of Stock'
                            : isLow
                              ? 'Low Stock'
                              : 'In Stock'}
                      </span>
                    </div>

                    <div className="inv-card-main">
                      <div className="inv-icon-box">
                        <ProductGlyph type={p.iconType} size={22} />
                      </div>
                      <div>
                        <h4>{p.name}</h4>
                        <span className="muted-xs tabular">
                          {p.unit} · <strong>{formatPeso(p.price)}</strong>
                        </span>
                      </div>
                    </div>

                    <div className="stock-meter mt-2">
                      <div className="stock-meter-head">
                        <span>
                          Stock: <strong>{p.stock}</strong> / {p.maxStock}
                        </span>
                        <span>{pct}%</span>
                      </div>
                      <div className="stock-bar">
                        <div
                          className={`stock-fill ${isOut ? 'danger' : isLow ? 'warn' : ''}`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>

                    <div className="inv-card-actions">
                      <button
                        type="button"
                        className="btn btn-outline btn-xs"
                        onClick={() => {
                          void restockProduct(p.id, -1).then((r) => {
                            if (r.ok) notify('ok', `Adjusted -1 from Slot ${p.slot}.`);
                          });
                        }}
                        disabled={p.stock <= 0}
                      >
                        -1
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-xs"
                        onClick={() => {
                          void restockProduct(p.id, 5).then((r) => {
                            if (r.ok) notify('ok', `Restocked +5 to Slot ${p.slot}.`);
                          });
                        }}
                        disabled={p.stock >= p.maxStock}
                      >
                        +5
                      </button>
                      <button
                        type="button"
                        className="btn btn-outline btn-xs"
                        onClick={() => {
                          void restockProduct(p.id, p.maxStock - p.stock).then((r) => {
                            if (r.ok) notify('ok', `Filled Slot ${p.slot} to ${p.maxStock}.`);
                          });
                        }}
                        disabled={p.stock >= p.maxStock}
                      >
                        Fill Max
                      </button>
                      <button
                        type="button"
                        className="btn btn-primary btn-xs"
                        onClick={() => setEditingProduct({ ...p })}
                      >
                        Edit Slot
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Hardware RPC Dispense Tester */}
            <div className="panel-card">
              <div className="panel-head">
                <div>
                  <h3>Test Atomic Dispense RPC</h3>
                  <p className="muted-sm">
                    Calls <code>supabase.rpc(&apos;dispense_vendo_item&apos;)</code> directly (an
                    unregistered UID will populate <code>last_scanned_uid</code> on{' '}
                    {telemetry.machineId}).
                  </p>
                </div>
              </div>
              <form onSubmit={handleAdminTestDispense} className="rpc-test-form">
                <div className="form-group">
                  <label htmlFor="rpc-test-uid">RFID UID (Colon-Hex)</label>
                  <input
                    id="rpc-test-uid"
                    type="text"
                    required
                    className="mono-input"
                    value={testRfid}
                    onChange={(e) => setTestRfid(e.target.value.toUpperCase())}
                    onBlur={() => setTestRfid(normalizeRfid(testRfid))}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="rpc-test-slot">Slot</label>
                  <select
                    id="rpc-test-slot"
                    value={testSlotId}
                    onChange={(e) => setTestSlotId(e.target.value)}
                  >
                    {products.map((p) => (
                      <option key={p.id} value={p.id}>
                        Slot {p.slot} — {p.name} ({formatPeso(p.price)})
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={testingDispense}
                >
                  <CpuIcon size={15} />
                  {testingDispense ? 'Running RPC...' : 'Simulate Tap'}
                </button>
              </form>
            </div>
          </div>
        )}

        {/* TAB 4: RFID USER MANAGEMENT */}
        {tab === 'users' && (
          <div className="admin-section-stack">
            <div className="admin-page-head">
              <div>
                <h1>RFID User Management</h1>
                <p className="muted-sm">
                  Register RFID cards (colon-hex), toggle active/locked status, or issue manual
                  credit adjustments.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <div className="search-box">
                  <SearchIcon size={15} />
                  <input
                    type="text"
                    placeholder="Search user, mobile, RFID..."
                    value={userSearch}
                    onChange={(e) => setUserSearch(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => openRegisterUserModal()}
                >
                  <PlusIcon size={15} /> Register RFID User
                </button>
              </div>
            </div>

            <div className="panel-card">
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Member</th>
                      <th>Mobile</th>
                      <th>RFID UID</th>
                      <th>Credit</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredMembers.map((u) => (
                      <tr key={u.id}>
                        <td>
                          <strong>{u.fullName}</strong>
                          <div className="muted-xs">{u.identifier}</div>
                        </td>
                        <td className="mono-cell">{u.mobileNumber}</td>
                        <td>
                          <span className="mono-badge">{u.rfidUid}</span>
                        </td>
                        <td className="font-bold">{formatPeso(u.credit)}</td>
                        <td>
                          <span
                            className={`status-pill ${
                              u.status === 'active' ? 'status-approved' : 'status-rejected'
                            }`}
                          >
                            {u.status}
                          </span>
                        </td>
                        <td>
                          <div className="action-btn-group">
                            <button
                              type="button"
                              className="btn btn-primary btn-xs"
                              onClick={() => {
                                setAdjustingUser(u);
                                setAdjustDelta('20');
                                setAdjustReason('Counter cash top-up');
                              }}
                            >
                              ± Credit
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline btn-xs"
                              onClick={() => {
                                setEditingRfidUser(u);
                                setNewRfidValue(u.rfidUid);
                              }}
                            >
                              Edit UID
                            </button>
                            <button
                              type="button"
                              className="btn btn-outline btn-xs"
                              onClick={() => {
                                void toggleUserCardStatus(u.id).then((r) => {
                                  if (r.ok) {
                                    notify(
                                      'ok',
                                      `${u.fullName}'s RFID set to ${u.status === 'active' ? 'LOCKED' : 'ACTIVE'}.`,
                                    );
                                  } else {
                                    notify('err', r.error ?? 'Failed.');
                                  }
                                });
                              }}
                              title={u.status === 'active' ? 'Lock RFID' : 'Unlock RFID'}
                            >
                              {u.status === 'active' ? (
                                <LockIcon size={13} />
                              ) : (
                                <UnlockIcon size={13} />
                              )}
                            </button>
                            <button
                              type="button"
                              className="btn btn-ghost btn-xs"
                              onClick={() => setViewingUserLogs(u)}
                            >
                              Logs
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: GLOBAL AUDIT LEDGER */}
        {tab === 'logs' && (
          <div className="admin-section-stack">
            <div className="admin-page-head">
              <div>
                <h1>Global Audit Ledger</h1>
                <p className="muted-sm">
                  All dispenses, GCash top-ups, registrations, credit adjustments, and card status
                  changes across all users.
                </p>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={handleExportLogsCsv}
              >
                <DownloadIcon size={15} /> Export CSV
              </button>
            </div>

            <div className="panel-card">
              <div className="toolbar-row">
                <select
                  className="select-input"
                  style={{ maxWidth: 240 }}
                  value={logTypeFilter}
                  onChange={(e) => setLogTypeFilter(e.target.value)}
                >
                  <option value="all">All Event Types ({logs.length})</option>
                  <option value="dispense">Dispenses</option>
                  <option value="topup_request">GCash Top-Up Requests</option>
                  <option value="topup_approved">GCash Approved</option>
                  <option value="topup_rejected">GCash Rejected</option>
                  <option value="credit_adjust">Manual Credit Adjustments</option>
                  <option value="register">User Registrations</option>
                  <option value="card_status">Card Lock / Unlock</option>
                </select>

                <div className="search-box">
                  <SearchIcon size={15} />
                  <input
                    type="text"
                    placeholder="Filter user, RFID, Ref ID, details..."
                    value={logSearch}
                    onChange={(e) => setLogSearch(e.target.value)}
                  />
                </div>
              </div>

              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Date &amp; Time</th>
                      <th>Event</th>
                      <th>User &amp; RFID</th>
                      <th>Details</th>
                      <th>Amount</th>
                      <th>Balance After</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLogs.map((l) => (
                      <tr key={l.id}>
                        <td className="nowrap">{formatDateTime(l.timestamp)}</td>
                        <td>
                          <span className={`log-badge log-${l.type}`}>
                            {l.type.replace('_', ' ')}
                          </span>
                        </td>
                        <td>
                          <strong>{l.userName}</strong>
                          <div className="mono-xs">{l.rfidUid}</div>
                        </td>
                        <td>{l.details}</td>
                        <td
                          className={`font-bold ${
                            (l.amount ?? 0) > 0
                              ? 'text-green'
                              : (l.amount ?? 0) < 0
                                ? 'text-danger'
                                : ''
                          }`}
                        >
                          {l.amount !== undefined
                            ? `${l.amount > 0 ? '+' : '-'}${formatPeso(Math.abs(l.amount))}`
                            : '—'}
                        </td>
                        <td className="mono-cell">
                          {l.balanceAfter !== undefined ? formatPeso(l.balanceAfter) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* MODAL: GCASH VERIFICATION */}
      {reviewingReq && (
        <div className="modal-backdrop" onClick={() => setReviewingReq(null)}>
          <div className="modal-card modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h3>Verify GCash Receipt</h3>
                <span className="mono-sm">13-Digit Ref: {reviewingReq.transactionId}</span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => setReviewingReq(null)}
              >
                Close ✕
              </button>
            </div>

            <div className="verify-modal-grid">
              <div className="verify-receipt-stage">
                <img src={reviewingReq.receiptDataUrl} alt="GCash Receipt" />
                <span className="muted-xs">{reviewingReq.receiptFileName}</span>
              </div>

              <div className="verify-details-col">
                <div className="verify-info-list">
                  <div>
                    <span>Member</span>
                    <strong>{reviewingReq.userName}</strong>
                  </div>
                  <div>
                    <span>Email / Username</span>
                    <strong>{reviewingReq.userIdentifier}</strong>
                  </div>
                  <div>
                    <span>Mobile</span>
                    <strong className="mono-cell">{reviewingReq.mobileNumber}</strong>
                  </div>
                  <div>
                    <span>RFID UID</span>
                    <span className="mono-badge">{reviewingReq.rfidUid}</span>
                  </div>
                  <div>
                    <span>Reference ID</span>
                    <strong className="mono-cell">{reviewingReq.transactionId}</strong>
                  </div>
                  <div>
                    <span>Credit Amount</span>
                    <strong className="amount-xl tabular">{formatPeso(reviewingReq.amount)}</strong>
                  </div>
                  <div>
                    <span>Status</span>
                    <span className={`status-pill status-${reviewingReq.status}`}>
                      {reviewingReq.status}
                    </span>
                  </div>
                </div>

                {reviewingReq.status === 'pending' ? (
                  <div className="form-stack mt-3">
                    <div className="form-group">
                      <label htmlFor="admin-verify-note">Admin Note / Rejection Reason</label>
                      <textarea
                        id="admin-verify-note"
                        rows={2}
                        placeholder="Optional approval note or rejection reason..."
                        value={reviewNote}
                        onChange={(e) => setReviewNote(e.target.value)}
                      />
                    </div>
                    <div className="modal-action-row">
                      <button
                        type="button"
                        className="btn btn-success btn-full"
                        disabled={processingReq}
                        onClick={() => void handleApprove(reviewingReq, reviewNote)}
                      >
                        <CheckCircleIcon size={15} />
                        Approve ({formatPeso(reviewingReq.amount)})
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-full"
                        disabled={processingReq}
                        onClick={() => void handleReject(reviewingReq)}
                      >
                        <XCircleIcon size={15} />
                        Reject
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="alert alert-info mt-3">
                    <strong>Note:</strong> {reviewingReq.adminNote ?? 'Processed'}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: ADMIN REGISTER NEW RFID USER */}
      {showAddUser && (
        <div className="modal-backdrop" onClick={() => setShowAddUser(false)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h3>Register New RFID User</h3>
                <span className="muted-xs">Colon-formatted MFRC522 hex UID (XX:XX:XX:XX)</span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => setShowAddUser(false)}
              >
                ✕
              </button>
            </div>

            {telemetry.lastScannedUid && (
              <div
                className="alert alert-info mt-3"
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <span>
                  Last ESP32 scan: <strong className="mono-cell">{telemetry.lastScannedUid}</strong>
                </span>
                <button
                  type="button"
                  className="btn btn-primary btn-xs"
                  onClick={() => setNewUserRfid(telemetry.lastScannedUid!)}
                >
                  Auto-Fill
                </button>
              </div>
            )}

            <form className="form-stack mt-3" onSubmit={handleAdminCreateUser}>
              <div className="form-row-2">
                <div className="form-group">
                  <label>Full Name *</label>
                  <input
                    type="text"
                    required
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label>Email or Username *</label>
                  <input
                    type="text"
                    required
                    value={newUserId}
                    onChange={(e) => setNewUserId(e.target.value)}
                  />
                </div>
              </div>
              <div className="form-row-2">
                <div className="form-group">
                  <label>Mobile Number *</label>
                  <input
                    type="tel"
                    required
                    placeholder="0917-123-4567"
                    value={newUserMobile}
                    onChange={(e) => setNewUserMobile(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label>RFID UID (XX:XX:XX:XX) *</label>
                  <div className="input-with-action">
                    <input
                      type="text"
                      required
                      className="mono-input"
                      placeholder="E4:7A:2B:91"
                      value={newUserRfid}
                      onChange={(e) => setNewUserRfid(e.target.value.toUpperCase())}
                      onBlur={() => {
                        if (newUserRfid.trim()) setNewUserRfid(normalizeRfid(newUserRfid));
                      }}
                    />
                    <button
                      type="button"
                      className="input-inline-btn rfid-scan-btn"
                      onClick={() => setNewUserRfid(generateRandomRfidUid())}
                    >
                      <WifiRfidIcon size={12} /> Gen
                    </button>
                  </div>
                </div>
              </div>
              <div className="form-row-2">
                <div className="form-group">
                  <label>Initial Password *</label>
                  <input
                    type="text"
                    required
                    minLength={6}
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label>Starting Credit (₱)</label>
                  <input
                    type="number"
                    min={0}
                    step="1"
                    value={newUserCredit}
                    onChange={(e) => setNewUserCredit(e.target.value)}
                  />
                </div>
              </div>
              <button type="submit" className="btn btn-primary btn-full">
                Create Member RFID Account
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: MANUAL CREDIT ADJUSTMENT */}
      {adjustingUser && (
        <div className="modal-backdrop" onClick={() => setAdjustingUser(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h3>Manual Credit Adjustment</h3>
                <span className="muted-xs tabular">
                  {adjustingUser.fullName} ({adjustingUser.rfidUid}) · Current:{' '}
                  <strong>{formatPeso(adjustingUser.credit)}</strong>
                </span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => setAdjustingUser(null)}
              >
                ✕
              </button>
            </div>
            <form className="form-stack mt-3" onSubmit={handleAdjustCreditSubmit}>
              <div className="form-group">
                <label htmlFor="adj-amount">Credit Change (₱ · negative to deduct)</label>
                <input
                  id="adj-amount"
                  type="number"
                  step="1"
                  required
                  value={adjustDelta}
                  onChange={(e) => setAdjustDelta(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label htmlFor="adj-reason">Audit Log Reason *</label>
                <input
                  id="adj-reason"
                  type="text"
                  required
                  value={adjustReason}
                  onChange={(e) => setAdjustReason(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary btn-full">
                Apply &amp; Log Credit Adjustment
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: EDIT RFID UID */}
      {editingRfidUser && (
        <div className="modal-backdrop" onClick={() => setEditingRfidUser(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h3>Replace RFID UID</h3>
                <span className="muted-xs">{editingRfidUser.fullName}</span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => setEditingRfidUser(null)}
              >
                ✕
              </button>
            </div>
            <form className="form-stack mt-3" onSubmit={handleRfidUpdateSubmit}>
              <div className="form-group">
                <label htmlFor="new-rfid">New RFID Card UID (XX:XX:XX:XX)</label>
                <input
                  id="new-rfid"
                  type="text"
                  required
                  className="mono-input"
                  value={newRfidValue}
                  onChange={(e) => setNewRfidValue(e.target.value.toUpperCase())}
                  onBlur={() => setNewRfidValue(normalizeRfid(newRfidValue))}
                />
              </div>
              <button type="submit" className="btn btn-primary btn-full">
                Save RFID UID
              </button>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: USER LOGS */}
      {viewingUserLogs && (
        <div className="modal-backdrop" onClick={() => setViewingUserLogs(null)}>
          <div className="modal-card modal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h3>Audit Logs — {viewingUserLogs.fullName}</h3>
                <span className="mono-sm tabular">
                  {viewingUserLogs.rfidUid} · Balance: {formatPeso(viewingUserLogs.credit)}
                </span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => setViewingUserLogs(null)}
              >
                Close ✕
              </button>
            </div>
            <div className="table-wrap mt-3">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Event</th>
                    <th>Details</th>
                    <th>Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {logs
                    .filter((l) => l.userId === viewingUserLogs.id)
                    .map((l) => (
                      <tr key={l.id}>
                        <td className="nowrap">{formatDateTime(l.timestamp)}</td>
                        <td>
                          <span className={`log-badge log-${l.type}`}>
                            {l.type.replace('_', ' ')}
                          </span>
                        </td>
                        <td>{l.details}</td>
                        <td className="font-bold">
                          {l.amount !== undefined
                            ? `${l.amount > 0 ? '+' : '-'}${formatPeso(Math.abs(l.amount))}`
                            : '—'}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: EDIT SLOT */}
      {editingProduct && (
        <div className="modal-backdrop" onClick={() => setEditingProduct(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3>Edit Slot {editingProduct.slot}</h3>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => setEditingProduct(null)}
              >
                ✕
              </button>
            </div>
            <form className="form-stack mt-3" onSubmit={handleSaveProductEdit}>
              <div className="form-group">
                <label>Item Name</label>
                <input
                  type="text"
                  required
                  value={editingProduct.name}
                  onChange={(e) => setEditingProduct({ ...editingProduct, name: e.target.value })}
                />
              </div>
              <div className="form-row-2">
                <div className="form-group">
                  <label>Price (₱)</label>
                  <input
                    type="number"
                    min={1}
                    step="0.5"
                    required
                    value={editingProduct.price}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, price: Number(e.target.value) })
                    }
                  />
                </div>
                <div className="form-group">
                  <label>Unit Label</label>
                  <input
                    type="text"
                    required
                    value={editingProduct.unit}
                    onChange={(e) => setEditingProduct({ ...editingProduct, unit: e.target.value })}
                  />
                </div>
              </div>
              <div className="form-row-2">
                <div className="form-group">
                  <label>Stock Count</label>
                  <input
                    type="number"
                    min={0}
                    max={editingProduct.maxStock}
                    required
                    value={editingProduct.stock}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, stock: Number(e.target.value) })
                    }
                  />
                </div>
                <div className="form-group">
                  <label>Max Capacity</label>
                  <input
                    type="number"
                    min={1}
                    required
                    value={editingProduct.maxStock}
                    onChange={(e) =>
                      setEditingProduct({ ...editingProduct, maxStock: Number(e.target.value) })
                    }
                  />
                </div>
              </div>
              <label className="checkbox-inline">
                <input
                  type="checkbox"
                  checked={editingProduct.active}
                  onChange={(e) =>
                    setEditingProduct({ ...editingProduct, active: e.target.checked })
                  }
                />
                <span>Slot active on {telemetry.machineId}</span>
              </label>
              <button type="submit" className="btn btn-primary btn-full">
                Save Slot Changes
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
