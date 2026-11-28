// First-time onboarding (src/client/onboarding.js): first-visit display, completion/skip persistence,
// Esc & Settings reopen flow, private-mode storage resilience, and viewport-clamped popover layout.
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  ONBOARDING_KEY,
  ONBOARDING_STEPS,
  advanceOnboarding,
  clearOnboardingSeen,
  computeTourLayout,
  finishOnboarding,
  hasSeenOnboarding,
  initOnboarding,
  markOnboardingSeen,
  onboardingStep,
  openOnboarding,
  prevOnboarding,
  skipOnboarding,
} from "../src/client/onboarding.js";
import { hud, setHud } from "../src/client/hudStore.js";

function makeMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
  };
}

function makeRt() {
  let emits = 0;
  return {
    get emits() { return emits; },
    emit() { emits++; },
  };
}

test("steps: exactly 6 concise Chinese steps with non-empty titles and <= 2 sentences each", () => {
  assert.equal(ONBOARDING_STEPS.length, 6);
  for (const s of ONBOARDING_STEPS) {
    assert.ok(s.id && s.title && s.body);
    const sentences = s.body.split(/[。！？]/).filter((x) => x.trim().length > 0);
    assert.ok(sentences.length >= 1 && sentences.length <= 2, `${s.id} should have <= 2 sentences, got ${sentences.length}`);
  }
});

test("first open shows step 0; finishing persists mark and prevents showing again on next runtime", () => {
  const store = makeMemoryStorage();
  const rt1 = makeRt();

  assert.equal(hasSeenOnboarding(store), false);
  assert.equal(initOnboarding(rt1, store), 0);
  assert.equal(onboardingStep(rt1), 0);

  // Step through all 6 steps (0 -> 1 -> 2 -> 3 -> 4 -> 5 -> null)
  for (let i = 1; i < ONBOARDING_STEPS.length; i++) {
    assert.equal(advanceOnboarding(rt1, store), i);
    assert.equal(onboardingStep(rt1), i);
  }
  assert.equal(hasSeenOnboarding(store), false, "mark not written before completing last step");

  // Previous step works and clamps at 0
  assert.equal(prevOnboarding(rt1), 4);
  assert.equal(advanceOnboarding(rt1, store), 5);

  // Finishing last step closes onboarding and persists the flag
  assert.equal(advanceOnboarding(rt1, store), null);
  assert.equal(onboardingStep(rt1), null);
  assert.equal(hasSeenOnboarding(store), true);
  assert.equal(store.getItem(ONBOARDING_KEY), "1");

  // Re-opening planet page on a fresh runtime sees the stored flag and does not show again
  const rt2 = makeRt();
  assert.equal(initOnboarding(rt2, store), null);
  assert.equal(onboardingStep(rt2), null);
});

test("skip / Esc closes onboarding and persists mark so next open stays closed", () => {
  const store = makeMemoryStorage();
  const rt1 = makeRt();

  assert.equal(initOnboarding(rt1, store), 0);
  assert.equal(advanceOnboarding(rt1, store), 1);

  // Simulate clicking「跳过」or pressing Esc (both call skipOnboarding)
  assert.equal(skipOnboarding(rt1, store), null);
  assert.equal(onboardingStep(rt1), null);
  assert.equal(hasSeenOnboarding(store), true);

  const rt2 = makeRt();
  assert.equal(initOnboarding(rt2, store), null);
  assert.equal(onboardingStep(rt2), null);
});

test("Settings「重新看新手引导」closes popover and reopens onboarding from step 0 even after seen", () => {
  const store = makeMemoryStorage();
  markOnboardingSeen(store);
  const rt = makeRt();

  assert.equal(initOnboarding(rt, store), null);
  setHud(rt, { pop: "settings" });
  assert.equal(hud(rt).pop, "settings");

  // Clicking「重新看新手引导」in Settings
  assert.equal(openOnboarding(rt), 0);
  assert.equal(hud(rt).pop, null, "settings popover is closed");
  assert.equal(onboardingStep(rt), 0, "returns to step 1 (index 0)");

  // Can step forward and finish cleanly again
  assert.equal(advanceOnboarding(rt, store), 1);
  assert.equal(finishOnboarding(rt, store), null);
  assert.equal(onboardingStep(rt), null);
});

test("private mode / throwing or missing storage never throws", () => {
  const broken = {
    getItem() { throw new Error("SecurityError"); },
    setItem() { throw new Error("QuotaExceededError"); },
    removeItem() { throw new Error("SecurityError"); },
  };
  assert.equal(hasSeenOnboarding(broken), false);
  assert.equal(markOnboardingSeen(broken), false);
  assert.equal(clearOnboardingSeen(broken), false);
  assert.equal(hasSeenOnboarding(null), false);
  assert.equal(markOnboardingSeen(null), false);

  const rt = makeRt();
  assert.equal(initOnboarding(rt, broken), 0);
  assert.equal(skipOnboarding(rt, broken), null);
  assert.equal(onboardingStep(rt), null);
  // Second mount on the same runtime keeps closed state without re-popping
  assert.equal(initOnboarding(rt, broken), null);
});

