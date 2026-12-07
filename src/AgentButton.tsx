import type { ButtonHTMLAttributes } from "react";

export function AgentButton({ children, onClick, type = "button", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  const flash = (button: HTMLButtonElement) => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const halo = button.querySelector<HTMLElement>(".agent-halo");
    if (!halo) return;
    for (const animation of halo.getAnimations()) if (animation.id === "agent-press") animation.cancel();
    const pulse = halo.animate([
      { opacity: .95 },
      { opacity: .13, offset: .82 },
      { opacity: Number(getComputedStyle(halo).opacity) },
    ], { duration: 420, easing: "ease-out" });
    pulse.id = "agent-press";
  };
  return <button {...props} type={type} className="agent-neon"
    onPointerDown={event => { if (event.button === 0) flash(event.currentTarget); }}
    onClick={event => {
      if (event.detail === 0) flash(event.currentTarget);
      onClick?.(event);
    }}>
    <span className="agent-halo" aria-hidden="true" /><span className="agent-button-content">{children}</span>
  </button>;
}
