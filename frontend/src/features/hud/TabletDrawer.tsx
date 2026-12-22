import React, { useEffect, useRef, useState } from 'react';
import {
  Battery,
  Bell,
  ChevronLeft,
  Circle,
  FileText,
  Lock,
  Map as MapIcon,
  Radar,
  Square,
} from 'lucide-react';
import {
  Alert,
  BreakerBox,
  DeviceState,
  Faceplate,
  TicketState,
  UpsUnit,
} from '../../types/simulation';
import { TabletAppsView } from './TabletAppsView';

export type TabletAppId = 'home' | 'mapa' | 'alertas' | 'notas' | 'escaner';

interface TabletDrawerProps {
  open: boolean;
  unlocked: boolean;
  activeApp: TabletAppId;
  activeFloor: 'B1' | 'P1' | 'P2' | 'P3';
  devices: Record<string, DeviceState>;
  faceplates: Record<string, Faceplate>;
  upsUnits?: Record<string, UpsUnit>;
  breakerBoxes?: Record<string, BreakerBox>;
  playerPos?: { tx: number; ty: number };
  activeTicket?: TicketState | null;
  alerts?: Alert[];
  onUnlock: () => void;
  onLock: () => void;
  onSelectApp: (app: TabletAppId) => void;
  onClose: () => void;
}

const PIN_TARGET = '1234';
const PIN_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'];

/**
 * Slide-out SysAdmin Tablet with PIN lockscreen, Android-style navigation, and keyboard controls.
 */
