import { window } from 'vscode'

import { TOOL_META } from '@/constants/tools'
import { isAllowedBaseUrl } from '@/domain/rules/base-url'
import type { Preset, PresetInput, TargetTool } from '@/domain/entities/preset'

import type { Services } from '../composition'
import { msg } from '../l10n'
import { pickTool } from './pick-tool'

interface Draft {
  name: string
  providerName: string
  baseUrl?: string
  apiKey?: string
  model: string
  smallFastModel?: string
}

function trimOrUndefined(value: string | undefined): string | undefined {
  const trimmed = value?.trim()
  if (trimmed === undefined || trimmed.length === 0) {
    return undefined
  }
  return trimmed
}

function required(max: number, message: string): (value: string) => string | undefined {
  return (value) => {
    const trimmed = value.trim()
    return trimmed.length === 0 || trimmed.length > max ? message : undefined
  }
}

function baseUrlValidator(value: string): string | undefined {
  const trimmed = value.trim()
  return trimmed.length > 0 && !isAllowedBaseUrl(trimmed)
    ? msg('Invalid URL. Use https, or http only for localhost/127.0.0.1.')
    : undefined
}

function ask(
  prompt: string,
  value: string,
  validateInput?: (value: string) => string | undefined
): Thenable<string | undefined> {
  return window.showInputBox({ prompt, value, ignoreFocusOut: true, validateInput })
}

type IdentityDraft = Pick<Draft, 'name' | 'providerName'>
type ConnectionDraft = Pick<Draft, 'baseUrl' | 'apiKey'>
type BaseDraft = IdentityDraft & ConnectionDraft
type ModelDraft = Pick<Draft, 'model' | 'smallFastModel'>

async function askIdentity(current?: Preset): Promise<IdentityDraft | undefined> {
  const name = await ask(
    msg('Preset name'),
    current?.name ?? '',
    required(50, msg('Name is required (max 50 characters).'))
  )
  if (name === undefined) {
    return undefined
  }
  const providerName = await ask(
    msg('Provider name'),
    current?.providerName ?? '',
    required(50, msg('Provider name is required (max 50 characters).'))
  )
  if (providerName === undefined) {
    return undefined
  }
  return { name: name.trim(), providerName: providerName.trim() }
}

async function askConnection(current?: Preset): Promise<ConnectionDraft | undefined> {
  const baseUrl = await ask(
    msg('Base URL (leave empty for the official API)'),
    current?.baseUrl ?? '',
    baseUrlValidator
  )
  if (baseUrl === undefined) {
    return undefined
  }
  const apiKey = await window.showInputBox({
    prompt: msg('API key (leave empty for a local model or to keep the current key)'),
    password: true,
    ignoreFocusOut: true,
  })
  if (apiKey === undefined) {
    return undefined
  }
  return { baseUrl: trimOrUndefined(baseUrl), apiKey: trimOrUndefined(apiKey) }
}

async function askBase(current?: Preset): Promise<BaseDraft | undefined> {
  const identity = await askIdentity(current)
  if (!identity) {
    return undefined
  }
  const connection = await askConnection(current)
  if (!connection) {
    return undefined
  }
  return { ...identity, ...connection }
}

async function askModel(tool: TargetTool, current?: Preset): Promise<ModelDraft | undefined> {
  const model = await ask(
    msg('Model'),
    current?.model ?? '',
    required(100, msg('Model is required (max 100 characters).'))
  )
  if (model === undefined) {
    return undefined
  }
  if (tool !== 'claude-code') {
    return { model: model.trim() }
  }
  const smallFastModel = await ask(
    msg('Small/fast model (optional)'),
    current?.smallFastModel ?? ''
  )
  if (smallFastModel === undefined) {
    return undefined
  }
  return { model: model.trim(), smallFastModel: trimOrUndefined(smallFastModel) }
}

async function collectDraft(tool: TargetTool, current?: Preset): Promise<Draft | undefined> {
  const base = await askBase(current)
  if (!base) {
    return undefined
  }
  const model = await askModel(tool, current)
  if (!model) {
    return undefined
  }
  return { ...base, ...model }
}

function toInput(tool: TargetTool, draft: Draft, current?: Preset): PresetInput {
  // 显式写入 undefined：PresetService.update 用展开合并，缺省属性会保留旧值，导致清空无效。
  return {
    tool,
    name: draft.name,
    providerName: draft.providerName,
    baseUrl: draft.baseUrl,
    apiKey: draft.apiKey ?? current?.apiKey,
    model: draft.model,
    smallFastModel: tool === 'claude-code' ? draft.smallFastModel : undefined,
    modelMetadata: current?.modelMetadata,
  }
}

async function pickPreset(services: Services, placeHolder: string): Promise<Preset | undefined> {
  const presets = await services.presets.list()
  if (presets.length === 0) {
    window.showInformationMessage(msg('No presets yet. Create one now?'))
    return undefined
  }
  const picked = await window.showQuickPick(
    presets.map((preset) => ({
      label: preset.name,
      description: `${TOOL_META[preset.tool].label} · ${preset.model}`,
      preset,
    })),
    { placeHolder, matchOnDescription: true }
  )
  return picked?.preset
}

export async function createPreset(services: Services): Promise<void> {
  const tool = await pickTool(msg('Choose a tool'))
  if (!tool) {
    return
  }
  const draft = await collectDraft(tool)
  if (!draft) {
    return
  }
  const preset = await services.presets.create(toInput(tool, draft))
  window.showInformationMessage(msg('Preset "{0}" created.', preset.name))
}

export async function editPreset(services: Services, preset?: Preset): Promise<void> {
  const target = preset ?? (await pickPreset(services, msg('Choose a preset to edit')))
  if (!target) {
    return
  }
  const draft = await collectDraft(target.tool, target)
  if (!draft) {
    return
  }
  const updated = await services.presets.update(target.id, toInput(target.tool, draft, target))
  window.showInformationMessage(msg('Preset "{0}" updated.', updated.name))
}

export async function deletePreset(services: Services, preset?: Preset): Promise<void> {
  const target = preset ?? (await pickPreset(services, msg('Choose a preset to delete')))
  if (!target) {
    return
  }
  const remove = msg('Delete')
  const confirmed = await window.showWarningMessage(
    msg('Delete preset "{0}"? This cannot be undone.', target.name),
    { modal: true },
    remove
  )
  if (confirmed !== remove) {
    return
  }
  await services.presets.remove(target.id)
  window.showInformationMessage(msg('Preset "{0}" deleted.', target.name))
}
