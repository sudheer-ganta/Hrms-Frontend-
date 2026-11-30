import React, { useEffect, useState } from 'react';
import { useIsFetching } from '../../services/loadingState';
import { Spinner } from './Spinner';

/**
 * A thin bar across the top of the screen plus a small "Loading..." badge, shown whenever the app is waiting on the
 * server. It appears only after a short delay (so quick answers do not flash) and stays a moment once shown.
 */
export const GlobalLoader: React.FC = () => {
  const fetching = useIsFetching();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (fetching) {
      const t = setTimeout(() => setVisible(true), 250);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setVisible(false), 300);
    return () => clearTimeout(t);
  }, [fetching]);

  if (!visible) return null;
  return (
    <>
      <div className="fixed top-0 inset-x-0 h-[3px] z-[70] overflow-hidden bg-[#1184b0]/15 pointer-events-none" aria-hidden="true">
        <div className="h-full w-1/3 bg-gradient-to-r from-[#1184b0] to-[#011638] rounded-full loading-bar" />
      </div>
      <div className="fixed top-[74px] right-4 z-[70] pointer-events-none flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/95 border border-slate-200 shadow-md text-[11px] font-semibold text-slate-700" role="status" aria-live="polite">
        <Spinner className="w-3.5 h-3.5 text-[#1184b0]" />
        <span>Loading…</span>
      </div>
    </>
  );
};