export const TabletDrawer: React.FC<TabletDrawerProps> = React.memo(({
  open,
  unlocked,
  activeApp,
  activeFloor,
  devices,
  faceplates,
  upsUnits = {},
  breakerBoxes = {},
  playerPos,
  activeTicket,
  alerts = [],
  onUnlock,
  onLock,
  onSelectApp,
  onClose,
}) => {
  const [pinBuffer, setPinBuffer] = useState('');
  const [pinCursorIdx, setPinCursorIdx] = useState(0);
  const [appCursorIdx, setAppCursorIdx] = useState(0);
  const [navCursorIdx, setNavCursorIdx] = useState<number | null>(null);
  const [lastApp, setLastApp] = useState<TabletAppId>('alertas');
  const [mapFloor, setMapFloor] = useState<'B1' | 'P1' | 'P2' | 'P3'>(activeFloor);
  const bodyRef = useRef<HTMLDivElement | null>(null);
  const notesRef = useRef<HTMLTextAreaElement | null>(null);

  const [notes, setNotes] = useState(() => {
    try {
      return (
        localStorage.getItem('vertice_tablet_notes') ||
        '· Revisar enlace FP-V1:p1 -> PC-VENTAS-01\n· Verificar carga de UPS Sala IDF.'
      );
    } catch {
      return '';
    }
  });

  const handlePinKey = (k: string) => {
    if (k === 'C') {
      setPinBuffer('');
      return;
    }
    if (k === '⌫') {
      setPinBuffer((p) => p.slice(0, -1));
      return;
    }
    if (pinBuffer.length >= 4) return;
    const next = pinBuffer + k;
    if (next.length === 4) {
      if (next === PIN_TARGET) onUnlock();
      setPinBuffer('');
    } else {
      setPinBuffer(next);
    }
  };

  const handleNotesChange = (val: string) => {
    setNotes(val);
    try {
      localStorage.setItem('vertice_tablet_notes', val);
    } catch {
      // ignore storage errors
    }
  };

  const appEntries: Array<{ id: string; label: string; icon: React.ReactNode; onOpen: () => void }> = [
    {
      id: 'mapa',
      label: 'Mapa',
      icon: <MapIcon size={24} color="#38bdf8" />,
      onOpen: () => {
        setMapFloor(activeFloor);
        setLastApp('mapa');
        onSelectApp('mapa');
      },
    },
    {
      id: 'alertas',
      label: 'Alertas',
      icon: <Bell size={24} color="#f59e0b" />,
      onOpen: () => {
        setLastApp('alertas');
        onSelectApp('alertas');
      },
    },
    {
      id: 'notas',
      label: 'Notas',
      icon: <FileText size={24} color="#c084fc" />,
      onOpen: () => {
        setLastApp('notas');
        onSelectApp('notas');
      },
    },
    {
      id: 'escaner',
      label: 'Escáner Red',
      icon: <Radar size={24} color="#22d37f" />,
      onOpen: () => {
        setLastApp('escaner');
        onSelectApp('escaner');
      },
    },
    {
      id: 'lock',
      label: 'Bloquear',
      icon: <Lock size={24} color="#f85149" />,
      onOpen: () => {
        setPinBuffer('');
        onLock();
      },
    },
  ];

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement as HTMLElement | null)?.tagName;
      if (e.key === 'Escape' && tag === 'TEXTAREA') {
        e.preventDefault();
        e.stopPropagation();
        (document.activeElement as HTMLElement)?.blur();
        return;
      }
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (!unlocked) {
        const total = PIN_KEYS.length;
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          e.stopPropagation();
          setPinCursorIdx((i) => (i + 1) % total);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          e.stopPropagation();
          setPinCursorIdx((i) => (i - 1 + total) % total);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          e.stopPropagation();
          setPinCursorIdx((i) => (i + 3) % total);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          e.stopPropagation();
          setPinCursorIdx((i) => (i - 3 + total) % total);
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          handlePinKey(PIN_KEYS[pinCursorIdx]);
        } else if (/^[0-9]$/.test(e.key)) {
          e.preventDefault();
          e.stopPropagation();
          handlePinKey(e.key);
        } else if (e.key === 'Backspace') {
          e.preventDefault();
          e.stopPropagation();
          handlePinKey('⌫');
        }
        return;
      }

      const triggerNavBtn = (idx: number) => {
        if (idx === 0) {
          if (activeApp !== 'home') onSelectApp('home');
          else onClose();
        } else if (idx === 1) {
          onSelectApp('home');
        } else if (idx === 2) {
          onSelectApp(activeApp === 'home' ? lastApp : 'home');
        }
        setNavCursorIdx(null);
      };

      if (navCursorIdx !== null) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          e.stopPropagation();
          setNavCursorIdx((i) => ((i ?? 0) + 2) % 3);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          e.stopPropagation();
          setNavCursorIdx((i) => ((i ?? 0) + 1) % 3);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          e.stopPropagation();
          setNavCursorIdx(null);
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          triggerNavBtn(navCursorIdx);
        } else if (e.key === 'Backspace') {
          e.preventDefault();
          e.stopPropagation();
          triggerNavBtn(0);
        }
        return;
      }

      if (activeApp === 'home') {
        const cols = 2;
        const total = appEntries.length;
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          e.stopPropagation();
          setAppCursorIdx((i) => (i + 1) % total);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          e.stopPropagation();
          setAppCursorIdx((i) => (i - 1 + total) % total);
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          e.stopPropagation();
          if (appCursorIdx + cols < total) setAppCursorIdx(appCursorIdx + cols);
          else setNavCursorIdx(1);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          e.stopPropagation();
          if (appCursorIdx - cols >= 0) setAppCursorIdx(appCursorIdx - cols);
        } else if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          appEntries[appCursorIdx]?.onOpen();
        }
        return;
      }

      if (activeApp === 'mapa' && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) {
        e.preventDefault();
        e.stopPropagation();
        const floors: Array<'B1' | 'P1' | 'P2' | 'P3'> = ['B1', 'P1', 'P2', 'P3'];
        const idx = floors.indexOf(mapFloor);
        setMapFloor(floors[(idx + (e.key === 'ArrowRight' ? 1 : 3)) % floors.length]);
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        if (bodyRef.current && bodyRef.current.scrollTop + bodyRef.current.clientHeight < bodyRef.current.scrollHeight - 4) {
          bodyRef.current.scrollBy({ top: 48, behavior: 'smooth' });
        } else {
          setNavCursorIdx(0);
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        bodyRef.current?.scrollBy({ top: -48, behavior: 'smooth' });
      } else if (activeApp === 'notas' && (e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        e.stopPropagation();
        notesRef.current?.focus();
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        e.stopPropagation();
        onSelectApp('home');
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  });

  const title = !unlocked
    ? 'TABLET BLOQUEADA'
    : activeApp === 'home'
      ? 'APPS · VÉRTICE TI'
      : activeApp === 'mapa'
        ? `APP · MAPA ${mapFloor}`
        : activeApp === 'alertas'
          ? 'APP · ALERTAS'
          : activeApp === 'notas'
            ? 'APP · NOTAS Y T568B'
            : `APP · ESCÁNER (${activeFloor})`;

  return (
    <aside className={`vhud-drawer${open ? ' open' : ''}`} aria-label="Tablet del SysAdmin">
      <div className="vhud-tab-statusbar">
        <span>VÉRTICE OS · TI</span>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
          <span>100%</span>
          <Battery size={12} color="#22d37f" />
        </span>
      </div>

      <header className="vhud-drawer-head">
        <span>{title}</span>
      </header>

      <div className="vhud-drawer-body" ref={bodyRef}>
        {!unlocked ? (
          <div className="vhud-pin-wrap">
            <div style={{ font: '700 13px/1 monospace', color: 'var(--vh-ink)' }}>Ingresa tu PIN</div>
            <div style={{ font: '400 10.5px/1 monospace', color: 'var(--vh-muted)' }}>PIN: 1234</div>
            <div className="vhud-pin-dots">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className={`vhud-pin-dot${i < pinBuffer.length ? ' filled' : ''}`} />
              ))}
            </div>
            <div className="vhud-pin-pad">
              {PIN_KEYS.map((k, idx) => (
                <button
                  key={k}
                  type="button"
                  className={`vhud-pin-key${idx === pinCursorIdx ? ' cursor' : ''}`}
                  onClick={() => {
                    setPinCursorIdx(idx);
                    handlePinKey(k);
                  }}
                >
                  {k}
                </button>
              ))}
            </div>
          </div>
        ) : activeApp === 'home' ? (
          <div className="vhud-app-grid">
            {appEntries.map((app, idx) => (
              <button
                key={app.id}
                type="button"
                className={`vhud-app-tile${idx === appCursorIdx ? ' cursor' : ''}`}
                onClick={() => {
                  setAppCursorIdx(idx);
                  app.onOpen();
                }}
              >
                {app.icon}
                <span>{app.label}</span>
              </button>
            ))}
          </div>
        ) : (
          <TabletAppsView
            activeApp={activeApp}
            activeFloor={activeFloor}
            mapFloor={mapFloor}
            onSelectMapFloor={setMapFloor}
            devices={devices}
            faceplates={faceplates}
            upsUnits={upsUnits}
            breakerBoxes={breakerBoxes}
            playerPos={playerPos}
            activeTicket={activeTicket}
            alerts={alerts}
            notes={notes}
            notesRef={notesRef}
            onNotesChange={handleNotesChange}
          />
        )}
      </div>

      {unlocked && (
        <nav className="vhud-android-nav" aria-label="Navegación Android">
          <button
            type="button"
            className={`vhud-android-btn${navCursorIdx === 0 ? ' cursor' : ''}`}
            title="Atrás"
            aria-label="Atrás"
            onClick={() => {
              setNavCursorIdx(null);
              if (activeApp !== 'home') onSelectApp('home');
              else onClose();
            }}
          >
            <ChevronLeft size={18} />
          </button>
          <button
            type="button"
            className={`vhud-android-btn${navCursorIdx === 1 ? ' cursor' : ''}`}
            title="Inicio"
            aria-label="Inicio"
            onClick={() => {
              setNavCursorIdx(null);
              onSelectApp('home');
            }}
          >
            <Circle size={15} />
          </button>
          <button
            type="button"
            className={`vhud-android-btn${navCursorIdx === 2 ? ' cursor' : ''}`}
            title="Recientes"
            aria-label="Recientes"
            onClick={() => {
              setNavCursorIdx(null);
              onSelectApp(activeApp === 'home' ? lastApp : 'home');
            }}
          >
            <Square size={14} />
          </button>
        </nav>
      )}
    </aside>
  );
});
