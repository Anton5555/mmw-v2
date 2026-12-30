// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { MemberEventTime } from './member-time';

describe('MemberEventTime', () => {
  // V8 can report 'Etc/Unknown', which it then refuses as a `timeZone`.
  it.each(['Etc/Unknown', undefined])(
    'keeps Argentina time when the browser reports the zone %s',
    (timeZone) => {
      // Not Argentina's clock, so converting to the process zone would show.
      const originalTz = process.env.TZ;
      process.env.TZ = 'UTC';
      expect(new Date('2027-01-15T12:00:00Z').getTimezoneOffset()).toBe(0);
      const options = new Intl.DateTimeFormat().resolvedOptions();
      vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockReturnValue({
        ...options,
        timeZone: timeZone as string,
      });
      render(<MemberEventTime date={new Date('2027-03-16T00:00:00Z')} argentina="21:00 hs" />);
      expect(screen.getByText('21:00 hs')).toBeInTheDocument();
      vi.restoreAllMocks();
      if (originalTz === undefined) delete process.env.TZ;
      else process.env.TZ = originalTz;
    }
  );
});
