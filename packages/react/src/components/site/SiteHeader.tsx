import {
  Fragment,
  forwardRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Globe, Menu, Moon, Sun, X } from "lucide-react";
import { useUiLocale } from "../../locale";
import { useThemePreference } from "../../lib/theme";
import { useFrostSurfaceRef } from "../../lib/frost";
import AppLogo from "../AppLogo";

const useIsomorphicLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

function SiteHeaderDropdownSurface({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  const frostRef = useFrostSurfaceRef<HTMLDivElement>({
    variant: "regular",
    motion: "grow",
    open: true,
  });
  return (
    <div ref={frostRef} className={className}>
      {children}
    </div>
  );
}

export interface SiteNavChild {
  label: string;
  href: string;
  desc?: string;
  badge?: string;
  group?: string;
  external?: boolean;
}

export interface SiteNavItem {
  label: string;
  href?: string;
  active?: boolean;
  external?: boolean;
  children?: SiteNavChild[];
}

export interface SiteHeaderMobileActionsProps {
  closeDrawer: () => void;
}

export interface SiteHeaderNavSelectPayload {
  event: ReactMouseEvent<HTMLAnchorElement>;
  href: string;
  item: SiteNavItem;
  child?: SiteNavChild;
}

export interface SiteHeaderProps extends HTMLAttributes<HTMLElement> {
  items?: SiteNavItem[];
  homeHref?: string;
  showTheme?: boolean;
  themeLabel?: string;
  showLang?: boolean;
  langLabel?: string;
  langTitle?: string;
  navigationLabel?: string;
  menuLabel?: string;
  brandLabel?: string;
  onToggleLang?: () => void;
  onNavSelect?: (payload: SiteHeaderNavSelectPayload) => void;
  brand?: ReactNode;
  actions?: ReactNode;
  mobileBarActions?:
    | ReactNode
    | ((props: SiteHeaderMobileActionsProps) => ReactNode);
  mobileActions?:
    | ReactNode
    | ((props: SiteHeaderMobileActionsProps) => ReactNode);
}

function itemKey(item: SiteNavItem, index: number): string {
  return item.href ?? `group:${item.label}:${index}`;
}

function groupedChildren(
  children: SiteNavChild[],
): Array<{ group: string | null; items: SiteNavChild[] }> {
  const groups: Array<{ group: string | null; items: SiteNavChild[] }> = [];
  for (const child of children) {
    const g = child.group ?? null;
    const existing = groups.find((entry) => entry.group === g);
    if (existing) existing.items.push(child);
    else groups.push({ group: g, items: [child] });
  }
  return groups;
}

export const SiteHeader = forwardRef<HTMLElement, SiteHeaderProps>(
  function MwSiteHeader(
    {
      items = [],
      homeHref = "/",
      showTheme = true,
      themeLabel,
      showLang = false,
      langLabel = "",
      langTitle,
      navigationLabel,
      menuLabel,
      brandLabel = "MangoWrite",
      onToggleLang,
      onNavSelect,
      brand,
      actions,
      mobileBarActions,
      mobileActions,
      className,
      ...rest
    },
    forwardedRef,
  ) {
    const { t } = useUiLocale();
    const resolvedThemeLabel = themeLabel ?? t("common.site.themeLabel");
    const resolvedLangTitle = langTitle ?? t("common.site.langTitle");
    const resolvedNavigationLabel = navigationLabel ?? t("common.site.navigationLabel");
    const resolvedMenuLabel = menuLabel ?? t("common.site.menuLabel");
    const { resolved: themeResolved, setTheme } = useThemePreference();
    const [scrolled, setScrolled] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const [openDropdown, setOpenDropdown] = useState<string | null>(null);
    const [mobileExpanded, setMobileExpanded] = useState<Record<string, boolean>>({});

    const headerRef = useRef<HTMLElement | null>(null);
    const burgerRef = useRef<HTMLButtonElement | null>(null);
    const drawerRef = useRef<HTMLDivElement | null>(null);
    const bridgeRef = useRef<HTMLDivElement | null>(null);
    const triggerRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
    const previousOverflowRef = useRef("");
    const menuOpenRef = useRef(false);
    const openDropdownRef = useRef<string | null>(null);
    const dropdownCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const [dropdownBridgeLayout, setDropdownBridgeLayout] = useState<{
      left: number;
      top: number;
      theme?: string;
      headerH?: string;
      chrome?: string;
      dropdownW?: string;
      megaW?: string;
    } | null>(null);

    const setHeaderNode = useCallback(
      (node: HTMLElement | null) => {
        headerRef.current = node;
        if (typeof forwardedRef === "function") {
          forwardedRef(node);
        } else if (forwardedRef) {
          forwardedRef.current = node;
        }
      },
      [forwardedRef],
    );

    const clearDropdownTimer = useCallback(() => {
      if (dropdownCloseTimerRef.current !== null) {
        clearTimeout(dropdownCloseTimerRef.current);
        dropdownCloseTimerRef.current = null;
      }
    }, []);

    const dropdownHoverOpenedAtRef = useRef(0);

    const closeDesktopDropdown = useCallback(
      (restoreFocus = false) => {
        const closedKey = openDropdownRef.current;
        clearDropdownTimer();
        openDropdownRef.current = null;
        setOpenDropdown(null);
        if (restoreFocus && closedKey) {
          const trigger = Array.from(
            headerRef.current?.querySelectorAll<HTMLButtonElement>(
              "[data-dropdown-key]",
            ) ?? [],
          ).find((el) => el.dataset.dropdownKey === closedKey);
          trigger?.focus();
        }
      },
      [clearDropdownTimer],
    );

    const openDesktopDropdown = useCallback(
      (key: string) => {
        clearDropdownTimer();
        if (openDropdownRef.current !== key) {
          dropdownHoverOpenedAtRef.current = Date.now();
        }
        openDropdownRef.current = key;
        setOpenDropdown(key);
      },
      [clearDropdownTimer],
    );

    const scheduleCloseDropdown = useCallback(() => {
      clearDropdownTimer();
      dropdownCloseTimerRef.current = setTimeout(() => {
        openDropdownRef.current = null;
        setOpenDropdown(null);
      }, 120);
    }, [clearDropdownTimer]);

    const toggleDesktopDropdown = useCallback(
      (key: string) => {
        clearDropdownTimer();
        if (openDropdownRef.current === key) {
          if (Date.now() - dropdownHoverOpenedAtRef.current < 250) return;
          openDropdownRef.current = null;
          setOpenDropdown(null);
        } else {
          dropdownHoverOpenedAtRef.current = 0;
          openDropdownRef.current = key;
          setOpenDropdown(key);
        }
      },
      [clearDropdownTimer],
    );

    const remeasureDrawerMax = useCallback(() => {
      const headerEl = headerRef.current;
      const chrome = headerEl?.querySelector(".mw-site-header__inner");
      if (headerEl && chrome && menuOpenRef.current) {
        headerEl.style.setProperty(
          "--mw-site-header-chrome",
          `${chrome.getBoundingClientRect().height}px`,
        );
      }
    }, []);

    const drawerFocusables = useCallback((): HTMLElement[] => {
      return Array.from(
        drawerRef.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      );
    }, []);

    const closeDrawer = useCallback(() => {
      if (!menuOpenRef.current) return;
      menuOpenRef.current = false;
      setMenuOpen(false);
      if (typeof document !== "undefined") {
        document.body.style.overflow = previousOverflowRef.current;
      }
      burgerRef.current?.focus();
    }, []);

    const toggleDrawer = useCallback(() => {
      if (menuOpenRef.current) {
        closeDrawer();
        return;
      }
      closeDesktopDropdown();
      if (typeof document !== "undefined") {
        previousOverflowRef.current = document.body.style.overflow;
        document.body.style.overflow = "hidden";
      }
      menuOpenRef.current = true;
      setMenuOpen(true);
    }, [closeDesktopDropdown, closeDrawer]);

    const handleNavClick = useCallback(
      (
        event: ReactMouseEvent<HTMLAnchorElement>,
        item: SiteNavItem,
        child?: SiteNavChild,
      ) => {
        const href = child?.href ?? item.href ?? "";
        onNavSelect?.({ event, href, item, child });
        closeDesktopDropdown();
        if (menuOpenRef.current) closeDrawer();
      },
      [closeDesktopDropdown, closeDrawer, onNavSelect],
    );

    useLayoutEffect(() => {
      if (!menuOpen) return;
      remeasureDrawerMax();
      (drawerFocusables()[0] ?? drawerRef.current)?.focus();
    }, [menuOpen, remeasureDrawerMax, drawerFocusables]);

    useEffect(() => {
      if (typeof document === "undefined" || typeof window === "undefined") {
        return;
      }

      const onScroll = (e: Event) => {
        const el = e.target as HTMLElement | Document;
        const top =
          el === document ? window.scrollY : (el as HTMLElement).scrollTop;
        if (top > 20) setScrolled(true);
        else if (window.scrollY <= 20) setScrolled(false);
      };

      const onDocumentPointerDown = (e: Event) => {
        if (!openDropdownRef.current) return;
        const target = e.target as Node | null;
        if (
          target &&
          (headerRef.current?.contains(target) ||
            bridgeRef.current?.contains(target))
        ) {
          return;
        }
        closeDesktopDropdown();
      };

      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          if (openDropdownRef.current) {
            closeDesktopDropdown(true);
            return;
          }
          if (menuOpenRef.current) {
            closeDrawer();
            return;
          }
        }
        if (!menuOpenRef.current || e.key !== "Tab") return;
        const focusables = drawerFocusables();
        const first = focusables[0];
        const last = focusables.at(-1);
        if (!first || !last) return;
        if (
          e.shiftKey &&
          (document.activeElement === first ||
            document.activeElement === drawerRef.current)
        ) {
          e.preventDefault();
          last.focus();
        } else if (
          !e.shiftKey &&
          (document.activeElement === last ||
            document.activeElement === drawerRef.current)
        ) {
          e.preventDefault();
          first.focus();
        }
      };

      document.addEventListener("scroll", onScroll, true);
      document.addEventListener("keydown", onKeyDown);
      document.addEventListener("pointerdown", onDocumentPointerDown);
      window.addEventListener("resize", remeasureDrawerMax);

      return () => {
        clearDropdownTimer();
        document.removeEventListener("scroll", onScroll, true);
        document.removeEventListener("keydown", onKeyDown);
        document.removeEventListener("pointerdown", onDocumentPointerDown);
        window.removeEventListener("resize", remeasureDrawerMax);
        if (menuOpenRef.current) {
          document.body.style.overflow = previousOverflowRef.current;
        }
      };
    }, [clearDropdownTimer, closeDesktopDropdown, closeDrawer, drawerFocusables, remeasureDrawerMax]);

    const handleToggleTheme = (event: ReactMouseEvent<HTMLButtonElement>) => {
      setTheme(themeResolved === "dark" ? "light" : "dark", event.nativeEvent);
    };

    const isMobileGroupOpen = (key: string) => mobileExpanded[key] ?? true;

    const toggleMobileGroup = (key: string) => {
      setMobileExpanded((prev) => ({ ...prev, [key]: !(prev[key] ?? true) }));
    };

    const activeDropdownItem = openDropdown
      ? items.find((item, idx) => itemKey(item, idx) === openDropdown && item.children?.length)
      : undefined;

    const updateDropdownBridgeLayout = useCallback(() => {
      if (!openDropdown) {
        setDropdownBridgeLayout(null);
        return;
      }
      const headerEl = headerRef.current;
      const triggerEl = triggerRefs.current.get(openDropdown);
      if (!headerEl || !triggerEl) return;

      const triggerRect = triggerEl.getBoundingClientRect();
      const headerRect = headerEl.getBoundingClientRect();
      const cs = getComputedStyle(headerEl);
      const headerH = cs.getPropertyValue("--mw-site-header-h").trim() || `${Math.round(headerRect.height)}px`;
      const chrome =
        cs.getPropertyValue("--mw-site-header-chrome").trim() ||
        `${Math.round(headerRect.height)}px`;
      const dropdownW = cs.getPropertyValue("--mw-site-header-dropdown-w").trim() || undefined;
      const megaW = cs.getPropertyValue("--mw-site-header-mega-w").trim() || undefined;
      const theme =
        headerEl.closest("[data-theme]")?.getAttribute("data-theme") ??
        (typeof document !== "undefined"
          ? (document.documentElement.getAttribute("data-theme") ?? undefined)
          : undefined);

      const groups = groupedChildren(activeDropdownItem?.children ?? []);
      const isMega = groups.length >= 2;
      const panelEl = bridgeRef.current?.querySelector<HTMLElement>(
        ".mw-site-header__dropdown",
      );
      const measuredW = panelEl?.getBoundingClientRect().width ?? 0;
      const estW =
        measuredW ||
        parseFloat((isMega ? megaW : dropdownW) ?? "") ||
        (isMega ? 560 : 280);
      const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
      const rawLeft = isMega
        ? triggerRect.left + triggerRect.width / 2 - estW / 2
        : triggerRect.left;
      const left = Math.round(
        Math.max(16, Math.min(rawLeft, Math.max(16, vw - estW - 16))),
      );
      const top = Math.round(triggerRect.bottom || headerRect.bottom);

      setDropdownBridgeLayout({
        left,
        top,
        theme,
        headerH,
        chrome,
        dropdownW,
        megaW,
      });
    }, [openDropdown, activeDropdownItem]);

    useIsomorphicLayoutEffect(() => {
      updateDropdownBridgeLayout();
      if (!openDropdown || typeof window === "undefined") return;
      window.addEventListener("resize", updateDropdownBridgeLayout);
      window.addEventListener("scroll", updateDropdownBridgeLayout, true);
      return () => {
        window.removeEventListener("resize", updateDropdownBridgeLayout);
        window.removeEventListener("scroll", updateDropdownBridgeLayout, true);
      };
    }, [openDropdown, updateDropdownBridgeLayout]);

    const classes = [
      "mw-site-header",
      scrolled || menuOpen ? "mw-frost" : undefined,
      scrolled ? "scrolled" : undefined,
      menuOpen ? "is-drawer-open" : undefined,
      className,
    ]
      .filter(Boolean)
      .join(" ");

    const hasMobileBarActions = mobileBarActions !== undefined && mobileBarActions !== null;
    const hasMobileActions = mobileActions !== undefined && mobileActions !== null;

    const activeDropdownGroups = activeDropdownItem?.children
      ? groupedChildren(activeDropdownItem.children)
      : [];
    const activeDropdownIsMega = activeDropdownGroups.length >= 2;
    const bridgeStyle: CSSProperties = {
      left: `${dropdownBridgeLayout?.left ?? 16}px`,
      top: `${dropdownBridgeLayout?.top ?? 64}px`,
      ...(dropdownBridgeLayout?.headerH
        ? { "--mw-site-header-h": dropdownBridgeLayout.headerH }
        : {}),
      ...(dropdownBridgeLayout?.chrome
        ? { "--mw-site-header-chrome": dropdownBridgeLayout.chrome }
        : {}),
      ...(dropdownBridgeLayout?.dropdownW
        ? { "--mw-site-header-dropdown-w": dropdownBridgeLayout.dropdownW }
        : {}),
      ...(dropdownBridgeLayout?.megaW
        ? { "--mw-site-header-mega-w": dropdownBridgeLayout.megaW }
        : {}),
    } as CSSProperties;

    const portaledDropdownNode =
      activeDropdownItem && openDropdown ? (
        <div
          ref={bridgeRef}
          className={[
            "mw-site-header__dropdown-bridge",
            activeDropdownIsMega ? "is-mega" : undefined,
          ]
            .filter(Boolean)
            .join(" ")}
          style={bridgeStyle}
          data-theme={dropdownBridgeLayout?.theme}
          onMouseEnter={() => openDesktopDropdown(openDropdown)}
          onMouseLeave={scheduleCloseDropdown}
        >
          <SiteHeaderDropdownSurface
            className={[
              "mw-site-header__dropdown",
              "mw-frost",
              activeDropdownIsMega ? "mw-site-header__dropdown--mega" : undefined,
            ]
              .filter(Boolean)
              .join(" ")}
          >
            {activeDropdownGroups.map((grp, gIdx) => (
              <div
                key={grp.group ?? `col-${gIdx}`}
                className={[
                  "mw-site-header__dropdown-col",
                  gIdx > 0 ? "is-secondary" : undefined,
                ]
                  .filter(Boolean)
                  .join(" ")}
              >
                {grp.group ? (
                  <div className="mw-site-header__dropdown-group">
                    {grp.group}
                  </div>
                ) : null}
                {grp.items.map((child) => (
                  <a
                    key={`${child.href}:${child.label}`}
                    href={child.href}
                    target={child.external ? "_blank" : undefined}
                    rel={child.external ? "noopener noreferrer" : undefined}
                    className="mw-site-header__dropdown-item"
                    onClick={(e) => handleNavClick(e, activeDropdownItem, child)}
                  >
                    <span className="mw-site-header__dropdown-head">
                      <span className="mw-site-header__dropdown-title">
                        {child.label}
                      </span>
                      {child.badge ? (
                        <span className="mw-site-header__dropdown-badge">
                          {child.badge}
                        </span>
                      ) : null}
                    </span>
                    {child.desc ? (
                      <span className="mw-site-header__dropdown-desc">
                        {child.desc}
                      </span>
                    ) : null}
                  </a>
                ))}
              </div>
            ))}
          </SiteHeaderDropdownSurface>
        </div>
      ) : null;

    return (
      <>
        {menuOpen ? (
          <div className="mw-site-header__scrim" onClick={closeDrawer} />
        ) : null}
        <header ref={setHeaderNode} {...rest} className={classes}>
        <div className="mw-site-header__inner">
          <a
            href={homeHref}
            className="mw-site-header__brand"
            aria-label={brandLabel}
          >
            {brand !== undefined ? brand : <AppLogo />}
          </a>

          <div className="mw-site-header__desktop">
            {items.length > 0 ? (
              <nav className="mw-site-header__nav" aria-label={resolvedNavigationLabel}>
                {items.map((item, idx) => {
                  const key = itemKey(item, idx);
                  if (item.children?.length) {
                    const isOpen = openDropdown === key;
                    return (
                      <div
                        key={key}
                        className="mw-site-header__dropdown-wrap"
                        onMouseEnter={() => openDesktopDropdown(key)}
                        onMouseLeave={scheduleCloseDropdown}
                      >
                        <button
                          ref={(node) => {
                            if (node) triggerRefs.current.set(key, node);
                            else triggerRefs.current.delete(key);
                          }}
                          type="button"
                          className={[
                            "mw-site-header__link",
                            "mw-site-header__dropdown-trigger",
                            item.active || isOpen ? "active" : undefined,
                          ]
                            .filter(Boolean)
                            .join(" ")}
                          data-dropdown-key={key}
                          aria-expanded={isOpen}
                          onClick={() => toggleDesktopDropdown(key)}
                        >
                          <span>{item.label}</span>
                          <ChevronDown
                            className={[
                              "mw-site-header__chevron",
                              isOpen ? "is-open" : undefined,
                            ]
                              .filter(Boolean)
                              .join(" ")}
                            aria-hidden="true"
                          />
                        </button>
                      </div>
                    );
                  }

                  return (
                    <a
                      key={key}
                      href={item.href}
                      target={item.external ? "_blank" : undefined}
                      rel={item.external ? "noopener noreferrer" : undefined}
                      className={[
                        "mw-site-header__link",
                        item.active ? "active" : undefined,
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      aria-current={item.active ? "page" : undefined}
                      onClick={(e) => handleNavClick(e, item)}
                    >
                      {item.label}
                    </a>
                  );
                })}
              </nav>
            ) : null}

            {items.length > 0 && (showLang || showTheme || actions) ? (
              <span className="mw-site-header__divider" aria-hidden="true" />
            ) : null}

            <div className="mw-site-header__utilities">
              {showLang ? (
                <button
                  type="button"
                  className="mw-site-header__icon-btn mw-site-header__lang"
                  aria-label={resolvedLangTitle}
                  title={resolvedLangTitle}
                  onClick={() => onToggleLang?.()}
                >
                  {langLabel}
                </button>
              ) : null}

              {showTheme ? (
                <button
                  type="button"
                  className="mw-site-header__icon-btn mw-site-header__theme-btn"
                  data-theme-state={themeResolved}
                  aria-label={resolvedThemeLabel}
                  title={resolvedThemeLabel}
                  onClick={handleToggleTheme}
                >
                  <span className="mw-site-header__theme-stage" aria-hidden="true">
                    <Sun className="mw-site-header__theme-icon mw-site-header__theme-icon--sun" />
                    <Moon className="mw-site-header__theme-icon mw-site-header__theme-icon--moon" />
                  </span>
                </button>
              ) : null}

              {actions}
            </div>
          </div>

          <div className="mw-site-header__mobile-bar">
            {hasMobileBarActions ? (
              <div className="mw-site-header__mobile-bar-actions">
                {typeof mobileBarActions === "function"
                  ? mobileBarActions({ closeDrawer })
                  : mobileBarActions}
              </div>
            ) : null}
            <button
              ref={burgerRef}
              type="button"
              className={[
                "mw-site-header__burger",
                menuOpen ? "is-open" : undefined,
              ]
                .filter(Boolean)
                .join(" ")}
              aria-expanded={menuOpen}
              aria-controls="mw-site-header-drawer"
              aria-label={resolvedMenuLabel}
              onClick={toggleDrawer}
            >
              {!menuOpen ? <Menu aria-hidden="true" /> : <X aria-hidden="true" />}
            </button>
          </div>
        </div>

        {menuOpen ? (
          <div
            id="mw-site-header-drawer"
            ref={drawerRef}
            className="mw-site-header__drawer"
            role="dialog"
            aria-modal="true"
            aria-label={resolvedMenuLabel}
            tabIndex={-1}
          >
            {items.length > 0 ? (
              <nav
                className="mw-site-header__drawer-nav"
                aria-label={resolvedNavigationLabel}
              >
                {items.map((item, idx) => {
                  const key = itemKey(item, idx);
                  if (item.children?.length) {
                    const expanded = isMobileGroupOpen(key);
                    return (
                      <div key={key} className="mw-site-header__drawer-group">
                        <button
                          type="button"
                          className="mw-site-header__drawer-group-btn"
                          aria-expanded={expanded}
                          onClick={() => toggleMobileGroup(key)}
                        >
                          <span>{item.label}</span>
                          <ChevronDown
                            className={[
                              "mw-site-header__chevron",
                              expanded ? "is-open" : undefined,
                            ]
                              .filter(Boolean)
                              .join(" ")}
                            aria-hidden="true"
                          />
                        </button>
                        {expanded ? (
                          <div className="mw-site-header__drawer-sublist">
                            {groupedChildren(item.children).map((grp, gIdx) => (
                              <Fragment key={grp.group ?? `mgrp-${gIdx}`}>
                                {grp.group ? (
                                  <div className="mw-site-header__drawer-subhead">
                                    {grp.group}
                                  </div>
                                ) : null}
                                {grp.items.map((child) => (
                                  <a
                                    key={`${child.href}:${child.label}`}
                                    href={child.href}
                                    target={child.external ? "_blank" : undefined}
                                    rel={child.external ? "noopener noreferrer" : undefined}
                                    className="mw-site-header__drawer-sublink"
                                    onClick={(e) => handleNavClick(e, item, child)}
                                  >
                                    <span className="mw-site-header__dropdown-head">
                                      <span className="mw-site-header__drawer-sublink-title">
                                        {child.label}
                                      </span>
                                      {child.badge ? (
                                        <span className="mw-site-header__dropdown-badge">
                                          {child.badge}
                                        </span>
                                      ) : null}
                                    </span>
                                    {child.desc ? (
                                      <span className="mw-site-header__drawer-sublink-desc">
                                        {child.desc}
                                      </span>
                                    ) : null}
                                  </a>
                                ))}
                              </Fragment>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    );
                  }

                  return (
                    <a
                      key={key}
                      href={item.href}
                      target={item.external ? "_blank" : undefined}
                      rel={item.external ? "noopener noreferrer" : undefined}
                      className={[
                        "mw-site-header__drawer-link",
                        item.active ? "active" : undefined,
                      ]
                        .filter(Boolean)
                        .join(" ")}
                      aria-current={item.active ? "page" : undefined}
                      onClick={(e) => handleNavClick(e, item)}
                    >
                      {item.label}
                    </a>
                  );
                })}
              </nav>
            ) : null}

            {showLang || showTheme || hasMobileActions ? (
              <div className="mw-site-header__drawer-footer">
                {showLang || showTheme ? (
                  <div className="mw-site-header__drawer-prefs">
                    {showLang ? (
                      <button
                        type="button"
                        className="mw-site-header__drawer-pref-btn mw-site-header__lang"
                        aria-label={resolvedLangTitle}
                        onClick={() => {
                          onToggleLang?.();
                          closeDrawer();
                        }}
                      >
                        <Globe className="mw-site-header__pref-icon" aria-hidden="true" />
                        <span>{resolvedLangTitle}</span>
                        <span className="mw-site-header__pref-pill">{langLabel}</span>
                      </button>
                    ) : null}
                    {showTheme ? (
                      <button
                        type="button"
                        className="mw-site-header__drawer-pref-btn mw-site-header__theme-btn"
                        data-theme-state={themeResolved}
                        aria-label={resolvedThemeLabel}
                        onClick={handleToggleTheme}
                      >
                        <span
                          className="mw-site-header__theme-stage"
                          aria-hidden="true"
                        >
                          <Sun className="mw-site-header__theme-icon mw-site-header__theme-icon--sun" />
                          <Moon className="mw-site-header__theme-icon mw-site-header__theme-icon--moon" />
                        </span>
                        <span>{resolvedThemeLabel}</span>
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {hasMobileActions ? (
                  <div className="mw-site-header__drawer-row">
                    {typeof mobileActions === "function"
                      ? mobileActions({ closeDrawer })
                      : mobileActions}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
        </header>
      {portaledDropdownNode
        ? typeof document !== "undefined"
          ? createPortal(portaledDropdownNode, document.body)
          : portaledDropdownNode
        : null}
      </>
    );
  },
);

SiteHeader.displayName = "MwSiteHeader";

export default SiteHeader;
