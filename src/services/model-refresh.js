const https = require('https')
const http = require('http')
const ProviderRegistry = require('./provider-registry')
const { safeParseJson } = require('./utils/json-safe')
const { parseGatewayModels } = require('./providers/gateway-catalog')

/**
 * Service for refreshing model lists from provider APIs
 * Supports caching with 7-day TTL and vision-only filtering
 */
class ModelRefreshService {
  constructor() {
    this.CACHE_TTL_DAYS = 7
  }

  /**
   * Check if a provider's model cache is stale (> 7 days old)
   * @param {string} providerId - Provider ID
   * @returns {boolean} True if cache is stale or doesn't exist
   */
  isCacheStale(providerId) {
    const provider = ProviderRegistry.getProvider(providerId)
    if (!provider || !provider.lastFetched) {
      return true
    }

    const lastFetched = new Date(provider.lastFetched)
    const now = new Date()
    const daysSinceLastFetch = (now - lastFetched) / (1000 * 60 * 60 * 24)

    return daysSinceLastFetch > this.CACHE_TTL_DAYS
  }

  /**
   * Refresh models for a specific provider
   * @param {string} providerId - Provider ID
   * @param {string} apiKey - API key (optional for some providers)
   * @returns {Promise<{success: boolean, models?: Object, canReconcileSelection?: boolean, error?: string}>}
   */
  async refreshModels(providerId, apiKey = '') {
    const provider = ProviderRegistry.getProvider(providerId)
    if (!provider) {
      return { success: false, error: `Unknown provider: ${providerId}` }
    }
    if (provider.disabled) return { success: false, error: provider.disabledReason }

    try {
      let models = {}

      switch (provider.type) {
        case 'gateway':
          models = await this.fetchGatewayModels(providerId, provider, apiKey)
          break
        case 'gemini':
          models = await this.fetchGeminiModels(apiKey)
          break
        case 'openai':
          models = await this.fetchOpenAIModels(apiKey)
          break
        case 'anthropic':
          // The bundled catalog cannot establish which models the account can use.
          return { success: true, models: provider.models, canReconcileSelection: false }
        case 'openai-compatible':
          models = await this.fetchOpenAICompatibleModels(providerId, provider.baseUrl, apiKey)
          break
        default:
          return { success: false, error: `Unsupported provider type: ${provider.type}` }
      }

      // Update provider registry with new models
      ProviderRegistry.updateProviderModels(providerId, models)

      return { success: true, models: ProviderRegistry.getProvider(providerId).models, canReconcileSelection: true }
    } catch (error) {
      console.error(`Error refreshing models for ${providerId}:`, error)
      return { success: false, error: error.message }
    }
  }

  /**
   * Fetch models from Gemini API (all Gemini models support vision)
   * @param {string} apiKey - Gemini API key
   * @returns {Promise<Object>} Models object
   */
  async fetchGeminiModels(apiKey) {
    if (!apiKey) {
      throw new Error('API key required for Gemini')
    }

    const url = new URL('https://generativelanguage.googleapis.com/v1beta/models')
    const headers = { 'x-goog-api-key': apiKey }
    const models = new Map()
    const seenTokens = new Set()
    let pageToken
    do {
      if (pageToken) url.searchParams.set('pageToken', pageToken)
      const response = await this.httpsRequest(url.toString(), headers)
      const page = safeParseJson(response, null)
      if (!Array.isArray(page?.models)) return {}

      for (const model of page.models) {
        if (typeof model?.name !== 'string' || !model.name.startsWith('models/')) return {}
        if (model.supportedGenerationMethods?.includes('generateContent')) {
          const id = model.name.slice('models/'.length)
          if (!id) return {}
          models.set(id, { name: model.displayName || id })
        }
      }

      pageToken = page.nextPageToken
      if (pageToken == null || pageToken === '') break
      if (typeof pageToken !== 'string' || seenTokens.has(pageToken)) return {}
      seenTokens.add(pageToken)
    } while (pageToken)

    return Object.fromEntries(models)
  }

  /**
   * Fetch models from OpenAI API and filter for vision-capable ones
   * @param {string} apiKey - OpenAI API key
   * @returns {Promise<Object>} Models object
   */
  async fetchOpenAIModels(apiKey) {
    if (!apiKey) {
      throw new Error('API key required for OpenAI')
    }

    const response = await this.httpsRequest('https://api.openai.com/v1/models', {
      'Authorization': `Bearer ${apiKey}`
    })
    const data = safeParseJson(response, {})

    const models = {}
    if (data.data && Array.isArray(data.data)) {
      // Filter for vision-capable models
      data.data
        .filter(m => this.isOpenAIVisionModel(m.id))
        .forEach(model => {
          models[model.id] = {
            name: this.formatModelName(model.id)
          }

          // Add model-specific options for reasoning models
          if (model.id.startsWith('o1') || model.id.startsWith('o3') || model.id.startsWith('o4')) {
            models[model.id].options = {
              reasoningEffort: 'high'
            }
          }
        })
    }

    return models
  }

  /**
   * Check if an OpenAI model supports vision
   * @param {string} modelId - Model ID
   * @returns {boolean}
   */
  isOpenAIVisionModel(modelId) {
    const visionKeywords = [
      'gpt-4o',
      'gpt-4.1',
      'gpt-4.5',
      'gpt-5',
      'gpt-4-turbo',
      'gpt-4-vision'
    ]

    // Check for vision keywords or o-series models
    return visionKeywords.some(keyword => modelId.includes(keyword)) ||
           modelId.match(/^o\d/)
  }

