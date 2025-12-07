/**
 * Vite Plugin for ADW API Endpoints
 *
 * This plugin adds API endpoints directly to the Vite dev server, allowing
 * the frontend to open ADW worktrees and codebases without requiring the
 * FastAPI backend to be running.
 *
 * Worktree Opening:
 * - Uses the `wt` CLI tool to start worktrees
 * - `wt start <adw_id>` handles frontend/backend startup, Caddy routing, and browser
 * - Access worktree at http://<adw_id>.localhost
 * - Logs available at /tmp/wt-{adw_id}-*.log
 *
 * Codebase Opening:
 * - Uses tmux sessions for persistent terminal environments
 * - Opens neovim in a dedicated 'code' window
 *
 * Endpoints:
 * - POST /api/worktree/open - Starts worktree via wt CLI
 * - POST /api/worktree/stop - Stops worktree via wt CLI
 * - GET /api/worktree/status/:adw_id - Checks if worktree is running via Caddy
 * - POST /api/codebase/open - Opens neovim in tmux code window
 */

import { execSync, spawn } from 'child_process';
import { existsSync } from 'fs';
import { join } from 'path';

/**
 * Get the project root directory.
 * Handles both main project and worktree environments.
 */
function getProjectRoot() {
  const cwd = process.cwd();

  // If we're running from within a worktree, go up to the main project
  if (cwd.includes('/trees/')) {
    const treesIndex = cwd.indexOf('/trees/');
    return cwd.substring(0, treesIndex);
  }

  return cwd;
}

/**
 * Derive the worktree path from the ADW ID.
 * Pattern: {project_root}/trees/{adw_id}
 * Note: ADW IDs are always lowercase in directory names
 */
function deriveWorktreePath(adwId) {
  const projectRoot = getProjectRoot();
  // Always lowercase - directories use lowercase ADW IDs
  return join(projectRoot, 'trees', adwId.toLowerCase());
}

/**
 * Get the git branch name for a worktree.
 */
function getBranchName(worktreePath) {
  try {
    const result = execSync(`git -C "${worktreePath}" branch --show-current`, {
      encoding: 'utf-8',
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: 5000,
    });
    return result.trim() || null;
  } catch {
    return null;
  }
}

/**
 * Escape a shell argument to prevent injection.
 * Wraps in single quotes and escapes any single quotes within.
 */
function escapeShellArg(arg) {
  // If arg is already safe (alphanumeric, dash, underscore, dot), return as-is
  if (/^[a-zA-Z0-9_.\-]+$/.test(arg)) {
    return arg;
  }
  // Escape single quotes and wrap in single quotes
  return `'${arg.replace(/'/g, "'\\''")}'`;
}

/**
 * Run a shell command and return [returncode, stdout, stderr].
 * Arguments are properly escaped to prevent shell injection.
 */
function runCommand(cmd, options = {}) {
  try {
    // Escape each argument properly
    const escapedCmd = cmd.map(escapeShellArg).join(' ');
    const result = execSync(escapedCmd, {
      encoding: 'utf-8',
      stdio: ['pipe', 'pipe', 'pipe'],
      timeout: options.timeout || 30000,
      ...options
    });
    return [0, result.trim(), ''];
  } catch (error) {
    if (error.status !== undefined) {
      return [error.status, error.stdout?.trim() || '', error.stderr?.trim() || ''];
    }
    return [-1, '', error.message];
  }
}

/**
 * Sanitize branch name for use as tmux session name.
 * Replaces periods, colons, and slashes with dashes.
 */
