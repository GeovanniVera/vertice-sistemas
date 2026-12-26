import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AssetTrace, CatalogItem, Faceplate, LockInfo, PendingCable, PendingUsb, PlayerInventory, PlayerSummary, StoreOrder, WorkbenchState, WorkstationDesk, WorldState } from '../types/simulation';
import { DeviceInspectorModal } from '../features/infrastructure/DeviceInspectorModal';
import { GameWorldCanvas, OutletAnimType, PendingOutletAnim } from '../features/world/GameWorldCanvas';
import { DesktopOsModal, NavResult } from '../features/os/DesktopOsModal';
import { WorkstationModal } from '../features/os/WorkstationModal';
import { RackWorkspace } from '../features/infrastructure/RackWorkspace';
import { FaceplateModal } from '../features/infrastructure/FaceplateModal';
import { LoginScreen, GameUser } from '../features/auth/LoginScreen';
import { MainMenuScreen } from '../features/auth/MainMenuScreen';
import { AlertTriangle } from 'lucide-react';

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
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [worldState, setWorldState] = useState<WorldState | null>(null);
  const [locks, setLocks] = useState<Record<string, LockInfo>>({});
  const [players, setPlayers] = useState<PlayerSummary[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [powerToast, setPowerToast] = useState<string | null>(null);
  const [osModalDeviceId, setOsModalDeviceId] = useState<string | null>(null);
  const [workstationDeskId, setWorkstationDeskId] = useState<string | null>(null);
  const [inspectedDeviceId, setInspectedDeviceId] = useState<string | null>(null);
  const [rackModalOpen, setRackModalOpen] = useState(false);
  const [rackModalFloor, setRackModalFloor] = useState<'B1' | 'P1' | 'P2' | 'P3'>('B1');
  const [rackModalRackId, setRackModalRackId] = useState<string>('RACK-B1');
  const [faceplateModalId, setFaceplateModalId] = useState<string | null>(null);
  const [emptyWallTarget, setEmptyWallTarget] = useState<{ tx: number; ty: number; floor: string } | null>(null);
  const [pendingCable, setPendingCable] = useState<PendingCable | null>(null);
  const [pendingUsb, setPendingUsb] = useState<PendingUsb | null>(null);
  const [pendingOutletAnim, setPendingOutletAnim] = useState<PendingOutletAnim | null>(null);
  const [navResult, setNavResult] = useState<NavResult | null>(null);
  const [loginStatus, setLoginStatus] = useState<{ ok: boolean; message: string; seq: number } | null>(null);
  const [lastTermOutput, setLastTermOutput] = useState<{
    deviceId: string;
    output: string;
    seq: number;
  } | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const seqRef = useRef(0);
  const seenPowerAlertsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!worldState?.alerts) {
      seenPowerAlertsRef.current.clear();
      return;
    }
    const powerCodes = new Set([
      'UPS_ON_BATTERY',
      'UPS_CRITICAL',
      'UPS_OFF',
      'UPS_FAULT',
      'BREAKER_TRIPPED',
      'BREAKER_BURNED',
    ]);
    const currentPowerIds = new Set<string>();
    for (const alert of worldState.alerts) {
      if (!powerCodes.has(alert.code)) continue;
      currentPowerIds.add(alert.alertId);
      if (!seenPowerAlertsRef.current.has(alert.alertId)) {
        setPowerToast(alert.message);
        setTimeout(() => setPowerToast((cur) => (cur === alert.message ? null : cur)), 6500);
      }
    }
    seenPowerAlertsRef.current = currentPowerIds;
  }, [worldState?.alerts]);

  const playerId = currentUser?.userId || 'anon';
  const playerName = currentUser?.displayName || 'SysAdmin';

  useEffect(() => {
    fetch('/api/catalog')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) setCatalog(data);
      })
      .catch(() => {});

    const savedRoom = localStorage.getItem('vertice_active_room');
    if (currentUser && savedRoom) {
      fetch(`/api/rooms/${encodeURIComponent(savedRoom)}`)
        .then((r) => {
          if (r.ok) connectToRoom(savedRoom);
          else localStorage.removeItem('vertice_active_room');
        })
        .catch(() => {});
    }
  }, []);

  const showToast = (ok: boolean, text: string) => {
    setToast({ ok, text });
    setTimeout(() => setToast(null), 3500);
  };

  const connectToRoom = (roomCode: string) => {
    const cleanCode = roomCode.trim().toUpperCase();
    localStorage.setItem('vertice_active_room', cleanCode);
    if (wsRef.current) {
      wsRef.current.close();
    }
    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
    wsRef.current = ws;

    ws.onopen = () => {
      setWsConnected(true);
      ws.send(
        JSON.stringify({
          type: 'JOIN_ROOM',
          roomCode: cleanCode,
          playerId,
          playerName: playerName.trim() || 'SysAdmin',
        })
      );
    };

    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data);
      if (msg.type === 'STATE_PATCH') {
        setWorldState(msg.state);
        setLocks(msg.locks || {});
        setPlayers(msg.players || []);
      } else if (msg.type === 'ACTION_RESULT') {
        if (msg.action === 'OS_LOGIN') {
          seqRef.current += 1;
          setLoginStatus({ ok: Boolean(msg.ok), message: msg.message || '', seq: seqRef.current });
        } else {
          showToast(Boolean(msg.ok), msg.message || '');
        }
      } else if (msg.type === 'TERMINAL_OUTPUT') {
        seqRef.current += 1;
        setLastTermOutput({
          deviceId: msg.newTargetDeviceId || msg.deviceId,
          output: msg.output || '',
          seq: seqRef.current,
        });
      } else if (msg.type === 'NAVIGATE_RESULT') {
        setNavResult({
          url: msg.url,
          ok: Boolean(msg.ok),
          statusCode: msg.statusCode,
          message: msg.message,
        });
      }
    };

    ws.onclose = () => {
      setWsConnected(false);
    };
  };

  const sendAction = useCallback((action: string, payload: Record<string, unknown>) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'PLAYER_ACTION',
        requestId: 'req-' + Date.now(),
        action,
        payload,
      })
    );
  }, []);

  const sendTerminalCommand = useCallback((deviceId: string, command: string) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'TERMINAL_CMD',
        requestId: 'term-' + Date.now(),
        deviceId,
        command,
      })
    );
  }, []);

  const sendNavigate = useCallback((sourceDeviceId: string, url: string) => {
    if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
    wsRef.current.send(
      JSON.stringify({
        type: 'NAVIGATE_URL',
        requestId: 'nav-' + Date.now(),
        sourceDeviceId,
        url,
      })
    );
  }, []);

  const handleSelectUsb = useCallback((u: PendingUsb | null) => setPendingUsb(u), []);
  const handleClearUsb = useCallback(() => setPendingUsb(null), []);
  const handleCancelCable = useCallback(() => {
    if (pendingCable?.mode === 'connecting') {
      sendAction('RETURN_PENDING_CABLE_TO_BAG', {
        faceplateId: pendingCable.faceplateId || '',
        portId: pendingCable.portId || '',
        deviceId: pendingCable.deviceId || '',
      });
    }
    setPendingCable(null);
  }, [pendingCable, sendAction]);

  const saveAndExitToMenu = () => {
    localStorage.removeItem('vertice_active_room');
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'SAVE_GAME' }));
      setTimeout(() => {
        wsRef.current?.close();
        setWorldState(null);
      }, 150);
    } else {
      setWorldState(null);
    }
  };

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
        onStartRoom={(code) => connectToRoom(code)}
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
      {toast && (
        <div className={`toast ${toast.ok ? 'ok' : 'err'}`}>
          {toast.text}
        </div>
      )}

      {powerToast && (
        <div className="power-alert-toast mm-mono" role="alert">
          <AlertTriangle size={16} color="#fca5a5" style={{ flexShrink: 0 }} />
          <span style={{ flex: 1 }}>{powerToast}</span>
          <button
            type="button"
            onClick={() => setPowerToast(null)}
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
          pendingOutletAnim={pendingOutletAnim}
          pendingCable={pendingCable}
          pendingUsb={pendingUsb}
          onSelectUsb={handleSelectUsb}
          onClearUsb={handleClearUsb}
          onStartCable={(c) => setPendingCable(c)}
          onCancelCable={handleCancelCable}
          onPlayStepAnim={(fpId, type: OutletAnimType, extraPayload?: Record<string, unknown>) => {
            seqRef.current += 1;
            setPendingOutletAnim({ slotId: fpId, type, seq: seqRef.current, extraPayload });
          }}
          onOutletAnimComplete={(faceplateId, type, extraPayload) => {
            setPendingOutletAnim(null);
            if (extraPayload?.skipAdvance) return;
            if (extraPayload?.isNewWall) {
              sendAction('CREATE_FACEPLATE', {
                tx: extraPayload.tx,
                ty: extraPayload.ty,
                floor: extraPayload.floor,
                role: extraPayload.floor === 'B1' ? 'rack' : 'department',
                status: 'CUT_OPEN',
              });
              return;
            }
            sendAction('ADVANCE_FACEPLATE_STEP', {
              faceplateId,
              ...(type === 'instalar' ? { targetStatus: 'INSTALLED' } : {}),
              ...(extraPayload || {}),
            });
          }}
          onAction={sendAction}
          onOpenTerminal={(devId) => {
            const d = worldState.devices[devId];
            setLoginStatus(null);
            setNavResult(null);
            setLastTermOutput(null);
            const desk = Object.values(worldState.desks || {}).find((dk) => dk.deviceId === devId);
            if (desk) {
              setWorkstationDeskId(desk.deskId);
            } else if (d && d.type === 'pc') {
              setWorkstationDeskId(`VIRTUAL-${devId}`);
            } else if (d && d.osMode === 'firmware') {
              setInspectedDeviceId(devId);
            } else {
              setOsModalDeviceId(devId);
            }
          }}
          onOpenWorkstation={(deskId) => {
            setLoginStatus(null);
            setNavResult(null);
            setLastTermOutput(null);
            setWorkstationDeskId(deskId);
          }}
          onOpenRack={(floor, rackId) => {
            setRackModalFloor(floor);
            setRackModalRackId(rackId);
            setRackModalOpen(true);
          }}
          wsConnected={wsConnected}
          tickCount={worldState.tickCount}
          balanceMxn={worldState.balanceMxn}
          playerCount={players.length}
          playerNames={players.map((p) => p.playerName).join(', ')}
          activeTicket={worldState.activeTicket}
          alerts={worldState.alerts}
          onSaveAndExit={saveAndExitToMenu}
          onOpenFaceplate={(fpId) => {
            setEmptyWallTarget(null);
            setFaceplateModalId(fpId);
          }}
          hotkeysDisabled={
            rackModalOpen ||
            Boolean(osModalDeviceId) ||
            Boolean(workstationDeskId) ||
            Boolean(inspectedDeviceId) ||
            Boolean(faceplateModalId) ||
            Boolean(emptyWallTarget)
          }
        />
      </main>

      {workstationDeskId && (() => {
        const desk = worldState.desks?.[workstationDeskId] ?? (() => {
          if (!workstationDeskId.startsWith('VIRTUAL-')) return null;
          const devId = workstationDeskId.slice('VIRTUAL-'.length);
          const dev = worldState.devices[devId];
          if (!dev) return null;
          return {
            deskId: workstationDeskId,
            floor: dev.floor,
            department: dev.department,
            tx: dev.tx ?? 0,
            ty: dev.ty ?? 0,
            deviceId: devId,
            hasMonitor: true,
            hasPeripherals: true,
            monitorAcConnected: true,
            keyboardUsbPort: 'rear1',
            mouseUsbPort: 'rear2',
          } as WorkstationDesk;
        })();
        if (!desk) return null;
        return (
          <WorkstationModal
            key={workstationDeskId}
            playerId={playerId}
            desk={desk}
            worldState={worldState}
            catalog={catalog}
            navResult={navResult}
            loginStatus={loginStatus}
            pendingCable={pendingCable}
            pendingUsb={pendingUsb}
            sparePatchCables={(() => {
              const myInv = worldState.playerInventories?.[playerId];
              const bagCat6 = (myInv?.bagSerials || []).filter((s) => {
                const t = worldState.assetTraces?.[s];
                return t?.slot === 'patchCable' || t?.sku === 'cable-cat6';
              }).length;
              const handsCat6 =
                myInv?.handsDeviceId &&
                (worldState.assetTraces?.[myInv.handsDeviceId]?.slot === 'patchCable' ||
                  worldState.assetTraces?.[myInv.handsDeviceId]?.sku === 'cable-cat6')
                  ? 1
                  : 0;
              return bagCat6 + handsCat6;
            })()}
            lastTermOutput={lastTermOutput}
            onStartCable={(c) => setPendingCable(c)}
            onClearCable={() => setPendingCable(null)}
            onSelectUsb={(u) => setPendingUsb(u)}
            onClearUsb={() => setPendingUsb(null)}
            onNavigate={sendNavigate}
            onAction={sendAction}
            onExecuteCommand={sendTerminalCommand}
            onOpenHardwareBios={(devId) => {
              setInspectedDeviceId(devId);
              setWorkstationDeskId(null);
            }}
            onClose={() => {
              setWorkstationDeskId(null);
              setLoginStatus(null);
              setNavResult(null);
              setLastTermOutput(null);
            }}
          />
        );
      })()}

      {osModalDeviceId && worldState.devices[osModalDeviceId] && (
        <DesktopOsModal
          key={osModalDeviceId}
          device={worldState.devices[osModalDeviceId]}
          worldState={worldState}
          catalog={catalog}
          navResult={navResult}
          loginStatus={loginStatus}
          pendingCable={pendingCable}
          pendingUsb={pendingUsb}
          sparePatchCables={(() => {
            const myInv = worldState.playerInventories?.[playerId];
            const bagCat6 = (myInv?.bagSerials || []).filter((s) => {
              const t = worldState.assetTraces?.[s];
              return t?.slot === 'patchCable' || t?.sku === 'cable-cat6';
            }).length;
            const handsCat6 =
              myInv?.handsDeviceId &&
              (worldState.assetTraces?.[myInv.handsDeviceId]?.slot === 'patchCable' ||
                worldState.assetTraces?.[myInv.handsDeviceId]?.sku === 'cable-cat6')
                ? 1
                : 0;
            return bagCat6 + handsCat6;
          })()}
          onStartCable={(c) => setPendingCable(c)}
          onClearCable={() => setPendingCable(null)}
          onSelectUsb={(u) => setPendingUsb(u)}
          onClearUsb={() => setPendingUsb(null)}
          onNavigate={sendNavigate}
          onAction={sendAction}
          onExecuteCommand={sendTerminalCommand}
          lastTermOutput={lastTermOutput}
          onOpenHardwareBios={() => {
            setInspectedDeviceId(osModalDeviceId);
            setOsModalDeviceId(null);
          }}
          onClose={() => {
            setOsModalDeviceId(null);
            setLoginStatus(null);
            setNavResult(null);
            setLastTermOutput(null);
          }}
        />
      )}

      {inspectedDeviceId && worldState.devices[inspectedDeviceId] && (
        <DeviceInspectorModal
          key={inspectedDeviceId}
          device={worldState.devices[inspectedDeviceId]}
          lockedByOther={Boolean(
            locks[inspectedDeviceId] && locks[inspectedDeviceId].playerId !== playerId
          )}
          onClose={() => setInspectedDeviceId(null)}
          onAction={sendAction}
        />
      )}

      {rackModalOpen && (
        <RackWorkspace
          activeFloor={rackModalFloor}
          rackId={rackModalRackId}
          currentPlayerId={playerId}
          racks={worldState.racks || {}}
          devices={worldState.devices}
          faceplates={worldState.faceplates || {}}
          upsUnits={worldState.upsUnits || {}}
          pduUnits={worldState.pduUnits || {}}
          breakerBoxes={worldState.breakerBoxes || {}}
          worldState={worldState}
          catalog={catalog}
          navResult={navResult}
          loginStatus={loginStatus}
          lastTermOutput={lastTermOutput}
          onNavigate={sendNavigate}
          onExecuteCommand={sendTerminalCommand}
          handsDeviceId={worldState.playerInventories?.[playerId]?.handsDeviceId || null}
          pendingCable={pendingCable}
          onStartCable={(c) => setPendingCable(c)}
          onClearCable={() => setPendingCable(null)}
          pendingUsb={pendingUsb}
          onSelectUsb={(u) => setPendingUsb(u)}
          onClearUsb={() => setPendingUsb(null)}
          onAction={sendAction}
          onClose={() => setRackModalOpen(false)}
          onInspectHardware={(devId) => {
            setRackModalOpen(false);
            setInspectedDeviceId(devId);
          }}
          onSelectDevice={(devId) => {
            const d = worldState.devices[devId];
            setRackModalOpen(false);
            setLoginStatus(null);
            setNavResult(null);
            setLastTermOutput(null);
            if (d && d.osMode === 'firmware') setInspectedDeviceId(devId);
            else setOsModalDeviceId(devId);
          }}
        />
      )}

      {((faceplateModalId && worldState.faceplates?.[faceplateModalId]) || emptyWallTarget) && (() => {
        const fp: Faceplate =
          faceplateModalId && worldState.faceplates?.[faceplateModalId]
            ? worldState.faceplates[faceplateModalId]
            : {
                faceplateId: `EMPTY_WALL_${emptyWallTarget!.tx}_${emptyWallTarget!.ty}`,
                label: `Pared (${emptyWallTarget!.tx},${emptyWallTarget!.ty})`,
                role: emptyWallTarget!.floor === 'B1' ? 'rack' : 'department',
                floor: emptyWallTarget!.floor,
                tx: emptyWallTarget!.tx,
                ty: emptyWallTarget!.ty,
                status: 'EMPTY_WALL',
                serial: null,
                ports: {},
              };
        return (
          <FaceplateModal
            faceplate={fp}
            faceplates={worldState.faceplates || {}}
            devices={worldState.devices}
            pendingCable={pendingCable}
            disconnectOnly={worldState.playerInventories?.[playerId]?.equippedAccessory === 'builder-kit'}
            sparePatchCables={(() => {
              const myInv = worldState.playerInventories?.[playerId];
              const bagCat6 = (myInv?.bagSerials || []).filter((s) => {
                const t = worldState.assetTraces?.[s];
                return t?.slot === 'patchCable' || t?.sku === 'cable-cat6';
              }).length;
              const handsCat6 =
                myInv?.handsDeviceId &&
                (worldState.assetTraces?.[myInv.handsDeviceId]?.slot === 'patchCable' ||
                  worldState.assetTraces?.[myInv.handsDeviceId]?.sku === 'cable-cat6')
                  ? 1
                  : 0;
              return bagCat6 + handsCat6;
            })()}
            onStartCable={(c) => setPendingCable(c)}
            onClearCable={() => setPendingCable(null)}
            onPlayStepAnim={(fpId, type: OutletAnimType, extraPayload?: Record<string, unknown>) => {
              seqRef.current += 1;
              setPendingOutletAnim({ slotId: fpId, type, seq: seqRef.current, extraPayload });
            }}
            onAction={sendAction}
            onClose={() => {
              setFaceplateModalId(null);
              setEmptyWallTarget(null);
            }}
          />
        );
      })()}
    </div>
  );
};

export default App;
