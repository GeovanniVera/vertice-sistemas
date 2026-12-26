import React, { useCallback, useMemo, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import { GameUser, LoginScreen } from '../features/auth/LoginScreen';
import { MainMenuScreen } from '../features/auth/MainMenuScreen';
import { GameWorldCanvas } from '../features/world/GameWorldCanvas';
import {
  AssetTrace,
  Faceplate,
  PlayerInventory,
  StoreOrder,
  WorkbenchState,
  WorkstationDesk,
  WorldState,
} from '../types/simulation';
import { useUiModals } from './useUiModals';
import { useWorldSocket } from './useWorldSocket';
import { WorldModalsHost } from './WorldModalsHost';

const EMPTY_FACEPLATES: Record<string, Faceplate> = {};
const EMPTY_BREAKER_BOXES: NonNullable<WorldState['breakerBoxes']> = {};
const EMPTY_UPS_UNITS: NonNullable<WorldState['upsUnits']> = {};
const EMPTY_DESKS: Record<string, WorkstationDesk> = {};
const EMPTY_ORDERS: StoreOrder[] = [];
const EMPTY_TRACES: Record<string, AssetTrace> = {};
const EMPTY_INVENTORIES: Record<string, PlayerInventory> = {};
const EMPTY_WORKBENCH: WorkbenchState = { assemblySlotDeviceId: null, partsTraySerials: [] };

export const App: React.FC = () => {
  const [currentUser, setCurrentUser] = useState<GameUser | null>(() => {
    try {
      const raw = localStorage.getItem('vertice_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  const playerId = currentUser?.userId || 'anon';
  const playerName = currentUser?.displayName || 'SysAdmin';

  const {
    catalog,
    worldState,
    locks,
    players,
    wsConnected,
    toast,
    powerToast,
    dismissPowerToast,
    navResult,
    loginStatus,
    lastTermOutput,
    clearTerminalSession,
    connectToRoom,
    sendAction,
    sendTerminalCommand,
    sendNavigate,
    saveAndExitToMenu,
  } = useWorldSocket(playerId, playerName, Boolean(currentUser));

  const modals = useUiModals(sendAction, clearTerminalSession);
  const playerNames = useMemo(() => players.map((p) => p.playerName).join(', '), [players]);

  const handleOpenTerminal = useCallback(
    (devId: string) => {
      if (!worldState) return;
      modals.openDeviceTarget(devId, worldState.devices, worldState.desks);
    },
    [worldState, modals]
  );

  const handleCloseWorkstation = useCallback(() => {
    modals.setWorkstationDeskId(null);
    clearTerminalSession();
  }, [modals, clearTerminalSession]);

  const handleCloseOsModal = useCallback(() => {
    modals.setOsModalDeviceId(null);
    clearTerminalSession();
  }, [modals, clearTerminalSession]);

  const handleCloseInspector = useCallback(() => modals.setInspectedDeviceId(null), [modals]);
  const handleCloseRack = useCallback(() => modals.setRackModalOpen(false), [modals]);
  const handleCloseFaceplate = useCallback(() => {
    modals.setFaceplateModalId(null);
    modals.setEmptyWallTarget(null);
  }, [modals]);

  const handleInspectorFromWorkstation = useCallback(
    (devId: string) => {
      modals.setInspectedDeviceId(devId);
      modals.setWorkstationDeskId(null);
    },
    [modals]
  );

  const handleInspectorFromOs = useCallback(
    (devId: string) => {
      modals.setInspectedDeviceId(devId);
      modals.setOsModalDeviceId(null);
    },
    [modals]
  );

  const handleInspectorFromRack = useCallback(
    (devId: string) => {
      modals.setRackModalOpen(false);
      modals.setInspectedDeviceId(devId);
    },
    [modals]
  );

  const handleSelectDeviceFromRack = useCallback(
    (devId: string) => {
      if (!worldState) return;
      const d = worldState.devices[devId];
      modals.setRackModalOpen(false);
      clearTerminalSession();
      if (d && d.osMode === 'firmware') modals.setInspectedDeviceId(devId);
      else modals.setOsModalDeviceId(devId);
    },
    [worldState, modals, clearTerminalSession]
  );

  if (!currentUser) {
    return (
      <LoginScreen
        onAuthenticated={(user) => {
          localStorage.setItem('vertice_user', JSON.stringify(user));
          setCurrentUser(user);
        }}
      />
    );
  }

  if (!worldState) {
    return (
      <MainMenuScreen
        user={currentUser}
        onStartRoom={connectToRoom}
        onLogout={() => {
          localStorage.removeItem('vertice_active_room');
          localStorage.removeItem('vertice_user');
          setCurrentUser(null);
        }}
      />
    );
  }

  return (
    <div className="app-shell">
      {toast && <div className={`toast ${toast.ok ? 'ok' : 'err'}`}>{toast.text}</div>}

      {powerToast && (
        <div className="power-alert-toast mm-mono" role="alert">
          <AlertTriangle size={16} color="#fca5a5" style={{ flexShrink: 0 }} />
          <span style={{ flex: 1 }}>{powerToast}</span>
          <button
            type="button"
            onClick={dismissPowerToast}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#fecaca',
              cursor: 'pointer',
              fontWeight: 700,
              padding: '0 4px',
            }}
          >
            ✕
          </button>
        </div>
      )}

      <main className="workspace-fullscreen">
        <GameWorldCanvas
          devices={worldState.devices}
          faceplates={worldState.faceplates || EMPTY_FACEPLATES}
          breakerBoxes={worldState.breakerBoxes || EMPTY_BREAKER_BOXES}
          upsUnits={worldState.upsUnits || EMPTY_UPS_UNITS}
          desks={worldState.desks || EMPTY_DESKS}
          workbenches={worldState.workbenches}
          carts={worldState.carts}
          storeOrders={worldState.storeOrders || EMPTY_ORDERS}
          assetTraces={worldState.assetTraces || EMPTY_TRACES}
          playerInventories={worldState.playerInventories || EMPTY_INVENTORIES}
          workbench={worldState.workbench || EMPTY_WORKBENCH}
          ewasteBin={worldState.ewasteBin}
          ewasteWorker={worldState.ewasteWorker}
          ewasteCollector={worldState.ewasteCollector}
          currentPlayerId={playerId}
          pendingOutletAnim={modals.pendingOutletAnim}
          pendingCable={modals.pendingCable}
          pendingUsb={modals.pendingUsb}
          onSelectUsb={modals.handleSelectUsb}
          onClearUsb={modals.handleClearUsb}
          onStartCable={modals.handleStartCable}
          onCancelCable={modals.handleCancelCable}
          onPlayStepAnim={modals.playStepAnim}
          onOutletAnimComplete={modals.completeOutletAnim}
          onAction={sendAction}
          onOpenTerminal={handleOpenTerminal}
          onOpenWorkstation={modals.openWorkstation}
          onOpenRack={modals.openRack}
          wsConnected={wsConnected}
          tickCount={worldState.tickCount}
          balanceMxn={worldState.balanceMxn}
          playerCount={players.length}
          playerNames={playerNames}
          activeTicket={worldState.activeTicket}
          alerts={worldState.alerts}
          onSaveAndExit={saveAndExitToMenu}
          onOpenFaceplate={modals.openFaceplate}
          hotkeysDisabled={modals.hotkeysDisabled}
        />
      </main>

      <WorldModalsHost
        playerId={playerId}
        worldState={worldState}
        locks={locks}
        catalog={catalog}
        navResult={navResult}
        loginStatus={loginStatus}
        lastTermOutput={lastTermOutput}
        workstationDeskId={modals.workstationDeskId}
        osModalDeviceId={modals.osModalDeviceId}
        inspectedDeviceId={modals.inspectedDeviceId}
        rackModalOpen={modals.rackModalOpen}
        rackModalFloor={modals.rackModalFloor}
        rackModalRackId={modals.rackModalRackId}
        faceplateModalId={modals.faceplateModalId}
        emptyWallTarget={modals.emptyWallTarget}
        pendingCable={modals.pendingCable}
        pendingUsb={modals.pendingUsb}
        onStartCable={modals.handleStartCable}
        onClearCable={modals.handleClearCable}
        onSelectUsb={modals.handleSelectUsb}
        onClearUsb={modals.handleClearUsb}
        onNavigate={sendNavigate}
        onAction={sendAction}
        onExecuteCommand={sendTerminalCommand}
        onPlayStepAnim={modals.playStepAnim}
        onCloseWorkstation={handleCloseWorkstation}
        onCloseOsModal={handleCloseOsModal}
        onCloseInspector={handleCloseInspector}
        onCloseRack={handleCloseRack}
        onCloseFaceplate={handleCloseFaceplate}
        onOpenInspectorFromWorkstation={handleInspectorFromWorkstation}
        onOpenInspectorFromOs={handleInspectorFromOs}
        onOpenInspectorFromRack={handleInspectorFromRack}
        onSelectDeviceFromRack={handleSelectDeviceFromRack}
      />
    </div>
  );
};

export default App;
