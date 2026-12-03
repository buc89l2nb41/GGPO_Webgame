/**
 * Sprite System - Loads and manages sprite animations
 */

import { CharacterState, PlayerState, GAME_CONFIG } from './GameState';

/**
 * Every frame in public/sprites is drawn at the same scale with the feet on the bottom edge
 * (see scripts/normalize_sprites.py). A standing pose is this many pixels tall.
 */
export const SPRITE_STANDING_PX = 480;

export interface SpriteFrame {
  image: HTMLImageElement;
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
}

export interface Animation {
  frames: SpriteFrame[];
  /** Played instead of frames once the attack has been guarded */
  blockedFrames?: SpriteFrame[];
  frameDuration: number;
  loop: boolean;
  /** Map attack stateFrame to sprite by startup / active / recovery game frames */
  phaseAttack?: { startup: number; active: number; recovery?: number };
  /** Sprite shown only during the active phase (startup/recovery use frames[]) */
  activeFrame?: SpriteFrame;
  /** Sprite shown only during the startup phase */
  startupFrame?: SpriteFrame;
  /** Sprite shown for the entire recovery phase */
  recoveryFrame?: SpriteFrame;
  /** Sprites played sequentially during recovery (e.g. 13→9) */
  recoveryFrames?: SpriteFrame[];
  /** Sprites played sequentially during startup (e.g. kick_combo 10→11) */
  startupFrames?: SpriteFrame[];
  /** Play frames sequentially across KNOCKDOWN → GET_UP using stateFrame */
  knockdownSequence?: boolean;
  /** Select frame from velocity during jump arc (0 = squat, last = knees tucked at the apex) */
  jumpArc?: boolean;
}

export interface SpriteData {
  animations: Partial<Record<CharacterState, Animation>>;
  defaultAnimation: CharacterState;
}

