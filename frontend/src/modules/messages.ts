import type { SupportedLocale } from "./contracts"

const catalogs = {
  "en-US": { loading: "Verifying and loading the approved module…", failed: "This approved module could not be loaded.", retry: "Retry", catalogFailed: "Approved modules are unavailable." },
  "zh-CN": { loading: "正在校验并加载已批准模块…", failed: "无法加载这个已批准模块。", retry: "重试", catalogFailed: "已批准模块当前不可用。" },
  "ja-JP": { loading: "承認済みモジュールを検証して読み込んでいます…", failed: "この承認済みモジュールを読み込めませんでした。", retry: "再試行", catalogFailed: "承認済みモジュールを利用できません。" },
} as const

export function moduleMessage(locale: SupportedLocale, key: keyof typeof catalogs["en-US"]): string {
  return catalogs[locale][key]
}
