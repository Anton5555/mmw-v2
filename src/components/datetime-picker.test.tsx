// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { DateTimePicker } from './datetime-picker';

vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
);

describe('DateTimePicker', () => {
  it('moving to another month keeps the picked day and hour', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(<DateTimePicker value={new Date(2027, 2, 15, 21, 0)} onChange={onChange} />);
    const trigger = screen.getByRole('button', { name: /2027/ });
    await user.click(trigger);

    await user.click(screen.getByRole('button', { name: /next month/i }));
    expect(onChange).not.toHaveBeenCalled();
    expect(trigger).toHaveTextContent('15 de marzo de 2027 21:00');

    fireEvent.keyDown(screen.getByDisplayValue('21'), { key: 'ArrowUp' });
    expect(onChange).toHaveBeenLastCalledWith(new Date(2027, 2, 15, 22, 0));
    expect(trigger).toHaveTextContent('15 de marzo de 2027 22:00');

    await user.click(screen.getByText('20', { selector: 'button' }));
    expect(onChange).toHaveBeenLastCalledWith(new Date(2027, 3, 20, 22, 0));
  });
});