const ANIMATION_CONFIG: Record<string, { 
  folder: string; 
  frameCount: number; 
  frameDuration: number;
  loop: boolean;
  states: CharacterState[];
  startFrame?: number;
  /** Custom frame order (e.g. [22, 21, 22]) */
  frameIndices?: number[];
  /** Frame order once the attack has been guarded, one entry per game frame */
  blockedFrameIndices?: number[];
  phaseAttack?: { startup: number; active: number; recovery?: number };
  /** Custom filename for active-phase sprite in the same folder */
  activeFrameFile?: string;
  /** Custom filename for startup-phase sprite (optional separate folder) */
  startupFrameFile?: string;
  startupFrameFolder?: string;
  /** Frame numbers for sequential startup animation */
  startupFrameIndices?: number[];
  /** Custom filename for recovery-phase sprite (optional separate folder) */
  recoveryFrameFile?: string;
  recoveryFrameFolder?: string;
  /** Frame numbers for sequential recovery animation */
  recoveryFrameIndices?: number[];
  knockdownSequence?: boolean;
  jumpArc?: boolean;
}> = {
  idle: {
    folder: 'idle',
    frameCount: 9,
    frameDuration: 8,
    loop: true,
    states: [
      CharacterState.IDLE,
    ],
  },
  walk_forward: {
    folder: 'walk_cycle',
    frameCount: 12,
    frameDuration: 6,
    loop: true,
    states: [
      CharacterState.WALK_FORWARD,
    ],
  },
  walk_backward: {
    folder: 'walk_cycle',
    frameCount: 12,
    frameDuration: 6,
    loop: true,
    frameIndices: [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0],
    states: [
      CharacterState.WALK_BACKWARD,
    ],
  },
  dash_forward: {
    folder: 'dash_run',
    frameCount: 6,
    frameDuration: 5,
    loop: true,
    states: [
      CharacterState.DASH_FORWARD,
    ],
  },
  crouch: {
    folder: 'crouch_down',
    frameCount: 3,
    frameDuration: 1,
    loop: false,
    // One entry per game frame
    frameIndices: [0, 0, 1, 1, 2, 2, 2, 2],
    states: [
      CharacterState.CROUCH,
    ],
  },
  crouch_heavy_kick: {
    folder: 'crouch_sweep',
    frameCount: 9,
    frameDuration: 1,
    loop: false,
    // One entry per game frame
    frameIndices: [
      0, 0, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4, 5,
      5, 5, 6, 6, 6, 7, 7, 7, 7, 0, 0, 0, 0, 8, 8, 8, 8,
    ],
    blockedFrameIndices: [
      0, 0, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3,
      3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 3, 2, 2, 2, 2, 2, 2, 1, 1,
      1, 1, 8, 8, 8,
    ],
    states: [
      CharacterState.CROUCH_HEAVY_KICK,
    ],
  },
  crouch_heavy_punch: {
    folder: 'crouch_punch_heavy',
    frameCount: 8,
    frameDuration: 1,
    loop: false,
    // One entry per game frame
    frameIndices: [
      0, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5,
      6, 6, 6, 7, 7, 7,
    ],
    states: [
      CharacterState.CROUCH_HEAVY_PUNCH,
    ],
  },
  crouch_light_punch: {
    folder: 'crouch_punch_light',
    frameCount: 3,
    frameDuration: 1,
    loop: false,
    // One entry per game frame
    frameIndices: [0, 0, 0, 0, 0, 1, 1, 1, 1, 0, 0, 2, 2],
    states: [
      CharacterState.CROUCH_LIGHT_PUNCH,
    ],
  },
  crouch_light_kick: {
    folder: 'crouch_kick_light',
    frameCount: 5,
    frameDuration: 1,
    loop: false,
    // One entry per game frame
    frameIndices: [0, 0, 1, 1, 1, 2, 2, 2, 2, 3, 3, 4, 4],
    states: [
      CharacterState.CROUCH_LIGHT_KICK,
    ],
  },
  crouch_guard: {
    folder: 'crouch_guard',
    frameCount: 1,
    frameDuration: 1,
    loop: false,
    states: [
      CharacterState.CROUCH_GUARD,
    ],
  },
  jump_arc: {
    folder: 'jump_arc',
    frameCount: 5,
    frameDuration: 1,
    loop: false,
    jumpArc: true,
    states: [
      CharacterState.JUMP_START,
      CharacterState.JUMP_UP,
      CharacterState.JUMP_FORWARD,
      CharacterState.JUMP_BACKWARD,
      CharacterState.JUMP_FALL,
      CharacterState.LANDING,
    ],
  },
  jump_punch_heavy: {
    folder: 'air_punch_heavy',
    frameCount: 6,
    frameDuration: 1,
    loop: false,
    // One entry per game frame
    frameIndices: [
      0, 0, 0, 0, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5,
      5,
    ],
    states: [
      CharacterState.JUMP_HEAVY_PUNCH,
    ],
  },
  jump_kick_light: {
    folder: 'air_kick_light',
    frameCount: 3,
    frameDuration: 1,
    loop: false,
    // One entry per game frame
    frameIndices: [0, 0, 0, 1, 1, 2, 2, 2, 2, 1, 1, 1, 1, 0, 0, 0, 0],
    states: [
      CharacterState.JUMP_LIGHT_KICK,
    ],
  },
  jump_kick_heavy: {
    folder: 'air_kick_heavy',
    frameCount: 4,
    frameDuration: 1,
    loop: false,
    // One entry per game frame
    frameIndices: [
      0, 0, 0, 1, 1, 1, 2, 2, 2, 2, 2, 1, 1, 1, 1, 0, 0, 0, 0, 3,
      3, 3, 3,
    ],
    states: [
      CharacterState.JUMP_HEAVY_KICK,
    ],
  },
  backdash: {
    folder: 'backdash',
    frameCount: 5,
    frameDuration: 1,
    loop: false,
    // One entry per game frame
    frameIndices: [
      0, 0, 0, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3,
      3, 4, 4, 4,
    ],
    states: [
      CharacterState.DASH_BACKWARD,
    ],
  },
  punch_guard: {
    folder: 'guard',
    frameCount: 1,
    frameDuration: 1,
    loop: false,
    states: [
      CharacterState.STAND_GUARD,
      CharacterState.BLOCK_STUN,
    ],
  },
  punch_light: {
    folder: 'light_punch',
    frameCount: 6,
    frameDuration: 1,
    loop: false,
    // One entry per game frame
    frameIndices: [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5],
    states: [
      CharacterState.STAND_LIGHT_PUNCH,
    ],
  },
  punch_heavy: {
    folder: 'heavy_punch',
    frameCount: 9,
    frameDuration: 1,
    loop: false,
    // One entry per game frame
    frameIndices: [
      0, 0, 0, 1, 1, 2, 2, 3, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6,
      7, 7, 7, 8, 8,
    ],
    states: [
      CharacterState.STAND_HEAVY_PUNCH,
    ],
  },
  kick_heavy: {
    folder: 'heavy_kick',
    frameCount: 9,
    frameDuration: 1,
    loop: false,
    // One entry per game frame
    frameIndices: [
      0, 0, 1, 1, 1, 2, 2, 3, 3, 3, 4, 4, 4, 4, 4, 5, 5, 5, 5, 5,
      6, 6, 6, 6, 6, 6, 6, 7, 7, 7, 7, 7, 8, 8, 8,
    ],
    states: [
      CharacterState.STAND_HEAVY_KICK,
    ],
  },
  stand_light_kick: {
    folder: 'lowkick',
    frameCount: 5,
    frameDuration: 1,
    loop: false,
    // One entry per game frame: startup 5, active 3, recovery 8
    frameIndices: [0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 0, 0, 0, 4, 4],
    states: [
      CharacterState.STAND_LIGHT_KICK,
    ],
  },
  dropkick: {
    folder: 'dropkick',
    frameCount: 2,
    frameDuration: 1,
    loop: false,
    frameIndices: [2, 3],
    phaseAttack: { startup: 8, active: 15, recovery: 17 },
    recoveryFrameFile: 'crouch_28.png',
    recoveryFrameFolder: 'crouch',
    states: [
      CharacterState.SPECIAL_1,
    ],
  },
  uppercut: {
    folder: 'uppercut',
    frameCount: 6,
    frameDuration: 1,
    loop: false,
    phaseAttack: { startup: 5, active: 10, recovery: 32 },
    activeFrameFile: 'uppercut_02.png',
    startupFrameIndices: [0, 0, 1, 1, 1],
    recoveryFrameIndices: [2, 3, 4, 4, 4, 4, 5, 5],
    states: [
      CharacterState.SPECIAL_2,
    ],
  },
  rapid_kick: {
    folder: 'rapid_kick',
    frameCount: 7,
    frameDuration: 1,
    loop: false,
    // One entry per game frame: guard, knee up, then a kick (4) and knee back (2) six times
    frameIndices: [
      0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1,
      2, 2, 2, 2, 3, 3,
      4, 4, 4, 4, 3, 3,
      5, 5, 5, 5, 3, 3,
      6, 6, 6, 6, 1, 1,
      4, 4, 4, 4, 3, 3,
      5, 5, 5, 5, 5,
      1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0,
    ],
    states: [
      CharacterState.SPECIAL_3,
    ],
  },
  hurt_light: {
    folder: 'hurt_light',
    frameCount: 5,
    frameDuration: 1,
    loop: false,
    // One entry per game frame
    frameIndices: [0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4],
    states: [
      CharacterState.HIT_STUN_LIGHT,
    ],
  },
  hurt_heavy: {
    folder: 'hurt_heavy',
    frameCount: 7,
    frameDuration: 1,
    loop: false,
    // One entry per game frame
    frameIndices: [
      0, 0, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6,
      6, 6,
    ],
    states: [
      CharacterState.HIT_STUN_HEAVY,
    ],
  },
  jump_punch_light: {
    folder: 'air_punch_light',
    frameCount: 5,
    frameDuration: 1,
    loop: false,
    // One entry per game frame
    frameIndices: [0, 0, 1, 1, 2, 2, 2, 1, 1, 3, 3, 4, 4],
    states: [
      CharacterState.JUMP_LIGHT_PUNCH,
    ],
  },
  knockdown: {
    folder: 'down_and_up',
    frameCount: 13,
    frameDuration: 1,
    loop: false,
    knockdownSequence: true,
    // One entry per game frame: knockdown 30, get up 20
    frameIndices: [
      0, 0, 0, 1, 1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6,
      6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 7, 7, 7, 8, 8, 8, 9, 9, 9, 10,
      10, 10, 10, 11, 11, 11, 11, 12, 12, 12,
    ],
    states: [
      CharacterState.KNOCKDOWN,
      CharacterState.GET_UP,
    ],
  },
  victory: {
    folder: 'victory',
    frameCount: 7,
    frameDuration: 1,
    loop: false,
    // One entry per game frame
    frameIndices: [
      0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 4,
      4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6,
      6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6,
    ],
    states: [
      CharacterState.VICTORY,
    ],
  },
  defeat: {
    folder: 'knockdown',
    frameCount: 5,
    frameDuration: 6,
    loop: false,
    frameIndices: [37, 35, 33, 31, 30],
    states: [
      CharacterState.DEFEAT,
    ],
  },
};

