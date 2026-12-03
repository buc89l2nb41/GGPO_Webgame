/**
 * On-screen button state. InputSystem mixes it into player 1's keys,
 * so touch and keyboard reach the simulation as the same InputState.
 */

import { DEFAULT_INPUT, InputState } from '../engine/GameState';

const touchState: InputState = { ...DEFAULT_INPUT };

export function setTouchInput(next: Partial<InputState>): void {
  Object.assign(touchState, next);
}

export function clearTouchInput(): void {
  Object.assign(touchState, DEFAULT_INPUT);
}

export function mergeTouchInput(input: InputState): InputState {
  return {
    up: input.up || touchState.up,
    down: input.down || touchState.down,
    left: input.left || touchState.left,
    right: input.right || touchState.right,
    lightPunch: input.lightPunch || touchState.lightPunch,
    heavyPunch: input.heavyPunch || touchState.heavyPunch,
    lightKick: input.lightKick || touchState.lightKick,
    heavyKick: input.heavyKick || touchState.heavyKick,
  };
}
