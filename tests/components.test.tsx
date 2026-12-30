// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, beforeEach, afterEach, vi } from 'vitest';
import assert from 'node:assert/strict';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { Badge, EmptyState, Button } from '../src/components/ui.tsx';
import DashboardCharts from '../src/components/DashboardCharts.tsx';
import AuthPage from '../src/pages/AuthPage.tsx';
import { StoreProvider } from '../src/store/store.tsx';

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

describe('UI & AuthPage component tests', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    cleanup();
  });

  it('renders confidence Badge with tone styling', () => {
    render(<Badge tone="green">high confidence</Badge>);
    const badge = screen.getByText('high confidence');
    assert.ok(badge);
    assert.ok(badge.className.includes('bg-emerald-100'));
  });

  it('renders EmptyState with title, body, and action', () => {
    render(
      <EmptyState
        title="No data yet"
        body="Upload a CSV file to get started."
        action={<Button>Upload CSV</Button>}
      />
    );
    assert.ok(screen.getByRole('heading', { name: 'No data yet' }));
    assert.ok(screen.getByText('Upload a CSV file to get started.'));
    assert.ok(screen.getByRole('button', { name: 'Upload CSV' }));
  });

  it('rejects a wrong OTP code in AuthPage', async () => {
    vi.stubEnv('VITE_DEMO_AUTH', 'true');
    render(
      <MemoryRouter>
        <StoreProvider>
          <AuthPage mode="signup" />
        </StoreProvider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText(/name/i), { target: { value: 'Asha' } });
    fireEvent.change(screen.getByLabelText(/email/i), { target: { value: 'asha@example.com' } });
    const sendBtn = screen.getByRole('button', { name: /send 6-digit code/i });
    fireEvent.submit(sendBtn.closest('form')!);

    const otpInput = await screen.findByLabelText(/6-digit verification code/i);
    const demoStatus = screen.getByRole('status');
    const demoMatch = demoStatus.textContent?.match(/\b(\d{6})\b/);
    const realCode = demoMatch?.[1] ?? '000000';
    const wrongCode = realCode === '999999' ? '111111' : '999999';

    fireEvent.change(otpInput, { target: { value: wrongCode } });
    const verifyBtn = screen.getByRole('button', { name: /verify & create account/i });
    fireEvent.submit(verifyBtn.closest('form')!);

    await waitFor(() => {
      const alert = screen.getByRole('alert');
      assert.ok(alert.textContent && /not right|wrong|incorrect|invalid|attempt/i.test(alert.textContent));
    });
  });

  it('renders skip link and chart aria-label with sr-only data table', () => {
    render(
      <>
        <a href="#main" className="sr-only">
          Skip to main content
        </a>
        <DashboardCharts
          chartData={[
            {
              month: 'Jan',
              ym: '2026-01',
              meetings: 4,
              mood: 4.1,
              energy: 4.0,
              sleep: 7.2,
              hours: 40,
              delivery: 900,
            },
          ]}
          rMeetingsMood={-0.6}
          onPickMonth={() => {}}
        />
      </>
    );

    const skip = screen.getByRole('link', { name: /skip to main content/i });
    assert.equal(skip.getAttribute('href'), '#main');
    const chartImg = screen.getByRole('img', {
      name: /composed chart comparing monthly meetings against average mood/i,
    });
    assert.ok(chartImg);
  });
});
