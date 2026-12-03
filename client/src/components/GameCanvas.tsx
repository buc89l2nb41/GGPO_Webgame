/**

 * GameCanvas Component - Main game rendering component (player build)

 */



import { useCallback, useState, type RefObject } from 'react';

import { GameLoopStats } from '../game/engine/GameLoop';

import { useGameCanvas } from '../hooks/useGameCanvas';

import { useOnlineGameCanvas } from '../hooks/useOnlineGameCanvas';

import { PeerConnection } from '../network/webrtc/PeerConnection';

import { GGPOStats } from '../network/ggpo/GGPOSession';

import { StoredKeyBindings } from '../settings/keyBindings';

import { GAME_WIDTH, GAME_HEIGHT } from './AspectRatioViewport';

import { GameState } from '../game/engine/GameState';
import { SyncHealthStatus } from '../network/sync/SyncHealthMonitor';
import { SyncStatusOverlay } from './SyncStatusOverlay';

import { MoveList } from './MoveList';

import { TouchControls } from './TouchControls';

import { useTouchMode } from '../hooks/useTouchMode';

import { BASE_CHARACTER } from '../game/data/characters/BaseCharacter';



interface GameCanvasProps {

  showDebug?: boolean;
  /** Local match against the computer */
  vsCpu?: boolean;
  onGameStateChange?: (state: GameState) => void;
  keyBindings: StoredKeyBindings;
  peerConnection?: PeerConnection | null;

  localPlayerIndex?: number;

  onSyncStatusChange?: (status: SyncHealthStatus, message: string) => void;

  onSyncFailed?: (reason: string) => void;

  onReturnToMenu?: () => void;

}



export function GameCanvas({
  showDebug = false,
  vsCpu = false,

  onGameStateChange,

  keyBindings,

  peerConnection = null,

  localPlayerIndex = 0,

  onSyncStatusChange,

  onSyncFailed,

  onReturnToMenu,

}: GameCanvasProps) {

  if (peerConnection) {

    return (

      <OnlineGameCanvas

        showDebug={showDebug}

        keyBindings={keyBindings}

        onGameStateChange={onGameStateChange}

        peerConnection={peerConnection}

        localPlayerIndex={localPlayerIndex}

        onSyncStatusChange={onSyncStatusChange}

        onSyncFailed={onSyncFailed}

        onReturnToMenu={onReturnToMenu}

      />

    );

  }



  return (

    <LocalGameCanvas
      vsCpu={vsCpu}
      showDebug={showDebug}

      keyBindings={keyBindings}

      onGameStateChange={onGameStateChange}

      onReturnToMenu={onReturnToMenu}

    />

  );

}



interface LocalGameCanvasProps {
  vsCpu: boolean;
  showDebug?: boolean;

  onGameStateChange?: (state: GameState) => void;

  keyBindings: StoredKeyBindings;

  onReturnToMenu?: () => void;

}



function LocalGameCanvas({
  vsCpu,
  showDebug = false,

  onGameStateChange,

  keyBindings,

  onReturnToMenu,

}: LocalGameCanvasProps) {

  const game = useGameCanvas({

    showDebug,

    showHitboxes: showDebug,

    keyBindings,

    onGameStateChange,

    pauseOnStart: false,
    vsCpu,
  });



  return (

    <GameCanvasShell

      showDebug={showDebug}

      canvasRef={game.canvasRef}

      stats={game.stats}

      ggpoStats={null}
      vsCpu={vsCpu}
      isMatchOver={game.gameState?.isMatchOver}
      isLoading={game.isLoading}

      loadingMessage={game.loadingMessage}

      isPaused={game.isPaused}

      onPauseToggle={game.handlePauseToggle}

      onRestart={game.handleRestart}

      keyBindings={keyBindings}

      onReturnToMenu={onReturnToMenu}

    />

  );

}



interface OnlineGameCanvasProps {

  showDebug?: boolean;

  onGameStateChange?: (state: GameState) => void;

  keyBindings: StoredKeyBindings;

  peerConnection: PeerConnection;

  localPlayerIndex: number;

  onSyncStatusChange?: (status: SyncHealthStatus, message: string) => void;

  onSyncFailed?: (reason: string) => void;

  onReturnToMenu?: () => void;

}



function OnlineGameCanvas({

  showDebug = false,

  onGameStateChange,

  keyBindings,

  peerConnection,

  localPlayerIndex,

  onSyncStatusChange,

  onSyncFailed,

  onReturnToMenu,

}: OnlineGameCanvasProps) {

  const game = useOnlineGameCanvas({

    peerConnection,

    localPlayerIndex,

    showDebug,

    showHitboxes: showDebug,

    keyBindings,

    onGameStateChange,

    onSyncStatusChange,

    onSyncFailed,

  });



  return (

    <GameCanvasShell

      showDebug={showDebug}

      canvasRef={game.canvasRef}

      stats={game.stats}

      ggpoStats={game.ggpoStats}

      isLoading={game.isLoading}

      loadingMessage={game.loadingMessage}

      isPaused={game.isPaused}

      onPauseToggle={game.handlePauseToggle}

      onRestart={game.handleRestart}

      keyBindings={keyBindings}

      isOnline

      syncStatus={game.syncStatus}

      syncMessage={game.syncMessage}

      onReturnToMenu={onReturnToMenu}

    />

  );

}



