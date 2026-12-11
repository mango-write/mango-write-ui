import { forwardRef, useContext } from "react";
import {
  AccordionPanelContext,
  type AccordionContentProps,
} from "./accordion-defs";
import { useAccordionMotion, useMergedElementRef } from "../lib/motion";

export const AccordionContent = forwardRef<HTMLDivElement, AccordionContentProps>(
  function MwAccordionContent({ className, style, children, ...rest }, ref) {
    const panel = useContext(AccordionPanelContext);
    const isOpen = panel?.isOpen ?? false;
    const { node, setRef } = useMergedElementRef<HTMLDivElement>(ref);
    useAccordionMotion(node, isOpen);

    const classes = ["mw-accordion__content", className].filter(Boolean).join(" ");

    return (
      <div
        {...rest}
        ref={setRef}
        id={panel?.contentId}
        className={classes}
        style={style}
        role="region"
        aria-labelledby={panel?.headerId}
        data-state={isOpen ? "open" : "closed"}
      >
        <div className="mw-accordion__content-inner">{children}</div>
      </div>
    );
  },
);

AccordionContent.displayName = "MwAccordionContent";

export default AccordionContent;