test("layout: falls back to centered when target is missing, zero-sized, or off-screen", () => {
  const vp = { w: 1360, h: 840 };
  const card = { w: 300, h: 160 };

  const missing = computeTourLayout({ viewport: vp, card, target: null, preferred: "left" });
  assert.equal(missing.mode, "center");
  assert.equal(missing.side, null);
  assert.equal(missing.arrow, null);
  assert.equal(missing.x, Math.round((vp.w - card.w) / 2));
  assert.equal(missing.y, Math.round((vp.h - card.h) / 2));

  const hidden = computeTourLayout({ viewport: vp, card, target: { x: 100, y: 100, w: 0, h: 0 }, preferred: "bottom" });
  assert.equal(hidden.mode, "center");

  const offscreen = computeTourLayout({ viewport: vp, card, target: { x: 2000, y: 100, w: 100, h: 40 }, preferred: "bottom" });
  assert.equal(offscreen.mode, "center");

  // Step 1 ("stage"): horizontally centered, lower-middle above the bottom dock
  const stage = computeTourLayout({ viewport: vp, card, target: null, preferred: "stage" });
  assert.equal(stage.mode, "stage");
  assert.equal(stage.side, null);
  assert.ok(stage.y + card.h <= vp.h - 66, "stays above the bottom dock");
  assert.ok(stage.y >= 12);
});

test("layout: anchors cleanly without overlapping target and clamps inside 1360x840 and 390x844 viewports", () => {
  const card = { w: 300, h: 160 };

  // Desktop: Settings button at top-right (1260, 10, 88x38) -> placed below, clamped within right padding
  const settings = computeTourLayout({
    viewport: { w: 1360, h: 840 },
    card,
    target: { x: 1260, y: 10, w: 88, h: 38 },
    preferred: "bottom",
  });
  assert.equal(settings.mode, "anchored");
  assert.equal(settings.side, "bottom");
  assert.ok(settings.x >= 12 && settings.x + settings.width <= 1360 - 12);
  assert.ok(settings.y >= 10 + 38 + 14, "below settings button without overlapping");
  assert.ok(settings.arrow >= 22 && settings.arrow <= settings.width - 22);

  // Desktop: Tall left Roster panel (12, 58, 300x680) -> placed to its right, top-aligned below TopBar
  const roster = computeTourLayout({
    viewport: { w: 1360, h: 840 },
    card,
    target: { x: 12, y: 58, w: 300, h: 680 },
    preferred: "right",
  });
  assert.equal(roster.mode, "anchored");
  assert.equal(roster.side, "right");
  assert.ok(roster.x >= 12 + 300 + 14, "clears roster panel on the right");
  assert.equal(roster.y, 58, "stays cleanly below the TopBar aligned with roster top");

  // Desktop: Tall right Alerts column -> placed to its left below TopBar without covering TopBar or alerts
  const alerts = computeTourLayout({
    viewport: { w: 1120, h: 840 },
    card: { w: 316, h: 170 },
    target: { x: 872, y: 58, w: 236, h: 620 },
    preferred: "left",
  });
  assert.equal(alerts.mode, "anchored");
  assert.equal(alerts.side, "left");
  assert.ok(alerts.x + alerts.width <= 872 - 14, "clears entire alerts column");
  assert.equal(alerts.y, 58, "does not ride up over TopBar");

  // Desktop: TopBar inspect-build group nudges right to avoid overlapping open left Roster panel
  const modes = computeTourLayout({
    viewport: { w: 1120, h: 840 },
    card: { w: 316, h: 168 },
    target: { x: 244, y: 10, w: 196, h: 38 },
    preferred: "bottom",
    avoidRects: [{ x: 12, y: 58, w: 300, h: 680 }],
  });
  assert.equal(modes.mode, "anchored");
  assert.equal(modes.side, "bottom");
  assert.ok(modes.x >= 12 + 300 + 12, "nudges right to avoid overlapping left Roster");
  assert.ok(modes.arrow >= 22 && modes.arrow <= modes.width - 22);

  // Mobile 390x844: Roster button at top-left (12, 89, 136x36) -> right doesn't fit, flips to bottom and stays in bounds
  const mobileRoster = computeTourLayout({
    viewport: { w: 390, h: 844 },
    card: { w: 288, h: 164 },
    target: { x: 12, y: 89, w: 136, h: 36 },
    preferred: "right",
  });
  assert.equal(mobileRoster.mode, "anchored");
  assert.equal(mobileRoster.side, "bottom");
  assert.ok(mobileRoster.x >= 12 && mobileRoster.x + mobileRoster.width <= 390 - 12);
  assert.ok(mobileRoster.y >= 89 + 36 + 14);

  // Mobile 390x844: Alerts badge at right (328, 89, 50x28) -> fits to the left cleanly
  const mobileAlerts = computeTourLayout({
    viewport: { w: 390, h: 844 },
    card: { w: 288, h: 164 },
    target: { x: 328, y: 89, w: 50, h: 28 },
    preferred: "left",
  });
  assert.equal(mobileAlerts.mode, "anchored");
  assert.equal(mobileAlerts.side, "left");
  assert.ok(mobileAlerts.x >= 12 && mobileAlerts.x + mobileAlerts.width <= 328 - 14);

  // Mobile 390x844: Free-camera button at bottom-left (60, 794, 44x38) -> placed above without clipping bottom
  const mobileFree = computeTourLayout({
    viewport: { w: 390, h: 844 },
    card: { w: 288, h: 164 },
    target: { x: 60, y: 794, w: 44, h: 38 },
    preferred: "top",
  });
  assert.equal(mobileFree.mode, "anchored");
  assert.equal(mobileFree.side, "top");
  assert.ok(mobileFree.x >= 12 && mobileFree.x + mobileFree.width <= 390 - 12);
  assert.ok(mobileFree.y >= 12 && mobileFree.y + 164 <= 794 - 14);

  // Tiny viewport where target covers almost everything -> safely falls back to center
  const tiny = computeTourLayout({
    viewport: { w: 260, h: 220 },
    card: { w: 240, h: 160 },
    target: { x: 10, y: 10, w: 240, h: 200 },
    preferred: "bottom",
  });
  assert.equal(tiny.mode, "center");
  assert.ok(tiny.x >= 12 && tiny.x + tiny.width <= 260 - 12);
  assert.ok(tiny.y >= 12 && tiny.y <= 220 - 12);
});
