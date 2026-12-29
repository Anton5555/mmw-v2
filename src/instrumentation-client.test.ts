import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

vi.mock('@sentry/nextjs', () => ({
  init: vi.fn(),
  captureRouterTransitionStart: vi.fn(),
}));

describe('instrumentation-client', () => {
  it('turns jitless on in the config zod uses', async () => {
    await import('./instrumentation-client');
    expect(z.config().jitless).toBe(true);
  });
});
