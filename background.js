// 后台服务 - 处理AI请求

// 默认API Key（硅基流动）
const DEFAULT_API_KEY = 'sk-zxetjmuhycurblhfeowmgwtwajzpghyvxfxjntqyooglopar';
const DEFAULT_API_URL = 'https://api.siliconflow.cn/v1/chat/completions';

// 更新使用统计
async function updateStats(type) {
  const stats = await chrome.storage.local.get(['apiStats']) || {};
  const apiStats = stats.apiStats || { textCalls: 0, imageCalls: 0, totalCalls: 0, lastReset: Date.now() };
  
  if (type === 'text') apiStats.textCalls++;
  if (type === 'image') apiStats.imageCalls++;
  apiStats.totalCalls++;
  
  await chrome.storage.local.set({ apiStats });
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'askAI') {
    handleAIRequest(request.question, request.options)
      .then(answer => {
        updateStats('text');
        sendResponse({ success: true, answer });
      })
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }
  
  if (request.action === 'getStats') {
    chrome.storage.local.get(['apiStats']).then(data => {
      sendResponse({ success: true, stats: data.apiStats || { textCalls: 0, imageCalls: 0, totalCalls: 0 } });
    });
    return true;
  }
  
  if (request.action === 'getBalance') {
    getApiBalance()
      .then(balance => sendResponse({ success: true, balance }))
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }
  
  if (request.action === 'resetStats') {
    chrome.storage.local.set({ apiStats: { textCalls: 0, imageCalls: 0, totalCalls: 0, lastReset: Date.now() } })
      .then(() => sendResponse({ success: true }));
    return true;
  }
  
  if (request.action === 'captureScreen') {
    chrome.tabs.captureVisibleTab(null, { format: 'png' }, (dataUrl) => {
      if (chrome.runtime.lastError) {
        sendResponse({ success: false, error: chrome.runtime.lastError.message });
        return;
      }
      cropImage(dataUrl, request.rect)
        .then(croppedData => sendResponse({ success: true, imageData: croppedData }))
        .catch(error => sendResponse({ success: false, error: error.message }));
    });
    return true;
  }
  
  if (request.action === 'askAIWithImage') {
    handleAIWithImage(request.imageData, request.text)
      .then(answer => {
        updateStats('image');
        sendResponse({ success: true, answer });
      })
      .catch(error => sendResponse({ success: false, error: error.message }));
    return true;
  }
});

// 裁剪图片
async function cropImage(dataUrl, rect) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = new OffscreenCanvas(rect.width, rect.height);
      const ctx = canvas.getContext('2d');
      const dpr = 1;
      ctx.drawImage(img, 
        rect.x * dpr, rect.y * dpr, rect.width * dpr, rect.height * dpr,
        0, 0, rect.width, rect.height
      );
      canvas.convertToBlob({ type: 'image/png' }).then(blob => {
        const reader = new FileReader();
        reader.onloadend = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });
    };
    img.onerror = reject;
    img.src = dataUrl;
  });
}

// 使用图片调用AI（视觉模型）
async function handleAIWithImage(imageData, userText) {
  const settings = await chrome.storage.local.get(['aiProvider', 'apiKey']);
  const apiKey = settings.apiKey || DEFAULT_API_KEY;

  // 硅基流动视觉模型
  const apiUrl = 'https://api.siliconflow.cn/v1/chat/completions';
  const model = 'Qwen/Qwen2-VL-72B-Instruct';
  
  const prompt = userText || '这是一道考试题目的截图，请仔细阅读题目和选项，给出正确答案。如果是选择题，请明确指出选择哪个选项（如A、B、C、D）。如果是多选题，请列出所有正确选项。';

  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: model,
      messages: [
        {
          role: 'system',
          content: '你是一个专业的答题助手。请仔细分析图片中的题目，给出准确的答案。对于选择题，请明确指出选项字母（如A、B、C、D）。'
        },
        {
          role: 'user',
          content: [
            { type: 'image_url', image_url: { url: imageData } },
            { type: 'text', text: prompt }
          ]
        }
      ],
      max_tokens: 1000,
      temperature: 0.3
    })
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error?.message || `API请求失败: ${response.status}`);
  }

  const data = await response.json();
  return data.choices[0]?.message?.content?.trim() || '无法获取答案';
}

// 文字问答
async function handleAIRequest(question, options) {
  const settings = await chrome.storage.local.get(['aiProvider', 'apiKey', 'customApiUrl']);
  const apiKey = settings.apiKey || DEFAULT_API_KEY;
  const prompt = buildPrompt(question, options);
  
  let apiUrl, model;
  
  switch (settings.aiProvider) {
    case 'openai':
      apiUrl = 'https://api.openai.com/v1/chat/completions';
      model = 'gpt-3.5-turbo';
      break;
    case 'deepseek':
      apiUrl = 'https://api.deepseek.com/v1/chat/completions';
      model = 'deepseek-chat';
      break;
    case 'custom':
      apiUrl = settings.customApiUrl;
      model = 'gpt-3.5-turbo';
      break;
    default: // siliconflow
      apiUrl = DEFAULT_API_URL;
      model = 'Qwen/Qwen2.5-7B-Instruct';
  }

  const response = await fetch(apiUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`
    },
    body: JSON.stringify({
      model: model,
      messages: [
        { role: 'system', content: '你是一个答题助手，请根据题目和选项给出正确答案。只需要回复选项字母（如A、B、C、D）或答案内容，不需要解释。' },
        { role: 'user', content: prompt }
      ],
      temperature: 0.3
    })
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error?.message || `API请求失败: ${response.status}`);
  }

  const data = await response.json();
  return data.choices[0]?.message?.content?.trim() || '';
}

function buildPrompt(question, options) {
  let prompt = `题目：${question}\n`;
  if (options && options.length > 0) {
    prompt += '选项：\n';
    options.forEach((opt, index) => {
      prompt += `${String.fromCharCode(65 + index)}. ${opt}\n`;
    });
  }
  prompt += '\n请给出正确答案。';
  return prompt;
}

// 查询硅基流动API余额
async function getApiBalance() {
  const settings = await chrome.storage.local.get(['apiKey']);
  const apiKey = settings.apiKey || DEFAULT_API_KEY;
  
  const response = await fetch('https://api.siliconflow.cn/v1/user/info', {
    method: 'GET',
    headers: {
      'Authorization': `Bearer ${apiKey}`
    }
  });
  
  if (!response.ok) {
    throw new Error(`查询失败: ${response.status}`);
  }
  
  const data = await response.json();
  // 返回余额信息
  return {
    balance: data.data?.balance || 0,
    totalBalance: data.data?.totalBalance || 0,
    chargedBalance: data.data?.chargedBalance || 0
  };
}
