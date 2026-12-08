import { describe, expect, it } from 'vitest';
import { createListFormSchema } from './lists';

const base = {
  mode: 'open',
  name: 'Noir',
  letterboxdUrl: '',
  imgUrl: 'https://img/x.jpg',
  tags: 'a',
  ownerId: 'owner',
} as const;

describe('createListFormSchema description', () => {
  it('accepts 2500 characters', () => {
    const result = createListFormSchema.safeParse({
      ...base,
      description: 'a'.repeat(2500),
    });
    expect(result.success).toBe(true);
  });

  it('rejects 2501 characters with a clear message', () => {
    const result = createListFormSchema.safeParse({
      ...base,
      description: 'a'.repeat(2501),
    });
    expect(result.success).toBe(false);
    expect(!result.success && result.error.issues[0].message).toBe(
      'La descripción puede tener hasta 2500 caracteres'
    );
  });
});
