import React from 'react';

interface Props {
  x: number;
  y: number;
  visible: boolean;
  clicking?: boolean;
}

export const DemoCursorOverlay: React.FC<Props> = ({ x, y, visible, clicking }) => {
  if (!visible) return null;
  return (
    <div
      className="pointer-events-none fixed z-[9999] transition-all duration-300 ease-out"
      style={{ left: x, top: y }}
    >
      <div
        className={`h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-amber-400 bg-amber-400/30 shadow-lg ${
          clicking ? 'scale-75 bg-amber-400/70' : 'scale-100'
        }`}
      />
    </div>
  );
};
