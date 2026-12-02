/*
 * Odido ITSM Toolkit — Edge extension (Manifest V3).
 *
 * Clicking the toolbar button (or Alt+Shift+T) opens the toolkit on the ServiceNow page you have open.
 * - Permissions: only "activeTab" + "scripting" (+ "contextMenus" for the right-click menu).
 *   No host permissions: the extension can only touch the tab you clicked it on, at the moment you click.
 * - Only runs on the ServiceNow addresses below; on any other site it does nothing.
 * - The whole toolkit (toolkit.js) ships inside the extension; nothing is downloaded at runtime.
 */

// ServiceNow addresses the toolkit may run on. "*." = any subdomain.
const DOMAINS = ['servicenow.odido.nl', '*.service-now.com', '*.servicenowservices.com'];
const VERSION = chrome.runtime.getManifest().version;

function allowedUrl(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    return DOMAINS.some((d) => (d.startsWith('*.') ? h.endsWith(d.slice(1)) : h === d));
  } catch {
    return false;
  }
}

async function notOnServiceNow(tabId) {
  // Short visual hint on the button instead of a pop-up.
  await chrome.action.setBadgeBackgroundColor({ tabId, color: '#B3332B' });
  await chrome.action.setBadgeText({ tabId, text: '!' });
  await chrome.action.setTitle({ tabId, title: 'ITSM Toolkit — open a ServiceNow page first' });
  setTimeout(() => {
    chrome.action.setBadgeText({ tabId, text: '' });
    chrome.action.setTitle({ tabId, title: 'ITSM Toolkit' });
  }, 4000);
}

/** Opens (or toggles) the toolkit in the tab. `open` picks a section, e.g. "hardware". */
async function launch(tab, open) {
  if (!tab || tab.id === undefined) return 'no-tab';
  if (!allowedUrl(tab.url || '')) {
    await notOnServiceNow(tab.id);
    return 'not-servicenow';
  }
  const target = { tabId: tab.id }; // top frame only
  // 1) Already running with this version? Then just show/toggle it.
  const [{ result: state } = {}] = await chrome.scripting.executeScript({
    target,
    world: 'MAIN',
    args: [{ base: '', bv: 99, domains: DOMAINS, open, extension: VERSION }, VERSION],
    func: (boot, version) => {
      const w = window;
      if (w.__SNTK && w.__SNTK.version === version) {
        if (boot.open) w.__SNTK.open(boot.open);
        else w.__SNTK.toggle();
        return 'toggled';
      }
      if (w.__SNTK) w.__SNTK.destroy(); // an older copy (e.g. from before an update)
      w.__SNTK_BOOT = boot;
      return 'inject';
    },
  });
  if (state !== 'inject') return state || 'toggled';
  // 2) Inject the bundled toolkit into the page (same world as ServiceNow's own scripts, so it can read the form).
  await chrome.scripting.executeScript({ target, world: 'MAIN', files: ['toolkit.js'] });
  return 'opened';
}
self.launch = launch; // used by the automated tests

chrome.action.onClicked.addListener((tab) => {
  launch(tab).catch((e) => console.warn('[ITSM Toolkit]', e));
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'open-toolkit', title: 'Open ITSM Toolkit', contexts: ['action'] });
    chrome.contextMenus.create({ id: 'open-hardware', title: 'Open Hardware Forms', contexts: ['action'] });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  const open = info.menuItemId === 'open-hardware' ? 'hardware' : undefined;
  launch(tab, open).catch((e) => console.warn('[ITSM Toolkit]', e));
});
