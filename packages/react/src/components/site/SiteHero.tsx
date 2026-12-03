import { forwardRef, type HTMLAttributes, type ReactNode } from "react";

export interface SiteHeroProps extends Omit<HTMLAttributes<HTMLElement>, "title"> {
  title?: ReactNode;
  accent?: ReactNode;
  accentBreak?: boolean;
  subtitle?: ReactNode;
  eyebrow?: ReactNode;
  glow?: boolean;
  compact?: boolean;
  headingId?: string;
  actions?: ReactNode;
  stage?: ReactNode;
  children?: ReactNode;
}

export const SiteHero = forwardRef<HTMLElement, SiteHeroProps>(function MwSiteHero(
  {
    title,
    accent,
    accentBreak = true,
    subtitle,
    eyebrow,
    glow = true,
    compact = false,
    headingId,
    actions,
    stage,
    className,
    children,
    ...rest
  },
  ref,
) {
  const classes = ["mw-site-hero", compact ? "mw-site-hero--compact" : "", className]
    .filter(Boolean)
    .join(" ");
  const hasEyebrow = eyebrow !== undefined && eyebrow !== null && eyebrow !== false;
  const hasTitle = title !== undefined && title !== null && title !== false;
  const hasAccent = accent !== undefined && accent !== null && accent !== false;
  const hasSubtitle = subtitle !== undefined && subtitle !== null && subtitle !== false;
  const hasActions = actions !== undefined && actions !== null && actions !== false;
  const stageNode = stage !== undefined ? stage : children;
  const hasStage = stageNode !== undefined && stageNode !== null && stageNode !== false;

  return (
    <section ref={ref} {...rest} className={classes}>
      {glow ? <div className="mw-site-hero__glow" aria-hidden="true" /> : null}
      <div className="mw-site-hero__copy">
        {hasEyebrow ? <div className="mw-site-hero__eyebrow">{eyebrow}</div> : null}
        {hasTitle || hasAccent ? (
          <h1 id={headingId} className="mw-site-hero__title">
            {hasTitle ? title : null}
            {hasTitle && hasAccent && accentBreak ? <br /> : null}
            {hasAccent ? <span className="mw-site-hero__accent">{accent}</span> : null}
          </h1>
        ) : null}
        {hasSubtitle ? <p className="mw-site-hero__sub">{subtitle}</p> : null}
        {hasActions ? <div className="mw-site-hero__actions">{actions}</div> : null}
      </div>
      {hasStage ? <div className="mw-site-hero__stage">{stageNode}</div> : null}
    </section>
  );
});

SiteHero.displayName = "MwSiteHero";

export default SiteHero;
