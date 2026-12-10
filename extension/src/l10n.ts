import { l10n } from 'vscode'

/** 运行时文案：英文为源串，中文词条在 l10n/bundle.l10n.zh-cn.json。 */
export function msg(message: string, ...args: (string | number | boolean)[]): string {
  return l10n.t(message, ...args)
}
