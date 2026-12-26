import { Component } from "react";
import type { ErrorInfo, ReactNode } from "react";
import { useDeck } from "../lib/deckContext";

interface SceneBoundaryProps {
  children: ReactNode;
  fallback: ReactNode;
}

interface SceneBoundaryState {
  hasError: boolean;
}

export class SceneBoundary extends Component<SceneBoundaryProps, SceneBoundaryState> {
  state: SceneBoundaryState = { hasError: false };

  static getDerivedStateFromError(): SceneBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error("scene render failed", error, info);
  }

  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

export function SceneErrorFallback() {
  const { goTo } = useDeck();
  return (
    <section className="scene scene-error">
      <h1 className="scene-title">
        这一幕没有渲染出来<span className="accent">。</span>
      </h1>
      <p className="scene-lede">
        数据仍然在。可以先回到封面，或者按 R 重播本步。
      </p>
      <div className="scene-error-actions">
        <button type="button" className="btn btn-primary" onClick={() => goTo("home")}>
          回到封面
        </button>
      </div>
    </section>
  );
}
