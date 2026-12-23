/* Edge refraction that works in every browser.

   backdrop-filter can only refract in Chromium, so the glass holds its own copy of the
   backdrop, lined up with the original, and bends that with an ordinary SVG filter. */
const SVG_NS = "http://www.w3.org/2000/svg";
const PAD = 16; // the copy is filtered slightly oversize so the blur never thins out at the rim
const attached = new Set<() => void>();
let filterCount = 0;

/** Realign the glass. Scrolling and resizing are handled; call this if you move the backdrop yourself. */
export function syncGlass() {
  for (const sync of attached) sync();
}

function track(sync: () => void) {
  if (!attached.size) {
    window.addEventListener("scroll", syncGlass, { capture: true, passive: true });
    window.addEventListener("resize", syncGlass);
  }
  attached.add(sync);
  return () => {
    attached.delete(sync);
    if (attached.size) return;
    window.removeEventListener("scroll", syncGlass, { capture: true });
    window.removeEventListener("resize", syncGlass);
  };
}

/* Red and green say how far to shift each pixel; 128 means stay put. */
function displacementMap(w: number, h: number, r: number, bezel: number) {
  const canvas = document.createElement("canvas");
  canvas.width = w + PAD * 2;
  canvas.height = h + PAD * 2;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const img = ctx.createImageData(canvas.width, canvas.height);
  // Signed distance to a rounded rectangle: negative inside
  const sdf = (x: number, y: number) => {
    const qx = Math.abs(x - w / 2) - (w / 2 - r);
    const qy = Math.abs(y - h / 2) - (h / 2 - r);
    return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
  };
  let i = 0;
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++, i += 4) {
      const px = x - PAD + 0.5;
      const py = y - PAD + 0.5;
      const inset = Math.max(0, -sdf(px, py));
      let dx = 0;
      let dy = 0;
      if (inset < bezel) {
        const nx = sdf(px + 1, py) - sdf(px - 1, py);
        const ny = sdf(px, py + 1) - sdf(px, py - 1);
        const len = Math.hypot(nx, ny) || 1;
        const strength = (1 - inset / bezel) ** 2;
        dx = (-nx / len) * strength;
        dy = (-ny / len) * strength;
      }
      img.data[i] = 128 + dx * 127;
      img.data[i + 1] = 128 + dy * 127;
      img.data[i + 2] = 128;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL();
}

function svgEl(name: string, attrs: Record<string, string | number>) {
  const node = document.createElementNS(SVG_NS, name);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  return node;
}

type Backdrop = HTMLElement | SVGSVGElement;
type Parts = { glass: HTMLElement; defs: SVGSVGElement; view: HTMLElement; backdrop: Backdrop; bezel: number };

/** Turns refraction on for one glass element. Returns a cleanup function. */
export function attachGlass({ glass, defs, view, backdrop, bezel }: Parts) {
  if (backdrop.contains(glass)) {
    console.error("Glass: the backdrop must sit beside the glass, not contain it. Showing frosted glass.");
    return () => {};
  }

  /* The copy, and the link from each original node to its twin */
  let copy: Backdrop;
  let twins: WeakMap<Node, Element>;
  let last = "";
  const clone = () => {
    copy = backdrop.cloneNode(true) as Backdrop;
    twins = new WeakMap();
    const to = copy.querySelectorAll("*");
    backdrop.querySelectorAll("*").forEach((node, i) => twins.set(node, to[i]));
    for (const node of [copy, ...to]) node.removeAttribute("id");
    Object.assign(copy.style, {
      position: "absolute", inset: "0 auto auto 0", margin: "0", maxWidth: "none", maxHeight: "none",
      boxSizing: "border-box", transformOrigin: "0 0",
    });
    view.replaceChildren(copy);
    last = "";
  };
  const sync = () => {
    const a = backdrop.getBoundingClientRect();
    const b = glass.getBoundingClientRect();
    const next = [a.left - b.left + PAD, a.top - b.top + PAD, a.width, a.height].join();
    if (next === last) return;
    last = next;
    copy.style.transform = `translate(${a.left - b.left + PAD}px, ${a.top - b.top + PAD}px)`;
    copy.style.width = `${a.width}px`;
    copy.style.height = `${a.height}px`;
  };

  const draw = () => {
    const w = glass.offsetWidth; // layout size, ignores transforms
    const h = glass.offsetHeight;
    if (!w || !h) return;
    const radius = Math.min(parseFloat(getComputedStyle(glass).borderTopLeftRadius) || 0, w / 2, h / 2);
    const depth = Math.min(bezel, w / 2, h / 2);
    const href = displacementMap(w, h, radius, depth);
    if (!href) return;
    const id = `glass-${++filterCount}`; // new each time: Safari caches filter results by id
    // Percentages only: Safari measures pixel regions from the page corner, not the element
    const filter = svgEl("filter", { id, x: "0%", y: "0%", width: "100%", height: "100%", "color-interpolation-filters": "sRGB" });
    filter.append(
      svgEl("feImage", { preserveAspectRatio: "none", result: "map", href }),
      // a scale above the bezel folds the image over itself
      svgEl("feDisplacementMap", { in: "SourceGraphic", in2: "map", scale: depth, xChannelSelector: "R", yChannelSelector: "G" }),
    );
    defs.replaceChildren(filter);
    view.style.filter = `url(#${id})`;
    glass.dataset.refracting = "";
    sync();
  };

  let frame = 0;
  const resize = new ResizeObserver(() => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(draw);
  });
  const mirror = new MutationObserver((changes) => {
    if (changes.some((c) => c.type !== "attributes")) {
      clone();
      return sync();
    }
    for (const { target, attributeName: name } of changes) {
      if (!name || name === "id") continue;
      if (target === backdrop) {
        if (name === "style") sync();
        else copyAttribute(backdrop, copy, name);
      } else {
        const twin = twins.get(target);
        if (twin) copyAttribute(target as Element, twin, name);
      }
    }
  });

  clone();
  draw(); // now, not next frame, so the glass never flashes unrefracted
  resize.observe(glass);
  resize.observe(backdrop);
  mirror.observe(backdrop, { subtree: true, childList: true, characterData: true, attributes: true });
  const untrack = track(sync);

  return () => {
    untrack();
    mirror.disconnect();
    resize.disconnect();
    cancelAnimationFrame(frame);
    view.replaceChildren();
    view.style.filter = "";
    defs.replaceChildren();
    delete glass.dataset.refracting;
  };
}

function copyAttribute(from: Element, to: Element, name: string) {
  const value = from.getAttribute(name);
  if (value === null) to.removeAttribute(name);
  else to.setAttribute(name, value);
}
