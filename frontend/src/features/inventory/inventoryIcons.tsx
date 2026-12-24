import React from 'react';
import { Cpu } from 'lucide-react';

const INVENTORY_SPRITE_BY_SLOT: Record<string, string> = {
  sataCable: '/sprites/inventario/cable_sata.svg',
  patchCable: '/sprites/inventario/cable_rj45.svg',
  fiberJumper: '/sprites/inventario/cable_fibra.svg',
  powerCable: '/sprites/inventario/cable_iec.svg',
  pc: '/sprites/inventario/gabinete.svg',
  monitor: '/sprites/inventario/monitor.svg',
  peripherals: '/sprites/inventario/teclado.svg',
  keyboard: '/sprites/inventario/teclado.svg',
  mouse: '/sprites/inventario/raton.svg',
  motherboard: '/sprites/inventario/mobo_atx.png',
  cpu: '/sprites/inventario/cpu_chip.png',
  coolingFan: '/sprites/inventario/cooler.svg',
  gpu: '/sprites/inventario/gpu.svg',
  psu: '/sprites/inventario/psu.svg',
  psuA: '/sprites/inventario/psu.svg',
  psuB: '/sprites/inventario/psu_hotswap.svg',
  ram: '/sprites/inventario/ram.svg',
  ram1: '/sprites/inventario/ram.svg',
  ram2: '/sprites/inventario/ram.svg',
  ram3: '/sprites/inventario/ram.svg',
  ram4: '/sprites/inventario/ram.svg',
  disk: '/sprites/inventario/disk_sata.png',
  disk2: '/sprites/inventario/disk_sata.png',
  ssd_nvme: '/sprites/inventario/ssd_nvme.png',
  nic: '/sprites/inventario/nic_1gbe.png',
  wifi: '/sprites/inventario/wifi_ax.png',
  cmosBattery: '/sprites/inventario/cmos_cr2032.png',
  usb: '/sprites/inventario/usb_desktop.svg',
};

export function hasInventorySprite(slot?: string): boolean {
  return Boolean(slot && INVENTORY_SPRITE_BY_SLOT[slot]);
}

export function renderInventoryImg(src: string, alt: string, size = 22) {
  return (
    <img
      src={src}
      alt={alt}
      style={{
        width: size,
        height: size,
        objectFit: 'contain',
        imageRendering: src.endsWith('.png') ? 'pixelated' : 'auto',
      }}
    />
  );
}

export function renderInventorySlotIcon(
  opts: { slot?: string; kind?: string; iso?: string; sku?: string; label?: string },
  size = 22
): React.ReactNode {
  if (opts.iso === 'usb-keyboard') return renderInventoryImg('/sprites/inventario/teclado.svg', 'Teclado', size);
  if (opts.iso === 'usb-mouse') return renderInventoryImg('/sprites/inventario/raton.svg', 'Ratón', size);
  if (
    opts.kind === 'usb' ||
    opts.slot === 'usb'
  ) {
    const isServer =
      opts.iso?.includes('server') ||
      opts.sku?.toLowerCase().includes('server') ||
      opts.label?.toLowerCase().includes('server');
    return renderInventoryImg(
      isServer ? '/sprites/inventario/usb_server.svg' : '/sprites/inventario/usb_desktop.svg',
      opts.label || 'USB',
      size
    );
  }
  if (opts.kind === 'device') return renderInventoryImg('/sprites/inventario/gabinete.svg', opts.label || 'Gabinete', size);
  if (opts.kind === 'cat6') return renderInventoryImg('/sprites/inventario/cable_rj45.svg', 'Cable Cat6', size);
  if (opts.kind === 'fiber') return renderInventoryImg('/sprites/inventario/cable_fibra.svg', 'Fibra', size);
  if (opts.kind === 'c13') return renderInventoryImg('/sprites/inventario/cable_iec.svg', 'Cable C13', size);

  const slot = opts.slot || '';
  const sprite = INVENTORY_SPRITE_BY_SLOT[slot];
  if (sprite) return renderInventoryImg(sprite, opts.label || slot, size);

  return <Cpu size={Math.min(18, size)} color="#c084fc" />;
}
