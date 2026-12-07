import { useEffect, useState } from 'react';
import { AuthModal } from './components/AuthModal';
import { Navbar } from './components/Navbar';
import { StoreProvider } from './context/StoreContext';
import { useStore } from './context/useStore';
import { AdminDashboardPage } from './pages/AdminDashboardPage';
import { LandingPage } from './pages/LandingPage';
import { UserPortalPage } from './pages/UserPortalPage';

function AppShell() {
  const { session, currentUser, sessionReady } = useStore();
  const [authModalMode, setAuthModalMode] = useState<'login' | 'register' | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Strict RBAC Hash Route Guard
  useEffect(() => {
    const enforceRoute = () => {
      const hash = window.location.hash.toLowerCase();

      if (!session) {
        // Guest trying to access protected routes -> redirect to Landing + open Login modal
        if (hash.startsWith('#/portal') || hash.startsWith('#/admin')) {
          window.history.replaceState(null, '', '#/');
          setAuthNotice('Please sign in to access that page.');
          setAuthModalMode('login');
        } else if (hash.startsWith('#/login')) {
          window.history.replaceState(null, '', '#/');
          setAuthNotice(null);
          setAuthModalMode('login');
        } else if (hash.startsWith('#/register')) {
          window.history.replaceState(null, '', '#/');
          setAuthNotice(null);
          setAuthModalMode('register');
        }
        return;
      }

      // Authenticated user: lock strictly to their role's view
      if (session.role === 'admin' && hash !== '#/admin') {
        window.history.replaceState(null, '', '#/admin');
      } else if (session.role === 'user' && hash !== '#/portal') {
        window.history.replaceState(null, '', '#/portal');
      }
    };

    enforceRoute();
    window.addEventListener('hashchange', enforceRoute);
    return () => window.removeEventListener('hashchange', enforceRoute);
  }, [session]);

  const handleOpenAuth = (mode: 'login' | 'register') => {
    setAuthNotice(null);
    setAuthModalMode(mode);
  };

  const handleScrollSection = (sectionId?: string) => {
    if (!sectionId) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const el = document.getElementById(sectionId);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // Avoid flashing the wrong role while re-fetching live user row on page reload
  const isResolvingSession = Boolean(session && !currentUser && !sessionReady);

  return (
    <div className="app-root">
      <Navbar onOpenAuth={handleOpenAuth} onScrollSection={handleScrollSection} />

      <div className="app-content">
        {isResolvingSession ? (
          <div className="container section" style={{ textAlign: 'center' }}>
            <p className="muted-sm">Verifying session and loading live RFID balance...</p>
          </div>
        ) : !session || !currentUser ? (
          /* PUBLIC / GUEST VIEW ONLY */
          <LandingPage onOpenAuth={handleOpenAuth} />
        ) : currentUser.role === 'admin' ? (
          /* ADMIN VIEW ONLY */
          <AdminDashboardPage />
        ) : (
          /* MEMBER VIEW ONLY */
          <UserPortalPage />
        )}
      </div>

      {!currentUser && authModalMode && (
        <AuthModal
          initialMode={authModalMode}
          notice={authNotice}
          onClose={() => {
            setAuthModalMode(null);
            setAuthNotice(null);
          }}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <AppShell />
    </StoreProvider>
  );
}
