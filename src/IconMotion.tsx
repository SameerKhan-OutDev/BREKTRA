import { useEffect } from "react";

type Play = (part: SVGElement, frames: Keyframe[], duration?: number, delay?: number) => void;

// Lucide aliases resolve to the rendered names (Layers3 → layers, Settings2 → settings2).
// Work on the original strokes so size, stroke weight and accessible names stay intact.
function gesture(icon: SVGSVGElement, control: Element, play: Play) {
  const parts = Array.from(icon.children) as SVGElement[];
  const name = Array.from(icon.classList).find(c => c.startsWith("lucide-"))?.slice(7);
  const move = (part: SVGElement, pose: string, delay = 0, duration = 380) =>
    play(part, [{ transform: "none" }, { transform: pose }, { transform: "none" }], duration, delay);
  const trace = (part: SVGElement, delay = 0, reverse = false) => {
    if (!(part instanceof SVGGeometryElement)) return;
    const length = part.getTotalLength();
    if (!length) return;
    play(part, [
      { strokeDasharray: String(length), strokeDashoffset: String(reverse ? -length : length), opacity: .35 },
      { strokeDasharray: String(length), strokeDashoffset: "0", opacity: 1 },
    ], 350, delay);
  };
  const blink = (part: SVGElement, delay = 0) =>
    play(part, [{ opacity: 1 }, { opacity: .22 }, { opacity: 1 }], 300, delay);
  const [first, second, third] = parts;
  switch (name) {
    case "layout-dashboard":
      return parts.forEach((p, i) => move(p, "translateY(-1px) scale(.78)", [0, 48, 144, 96][i], 290));
    case "layers":
      return parts.forEach((p, i) => move(p, 'translateY(' + (i - 1) * 1.8 + 'px)', i * 30));
    case "users":
      if (control.getAttribute("data-motion") === "leads") {
        move(second, "translateY(-1.6px)");
        return parts.slice(2).forEach(p => move(p, "translateX(-1.6px)", 95));
      }
      return parts.forEach((p, i) => move(p, i < 2 ? "translateX(1px)" : "translateX(-2px)", i < 2 ? 40 : 0));
    case "list-checks":
      trace(second); return trace(first, 110);
    case "check": case "check-check":
      return parts.forEach((p, i) => trace(p, i * 90, true));
    case "circle-check": case "shield-check": case "user-check":
      return trace(parts.at(-1)!);
    case "message-square":
      return play(first, ["none", "scale(1.04,.88)", "translateY(-2px) scale(.96,1.06)", "none"].map(transform => ({ transform })));
    case "activity":
      return play(first, [1, .55, 1.13, .85, 1].map(y => ({ transform: 'scaleY(' + y + ')' })), 530);
    case "settings2":
      // Slide the knobs along their tracks, keeping the existing sliders silhouette.
      move(first, "translateX(2px) scaleX(.56)", 60);
      move(second, "translateX(-2px) scaleX(.56)");
      move(third, "translateX(-4px)");
      return move(parts[3], "translateX(4px)", 60);
    case "send":
      return play(icon, [
        { transform: "none", opacity: 1 }, { transform: "translate(-1px,1px)", offset: .18 },
        { transform: "translate(7px,-7px)", opacity: 0, offset: .48 },
        { transform: "translate(-5px,5px)", opacity: 0, offset: .49 },
        { transform: "none", opacity: 1 },
      ], 520);
    case "bell":
      return play(icon, [0,-15,11,-6,3,0].map(deg => ({ transformOrigin: "50% 12%", transform: 'rotate(' + deg + 'deg)' })), 610);
    case "search":
      return play(icon, ["none","translate(-1.6px,-1px)","translate(1.5px,-1px)","none"].map(transform => ({ transform })), 490);
    case "sparkles":
      return parts.forEach((p, i) => play(p, [
        { opacity: .25, transform: "scale(.48)" }, { opacity: 1, transform: "scale(1.13)" },
        { opacity: .68, transform: "scale(.91)" }, { opacity: 1, transform: "none" },
      ], i ? 330 : 470, i ? (i < 3 ? 85 : 160) : 0));
    case "monitor": return move(first, "scaleY(.82) translateY(1px)");
    case "arrow-left": return move(icon, "translateX(-2px)");
    case "arrow-right": case "chevron-right": return move(icon, "translateX(2px)");
    case "arrow-up-right": return move(icon, "translate(2px,-2px)");
    case "arrow-down-left": return move(icon, "translate(-2px,2px)");
    case "external-link": return [first, second].forEach(p => move(p, "translate(1.6px,-1.6px)"));
    case "chevron-down": return move(first, "translateY(2px)");
    case "refresh-cw": case "loader-circle":
      return play(icon, [{ transform: "rotate(0)" }, { transform: "rotate(360deg)" }], 590);
    case "trash2": return [first, third].forEach(p => move(p, "translateY(-1.5px) rotate(-7deg)"));
    case "download": return [second, third].forEach(p => move(p, "translateY(2.5px)"));
    case "copy": return move(first, "translate(-3px,-3px)");
    case "mail": return move(second, "translateY(-2px) scaleY(.55)");
    case "eye": return move(second, "translateX(2px)");
    case "eye-off": return trace(parts.at(-1)!);
    case "key-round": return move(icon, "rotate(-22deg)");
    case "lock-keyhole": return move(third, "translateY(-2px)");
    case "user-round": return move(first, "translateY(-1.5px)");
    case "user-plus": return parts.slice(2).forEach((p, i) => trace(p, 70 * i));
    case "plus": return move(second, "scaleY(.2)");
    case "x": case "circle-x": return parts.slice(-2).forEach((p, i) => trace(p, i * 80));
    case "play": return move(first, "translateX(2px) scaleX(.85)");
    case "pause": case "circle-pause": return parts.slice(-2).forEach((p,i) => move(p, i ? "translateX(-2px)" : "translateX(2px)"));
    case "square": return trace(first);
    case "menu": return parts.forEach((p,i) => move(p, "scaleX(.6)", i * 55));
    case "ellipsis": return parts.forEach((p,i) => move(p, "translateY(-2px)", i * 65));
    case "clock3": return play(second, [0, 35, 0].map(d => ({ transformBox: "view-box", transform: 'rotate(' + d + 'deg)' })));
    case "circle-help": trace(second); return blink(third, 160);
    case "book-open": return move(second, "scaleX(.8)");
    case "box": trace(second); return trace(third, 100);
    case "link2": move(first, "translateX(1.5px)"); return move(second, "translateX(-1.5px)");
    case "database": return parts.slice(0, 2).forEach((p,i) => move(p, "translateY(-1.3px)", i * 70));
    case "file-spreadsheet": return parts.slice(2).forEach((p,i) => blink(p,i * 45));
    case "earth": return parts.slice(0,3).forEach(p => move(p, "translateX(1.5px)"));
    case "flask-conical": return move(second, "rotate(-14deg)");
    case "filter": return move(first, "scaleX(.76) translateY(1px)");
    case "moon": return move(first, "translateY(-1px) rotate(-14deg)");
    case "sun": return parts.slice(1).forEach((p,i) => blink(p,i * 24));
    case "mouse-pointer2": return move(first, "translate(-2px,-2px)");
    case "target": return parts.forEach((p,i) => move(p, "scale(.8)", i * 55));
    case "wifi": return parts.slice(1).reverse().forEach((p,i) => blink(p, i * 75));
    case "zap": blink(first); return move(icon, "translate(-1px,1.5px)", 40, 240);
  }
}

