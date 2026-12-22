/**
 * Keeps a loop alive while the tab is in the background. requestAnimationFrame stops there and page timers are
 * throttled to 1 Hz, but a worker's timer is not, so the host of a shared match doesn't freeze it for everyone
 * by switching to another window. `onHiddenTick(fn)` calls `fn` ~20 times a second, only while the tab is hidden.
 */
const fns = new Set<() => void>();
let worker: Worker | null = null;

function run(): void {
  if (worker || !fns.size) return;
  try {
    worker = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),50)'], { type: 'text/javascript' })));
    worker.onmessage = () => { if (document.hidden) fns.forEach((f) => f()); };
  } catch { /* no workers: the match just pauses while hidden */ }
}

export function onHiddenTick(fn: () => void): () => void {
  fns.add(fn);
  run();
  return () => { fns.delete(fn); if (!fns.size) { worker?.terminate(); worker = null; } };
}

/** requestAnimationFrame loop for full-screen mini-games; `alive` also ticks it in a hidden tab (shared matches). */
export function gameLoop(fn: (now: number) => void, alive: boolean): () => void {
  let raf = 0, on = true;
  const f = (now: number) => { if (!on) return; raf = requestAnimationFrame(f); fn(now); };
  raf = requestAnimationFrame(f);
  const off = alive ? onHiddenTick(() => on && fn(performance.now())) : null;
  return () => { on = false; cancelAnimationFrame(raf); off?.(); };
}
