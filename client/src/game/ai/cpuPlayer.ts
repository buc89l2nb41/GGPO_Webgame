/**
 * Computer opponent for one-player matches.
 * It only presses buttons: it reads the game state and returns an InputState,
 * so it plays by the same rules as a person.
 */

import {
  CharacterState,
  DEFAULT_INPUT,
  GameState,
  InputState,
  isRoundIntroActive,
  PlayerState,
} from '../engine/GameState';
import { BASE_CHARACTER, getStateData } from '../data/characters/BaseCharacter';
import { isAttackingState } from '../systems/PhysicsSystem';

type Button = 'lightPunch' | 'heavyPunch' | 'lightKick' | 'heavyKick';

/** Held input for a number of frames. Directions are relative to the opponent. */
interface Step {
  frames: number;
  forward?: boolean;
  back?: boolean;
  up?: boolean;
  down?: boolean;
  button?: Button;
}

type Plan = Step[];

/** Distances between the two characters, from measured attack reach. */
const CLOSE = 18000;
const LIGHT_KICK_REACH = 25000;
const POKE = 29000;
const DROPKICK = 45000;

/** An attack is noticed this many frames after it starts. */
const REACTION_FRAMES = 4;
const GUARD_CHANCE = 0.4;
const GUARD_CHANCE_PER_HIT = 0.35;
const ANTI_AIR_CHANCE = 0.3;
/** It eases off while ahead, so a first-time player still gets a match. */
const EXTRA_WAIT_PER_LEAD = 0.25;
const LESS_GUARD_PER_LEAD = 0.0008;

const press = (button: Button, direction: Partial<Step> = {}): Plan => [
  { ...direction, frames: 3 },
  { ...direction, frames: 3, button },
];

const LIGHT_PUNCH = press('lightPunch');
const LIGHT_KICK = press('lightKick');
const HEAVY_PUNCH = press('heavyPunch');
const HEAVY_KICK = press('heavyKick');
const LOW_KICK = press('lightKick', { down: true });
const SWEEP = press('heavyKick', { down: true });
const PUNCH_COMBO: Plan = [...LIGHT_PUNCH, { frames: 7 }, ...LIGHT_PUNCH];

const UPPERCUT: Plan = [
  { frames: 2, forward: true },
  { frames: 2, down: true },
  { frames: 2, down: true, forward: true },
  { frames: 3, down: true, forward: true, button: 'heavyPunch' },
];
const RAPID_KICKS: Plan = [
  { frames: 3, down: true },
  { frames: 3, down: true, back: true },
  { frames: 2, back: true },
  { frames: 3, back: true, button: 'heavyKick' },
];
const DROPKICK_MOVE: Plan = [
  { frames: 3, down: true },
  { frames: 3, down: true, forward: true },
  { frames: 2, forward: true },
  { frames: 3, forward: true, button: 'heavyKick' },
];
const JUMP_IN: Plan = [
  { frames: 10, up: true, forward: true },
  { frames: 16 },
  { frames: 3, button: 'heavyKick' },
];
const DASH: Plan = [
  { frames: 3, forward: true },
  { frames: 3 },
  { frames: 12, forward: true },
];

export class CpuPlayer {
  private plan: Plan = [];
  private stepFrame = 0;
  /** Each opponent attack gets one decision, so remember how far it was on the last look. */
  private lastAttackFrame = -1;
  /** Hits taken in a row. Raises the chance to guard, so one repeated move stops working. */
  private hitsTaken = 0;
  private wasHit = false;
  private readonly playerIndex: 0 | 1;
  private readonly random: () => number;

  constructor(playerIndex: 0 | 1, random: () => number = Math.random) {
    this.playerIndex = playerIndex;
    this.random = random;
  }

  getInput(state: GameState): InputState {
    const self = state.players[this.playerIndex];
    const opponent = state.players[this.playerIndex === 0 ? 1 : 0];

    const isHit = self.hitstun > 0;
    if (isHit && !this.wasHit) this.hitsTaken++;
    this.wasHit = isHit;

    if (state.isRoundOver || isRoundIntroActive(state) || isHit) {
      this.setPlan([]);
      return { ...DEFAULT_INPUT };
    }

    this.reactToAttack(self, opponent);

    if (this.plan.length === 0) {
      this.setPlan(this.choosePlan(self, opponent));
    }
    return this.playStep(self);
  }

  private setPlan(plan: Plan): void {
    this.plan = [...plan];
    this.stepFrame = 0;
  }

