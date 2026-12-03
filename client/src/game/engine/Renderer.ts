/**
 * Canvas Renderer for the fighting game
 * Renders game state to HTML5 Canvas
 */

import { GameState, PlayerState, GAME_CONFIG, CharacterState, getRoundIntroPhase, getMatchResult, isRoundIntroActive } from './GameState';
import { SpriteData, SPRITE_STANDING_PX, getAnimationFrame } from './SpriteSystem';
import { BASE_CHARACTER, getHitbox, getHurtbox, getPushbox } from '../data/characters/BaseCharacter';
import { getCameraX } from '../systems/PhysicsSystem';
import {
  applyEditorPreview,
  HitboxEditorPreview,
} from '../editor/hitboxEditorPreview';

export interface RendererConfig {
  canvasWidth: number;
  canvasHeight: number;
  showHitboxes: boolean;
  showDebugInfo: boolean;
  playerNames: [string, string];
  /** Keyboard hints such as "F5 TO RESTART" */
  showKeyHints: boolean;
}

const DEFAULT_RENDERER_CONFIG: RendererConfig = {
  canvasWidth: 1280,
  canvasHeight: 720,
  showHitboxes: false,
  showDebugInfo: false,
  playerNames: ['1P', '2P'],
  showKeyHints: true,
};

/** Jump states that share the same animation sequence */
const JUMP_STATES = new Set([
  CharacterState.JUMP_START,
  CharacterState.JUMP_UP,
  CharacterState.JUMP_FORWARD,
  CharacterState.JUMP_BACKWARD,
  CharacterState.JUMP_FALL,
  CharacterState.JUMP_LIGHT_PUNCH,
  CharacterState.JUMP_HEAVY_PUNCH,
  CharacterState.JUMP_LIGHT_KICK,
  CharacterState.JUMP_HEAVY_KICK,
  CharacterState.LANDING,
  CharacterState.DASH_BACKWARD,
]);

/** Walk / dash states that share looped ground-move animation timing */
const GROUND_MOVE_STATES = new Set([
  CharacterState.WALK_FORWARD,
  CharacterState.WALK_BACKWARD,
  CharacterState.DASH_FORWARD,
]);

/** Crouch states that share the crouch animation */
const CROUCH_STATES = new Set([
  CharacterState.CROUCH,
  CharacterState.CROUCH_GUARD,
  CharacterState.CROUCH_LIGHT_PUNCH,
  CharacterState.CROUCH_HEAVY_PUNCH,
  CharacterState.CROUCH_LIGHT_KICK,
  CharacterState.CROUCH_HEAVY_KICK,
]);

/**
 * Alley stage drawn by scripts/make_stage.py, in low-res pixels (320x180 per screen).
 * Layers are centred on the stage; `factor` is how fast each one scrolls.
 */
const STAGE_ART = { screenWidth: 320, height: 180, wallBase: 128, eye: 70, feet: 162 };
/** Scroll speed of the ground at a row: 1 where the fighters stand, slower further away */
const groundFactor = (row: number): number =>
  (row - STAGE_ART.eye) / (STAGE_ART.feet - STAGE_ART.eye);
const STAGE_LAYERS = [
  { name: 'sky', factor: 0 },
  { name: 'far', factor: 0.25 },
  { name: 'floor', factor: null },
  { name: 'street', factor: groundFactor(STAGE_ART.wallBase) },
] as const;

/** Pixel font loaded in index.html; falls back to monospace until it arrives */
const HUD_FONT = '"Press Start 2P", monospace';
const HUD_BAR = { width: 500, height: 28, y: 36, padding: 44 };
const HUD_COLORS = {
  frame: '#1c2230',
  empty: '#33405a',
  damage: '#e0393e',
  p1: '#6fe3d6',
  p2: '#ff8a7a',
};

/** Pixel art made by scripts/pixel_effects.py: 8 square cells in a row. Frames are sixtieths of a second. */
const EFFECTS = {
  light: { image: 'hit_light', frames: 16 },
  heavy: { image: 'hit_heavy', frames: 20 },
  guard: { image: 'guard', frames: 16 },
};
const EFFECT_CELLS = 8;
/** Same size as the dots of the stage */
const EFFECT_DOT = 4;

const effectImages = new Map<string, HTMLImageElement>();
function loadEffectImages(): void {
  if (effectImages.size > 0 || typeof Image === 'undefined') return;
  for (const { image: name } of Object.values(EFFECTS)) {
    const image = new Image();
    image.src = `/effects/${name}.png`;
    effectImages.set(name, image);
  }
}

const stageImages = new Map<string, HTMLImageElement>();
function loadStageImages(): void {
  if (stageImages.size > 0 || typeof Image === 'undefined') return;
  for (const layer of STAGE_LAYERS) {
    const image = new Image();
    image.src = `/stage/${layer.name}.png`;
    stageImages.set(layer.name, image);
  }
}