const controls = 'button, a[href], summary, [role="button"], .search-input, .team-search, .appearance-option';
const surfaces = ".stat-card, .campaign-card, .integration-card, .profile-card, .appearance-option, .opportunity-card";

export function IconMotion() {
  useEffect(() => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const running = new Map<SVGElement, Animation>();
    const play: Play = (part, frames, duration = 430, delay = 0) => {
      running.get(part)?.cancel();
      const animation = part.animate(frames, { duration, delay, easing: "cubic-bezier(.25,.68,.34,1)" });
      running.set(part, animation);
      animation.onfinish = animation.oncancel = () => {
        if (running.get(part) === animation) running.delete(part);
      };
    };

    const respond = (event: Event) => {
      if (reduced.matches || !(event.target instanceof Element)) return;
      const control = event.target.closest(controls);
      if (!control || control.matches(':disabled, [aria-disabled="true"], .brand-motion')) return;
      if (event instanceof PointerEvent && event.type === "pointerover" &&
          (event.pointerType === "touch" || (event.relatedTarget instanceof Node && control.contains(event.relatedTarget)))) return;
      if (event.type === "focusin" && !event.target.matches(":focus-visible")) return;
      for (const icon of control.querySelectorAll<SVGSVGElement>("svg.lucide")) {
        if (icon.closest(controls) !== control || icon.closest(".spin") || !icon.animate) continue;
        gesture(icon, control, play);
      }
    };

    // Coalesce pointer events and update only the illuminated card, outside React.
    let frame = 0;
    let lit: HTMLElement | null = null;
    const clearLight = () => {
      cancelAnimationFrame(frame);
      lit?.removeAttribute("data-lit");
      lit = null;
    };
    const follow = (event: PointerEvent) => {
      if (reduced.matches || event.pointerType !== "mouse") return;
      const card = event.target instanceof Element ? event.target.closest<HTMLElement>(surfaces) : null;
      if (lit !== card) clearLight();
      if (!card) return;
      lit = card;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rect = card.getBoundingClientRect();
        card.style.setProperty("--light-x", Math.round(event.clientX - rect.left) + "px");
        card.style.setProperty("--light-y", Math.round(event.clientY - rect.top) + "px");
        card.setAttribute("data-lit", "");
      });
    };
    const stop = () => {
      clearLight();
      running.forEach(animation => animation.cancel());
      running.clear();
    };
    const listeners = new AbortController();
    const options = { signal: listeners.signal, capture: true, passive: true };
    for (const type of ["pointerover", "focusin", "click"]) document.addEventListener(type, respond, options);
    document.addEventListener("pointermove", follow, options);
    document.documentElement.addEventListener("pointerleave", clearLight, { signal: listeners.signal });
    window.addEventListener("blur", clearLight, { signal: listeners.signal });
    reduced.addEventListener("change", stop, options);
    return () => { listeners.abort(); stop(); };
  }, []);
  return null;
}
