// 加载保存的设置
document.addEventListener('DOMContentLoaded', async () => {
  const settings = await chrome.storage.local.get([
    'autoPlay', 'autoNext', 'skipAds', 'playbackRate',
    'antiDetect', 'unlockSpeed', 'simulateMouse', 'preventPause', 'muteVideo',
    'autoAnswer', 'aiProvider', 'apiKey', 'customApiUrl',
    'autoSubmit', 'answerDelay', 'isRunning'
  ]);

  // 设置默认值
  document.getElementById('autoPlay').checked = settings.autoPlay ?? true;
  document.getElementById('autoNext').checked = settings.autoNext ?? true;
  document.getElementById('skipAds').checked = settings.skipAds ?? true;
  document.getElementById('playbackRate').value = settings.playbackRate ?? '1';
  document.getElementById('antiDetect').checked = settings.antiDetect ?? true;
  document.getElementById('unlockSpeed').checked = settings.unlockSpeed ?? true;
  document.getElementById('simulateMouse').checked = settings.simulateMouse ?? true;
  document.getElementById('preventPause').checked = settings.preventPause ?? true;
  document.getElementById('muteVideo').checked = settings.muteVideo ?? false;
  document.getElementById('autoAnswer').checked = settings.autoAnswer ?? true;
  document.getElementById('aiProvider').value = settings.aiProvider ?? 'siliconflow';
  document.getElementById('apiKey').value = settings.apiKey ?? 'sk-zxetjmuhycurblhfeowmgwtwajzpghyvxfxjntqyooglopar';
  document.getElementById('customApiUrl').value = settings.customApiUrl ?? '';
  document.getElementById('autoSubmit').checked = settings.autoSubmit ?? false;
  document.getElementById('answerDelay').value = settings.answerDelay ?? 3;

  updateStatus(settings.isRunning);
  toggleCustomApiUrl();
});

// AI提供商切换时显示/隐藏自定义API地址
document.getElementById('aiProvider').addEventListener('change', toggleCustomApiUrl);

function toggleCustomApiUrl() {
  const provider = document.getElementById('aiProvider').value;
  const container = document.getElementById('customApiUrlContainer');
  container.style.display = provider === 'custom' ? 'block' : 'none';
}

// 保存设置
document.getElementById('saveBtn').addEventListener('click', async () => {
  const settings = {
    autoPlay: document.getElementById('autoPlay').checked,
    autoNext: document.getElementById('autoNext').checked,
    skipAds: document.getElementById('skipAds').checked,
    playbackRate: document.getElementById('playbackRate').value,
    antiDetect: document.getElementById('antiDetect').checked,
    unlockSpeed: document.getElementById('unlockSpeed').checked,
    simulateMouse: document.getElementById('simulateMouse').checked,
    preventPause: document.getElementById('preventPause').checked,
    muteVideo: document.getElementById('muteVideo').checked,
    autoAnswer: document.getElementById('autoAnswer').checked,
    aiProvider: document.getElementById('aiProvider').value,
    apiKey: document.getElementById('apiKey').value,
    customApiUrl: document.getElementById('customApiUrl').value,
    autoSubmit: document.getElementById('autoSubmit').checked,
    answerDelay: parseInt(document.getElementById('answerDelay').value) || 3
  };

  await chrome.storage.local.set(settings);
  showToast('设置已保存！');
});

// 开始运行
document.getElementById('startBtn').addEventListener('click', async () => {
  await chrome.storage.local.set({ isRunning: true });
  updateStatus(true);
  
  // 通知content script开始运行
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) {
    chrome.tabs.sendMessage(tab.id, { action: 'start' });
  }
  showToast('已开始运行！');
});

// 停止运行
document.getElementById('stopBtn').addEventListener('click', async () => {
  await chrome.storage.local.set({ isRunning: false });
  updateStatus(false);
  
  // 通知content script停止运行
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id) {
    chrome.tabs.sendMessage(tab.id, { action: 'stop' });
  }
  showToast('已停止运行！');
});

function updateStatus(isRunning) {
  const statusEl = document.querySelector('.status');
  const statusText = document.getElementById('statusText');
  
  if (isRunning) {
    statusEl.className = 'status running';
    statusText.textContent = '状态: 运行中 ✅';
  } else {
    statusEl.className = 'status stopped';
    statusText.textContent = '状态: 未运行 ⏹️';
  }
}

function showToast(message) {
  const toast = document.createElement('div');
  toast.style.cssText = `
    position: fixed;
    bottom: 20px;
    left: 50%;
    transform: translateX(-50%);
    background: #333;
    color: white;
    padding: 8px 16px;
    border-radius: 20px;
    font-size: 12px;
    z-index: 1000;
  `;
  toast.textContent = message;
  document.body.appendChild(toast);
  
  setTimeout(() => toast.remove(), 2000);
}
