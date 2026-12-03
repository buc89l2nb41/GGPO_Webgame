/**
 * On-screen direction pad and attack buttons for phones and tablets.
 */
import { memo, useEffect, useState, type PointerEvent } from 'react';
import { InputState } from '../game/engine/GameState';
import { clearTouchInput, setTouchInput } from '../game/systems/touchInput';
import './TouchControls.css';

type AttackButton = 'lightPunch' | 'heavyPunch' | 'lightKick' | 'heavyKick';
type Directions = Pick<InputState, 'up' | 'down' | 'left' | 'right'>;

const ATTACK_BUTTONS: { action: AttackButton; label: string }[] = [
  { action: 'lightPunch', label: '약펀치' },
  { action: 'heavyPunch', label: '강펀치' },
  { action: 'lightKick', label: '약킥' },
  { action: 'heavyKick', label: '강킥' },
];

const NO_DIRECTION: Directions = { up: false, down: false, left: false, right: false };

/** Part of the pad radius around the centre that counts as "no direction". */
const DEAD_ZONE = 0.22;

/** Splits the pad into 8 equal slices, so sliding a thumb passes through the diagonals. */
function readDirections(event: PointerEvent<HTMLElement>): Directions {
  const rect = event.currentTarget.getBoundingClientRect();
  const radius = rect.width / 2;
  const x = event.clientX - (rect.left + radius);
  const y = event.clientY - (rect.top + radius);
  if (Math.hypot(x, y) < radius * DEAD_ZONE) return NO_DIRECTION;

  // 0 = right, 2 = down, 4 = left, 6 = up
  const slice = (Math.round(Math.atan2(y, x) / (Math.PI / 4)) + 8) % 8;
  return {
    right: slice === 7 || slice === 0 || slice === 1,
    down: slice >= 1 && slice <= 3,
    left: slice >= 3 && slice <= 5,
    up: slice >= 5,
  };
}

function capturePointer(event: PointerEvent<HTMLElement>): void {
  event.preventDefault();
  event.currentTarget.setPointerCapture(event.pointerId);
}

export const TouchControls = memo(function TouchControls() {
  const [directions, setDirections] = useState<Directions>(NO_DIRECTION);

  useEffect(() => {
    window.addEventListener('blur', clearTouchInput);
    return () => {
      window.removeEventListener('blur', clearTouchInput);
      clearTouchInput();
    };
  }, []);

  const applyDirections = (next: Directions) => {
    setTouchInput(next);
    setDirections(next);
  };

  return (
    <div className="touch-controls" onContextMenu={(event) => event.preventDefault()}>
      <div
        className="touch-pad"
        onPointerDown={(event) => {
          capturePointer(event);
          applyDirections(readDirections(event));
        }}
        onPointerMove={(event) => {
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            applyDirections(readDirections(event));
          }
        }}
        onLostPointerCapture={() => applyDirections(NO_DIRECTION)}
      >
        {(['up', 'down', 'left', 'right'] as const).map((dir) => (
          <span key={dir} className={`touch-arrow ${dir} ${directions[dir] ? 'active' : ''}`} />
        ))}
      </div>

      <div className="touch-attacks">
        {ATTACK_BUTTONS.map(({ action, label }) => (
          <div
            key={action}
            role="button"
            className={`touch-attack ${action}`}
            onPointerDown={(event) => {
              capturePointer(event);
              setTouchInput({ [action]: true });
            }}
            onLostPointerCapture={() => setTouchInput({ [action]: false })}
          >
            {label}
          </div>
        ))}
      </div>
    </div>
  );
});
