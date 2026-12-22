package com.vertice.sistemas.engine.hardware;

import com.vertice.sistemas.model.DeviceModel.PlayerInventory;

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

    public static int available(PlayerInventory inv, CableKind kind) {
        if (inv == null) return 0;
        return switch (kind) {
            case COPPER_RJ45 -> inv.sparePatchCables;
            case FIBER_LC -> inv.spareFiberJumpers;
            case POWER_C13 -> inv.sparePowerCables;
        };
    }

    public static String missingMessage(CableKind kind) {
        return switch (kind) {
            case COPPER_RJ45 -> "No tienes cables RJ45 Cat6 disponibles en tu mochila.";
            case FIBER_LC -> "No tienes jumpers de fibra LC disponibles en tu mochila.";
            case POWER_C13 -> "No tienes cables de poder C13 disponibles en tu mochila.";
        };
    }

    public static boolean consume(PlayerInventory inv, CableKind kind) {
        if (inv == null) return true;
        return switch (kind) {
            case COPPER_RJ45 -> {
                if (inv.sparePatchCables <= 0) yield false;
                inv.sparePatchCables--;
                yield true;
            }
            case FIBER_LC -> {
                if (inv.spareFiberJumpers <= 0) yield false;
                inv.spareFiberJumpers--;
                yield true;
            }
            case POWER_C13 -> {
                if (inv.sparePowerCables <= 0) yield false;
                inv.sparePowerCables--;
                yield true;
            }
        };
    }

    public static void refund(PlayerInventory inv, CableKind kind) {
        if (inv == null) return;
        switch (kind) {
            case COPPER_RJ45 -> inv.sparePatchCables++;
            case FIBER_LC -> inv.spareFiberJumpers++;
            case POWER_C13 -> inv.sparePowerCables++;
        }
    }
}
