import { describe, expect, it } from 'vitest'

import type { Preset } from '@/domain/entities/preset'

import { renderPresetFormHtml } from '../src/preset-form-html'
import {
  EMPTY_PRESET_FORM,
  hasStoredApiKey,
  presetFormValues,
  toPresetInput,
  validatePresetForm,
  type PresetFormValues,
} from '../src/preset-form'

const PRESET: Preset = {
  id: 'preset-1',
  name: 'GLM',
  tool: 'claude-code',
  providerName: 'GLM',
  baseUrl: 'https://open.bigmodel.cn/api/anthropic',
  apiKey: 'sk-stored',
  model: 'glm-4.6',
  smallFastModel: 'glm-4.5-air',
  modelMetadata: { display_name: 'GLM' },
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
}

const VALID: PresetFormValues = {
  ...EMPTY_PRESET_FORM,
  name: 'GLM',
  providerName: 'GLM',
  baseUrl: 'https://open.bigmodel.cn/api/anthropic',
  apiKey: 'sk-new',
  model: 'glm-4.6',
}

const CODEX_VALID: PresetFormValues = {
  ...VALID,
  tool: 'codex',
  name: 'DeepSeek',
  providerName: 'DeepSeek',
  model: 'deepseek-v4-pro',
  modelMetadataJson: JSON.stringify({ slug: 'deepseek-v4-pro', display_name: 'DeepSeek' }),
}

const CATALOG = {
  models: [
    { slug: 'deepseek-flash', display_name: 'DeepSeek-Flash' },
    { slug: 'deepseek-v4-pro', display_name: 'DeepSeek-V4-Pro' },
  ],
}

describe('preset form values', () => {
  it('prefills an existing preset but never returns its plaintext key', () => {
    const values = presetFormValues(PRESET)
    expect(values.name).toBe('GLM')
    expect(values.model).toBe('glm-4.6')
    expect(values.apiKey).toBe('')
    expect(hasStoredApiKey(PRESET)).toBe(true)
  })

  it('starts from an empty form for create', () => {
    expect(presetFormValues()).toEqual(EMPTY_PRESET_FORM)
    expect(hasStoredApiKey()).toBe(false)
  })

  it('prefills Codex model metadata as pretty-printed JSON', () => {
    const values = presetFormValues({
      ...PRESET,
      tool: 'codex',
      model: 'deepseek-v4-pro',
      modelMetadata: CATALOG,
    })
    expect(values.modelMetadataJson).toBe(JSON.stringify(CATALOG, null, 2))
  })
})

describe('validatePresetForm', () => {
  it('accepts a complete form', () => {
    expect(validatePresetForm(VALID)).toBeUndefined()
  })

  it('reports missing required fields and unsafe URLs', () => {
    expect(validatePresetForm({ ...VALID, name: ' ' })).toBe(
      'Name is required (max 50 characters).'
    )
    expect(validatePresetForm({ ...VALID, baseUrl: 'http://public.example.com' })).toBe(
      'Invalid URL. Use https, or http only for localhost/127.0.0.1.'
    )
  })

  it('accepts a single entry or a whole catalog with a matching slug', () => {
    expect(validatePresetForm(CODEX_VALID)).toBeUndefined()
    expect(
      validatePresetForm({ ...CODEX_VALID, modelMetadataJson: JSON.stringify(CATALOG) })
    ).toBeUndefined()
  })

  it('rejects malformed or mismatched model metadata', () => {
    expect(validatePresetForm({ ...CODEX_VALID, modelMetadataJson: '{broken' })).toBe(
      'Model metadata must be valid JSON.'
    )
    expect(validatePresetForm({ ...CODEX_VALID, modelMetadataJson: '[]' })).toBe(
      'Model metadata must be a JSON object.'
    )
    expect(
      validatePresetForm({
        ...CODEX_VALID,
        modelMetadataJson: JSON.stringify({ slug: 'other' }),
      })
    ).toBe('The metadata entry slug must match the model name.')
    expect(
      validatePresetForm({
        ...CODEX_VALID,
        modelMetadataJson: JSON.stringify({ models: [{ slug: 'other' }] }),
      })
    ).toBe('The models.json file must contain an entry matching the model name.')
  })
})

describe('toPresetInput', () => {
  it('keeps the stored key when editing with a blank key', () => {
    const input = toPresetInput({ ...presetFormValues(PRESET), name: 'Renamed' }, PRESET)
    expect(input.apiKey).toBe('sk-stored')
    expect(input.name).toBe('Renamed')
    expect(input.modelMetadata).toBeUndefined()
  })

  it('clears the stored key when explicitly requested', () => {
    const input = toPresetInput({ ...presetFormValues(PRESET), removeApiKey: true }, PRESET)
    expect(input.apiKey).toBeUndefined()
  })

  it('drops the Claude-only small model for Codex', () => {
    const input = toPresetInput({ ...VALID, tool: 'codex', smallFastModel: 'x' })
    expect(input.smallFastModel).toBeUndefined()
  })

  it('omits empty optional fields for create', () => {
    const input = toPresetInput({ ...VALID, baseUrl: '', apiKey: '' })
    expect(input.baseUrl).toBeUndefined()
    expect(input.apiKey).toBeUndefined()
  })

  it('stores Codex metadata verbatim, including a whole catalog file', () => {
    expect(toPresetInput(CODEX_VALID).modelMetadata).toEqual({
      slug: 'deepseek-v4-pro',
      display_name: 'DeepSeek',
    })
    expect(
      toPresetInput({ ...CODEX_VALID, modelMetadataJson: JSON.stringify(CATALOG) }).modelMetadata
    ).toEqual(CATALOG)
  })
})

describe('renderPresetFormHtml', () => {
  it('uses a strict CSP with the provided nonce', () => {
    const html = renderPresetFormHtml('abc123')
    expect(html).toContain("default-src 'none'")
    expect(html).toContain('nonce="abc123"')
    expect(html).toContain('id="form"')
    expect(html).toContain('rgba(128, 128, 128, 0.45)')
    expect(html).not.toContain('sk-stored')
  })
})
