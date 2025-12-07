import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { adwApiPlugin } from './vite-plugins/adw-api-plugin.js'

/**
 * Vite configuration for AgenticKanban
 *
 * All routing is handled by Caddy using hostname-based patterns:
 * - Frontend: <adw_id>.localhost → Caddy proxies to this Vite server
 * - API Backend: api.<adw_id>.localhost → Caddy proxies to backend
 *
 * No port configuration needed - Caddy manages all routing.
 */

// Add process error handlers to prevent abrupt crashes
// eslint-disable-next-line no-undef
process.on('uncaughtException', (error) => {
  console.error('[Vite Process] Uncaught Exception:', error);
  // Don't exit immediately to allow cleanup
});

// eslint-disable-next-line no-undef
process.on('unhandledRejection', (reason) => {
  console.error('[Vite Process] Unhandled Promise Rejection:', reason);
  // Don't exit immediately to allow cleanup
});

// Graceful shutdown handler
// eslint-disable-next-line no-undef
process.on('SIGTERM', () => {
  console.log('[Vite Process] SIGTERM received, shutting down gracefully...');
  // eslint-disable-next-line no-undef
  process.exit(0);
});

// eslint-disable-next-line no-undef
process.on('SIGINT', () => {
  console.log('[Vite Process] SIGINT received, shutting down gracefully...');
  // eslint-disable-next-line no-undef
  process.exit(0);
});

// https://vite.dev/config/
export default defineConfig(() => {
  return {
    plugins: [react(), adwApiPlugin()],
    server: {
      // Port is dynamically assigned by wt CLI - Caddy handles routing
      // eslint-disable-next-line no-undef
      port: parseInt(process.env.FRONTEND_PORT) || 0, // 0 = auto-assign
      watch: {
        // Ignore .env files to prevent server restarts during worktree setup
        // This stabilizes WebSocket connections by avoiding unnecessary restarts
        // Ignore worktree directories and config files to prevent reloads from ADW workflow operations
        ignored: [
          '**/.env*',
          '**/server/.env*',
          '**/trees/**',
          '**/.mcp.json',
          '**/playwright-mcp-config.json'
        ]
      },
      // Improve stability with stricter origin checking
      strictPort: false, // Allow fallback to different port if specified port is busy
      host: true, // Listen on all addresses
    },
    envPrefix: 'VITE_',
    // Optimize dependencies - pre-bundle TipTap extensions
    optimizeDeps: {
      include: [
        '@tiptap/react',
        '@tiptap/starter-kit',
        '@tiptap/extension-placeholder',
        '@tiptap/extension-underline',
        '@tiptap/extension-text-style',
        '@tiptap/extension-color',
        '@tiptap/extension-highlight',
        '@tiptap/extension-link',
        '@tiptap/extension-text-align',
        '@tiptap/extension-table',
        '@tiptap/extension-table-row',
        '@tiptap/extension-table-cell',
        '@tiptap/extension-table-header',
        '@tiptap/extension-typography',
        '@tiptap/extension-character-count',
      ],
    },
    // Optimize build to reduce memory usage
    build: {
      // Reduce chunk size warnings threshold
      chunkSizeWarningLimit: 1000,
    },
  }
})
