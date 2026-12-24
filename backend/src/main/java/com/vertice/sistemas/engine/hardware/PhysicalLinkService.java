package com.vertice.sistemas.engine.hardware;

import com.vertice.sistemas.engine.hardware.CableInventoryHelper.CableKind;
import com.vertice.sistemas.engine.network.MonitoringEngine;
import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.model.DeviceModel.*;

/**
 * Unified Layer-1 physical link service for data (RJ45 / Fiber LC) and AC power (IEC C13)
 * connections, enforcing media compatibility, inventory accounting, and power/link propagation.
 */
public final class PhysicalLinkService {

    public record LinkResult(boolean ok, String message) {}

    private PhysicalLinkService() {}

    public static LinkResult connectDevicePorts(
            WorldState state,
            PlayerInventory inv,
            String devA,
            String portA,
            String devB,
            String portB,
            String playerName,
            NetworkEngine networkEngine,
            MonitoringEngine monitoringEngine) {
        DeviceState da = state.devices.get(devA);
        NetInterface pa = da != null ? da.interfaces.get(portA) : null;
        CableKind kind = CableInventoryHelper.resolveKind(pa != null ? pa.media : null);

        if (inv != null && CableInventoryHelper.available(state, inv, kind) <= 0) {
            return new LinkResult(false, CableInventoryHelper.missingMessage(kind));
        }
        if (!networkEngine.connectCable(state, devA, portA, devB, portB)) {
            return new LinkResult(false, "No se pudo conectar " + devA + ":" + portA + " <-> " + devB + ":" + portB);
        }
        CableInventoryHelper.consume(state, inv, kind, playerName, devA + ":" + portA + " <-> " + devB + ":" + portB);
        monitoringEngine.tick(state);
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] Cable conectado: %s:%s <-> %s:%s (%s).",
                state.tickCount, devA, portA, devB, portB, playerName));
        return new LinkResult(true, "Cable conectado correctamente.");
    }

    public static LinkResult disconnectDevicePort(
            WorldState state,
            PlayerInventory inv,
            String devId,
            String portId,
            String playerName,
            NetworkEngine networkEngine,
            MonitoringEngine monitoringEngine) {
        DeviceState d = state.devices.get(devId);
        NetInterface p = d != null ? d.interfaces.get(portId) : null;
        CableKind kind = CableInventoryHelper.resolveKind(p != null ? p.media : null);

        if (!networkEngine.disconnectCable(state, devId, portId)) {
            return new LinkResult(false, "No había cable conectado en " + devId + ":" + portId);
        }
        CableInventoryHelper.refund(state, inv, kind, playerName);
        networkEngine.tick(state);
        monitoringEngine.tick(state);
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] Cable desconectado en %s:%s y guardado en mochila (%s).",
                state.tickCount, devId, portId, playerName));
        return new LinkResult(true, "Cable desconectado y guardado en tu mochila.");
    }

    public static LinkResult connectPowerToUps(
            WorldState state,
            PlayerInventory inv,
            String upsId,
            String outletId,
            String rawRef,
            String playerName,
            HardwareEngine hardwareEngine,
            NetworkEngine networkEngine,
            MonitoringEngine monitoringEngine) {
        UpsUnit ups = state.upsUnits != null ? state.upsUnits.get(upsId) : null;
        if (ups == null) return new LinkResult(false, "UPS no encontrado: " + upsId);

        String baseId = HardwareEngine.baseDeviceId(rawRef);
        DeviceState dev = baseId != null ? state.devices.get(baseId) : null;
        if (rawRef == null || rawRef.isBlank() || dev == null) {
            return new LinkResult(false, "Equipo no válido: " + rawRef);
        }

        boolean alreadyPlugged = unplugOutletRef(state, rawRef);
        if (!alreadyPlugged && !CableInventoryHelper.consume(state, inv, CableKind.POWER_C13, playerName, ups.upsId + ":" + outletId)) {
            return new LinkResult(false, CableInventoryHelper.missingMessage(CableKind.POWER_C13));
        }

        ups.connectOutlet(outletId, rawRef);
        refreshAll(state, hardwareEngine, networkEngine, monitoringEngine);
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] %s conectado a %s (%s) por %s.",
                state.tickCount, rawRef, ups.upsId, outletId, playerName));
        return new LinkResult(true, rawRef + " conectado a " + ups.upsId + " (" + outletId + ")");
    }

    public static LinkResult disconnectPowerFromUps(
            WorldState state,
            PlayerInventory inv,
            String upsId,
            String outletId,
            String playerName,
            HardwareEngine hardwareEngine,
            NetworkEngine networkEngine,
            MonitoringEngine monitoringEngine) {
        UpsUnit ups = state.upsUnits != null ? state.upsUnits.get(upsId) : null;
        if (ups == null) return new LinkResult(false, "UPS no encontrado: " + upsId);

        String prevRef = null;
        if (ups.outlets != null) {
            for (UpsOutlet o : ups.outlets) {
                if (o.outletId.equals(outletId)) {
                    prevRef = o.connectedDeviceId;
                    o.connectedDeviceId = null;
                    break;
                }
            }
        }
        if (prevRef == null) {
            return new LinkResult(false, "La salida " + outletId + " de " + ups.upsId + " ya estaba libre.");
        }
        refundIfDeviceRef(state, inv, prevRef);
        refreshAll(state, hardwareEngine, networkEngine, monitoringEngine);
        MonitoringEngine.appendEvent(state, String.format("[tick=%d] Salida %s de %s desconectada (%s) por %s.",
                state.tickCount, outletId, ups.upsId, prevRef, playerName));
        return new LinkResult(true, "Salida " + outletId + " de " + ups.upsId + " desconectada.");
    }

    public static LinkResult connectPowerToPdu(
            WorldState state,
            PlayerInventory inv,
            String pduId,
            String outletId,
            String rawRef,
            HardwareEngine hardwareEngine,
            NetworkEngine networkEngine,
            MonitoringEngine monitoringEngine) {
        PduUnit pdu = state.pduUnits != null ? state.pduUnits.get(pduId) : null;
        if (pdu == null) return new LinkResult(false, "PDU no encontrada: " + pduId);

        String baseId = HardwareEngine.baseDeviceId(rawRef);
        DeviceState dev = baseId != null ? state.devices.get(baseId) : null;
        if (rawRef == null || rawRef.isBlank() || dev == null) {
            return new LinkResult(false, "Equipo no válido: " + rawRef);
        }

        boolean alreadyPlugged = unplugOutletRef(state, rawRef);
        if (!alreadyPlugged && !CableInventoryHelper.consume(state, inv, CableKind.POWER_C13)) {
            return new LinkResult(false, CableInventoryHelper.missingMessage(CableKind.POWER_C13));
        }

        pdu.connectOutlet(outletId, rawRef);
        refreshAll(state, hardwareEngine, networkEngine, monitoringEngine);
        return new LinkResult(true, rawRef + " enchufado en " + pdu.pduId + ":" + outletId);
    }

    public static LinkResult disconnectPowerFromPdu(
            WorldState state,
            PlayerInventory inv,
            String pduId,
            String outletId,
            HardwareEngine hardwareEngine,
            NetworkEngine networkEngine,
            MonitoringEngine monitoringEngine) {
        PduUnit pdu = state.pduUnits != null ? state.pduUnits.get(pduId) : null;
        if (pdu == null) return new LinkResult(false, "PDU no encontrada: " + pduId);

        String prevRef = null;
        if (pdu.outlets != null) {
            for (PduOutlet o : pdu.outlets) {
                if (o.outletId.equals(outletId)) {
                    prevRef = o.connectedDeviceId;
                    o.connectedDeviceId = null;
                    break;
                }
            }
        }
        if (prevRef == null) {
            return new LinkResult(false, "La toma " + outletId + " de " + pdu.pduId + " ya estaba libre.");
        }
        refundIfDeviceRef(state, inv, prevRef);
        refreshAll(state, hardwareEngine, networkEngine, monitoringEngine);
        return new LinkResult(true, "Toma " + outletId + " de " + pdu.pduId + " desconectada.");
    }

    public static LinkResult unplugDevicePower(
            WorldState state,
            PlayerInventory inv,
            String rawRef,
            HardwareEngine hardwareEngine,
            NetworkEngine networkEngine,
            MonitoringEngine monitoringEngine) {
        String baseId = HardwareEngine.baseDeviceId(rawRef);
        DeviceState dev = baseId != null ? state.devices.get(baseId) : null;
        if (dev == null) return new LinkResult(false, "Dispositivo no encontrado.");

        boolean wasPlugged = unplugOutletRef(state, rawRef);
        if (wasPlugged) {
            CableInventoryHelper.refund(state, inv, CableKind.POWER_C13);
        }
        refreshAll(state, hardwareEngine, networkEngine, monitoringEngine);
        return new LinkResult(true, "Cable AC de " + rawRef + " desconectado y guardado en mochila.");
    }

    public static boolean unplugOutletRef(WorldState state, String rawRef) {
        if (rawRef == null || rawRef.isBlank()) return false;
        String baseId = HardwareEngine.baseDeviceId(rawRef);
        boolean isPsuA = !rawRef.endsWith(":psuB");
        boolean removed = false;
        if (state.upsUnits != null) {
            for (UpsUnit u : state.upsUnits.values()) {
                if (u.outlets == null) continue;
                for (UpsOutlet o : u.outlets) {
                    if (matchesRef(o.connectedDeviceId, rawRef, baseId, isPsuA)) {
                        o.connectedDeviceId = null;
                        removed = true;
                    }
                }
            }
        }
        if (state.pduUnits != null) {
            for (PduUnit p : state.pduUnits.values()) {
                if (p.outlets == null) continue;
                for (PduOutlet o : p.outlets) {
                    if (matchesRef(o.connectedDeviceId, rawRef, baseId, isPsuA)) {
                        o.connectedDeviceId = null;
                        removed = true;
                    }
                }
            }
        }
        return removed;
    }

    private static boolean matchesRef(String connectedId, String rawRef, String baseId, boolean isPsuA) {
        return rawRef.equals(connectedId)
                || (isPsuA && baseId.equals(connectedId))
                || (isPsuA && (baseId + ":psuA").equals(connectedId));
    }

    private static void refundIfDeviceRef(WorldState state, PlayerInventory inv, String prevRef) {
        String baseId = HardwareEngine.baseDeviceId(prevRef);
        if (baseId != null && state.devices.containsKey(baseId)) {
            CableInventoryHelper.refund(state, inv, CableKind.POWER_C13);
        }
    }

    private static void refreshAll(
            WorldState state,
            HardwareEngine hardwareEngine,
            NetworkEngine networkEngine,
            MonitoringEngine monitoringEngine) {
        hardwareEngine.updatePowerAndUps(state);
        networkEngine.tick(state);
        monitoringEngine.tick(state);
    }
}
