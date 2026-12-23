import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  AssetTrace,
  BreakerBox,
  DeviceState,
  Faceplate,
  PendingCable,
  PendingUsb,
  PlayerInventory,
  StoreOrder,
  TicketState,
  UpsUnit,
  WorkbenchState,
  WorkstationDesk,
} from '../../types/simulation';
import { Cable, X } from 'lucide-react';
import { HudPanel, useEscapeToClose, useGameHotkeys } from '../../hooks/useGameHotkeys';
import { GEAR_CATALOG, GearId } from '../hud/gearCatalog';
import { GameHudOverlay } from '../hud/GameHudOverlay';
import { ElevatorModal } from './ElevatorModal';
import { BreakerBoxModal } from '../infrastructure/BreakerBoxModal';
import { WarehouseModal } from '../infrastructure/WarehouseModal';
import { WorkbenchModal } from '../infrastructure/WorkbenchModal';
import {
  computeCameraTransform,
  FocusMode,
  loadSavedPovTiles,
  savePovTiles,
  SmoothCamState,
} from './camera';
import {
  COLS,
  Direction,
  executeInteraction,
  findBestInteractable,
  FloorId,
  getFloorRows,
  InteractTarget,
  isTileBlocked,
  resolveSpawnPos,
  TILE_SIZE,
  WorldInteractionState,
} from './interactions';
import {
  ActiveOutletAnim,
  OutletAnimType,
  renderWorldCanvas,
  WorldAssets,
} from './renderer';

export type { OutletAnimType };

export interface PendingOutletAnim {
  type: OutletAnimType;
  slotId: string;
  seq: number;
  extraPayload?: Record<string, unknown>;
}

interface GameWorldCanvasProps {
  devices: Record<string, DeviceState>;
  faceplates?: Record<string, Faceplate>;
  breakerBoxes?: Record<string, BreakerBox>;
  upsUnits?: Record<string, UpsUnit>;
  desks?: Record<string, WorkstationDesk>;
  storeOrders?: StoreOrder[];
  assetTraces: Record<string, AssetTrace>;
  playerInventories: Record<string, PlayerInventory>;
  workbench: WorkbenchState;
  currentPlayerId: string;
  pendingOutletAnim?: PendingOutletAnim | null;
  pendingCable?: PendingCable | null;
  pendingUsb?: PendingUsb | null;
  onStartCable?: (cable: PendingCable) => void;
  onCancelCable?: () => void;
  onPlayStepAnim?: (faceplateId: string, type: OutletAnimType, extraPayload?: Record<string, unknown>) => void;
  onSelectUsb?: (usb: PendingUsb | null) => void;
  onClearUsb?: () => void;
  onOutletAnimComplete?: (slotId: string, type: OutletAnimType, extraPayload?: Record<string, unknown>) => void;
  onAction: (action: string, payload: Record<string, unknown>) => void;
  onInspectDevice: (deviceId: string) => void;
  onOpenTerminal: (deviceId: string) => void;
  onOpenRack?: (floor: FloorId, rackId: string) => void;
  onOpenFaceplate?: (faceplateId: string) => void;
  onOpenEmptyWall?: (tx: number, ty: number, floor: string) => void;
  hotkeysDisabled?: boolean;
  wsConnected?: boolean;
  tickCount?: number;
  balanceMxn?: number;
  playerCount?: number;
  playerNames?: string;
  activeTicket?: TicketState | null;
  alerts?: Alert[];
  onSaveAndExit?: () => void;
}

