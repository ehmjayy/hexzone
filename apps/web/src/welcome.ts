/**
 * Pure, framework-free persistence and auto-open rules for the first-visit
 * Hexzone introduction dialog.
 */

import type { AppRoute } from "./routes.ts";
import { parseHashState } from "./urlState.ts";

export const WELCOME_STORAGE_KEY = "hexzone-welcome-dismissed";
export const WELCOME_DISMISSED_VALUE = "1";

/**
 * Returns `true` if the visitor has previously dismissed the welcome dialog.
 * Fails closed (`false`) when `window` or `localStorage` is unavailable.
 */
export function hasDismissedWelcome(): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  try {
    return window.localStorage.getItem(WELCOME_STORAGE_KEY) === WELCOME_DISMISSED_VALUE;
  } catch {
    return false;
  }
}

/**
 * Records that the visitor dismissed the welcome dialog so it is not shown
 * automatically again on future visits.
 */
export function markWelcomeDismissed(): void {
  if (typeof window === "undefined") {
    return;
  }
  try {
    window.localStorage.setItem(WELCOME_STORAGE_KEY, WELCOME_DISMISSED_VALUE);
  } catch {
    // Ignore storage errors in restricted browsing contexts.
  }
}

/**
 * Determines whether the welcome dialog should auto-open on initial load.
 *
 * Only opens on the Explorer landing view when:
 * - no explicit zone deep-link (`#code=...`) is present in the URL hash, and
 * - the visitor has not previously dismissed the dialog.
 */
export function shouldAutoOpenWelcome(options: {
  page: AppRoute["page"];
  mapHash: string;
}): boolean {
  if (typeof window === "undefined") {
    return false;
  }
  if (options.page !== "explorer") {
    return false;
  }
  if (parseHashState(options.mapHash).code !== null) {
    return false;
  }
  return !hasDismissedWelcome();
}
