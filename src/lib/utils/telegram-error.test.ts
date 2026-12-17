import { describe, expect, it, vi } from 'vitest';
import { AppError } from '@/lib/errors';
import {
  logBackgroundTelegramError,
  telegramAppError,
  withTelegramError,
} from './telegram-error';

describe('telegramAppError', () => {
  it('adds the Telegram error message as the detail', () => {
    const error = telegramAppError(
      new Error('Telegram API error (sendMessage): chat not found')
    );
    expect(error).toBeInstanceOf(AppError);
    expect(error.message).toBe(
      'No se pudo enviar a Telegram: Telegram API error (sendMessage): chat not found'
    );
  });

  it('has no detail when the error carries no message', () => {
    expect(telegramAppError('boom').message).toBe('No se pudo enviar a Telegram');
    expect(telegramAppError(new Error('')).message).toBe(
      'No se pudo enviar a Telegram'
    );
  });
});

describe('withTelegramError', () => {
  it('returns the result of a successful send', async () => {
    await expect(withTelegramError(async () => 42)).resolves.toBe(42);
  });

  it('turns a failed send into an AppError', async () => {
    await expect(
      withTelegramError(async () => {
        throw new Error('timeout');
      })
    ).rejects.toMatchObject({
      name: 'TelegramSendError',
      detail: 'timeout',
      message: 'No se pudo enviar a Telegram: timeout',
    });
  });
});

describe('logBackgroundTelegramError', () => {
  it('only warns for a Telegram failure the send already logged', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    logBackgroundTelegramError('label', telegramAppError(new Error('x')));
    expect(warn).toHaveBeenCalledOnce();
    expect(err).not.toHaveBeenCalled();
  });

  it('logs anything else as an error so Sentry gets it', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    logBackgroundTelegramError('label', new Error('db down'));
    expect(err).toHaveBeenCalledOnce();
    expect(warn).not.toHaveBeenCalled();
  });
});
