import React, { useState, useEffect } from 'react';
import ReactDOM from 'react-dom/client';
import { HashRouter, Routes, Route, Navigate } from 'react-router-dom';
import AppLayout from './components/AppLayout';
import AuthPage from './pages/AuthPage';
import Dashboard from './pages/Dashboard';
import DataPage from './pages/DataPage';
import InsightsPage from './pages/InsightsPage';
import AskPage from './pages/AskPage';
import PlanPage from './pages/PlanPage';
import StoryPage from './pages/StoryPage';
import SharePage from './pages/SharePage';
import SettingsPage from './pages/SettingsPage';
import { StoreProvider } from './store/store';
import { ThemeProvider } from './store/theme';
import { ToastCtx, ToastViewport } from './components/ui';
import { useToasts } from './components/toast';
import { decodeStory } from './lib/share';
import type { StoryResult } from './lib/types';
import './index.css';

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
    decodeStory(data).then((s) => {
      if (s) { setStory({ ...s, tone: 'warm', publicCount: 0, privateCount: 0, engine: 'local' }); setState('ok'); }
      else setState('bad');
    });
  }, [data]);

  if (state === 'loading') return null;
  if (state === 'bad') return <SharePage invalid />;
  return <SharePage shared={story} />;
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ThemeProvider>
      <StoreProvider>
        <ToastHost>
          <HashRouter>
          <Routes>
            <Route path="/signup" element={<AuthPage mode="signup" />} />
            <Route path="/login" element={<AuthPage mode="login" />} />
            <Route path="/share/:data" element={<ShareGate />} />
            <Route element={<AppLayout />}>
              <Route path="/" element={<Dashboard />} />
              <Route path="/data" element={<DataPage />} />
              <Route path="/insights" element={<InsightsPage />} />
              <Route path="/ask" element={<AskPage />} />
              <Route path="/plan" element={<PlanPage />} />
              <Route path="/story" element={<StoryPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          </HashRouter>
        </ToastHost>
      </StoreProvider>
    </ThemeProvider>
  </React.StrictMode>
);
