import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import type { Variants } from "motion/react";
import { Directory } from "./components/Directory";
import { Footer } from "./components/Footer";
import { SceneBoundary, SceneErrorFallback } from "./components/SceneBoundary";
import { TopBar } from "./components/TopBar";
import { FLOWS, findSceneIndex, hashFor, parseHash } from "./deck";
import { DeckContext } from "./lib/deckContext";
import type { DeckContextValue, OverlayKey } from "./lib/deckContext";
import { loadDeckData } from "./lib/loadData";
import type { DeckData } from "./lib/loadData";
import { isSemanticEvent } from "./lib/sequence";
import type { FlowKey, LibraryKey } from "./lib/types";
import { getSceneComponent } from "./scenes";

type Indices = Record<FlowKey, number>;

const EXPO_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

const pageVariants: Variants = {
  enter: (direction: number) => ({
    opacity: 0,
    y: direction >= 0 ? 18 : -18,
  }),
  center: {
    opacity: 1,
    y: 0,
    transition: { duration: 0.52, ease: EXPO_EASE },
  },
  exit: (direction: number) => ({
    opacity: 0,
    y: direction >= 0 ? -12 : 12,
    transition: { duration: 0.18, ease: "easeIn" },
  }),
};

function BootScreen({
  error,
  onRetry,
}: {
  error: string | null;
  onRetry: () => void;
}) {
  return (
    <div className="boot-screen">
      <div className="boot-brand">
        <span className="brand-mark" aria-hidden="true">
          析
        </span>
        <span>从日志，到等级</span>
      </div>
      {error ? (
        <div className="boot-error">
          <h1>数据没有装载进来。</h1>
          <p>{error}</p>
          <button type="button" className="btn btn-primary" onClick={onRetry}>
            再试一次
          </button>
        </div>
      ) : (
        <>
          <p className="boot-status">正在装载数据…</p>
          <div className="boot-meter" aria-hidden="true">
            <span />
          </div>
        </>
      )}
    </div>
  );
}

