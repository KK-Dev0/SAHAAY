import React, { useState } from 'react';
import { ParticleOrbCanvas } from './ParticleOrbCanvas.js';

interface AmbientBackdropProps {
  /** Keeps the backdrop & contour orb 100% static (zero animation/rAF) on Healthcare & Emergency views */
  calmMode?: boolean;
  /** Elevates particle orb vitality gently while SAHAAY is actively analyzing a case */
  isProcessing?: boolean;
  /** Current view key to keep the orb seamlessly responsive across all non-safety tabs */
  viewKey?: string;
}

export const AmbientBackdrop: React.FC<AmbientBackdropProps> = ({
  calmMode = false,
  isProcessing = false,
  viewKey,
}) => {
  const [orbIdle, setOrbIdle] = useState(false);

  return (
    <div
      className={`ambient-backdrop${calmMode ? ' ambient-backdrop--calm' : ''}`}
      aria-hidden="true"
    >
      {!calmMode && (
        <div className={`ambient-mist${orbIdle ? ' ambient-mist--paused' : ''}`} />
      )}
      <ParticleOrbCanvas
        calmMode={calmMode}
        isProcessing={isProcessing}
        viewKey={viewKey}
        onIdleChange={setOrbIdle}
      />
    </div>
  );
};
