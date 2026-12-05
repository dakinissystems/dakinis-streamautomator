import { describe, expect, it } from 'vitest';
import { applyParams } from './LanguageContext';

describe('applyParams', () => {
  it('fills both {{year}} and {year}', () => {
    expect(applyParams('© {{year}} ', { year: 2026 })).toBe('© 2026 ');
    expect(applyParams('Hola {name}', { name: 'Ana' })).toBe('Hola Ana');
  });
});