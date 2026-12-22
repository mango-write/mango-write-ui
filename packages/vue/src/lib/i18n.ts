import {
  computed,
  getCurrentInstance,
  onBeforeUnmount,
  ref,
  toValue,
  type ComputedRef,
  type MaybeRefOrGetter,
} from "vue";
import { useI18n } from "vue-i18n";
import { uiMessages, type UiLocaleSource } from "../locale/index.js";

function normalizeLocale(raw: string | undefined | null): UiLocaleSource {
  if (!raw) return "zh-CN";
  return raw.toLowerCase().startsWith("en") ? "en-US" : "zh-CN";
}

function lookupFallback(locale: UiLocaleSource, key: string): string | undefined {
  const parts = key.split(".");
  let current: unknown = uiMessages[locale];
  for (const part of parts) {
    if (typeof current !== "object" || current === null || !(part in current)) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[part];
  }
  return typeof current === "string" ? current : undefined;
}

function interpolate(template: string, params?: Record<string, unknown>): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (_, k) =>
    params[k] === undefined ? `{${k}}` : String(params[k]),
  );
}

const htmlLangRef = ref<string>(
  typeof document !== "undefined" ? document.documentElement.lang || "" : "",
);
let htmlObserver: MutationObserver | null = null;
let htmlObserverRefs = 0;

function retainHtmlLangObserver() {
  if (typeof document === "undefined" || typeof MutationObserver === "undefined") return;
  htmlLangRef.value = document.documentElement.lang || "";
  htmlObserverRefs += 1;
  if (!htmlObserver) {
    htmlObserver = new MutationObserver(() => {
      htmlLangRef.value = document.documentElement.lang || "";
    });
    htmlObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["lang"],
    });
  }
}

function releaseHtmlLangObserver() {
  htmlObserverRefs = Math.max(0, htmlObserverRefs - 1);
  if (htmlObserverRefs === 0 && htmlObserver) {
    htmlObserver.disconnect();
    htmlObserver = null;
  }
}

export interface UiI18n {
  localeKey: ComputedRef<UiLocaleSource>;
  t: (key: string, params?: Record<string, unknown>) => string;
}

interface I18nComposerLike {
  locale?: { value?: unknown };
  t: (key: string, named?: Record<string, unknown>) => unknown;
}

export function useUiI18n(explicitLocale?: MaybeRefOrGetter<string | undefined>): UiI18n {
  let composer: I18nComposerLike | null = null;
  try {
    composer = useI18n() as unknown as I18nComposerLike;
  } catch {
    composer = null;
  }

  const instance = getCurrentInstance();
  retainHtmlLangObserver();
  onBeforeUnmount(releaseHtmlLangObserver);

  const localeKey = computed<UiLocaleSource>(() => {
    const explicit = toValue(explicitLocale);
    if (explicit) return normalizeLocale(explicit);
    const pluginLocale = composer?.locale?.value;
    if (typeof pluginLocale === "string" && pluginLocale) {
      return normalizeLocale(pluginLocale);
    }
    const globalLocale = (
      instance?.appContext.config.globalProperties as
        | { $i18n?: { locale?: string | { value?: string } } }
        | undefined
    )?.$i18n?.locale;
    const resolvedGlobalLocale =
      typeof globalLocale === "string" ? globalLocale : globalLocale?.value;
    if (resolvedGlobalLocale) return normalizeLocale(resolvedGlobalLocale);
    if (htmlLangRef.value) return normalizeLocale(htmlLangRef.value);
    return "zh-CN";
  });

  function t(key: string, params?: Record<string, unknown>): string {
    const explicit = toValue(explicitLocale);
    const pluginLocale =
      typeof composer?.locale?.value === "string" ? composer.locale.value : undefined;
    const shouldQueryPlugin =
      !explicit || (pluginLocale && normalizeLocale(explicit) === normalizeLocale(pluginLocale));

    if (shouldQueryPlugin) {
      if (composer) {
        const translated = params ? composer.t(key, params) : composer.t(key);
        if (typeof translated === "string" && translated && translated !== key) {
          return translated;
        }
      } else {
        const globalT = (
          instance?.appContext.config.globalProperties as
            | { $t?: (k: string, p?: Record<string, unknown>) => string }
            | undefined
        )?.$t;
        if (typeof globalT === "function") {
          const translated = params ? globalT(key, params) : globalT(key);
          if (typeof translated === "string" && translated && translated !== key) {
            return translated;
          }
        }
      }
    }

    const fallback = lookupFallback(localeKey.value, key) ?? lookupFallback("zh-CN", key) ?? key;
    return interpolate(fallback, params);
  }

  return { localeKey, t };
}
