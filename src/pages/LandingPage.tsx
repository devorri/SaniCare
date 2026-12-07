import { useState } from 'react';
import {
  ArrowRightIcon,
  BrandLogo,
  CheckCircleIcon,
  CreditCardIcon,
  DropletIcon,
  ProductGlyph,
  ReceiptIcon,
  ShieldCheckIcon,
  UploadIcon,
  WifiRfidIcon,
} from '../components/Icons';
import { useStore } from '../context/useStore';
import { SANICARE_GCASH_ACCOUNT } from '../data/seedData';
import { formatPeso } from '../utils/format';

interface LandingPageProps {
  onOpenAuth: (mode: 'login' | 'register') => void;
}

const FAQS = [
  {
    q: 'How do I register my SaniCare RFID card?',
    a: 'Click "Register RFID", enter your email or username, mobile number, password, and the colon-hex UID printed on your card (e.g. E4:7A:2B:91).',
  },
  {
    q: 'How do I load credits using GCash?',
    a: 'Send at least ₱10.00 to the SaniCare GCash number, sign in to your Member Portal, enter the 13-digit GCash Reference ID, and upload your receipt screenshot for clinic admin approval.',
  },
  {
    q: 'What if I lose my RFID card?',
    a: 'Sign in to your Member Portal and toggle your card to Locked immediately. While locked, the vending machine will reject any dispense attempts until you unlock or replace your card.',
  },
  {
    q: 'Are slot prices and stock counts updated live?',
    a: 'Yes. Slot A1 (Sanitary Pouch) and Slot A2 (Sanitary Pad) stock counts and machine online status sync live from Supabase.',
  },
];

