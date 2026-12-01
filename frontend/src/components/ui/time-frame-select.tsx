// components/ui/time-frame-select.tsx
import { useId } from 'react';
import { CalendarDays } from 'lucide-react';
import { TIME_FRAMES } from '@/config/constants';
import type { TimeFrame } from '@/types/chess';

/** The time frame picker: a select like the time class one, so any number of periods fits. */
export function TimeFrameSelect({
    value,
    onChange,
}: {
    value: TimeFrame;
    onChange: (value: TimeFrame) => void;
}) {
    const id = useId();
    return (
        <div className="filter-unit">
            <label className="filter-label" htmlFor={id}>
                Time frame
            </label>
            <div className="select-wrap">
                <CalendarDays size={18} aria-hidden="true" />
                <select id={id} value={value} onChange={(event) => onChange(event.target.value as TimeFrame)}>
                    {TIME_FRAMES.map(({ value: option, label }) => (
                        <option value={option} key={option}>
                            {label}
                        </option>
                    ))}
                </select>
            </div>
        </div>
    );
}
