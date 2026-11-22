function matchFocusedShadeShortcut(input, platform = process.platform) {
  if (!input || input.type !== 'keyDown' || input.isAutoRepeat) return null
  if (!(input.control || input.meta) || input.alt) return null

  const key = String(input.key || '').toLowerCase()
  if (key === 'r' && !input.shift) return 'new-chat'
  if ((key === "'" || key === 'quote') && !input.shift) return 'toggle-collapse'
  if (key === 's' && input.shift) return 'capture-screenshot'
  if (key === 'm' && (platform === 'darwin' ? !!input.shift : !input.shift)) return 'toggle-model-switcher'
  return null
}

module.exports = { matchFocusedShadeShortcut }