  async fetchGatewayModels(providerId, provider, apiKey) {
    let availability
    try {
      availability = safeParseJson(await this.httpsRequest(`${provider.baseUrl}/models`,
        apiKey ? { Authorization: `Bearer ${apiKey}` } : {}), null)
    } catch {
      throw new Error('Unable to refresh models. Check your API key and connection; the existing list was kept.')
    }
    let metadata = null
    if (provider.catalogId) {
      try { metadata = safeParseJson(await this.httpsRequest('https://models.dev/api.json'), null) }
      catch { /* use verified bundled/current metadata when catalog is offline */ }
    }
    return parseGatewayModels(provider, availability, metadata,
      { ...ProviderRegistry.getDefaultModels(providerId), ...provider.models })
  }

  /**
   * Fetch models from OpenAI-compatible endpoints
   * @param {string} providerId - Provider ID
   * @param {string} baseUrl - Base URL
   * @param {string} apiKey - API key (optional)
   * @returns {Promise<Object>} Models object
   */
  async fetchOpenAICompatibleModels(providerId, baseUrl, apiKey = '') {
    // Special handling for local providers
    if (providerId === 'ollama') {
      return this.fetchOllamaModels(baseUrl)
    }

    if (providerId === 'openrouter') {
      return this.fetchOpenRouterModels(apiKey)
    }

    // Generic OpenAI-compatible endpoint
    try {
      const modelsUrl = baseUrl.replace(/\/$/, '') + '/models'
      const headers = apiKey ? { 'Authorization': `Bearer ${apiKey}` } : {}

      const protocol = baseUrl.startsWith('https') ? https : http
      const response = await this.request(modelsUrl, headers, protocol)
      const data = safeParseJson(response, {})

      const models = {}
      if (data.data && Array.isArray(data.data)) {
        data.data.forEach(model => {
          models[model.id] = {
            name: this.formatModelName(model.id)
          }
        })
      }

      return models
    } catch (error) {
      console.warn(`Could not fetch models from ${baseUrl}:`, error.message)
      return {}
    }
  }

  /**
   * Fetch models from Ollama local API
   * @param {string} baseUrl - Ollama base URL
   * @returns {Promise<Object>} Models object
   */
  async fetchOllamaModels(baseUrl) {
    try {
      // Ollama uses /api/tags endpoint
      const tagsUrl = baseUrl.replace('/v1', '').replace(/\/$/, '') + '/api/tags'
      const response = await this.request(tagsUrl, {}, http)
      const data = safeParseJson(response, {})

      const models = {}
      if (data.models && Array.isArray(data.models)) {
        // Show all local models (no vision filtering for local providers)
        data.models.forEach(model => {
          models[model.name] = {
            name: this.formatModelName(model.name)
          }
        })
      }

      return models
    } catch (error) {
      console.warn('Could not fetch Ollama models:', error.message)
      return {}
    }
  }

  /**
   * Fetch models from OpenRouter API
   * @param {string} apiKey - OpenRouter API key (optional)
   * @returns {Promise<Object>} Models object
   */
  async fetchOpenRouterModels(apiKey = '') {
    if (!apiKey) {
      throw new Error('API key required for OpenRouter')
    }

    const headers = { 'Authorization': `Bearer ${apiKey}` }
    const response = await this.httpsRequest('https://openrouter.ai/api/v1/models', headers)
    const data = safeParseJson(response, {})

    const allModels = []
    if (data.data && Array.isArray(data.data)) {
      allModels.push(...data.data)
    }

    const models = {}

    // Prefer vision-capable models when possible.
    const isVisionCapable = (m) => {
      const inputModalities = m?.architecture?.input_modalities
      if (Array.isArray(inputModalities)) return inputModalities.includes('image')

      const modality = m?.architecture?.modality
      if (typeof modality === 'string' && modality.includes('image')) return true

      if (typeof m?.id === 'string' && m.id.includes('vision')) return true
      return false
    }

    const visionModels = allModels.filter(isVisionCapable)
    const chosen = visionModels.length ? visionModels : allModels

    chosen.forEach(model => {
      models[model.id] = {
        name: model.name || this.formatModelName(model.id)
      }
    })

    return models
  }

  /**
   * Format model ID into a readable name
   * @param {string} modelId - Model ID
   * @returns {string} Formatted name
   */
  formatModelName(modelId) {
    return modelId
      .split(/[-_\/]/)
      .map(word => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ')
  }

  /**
   * Make HTTPS request
   * @param {string} url - URL to fetch
   * @param {Object} headers - HTTP headers
   * @returns {Promise<string>} Response body
   */
  httpsRequest(url, headers = {}) {
    return this.request(url, headers, https)
  }

  /**
   * Make HTTP/HTTPS request
   * @param {string} url - URL to fetch
   * @param {Object} headers - HTTP headers
   * @param {Object} protocol - http or https module
   * @returns {Promise<string>} Response body
   */
  request(url, headers = {}, protocol = https) {
    return new Promise((resolve, reject) => {
      const req = protocol.get(url, { headers }, (res) => {
        let data = ''

        res.on('data', (chunk) => {
          data += chunk
        })

        res.on('end', () => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(data)
          } else {
            reject(new Error(`HTTP ${res.statusCode}: ${data}`))
          }
        })
      })

      req.on('error', (error) => {
        reject(error)
      })

      req.setTimeout(10000, () => {
        req.destroy()
        reject(new Error('Request timeout'))
      })
    })
  }
}

module.exports = new ModelRefreshService()
