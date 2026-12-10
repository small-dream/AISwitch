const STYLES = `
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 20px;
      font-family: var(--vscode-font-family);
      font-size: var(--vscode-font-size);
      color: var(--vscode-foreground);
      background: var(--vscode-editor-background);
    }
    main { max-width: 620px; margin: 0 auto; }
    h1 { font-size: 1.2em; margin: 0 0 16px; }
    .field { display: flex; flex-direction: column; gap: 4px; margin-bottom: 12px; }
    .field label { font-size: 12px; color: var(--vscode-descriptionForeground); }
    input[type='text'], input[type='password'], select, textarea {
      width: 100%;
      min-height: 30px;
      padding: 6px 8px;
      color: var(--vscode-input-foreground);
      background: var(--vscode-input-background, var(--vscode-editorWidget-background));
      /* 多数主题不定义 input-border；透明兜底会让白底输入框与面板融为一体 */
      border: 1px solid var(--vscode-input-border, rgba(128, 128, 128, 0.45));
      border-radius: 4px;
      font-family: inherit;
      font-size: inherit;
    }
    textarea {
      min-height: 140px;
      font-family: var(--vscode-editor-font-family);
      font-size: var(--vscode-editor-font-size);
      resize: vertical;
    }
    input::placeholder, textarea::placeholder {
      color: var(--vscode-input-placeholderForeground, rgba(128, 128, 128, 0.8));
    }
    input:focus, select:focus, textarea:focus {
      outline: 1px solid var(--vscode-focusBorder);
      outline-offset: -1px;
    }
    .checkbox { display: flex; align-items: center; gap: 6px; margin: 8px 0; font-size: 12px; }
    .hint { margin: 8px 0; font-size: 12px; color: var(--vscode-descriptionForeground); }
    .error { min-height: 1.2em; margin: 8px 0; color: var(--vscode-errorForeground); }
    .actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
    button {
      padding: 6px 14px;
      border: none;
      border-radius: 2px;
      font-family: inherit;
      font-size: inherit;
      cursor: pointer;
    }
    #save { color: var(--vscode-button-foreground); background: var(--vscode-button-background); }
    #save:hover { background: var(--vscode-button-hoverBackground); }
    #save:disabled { opacity: 0.6; cursor: default; }
    #cancel {
      color: var(--vscode-button-secondaryForeground);
      background: var(--vscode-button-secondaryBackground);
    }
    #cancel:hover { background: var(--vscode-button-secondaryHoverBackground); }
    [hidden] { display: none !important; }
`

const BODY = `
  <main id="root" hidden>
    <h1 id="title"></h1>
    <form id="form">
      <div class="field">
        <label for="tool" id="tool-label"></label>
        <select id="tool">
          <option value="claude-code">Claude Code</option>
          <option value="codex">Codex CLI</option>
        </select>
      </div>
      <div class="field">
        <label for="name" id="name-label"></label>
        <input id="name" type="text" autocomplete="off" spellcheck="false" />
      </div>
      <div class="field">
        <label for="providerName" id="provider-name-label"></label>
        <input id="providerName" type="text" autocomplete="off" spellcheck="false" />
      </div>
      <div class="field">
        <label for="baseUrl" id="base-url-label"></label>
        <input id="baseUrl" type="text" autocomplete="off" spellcheck="false" />
      </div>
      <div class="field">
        <label for="apiKey" id="api-key-label"></label>
        <input id="apiKey" type="password" autocomplete="off" />
      </div>
      <label class="checkbox" id="remove-key-row" hidden>
        <input id="removeApiKey" type="checkbox" />
        <span id="remove-key-label"></span>
      </label>
      <div class="field">
        <label for="model" id="model-label"></label>
        <input id="model" type="text" autocomplete="off" spellcheck="false" />
      </div>
      <div class="field" id="metadata-row">
        <label for="modelMetadataJson" id="metadata-label"></label>
        <p class="hint" id="metadata-hint"></p>
        <textarea
          id="modelMetadataJson"
          rows="8"
          spellcheck="false"
          placeholder='{&#10;  "slug": "my-model",&#10;  "display_name": "My Model"&#10;}'
        ></textarea>
      </div>
      <div class="field" id="small-fast-row">
        <label for="smallFastModel" id="small-fast-label"></label>
        <input id="smallFastModel" type="text" autocomplete="off" spellcheck="false" />
      </div>
      <p class="hint" id="hint"></p>
      <p class="error" id="error" role="alert"></p>
      <div class="actions">
        <button type="button" id="cancel"></button>
        <button type="submit" id="save"></button>
      </div>
    </form>
  </main>
`

