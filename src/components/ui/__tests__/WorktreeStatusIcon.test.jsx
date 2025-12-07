/**
 * Tests for WorktreeStatusIcon component
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import WorktreeStatusIcon from '../WorktreeStatusIcon';

describe('WorktreeStatusIcon', () => {
  const defaultProps = {
    adwId: 'test1234',
    running: false,
    starting: false,
    stopping: false,
  };

  beforeEach(() => {
    vi.clearAllMocks();
    // Mock window.open
    vi.spyOn(window, 'open').mockImplementation(() => null);
  });

  describe('Rendering', () => {
    it('should render stopped state with power-off icon', () => {
      const { container } = render(<WorktreeStatusIcon {...defaultProps} />);

      const button = screen.getByRole('button');
      expect(button).toHaveClass('stopped');
      expect(button).toBeDisabled();
      // Check for SVG icon
      expect(container.querySelector('svg.worktree-icon')).toBeInTheDocument();
    });

    it('should render running state with external-link icon', () => {
      const { container } = render(<WorktreeStatusIcon {...defaultProps} running={true} />);

      const button = screen.getByRole('button');
      expect(button).toHaveClass('running');
      expect(button).not.toBeDisabled();
      // Check for SVG icon
      expect(container.querySelector('svg.worktree-icon')).toBeInTheDocument();
    });

    it('should render starting state with spinner', () => {
      const { container } = render(<WorktreeStatusIcon {...defaultProps} starting={true} />);

      const button = screen.getByRole('button');
      expect(button).toHaveClass('loading');
      expect(button).toBeDisabled();
      // Check for spinning SVG icon
      expect(container.querySelector('svg.worktree-spinner')).toBeInTheDocument();
    });

    it('should render stopping state with spinner', () => {
      const { container } = render(<WorktreeStatusIcon {...defaultProps} stopping={true} />);

      const button = screen.getByRole('button');
      expect(button).toHaveClass('loading');
      expect(button).toBeDisabled();
      // Check for spinning SVG icon
      expect(container.querySelector('svg.worktree-spinner')).toBeInTheDocument();
    });
  });

  describe('Click behavior', () => {
    it('should open browser in new tab when running and clicked', () => {
      render(<WorktreeStatusIcon {...defaultProps} running={true} />);

      const button = screen.getByRole('button');
      fireEvent.click(button);

      expect(window.open).toHaveBeenCalledWith('http://test1234.localhost', '_blank');
    });

    it('should call custom onClick handler when provided', () => {
      const mockOnClick = vi.fn();
      render(<WorktreeStatusIcon {...defaultProps} running={true} onClick={mockOnClick} />);

      const button = screen.getByRole('button');
      fireEvent.click(button);

      expect(mockOnClick).toHaveBeenCalled();
      expect(window.open).not.toHaveBeenCalled();
    });

    it('should not trigger action when stopped without onStart handler', () => {
      render(<WorktreeStatusIcon {...defaultProps} running={false} />);

      const button = screen.getByRole('button');
      fireEvent.click(button);

      expect(window.open).not.toHaveBeenCalled();
    });

    it('should not trigger action when loading', () => {
      render(<WorktreeStatusIcon {...defaultProps} running={true} starting={true} />);

      const button = screen.getByRole('button');
      fireEvent.click(button);

      expect(window.open).not.toHaveBeenCalled();
    });
  });

  describe('Manual start behavior (onStart)', () => {
    it('should call onStart handler when stopped and clicked', () => {
      const mockOnStart = vi.fn();
      render(<WorktreeStatusIcon {...defaultProps} running={false} onStart={mockOnStart} />);

      const button = screen.getByRole('button');
      fireEvent.click(button);

      expect(mockOnStart).toHaveBeenCalled();
      expect(window.open).not.toHaveBeenCalled();
    });

    it('should enable button when stopped but onStart is provided', () => {
      const mockOnStart = vi.fn();
      render(<WorktreeStatusIcon {...defaultProps} running={false} onStart={mockOnStart} />);

      const button = screen.getByRole('button');
      expect(button).not.toBeDisabled();
      expect(button).toHaveClass('can-start');
    });

    it('should not call onStart when loading (starting)', () => {
      const mockOnStart = vi.fn();
      render(<WorktreeStatusIcon {...defaultProps} running={false} starting={true} onStart={mockOnStart} />);

      const button = screen.getByRole('button');
      fireEvent.click(button);

      expect(mockOnStart).not.toHaveBeenCalled();
    });

    it('should not call onStart when loading (stopping)', () => {
      const mockOnStart = vi.fn();
      render(<WorktreeStatusIcon {...defaultProps} running={true} stopping={true} onStart={mockOnStart} />);

      const button = screen.getByRole('button');
      fireEvent.click(button);

      expect(mockOnStart).not.toHaveBeenCalled();
    });

    it('should prefer opening browser when running, not calling onStart', () => {
      const mockOnStart = vi.fn();
      render(<WorktreeStatusIcon {...defaultProps} running={true} onStart={mockOnStart} />);

      const button = screen.getByRole('button');
      fireEvent.click(button);

      expect(window.open).toHaveBeenCalledWith('http://test1234.localhost', '_blank');
      expect(mockOnStart).not.toHaveBeenCalled();
    });
  });

  describe('Accessibility', () => {
    it('should have correct title for stopped state without onStart', () => {
      render(<WorktreeStatusIcon {...defaultProps} running={false} />);

      const button = screen.getByRole('button');
      expect(button).toHaveAttribute('title', 'Worktree not running');
    });

    it('should have correct title for stopped state with onStart', () => {
      const mockOnStart = vi.fn();
      render(<WorktreeStatusIcon {...defaultProps} running={false} onStart={mockOnStart} />);

      const button = screen.getByRole('button');
      expect(button).toHaveAttribute('title', 'Click to start worktree');
    });

    it('should have correct title for running state', () => {
      render(<WorktreeStatusIcon {...defaultProps} running={true} />);

      const button = screen.getByRole('button');
      expect(button).toHaveAttribute('title', 'Open test1234.localhost in new tab');
    });

    it('should have correct title for starting state', () => {
      render(<WorktreeStatusIcon {...defaultProps} starting={true} />);

      const button = screen.getByRole('button');
      expect(button).toHaveAttribute('title', 'Starting worktree...');
    });

    it('should have correct title for stopping state', () => {
      render(<WorktreeStatusIcon {...defaultProps} stopping={true} />);

      const button = screen.getByRole('button');
      expect(button).toHaveAttribute('title', 'Stopping worktree...');
    });

    it('should have aria-label matching title', () => {
      render(<WorktreeStatusIcon {...defaultProps} running={true} />);

      const button = screen.getByRole('button');
      expect(button).toHaveAttribute('aria-label', 'Open test1234.localhost in new tab');
    });
  });

  describe('Event propagation', () => {
    it('should stop event propagation on click', () => {
      const mockParentClick = vi.fn();

      render(
        <div onClick={mockParentClick}>
          <WorktreeStatusIcon {...defaultProps} running={true} />
        </div>
      );

      const button = screen.getByRole('button');
      fireEvent.click(button);

      expect(mockParentClick).not.toHaveBeenCalled();
    });
  });
});
