import { z } from 'zod'

import { isAllowedBaseUrl } from '@/domain/rules/base-url'
import { presetInputSchema, targetToolSchema } from '@/domain/schemas/preset'
import type { Preset, PresetInput, TargetTool } from '@/domain/entities/preset'

export interface PresetFormValues {
  tool: TargetTool
  name: string
  providerName: string
  baseUrl: string
  apiKey: string
  model: string
  smallFastModel: string
  removeApiKey: boolean
}

/** Webview → 扩展宿主消息体的运行时校验（不可信输入）。 */
export const presetFormValuesSchema = z.object({
  tool: targetToolSchema,
  name: z.string(),
  providerName: z.string(),
  baseUrl: z.string(),
  apiKey: z.string(),
  model: z.string(),
  smallFastModel: z.string(),
  removeApiKey: z.boolean(),
})

export const EMPTY_PRESET_FORM: PresetFormValues = {
  tool: 'claude-code',
  name: '',
  providerName: '',
  baseUrl: '',
  apiKey: '',
  model: '',
  smallFastModel: '',
  removeApiKey: false,
}

function trimOrUndefined(value: string): string | undefined {
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed : undefined
}

export function presetFormValues(preset?: Preset): PresetFormValues {
  if (!preset) {
    return { ...EMPTY_PRESET_FORM }
  }
  return {
    tool: preset.tool,
    name: preset.name,
    providerName: preset.providerName,
    baseUrl: preset.baseUrl ?? '',
    // 编辑时不回传明文 Key；留空表示保留现有 Key。
    apiKey: '',
    model: preset.model,
    smallFastModel: preset.smallFastModel ?? '',
    removeApiKey: false,
  }
}

export function hasStoredApiKey(preset?: Preset): boolean {
  return Boolean(preset?.apiKey)
}

export function toPresetInput(values: PresetFormValues, current?: Preset): PresetInput {
  const apiKey = values.removeApiKey
    ? undefined
    : (trimOrUndefined(values.apiKey) ?? current?.apiKey)
  return {
    tool: values.tool,
    name: values.name.trim(),
    providerName: values.providerName.trim(),
    baseUrl: trimOrUndefined(values.baseUrl),
    apiKey,
    model: values.model.trim(),
    smallFastModel:
      values.tool === 'claude-code' ? trimOrUndefined(values.smallFastModel) : undefined,
    modelMetadata: current?.modelMetadata,
  }
}

function validateText(value: string, max: number, message: string): string | undefined {
  const trimmed = value.trim()
  return trimmed.length === 0 || trimmed.length > max ? message : undefined
}

function validateBaseUrl(value: string): string | undefined {
  const trimmed = value.trim()
  return trimmed.length > 0 && !isAllowedBaseUrl(trimmed)
    ? 'Invalid URL. Use https, or http only for localhost/127.0.0.1.'
    : undefined
}

function validateSchema(values: PresetFormValues): string | undefined {
  const parsed = presetInputSchema.safeParse(toPresetInput(values))
  return parsed.success ? undefined : (parsed.error.issues[0]?.message ?? 'Invalid preset.')
}

/** 表单校验：返回英文源串（由面板走 vscode.l10n 翻译），无错误返回 undefined。 */
export function validatePresetForm(values: PresetFormValues): string | undefined {
  return (
    validateText(values.name, 50, 'Name is required (max 50 characters).') ??
    validateText(values.providerName, 50, 'Provider name is required (max 50 characters).') ??
    validateText(values.model, 100, 'Model is required (max 100 characters).') ??
    validateBaseUrl(values.baseUrl) ??
    validateSchema(values)
  )
}
