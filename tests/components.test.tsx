// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { describe, it, beforeEach, afterEach, vi } from 'vitest';
import assert from 'node:assert/strict';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

import { Badge, EmptyState, Button } from '../src/components/ui.tsx';
import AuthPage from '../src/pages/AuthPage.tsx';
import { StoreProvider } from '../src/store/store.tsx';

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
    fireEvent.click(screen.getByRole('button', { name: /send 6-digit code/i }));

    const otpInput = await screen.findByLabelText(/6-digit verification code/i);
    const demoStatus = screen.getByRole('status');
    const demoMatch = demoStatus.textContent?.match(/\b(\d{6})\b/);
    const realCode = demoMatch?.[1] ?? '000000';
    const wrongCode = realCode === '999999' ? '111111' : '999999';

    fireEvent.change(otpInput, { target: { value: wrongCode } });
    fireEvent.click(screen.getByRole('button', { name: /verify & create account/i }));

    await waitFor(() => {
      const alert = screen.getByRole('alert');
      assert.ok(alert.textContent && /wrong|incorrect|invalid|attempt/i.test(alert.textContent));
    });
  });
});
