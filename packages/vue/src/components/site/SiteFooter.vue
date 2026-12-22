<script setup lang="ts">
// 站点壳页脚：write landing 与 rewrite 营销站共用。纯布局壳——品牌、社交号、
// 链接行、合规行（版权/备案）。社交号默认是 MangoWrite 官方三号（圆形图标
// 按钮，hover/聚焦展开各自二维码），第三方宿主经 socials prop 整组覆盖。
// 链接行（隐私政策 / 用户协议 / 联系我们 / 关于我们等）是各站点单独的，经默认 slot
// 注入、样式统一；合规行（版权/备案）默认带 MangoWrite 运营事实，第三方宿主
// 经 #legal slot 覆盖（#brand slot 同理换标）。
import { computed, ref } from "vue";
import AppLogo from "../AppLogo.vue";
import { socialIcons } from "./social-icons";
import { useUiI18n } from "../../lib/i18n.js";

defineOptions({
  name: "MwSiteFooter",
});

const props = withDefaults(
  defineProps<{
    homeHref?: string;
    locale?: "zh-CN" | "en";
    /** 品牌链接的无障碍名。两个产品站品牌名不同，别写死。 */
    brandLabel?: string;
    /** 整组覆盖默认官方号：icon 为 SVG path（currentColor 单色），qr 为二维码
     *  图片 URL，label 直接使用（不进本组件的 locale 词表）。 */
    socials?: ReadonlyArray<{ key: string; label: string; icon: string; qr: string }>;
  }>(),
  {
    homeHref: "/",
    locale: "zh-CN",
    brandLabel: "MangoWrite",
    socials: undefined,
  },
);

// 默认三个官方号：key 仅供 stable key；二维码图片由各 app 的 public/logo/ 提供。
// 图标用 Simple Icons 路径（单色，currentColor = 品牌色，不写平台色值）。
const DEFAULT_SOCIALS = [
  { key: "wechat", icon: socialIcons.wechat, qr: "/logo/qrcode_wx.jpg" },
  { key: "xiaohongshu", icon: socialIcons.xiaohongshu, qr: "/logo/qrcode_rednote.jpg" },
  { key: "douyin", icon: socialIcons.douyin, qr: "/logo/qrcode_dy.jpg" },
  // { key: "weibo", icon: socialIcons.weibo },
] as const;

// 社媒标签与版权行随站点语言切换；备案行与 AI 服务公示是中国监管文本，固定中文。
const COPY = {
  "zh-CN": {
    socialAria: "官方账号",
    social: { wechat: "微信服务号", xiaohongshu: "小红书官方号", douyin: "抖音号" }
  },
  en: {
    socialAria: "Official accounts",
    social: { wechat: "WeChat service account", xiaohongshu: "Xiaohongshu official account", douyin: "Douyin account" }
  }
} as const;

const { t } = useUiI18n(() => props.locale);
const activeQrKey = ref<string | null>(null);

function toggleQr(key: string) {
  activeQrKey.value = activeQrKey.value === key ? null : key;
}

function onSocialFocusOut(event: FocusEvent, key: string) {
  const current = event.currentTarget as HTMLElement | null;
  const next = event.relatedTarget as Node | null;
  if (current && next && current.contains(next)) return;
  if (activeQrKey.value === key) activeQrKey.value = null;
}

const copy = computed(() => COPY[props.locale]);

const socialItems = computed(() =>
  props.socials
    ? props.socials.map((item) => ({ ...item }))
    : DEFAULT_SOCIALS.map((item) => ({ ...item, label: copy.value.social[item.key] })),
);

// 合规行是通用的（两站一致）：版权年份取当前年，备案信息烤死，避免两站各写一份。
const year = new Date().getFullYear();
// 中文档带中文品牌词：页脚出现在每一个公开页，是全站命中「芒果写作」的稳定锚点。
const copyright = computed(() =>
  props.locale === "en"
    ? `© ${year} MangoWrite. All rights reserved.`
    : `© ${year} 芒果写作 MangoWrite 版权所有`
);
</script>

<template>
  <footer class="mw-site-footer">
    <div class="mw-site-footer__inner">
      <div class="mw-site-footer__top">
        <a :href="homeHref" class="mw-site-footer__brand" :aria-label="brandLabel">
          <slot name="brand"><AppLogo /></slot>
        </a>

        <div class="mw-site-footer__social" :aria-label="copy.socialAria">
          <div
            v-for="item in socialItems"
            :key="item.key"
            class="mw-site-footer__social-item"
            @mouseenter="activeQrKey = item.key"
            @mouseleave="activeQrKey = null"
            @focusin="activeQrKey = item.key"
            @focusout="onSocialFocusOut($event, item.key)"
            @keydown.escape="activeQrKey = null"
          >
            <button
              type="button"
              class="mw-site-footer__social-btn"
              :aria-label="item.label"
              :aria-expanded="activeQrKey === item.key"
              @click="toggleQr(item.key)"
            >
              <svg class="mw-site-footer__social-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path :d="item.icon" />
              </svg>
            </button>
            <div
              class="mw-site-footer__qr"
              :class="{ 'mw-frost': activeQrKey === item.key, 'is-open': activeQrKey === item.key }"
              role="tooltip"
            >
              <img :src="item.qr" :alt="item.label" loading="lazy" />
              <span>{{ item.label }}</span>
            </div>
          </div>
        </div>
      </div>

      <nav v-if="$slots.default" class="mw-site-footer__links" :aria-label="t('common.site.footerLinks')">
        <slot />
      </nav>
      <div class="mw-site-footer__legal">
        <slot name="legal">
          <span>{{ copyright }}</span>
          <a href="https://beian.miit.gov.cn/" target="_blank" rel="noopener noreferrer">鄂ICP备2026028024号-1</a>
          <!-- 生成式 AI 服务公示（网信办 2024-04 公告：注明模型名称及算法备案号），两站同源 -->
          <span>网信算备330110507206401230035号</span>
          <a
            href="http://www.beian.gov.cn/portal/registerSystemInfo?recordcode=42018502009045"
            target="_blank"
            rel="noopener noreferrer"
            class="mw-site-footer__beian"
          >
            <img src="https://www.beian.gov.cn/img/ghs.png" :alt="t('common.site.beianAlt')" class="mw-site-footer__beian-icon" />
            鄂公网安备42018502009045号
          </a>
        </slot>
      </div>
    </div>
  </footer>
</template>
