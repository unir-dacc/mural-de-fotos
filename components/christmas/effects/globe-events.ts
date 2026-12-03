export const snowGlobeEvent = "mural:snow-globe";

export type GlobeOrigin = { x: number; y: number };

export function likeOrigin(event: {
  detail: number; clientX: number; clientY: number; currentTarget: HTMLElement;
}): GlobeOrigin {
  const box = event.currentTarget.getBoundingClientRect();
  return event.detail
    ? { x: event.clientX, y: event.clientY }
    : { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

export function celebrateLike(origin: GlobeOrigin) {
  if (document.documentElement.dataset.season === "christmas") {
    window.dispatchEvent(new CustomEvent(snowGlobeEvent, { detail: origin }));
  }
}
