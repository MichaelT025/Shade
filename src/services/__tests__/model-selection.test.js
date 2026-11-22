import { describe, expect, test, vi } from 'vitest'

const {
  selectAvailableModel,
  reconcileSelectedModel,
  applyModelSelectionHeal,
  publishModelHeal
} = await import('../model-selection.js')

const liveModels = {
  'gemini-2.5-flash': { name: 'Gemini 2.5 Flash', capabilities: { vision: true } },
  'gemini-2.5-pro': { name: 'Gemini 2.5 Pro', capabilities: { vision: true } }
}

describe('model selection heal', () => {
  test('keeps a selected model that is still listed', () => {
    const result = reconcileSelectedModel('gemini-2.5-pro', liveModels, ['gemini-2.5-flash'])
    expect(result).toEqual({ changed: false, model: 'gemini-2.5-pro', previousModel: 'gemini-2.5-pro' })
  })

  test('replaces a retired selection with the preferred live model', () => {
    const result = reconcileSelectedModel('gemini-2.0-flash-exp', liveModels, ['gemini-2.5-flash'])
    expect(result).toEqual({
      changed: true,
      model: 'gemini-2.5-flash',
      previousModel: 'gemini-2.0-flash-exp'
    })
  })

  test('uses the first vision model when no preferred id is listed', () => {
    const models = {
      'text-only': { name: 'Text', capabilities: { vision: false } },
      'vision-model': { name: 'Vision', capabilities: { vision: true } }
    }
    expect(selectAvailableModel(models, ['missing'])).toBe('vision-model')
  })

  test('does not clear a selection when the refresh returned no models', () => {
    const result = reconcileSelectedModel('gemini-2.0-flash-exp', {}, ['gemini-2.5-flash'])
    expect(result.changed).toBe(false)
    expect(result.model).toBe('gemini-2.0-flash-exp')
  })

  test('updates the stored provider model and overriding modes', () => {
    const modes = [
      { id: 'bolt', provider: 'gemini', model: 'gemini-2.0-flash-exp', overrideProviderModel: true, prompt: 'fast' },
      { id: 'tutor', provider: 'openai', model: 'gpt-4o', overrideProviderModel: true, prompt: 'teach' },
      { id: 'coder', provider: 'gemini', model: 'gemini-2.5-pro', overrideProviderModel: false, prompt: 'code' }
    ]
    const configService = {
      getProviderConfig: vi.fn(() => ({ model: 'gemini-2.0-flash-exp', apiKey: 'secret' })),
      setProviderConfig: vi.fn(),
      getModes: vi.fn(() => modes),
      saveMode: vi.fn()
    }
    const registry = {
      getProvider: () => ({ name: 'Google Gemini', defaultModel: 'gemini-2.0-flash-exp' }),
      getBundledDefaultModel: () => 'gemini-2.5-flash'
    }

    const result = applyModelSelectionHeal(configService, 'gemini', liveModels, registry)

    expect(result.changed).toBe(true)
    expect(result.message).toContain('gemini-2.0-flash-exp')
    expect(result.message).toContain('gemini-2.5-flash')
    expect(configService.setProviderConfig).toHaveBeenCalledWith('gemini', { model: 'gemini-2.5-flash' })
    expect(configService.saveMode).toHaveBeenCalledTimes(1)
    expect(configService.saveMode).toHaveBeenCalledWith(expect.objectContaining({
      id: 'bolt',
      model: 'gemini-2.5-flash',
      prompt: 'fast'
    }))
  })

  test('publishes a heal only when the selection changed', () => {
    const sendToWindows = vi.fn()
    const broadcastConfigChanged = vi.fn()

    publishModelHeal({ changed: false, message: '' }, { sendToWindows, broadcastConfigChanged })
    expect(sendToWindows).not.toHaveBeenCalled()

    publishModelHeal(
      { changed: true, message: 'Switched to gemini-2.5-flash.' },
      { sendToWindows, broadcastConfigChanged }
    )
    expect(broadcastConfigChanged).toHaveBeenCalledTimes(1)
    expect(sendToWindows).toHaveBeenCalledWith('model-selection-healed', {
      message: 'Switched to gemini-2.5-flash.'
    })
  })
})
