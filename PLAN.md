# Auto-Start Worktree & Connection Status Icon

## Overview
Automatically start worktrees when tasks enter the Plan phase, show a visual connection status icon in the card header, and auto-stop worktrees on task completion/deletion.

## Requirements
1. **Auto-start**: When task enters Plan phase → call `wt start <adw_id>`
2. **Connection icon**: Visual indicator in card header showing worktree status
   - Gray/disabled → not running
   - Green/enabled → running (clickable → opens new tab)
3. **Auto-stop**: Call `wt stop <adw_id>` when task is completed or deleted
4. **Remove**: "START WORKTREE" menu item (now redundant)

---

## Implementation Plan

### Step 1: Backend - Add worktree status check and stop endpoints

**File: `vite-plugins/adw-api-plugin.js`**

Add two new endpoints:
- `GET /api/worktree/status/:adw_id` - Check if worktree is running via Caddy routes
- `POST /api/worktree/stop` - Stop a running worktree

```javascript
// Check Caddy routes to determine if worktree is running
async function handleWorktreeStatus(req, res, adwId) {
  // Query Caddy API for routes matching adw_id
  // Return { running: boolean, frontend_url, backend_url }
}

// Stop worktree using wt CLI
async function handleStopWorktree(req, res) {
  // Call `wt stop <adw_id>`
}
```

### Step 2: Frontend Service - Add status and stop methods

**File: `src/services/api/adwService.js`**

Add methods:
```javascript
async getWorktreeStatus(adw_id) {
  // GET /api/worktree/status/:adw_id
  // Returns { running: boolean, frontend_url: string }
}

async stopWorktree(adw_id) {
  // POST /api/worktree/stop { adw_id }
}
```

### Step 3: Store - Add worktree status tracking and auto-start/stop logic

**File: `src/stores/kanbanStore.js`**

Add state:
```javascript
worktreeStatus: {}, // Map of adw_id -> { running: boolean, checking: boolean }
```

Add actions:
```javascript
// Check and update worktree status
checkWorktreeStatus: async (adw_id) => { ... }

// Start worktree (wrapper around openWorktree)
startWorktree: async (adw_id) => { ... }

// Stop worktree
stopWorktree: async (adw_id) => { ... }
```

Modify existing actions:
- `handleStageTransition`: Add auto-start when `to_stage === 'plan'`
- `deleteTask`: Add `stopWorktree(adwId)` before deletion
- `markTaskAsComplete`: Add `stopWorktree(adw_id)` before marking complete

### Step 4: KanbanCard - Add connection status icon

**File: `src/components/kanban/KanbanCard.jsx`**

Add worktree status icon in card header (between task ID and menu button):
```jsx
<div className="brutalist-task-card-header">
  <div className="brutalist-task-number">
    <span className="brutalist-issue-num">{task.id}</span>
    <span className="brutalist-task-id">{adwId}</span>
  </div>

  {/* NEW: Worktree status icon */}
  <WorktreeStatusIcon
    adwId={adwId}
    running={worktreeStatus?.running}
    onClick={() => window.open(`http://${adwId}.localhost`, '_blank')}
  />

  <div className="brutalist-menu-container">...</div>
</div>
```

Remove from dropdown menu:
- "START WORKTREE" item (lines 436-441)

### Step 5: New Component - WorktreeStatusIcon

**File: `src/components/ui/WorktreeStatusIcon.jsx`**

A small, reusable icon component:
```jsx
const WorktreeStatusIcon = ({ adwId, running, onClick }) => {
  return (
    <button
      className={`worktree-status-icon ${running ? 'running' : 'stopped'}`}
      onClick={running ? onClick : undefined}
      disabled={!running}
      title={running ? `Open ${adwId}.localhost` : 'Worktree not running'}
    >
      {running ? '🌐' : '⭕'}
    </button>
  );
};
```

### Step 6: CSS Styling

**File: `src/styles/kanban.css` or component styles**

```css
.worktree-status-icon {
  width: 24px;
  height: 24px;
  border: 2px solid var(--border-color);
  background: transparent;
  cursor: pointer;
  transition: all 0.2s;
}

.worktree-status-icon.running {
  color: #22c55e; /* green */
  border-color: #22c55e;
}

.worktree-status-icon.running:hover {
  background: #22c55e;
  color: white;
}

.worktree-status-icon.stopped {
  color: #9ca3af; /* gray */
  border-color: #9ca3af;
  cursor: not-allowed;
  opacity: 0.5;
}
```

---

## Connection Status Detection (No Polling)

Instead of polling, we detect connection status:

1. **On stage transition to Plan**: Start worktree, set `running: true`
2. **On WebSocket disconnect**: The existing WebSocket connection status can indicate backend is down
3. **On task completion/deletion**: Stop worktree, set `running: false`
4. **On initial load**: Check status once per card when component mounts

The status is primarily **state-driven** rather than poll-driven:
- We know when we start (auto-start on plan phase)
- We know when we stop (on complete/delete)
- The status icon reflects this tracked state

---

## Files to Modify

| File | Changes |
|------|---------|
| `vite-plugins/adw-api-plugin.js` | Add status check and stop endpoints |
| `src/services/api/adwService.js` | Add `getWorktreeStatus()` and `stopWorktree()` |
| `src/stores/kanbanStore.js` | Add worktree state, auto-start/stop logic |
| `src/components/kanban/KanbanCard.jsx` | Add status icon, remove START WORKTREE menu item |
| `src/components/ui/WorktreeStatusIcon.jsx` | New component (status icon) |
| `src/styles/kanban.css` | Add status icon styles |

## Files to Add Tests For

| File | Test File |
|------|-----------|
| `vite-plugins/adw-api-plugin.js` | `vite-plugins/__tests__/adw-api-plugin.test.js` (update) |
| `src/services/api/adwService.js` | `src/services/api/__tests__/adwService.test.js` (update) |
| `src/components/ui/WorktreeStatusIcon.jsx` | `src/components/ui/__tests__/WorktreeStatusIcon.test.jsx` (new) |

---

## Execution Order

1. Backend: Add `/api/worktree/status/:adw_id` and `/api/worktree/stop` endpoints
2. Frontend Service: Add `getWorktreeStatus()` and `stopWorktree()` methods
3. Store: Add worktree status state and actions
4. Store: Modify `handleStageTransition` for auto-start on plan phase
5. Store: Modify `deleteTask` and `markTaskAsComplete` for auto-stop
6. Component: Create `WorktreeStatusIcon` component
7. Component: Update `KanbanCard` - add icon, remove menu item
8. Tests: Update and add tests
9. E2E: Test full flow
