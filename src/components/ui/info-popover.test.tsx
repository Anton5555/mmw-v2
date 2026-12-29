// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/hooks/use-mobile', () => ({ useIsTouch: () => false }));

import { InfoPopover } from './info-popover';

// Radix measures the open tooltip, and jsdom has no ResizeObserver.
beforeEach(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
});

function setup() {
  const onClick = vi.fn();
  const onSubmit = vi.fn();
  render(
    <form onSubmit={onSubmit}>
      <InfoPopover content="Participantes">
        <button type="button" onClick={onClick}>
          Top 10
        </button>
      </InfoPopover>
    </form>
  );
  return {
    user: userEvent.setup(),
    trigger: screen.getByRole('button', { name: 'Top 10' }),
    onClick,
    onSubmit,
  };
}

describe('InfoPopover on a hover device', () => {
  it.each(['{Enter}', ' '])('opens with %j after Escape closed it', async (key) => {
    const { user, onClick } = setup();

    await user.tab();
    expect(screen.getByRole('tooltip')).toHaveTextContent('Participantes');
    await user.keyboard('{Escape}');
    expect(screen.queryByRole('tooltip')).toBeNull();

    await user.keyboard(key);
    expect(screen.getByRole('tooltip')).toHaveTextContent('Participantes');
    // Pressing again keeps it open.
    await user.keyboard(key);
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it('closes on a mouse click without submitting anything', async () => {
    const { user, trigger, onClick, onSubmit } = setup();

    await user.tab();
    expect(screen.getByRole('tooltip')).toBeInTheDocument();
    await user.click(trigger);

    expect(screen.queryByRole('tooltip')).toBeNull();
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
