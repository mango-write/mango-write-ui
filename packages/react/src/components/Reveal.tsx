import {
  forwardRef,
  useEffect,
  useRef,
  type ElementType,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import {
  attachRevealMotion,
  type RevealMotionHandle,
} from "@mango-write/ui-core/runtime/motion";
import { useMergedElementRef } from "../lib/motion";

export type RevealAxis = "width" | "height";

export interface RevealProps extends Omit<HTMLAttributes<HTMLElement>, "children"> {
  /** 是否展开显示内容 */
  open: boolean;
  /** 展开推开轴向：width（图标↔文案，默认）/ height */
  axis?: RevealAxis;
  /** 外层标签（默认 span） */
  as?: ElementType;
  children?: ReactNode;
}

export const Reveal = forwardRef<HTMLElement, RevealProps>(function MwReveal(
  { open, axis = "width", as: Tag = "span", className, children, ...rest },
  ref,
) {
  const { node: wrapNode, setRef } = useMergedElementRef<HTMLElement>(ref);
  const innerRef = useRef<HTMLSpanElement | null>(null);
  const handleRef = useRef<RevealMotionHandle | null>(null);
  const initialOpenRef = useRef(open);
  const prevOpenRef = useRef(open);

  useEffect(() => {
    if (!wrapNode || !innerRef.current) return;
    const handle = attachRevealMotion(wrapNode, innerRef.current, axis);
    handle.setOpen(initialOpenRef.current, true);
    prevOpenRef.current = initialOpenRef.current;
    handleRef.current = handle;
    return () => {
      handle.destroy();
      if (handleRef.current === handle) handleRef.current = null;
    };
  }, [wrapNode, axis]);

  useEffect(() => {
    initialOpenRef.current = open;
    if (!handleRef.current || prevOpenRef.current === open) return;
    prevOpenRef.current = open;
    handleRef.current.setOpen(open, false);
  }, [open]);

  const classes = [
    "mw-reveal-box",
    axis === "height" ? "mw-reveal-box--height" : undefined,
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <Tag
      {...rest}
      ref={setRef}
      className={classes}
      data-state={open ? "open" : "closed"}
      aria-hidden={!open || undefined}
      inert={!open || undefined}
    >
      <span ref={innerRef} className="mw-reveal-box__inner">
        {children}
      </span>
    </Tag>
  );
});

Reveal.displayName = "MwReveal";

export default Reveal;
