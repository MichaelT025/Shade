import { describe, expect, test, vi } from 'vitest'

vi.mock('electron', () => ({
  ipcMain: { handle: vi.fn() },
  Menu: { buildFromTemplate: vi.fn() },
  BrowserWindow: { fromWebContents: vi.fn() }
}))

const { performDeleteAllData } = await import('../ipc/session-ipc.js')

describe('delete all data', () => {
  test('removes session data and leaves settings unless asked', async () => {
    const sessionStorage = { deleteAllSessionData: vi.fn(async () => true) }
    const configService = { clearAll: vi.fn() }

    const result = await performDeleteAllData({ sessionStorage, configService, clearSettings: false })

    expect(result).toEqual({ success: true, clearedSettings: false })
    expect(sessionStorage.deleteAllSessionData).toHaveBeenCalledTimes(1)
    expect(configService.clearAll).not.toHaveBeenCalled()
  })

  test('clears settings only when the option is set', async () => {
    const sessionStorage = { deleteAllSessionData: vi.fn(async () => true) }
    const configService = { clearAll: vi.fn() }

    const result = await performDeleteAllData({ sessionStorage, configService, clearSettings: true })

    expect(result).toEqual({ success: true, clearedSettings: true })
    expect(configService.clearAll).toHaveBeenCalledTimes(1)
  })

  test('reports a missing config service after the session wipe was requested', async () => {
    const sessionStorage = { deleteAllSessionData: vi.fn(async () => true) }

    const result = await performDeleteAllData({ sessionStorage, configService: null, clearSettings: true })

    expect(result.success).toBe(false)
    expect(sessionStorage.deleteAllSessionData).toHaveBeenCalledTimes(1)
  })

  test('reports a settings write failure after deleting session data', async () => {
    const sessionStorage = { deleteAllSessionData: vi.fn(async () => true) }
    const configService = { clearAll: vi.fn(() => { throw new Error('Permission denied') }) }

    const result = await performDeleteAllData({ sessionStorage, configService, clearSettings: true })

    expect(result.success).toBe(false)
    expect(result.error).toContain('Shade could not delete API keys and settings')
    expect(sessionStorage.deleteAllSessionData).toHaveBeenCalledBefore(configService.clearAll)
  })
})
