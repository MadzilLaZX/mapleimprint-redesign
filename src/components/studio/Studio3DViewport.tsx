"use client";

// Round 4B Phase 4/5 -- Priority 1 crash fix: WebGL context creation can fail entirely (no GPU,
// software rendering disabled, a locked-down browser/VM) or be lost mid-session. @react-three/fiber's
// <Canvas> calls into THREE.WebGLRenderer synchronously on mount, and when context creation fails it
// throws -- with nothing local to catch it, that error bubbles all the way to Next's own global error
// overlay and takes down the whole Studio session (reproduced: "THREE.WebGLRenderer: Error creating
// WebGL context." followed by Next's "This page couldn't load", confirmed via `chromium.launch({
// args: ['--disable-webgl'] })`). This wraps just the 3D viewport -- the 2D editor (CanvasStage) and
// every bit of design state live entirely outside it, in the parent, so a WebGL failure here can
// never touch them. The parent is expected to flip its own view-mode state back to "2d" in
// `onUnavailable`, which unmounts this component and renders the already-fully-functional 2D editor
// in its place -- "falling back" is really just "stop trying to show a preview," not a separate
// recovery path that itself needs to preserve anything.
import { Component, useEffect, useRef, useState, type ReactNode } from "react";

class ThreeDErrorBoundary extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Probes WebGL2 support on a detached, never-attached canvas -- mirrors the real check
 *  @react-three/fiber performs, without ever touching the actual preview's canvas/renderer. */
function supportsWebGL(): boolean {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl || gl.isContextLost()) return false;
    gl.getExtension("WEBGL_lose_context")?.loseContext();
    return true;
  } catch {
    return false;
  }
}

/** Wraps a 3D preview (Flat3DPreview/Mug3DPreview) so a WebGL failure -- at first mount, or later via
 *  a lost context -- degrades to calling `onUnavailable()` instead of crashing the Studio session.
 *  The initial probe is synchronous (WebGL2 context creation is cheap and immediate), so there's no
 *  separate "checking" state to render -- `failed` is known before the first paint. */
export function Studio3DViewport({ children, onUnavailable }: { children: ReactNode; onUnavailable: () => void }) {
  const host = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(() => !supportsWebGL());
  const notifiedRef = useRef(false);

  useEffect(() => {
    if (!failed || notifiedRef.current) return;
    notifiedRef.current = true;
    onUnavailable();
  }, [failed, onUnavailable]);

  useEffect(() => {
    const root = host.current;
    if (!root) return;
    const onLost = () => setFailed(true);
    root.addEventListener("webglcontextlost", onLost, true);
    root.addEventListener("webglcontextcreationerror", onLost, true);
    return () => {
      root.removeEventListener("webglcontextlost", onLost, true);
      root.removeEventListener("webglcontextcreationerror", onLost, true);
    };
  }, []);

  if (failed) {
    return <div ref={host} className="h-full w-full" />;
  }

  return (
    <div ref={host} className="h-full w-full">
      <ThreeDErrorBoundary onFail={() => setFailed(true)}>{children}</ThreeDErrorBoundary>
    </div>
  );
}
