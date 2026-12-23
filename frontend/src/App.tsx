import React, { useCallback, useState } from 'react';
import { useApp } from './context/AppContext';
import { BrandPreloader } from './components/ui/BrandPreloader';
import { LandingPage } from './pages/LandingPage';
import { LoginPage } from './pages/LoginPage';
import { SignupPage } from './pages/SignupPage';
import { BatchLookup } from './pages/Ledger';
import { Portal } from './pages/Portal';

export const App: React.FC = () => {
  const { currentRoute, isAuthenticated, isAuthLoading, isDemo, user } = useApp();
  const [showPreloader, setShowPreloader] = useState(true);
  const handlePreloaderDone = useCallback(() => setShowPreloader(false), []);

  const wrapWithPreloader = (content: React.ReactNode) => (
    <>
      {showPreloader && (
        <BrandPreloader minDurationMs={4600} onDone={handlePreloaderDone} />
      )}
      <div
        aria-hidden={showPreloader || undefined}
        {...(showPreloader ? ({ inert: '' } as React.HTMLAttributes<HTMLDivElement>) : {})}
      >
        {content}
      </div>
    </>
  );

  // Public Consumer QR Verification Route
  if (currentRoute.startsWith('verify-')) {
    return wrapWithPreloader(<BatchLookup key={currentRoute} code={currentRoute.slice(7)} />);
  }
  if (isAuthLoading) {
    return wrapWithPreloader(
      <div className="min-h-dvh grid place-items-center bg-[#f6f4ee] text-[#1e2a24] p-8 text-sm">
        Opening your workspace…
      </div>,
    );
  }

  // Public Landing Page
  if (currentRoute === 'landing') {
    return wrapWithPreloader(<LandingPage />);
  }

  // Signup Page
  if (currentRoute === 'signup') {
    return wrapWithPreloader(<SignupPage />);
  }

  // Login / Not authenticated
  if (currentRoute === 'login' || !isAuthenticated) {
    return wrapWithPreloader(<LoginPage />);
  }

  return wrapWithPreloader(<Portal key={user?.id+'-'+isDemo} />);
};
