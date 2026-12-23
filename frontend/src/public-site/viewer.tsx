"use client";

import { Minus, MoveHorizontal, Plus, RotateCcw } from "lucide-react";
import { type KeyboardEvent, type PointerEvent, type ReactNode, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";

import { clampView, eventShape, fullView, makeProjector, placeImage, UNITS, type View, viewForBox, zoomAt } from "./geo";
import { describeLabel, eventName, FAMILIES } from "./labels";
import type { AnalysisEvent, Corners } from "./types";

export type ViewerImage = { url: string; corners: Corners };

type ViewerProps = {
  /** Shown on the right of the slider, or alone when there is no `before`. */
  after: ViewerImage;
  before?: ViewerImage;
  heat?: ViewerImage | null;
  events?: AnalysisEvent[];
  selectedId?: string | null;
  onSelect?: (id: string | null) => void;
  beforeLabel?: string;
  afterLabel?: string;
  description: string;
  /** Width divided by height, used until the element has been measured. */
  aspect?: number;
  controls?: boolean;
  /** Slide once on load, so a visitor sees that the two dates differ. */
  introduce?: boolean;
  children?: ReactNode;
};

const useSafeLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function Viewer({
  after,
  before,
  heat,
  events = [],
  selectedId = null,
  onSelect,
  beforeLabel,
  afterLabel,
  description,
  aspect: initialAspect = 1,
  controls = true,
  introduce = false,
  children,
}: ViewerProps) {
  const clipId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ kind: "split" | "pan"; moved: boolean } | null>(null);
  const touched = useRef(false);
  const [aspect, setAspect] = useState(initialAspect);
  const [view, setView] = useState<View>(() => fullView(initialAspect));
  const [split, setSplit] = useState(introduce ? 0.12 : 0.5);
  const [gliding, setGliding] = useState(false);

  const reference = after.corners;
  const shapes = useMemo(() => {
    const project = makeProjector(reference);
    return events.map((event) => ({ event, ...eventShape(event, project) }));
  }, [events, reference]);

  const zoomed = view.width < fullView(aspect).width * 0.995;

  useSafeLayoutEffect(() => {
    const element = rootRef.current;
    if (!element) {
      return;
    }
    const measure = () => {
      const { width, height } = element.getBoundingClientRect();
      if (width && height) {
        const next = width / height;
        setAspect(next);
        setView((current) => clampView(current, next));
      }
    };
    measure();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Moving to a change happens when the selection changes, not when the viewer is resized.
  const [focusedId, setFocusedId] = useState<string | null>(null);
  if (selectedId !== focusedId) {
    setFocusedId(selectedId);
    const shape = shapes.find((item) => item.event.id === selectedId);
    if (shape) {
      setGliding(true);
      setView(viewForBox(shape.box, aspect));
    }
  }

  useEffect(() => {
    if (!introduce) {
      return;
    }
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      const timer = setTimeout(() => setSplit(0.5), 0);
      return () => clearTimeout(timer);
    }
    let frame = 0;
    const started = performance.now();
    const step = (now: number) => {
      if (touched.current) {
        return;
      }
      const progress = Math.min(1, Math.max(0, (now - started - 500) / 2200));
      const eased = 1 - (1 - progress) ** 3;
      // Past the middle and back again.
      setSplit(0.12 + 0.38 * eased + 0.3 * Math.sin(Math.PI * progress));
      if (progress < 1) {
        frame = requestAnimationFrame(step);
      }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [introduce]);

  // React attaches wheel listeners as passive, so the pinch gesture needs its own listener.
  useEffect(() => {
    const element = rootRef.current;
    if (!element || !controls) {
      return;
    }
    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey && !event.metaKey) {
        return;
      }
      event.preventDefault();
      const box = element.getBoundingClientRect();
      setGliding(false);
      setView((current) =>
        zoomAt(
          current,
          Math.exp(-event.deltaY * 0.01),
          (event.clientX - box.left) / box.width,
          (event.clientY - box.top) / box.height,
          aspect,
        ),
      );
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [aspect, controls]);

  const fraction = (event: { clientX: number; clientY: number }): [number, number] => {
    const box = rootRef.current!.getBoundingClientRect();
    return [(event.clientX - box.left) / box.width, (event.clientY - box.top) / box.height];
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || (event.target as Element).closest("button, a, select, input")) {
      return;
    }
    touched.current = true;
    const [x] = fraction(event);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const nearHandle = before && Math.abs(x - split) * rootRef.current!.clientWidth < 26;
    gesture.current = { kind: before && (nearHandle || !zoomed) ? "split" : "pan", moved: false };
    setGliding(false);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const last = pointers.current.get(event.pointerId);
    if (!last || !gesture.current) {
      return;
    }
    const box = rootRef.current!.getBoundingClientRect();
    const dx = event.clientX - last.x;
    const dy = event.clientY - last.y;
    if (!gesture.current.moved && Math.hypot(dx, dy) < 4) {
      return;
    }
    if (!gesture.current.moved) {
      gesture.current.moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }

    if (pointers.current.size === 2 && controls) {
      const other = [...pointers.current].find(([id]) => id !== event.pointerId)![1];
      const previous = Math.hypot(last.x - other.x, last.y - other.y);
      const current = Math.hypot(event.clientX - other.x, event.clientY - other.y);
      const [fx, fy] = fraction({ clientX: (event.clientX + other.x) / 2, clientY: (event.clientY + other.y) / 2 });
      setView((value) => zoomAt(value, current / Math.max(previous, 1), fx, fy, aspect));
    } else if (gesture.current.kind === "split") {
      setSplit(Math.min(1, Math.max(0, fraction(event)[0])));
    } else {
      setView((value) =>
        clampView(
          {
            ...value,
            x: value.x - (dx / box.width) * value.width,
            y: value.y - (dy / box.height) * (value.width / aspect),
          },
          aspect,
        ),
      );
    }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
  };

  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    const wasClick = pointers.current.has(event.pointerId) && gesture.current && !gesture.current.moved;
    pointers.current.delete(event.pointerId);
    if (pointers.current.size === 0) {
      gesture.current = null;
    }
    if (!wasClick || event.type !== "pointerup") {
      return;
    }
    const id = (event.target as Element).closest("[data-event]")?.getAttribute("data-event");
    if (id) {
      onSelect?.(id);
    } else if (selectedId) {
      onSelect?.(null);
    }
  };

  const onHandleKey = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -0.04, ArrowRight: 0.04, Home: -1, End: 1 }[event.key];
    if (step) {
      event.preventDefault();
      touched.current = true;
      setSplit((value) => Math.min(1, Math.max(0, value + step)));
    }
  };

  const zoomBy = (factor: number) => {
    setGliding(true);
    setView((current) => zoomAt(current, factor, 0.5, 0.5, aspect));
  };

  const height = view.width / aspect;
  const scale = UNITS / view.width;
  const left = view.x - view.width / 2;
  const top = view.y - height / 2;
  const box = `0 0 ${UNITS} ${(UNITS / aspect).toFixed(2)}`;

  return (
    <div
      ref={rootRef}
      className={`viewer${zoomed ? " is-zoomed" : ""}${before ? " has-split" : ""}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
    >
      <svg viewBox={box} preserveAspectRatio="none" role="img" aria-label={description}>
        <defs>
          <clipPath id={clipId}>
            <rect x="0" y="0" width={UNITS * split} height={UNITS / aspect + 1} />
          </clipPath>
        </defs>
        <Layer image={after} reference={reference} scale={scale} left={left} top={top} gliding={gliding} />
        {before ? (
          <g clipPath={`url(#${clipId})`}>
            <Layer image={before} reference={reference} scale={scale} left={left} top={top} gliding={gliding} />
          </g>
        ) : null}
        <g className={gliding ? "glide" : undefined} style={{ transform: transformOf(scale, left, top) }}>
          {heat ? <SceneImage image={heat} reference={reference} /> : null}
          {shapes.map(({ event, path }) => {
            const color = FAMILIES[describeLabel(event.label).family].color;
            const selected = event.id === selectedId;
            return (
              <path
                key={event.id}
                data-event={event.id}
                d={path}
                fill={color}
                stroke={selected ? "#ffffff" : color}
                className={`change-shape${selected ? " is-selected" : ""}`}
              >
                <title>{eventName(event)}</title>
              </path>
            );
          })}
        </g>
      </svg>

      {before ? (
        <>
          <span className="stamp stamp-left" style={{ opacity: split > 0.2 ? 1 : 0 }}>{beforeLabel}</span>
          <span className="stamp stamp-right" style={{ opacity: split < 0.8 ? 1 : 0 }}>{afterLabel}</span>
          <div className="split" style={{ left: `${split * 100}%` }}>
            <div
              className="split-handle"
              role="slider"
              tabIndex={0}
              aria-label="Compare the two dates"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(split * 100)}
              aria-valuetext={`${Math.round(split * 100)}% earlier image`}
              onKeyDown={onHandleKey}
            >
              <MoveHorizontal size={18} aria-hidden />
            </div>
          </div>
        </>
      ) : null}

      {controls ? (
        <div className="viewer-zoom">
          <button type="button" onClick={() => zoomBy(1.7)} aria-label="Zoom in"><Plus size={17} /></button>
          <button type="button" onClick={() => zoomBy(1 / 1.7)} disabled={!zoomed} aria-label="Zoom out"><Minus size={17} /></button>
          <button
            type="button"
            onClick={() => {
              setGliding(true);
              setView(fullView(aspect));
              onSelect?.(null);
            }}
            disabled={!zoomed}
            aria-label="Show the whole area"
          >
            <RotateCcw size={16} />
          </button>
        </div>
      ) : null}
      {children}
    </div>
  );
}

function transformOf(scale: number, left: number, top: number): string {
  return `scale(${scale.toFixed(5)}) translate(${(-left).toFixed(3)}px, ${(-top).toFixed(3)}px)`;
}

function Layer(props: { image: ViewerImage; reference: Corners; scale: number; left: number; top: number; gliding: boolean }) {
  return (
    <g className={props.gliding ? "glide" : undefined} style={{ transform: transformOf(props.scale, props.left, props.top) }}>
      <SceneImage image={props.image} reference={props.reference} />
    </g>
  );
}

function SceneImage({ image, reference }: { image: ViewerImage; reference: Corners }) {
  return (
    <image
      href={image.url}
      width={UNITS}
      height={UNITS}
      preserveAspectRatio="none"
      transform={placeImage(image.corners, reference)}
    />
  );
}
