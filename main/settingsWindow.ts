import { app, BrowserWindow, nativeTheme } from 'electron';
import getSettings, { AppSettings } from '../src/shared/settings';

let settingsWindow: BrowserWindow | null = null;

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function openSettingsWindow(): void {
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    return;
  }

  const current: AppSettings = getSettings().getAppSettings();
  const isDark = nativeTheme.shouldUseDarkColors;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(app.name)} Settings</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #242424;
      --fg: #f0f0f0;
      --muted: #9e9e9e;
      --border: #3a3a3a;
      --control-bg: #323232;
      --control-border: #4a4a4a;
      --accent: #0a84ff;
      --danger: #ff453a;
    }
    @media (prefers-color-scheme: light) {
      :root {
        --bg: #f6f6f6;
        --fg: #1d1d1f;
        --muted: #6e6e73;
        --border: #dcdce0;
        --control-bg: #ffffff;
        --control-border: #c7c7cc;
        --accent: #0066cc;
        --danger: #d70015;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 20px 26px;
      background-color: var(--bg);
      color: var(--fg);
      font-family: -apple-system, BlinkMacSystemFont, 'SF Pro Text', sans-serif;
      font-size: 13px;
      line-height: 1.45;
      -webkit-user-select: none;
      user-select: none;
    }
    h2 {
      margin: 0 0 10px;
      font-size: 12px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.04em;
      color: var(--muted);
    }
    .section {
      padding: 12px 0;
      border-bottom: 1px solid var(--border);
    }
    .section:first-of-type { padding-top: 0; }
    .section:last-of-type { border-bottom: none; padding-bottom: 0; }
    .row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      margin: 8px 0;
    }
    .labelGroup {
      display: flex;
      flex-direction: column;
    }
    .hint {
      font-size: 11px;
      color: var(--muted);
    }
    select, input[type="text"], input[type="number"] {
      background: var(--control-bg);
      color: var(--fg);
      border: 1px solid var(--control-border);
      border-radius: 5px;
      padding: 4px 8px;
      font-size: 12.5px;
      min-width: 150px;
    }
    input[type="number"], input[type="text"] {
      width: 90px;
      min-width: 90px;
      text-align: right;
    }
    input[type="checkbox"] {
      width: 16px;
      height: 16px;
      accent-color: var(--accent);
    }
    button {
      background: var(--control-bg);
      color: var(--fg);
      border: 1px solid var(--control-border);
      border-radius: 5px;
      padding: 5px 12px;
      font-size: 12.5px;
      cursor: pointer;
    }
    button:hover { filter: brightness(1.08); }
    button.danger {
      color: var(--danger);
      border-color: var(--danger);
    }
    .status {
      font-size: 11.5px;
      color: var(--accent);
      margin-left: 8px;
    }
  </style>
