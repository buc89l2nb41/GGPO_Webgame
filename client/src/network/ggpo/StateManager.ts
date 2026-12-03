/**
 * State Manager - Handles game state snapshots for rollback
 * Saves and restores game state for rollback netcode
 */

import { GameState, cloneGameState, serializeGameState } from '../../game/engine/GameState';

export interface StateSnapshot {
  frame: number;
  state: GameState;
  checksum: number;
}

export interface StateManagerConfig {
  maxSnapshots: number;
  checksumEnabled: boolean;
}

const DEFAULT_CONFIG: StateManagerConfig = {
  maxSnapshots: 10,
  checksumEnabled: true,
};

export class StateManager {
  private snapshots: Map<number, StateSnapshot> = new Map();
  private config: StateManagerConfig;

  constructor(config: Partial<StateManagerConfig> = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
  }

  saveState(frame: number, state: GameState): void {
    const snapshot: StateSnapshot = {
      frame,
      state: cloneGameState(state),
      checksum: this.config.checksumEnabled ? this.calculateChecksum(state) : 0,
    };

    this.snapshots.set(frame, snapshot);
    this.cleanupOldSnapshots(frame);
  }

  loadState(frame: number): GameState | null {
    const snapshot = this.snapshots.get(frame);
    if (!snapshot) {
      return null;
    }

    return cloneGameState(snapshot.state);
  }

  private calculateChecksum(state: GameState): number {
    const serialized = serializeGameState(state);
    return this.hashString(serialized);
  }

  private hashString(str: string): number {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      const char = str.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash;
    }
    return hash;
  }

  private cleanupOldSnapshots(currentFrame: number): void {
    const minFrame = currentFrame - this.config.maxSnapshots;
    
    for (const [frame] of this.snapshots) {
      if (frame < minFrame) {
        this.snapshots.delete(frame);
      }
    }

  }
}
