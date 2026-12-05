const selectors = ".photo-item, .mural-header, .christmas-crown, [data-snow-protect], .mural-photo-modal > div";
const pixelScale = .25;

// A small alpha mask shared by the GPU and Canvas 2D implementations.
export function observeSnowMask(viewport: HTMLCanvasElement, change: () => void) {
  const mask = document.createElement("canvas");
  const ctx = mask.getContext("2d");
  if (!ctx) return { mask, dispose() {} };

  let frame = 0;
  let rebuild = true;
  const tracked = new Set<Element>();
  const nearby = new Set<Element>();
  const resize = new ResizeObserver(invalidate);
  const visibility = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!tracked.has(target)) continue;
      if (isIntersecting) nearby.add(target);
      else nearby.delete(target);
    }
    invalidate();
  }, { rootMargin: "32px" });

  function invalidate() {
    if (!frame) frame = requestAnimationFrame(update);
  }

  function update() {
    frame = 0;
    if (!ctx) return;
    if (rebuild) {
      rebuild = false;
      const next = new Set(document.querySelectorAll(selectors));
      for (const element of tracked) {
        if (next.has(element)) continue;
        visibility.unobserve(element);
        resize.unobserve(element);
        tracked.delete(element);
        nearby.delete(element);
      }
      for (const element of next) {
        if (tracked.has(element)) continue;
        tracked.add(element);
        nearby.add(element);
        visibility.observe(element);
        resize.observe(element);
      }
    }

    const width = viewport.clientWidth;
    const height = viewport.clientHeight;
    const cols = Math.max(1, Math.ceil(width * pixelScale));
    const rows = Math.max(1, Math.ceil(height * pixelScale));
    if (mask.width !== cols) mask.width = cols;
    if (mask.height !== rows) mask.height = rows;
    ctx.clearRect(0, 0, cols, rows);
    ctx.fillStyle = "#000";
    ctx.shadowColor = "#000";
    ctx.shadowBlur = 4;
    const origin = viewport.getBoundingClientRect();
    for (const element of nearby) {
      const { left, top, right, bottom, width: w, height: h } = element.getBoundingClientRect();
      if (!w || !h || bottom < origin.top - 24 || top > origin.bottom + 24) continue;
      // Extend the solid center slightly so interpolation never tints a photo edge.
      const x = Math.floor((left - origin.left) * pixelScale) - 1;
      const y = Math.floor((top - origin.top) * pixelScale) - 1;
      ctx.fillRect(x, y, Math.ceil((right - origin.left) * pixelScale) - x + 1,
        Math.ceil((bottom - origin.top) * pixelScale) - y + 1);
    }
    change();
  }

  const mutations = new MutationObserver((records) => {
    if (!records.some(({ addedNodes, removedNodes }) => [...addedNodes, ...removedNodes].some(
      (node) => node instanceof Element && (node.matches(selectors) || node.querySelector(selectors)),
    ))) return;
    rebuild = true;
    invalidate();
  });
  mutations.observe(document.body, { childList: true, subtree: true });
  resize.observe(viewport);
  window.addEventListener("scroll", invalidate, { passive: true, capture: true });
  window.addEventListener("resize", invalidate, { passive: true });
  document.addEventListener("animationend", invalidate);
  invalidate();
  return {
    mask,
    dispose() {
      cancelAnimationFrame(frame);
      mutations.disconnect();
      resize.disconnect();
      visibility.disconnect();
      window.removeEventListener("scroll", invalidate, true);
      window.removeEventListener("resize", invalidate);
      document.removeEventListener("animationend", invalidate);
    },
  };
}
