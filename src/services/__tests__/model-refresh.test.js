import { describe, it, expect, vi, afterEach } from 'vitest'

const modelRefresh = (await import('../model-refresh.js')).default
const registry = (await import('../provider-registry.js')).default
const { healModelSelectionAfterRefresh } = await import('../model-selection.js')

afterEach(() => {
  vi.restoreAllMocks()
})

describe('model refresh reconciliation', () => {
  it('keeps a selected Gemini model listed on a later page', async () => {
    registry.initProvidersPath()
    const model = name => ({ name: `models/${name}`, supportedGenerationMethods: ['generateContent'] })
    const request = vi.spyOn(modelRefresh, 'httpsRequest')
      .mockResolvedValueOnce(JSON.stringify({ models: [model('first')], nextPageToken: 'next+/=' }))
      .mockResolvedValueOnce(JSON.stringify({ models: [model('selected')] }))
    const config = { getProviderConfig: vi.fn(() => ({ model: 'selected' })), setProviderConfig: vi.fn() }

    const refresh = await modelRefresh.refreshModels('gemini', 'test-key')
    expect(request).toHaveBeenCalledTimes(2)
    expect(new URL(request.mock.calls[1][0]).searchParams.get('pageToken')).toBe('next+/=')
    expect(refresh.models).toHaveProperty('selected')
    expect(healModelSelectionAfterRefresh(config, 'gemini', refresh).changed).toBe(false)
    expect(config.setProviderConfig).not.toHaveBeenCalled()

    config.getProviderConfig.mockReturnValue({ model: 'retired' })
    expect(healModelSelectionAfterRefresh(config, 'gemini', refresh).changed).toBe(true)
    expect(config.setProviderConfig).toHaveBeenCalledWith('gemini', { model: 'first' })
  })

  it('keeps the Gemini catalog when a later page is invalid', async () => {
    registry.initProvidersPath()
    const previous = registry.getProvider('gemini').models
    vi.spyOn(modelRefresh, 'httpsRequest')
      .mockResolvedValueOnce(JSON.stringify({
        models: [{ name: 'models/partial', supportedGenerationMethods: ['generateContent'] }],
        nextPageToken: 'next'
      }))
      .mockResolvedValueOnce('{bad json')

    expect((await modelRefresh.refreshModels('gemini', 'test-key')).success).toBe(false)
    expect(registry.getProvider('gemini').models).toEqual(previous)
  })

  it('keeps Anthropic selections that are absent from the offline catalog', async () => {
    registry.initProvidersPath()
    const config = {
      getProviderConfig: () => ({ model: 'claude-opus-4-8' }),
      setProviderConfig: vi.fn(),
      getModes: () => [{ id: 'work', provider: 'anthropic', model: 'claude-opus-4-8', overrideProviderModel: true }],
      saveMode: vi.fn()
    }
    const refresh = await modelRefresh.refreshModels('anthropic', 'test-key')
    expect(refresh.models).not.toHaveProperty('claude-opus-4-8')
    expect(healModelSelectionAfterRefresh(config, 'anthropic', refresh).changed).toBe(false)
    expect(config.setProviderConfig).not.toHaveBeenCalled()
    expect(config.saveMode).not.toHaveBeenCalled()
  })
})

describe('model-refresh parse resilience', () => {
  it('returns empty models for malformed OpenAI response', async () => {
    vi.spyOn(modelRefresh, 'httpsRequest').mockResolvedValue('{bad json')
    const models = await modelRefresh.fetchOpenAIModels('test-key')
    expect(models).toEqual({})
  })

  it('returns empty models for malformed Gemini response', async () => {
    vi.spyOn(modelRefresh, 'httpsRequest').mockResolvedValue('{bad json')
    const models = await modelRefresh.fetchGeminiModels('test-key')
    expect(models).toEqual({})
  })

  it('returns empty models for malformed OpenRouter response', async () => {
    vi.spyOn(modelRefresh, 'httpsRequest').mockResolvedValue('{bad json')
    const models = await modelRefresh.fetchOpenRouterModels('test-key')
    expect(models).toEqual({})
  })
})
