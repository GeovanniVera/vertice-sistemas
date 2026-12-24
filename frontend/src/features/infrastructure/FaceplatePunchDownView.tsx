import React, { useEffect, useState } from 'react';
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

const STANDARDS: Record<'T568B' | 'T568A', string[]> = {
  T568B: ['wo', 'o', 'wg', 'bl', 'wbl', 'g', 'wbr', 'br'],
  T568A: ['wg', 'g', 'wo', 'bl', 'wbl', 'o', 'wbr', 'br'],
};

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

interface FaceplatePunchDownViewProps {
  faceplate: Faceplate;
  onInstall: (wiringStandard: 'T568B' | 'T568A', pins: string[]) => void;
  onUnpullCable: () => void;
  onClose: () => void;
}

export const FaceplatePunchDownView: React.FC<FaceplatePunchDownViewProps> = ({
  faceplate,
  onInstall,
  onUnpullCable,
  onClose,
}) => {
  const [targetStd, setTargetStd] = useState<'T568B' | 'T568A'>('T568B');
  const [poolOrder, setPoolOrder] = useState<string[]>(() => shuffleArray(WIRES.map((w) => w.id)));
  const [slots, setSlots] = useState<(string | null)[]>([null, null, null, null, null, null, null, null]);
  const [selectedWireId, setSelectedWireId] = useState<string | null>(null);
  const [pinResults, setPinResults] = useState<('ok' | 'err')[] | null>(null);
  const [isPunching, setIsPunching] = useState(false);
  const [impactIdx, setImpactIdx] = useState<number>(-1);
  const [isSuccess, setIsSuccess] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [dragPayload, setDragPayload] = useState<{ from: 'pool' | 'slot'; wireId: string; slotIdx: number | null } | null>(null);
  const [diagnostic, setDiagnostic] = useState<{ type: 'neutral' | 'error' | 'success'; text: string }>({
    type: 'neutral',
    text: 'Coloca los 8 hilos en el orden correcto según el estándar seleccionado y presiona Ponchar (Herramienta).',
  });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (guideOpen) setGuideOpen(false);
        else if (selectedWireId) setSelectedWireId(null);
        else onClose();
      } else if (e.key.toLowerCase() === 'g') {
        e.preventDefault();
        setGuideOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [guideOpen, selectedWireId, onClose]);

  const isWirePlaced = (wireId: string) => slots.includes(wireId);
  const filledCount = slots.filter(Boolean).length;
  const availableCount = WIRES.length - filledCount;

  const placeWireInSlot = (wireId: string, targetSlotIdx: number, fromSlotIdx: number | null = null) => {
    if (isPunching || isSuccess) return;
    setSlots((prev) => {
      const next = [...prev];
      const existingInTarget = next[targetSlotIdx];
      if (fromSlotIdx !== null && fromSlotIdx !== targetSlotIdx) {
        next[targetSlotIdx] = wireId;
        next[fromSlotIdx] = existingInTarget;
      } else {
        const prevIdx = next.indexOf(wireId);
        if (prevIdx !== -1) next[prevIdx] = null;
        next[targetSlotIdx] = wireId;
      }
      return next;
    });
    setSelectedWireId(null);
    setPinResults(null);
    setDiagnostic({
      type: 'neutral',
      text: 'Ajusta los 8 hilos y presiona Ponchar (Herramienta) para validar el enlace.',
    });
  };

  const handleSlotClick = (slotIdx: number) => {
    if (isPunching || isSuccess) return;
    if (selectedWireId) {
      placeWireInSlot(selectedWireId, slotIdx, null);
      return;
    }
    if (slots[slotIdx]) {
      setSlots((prev) => {
        const next = [...prev];
        next[slotIdx] = null;
        return next;
      });
      setPinResults(null);
      setDiagnostic({
        type: 'neutral',
        text: 'Hilo devuelto al cable. Selecciona otro hilo o arrástralo al canal IDC.',
      });
    }
  };

  const performPunchDown = async () => {
    if (isPunching || isSuccess) return;
    const emptyPins: number[] = [];
    slots.forEach((v, idx) => {
      if (!v) emptyPins.push(idx + 1);
    });
    if (emptyPins.length > 0) {
      setDiagnostic({
        type: 'error',
        text: `Faltan hilos por colocar en los pines ${emptyPins.join(', ')}. Completa los 8 canales antes de ponchar.`,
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
      setDiagnostic({
        type: 'success',
        text: `PONCHADO EXITOSO · Enlace Cat6 listo para certificación. Configuración ${targetStd} verificada en los 8 pines.`,
      });
    } else if (matchesOtherStd) {
      setDiagnostic({
        type: 'error',
        text: `Detectaste estándar ${otherStd}, pero el objetivo es ${targetStd}. Intercambia los pares naranja y verde (pines ${errorPins.join(', ')}).`,
      });
    } else {
      setDiagnostic({
        type: 'error',
        text: `Error en ${errorPins.length === 1 ? 'pin' : 'pines'} ${errorPins.join(', ')}: orden incorrecto para ${targetStd}. Ajusta los hilos marcados y vuelve a ponchar.`,
      });
    }
  };

  return (
    <div className="fp-punch-backdrop" onClick={(e) => e.stopPropagation()}>
      <header className="fp-punch-topbar">
        <div className="fp-punch-topbar-left">
          <span className="fp-punch-badge" />
          <h1 className="fp-punch-title">
            PONCHADO · JACK RJ45 ({faceplate.label})
          </h1>
          <div className="fp-punch-std-selector" role="group" aria-label="Estándar objetivo">
            <button
              type="button"
              className={`fp-punch-std-btn ${targetStd === 'T568B' ? 'active' : ''}`}
              onClick={() => {
                if (isPunching || targetStd === 'T568B') return;
                setTargetStd('T568B');
                setPinResults(null);
                setIsSuccess(false);
                setDiagnostic({ type: 'neutral', text: 'Estándar objetivo cambiado a T568B. Verifica el orden antes de ponchar.' });
              }}
            >
              T568B
            </button>
            <button
              type="button"
              className={`fp-punch-std-btn ${targetStd === 'T568A' ? 'active' : ''}`}
              onClick={() => {
                if (isPunching || targetStd === 'T568A') return;
                setTargetStd('T568A');
                setPinResults(null);
                setIsSuccess(false);
                setDiagnostic({ type: 'neutral', text: 'Estándar objetivo cambiado a T568A. Verifica el orden antes de ponchar.' });
              }}
            >
              T568A
            </button>
          </div>
        </div>

        <div className="fp-punch-actions">
          <button type="button" className="fp-pbtn fp-pbtn-guide" onClick={() => setGuideOpen(true)}>
            Guía [G]
          </button>
          <button
            type="button"
            className="fp-pbtn"
            disabled={isPunching}
            onClick={() => {
              setPoolOrder(shuffleArray(WIRES.map((w) => w.id)));
              setSlots([null, null, null, null, null, null, null, null]);
              setSelectedWireId(null);
              setPinResults(null);
              setIsSuccess(false);
              setDiagnostic({ type: 'neutral', text: `Coloca los 8 hilos en el orden correcto según ${targetStd} y presiona Ponchar (Herramienta).` });
            }}
          >
            Reiniciar
          </button>
          <button type="button" className="fp-pbtn fp-pbtn-icon" title="Cerrar" onClick={onClose}>
            ✕
          </button>
        </div>
      </header>

      <main className="fp-punch-workspace">
        <section className="fp-punch-panel">
          <div className="fp-punch-panel-head">
            <span>Cable UTP Cat6 · 8 Hilos</span>
            <span className="fp-punch-panel-sub">{availableCount} disponibles</span>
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
                {poolOrder.map((wireId) => {
                  const w = WIRE_MAP[wireId];
                  const placed = isWirePlaced(wireId);
                  const selected = selectedWireId === wireId;
                  return (
                    <div
                      key={w.id}
                      className={`fp-wire-item ${placed ? 'placed' : ''} ${selected ? 'selected' : ''}`}
                      draggable={!placed && !isPunching && !isSuccess}
                      onClick={() => {
                        if (isPunching || isSuccess || placed) return;
                        setSelectedWireId(selected ? null : w.id);
                      }}
                      onDragStart={(e) => {
                        if (placed || isPunching || isSuccess) {
                          e.preventDefault();
                          return;
                        }
                        setDragPayload({ from: 'pool', wireId: w.id, slotIdx: null });
                        setSelectedWireId(w.id);
                        try {
                          e.dataTransfer.setData('text/plain', w.id);
                        } catch {
                          // ignore
                        }
                      }}
                    >
                      <div className={`fp-wire-conductor ${w.css}`} />
                      <div className="fp-wire-meta">
                        <span className="fp-wire-name">{w.name}</span>
                        <span className="fp-wire-hint">
                          {placed
                            ? `Colocado en pin ${slots.indexOf(w.id) + 1}`
                            : selected
                              ? 'Seleccionado · elige pin'
                              : 'Clic o arrastra'}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="fp-pool-tip">
              Haz clic en un hilo y luego en un pin (1–8), o arrástralo directamente al canal IDC.
            </div>
          </div>
        </section>

        <section className="fp-punch-panel">
          <div className="fp-punch-panel-head">
            <span>Jack RJ45 Keystone · Bloque IDC</span>
            <span className="fp-punch-panel-sub">Objetivo: {targetStd}</span>
          </div>
          <div className="fp-jack-stage">
            <div className="fp-keystone-body">
              <div className="fp-keystone-top-label">
                <span>Vista trasera · Pines 1–8</span>
                <span>{filledCount} / 8 colocados</span>
              </div>
              <div className={`fp-idc-block ${isPunching ? 'punching' : ''}`}>
                <div className="fp-punch-tool-bar" />
                {slots.map((wireId, i) => {
                  const w = wireId ? WIRE_MAP[wireId] : null;
                  const result = pinResults ? pinResults[i] : null;
                  const statusClass = result === 'ok' ? 'pin-correct' : result === 'err' ? 'pin-error' : '';
                  const impactClass = impactIdx === i ? 'impact-flash' : '';
                  const dragClass = dragOverIdx === i ? 'drag-over' : '';
                  return (
                    <div
                      key={i}
                      className={`fp-idc-slot ${statusClass} ${impactClass} ${dragClass}`}
                      draggable={Boolean(w) && !isPunching && !isSuccess}
                      onClick={() => handleSlotClick(i)}
                      onDragStart={(e) => {
                        if (!wireId || isPunching || isSuccess) {
                          e.preventDefault();
                          return;
                        }
                        setDragPayload({ from: 'slot', wireId, slotIdx: i });
                        try {
                          e.dataTransfer.setData('text/plain', wireId);
                        } catch {
                          // ignore
                        }
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (dragOverIdx !== i) setDragOverIdx(i);
                      }}
                      onDragLeave={() => {
                        if (dragOverIdx === i) setDragOverIdx(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOverIdx(null);
                        if (!dragPayload) return;
                        const { from, wireId: wId, slotIdx } = dragPayload;
                        setDragPayload(null);
                        placeWireInSlot(wId, i, from === 'slot' ? slotIdx : null);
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
                          <span className="fp-slot-empty-text">Canal vacío</span>
                        )}
                      </div>
                      {result === 'ok' ? (
                        <span className="fp-slot-status-badge ok">OK</span>
                      ) : result === 'err' ? (
                        <span className="fp-slot-status-badge err">Error</span>
                      ) : (
                        <span />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className={`fp-diagnostic-box ${diagnostic.type}`}>{diagnostic.text}</div>
          </div>
        </section>
      </main>

      <footer className="fp-punch-action-bar">
        <div className="fp-punch-action-left">
          <button
            type="button"
            className="fp-pbtn"
            disabled={isPunching || isSuccess}
            onClick={() => {
              setPoolOrder(shuffleArray(WIRES.map((w) => w.id)));
              setSlots([null, null, null, null, null, null, null, null]);
              setSelectedWireId(null);
              setPinResults(null);
              setIsSuccess(false);
              setDiagnostic({ type: 'neutral', text: `Hilos mezclados. Ordénalos en el bloque IDC según ${targetStd}.` });
            }}
          >
            Mezclar hilos
          </button>
          <button
            type="button"
            className="fp-pbtn"
            disabled={isPunching || isSuccess}
            onClick={() => {
              setSlots([null, null, null, null, null, null, null, null]);
              setSelectedWireId(null);
              setPinResults(null);
              setDiagnostic({ type: 'neutral', text: 'Pines vaciados. Coloca los 8 hilos para ponchar.' });
            }}
          >
            Vaciar pines
          </button>
          <button type="button" className="fp-pbtn fp-pbtn-danger" disabled={isPunching} onClick={onUnpullCable}>
            Retirar cable UTP (Recuperar Cat6)
          </button>
        </div>

        <div className="fp-punch-action-right">
          {isSuccess && (
            <button
              type="button"
              className="fp-pbtn fp-pbtn-success"
              onClick={() => onInstall(targetStd, slots.map((s) => s || ''))}
            >
              Instalar Faceplate
            </button>
          )}
          <button
            type="button"
            className="fp-pbtn fp-pbtn-primary"
            disabled={isPunching || isSuccess}
            onClick={performPunchDown}
          >
            Ponchar (Herramienta)
          </button>
        </div>
      </footer>

      {guideOpen && (
        <div
          className="fp-guide-backdrop"
          onClick={(e) => {
            if (e.target === e.currentTarget) setGuideOpen(false);
          }}
        >
          <div className="fp-guide-card" role="dialog" aria-modal="true" aria-labelledby="fp-guide-title">
            <div className="fp-guide-head">
              <h2 className="fp-guide-title" id="fp-guide-title">
                GUÍA DE ESTÁNDARES · EIA/TIA 568
              </h2>
              <button type="button" className="fp-pbtn fp-pbtn-icon" onClick={() => setGuideOpen(false)}>
                ✕
              </button>
            </div>
            <div className="fp-guide-body">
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
        </div>
      )}
    </div>
  );
};
