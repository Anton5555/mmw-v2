'use client';

import * as React from 'react';
import { Check, Search, SlidersHorizontal } from 'lucide-react';

import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { cn } from '@/lib/utils';

export type FilterOption = {
  value: string;
  label: string;
};

/** Lower case without accents, so "accion" finds "Acción". */
const fold = (text: string) =>
  text.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

type FilterComboboxProps = {
  options: FilterOption[];
  selected: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  emptyMessage?: string;
  groupLabel?: string;
  className?: string;
  disabled?: boolean;
  icon?: React.ReactElement<{ className?: string }>;
};

export function FilterCombobox({
  options,
  selected = [],
  onChange,
  placeholder = 'Buscar...',
  emptyMessage = 'No se encontraron opciones.',
  groupLabel = 'Opciones',
  className,
  disabled = false,
  icon,
}: FilterComboboxProps) {
  const [open, setOpen] = React.useState(false);
  const [search, setSearch] = React.useState('');
  // By value, not index: the options can change after a server refresh.
  const [activeValue, setActiveValue] = React.useState<string | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const id = React.useId();
  const listboxId = `${id}-listbox`;
  // By value, so screen readers notice when typing changes the first match.
  const optionId = (value: string) => `${id}-${encodeURIComponent(value)}`;
  const selectedCount = selected.length;

  // Filter options based on search
  const matching = (text: string) =>
    options.filter((option) => fold(option.label).includes(fold(text)));
  const filteredOptions = matching(search);
  const activeIndex = filteredOptions.findIndex((o) => o.value === activeValue);

  // Handle selection changes
  const handleSelect = (value: string) => {
    const isSelected = selected.includes(value);
    const newSelected = isSelected
      ? selected.filter((v) => v !== value)
      : [...selected, value];

    onChange(newSelected);
  };

  // Clear all selections
  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange([]);
    // This button unmounts, so keyboard users (detail 0) go back to the input.
    if (e.detail === 0) inputRef.current?.focus();
  };

  const handleSearch = (text: string) => {
    setSearch(text);
    setActiveValue(text.trim() ? (matching(text)[0]?.value ?? null) : null);
    // Show the first match even if the list was scrolled down.
    const list = document.getElementById(listboxId);
    if (list) list.scrollTop = 0;
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      if (activeIndex >= 0) handleSelect(filteredOptions[activeIndex].value);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const count = filteredOptions.length;
      if (!count) return;
      const next =
        e.key === 'ArrowDown'
          ? (activeIndex + 1) % count
          : (activeIndex <= 0 ? count : activeIndex) - 1;
      const { value } = filteredOptions[next];
      setActiveValue(value);
      document
        .getElementById(optionId(value))
        ?.scrollIntoView({ block: 'nearest' });
    }
  };

  return (
    <Popover
      open={open}
      onOpenChange={(val) => {
        setOpen(val);
        if (!val) {
          setSearch('');
          setActiveValue(null);
        }
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-expanded={open}
          disabled={disabled}
          className={cn(
            'relative inline-flex h-9 pointer-coarse:h-11 items-center gap-2 rounded-md border bg-transparent px-3 py-2 text-sm text-muted-foreground transition-colors cursor-pointer hover:bg-accent hover:text-accent-foreground',
            {
              'border-primary bg-primary/10 text-primary hover:bg-primary/20':
                selectedCount > 0,
            },
            className
          )}
        >
          {icon ? (
            React.cloneElement(icon, {
              className: cn('h-4 w-4', {
                'text-primary': selectedCount > 0,
              }),
            })
          ) : (
            <SlidersHorizontal
              className={cn('h-4 w-4', {
                'text-primary': selectedCount > 0,
              })}
            />
          )}
          <span className={selectedCount > 0 ? 'font-medium' : ''}>
            {groupLabel}
          </span>
          {selectedCount > 0 && (
            <Badge variant="secondary" className="ml-1 px-1.5 py-0.5 text-xs">
              {selectedCount}
            </Badge>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        className="w-64 p-0"
        align="start"
        aria-label={groupLabel}
      >
        {/* Search input */}
        <div className="flex items-center gap-2 border-b p-2">
          <Search className="h-4 w-4 text-muted-foreground shrink-0" />
          <Input
            ref={inputRef}
            role="combobox"
            aria-label={groupLabel}
            aria-autocomplete="list"
            aria-expanded={filteredOptions.length > 0}
            aria-controls={filteredOptions.length > 0 ? listboxId : undefined}
            aria-activedescendant={
              activeValue !== null && activeIndex >= 0
                ? optionId(activeValue)
                : undefined
            }
            autoComplete="off"
            placeholder={placeholder}
            value={search}
            onChange={(e) => handleSearch(e.target.value)}
            onKeyDown={handleKeyDown}
            className="h-10 border-0 p-0 focus-visible:ring-0 focus-visible:ring-offset-0"
          />
          {selectedCount > 0 && (
            <button
              type="button"
              onClick={handleClear}
              className="-mr-2 inline-flex min-h-9 items-center whitespace-nowrap px-2 text-sm text-muted-foreground hover:text-foreground active:text-foreground"
            >
              Limpiar
            </button>
          )}
        </div>

        {/* Options list */}
        {filteredOptions.length === 0 ? (
          <div className="p-1">
            <div className="px-3 py-6 text-center text-sm text-muted-foreground">
              {emptyMessage}
            </div>
          </div>
        ) : (
          <div
            id={listboxId}
            role="listbox"
            aria-label={groupLabel}
            aria-multiselectable
            className="p-1"
            style={{ maxHeight: '256px', overflowY: 'auto' }}
          >
            {filteredOptions.map((option, index) => {
              const isSelected = selected.includes(option.value);

              return (
                <div
                  key={option.value}
                  id={optionId(option.value)}
                  role="option"
                  aria-selected={isSelected}
                  // Focus stays in the input, so the arrows keep working.
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    setActiveValue(option.value);
                    handleSelect(option.value);
                  }}
                  className={cn(
                    'relative flex w-full cursor-pointer select-none items-center gap-2 rounded-sm px-2 py-2 pointer-coarse:py-3 text-sm outline-hidden hover:bg-accent hover:text-accent-foreground',
                    { 'bg-accent/50': isSelected },
                    index === activeIndex && 'bg-accent text-accent-foreground'
                  )}
                >
                  <div
                    className={cn(
                      'flex h-4 w-4 shrink-0 items-center justify-center rounded border',
                      isSelected
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-muted-foreground/50'
                    )}
                  >
                    {isSelected && <Check className="h-3 w-3 shrink-0" />}
                  </div>
                  <span>{option.label}</span>
                </div>
              );
            })}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