export function LandingPage({ onOpenAuth }: LandingPageProps) {
  const { products, telemetry } = useStore();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [copiedNum, setCopiedNum] = useState(false);

  const visibleProducts = products.filter((p) => p.active);

  const handleCopyGcash = () => {
    void navigator.clipboard?.writeText(SANICARE_GCASH_ACCOUNT.mobileNumber.replace(/-/g, ''));
    setCopiedNum(true);
    window.setTimeout(() => setCopiedNum(false), 1800);
  };

  return (
    <div className="landing-page">
      {/* HERO SECTION */}
      <section className="hero-section">
        <div className="container hero-grid">
          <div className="hero-copy">
            <div className="hero-pill">
              <span
                className="status-dot-green"
                style={!telemetry.online ? { background: 'var(--danger)' } : undefined}
              />
              <span>
                {telemetry.machineId} · {telemetry.online ? 'Machine Online' : 'Machine Offline'}
              </span>
            </div>
            <h1>Cashless RFID Access to Essential Hygiene Supplies</h1>
            <p className="hero-lead">
              SaniCare Vendo dispenses individually sealed <strong>Sanitary Pouches (Slot A1)</strong>{' '}
              and <strong>Sanitary Pads (Slot A2)</strong> with a single RFID tap. Sign in to load
              your RFID balance via GCash, lock a misplaced card, and review your personal logs.
            </p>

            <div className="hero-cta-row">
              <button
                type="button"
                className="btn btn-primary btn-lg"
                onClick={() => onOpenAuth('register')}
              >
                Register RFID Card
                <ArrowRightIcon size={16} />
              </button>
              <button
                type="button"
                className="btn btn-outline btn-lg"
                onClick={() => onOpenAuth('login')}
              >
                Sign In to Portal
              </button>
            </div>

            <div className="hero-trust-metrics">
              <div className="trust-stat">
                <strong>₱10.00</strong>
                <span>Slot A1 · Sanitary Pouch</span>
              </div>
              <div className="trust-stat">
                <strong>₱5.00</strong>
                <span>Slot A2 · Sanitary Pad</span>
              </div>
              <div className="trust-stat">
                <strong>GCash</strong>
                <span>13-Digit Ref Verification</span>
              </div>
              <div className="trust-stat">
                <strong className={telemetry.online ? 'text-green' : 'text-danger'}>
                  {telemetry.online ? 'Online' : 'Offline'}
                </strong>
                <span>{telemetry.machineId}</span>
              </div>
            </div>
          </div>

          {/* READ-ONLY KIOSK STATUS SUMMARY */}
          <div className="hero-visual">
            <div className="hero-showcase-card">
              <div className="showcase-top">
                <BrandLogo size={52} />
                <div>
                  <span
                    className={`stock-status-badge ${
                      telemetry.online ? 'in-stock' : 'out-stock'
                    }`}
                  >
                    {telemetry.online ? 'KIOSK ONLINE' : 'KIOSK OFFLINE'}
                  </span>
                  <h3>SaniCare Health Kiosk</h3>
                  <p className="muted-sm">{telemetry.location}</p>
                </div>
              </div>

              <div className="rfid-card-preview">
                <div className="rfid-card-top">
                  <div className="rfid-brand-mini">
                    <DropletIcon size={15} />
                    <span>SANICARE RFID CARD</span>
                  </div>
                  <WifiRfidIcon size={20} className="rfid-wave" />
                </div>
                <div className="rfid-balance-block">
                  <span className="rfid-label">SAMPLE RFID FORMAT</span>
                  <div className="mono-uid" style={{ fontSize: '1.25rem', fontWeight: 700, marginTop: 4 }}>
                    E4:7A:2B:91
                  </div>
                </div>
                <div className="rfid-card-bottom">
                  <div>
                    <span className="rfid-label">READER</span>
                    <div className="rfid-holder">MFRC522 13.56MHz</div>
                  </div>
                  <span className="gcash-tag">GCash Reloadable</span>
                </div>
              </div>

              <div className="showcase-mini-grid">
                <div className="mini-stat-box">
                  <span className="mini-k">RFID Reader</span>
                  <span className="mini-v text-teal">{telemetry.rfidReader}</span>
                </div>
                <div className="mini-stat-box">
                  <span className="mini-k">Cabinet Climate</span>
                  <span className="mini-v tabular">
                    {telemetry.temperatureC}°C · {telemetry.humidityPct}% RH
                  </span>
                </div>
              </div>

              <div className="showcase-action-bar">
                <span>Sign in to check balance or load via GCash</span>
                <button
                  type="button"
                  className="btn-link"
                  onClick={() => onOpenAuth('login')}
                >
                  Sign In →
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* CAPABILITIES BAR */}
      <section className="features-strip">
        <div className="container strip-grid">
          <div className="strip-item">
            <div className="icon-badge">
              <WifiRfidIcon size={18} />
            </div>
            <div>
              <h4>Contactless RFID Dispensing</h4>
              <p>Tap your registered MFRC522 RFID card to dispense without coins.</p>
            </div>
          </div>
          <div className="strip-item">
            <div className="icon-badge">
              <UploadIcon size={18} />
            </div>
            <div>
              <h4>GCash Receipt Verification</h4>
              <p>Upload your GCash receipt and 13-digit Reference ID for approval.</p>
            </div>
          </div>
          <div className="strip-item">
            <div className="icon-badge navy">
              <ShieldCheckIcon size={18} />
            </div>
            <div>
              <h4>Private Balance &amp; Card Lock</h4>
              <p>Freeze a lost card instantly and track your own credit and dispense logs.</p>
            </div>
          </div>
        </div>
      </section>

      {/* LIVE READ-ONLY SLOT STOCK */}
      <section id="catalog" className="section section-tinted">
        <div className="container">
          <div className="section-header center">
            <span className="section-eyebrow">LIVE KIOSK INVENTORY</span>
            <h2>Current Slot Stock &amp; Pricing</h2>
            <p>
              Read-only live availability from <strong>{telemetry.machineId}</strong>. Sign in to
              manage your RFID balance.
            </p>
          </div>

          <div className="catalog-grid">
            {visibleProducts.map((item) => {
              const stockPct = Math.round((item.stock / item.maxStock) * 100);
              const isOut = item.stock === 0;
              const isLow = item.stock > 0 && item.stock <= 5;
              return (
                <div key={item.id} className="product-card">
                  <div className="product-card-top">
                    <span className="slot-badge">SLOT {item.slot}</span>
                    <span
                      className={`stock-status-badge ${
                        isOut ? 'out-stock' : isLow ? 'low-stock' : 'in-stock'
                      }`}
                    >
                      {isOut ? 'Out of Stock' : isLow ? 'Low Stock' : 'In Stock'}
                    </span>
                  </div>
                  <div className="product-glyph-wrap">
                    <ProductGlyph type={item.iconType} size={26} />
                  </div>
                  <h3>{item.name}</h3>
                  <p className="product-desc">{item.description}</p>
                  <div className="product-meta">
                    <span className="product-unit">{item.unit}</span>
                    <span className="product-price">{formatPeso(item.price)}</span>
                  </div>
                  <div className="stock-meter">
                    <div className="stock-meter-head">
                      <span>
                        {item.stock} / {item.maxStock} units
                      </span>
                      <span>{stockPct}%</span>
                    </div>
                    <div className="stock-bar">
                      <div
                        className={`stock-fill ${isOut ? 'danger' : isLow ? 'warn' : ''}`}
                        style={{ width: `${stockPct}%` }}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how-it-works" className="section">
        <div className="container">
          <div className="section-header center">
            <span className="section-eyebrow">WORKFLOW</span>
            <h2>How SaniCare Vendo Works</h2>
            <p>Register your RFID card, load via GCash, and tap to dispense.</p>
          </div>

          <div className="steps-grid">
            <div className="step-card">
              <div className="step-num">01</div>
              <div className="step-icon">
                <CreditCardIcon size={20} />
              </div>
              <h3>Register &amp; Link RFID</h3>
              <p>Create your account with email or username, mobile number, password, and RFID UID.</p>
            </div>

            <div className="step-card">
              <div className="step-num">02</div>
              <div className="step-icon">
                <UploadIcon size={20} />
              </div>
              <h3>Load via GCash</h3>
              <p>Send load (min ₱10.00), enter the 13-digit Reference ID, and upload your receipt.</p>
            </div>

            <div className="step-card">
              <div className="step-num">03</div>
              <div className="step-icon">
                <CheckCircleIcon size={20} />
              </div>
              <h3>Admin Verifies Receipt</h3>
              <p>Clinic admin reviews the receipt and atomically credits your RFID wallet.</p>
            </div>

            <div className="step-card">
              <div className="step-num">04</div>
              <div className="step-icon navy">
                <WifiRfidIcon size={20} />
              </div>
              <h3>Tap &amp; Dispense</h3>
              <p>Tap your RFID card at {telemetry.machineId} to dispense Slot A1 or Slot A2.</p>
            </div>
          </div>
        </div>
      </section>

      {/* GCASH RELOAD INFO */}
      <section className="section section-tinted">
        <div className="container gcash-showcase">
          <div className="gcash-showcase-copy">
            <span className="section-eyebrow">GCASH TOP-UP</span>
            <h2>Cashless RFID Reloading via GCash</h2>
            <p>
              Transfer your top-up amount to the official SaniCare GCash account, then sign in to
              your Member Portal to submit the 13-digit Reference ID and receipt screenshot.
            </p>
            <ul className="check-list">
              <li>
                <CheckCircleIcon size={16} className="text-green" />
                <span>Minimum reload of ₱10.00 with zero service fee</span>
              </li>
              <li>
                <CheckCircleIcon size={16} className="text-green" />
                <span>Duplicate 13-digit Reference ID protection</span>
              </li>
              <li>
                <CheckCircleIcon size={16} className="text-green" />
                <span>Real-time status tracking: Pending, Approved, or Rejected</span>
              </li>
            </ul>
            <button
              type="button"
              className="btn btn-primary btn-lg"
              onClick={() => onOpenAuth('login')}
            >
              <ReceiptIcon size={16} />
              Sign In to Submit GCash Top-Up
            </button>
          </div>

          <div className="gcash-card-panel">
            <div className="gcash-card-header">
              <span className="gcash-logo-pill">GCash Express Send</span>
              <span className="mono-sm text-muted">{SANICARE_GCASH_ACCOUNT.merchantCode}</span>
            </div>
            <div className="gcash-card-body" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 12 }}>
              <div>
                <span className="label-xs">Account Name</span>
                <strong>{SANICARE_GCASH_ACCOUNT.accountName}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
                <div>
                  <span className="label-xs">GCash Mobile Number</span>
                  <div className="gcash-number">{SANICARE_GCASH_ACCOUNT.mobileNumber}</div>
                </div>
                <button type="button" className="btn btn-outline btn-xs" onClick={handleCopyGcash}>
                  {copiedNum ? 'Copied' : 'Copy Number'}
                </button>
              </div>
              <div style={{ borderTop: '1px solid var(--border)', paddingTop: 10 }}>
                <span className="label-xs">Common Load Amounts (Min ₱10.00)</span>
                <div className="gcash-presets-preview">
                  <span>₱20</span>
                  <span>₱50</span>
                  <span>₱100</span>
                  <span>₱200</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section className="section">
        <div className="container faq-container">
          <div className="section-header center">
            <span className="section-eyebrow">HELP &amp; FAQ</span>
            <h2>Common Questions</h2>
          </div>
          <div className="faq-list">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className={`faq-item ${isOpen ? 'open' : ''}`}>
                  <button
                    type="button"
                    className="faq-trigger"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                  >
                    <span>{item.q}</span>
                    <span className="faq-plus">{isOpen ? '−' : '+'}</span>
                  </button>
                  {isOpen && <div className="faq-answer">{item.a}</div>}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="site-footer">
        <div className="container footer-grid">
          <div className="footer-brand">
            <div className="footer-brand-row">
              <BrandLogo size={38} />
              <div>
                <div className="brand-title">SaniCare Vendo</div>
                <span className="muted-light-xs">Campus Health &amp; Hygiene Kiosk</span>
              </div>
            </div>
            <p className="footer-desc">
              Cashless 2-slot RFID dispenser for sanitary pouches (Slot A1) and sanitary pads (Slot
              A2), synced live with Supabase.
            </p>
          </div>
          <div>
            <h4>Account Access</h4>
            <ul className="footer-links">
              <li>
                <button type="button" onClick={() => onOpenAuth('login')}>
                  Member / Admin Sign In
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onOpenAuth('register')}>
                  Register New RFID Card
                </button>
              </li>
            </ul>
          </div>
          <div>
            <h4>Kiosk Support</h4>
            <ul className="footer-info">
              <li>Merchant: {SANICARE_GCASH_ACCOUNT.accountName}</li>
              <li>GCash No: {SANICARE_GCASH_ACCOUNT.mobileNumber}</li>
              <li>Unit ID: {telemetry.machineId}</li>
            </ul>
          </div>
        </div>
        <div className="container footer-bottom">
          <span>© {new Date().getFullYear()} SaniCare Vendo</span>
          <span>Campus Health Kiosk System</span>
        </div>
      </footer>
    </div>
  );
}