type AnimationConfig = (typeof ANIMATION_CONFIG)[string];

/** Loaded in the background — not needed for match start */
const DEFERRED_ANIMATION_KEYS = new Set(['knockdown', 'victory', 'defeat']);

export type SpriteLoadProgressCallback = (loaded: number, total: number) => void;

function collectAnimationPaths(config: AnimationConfig): string[] {
  const paths: string[] = [];
  const startFrame = config.startFrame ?? 0;
  const frameIndices = config.frameIndices
    ?? Array.from({ length: config.frameCount }, (_, i) => startFrame + i);

  for (const frameIdx of frameIndices) {
    paths.push(`/sprites/${config.folder}/${config.folder}_${frameIdx.toString().padStart(2, '0')}.png`);
  }

  if (config.activeFrameFile) {
    paths.push(`/sprites/${config.folder}/${config.activeFrameFile}`);
  }

  if (config.startupFrameFile) {
    const startupFolder = config.startupFrameFolder ?? config.folder;
    paths.push(`/sprites/${startupFolder}/${config.startupFrameFile}`);
  }

  if (config.recoveryFrameFile) {
    const recoveryFolder = config.recoveryFrameFolder ?? config.folder;
    paths.push(`/sprites/${recoveryFolder}/${config.recoveryFrameFile}`);
  }

  if (config.recoveryFrameIndices) {
    const recoveryFolder = config.recoveryFrameFolder ?? config.folder;
    for (const frameIdx of config.recoveryFrameIndices) {
      paths.push(`/sprites/${recoveryFolder}/${recoveryFolder}_${frameIdx.toString().padStart(2, '0')}.png`);
    }
  }

  if (config.startupFrameIndices) {
    const startupFolder = config.startupFrameFolder ?? config.folder;
    for (const frameIdx of config.startupFrameIndices) {
      paths.push(`/sprites/${startupFolder}/${startupFolder}_${frameIdx.toString().padStart(2, '0')}.png`);
    }
  }

  return paths;
}

