import { ChessKing } from 'lucide-react';
import './king-icon.css';

/**
 * A king of one side (lucide's chess-king): an ink outline on paper for white, solid ink for
 * black. Stands for a side of the board wherever a colour is named (White and black, Played
 * as). Decorative: the side's name is always written beside it.
 */
export function KingIcon({ color, size = 18 }: { color: 'white' | 'black'; size?: number }) {
    return (
        <ChessKing
            className="king-icon"
            data-color={color}
            size={size}
            strokeWidth={2}
            aria-hidden="true"
        />
    );
}
