import { describe, expect, it } from 'vitest';
import { distinctOriginalTitle } from './original-title';

describe('distinctOriginalTitle', () => {
  it('returns the original title when it differs', () => {
    expect(distinctOriginalTitle({ title: 'Parasite', originalTitle: '기생충' })).toBe('기생충');
  });

  it('returns null when it repeats the title, ignoring case and spaces', () => {
    expect(distinctOriginalTitle({ title: 'Heat', originalTitle: 'Heat' })).toBeNull();
    expect(distinctOriginalTitle({ title: 'Heat', originalTitle: ' HEAT ' })).toBeNull();
  });
});
