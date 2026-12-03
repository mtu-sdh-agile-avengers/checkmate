import type { CSSProperties } from 'react';
import type { MoveEvaluation } from '@/features/play-computer/api/analyse-game';
import { describeEvaluation, formatEvaluation, whiteChance } from '@/features/play-computer/utils/review';
import './eval-bar.css';

/**
 * The evaluation bar on the left edge of the review board, as chess sites draw it: White's
 * winning chances fill it from the bottom in ivory (White plays from the bottom of the board),
 * Black's from the top in ink, so more white means White is better. The evaluation is written
 * at the end of the side that is ahead ("+1.3", "M2", "0-1"). `evaluation` is that of the move
 * that led to the position shown (null at the start, which is level). Until the analysis has
 * arrived (`ready`), the bar waits, half and half, dimmed.
 */
export function EvalBar({ evaluation, ready }: {
  evaluation: Pick<MoveEvaluation, 'evalCp' | 'mateIn'> | null;
  ready: boolean;
}) {
  const chance = ready ? whiteChance(evaluation) : 0.5;
  const value = ready ? formatEvaluation(evaluation) : null;
  return (
    <div
      className="eval-bar"
      role="meter"
      aria-label="Evaluation"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(chance * 100)}
      aria-valuetext={value ? `${value}: ${describeEvaluation(evaluation)}` : 'Not analysed yet'}
      data-state={ready ? undefined : 'pending'}
      style={{ '--white': chance } as CSSProperties}
    >
      <span className="eval-bar__white" aria-hidden="true" />
      {value && (
        <b className="eval-bar__value" data-side={chance >= 0.5 ? 'white' : 'black'} aria-hidden="true">
          {value}
        </b>
      )}
    </div>
  );
}
