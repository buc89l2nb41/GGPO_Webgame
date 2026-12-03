/**
 * Move list panel: the character's special commands.
 */
import { useEffect } from 'react';
import { CommandDirection, CommandMove } from '../game/data/characters/BaseCharacter';
import { KeyBindings } from '../game/systems/InputSystem';
import { formatKeyCode } from '../settings/keyBindings';
import './MoveList.css';

const ARROW_ANGLE: Record<CommandDirection, number> = {
  right: 0,
  downRight: 45,
  down: 90,
  downLeft: 135,
  left: 180,
};

const ARROW_LABEL: Record<CommandDirection, string> = {
  right: '앞',
  downRight: '앞 아래',
  down: '아래',
  downLeft: '뒤 아래',
  left: '뒤',
};

const BUTTON_LABEL = { punch: '펀치', kick: '킥', any: '펀치나 킥' } as const;

export interface MoveListPlayer {
  label: string;
  bindings: KeyBindings;
}

interface MoveListProps {
  commands: CommandMove[];
  /** Keyboard players whose keys are shown. Empty on touch screens. */
  players: MoveListPlayer[];
  isOnline: boolean;
  onClose: () => void;
}

export function MoveList({ commands, players, isOnline, onClose }: MoveListProps) {
  useEffect(() => {
    // Runs before the game's own ESC (pause) and F5 (restart) handlers.
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== 'Escape' && event.code !== 'F5') return;
      event.preventDefault();
      event.stopPropagation();
      if (event.code === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [onClose]);

  return (
    <div className="move-list-overlay" onClick={onClose}>
      <div
        className="move-list"
        role="dialog"
        aria-label="기술표"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="move-list-header">
          <h2>기술표</h2>
          <button type="button" onClick={onClose}>닫기</button>
        </div>

        <ul>
          {commands.map((move) => (
            <li key={move.name}>
              <span className="move-name">{move.name}</span>
              <span className="move-command">
                {move.motion.map((direction, index) => (
                  <Arrow key={index} direction={direction} />
                ))}
                {move.button && (
                  <span className={`move-button ${move.button}`}>{BUTTON_LABEL[move.button]}</span>
                )}
              </span>
            </li>
          ))}
        </ul>

        <p>오른쪽을 보고 있을 때의 방향입니다. 왼쪽을 볼 때는 좌우를 반대로 누릅니다.</p>
        {players.map(({ label, bindings }) => (
          <p key={label} className="move-keys">
            <b>{label}</b> 펀치 {keys(bindings.lightPunch, bindings.heavyPunch)} / 킥{' '}
            {keys(bindings.lightKick, bindings.heavyKick)}
          </p>
        ))}
        {isOnline && <p>온라인 대전은 기술표를 보는 동안에도 멈추지 않습니다.</p>}
      </div>
    </div>
  );
}

function keys(light: string[], heavy: string[]): string {
  return [light[0], heavy[0]].filter(Boolean).map(formatKeyCode).join(', ');
}

function Arrow({ direction }: { direction: CommandDirection }) {
  return (
    <svg
      className="move-arrow"
      viewBox="0 0 16 16"
      role="img"
      aria-label={ARROW_LABEL[direction]}
      style={{ transform: `rotate(${ARROW_ANGLE[direction]}deg)` }}
    >
      <path d="M1 6h7V2l7 6-7 6v-4H1z" />
    </svg>
  );
}