const SCRIPT = `
    const vscode = acquireVsCodeApi()
    const $ = (id) => document.getElementById(id)
    const setText = (id, text) => { $(id).textContent = text }
    const setValue = (id, value) => { $(id).value = value }

    function applyState(state) {
      setText('title', state.labels.title)
      setText('tool-label', state.labels.tool)
      setText('name-label', state.labels.name)
      setText('provider-name-label', state.labels.providerName)
      setText('base-url-label', state.labels.baseUrl)
      setText('api-key-label', state.labels.apiKey)
      setText('remove-key-label', state.labels.removeKey)
      setText('model-label', state.labels.model)
      setText('metadata-label', state.labels.metadata)
      setText('metadata-hint', state.labels.metadataHint)
      setText('small-fast-label', state.labels.smallFastModel)
      setText('hint', state.labels.hint)
      setText('cancel', state.labels.cancel)
      setText('save', state.labels.save)

      setValue('tool', state.values.tool)
      $('tool').disabled = state.mode === 'edit'
      setValue('name', state.values.name)
      setValue('providerName', state.values.providerName)
      setValue('baseUrl', state.values.baseUrl)
      setValue('model', state.values.model)
      setValue('modelMetadataJson', state.values.modelMetadataJson)
      setValue('smallFastModel', state.values.smallFastModel)
      setValue('apiKey', '')
      $('apiKey').placeholder = state.hasStoredApiKey ? state.labels.keepKeyHint : ''
      $('removeApiKey').checked = false
      $('remove-key-row').hidden = state.mode !== 'edit' || !state.hasStoredApiKey
      $('metadata-row').hidden = state.values.tool !== 'codex'
      $('small-fast-row').hidden = state.values.tool !== 'claude-code'
      $('error').textContent = ''
      $('save').disabled = false
      $('root').hidden = false
      $('name').focus()
    }

    $('tool').addEventListener('change', () => {
      $('metadata-row').hidden = $('tool').value !== 'codex'
      $('small-fast-row').hidden = $('tool').value !== 'claude-code'
    })

    $('cancel').addEventListener('click', () => vscode.postMessage({ type: 'cancel' }))

    $('form').addEventListener('submit', (event) => {
      event.preventDefault()
      $('save').disabled = true
      vscode.postMessage({
        type: 'save',
        value: {
          tool: $('tool').value,
          name: $('name').value,
          providerName: $('providerName').value,
          baseUrl: $('baseUrl').value,
          apiKey: $('apiKey').value,
          model: $('model').value,
          smallFastModel: $('smallFastModel').value,
          modelMetadataJson: $('modelMetadataJson').value,
          removeApiKey: $('removeApiKey').checked,
        },
      })
    })

    window.addEventListener('message', (event) => {
      const message = event.data
      if (message.type === 'state') {
        applyState(message)
      }
      if (message.type === 'error') {
        $('error').textContent = message.message
        $('save').disabled = false
      }
    })

    vscode.postMessage({ type: 'ready' })
`

/** 单屏预设表单：所有字段一次展示，编辑时只改需要的字段。无框架、无外部资源。 */
export function renderPresetFormHtml(nonce: string): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';" />
  <style nonce="${nonce}">${STYLES}</style>
</head>
<body>
${BODY}
  <script nonce="${nonce}">${SCRIPT}</script>
</body>
</html>`
}
