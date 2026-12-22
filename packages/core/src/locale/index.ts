// 只取 mergeLocaleMessage 一个面：vue-i18n 的 I18n<Messages> 泛型按宿主消息
// 表实例化，直接收 I18n 会因泛型不变而拒收各宿主的实例。
export interface I18nWithMerge {
  global: {
    mergeLocaleMessage(locale: string, message: unknown): void;
  };
}

// ui 包组件依赖的文案自持（SearchableSelect/SearchableMultiSelect 的 noMatch、
// ImageLightbox 的工具栏），键挂在宿主的 `common.*` 命名空间下。宿主在 i18n
// 装配处调 mergeUiMessages 合并；幂等，宿主 en 懒加载整包 setLocaleMessage
// 覆盖后需重挂。
export interface UiMessages {
  common: {
    select: { noMatch: string; empty: string; clear: string; remove: string; searching: string };
    userSelect: { placeholder: string; empty: string };
    async: { loading: string; errorTitle: string; retry: string };
    action: { close: string; clear: string; collapse: string; expand: string };
    dialog: { maximize: string; restore: string };
    confirm: { title: string; accept: string; reject: string };
    lightbox: {
      zoomIn: string;
      zoomOut: string;
      rotateLeft: string;
      rotateRight: string;
      reset: string;
      imageAlt: string;
    };
    calendar: {
      chooseDate: string;
      prevMonth: string;
      nextMonth: string;
      prevYear: string;
      chooseMonth: string;
      year: string;
      nextYear: string;
      today: string;
      backToToday: string;
      clear: string;
    };
    admin: {
      unsaved: string;
      save: string;
      saving: string;
      confirmSaveHeader: string;
      leaveHeader: string;
      leaveConfirm: string;
      back: string;
    };
    table: {
      selectAllRows: string;
      selectRow: string;
      toggleRow: string;
      empty: string;
    };
    paginator: {
      pagination: string;
      firstPage: string;
      prevPage: string;
      page: string;
      nextPage: string;
      lastPage: string;
      rowsPerPage: string;
    };
    inputNumber: {
      increment: string;
      decrement: string;
      clear: string;
    };
    datePicker: {
      nextHour: string;
      prevHour: string;
      nextMinute: string;
      prevMinute: string;
      toggleAmPm: string;
    };
    chip: {
      remove: string;
    };
    hoverCard: {
      details: string;
    };
    site: {
      footerLinks: string;
      beianAlt: string;
      themeLabel: string;
      langTitle: string;
      navigationLabel: string;
      menuLabel: string;
    };
    mp: {
      actionSheetTitle: string;
      selectSheetTitle: string;
      back: string;
      composerPlaceholder: string;
      composerInputLabel: string;
      send: string;
      emptyTitle: string;
      filterAriaLabel: string;
      clearInput: string;
      loading: string;
      searchPlaceholder: string;
      clearSearch: string;
      searchAriaLabel: string;
      expandNav: string;
      primaryNav: string;
      closeToast: string;
    };
  };
}

export type UiLocaleSource = "zh-CN" | "en-US";

