import { window } from 'vscode'

import { TARGET_TOOLS, TOOL_META } from '@/constants/tools'
import type { TargetTool } from '@/domain/entities/preset'

export async function pickTool(placeHolder: string): Promise<TargetTool | undefined> {
  const picked = await window.showQuickPick(
    TARGET_TOOLS.map((tool) => ({ label: TOOL_META[tool].label, tool })),
    { placeHolder }
  )
  return picked?.tool
}
