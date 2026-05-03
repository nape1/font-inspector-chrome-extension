const btn   = document.getElementById('toggleBtn');
const label = document.getElementById('btnLabel');

function updateUI(isActive) {
  if (isActive) {
    btn.classList.add('active');
    label.textContent = 'Inspector Active';
  } else {
    btn.classList.remove('active');
    label.textContent = 'Activate Inspector';
  }
}

async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

// Inject content script if needed, then send a message, returns response or null
async function sendToTab(tabId, msg) {
  // Ensure content script is loaded first
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ['content.js'] });
  } catch (_) {
    // Already injected — fine to ignore
  }
  return new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, msg, (resp) => {
      if (chrome.runtime.lastError) { resolve(null); return; }
      resolve(resp);
    });
  });
}

// Query current state on open
(async () => {
  try {
    const tab  = await getActiveTab();
    const resp = await sendToTab(tab.id, { action: 'status' });
    updateUI(resp?.active || false);
  } catch {
    updateUI(false);
  }
})();

btn.addEventListener('click', async () => {
  try {
    const tab  = await getActiveTab();
    const resp = await sendToTab(tab.id, { action: 'toggle' });
    updateUI(resp?.active || false);
  } catch (e) {
    console.error('FontSpy popup error:', e);
  }
});
