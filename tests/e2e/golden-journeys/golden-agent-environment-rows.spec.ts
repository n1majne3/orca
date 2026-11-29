import { expect, type Page } from '@stablyai/playwright-test'
import { test } from '../desktop/electron-fixtures/orca-app'
import {
  attachRepoAndOpenTerminal,
  createRestartSession
} from '../desktop/electron-fixtures/orca-restart'
import { waitForTerminalOutput } from '../terminal/layout/terminal-pane-operations'
import {
  configureGoldenStubAgent,
  getGoldenStubAgentLaunchEnv,
  launchGoldenStubAgentFromNewTab
} from './golden-stub-agent'

async function openEnvironment(page: Page) {
  await page.evaluate(() => {
    const state = window.__store!.getState()
    state.openSettingsTarget({ pane: 'agents', repoId: null })
    state.openSettingsPage()
  })
  const show = page.getByRole('button', { name: 'Show Codex details', exact: true })
  const hide = page.getByRole('button', { name: 'Hide Codex details', exact: true })
  await expect(show.or(hide)).toBeVisible()
  if (await show.isVisible()) {
    await show.click()
  }
  return page
    .getByRole('button', { name: 'Add variable', exact: true })
    .locator('../..')
    .filter({ visible: true })
}

test('persists literal agent variables and removes them from subsequent launches', async ({
  testRepoPath
}, testInfo) => {
  const env = Object.fromEntries(
    Object.entries(getGoldenStubAgentLaunchEnv()).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string'
    )
  )
  const session = createRestartSession(testInfo, { ...env, ORCA_E2E_ENV_PROBE: '1' })
  let instance = await session.launch()
  try {
    await attachRepoAndOpenTerminal(instance.page, testRepoPath)
    await configureGoldenStubAgent(instance.page)
    let editor = await openEnvironment(instance.page)
    await editor.getByRole('button', { name: 'Add variable' }).click()
    await editor.getByLabel('Environment variable name', { exact: true }).fill('ORCA_E2E_ROW_VALUE')
    await editor.locator('input[type=password]').fill('fixture = value')
    await editor.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(editor.getByRole('button', { name: 'Remove' })).toBeVisible()
    await testInfo.attach('agent-environment-settings', {
      body: await editor.screenshot(),
      contentType: 'image/png'
    })
    await session.close(instance.app)
    instance = await session.launch()
    editor = await openEnvironment(instance.page)
    await expect(editor.getByLabel('Environment variable name', { exact: true })).toHaveValue(
      'ORCA_E2E_ROW_VALUE'
    )
    await expect(editor.locator('input[type=password]')).toHaveValue('fixture = value')
    await instance.page.evaluate(() => window.__store!.getState().closeSettingsPage())
    await launchGoldenStubAgentFromNewTab(instance.page)
    await waitForTerminalOutput(instance.page, 'ENV_FIXTURE_MATCH', 20000)
    editor = await openEnvironment(instance.page)
    await editor.getByRole('button', { name: 'Remove' }).click()
    await expect(editor.getByLabel('Environment variable name', { exact: true })).toHaveCount(0)
    await instance.page.evaluate(() => window.__store!.getState().closeSettingsPage())
    await launchGoldenStubAgentFromNewTab(instance.page)
    await waitForTerminalOutput(instance.page, 'ENV_FIXTURE_ABSENT', 20000)
  } finally {
    await session.dispose(instance.app)
  }
})