export class Renderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private config: RendererConfig;
  private scaleX: number;
  private scaleY: number;
  private spriteData: SpriteData | null = null;
  private animationCounters: [number, number] = [0, 0];
  /** Separate jump animation counters to track entire jump sequence */
  private jumpAnimCounters: [number, number] = [0, 0];
  /** Track if player was jumping last frame */
  private wasJumping: [boolean, boolean] = [false, false];
  /** Separate crouch animation counters */
  private crouchAnimCounters: [number, number] = [0, 0];
  private wasCrouching: [boolean, boolean] = [false, false];
  /** Separate walk animation counters */
  private walkAnimCounters: [number, number] = [0, 0];
  private wasWalking: [boolean, boolean] = [false, false];
  /** Camera X position (left edge of viewport in game units) */
  private cameraX: number = 0;
  private editorPreview: HitboxEditorPreview | null = null;
  /** Health shown by the draining red bar, per player (renderer-only, not game state) */
  private damageTrail: [number, number] = [1, 1];

  constructor(canvas: HTMLCanvasElement, config: Partial<RendererConfig> = {}) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to get 2D context');
    }
    this.ctx = ctx;
    this.config = { ...DEFAULT_RENDERER_CONFIG, ...config };
    
    this.canvas.width = this.config.canvasWidth;
    this.canvas.height = this.config.canvasHeight;
    
    // Scale based on viewport (visible area), not full stage
    this.scaleX = this.config.canvasWidth / GAME_CONFIG.VIEWPORT_WIDTH;
    this.scaleY = this.config.canvasHeight / GAME_CONFIG.VIEWPORT_HEIGHT;
    
    this.ctx.imageSmoothingEnabled = false;
    loadStageImages();
    loadEffectImages();
  }

  setConfig(config: Partial<RendererConfig>): void {
    this.config = { ...this.config, ...config };
  }

  setSpriteData(data: SpriteData): void {
    this.spriteData = data;
  }

  /** Convert game X coordinate to screen X (accounting for camera) */
  private toScreenX(gameX: number): number {
    return (gameX - this.cameraX) * this.scaleX;
  }

  private toScreenY(gameY: number): number {
    return gameY * this.scaleY;
  }

  /** Convert game width to screen width (no camera offset) */
  private toScreenWidth(gameWidth: number): number {
    return gameWidth * this.scaleX;
  }

  /** Convert game height to screen height (no camera offset) */
  private toScreenHeight(gameHeight: number): number {
    return gameHeight * this.scaleY;
  }

  getCameraX(): number {
    return this.cameraX;
  }

  getRenderScale(): { scaleX: number; scaleY: number } {
    return { scaleX: this.scaleX, scaleY: this.scaleY };
  }

  setEditorPreview(preview: HitboxEditorPreview | null): void {
    this.editorPreview = preview;
  }

  /** Update camera to follow players */
  private updateCamera(state: GameState): void {
    const p1 = state.players[0];
    const p2 = state.players[1];
    this.cameraX = getCameraX(p1.position.x, p2.position.x);
  }

  render(state: GameState): void {
    const renderState = this.editorPreview
      ? applyEditorPreview(state, this.editorPreview)
      : state;

    this.updateCamera(renderState);
    this.clear();
    this.renderBackground();
    this.renderStage();
    this.renderPlayers(renderState);
    this.renderProjectiles(renderState);
    this.renderHitEffects(renderState);

    if (this.config.showHitboxes) {
      this.renderAllHitboxes(renderState);
    }

    this.renderHUD(renderState);

    if (this.config.showDebugInfo) {
      this.renderDebugInfo(renderState);
    }
  }

  private clear(): void {
    this.ctx.fillStyle = '#1a1a2e';
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
  }

  private renderBackground(): void {
    const gradient = this.ctx.createLinearGradient(0, 0, 0, this.canvas.height);
    gradient.addColorStop(0, '#7f9fb6');
    gradient.addColorStop(0.6, '#c6d0cf');
    gradient.addColorStop(1, '#5f7c8b');
    this.ctx.fillStyle = gradient;
    this.ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

    // The gradient above shows only until the layers finish loading.
    const { screenWidth, height, wallBase } = STAGE_ART;
    const pixel = this.canvas.width / screenWidth;
    const rowHeight = this.canvas.height / height;
    const cameraCentre = (GAME_CONFIG.STAGE_WIDTH - GAME_CONFIG.VIEWPORT_WIDTH) / 2;
    const cameraOffset = this.toScreenWidth(this.cameraX - cameraCentre) / pixel;

    for (const layer of STAGE_LAYERS) {
      const image = stageImages.get(layer.name);
      if (!image || !image.complete || image.naturalWidth === 0) continue;
      const left = (factor: number) =>
        Math.round(((image.naturalWidth - screenWidth) / 2 + cameraOffset * factor) * pixel) / pixel;

      if (layer.factor !== null) {
        this.ctx.drawImage(
          image, left(layer.factor), 0, screenWidth, height,
          0, 0, this.canvas.width, this.canvas.height,
        );
        continue;
      }
      // Ground: each row scrolls at its own speed, so it reads as a flat plane
      for (let row = wallBase; row < height; row++) {
        this.ctx.drawImage(
          image, left(groundFactor(row)), row, screenWidth, 1,
          0, row * rowHeight, this.canvas.width, rowHeight,
        );
      }
    }
  }

  private renderStage(): void {
    // Position markers and walls are debugging aids only
    if (!this.config.showDebugInfo) {
      return;
    }

    const groundY = this.toScreenY(GAME_CONFIG.GROUND_Y);

    // Position markers on ground (every 1/10 of viewport width)
    const markerInterval = GAME_CONFIG.VIEWPORT_WIDTH / 10;
    const startMarker = Math.floor(this.cameraX / markerInterval) * markerInterval;
    const endMarker = this.cameraX + GAME_CONFIG.VIEWPORT_WIDTH + markerInterval;
    
    this.ctx.font = '12px monospace';
    this.ctx.textAlign = 'center';
    
    for (let gameX = startMarker; gameX <= endMarker; gameX += markerInterval) {
      const screenX = this.toScreenX(gameX);
      if (screenX < -50 || screenX > this.canvas.width + 50) continue;
      
      // Marker line
      const isMajor = gameX % (markerInterval * 5) === 0; // Every half viewport
      this.ctx.strokeStyle = isMajor ? '#6a6a8a' : '#4a4a6a';
      this.ctx.lineWidth = isMajor ? 3 : 1;
      this.ctx.beginPath();
      this.ctx.moveTo(screenX, groundY);
      this.ctx.lineTo(screenX, groundY + (isMajor ? 20 : 10));
      this.ctx.stroke();
      
      // Position label (for major markers)
      if (isMajor) {
        const percent = Math.round((gameX / GAME_CONFIG.STAGE_WIDTH) * 100);
        this.ctx.fillStyle = '#8a8aaa';
        this.ctx.fillText(`${percent}%`, screenX, groundY + 35);
      }
    }
    
    // Stage center marker
    const centerX = this.toScreenX(GAME_CONFIG.STAGE_WIDTH / 2);
    if (centerX > 0 && centerX < this.canvas.width) {
      this.ctx.strokeStyle = '#ffaa44';
      this.ctx.lineWidth = 2;
      this.ctx.beginPath();
      this.ctx.moveTo(centerX, groundY);
      this.ctx.lineTo(centerX, groundY + 25);
      this.ctx.stroke();
      this.ctx.fillStyle = '#ffaa44';
      this.ctx.fillText('CENTER', centerX, groundY + 40);
    }
    
    // Stage boundaries (walls) - visible when camera is near edges
    const leftWallX = this.toScreenX(0);
    const rightWallX = this.toScreenX(GAME_CONFIG.STAGE_WIDTH);
    
    this.ctx.lineWidth = 4;
    
    // Left wall (visible when camera is at left edge)
    if (leftWallX > -10) {
      this.ctx.strokeStyle = '#ff6666';
      this.ctx.beginPath();
      this.ctx.moveTo(leftWallX, 0);
      this.ctx.lineTo(leftWallX, this.canvas.height);
      this.ctx.stroke();
      this.ctx.fillStyle = '#ff6666';
      this.ctx.textAlign = 'left';
      this.ctx.fillText('LEFT WALL', leftWallX + 5, 20);
    }
    
    // Right wall (visible when camera is at right edge)
    if (rightWallX < this.canvas.width + 10) {
      this.ctx.strokeStyle = '#ff6666';
      this.ctx.beginPath();
      this.ctx.moveTo(rightWallX, 0);
      this.ctx.lineTo(rightWallX, this.canvas.height);
      this.ctx.stroke();
      this.ctx.fillStyle = '#ff6666';
      this.ctx.textAlign = 'right';
      this.ctx.fillText('RIGHT WALL', rightWallX - 5, 20);
    }
  }

  private renderPlayers(state: GameState): void {
    const groundY = this.toScreenY(GAME_CONFIG.GROUND_Y);
    for (const player of state.players) {
      // Shadow shrinks as the character rises off the floor
      const lift = Math.max(0, GAME_CONFIG.GROUND_Y - player.position.y) / GAME_CONFIG.SPRITE_TARGET_HEIGHT;
      const radius = this.toScreenWidth(GAME_CONFIG.HURTBOX_WIDTH) * 0.48 * Math.max(0.4, 1 - lift * 0.6);
      this.ctx.fillStyle = `rgba(20, 26, 38, ${0.45 * Math.max(0.3, 1 - lift)})`;
      this.ctx.beginPath();
      this.ctx.ellipse(this.toScreenX(player.position.x), groundY - 4, radius, radius * 0.17, 0, 0, Math.PI * 2);
      this.ctx.fill();
    }

    state.players.forEach((player, index) => {
      this.renderPlayer(player, index, state);
    });
  }

  private renderPlayer(player: PlayerState, index: number, _state: GameState): void {
    const x = this.toScreenX(player.position.x);
    const y = this.toScreenY(player.position.y);
    
    this.animationCounters[index]++;
    
    // Track jump animation separately for continuous playback
    const isJumping = JUMP_STATES.has(player.state);
    if (isJumping) {
      if (!this.wasJumping[index]) {
        // Just started jumping - reset jump counter
        this.jumpAnimCounters[index] = 0;
      }
      this.jumpAnimCounters[index]++;
    }
    this.wasJumping[index] = isJumping;

    const isCrouching = CROUCH_STATES.has(player.state);
    if (isCrouching) {
      if (!this.wasCrouching[index]) {
        this.crouchAnimCounters[index] = 0;
      }
      this.crouchAnimCounters[index]++;
    }
    this.wasCrouching[index] = isCrouching;

    const isWalking = GROUND_MOVE_STATES.has(player.state);
    if (isWalking) {
      if (!this.wasWalking[index]) {
        this.walkAnimCounters[index] = 0;
      }
      this.walkAnimCounters[index]++;
    }
    this.wasWalking[index] = isWalking;
    
    if (this.spriteData) {
      const editorDriven = this.editorPreview?.playerIndex === index;
      const useStateFrame = editorDriven
        || this.isAttackingState(player.state)
        || player.state === CharacterState.HIT_STUN_LIGHT
        || player.state === CharacterState.HIT_STUN_HEAVY
        || player.state === CharacterState.KNOCKDOWN
        || player.state === CharacterState.GET_UP
        || player.state === CharacterState.LANDING
        || player.state === CharacterState.VICTORY
        || player.state === CharacterState.DEFEAT;
      const animCounter = useStateFrame
        ? player.stateFrame
        : isJumping
          ? this.jumpAnimCounters[index]
          : isCrouching
            ? this.crouchAnimCounters[index]
            : isWalking
              ? this.walkAnimCounters[index]
              : this.animationCounters[index];
      const frame = getAnimationFrame(this.spriteData, player.state, animCounter, player);
      if (frame) {
        this.ctx.save();
        this.ctx.translate(x, y);
        
        if (!player.facingRight) {
          this.ctx.scale(-1, 1);
        }
        
        const targetHeight = this.toScreenHeight(GAME_CONFIG.SPRITE_TARGET_HEIGHT);
        const scale = targetHeight / SPRITE_STANDING_PX;
        const drawWidth = frame.width * scale;
        const drawHeight = frame.height * scale;
        
        this.ctx.drawImage(
          frame.image,
          -drawWidth / 2,
          -drawHeight,
          drawWidth,
          drawHeight
        );
        
        this.ctx.restore();
        return;
      }
    }
    
    const baseColor = index === 0 ? '#4ecdc4' : '#ff6b6b';
    const darkColor = index === 0 ? '#26a69a' : '#c94c4c';
    
    const width = this.toScreenWidth(GAME_CONFIG.PUSH_BOX_WIDTH);
    const height = this.toScreenHeight(GAME_CONFIG.PUSH_BOX_HEIGHT);
    
    this.ctx.save();
    this.ctx.translate(x, y);
    
    if (!player.facingRight) {
      this.ctx.scale(-1, 1);
    }
    
    let characterHeight = height;
    let yOffset = 0;
    
    if (this.isCrouchingState(player.state)) {
      characterHeight = height * 0.6;
      yOffset = height * 0.4;
    }
    
    this.ctx.fillStyle = baseColor;
    this.ctx.fillRect(-width / 2, -characterHeight + yOffset, width, characterHeight);
    
    const headSize = width * 0.6;
    const headY = -characterHeight - headSize * 0.8 + yOffset;
    this.ctx.beginPath();
    this.ctx.arc(0, headY, headSize / 2, 0, Math.PI * 2);
    this.ctx.fill();
    
    this.ctx.fillStyle = darkColor;
    const bodyWidth = width * 0.7;
    const bodyHeight = characterHeight * 0.5;
    this.ctx.fillRect(-bodyWidth / 2, -characterHeight + yOffset + characterHeight * 0.3, bodyWidth, bodyHeight);
    
    this.renderLimbs(player, width, characterHeight, yOffset);
    
    this.ctx.restore();
  }

  private isCrouchingState(state: CharacterState): boolean {
    return [
      CharacterState.CROUCH,
      CharacterState.CROUCH_GUARD,
      CharacterState.CROUCH_LIGHT_PUNCH,
      CharacterState.CROUCH_HEAVY_PUNCH,
      CharacterState.CROUCH_LIGHT_KICK,
      CharacterState.CROUCH_HEAVY_KICK,
    ].includes(state);
  }

  private renderLimbs(player: PlayerState, width: number, height: number, yOffset: number): void {
    const limbColor = '#2d2d44';
    const limbWidth = width * 0.2;
    
    this.ctx.fillStyle = limbColor;
    
    if (this.isAttackingState(player.state)) {
      const attackProgress = Math.min(player.stateFrame / 10, 1);
      const armExtension = width * 1.5 * attackProgress;
      
      if (this.isPunchState(player.state)) {
        this.ctx.fillRect(width * 0.3, -height * 0.6 + yOffset, armExtension, limbWidth);
      } else if (this.isKickState(player.state)) {
        const kickY = this.isCrouchingState(player.state) ? -height * 0.2 + yOffset : -height * 0.3 + yOffset;
        this.ctx.fillRect(width * 0.3, kickY, armExtension, limbWidth);
      }
    }
    
    this.ctx.fillRect(-width * 0.15, yOffset - height * 0.15, limbWidth, height * 0.15);
    this.ctx.fillRect(width * 0.05, yOffset - height * 0.15, limbWidth, height * 0.15);
  }

  private isAttackingState(state: CharacterState): boolean {
    return [
      CharacterState.STAND_LIGHT_PUNCH,
      CharacterState.STAND_HEAVY_PUNCH,
      CharacterState.STAND_LIGHT_KICK,
      CharacterState.STAND_HEAVY_KICK,
      CharacterState.CROUCH_LIGHT_PUNCH,
      CharacterState.CROUCH_HEAVY_PUNCH,
      CharacterState.CROUCH_LIGHT_KICK,
      CharacterState.CROUCH_HEAVY_KICK,
      CharacterState.JUMP_LIGHT_PUNCH,
      CharacterState.JUMP_HEAVY_PUNCH,
      CharacterState.JUMP_LIGHT_KICK,
      CharacterState.JUMP_HEAVY_KICK,
      CharacterState.SPECIAL_1,
      CharacterState.SPECIAL_2,
      CharacterState.SPECIAL_3,
    ].includes(state);
  }

  private isPunchState(state: CharacterState): boolean {
    return [
      CharacterState.STAND_LIGHT_PUNCH,
      CharacterState.STAND_HEAVY_PUNCH,
      CharacterState.CROUCH_LIGHT_PUNCH,
      CharacterState.CROUCH_HEAVY_PUNCH,
    ].includes(state);
  }

  private isKickState(state: CharacterState): boolean {
    return [
      CharacterState.STAND_LIGHT_KICK,
      CharacterState.STAND_HEAVY_KICK,
      CharacterState.CROUCH_LIGHT_KICK,
      CharacterState.CROUCH_HEAVY_KICK,
    ].includes(state);
  }

  private renderAllHitboxes(state: GameState): void {
    state.players.forEach((player) => {
      // Push box (green) - character collision
      const pushBox = getPushbox(BASE_CHARACTER, player.state, player.position);
      this.ctx.fillStyle = 'rgba(0, 255, 0, 0.3)';
      this.ctx.fillRect(
        this.toScreenX(pushBox.x),
        this.toScreenY(pushBox.y),
        this.toScreenWidth(pushBox.width),
        this.toScreenHeight(pushBox.height)
      );
      this.ctx.strokeStyle = 'rgba(0, 255, 0, 0.9)';
      this.ctx.lineWidth = 2;
      this.ctx.strokeRect(
        this.toScreenX(pushBox.x),
        this.toScreenY(pushBox.y),
        this.toScreenWidth(pushBox.width),
        this.toScreenHeight(pushBox.height)
      );

      // Hurtbox (blue) - per-state body box from character data
      const hurtBox = getHurtbox(BASE_CHARACTER, player.state, player.position);
      this.ctx.fillStyle = 'rgba(0, 100, 255, 0.25)';
      this.ctx.fillRect(
        this.toScreenX(hurtBox.x),
        this.toScreenY(hurtBox.y),
        this.toScreenWidth(hurtBox.width),
        this.toScreenHeight(hurtBox.height)
      );
      this.ctx.strokeStyle = 'rgba(0, 150, 255, 0.9)';
      this.ctx.lineWidth = 2;
      this.ctx.strokeRect(
        this.toScreenX(hurtBox.x),
        this.toScreenY(hurtBox.y),
        this.toScreenWidth(hurtBox.width),
        this.toScreenHeight(hurtBox.height)
      );

      // Hitbox (red) - per-move box, only during active frames
      const hitbox = getHitbox(
        BASE_CHARACTER,
        player.state,
        player.stateFrame,
        player.facingRight,
        player.position,
      );
      if (hitbox) {
        this.ctx.fillStyle = 'rgba(255, 0, 0, 0.4)';
        this.ctx.fillRect(
          this.toScreenX(hitbox.x),
          this.toScreenY(hitbox.y),
          this.toScreenWidth(hitbox.width),
          this.toScreenHeight(hitbox.height)
        );
        this.ctx.strokeStyle = 'rgba(255, 0, 0, 0.9)';
        this.ctx.lineWidth = 2;
        this.ctx.strokeRect(
          this.toScreenX(hitbox.x),
          this.toScreenY(hitbox.y),
          this.toScreenWidth(hitbox.width),
          this.toScreenHeight(hitbox.height)
        );

        this.ctx.fillStyle = '#ff6666';
        this.ctx.font = 'bold 11px monospace';
        this.ctx.textAlign = 'left';
        this.ctx.fillText(
          `${player.state} F${player.stateFrame}`,
          this.toScreenX(hitbox.x),
          this.toScreenY(hitbox.y) - 4,
        );
      }
    });
  }

  private renderProjectiles(state: GameState): void {
    state.projectiles.forEach(projectile => {
      if (!projectile.active) return;
      
      const x = this.toScreenX(projectile.position.x);
      const y = this.toScreenY(projectile.position.y);
      const color = projectile.owner === 0 ? '#4ecdc4' : '#ff6b6b';
      
      this.ctx.fillStyle = color;
      this.ctx.beginPath();
      this.ctx.arc(x, y, 15, 0, Math.PI * 2);
      this.ctx.fill();
      
      this.ctx.fillStyle = 'white';
      this.ctx.beginPath();
      this.ctx.arc(x, y, 8, 0, Math.PI * 2);
      this.ctx.fill();
    });
  }

  private renderHitEffects(state: GameState): void {
    for (const hit of state.hitEffects) {
      this.drawEffect(hit.kind, hit.x, hit.y, state.frameNumber - hit.startFrame, hit.toRight);
    }
  }

  private drawEffect(kind: keyof typeof EFFECTS, gameX: number, gameY: number, age: number, toRight: boolean): void {
    const { image: name, frames } = EFFECTS[kind];
    const image = effectImages.get(name);
    if (!image?.complete || image.naturalWidth === 0 || age < 0 || age >= frames) return;

    const cell = Math.floor((age / frames) * EFFECT_CELLS);
    const dots = image.naturalHeight;
    const size = dots * EFFECT_DOT;
    this.ctx.save();
    this.ctx.translate(Math.round(this.toScreenX(gameX)), Math.round(this.toScreenY(gameY)));
    if (!toRight) this.ctx.scale(-1, 1);
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.drawImage(image, cell * dots, 0, dots, dots, -size / 2, -size / 2, size, size);
    this.ctx.restore();
  }

  private renderHUD(state: GameState): void {
    this.renderHealthBars(state);
    this.renderTimer(state);
    this.renderRoundIndicators(state);
    this.renderComboCounter(state);

    const introPhase = getRoundIntroPhase(state);
    if (introPhase !== 'done') {
      this.renderRoundIntro(state, introPhase);
    }
    
    if (state.isRoundOver) {
      this.renderRoundResult(state);
    }
  }

  /** Bar with its inner end cut at an angle, pointing at the timer */
  private slantedBarPath(x: number, y: number, width: number, height: number, slantRight: boolean): void {
    const cut = height * 0.8;
    this.ctx.beginPath();
    if (slantRight) {
      this.ctx.moveTo(x, y);
      this.ctx.lineTo(x + width, y);
      this.ctx.lineTo(x + width - cut, y + height);
      this.ctx.lineTo(x, y + height);
    } else {
      this.ctx.moveTo(x, y);
      this.ctx.lineTo(x + width, y);
      this.ctx.lineTo(x + width, y + height);
      this.ctx.lineTo(x + cut, y + height);
    }
    this.ctx.closePath();
  }

  private renderHealthBars(state: GameState): void {
    const { width: barWidth, height: barHeight, y: barY, padding } = HUD_BAR;

    state.players.forEach((player, index) => {
      const isP1 = index === 0;
      const barX = isP1 ? padding : this.canvas.width - padding - barWidth;
      const healthPercent = Math.max(0, player.health / player.maxHealth);

      // Red "recent damage" bar drains after the real one (visual only)
      if (healthPercent >= this.damageTrail[index]) {
        this.damageTrail[index] = healthPercent;
      } else {
        this.damageTrail[index] = Math.max(healthPercent, this.damageTrail[index] - 0.006);
      }

      this.ctx.save();
      this.slantedBarPath(barX - 4, barY - 4, barWidth + 8, barHeight + 8, isP1);
      this.ctx.fillStyle = HUD_COLORS.frame;
      this.ctx.fill();
      this.slantedBarPath(barX, barY, barWidth, barHeight, isP1);
      this.ctx.fillStyle = HUD_COLORS.empty;
      this.ctx.fill();
      this.ctx.clip();

      const drawFill = (percent: number, style: string | CanvasGradient) => {
        const w = barWidth * percent;
        this.ctx.fillStyle = style;
        this.ctx.fillRect(isP1 ? barX + barWidth - w : barX, barY, w, barHeight);
      };
      drawFill(this.damageTrail[index], HUD_COLORS.damage);

      const gradient = this.ctx.createLinearGradient(0, barY, 0, barY + barHeight);
      const low = healthPercent < 0.3;
      gradient.addColorStop(0, low ? '#ff8a7a' : '#fff2a8');
      gradient.addColorStop(0.45, low ? '#ff4b3e' : '#ffd23f');
      gradient.addColorStop(1, low ? '#b3221a' : '#f08a1c');
      drawFill(healthPercent, gradient);

      this.ctx.fillStyle = 'rgba(255, 255, 255, 0.25)';
      this.ctx.fillRect(barX, barY + 3, barWidth, 3);
      this.ctx.restore();

      // Player tag under the bar, on the outer side
      const tagX = isP1 ? barX : barX + barWidth;
      this.ctx.font = `14px ${HUD_FONT}`;
      this.ctx.textAlign = isP1 ? 'left' : 'right';
      this.ctx.lineWidth = 4;
      this.ctx.strokeStyle = HUD_COLORS.frame;
      this.ctx.strokeText(this.config.playerNames[index], tagX, barY + barHeight + 26);
      this.ctx.fillStyle = isP1 ? HUD_COLORS.p1 : HUD_COLORS.p2;
      this.ctx.fillText(this.config.playerNames[index], tagX, barY + barHeight + 26);
    });
  }

  private renderTimer(state: GameState): void {
    const seconds = Math.ceil(state.roundTimer / 60);
    const boxW = 88;
    const boxH = 66;
    const x = this.canvas.width / 2 - boxW / 2;
    const y = HUD_BAR.y - 14;

    this.ctx.fillStyle = HUD_COLORS.frame;
    this.ctx.fillRect(x - 4, y - 4, boxW + 8, boxH + 8);
    this.ctx.fillStyle = HUD_COLORS.empty;
    this.ctx.fillRect(x, y, boxW, boxH);

    this.ctx.font = `32px ${HUD_FONT}`;
    this.ctx.textAlign = 'center';
    this.ctx.fillStyle = seconds <= 10 ? '#ff6b5e' : '#ffe08a';
    this.ctx.fillText(seconds.toString().padStart(2, '0'), this.canvas.width / 2, y + 50);
  }

  private renderRoundIndicators(state: GameState): void {
    const size = 9;
    const spacing = 24;
    const y = HUD_BAR.y + HUD_BAR.height + 20;

    for (let i = 0; i < GAME_CONFIG.ROUNDS_TO_WIN; i++) {
      for (const index of [0, 1] as const) {
        const offset = 80 + i * spacing;
        const x = index === 0 ? this.canvas.width / 2 - offset : this.canvas.width / 2 + offset;
        const won = i < state.roundWins[index];

        this.ctx.beginPath();
        this.ctx.moveTo(x, y - size);
        this.ctx.lineTo(x + size, y);
        this.ctx.lineTo(x, y + size);
        this.ctx.lineTo(x - size, y);
        this.ctx.closePath();
        this.ctx.fillStyle = won ? '#ffd23f' : HUD_COLORS.empty;
        this.ctx.fill();
        this.ctx.lineWidth = 3;
        this.ctx.strokeStyle = HUD_COLORS.frame;
        this.ctx.stroke();
      }
    }
  }

  private renderComboCounter(state: GameState): void {
    if (state.isRoundOver || isRoundIntroActive(state)) return;

    const { width: barWidth, height: barHeight, y: barY, padding } = HUD_BAR;
    const comboY = barY + barHeight + 74;

    state.comboDisplayCount.forEach((lingerCount, index) => {
      const liveCount = state.comboCounts[index];
      const count = liveCount >= 2 ? liveCount : lingerCount;
      if (count < 2) return;

      const comboActive = liveCount >= 2;
      if (!comboActive && state.frameNumber >= state.comboDisplayUntilFrame[index]) return;

      const barX = index === 0 ? padding : this.canvas.width - padding - barWidth;
      const textX = index === 0 ? barX : barX + barWidth;

      this.ctx.textAlign = index === 0 ? 'left' : 'right';
      this.drawShoutText(`${count} HITS`, textX, comboY, 26, '#fff2a8', '#f08a1c');
    });
  }

  /** Big outlined text with a vertical gradient, used for announcements */
  private drawShoutText(text: string, x: number, y: number, size: number, top: string, bottom: string): void {
    this.ctx.font = `${size}px ${HUD_FONT}`;
    this.ctx.lineJoin = 'round';
    this.ctx.lineWidth = Math.max(4, size / 6);
    this.ctx.strokeStyle = HUD_COLORS.frame;
    this.ctx.fillStyle = 'rgba(20, 26, 38, 0.6)';
    this.ctx.fillText(text, x + size / 10, y + size / 10);
    this.ctx.strokeText(text, x, y);
    const gradient = this.ctx.createLinearGradient(0, y - size, 0, y);
    gradient.addColorStop(0, top);
    gradient.addColorStop(1, bottom);
    this.ctx.fillStyle = gradient;
    this.ctx.fillText(text, x, y);
  }

  /** Horizontal dark band that fades out to the sides */
  private drawBanner(centerY: number, height: number): void {
    const gradient = this.ctx.createLinearGradient(0, 0, this.canvas.width, 0);
    gradient.addColorStop(0, 'rgba(20, 26, 38, 0)');
    gradient.addColorStop(0.25, 'rgba(20, 26, 38, 0.75)');
    gradient.addColorStop(0.75, 'rgba(20, 26, 38, 0.75)');
    gradient.addColorStop(1, 'rgba(20, 26, 38, 0)');
    this.ctx.fillStyle = gradient;
    this.ctx.fillRect(0, centerY - height / 2, this.canvas.width, height);
  }

  private renderRoundIntro(state: GameState, phase: 'announce' | 'fight'): void {
    const centerY = this.canvas.height / 2 - 40;
    this.drawBanner(centerY, 150);
    this.ctx.textAlign = 'center';

    if (phase === 'announce') {
      this.drawShoutText(`ROUND ${state.roundNumber}`, this.canvas.width / 2, centerY + 26, 52, '#ffffff', '#b9c6ff');
    } else {
      this.drawShoutText('FIGHT!', this.canvas.width / 2, centerY + 34, 72, '#fff2a8', '#f05a1c');
    }
  }

  private renderRoundResult(state: GameState): void {
    this.ctx.textAlign = 'center';

    if (state.roundEndTimer < GAME_CONFIG.ROUND_END_CALL_FRAMES) {
      const isKnockout = state.players.some((player) => player.health <= 0);
      this.drawShoutText(isKnockout ? 'K.O.' : 'TIME UP', this.canvas.width / 2, 215, 76, '#fff2a8', '#f05a1c');
      return;
    }

    // Kept high and without a banner so the winner's pose stays visible
    const centerY = 136;

    const winnerText = state.winner !== null ? `${this.config.playerNames[state.winner]} WINS` : 'DRAW';
    this.drawShoutText(winnerText, this.canvas.width / 2, centerY + 14, 40, '#fff2a8', '#f08a1c');

    if (state.isMatchOver) {
      const matchResult = getMatchResult(state);
      const matchText =
        matchResult === 'draw'
          ? 'MATCH DRAW'
          : matchResult === 'p1'
            ? `${this.config.playerNames[0]} TAKES THE MATCH`
            : `${this.config.playerNames[1]} TAKES THE MATCH`;
      // Phones have buttons along the bottom, so the text goes under the winner's name there
      const matchTextY = this.config.showKeyHints ? this.canvas.height - 38 : centerY + 50;
      this.drawShoutText(matchText, this.canvas.width / 2, matchTextY, 18, '#ffffff', '#c9d2ff');
      if (this.config.showKeyHints) {
        this.drawShoutText('F5 TO RESTART', this.canvas.width / 2, this.canvas.height - 14, 12, '#ffffff', '#c9d2ff');
      }
    }
  }

  private renderDebugInfo(state: GameState): void {
    this.ctx.fillStyle = 'rgba(0, 0, 0, 0.7)';
    this.ctx.fillRect(10, this.canvas.height - 170, 300, 160);
    
    this.ctx.fillStyle = '#fff';
    this.ctx.font = '12px monospace';
    this.ctx.textAlign = 'left';
    
    const lines = [
      `Frame: ${state.frameNumber}`,
      `Camera: ${Math.round(this.cameraX / 100)} (Stage: ${Math.round(GAME_CONFIG.STAGE_WIDTH / 100)})`,
      `P1 State: ${state.players[0].state} (${state.players[0].stateFrame})`,
      `P1 Pos: (${Math.round(state.players[0].position.x / 100)}, ${Math.round(state.players[0].position.y / 100)})`,
      `P1 Vel: (${Math.round(state.players[0].velocity.x / 100)}, ${Math.round(state.players[0].velocity.y / 100)})`,
      `P2 State: ${state.players[1].state} (${state.players[1].stateFrame})`,
      `P2 Pos: (${Math.round(state.players[1].position.x / 100)}, ${Math.round(state.players[1].position.y / 100)})`,
      `Projectiles: ${state.projectiles.filter(p => p.active).length}`,
    ];
    
    lines.forEach((line, i) => {
      this.ctx.fillText(line, 20, this.canvas.height - 150 + i * 18);
    });
  }

  resize(width: number, height: number): void {
    this.config.canvasWidth = width;
    this.config.canvasHeight = height;
    this.canvas.width = width;
    this.canvas.height = height;
    this.scaleX = width / GAME_CONFIG.VIEWPORT_WIDTH;
    this.scaleY = height / GAME_CONFIG.VIEWPORT_HEIGHT;
  }
}
