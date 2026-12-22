import {
  getCurrentInstance,
  inject,
  onUnmounted,
  provide,
  shallowRef,
  type InjectionKey,
  type ShallowRef,
} from "vue";
import {
  createConfirmCoreStore,
  type ConfirmCoreOptions,
  type ConfirmCoreRequest,
  type ConfirmCoreStore,
} from "@mango-write/ui-core/headless/confirm-core";

export type { ConfirmCoreOptions, ConfirmCoreRequest };

export interface MpConfirmService {
  active: ShallowRef<ConfirmCoreRequest | null>;
  ask: (options: ConfirmCoreOptions) => Promise<boolean>;
  accept: () => void;
  reject: () => void;
  clearAll: () => void;
}

const MP_CONFIRM_KEY: InjectionKey<MpConfirmService> = Symbol("MwMpConfirm");

export function createMpConfirmService(
  core: ConfirmCoreStore = createConfirmCoreStore(),
  options?: { scoped?: boolean },
): MpConfirmService {
  const active = shallowRef<ConfirmCoreRequest | null>(core.getSnapshot()[0]?.request ?? null);

  const unsubscribe = core.subscribe(() => {
    active.value = core.getSnapshot()[0]?.request ?? null;
  });

  if (options?.scoped && getCurrentInstance()) {
    onUnmounted(() => {
      unsubscribe();
      core.closeAll();
    });
  }

  return {
    active,
    ask: (req) => core.ask(req),
    accept: () => {
      const current = active.value;
      if (current) core.accept(current.id);
    },
    reject: () => {
      const current = active.value;
      if (current) core.reject(current.id);
    },
    clearAll: () => core.closeAll(),
  };
}

const MP_CONFIRM_FALLBACK_KEY = "__mangoWriteMpConfirmFallback";

function fallbackConfirmService(): MpConfirmService {
  const host = globalThis as typeof globalThis & { [MP_CONFIRM_FALLBACK_KEY]?: MpConfirmService };
  // uni-app 页面包可能多次求值本模块，后备服务必须跨页面 chunk 共享。
  host[MP_CONFIRM_FALLBACK_KEY] ??= createMpConfirmService();
  return host[MP_CONFIRM_FALLBACK_KEY];
}

export function provideMpConfirm(): MpConfirmService {
  const service = createMpConfirmService(undefined, { scoped: true });
  provide(MP_CONFIRM_KEY, service);
  return service;
}

export function useMpConfirm(): MpConfirmService {
  return getCurrentInstance()
    ? inject(MP_CONFIRM_KEY, fallbackConfirmService())
    : fallbackConfirmService();
}