export const uiMessages: Record<UiLocaleSource, UiMessages> = {
  "zh-CN": {
    common: {
      select: {
        noMatch: "无匹配项",
        empty: "暂无可选项",
        clear: "清除选择",
        remove: "移除 {label}",
        searching: "正在搜索…",
      },
      userSelect: { placeholder: "搜索并选择用户", empty: "没有可选用户" },
      async: { loading: "正在加载", errorTitle: "加载失败", retry: "重试" },
      action: { close: "关闭", clear: "清空", collapse: "收起", expand: "展开" },
      dialog: { maximize: "最大化", restore: "还原" },
      confirm: { title: "确认操作", accept: "确定", reject: "取消" },
      lightbox: {
        zoomIn: "放大",
        zoomOut: "缩小",
        rotateLeft: "向左旋转",
        rotateRight: "向右旋转",
        reset: "复位",
        imageAlt: "图片",
      },
      calendar: {
        chooseDate: "选择日期",
        prevMonth: "上个月",
        nextMonth: "下个月",
        prevYear: "上一年",
        chooseMonth: "切换月份",
        year: "年份",
        nextYear: "下一年",
        today: "今天",
        backToToday: "回到今天",
        clear: "清除",
      },
      admin: {
        unsaved: "{count} 项未保存",
        save: "保存",
        saving: "保存中…",
        confirmSaveHeader: "确认保存",
        leaveHeader: "放弃未保存的修改",
        leaveConfirm: "当前有 {count} 项修改未保存，离开将丢失。",
        back: "返回",
      },
      table: {
        selectAllRows: "全选当前页",
        selectRow: "选择行",
        toggleRow: "展开或收起行",
        empty: "暂无数据",
      },
      paginator: {
        pagination: "分页导航",
        firstPage: "第一页",
        prevPage: "上一页",
        page: "第 {page} 页",
        nextPage: "下一页",
        lastPage: "最后一页",
        rowsPerPage: "每页条数",
      },
      inputNumber: {
        increment: "增加",
        decrement: "减少",
        clear: "清空",
      },
      datePicker: {
        nextHour: "增加小时",
        prevHour: "减少小时",
        nextMinute: "增加分钟",
        prevMinute: "减少分钟",
        toggleAmPm: "切换上午/下午",
      },
      chip: {
        remove: "移除",
      },
      hoverCard: {
        details: "详情",
      },
      site: {
        footerLinks: "页脚链接",
        beianAlt: "公安备案",
        themeLabel: "切换深浅主题",
        langTitle: "切换语言",
        navigationLabel: "主导航",
        menuLabel: "菜单",
      },
      mp: {
        actionSheetTitle: "请选择操作",
        selectSheetTitle: "请选择",
        back: "返回",
        composerPlaceholder: "输入消息…",
        composerInputLabel: "消息内容",
        send: "发送",
        emptyTitle: "暂无内容",
        filterAriaLabel: "筛选内容",
        clearInput: "清空输入",
        loading: "加载中…",
        searchPlaceholder: "搜索…",
        clearSearch: "清空搜索",
        searchAriaLabel: "搜索",
        expandNav: "展开导航",
        primaryNav: "主要功能",
        closeToast: "关闭通知",
      },
    },
  },
  "en-US": {
    common: {
      select: {
        noMatch: "No matches",
        empty: "No options",
        clear: "Clear selection",
        remove: "Remove {label}",
        searching: "Searching…",
      },
      userSelect: { placeholder: "Search and select users", empty: "No users available" },
      async: { loading: "Loading", errorTitle: "Failed to load", retry: "Retry" },
      action: { close: "Close", clear: "Clear", collapse: "Show less", expand: "Show all" },
      dialog: { maximize: "Maximize", restore: "Restore" },
      confirm: { title: "Confirm", accept: "Confirm", reject: "Cancel" },
      lightbox: {
        zoomIn: "Zoom in",
        zoomOut: "Zoom out",
        rotateLeft: "Rotate left",
        rotateRight: "Rotate right",
        reset: "Reset",
        imageAlt: "Image",
      },
      calendar: {
        chooseDate: "Choose date",
        prevMonth: "Previous month",
        nextMonth: "Next month",
        prevYear: "Previous year",
        chooseMonth: "Choose month",
        year: "Year",
        nextYear: "Next year",
        today: "Today",
        backToToday: "Back to today",
        clear: "Clear",
      },
      admin: {
        unsaved: "{count} unsaved",
        save: "Save",
        saving: "Saving…",
        confirmSaveHeader: "Confirm save",
        leaveHeader: "Discard unsaved changes",
        leaveConfirm: "You have {count} unsaved changes that will be lost if you leave.",
        back: "Back",
      },
      table: {
        selectAllRows: "Select all rows",
        selectRow: "Select row",
        toggleRow: "Toggle row",
        empty: "No data",
      },
      paginator: {
        pagination: "Pagination",
        firstPage: "First page",
        prevPage: "Previous page",
        page: "Page {page}",
        nextPage: "Next page",
        lastPage: "Last page",
        rowsPerPage: "Rows per page",
      },
      inputNumber: {
        increment: "Increment",
        decrement: "Decrement",
        clear: "Clear",
      },
      datePicker: {
        nextHour: "Next hour",
        prevHour: "Previous hour",
        nextMinute: "Next minute",
        prevMinute: "Previous minute",
        toggleAmPm: "Toggle AM/PM",
      },
      chip: {
        remove: "Remove",
      },
      hoverCard: {
        details: "Details",
      },
      site: {
        footerLinks: "Footer links",
        beianAlt: "Public Security Filing",
        themeLabel: "Toggle color theme",
        langTitle: "Toggle language",
        navigationLabel: "Primary navigation",
        menuLabel: "Menu",
      },
      mp: {
        actionSheetTitle: "Choose an action",
        selectSheetTitle: "Select an option",
        back: "Back",
        composerPlaceholder: "Type a message…",
        composerInputLabel: "Message",
        send: "Send",
        emptyTitle: "No content",
        filterAriaLabel: "Filter",
        clearInput: "Clear input",
        loading: "Loading…",
        searchPlaceholder: "Search…",
        clearSearch: "Clear search",
        searchAriaLabel: "Search",
        expandNav: "Expand navigation",
        primaryNav: "Primary navigation",
        closeToast: "Close notification",
      },
    },
  },
};

// 宿主 locale 代号不一（web 用 zh/en，rewrite/auth 用 zh-CN/en）；默认按
// rewrite/auth 口径，apps/web 传 { zh: "zh" }。
export function mergeUiMessages(
  i18n: I18nWithMerge,
  localeCodes?: { zh?: string; en?: string },
): void {
  i18n.global.mergeLocaleMessage(localeCodes?.zh ?? "zh-CN", uiMessages["zh-CN"]);
  i18n.global.mergeLocaleMessage(localeCodes?.en ?? "en", uiMessages["en-US"]);
}
