/**
 * @fileoverview Project Config Service - Loads projects from local JSON config file
 *
 * This service reads projects from a static projects.json file in the public folder.
 * The JSON file can be edited directly to add/remove projects without using the UI.
 *
 * The file is loaded on app startup and merged with localStorage for persistence.
 */

import projectPersistenceService from './projectPersistenceService.js';

/**
 * Project Config Service loads projects from a static JSON config file
 * @class
 */
class ProjectConfigService {
  constructor() {
    this.configPath = '/projects.json';
    this.lastLoadTime = null;
    this.loadedProjects = [];
  }

  /**
   * Load projects from the JSON config file
   * @returns {Promise<Object>} Result with success status and loaded projects
   */
  async loadProjectsFromConfig() {
    try {
      console.log('Loading projects from config file:', this.configPath);

      const response = await fetch(this.configPath);

      if (!response.ok) {
        if (response.status === 404) {
          console.log('No projects.json config file found - using localStorage only');
          return {
            success: true,
            projects: [],
            source: 'localStorage',
            message: 'Config file not found, using localStorage'
          };
        }
        throw new Error(`Failed to load config: ${response.status} ${response.statusText}`);
      }

      const config = await response.json();

      // Validate config structure
      if (!config || !Array.isArray(config.projects)) {
        console.warn('Invalid projects.json structure - expected { projects: [] }');
        return {
          success: false,
          projects: [],
          error: 'Invalid config structure'
        };
      }

      this.loadedProjects = config.projects;
      this.lastLoadTime = new Date().toISOString();

      console.log(`Loaded ${config.projects.length} projects from config file`);

      return {
        success: true,
        projects: config.projects,
        source: 'config',
        version: config.version
      };
    } catch (error) {
      console.error('Error loading projects from config:', error);
      return {
        success: false,
        projects: [],
        error: error.message
      };
    }
  }

  /**
   * Merge projects from config file with localStorage
   * Config file projects are added if not already in localStorage
   * @returns {Promise<Object>} Result with merged projects
   */
  async mergeConfigWithLocalStorage() {
    try {
      // Load from config file
      const configResult = await this.loadProjectsFromConfig();

      // Get existing projects from localStorage
      const localProjects = projectPersistenceService.getAllProjects();

      // If no config projects, just return localStorage projects
      if (!configResult.success || configResult.projects.length === 0) {
        return {
          success: true,
          projects: localProjects,
          source: 'localStorage',
          addedFromConfig: 0
        };
      }

      // Merge: add config projects that don't exist in localStorage
      let addedCount = 0;

      for (const configProject of configResult.projects) {
        // Check if project already exists (by path)
        const existingProject = localProjects.find(
          p => p.path === configProject.path
        );

        if (!existingProject) {
          // Add project from config
          const result = projectPersistenceService.addProject({
            name: configProject.name,
            path: configProject.path,
            description: configProject.description || 'Loaded from projects.json config'
          });

          if (result.success) {
            addedCount++;
            console.log(`Added project from config: ${configProject.name}`);
          }
        }
      }

      // Get updated project list
      const updatedProjects = projectPersistenceService.getAllProjects();

      console.log(`Merged config with localStorage: ${addedCount} projects added from config`);

      return {
        success: true,
        projects: updatedProjects,
        source: 'merged',
        addedFromConfig: addedCount,
        totalProjects: updatedProjects.length
      };
    } catch (error) {
      console.error('Error merging config with localStorage:', error);
      return {
        success: false,
        projects: projectPersistenceService.getAllProjects(),
        error: error.message
      };
    }
  }

  /**
   * Get projects (combines config + localStorage)
   * This is the main method to get all available projects
   * @returns {Promise<Array>} Array of project objects
   */
  async getProjects() {
    const result = await this.mergeConfigWithLocalStorage();
    return result.projects;
  }

  /**
   * Get the last time the config was loaded
   * @returns {string|null} ISO timestamp or null if not loaded
   */
  getLastLoadTime() {
    return this.lastLoadTime;
  }

  /**
   * Get projects loaded from the config file (without localStorage merge)
   * @returns {Array} Projects loaded from config file
   */
  getConfigProjects() {
    return this.loadedProjects;
  }
}

// Create and export singleton instance
const projectConfigService = new ProjectConfigService();
export default projectConfigService;
