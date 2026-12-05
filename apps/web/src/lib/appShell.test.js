import { describe, expect, it } from 'vitest';
import { dakinisMinimalShell, dakinisOverlayShell } from './appShell';

describe('app shell', () => {
  it('keeps login and hub sso free of the app chrome', () => {
    expect(dakinisMinimalShell('/login')).toBe(true);
    expect(dakinisMinimalShell('/auth/hub-sso')).toBe(true);
    expect(dakinisMinimalShell('/auth/callback')).toBe(true);
  });

  it('treats OBS overlays as a bare shell', () => {
    expect(dakinisMinimalShell('/overlay/nextstream')).toBe(true);
    expect(dakinisMinimalShell('/overlay/poll')).toBe(true);
    expect(dakinisMinimalShell('/overlay/roulette')).toBe(true);
    expect(dakinisOverlayShell('/overlay/goal')).toBe(true);
  });

  it('keeps the dashboard inside the app chrome', () => {
    expect(dakinisMinimalShell('/dashboard')).toBe(false);
    expect(dakinisOverlayShell('/dashboard')).toBe(false);
    expect(dakinisMinimalShell('/overlay')).toBe(true);
  });
});