function sanitizeSessionName(branchName) {
  return branchName
    .replace(/\./g, '-')
    .replace(/:/g, '-')
    .replace(/\//g, '-')
    .replace(/^-+|-+$/g, '');
}

/**
 * Check if a tmux session exists.
 */
function sessionExists(sessionName) {
  const [returncode] = runCommand(['tmux', 'has-session', '-t', sessionName]);
  return returncode === 0;
}

/**
 * Check if a tmux window exists in the session.
 */
function windowExists(sessionName, windowName) {
  const [returncode, stdout] = runCommand(
    ['tmux', 'list-windows', '-t', sessionName, '-F', '"#{window_name}"']
  );
  if (returncode !== 0) return false;
  return stdout.split('\n').some(w => w.replace(/"/g, '') === windowName);
}

/**
 * Create a new tmux session with the first window.
 */
function createSession(sessionName, worktreePath, windowName) {
  const [returncode, , stderr] = runCommand([
    'tmux', 'new-session', '-d',
    '-s', sessionName,
    '-n', windowName,
    '-c', `"${worktreePath}"`
  ]);
  return [returncode === 0, stderr];
}

/**
 * Create a new window in an existing session.
 */
function createWindow(sessionName, windowName, worktreePath) {
  const [returncode, , stderr] = runCommand([
    'tmux', 'new-window',
    '-t', sessionName,
    '-n', windowName,
    '-c', `"${worktreePath}"`
  ]);
  return [returncode === 0, stderr];
}

/**
 * Select/switch to a window in the session.
 */
function selectWindow(sessionName, windowName) {
  const [returncode, , stderr] = runCommand([
    'tmux', 'select-window', '-t', `"${sessionName}:${windowName}"`
  ]);
  return [returncode === 0, stderr];
}

/**
 * Send keys to a tmux pane.
 */
function sendKeys(target, keys) {
  const [returncode, , stderr] = runCommand([
    'tmux', 'send-keys', '-t', `"${target}"`, `"${keys}"`, 'Enter'
  ]);
  return [returncode === 0, stderr];
}

/**
 * Split the window horizontally (side by side panes).
 */
function splitHorizontal(windowTarget, worktreePath) {
  const [returncode, , stderr] = runCommand([
    'tmux', 'split-window', '-h',
    '-t', `"${windowTarget}"`,
    '-c', `"${worktreePath}"`
  ]);
  return [returncode === 0, stderr];
}

/**
 * Setup the logs window with split panes and scripts.
 */
function setupLogsWindow(sessionName, windowName, worktreePath) {
  const windowTarget = `${sessionName}:${windowName}`;

  // Run frontend script in pane 0
  sendKeys(`${windowTarget}.0`, './scripts/start_fe.sh');

  // Split horizontally and run backend script in pane 1
  const [success] = splitHorizontal(windowTarget, worktreePath);
  if (success) {
    sendKeys(`${windowTarget}.1`, './scripts/start_adw.sh');
  }
}

/**
 * Open WezTerm and switch to the tmux session.
 */
function openWezTerm(sessionName) {
  // First, try to use wezterm CLI directly (preferred, more reliable)
  try {
    spawn('wezterm', ['start', '--', 'tmux', 'attach-session', '-t', sessionName], {
      detached: true,
      stdio: 'ignore'
    }).unref();
    return [true, ''];
  } catch {
    // wezterm CLI not in PATH, try other methods
  }

  // Try osascript to open WezTerm and run tmux attach (macOS specific)
  const osascript = `
    tell application "WezTerm" to activate
    delay 0.5
    tell application "System Events"
      keystroke "tmux attach-session -t ${sessionName.replace(/"/g, '\\"')}"
      keystroke return
    end tell
  `;

  let [returncode, , stderr] = runCommand(['osascript', '-e', osascript]);

  if (returncode !== 0) {
    // Last resort: just open WezTerm and hope the user is already attached
    const [openSuccess] = runCommand(['open', '-a', 'WezTerm']);
    if (openSuccess === 0) {
      console.log('[ADW Plugin] Opened WezTerm but could not auto-attach to session:', sessionName);
      return [true, ''];
    }
    stderr = 'Could not open WezTerm';
  }

  return [returncode === 0, stderr];
}

/**
 * Send a JSON response.
 */
function sendJson(res, status, data) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

/**
 * Send an error response.
 */
function sendError(res, status, detail) {
  sendJson(res, status, { detail, success: false });
}

/**
 * Parse JSON body from request.
 */
function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

/**
 * Caddy API configuration
 */
const CADDY_API = 'http://localhost:2019';

/**
 * Check if a worktree is running by checking Caddy routes.
 * Returns { running: boolean, frontend_url?: string, backend_url?: string }
 */
async function getWorktreeRunningStatus(adwId) {
  try {
    const response = await fetch(`${CADDY_API}/config/apps/http/servers/srv0/routes`);
    if (!response.ok) {
      return { running: false, error: 'Caddy not accessible' };
    }

    const routes = await response.json();
    if (!routes || !Array.isArray(routes)) {
      return { running: false };
    }

    // Check for frontend route (adw_id-fe)
    const feRoute = routes.find(r => r['@id'] === `${adwId}-fe`);
    const beRoute = routes.find(r => r['@id'] === `${adwId}-be`);

    const running = !!(feRoute && beRoute);

    return {
      running,
      frontend_url: running ? `http://${adwId}.localhost` : null,
      backend_url: running ? `http://api.${adwId}.localhost` : null,
    };
  } catch (error) {
    console.error(`[ADW Plugin] Error checking Caddy routes:`, error.message);
    return { running: false, error: error.message };
  }
}

/**
 * Handle worktree status check - queries Caddy to see if worktree is running.
 */
async function handleWorktreeStatus(req, res, adwId) {
  try {
    if (!adwId) {
      return sendError(res, 400, 'adw_id is required');
    }

    console.log(`[ADW Plugin] Checking worktree status for ADW ${adwId}`);

    const status = await getWorktreeRunningStatus(adwId);

    sendJson(res, 200, {
      success: true,
      adw_id: adwId,
      ...status,
    });
  } catch (error) {
    console.error(`[ADW Plugin] Error checking worktree status:`, error);
    sendError(res, 500, `Failed to check worktree status: ${error.message}`);
  }
}

/**
 * Handle stopping a worktree - uses wt CLI to stop the worktree.
 */
async function handleStopWorktree(req, res) {
  try {
    const body = await parseBody(req);
    const { adw_id } = body;

    if (!adw_id) {
      return sendError(res, 400, 'adw_id is required');
    }

    console.log(`[ADW Plugin] Stopping worktree for ADW ${adw_id}`);

    // Use wt CLI to stop the worktree
    const [returncode, stdout, stderr] = runCommand(['wt', 'stop', adw_id], {
      timeout: 10000,
      cwd: getProjectRoot()
    });

    if (returncode !== 0) {
      console.error(`[ADW Plugin] wt stop failed:`, stderr || stdout);
      return sendError(res, 500, `Failed to stop worktree: ${stderr || stdout || 'Unknown error'}`);
    }

    console.log(`[ADW Plugin] wt stop output:`, stdout);

    sendJson(res, 200, {
      success: true,
      adw_id: adw_id,
      message: `Stopped worktree for ${adw_id}`,
    });
  } catch (error) {
    console.error(`[ADW Plugin] Error stopping worktree:`, error);
    sendError(res, 500, `Failed to stop worktree: ${error.message}`);
  }
}

/**
 * Handle opening a worktree - uses wt CLI to start the worktree.
 *
 * The wt CLI handles:
 * - Finding the worktree directory from ADW ID
 * - Killing existing processes and cleaning up Caddy routes
 * - Starting frontend and backend with random ports
 * - Registering Caddy routes for hostname-based routing
 * - Opening the browser
 */
async function handleOpenWorktree(req, res) {
  try {
    const body = await parseBody(req);
    const { adw_id } = body;

    // adw_id is required
    if (!adw_id) {
      return sendError(res, 400, 'adw_id is required');
    }

    // Derive worktree_path for validation and response
    const worktreePath = deriveWorktreePath(adw_id);

    if (!existsSync(worktreePath)) {
      return sendError(res, 404, `Worktree not found at path: ${worktreePath}`);
    }

    // Get branch name for response
    const branchName = getBranchName(worktreePath) || `adw-${adw_id}`;

    console.log(`[ADW Plugin] Starting worktree for ADW ${adw_id}`);
    console.log(`[ADW Plugin]   Path: ${worktreePath}`);
    console.log(`[ADW Plugin]   Using: wt start ${adw_id}`);

    // Use wt CLI to start the worktree
    const [returncode, stdout, stderr] = runCommand(['wt', 'start', adw_id], {
      timeout: 30000,
      cwd: getProjectRoot()
    });

    if (returncode !== 0) {
      console.error(`[ADW Plugin] wt start failed:`, stderr || stdout);
      return sendError(res, 500, `Failed to start worktree: ${stderr || stdout || 'Unknown error'}`);
    }

    console.log(`[ADW Plugin] wt start output:`, stdout);

    sendJson(res, 200, {
      success: true,
      adw_id: adw_id,
      worktree_path: worktreePath,
      branch_name: branchName,
      message: `Started worktree using wt CLI. Access at http://${adw_id}.localhost`
    });

  } catch (error) {
    console.error(`[ADW Plugin] Error starting worktree:`, error);
    sendError(res, 500, `Failed to start worktree: ${error.message}`);
  }
}

/**
 * Handle opening a codebase - creates code window with neovim.
 */
async function handleOpenCodebase(req, res) {
  try {
    const body = await parseBody(req);
    const { adw_id, worktree_path: providedPath, branch_name: providedBranch } = body;

    // adw_id is required
    if (!adw_id) {
      return sendError(res, 400, 'adw_id is required');
    }

    // Derive worktree_path from adw_id if not provided
    const worktreePath = providedPath || deriveWorktreePath(adw_id);

    if (!existsSync(worktreePath)) {
      return sendError(res, 404, `Worktree not found at path: ${worktreePath}`);
    }

    // Derive branch_name from git if not provided
    const branchName = providedBranch || getBranchName(worktreePath) || `adw-${adw_id}`;
    const sessionName = sanitizeSessionName(branchName);
    const windowName = 'code';

    console.log(`[ADW Plugin] Opening codebase for ADW ${adw_id}`);
    console.log(`[ADW Plugin]   Session: ${sessionName}`);
    console.log(`[ADW Plugin]   Window: ${windowName}`);
    console.log(`[ADW Plugin]   Path: ${worktreePath}${!providedPath ? ' (derived)' : ''}`);

    const sessExists = sessionExists(sessionName);
    const winExists = sessExists && windowExists(sessionName, windowName);

    if (winExists) {
      // Window exists, just switch to it
      console.log(`[ADW Plugin] Window ${windowName} exists, switching to it`);
      selectWindow(sessionName, windowName);
    } else if (sessExists) {
      // Session exists, add the window
      console.log(`[ADW Plugin] Adding ${windowName} to session ${sessionName}`);
      const [success, err] = createWindow(sessionName, windowName, worktreePath);
      if (!success) {
        return sendError(res, 500, `Failed to create code window: ${err}`);
      }
      sendKeys(`${sessionName}:${windowName}.0`, 'nvim .');
    } else {
      // Create new session with the window
      console.log(`[ADW Plugin] Creating session ${sessionName}`);
      const [success, err] = createSession(sessionName, worktreePath, windowName);
      if (!success) {
        return sendError(res, 500, `Failed to create session: ${err}`);
      }
      sendKeys(`${sessionName}:${windowName}.0`, 'nvim .');
    }

    // Open WezTerm and attach to session
    const [weztermSuccess, weztermErr] = openWezTerm(sessionName);
    if (!weztermSuccess) {
      console.warn(`[ADW Plugin] WezTerm warning: ${weztermErr}`);
    }

    sendJson(res, 200, {
      success: true,
      adw_id: adw_id,
      worktree_path: worktreePath,
      session_name: sessionName,
      window_name: windowName,
      branch_name: branchName,
      message: `Opened codebase in session '${sessionName}' window '${windowName}'`
    });

  } catch (error) {
    console.error(`[ADW Plugin] Error opening codebase:`, error);
    sendError(res, 500, `Failed to open codebase: ${error.message}`);
  }
}

/**
 * Vite plugin that adds ADW API endpoints to the dev server.
 */
export function adwApiPlugin() {
  return {
    name: 'adw-api-plugin',

    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        // Handle GET requests for status
        if (req.method === 'GET') {
          const statusMatch = req.url.match(/^\/api\/worktree\/status\/([a-zA-Z0-9]+)$/);
          if (statusMatch) {
            const adwId = statusMatch[1];
            console.log(`[ADW Plugin] Handling worktree status request for ${adwId}`);
            await handleWorktreeStatus(req, res, adwId);
            return;
          }
          return next();
        }

        // Handle POST requests
        if (req.method !== 'POST') {
          return next();
        }

        if (req.url === '/api/worktree/open') {
          console.log(`[ADW Plugin] Handling worktree open request`);
          await handleOpenWorktree(req, res);
        } else if (req.url === '/api/worktree/stop') {
          console.log(`[ADW Plugin] Handling worktree stop request`);
          await handleStopWorktree(req, res);
        } else if (req.url === '/api/codebase/open') {
          console.log(`[ADW Plugin] Handling codebase open request`);
          await handleOpenCodebase(req, res);
        } else {
          next();
        }
      });

      console.log('[ADW Plugin] ADW API plugin initialized');
      console.log('[ADW Plugin] Registered endpoints:');
      console.log('[ADW Plugin]   POST /api/worktree/open');
      console.log('[ADW Plugin]   POST /api/worktree/stop');
      console.log('[ADW Plugin]   GET  /api/worktree/status/:adw_id');
      console.log('[ADW Plugin]   POST /api/codebase/open');
    }
  };
}
