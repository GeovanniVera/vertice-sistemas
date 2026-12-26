package com.vertice.sistemas.engine.economy;

import com.vertice.sistemas.model.DeviceModel.*;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Unified container capacity and stacking rules for Hands, Bag (12 slots),
 * Cart (12 slots), and Warehouse Shelves (12 slots per shelf).
 */
public final class ContainerRules {

    public enum ItemSize {
        SMALL,
        MEDIUM,
        LARGE
    }

    public static final int BAG_SLOTS = 12;
    public static final int CART_SLOTS = 12;
    public static final int SHELF_SLOTS = 12;

    private ContainerRules() {}

    public static ItemSize sizeForSlot(String slot) {
        if (slot == null) return ItemSize.MEDIUM;
        return switch (slot) {
            case "patchCable", "fiberJumper", "powerCable", "sataCable", "cmosBattery", "usb", "sfpModule" -> ItemSize.SMALL;
            case "motherboard", "psu", "psuA", "psuB", "breaker", "upsBattery", "furniture_faceplate",
                 "cpu", "coolingFan", "ram", "ram1", "ram2", "ram3", "ram4",
                 "disk", "disk2", "ssd_nvme", "gpu", "nic", "wifi", "peripherals" -> ItemSize.MEDIUM;
            default -> ItemSize.LARGE;
        };
    }

    public static int maxPerSlot(String container, ItemSize size) {
        return switch (container) {
            case "BAG" -> switch (size) {
                case SMALL -> 12;
                case MEDIUM -> 4;
                case LARGE -> 0;
            };
            case "CART" -> switch (size) {
                case SMALL -> 24;
                case MEDIUM -> 8;
                case LARGE -> 1;
            };
            case "WAREHOUSE" -> switch (size) {
                case SMALL -> 48;
                case MEDIUM -> 24;
                case LARGE -> 8;
            };
            default -> 1;
        };
    }

    public static String checkBagCapacity(WorldState state, PlayerInventory inv, String addingSerial) {
        AssetTrace adding = state.assetTraces.get(addingSerial);
        ItemSize addSize = sizeForSlot(adding != null ? adding.slot : null);
        if (addSize == ItemSize.LARGE) {
            return "ERROR: '" + (adding != null ? adding.name : addingSerial)
                    + "' es grande y no cabe en la Mochila. Usa el Carrito o Manos.";
        }
        int usedSlots = countUsedSlots(
                inv.bagSerials,
                List.of(),
                addingSerial,
                null,
                state,
                "BAG"
        );
        if (usedSlots > BAG_SLOTS) {
            return "ERROR: Mochila llena (" + BAG_SLOTS + "/" + BAG_SLOTS + " slots). Pasa piezas al Carrito o Almacén.";
        }
        return "OK";
    }

    public static String checkCartCapacity(WorldState state, PlayerInventory inv, String addingSerial, String addingDeviceId) {
        return checkCartListsCapacity(state, inv.cartSerials, inv.cartDeviceIds, addingSerial, addingDeviceId);
    }

    public static String checkCartUnitCapacity(WorldState state, CartUnit cart, String addingSerial, String addingDeviceId) {
        return checkCartListsCapacity(state, cart.serials, cart.deviceIds, addingSerial, addingDeviceId);
    }

    private static String checkCartListsCapacity(
            WorldState state,
            List<String> serials,
            List<String> deviceIds,
            String addingSerial,
            String addingDeviceId
    ) {
        int usedSlots = countUsedSlots(
                serials,
                deviceIds,
                addingSerial,
                addingDeviceId,
                state,
                "CART"
        );
        if (usedSlots > CART_SLOTS) {
            return "ERROR: Carrito lleno (" + CART_SLOTS + "/" + CART_SLOTS + " slots). Descarga equipos o piezas en Almacén.";
        }
        return "OK";
    }

    private static int countUsedSlots(
            List<String> serials,
            List<String> deviceIds,
            String addingSerial,
            String addingDeviceId,
            WorldState state,
            String container
    ) {
        Map<String, Integer> counts = new LinkedHashMap<>();
        Map<String, ItemSize> sizes = new LinkedHashMap<>();

        if (serials != null) {
            for (String s : serials) {
                addSerialCount(s, state, counts, sizes);
            }
        }
        if (addingSerial != null && !addingSerial.isBlank() && (serials == null || !serials.contains(addingSerial))) {
            addSerialCount(addingSerial, state, counts, sizes);
        }

        int slots = 0;
        for (Map.Entry<String, Integer> e : counts.entrySet()) {
            ItemSize sz = sizes.getOrDefault(e.getKey(), ItemSize.MEDIUM);
            int limit = Math.max(1, maxPerSlot(container, sz));
            slots += (e.getValue() + limit - 1) / limit;
        }

        if (deviceIds != null) {
            slots += deviceIds.size();
        }
        if (addingDeviceId != null && !addingDeviceId.isBlank() && (deviceIds == null || !deviceIds.contains(addingDeviceId))) {
            slots += 1;
        }

        return slots;
    }

    private static void addSerialCount(
            String serial,
            WorldState state,
            Map<String, Integer> counts,
            Map<String, ItemSize> sizes
    ) {
        AssetTrace t = state.assetTraces.get(serial);
        String key = t != null && t.sku != null && !t.sku.isBlank() ? t.sku : (t != null && t.slot != null ? t.slot : serial);
        ItemSize sz = sizeForSlot(t != null ? t.slot : null);
        counts.merge(key, 1, Integer::sum);
        sizes.putIfAbsent(key, sz);
    }
}