  private playStep(self: PlayerState): InputState {
    const step = this.plan[0];
    if (++this.stepFrame >= step.frames) {
      this.plan.shift();
      this.stepFrame = 0;
    }

    const right = self.facingRight ? step.forward : step.back;
    const left = self.facingRight ? step.back : step.forward;
    const input = {
      ...DEFAULT_INPUT,
      up: !!step.up,
      down: !!step.down,
      left: !!left,
      right: !!right,
    };
    if (step.button) input[step.button] = true;
    return input;
  }

  private reactToAttack(self: PlayerState, opponent: PlayerState): void {
    const previousFrame = this.lastAttackFrame;
    this.lastAttackFrame = isAttackingState(opponent.state) ? opponent.stateFrame : -1;
    if (this.lastAttackFrame < REACTION_FRAMES) return;
    if (previousFrame >= REACTION_FRAMES && previousFrame <= this.lastAttackFrame) return;

    const distance = distanceBetween(self, opponent);
    if (distance > DROPKICK || !self.isGrounded || isAttackingState(self.state)) return;

    const guardChance =
      GUARD_CHANCE
      + this.hitsTaken * GUARD_CHANCE_PER_HIT
      - (self.health - opponent.health) * LESS_GUARD_PER_LEAD;
    if (this.random() < guardChance) {
      this.hitsTaken = 0;
      const attack = getStateData(BASE_CHARACTER, opponent.state);
      const remaining = Math.max(8, (attack?.duration ?? 20) - opponent.stateFrame);
      const counter = this.pick(
        distance < LIGHT_KICK_REACH
          ? [[1, UPPERCUT], [2, LIGHT_KICK], [2, []]]
          : [[3, SWEEP], [1, DROPKICK_MOVE], [1, []]],
      );
      this.setPlan([
        { frames: remaining, back: true, down: !!attack?.frameData?.isLow },
        ...counter,
      ]);
    }
  }

  private choosePlan(self: PlayerState, opponent: PlayerState): Plan {
    const distance = distanceBetween(self, opponent);
    const lead = Math.min(400, Math.max(0, self.health - opponent.health));
    const wait: Plan = [{ frames: this.between(30, 75) + Math.round(lead * EXTRA_WAIT_PER_LEAD) }];
    const approach: Plan = [{ frames: this.between(10, 28), forward: true }];
    const retreat: Plan = [{ frames: this.between(10, 24), back: true }];

    if (opponent.state === CharacterState.KNOCKDOWN || opponent.state === CharacterState.GET_UP) {
      return distance < POKE ? retreat : wait;
    }
    if (!opponent.isGrounded && distance < POKE && this.random() < ANTI_AIR_CHANCE) {
      return [...UPPERCUT, ...wait];
    }

    if (distance > DROPKICK) {
      return this.pick([[6, approach], [1, DASH], [1, JUMP_IN], [2, wait]]);
    }
    if (distance > POKE) {
      return this.pick([
        [6, approach],
        [1, [...DROPKICK_MOVE, ...wait]],
        [1, JUMP_IN],
        [1, retreat],
        [2, wait],
      ]);
    }
    if (distance > LIGHT_KICK_REACH) {
      return this.pick([
        [3, [...LOW_KICK, ...wait]],
        [2, [...SWEEP, ...wait]],
        [2, approach],
        [1, retreat],
        [2, wait],
      ]);
    }
    if (distance > CLOSE) {
      return this.pick([
        [3, approach],
        [2, [...LIGHT_KICK, ...wait]],
        [2, [...LOW_KICK, ...wait]],
        [1, [...RAPID_KICKS, ...wait]],
        [2, retreat],
        [2, wait],
      ]);
    }
    return this.pick([
      [2, [...PUNCH_COMBO, ...wait]],
      [2, [...LIGHT_KICK, ...wait]],
      [1, [...HEAVY_PUNCH, ...wait]],
      [1, [...HEAVY_KICK, ...wait]],
      [1, [...SWEEP, ...wait]],
      [1, [...RAPID_KICKS, ...wait]],
      [2, retreat],
      [2, wait],
    ]);
  }

  private between(min: number, max: number): number {
    return min + Math.floor(this.random() * (max - min + 1));
  }

  private pick(options: [weight: number, plan: Plan][]): Plan {
    let roll = this.random() * options.reduce((sum, [weight]) => sum + weight, 0);
    for (const [weight, plan] of options) {
      roll -= weight;
      if (roll < 0) return plan;
    }
    return options[options.length - 1][1];
  }
}

function distanceBetween(a: PlayerState, b: PlayerState): number {
  return Math.abs(a.position.x - b.position.x);
}
