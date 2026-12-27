import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  WELCOME_DISMISSED_VALUE,
  WELCOME_STORAGE_KEY,
  hasDismissedWelcome,
  markWelcomeDismissed,
  shouldAutoOpenWelcome,
} from "../src/welcome.ts";

function withMockStorage(fn: (store: Map<string, string>) => void): void {
  const store = new Map<string, string>();
  const prevWindow = (globalThis as { window?: unknown }).window;

  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, val: string) => {
        store.set(key, val);
      },
    },
  };

  try {
    fn(store);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
}

describe("welcome dialog helpers", () => {
  it("does not auto-open when window is absent", () => {
    assert.equal(hasDismissedWelcome(), false);
    assert.equal(shouldAutoOpenWelcome({ page: "explorer", mapHash: "" }), false);
    assert.equal(WELCOME_STORAGE_KEY, "hexzone-welcome-dismissed");
    assert.equal(WELCOME_DISMISSED_VALUE, "1");
  });

  it("auto-opens on first visit to explorer without a zone deep-link", () => {
    withMockStorage(() => {
      assert.equal(hasDismissedWelcome(), false);
      assert.equal(shouldAutoOpenWelcome({ page: "explorer", mapHash: "" }), true);
      assert.equal(
        shouldAutoOpenWelcome({ page: "explorer", mapHash: "#proj=globe" }),
        true,
      );
      assert.equal(
        shouldAutoOpenWelcome({ page: "explorer", mapHash: "#code=not-valid&proj=globe" }),
        true,
      );
    });
  });

  it("skips auto-open on docs/resources routes and valid zone deep-links", () => {
    withMockStorage(() => {
      assert.equal(shouldAutoOpenWelcome({ page: "docs", mapHash: "" }), false);
      assert.equal(shouldAutoOpenWelcome({ page: "resources", mapHash: "" }), false);
      assert.equal(
        shouldAutoOpenWelcome({
          page: "explorer",
          mapHash: "#code=175bc875c73f&proj=globe&p=12",
        }),
        false,
      );
    });
  });

  it("persists dismissal in localStorage", () => {
    withMockStorage((store) => {
      assert.equal(shouldAutoOpenWelcome({ page: "explorer", mapHash: "" }), true);
      markWelcomeDismissed();
      assert.equal(store.get(WELCOME_STORAGE_KEY), WELCOME_DISMISSED_VALUE);
      assert.equal(hasDismissedWelcome(), true);
      assert.equal(shouldAutoOpenWelcome({ page: "explorer", mapHash: "" }), false);
    });
  });
});
