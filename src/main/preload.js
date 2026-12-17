const { contextBridge, ipcRenderer } = require('electron')

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('electronAPI', {
  // Screen capture
  captureScreen: (payload) => ipcRenderer.invoke('capture-screen', payload),
  consumePredictiveScreenshot: () => ipcRenderer.invoke('consume-predictive-screenshot'),
  clearPredictiveScreenshot: () => ipcRenderer.invoke('clear-predictive-screenshot'),
  setPersistentContentProtection: (enabled) => ipcRenderer.invoke('set-persistent-content-protection', enabled),

  // LLM messaging
  sendMessage: (text, imageBase64, conversationHistory, summary, usePredictiveScreenshot = false, conversationId, requestId) => ipcRenderer.invoke('send-message', { text, imageBase64, conversationHistory, summary, usePredictiveScreenshot, conversationId, ...(requestId ? { requestId } : {}) }),
  stopMessage: (requestId) => ipcRenderer.invoke('stop-message', requestId),
  generateSummary: (messages, conversationId, requestId) => ipcRenderer.invoke('generate-summary', { messages, conversationId, ...(requestId ? { requestId } : {}) }),

  // Listen for streaming message chunks
  onMessageChunk: (callback) => {
    ipcRenderer.on('message-chunk', (event, payload) => callback(payload))
  },

  // Listen for message complete
  onMessageComplete: (callback) => {
    ipcRenderer.on('message-complete', (_event, payload) => callback(payload))
  },

  // Listen for message errors
  onMessageError: (callback) => {
    ipcRenderer.on('message-error', (_event, error) => callback(error))
  },

  // Listen for new chat event (from Ctrl+R)
  onNewChat: (callback) => {
    ipcRenderer.on('new-chat', () => callback())
  },

  // Listen for resume session requests
  onResumeSession: (callback) => {
    ipcRenderer.on('resume-session', (_event, sessionId) => callback(sessionId))
  },

  // Listen for session deletion (from dashboard)
  onSessionDeleted: (callback) => {
    ipcRenderer.on('session-deleted', (_event, sessionId, generation) => callback(sessionId, generation))
  },

  // Listen for config changes (from settings window)
  onConfigChanged: (callback) => {
    ipcRenderer.on('config-changed', () => callback())
  },

  // Listen for active mode changes (from dashboard)
  onActiveModeChanged: (callback) => {
    ipcRenderer.on('active-mode-changed', (_event, modeId) => callback(modeId))
  },

  // Listen for collapse toggle (from Ctrl+')
  onToggleCollapse: (callback) => {
    ipcRenderer.on('toggle-collapse', () => callback())
  },

  // Listen for screenshot capture request (from Ctrl+Shift+S)
  onCaptureScreenshot: (callback) => {
    ipcRenderer.on('capture-screenshot', () => callback())
  },

  onQuickScreenshotSend: (callback) => {
    ipcRenderer.on('quick-screenshot-send', () => callback())
  },

  onFocusComposer: (callback) => {
    ipcRenderer.on('focus-composer', () => callback())
  },

  // Listen for window shown event (for predictive screenshot capture)
  onWindowShown: (callback) => {
    ipcRenderer.on('window-shown', () => callback())
  },

  // Listen for window hidden event (to clean up visual state)
  onWindowHidden: (callback) => {
    ipcRenderer.on('window-hidden', () => callback())
  },

  // Context menu commands
  onContextMenuCommand: (callback) => {
    ipcRenderer.on('context-menu-command', (_event, data) => callback(data))
  },

  // Config management
  saveApiKey: (provider, apiKey) => ipcRenderer.invoke('save-api-key', { provider, apiKey }),
  hasApiKey: (provider) => ipcRenderer.invoke('has-api-key', provider),
  setActiveProvider: (provider) => ipcRenderer.invoke('set-active-provider', provider),
  getActiveModelCapabilities: () => ipcRenderer.invoke('get-active-model-capabilities'),
  getActiveProvider: () => ipcRenderer.invoke('get-active-provider'),
  getProviderConfig: (provider) => ipcRenderer.invoke('get-provider-config', provider),
  setProviderConfig: (provider, config) => ipcRenderer.invoke('set-provider-config', { provider, config }),
  validateApiKey: (provider) => ipcRenderer.invoke('validate-api-key', provider),

  // Mode management
  getModes: () => ipcRenderer.invoke('get-modes'),
  saveMode: (mode) => ipcRenderer.invoke('save-mode', mode),
  deleteMode: (modeId) => ipcRenderer.invoke('delete-mode', modeId),
  resetModes: () => ipcRenderer.invoke('reset-modes'),
  getDefaultModes: () => ipcRenderer.invoke('get-default-modes'),
  getActiveMode: () => ipcRenderer.invoke('get-active-mode'),
  setActiveMode: (modeId) => ipcRenderer.invoke('set-active-mode', modeId),

  // Memory settings
  getHistoryLimit: () => ipcRenderer.invoke('get-history-limit'),
  setHistoryLimit: (limit) => ipcRenderer.invoke('set-history-limit', limit),
  getExcludeScreenshotsFromMemory: () => ipcRenderer.invoke('get-exclude-screenshots-from-memory'),
  setExcludeScreenshotsFromMemory: (exclude) => ipcRenderer.invoke('set-exclude-screenshots-from-memory', exclude),

  // Screenshot behavior
  getScreenshotMode: () => ipcRenderer.invoke('get-screenshot-mode'),
  setScreenshotMode: (mode) => ipcRenderer.invoke('set-screenshot-mode', mode),

  // Overlay visibility in screenshots
  getExcludeOverlayFromScreenshots: () => ipcRenderer.invoke('get-exclude-overlay-from-screenshots'),
  setExcludeOverlayFromScreenshots: (exclude) => ipcRenderer.invoke('set-exclude-overlay-from-screenshots', exclude),

  // Session settings
  getSessionSettings: () => ipcRenderer.invoke('get-session-settings'),
  setAutoTitleSessions: (enabled) => ipcRenderer.invoke('set-auto-title-sessions', enabled),
  getStartCollapsed: () => ipcRenderer.invoke('get-start-collapsed'),
  setStartCollapsed: (startCollapsed) => ipcRenderer.invoke('set-start-collapsed', startCollapsed),
  getAutoUpdateEnabled: () => ipcRenderer.invoke('get-auto-update-enabled'),
  setAutoUpdateEnabled: (enabled) => ipcRenderer.invoke('set-auto-update-enabled', enabled),
  generateSessionTitle: (assistantReply, conversationId) => ipcRenderer.invoke('generate-session-title', { assistantReply, conversationId }),

  // Display detection
  getDisplays: () => ipcRenderer.invoke('get-displays'),

  // Renderer lifecycle
  rendererReady: (payload) => ipcRenderer.send('renderer-ready', payload),

  // Window management
  openSettings: () => ipcRenderer.invoke('open-settings'),
  closeModelSwitcher: () => ipcRenderer.invoke('close-model-switcher'),
  openDataFolder: () => ipcRenderer.invoke('open-data-folder'),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  hideWindow: () => ipcRenderer.invoke('hide-window'),
  deleteAllData: (options) => ipcRenderer.invoke('delete-all-data', options || {}),
  setCollapsed: (collapsed, height) => ipcRenderer.send('set-collapsed', { collapsed, height }),
  resumeSessionInOverlay: (sessionId) => ipcRenderer.invoke('resume-session-in-overlay', sessionId),
  startNewChatInOverlay: () => ipcRenderer.invoke('start-new-chat-in-overlay'),
  quitApp: () => ipcRenderer.invoke('quit-app'),
  minimizeDashboard: () => ipcRenderer.invoke('dashboard-minimize'),
  closeDashboard: () => ipcRenderer.invoke('dashboard-close'),
  showSessionContextMenu: (sessionId) => ipcRenderer.invoke('show-session-context-menu', sessionId),

  // Icon management
  loadCustomIcons: () => ipcRenderer.invoke('load-custom-icons'),
  
  // Provider registry methods
  getAllProvidersMeta: () => ipcRenderer.invoke('get-all-providers-meta'),

  // Model refresh methods
  refreshModels: (providerId) => ipcRenderer.invoke('refresh-models', providerId),
  checkModelCacheStale: (providerId) => ipcRenderer.invoke('check-model-cache-stale', providerId),

  // Session storage
  getSessionSaveGeneration: () => ipcRenderer.invoke('get-session-save-generation'),
  saveSession: (session, generation) => ipcRenderer.invoke('save-session', session, generation),
  loadSession: (id) => ipcRenderer.invoke('load-session', id),
  getAllSessions: () => ipcRenderer.invoke('get-all-sessions'),
  deleteSession: (id) => ipcRenderer.invoke('delete-session', id),
  renameSession: (id, newTitle) => ipcRenderer.invoke('rename-session', { id, newTitle }),
  toggleSessionSaved: (id) => ipcRenderer.invoke('toggle-session-saved', id),
  setSessionSaved: (id, isSaved) => ipcRenderer.invoke('set-session-saved', { id, isSaved }),
  searchSessions: (query) => ipcRenderer.invoke('search-sessions', query),
  getScreenshot: (sessionId, screenshotPath) => ipcRenderer.invoke('get-screenshot', { sessionId, screenshotPath }),

  // App metadata
  getAppVersion: () => ipcRenderer.invoke('get-app-version'),
 
  // Update checking
  checkForUpdates: () => ipcRenderer.invoke('check-for-updates'),
  downloadUpdate: () => ipcRenderer.invoke('download-update'),
  quitAndInstallUpdate: () => ipcRenderer.invoke('quit-and-install-update'),
  getUpdateStatus: () => ipcRenderer.invoke('get-update-status'),
  onUpdateStatus: (callback) => {
    ipcRenderer.on('update-status', (_event, status) => callback(status))
  },
  onModelSelectionHealed: (callback) => {
    ipcRenderer.on('model-selection-healed', (_event, payload) => callback(payload))
  },
})