function toSpriteFrame(image: HTMLImageElement): SpriteFrame {
  return {
    image,
    width: image.width,
    height: image.height,
    offsetX: 0,
    offsetY: 0,
  };
}

export class SpriteLoader {
  private cache: Map<string, HTMLImageElement> = new Map();
  private loading: Map<string, Promise<HTMLImageElement>> = new Map();
  private spriteData: SpriteData | null = null;
  private essentialsLoaded = false;
  private deferredLoaded = false;
  private deferredLoadPromise: Promise<void> | null = null;

  async loadAll(onProgress?: SpriteLoadProgressCallback): Promise<SpriteData> {
    const data = await this.loadEssentials(onProgress);
    await this.loadDeferred();
    return data;
  }

  /** Core sprites needed before gameplay can start */
  async loadEssentials(onProgress?: SpriteLoadProgressCallback): Promise<SpriteData> {
    if (this.spriteData && this.essentialsLoaded) {
      return this.spriteData;
    }

    const paths = this.collectPathsForKeys(
      Object.keys(ANIMATION_CONFIG).filter((key) => !DEFERRED_ANIMATION_KEYS.has(key)),
    );
    await this.preloadPaths(paths, onProgress);

    const animations: Partial<Record<CharacterState, Animation>> = {};
    for (const [name, config] of Object.entries(ANIMATION_CONFIG)) {
      if (DEFERRED_ANIMATION_KEYS.has(name)) {
        continue;
      }
      this.assignAnimation(animations, config);
    }

    this.spriteData = {
      animations,
      defaultAnimation: CharacterState.IDLE,
    };
    this.essentialsLoaded = true;
    return this.spriteData;
  }

  /** Heavy animations (knockdown) — safe to load while waiting for opponent */
  loadDeferred(): Promise<void> {
    if (this.deferredLoaded) {
      return Promise.resolve();
    }
    if (this.deferredLoadPromise) {
      return this.deferredLoadPromise;
    }

    this.deferredLoadPromise = this.loadDeferredInternal();
    return this.deferredLoadPromise;
  }

