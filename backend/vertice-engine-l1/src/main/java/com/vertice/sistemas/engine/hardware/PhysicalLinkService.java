package com.vertice.sistemas.engine.hardware;

import com.vertice.sistemas.engine.network.NetworkEngine;
import com.vertice.sistemas.model.DeviceModel.*;
import com.vertice.sistemas.model.port.CableInventoryPort;
import com.vertice.sistemas.model.port.DevicePowerQuery;
import com.vertice.sistemas.model.port.DomainEventSink;

import java.util.function.Consumer;

/**
 * Unified Layer-1 physical link service for data (RJ45 / Fiber LC) and AC power (IEC C13)
 * connections, enforcing media compatibility, inventory accounting, and power/link propagation.
 */
public class PhysicalLinkService {

    public record LinkResult(boolean ok, String message) {}

    private static final String KIND_POWER_C13 = "POWER_C13";

    private final NetworkEngine networkEngine;
    private final CableInventoryPort cableInventoryPort;
    private final DomainEventSink domainEventSink;
    private final DevicePowerQuery powerQuery;
    private final Consumer<WorldState> postLinkRefresh;

    public PhysicalLinkService(NetworkEngine networkEngine,
                               CableInventoryPort cableInventoryPort,
                               DomainEventSink domainEventSink,
                               DevicePowerQuery powerQuery,
                               Consumer<WorldState> postLinkRefresh) {
        this.networkEngine = networkEngine;
        this.cableInventoryPort = cableInventoryPort;
        this.domainEventSink = domainEventSink != null ? domainEventSink : (state, msg) -> {};
        this.powerQuery = powerQuery;
        this.postLinkRefresh = postLinkRefresh != null ? postLinkRefresh : state -> {};
    }

    public LinkResult connectDevicePorts(
            WorldState state,
            PlayerInventory inv,
            String devA,
            String portA,
            String devB,
            String portB,
            String playerName) {
        DeviceState da = state.devices.get(devA);
        NetInterface pa = da != null ? da.interfaces.get(portA) : null;
        String kind = cableInventoryPort.resolveKind(pa != null ? pa.media : null);

        if (inv != null && cableInventoryPort.available(state, inv, kind) <= 0) {
            return new LinkResult(false, cableInventoryPort.missingCableMessage(kind));
        }
        if (!networkEngine.connectCable(state, devA, portA, devB, portB)) {
            return new LinkResult(false, "No se pudo conectar " + devA + ":" + portA + " <-> " + devB + ":" + portB);
        }
        cableInventoryPort.consumeCable(state, inv, kind, playerName, devA + ":" + portA + " <-> " + devB + ":" + portB);
        postLinkRefresh.accept(state);
        domainEventSink.appendEvent(state, String.format("[tick=%d] Cable conectado: %s:%s <-> %s:%s (%s).",
                state.tickCount, devA, portA, devB, portB, playerName));
        return new LinkResult(true, "Cable conectado correctamente.");
    }

    public LinkResult disconnectDevicePort(
            WorldState state,
            PlayerInventory inv,
            String devId,
            String portId,
            String playerName) {
        DeviceState d = state.devices.get(devId);
        NetInterface p = d != null ? d.interfaces.get(portId) : null;
        String kind = cableInventoryPort.resolveKind(p != null ? p.media : null);

        if (!networkEngine.disconnectCable(state, devId, portId)) {
            return new LinkResult(false, "No había cable conectado en " + devId + ":" + portId);
        }
        cableInventoryPort.refundCable(state, inv, kind, playerName);
        networkEngine.tick(state);
        postLinkRefresh.accept(state);
        domainEventSink.appendEvent(state, String.format("[tick=%d] Cable desconectado en %s:%s y guardado en mochila (%s).",
                state.tickCount, devId, portId, playerName));
        return new LinkResult(true, "Cable desconectado y guardado en tu mochila.");
    }

    public LinkResult connectPowerToUps(
            WorldState state,
            PlayerInventory inv,
            String upsId,
            String outletId,
            String rawRef,
            String playerName) {
        UpsUnit ups = state.upsUnits != null ? state.upsUnits.get(upsId) : null;
        if (ups == null) return new LinkResult(false, "UPS no encontrado: " + upsId);

        String baseId = baseDeviceId(rawRef);
        DeviceState dev = baseId != null ? state.devices.get(baseId) : null;
        if (rawRef == null || rawRef.isBlank() || dev == null) {
            return new LinkResult(false, "Equipo no válido: " + rawRef);
        }

        boolean alreadyPlugged = unplugOutletRef(state, rawRef);
        if (!alreadyPlugged && !cableInventoryPort.consumeCable(state, inv, KIND_POWER_C13, playerName, ups.upsId + ":" + outletId)) {
            return new LinkResult(false, cableInventoryPort.missingCableMessage(KIND_POWER_C13));
        }

        ups.connectOutlet(outletId, rawRef);
        refreshAll(state);
        domainEventSink.appendEvent(state, String.format("[tick=%d] %s conectado a %s (%s) por %s.",
                state.tickCount, rawRef, ups.upsId, outletId, playerName));
        return new LinkResult(true, rawRef + " conectado a " + ups.upsId + " (" + outletId + ")");
    }

