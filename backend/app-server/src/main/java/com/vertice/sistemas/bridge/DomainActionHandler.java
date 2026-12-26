package com.vertice.sistemas.bridge;

import java.util.Set;

/**
 * Modular handler for a cohesive slice of player actions dispatched by GameBridge.
 */
public interface DomainActionHandler {

    Set<String> supportedActions();

    GameBridge.ActionResult handle(ActionContext ctx);
}
