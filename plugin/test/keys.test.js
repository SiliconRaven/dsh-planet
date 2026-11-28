// The planet page's keys (src/client/keys.js): which key does what, that Ctrl / Meta combinations are
// left to DSH, and that the ? card lists every action there is.
import { test } from "node:test";
import assert from "node:assert/strict";
import { CAMERA_SHORTCUTS, SHORTCUTS, cameraKeyControl, cameraKeyFromRelease, keyAction } from "../src/client/keys.js";

/** A keydown as the browser gives it (US layout unless key says otherwise). */
const ev = (key, code, mods = {}) => ({ key, code, shiftKey: false, ctrlKey: false, altKey: false, metaKey: false, isComposing: false, ...mods });
const act = (...a) => keyAction(ev(...a));

test("the old keys: / Space 1–9 Esc Alt+D", () => {
  assert.deepEqual(act("/", "Slash"), { action: "find" });
  assert.deepEqual(act(" ", "Space"), { action: "next-alert" });
  assert.deepEqual(act("3", "Digit3"), { action: "alert", n: 3 });
  assert.deepEqual(act("9", "Numpad9"), { action: "alert", n: 9 });
  assert.equal(act("0", "Digit0"), null);
  assert.deepEqual(act("Escape", "Escape"), { action: "escape" });
  assert.deepEqual(act("d", "KeyD", { altKey: true }), { action: "debug" });
  // (on some layouts Alt+D types a character: the physical key still counts)
  assert.deepEqual(act("∂", "KeyD", { altKey: true }), { action: "debug" });
});

test("the new keys: ] A E D jump like the top bar's counters, N 新建, M windows, ? the card", () => {
  assert.deepEqual(act("]", "BracketRight"), { action: "cycle", state: "working" });
  assert.deepEqual(act("a", "KeyA"), { action: "cycle", state: "waiting" });
  assert.deepEqual(act("e", "KeyE"), { action: "cycle", state: "error" });
  assert.deepEqual(act("d", "KeyD"), { action: "cycle", state: "done" });
  assert.deepEqual(act("n", "KeyN"), { action: "new" });
  assert.deepEqual(act("m", "KeyM"), { action: "windows" });
  assert.deepEqual(act("?", "Slash", { shiftKey: true }), { action: "help" });
  // Caps Lock: the letter is upper case without Shift
  assert.deepEqual(act("A", "KeyA"), { action: "cycle", state: "waiting" });
  // an IME that reports "Process": the physical key
  assert.deepEqual(act("Process", "KeyM"), { action: "windows" });
  // another layout's ? (not Shift+/): the character counts
  assert.deepEqual(act("?", "Minus", { shiftKey: true }), { action: "help" });
});

test("letters follow the user's layout, not the physical key", () => {
  // AZERTY: the key in QWERTY's A place types q, the key in Q's place types a
  assert.equal(act("q", "KeyA"), null);
  assert.deepEqual(act("a", "KeyQ"), { action: "cycle", state: "waiting" });
});

test("Ctrl / Meta / Alt combinations are DSH's (Ctrl+K search, Ctrl+B sidebar, Ctrl+/ …), Shift+letters are left alone", () => {
  for (const mods of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }]) {
    assert.equal(act("k", "KeyK", mods), null);
    assert.equal(act("a", "KeyA", mods), null);
    assert.equal(act("/", "Slash", mods), null);
    assert.equal(act("]", "BracketRight", mods), null);
    assert.equal(act("m", "KeyM", mods), null);
  }
  assert.equal(act("d", "KeyD", { ctrlKey: true, altKey: true }), null);
  assert.equal(act("A", "KeyA", { shiftKey: true }), null);
  assert.equal(act("}", "BracketRight", { shiftKey: true }), null);
  assert.equal(act("!", "Digit1", { shiftKey: true }), null);
  // keys that mean nothing here
  for (const [k, c] of [["k", "KeyK"], ["x", "KeyX"], ["[", "BracketLeft"], ["Enter", "Enter"], ["Tab", "Tab"], ["ArrowUp", "ArrowUp"]]) assert.equal(act(k, c), null);
});

test("M5a inspect & build keys: I B R Del Ctrl+Z", () => {
  assert.deepEqual(act("i", "KeyI"), { action: "inspect" });
  assert.deepEqual(act("b", "KeyB"), { action: "build" });
  assert.deepEqual(act("r", "KeyR"), { action: "rotate" });
  assert.deepEqual(act("Delete", "Delete"), { action: "delete" });
  assert.deepEqual(act("Backspace", "Backspace"), { action: "delete" });
  assert.deepEqual(act("z", "KeyZ", { ctrlKey: true }), { action: "undo" });
  assert.deepEqual(act("z", "KeyZ", { metaKey: true }), { action: "undo" });
  assert.equal(act("z", "KeyZ", { ctrlKey: true, shiftKey: true }), null);
  assert.equal(act("z", "KeyZ", { ctrlKey: true, altKey: true }), null);
});

test("nothing while an IME is composing", () => {
  assert.equal(keyAction(ev("a", "KeyA", { isComposing: true })), null);
  assert.equal(keyAction(null), null);
});