export const GameWorldCanvas: React.FC<GameWorldCanvasProps> = React.memo(({
  devices,
  faceplates = {},
  breakerBoxes = {},
  upsUnits = {},
  desks = {},
  storeOrders = [],
  assetTraces = {},
  playerInventories,
  workbench,
  currentPlayerId,
  pendingOutletAnim,
  pendingCable,
  pendingUsb,
  onStartCable,
  onCancelCable,
  onPlayStepAnim,
  onSelectUsb,
  onClearUsb,
  onOutletAnimComplete,
  onAction,
  onOpenTerminal,
  onOpenRack,
  onOpenFaceplate,
  onOpenEmptyWall,
  hotkeysDisabled = false,
  wsConnected = true,
  tickCount = 0,
  balanceMxn = 0,
  playerCount = 1,
  playerNames = '',
  activeTicket = null,
  alerts = [],
  onSaveAndExit,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const assetsRef = useRef<WorldAssets>({
    playerSheet: null,
    pcSprite: null,
    rackSprite: null,
    rackEmptySprite: null,
    wallImgs: {},
    animImgs: null,
  });
  const activeAnimRef = useRef<ActiveOutletAnim | null>(null);

  const myInv = playerInventories[currentPlayerId];
  const initialSpawn = resolveSpawnPos(myInv);
  const posRef = useRef<{ x: number; y: number; dir: Direction; walkPhase: number; initialized: boolean }>({
    x: initialSpawn.x,
    y: initialSpawn.y,
    dir: 'down',
    walkPhase: 0,
    initialized: Boolean(myInv),
  });
  const keysRef = useRef<Set<string>>(new Set());
  const lastSyncRef = useRef<number>(0);

  const [focusMode] = useState<FocusMode>('scene');
  const [povTiles, setPovTiles] = useState<number>(loadSavedPovTiles);
  const povTilesRef = useRef(povTiles);
  povTilesRef.current = povTiles;
  const smoothCamRef = useRef<SmoothCamState>({ x: 0, y: 0, initialized: false });

  const updatePovTiles = (next: number) => {
    setPovTiles(savePovTiles(next));
  };

  const [activeFloor, setActiveFloor] = useState<FloorId>((myInv?.floor as FloorId) || 'P2');
  const [activePanel, setActivePanel] = useState<HudPanel>('NONE');
  const [quickSlotItemId, setQuickSlotItemId] = useState<GearId>('xray-glasses');
  const equippedAccessory = myInv?.equippedAccessory ?? null;
  const quickEquipActive = Boolean(
    equippedAccessory &&
      (equippedAccessory === quickSlotItemId ||
        (quickSlotItemId === 'xray-glasses' && equippedAccessory === 'casco-rayos-x'))
  );
  const xrayMode =
    (quickSlotItemId === 'xray-glasses' && quickEquipActive) ||
    equippedAccessory === 'casco-rayos-x';
  const builderMode = quickSlotItemId === 'builder-kit' && quickEquipActive;
  const electricianMode = quickSlotItemId === 'electrician-kit' && quickEquipActive;
  const placementMode = builderMode;
  const showConduitLayer = xrayMode;

  const [activeBreakerBoxId, setActiveBreakerBoxId] = useState<string | null>(null);
  const [warehouseModalOpen, setWarehouseModalOpen] = useState(false);
  const [workbenchModalOpen, setWorkbenchModalOpen] = useState(false);
  const [electricianHint, setElectricianHint] = useState<string | null>(null);
  const [elevatorModalOpen, setElevatorModalOpen] = useState(false);
  const [elevatorDoorState, setElevatorDoorState] = useState<'closed' | 'opening' | 'open'>('closed');
  const [nearbyTarget, setNearbyTarget] = useState<InteractTarget | null>(null);
  const [pauseMenuOpen, setPauseMenuOpen] = useState(false);

  const anyModalOpen = Boolean(
    hotkeysDisabled ||
      pauseMenuOpen ||
      activeBreakerBoxId ||
      warehouseModalOpen ||
      workbenchModalOpen ||
      elevatorModalOpen
  );
  const modalOpenRef = useRef(anyModalOpen);
  modalOpenRef.current = anyModalOpen;
  const prevModalOpenRef = useRef(anyModalOpen);

  useEscapeToClose(() => {
    setElevatorModalOpen(false);
    setElevatorDoorState('closed');
  }, elevatorModalOpen);

  useEffect(() => {
    keysRef.current.clear();
    if (prevModalOpenRef.current && !anyModalOpen) {
      canvasRef.current?.focus({ preventScroll: true });
    }
    prevModalOpenRef.current = anyModalOpen;
  }, [anyModalOpen]);

  const handleToggleQuickEquip = () => {
    onAction('EQUIP_ACCESSORY', { accessoryId: quickSlotItemId });
  };

  const handleSelectQuickSlot = (newGearId: GearId) => {
    setQuickSlotItemId(newGearId);
    if (quickEquipActive) {
      onAction('EQUIP_ACCESSORY', { accessoryId: newGearId, forceEquip: true });
    }
  };

  useGameHotkeys({
    activePanel,
    setActivePanel,
    onToggleQuickEquip: handleToggleQuickEquip,
    onSelectGearByIndex: (index) => {
      const target = GEAR_CATALOG[index];
      if (target) {
        handleSelectQuickSlot(target.id);
      }
    },
    onEscapeHand: () => {
      if (pendingCable && pendingCable.mode !== 'disconnecting' && onCancelCable) {
        onCancelCable();
        return true;
      }
      if (pendingUsb && onClearUsb) {
        onClearUsb();
        return true;
      }
      return false;
    },
    onTogglePauseMenu: () => setPauseMenuOpen((v) => !v),
    disabled: Boolean(
      hotkeysDisabled ||
        activeBreakerBoxId ||
        warehouseModalOpen ||
        workbenchModalOpen ||
        elevatorModalOpen
    ),
  });

  useEscapeToClose(() => setPauseMenuOpen(false), pauseMenuOpen);

  useEffect(() => {
    if (myInv && !posRef.current.initialized) {
      const safe = resolveSpawnPos(myInv);
      posRef.current.x = safe.x;
      posRef.current.y = safe.y;
      posRef.current.initialized = true;
    }
  }, [myInv]);

  useEffect(() => {
    if (!pendingOutletAnim) return;
    activeAnimRef.current = {
      type: pendingOutletAnim.type,
      slotId: pendingOutletAnim.slotId,
      startTime: performance.now(),
      durationMs: pendingOutletAnim.type === 'jalar' ? 950 : 750,
      extraPayload: pendingOutletAnim.extraPayload,
    };
  }, [pendingOutletAnim]);

  const interactionState: WorldInteractionState = {
    activeFloor,
    devices,
    faceplates,
    breakerBoxes,
    upsUnits,
    desks,
    assetTraces,
    playerInventories,
    currentPlayerId,
    placementMode,
    showConduitLayer,
    electricianMode,
    pendingCable,
  };

  const stateRef = useRef({
    interactionState,
    onOutletAnimComplete,
    onAction,
    onOpenTerminal,
    onOpenRack,
    onOpenFaceplate,
    onOpenEmptyWall,
    onPlayStepAnim,
    onStartCable,
    onCancelCable,
  });
  stateRef.current = {
    interactionState,
    onOutletAnimComplete,
    onAction,
    onOpenTerminal,
    onOpenRack,
    onOpenFaceplate,
    onOpenEmptyWall,
    onPlayStepAnim,
    onStartCable,
    onCancelCable,
  };

  const showHint = (message: string) => {
    setElectricianHint(message);
    setTimeout(() => setElectricianHint(null), 2800);
  };

  const triggerInteract = () => {
    const p = posRef.current;
    const current = stateRef.current;
    const hit = findBestInteractable(p.x, p.y, p.dir, current.interactionState);
    if (!hit) return;

    executeInteraction(hit, current.interactionState, {
      onAction: current.onAction,
      onOpenTerminal: current.onOpenTerminal,
      onOpenRack: current.onOpenRack,
      onOpenFaceplate: current.onOpenFaceplate,
      onPlayStepAnim: current.onPlayStepAnim,
      onStartCable: current.onStartCable,
      onClearCable: current.onCancelCable,
      onOpenBreakerBox: (boxId) => setActiveBreakerBoxId(boxId),
      onOpenWarehouse: () => setWarehouseModalOpen(true),
      onOpenWorkbench: () => setWorkbenchModalOpen(true),
      onOpenElevator: () => {
        setElevatorDoorState('opening');
        setTimeout(() => setElevatorDoorState('open'), 180);
        setElevatorModalOpen(true);
      },
      onShowHint: showHint,
    });
  };

  const triggerInteractRef = useRef(triggerInteract);
  triggerInteractRef.current = triggerInteract;

  useEffect(() => {
    const loadImg = (src: string) => {
      const i = new Image();
      i.src = src;
      return i;
    };

    assetsRef.current = {
      playerSheet: loadImg('/sprites/player/inge-sheet.png'),
      pcSprite: loadImg('/sprites/infrastructure/pc_sprite_192x192.png'),
      rackSprite: loadImg('/sprites/infrastructure/rack_servidor_sprite_128x192.png'),
      rackEmptySprite: loadImg('/sprites/infrastructure/rack_vacio_128x192.png'),
      wallImgs: {
        EMPTY_WALL: loadImg('/sprites/infrastructure/pared_1_muro.png'),
        CUT_OPEN: loadImg('/sprites/infrastructure/pared_2_hueco.png'),
        CABLE_PULLED: loadImg('/sprites/infrastructure/pared_3_cable.png'),
        PUNCH_DOWN: loadImg('/sprites/infrastructure/pared_3_cable.png'),
        INSTALLED: loadImg('/sprites/infrastructure/pared_4_instalado.png'),
        FP_VACIO: loadImg('/sprites/infrastructure/faceplate_6p_vacio.png'),
        FP_PARCIAL: loadImg('/sprites/infrastructure/faceplate_6p_parcial_f2.png'),
        LOSETA_LIBRE: loadImg('/sprites/infrastructure/loseta_libre_f1.png'),
        LOSETA_RACK_LIBRE: loadImg('/sprites/infrastructure/loseta_rack_libre.png'),
        LOSETA_RACK_SELECCION: loadImg('/sprites/infrastructure/loseta_rack_seleccion.png'),
        LOSETA_OCUPADA: loadImg('/sprites/infrastructure/loseta_ocupada.png'),
        LOSETA_SELECCION: loadImg('/sprites/infrastructure/loseta_seleccion_f1.png'),
        ELEV_CLOSED: loadImg('/sprites/elevator/elevador_cerrado_f1.png'),
        ELEV_OPENING: loadImg('/sprites/elevator/elevador_abriendo_f2.png'),
        ELEV_OPEN: loadImg('/sprites/elevator/elevador_abierto.png'),
        INGE_CASCO: loadImg('/sprites/player/inge_casco_walk_sheet.png'),
        INGE_CONSTRUCCION: loadImg('/sprites/player/inge_construccion_hoja_320x480.png'),
        INGE_KIT_CASCO: loadImg('/sprites/player/inge_kit_casco_hoja_320x480.png'),
        UPS_SHEET: loadImg('/sprites/infrastructure/ups_hoja_896x128.png'),
        WAREHOUSE_IMG: loadImg('/maps/objects/warehouse-shelf.png'),
        WORKBENCH_IMG: loadImg('/maps/objects/workbench.png'),
        DESK_BASE: loadImg('/sprites/infrastructure/desk_base_192x192.png'),
        DESK_TOWER: loadImg('/sprites/infrastructure/desk_tower_192x192.png'),
        DESK_MONITOR: loadImg('/sprites/infrastructure/desk_monitor_192x192.png'),
        DESK_PERIPHERALS: loadImg('/sprites/infrastructure/desk_peripherals_192x192.png'),
      },
      animImgs: {
        cortar: loadImg('/sprites/player/1_cortar_sheet.png'),
        jalar: loadImg('/sprites/player/2_jalar_cable_sheet.png'),
        instalar: loadImg('/sprites/player/3_instalar_sheet.png'),
      },
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (modalOpenRef.current) return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if ((e.target as HTMLElement)?.closest('.xterm')) return;

      const k = e.key.toLowerCase();
      if (e.shiftKey || k === 'shift') keysRef.current.add('shift');
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        e.preventDefault();
        keysRef.current.add(k);
      } else if (k === 'e') {
        e.preventDefault();
        triggerInteractRef.current();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      keysRef.current.delete(k);
      if (k === 'shift' || !e.shiftKey) keysRef.current.delete('shift');
    };
    const onBlur = () => keysRef.current.clear();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, []);

  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const current = stateRef.current;
      const worldState = current.interactionState;
      const keys = keysRef.current;
      let dx = 0;
      let dy = 0;
      if (keys.has('w') || keys.has('arrowup')) dy -= 1;
      if (keys.has('s') || keys.has('arrowdown')) dy += 1;
      if (keys.has('a') || keys.has('arrowleft')) dx -= 1;
      if (keys.has('d') || keys.has('arrowright')) dx += 1;

      const p = posRef.current;
      const activeAnim = activeAnimRef.current;
      if (activeAnim && now - activeAnim.startTime >= activeAnim.durationMs) {
        activeAnimRef.current = null;
        current.onOutletAnimComplete?.(activeAnim.slotId, activeAnim.type, activeAnim.extraPayload);
      }

      if (activeAnimRef.current) {
        dx = 0;
        dy = 0;
      }

      if (dx !== 0 || dy !== 0) {
        const len = Math.hypot(dx, dy);
        const isRunning = keys.has('shift');
        const speed = isRunning ? 8.2 : 4.8;
        const nx = p.x + (dx / len) * speed * dt;
        const ny = p.y + (dy / len) * speed * dt;

        if (Math.abs(dx) >= Math.abs(dy)) p.dir = dx < 0 ? 'left' : 'right';
        else p.dir = dy < 0 ? 'up' : 'down';

        if (!isTileBlocked(nx, p.y, worldState)) p.x = nx;
        if (!isTileBlocked(p.x, ny, worldState)) p.y = ny;
        p.walkPhase += dt * (isRunning ? 13 : 8);

        if (now - lastSyncRef.current > 220) {
          lastSyncRef.current = now;
          current.onAction('MOVE_PLAYER', {
            floor: worldState.activeFloor,
            x: (p.x / COLS) * 100,
            y: (p.y / getFloorRows(worldState.activeFloor)) * 100,
          });
        }
      } else {
        p.walkPhase = 0;
      }

      const target = findBestInteractable(p.x, p.y, p.dir, worldState);
      setNearbyTarget(target);

      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        const curFloor = worldState.activeFloor;
        const camera = computeCameraTransform({
          focusMode,
          povTiles: povTilesRef.current,
          tileSize: TILE_SIZE,
          cols: COLS,
          curRows: getFloorRows(curFloor),
          curFloor,
          canvasWidth: canvas.width,
          canvasHeight: canvas.height,
          playerX: p.x,
          playerY: p.y,
          smoothCam: smoothCamRef.current,
        });

        renderWorldCanvas({
          ctx,
          canvasWidth: canvas.width,
          canvasHeight: canvas.height,
          camera,
          player: p,
          currentTarget: target,
          elevatorDoorState,
          activeAnim: activeAnimRef.current,
          state: worldState,
          assets: assetsRef.current,
        });
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [focusMode, elevatorDoorState]);

  const handleSelectFloor = (targetFloor: FloorId) => {
    const elevSpawnY = targetFloor === 'B1' ? 8.5 : 16.5;
    setActiveFloor(targetFloor);
    posRef.current.x = 1.5;
    posRef.current.y = elevSpawnY;
    posRef.current.dir = 'right';
    smoothCamRef.current.initialized = false;
    onAction('MOVE_PLAYER', {
      floor: targetFloor,
      x: (1.5 / COLS) * 100,
      y: (elevSpawnY / getFloorRows(targetFloor)) * 100,
    });
    setElevatorModalOpen(false);
    setTimeout(() => setElevatorDoorState('closed'), 220);
  };

  return (
    <div className="panel map-panel" style={{ padding: 0, height: '100%', border: 'none', borderRadius: 0 }}>
      <GameHudOverlay
        activePanel={activePanel}
        setActivePanel={setActivePanel}
        pauseMenuOpen={pauseMenuOpen}
        onClosePauseMenu={() => setPauseMenuOpen(false)}
        povTiles={povTiles}
        onChangePovTiles={updatePovTiles}
        onSaveAndExit={onSaveAndExit}
        wsConnected={wsConnected}
        tickCount={tickCount}
        balanceMxn={balanceMxn}
        playerCount={playerCount}
        playerNames={playerNames}
        activeFloor={activeFloor}
        quickSlotItemId={quickSlotItemId}
        quickEquipActive={quickEquipActive}
        onSelectQuickSlot={handleSelectQuickSlot}
        onToggleQuickEquip={handleToggleQuickEquip}
        inventory={myInv}
        devices={devices}
        faceplates={faceplates}
        breakerBoxes={breakerBoxes}
        upsUnits={upsUnits}
        playerPos={{ tx: posRef.current.x, ty: posRef.current.y }}
        assetTraces={assetTraces}
        pendingCable={pendingCable}
        pendingUsb={pendingUsb}
        onSelectUsb={onSelectUsb}
        activeTicket={activeTicket}
        alerts={alerts}
      >
        <div className="gameboy-viewport" style={{ background: '#0d100f', width: '100%', height: '100%' }}>
          <canvas
            ref={canvasRef}
            width={860}
            height={460}
            tabIndex={0}
            style={{ outline: 'none' }}
            className="gameboy-canvas"
          />

        {pendingCable && (
          <div
            className="mm-mono"
            style={{
              position: 'absolute',
              top: 12,
              left: '50%',
              transform: 'translateX(-50%)',
              background: 'rgba(13, 15, 16, 0.94)',
              border: '1px solid #facc15',
              color: '#fef08a',
              padding: '6px 12px',
              borderRadius: 6,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              fontSize: '0.78rem',
              zIndex: 10,
            }}
          >
            <Cable size={14} color="#facc15" />
            <span>
              Cable en mano: <strong>{pendingCable.label}</strong> —{' '}
              {pendingCable.mode === 'disconnecting'
                ? 'acércate al dispositivo resaltado en amarillo para desconectarlo o conéctalo a otro puerto'
                : pendingCable.fromKind === 'wall_trunk'
                  ? 've a una pared abierta en IDF/MDF (o viceversa) y presiona [E] para sacar el cable'
                  : 'camina al otro extremo para conectarlo'}
            </span>
            {onCancelCable && pendingCable.mode !== 'disconnecting' && (
              <button
                className="btn-small mm-mono"
                onClick={onCancelCable}
                style={{ padding: '2px 6px', fontSize: '0.72rem' }}
              >
                <X size={12} /> [Esc] Guardar en mochila
              </button>
            )}
          </div>
        )}

        {nearbyTarget && (() => {
          const isPendingHighlight =
            (nearbyTarget.kind === 'faceplate' &&
              pendingCable?.fromKind === 'faceplate_port' &&
              pendingCable.faceplateId === nearbyTarget.faceplateId) ||
            (nearbyTarget.kind === 'pc' &&
              pendingCable?.fromKind === 'pc' &&
              pendingCable.deviceId === nearbyTarget.deviceId);
          return (
            <button
              className="gb-interact-pill"
              style={{
                bottom: 68,
                ...(isPendingHighlight
                  ? {
                      borderColor: '#facc15',
                      color: '#fef08a',
                      boxShadow: '0 0 14px rgba(250, 204, 21, 0.35)',
                    }
                  : {}),
              }}
              onClick={triggerInteract}
            >
              {nearbyTarget.label}
            </button>
          );
        })()}

        {!pendingCable && pendingUsb && (
          <div
            className="mm-mono"
            style={{
              position: 'absolute',
              top: 12,
              left: '50%',
              transform: 'translateX(-50%)',
              background: 'rgba(13, 15, 16, 0.94)',
              border: '1px solid #38bdf8',
              color: '#e0f2fe',
              padding: '6px 12px',
              borderRadius: 6,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              fontSize: '0.78rem',
              zIndex: 10,
            }}
          >
            <span>USB en mano: <strong>{pendingUsb.name}</strong> — acércate a una PC para insertarla</span>
            {onClearUsb && (
              <button
                className="btn-small mm-mono"
                onClick={onClearUsb}
                style={{ padding: '2px 6px', fontSize: '0.72rem' }}
              >
                <X size={12} /> [Esc] Guardar en mochila
              </button>
            )}
          </div>
        )}

        </div>
      </GameHudOverlay>

      {electricianHint && (
        <div
          className="mm-mono"
          style={{
            position: 'fixed',
            bottom: 112,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 90,
            background: 'rgba(13, 15, 16, 0.94)',
            border: '1px solid rgba(250, 204, 21, 0.5)',
            color: '#fde047',
            padding: '8px 14px',
            borderRadius: 8,
            fontSize: '0.78rem',
            boxShadow: '0 8px 24px rgba(0,0,0,0.45)',
          }}
        >
          {electricianHint}
        </div>
      )}

      {activeBreakerBoxId && breakerBoxes[activeBreakerBoxId] && (
        <BreakerBoxModal
          box={breakerBoxes[activeBreakerBoxId]}
          inventory={myInv}
          onAction={onAction}
          onClose={() => setActiveBreakerBoxId(null)}
        />
      )}

      {warehouseModalOpen && (
        <WarehouseModal
          orders={storeOrders}
          assetTraces={assetTraces}
          inventory={myInv}
          onAction={onAction}
          onClose={() => setWarehouseModalOpen(false)}
        />
      )}

      {workbenchModalOpen && (
        <WorkbenchModal
          workbench={workbench}
          devices={devices}
          assetTraces={assetTraces}
          inventory={myInv}
          onAction={onAction}
          onClose={() => setWorkbenchModalOpen(false)}
        />
      )}

      {elevatorModalOpen && (
        <ElevatorModal
          activeFloor={activeFloor}
          onSelectFloor={handleSelectFloor}
          onClose={() => {
            setElevatorModalOpen(false);
            setElevatorDoorState('closed');
          }}
        />
      )}
    </div>
  );
});
