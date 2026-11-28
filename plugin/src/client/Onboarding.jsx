// First-time planet onboarding overlay: soft spotlight rings on real HUD controls + a viewport-safe
// directional popover matching the HUD's deep-indigo glass palette.
import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  ONBOARDING_STEPS,
  advanceOnboarding,
  computeTourLayout,
  onboardingStep,
  prevOnboarding,
  skipOnboarding,
} from "./onboarding.js";
import { Btn, Kbd } from "./ui.jsx";
import { MANUAL_BUILD } from "./features.js";

function measureTarget(root, selector) {
  if (!root || !selector) return null;
  const el = root.querySelector(selector);
  if (!el) return null;
  const cs = typeof window !== "undefined" ? window.getComputedStyle(el) : null;
  if (cs && (cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) < 0.05)) return null;
  const rr = root.getBoundingClientRect();
  const er = el.getBoundingClientRect();
  if (!(er.width > 1) || !(er.height > 1)) return null;
  const rect = {
    x: er.left - rr.left,
    y: er.top - rr.top,
    w: er.width,
    h: er.height,
  };
  if (rect.x + rect.w <= 2 || rect.y + rect.h <= 2 || rect.x >= rr.width - 2 || rect.y >= rr.height - 2) return null;
  return rect;
}

/** Render body copy, styling bare single-letter hotkeys as subtle keycaps. */
function StepBody({ step }) {
  if (step.id !== "modes") return <p className="dpl-tour-body">{step.body}</p>;
  return (
    <p className="dpl-tour-body">
      按 <Kbd>I</Kbd> 点建筑看详情{MANUAL_BUILD ? <>，按 <Kbd>B</Kbd> 亲手摆放和改动</> : null}。底部「自由视角」打开后可以右键平移、自由俯仰。
    </p>
  );
}

export function Onboarding({ rt, rootRef, size, empty = false }) {
  const stepIndex = onboardingStep(rt);
  const cardRef = useRef(null);
  const [placed, setPlaced] = useState(null);

  const step = stepIndex !== null ? ONBOARDING_STEPS[stepIndex] : null;
  const total = ONBOARDING_STEPS.length;
  const isLast = stepIndex === total - 1;

  const measure = () => {
    const root = rootRef?.current;
    if (!root || !step) return;
    const rr = root.getBoundingClientRect();
    const vw = rr.width || size?.w || 0;
    const vh = rr.height || size?.h || 0;
    if (!(vw > 0) || !(vh > 0)) return;

    const cardRect = cardRef.current?.getBoundingClientRect();
    const defaultW = vw <= 480 ? Math.min(288, vw - 24) : 316;
    const ch = cardRect && cardRect.height > 0 ? cardRect.height : 158;

    let anchorRect = null;
    let preferred = step.preferred;
    if (step.preferred === "stage" && empty) preferred = "center";

    for (let i = 0; i < (step.selectors?.length ?? 0); i++) {
      const r = measureTarget(root, step.selectors[i]);
      if (r) {
        anchorRect = r;
        if (i > 0 && step.fallbackPreferred) preferred = step.fallbackPreferred;
        break;
      }
    }

    const ringSelectors = step.highlightSelectors?.length ? step.highlightSelectors : (step.selectors?.length ? [step.selectors[0]] : []);
    const rings = [];
    for (const sel of ringSelectors) {
      const r = measureTarget(root, sel);
      if (r) rings.push(r);
    }

    const avoidRects = [];
    if (anchorRect && anchorRect.y < 52) {
      const rosterRect = measureTarget(root, ".dpl-roster");
      if (rosterRect) avoidRects.push(rosterRect);
    }

    const layout = computeTourLayout({
      viewport: { w: vw, h: vh },
      card: { w: defaultW, h: ch },
      target: anchorRect,
      preferred,
      avoidRects,
    });
    setPlaced({ layout, rings });
  };

  useLayoutEffect(() => {
    if (!step) {
      setPlaced(null);
      return undefined;
    }
    measure();
    const raf = typeof requestAnimationFrame === "function" ? requestAnimationFrame(measure) : 0;
    return () => { if (raf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf); };
  }, [stepIndex, size?.w, size?.h, empty]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!step) return undefined;
    const onResize = () => measure();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [stepIndex, empty]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!step) return null;

  const layout = placed?.layout ?? computeTourLayout({
    viewport: { w: size?.w || 1280, h: size?.h || 720 },
    card: { w: (size?.w || 1280) <= 480 ? 288 : 316, h: 158 },
    target: null,
    preferred: step.preferred === "stage" && !empty ? "stage" : "center",
  });
  const rings = placed?.rings ?? [];

  const cardStyle = {
    left: `${layout.x}px`,
    top: `${layout.y}px`,
    width: `${layout.width}px`,
    ...(layout.arrow != null ? { "--arrow-pos": `${layout.arrow}px` } : {}),
  };

  return (
    <div className="dpl-tour-layer" data-tour-step={stepIndex + 1} data-tour-id={step.id}>
      {rings.map((r, i) => (
        <div
          key={`${step.id}-${i}`}
          className="dpl-tour-ring"
          aria-hidden="true"
          style={{
            left: `${Math.max(2, Math.round(r.x - 4))}px`,
            top: `${Math.max(2, Math.round(r.y - 4))}px`,
            width: `${Math.round(r.w + 8)}px`,
            height: `${Math.round(r.h + 8)}px`,
          }}
        />
      ))}
      <section
        ref={cardRef}
        className={`dpl-panel dpl-tour-card${layout.side ? ` side-${layout.side}` : " centered"}`}
        role="dialog"
        aria-modal="false"
        aria-label={`新手引导 ${stepIndex + 1}/${total}：${step.title}`}
        style={cardStyle}
      >
        {layout.side ? <i className={`dpl-tour-arrow side-${layout.side}`} aria-hidden="true" /> : null}
        <header className="dpl-tour-top">
          <span className="dpl-tour-badge">新手引导 · {stepIndex + 1}/{total}</span>
          <span className="dpl-tour-dots" aria-hidden="true">
            {ONBOARDING_STEPS.map((st, idx) => (
              <i key={st.id} className={idx === stepIndex ? "on" : idx < stepIndex ? "done" : ""} />
            ))}
          </span>
        </header>
        <h3 className="dpl-tour-title">{step.title}</h3>
        <StepBody step={step} />
        <footer className="dpl-tour-foot">
          <button
            type="button"
            className="dpl-tour-skip"
            title="跳过新手引导（Esc）"
            onClick={() => skipOnboarding(rt)}
          >
            跳过
          </button>
          <span className="dpl-tour-acts">
            {stepIndex > 0 ? (
              <Btn kind="small" onClick={() => prevOnboarding(rt)}>上一步</Btn>
            ) : null}
            <Btn kind="primary small" onClick={() => advanceOnboarding(rt)}>
              {isLast ? "开始逛星球" : "下一步"}
            </Btn>
          </span>
        </footer>
      </section>
    </div>
  );
}
