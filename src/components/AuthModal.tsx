import React, { useState } from 'react';
import { useStore } from '../context/useStore';
import { generateRandomRfidUid, normalizeRfid } from '../utils/format';
import { BrandLogo, CreditCardIcon, ShieldCheckIcon, WifiRfidIcon } from './Icons';

interface AuthModalProps {
  initialMode: 'login' | 'register';
  notice?: string | null;
  onClose: () => void;
}

export function AuthModal({ initialMode, notice, onClose }: AuthModalProps) {
  const { login, registerUser } = useStore();
  const [mode, setMode] = useState<'login' | 'register'>(initialMode);

  // Login state
  const [loginId, setLoginId] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Register state
  const [fullName, setFullName] = useState('');
  const [identifier, setIdentifier] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [rfidUid, setRfidUid] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    const res = await login(loginId, loginPassword);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error ?? 'Sign in failed.');
      return;
    }
    onClose();
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    const res = await registerUser(
      {
        fullName,
        identifier,
        mobileNumber,
        rfidUid: normalizeRfid(rfidUid),
        password,
      },
      { autoSignIn: true },
    );
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error ?? 'Registration failed.');
      return;
    }
    onClose();
  };

  const handleQuickDemo = async (id: string, pwd: string) => {
    setError(null);
    setSubmitting(true);
    const res = await login(id, pwd);
    setSubmitting(false);
    if (!res.ok) {
      setError(res.error ?? 'Demo login failed.');
      return;
    }
    onClose();
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        style={{ maxWidth: 480 }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="SaniCare Sign In or Register"
      >
        <div className="modal-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <BrandLogo size={36} />
            <div>
              <h3>SaniCare Vendo Access</h3>
              <span className="muted-xs">Sign in to your RFID Portal or Admin Console</span>
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-xs" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="auth-tabs mt-3" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`auth-tab ${mode === 'login' ? 'active' : ''}`}
            onClick={() => {
              setMode('login');
              setError(null);
            }}
          >
            Sign In
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={`auth-tab ${mode === 'register' ? 'active' : ''}`}
            onClick={() => {
              setMode('register');
              setError(null);
            }}
          >
            Register RFID
          </button>
        </div>

        {notice && <div className="alert alert-info mb-4">{notice}</div>}
        {error && <div className="alert alert-danger mb-4">{error}</div>}

        {mode === 'login' ? (
          <form className="form-stack" onSubmit={handleLogin}>
            <div className="form-group">
              <label htmlFor="modal-login-id">Email, Username, or RFID UID</label>
              <input
                id="modal-login-id"
                type="text"
                required
                placeholder="e.g. juan.delacruz or admin"
                value={loginId}
                onChange={(e) => setLoginId(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label htmlFor="modal-login-pw">Password</label>
              <div className="input-with-action">
                <input
                  id="modal-login-pw"
                  type={showPassword ? 'text' : 'password'}
                  required
                  placeholder="Enter password"
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                />
                <button
                  type="button"
                  className="input-inline-btn"
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <button type="submit" className="btn btn-primary btn-full" disabled={submitting}>
              {submitting ? 'Verifying...' : 'Sign In'}
            </button>

            <div
              style={{
                marginTop: 6,
                paddingTop: 12,
                borderTop: '1px solid var(--border)',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <span className="label-xs">Quick Demo Sign-In</span>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  disabled={submitting}
                  onClick={() => void handleQuickDemo('juan.delacruz', 'password123')}
                >
                  <CreditCardIcon size={14} /> Member Demo
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-xs"
                  disabled={submitting}
                  onClick={() => void handleQuickDemo('admin', 'admin123')}
                >
                  <ShieldCheckIcon size={14} /> Admin Demo
                </button>
              </div>
            </div>
          </form>
        ) : (
          <form className="form-stack" onSubmit={handleRegister}>
            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="modal-reg-name">Full Name *</label>
                <input
                  id="modal-reg-name"
                  type="text"
                  required
                  placeholder="e.g. Miguel Ramos"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label htmlFor="modal-reg-id">Email or Username *</label>
                <input
                  id="modal-reg-id"
                  type="text"
                  required
                  placeholder="miguel@campus.edu.ph"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                />
              </div>
            </div>

            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="modal-reg-mobile">Mobile Number (GCash) *</label>
                <input
                  id="modal-reg-mobile"
                  type="tel"
                  required
                  placeholder="0917-123-4567"
                  value={mobileNumber}
                  onChange={(e) => setMobileNumber(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label htmlFor="modal-reg-rfid">RFID Card UID (Hex) *</label>
                <div className="input-with-action">
                  <input
                    id="modal-reg-rfid"
                    type="text"
                    required
                    className="mono-input"
                    placeholder="E4:7A:2B:91"
                    value={rfidUid}
                    onChange={(e) => setRfidUid(e.target.value.toUpperCase())}
                    onBlur={() => {
                      if (rfidUid.trim()) setRfidUid(normalizeRfid(rfidUid));
                    }}
                  />
                  <button
                    type="button"
                    className="input-inline-btn rfid-scan-btn"
                    onClick={() => setRfidUid(generateRandomRfidUid())}
                  >
                    <WifiRfidIcon size={13} /> Gen
                  </button>
                </div>
              </div>
            </div>

            <div className="form-row-2">
              <div className="form-group">
                <label htmlFor="modal-reg-pw">Password *</label>
                <input
                  id="modal-reg-pw"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  placeholder="Min. 6 characters"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <div className="form-group">
                <label htmlFor="modal-reg-pw2">Confirm Password *</label>
                <input
                  id="modal-reg-pw2"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  placeholder="Repeat password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                />
              </div>
            </div>

            <label className="checkbox-inline">
              <input
                type="checkbox"
                checked={showPassword}
                onChange={(e) => setShowPassword(e.target.checked)}
              />
              <span>Show passwords</span>
            </label>

            <button type="submit" className="btn btn-primary btn-full" disabled={submitting}>
              {submitting ? 'Creating Account...' : 'Create Member RFID Account'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
