import { randomBytes } from 'node:crypto'
import { ViewColumn, window, type WebviewPanel } from 'vscode'

import { isRecord } from '@/utils/guards'
import type { Preset } from '@/domain/entities/preset'

import type { Services } from './composition'
import { msg } from './l10n'
import type { Log } from './log'
import { renderPresetFormHtml } from './preset-form-html'
import {
  hasStoredApiKey,
  presetFormValues,
  presetFormValuesSchema,
  toPresetInput,
  validatePresetForm,
  type PresetFormValues,
} from './preset-form'

export interface PresetFormOptions {
  mode: 'create' | 'edit'
  preset?: Preset
  services: Services
  log: Log
  refresh: () => Promise<void>
}

let activePanel: WebviewPanel | undefined

function formLabels(mode: 'create' | 'edit'): Record<string, string> {
  return {
    title: msg(mode === 'edit' ? 'Edit Preset' : 'Create Preset'),
    tool: msg('Tool'),
    name: msg('Preset name'),
    providerName: msg('Provider name'),
    baseUrl: msg('Base URL (leave empty for the official API)'),
    apiKey: msg('API key'),
    keepKeyHint: msg('Leave blank to keep the current key'),
    removeKey: msg('Remove stored API key'),
    model: msg('Model'),
    metadata: msg('Model metadata (JSON, optional)'),
    metadataHint: msg(
      'Paste a single models.json entry or a whole models.json file. Leave empty to use Codex defaults.'
    ),
    smallFastModel: msg('Small/fast model (optional)'),
    hint: msg('Local models can leave the API key empty.'),
    cancel: msg('Cancel'),
    save: msg(mode === 'edit' ? 'Save' : 'Create'),
  }
}

async function postState(panel: WebviewPanel, options: PresetFormOptions): Promise<void> {
  await panel.webview
    .postMessage({
      type: 'state',
      mode: options.mode,
      values: presetFormValues(options.preset),
      hasStoredApiKey: hasStoredApiKey(options.preset),
      labels: formLabels(options.mode),
    })
    .then(
      () => undefined,
      () => undefined
    )
}

async function postError(panel: WebviewPanel, message: string): Promise<void> {
  await panel.webview.postMessage({ type: 'error', message }).then(
    () => undefined,
    () => undefined
  )
}

function readValues(raw: unknown): PresetFormValues | undefined {
  const parsed = presetFormValuesSchema.safeParse(raw)
  return parsed.success ? parsed.data : undefined
}

async function save(
  panel: WebviewPanel,
  options: PresetFormOptions,
  values: unknown
): Promise<void> {
  const form = readValues(values)
  if (!form) {
    await postError(panel, msg('Invalid preset.'))
    return
  }
  const validation = validatePresetForm(form)
  if (validation) {
    await postError(panel, msg(validation))
    return
  }
  try {
    const input = toPresetInput(form, options.preset)
    const preset =
      options.mode === 'edit' && options.preset
        ? await options.services.presets.update(options.preset.id, input)
        : await options.services.presets.create(input)
    await options.refresh()
    panel.dispose()
    window.showInformationMessage(
      msg(options.mode === 'edit' ? 'Preset "{0}" updated.' : 'Preset "{0}" created.', preset.name)
    )
  } catch (error) {
    options.log.error('save preset failed', error)
    await postError(panel, error instanceof Error ? error.message : String(error))
  }
}

async function handleMessage(
  panel: WebviewPanel,
  options: PresetFormOptions,
  raw: unknown
): Promise<void> {
  if (!isRecord(raw)) {
    return
  }
  if (raw.type === 'ready') {
    await postState(panel, options)
    return
  }
  if (raw.type === 'cancel') {
    panel.dispose()
    return
  }
  if (raw.type === 'save') {
    await save(panel, options, raw.value)
  }
}

/** 单屏预设表单：create/edit 共用一个 Webview 面板，保存后刷新树与状态栏。 */
export function openPresetForm(options: PresetFormOptions): void {
  activePanel?.dispose()
  const panel = window.createWebviewPanel(
    'aiswitch.presetForm',
    msg(options.mode === 'edit' ? 'Edit Preset' : 'Create Preset'),
    ViewColumn.Active,
    {
      enableScripts: true,
      localResourceRoots: [],
      retainContextWhenHidden: true,
    }
  )
  activePanel = panel
  panel.webview.html = renderPresetFormHtml(randomBytes(16).toString('hex'))
  panel.onDidDispose(() => {
    if (activePanel === panel) {
      activePanel = undefined
    }
  })
  panel.webview.onDidReceiveMessage((message: unknown) => {
    void handleMessage(panel, options, message)
  })
}
