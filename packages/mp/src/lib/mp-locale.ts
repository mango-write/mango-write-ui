import { computed, inject, provide, type ComputedRef, type InjectionKey, type Ref } from "vue";
import { uiMessages, type UiLocaleSource, type UiMessages } from "@mango-write/ui-core/locale";

const MP_LOCALE_KEY: InjectionKey<Ref<UiLocaleSource>> = Symbol("MwMpLocale");

export function resolveMpLocaleSource(raw?: string | null): UiLocaleSource {
  const candidate =
    raw ??
    (globalThis as { uni?: { getLocale?: () => string } }).uni?.getLocale?.() ??
    (typeof document !== "undefined" ? document.documentElement?.getAttribute("lang") : undefined) ??
    undefined;
  if (typeof candidate === "string" && candidate.trim().toLowerCase().startsWith("en")) {
    return "en-US";
  }
  return "zh-CN";
}

export function provideMpLocale(source: ComputedRef<string | undefined>): ComputedRef<UiLocaleSource> {
  const resolved = computed<UiLocaleSource>(() => resolveMpLocaleSource(source.value));
  provide(MP_LOCALE_KEY, resolved);
  return resolved;
}

export function useMpMessages(): ComputedRef<UiMessages["common"]> {
  const injected = inject(MP_LOCALE_KEY, null);
  return computed(() => {
    const locale = injected ? injected.value : resolveMpLocaleSource();
    return uiMessages[locale].common;
  });
}
