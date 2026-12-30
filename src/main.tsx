import React, { useState, useEffect, lazy, Suspense } from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import AppLayout from './components/AppLayout';
import { ErrorBoundary } from './components/ErrorBoundary';
import { StoreProvider } from './store/store';
import { ThemeProvider } from './store/theme';
import { ToastCtx, ToastViewport, Spinner } from './components/ui';
import { useToasts } from './components/toast';
import { decodeStory } from './lib/share';
import type { StoryResult } from './lib/types';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/sora/600.css';
import '@fontsource/sora/700.css';
import './index.css';

const AuthPage = lazy(() => import('./pages/AuthPage'));
const Dashboard = lazy(() => import('./pages/Dashboard'));
const InsightsPage = lazy(() => import('./pages/InsightsPage'));
const PatternsPage = lazy(() => import('./pages/PatternsPage'));
const DataPage = lazy(() => import('./pages/DataPage'));
const PlanStoryPage = lazy(() => import('./pages/PlanStoryPage'));
const AskPage = lazy(() => import('./pages/AskPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
const SharePage = lazy(() => import('./pages/SharePage'));

function ToastHost({ children }: { children: React.ReactNode }) {
  const { toasts, push, dismiss } = useToasts();
  return (
    <ToastCtx.Provider value={{ push }}>
      {children}
      {toasts.length > 0 && <ToastViewport toasts={toasts} dismiss={dismiss} />}
    </ToastCtx.Provider>
  );
}

function ShareGate() {
  const data = window.location.hash.startsWith('#/share/')
    ? window.location.hash.slice('#/share/'.length)
    : '';
  const [story, setStory] = useState<StoryResult | null>(null);
  const [state, setState] = useState<'loading' | 'ok' | 'bad'>('loading');

  useEffect(() => {
    let active = true;
    decodeStory(data).then((s) => {
      if (!active) return;
      if (s) {
        setStory({ ...s, tone: 'warm', publicCount: 0, privateCount: 0, engine: 'local' });
        setState('ok');
      } else {
        setState('bad');
      }
    });
    return () => {
      active = false;
    };
  }, [data]);

  if (state === 'loading') return <Spinner label="Loading shared story" />;
  if (state === 'bad') return <SharePage invalid />;
  return <SharePage shared={story} />;
}

const pageFallback = <Spinner label="Loading page" />;

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <ThemeProvider>
        <StoreProvider>
          <ToastHost>
            <HashRouter>
              <Suspense fallback={pageFallback}>
                <Routes>
                  <Route path="/signup" element={<AuthPage mode="signup" />} />
                  <Route path="/login" element={<AuthPage mode="login" />} />
                  <Route path="/share/:data" element={<ShareGate />} />
                  <Route element={<AppLayout />}>
                    <Route path="/" element={<Dashboard />} />
                    <Route path="/insights" element={<InsightsPage />} />
                    <Route path="/patterns" element={<PatternsPage />} />
                    <Route path="/data" element={<DataPage />} />
                    <Route path="/plan-story" element={<PlanStoryPage defaultView="all" />} />
                    <Route path="/plan" element={<PlanStoryPage defaultView="plan" />} />
                    <Route path="/story" element={<PlanStoryPage defaultView="story" />} />
                    <Route path="/ask" element={<AskPage />} />
                    <Route path="/settings" element={<SettingsPage />} />
                  </Route>
                  <Route path="*" element={<Navigate to="/" replace />} />
                </Routes>
              </Suspense>
            </HashRouter>
          </ToastHost>
        </StoreProvider>
      </ThemeProvider>
    </ErrorBoundary>
  </React.StrictMode>
);
