/**
 * Keeps one app-owned WebGL scene active at a time. MapLibre still owns its canvas;
 * the lease prevents a second scene from creating a competing context while a map
 * is mounted and gives every scene a single cleanup path.
 */
class WebGLContextManager {
  private activeLease: symbol | null = null;

  supportsWebGL(): boolean {
    if (typeof window === "undefined") return false;
    try {
      const canvas = document.createElement("canvas");
      const context = (canvas.getContext("webgl") ??
        canvas.getContext("experimental-webgl")) as WebGLRenderingContext | null;
      if (!context) return false;
      const loseContext = context.getExtension("WEBGL_lose_context");
      loseContext?.loseContext();
      return true;
    } catch {
      return false;
    }
  }

  acquire(owner: string): (() => void) | null {
    if (this.activeLease) return null;

    const lease = Symbol(owner);
    this.activeLease = lease;
    let released = false;

    return () => {
      if (released) return;
      released = true;
      if (this.activeLease === lease) this.activeLease = null;
    };
  }
}

export const sharedWebGLContextManager = new WebGLContextManager();