  private async loadDeferredInternal(): Promise<void> {
    if (this.deferredLoaded) {
      return;
    }

    if (!this.spriteData) {
      await this.loadEssentials();
    }

    const paths = this.collectPathsForKeys([...DEFERRED_ANIMATION_KEYS]);
    await this.preloadPaths(paths);

    for (const name of DEFERRED_ANIMATION_KEYS) {
      const config = ANIMATION_CONFIG[name];
      if (config) {
        this.assignAnimation(this.spriteData!.animations, config);
      }
    }

    this.deferredLoaded = true;
  }

  private collectPathsForKeys(keys: string[]): string[] {
    const paths: string[] = [];
    for (const key of keys) {
      const config = ANIMATION_CONFIG[key];
      if (config) {
        paths.push(...collectAnimationPaths(config));
      }
    }
    return paths;
  }

  private assignAnimation(
    animations: Partial<Record<CharacterState, Animation>>,
    config: AnimationConfig,
  ): void {
    const startFrame = config.startFrame ?? 0;
    const frameIndices = config.frameIndices
      ?? Array.from({ length: config.frameCount }, (_, i) => startFrame + i);

    const toFrame = (frameIdx: number) => {
      const path = `/sprites/${config.folder}/${config.folder}_${frameIdx.toString().padStart(2, '0')}.png`;
      return toSpriteFrame(this.getCachedImage(path));
    };
    const frames = frameIndices.map(toFrame);
    const blockedFrames = config.blockedFrameIndices?.map(toFrame);

    let activeFrame: SpriteFrame | undefined;
    if (config.activeFrameFile) {
      const activePath = `/sprites/${config.folder}/${config.activeFrameFile}`;
      activeFrame = toSpriteFrame(this.getCachedImage(activePath));
    }

    let startupFrame: SpriteFrame | undefined;
    if (config.startupFrameFile) {
      const startupFolder = config.startupFrameFolder ?? config.folder;
      const startupPath = `/sprites/${startupFolder}/${config.startupFrameFile}`;
      startupFrame = toSpriteFrame(this.getCachedImage(startupPath));
    }

    let recoveryFrame: SpriteFrame | undefined;
    if (config.recoveryFrameFile) {
      const recoveryFolder = config.recoveryFrameFolder ?? config.folder;
      const recoveryPath = `/sprites/${recoveryFolder}/${config.recoveryFrameFile}`;
      recoveryFrame = toSpriteFrame(this.getCachedImage(recoveryPath));
    }

    let recoveryFrames: SpriteFrame[] | undefined;
    if (config.recoveryFrameIndices) {
      const recoveryFolder = config.recoveryFrameFolder ?? config.folder;
      recoveryFrames = config.recoveryFrameIndices.map((frameIdx) => {
        const path = `/sprites/${recoveryFolder}/${recoveryFolder}_${frameIdx.toString().padStart(2, '0')}.png`;
        return toSpriteFrame(this.getCachedImage(path));
      });
    }

    let startupFrames: SpriteFrame[] | undefined;
    if (config.startupFrameIndices) {
      const startupFolder = config.startupFrameFolder ?? config.folder;
      startupFrames = config.startupFrameIndices.map((frameIdx) => {
        const path = `/sprites/${startupFolder}/${startupFolder}_${frameIdx.toString().padStart(2, '0')}.png`;
        return toSpriteFrame(this.getCachedImage(path));
      });
    }

    const animation: Animation = {
      frames,
      blockedFrames,
      frameDuration: config.frameDuration,
      loop: config.loop,
      phaseAttack: config.phaseAttack,
      activeFrame,
      startupFrame,
      recoveryFrame,
      recoveryFrames,
      startupFrames,
      knockdownSequence: config.knockdownSequence,
      jumpArc: config.jumpArc,
    };

    for (const state of config.states) {
      animations[state] = animation;
    }
  }

  private getCachedImage(path: string): HTMLImageElement {
    const image = this.cache.get(path);
    if (!image) {
      throw new Error(`Sprite not loaded: ${path}`);
    }
    return image;
  }

