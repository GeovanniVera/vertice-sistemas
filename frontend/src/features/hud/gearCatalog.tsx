import React from 'react';
import { HardHat, ScanEye, Wrench, Zap } from 'lucide-react';

export type GearId = 'xray-glasses' | 'builder-kit' | 'electrician-kit' | 'workshop-kit';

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
    id: 'workshop-kit',
    name: 'Kit de Tallerista',
    description: 'Habilita traspasos entre Almacén, Carrito, Mochila y Mesa de Ensamblaje.',
    implemented: true,
    renderIcon: (size = 15) => <Wrench size={size} />,
  },
];
