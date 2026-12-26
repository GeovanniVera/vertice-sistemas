package com.vertice.sistemas.bridge;

import com.vertice.sistemas.model.DeviceModel.PlayerInventory;

import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Central RBAC-style policy mapping each equipped Kit (role) to its visibility and action privileges.
 */
public final class KitPrivilegePolicy {

    public enum KitPrivilege {
        VIEW_CONDUITS,
        VIEW_CONSTRUCTION_GRID,
        VIEW_ELECTRICAL,
        CABLE_CONNECT,
        CABLE_DISCONNECT,
        FACEPLATE_BUILD,
        FACEPLATE_DISMANTLE,
        FURNITURE_BUILD_DISMANTLE,
        BREAKER_OPERATE,
        WORKBENCH_REPAIR
    }

    private static final Map<String, Set<KitPrivilege>> KIT_PRIVILEGES = Map.of(
            "xray-glasses", Set.of(
                    KitPrivilege.VIEW_CONDUITS,
                    KitPrivilege.CABLE_CONNECT,
                    KitPrivilege.CABLE_DISCONNECT
            ),
            "builder-kit", Set.of(
                    KitPrivilege.VIEW_CONSTRUCTION_GRID,
                    KitPrivilege.FACEPLATE_BUILD,
                    KitPrivilege.FACEPLATE_DISMANTLE,
                    KitPrivilege.FURNITURE_BUILD_DISMANTLE,
                    KitPrivilege.CABLE_DISCONNECT
            ),
            "electrician-kit", Set.of(
                    KitPrivilege.VIEW_ELECTRICAL,
                    KitPrivilege.BREAKER_OPERATE
            ),
            "workshop-kit", Set.of(
                    KitPrivilege.WORKBENCH_REPAIR
            )
    );

    private static final Map<String, KitPrivilege> ACTION_PRIVILEGES = Map.ofEntries(
            // Faceplate & wall trunk build/dismantle (builder-kit)
            Map.entry("CREATE_FACEPLATE", KitPrivilege.FACEPLATE_BUILD),
            Map.entry("ADVANCE_FACEPLATE_STEP", KitPrivilege.FACEPLATE_BUILD),
            Map.entry("CONNECT_WALL_TRUNK", KitPrivilege.FACEPLATE_BUILD),
            Map.entry("ASSIGN_FACEPLATE_PAIR", KitPrivilege.FACEPLATE_BUILD),
            Map.entry("REMOVE_FACEPLATE", KitPrivilege.FACEPLATE_DISMANTLE),
            Map.entry("UNPULL_WALL_TRUNK", KitPrivilege.FACEPLATE_DISMANTLE),
            // Furniture build/dismantle (builder-kit)
            Map.entry("CREATE_RACK", KitPrivilege.FURNITURE_BUILD_DISMANTLE),
            Map.entry("REMOVE_RACK", KitPrivilege.FURNITURE_BUILD_DISMANTLE),
            Map.entry("CREATE_DESK", KitPrivilege.FURNITURE_BUILD_DISMANTLE),
            Map.entry("REMOVE_DESK", KitPrivilege.FURNITURE_BUILD_DISMANTLE),
            Map.entry("CREATE_WORKBENCH", KitPrivilege.FURNITURE_BUILD_DISMANTLE),
            Map.entry("REMOVE_WORKBENCH", KitPrivilege.FURNITURE_BUILD_DISMANTLE),
            Map.entry("CREATE_SHELF", KitPrivilege.FURNITURE_BUILD_DISMANTLE),
            Map.entry("REMOVE_SHELF", KitPrivilege.FURNITURE_BUILD_DISMANTLE),
            // Faceplate/Rack cabling (xray-glasses; disconnect also allowed with builder-kit)
            Map.entry("CONNECT_DEVICE_FACEPLATE", KitPrivilege.CABLE_CONNECT),
            Map.entry("PLUG_FACEPLATE_CABLE_FROM_BAG", KitPrivilege.CABLE_CONNECT),
            Map.entry("CONNECT_RACK_FACEPLATE_PATCH", KitPrivilege.CABLE_CONNECT),
            Map.entry("TOGGLE_SFP_MODULE", KitPrivilege.CABLE_CONNECT),
            Map.entry("TOGGLE_FACEPLATE_CABLE_DAMAGE", KitPrivilege.CABLE_CONNECT),
            Map.entry("DISCONNECT_DEVICE_FACEPLATE", KitPrivilege.CABLE_DISCONNECT),
            Map.entry("UNPLUG_FACEPLATE_CABLE", KitPrivilege.CABLE_DISCONNECT),
            Map.entry("DISCONNECT_RACK_FACEPLATE_PATCH", KitPrivilege.CABLE_DISCONNECT),
            // Electrical (electrician-kit)
            Map.entry("TOGGLE_MAIN_SWITCH", KitPrivilege.BREAKER_OPERATE),
            Map.entry("TOGGLE_BREAKER", KitPrivilege.BREAKER_OPERATE),
            Map.entry("REPLACE_BREAKER", KitPrivilege.BREAKER_OPERATE),
            Map.entry("SIMULATE_BREAKER_FAULT", KitPrivilege.BREAKER_OPERATE),
            // Workshop (workshop-kit)
            Map.entry("INSTALL_WORKBENCH_PART", KitPrivilege.WORKBENCH_REPAIR),
            Map.entry("REMOVE_WORKBENCH_PART", KitPrivilege.WORKBENCH_REPAIR),
            Map.entry("TOGGLE_INTERNAL_CABLE", KitPrivilege.WORKBENCH_REPAIR)
    );

    private KitPrivilegePolicy() {}

    public static String normalizeKitId(String equippedAccessory) {
        if (equippedAccessory == null || equippedAccessory.isBlank()) return null;
        if ("casco-rayos-x".equals(equippedAccessory)) return "xray-glasses";
        return equippedAccessory;
    }

    public static Set<KitPrivilege> privilegesForKit(String equippedAccessory) {
        String normalized = normalizeKitId(equippedAccessory);
        if (normalized == null) return Set.of();
        return KIT_PRIVILEGES.getOrDefault(normalized, Set.of());
    }

    public static boolean hasPrivilege(String equippedAccessory, KitPrivilege privilege) {
        return privilege != null && privilegesForKit(equippedAccessory).contains(privilege);
    }

    public static KitPrivilege requiredPrivilegeForAction(String action) {
        return ACTION_PRIVILEGES.get(action);
    }

    public static String requiredKitLabel(KitPrivilege privilege) {
        if (privilege == null) return "el kit correspondiente";
        return switch (privilege) {
            case VIEW_CONDUITS, CABLE_CONNECT -> "[1] Lentes de Diagnóstico";
            case CABLE_DISCONNECT -> "[1] Lentes de Diagnóstico o [2] Kit de Construcción";
            case VIEW_CONSTRUCTION_GRID, FACEPLATE_BUILD, FACEPLATE_DISMANTLE, FURNITURE_BUILD_DISMANTLE ->
                    "[2] Kit de Construcción";
            case VIEW_ELECTRICAL, BREAKER_OPERATE -> "[3] Kit de Electricista";
            case WORKBENCH_REPAIR -> "[4] Kit de Taller";
        };
    }

    public static void syncPrivileges(PlayerInventory inv) {
        if (inv == null) return;
        List<String> names = privilegesForKit(inv.equippedAccessory).stream()
                .map(Enum::name)
                .sorted()
                .toList();
        inv.activePrivileges = new java.util.ArrayList<>(names);
    }
}
