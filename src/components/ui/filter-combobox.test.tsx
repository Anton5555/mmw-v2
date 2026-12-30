// @vitest-environment jsdom
import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { FilterCombobox } from './filter-combobox';

beforeEach(() => {
  // Radix measures the popover, and jsdom has no ResizeObserver or scrollIntoView.
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  );
  Element.prototype.scrollIntoView = vi.fn();
});

const options = [
  { value: 'drama', label: 'Drama' },
  { value: 'action', label: 'Acción' },
  { value: 'comedy', label: 'Comedia' },
];

function Wrapper({ onChange }: { onChange: (values: string[]) => void }) {
  const [selected, setSelected] = useState<string[]>([]);
  return (
    <FilterCombobox
      groupLabel="Géneros"
      options={options}
      selected={selected}
      onChange={(values) => {
        setSelected(values);
        onChange(values);
      }}
    />
  );
}

/** Renders and opens the dropdown with the keyboard. */
async function open() {
  const onChange = vi.fn();
  const user = userEvent.setup();
  render(<Wrapper onChange={onChange} />);
  const trigger = screen.getByRole('button', { name: 'Géneros' });
  await user.tab();
  await user.keyboard('{Enter}');
  const input = screen.getByRole('combobox', { name: 'Géneros' });
  return { user, onChange, trigger, input };
}

/** Label of the option aria-activedescendant points to. */
function active(input: HTMLElement) {
  const id = input.getAttribute('aria-activedescendant');
  return id && document.getElementById(id)?.textContent;
}

describe('FilterCombobox with the keyboard', () => {
  it('focuses the input and moves through the options, wrapping', async () => {
    const { user, input } = await open();

    expect(input).toHaveFocus();
    expect(active(input)).toBeNull();
    await user.keyboard('{ArrowUp}');
    expect(active(input)).toBe('Comedia');
    await user.keyboard('{ArrowDown}');
    expect(active(input)).toBe('Drama');
    await user.keyboard('{ArrowDown}');
    expect(active(input)).toBe('Acción');
    await user.keyboard('{ArrowUp}{ArrowUp}');
    expect(active(input)).toBe('Comedia');
  });

  it('toggles with Enter, keeping the list open', async () => {
    const { user, onChange, input } = await open();

    await user.keyboard('{Enter}');
    expect(onChange).not.toHaveBeenCalled();

    await user.keyboard('{ArrowDown}{Enter}{ArrowDown}{Enter}');
    expect(onChange).toHaveBeenLastCalledWith(['drama', 'action']);
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenLastCalledWith(['drama']);
    expect(screen.getByRole('listbox')).toBeInTheDocument();
    expect(active(input)).toBe('Acción');
  });

  it('activates the first match while typing, ignoring accents', async () => {
    const { user, onChange, input } = await open();

    await user.keyboard('accion');
    expect(active(input)).toBe('Acción');
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenLastCalledWith(['action']);

    await user.clear(input);
    expect(active(input)).toBeNull();

    await user.keyboard('zzz{ArrowDown}{Enter}');
    expect(screen.getByText('No se encontraron opciones.')).toBeInTheDocument();
    expect(screen.queryByRole('listbox')).toBeNull();
    expect(input).toHaveAttribute('aria-expanded', 'false');
    expect(input).not.toHaveAttribute('aria-controls');
    expect(input).not.toHaveAttribute('aria-activedescendant');
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it('closes with Escape and starts clean when reopened', async () => {
    const { user, trigger } = await open();

    await user.keyboard('com{Escape}');
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(trigger).toHaveFocus();

    await user.keyboard('{Enter}');
    const input = screen.getByRole('combobox');
    expect(input).toHaveValue('');
    expect(active(input)).toBeNull();
  });

  it('keeps focus in the input after clicking an option or Limpiar', async () => {
    const { user, onChange, input } = await open();

    await user.click(screen.getByRole('option', { name: 'Comedia' }));
    expect(input).toHaveFocus();
    expect(active(input)).toBe('Comedia');

    await user.tab();
    expect(screen.getByRole('button', { name: 'Limpiar' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(onChange).toHaveBeenLastCalledWith([]);
    expect(input).toHaveFocus();
  });
});
