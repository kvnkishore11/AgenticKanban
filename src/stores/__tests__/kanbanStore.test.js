/**
 * Tests for Kanban Store
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, renderHook } from '@testing-library/react';

// Mock all dependencies
vi.mock('../../services/api/adwService', () => ({
  default: {
    getAllPipelines: vi.fn(() => [
      { id: 'full-stack', name: 'Full Stack', stages: ['plan', 'build', 'test', 'review', 'document'] }
    ]),
    getNextStage: vi.fn((pipeline, stage) => {
      const stages = ['plan', 'build', 'test', 'review', 'document'];
      const idx = stages.indexOf(stage);
      return idx < stages.length - 1 ? stages[idx + 1] : null;
    }),
    triggerMerge: vi.fn(() => Promise.resolve({ success: true })),
    deleteWorktree: vi.fn(() => Promise.resolve({ success: true }))
  }
}));

vi.mock('../../services/adwCreationService', () => ({
  default: {
    createAdwConfiguration: vi.fn((task) => ({
      adw_id: `ADW${task.id}TEST`,
      workflow_name: 'adw_plan_build_test_iso',
      workspace_id: 'ws-123',
      state: {},
      execution_context: {},
      worktree: {},
      outputs: {},
      task_metadata: { title: task.title || 'Test Task' }
    }))
  }
}));

vi.mock('../../services/api/adwDbService', () => ({
  default: {
    updateAdw: vi.fn(() => Promise.resolve({ success: true })),
    getAdw: vi.fn(() => Promise.resolve(null)),
    deleteAdw: vi.fn(() => Promise.resolve({ success: true }))
  }
}));

vi.mock('../../services/storage/localStorage', () => ({
  default: {
    getItem: vi.fn(() => []),
    setItem: vi.fn(() => true),
    removeItem: vi.fn(() => true),
    clear: vi.fn(() => true)
  }
}));

vi.mock('../../services/storage/projectPersistenceService', () => ({
  default: {
    initialize: vi.fn(() => ({ success: true })),
    getAllProjects: vi.fn(() => []),
    addProject: vi.fn((project) => ({
      success: true,
      errors: [],
      project: { ...project, id: 'project-1' }
    })),
    updateProject: vi.fn((id, updates) => ({
      success: true,
      errors: [],
      project: { id, ...updates }
    })),
    removeProject: vi.fn(() => true),
    removeDummyProjects: vi.fn(() => ({ success: true, removedCount: 0 })),
    deduplicateProjects: vi.fn(() => ({ success: true, removedCount: 0 })),
    getStorageStats: vi.fn(() => ({ totalProjects: 0 })),
    exportProjects: vi.fn(() => ({ projects: [], version: '1.0.0' })),
    importProjects: vi.fn(() => ({ success: true, importedCount: 0 }))
  }
}));

vi.mock('../../services/websocket/stageProgressionService', () => ({
  default: {
    startProgression: vi.fn(),
    stopProgression: vi.fn()
  }
}));

vi.mock('../../services/websocket/websocketService', () => ({
  default: {
    connect: vi.fn(() => Promise.resolve()),
    disconnect: vi.fn(),
    isConnected: vi.fn(() => false),
    on: vi.fn(),
    off: vi.fn(),
    send: vi.fn()
  }
}));

vi.mock('../../services/storage/projectNotificationService', () => ({
  default: {
    sendNotification: vi.fn(() => Promise.resolve({ success: true })),
    getConfig: vi.fn(() => null),
    setConfig: vi.fn(() => true)
  }
}));

vi.mock('../../utils/dataMigration', () => ({
  default: {
    needsMigration: vi.fn(() => false),
    migrate: vi.fn(() => ({ success: true }))
  }
}));

vi.mock('../../utils/workflowValidation', () => ({
  getNextStageInWorkflow: vi.fn((workflow, stage) => {
    const stages = workflow.replace('adw_', '').replace('_iso', '').split('_');
    const idx = stages.indexOf(stage);
    return idx < stages.length - 1 ? stages[idx + 1] : null;
  }),
  isWorkflowComplete: vi.fn((workflow, stage) => {
    const stages = workflow.replace('adw_', '').replace('_iso', '').split('_');
    return stages.indexOf(stage) === stages.length - 1;
  })
}));

describe('Kanban Store', () => {
  let useKanbanStore;

  beforeEach(async () => {
    vi.clearAllMocks();
    vi.resetModules();

    // Import fresh store for each test
    const module = await import('../kanbanStore');
    useKanbanStore = module.useKanbanStore;

    // Reset store state
    useKanbanStore.setState({
      selectedProject: null,
      availableProjects: [],
      tasks: [],
      taskIdCounter: 1,
      error: null,
      taskWorkflowLogs: {},
      taskWorkflowProgress: {},
      taskWorkflowMetadata: {},
      tasksByAdwId: {},
      processedMessages: new Map()
    });
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  describe('Initial State', () => {
    it('should have correct initial state', () => {
      const state = useKanbanStore.getState();

      expect(state.selectedProject).toBeNull();
      expect(state.availableProjects).toEqual([]);
      expect(state.tasks).toEqual([]);
      expect(state.stages).toBeDefined();
      expect(state.stages.length).toBeGreaterThan(0);
    });

    it('should have default stages', () => {
      const state = useKanbanStore.getState();

      const stageIds = state.stages.map(s => s.id);
      expect(stageIds).toContain('backlog');
      expect(stageIds).toContain('plan');
      expect(stageIds).toContain('build');
      expect(stageIds).toContain('test');
      expect(stageIds).toContain('review');
    });
  });

  describe('Project Management', () => {
    it('should select project', () => {
      const project = { id: '1', name: 'Test Project', path: '/test' };

      act(() => {
        useKanbanStore.getState().selectProject(project);
      });

      expect(useKanbanStore.getState().selectedProject).toEqual(project);
    });

    it('should deselect project', () => {
      const project = { id: '1', name: 'Test Project' };
      useKanbanStore.setState({ selectedProject: project });

      act(() => {
        useKanbanStore.getState().deselectProject();
      });

      expect(useKanbanStore.getState().selectedProject).toBeNull();
    });

    it('should add project', () => {
      const project = { name: 'New Project', path: '/new' };

      const result = useKanbanStore.getState().addProject(project);

      expect(result.success).toBe(true);
    });

    it('should get current project', () => {
      const project = { id: '1', name: 'Test' };
      useKanbanStore.setState({ selectedProject: project });

      const current = useKanbanStore.getState().getCurrentProject();

      expect(current).toEqual(project);
    });
  });

  describe('Task Management', () => {
    it('should create task', async () => {
      const taskData = {
        title: 'Test Task',
        description: 'Description',
        queuedStages: ['plan', 'build']
      };

      const task = await useKanbanStore.getState().createTask(taskData);

      expect(task).toBeDefined();
      expect(task.id).toBe(1);
      expect(task.title).toBe('Test Task');
      expect(task.stage).toBe('backlog');  // New tasks go to backlog stage (clarification happens inline)
      expect(useKanbanStore.getState().tasks).toHaveLength(1);
    });

    it('should update task', async () => {
      // Create initial task
      useKanbanStore.setState({
        tasks: [{ id: 1, title: 'Original', stage: 'backlog' }]
      });

      await act(async () => {
        await useKanbanStore.getState().updateTask(1, { title: 'Updated' });
      });

      const task = useKanbanStore.getState().tasks[0];
      expect(task.title).toBe('Updated');
    });

    it('should delete task', async () => {
      useKanbanStore.setState({
        tasks: [{ id: 1, title: 'To Delete' }]
      });

      await act(async () => {
        await useKanbanStore.getState().deleteTask(1);
      });

      expect(useKanbanStore.getState().tasks).toHaveLength(0);
    });

    it('should move task to stage', async () => {
      useKanbanStore.setState({
        tasks: [{ id: 1, stage: 'backlog' }]
      });

      await act(async () => {
        await useKanbanStore.getState().moveTaskToStage(1, 'plan');
      });

      const task = useKanbanStore.getState().tasks[0];
      expect(task.stage).toBe('plan');
    });
  });

  describe('Task Lookup by ADW ID', () => {
    it('should get task by ADW ID', () => {
      useKanbanStore.setState({
        tasks: [
          { id: 1, title: 'Task 1', metadata: { adw_id: 'ABC12345' } }
        ],
        tasksByAdwId: { 'ABC12345': 1 }
      });

      const task = useKanbanStore.getState().getTaskByAdwId('ABC12345');

      expect(task).toBeDefined();
      expect(task.id).toBe(1);
    });

    it('should return null for non-existent ADW ID', () => {
      const task = useKanbanStore.getState().getTaskByAdwId('NOTFOUND');

      expect(task).toBeNull();
    });

    it('should return null for null ADW ID', () => {
      const task = useKanbanStore.getState().getTaskByAdwId(null);

      expect(task).toBeNull();
    });

    it('should update task ADW index', () => {
      act(() => {
        useKanbanStore.getState().updateTaskAdwIndex(1, 'ABC12345', 'set');
      });

      expect(useKanbanStore.getState().tasksByAdwId['ABC12345']).toBe(1);
    });

    it('should delete task from ADW index', () => {
      useKanbanStore.setState({
        tasksByAdwId: { 'ABC12345': 1 }
      });

      act(() => {
        useKanbanStore.getState().updateTaskAdwIndex(1, null, 'delete');
      });

      expect(useKanbanStore.getState().tasksByAdwId['ABC12345']).toBeUndefined();
    });
  });

  describe('Batched Task Updates', () => {
    it('should batch multiple updates', () => {
      useKanbanStore.setState({
        tasks: [{ id: 1, stage: 'backlog', metadata: {} }],
        taskWorkflowLogs: {},
        taskWorkflowProgress: {}
      });

      act(() => {
        useKanbanStore.getState().batchedTaskUpdate(1, {
          stage: 'plan',
          metadata: { adw_id: 'ABC12345' },
          logEntry: { message: 'Test log' },
          workflowProgress: { progress: 50 }
        });
      });

      const state = useKanbanStore.getState();
      expect(state.tasks[0].stage).toBe('plan');
      expect(state.tasks[0].metadata.adw_id).toBe('ABC12345');
      expect(state.taskWorkflowLogs[1]).toHaveLength(1);
      expect(state.taskWorkflowProgress[1].progress).toBe(50);
    });
  });

  describe('Workflow Logs', () => {
    it('should get workflow logs for task', () => {
      useKanbanStore.setState({
        taskWorkflowLogs: {
          1: [{ message: 'Log 1' }, { message: 'Log 2' }]
        }
      });

      const logs = useKanbanStore.getState().getWorkflowLogsForTask(1);

      expect(logs).toHaveLength(2);
    });

    it('should return empty array for task without logs', () => {
      const logs = useKanbanStore.getState().getWorkflowLogsForTask(999);

      expect(logs).toEqual([]);
    });
  });

  describe('Workflow Progress', () => {
    it('should get workflow progress for task', () => {
      useKanbanStore.setState({
        taskWorkflowProgress: { 1: { progress: 75, status: 'running' } }
      });

      const progress = useKanbanStore.getState().getWorkflowProgressForTask(1);

      expect(progress.progress).toBe(75);
      expect(progress.status).toBe('running');
    });

    it('should return null for task without progress', () => {
      const progress = useKanbanStore.getState().getWorkflowProgressForTask(999);

      expect(progress).toBeNull();
    });
  });

  describe('Workflow Metadata', () => {
    it('should get workflow metadata for task', () => {
      useKanbanStore.setState({
        taskWorkflowMetadata: { 1: { adw_id: 'ABC12345' } }
      });

      const metadata = useKanbanStore.getState().getWorkflowMetadataForTask(1);

      expect(metadata.adw_id).toBe('ABC12345');
    });

    it('should return null for task without metadata', () => {
      const metadata = useKanbanStore.getState().getWorkflowMetadataForTask(999);

      expect(metadata).toBeNull();
    });
  });

  describe('UI State', () => {
    it('should select task', () => {
      act(() => {
        useKanbanStore.getState().selectTask(5);
      });

      expect(useKanbanStore.getState().selectedTaskId).toBe(5);
    });

    it('should clear error', () => {
      useKanbanStore.setState({ error: 'Test error' });

      act(() => {
        useKanbanStore.getState().clearError();
      });

      expect(useKanbanStore.getState().error).toBeNull();
    });
  });

  describe('Message Deduplication', () => {
    it('should schedule message cache cleanup', () => {
      // Set up some processed messages
      const messages = new Map();
      messages.set('msg1', Date.now() - 10 * 60 * 1000); // 10 minutes ago (expired)
      messages.set('msg2', Date.now()); // Now (not expired)
      useKanbanStore.setState({ processedMessages: messages });

      act(() => {
        useKanbanStore.getState().scheduleMessageCacheCleanup();
      });

      // Cleanup is scheduled (async), so we can't check immediate result
      expect(useKanbanStore.getState()._cleanupScheduled).toBe(true);
    });

    it('should perform message cache cleanup', () => {
      const messages = new Map();
      messages.set('msg1', Date.now() - 10 * 60 * 1000); // Expired
      messages.set('msg2', Date.now()); // Not expired

      useKanbanStore.setState({
        processedMessages: messages,
        messageDeduplicationTTL: 5 * 60 * 1000 // 5 minutes
      });

      act(() => {
        useKanbanStore.getState().performMessageCacheCleanup();
      });

      const remaining = useKanbanStore.getState().processedMessages;
      expect(remaining.has('msg1')).toBe(false);
      expect(remaining.has('msg2')).toBe(true);
    });
  });

  describe('Task Logs', () => {
    it('should add task log', () => {
      useKanbanStore.setState({
        tasks: [{ id: 1, logs: [] }]
      });

      act(() => {
        useKanbanStore.getState().addTaskLog(1, {
          message: 'Test log',
          level: 'info',
          stage: 'build'
        });
      });

      const task = useKanbanStore.getState().tasks[0];
      expect(task.logs).toHaveLength(1);
      expect(task.logs[0].message).toBe('Test log');
    });
  });

  describe('Task Progress', () => {
    it('should update task progress', () => {
      useKanbanStore.setState({
        tasks: [{ id: 1, progress: 0, substage: null }]
      });

      act(() => {
        useKanbanStore.getState().updateTaskProgress(1, 'compiling', 50);
      });

      const task = useKanbanStore.getState().tasks[0];
      expect(task.progress).toBe(50);
      expect(task.substage).toBe('compiling');
    });
  });

  describe('Pipelines', () => {
    it('should get available pipelines', () => {
      const pipelines = useKanbanStore.getState().availablePipelines;

      expect(pipelines).toBeDefined();
      expect(Array.isArray(pipelines)).toBe(true);
    });
  });

  describe('Stage Transitions', () => {
    beforeEach(() => {
      // Set up a task with ADW ID for stage transition tests
      useKanbanStore.setState({
        tasks: [{
          id: 1,
          title: 'Test Task',
          stage: 'plan',
          metadata: { adw_id: 'ADW12345678', workflow_name: 'adw_plan_build_iso' }
        }],
        tasksByAdwId: { 'ADW12345678': 1 }
      });
    });

    it('should handle stage transition from plan to build', () => {
      const transitionData = {
        adw_id: 'ADW12345678',
        from_stage: 'plan',
        to_stage: 'build',
        message: 'Moving to build phase'
      };

      act(() => {
        useKanbanStore.getState().handleStageTransition(transitionData);
      });

      const task = useKanbanStore.getState().tasks[0];
      expect(task.stage).toBe('build');
    });

    it('should handle stage transition to ready-to-merge', async () => {
      const transitionData = {
        adw_id: 'ADW12345678',
        from_stage: 'build',
        to_stage: 'ready-to-merge',
        message: 'Workflow complete'
      };

      await act(async () => {
        await useKanbanStore.getState().handleStageTransition(transitionData);
      });

      const task = useKanbanStore.getState().tasks[0];
      expect(task.stage).toBe('ready-to-merge');
      // Terminal state should set workflow_complete flag
      expect(task.metadata.workflow_complete).toBe(true);
    });

    it('should handle stage transition to completed', async () => {
      const transitionData = {
        adw_id: 'ADW12345678',
        from_stage: 'ready-to-merge',
        to_stage: 'completed',
        message: 'Task fully completed'
      };

      await act(async () => {
        await useKanbanStore.getState().handleStageTransition(transitionData);
      });

      const task = useKanbanStore.getState().tasks[0];
      expect(task.stage).toBe('completed');
      expect(task.metadata.workflow_complete).toBe(true);
      expect(task.progress).toBe(100);
    });

    it('should handle stage transition to errored', async () => {
      const transitionData = {
        adw_id: 'ADW12345678',
        from_stage: 'build',
        to_stage: 'errored',
        message: 'Build failed'
      };

      await act(async () => {
        await useKanbanStore.getState().handleStageTransition(transitionData);
      });

      const task = useKanbanStore.getState().tasks[0];
      expect(task.stage).toBe('errored');
    });

    it('should handle stage transition through all workflow stages', () => {
      const stages = ['plan', 'build', 'test', 'review', 'document'];

      stages.forEach((fromStage, index) => {
        if (index < stages.length - 1) {
          const toStage = stages[index + 1];

          // Update task to current stage first
          useKanbanStore.setState({
            tasks: [{
              id: 1,
              title: 'Test Task',
              stage: fromStage,
              metadata: { adw_id: 'ADW12345678' }
            }],
            tasksByAdwId: { 'ADW12345678': 1 }
          });

          act(() => {
            useKanbanStore.getState().handleStageTransition({
              adw_id: 'ADW12345678',
              from_stage: fromStage,
              to_stage: toStage
            });
          });

          const task = useKanbanStore.getState().tasks[0];
          expect(task.stage).toBe(toStage);
        }
      });
    });

    it('should reject invalid stage names', () => {
      const initialStage = useKanbanStore.getState().tasks[0].stage;

      act(() => {
        useKanbanStore.getState().handleStageTransition({
          adw_id: 'ADW12345678',
          from_stage: 'plan',
          to_stage: 'invalid_stage'
        });
      });

      // Task should remain in original stage
      const task = useKanbanStore.getState().tasks[0];
      expect(task.stage).toBe(initialStage);
    });

    it('should handle missing adw_id gracefully', () => {
      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      act(() => {
        useKanbanStore.getState().handleStageTransition({
          from_stage: 'plan',
          to_stage: 'build'
        });
      });

      // Should not throw, just log warning
      expect(consoleWarn).toHaveBeenCalled();
      consoleWarn.mockRestore();
    });

    it('should handle non-existent adw_id gracefully', () => {
      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});

      act(() => {
        useKanbanStore.getState().handleStageTransition({
          adw_id: 'NON_EXISTENT',
          from_stage: 'plan',
          to_stage: 'build'
        });
      });

      // Should not throw, just log warning
      expect(consoleWarn).toHaveBeenCalled();
      consoleWarn.mockRestore();
    });

    it('should accept all valid workflow stages', () => {
      const validStages = [
        'backlog', 'plan', 'build', 'test', 'review', 'document',
        'ready-to-merge', 'pr', 'completed', 'errored'
      ];

      validStages.forEach(stage => {
        useKanbanStore.setState({
          tasks: [{
            id: 1,
            title: 'Test Task',
            stage: 'backlog',
            metadata: { adw_id: 'ADW12345678' }
          }],
          tasksByAdwId: { 'ADW12345678': 1 }
        });

        act(() => {
          useKanbanStore.getState().handleStageTransition({
            adw_id: 'ADW12345678',
            from_stage: 'backlog',
            to_stage: stage
          });
        });

        const task = useKanbanStore.getState().tasks[0];
        expect(task.stage).toBe(stage);
      });
    });

    it('should handle transition to pr stage', () => {
      const transitionData = {
        adw_id: 'ADW12345678',
        from_stage: 'ready-to-merge',
        to_stage: 'pr',
        message: 'PR created'
      };

      act(() => {
        useKanbanStore.getState().handleStageTransition(transitionData);
      });

      const task = useKanbanStore.getState().tasks[0];
      expect(task.stage).toBe('pr');
    });

    it('should reject invalid stages', () => {
      // Set up task in backlog stage for this specific test
      useKanbanStore.setState({
        tasks: [{
          id: 1,
          title: 'Test Task',
          stage: 'backlog',
          metadata: { adw_id: 'ADW12345678' }
        }],
        tasksByAdwId: { 'ADW12345678': 1 }
      });

      const consoleWarn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});

      act(() => {
        useKanbanStore.getState().handleStageTransition({
          adw_id: 'ADW12345678',
          from_stage: 'backlog',
          to_stage: 'invalid_stage'
        });
      });

      // Task should remain in original stage
      const task = useKanbanStore.getState().tasks[0];
      expect(task.stage).toBe('backlog');

      consoleWarn.mockRestore();
      consoleError.mockRestore();
    });

    it('should have consistent validStages lists for stage-order and workflow validation', () => {
      // This test documents that both validStages arrays in kanbanStore.js
      // should be kept in sync. The arrays are at:
      // 1. compareStages function (used for stage ordering)
      // 2. handleStageTransition function (used for stage validation)
      // Both should contain the same stages to prevent inconsistent behavior.
      const expectedStages = [
        'backlog',
        'plan', 'build', 'test', 'review', 'document',
        'ready-to-merge', 'pr', 'completed',
        'errored'
      ];

      // Test that all expected stages are accepted
      expectedStages.forEach((stage, index) => {
        useKanbanStore.setState({
          tasks: [{
            id: index + 100,
            title: `Stage Test ${stage}`,
            stage: 'backlog',
            metadata: { adw_id: `ADWTEST${index}` }
          }],
          tasksByAdwId: { [`ADWTEST${index}`]: index + 100 }
        });

        act(() => {
          useKanbanStore.getState().handleStageTransition({
            adw_id: `ADWTEST${index}`,
            from_stage: 'backlog',
            to_stage: stage
          });
        });

        const task = useKanbanStore.getState().tasks.find(t => t.id === index + 100);
        expect(task.stage).toBe(stage);
      });
    });
  });

  describe('Workflow Status Update Handling', () => {
    beforeEach(() => {
      // Set up a task with ADW ID for workflow status tests
      useKanbanStore.setState({
        tasks: [{
          id: 1,
          title: 'Test Task',
          stage: 'plan',
          metadata: { adw_id: 'ADW12345678', workflow_name: 'adw_plan_build_iso' }
        }],
        tasksByAdwId: { 'ADW12345678': 1 }
      });
    });

    it('should handle workflow status in_progress', () => {
      act(() => {
        useKanbanStore.getState().handleWorkflowStatusUpdate({
          adw_id: 'ADW12345678',
          workflow_name: 'adw_plan_iso',
          status: 'in_progress',
          message: 'Working on plan'
        });
      });

      // in_progress should not change stage, only update status
      const task = useKanbanStore.getState().tasks[0];
      expect(task.stage).toBe('plan'); // Stage unchanged
    });

    it('should handle workflow status failed - move to errored', () => {
      act(() => {
        useKanbanStore.getState().handleWorkflowStatusUpdate({
          adw_id: 'ADW12345678',
          workflow_name: 'adw_plan_iso',
          status: 'failed',
          message: 'Plan failed'
        });
      });

      const task = useKanbanStore.getState().tasks[0];
      expect(task.stage).toBe('errored');
    });

    it('should NOT move to ready-to-merge on completed status (wait for stage_transition)', () => {
      act(() => {
        useKanbanStore.getState().handleWorkflowStatusUpdate({
          adw_id: 'ADW12345678',
          workflow_name: 'adw_plan_iso',
          status: 'completed',
          message: 'Plan completed'
        });
      });

      // With the new simplified approach, 'completed' status does NOT
      // automatically move to ready-to-merge. We wait for explicit stage_transition.
      const task = useKanbanStore.getState().tasks[0];
      // Should remain in current stage, not move to ready-to-merge
      expect(task.stage).toBe('plan');
    });
  });

  describe('Merge Workflow State', () => {
    beforeEach(() => {
      // Set up a task in ready-to-merge stage directly using setState
      useKanbanStore.setState({
        tasks: [{
          id: 1,
          title: 'Merge Test Task',
          stage: 'ready-to-merge',
          metadata: { adw_id: 'test-adw-merge-123' }
        }],
        tasksByAdwId: { 'test-adw-merge-123': 1 },
        mergingTasks: {}
      });
    });

    it('should initialize with empty mergingTasks', () => {
      const { mergingTasks } = useKanbanStore.getState();
      expect(mergingTasks).toEqual({});
    });

    it('should get null merge state for task without merge in progress', () => {
      const task = useKanbanStore.getState().tasks[0];
      const mergeState = useKanbanStore.getState().getMergeState(task.id);
      expect(mergeState).toBeNull();
    });

    it('should handleMergeCompletion and move task to completed stage', () => {
      act(() => {
        useKanbanStore.getState().handleMergeCompletion('test-adw-merge-123');
      });

      const updatedTask = useKanbanStore.getState().tasks[0];

      // Task should move to completed stage after successful merge
      expect(updatedTask.stage).toBe('completed');

      // Merge metadata should be set
      expect(updatedTask.metadata.merge_completed).toBe(true);
      expect(updatedTask.metadata.merge_completed_at).toBeDefined();
      expect(updatedTask.metadata.merge_in_progress).toBe(false);
    });

    it('should update mergingTasks state on handleMergeCompletion', () => {
      const task = useKanbanStore.getState().tasks[0];

      act(() => {
        useKanbanStore.getState().handleMergeCompletion('test-adw-merge-123');
      });

      const mergeState = useKanbanStore.getState().getMergeState(task.id);
      expect(mergeState).toBeDefined();
      expect(mergeState.status).toBe('success');
      expect(mergeState.message).toContain('merged');
    });

    it('should clear merge state with clearMergeState', () => {
      const task = useKanbanStore.getState().tasks[0];

      // First set up a merge state
      act(() => {
        useKanbanStore.getState().handleMergeCompletion('test-adw-merge-123');
      });

      // Verify it exists
      expect(useKanbanStore.getState().getMergeState(task.id)).not.toBeNull();

      // Clear it
      act(() => {
        useKanbanStore.getState().clearMergeState(task.id);
      });

      // Verify it's gone
      expect(useKanbanStore.getState().getMergeState(task.id)).toBeNull();
    });
  });

  describe('Stage Sync from Backend', () => {
    beforeEach(() => {
      // Reset fetch mock
      global.fetch = vi.fn();

      // Set up tasks with ADW IDs for sync tests
      useKanbanStore.setState({
        tasks: [
          {
            id: 1,
            title: 'Task 1',
            stage: 'review', // Out of sync - should be ready-to-merge
            metadata: { adw_id: 'ADW-SYNC-001' }
          },
          {
            id: 2,
            title: 'Task 2',
            stage: 'plan', // In sync
            metadata: { adw_id: 'ADW-SYNC-002' }
          },
          {
            id: 3,
            title: 'Task without ADW',
            stage: 'backlog',
            metadata: {}
          }
        ],
        tasksByAdwId: {
          'ADW-SYNC-001': 1,
          'ADW-SYNC-002': 2
        }
      });
    });

    it('should have syncTaskStagesFromBackend function', () => {
      const { syncTaskStagesFromBackend } = useKanbanStore.getState();
      expect(typeof syncTaskStagesFromBackend).toBe('function');
    });

    it('should have syncSingleTaskStage function', () => {
      const { syncSingleTaskStage } = useKanbanStore.getState();
      expect(typeof syncSingleTaskStage).toBe('function');
    });

    it('should filter tasks correctly for sync', () => {
      const { tasks } = useKanbanStore.getState();

      // Only tasks with adw_ids in workflow stages should be synced
      const workflowStages = ['backlog', 'plan', 'build', 'test', 'review', 'document', 'ready-to-merge'];
      const tasksToSync = tasks.filter(task =>
        task.metadata?.adw_id &&
        workflowStages.includes(task.stage)
      );

      expect(tasksToSync.length).toBe(2);
      expect(tasksToSync.find(t => t.id === 3)).toBeUndefined(); // Task without ADW
    });

    it('should sync task stage when backend returns different stage', async () => {
      // Mock fetch to return ready-to-merge for task 1
      global.fetch = vi.fn().mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({
          adw_id: 'ADW-SYNC-001',
          current_stage: 'ready-to-merge',
          workflow_status: 'completed'
        })
      });

      // Mock VITE_BACKEND_URL
      const originalEnv = import.meta.env.VITE_BACKEND_URL;
      import.meta.env.VITE_BACKEND_URL = 'http://localhost:8500';

      await act(async () => {
        await useKanbanStore.getState().syncSingleTaskStage(1);
      });

      const task = useKanbanStore.getState().tasks.find(t => t.id === 1);
      expect(task.stage).toBe('ready-to-merge');
      expect(task.metadata.workflow_complete).toBe(true);

      // Cleanup
      import.meta.env.VITE_BACKEND_URL = originalEnv;
    });

    it('should not sync if backend returns same stage', async () => {
      // Mock fetch to return same stage
      global.fetch = vi.fn().mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({
          adw_id: 'ADW-SYNC-002',
          current_stage: 'plan', // Same as current
          workflow_status: 'running'
        })
      });

      import.meta.env.VITE_BACKEND_URL = 'http://localhost:8500';

      await act(async () => {
        await useKanbanStore.getState().syncSingleTaskStage(2);
      });

      const task = useKanbanStore.getState().tasks.find(t => t.id === 2);
      expect(task.stage).toBe('plan'); // Unchanged
    });

    it('should handle fetch errors gracefully', async () => {
      // Mock fetch to fail
      global.fetch = vi.fn().mockRejectedValueOnce(new Error('Network error'));

      import.meta.env.VITE_BACKEND_URL = 'http://localhost:8500';

      // Should not throw
      await act(async () => {
        await useKanbanStore.getState().syncSingleTaskStage(1);
      });

      // Task should remain unchanged
      const task = useKanbanStore.getState().tasks.find(t => t.id === 1);
      expect(task.stage).toBe('review');
    });

    it('should skip sync if VITE_BACKEND_URL not set', async () => {
      const originalEnv = import.meta.env.VITE_BACKEND_URL;
      delete import.meta.env.VITE_BACKEND_URL;

      // Clear any previous fetch calls (e.g., from projects.json loading)
      global.fetch.mockClear();

      await act(async () => {
        await useKanbanStore.getState().syncTaskStagesFromBackend();
      });

      // Should not have called fetch with backend URL
      // Note: fetch may be called for other purposes like loading projects.json (relative URL)
      const backendCalls = global.fetch.mock.calls.filter(
        call => call[0] && typeof call[0] === 'string' && call[0].includes('/api/')
      );
      expect(backendCalls).toHaveLength(0);

      import.meta.env.VITE_BACKEND_URL = originalEnv;
    });
  });
});