  private async preloadPaths(
    paths: string[],
    onProgress?: SpriteLoadProgressCallback,
  ): Promise<void> {
    const uniquePaths = [...new Set(paths)];
    if (uniquePaths.length === 0) {
      return;
    }

    let loaded = 0;
    const report = () => {
      loaded += 1;
      onProgress?.(loaded, uniquePaths.length);
    };

    await Promise.all(
      uniquePaths.map(async (path) => {
        await this.loadImage(path);
        report();
      }),
    );
  }

  private loadImage(path: string): Promise<HTMLImageElement> {
    if (this.cache.has(path)) {
      return Promise.resolve(this.cache.get(path)!);
    }

    if (this.loading.has(path)) {
      return this.loading.get(path)!;
    }

    const promise = new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => {
        this.cache.set(path, img);
        this.loading.delete(path);
        resolve(img);
      };
      img.onerror = () => {
        this.loading.delete(path);
        reject(new Error(`Failed to load image: ${path}`));
      };
      img.src = path;
    });

    this.loading.set(path, promise);
    return promise;
  }

  getSpriteData(): SpriteData | null {
    return this.spriteData;
  }

  isLoaded(): boolean {
    return this.essentialsLoaded;
  }

  isFullyLoaded(): boolean {
    return this.essentialsLoaded && this.deferredLoaded;
  }
}

export function getJumpArcFrameIndex(player: PlayerState): number {
  /** 0 is the squat on the ground; 1 → 4 go from stretched out to knees tucked */
  const tucked = 4;

  if (player.state === CharacterState.JUMP_START || player.state === CharacterState.LANDING) {
    return 0;
  }

  const speed = Math.min(1, Math.abs(player.velocity.y) / Math.abs(GAME_CONFIG.JUMP_FORCE_FULL));
  // The falling hurtbox ends at the knees, so the legs stay bent on the way down
  const stretched = player.state === CharacterState.JUMP_FALL ? 2 : 1;
  return stretched + Math.round((1 - speed) * (tucked - stretched));
}

function getSequentialPhaseSpriteIndex(
  phaseFrame: number,
  phaseLength: number,
  spriteCount: number,
  reverse: boolean,
): number {
  if (phaseLength <= 0) {
    return reverse ? 0 : spriteCount - 1;
  }

  if (phaseLength >= spriteCount) {
    if (phaseFrame < spriteCount) {
      return reverse ? spriteCount - 1 - phaseFrame : phaseFrame;
    }
    return reverse ? 0 : spriteCount - 1;
  }

  const clamped = Math.min(Math.max(phaseFrame, 0), phaseLength - 1);
  const index = Math.floor((clamped * spriteCount) / phaseLength);
  const safeIndex = Math.min(spriteCount - 1, Math.max(0, index));
  return reverse ? spriteCount - 1 - safeIndex : safeIndex;
}

/** Spread sprites evenly across the full phase (e.g. 20f recovery ÷ 5 sprites = 4f each) */
function getUniformPhaseSpriteIndex(
  phaseFrame: number,
  phaseLength: number,
  spriteCount: number,
): number {
  if (phaseLength <= 0 || spriteCount <= 0) {
    return 0;
  }
  const clamped = Math.min(Math.max(phaseFrame, 0), phaseLength - 1);
  const index = Math.floor((clamped * spriteCount) / phaseLength);
  return Math.min(spriteCount - 1, Math.max(0, index));
}

const KNOCKDOWN_STATE_FRAMES = 30;
const GET_UP_STATE_FRAMES = 20;

function getKnockdownSequenceFrameIndex(
  player: PlayerState,
  spriteCount: number,
): number {
  let sequenceFrame: number;

  if (player.state === CharacterState.KNOCKDOWN) {
    sequenceFrame = player.stateFrame;
  } else if (player.state === CharacterState.GET_UP) {
    sequenceFrame = KNOCKDOWN_STATE_FRAMES + player.stateFrame;
  } else {
    return 0;
  }

  const totalDuration = KNOCKDOWN_STATE_FRAMES + GET_UP_STATE_FRAMES;
  const index = Math.floor((sequenceFrame * spriteCount) / totalDuration);
  return Math.min(spriteCount - 1, Math.max(0, index));
}

function resolvePhaseStartupFrame(
  animation: Animation,
  stateFrame: number,
  startup: number,
): SpriteFrame | null {
  if (animation.startupFrames && animation.startupFrames.length > 0) {
    const idx = getUniformPhaseSpriteIndex(stateFrame, startup, animation.startupFrames.length);
    return animation.startupFrames[idx];
  }
  if (animation.startupFrame) {
    return animation.startupFrame;
  }
  return null;
}

