import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// Store original window.location
const originalLocation = window.location;

describe('API Configuration', () => {
  beforeEach(() => {
    // Reset modules before each test
    vi.resetModules();
  });

  afterEach(() => {
    // Restore window.location after each test
    Object.defineProperty(window, 'location', {
      value: originalLocation,
      writable: true,
    });
    vi.unstubAllEnvs();
  });

  describe('isCaddyRouted', () => {
    it('returns true for hostname ending with .localhost', async () => {
      Object.defineProperty(window, 'location', {
        value: { hostname: 'f4d61857.localhost', protocol: 'http:' },
        writable: true,
      });

      const { isCaddyRouted } = await import('../api.js');
      expect(isCaddyRouted()).toBe(true);
    });

    it('returns false for plain localhost', async () => {
      Object.defineProperty(window, 'location', {
        value: { hostname: 'localhost', protocol: 'http:' },
        writable: true,
      });

      const { isCaddyRouted } = await import('../api.js');
      expect(isCaddyRouted()).toBe(false);
    });

    it('returns true for api subdomain of .localhost', async () => {
      Object.defineProperty(window, 'location', {
        value: { hostname: 'api.f4d61857.localhost', protocol: 'http:' },
        writable: true,
      });

      const { isCaddyRouted } = await import('../api.js');
      expect(isCaddyRouted()).toBe(true);
    });

    it('returns true for main.localhost', async () => {
      Object.defineProperty(window, 'location', {
        value: { hostname: 'main.localhost', protocol: 'http:' },
        writable: true,
      });

      const { isCaddyRouted } = await import('../api.js');
      expect(isCaddyRouted()).toBe(true);
    });
  });

  describe('getAdwId', () => {
    it('extracts ADW ID from simple hostname', async () => {
      Object.defineProperty(window, 'location', {
        value: { hostname: 'main.localhost', protocol: 'http:' },
        writable: true,
      });

      const { getAdwId } = await import('../api.js');
      expect(getAdwId()).toBe('main');
    });

    it('extracts ADW ID from api subdomain', async () => {
      Object.defineProperty(window, 'location', {
        value: { hostname: 'api.f4d61857.localhost', protocol: 'http:' },
        writable: true,
      });

      const { getAdwId } = await import('../api.js');
      expect(getAdwId()).toBe('f4d61857');
    });

    it('extracts ADW ID from adw subdomain', async () => {
      Object.defineProperty(window, 'location', {
        value: { hostname: 'adw.myproject.localhost', protocol: 'http:' },
        writable: true,
      });

      const { getAdwId } = await import('../api.js');
      expect(getAdwId()).toBe('myproject');
    });

    it('returns null for plain localhost', async () => {
      Object.defineProperty(window, 'location', {
        value: { hostname: 'localhost', protocol: 'http:' },
        writable: true,
      });

      const { getAdwId } = await import('../api.js');
      expect(getAdwId()).toBeNull();
    });
  });

  describe('getBackendUrl', () => {
    it('auto-detects backend URL from Caddy hostname', async () => {
      Object.defineProperty(window, 'location', {
        value: { hostname: 'f4d61857.localhost', protocol: 'http:' },
        writable: true,
      });

      const { getBackendUrl } = await import('../api.js');
      expect(getBackendUrl()).toBe('http://api.f4d61857.localhost');
    });

    it('uses https for secure protocol', async () => {
      Object.defineProperty(window, 'location', {
        value: { hostname: 'f4d61857.localhost', protocol: 'https:' },
        writable: true,
      });

      const { getBackendUrl } = await import('../api.js');
      expect(getBackendUrl()).toBe('https://api.f4d61857.localhost');
    });

    it('defaults to main.localhost for plain localhost in development', async () => {
      Object.defineProperty(window, 'location', {
        value: { hostname: 'localhost', protocol: 'http:' },
        writable: true,
      });

      const { getBackendUrl } = await import('../api.js');
      expect(getBackendUrl()).toBe('http://api.main.localhost');
    });

    it('works from api subdomain context', async () => {
      Object.defineProperty(window, 'location', {
        value: { hostname: 'api.myproject.localhost', protocol: 'http:' },
        writable: true,
      });

      const { getBackendUrl } = await import('../api.js');
      expect(getBackendUrl()).toBe('http://api.myproject.localhost');
    });
  });

  describe('getAdwUrl', () => {
    it('derives WebSocket URL from backend URL', async () => {
      Object.defineProperty(window, 'location', {
        value: { hostname: 'f4d61857.localhost', protocol: 'http:' },
        writable: true,
      });

      const { getAdwUrl } = await import('../api.js');
      expect(getAdwUrl()).toBe('ws://adw.f4d61857.localhost');
    });

    it('uses wss protocol for https', async () => {
      Object.defineProperty(window, 'location', {
        value: { hostname: 'f4d61857.localhost', protocol: 'https:' },
        writable: true,
      });

      const { getAdwUrl } = await import('../api.js');
      expect(getAdwUrl()).toBe('wss://adw.f4d61857.localhost');
    });
  });

  describe('legacy getWebSocketUrl alias', () => {
    it('is an alias for getAdwUrl', async () => {
      Object.defineProperty(window, 'location', {
        value: { hostname: 'f4d61857.localhost', protocol: 'http:' },
        writable: true,
      });

      const { getAdwUrl, getWebSocketUrl } = await import('../api.js');
      expect(getWebSocketUrl()).toBe(getAdwUrl());
    });
  });

  describe('exported constants', () => {
    it('exports ADW_TRIGGER_ENDPOINT with /ws/trigger suffix', async () => {
      Object.defineProperty(window, 'location', {
        value: { hostname: 'f4d61857.localhost', protocol: 'http:' },
        writable: true,
      });

      const { ADW_TRIGGER_ENDPOINT } = await import('../api.js');
      expect(ADW_TRIGGER_ENDPOINT).toBe('ws://adw.f4d61857.localhost/ws/trigger');
    });

    it('exports ADW_URL correctly', async () => {
      Object.defineProperty(window, 'location', {
        value: { hostname: 'f4d61857.localhost', protocol: 'http:' },
        writable: true,
      });

      const { ADW_URL } = await import('../api.js');
      expect(ADW_URL).toBe('ws://adw.f4d61857.localhost');
    });

    it('exports legacy WS_URL as alias for ADW_URL', async () => {
      Object.defineProperty(window, 'location', {
        value: { hostname: 'f4d61857.localhost', protocol: 'http:' },
        writable: true,
      });

      const { ADW_URL, WS_URL } = await import('../api.js');
      expect(WS_URL).toBe(ADW_URL);
    });

    it('exports API_HOST correctly', async () => {
      Object.defineProperty(window, 'location', {
        value: { hostname: 'main.localhost', protocol: 'http:' },
        writable: true,
      });

      const { API_HOST } = await import('../api.js');
      expect(API_HOST).toBe('api.main.localhost');
    });
  });
});
