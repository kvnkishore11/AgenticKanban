/**
 * WorktreeStatusIcon - Visual indicator for worktree running status
 *
 * Shows:
 * - Green link/external icon when worktree is running (clickable - opens in new tab)
 * - Gray power-off icon when worktree is not running
 * - Spinning loader when starting/stopping
 */

import PropTypes from 'prop-types';
import './WorktreeStatusIcon.css';

// SVG Icons for cleaner visuals
const ExternalLinkIcon = () => (
  <svg
    className="worktree-icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
    <polyline points="15 3 21 3 21 9" />
    <line x1="10" y1="14" x2="21" y2="3" />
  </svg>
);

const PowerOffIcon = () => (
  <svg
    className="worktree-icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M18.36 6.64a9 9 0 1 1-12.73 0" />
    <line x1="12" y1="2" x2="12" y2="12" />
  </svg>
);

const LoaderIcon = () => (
  <svg
    className="worktree-icon worktree-spinner"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M21 12a9 9 0 1 1-6.219-8.56" />
  </svg>
);

const WorktreeStatusIcon = ({
  adwId,
  running = false,
  starting = false,
  stopping = false,
  onClick,
  onStart,
}) => {
  const isLoading = starting || stopping;
  const canOpenLink = running && !isLoading;
  const canStart = !running && !isLoading && onStart;
  const isClickable = canOpenLink || canStart;

  const handleClick = (e) => {
    e.stopPropagation();
    if (canOpenLink) {
      if (onClick) {
        onClick();
      } else {
        // Default behavior: open in new tab
        window.open(`http://${adwId}.localhost`, '_blank');
      }
    } else if (canStart) {
      onStart();
    }
  };

  const getTitle = () => {
    if (starting) return 'Starting worktree...';
    if (stopping) return 'Stopping worktree...';
    if (running) return `Open ${adwId}.localhost in new tab`;
    if (onStart) return 'Click to start worktree';
    return 'Worktree not running';
  };

  const getStatusClass = () => {
    if (isLoading) return 'loading';
    if (running) return 'running';
    return 'stopped';
  };

  return (
    <button
      className={`worktree-status-icon ${getStatusClass()} ${canStart ? 'can-start' : ''}`}
      onClick={handleClick}
      disabled={!isClickable}
      title={getTitle()}
      aria-label={getTitle()}
      type="button"
    >
      {isLoading ? (
        <LoaderIcon />
      ) : running ? (
        <ExternalLinkIcon />
      ) : (
        <PowerOffIcon />
      )}
    </button>
  );
};

WorktreeStatusIcon.propTypes = {
  adwId: PropTypes.string.isRequired,
  running: PropTypes.bool,
  starting: PropTypes.bool,
  stopping: PropTypes.bool,
  onClick: PropTypes.func,
  onStart: PropTypes.func,
};

export default WorktreeStatusIcon;
