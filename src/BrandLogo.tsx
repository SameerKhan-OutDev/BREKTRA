import { useRef, useState, type MouseEvent } from "react";
import "./brand-logo.css";

export function BrandLogo({ tiny = false, onHome }: { tiny?: boolean; onHome?: () => void }) {
  const [launched, setLaunched] = useState(false);
  const pointerInside = useRef(false);
  const motion = {
    "data-launched": launched || undefined,
    onPointerEnter: () => { pointerInside.current = true; setLaunched(false); },
    onPointerLeave: () => { pointerInside.current = false; setLaunched(false); },
    onBlur: () => { if (!pointerInside.current) setLaunched(false); },
  };
  const activate = (event: MouseEvent) => {
    setLaunched(true);
    if (onHome && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      onHome();
    }
  };
  const mark = <span className={tiny ? "tiny-brand brand-mark" : "brand-symbol brand-mark"} aria-hidden="true">
    b<span className="brand-arrow">↗</span>
  </span>;
  if (onHome) return <a className="brand brand-motion" href="#dashboard" {...motion} onClick={activate}>{mark}<span>BREKTRA<span className="brand-dot">.</span></span></a>;
  return <button type="button" className="brand-motion brand-button" aria-label="Animate the BREKTRA logo" {...motion} onClick={activate}>{mark}</button>;
}
