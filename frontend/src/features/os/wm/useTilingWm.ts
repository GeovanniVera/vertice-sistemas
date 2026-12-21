import { useEffect, useRef, useState } from 'react';
import { WmAppId, WmWin, WorkspaceId, WsState } from '../types';

export interface WmAppMeta {
  id: WmAppId;
  title: string;
  color: string;
  desc: string;
}

export const WM_APPS: WmAppMeta[] = [
  { id: 'browser', title: 'Navegador', color: '#38bdf8', desc: 'Índice, IP:puerto y Web' },
  { id: 'term', title: 'Terminal', color: '#22d37f', desc: 'bash · sysadmin' },
  { id: 'sysmon', title: 'Monitor de Sistema', color: '#f59e0b', desc: 'CPU, GPU, RAM y disco' },
  { id: 'net', title: 'Estado de Red', color: '#38bdf8', desc: 'eth0 · enlace e IP' },
  { id: 'files', title: 'Archivos', color: '#c084fc', desc: '/home/sysadmin' },
];

const SINGLETON_APPS = new Set<WmAppId>(['sysmon', 'net', 'files']);

interface UseTilingWmOptions {
  active: boolean;
  overlaysOpen: boolean;
  onCloseOverlays: () => void;
}

/**
 * Manages Hyprland-style workspaces, window focus, monocle mode, launcher, and Alt+keybindings.
 */
export function useTilingWm({ active, overlaysOpen, onCloseOverlays }: UseTilingWmOptions) {
  const [wmWs, setWmWs] = useState<WorkspaceId>(1);
  const nextWinIdRef = useRef(1);
  const [workspaces, setWorkspaces] = useState<Record<WorkspaceId, WsState>>({
    1: { windows: [], focusedId: null, monocle: false },
    2: { windows: [], focusedId: null, monocle: false },
    3: { windows: [], focusedId: null, monocle: false },
    4: { windows: [], focusedId: null, monocle: false },
  });
  const [launcherOpen, setLauncherOpen] = useState(false);
  const [launcherQuery, setLauncherQuery] = useState('');
  const [launcherIdx, setLauncherIdx] = useState(0);
  const launcherInputRef = useRef<HTMLInputElement | null>(null);

  const openApp = (appId: WmAppId) => {
    const app = WM_APPS.find((a) => a.id === appId);
    if (!app) return;

    if (SINGLETON_APPS.has(appId)) {
      for (const wsNum of [1, 2, 3, 4] as const) {
        const existing = workspaces[wsNum].windows.find((w) => w.appId === appId);
        if (existing) {
          setWmWs(wsNum);
          setWorkspaces((prev) => ({
            ...prev,
            [wsNum]: { ...prev[wsNum], focusedId: existing.id },
          }));
          setLauncherOpen(false);
          return;
        }
      }
    }

    setWorkspaces((prev) => {
      const cur = prev[wmWs];
      if (cur.windows.length >= 4) return prev;
      const newWin: WmWin = { id: nextWinIdRef.current++, appId, title: app.title };
      return {
        ...prev,
        [wmWs]: { windows: [...cur.windows, newWin], focusedId: newWin.id, monocle: false },
      };
    });
    setLauncherOpen(false);
  };

  const closeWin = (targetId?: number) => {
    setWorkspaces((prev) => {
      const cur = prev[wmWs];
      const tid = targetId ?? cur.focusedId;
      if (!tid) return prev;
      const idx = cur.windows.findIndex((w) => w.id === tid);
      if (idx === -1) return prev;
      const nextWins = cur.windows.filter((w) => w.id !== tid);
      return {
        ...prev,
        [wmWs]: {
          windows: nextWins,
          focusedId: nextWins.length === 0 ? null : nextWins[Math.max(0, idx - 1)].id,
          monocle: nextWins.length === 0 ? false : cur.monocle,
        },
      };
    });
  };

  const focusWin = (winId: number) => {
    setWorkspaces((prev) => ({ ...prev, [wmWs]: { ...prev[wmWs], focusedId: winId } }));
  };

  const toggleMonocle = (targetId?: number) => {
    setWorkspaces((prev) => {
      const cur = prev[wmWs];
      const fid = targetId ?? cur.focusedId;
      if (!fid) return prev;
      return { ...prev, [wmWs]: { ...cur, focusedId: fid, monocle: !cur.monocle } };
    });
  };

  const moveFocus = (dir: 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown') => {
    setWorkspaces((prev) => {
      const cur = prev[wmWs];
      if (cur.windows.length <= 1) return prev;
      const idx = cur.windows.findIndex((w) => w.id === cur.focusedId);
      const step = dir === 'ArrowRight' || dir === 'ArrowDown' ? 1 : -1;
      const nextIdx = (idx + step + cur.windows.length) % cur.windows.length;
      return { ...prev, [wmWs]: { ...cur, focusedId: cur.windows[nextIdx].id } };
    });
  };

  const openLauncher = () => {
    setLauncherOpen((v) => {
      const next = !v;
      if (next) {
        setLauncherQuery('');
        setLauncherIdx(0);
        setTimeout(() => launcherInputRef.current?.focus(), 10);
      }
      return next;
    });
  };

  const filteredApps = WM_APPS.filter((a) => {
    const q = launcherQuery.trim().toLowerCase();
    return !q || a.title.toLowerCase().includes(q) || a.id.includes(q) || a.desc.toLowerCase().includes(q);
  });

  useEffect(() => {
    const onWmKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && (launcherOpen || overlaysOpen)) {
        e.preventDefault();
        e.stopPropagation();
        setLauncherOpen(false);
        onCloseOverlays();
        return;
      }
      if (!active) return;
      const mod = e.metaKey || e.altKey;
      if (launcherOpen) {
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setLauncherIdx((i) => (filteredApps.length ? (i + 1) % filteredApps.length : 0));
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          setLauncherIdx((i) => (filteredApps.length ? (i - 1 + filteredApps.length) % filteredApps.length : 0));
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          const chosen = filteredApps[launcherIdx] || filteredApps[0];
          if (chosen) openApp(chosen.id);
          return;
        }
      }
      if (mod && (e.code === 'Space' || e.key === ' ')) {
        e.preventDefault();
        openLauncher();
        return;
      }
      if (mod && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
        e.preventDefault();
        moveFocus(e.key as 'ArrowLeft' | 'ArrowRight' | 'ArrowUp' | 'ArrowDown');
        return;
      }
      if (mod && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        toggleMonocle();
        return;
      }
      if (mod && e.key.toLowerCase() === 'q') {
        e.preventDefault();
        closeWin();
        return;
      }
      if (mod && ['1', '2', '3', '4'].includes(e.key)) {
        e.preventDefault();
        setWmWs(Number(e.key) as WorkspaceId);
      }
    };
    window.addEventListener('keydown', onWmKey, true);
    return () => window.removeEventListener('keydown', onWmKey, true);
  });

  return {
    wmWs,
    setWmWs,
    workspaces,
    curWs: workspaces[wmWs],
    launcherOpen,
    setLauncherOpen,
    launcherQuery,
    setLauncherQuery,
    launcherIdx,
    setLauncherIdx,
    launcherInputRef,
    filteredApps,
    openLauncher,
    openApp,
    closeWin,
    focusWin,
    toggleMonocle,
  };
}
