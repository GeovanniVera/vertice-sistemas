import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Faceplate } from '../../types/simulation';
import './FaceplatePunchDownView.css';

interface WireDef {
  id: string;
  name: string;
  css: string;
}

const WIRES: WireDef[] = [
  { id: 'wo', name: 'Blanco/Naranja', css: 'fp-wire-wo' },
  { id: 'o', name: 'Naranja', css: 'fp-wire-o' },
  { id: 'wg', name: 'Blanco/Verde', css: 'fp-wire-wg' },
  { id: 'bl', name: 'Azul', css: 'fp-wire-bl' },
  { id: 'wbl', name: 'Blanco/Azul', css: 'fp-wire-wbl' },
  { id: 'g', name: 'Verde', css: 'fp-wire-g' },
  { id: 'wbr', name: 'Blanco/Café', css: 'fp-wire-wbr' },
  { id: 'br', name: 'Café', css: 'fp-wire-br' },
];

const WIRE_MAP: Record<string, WireDef> = Object.fromEntries(WIRES.map((w) => [w.id, w]));
// Orden fijo distinto a T568B y T568A para que no coincida 1:1 con P1..P8
const FIXED_WIRE_ORDER: string[] = ['bl', 'wbl', 'o', 'wo', 'br', 'wbr', 'g', 'wg'];

const STANDARDS: Record<'T568B' | 'T568A', string[]> = {
  T568B: ['wo', 'o', 'wg', 'bl', 'wbl', 'g', 'wbr', 'br'],
  T568A: ['wg', 'g', 'wo', 'bl', 'wbl', 'o', 'wbr', 'br'],
};

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

interface FaceplatePunchDownViewProps {
  mode?: 'install' | 'dismantle';
  faceplate: Faceplate;
  faceplates?: Record<string, Faceplate>;
  onInstall: (wiringStandard: 'T568B' | 'T568A', pins: string[]) => void;
  onUninstall?: () => void;
  onUnpullCable?: () => void;
  onClose: () => void;
}

