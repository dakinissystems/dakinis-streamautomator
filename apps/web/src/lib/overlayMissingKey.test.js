import { describe, expect, it } from 'vitest';
import { OVERLAY_MISSING_KEY_HINT, overlayMissingKeyMessage } from './overlayMissingKey';

describe('overlayMissingKey', () => {
  it('guides creators to Settings → Bots → Overlays when key is missing', () => {
    expect(OVERLAY_MISSING_KEY_HINT).toMatch(/Settings → Bots → Overlays/);
    expect(OVERLAY_MISSING_KEY_HINT).not.toMatch(/Missing \?key=API_KEY/);
    expect(overlayMissingKeyMessage(false)).toBe(OVERLAY_MISSING_KEY_HINT);
    expect(overlayMissingKeyMessage(true)).toBe('');
  });
});
