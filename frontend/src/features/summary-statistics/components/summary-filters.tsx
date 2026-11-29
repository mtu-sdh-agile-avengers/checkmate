import { TimeClassSelect } from '@/components/ui/time-class-select';
import { TimeFrameSelect } from '@/components/ui/time-frame-select';
import type { TimeClass, TimeFrame } from '@/types/chess';

export function SummaryFilters({ frame, timeClass, onFrameChange, onClassChange }: {
  frame: TimeFrame;
  timeClass: TimeClass;
  onFrameChange: (value: TimeFrame) => void;
  onClassChange: (value: TimeClass) => void;
}) {
  return (
      <div className="summary-filters" aria-label="Statistics filters">
        <TimeFrameSelect value={frame} onChange={onFrameChange} />
        <TimeClassSelect value={timeClass} onChange={onClassChange} />
      </div>
  );
}