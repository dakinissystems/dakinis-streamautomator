import { describe, expect, it } from 'vitest';
import { rollupContentStatus } from '../src/modules/content/application/publicationStatus.js';

describe('rollupContentStatus', () => {
  it('marks content published only when every destination published', () => {
    expect(rollupContentStatus(['published', 'published'])).toBe('published');
  });

  it('marks content retrying when a destination is waiting to retry', () => {
    expect(rollupContentStatus(['retrying'])).toBe('retrying');
    expect(rollupContentStatus(['published', 'retrying'])).toBe('retrying');
  });

  it('marks content failed when every destination failed', () => {
    expect(rollupContentStatus(['failed'])).toBe('failed');
  });

  it('keeps queued while another destination is still waiting', () => {
    expect(rollupContentStatus(['failed', 'queued'])).toBe('queued');
  });
});
