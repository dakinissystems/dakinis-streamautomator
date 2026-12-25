import { describe, expect, it } from 'vitest';
import { formatKickContent } from '../src/utils/contentFormatter.js';
import { destinationLinkError } from '../src/modules/content/application/destinationLink.js';

describe('Kick publish destination', () => {
  it('updates the channel title for streams and events', () => {
    expect(formatKickContent({ contentType: 'stream', title: 'Noche de ranked' })).toEqual({
      mode: 'channel',
      title: 'Noche de ranked',
    });
    expect(formatKickContent({ contentType: 'event', title: ' torneo ' }).mode).toBe('channel');
  });

  it('turns a post into a chat message capped at 500 characters', () => {
    const formatted = formatKickContent({
      contentType: 'post',
      title: 'Aviso',
      content: 'x'.repeat(600),
    });
    expect(formatted.mode).toBe('chat');
    expect(formatted.text.length).toBeLessThanOrEqual(500);
  });

  it('refuses a Kick retry when the account is not linked', () => {
    expect(destinationLinkError('kick', { integration: null })).toMatch(/Kick not linked/);
    expect(destinationLinkError('kick', { integration: { refreshToken: 'r' } })).toBeNull();
  });
});
