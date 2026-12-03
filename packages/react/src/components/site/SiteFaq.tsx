import { forwardRef, type HTMLAttributes, type ReactNode } from "react";

export interface SiteFaqItem {
  id?: string;
  q: string;
  a: string;
}

export interface SiteFaqProps extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  title?: ReactNode;
  subtitle?: ReactNode;
  header?: ReactNode;
  items: ReadonlyArray<SiteFaqItem>;
  defaultOpenIndex?: number | null;
  sectionId?: string;
  footer?: ReactNode;
}

export const SiteFaq = forwardRef<HTMLElement, SiteFaqProps>(function MwSiteFaq(
  {
    title,
    subtitle,
    header,
    items,
    defaultOpenIndex = null,
    sectionId = "faq",
    footer,
    className,
    id,
    ...rest
  },
  ref,
) {
  const classes = ["mw-site-faq", className].filter(Boolean).join(" ");
  const hasHeader =
    header !== undefined ||
    (title !== undefined && title !== null && title !== false) ||
    (subtitle !== undefined && subtitle !== null && subtitle !== false);
  const hasFooter = footer !== undefined && footer !== null && footer !== false;

  return (
    <section ref={ref} {...rest} id={id ?? sectionId} className={classes}>
      {hasHeader ? (
        <header className="mw-site-faq__head">
          {header !== undefined ? (
            header
          ) : (
            <>
              {title ? <h2 className="mw-site-faq__title">{title}</h2> : null}
              {subtitle ? <p className="mw-site-faq__sub">{subtitle}</p> : null}
            </>
          )}
        </header>
      ) : null}
      <div className="mw-site-faq__list">
        {items.map((item, idx) => (
          <details
            key={item.id ?? item.q}
            className="mw-site-faq__item"
            open={defaultOpenIndex === idx ? true : undefined}
          >
            <summary className="mw-site-faq__summary">
              <span>{item.q}</span>
              <span className="mw-site-faq__icon" aria-hidden="true">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.25} strokeLinecap="round">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              </span>
            </summary>
            <p className="mw-site-faq__answer">{item.a}</p>
          </details>
        ))}
      </div>
      {hasFooter ? <div className="mw-site-faq__footer">{footer}</div> : null}
    </section>
  );
});

SiteFaq.displayName = "MwSiteFaq";

export default SiteFaq;
