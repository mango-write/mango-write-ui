export interface SiteHeroProps {
  title?: string;
  accent?: string;
  accentBreak?: boolean;
  subtitle?: string;
  eyebrow?: string;
  glow?: boolean;
  compact?: boolean;
  headingId?: string;
}

export interface SiteFaqItem {
  id?: string;
  q: string;
  a: string;
}

export interface SiteFaqProps {
  title?: string;
  subtitle?: string;
  items: ReadonlyArray<SiteFaqItem>;
  defaultOpenIndex?: number | null;
  sectionId?: string;
}
