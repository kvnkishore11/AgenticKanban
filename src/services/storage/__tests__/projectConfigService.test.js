/**
 * @fileoverview Tests for ProjectConfigService
 * Tests loading projects from public/projects.json and merging with localStorage
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import projectConfigService from '../projectConfigService';
import projectPersistenceService from '../projectPersistenceService';

// Mock fetch
global.fetch = vi.fn();

// Mock projectPersistenceService
vi.mock('../projectPersistenceService', () => ({
  default: {
    getAllProjects: vi.fn(),
    addProject: vi.fn()
  }
}));

describe('ProjectConfigService', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Reset service state
    projectConfigService.lastLoadTime = null;
    projectConfigService.loadedProjects = [];
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe('loadProjectsFromConfig', () => {
    it('should load projects from config file successfully', async () => {
      const mockConfig = {
        version: '1.0.0',
        projects: [
          { name: 'Test Project', path: '/path/to/project', description: 'Test' }
        ]
      };

      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockConfig)
      });

      const result = await projectConfigService.loadProjectsFromConfig();

      expect(result.success).toBe(true);
      expect(result.projects).toHaveLength(1);
      expect(result.projects[0].name).toBe('Test Project');
      expect(result.source).toBe('config');
      expect(result.version).toBe('1.0.0');
    });

    it('should handle missing config file gracefully', async () => {
      global.fetch.mockResolvedValueOnce({
        ok: false,
        status: 404
      });

      const result = await projectConfigService.loadProjectsFromConfig();

      expect(result.success).toBe(true);
      expect(result.projects).toEqual([]);
      expect(result.source).toBe('localStorage');
      expect(result.message).toContain('Config file not found');
    });

    it('should handle invalid config structure', async () => {
      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve({ invalid: 'structure' })
      });

      const result = await projectConfigService.loadProjectsFromConfig();

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid config structure');
    });

    it('should handle network errors', async () => {
      global.fetch.mockRejectedValueOnce(new Error('Network error'));

      const result = await projectConfigService.loadProjectsFromConfig();

      expect(result.success).toBe(false);
      expect(result.error).toBe('Network error');
    });

    it('should update lastLoadTime after successful load', async () => {
      const mockConfig = {
        version: '1.0.0',
        projects: []
      };

      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockConfig)
      });

      expect(projectConfigService.getLastLoadTime()).toBeNull();

      await projectConfigService.loadProjectsFromConfig();

      expect(projectConfigService.getLastLoadTime()).not.toBeNull();
    });
  });

  describe('mergeConfigWithLocalStorage', () => {
    it('should add config projects not in localStorage', async () => {
      const mockConfig = {
        version: '1.0.0',
        projects: [
          { name: 'New Project', path: '/new/path', description: 'New' }
        ]
      };

      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockConfig)
      });

      projectPersistenceService.getAllProjects
        .mockReturnValueOnce([]) // First call: no existing projects
        .mockReturnValueOnce([{ id: '1', name: 'New Project', path: '/new/path' }]); // After add

      projectPersistenceService.addProject.mockReturnValue({ success: true });

      const result = await projectConfigService.mergeConfigWithLocalStorage();

      expect(result.success).toBe(true);
      expect(result.addedFromConfig).toBe(1);
      expect(projectPersistenceService.addProject).toHaveBeenCalledWith({
        name: 'New Project',
        path: '/new/path',
        description: 'New'
      });
    });

    it('should not duplicate projects already in localStorage', async () => {
      const mockConfig = {
        version: '1.0.0',
        projects: [
          { name: 'Existing Project', path: '/existing/path' }
        ]
      };

      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockConfig)
      });

      projectPersistenceService.getAllProjects.mockReturnValue([
        { id: '1', name: 'Existing Project', path: '/existing/path' }
      ]);

      const result = await projectConfigService.mergeConfigWithLocalStorage();

      expect(result.success).toBe(true);
      expect(result.addedFromConfig).toBe(0);
      expect(projectPersistenceService.addProject).not.toHaveBeenCalled();
    });

    it('should return localStorage projects if config load fails', async () => {
      global.fetch.mockRejectedValueOnce(new Error('Failed'));

      const mockProjects = [{ id: '1', name: 'Local Project', path: '/local' }];
      projectPersistenceService.getAllProjects.mockReturnValue(mockProjects);

      const result = await projectConfigService.mergeConfigWithLocalStorage();

      // When config load fails, we gracefully fall back to localStorage
      // This is considered a successful fallback (success: true, source: 'localStorage')
      expect(result.success).toBe(true);
      expect(result.projects).toEqual(mockProjects);
      expect(result.source).toBe('localStorage');
      expect(result.addedFromConfig).toBe(0);
    });
  });

  describe('getProjects', () => {
    it('should return merged projects', async () => {
      const mockConfig = {
        version: '1.0.0',
        projects: []
      };

      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockConfig)
      });

      const mockProjects = [{ id: '1', name: 'Test', path: '/test' }];
      projectPersistenceService.getAllProjects.mockReturnValue(mockProjects);

      const projects = await projectConfigService.getProjects();

      expect(projects).toEqual(mockProjects);
    });
  });

  describe('getConfigProjects', () => {
    it('should return projects loaded from config', async () => {
      const mockConfig = {
        version: '1.0.0',
        projects: [
          { name: 'Config Project', path: '/config' }
        ]
      };

      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: () => Promise.resolve(mockConfig)
      });

      projectPersistenceService.getAllProjects.mockReturnValue([]);

      await projectConfigService.loadProjectsFromConfig();

      const configProjects = projectConfigService.getConfigProjects();

      expect(configProjects).toHaveLength(1);
      expect(configProjects[0].name).toBe('Config Project');
    });
  });
});