export const FaceplatePunchDownView: React.FC<FaceplatePunchDownViewProps> = ({
  mode = 'install',
  faceplate,
  faceplates,
  onInstall,
  onUninstall,
  onUnpullCable,
  onClose,
}) => {
  const isDismantle = mode === 'dismantle';
  const installedStd: 'T568B' | 'T568A' =
    faceplate.wiringStandard?.toUpperCase() === 'T568A' ? 'T568A' : 'T568B';
  const [targetStd, setTargetStd] = useState<'T568B' | 'T568A'>(installedStd);
  const [slots, setSlots] = useState<(string | null)[]>(() =>
    isDismantle ? [...STANDARDS[installedStd]] : [null, null, null, null, null, null, null, null]
  );
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [pinResults, setPinResults] = useState<('ok' | 'err')[] | null>(null);
  const [isPunching, setIsPunching] = useState(false);
  const [impactIdx, setImpactIdx] = useState<number>(-1);
  const [snapIdx, setSnapIdx] = useState<number>(-1);
  const [focusSide, setFocusSide] = useState<'left' | 'right' | 'action'>(() => (isDismantle ? 'right' : 'left'));
  const [focusIdx, setFocusIdx] = useState<number>(0);
  const [isSuccess, setIsSuccess] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [diagnostic, setDiagnostic] = useState<{ type: 'neutral' | 'error' | 'success'; text: string }>(() =>
    isDismantle
      ? {
          type: 'neutral',
          text: 'Haz clic o presiona [1–8] en cada pin ocupado para desconectar los 8 hilos y retirar el Faceplate.',
        }
      : {
          type: 'neutral',
          text: '1er clic en un hilo izquierdo · 2do clic (o [1–8]) en un pin derecho · 3er clic en el pin para desconectar.',
        }
  );

  const peerFaceplate = useMemo(() => {
    if (!faceplates) return null;
    for (const pt of Object.values(faceplate.ports || {})) {
      if (pt.trunkFaceplateId && faceplates[pt.trunkFaceplateId]) {
        return faceplates[pt.trunkFaceplateId];
      }
    }
    return (
      Object.values(faceplates).find((other) =>
        other.faceplateId !== faceplate.faceplateId &&
        Object.values(other.ports || {}).some((pt) => pt.trunkFaceplateId === faceplate.faceplateId)
      ) || null
    );
  }, [faceplate, faceplates]);

  const triggerPinSnap = useCallback((idx: number) => {
    setSnapIdx(idx);
    setTimeout(() => {
      setSnapIdx((prev) => (prev === idx ? -1 : prev));
    }, 180);
  }, []);

  const handleReset = useCallback(() => {
    if (isDismantle || isPunching) return;
    setSlots([null, null, null, null, null, null, null, null]);
    setSelectedWireId(null);
    setPinResults(null);
    setIsSuccess(false);
    setDiagnostic({
      type: 'neutral',
      text: `Pines reiniciados. Conecta los 8 hilos en orden ${targetStd} y presiona Ponchar (Herramienta).`,
    });
  }, [isDismantle, isPunching, targetStd]);

  const handleSlotClick = useCallback(
    (slotIdx: number) => {
      if (isPunching || isSuccess) return;

      // 2nd click: connect selected left wire to this right pin
      if (!isDismantle && selectedWireId) {
        const nextCount = slots.filter(Boolean).length + (slots[slotIdx] ? 0 : 1);
        setSlots((prev) => {
          const next = [...prev];
          const prevIdx = next.indexOf(selectedWireId);
          if (prevIdx !== -1) next[prevIdx] = null;
          next[slotIdx] = selectedWireId;
          return next;
        });
        triggerPinSnap(slotIdx);
        setSelectedWireId(null);
        setPinResults(null);
        setFocusSide(nextCount === 8 ? 'action' : 'left');
        setDiagnostic({
          type: 'neutral',
          text:
            nextCount === 8
              ? '8/8 pines conectados. Presiona [E] / Enter para Ponchar (Herramienta).'
              : `Pin P${slotIdx + 1} conectado. Sigue conectando o haz clic en un pin ocupado para desconectarlo.`,
        });
        return;
      }

      // 3rd click (or dismantle click): disconnect wire from the right pin
      if (slots[slotIdx]) {
        const next = [...slots];
        next[slotIdx] = null;
        const remaining = next.filter(Boolean).length;
        setSlots(next);
        triggerPinSnap(slotIdx);
        setPinResults(null);
        if (isDismantle) {
          if (remaining === 0) setFocusSide('action');
          setDiagnostic(
            remaining === 0
              ? {
                  type: 'success',
                  text: 'Todos los hilos desconectados. Presiona [E] / Enter para Desmontar Faceplate.',
                }
              : {
                  type: 'neutral',
                  text: `Pin P${slotIdx + 1} desconectado. Faltan ${remaining} hilos por desconectar del bloque IDC.`,
                }
          );
        } else {
          setDiagnostic({
            type: 'neutral',
            text: `Pin P${slotIdx + 1} desconectado. Selecciona otro hilo a la izquierda para conectarlo.`,
          });
        }
      }
    },
    [isPunching, isSuccess, isDismantle, selectedWireId, slots, triggerPinSnap]
  );

  const isWirePlaced = (wireId: string) => slots.includes(wireId);
  const filledCount = slots.filter(Boolean).length;
  const availableCount = WIRES.length - filledCount;
  const canTriggerAction = isDismantle ? filledCount === 0 : !isPunching;

  const performPunchDown = useCallback(async () => {
    if (isPunching || isSuccess || isDismantle) return;
    const emptyPins: number[] = [];
    slots.forEach((v, idx) => {
      if (!v) emptyPins.push(idx + 1);
    });
    if (emptyPins.length > 0) {
      setDiagnostic({
        type: 'error',
        text: `Faltan hilos por conectar en los pines ${emptyPins.join(', ')}. Completa los 8 canales antes de ponchar.`,
      });
      return;
    }

    setIsPunching(true);
    setSelectedWireId(null);

    for (let i = 0; i < 8; i++) {
      setImpactIdx(i);
      await wait(70);
    }
    await wait(160);
    setImpactIdx(-1);

    const targetSeq = STANDARDS[targetStd];
    const otherStd = targetStd === 'T568B' ? 'T568A' : 'T568B';
    const otherSeq = STANDARDS[otherStd];

    const results: ('ok' | 'err')[] = slots.map((wireId, idx) => (wireId === targetSeq[idx] ? 'ok' : 'err'));
    const errorPins: number[] = [];
    results.forEach((res, idx) => {
      if (res === 'err') errorPins.push(idx + 1);
    });
    const matchesOtherStd = slots.every((wireId, idx) => wireId === otherSeq[idx]);

    setPinResults(results);
    setIsPunching(false);

    if (errorPins.length === 0) {
      setIsSuccess(true);
      setFocusSide('action');
      setDiagnostic({
        type: 'success',
        text: `PONCHADO EXITOSO · Enlace Cat6 listo. Presiona [E] / Enter para Instalar Faceplate.`,
      });
    } else {
      setFocusSide('right');
      setFocusIdx(errorPins[0] - 1);
      if (matchesOtherStd) {
        setDiagnostic({
          type: 'error',
          text: `Detectaste estándar ${otherStd}, pero el objetivo es ${targetStd}. Desconecta y corrige los pines ${errorPins.join(', ')}.`,
        });
      } else {
        setDiagnostic({
          type: 'error',
          text: `Error en ${errorPins.length === 1 ? 'pin' : 'pines'} ${errorPins.join(', ')}: orden incorrecto para ${targetStd}. Haz clic o [E] en los pines erróneos para desconectarlos.`,
        });
      }
    }
  }, [isPunching, isSuccess, isDismantle, slots, targetStd]);

  const triggerPrimaryFooterAction = useCallback(() => {
    if (isDismantle) {
      if (filledCount === 0) onUninstall?.();
      return;
    }
    if (isSuccess) {
      onInstall(targetStd, slots.map((s) => s || ''));
      return;
    }
    if (!isPunching) {
      void performPunchDown();
    }
  }, [isDismantle, filledCount, isSuccess, isPunching, targetStd, slots, onInstall, onUninstall, performPunchDown]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (guideOpen) setGuideOpen(false);
        else if (selectedWireId) {
          setSelectedWireId(null);
          setFocusSide('left');
        } else onClose();
      } else if (k === 'g') {
        e.preventDefault();
        setGuideOpen((prev) => !prev);
      } else if (k === 'r' && !isDismantle) {
        e.preventDefault();
        handleReset();
      } else if (e.key >= '1' && e.key <= '8') {
        e.preventDefault();
        const idx = Number(e.key) - 1;
        setFocusSide('right');
        setFocusIdx(idx);
        handleSlotClick(idx);
      } else if (e.key === 'ArrowUp' || k === 'w') {
        e.preventDefault();
        if (focusSide === 'action') {
          setFocusSide('right');
          setFocusIdx(7);
        } else {
          setFocusIdx((prev) => (prev + 7) % 8);
        }
      } else if (e.key === 'ArrowDown' || k === 's') {
        e.preventDefault();
        if (focusSide === 'action') {
          setFocusSide(isDismantle ? 'right' : 'left');
          setFocusIdx(0);
        } else if (focusIdx === 7 && canTriggerAction) {
          setFocusSide('action');
        } else {
          setFocusIdx((prev) => (prev + 1) % 8);
        }
      } else if (e.key === 'ArrowLeft' || k === 'a') {
        if (!isDismantle) {
          e.preventDefault();
          setFocusSide('left');
        }
      } else if (e.key === 'ArrowRight' || k === 'd') {
        e.preventDefault();
        setFocusSide('right');
      } else if (e.key === 'Tab') {
        if (canTriggerAction) {
          e.preventDefault();
          setFocusSide((prev) => (prev === 'action' ? (isDismantle ? 'right' : 'left') : 'action'));
        }
      } else if (e.key === 'Enter' || e.key === ' ' || k === 'e') {
        e.preventDefault();
        if (focusSide === 'action') {
          triggerPrimaryFooterAction();
        } else if (focusSide === 'left' && !isDismantle) {
          const wireId = FIXED_WIRE_ORDER[focusIdx];
          if (!wireId || isPunching || isSuccess || slots.includes(wireId)) return;
          if (selectedWireId === wireId) {
            setSelectedWireId(null);
          } else {
            setSelectedWireId(wireId);
            setFocusSide('right');
          }
        } else {
          handleSlotClick(focusIdx);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    guideOpen,
    selectedWireId,
    isDismantle,
    isPunching,
    isSuccess,
    focusSide,
    focusIdx,
    slots,
    canTriggerAction,
    handleReset,
    handleSlotClick,
    triggerPrimaryFooterAction,
    onClose,
  ]);

  const peerStd = peerFaceplate?.wiringStandard?.toUpperCase();
  const activeWire = selectedWireId ? WIRE_MAP[selectedWireId] : null;

  return (
    <div className={`fp-punch-backdrop ${isDismantle ? 'is-dismantle' : ''}`} onClick={(e) => e.stopPropagation()}>
      <div className="fp-punch-main">
        <header className="fp-punch-topbar">
          <div className="fp-punch-topbar-left">
            <span className="fp-punch-badge" />
            <h1 className="fp-punch-title">
              {isDismantle ? `DESMONTAJE · JACK RJ45 (${faceplate.label})` : `PONCHADO · JACK RJ45 (${faceplate.label})`}
            </h1>
            {isDismantle ? (
              <span className={`fp-punch-std-badge std-${installedStd.toLowerCase()}`}>
                Estándar: {installedStd}
              </span>
            ) : (
              <div className="fp-punch-std-selector" role="group" aria-label="Estándar objetivo">
                <button
                  type="button"
                  className={`fp-punch-std-btn std-t568b ${targetStd === 'T568B' ? 'active' : ''}`}
                  onClick={() => {
                    if (isPunching || targetStd === 'T568B') return;
                    setTargetStd('T568B');
                    setPinResults(null);
                    setIsSuccess(false);
                    setDiagnostic({ type: 'neutral', text: 'Estándar objetivo cambiado a T568B.' });
                  }}
                >
                  T568B
                </button>
                <button
                  type="button"
                  className={`fp-punch-std-btn std-t568a ${targetStd === 'T568A' ? 'active' : ''}`}
                  onClick={() => {
                    if (isPunching || targetStd === 'T568A') return;
                    setTargetStd('T568A');
                    setPinResults(null);
                    setIsSuccess(false);
                    setDiagnostic({ type: 'neutral', text: 'Estándar objetivo cambiado a T568A.' });
                  }}
                >
                  T568A
                </button>
              </div>
            )}
            {activeWire && (
              <span className="fp-active-wire-pill">
                <span className={`fp-active-wire-swatch ${activeWire.css}`} />
                Hilo: {activeWire.name} → elige P1–P8
              </span>
            )}
          </div>

          <div className="fp-punch-actions">
            <button
              type="button"
              className={`fp-pbtn fp-pbtn-guide ${guideOpen ? 'active' : ''}`}
              onClick={() => setGuideOpen((prev) => !prev)}
            >
              Guía [G]
            </button>
            {!isDismantle && (
              <button
                type="button"
                className="fp-pbtn"
                disabled={isPunching}
                onClick={handleReset}
              >
                Reiniciar [R]
              </button>
            )}
            <button type="button" className="fp-pbtn fp-pbtn-icon" title="Cerrar [Esc]" onClick={onClose}>
              ✕
            </button>
          </div>
        </header>

        <main className="fp-punch-workspace">
          <section className="fp-punch-panel">
            <div className="fp-punch-panel-head">
              <span>Cable UTP Cat6 · 8 Hilos</span>
              <span className="fp-punch-panel-sub">
                {isDismantle ? `${availableCount} desconectados` : `${availableCount} disponibles`}
              </span>
            </div>
            <div className="fp-cable-stage">
              <div className="fp-cable-assembly">
                <div className="fp-cable-jacket-wrap">
                  <div className="fp-cable-jacket">
                    <span className="fp-cable-jacket-text">CAT6 UTP · 23AWG · VÉRTICE</span>
                  </div>
                </div>
                <div className="fp-cable-cut" />
                <div className="fp-wire-pool">
                  {FIXED_WIRE_ORDER.map((wireId, idx) => {
                    const w = WIRE_MAP[wireId];
                    const placed = isWirePlaced(wireId);
                    const selected = selectedWireId === wireId;
                    const focused = !isDismantle && focusSide === 'left' && focusIdx === idx;
                    return (
                      <div
                        key={w.id}
                        className={`fp-wire-item ${placed ? 'placed' : ''} ${selected ? 'selected' : ''} ${focused ? 'kbd-focus' : ''}`}
                        onClick={() => {
                          if (isDismantle || isPunching || isSuccess || placed) return;
                          setFocusSide('left');
                          setFocusIdx(idx);
                          setSelectedWireId(selected ? null : w.id);
                          if (!selected) setFocusSide('right');
                        }}
                      >
                        <div className={`fp-wire-conductor ${w.css}`} />
                        <div className="fp-wire-meta">
                          <span className="fp-wire-name">{w.name}</span>
                          <span className="fp-wire-hint">
                            {placed
                              ? `Conectado en P${slots.indexOf(w.id) + 1}`
                              : selected
                                ? 'Seleccionado · clic o [1–8]'
                                : isDismantle
                                  ? 'Desconectado'
                                  : 'Clic para seleccionar'}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
              <div className="fp-pool-tip">
                {isDismantle
                  ? 'Teclas ↑↓ / [1–8] + [E] / Enter o clic para desconectar los 8 hilos.'
                  : 'Clic o ↑↓←→ + [E] / Enter: selecciona hilo izq → conecta en P1–P8 · [1–8] acceso directo.'}
              </div>
            </div>
          </section>

          <section className="fp-punch-panel">
            <div className="fp-punch-panel-head">
              <span>Jack RJ45 Keystone · Bloque IDC</span>
              <span className="fp-punch-panel-sub">
                {peerFaceplate
                  ? `Par: ${peerFaceplate.label} (${peerFaceplate.status === 'INSTALLED' ? (peerStd || 'T568B') : 'Sin ponchar'}) · `
                  : ''}
                {filledCount}/8
              </span>
            </div>
            <div className="fp-jack-stage">
              <div className="fp-jack-assembly">
                <div className={`fp-idc-block ${isPunching ? 'punching' : ''}`}>
                  <div className="fp-punch-tool-bar" />
                  {slots.map((wireId, i) => {
                    const w = wireId ? WIRE_MAP[wireId] : null;
                    const result = pinResults ? pinResults[i] : null;
                    const statusClass = result === 'ok' ? 'pin-correct' : result === 'err' ? 'pin-error' : '';
                    const impactClass = impactIdx === i ? 'impact-flash' : '';
                    const snapClass = snapIdx === i ? 'pin-snap' : '';
                    const readyClass = !isDismantle && selectedWireId && !w ? 'awaiting-click' : '';
                    const focusedClass = focusSide === 'right' && focusIdx === i ? 'kbd-focus' : '';
                    return (
                      <div
                        key={i}
                        className={`fp-idc-slot ${statusClass} ${impactClass} ${snapClass} ${readyClass} ${focusedClass}`}
                        onClick={() => {
                          setFocusSide('right');
                          setFocusIdx(i);
                          handleSlotClick(i);
                        }}
                      >
                        <span className="fp-pin-num">P{i + 1}</span>
                        <span className="fp-idc-blade" aria-hidden="true" />
                        <div className="fp-slot-wire-channel">
                          {w ? (
                            <>
                              <div className={`fp-slot-placed-wire ${w.css}`} />
                              <span className="fp-slot-wire-name">{w.name}</span>
                            </>
                          ) : (
                            <span className="fp-slot-empty-text">
                              {!isDismantle && selectedWireId ? `Clic o [${i + 1}] para conectar` : 'Canal vacío'}
                            </span>
                          )}
                        </div>
                        {result === 'ok' ? (
                          <span className="fp-slot-status-badge ok">OK</span>
                        ) : result === 'err' ? (
                          <span className="fp-slot-status-badge err">Error</span>
                        ) : w ? (
                          <span className="fp-slot-disconnect-hint">Soltar [{i + 1}]</span>
                        ) : (
                          <span />
                        )}
                      </div>
                    );
                  })}
                </div>
                <div className="fp-cable-cut" />
                <div className="fp-cable-jacket-wrap">
                  <div className="fp-cable-jacket fp-jack-bar">
                    <span className="fp-cable-jacket-text">JACK RJ45 · {targetStd} · IDC</span>
                  </div>
                </div>
              </div>

              <div className={`fp-diagnostic-box ${diagnostic.type}`}>{diagnostic.text}</div>
            </div>
          </section>
        </main>

        <footer className="fp-punch-action-bar">
          <div className="fp-punch-action-left">
            <span className="fp-footer-hint">
              {isDismantle
                ? `Cables restantes: ${filledCount} / 8`
                : `Pines conectados: ${filledCount} / 8`}
            </span>
          </div>

          <div className="fp-punch-action-right">
            {isDismantle ? (
              <button
                type="button"
                className={`fp-pbtn fp-pbtn-danger ${filledCount === 0 ? 'fp-btn-ready-pulse' : ''} ${focusSide === 'action' ? 'kbd-focus' : ''}`}
                disabled={filledCount > 0}
                onClick={() => onUninstall?.()}
              >
                Desmontar Faceplate (Recuperar placa)
              </button>
            ) : (
              <>
                {isSuccess && (
                  <button
                    type="button"
                    className={`fp-pbtn fp-pbtn-success fp-btn-ready-pulse ${focusSide === 'action' ? 'kbd-focus' : ''}`}
                    onClick={() => onInstall(targetStd, slots.map((s) => s || ''))}
                  >
                    Instalar Faceplate
                  </button>
                )}
                {!isSuccess && (
                  <button
                    type="button"
                    className={`fp-pbtn fp-pbtn-primary ${focusSide === 'action' ? 'kbd-focus' : ''}`}
                    disabled={isPunching}
                    onClick={performPunchDown}
                  >
                    Ponchar (Herramienta)
                  </button>
                )}
              </>
            )}
          </div>
        </footer>
      </div>

      <aside className={`fp-guide-drawer ${guideOpen ? 'open' : ''}`} aria-hidden={!guideOpen}>
        <div className="fp-guide-drawer-inner">
          <div className="fp-guide-head">
            <h2 className="fp-guide-title">GUÍA EIA/TIA 568</h2>
            <button type="button" className="fp-pbtn fp-pbtn-icon" onClick={() => setGuideOpen(false)}>
              ✕
            </button>
          </div>
          <div className="fp-guide-body-drawer">
            {(['T568B', 'T568A'] as const).map((std) => {
              const isTarget = targetStd === std;
              return (
                <div key={std} className={`fp-guide-col ${isTarget ? 'target-std' : ''}`}>
                  <h3>
                    <span>Estándar {std}</span>
                    {isTarget && <span className="fp-guide-tag">Objetivo</span>}
                  </h3>
                  {STANDARDS[std].map((wireId, idx) => {
                    const w = WIRE_MAP[wireId];
                    return (
                      <div key={wireId} className="fp-guide-row">
                        <span className="fp-guide-pin">P{idx + 1}</span>
                        <span className={`fp-guide-swatch ${w.css}`} />
                        <span>{w.name}</span>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        </div>
      </aside>
    </div>
  );
};
