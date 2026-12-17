import { describe, expect, test } from 'vitest'

const { matchFocusedShadeShortcut } = await import('../focused-shortcuts.js')

describe('focused Shade shortcuts', () => {
  test('matches new chat, collapse, capture, and the model switcher on Windows', () => {
    expect(matchFocusedShadeShortcut({ type: 'keyDown', key: 'r', control: true }, 'win32')).toBe('new-chat')
    expect(matchFocusedShadeShortcut({ type: 'keyDown', key: "'", control: true }, 'win32')).toBe('toggle-collapse')
    expect(matchFocusedShadeShortcut({ type: 'keyDown', key: 's', control: true, shift: true }, 'win32')).toBe('capture-screenshot')
    expect(matchFocusedShadeShortcut({ type: 'keyDown', key: 'm', control: true }, 'win32')).toBe('toggle-model-switcher')
  })

  test('uses Command+Shift+M for the model switcher on macOS', () => {
    expect(matchFocusedShadeShortcut({ type: 'keyDown', key: 'm', meta: true, shift: true }, 'darwin')).toBe('toggle-model-switcher')
    expect(matchFocusedShadeShortcut({ type: 'keyDown', key: 'm', meta: true }, 'darwin')).toBeNull()
  })

  test('leaves summon, quick send, and unmodified typing alone', () => {
    expect(matchFocusedShadeShortcut({ type: 'keyDown', key: '/', control: true }, 'win32')).toBeNull()
    expect(matchFocusedShadeShortcut({ type: 'keyDown', key: 'Enter', control: true }, 'win32')).toBeNull()
    expect(matchFocusedShadeShortcut({ type: 'keyDown', key: 'r' }, 'win32')).toBeNull()
    expect(matchFocusedShadeShortcut({ type: 'keyDown', key: 'r', control: true, alt: true }, 'win32')).toBeNull()
    expect(matchFocusedShadeShortcut({ type: 'keyDown', key: 'r', control: true, isAutoRepeat: true }, 'win32')).toBeNull()
    expect(matchFocusedShadeShortcut({ type: 'keyUp', key: 'r', control: true }, 'win32')).toBeNull()
  })
})
