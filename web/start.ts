// Keep the ThreeRT package, the desktop build and the browser on the same site root.
import '../src/main.ts';

// A web build can include an optional recording and side-by-side measurement viewer.
const report = document.getElementById('report') as HTMLAnchorElement | null;
report?.addEventListener('click', () => {
  const t = (globalThis as { cove?: { state: { t: number } } }).cove?.state.t;
  if (t !== undefined) report.href = 'report.html?t=' + t;
});
