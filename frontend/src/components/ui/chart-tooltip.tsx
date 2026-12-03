import type { ReactNode } from 'react';
import './chart-tooltip.css';

export type TooltipPlace = 'right' | 'left' | 'above' | 'above-start' | 'above-end';

export type TooltipData = {
    left: number | string;
    top: number | string;
    place: TooltipPlace;
    label: ReactNode;
    value: ReactNode;
    details?: ReactNode[];
};

/** The one hover card for every chart. `announce` reads it out (line charts driven by the keyboard);
 *  without it the card is hidden from screen readers, which get each cell's own hidden label. */
export function ChartTooltip({
                                 left,
                                 top,
                                 place,
                                 label,
                                 value,
                                 details = [],
                                 announce = false,
                             }: TooltipData & { announce?: boolean }) {
    return (
        <div
            className="chart-tooltip"
            data-place={place}
            style={{ left, top }}
            {...(announce ? { role: 'status' } : { 'aria-hidden': true })}
        >
            <span className="chart-tooltip__label">{label}</span>
            <strong className="chart-tooltip__value">{value}</strong>
            {details.map((line, index) => (
                <span key={index} className="chart-tooltip__detail">
                    {line}
                </span>
            ))}
        </div>
    );
}
