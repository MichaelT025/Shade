import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { EventEmitter } from 'node:events'
import { createRequire } from 'node:module'

const nodeRequire = createRequire(import.meta.url)

function windowHarness() {
  const ipcMain = new EventEmitter()
  class FakeWindow extends EventEmitter {
    constructor(options) {
      super()
      this.bounds = options
      this.visible = false
      this.webContents = Object.assign(new EventEmitter(), {
        setWindowOpenHandler: vi.fn(), send: vi.fn()
      })
    }
    isDestroyed() { return false }
    isVisible() { return this.visible }
    isMinimized() { return false }
    getBounds() { return this.bounds }
    setBounds(bounds) { this.bounds = bounds }
    setMinimumSize() {}
    setContentProtection() {}
    setOpacity() {}
    loadFile() {}
    focus = vi.fn()
    showInactive() {
      if (this.visible) return
      this.visible = true
      this.emit('show')
    }
    hide() {
      if (!this.visible) return
      this.visible = false
      this.emit('hide')
    }
  }
  const file = path.join(import.meta.dirname, '../windows/window-manager.js')
  const context = {
    module: { exports: {} }, __dirname: path.dirname(file),
    console: { log: vi.fn() }, setTimeout, clearTimeout,
    require: (id) => {
      if (id === 'path') return path
      if (id === '../focused-shortcuts') return nodeRequire(path.join(import.meta.dirname, '../focused-shortcuts.js'))
      if (id === 'electron') return {
        BrowserWindow: FakeWindow, ipcMain,
        screen: { getPrimaryDisplay: () => ({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } }) }
      }
      throw new Error(`Unexpected dependency: ${id}`)
    }
  }
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), context, { filename: file })
  const onOverlayShow = vi.fn()
  const onOverlayHide = vi.fn()
  const manager = context.module.exports.createWindowManager({
    rendererPath: '/renderer', getIconPath: () => '', onOverlayShow, onOverlayHide
  })
  manager.createMainWindow()
  return { manager, ipcMain, onOverlayShow, onOverlayHide }
}

describe('overlay shortcut visibility lifecycle', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  test('focuses the visible composer without showing or changing overlay bounds', () => {
    const { manager, ipcMain, onOverlayShow } = windowHarness()
    ipcMain.emit('renderer-ready', {}, {})
    const win = manager.getMainWindow()
    const bounds = win.getBounds()
    win.focus.mockClear()
    win.webContents.send.mockClear()

    expect(manager.focusComposer()).toBe(true)

    expect(win.focus).toHaveBeenCalledTimes(1)
    expect(win.webContents.send).toHaveBeenCalledWith('focus-composer')
    expect(win.getBounds()).toBe(bounds)
    expect(onOverlayShow).toHaveBeenCalledTimes(1)
  })

  test('focus composer never reveals a hidden overlay', () => {
    const { manager } = windowHarness()
    const win = manager.getMainWindow()

    expect(manager.focusComposer()).toBe(false)
    expect(win.focus).not.toHaveBeenCalled()
    expect(win.webContents.send).not.toHaveBeenCalledWith('focus-composer')
    expect(win.isVisible()).toBe(false)
  })

  test('registers shortcuts on first renderer-ready show and after hide/unhide', () => {
    const { manager, ipcMain, onOverlayShow, onOverlayHide } = windowHarness()
    expect(onOverlayShow).not.toHaveBeenCalled()
    ipcMain.emit('renderer-ready', {}, {})
    expect(onOverlayShow).toHaveBeenCalledTimes(1)
    manager.hideMainWindow('test')
    expect(onOverlayHide).toHaveBeenCalledTimes(1)
    manager.showMainWindow('test')
    expect(onOverlayShow).toHaveBeenCalledTimes(2)
  })

  test('registers shortcuts when the startup safety timeout shows the overlay', () => {
    const { onOverlayShow } = windowHarness()
    vi.advanceTimersByTime(4000)
    expect(onOverlayShow).toHaveBeenCalledTimes(1)
  })

  test.each(['resumeSessionInOverlay', 'startNewChatInOverlay'])('%s registers shortcuts when revealing a hidden overlay', (method) => {
    const { manager, onOverlayShow } = windowHarness()
    manager[method]('session-id')
    expect(onOverlayShow).toHaveBeenCalledTimes(1)
  })

  test('minimize-to-hide and closing release overlay shortcuts', () => {
    const { manager, ipcMain, onOverlayHide } = windowHarness()
    ipcMain.emit('renderer-ready', {}, {})
    const win = manager.getMainWindow()
    const event = { preventDefault: vi.fn() }
    win.emit('minimize', event)
    expect(event.preventDefault).toHaveBeenCalled()
    expect(onOverlayHide).toHaveBeenCalledTimes(1)
    manager.showMainWindow('test')
    win.emit('closed')
    expect(onOverlayHide).toHaveBeenCalledTimes(2)
  })
})

describe('focused Shade window shortcuts', () => {
  test('Ctrl+R in the overlay starts a new chat and does not fall through', () => {
    const { manager } = windowHarness()
    const win = manager.getMainWindow()
    const event = { preventDefault: vi.fn() }

    win.webContents.emit('before-input-event', event, { type: 'keyDown', key: 'r', control: true })

    expect(event.preventDefault).toHaveBeenCalledTimes(1)
    expect(win.webContents.send).toHaveBeenCalledWith('new-chat')
  })

  test('Ctrl+Enter is left to the global quick-send shortcut', () => {
    const { manager } = windowHarness()
    const win = manager.getMainWindow()
    const event = { preventDefault: vi.fn() }

    win.webContents.emit('before-input-event', event, { type: 'keyDown', key: 'Enter', control: true })

    expect(event.preventDefault).not.toHaveBeenCalled()
    expect(win.webContents.send).not.toHaveBeenCalled()
  })
})
