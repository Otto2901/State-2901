// Real browser back: chrome.tabs.goBack runs NavigationController::GoBack, which
// skips entries marked by Chrome's history-manipulation intervention (like the
// Android back button), unlike CDP history navigation used by Playwright.
self.uiBack = async function(){
  const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  const tabs = tab ? [tab] : await chrome.tabs.query({});
  const t = tabs[tabs.length - 1];
  try { await chrome.tabs.goBack(t.id); return 'ok'; } catch(e){ return 'err ' + e.message; }
};
