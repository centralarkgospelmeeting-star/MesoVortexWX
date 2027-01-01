'use client';

import { createPortal } from 'react-dom';
import { ObservedSoundingsMap } from './ObservedSoundingsMap';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Portal-mounted Observed Soundings Map triggered from the main menu.
 * Renders in a fixed overlay when open.
 */
export function SoundingMapEntry({ isOpen, onClose }: Props) {
  if (!isOpen) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col" onClick={e => e.target === e.currentTarget && onClose()}>
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50 backdrop-blur-sm" aria-hidden="true" />

      {/* Map Content */}
      <ObservedSoundingsMap />
    </div>,
    document.body
  );
}

export default SoundingMapEntry;