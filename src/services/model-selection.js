const ProviderRegistry = require('./provider-registry')

function modelIds(models) {
  if (!models || typeof models !== 'object' || Array.isArray(models)) return []
  return Object.keys(models).filter(id => typeof id === 'string' && id.length > 0)
}

function selectAvailableModel(models, preferredModelIds = []) {
  const ids = modelIds(models)
  if (!ids.length) return ''

  const available = new Set(ids)
  for (const preferred of preferredModelIds) {
    if (typeof preferred === 'string' && available.has(preferred)) return preferred
  }

  const vision = ids.find(id => models[id]?.capabilities?.vision === true)
  return vision || ids[0]
}

function reconcileSelectedModel(currentModel, models, preferredModelIds = []) {
  const previousModel = typeof currentModel === 'string' ? currentModel : ''
  if (!modelIds(models).length) {
    return { changed: false, model: previousModel, previousModel }
  }
  if (previousModel && models[previousModel]) {
    return { changed: false, model: previousModel, previousModel }
  }

  const model = selectAvailableModel(models, preferredModelIds)
  if (!model || model === previousModel) {
    return { changed: false, model: previousModel, previousModel }
  }

  return { changed: true, model, previousModel }
}

function reconcileStoredSelection({ currentModel, models, preferredModelIds = [], modes = [] }) {
  const providerChange = reconcileSelectedModel(currentModel, models, preferredModelIds)
  const fallback = providerChange.model || selectAvailableModel(models, preferredModelIds)
  const modeChanges = []
  const nextModes = modes.map(mode => {
    if (!mode?.overrideProviderModel || typeof mode.model !== 'string' || !mode.model) return mode
    if (!modelIds(models).length || models[mode.model]) return mode
    if (!fallback || fallback === mode.model) return mode
    modeChanges.push({ modeId: mode.id, previousModel: mode.model, model: fallback })
    return { ...mode, model: fallback }
  })

  return { providerChange, modeChanges, modes: nextModes }
}

function buildHealNotice({ providerName, providerChange, modeChanges }) {
  const parts = []
  if (providerChange?.changed) {
    const from = providerChange.previousModel ? ` (${providerChange.previousModel})` : ''
    parts.push(`${providerName} was using an unavailable model${from}. Switched to ${providerChange.model}.`)
  }
  if (modeChanges?.length) {
    const count = modeChanges.length
    const model = modeChanges[0].model
    parts.push(`Updated ${count} mode override${count === 1 ? '' : 's'} to ${model}.`)
  }
  return parts.join(' ')
}

function applyModelSelectionHeal(configService, providerId, models, registry = ProviderRegistry) {
  const provider = registry.getProvider?.(providerId)
  const bundledDefault = registry.getBundledDefaultModel?.(providerId) || ''
  const preferredModelIds = [bundledDefault, provider?.defaultModel || '']
  const currentModel = configService.getProviderConfig(providerId)?.model || ''
  const modes = (configService.getModes?.() || []).filter(mode => mode?.provider === providerId)
  const reconciled = reconcileStoredSelection({
    currentModel,
    models,
    preferredModelIds,
    modes
  })

  if (reconciled.providerChange.changed) {
    configService.setProviderConfig(providerId, { model: reconciled.providerChange.model })
  }
  for (const change of reconciled.modeChanges) {
    const updated = reconciled.modes.find(mode => mode.id === change.modeId)
    if (updated) configService.saveMode(updated)
  }

  const changed = reconciled.providerChange.changed || reconciled.modeChanges.length > 0
  return {
    changed,
    message: changed
      ? buildHealNotice({
        providerName: provider?.name || providerId,
        providerChange: reconciled.providerChange,
        modeChanges: reconciled.modeChanges
      })
      : ''
  }
}

function publishModelHeal(result, { sendToWindows, broadcastConfigChanged } = {}) {
  if (!result?.changed) return result
  if (typeof broadcastConfigChanged === 'function') broadcastConfigChanged()
  if (typeof sendToWindows === 'function') {
    sendToWindows('model-selection-healed', { message: result.message })
  }
  return result
}

function healModelSelectionAfterRefresh(configService, providerId, refresh, notifications) {
  if (!refresh?.success || !refresh.canReconcileSelection) return { changed: false, message: '' }
  return publishModelHeal(applyModelSelectionHeal(configService, providerId, refresh.models), notifications)
}

module.exports = {
  selectAvailableModel,
  reconcileSelectedModel,
  reconcileStoredSelection,
  buildHealNotice,
  applyModelSelectionHeal,
  publishModelHeal,
  healModelSelectionAfterRefresh
}
