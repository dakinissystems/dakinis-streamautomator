import { afterEach, describe, expect, it, vi } from 'vitest';

const refreshAccessToken = vi.fn();
const setCredentials = vi.fn();

vi.mock('googleapis', () => ({
  google: {
    auth: {
      OAuth2: vi.fn(function OAuth2() {
        this.setCredentials = setCredentials;
        this.refreshAccessToken = refreshAccessToken;
      }),
    },
    youtube: vi.fn(),
  },
}));

vi.mock('../src/utils/logger.js', () => ({
  default: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

const ORIGINAL_ENV = {
  NODE_ENV: process.env.NODE_ENV,
  BACKEND_URL: process.env.BACKEND_URL,
  YOUTUBE_REDIRECT_URI: process.env.YOUTUBE_REDIRECT_URI,
};

afterEach(() => {
  for (const [key, value] of Object.entries(ORIGINAL_ENV)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  vi.clearAllMocks();
});

describe('YouTube token refresh', () => {
  it('returns the refreshed access token and expiry', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.BACKEND_URL;
    delete process.env.YOUTUBE_REDIRECT_URI;
    refreshAccessToken.mockResolvedValue({
      credentials: {
        access_token: 'ya29.new',
        refresh_token: '1//new',
        expiry_date: Date.parse('2026-12-30T18:00:00.000Z'),
      },
    });

    const { refreshYoutubeAccessToken } = await import('../src/utils/youtubePublish.js');
    const result = await refreshYoutubeAccessToken('1//old');

    expect(setCredentials).toHaveBeenCalledWith({ refresh_token: '1//old' });
    expect(result.accessToken).toBe('ya29.new');
    expect(result.refreshToken).toBe('1//new');
    expect(result.expiresAt.toISOString()).toBe('2026-12-30T18:00:00.000Z');
  });
});
