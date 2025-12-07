/**
 * @fileoverview Task card component with workflow status tracking
 *
 * Renders an individual task card displaying title, description, timestamps,
 * ADW workflow status, and action buttons. Supports inline editing, task
 * progression, workflow triggers, and log viewing. Integrates with ADW
 * discovery service to show real-time workflow stages and status.
 *
 * @module components/kanban/KanbanCard
 */

import { useState, useEffect, useRef, memo, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useKanbanStore } from '../../stores/kanbanStore';
import CardExpandModal from './CardExpandModal';
import { useStageTransition } from '../../hooks/useStageTransition';
import adwService from '../../services/api/adwService';
import WorktreeStatusIcon from '../ui/WorktreeStatusIcon';

// Stable empty array reference to prevent infinite re-renders
// When a selector returns `|| []`, it creates a new array each time,
// causing React to think the value changed and triggering re-renders
const EMPTY_LOGS = [];

const KanbanCard = memo(({ task, onEdit }) => {
  // Use individual selectors instead of subscribing to entire store
  // Actions are stable and don't cause re-renders
  const deleteWorktree = useKanbanStore(state => state.deleteWorktree);
  const triggerWorkflowForTask = useKanbanStore(state => state.triggerWorkflowForTask);
  const markTaskAsComplete = useKanbanStore(state => state.markTaskAsComplete);

  // Subscribe only to data relevant to this specific task
  // IMPORTANT: Use stable empty references to prevent infinite re-renders when data is undefined
  const adwId = task.metadata?.adw_id;
  // Use stable EMPTY_LOGS reference to prevent infinite re-renders when logs don't exist
  const taskWorkflowLogs = useKanbanStore(state => state.taskWorkflowLogs?.[task.id] || EMPTY_LOGS);
  const taskWorkflowProgress = useKanbanStore(state => state.taskWorkflowProgress?.[task.id] || null);
  // Use deletingAdws (the actual state key in the store)
  const deletionState = useKanbanStore(state => adwId ? state.deletingAdws?.[adwId] : null);
  const websocketConnected = useKanbanStore(state => state.websocketConnected);
  // Merge workflow state
  const triggerMergeWorkflow = useKanbanStore(state => state.triggerMergeWorkflow);
  const mergeState = useKanbanStore(state => state.mergingTasks?.[task.id] || null);
  // Worktree status
  const worktreeStatus = useKanbanStore(state => adwId ? state.worktreeStatus?.[adwId] : null);
  const checkWorktreeStatus = useKanbanStore(state => state.checkWorktreeStatus);
  const startWorktree = useKanbanStore(state => state.startWorktree);

  const [showMenu, setShowMenu] = useState(false);
  const [showExpandModal, setShowExpandModal] = useState(false);
  const [openCodebaseStatus, setOpenCodebaseStatus] = useState('idle'); // 'idle' | 'opening' | 'success' | 'error'
  const [openCodebaseMessage, setOpenCodebaseMessage] = useState('');
  const menuRef = useRef(null);

  // Derived state
  const isOpeningCodebase = openCodebaseStatus === 'opening';
  // Merge state derived
  const isMerging = mergeState?.status === 'in_progress' || mergeState?.status === 'running';
  const mergeSuccess = mergeState?.status === 'success';
  const mergeError = mergeState?.status === 'error';
  // Allow merge from build stage onwards (user can fix things manually and merge)
  const stagesAllowingMerge = ['build', 'implement', 'test', 'review', 'document', 'pr', 'ready-to-merge'];
  const canMerge = stagesAllowingMerge.includes(task.stage?.toLowerCase());

  // Mark as complete - available from plan stage onwards (not for backlog, completed, or errored)
  const stagesAllowingMarkComplete = ['plan', 'build', 'implement', 'test', 'review', 'document', 'pr', 'ready-to-merge'];
  const canMarkComplete = stagesAllowingMarkComplete.includes(task.stage?.toLowerCase());
  const [isMarkingComplete, setIsMarkingComplete] = useState(false);

  // Close menu when clicking outside
  useEffect(() => {
    if (!showMenu) return;

    let listenerAttached = false;
    const handleClickOutside = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setShowMenu(false);
      }
    };

    // Add listener on next tick to avoid immediate close
    const timeoutId = setTimeout(() => {
      document.addEventListener('click', handleClickOutside);
      listenerAttached = true;
    }, 0);

    return () => {
      clearTimeout(timeoutId);
      // Only remove listener if it was actually attached
      if (listenerAttached) {
        document.removeEventListener('click', handleClickOutside);
      }
    };
  }, [showMenu]);

  // Use memoized values directly from selectors (no function calls on render)
  const workflowLogs = taskWorkflowLogs;
  const workflowProgress = taskWorkflowProgress;
  const isDeleting = deletionState?.loading || false;

  // Check worktree status ONLY on initial mount for non-backlog/completed tasks
  // Using a ref to track if we've already checked to prevent excessive API calls
  const hasCheckedWorktreeStatus = useRef(false);
  useEffect(() => {
    // Only check once per component lifecycle and for valid stages
    const shouldCheck = adwId &&
      task.stage !== 'backlog' &&
      task.stage !== 'completed' &&
      !hasCheckedWorktreeStatus.current;

    if (shouldCheck) {
      hasCheckedWorktreeStatus.current = true;
      checkWorktreeStatus(adwId);
    }

    // Reset the check flag if we move back to backlog (shouldn't happen, but defensive)
    if (task.stage === 'backlog' || task.stage === 'completed') {
      hasCheckedWorktreeStatus.current = false;
    }
  }, [adwId, task.stage, checkWorktreeStatus]);

  // Use stage transition hook for animations
  const { getTransitionClass, getGlowClass, shouldPulse } = useStageTransition(task, workflowProgress);

  const formatTimeAgo = (dateString) => {
    const now = new Date();
    const date = new Date(dateString);
    const diffInMinutes = Math.floor((now - date) / (1000 * 60));

    if (diffInMinutes < 1) return 'Just now';
    if (diffInMinutes < 60) return `${diffInMinutes}M`;

    const diffInHours = Math.floor(diffInMinutes / 60);
    if (diffInHours < 24) return `${diffInHours}H`;

    const diffInDays = Math.floor(diffInHours / 24);
    return `${diffInDays}D`;
  };

  // Get stage abbreviation for pipeline indicator
  const getStageAbbreviation = (stage) => {
    const abbreviations = {
      'plan': 'P',
      'build': 'B',
      'implement': 'B',
      'test': 'T',
      'review': 'R',
      'document': 'D',
      'pr': 'PR'
    };
    return abbreviations[stage.toLowerCase()] || stage.charAt(0).toUpperCase();
  };

  // Get pipeline stages from workflow_stages, orchestrator_state, queuedStages, or pipelineId
  const getPipelineStages = () => {
    // Priority 1: Use workflow_stages from task or metadata (from API/database)
    // Check both top-level and metadata since API returns it at different levels
    const workflowStages = task.workflow_stages || task.metadata?.workflow_stages;
    if (workflowStages && Array.isArray(workflowStages) && workflowStages.length > 0) {
      return workflowStages.map(s => {
        const stageName = typeof s === 'string' ? s : s.stage_name;
        return getStageAbbreviation(stageName);
      });
    }

    // Priority 2: Use stages from orchestrator_state (from list API response)
    const orchestratorStages = task.metadata?.orchestrator_state?.stages;
    if (orchestratorStages && Array.isArray(orchestratorStages) && orchestratorStages.length > 0) {
      return orchestratorStages.map(s => getStageAbbreviation(s));
    }

    // Priority 3: Parse from workflow_name in task or metadata (e.g., 'adw_plan_build_test_iso')
    const workflowName = task.workflow_name || task.metadata?.workflow_name ||
                         task.metadata?.orchestrator_state?.workflow_name;
    if (workflowName && workflowName.startsWith('adw_')) {
      // Remove 'adw_' prefix and 'iso' suffix, then split by '_'
      const stagesStr = workflowName.replace('adw_', '').replace(/_iso$/, '');
      const stages = stagesStr.split('_').filter(s => s && s !== 'iso');
      if (stages.length > 0) {
        return stages.map(s => getStageAbbreviation(s));
      }
    }

    // Priority 4: Use queuedStages if available
    if (task.queuedStages && task.queuedStages.length > 0) {
      return task.queuedStages.map(s => getStageAbbreviation(s));
    }

    // Priority 5: Parse from pipelineId if it starts with 'adw_' (but not 'adw_unknown')
    if (task.pipelineId && task.pipelineId.startsWith('adw_') && task.pipelineId !== 'adw_unknown') {
      const stages = task.pipelineId.replace('adw_', '').split('_')
        .filter(s => s && s !== 'unknown' && s !== 'iso'); // Filter out 'unknown' and 'iso'
      if (stages.length > 0) {
        return stages.map(s => getStageAbbreviation(s));
      }
    }

    // Fallback: Default stages based on issue_class (feature = P,B,T,R,D, bug = B,T,R)
    // For most cases, show a reasonable default pipeline
    return ['P', 'B'];
  };

  // Get current stage index dynamically based on actual pipeline stages
  const getCurrentStageIndex = () => {
    const stages = getPipelineStages();
    const currentStageAbbrev = getStageAbbreviation(task.stage);
    return stages.indexOf(currentStageAbbrev);
  };

  const handleCardClick = () => {
    setShowExpandModal(true);
  };

  const handleTriggerWorkflow = async () => {
    try {
      await triggerWorkflowForTask(task.id, { issue_number: String(task.id) });
    } catch (error) {
      console.error('Failed to trigger workflow:', error);
    }
  };

  const handleEditClick = () => {
    if (onEdit) {
      onEdit(task);
    }
    setShowMenu(false);
  };

  const handleDeleteClick = async () => {
    setShowMenu(false);

    if (!adwId) {
      console.error('Cannot delete task: No ADW ID found');
      return;
    }

    try {
      console.log(`Initiating deletion for ADW ${adwId}`);
      await deleteWorktree(adwId);
      // Task will be removed automatically when WebSocket confirms deletion
    } catch (error) {
      console.error('Failed to delete worktree:', error);
    }
  };

  const handleOpenCodebase = async () => {
    setShowMenu(false);

    if (!adwId) {
      console.error('Cannot open codebase: No ADW ID found');
      setOpenCodebaseStatus('error');
      setOpenCodebaseMessage('No ADW ID found');
      setTimeout(() => setOpenCodebaseStatus('idle'), 3000);
      return;
    }

    // worktree_path and branch_name are optional - Vite plugin will derive them if missing
    const worktreePath = task.metadata?.worktree_path;
    const branchName = task.metadata?.branch_name;

    setOpenCodebaseStatus('opening');
    setOpenCodebaseMessage('Opening neovim...');

    try {
      console.log(`Opening codebase for ADW ${adwId}${worktreePath ? ` at ${worktreePath}` : ' (path will be derived)'}`);
      const result = await adwService.openCodebase({
        adw_id: adwId,
        worktree_path: worktreePath,  // Can be undefined - plugin will derive it
        branch_name: branchName,
      });
      setOpenCodebaseStatus('success');
      setOpenCodebaseMessage('Neovim opened!');
      // Auto-hide success message after 3 seconds
      setTimeout(() => setOpenCodebaseStatus('idle'), 3000);
    } catch (error) {
      console.error('Failed to open codebase:', error);
      setOpenCodebaseStatus('error');
      // Extract meaningful error message
      const errorMsg = error.message?.includes('Worktree not found')
        ? 'Worktree not found'
        : error.message || 'Failed to open';
      setOpenCodebaseMessage(errorMsg);
      // Auto-hide error message after 4 seconds
      setTimeout(() => setOpenCodebaseStatus('idle'), 4000);
    }
  };

  const handleMergeClick = async () => {
    setShowMenu(false);

    if (!adwId) {
      console.error('Cannot merge: No ADW ID found');
      return;
    }

    try {
      console.log(`Initiating merge for task ${task.id}, ADW ${adwId}`);
      await triggerMergeWorkflow(task.id);
    } catch (error) {
      console.error('Failed to trigger merge workflow:', error);
    }
  };

  const handleStartWorktree = useCallback(async () => {
    if (!adwId) {
      console.error('Cannot start worktree: No ADW ID found');
      return;
    }

    console.log(`Manually starting worktree for ADW ${adwId}`);
    const success = await startWorktree(adwId);
    if (!success) {
      console.error(`Failed to start worktree for ${adwId} after all retries`);
    }
  }, [adwId, startWorktree]);

  const handleMarkCompleteClick = async () => {
    setShowMenu(false);
    setIsMarkingComplete(true);

    try {
      console.log(`Marking task ${task.id} as complete`);
      await markTaskAsComplete(task.id);
    } catch (error) {
      console.error('Failed to mark task as complete:', error);
    } finally {
      setIsMarkingComplete(false);
    }
  };

  // Check if this is a completed task
  const isCompleted = task.stage === 'completed';

  // Get transition and glow animation classes
  const transitionClass = getTransitionClass();
  const glowClass = getGlowClass();
  const pulseClass = shouldPulse() ? 'card-pulse' : '';

  // Get latest log for preview
  const latestLog = workflowLogs && workflowLogs.length > 0 ? workflowLogs[workflowLogs.length - 1] : null;

  // Determine task type (bug or feature)
  const isBug = task.metadata?.work_item_type === 'bug' || task.title?.toLowerCase().includes('bug') || task.title?.toLowerCase().includes('fix');

  // Calculate progress percentage
  const progressPercent = task.progress || (workflowProgress?.percentage ?? 0);

  const pipelineStages = getPipelineStages();
  const currentStageIdx = getCurrentStageIndex();

  // Patch information
  const patchHistory = task.metadata?.patch_history || [];
  const patchCount = patchHistory.length;
  const currentPatchNumber = task.metadata?.patch_number;
  const patchStatus = task.metadata?.patch_status;
  const hasPatch = patchCount > 0 || patchStatus;

  return (
    <div
      className={`brutalist-task-card ${transitionClass} ${glowClass} ${pulseClass} ${isDeleting ? 'deleting' : ''}`}
      onClick={isDeleting ? undefined : handleCardClick}
      style={isDeleting ? { opacity: 0.6, pointerEvents: 'none' } : {}}
    >
      {/* Deletion overlay */}
      {isDeleting && (
        <div className="brutalist-deletion-overlay">
          <span className="brutalist-deletion-spinner">⏳</span>
          <span className="brutalist-deletion-text">DELETING...</span>
        </div>
      )}
      {/* Open Codebase overlay */}
      {openCodebaseStatus !== 'idle' && (
        <div className={`brutalist-worktree-overlay ${openCodebaseStatus}`}>
          <span className="brutalist-worktree-icon">
            {openCodebaseStatus === 'opening' && '📝'}
            {openCodebaseStatus === 'success' && '✅'}
            {openCodebaseStatus === 'error' && '❌'}
          </span>
          <span className="brutalist-worktree-text">{openCodebaseMessage}</span>
        </div>
      )}
      {/* Merge overlay */}
      {(isMerging || mergeSuccess || mergeError) && (
        <div className={`brutalist-merge-overlay ${mergeSuccess ? 'success' : mergeError ? 'error' : 'merging'}`}>
          <span className="brutalist-merge-icon">
            {isMerging && '🔀'}
            {mergeSuccess && '✅'}
            {mergeError && '❌'}
          </span>
          <span className="brutalist-merge-text">
            {isMerging && 'MERGING...'}
            {mergeSuccess && 'MERGED!'}
            {mergeError && (mergeState?.message || 'MERGE FAILED')}
          </span>
        </div>
      )}
      {/* Card Header with Issue Number, Task ID, and Worktree Status */}
      <div className="brutalist-task-card-header">
        <div className="brutalist-task-number">
          <span className="brutalist-issue-num">{task.id}</span>
          <span className="brutalist-task-id">{task.metadata?.adw_id?.slice(0, 8).toUpperCase() || 'UNKNOWN'}</span>
        </div>
        {/* Worktree Status Icon - shows running state, opens browser on click, or starts worktree if stopped */}
        {adwId && task.stage !== 'backlog' && (
          <WorktreeStatusIcon
            adwId={adwId}
            running={worktreeStatus?.running || false}
            starting={worktreeStatus?.starting || false}
            stopping={worktreeStatus?.stopping || false}
            onStart={handleStartWorktree}
          />
        )}
        <div className="brutalist-menu-container" ref={menuRef}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowMenu(!showMenu);
            }}
            className="brutalist-card-menu-btn"
          >
            ⋮
          </button>

          {/* Dropdown Menu - positioned relative to menu button */}
          {showMenu && (
            <div className="brutalist-card-dropdown">
              <div className="brutalist-card-dropdown-item" onClick={(e) => { e.stopPropagation(); handleEditClick(); }}>
                ✎ EDIT
              </div>
              <div className="brutalist-card-dropdown-item" onClick={(e) => { e.stopPropagation(); handleTriggerWorkflow(); setShowMenu(false); }}>
                ▶ TRIGGER
              </div>
              <div
                className={`brutalist-card-dropdown-item ${isOpeningCodebase ? 'disabled' : ''}`}
                onClick={(e) => { e.stopPropagation(); if (!isOpeningCodebase) handleOpenCodebase(); }}
              >
                {isOpeningCodebase ? '⏳ OPENING...' : '📝 OPEN CODEBASE'}
              </div>
              {/* Merge option - available from build stage onwards */}
              {canMerge && (
                <div
                  className={`brutalist-card-dropdown-item merge ${isMerging ? 'disabled' : ''}`}
                  onClick={(e) => { e.stopPropagation(); if (!isMerging) handleMergeClick(); }}
                >
                  {isMerging ? '⏳ MERGING...' : '🔀 MERGE TO MAIN'}
                </div>
              )}
              {/* Mark as complete - available from plan stage onwards */}
              {canMarkComplete && (
                <div
                  className={`brutalist-card-dropdown-item ${isMarkingComplete ? 'disabled' : ''}`}
                  onClick={(e) => { e.stopPropagation(); if (!isMarkingComplete) handleMarkCompleteClick(); }}
                >
                  {isMarkingComplete ? '⏳ MARKING...' : '✅ MARK AS COMPLETE'}
                </div>
              )}
              <div
                className={`brutalist-card-dropdown-item danger ${isDeleting ? 'disabled' : ''}`}
                onClick={(e) => { e.stopPropagation(); if (!isDeleting) handleDeleteClick(); }}
              >
                {isDeleting ? '⏳ DELETING...' : '🗑 DELETE'}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Card Body */}
      <div className="brutalist-task-card-body">
        {/* Title */}
        <div className="brutalist-task-title">
          {(task.metadata?.summary || task.title || '').toUpperCase()}
        </div>

        {/* Clarification Status Badge - shown for backlog tasks pending clarification */}
        {task.stage === 'backlog' && (task.metadata?.clarificationStatus || task.metadata?.clarification_status) !== 'approved' && (
          <div className="brutalist-clarification-badge">
            {task.metadata?.clarificationStatus === 'pending' && (
              <span className="brutalist-badge brutalist-badge-orange">⏳ AWAITING CLARIFICATION</span>
            )}
            {task.metadata?.clarificationStatus === 'approved' && (
              <span className="brutalist-badge brutalist-badge-green">✓ CLARIFIED</span>
            )}
            {task.metadata?.clarificationStatus === 'needs_revision' && (
              <span className="brutalist-badge brutalist-badge-yellow">⚠ NEEDS REVISION</span>
            )}
          </div>
        )}

        {/* Pipeline Stage Indicator (P B T R D) */}
        <div className="brutalist-pipeline-indicator">
          {pipelineStages.map((stage, i) => (
            <div
              key={i}
              className={`brutalist-pipeline-stage ${
                i < currentStageIdx ? 'completed' : i === currentStageIdx ? 'active' : ''
              }`}
            >
              {stage}
            </div>
          ))}
        </div>

        {/* Description */}
        {task.description && (
          <div className="brutalist-task-description">
            {task.description.length > 100 ? task.description.slice(0, 100) + '...' : task.description}
          </div>
        )}

        {/* Compact Meta Row - All in one line */}
        <div className="brutalist-task-meta-row">
          {workflowLogs && workflowLogs.length > 0 && (
            <span className="brutalist-meta-badge status">📝 {workflowLogs.length} LOG{workflowLogs.length !== 1 ? 'S' : ''}</span>
          )}
          <span className="brutalist-meta-badge time">🕒 {formatTimeAgo(task.updatedAt)}</span>
          {isBug ? (
            <span className="brutalist-label bug">🐛 BUG</span>
          ) : (
            <span className="brutalist-label feature">✨ FEATURE</span>
          )}
          {hasPatch && (
            <span className={`brutalist-label patch ${patchStatus || ''}`}>
              🔧 PATCHED
            </span>
          )}
        </div>

        {/* Compact Log Preview - Single line with integrated progress */}
        <div className="brutalist-log-preview-compact">
          <span className="brutalist-log-preview-icon">⚡</span>
          <span className={`brutalist-log-preview-level ${latestLog?.level || 'info'}`}>
            {(latestLog?.level || 'INFO').toUpperCase()}
          </span>
          <span className="brutalist-log-preview-message">
            {latestLog?.message?.slice(0, 25) || 'Waiting for activity...'}
          </span>
          <div className="brutalist-log-progress-mini">
            <div className="brutalist-log-progress-fill" style={{ width: `${Math.min((workflowLogs?.length || 0) * 10, 100)}%` }}></div>
          </div>
        </div>
      </div>

      {/* Progress Bar at Bottom */}
      {progressPercent > 0 && (
        <div className="brutalist-context-progress">
          <div className="brutalist-context-progress-bar" style={{ width: `${progressPercent}%` }}></div>
        </div>
      )}


      {/* Card Expand Modal */}
      {showExpandModal && createPortal(
        <CardExpandModal
          task={task}
          isOpen={showExpandModal}
          onClose={() => setShowExpandModal(false)}
          onEdit={onEdit}
        />,
        document.body
      )}
    </div>
  );
});

// Display name for React DevTools
KanbanCard.displayName = 'KanbanCard';

export default KanbanCard;