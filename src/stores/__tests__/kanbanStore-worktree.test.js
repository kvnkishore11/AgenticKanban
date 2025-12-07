/**
 * Tests for Kanban Store - Worktree Management
 * Tests the startWorktree retry logic and worktree status management
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from '@testing-library/react';

// Mock adwService with inline functions
vi.mock('../../services/api/adwService', () => ({
  default: {
    openWorktree: vi.fn(),
    getWorktreeStatus: vi.fn(),
    stopWorktree: vi.fn(),
    // Add other methods that might be called during import
    getAllPipelines: vi.fn(() => []),
    getNextStage: vi.fn(() => null),
    triggerMerge: vi.fn(() => Promise.resolve({ success: true })),
    deleteWorktree: vi.fn(() => Promise.resolve({ success: true })),
    listADWs: vi.fn(() => Promise.resolve({ adws: [] })),
    createADW: vi.fn(() => Promise.resolve({ adw_id: 'test' })),
  },
}));

// Mock other dependencies to prevent import errors
vi.mock('../../services/adwCreationService', () => ({
  default: {
    createAdwConfiguration: vi.fn(() => ({})),
  },
}));

vi.mock('../../services/api/adwDbService', () => ({
  default: {
    updateAdw: vi.fn(() => Promise.resolve({ success: true })),
    getAdw: vi.fn(() => Promise.resolve(null)),
    deleteAdw: vi.fn(() => Promise.resolve({ success: true })),
  },
}));

vi.mock('../../services/storage/localStorage', () => ({
  default: {
    getItem: vi.fn(() => []),
    setItem: vi.fn(() => true),
    removeItem: vi.fn(() => true),
    clear: vi.fn(() => true),
  },
}));

vi.mock('../../services/storage/projectPersistenceService', () => ({
  default: {
    initialize: vi.fn(() => ({ success: true })),
    getAllProjects: vi.fn(() => []),
    addProject: vi.fn(() => ({ success: true, project: {} })),
    updateProject: vi.fn(() => ({ success: true, project: {} })),
    removeProject: vi.fn(() => true),
    removeDummyProjects: vi.fn(() => ({ success: true, removedCount: 0 })),
    deduplicateProjects: vi.fn(() => ({ success: true, removedCount: 0 })),
    getStorageStats: vi.fn(() => ({ totalProjects: 0 })),
    exportProjects: vi.fn(() => ({ projects: [], version: '1.0.0' })),
    importProjects: vi.fn(() => ({ success: true, importedCount: 0 })),
  },
}));

vi.mock('../../services/websocket/stageProgressionService', () => ({
  default: {
    startProgression: vi.fn(),
    stopProgression: vi.fn(),
  },
}));

vi.mock('../../services/websocket/websocketService', () => ({
  default: {
    connect: vi.fn(() => Promise.resolve()),
    disconnect: vi.fn(),
    isConnected: vi.fn(() => false),
    on: vi.fn(),
    off: vi.fn(),
    send: vi.fn(),
  },
}));

vi.mock('../../services/storage/projectNotificationService', () => ({
  default: {
    sendNotification: vi.fn(() => Promise.resolve({ success: true })),
    getConfig: vi.fn(() => null),
  },
}));

// Import store and mocked service after mocks are defined
import { useKanbanStore } from '../kanbanStore';
import adwService from '../../services/api/adwService';

describe('Kanban Store - Worktree Management', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    // Reset store state
    const store = useKanbanStore.getState();
    store.worktreeStatus = {};
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('startWorktree with retry logic', () => {
    it('should succeed on first attempt when API works', async () => {
      adwService.openWorktree.mockResolvedValueOnce({ success: true });

      const store = useKanbanStore.getState();
      let result;

      await act(async () => {
        result = await store.startWorktree('test-adw-123');
      });

      expect(result).toBe(true);
      expect(adwService.openWorktree).toHaveBeenCalledTimes(1);
      expect(adwService.openWorktree).toHaveBeenCalledWith({ adw_id: 'test-adw-123' });

      const status = useKanbanStore.getState().worktreeStatus['test-adw-123'];
      expect(status.running).toBe(true);
      expect(status.starting).toBe(false);
      expect(status.frontend_url).toBe('http://test-adw-123.localhost');
    });

    it('should retry up to 3 times on failure and succeed on third attempt', async () => {
      adwService.openWorktree
        .mockRejectedValueOnce(new Error('Connection timeout'))
        .mockRejectedValueOnce(new Error('Service unavailable'))
        .mockResolvedValueOnce({ success: true });

      const store = useKanbanStore.getState();

      // Start the worktree call
      const resultPromise = store.startWorktree('test-adw-456');

      // Fast-forward through retry delays
      await vi.advanceTimersByTimeAsync(2000); // First retry delay
      await vi.advanceTimersByTimeAsync(2000); // Second retry delay

      const result = await resultPromise;

      expect(result).toBe(true);
      expect(adwService.openWorktree).toHaveBeenCalledTimes(3);

      const status = useKanbanStore.getState().worktreeStatus['test-adw-456'];
      expect(status.running).toBe(true);
      expect(status.starting).toBe(false);
    });

    it('should fail after all 3 retries are exhausted', async () => {
      adwService.openWorktree
        .mockRejectedValueOnce(new Error('Error 1'))
        .mockRejectedValueOnce(new Error('Error 2'))
        .mockRejectedValueOnce(new Error('Error 3'));

      const store = useKanbanStore.getState();

      // Start the worktree call
      const resultPromise = store.startWorktree('test-adw-789');

      // Fast-forward through all retry delays
      await vi.advanceTimersByTimeAsync(2000);
      await vi.advanceTimersByTimeAsync(2000);

      const result = await resultPromise;

      expect(result).toBe(false);
      expect(adwService.openWorktree).toHaveBeenCalledTimes(3);

      const status = useKanbanStore.getState().worktreeStatus['test-adw-789'];
      expect(status.running).toBe(false);
      expect(status.starting).toBe(false);
    });

    it('should set starting status to true during attempt', async () => {
      // Create a promise we can control to check intermediate state
      let resolveOpenWorktree;
      adwService.openWorktree.mockReturnValueOnce(
        new Promise(resolve => { resolveOpenWorktree = resolve; })
      );

      const store = useKanbanStore.getState();

      // Start the call but don't await
      const resultPromise = store.startWorktree('test-adw-status');

      // Check status is starting
      const statusDuring = useKanbanStore.getState().worktreeStatus['test-adw-status'];
      expect(statusDuring.starting).toBe(true);

      // Resolve the promise
      resolveOpenWorktree({ success: true });
      await resultPromise;

      // Check status after
      const statusAfter = useKanbanStore.getState().worktreeStatus['test-adw-status'];
      expect(statusAfter.starting).toBe(false);
      expect(statusAfter.running).toBe(true);
    });

    it('should use custom retry options when provided', async () => {
      adwService.openWorktree
        .mockRejectedValueOnce(new Error('Error 1'))
        .mockResolvedValueOnce({ success: true });

      const store = useKanbanStore.getState();

      // Start with custom options: 2 retries, 1000ms delay
      const resultPromise = store.startWorktree('test-adw-custom', {
        maxRetries: 2,
        retryDelayMs: 1000,
      });

      // Fast-forward through retry delay
      await vi.advanceTimersByTimeAsync(1000);

      const result = await resultPromise;

      expect(result).toBe(true);
      expect(adwService.openWorktree).toHaveBeenCalledTimes(2);
    });

    it('should fail immediately if maxRetries is 1 and first attempt fails', async () => {
      adwService.openWorktree.mockRejectedValueOnce(new Error('Error'));

      const store = useKanbanStore.getState();

      const result = await store.startWorktree('test-adw-single', {
        maxRetries: 1,
      });

      expect(result).toBe(false);
      expect(adwService.openWorktree).toHaveBeenCalledTimes(1);
    });
  });

  describe('worktreeStatus management', () => {
    it('should update worktree status correctly', () => {
      const store = useKanbanStore.getState();

      store.updateWorktreeStatus('test-adw', { running: true, frontend_url: 'http://test.localhost' });

      const status = useKanbanStore.getState().worktreeStatus['test-adw'];
      expect(status.running).toBe(true);
      expect(status.frontend_url).toBe('http://test.localhost');
    });

    it('should merge status updates without overwriting other fields', () => {
      const store = useKanbanStore.getState();

      // Initial status
      store.updateWorktreeStatus('test-adw', { running: true, frontend_url: 'http://test.localhost' });

      // Partial update
      store.updateWorktreeStatus('test-adw', { stopping: true });

      const status = useKanbanStore.getState().worktreeStatus['test-adw'];
      expect(status.running).toBe(true);
      expect(status.stopping).toBe(true);
      expect(status.frontend_url).toBe('http://test.localhost');
    });

    it('should return default status for unknown adw_id', () => {
      const store = useKanbanStore.getState();

      const status = store.getWorktreeStatus('unknown-adw');

      expect(status).toEqual({ running: false, starting: false, stopping: false });
    });
  });

  describe('checkWorktreeStatus', () => {
    it('should fetch and update status from API', async () => {
      adwService.getWorktreeStatus.mockResolvedValueOnce({
        running: true,
        frontend_url: 'http://fetched.localhost',
      });

      const store = useKanbanStore.getState();

      const isRunning = await store.checkWorktreeStatus('test-adw-check');

      expect(isRunning).toBe(true);
      expect(adwService.getWorktreeStatus).toHaveBeenCalledWith('test-adw-check');

      const status = useKanbanStore.getState().worktreeStatus['test-adw-check'];
      expect(status.running).toBe(true);
      expect(status.frontend_url).toBe('http://fetched.localhost');
      expect(status.starting).toBe(false);
      expect(status.stopping).toBe(false);
    });

    it('should return false and handle errors gracefully', async () => {
      adwService.getWorktreeStatus.mockRejectedValueOnce(new Error('API error'));

      const store = useKanbanStore.getState();

      const isRunning = await store.checkWorktreeStatus('test-adw-error');

      expect(isRunning).toBe(false);
    });
  });

  describe('stopWorktree', () => {
    it('should stop worktree and update status', async () => {
      adwService.stopWorktree.mockResolvedValueOnce({ success: true });

      const store = useKanbanStore.getState();

      // Set initial running status
      store.updateWorktreeStatus('test-adw-stop', { running: true });

      const result = await store.stopWorktree('test-adw-stop');

      expect(result).toBe(true);
      expect(adwService.stopWorktree).toHaveBeenCalledWith('test-adw-stop');

      const status = useKanbanStore.getState().worktreeStatus['test-adw-stop'];
      expect(status.running).toBe(false);
      expect(status.stopping).toBe(false);
      expect(status.frontend_url).toBe(null);
    });

    it('should set stopping status during stop operation', async () => {
      let resolveStopWorktree;
      adwService.stopWorktree.mockReturnValueOnce(
        new Promise(resolve => { resolveStopWorktree = resolve; })
      );

      const store = useKanbanStore.getState();
      store.updateWorktreeStatus('test-adw-stopping', { running: true });

      const resultPromise = store.stopWorktree('test-adw-stopping');

      // Check stopping status
      const statusDuring = useKanbanStore.getState().worktreeStatus['test-adw-stopping'];
      expect(statusDuring.stopping).toBe(true);

      resolveStopWorktree({ success: true });
      await resultPromise;
    });
  });
});