export default function App() {
  const [data, setData] = useState<DeckData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loadVersion, setLoadVersion] = useState(0);

  const initialHash = useRef(parseHash(window.location.hash));
  const [flow, setFlow] = useState<FlowKey>(initialHash.current?.flow ?? "home");
  const [indices, setIndices] = useState<Indices>({
    home: initialHash.current?.flow === "home" ? initialHash.current.index : 0,
    main: initialHash.current?.flow === "main" ? initialHash.current.index : 0,
    library: initialHash.current?.flow === "library" ? initialHash.current.index : 0,
    standard: initialHash.current?.flow === "standard" ? initialHash.current.index : 0,
  });
  const [direction, setDirection] = useState(1);
  const [playKey, setPlayKey] = useState(0);
  const [overlay, setOverlay] = useState<OverlayKey>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [selectedEventOrder, setSelectedEventOrder] = useState<number | null>(null);
  const [libraryMode, setLibraryMode] = useState<LibraryKey>("human");
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setError(null);
    const controller = new AbortController();
    loadDeckData(controller.signal)
      .then((result) => {
        setData(result);
      })
      .catch((caught: unknown) => {
        if (controller.signal.aborted) return;
        setError(caught instanceof Error ? caught.message : String(caught));
      });
    return () => controller.abort();
  }, [loadAttempt]);

  useEffect(() => {
    function onFullscreenChange() {
      setIsFullscreen(Boolean(document.fullscreenElement));
    }
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, []);

  const currentFlow = FLOWS[flow];
  const sceneIndex = Math.min(indices[flow], currentFlow.scenes.length - 1);
  const currentScene = currentFlow.scenes[sceneIndex];
  const currentSceneId = currentScene.id;
  const isHome = flow === "home";

  useEffect(() => {
    if (sceneIndex !== indices[flow]) {
      setIndices((previous) => ({ ...previous, [flow]: sceneIndex }));
    }
  }, [flow, indices, sceneIndex]);

  useEffect(() => {
    stageRef.current?.scrollTo({ top: 0 });
  }, [flow, currentSceneId, playKey]);

  useEffect(() => {
    if (!data) return;
    const nextHash = hashFor(flow, currentSceneId);
    const nextUrl = `${window.location.pathname}${window.location.search}${nextHash}`;
    if (window.location.hash !== nextHash) {
      window.history.replaceState(null, "", nextUrl);
    }
    document.title =
      flow === "standard"
        ? "评估标准 · 用 AI 做研发"
        : currentSceneId === "cover"
          ? "从日志，到等级"
          : `${currentScene.nav} · 从日志，到等级`;
  }, [data, flow, currentSceneId, currentScene.nav]);

  useEffect(() => {
    function onHashChange() {
      const parsed = parseHash(window.location.hash);
      if (!parsed) return;
      const canonicalHash = hashFor(parsed.flow, parsed.sceneId);
      if (window.location.hash !== canonicalHash) {
        window.history.replaceState(
          null,
          "",
          `${window.location.pathname}${window.location.search}${canonicalHash}`,
        );
      }
      setFlow(parsed.flow);
      setIndices((previous) => ({ ...previous, [parsed.flow]: parsed.index }));
      setOverlay(null);
      setDirection(1);
    }
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const goNext = useCallback(() => {
    setIndices((previous) => {
      const total = FLOWS[flow].scenes.length;
      const current = previous[flow];
      if (current >= total - 1) return previous;
      return { ...previous, [flow]: current + 1 };
    });
    setDirection(1);
  }, [flow]);

  const goPrev = useCallback(() => {
    setIndices((previous) => {
      const current = previous[flow];
      if (current <= 0) return previous;
      return { ...previous, [flow]: current - 1 };
    });
    setDirection(-1);
  }, [flow]);

  const goTo = useCallback((targetFlow: FlowKey, sceneId?: string) => {
    const index = sceneId ? findSceneIndex(targetFlow, sceneId) : 0;
    setFlow(targetFlow);
    setIndices((previous) => ({ ...previous, [targetFlow]: index }));
    setDirection(1);
    setOverlay(null);
  }, []);

  const switchFlow = useCallback((targetFlow: FlowKey) => {
    setFlow(targetFlow);
    setDirection(1);
    setOverlay(null);
  }, []);

  const replay = useCallback(() => {
    setPlayKey((previous) => previous + 1);
  }, []);

  const openDirectory = useCallback(() => setOverlay("directory"), []);
  const closeOverlay = useCallback(() => setOverlay(null), []);

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen?.().catch(() => undefined);
      return;
    }
    void document.documentElement.requestFullscreen?.().catch(() => undefined);
  }, []);

  useEffect(() => {
    function isEditable(target: EventTarget | null): boolean {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return (
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        target.isContentEditable
      );
    }

    function onKeyDown(event: KeyboardEvent) {
      if (!data) return;
      if (isEditable(event.target)) return;
      if (event.defaultPrevented) return;

      if (event.key === "Escape") {
        if (overlay) {
          event.preventDefault();
          closeOverlay();
        }
        return;
      }

      if (overlay) {
        if (event.key.toLowerCase() === "m" && overlay === "directory") {
          event.preventDefault();
          closeOverlay();
        }
        return;
      }

      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (isHome) {
        const key = event.key.toLowerCase();
        if (key === "m") {
          event.preventDefault();
          openDirectory();
        } else if (key === "f") {
          event.preventDefault();
          toggleFullscreen();
        }
        return;
      }

      switch (event.key) {
        case "ArrowRight":
        case "PageDown":
          event.preventDefault();
          goNext();
          break;
        case "ArrowLeft":
        case "PageUp":
          event.preventDefault();
          goPrev();
          break;
        case "m":
        case "M":
          event.preventDefault();
          openDirectory();
          break;
        case "f":
        case "F":
          event.preventDefault();
          toggleFullscreen();
          break;
        case "r":
        case "R":
          event.preventDefault();
          replay();
          break;
        default:
          break;
      }
    }

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    data,
    overlay,
    closeOverlay,
    goNext,
    goPrev,
    openDirectory,
    replay,
    toggleFullscreen,
    isHome,
  ]);

  if (!data) {
    return (
      <BootScreen
        error={error}
        onRetry={() => {
          setLoadAttempt((value) => value + 1);
          setLoadVersion((value) => value + 1);
        }}
      />
    );
  }

  const semantic = data.atlas.events.filter(isSemanticEvent);
  const selectedEvent =
    data.atlas.events.find(
      (event) =>
        event.order === selectedEventOrder &&
        (event.kind === "human" || event.kind === "assistant"),
    ) ?? semantic[0];

  if (!selectedEvent) {
    return (
      <BootScreen
        error="数据里没有任何话语事件。"
        onRetry={() => setLoadAttempt((value) => value + 1)}
      />
    );
  }

  const SceneComponent = getSceneComponent(flow, currentSceneId);
  const sceneCount = currentFlow.scenes.length;

  const contextValue: DeckContextValue = {
    flow,
    scene: currentScene,
    sceneIndex,
    sceneCount,
    flowMeta: currentFlow,
    atlas: data.atlas,
    libraryData: data.library,
    selectedEvent,
    selectedEventOrder: selectedEvent.order,
    selectEvent: (order: number) => setSelectedEventOrder(order),
    libraryMode,
    setLibraryMode,
    goNext,
    goPrev,
    goTo,
    switchFlow,
    replay,
    overlay,
    openDirectory,
    closeOverlay,
    isFullscreen,
    toggleFullscreen,
  };

  return (
    <DeckContext.Provider value={contextValue}>
      <MotionConfig reducedMotion="user">
        <div
          className={`app${isHome ? " app-home" : ""}`}
          data-flow={flow}
          data-load-version={loadVersion}
        >
          {isHome ? null : <TopBar />}
          <main className="stage" ref={stageRef}>
            <AnimatePresence mode="wait" initial={false} custom={direction}>
              <motion.div
                key={`${flow}:${currentSceneId}`}
                className="scene-pager"
                custom={direction}
                variants={pageVariants}
                initial="enter"
                animate="center"
                exit="exit"
              >
                <div key={playKey} className="scene-mount">
                  <div className="page-width stage-pad">
                    <SceneBoundary fallback={<SceneErrorFallback />}>
                      <SceneComponent />
                    </SceneBoundary>
                  </div>
                </div>
              </motion.div>
            </AnimatePresence>
          </main>
          {isHome ? null : <Footer />}
          <AnimatePresence>
            {overlay === "directory" ? <Directory key="directory" /> : null}
          </AnimatePresence>
          <div className="sr-only" aria-live="polite">
            {currentScene.title}
          </div>
        </div>
      </MotionConfig>
    </DeckContext.Provider>
  );
}
