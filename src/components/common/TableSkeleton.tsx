import React from 'react';
import { Spinner } from './Spinner';

interface TableSkeletonProps {
  rows?: number;
  cols?: number;
}

export const TableSkeleton: React.FC<TableSkeletonProps> = ({ rows = 6, cols = 6 }) => {
  return (
    <div className="relative w-full">
      {/* A spinner and a word on top of the grey rows, so it is clear the data is on its way */}
      <div className="absolute inset-x-0 top-10 z-10 flex justify-center pointer-events-none">
        <div className="flex items-center gap-2.5 px-4 py-2 rounded-full bg-white shadow-md border border-slate-200 text-xs font-semibold text-slate-700" role="status">
          <Spinner className="w-4 h-4 text-[#1184b0]" />
          <span>Loading data…</span>
        </div>
      </div>
    <div className="w-full space-y-3 animate-pulse p-4">
      <div className="h-10 bg-slate-100 rounded-xl w-full mb-4 border border-slate-200" />
      {Array.from({ length: rows }).map((_, rIdx) => (
        <div key={rIdx} className="flex items-center gap-4 py-3.5 px-3 border-b border-slate-100">
          {Array.from({ length: cols }).map((_, cIdx) => (
            <div
              key={cIdx}
              className="h-4 bg-slate-100 rounded-lg"
              style={{
                width: cIdx === 0 ? '12%' : cIdx === 1 ? '25%' : cIdx === 2 ? '15%' : '16%',
              }}
            />
          ))}
        </div>
      ))}
    </div>
    </div>
  );
};

