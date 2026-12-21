import React from 'react';
import { Activity, HardHat, ScanEye, Wrench, Zap } from 'lucide-react';

export type GearId = 'xray-glasses' | 'builder-kit' | 'electrician-kit' | 'cable-tester' | 'punch-tool';

export interface GearDefinition {
  id: GearId;
  name: string;
  description: string;
  implemented: boolean;
  renderIcon: (size?: number) => React.ReactNode;
}

export const GEAR_CATALOG: GearDefinition[] = [
  {
    id: 'xray-glasses',
    name: 'Lentes de Diagnóstico',
    description: 'Muestra la capa de canaletas y conexiones Ethernet ya establecidas.',
    implemented: true,
    renderIcon: (size = 15) => <ScanEye size={size} />,
  },
  {
    id: 'builder-kit',
    name: 'Casco de Obra / Montaje',
    description: 'Activa las losetas verdes para montar PCs y muros para instalar Faceplates.',
    implemented: true,
    renderIcon: (size = 15) => <HardHat size={size} />,
  },
  {
    id: 'electrician-kit',
    name: 'Kit de Electricista',
    description: 'Muestra tubos conduit eléctricos y desbloquea las cajas de pastillas.',
    implemented: true,
    renderIcon: (size = 15) => <Zap size={size} />,
  },
  {
    id: 'cable-tester',
    name: 'Tester de Red',
    description: 'Comprobador portátil de continuidad y enlace RJ45 (placeholder extensible).',
    implemented: false,
    renderIcon: (size = 15) => <Activity size={size} />,
  },
  {
    id: 'punch-tool',
    name: 'Ponchadora de Impacto',
    description: 'Herramienta de impacto 110/T568B para Faceplates (placeholder extensible).',
    implemented: false,
    renderIcon: (size = 15) => <Wrench size={size} />,
  },
];