    public LinkResult disconnectPowerFromUps(
            WorldState state,
            PlayerInventory inv,
            String upsId,
            String outletId,
            String playerName) {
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
        refundIfDeviceRef(state, inv, prevRef, playerName);
        refreshAll(state);
        domainEventSink.appendEvent(state, String.format("[tick=%d] Salida %s de %s desconectada (%s) por %s.",
                state.tickCount, outletId, ups.upsId, prevRef, playerName));
        return new LinkResult(true, "Salida " + outletId + " de " + ups.upsId + " desconectada.");
    }

    public LinkResult connectPowerToPdu(
            WorldState state,
            PlayerInventory inv,
            String pduId,
            String outletId,
            String rawRef) {
        PduUnit pdu = state.pduUnits != null ? state.pduUnits.get(pduId) : null;
        if (pdu == null) return new LinkResult(false, "PDU no encontrada: " + pduId);

        String baseId = baseDeviceId(rawRef);
        DeviceState dev = baseId != null ? state.devices.get(baseId) : null;
        if (rawRef == null || rawRef.isBlank() || dev == null) {
            return new LinkResult(false, "Equipo no válido: " + rawRef);
        }

        boolean alreadyPlugged = unplugOutletRef(state, rawRef);
        if (!alreadyPlugged && !cableInventoryPort.consumeCable(state, inv, KIND_POWER_C13, "Sistema", "Toma eléctrica")) {
            return new LinkResult(false, cableInventoryPort.missingCableMessage(KIND_POWER_C13));
        }

        pdu.connectOutlet(outletId, rawRef);
        refreshAll(state);
        return new LinkResult(true, rawRef + " enchufado en " + pdu.pduId + ":" + outletId);
    }

    public LinkResult disconnectPowerFromPdu(
            WorldState state,
            PlayerInventory inv,
            String pduId,
            String outletId) {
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
        refundIfDeviceRef(state, inv, prevRef, "Sistema");
        refreshAll(state);
        return new LinkResult(true, "Toma " + outletId + " de " + pdu.pduId + " desconectada.");
    }

    public LinkResult unplugDevicePower(
            WorldState state,
            PlayerInventory inv,
            String rawRef) {
        String baseId = baseDeviceId(rawRef);
        DeviceState dev = baseId != null ? state.devices.get(baseId) : null;
        if (dev == null) return new LinkResult(false, "Dispositivo no encontrado.");

        boolean wasPlugged = unplugOutletRef(state, rawRef);
        if (wasPlugged) {
            cableInventoryPort.refundCable(state, inv, KIND_POWER_C13, "Sistema");
        }
        refreshAll(state);
        return new LinkResult(true, "Cable AC de " + rawRef + " desconectado y guardado en mochila.");
    }

    public static boolean unplugOutletRef(WorldState state, String rawRef) {
        if (rawRef == null || rawRef.isBlank()) return false;
        String baseId = baseDeviceId(rawRef);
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

    private static String baseDeviceId(String rawRef) {
        if (rawRef == null || rawRef.isBlank()) return null;
        int idx = rawRef.indexOf(':');
        return idx > 0 ? rawRef.substring(0, idx) : rawRef;
    }

    private static boolean matchesRef(String connectedId, String rawRef, String baseId, boolean isPsuA) {
        return rawRef.equals(connectedId)
                || (isPsuA && baseId.equals(connectedId))
                || (isPsuA && (baseId + ":psuA").equals(connectedId));
    }

    private void refundIfDeviceRef(WorldState state, PlayerInventory inv, String prevRef, String playerName) {
        String baseId = baseDeviceId(prevRef);
        if (baseId != null && state.devices.containsKey(baseId)) {
            cableInventoryPort.refundCable(state, inv, KIND_POWER_C13, playerName);
        }
    }

    private void refreshAll(WorldState state) {
        postLinkRefresh.accept(state);
        networkEngine.tick(state);
    }
}
