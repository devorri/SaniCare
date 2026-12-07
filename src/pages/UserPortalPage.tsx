import React, { useMemo, useRef, useState } from 'react';
import {
  ActivityIcon,
  CheckCircleIcon,
  ClockIcon,
  CpuIcon,
  DropletIcon,
  EyeIcon,
  LockIcon,
  ProductGlyph,
  ReceiptIcon,
  SettingsIcon,
  UnlockIcon,
  UploadIcon,
  WifiRfidIcon,
  XCircleIcon,
} from '../components/Icons';
import { useStore } from '../context/useStore';
import {
  createSampleGcashReceiptDataUrl,
  SANICARE_GCASH_ACCOUNT,
} from '../data/seedData';
import type { Product, TopUpRequest } from '../types';
import {
  formatDateTime,
  formatPeso,
  generateSampleGcashRef,
  normalizeGcashRef,
  normalizeRfid,
} from '../utils/format';

const PRESET_AMOUNTS = [20, 50, 100, 200];

export function UserPortalPage() {
  const {
    currentUser,
    products,
    topUps,
    logs,
    telemetry,
    submitGcashTopUp,
    dispenseItem,
    toggleUserCardStatus,
    updateUserProfile,
  } = useStore();

  const [activeTab, setActiveTab] = useState<
    'topup' | 'requests' | 'logs' | 'dispense' | 'settings'
  >('topup');
  const [copiedGcash, setCopiedGcash] = useState(false);

  // GCash top-up form state
  const [amount, setAmount] = useState<string>('50');
  const [transactionId, setTransactionId] = useState('');
  const [receiptDataUrl, setReceiptDataUrl] = useState('');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptFileName, setReceiptFileName] = useState('');
  const [submittingTopUp, setSubmittingTopUp] = useState(false);
  const [topUpFeedback, setTopUpFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(
    null,
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Receipt modal
  const [viewingReceipt, setViewingReceipt] = useState<TopUpRequest | null>(null);

  // Personal dispense test state (strictly uses currentUser.rfidUid via dispense_vendo_item RPC)
  const [dispensingSlot, setDispensingSlot] = useState<string | null>(null);
  const [dispenseFeedback, setDispenseFeedback] = useState<{
    type: 'ok' | 'err';
    msg: string;
  } | null>(null);

  // Personal log filter
  const [logFilter, setLogFilter] = useState<'all' | 'dispense' | 'topup'>('all');

  // Profile edit state
  const [editName, setEditName] = useState(currentUser?.fullName ?? '');
  const [editIdentifier, setEditIdentifier] = useState(currentUser?.identifier ?? '');
  const [editMobile, setEditMobile] = useState(currentUser?.mobileNumber ?? '');
  const [editRfid, setEditRfid] = useState(currentUser?.rfidUid ?? '');
  const [editPassword, setEditPassword] = useState('');
  const [profileFeedback, setProfileFeedback] = useState<{
    type: 'ok' | 'err';
    msg: string;
  } | null>(null);

  // Strictly scoped to currentUser.id
  const myTopUps = useMemo(
    () => (currentUser ? topUps.filter((t) => t.userId === currentUser.id) : []),
    [topUps, currentUser],
  );

  const myLogs = useMemo(() => {
    if (!currentUser) return [];
    const own = logs.filter((l) => l.userId === currentUser.id);
    if (logFilter === 'dispense') return own.filter((l) => l.type === 'dispense');
    if (logFilter === 'topup') {
      return own.filter((l) =>
        ['topup_request', 'topup_approved', 'topup_rejected', 'credit_adjust'].includes(l.type),
      );
    }
    return own;
  }, [logs, currentUser, logFilter]);

  if (!currentUser || currentUser.role !== 'user') {
    return null;
  }

  const pendingAmount = myTopUps
    .filter((t) => t.status === 'pending')
    .reduce((acc, t) => acc + t.amount, 0);

  const totalSpent = logs
    .filter((l) => l.userId === currentUser.id && l.type === 'dispense')
    .reduce((acc, l) => acc + Math.abs(l.amount ?? 0), 0);

  const dispenseCount = logs.filter(
    (l) => l.userId === currentUser.id && l.type === 'dispense',
  ).length;

  const handleReceiptFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setTopUpFeedback({ type: 'err', msg: 'Please upload an image file (PNG, JPG, WEBP).' });
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setTopUpFeedback({ type: 'err', msg: 'Receipt image must be under 4MB.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setReceiptDataUrl(reader.result);
        setReceiptFile(file);
        setReceiptFileName(file.name);
        setTopUpFeedback(null);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleGenerateSampleReceipt = () => {
    const numericAmt = Number(amount) >= 10 ? Number(amount) : 50;
    const ref =
      normalizeGcashRef(transactionId).length === 13
        ? normalizeGcashRef(transactionId)
        : generateSampleGcashRef();
    setTransactionId(ref);
    setAmount(String(numericAmt));
    const url = createSampleGcashReceiptDataUrl({
      amount: numericAmt,
      refNo: ref,
      senderName: currentUser.fullName,
      senderMobile: currentUser.mobileNumber,
      dateStr: new Date().toLocaleString('en-PH', {
        month: 'short',
        day: 'numeric',
        hour: 'numeric',
        minute: '2-digit',
      }),
    });
    setReceiptDataUrl(url);
    setReceiptFile(null);
    setReceiptFileName(`gcash_receipt_${ref}.png`);
    setTopUpFeedback(null);
  };

  const handleTopUpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTopUpFeedback(null);
    setSubmittingTopUp(true);
    const res = await submitGcashTopUp({
      amount: Number(amount),
      transactionId,
      receiptDataUrl,
      receiptFile,
      receiptFileName,
    });
    setSubmittingTopUp(false);
    if (!res.ok) {
      setTopUpFeedback({ type: 'err', msg: res.error ?? 'Could not submit GCash top-up.' });
      return;
    }
    setTopUpFeedback({
      type: 'ok',
      msg: `GCash request (${formatPeso(Number(amount))}, Ref: ${normalizeGcashRef(transactionId)}) submitted for clinic admin verification.`,
    });
    setTransactionId('');
    setReceiptDataUrl('');
    setReceiptFile(null);
    setReceiptFileName('');
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handlePersonalDispense = async (product: Product) => {
    setDispenseFeedback(null);
    setDispensingSlot(product.slot);
    const res = await dispenseItem(currentUser.rfidUid, product.id);
    setDispensingSlot(null);
    if (!res.ok || !res.data) {
      setDispenseFeedback({ type: 'err', msg: res.error ?? 'Dispense failed.' });
      return;
    }
    setDispenseFeedback({
      type: 'ok',
      msg: `Dispensed ${res.data.itemName} (Slot ${res.data.slot}) for ${formatPeso(res.data.price)}. Remaining balance: ${formatPeso(res.data.balanceAfter)}.`,
    });
  };

  const handleProfileSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileFeedback(null);
    const patch: Parameters<typeof updateUserProfile>[1] = {
      fullName: editName,
      identifier: editIdentifier,
      mobileNumber: editMobile,
      rfidUid: normalizeRfid(editRfid),
    };
    if (editPassword.trim()) {
      if (editPassword.trim().length < 6) {
        setProfileFeedback({ type: 'err', msg: 'New password must be at least 6 characters.' });
        return;
      }
      patch.password = editPassword.trim();
    }
    const res = await updateUserProfile(currentUser.id, patch);
    if (!res.ok) {
      setProfileFeedback({ type: 'err', msg: res.error ?? 'Update failed.' });
      return;
    }
    setEditRfid(normalizeRfid(editRfid));
    setEditPassword('');
    setProfileFeedback({ type: 'ok', msg: 'Account and RFID settings updated.' });
  };

  const refDigits = normalizeGcashRef(transactionId);

  return (
    <div className="portal-page">
      <div className="container">
        {/* Top RFID Card & Personal Summary */}
        <div className="portal-header-grid">
          <div className={`rfid-wallet-card ${currentUser.status === 'locked' ? 'locked' : ''}`}>
            <div className="rfid-card-top">
              <div className="rfid-brand-mini">
                <DropletIcon size={15} />
                <span>PERSONAL RFID CARD</span>
              </div>
              <span className={`card-status-pill ${currentUser.status}`}>
                {currentUser.status === 'active' ? 'ACTIVE' : 'LOCKED'}
              </span>
            </div>

            <div className="rfid-balance-main">
              <span className="rfid-label">CURRENT BALANCE</span>
              <div className="rfid-amount-lg">{formatPeso(currentUser.credit)}</div>
            </div>

            <div className="rfid-wallet-footer">
              <div>
                <span className="rfid-label">RFID CARD UID</span>
                <div className="mono-uid">{currentUser.rfidUid}</div>
              </div>
              <div>
                <span className="rfid-label">CARDHOLDER</span>
                <div className="rfid-holder">{currentUser.fullName}</div>
              </div>
              <WifiRfidIcon size={22} className="rfid-wave" />
            </div>
          </div>

          <div className="portal-summary-panel">
            <div className="portal-welcome">
              <div>
                <span className="section-eyebrow">MEMBER PORTAL</span>
                <h1>{currentUser.fullName}</h1>
                <p className="muted-sm">
                  Account: <strong>{currentUser.identifier}</strong> · Mobile:{' '}
                  <strong className="tabular">{currentUser.mobileNumber}</strong>
                </p>
              </div>
              <div className="portal-quick-btns">
                <button
                  type="button"
                  className={`btn btn-sm ${
                    currentUser.status === 'active' ? 'btn-outline' : 'btn-success'
                  }`}
                  onClick={() => void toggleUserCardStatus(currentUser.id)}
                >
                  {currentUser.status === 'active' ? (
                    <>
                      <LockIcon size={14} /> Freeze / Lock Card
                    </>
                  ) : (
                    <>
                      <UnlockIcon size={14} /> Unlock Card
                    </>
                  )}
                </button>
              </div>
            </div>

            {currentUser.status === 'locked' && (
              <div className="alert alert-danger mt-2">
                Your RFID card is currently <strong>LOCKED</strong>. Dispensing at{' '}
                {telemetry.machineId} is blocked until you unlock it.
              </div>
            )}

            <div className="kpi-mini-row">
              <div className="kpi-mini-card">
                <span className="kpi-mini-label">Pending GCash Loads</span>
                <strong className="text-teal">{formatPeso(pendingAmount)}</strong>
                <span className="kpi-mini-sub">
                  {myTopUps.filter((t) => t.status === 'pending').length} awaiting verification
                </span>
              </div>
              <div className="kpi-mini-card">
                <span className="kpi-mini-label">My Dispensed Total</span>
                <strong>{formatPeso(totalSpent)}</strong>
                <span className="kpi-mini-sub">{dispenseCount} items dispensed</span>
              </div>
              <div className="kpi-mini-card">
                <span className="kpi-mini-label">Approved Top-Ups</span>
                <strong className="text-green">
                  {myTopUps.filter((t) => t.status === 'approved').length}
                </strong>
                <span className="kpi-mini-sub">Verified via GCash</span>
              </div>
            </div>
          </div>
        </div>

        {/* Member-Only Tabs */}
        <div className="portal-tabs">
          <button
            type="button"
            className={`portal-tab ${activeTab === 'topup' ? 'active' : ''}`}
            onClick={() => setActiveTab('topup')}
          >
            <UploadIcon size={15} />
            GCash Top-Up
          </button>
          <button
            type="button"
            className={`portal-tab ${activeTab === 'requests' ? 'active' : ''}`}
            onClick={() => setActiveTab('requests')}
          >
            <ReceiptIcon size={15} />
            My Top-Up History
            {myTopUps.filter((t) => t.status === 'pending').length > 0 && (
              <span className="tab-count">
                {myTopUps.filter((t) => t.status === 'pending').length}
              </span>
            )}
          </button>
          <button
            type="button"
            className={`portal-tab ${activeTab === 'logs' ? 'active' : ''}`}
            onClick={() => setActiveTab('logs')}
          >
            <ActivityIcon size={15} />
            My Activity Logs
          </button>
          <button
            type="button"
            className={`portal-tab ${activeTab === 'dispense' ? 'active' : ''}`}
            onClick={() => setActiveTab('dispense')}
          >
            <CpuIcon size={15} />
            Dispense Test (My Card)
          </button>
          <button
            type="button"
            className={`portal-tab ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            <SettingsIcon size={15} />
            Card Settings
          </button>
        </div>

        {/* TAB 1: GCASH TOP-UP */}
        {activeTab === 'topup' && (
          <div className="topup-grid">
            <div className="panel-card gcash-instructions-card">
              <div className="gcash-banner">
                <span className="gcash-logo-pill">Step 1 · Send via GCash</span>
                <h3>SaniCare GCash Recipient</h3>
                <p>Send at least ₱10.00, then submit your 13-digit Reference ID and receipt.</p>
              </div>
              <div className="gcash-qr-box" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                <div className="gcash-recipient-info" style={{ width: '100%' }}>
                  <div>
                    <span className="label-xs">Account Name</span>
                    <strong>{SANICARE_GCASH_ACCOUNT.accountName}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                    <div>
                      <span className="label-xs">GCash Number</span>
                      <div className="gcash-number-lg">{SANICARE_GCASH_ACCOUNT.mobileNumber}</div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-outline btn-xs"
                      onClick={() => {
                        void navigator.clipboard?.writeText(
                          SANICARE_GCASH_ACCOUNT.mobileNumber.replace(/-/g, ''),
                        );
                        setCopiedGcash(true);
                        window.setTimeout(() => setCopiedGcash(false), 1800);
                      }}
                    >
                      {copiedGcash ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                  <div>
                    <span className="label-xs">Target RFID Card</span>
                    <div className="mono-badge">{currentUser.rfidUid}</div>
                  </div>
                </div>
              </div>
              <div className="gcash-tip-box">
                Credits are added atomically once the clinic admin verifies your 13-digit GCash
                Reference ID and uploaded receipt.
              </div>
            </div>

            <div className="panel-card">
              <div className="panel-head">
                <div>
                  <span className="section-eyebrow">STEP 2 · UPLOAD RECEIPT</span>
                  <h3>Submit GCash Top-Up Request</h3>
                </div>
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  onClick={handleGenerateSampleReceipt}
                >
                  Use Sample Receipt
                </button>
              </div>

              {topUpFeedback && (
                <div
                  className={`alert mb-4 ${
                    topUpFeedback.type === 'ok' ? 'alert-success' : 'alert-danger'
                  }`}
                >
                  {topUpFeedback.msg}
                </div>
              )}

              <form className="form-stack" onSubmit={handleTopUpSubmit}>
                <div className="form-group">
                  <label>Load Amount (PHP · Min ₱10.00)</label>
                  <div className="amount-presets">
                    {PRESET_AMOUNTS.map((val) => (
                      <button
                        key={val}
                        type="button"
                        className={`preset-btn ${Number(amount) === val ? 'active' : ''}`}
                        onClick={() => setAmount(String(val))}
                      >
                        ₱{val}
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    min={10}
                    step="1"
                    required
                    placeholder="Enter amount (min ₱10)"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <label htmlFor="gcash-ref-13">13-Digit GCash Reference ID *</label>
                    <span
                      className={`mono-xs ${refDigits.length === 13 ? 'text-green' : 'text-muted'}`}
                    >
                      {refDigits.length} / 13 digits
                    </span>
                  </div>
                  <input
                    id="gcash-ref-13"
                    type="text"
                    inputMode="numeric"
                    maxLength={13}
                    required
                    className="mono-input"
                    placeholder="e.g. 9048271635124"
                    value={transactionId}
                    onChange={(e) => setTransactionId(normalizeGcashRef(e.target.value).slice(0, 13))}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="gcash-receipt-upload">GCash Receipt Screenshot *</label>
                  <div
                    className={`upload-dropzone ${receiptDataUrl ? 'has-file' : ''}`}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <input
                      ref={fileInputRef}
                      id="gcash-receipt-upload"
                      type="file"
                      accept="image/*"
                      hidden
                      onChange={handleReceiptFileChange}
                    />
                    {receiptDataUrl ? (
                      <div className="receipt-preview-inline">
                        <img src={receiptDataUrl} alt="GCash Receipt Preview" />
                        <div className="receipt-preview-meta">
                          <strong>{receiptFileName}</strong>
                          <span>Click to replace image</span>
                        </div>
                      </div>
                    ) : (
                      <div className="upload-placeholder">
                        <UploadIcon size={22} className="text-teal" />
                        <strong>Upload GCash receipt image</strong>
                        <span>Stored in gcash-receipts bucket (PNG, JPG, WEBP · Max 4MB)</span>
                      </div>
                    )}
                  </div>
                </div>

                <button
                  type="submit"
                  className="btn btn-primary btn-full btn-lg"
                  disabled={submittingTopUp}
                >
                  {submittingTopUp
                    ? 'Uploading Receipt...'
                    : `Submit Top-Up Request (${formatPeso(Number(amount) || 0)})`}
                </button>
              </form>
            </div>
          </div>
        )}

        {/* TAB 2: PERSONAL TOP-UP HISTORY */}
        {activeTab === 'requests' && (
          <div className="panel-card">
            <div className="panel-head">
              <div>
                <h3>My GCash Top-Up History</h3>
                <p className="muted-sm">Only your personal submissions for RFID {currentUser.rfidUid}.</p>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => setActiveTab('topup')}
              >
                + New GCash Top-Up
              </button>
            </div>

            {myTopUps.length === 0 ? (
              <div className="empty-state">No GCash top-up requests submitted yet.</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Submitted</th>
                      <th>13-Digit Ref ID</th>
                      <th>Amount</th>
                      <th>Status</th>
                      <th>Admin Note</th>
                      <th>Receipt</th>
                    </tr>
                  </thead>
                  <tbody>
                    {myTopUps.map((req) => (
                      <tr key={req.id}>
                        <td className="nowrap">{formatDateTime(req.submittedAt)}</td>
                        <td className="mono-cell">{req.transactionId}</td>
                        <td className="font-bold">{formatPeso(req.amount)}</td>
                        <td>
                          <span className={`status-pill status-${req.status}`}>
                            {req.status === 'pending' && <ClockIcon size={12} />}
                            {req.status === 'approved' && <CheckCircleIcon size={12} />}
                            {req.status === 'rejected' && <XCircleIcon size={12} />}
                            {req.status}
                          </span>
                        </td>
                        <td className="muted-sm">{req.adminNote ?? 'Awaiting verification'}</td>
                        <td>
                          <button
                            type="button"
                            className="btn btn-outline btn-xs"
                            onClick={() => setViewingReceipt(req)}
                          >
                            <EyeIcon size={13} /> View
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: PERSONAL ACTIVITY LOGS */}
        {activeTab === 'logs' && (
          <div className="panel-card">
            <div className="panel-head">
              <div>
                <h3>My Credit &amp; Dispense Logs</h3>
                <p className="muted-sm">Personal ledger for RFID {currentUser.rfidUid}</p>
              </div>
              <div className="filter-pills">
                <button
                  type="button"
                  className={`pill-btn ${logFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setLogFilter('all')}
                >
                  All
                </button>
                <button
                  type="button"
                  className={`pill-btn ${logFilter === 'dispense' ? 'active' : ''}`}
                  onClick={() => setLogFilter('dispense')}
                >
                  Dispenses
                </button>
                <button
                  type="button"
                  className={`pill-btn ${logFilter === 'topup' ? 'active' : ''}`}
                  onClick={() => setLogFilter('topup')}
                >
                  Top-Ups &amp; Credits
                </button>
              </div>
            </div>

            {myLogs.length === 0 ? (
              <div className="empty-state">No personal activity logs found.</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Date &amp; Time</th>
                      <th>Event</th>
                      <th>Details</th>
                      <th>Amount</th>
                      <th>Balance After</th>
                    </tr>
                  </thead>
                  <tbody>
                    {myLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="nowrap">{formatDateTime(log.timestamp)}</td>
                        <td>
                          <span className={`log-badge log-${log.type}`}>
                            {log.type.replace('_', ' ')}
                          </span>
                        </td>
                        <td>{log.details}</td>
                        <td
                          className={`font-bold ${
                            (log.amount ?? 0) > 0
                              ? 'text-green'
                              : (log.amount ?? 0) < 0
                                ? 'text-danger'
                                : ''
                          }`}
                        >
                          {log.amount !== undefined
                            ? `${log.amount > 0 ? '+' : '-'}${formatPeso(Math.abs(log.amount))}`
                            : '—'}
                        </td>
                        <td className="mono-cell">
                          {log.balanceAfter !== undefined ? formatPeso(log.balanceAfter) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 4: PERSONAL ATOMIC DISPENSE TEST (MY CARD ONLY) */}
        {activeTab === 'dispense' && (
          <div className="panel-card">
            <div className="panel-head">
              <div>
                <h3>Simulate RFID Dispense — {telemetry.machineId}</h3>
                <p className="muted-sm">
                  Tests atomic <code>dispense_vendo_item</code> RPC using your RFID card (
                  <strong>{currentUser.rfidUid}</strong>).
                </p>
              </div>
              <span className="mono-badge tabular">Balance: {formatPeso(currentUser.credit)}</span>
            </div>

            {dispenseFeedback && (
              <div
                className={`alert mb-4 ${
                  dispenseFeedback.type === 'ok' ? 'alert-success' : 'alert-danger'
                }`}
              >
                {dispenseFeedback.msg}
              </div>
            )}

            <div className="kiosk-slots-grid">
              {products
                .filter((p) => p.active)
                .map((item) => {
                  const out = item.stock === 0;
                  const busy = dispensingSlot === item.slot;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`kiosk-slot-btn ${busy ? 'dispensing' : ''} ${out ? 'out' : ''}`}
                      disabled={out || busy || currentUser.status === 'locked'}
                      onClick={() => void handlePersonalDispense(item)}
                    >
                      <div className="slot-top-row">
                        <span className="slot-code">SLOT {item.slot}</span>
                        <span className={`slot-qty ${item.stock <= 5 ? 'low' : ''}`}>
                          {out ? 'Out of Stock' : `${item.stock} In Stock`}
                        </span>
                      </div>
                      <div className="slot-icon-stage">
                        <ProductGlyph type={item.iconType} size={30} />
                      </div>
                      <div className="slot-name">{item.name}</div>
                      <div className="slot-price-row">
                        <span className="slot-price">{formatPeso(item.price)}</span>
                        <span className="slot-action-hint">
                          {currentUser.status === 'locked'
                            ? 'Card Locked'
                            : busy
                              ? 'Dispensing...'
                              : 'Dispense →'}
                        </span>
                      </div>
                    </button>
                  );
                })}
            </div>
          </div>
        )}

        {/* TAB 5: PERSONAL CARD SETTINGS */}
        {activeTab === 'settings' && (
          <div className="panel-card narrow-panel">
            <div className="panel-head">
              <div>
                <h3>Account &amp; RFID Settings</h3>
                <p className="muted-sm">
                  Update your contact info, replacement RFID UID, or password.
                </p>
              </div>
            </div>

            {profileFeedback && (
              <div
                className={`alert mb-4 ${
                  profileFeedback.type === 'ok' ? 'alert-success' : 'alert-danger'
                }`}
              >
                {profileFeedback.msg}
              </div>
            )}

            <form className="form-stack" onSubmit={handleProfileSave}>
              <div className="form-row-2">
                <div className="form-group">
                  <label htmlFor="prof-name">Full Name</label>
                  <input
                    id="prof-name"
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="prof-id">Email or Username</label>
                  <input
                    id="prof-id"
                    type="text"
                    required
                    value={editIdentifier}
                    onChange={(e) => setEditIdentifier(e.target.value)}
                  />
                </div>
              </div>
              <div className="form-row-2">
                <div className="form-group">
                  <label htmlFor="prof-mobile">Mobile Number</label>
                  <input
                    id="prof-mobile"
                    type="tel"
                    required
                    value={editMobile}
                    onChange={(e) => setEditMobile(e.target.value)}
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="prof-rfid">RFID Card UID (XX:XX:XX:XX)</label>
                  <input
                    id="prof-rfid"
                    type="text"
                    required
                    className="mono-input"
                    value={editRfid}
                    onChange={(e) => setEditRfid(e.target.value.toUpperCase())}
                    onBlur={() => setEditRfid(normalizeRfid(editRfid))}
                  />
                </div>
              </div>
              <div className="form-group">
                <label htmlFor="prof-pwd">New Password (leave blank to keep current)</label>
                <input
                  id="prof-pwd"
                  type="password"
                  placeholder="Min. 6 characters"
                  value={editPassword}
                  onChange={(e) => setEditPassword(e.target.value)}
                />
              </div>
              <button type="submit" className="btn btn-primary">
                Save Changes
              </button>
            </form>
          </div>
        )}
      </div>

      {/* Receipt Preview Modal */}
      {viewingReceipt && (
        <div className="modal-backdrop" onClick={() => setViewingReceipt(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <div>
                <h3>GCash Receipt Proof</h3>
                <span className="mono-sm">Ref: {viewingReceipt.transactionId}</span>
              </div>
              <button
                type="button"
                className="btn btn-ghost btn-xs"
                onClick={() => setViewingReceipt(null)}
              >
                Close ✕
              </button>
            </div>
            <div className="modal-receipt-body">
              <img src={viewingReceipt.receiptDataUrl} alt="GCash Receipt" />
              <div className="modal-receipt-meta">
                <div>
                  <span>Amount</span>
                  <strong className="tabular">{formatPeso(viewingReceipt.amount)}</strong>
                </div>
                <div>
                  <span>Status</span>
                  <span className={`status-pill status-${viewingReceipt.status}`}>
                    {viewingReceipt.status}
                  </span>
                </div>
                <div>
                  <span>File</span>
                  <span>{viewingReceipt.receiptFileName}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
