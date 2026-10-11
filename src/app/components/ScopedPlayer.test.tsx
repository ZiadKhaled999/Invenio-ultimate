import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import React from 'react';
import ScopedPlayer from './ScopedPlayer.js';

describe('ScopedPlayer Component', () => {
  it('renders idle state on mount (no iframe in DOM)', () => {
    render(<ScopedPlayer embedUrl="https://example.com/embed" />);
    
    // Should show Click to Play / Activation container
    expect(screen.getByTestId('player-idle')).not.toBeNull();
    expect(screen.queryByTestId('player-iframe')).toBeNull();
    expect(screen.getByText(/Secure Sandbox Activation Required/i)).not.toBeNull();
  });

  it('clicking Play renders iframe with correct sandbox and referrerPolicy values', () => {
    render(<ScopedPlayer embedUrl="https://example.com/embed" />);
    
    const playButton = screen.getByText(/Activate Secure Stream/i);
    fireEvent.click(playButton);

    // Should transition to playing state and mount iframe
    expect(screen.getByTestId('player-playing')).not.toBeNull();
    const iframe = screen.getByTestId('player-iframe') as HTMLIFrameElement;
    expect(iframe).not.toBeNull();
    expect(iframe.getAttribute('src')).toBe('https://example.com/embed');
    expect(iframe.getAttribute('referrerpolicy')).toBe('no-referrer');
    expect(iframe.getAttribute('sandbox')).toBe(
      'allow-same-origin allow-scripts allow-popups allow-popups-to-escape-sandbox allow-presentation allow-forms'
    );
  });

  it('clicking Close removes iframe from DOM', () => {
    const handleClose = vi.fn();
    render(<ScopedPlayer embedUrl="https://example.com/embed" onClose={handleClose} />);
    
    // Start playback
    fireEvent.click(screen.getByText(/Activate Secure Stream/i));
    expect(screen.getByTestId('player-iframe')).not.toBeNull();

    // Click close
    const closeButton = screen.getByTestId('player-close');
    fireEvent.click(closeButton);

    // Should transition back to idle state and trigger onClose
    expect(screen.queryByTestId('player-iframe')).toBeNull();
    expect(screen.getByTestId('player-idle')).not.toBeNull();
    expect(handleClose).toHaveBeenCalledTimes(1);
  });

  it('pressing Escape removes iframe from DOM', () => {
    const handleClose = vi.fn();
    render(<ScopedPlayer embedUrl="https://example.com/embed" onClose={handleClose} />);
    
    // Start playback
    fireEvent.click(screen.getByText(/Activate Secure Stream/i));
    expect(screen.getByTestId('player-iframe')).not.toBeNull();

    // Press escape key
    fireEvent.keyDown(window, { key: 'Escape', code: 'Escape' });

    // Should transition back to idle state and trigger onClose
    expect(screen.queryByTestId('player-iframe')).toBeNull();
    expect(screen.getByTestId('player-idle')).not.toBeNull();
    expect(handleClose).toHaveBeenCalledTimes(1);
  });
});
