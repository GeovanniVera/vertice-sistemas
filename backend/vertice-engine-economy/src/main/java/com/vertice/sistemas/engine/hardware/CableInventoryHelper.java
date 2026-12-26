package com.vertice.sistemas.engine.hardware;

import com.vertice.sistemas.engine.economy.ContainerRules;
import com.vertice.sistemas.engine.economy.StoreInventoryEngine;
import com.vertice.sistemas.model.DeviceModel.AssetEvent;
import com.vertice.sistemas.model.DeviceModel.AssetTrace;
import com.vertice.sistemas.model.DeviceModel.PlayerInventory;
import com.vertice.sistemas.model.DeviceModel.WorldState;

import java.util.ArrayList;

/**
 * Shared Layer-1 inventory helper for 2-point physical cable connections
 * (RJ45 copper patch cords, LC fiber jumpers, and IEC C13 power cords).
 */
public final class CableInventoryHelper {

    public enum CableKind {
        COPPER_RJ45,
        FIBER_LC,
        POWER_C13
    }

    private CableInventoryHelper() {}

    public static CableKind resolveKind(String media) {
        if ("FIBER_LC".equals(media)) return CableKind.FIBER_LC;
        if ("POWER_C13".equals(media)) return CableKind.POWER_C13;
        return CableKind.COPPER_RJ45;
    }

    public static String skuFor(CableKind kind) {
        return switch (kind) {
            case COPPER_RJ45 -> "cable-cat6";
            case FIBER_LC -> "cable-fiber";
            case POWER_C13 -> "cable-c13";
        };
    }

    public static String slotFor(CableKind kind) {
        return switch (kind) {
            case COPPER_RJ45 -> "patchCable";
            case FIBER_LC -> "fiberJumper";
            case POWER_C13 -> "powerCable";
        };
    }

    public static String labelFor(CableKind kind) {
        return switch (kind) {
            case COPPER_RJ45 -> "Cable Patch Cat6 2m";
            case FIBER_LC -> "Jumper Fibra LC OM3";
            case POWER_C13 -> "Cable Poder IEC C13";
        };
    }

    public static boolean matches(AssetTrace t, CableKind kind) {
        if (t == null) return false;
        return slotFor(kind).equals(t.slot) || skuFor(kind).equals(t.sku);
    }

    public static int available(WorldState state, PlayerInventory inv, CableKind kind) {
        if (state == null || inv == null) return 0;
        int count = 0;
        if (inv.handsDeviceId != null && matches(state.assetTraces.get(inv.handsDeviceId), kind)) {
            count++;
        }
        if (inv.bagSerials != null) {
            for (String s : inv.bagSerials) {
                if (matches(state.assetTraces.get(s), kind)) {
                    count++;
                }
            }
        }
        return count;
    }

    public static String missingMessage(CableKind kind) {
        return switch (kind) {
            case COPPER_RJ45 -> "No tienes cables RJ45 Cat6 disponibles en tu mochila.";
            case FIBER_LC -> "No tienes jumpers de fibra LC disponibles en tu mochila.";
            case POWER_C13 -> "No tienes cables de poder C13 disponibles en tu mochila.";
        };
    }

    public static boolean consume(WorldState state, PlayerInventory inv, CableKind kind) {
        return consume(state, inv, kind, "Sistema", "Conexión física");
    }

    public static boolean consume(WorldState state, PlayerInventory inv, CableKind kind, String actor, String location) {
        if (state == null || inv == null) return false;
        if (inv.handsDeviceId != null) {
            AssetTrace ht = state.assetTraces.get(inv.handsDeviceId);
            if (matches(ht, kind)) {
                inv.handsDeviceId = null;
                ht.status = "INSTALADO";
                ht.currentLocation = location;
                ht.history.add(new AssetEvent(state.tickCount, "INSTALLED", actor, location, "Cable conectado"));
                return true;
            }
        }
        if (inv.bagSerials != null) {
            for (String s : new ArrayList<>(inv.bagSerials)) {
                AssetTrace t = state.assetTraces.get(s);
                if (matches(t, kind)) {
                    inv.bagSerials.remove(s);
                    t.status = "INSTALADO";
                    t.currentLocation = location;
                    t.history.add(new AssetEvent(state.tickCount, "INSTALLED", actor, location, "Cable conectado"));
                    return true;
                }
            }
        }
        return false;
    }

    public static void refund(WorldState state, PlayerInventory inv, CableKind kind) {
        refund(state, inv, kind, inv != null && inv.playerName != null ? inv.playerName : "Sistema");
    }

    public static void refund(WorldState state, PlayerInventory inv, CableKind kind, String actor) {
        if (state == null || inv == null) return;
        String prefix = switch (kind) {
            case COPPER_RJ45 -> "SN-CAT6-";
            case FIBER_LC -> "SN-FIB-";
            case POWER_C13 -> "SN-C13-";
        };
        String serial = StoreInventoryEngine.nextUniqueSerial(state, prefix);
        AssetTrace t = new AssetTrace(serial, skuFor(kind), labelFor(kind), slotFor(kind), 1, "UNPLUG");
        t.status = "EN_MOCHILA";
        t.currentLocation = "Mochila (" + actor + ")";
        t.history.add(new AssetEvent(state.tickCount, "IN_BAG", actor, t.currentLocation, "Cable desconectado a mochila"));
        state.assetTraces.put(serial, t);
        if ("OK".equals(ContainerRules.checkBagCapacity(state, inv, serial))) {
            inv.bagSerials.add(serial);
        } else if (inv.handsDeviceId == null) {
            t.status = "EN_MANO";
            t.currentLocation = "Manos de " + actor;
            inv.handsDeviceId = serial;
        }
    }
}
