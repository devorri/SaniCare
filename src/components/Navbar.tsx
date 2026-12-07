import { useStore } from '../context/useStore';
import { formatPeso } from '../utils/format';
import {
  BrandLogo,
  CreditCardIcon,
  LogOutIcon,
  ShieldCheckIcon,
} from './Icons';

interface NavbarProps {
  onOpenAuth: (mode: 'login' | 'register') => void;
  onScrollSection: (sectionId?: string) => void;
}

export function Navbar({ onOpenAuth, onScrollSection }: NavbarProps) {
  const { currentUser, logout, pendingTopUpCount } = useStore();

  return (
    <header className="navbar">
      <div className="container navbar-inner">
        <button
          type="button"
          className="brand-btn"
          onClick={() => {
            if (!currentUser) onScrollSection();
          }}
        >
          <BrandLogo size={36} />
          <div className="brand-wordmark">
            <span className="brand-title">SaniCare Vendo</span>
            <span className="brand-sub">
              {currentUser?.role === 'admin'
                ? 'ADMIN OPERATIONS CONSOLE'
                : currentUser?.role === 'user'
                  ? 'MEMBER RFID PORTAL'
                  : 'CAMPUS HEALTH KIOSK'}
            </span>
          </div>
        </button>

        {/* Guest-only navigation links */}
        {!currentUser && (
          <nav className="nav-links" aria-label="Landing navigation">
            <button
              type="button"
              className="nav-link"
              onClick={() => onScrollSection()}
            >
              Overview
            </button>
            <button
              type="button"
              className="nav-link"
              onClick={() => onScrollSection('how-it-works')}
            >
              How It Works
            </button>
            <button
              type="button"
              className="nav-link"
              onClick={() => onScrollSection('catalog')}
            >
              Live Stock &amp; Prices
            </button>
          </nav>
        )}

        <div className="nav-actions">
          {!currentUser ? (
            <>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => onOpenAuth('login')}
              >
                Sign In
              </button>
              <button
                type="button"
                className="btn btn-primary btn-sm"
                onClick={() => onOpenAuth('register')}
              >
                Register RFID
              </button>
            </>
          ) : currentUser.role === 'admin' ? (
            <>
              <span className="nav-pill-status">
                <ShieldCheckIcon size={14} />
                <span>Admin ({currentUser.identifier})</span>
                {pendingTopUpCount > 0 && (
                  <span className="badge-dot">{pendingTopUpCount}</span>
                )}
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={logout}
              >
                <LogOutIcon size={14} />
                <span className="hide-sm">Sign Out</span>
              </button>
            </>
          ) : (
            <>
              <span className="nav-pill-status">
                <CreditCardIcon size={14} />
                <span className="tabular">{formatPeso(currentUser.credit)}</span>
                <span className="divider-v hide-xs" />
                <span className="mono-sm hide-xs">{currentUser.rfidUid}</span>
              </span>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={logout}
              >
                <LogOutIcon size={14} />
                <span className="hide-sm">Sign Out</span>
              </button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