export function getAnimationFrame(
  spriteData: SpriteData,
  state: CharacterState,
  frameCount: number,
  player?: PlayerState,
): SpriteFrame | null {
  const animation = spriteData.animations[state] 
    || spriteData.animations[spriteData.defaultAnimation];
  
  if (!animation || animation.frames.length === 0) {
    return null;
  }

  const totalFrames = animation.frames.length;

  if (animation.blockedFrames && player?.attackBlocked) {
    return animation.blockedFrames[Math.min(frameCount, animation.blockedFrames.length - 1)];
  }

  if (animation.jumpArc && player) {
    const frameIndex = Math.min(getJumpArcFrameIndex(player), totalFrames - 1);
    return animation.frames[frameIndex];
  }

  if (animation.knockdownSequence && player) {
    const frameIndex = getKnockdownSequenceFrameIndex(player, totalFrames);
    return animation.frames[frameIndex];
  }

  if (animation.phaseAttack) {
    const { startup, active, recovery = 0 } = animation.phaseAttack;
    const stateFrame = frameCount;
    const spriteCount = animation.frames.length;

    if (spriteCount === 2) {
      if (stateFrame < startup) {
        const startupSprite = resolvePhaseStartupFrame(animation, stateFrame, startup);
        if (startupSprite) return startupSprite;
        return animation.frames[0];
      }
      if (stateFrame < startup + active) {
        return animation.frames[1];
      }
      if (recovery > 0 && animation.recoveryFrame) {
        return animation.recoveryFrame;
      }
      return animation.frames[1];
    }

    if (spriteCount === 5 && recovery > 0) {
      if (stateFrame < startup) {
        const startupSprite = resolvePhaseStartupFrame(animation, stateFrame, startup);
        if (startupSprite) return startupSprite;
        const mid = Math.ceil(startup / 2);
        return animation.frames[stateFrame < mid ? 0 : 1];
      }
      if (stateFrame < startup + active) {
        return animation.frames[2];
      }
      const recoveryFrame = stateFrame - startup - active;
      const mid = Math.ceil(recovery / 2);
      return animation.frames[recoveryFrame < mid ? 3 : 4];
    }

    if (spriteCount >= 3) {
      if (stateFrame < startup) {
        const startupSprite = resolvePhaseStartupFrame(animation, stateFrame, startup);
        if (startupSprite) return startupSprite;
        const idx = getSequentialPhaseSpriteIndex(stateFrame, startup, spriteCount, false);
        return animation.frames[idx];
      }

      if (stateFrame < startup + active) {
        if (animation.activeFrame) {
          return animation.activeFrame;
        }
        return animation.frames[spriteCount - 1];
      }

      if (recovery > 0) {
        if (animation.recoveryFrames && animation.recoveryFrames.length > 0) {
          const recoveryFrame = stateFrame - startup - active;
          const idx = getUniformPhaseSpriteIndex(
            recoveryFrame,
            recovery,
            animation.recoveryFrames.length,
          );
          return animation.recoveryFrames[idx];
        }
        if (animation.recoveryFrame) {
          return animation.recoveryFrame;
        }
        const recoveryFrame = stateFrame - startup - active;
        const idx = getSequentialPhaseSpriteIndex(recoveryFrame, recovery, spriteCount, true);
        return animation.frames[idx];
      }

      return animation.frames[0];
    }

    if (stateFrame < startup) {
      const startupSprite = resolvePhaseStartupFrame(animation, stateFrame, startup);
      if (startupSprite) return startupSprite;
      return animation.frames[0];
    }
    const frameIndex = Math.min(1, spriteCount - 1);
    return animation.frames[frameIndex];
  }

  if (state === CharacterState.IDLE && player) {
    if (!player.idleFidgetActive) {
      return animation.frames[0];
    }
    return animation.frames[Math.min(player.idleFidgetIndex, totalFrames - 1)];
  }

  const animFrame = Math.floor(frameCount / animation.frameDuration);
  
  const frameIndex = animation.loop 
    ? animFrame % totalFrames
    : Math.min(animFrame, totalFrames - 1);

  return animation.frames[frameIndex];
}

export const globalSpriteLoader = new SpriteLoader();