</head>
<body>
  <div class="section">
    <h2>Appearance &amp; Startup</h2>
    <div class="row">
      <div class="labelGroup">
        <span>Theme</span>
        <span class="hint">Override macOS appearance</span>
      </div>
      <select id="theme">
        <option value="system" ${current.theme === 'system' ? 'selected' : ''}>System Default</option>
        <option value="light" ${current.theme === 'light' ? 'selected' : ''}>Light</option>
        <option value="dark" ${current.theme === 'dark' ? 'selected' : ''}>Dark</option>
      </select>
    </div>
    <div class="row">
      <div class="labelGroup">
        <span>Month Columns</span>
        <span class="hint">Visible months side-by-side</span>
      </div>
      <select id="monthColumns">
        <option value="auto" ${current.monthColumns === 'auto' ? 'selected' : ''}>Automatic (Window Width)</option>
        <option value="2" ${current.monthColumns === '2' ? 'selected' : ''}>2 Months</option>
        <option value="3" ${current.monthColumns === '3' ? 'selected' : ''}>3 Months</option>
      </select>
    </div>
    <div class="row">
      <div class="labelGroup">
        <span>Reopen last budgets on launch</span>
        <span class="hint">Otherwise show Welcome window</span>
      </div>
      <input type="checkbox" id="reopenLastBudgets" ${current.reopenLastBudgets ? 'checked' : ''} />
    </div>
  </div>

  <div class="section">
    <h2>Defaults for New Budgets</h2>
    <div class="row">
      <div class="labelGroup">
        <span>Default Currency</span>
        <span class="hint">ISO 4217 code (e.g. EUR, USD)</span>
      </div>
      <input type="text" id="defaultCurrency" maxlength="3" value="${escapeHtml(current.defaultCurrency)}" />
    </div>
    <div class="row">
      <div class="labelGroup">
        <span>Default Fraction Digits</span>
      </div>
      <input type="number" id="defaultFractionDigits" min="0" max="4" value="${current.defaultFractionDigits}" />
    </div>
    <div class="row">
      <div class="labelGroup">
        <span>Ignore pending transactions by default</span>
      </div>
      <input type="checkbox" id="defaultIgnorePending" ${current.defaultIgnorePending ? 'checked' : ''} />
    </div>
  </div>

  <div class="section">
    <h2>MoneyMoney &amp; Updates</h2>
    <div class="row">
      <div class="labelGroup">
        <span>Incremental Sync Window</span>
        <span class="hint">Days re-fetched on refresh</span>
      </div>
      <select id="syncDays">
        <option value="90" ${current.syncDays === 90 ? 'selected' : ''}>90 Days</option>
        <option value="180" ${current.syncDays === 180 ? 'selected' : ''}>180 Days</option>
        <option value="365" ${current.syncDays === 365 ? 'selected' : ''}>365 Days</option>
      </select>
    </div>
    <div class="row">
      <div class="labelGroup">
        <span>Transaction Cache</span>
        <span class="hint">Force full re-import from MoneyMoney</span>
      </div>
      <div>
        <button type="button" id="resetCache" class="danger">Clear Cache</button>
        <span id="cacheStatus" class="status"></span>
      </div>
    </div>
    <div class="row">
      <div class="labelGroup">
        <span>Update Channel</span>
      </div>
      <select id="updateChannel">
        <option value="latest" ${current.updateChannel === 'latest' ? 'selected' : ''}>Stable</option>
        <option value="beta" ${current.updateChannel === 'beta' ? 'selected' : ''}>Beta</option>
        <option value="alpha" ${current.updateChannel === 'alpha' ? 'selected' : ''}>Alpha</option>
      </select>
    </div>
    <div class="row">
      <div class="labelGroup">
        <span>Automatically check for updates</span>
      </div>
      <input type="checkbox" id="autoCheckUpdates" ${current.autoCheckUpdates ? 'checked' : ''} />
    </div>
  </div>

  <script>
    const { ipcRenderer } = require('electron');
    const save = (patch) => ipcRenderer.invoke('UPDATE_APP_SETTINGS', patch);

    document.getElementById('theme').addEventListener('change', (e) => save({ theme: e.target.value }));
    document.getElementById('monthColumns').addEventListener('change', (e) => save({ monthColumns: e.target.value }));
    document.getElementById('reopenLastBudgets').addEventListener('change', (e) => save({ reopenLastBudgets: e.target.checked }));
    document.getElementById('defaultCurrency').addEventListener('change', (e) => {
      const val = e.target.value.trim().toUpperCase();
      if (val.length === 3) save({ defaultCurrency: val });
    });
    document.getElementById('defaultFractionDigits').addEventListener('change', (e) => {
      const val = Math.max(0, Math.min(4, parseInt(e.target.value, 10) || 0));
      save({ defaultFractionDigits: val });
    });
    document.getElementById('defaultIgnorePending').addEventListener('change', (e) => save({ defaultIgnorePending: e.target.checked }));
    document.getElementById('syncDays').addEventListener('change', (e) => save({ syncDays: Number(e.target.value) }));
    document.getElementById('updateChannel').addEventListener('change', (e) => save({ updateChannel: e.target.value }));
    document.getElementById('autoCheckUpdates').addEventListener('change', (e) => save({ autoCheckUpdates: e.target.checked }));

    document.getElementById('resetCache').addEventListener('click', async () => {
      await ipcRenderer.invoke('MM_RESET_FULL_CACHE');
      const status = document.getElementById('cacheStatus');
      status.textContent = 'Cleared!';
      setTimeout(() => { status.textContent = ''; }, 2500);
    });

    window.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') window.close();
    });
  </script>
</body>
</html>`;

  const parent = BrowserWindow.getFocusedWindow() || undefined;

  settingsWindow = new BrowserWindow({
    width: 520,
    height: 560,
    parent,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    title: `${app.name} Settings`,
    backgroundColor: isDark ? '#242424' : '#f6f6f6',
    webPreferences: {
      contextIsolation: false,
      nodeIntegration: true,
    },
  });

  settingsWindow.setMenuBarVisibility(false);
  settingsWindow.on('closed', () => {
    settingsWindow = null;
  });

  settingsWindow.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
}