interface GameCanvasShellProps {

  showDebug: boolean;

  canvasRef: RefObject<HTMLCanvasElement | null>;

  stats: GameLoopStats | null;

  ggpoStats: GGPOStats | null;

  isLoading: boolean;

  loadingMessage?: string;

  isPaused: boolean;

  onPauseToggle: () => void;

  onRestart: () => void;

  keyBindings: StoredKeyBindings;

  isOnline?: boolean;
  vsCpu?: boolean;
  isMatchOver?: boolean;
  syncStatus?: SyncHealthStatus;

  syncMessage?: string;

  onReturnToMenu?: () => void;

}



function GameCanvasShell({

  showDebug,

  canvasRef,

  stats,

  ggpoStats,

  isLoading,

  loadingMessage = 'Loading sprites...',

  isPaused,

  onPauseToggle,

  onRestart,

  keyBindings,

  isOnline = false,
  vsCpu = false,
  isMatchOver = false,
  syncStatus,

  syncMessage,

  onReturnToMenu,

}: GameCanvasShellProps) {

  const isTouch = useTouchMode();

  const [moveList, setMoveList] = useState<{ resumeOnClose: boolean } | null>(null);

  const openMoveList = () => {

    const pauseGame = !isOnline && !isPaused;

    if (pauseGame) onPauseToggle();

    setMoveList({ resumeOnClose: pauseGame });

  };

  const closeMoveList = useCallback(() => {

    if (moveList?.resumeOnClose) onPauseToggle();

    setMoveList(null);

  }, [moveList, onPauseToggle]);

  return (

    <div className="game-container">

      <div className="game-stage">

        <canvas ref={canvasRef} width={GAME_WIDTH} height={GAME_HEIGHT} />



        {isLoading && (

          <div className="loading-overlay">

            <div className="loading-text">{loadingMessage}</div>

          </div>

        )}



        {isPaused && !moveList && (

          <div className="pause-overlay">

            <div className="pause-menu">

              <h2>PAUSED</h2>

              <button onClick={onPauseToggle}>Resume</button>

              <button onClick={onRestart}>Restart</button>

              <button onClick={openMoveList}>기술표</button>

            </div>

          </div>

        )}



        {isTouch && !isLoading && !isPaused && !moveList && <TouchControls />}

        <div
          className={`match-bar ${isTouch ? 'touch' : ''}`}
          // Keep focus off these buttons, or a later Space/Enter would press them again.
          onMouseDown={(event) => event.preventDefault()}
        >

          <button type="button" onClick={onReturnToMenu}>← 메뉴</button>

          {!isLoading && (

            <button type="button" className="move-list-btn" onClick={openMoveList}>기술표</button>

          )}

          {isMatchOver && (

            <button type="button" className="move-list-btn" onClick={onRestart}>다시 하기</button>

          )}

          {!isLoading && !isMatchOver && isTouch && !isOnline && (

            <button type="button" onClick={onPauseToggle}>일시정지</button>

          )}

        </div>

        {moveList && (

          <MoveList

            commands={BASE_CHARACTER.commands}

            players={

              isTouch

                ? []

                : isOnline

                  ? [{ label: '내 키', bindings: keyBindings.player1 }]

                  : [

                      { label: '1P', bindings: keyBindings.player1 },

                      ...(vsCpu ? [] : [{ label: '2P', bindings: keyBindings.player2 }]),

                    ]

            }

            isOnline={isOnline}

            onClose={closeMoveList}

          />

        )}

        {showDebug && stats && <DebugStats stats={stats} ggpoStats={ggpoStats} />}

        {syncStatus && syncMessage && (
          <SyncStatusOverlay
            status={syncStatus}
            message={syncMessage}
            onReturnToMenu={onReturnToMenu}
          />
        )}

      </div>

    </div>

  );

}



function DebugStats({ stats, ggpoStats }: { stats: GameLoopStats; ggpoStats: GGPOStats | null }) {

  return (

    <div className="debug-stats">

      <div>FPS: {stats.fps}</div>

      <div>Frame Time: {stats.frameTime.toFixed(2)}ms</div>

      <div>Sim Time: {stats.simulationTime.toFixed(2)}ms</div>

      <div>Render Time: {stats.renderTime.toFixed(2)}ms</div>

      {stats.framesSkipped > 0 && (

        <div style={{ color: 'orange' }}>Frames Skipped: {stats.framesSkipped}</div>

      )}

      {ggpoStats && (

        <>

          <div style={{ marginTop: 8, color: '#8cf' }}>GGPO Frame: {ggpoStats.currentFrame}</div>

          <div>Confirmed: {ggpoStats.lastConfirmedFrame}</div>

          <div>Rollbacks: {ggpoStats.rollbackCount}</div>

          <div>Ping: {ggpoStats.ping}ms</div>

          <div>Input Delay: {ggpoStats.inputDelay}</div>

        </>

      )}

    </div>

  );

}


