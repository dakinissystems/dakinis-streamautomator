import { afterEach, describe, expect, it } from 'vitest';
import {
  getBackendPublicUrl,
  getEventSubCallbackUrl,
  getFrontendPublicUrl,
  getKickRedirectUri,
  getYoutubeRedirectUri,
} from '../src/utils/publicUrls.js';

const ENV_KEYS = [
  'NODE_ENV',
  'BACKEND_URL',
  'PUBLIC_API_URL',
  'API_PUBLIC_URL',
  'TWITCH_OAUTH_REDIRECT_BASE_URL',
  'RAILWAY_PUBLIC_DOMAIN',
  'RAILWAY_ENVIRONMENT',
  'RAILWAY_ENVIRONMENT_NAME',
  'YOUTUBE_REDIRECT_URI',
  'KICK_REDIRECT_URI',
  'FRONTEND_URL',
  'PUBLIC_FRONTEND_URL',
  'FRONTEND_URLS',
];

const ORIGINAL_ENV = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));

function restoreEnv() {
  for (const key of ENV_KEYS) {
    if (ORIGINAL_ENV[key] === undefined) delete process.env[key];
    else process.env[key] = ORIGINAL_ENV[key];
  }
}

afterEach(() => {
  restoreEnv();
});

describe('production-safe callback URLs', () => {
  it('uses the hosted API URL when production has no BACKEND_URL', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.BACKEND_URL;
    delete process.env.PUBLIC_API_URL;
    delete process.env.API_PUBLIC_URL;
    delete process.env.TWITCH_OAUTH_REDIRECT_BASE_URL;
    delete process.env.RAILWAY_PUBLIC_DOMAIN;
    delete process.env.RAILWAY_ENVIRONMENT;
    delete process.env.RAILWAY_ENVIRONMENT_NAME;
    delete process.env.YOUTUBE_REDIRECT_URI;
    delete process.env.KICK_REDIRECT_URI;

    expect(getBackendPublicUrl()).toBe('https://api.streamautomator.com');
    expect(getEventSubCallbackUrl()).toBe('https://api.streamautomator.com/api/webhooks/twitch/eventsub');
    expect(getYoutubeRedirectUri()).toBe('https://api.streamautomator.com/api/youtube/callback');
    expect(getKickRedirectUri()).toBe('https://api.streamautomator.com/api/kick/callback');
  });

  it('ignores a localhost BACKEND_URL in production', () => {
    process.env.NODE_ENV = 'production';
    process.env.BACKEND_URL = 'http://localhost:5000';
    delete process.env.PUBLIC_API_URL;
    delete process.env.API_PUBLIC_URL;
    delete process.env.TWITCH_OAUTH_REDIRECT_BASE_URL;
    delete process.env.RAILWAY_PUBLIC_DOMAIN;
    delete process.env.RAILWAY_ENVIRONMENT;
    delete process.env.RAILWAY_ENVIRONMENT_NAME;
    delete process.env.YOUTUBE_REDIRECT_URI;
    delete process.env.KICK_REDIRECT_URI;

    expect(getEventSubCallbackUrl()).toBe('https://api.streamautomator.com/api/webhooks/twitch/eventsub');
    expect(getYoutubeRedirectUri()).toBe('https://api.streamautomator.com/api/youtube/callback');
  });

  it('keeps explicit OAuth redirect overrides', () => {
    process.env.NODE_ENV = 'production';
    process.env.YOUTUBE_REDIRECT_URI = 'https://api.example.test/api/youtube/callback';
    process.env.KICK_REDIRECT_URI = 'https://api.example.test/api/kick/callback';

    expect(getYoutubeRedirectUri()).toBe('https://api.example.test/api/youtube/callback');
    expect(getKickRedirectUri()).toBe('https://api.example.test/api/kick/callback');
  });

  it('does not send staging callbacks to the production API host', () => {
    process.env.NODE_ENV = 'production';
    process.env.RAILWAY_ENVIRONMENT = 'staging';
    delete process.env.BACKEND_URL;
    delete process.env.PUBLIC_API_URL;
    delete process.env.API_PUBLIC_URL;
    delete process.env.TWITCH_OAUTH_REDIRECT_BASE_URL;
    delete process.env.RAILWAY_PUBLIC_DOMAIN;
    delete process.env.YOUTUBE_REDIRECT_URI;
    delete process.env.KICK_REDIRECT_URI;
    delete process.env.FRONTEND_URL;
    delete process.env.PUBLIC_FRONTEND_URL;
    delete process.env.FRONTEND_URLS;

    expect(getBackendPublicUrl()).toBe('');
    expect(() => getEventSubCallbackUrl()).toThrow(/Public API URL is not configured/);
    expect(getFrontendPublicUrl()).toBe('');
  });
});