test("the ? card lists every action there is, each once, with keys that really do it", () => {
  const listed = SHORTCUTS.flatMap((g) => g.items);
  const actions = listed.map((x) => x.action);
  assert.equal(new Set(actions).size, actions.length, "no action listed twice");
  for (const want of ["find", "next-alert", "alert", "cycle:working", "cycle:waiting", "cycle:error", "cycle:done", "inspect", "undo", "new", "windows", "help", "escape", "debug"]) {
    assert.ok(actions.includes(want), `${want} is on the card`);
  }
  // what the keycaps say is what keyAction answers
  const CAPS = {
    Space: ev(" ", "Space"), "/": ev("/", "Slash"), "]": ev("]", "BracketRight"), A: ev("a", "KeyA"), E: ev("e", "KeyE"),
    D: ev("d", "KeyD"), I: ev("i", "KeyI"), B: ev("b", "KeyB"), R: ev("r", "KeyR"), Del: ev("Delete", "Delete"),
    N: ev("n", "KeyN"), M: ev("m", "KeyM"), "?": ev("?", "Slash", { shiftKey: true }), Esc: ev("Escape", "Escape"),
  };
  for (const x of listed) {
    if (x.action === "alert") { assert.deepEqual(keyAction(ev("1", "Digit1")).action, "alert"); continue; }
    if (x.action === "debug") { assert.deepEqual(x.keys, ["Alt", "D"]); continue; }
    if (x.action === "undo") { assert.deepEqual(x.keys, ["Ctrl", "Z"]); assert.deepEqual(keyAction(ev("z", "KeyZ", { ctrlKey: true })), { action: "undo" }); continue; }
    const k = keyAction(CAPS[x.keys[0]]);
    assert.ok(k, `${x.keys.join("")} does something`);
    assert.equal(k.state ? `${k.action}:${k.state}` : k.action, x.action, `${x.keys.join("")} → ${x.action}`);
  }
});

test("free-camera keys: island mode claims WASD/Arrows/Q/E/R/F without conflicting with overview A/E/D or build R", () => {
  // Overview mode: camera keys stay inactive so A/E/D jump to waiting/error/done as before
  for (const [k, c] of [["w", "KeyW"], ["a", "KeyA"], ["s", "KeyS"], ["d", "KeyD"], ["q", "KeyQ"], ["e", "KeyE"], ["r", "KeyR"], ["f", "KeyF"], ["ArrowUp", "ArrowUp"]]) {
    assert.equal(cameraKeyControl(ev(k, c), { mode: "overview" }), null, `overview ignores ${k}`);
  }
  assert.deepEqual(act("a", "KeyA"), { action: "cycle", state: "waiting" });
  assert.deepEqual(act("e", "KeyE"), { action: "cycle", state: "error" });
  assert.deepEqual(act("d", "KeyD"), { action: "cycle", state: "done" });

  // Island mode (normal): WASD + Arrows pan, Q/E yaw, R/F pitch
  assert.equal(cameraKeyControl(ev("w", "KeyW"), { mode: "island" }), "pan-forward");
  assert.equal(cameraKeyControl(ev("s", "KeyS"), { mode: "island" }), "pan-back");
  assert.equal(cameraKeyControl(ev("a", "KeyA"), { mode: "island" }), "pan-left");
  assert.equal(cameraKeyControl(ev("d", "KeyD"), { mode: "island" }), "pan-right");
  assert.equal(cameraKeyControl(ev("ArrowUp", "ArrowUp"), { mode: "island" }), "pan-forward");
  assert.equal(cameraKeyControl(ev("ArrowDown", "ArrowDown"), { mode: "island" }), "pan-back");
  assert.equal(cameraKeyControl(ev("ArrowLeft", "ArrowLeft"), { mode: "island" }), "pan-left");
  assert.equal(cameraKeyControl(ev("ArrowRight", "ArrowRight"), { mode: "island" }), "pan-right");
  assert.equal(cameraKeyControl(ev("q", "KeyQ"), { mode: "island" }), "yaw-left");
  assert.equal(cameraKeyControl(ev("e", "KeyE"), { mode: "island" }), "yaw-right");
  assert.equal(cameraKeyControl(ev("r", "KeyR"), { mode: "island", buildingRotate: false }), "pitch-up");
  assert.equal(cameraKeyControl(ev("f", "KeyF"), { mode: "island" }), "pitch-down");

  // Build mode / selected building: R yields to building rotation, F still lowers pitch
  assert.equal(cameraKeyControl(ev("r", "KeyR"), { mode: "island", buildingRotate: true }), null);
  assert.deepEqual(act("r", "KeyR"), { action: "rotate" });
  assert.equal(cameraKeyControl(ev("f", "KeyF"), { mode: "island", buildingRotate: true }), "pitch-down");

  // Modifiers & IME stay untouched
  for (const mods of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { shiftKey: true }, { isComposing: true }]) {
    assert.equal(cameraKeyControl(ev("w", "KeyW", mods), { mode: "island" }), null);
    assert.equal(cameraKeyControl(ev("q", "KeyQ", mods), { mode: "island" }), null);
  }

  // Keyup release works regardless of mode or modifiers so keys never stick
  assert.equal(cameraKeyFromRelease(ev("w", "KeyW", { shiftKey: true })), "pan-forward");
  assert.equal(cameraKeyFromRelease(ev("r", "KeyR")), "pitch-up");
  assert.equal(cameraKeyFromRelease(ev("ArrowLeft", "ArrowLeft")), "pan-left");

  // ? card lists all mouse and keyboard camera controls
  const camActions = CAMERA_SHORTCUTS.flatMap((g) => g.items).map((x) => x.action);
  for (const want of ["cam:orbit", "cam:pan-mouse", "cam:zoom", "cam:pan-wasd", "cam:pan-arrows", "cam:yaw", "cam:pitch"]) {
    assert.ok(camActions.includes(want), `${want} is listed in CAMERA_SHORTCUTS`);
  }
});
