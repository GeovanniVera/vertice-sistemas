package com.vertice.sistemas.engine.economy;

import com.vertice.sistemas.model.DeviceModel;

import com.vertice.sistemas.model.DeviceModel.LedgerEntry;
import com.vertice.sistemas.model.DeviceModel.WorldState;
import org.springframework.stereotype.Component;

/**
 * Single source of truth for TI operating budget and append-only ledger.
 */
@Component
public class EconomyEngine {

    public boolean canAfford(WorldState state, long amount) {
        return amount >= 0 && state.balanceMxn >= amount;
    }

    public boolean charge(WorldState state, long amount, String category, String referenceId, String note) {
        if (amount <= 0 || !canAfford(state, amount)) {
            return false;
        }
        state.balanceMxn -= amount;
        state.ledger.add(new LedgerEntry(
                "LED-" + (state.ledger.size() + 1),
                state.tickCount,
                -amount,
                category,
                referenceId,
                note
        ));
        return true;
    }

    public void credit(WorldState state, long amount, String category, String referenceId, String note) {
        if (amount <= 0) {
            return;
        }
        state.balanceMxn += amount;
        state.ledger.add(new LedgerEntry(
                "LED-" + (state.ledger.size() + 1),
                state.tickCount,
                amount,
                category,
                referenceId,
                note
        ));
    }
}
