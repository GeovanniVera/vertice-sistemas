import { useCallback, useEffect, useRef, useState } from 'react';
import { NavResult } from '../features/os/DesktopOsModal';
import { CatalogItem, LockInfo, PlayerSummary, WorldState } from '../types/simulation';

const POWER_ALERT_CODES = new Set([
  'UPS_ON_BATTERY',
  'UPS_CRITICAL',
  'UPS_OFF',
  'UPS_FAULT',
  'BREAKER_TRIPPED',
  'BREAKER_BURNED',
]);

export function useWorldSocket(
  playerId: string,
  playerName: string,
  hasUser: boolean
) {
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [worldState, setWorldState] = useState<WorldState | null>(null);
  const [locks, setLocks] = useState<Record<string, LockInfo>>({});
  const [players, setPlayers] = useState<PlayerSummary[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const [powerToast, setPowerToast] = useState<string | null>(null);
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
  const toastTimerRef = useRef<number | null>(null);
  const powerToastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
      if (powerToastTimerRef.current !== null) window.clearTimeout(powerToastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!worldState?.alerts) {
      seenPowerAlertsRef.current.clear();
      return;
    }
    const currentPowerIds = new Set<string>();
    for (const alert of worldState.alerts) {
      if (!POWER_ALERT_CODES.has(alert.code)) continue;
      currentPowerIds.add(alert.alertId);
      if (!seenPowerAlertsRef.current.has(alert.alertId)) {
        setPowerToast(alert.message);
        if (powerToastTimerRef.current !== null) window.clearTimeout(powerToastTimerRef.current);
        powerToastTimerRef.current = window.setTimeout(
          () => setPowerToast((cur) => (cur === alert.message ? null : cur)),
          6500
        );
      }
    }
    seenPowerAlertsRef.current = currentPowerIds;
  }, [worldState?.alerts]);

  const showToast = useCallback((ok: boolean, text: string) => {
    setToast({ ok, text });
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3500);
  }, []);

  const connectToRoom = useCallback(
    (roomCode: string) => {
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
    },
    [playerId, playerName, showToast]
  );

  useEffect(() => {
    fetch('/api/catalog')
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) setCatalog(data);
      })
      .catch(() => {});

    const savedRoom = localStorage.getItem('vertice_active_room');
    if (hasUser && savedRoom) {
      fetch(`/api/rooms/${encodeURIComponent(savedRoom)}`)
        .then((r) => {
          if (r.ok) connectToRoom(savedRoom);
          else localStorage.removeItem('vertice_active_room');
        })
        .catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const clearTerminalSession = useCallback(() => {
    setLoginStatus(null);
    setNavResult(null);
    setLastTermOutput(null);
  }, []);

  const dismissPowerToast = useCallback(() => setPowerToast(null), []);

  const saveAndExitToMenu = useCallback(() => {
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
  }, []);

  return {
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
  };
}
