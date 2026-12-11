import {
  forwardRef,
  useEffect,
  useRef,
  type ElementType,
  type HTMLAttributes,
  type ReactNode,
} from "react";
import { playSwapMotion } from "@mango-write/ui-core/runtime/motion";
import { useMergedElementRef } from "../lib/motion";

export type SwapMode = "blur" | "fade" | "slide";

export interface SwapProps extends Omit<HTMLAttributes<HTMLElement>, "children"> {
  /** 驱动内容切换显影的键值，变化时触发柔焦/滑入显影 */
  activeKey: string | number;
  /** 转场模式：blur（柔焦显影，默认）/ slide / fade */
  mode?: SwapMode;
  /** 外层标签（默认 span） */
  as?: ElementType;
  children?: ReactNode;
}

export const Swap = forwardRef<HTMLElement, SwapProps>(function MwSwap(
  { activeKey, mode = "blur", as: Tag = "span", className, children, ...rest },
  ref,
) {
  const { node, setRef } = useMergedElementRef<HTMLElement>(ref);
  const mountedKeyRef = useRef<string | number | undefined>(undefined);

  useEffect(() => {
    if (!node) return;
    if (mountedKeyRef.current === undefined) {
      mountedKeyRef.current = activeKey;
      return;
    }
    if (mountedKeyRef.current === activeKey) return;
    mountedKeyRef.current = activeKey;
    return playSwapMotion(node, mode);
  }, [node, activeKey, mode]);

  return (
    <Tag
      {...rest}
      ref={setRef}
      className={["mw-swap", className].filter(Boolean).join(" ")}
      data-swap-key={String(activeKey)}
    >
      {children}
    </Tag>
  );
});

Swap.displayName = "MwSwap";

export default Swap;
