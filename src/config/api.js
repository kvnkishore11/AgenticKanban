/**
 * API Configuration
 *
 * All routing is handled by Caddy using hostname-based patterns:
 * - Frontend: <adw_id>.localhost
 * - API Backend: api.<adw_id>.localhost
 * - WebSocket: adw.<adw_id>.localhost (distinct from API for real-time communication)
 *
 * No port-based fallbacks - Caddy is the single source of truth.
 */

/**
 * Check if hostname follows Caddy routing pattern
 * @returns {boolean}
 */
function isCaddyRouted() {
  if (typeof window === 'undefined' || !window.location) return false;
  const hostname = window.location.hostname;
  if (!hostname) return false;
  return hostname.endsWith('.localhost') && hostname !== 'localhost';
}

/**
 * Get the current ADW ID from hostname
 * @returns {string|null} The ADW ID or null if not in Caddy-routed context
 */
function getAdwId() {
  if (typeof window === 'undefined' || !window.location) return null;
  const hostname = window.location.hostname;
  if (!hostname || !hostname.endsWith('.localhost') || hostname === 'localhost') return null;

  // Extract ADW ID: "main.localhost" -> "main", "api.main.localhost" -> "main"
  const parts = hostname.replace('.localhost', '').split('.');
  // If it's api.xxx or adw.xxx, return xxx; otherwise return the whole thing
  if (parts.length > 1 && (parts[0] === 'api' || parts[0] === 'adw')) {
    return parts.slice(1).join('.');
  }
  return parts.join('.');
}

/**
 * Get the backend URL based on Caddy hostname routing
 * @returns {string} The backend URL
 */
function getBackendUrl() {
  if (typeof window === 'undefined' || !window.location) {
    // Server-side or test environment - use test mock URL
    return 'http://api.test.localhost';
  }

  const hostname = window.location.hostname;
  const protocol = window.location.protocol || 'http:';

  // Caddy routing: derive API URL from current hostname
  if (hostname.endsWith('.localhost') && hostname !== 'localhost') {
    const adwId = getAdwId();
    return `${protocol}//api.${adwId}.localhost`;
  }

  // Production: prefix with api.
  if (import.meta.env.PROD) {
    return window.location.origin.replace('://', '://api.');
  }

  // Development without Caddy - should not happen in normal usage
  // but provide a sensible default for main
  return `${protocol}//api.main.localhost`;
}

/**
 * Get the ADW server URL (WebSocket endpoint) based on Caddy hostname routing
 * ADW server handles real-time communication for workflow triggers
 * Uses adw.<adw_id>.localhost to distinguish from API (api.<adw_id>.localhost)
 * @returns {string} The ADW server URL (without path)
 */
function getAdwUrl() {
  if (typeof window === 'undefined' || !window.location) {
    // Server-side or test environment - use test mock URL
    return 'ws://adw.test.localhost';
  }

  const hostname = window.location.hostname;
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';

  // Caddy routing: derive ADW URL from current hostname
  if (hostname.endsWith('.localhost') && hostname !== 'localhost') {
    const adwId = getAdwId();
    return `${protocol}//adw.${adwId}.localhost`;
  }

  // Production: prefix with adw.
  if (import.meta.env.PROD) {
    return window.location.origin.replace('://', '://adw.').replace('http', 'ws');
  }

  // Development without Caddy - default to main
  return `${protocol}//adw.main.localhost`;
}

/**
 * Get the API host (hostname only, no protocol)
 * @returns {string} The API host
 */
function getApiHost() {
  const url = new URL(getBackendUrl());
  return url.hostname;
}

// Export computed values
export const API_URL = getBackendUrl();
export const ADW_URL = getAdwUrl();
export const ADW_TRIGGER_ENDPOINT = `${ADW_URL}/ws/trigger`;
export const API_HOST = getApiHost();

// Legacy aliases for backward compatibility
export const WS_URL = ADW_URL;
export const WS_TRIGGER_ENDPOINT = ADW_TRIGGER_ENDPOINT;

// Export utility functions for dynamic use
export { getBackendUrl, getAdwUrl, isCaddyRouted, getApiHost, getAdwId };
// Legacy alias
export { getAdwUrl as getWebSocketUrl };

// For debugging
if (import.meta.env.DEV) {
  const hostname = typeof window !== 'undefined' && window.location ? window.location.hostname : 'N/A';
  const adwId = getAdwId();
  console.log('[API Config]', {
    hostname,
    adwId,
    isCaddyRouted: isCaddyRouted(),
    API_URL,
    ADW_URL,
    ADW_TRIGGER_ENDPOINT,
  });
}
