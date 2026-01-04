// 学习通助手 - 内容脚本
(function() {
  'use strict';

  // 立即注入防检测脚本（在页面脚本运行之前）
  injectScript();

  let isRunning = false;
  let videoCheckInterval = null;
  let answerCheckInterval = null;
  let mouseSimulatorInterval = null;
  let antiDetectApplied = false;
  let panelUpdateInterval = null;
  let keepPlayingInterval = null;
  let antiDetectInterval = null;
  let pauseBlockInterval = null;

  // 注入脚本到页面上下文
  function injectScript() {
    try {
      // 方法1: 通过 script 标签注入
      const script = document.createElement('script');
      script.src = chrome.runtime.getURL('inject.js');
      script.onload = () => script.remove();
      (document.head || document.documentElement).appendChild(script);
    } catch (e) {
      // 方法2: 内联注入
      const script = document.createElement('script');
      script.textContent = `
        (function() {
          if (window.__xxthInjected) return;
          window.__xxthInjected = true;
          
          // 伪造 visibility
          Object.defineProperty(document, 'hidden', { get: () => false });
          Object.defineProperty(document, 'visibilityState', { get: () => 'visible' });
          document.hasFocus = () => true;
          
          // 拦截事件
          const orig = EventTarget.prototype.addEventListener;
          EventTarget.prototype.addEventListener = function(type, fn, opt) {
            if (['visibilitychange','blur','focus'].includes(type)) return;
            return orig.call(this, type, fn, opt);
          };
          
          // 防暂停
          const pause = HTMLVideoElement.prototype.pause;
          HTMLVideoElement.prototype.pause = function() {
            if (this.ended) return pause.call(this);
            return Promise.resolve();
          };
        })();
      `;
      (document.head || document.documentElement).appendChild(script);
      script.remove();
    }
  }

  // 字体解密映射表（学习通常用的加密字体）
  let fontDecryptMap = {};

  // 解析学习通的加密字体
  async function parseCxSecretFont() {
    // 查找页面中的加密字体样式
    const styleSheets = document.styleSheets;
    let fontUrl = '';
    
    for (const sheet of styleSheets) {
      try {
        const rules = sheet.cssRules || sheet.rules;
        for (const rule of rules) {
          if (rule.cssText && rule.cssText.includes('font-cxsecret')) {
            const match = rule.cssText.match(/url\(['"]?([^'"]+\.woff2?)['"]?\)/);
            if (match) {
              fontUrl = match[1];
              break;
            }
          }
        }
      } catch (e) {}
    }

    if (!fontUrl) {
      // 尝试从 style 标签中查找
      const styles = document.querySelectorAll('style');
      for (const style of styles) {
        const match = style.textContent.match(/font-cxsecret[^}]*url\(['"]?([^'"]+\.woff2?)['"]?\)/);
        if (match) {
          fontUrl = match[1];
          break;
        }
      }
    }

    if (!fontUrl) {
      console.log('[学习通助手] 未找到加密字体');
      return;
    }

    console.log('[学习通助手] 找到加密字体:', fontUrl);

    try {
      // 下载字体文件
      const response = await fetch(fontUrl);
      const arrayBuffer = await response.arrayBuffer();
      
      // 解析字体（简化版，基于常见的映射规则）
      // 学习通的字体加密通常是固定的字符映射
      await buildFontMap(arrayBuffer);
      
    } catch (e) {
      console.log('[学习通助手] 字体解析失败:', e);
    }
  }

  // 构建字体映射表
  async function buildFontMap(fontData) {
    // 学习通常用的加密映射（这是一个基础映射，可能需要根据实际字体调整）
    // 通过分析字体的 cmap 表来获取真实映射
    
    // 常见的学习通字体加密映射
    const commonMappings = {
      '招': '微', '揽': '信', '损': '广', '撰': '告', '扳': '信', '搽': '息',
      '换': '流', '式': '形', '包': '式', '括': '包', '流': '流', '盈': '盈',
      '交': '交', '口': '口', '相': '相', '传': '传', '点': '点', '击': '击',
      '量': '量', '推': '推', '广': '广', '标': '标', '签': '签', '详': '详',
      '情': '情', '外': '外', '链': '链', '图': '图', '片': '片', '社': '社',
      '互': '互', '动': '动'
    };

    // 尝试从页面中学习映射关系
    // 通过对比 aria-label 和显示文本来推断
    const elements = document.querySelectorAll('[aria-label]');
    elements.forEach(el => {
      const label = el.getAttribute('aria-label') || '';
      const text = el.innerText || '';
      
      if (label && text && label.length === text.length) {
        for (let i = 0; i < label.length; i++) {
          if (label[i] !== text[i]) {
            fontDecryptMap[text[i]] = label[i];
          }
        }
      }
    });

    // 合并常见映射
    fontDecryptMap = { ...commonMappings, ...fontDecryptMap };
    
    console.log('[学习通助手] 字体映射表:', Object.keys(fontDecryptMap).length, '个字符');
  }

  // 解密文本 - 通过对比渲染结果
  function decryptText(encryptedText) {
    if (!encryptedText) return encryptedText;
    
    // 如果映射表有内容，使用映射表解密
    if (Object.keys(fontDecryptMap).length > 0) {
      let decrypted = '';
      for (const char of encryptedText) {
        decrypted += fontDecryptMap[char] || char;
      }
      return decrypted;
    }
    
    return encryptedText;
  }

  // 通过创建隐藏元素获取真实渲染文本
  function getRealText(element) {
    if (!element) return '';
    
    // 方法1: 尝试从 aria-label 获取
    const ariaLabel = element.getAttribute('aria-label');
    if (ariaLabel) return ariaLabel;
    
    // 方法2: 尝试从 title 属性获取
    const title = element.getAttribute('title');
    if (title) return title;
    
    // 方法3: 尝试从 data 属性获取
    const dataText = element.dataset.text || element.dataset.content || element.dataset.value;
    if (dataText) return dataText;
    
    // 方法4: 使用 Selection API 获取渲染后的文本
    try {
      const range = document.createRange();
      range.selectNodeContents(element);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      const selectedText = selection.toString();
      selection.removeAllRanges();
      if (selectedText && selectedText.length > 0) {
        return selectedText;
      }
    } catch (e) {}
    
    // 方法5: 返回 innerText（可能是加密的）
    return element.innerText || element.textContent || '';
  }

  // 从页面标题推断题目内容
  function inferQuestionFromContext() {
    // 获取章节标题
    const chapterTitle = document.querySelector('.chapter_title, .zj_title, h1')?.textContent?.trim() || '';
    // 获取页面标题
    const pageTitle = document.title || '';
    
    return `${chapterTitle} ${pageTitle}`.trim();
  }

  // 初始化
  async function init() {
    const settings = await chrome.storage.local.get(['isRunning']);
    if (settings.isRunning) {
      start();
    }
    
    // 监听来自popup的消息
    chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
      if (request.action === 'start') {
        start();
      } else if (request.action === 'stop') {
        stop();
      }
    });

    // 只在顶层页面创建悬浮控制面板
    if (window === window.top) {
      // 等待 DOM 加载完成
      if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', createFloatingPanel);
      } else {
        createFloatingPanel();
      }
      
      // 解析加密字体
      setTimeout(parseCxSecretFont, 1000);
    }

    // 持续监测视频状态，确保不被暂停
    if (keepPlayingInterval) clearInterval(keepPlayingInterval);
    keepPlayingInterval = setInterval(keepVideoPlaying, 1000);
  }

  // 保持视频播放
  async function keepVideoPlaying() {
    if (!isRunning) return;
    
    const video = document.querySelector('video');
    if (video && video.paused && !video.ended) {
      try {
        await video.play();
        console.log('[学习通助手] 恢复视频播放');
      } catch (e) {}
    }

    // 检测任务点是否完成，自动切换下一个
    checkTaskCompleteAndNext();

    // 检测并处理视频弹题
    try {
      await handleVideoQuizIfExists();
    } catch (e) {}

    // 扫描页面答题（章节测验）
    try {
      await scanAndAnswerQuestions();
    } catch (e) {}
  }

  // 扫描页面上的所有题目并回答
  async function scanAndAnswerQuestions() {
    // 只在顶层页面执行
    if (window !== window.top) return;

    // 查找所有题目容器 - 学习通的题目结构
    const questions = document.querySelectorAll('.singleQuesId, .Zy_TItle, .questionLi, .TiMu, .timu-item');
    
    if (questions.length === 0) return;

    console.log('[学习通助手] 发现', questions.length, '道题目');

    for (const questionEl of questions) {
      // 获取题目的父容器（整个题目区域）
      let container = questionEl.closest('.singleQuesId') || 
                      questionEl.closest('.questionLi') || 
                      questionEl.closest('.TiMu') ||
                      questionEl.parentElement;
      
      if (!container) container = questionEl;
      
      // 跳过已回答的题目
      if (container.dataset.xxthAnswered === 'true') continue;
      
      // 检查是否已经选择了答案
      const selectedInput = container.querySelector('input:checked, .check_answer, .selected');
      if (selectedInput) {
        container.dataset.xxthAnswered = 'true';
        continue;
      }

      await answerSingleQuestion(container);
      
      // 每题之间延迟一下
      await new Promise(r => setTimeout(r, 2000));
    }
  }

  // 回答单个题目
  async function answerSingleQuestion(questionEl) {
    // 获取题目文本
    let questionText = '';
    
    // 从 fontLabel 获取题目文本
    const fontLabel = questionEl.querySelector('.fontLabel');
    if (fontLabel) {
      questionText = getRealText(fontLabel);
      questionText = questionText.replace(/【[^】]+】/g, '').trim();
    }
    
    // 如果还是太短，尝试获取整个题目区域的文本
    if (!questionText || questionText.length < 5) {
      const titleArea = questionEl.querySelector('.Zy_TItle, .clearfix');
      if (titleArea) {
        questionText = getRealText(titleArea);
        questionText = questionText.replace(/【[^】]+】/g, '').replace(/^\d+[\.\、\s]+/, '').trim();
      }
    }
    
    // 如果题目文本看起来是乱码，添加上下文信息
    const context = inferQuestionFromContext();

    console.log('[学习通助手] 题目:', questionText.substring(0, 100));

    // 获取选项
    const optionEls = questionEl.querySelectorAll('.Zy_ulTop li, ul.Zy_ulTop > li');
    if (optionEls.length === 0) {
      console.log('[学习通助手] 未找到选项');
      return;
    }

    const options = [];
    optionEls.forEach((el, index) => {
      // 获取选项文本
      let text = el.getAttribute('aria-label') || '';
      if (!text) {
        text = getRealText(el);
      }
      text = text.replace(/^[A-Za-z][\.\、\:\s]*/,'').trim();
      
      const isMultiple = el.getAttribute('role') === 'checkbox';
      const isSelected = el.getAttribute('aria-checked') === 'true';
      
      if (text) {
        options.push({
          element: el,
          text: text,
          letter: String.fromCharCode(65 + index),
          isMultiple: isMultiple,
          isSelected: isSelected
        });
      }
    });

    if (options.length === 0) {
      console.log('[学习通助手] 选项为空');
      return;
    }

    // 构建完整题目（包含上下文和选项，帮助AI理解）
    const questionType = questionEl.querySelector('.newZy_TItle')?.textContent?.includes('多选') ? '【多选题】' : '【单选题】';
    const fullQuestion = `${questionType} 关于"${context}"的题目：${questionText}\n选项：${options.map(o => o.letter + '.' + o.text).join('; ')}\n请根据选项内容判断正确答案。`;
    
    console.log('[学习通助手] 完整题目:', fullQuestion.substring(0, 250));

    // 获取设置
    const settings = await chrome.storage.local.get(['autoAnswer', 'apiKey']);
    
    if (!settings.autoAnswer || !settings.apiKey) {
      console.log('[学习通助手] 未启用AI答题或未配置API Key');
      return;
    }

    // 调用AI获取答案
    try {
      const response = await chrome.runtime.sendMessage({
        action: 'askAI',
        question: questionText,
        options: options.map(o => o.text)
      });

      if (response.success && response.answer) {
        console.log('[学习通助手] AI答案:', response.answer);
        
        // 解析答案字母
        const answerLetters = response.answer.toUpperCase().match(/[A-Z]/g) || [];
        
        if (answerLetters.length > 0) {
          // 选择答案
          for (const letter of answerLetters) {
            const opt = options.find(o => o.letter === letter);
            if (opt) {
              // 点击选项
              opt.element.click();
              console.log('[学习通助手] 选择:', letter);
              await new Promise(r => setTimeout(r, 500));
            }
          }
          
          questionEl.dataset.xxthAnswered = 'true';
        }
      } else {
        console.log('[学习通助手] AI回答失败:', response.error);
      }
    } catch (e) {
      console.log('[学习通助手] 请求AI出错:', e);
    }
  }

  // 处理视频弹题
  async function handleVideoQuizIfExists() {
    const quizContainer = document.querySelector('.ans-videoquiz-wrap, .popupWrap, [class*="videoquiz"], .TiMu');
    
    if (!quizContainer || quizContainer.offsetParent === null) return;
    if (quizContainer.dataset.xxthAnswered === 'true') return;

    console.log('[学习通助手] 检测到视频弹题');

    const questionEl = quizContainer.querySelector('.ans-videoquiz-title, .Zy_TItle, h3, p');
    const questionText = questionEl?.textContent?.trim() || '';

    const optionEls = quizContainer.querySelectorAll('.ans-videoquiz-opt, .Zy_ulTop li, label, [class*="option"]');
    if (optionEls.length === 0) return;

    const options = [];
    optionEls.forEach((el, index) => {
      options.push({
        element: el,
        text: el.textContent.trim(),
        letter: String.fromCharCode(65 + index),
        input: el.querySelector('input[type="radio"], input[type="checkbox"]')
      });
    });

    console.log('[学习通助手] 题目:', questionText);

    const settings = await chrome.storage.local.get(['autoAnswer', 'apiKey']);
    let answerIndex = 0;

    if (settings.autoAnswer && settings.apiKey) {
      try {
        const response = await chrome.runtime.sendMessage({
          action: 'askAI',
          question: questionText,
          options: options.map(o => o.text)
        });
        if (response.success && response.answer) {
          const match = response.answer.toUpperCase().match(/[A-Z]/);
          if (match) answerIndex = match[0].charCodeAt(0) - 65;
        }
      } catch (e) {}
    }

    if (answerIndex >= 0 && answerIndex < options.length) {
      const opt = options[answerIndex];
      (opt.input || opt.element).click();
      console.log('[学习通助手] 选择:', opt.letter);
    }

    quizContainer.dataset.xxthAnswered = 'true';

    setTimeout(() => {
      const submitBtn = document.querySelector('.ans-videoquiz-submit, .submitBtn, button[class*="submit"]');
      if (submitBtn) submitBtn.click();
    }, 1000);
  }

  // 检测任务点完成状态并切换下一个
  function checkTaskCompleteAndNext() {
    if (window !== window.top) return;
    if (!isRunning) return;
    if (window.__xxthSwitching) return;
    if (window.__xxthJustSwitched) return;

    // 获取当前章节的任务点状态
    const taskInfo = getCurrentChapterTaskStatus();
    const isComplete = taskInfo.unfinishCount === 0 && taskInfo.found;

    // 任务点完成就切换下一个
    if (isComplete) {
      const currentChapter = getCurrentChapterName();
      
      if (window.__xxthSwitchingFrom === currentChapter) {
        return;
      }
      
      console.log('[学习通助手] 任务完成，切换下一个', { isComplete, currentChapter, taskInfo });
      
      window.__xxthSwitching = true;
      window.__xxthSwitchingFrom = currentChapter;
      
      setTimeout(() => {
        goToNextChapter();
        
        window.__xxthJustSwitched = true;
        
        setTimeout(() => { 
          window.__xxthJustSwitched = false;
          window.__xxthSwitching = false;
          window.__xxthSwitchingFrom = null;
        }, 10000);
      }, 2000);
    }
  }
  
  // 获取当前章节的任务点状态
  function getCurrentChapterTaskStatus() {
    // 方法1: 在iframe中查找任务点状态图标（绿色勾或橙色圆）
    const iframes = document.querySelectorAll('iframe');
    for (const iframe of iframes) {
      try {
        const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
        if (iframeDoc) {
          const bodyText = iframeDoc.body?.innerHTML || '';
          
          // 查找"任务点已完成"（绿色勾）
          if (bodyText.includes('任务点已完成')) {
            console.log('[学习通助手] 检测到: 任务点已完成 (iframe)');
            return { unfinishCount: 0, found: true, isComplete: true };
          }
          
          // 查找橙色任务点图标
          const jobIcon = iframeDoc.querySelector('.ans-job-icon');
          if (jobIcon && jobIcon.offsetParent !== null) {
            console.log('[学习通助手] 检测到: 任务点未完成 (iframe)');
            return { unfinishCount: 1, found: true, isComplete: false };
          }
        }
      } catch (e) {}
    }
    
    // 方法2: 在主页面查找
    const bodyText = document.body?.innerHTML || '';
    if (bodyText.includes('任务点已完成')) {
      console.log('[学习通助手] 检测到: 任务点已完成 (主页面)');
      return { unfinishCount: 0, found: true, isComplete: true };
    }
    
    // 方法3: 从目录的 orangeNew 获取
    const activeChapter = document.querySelector('.posCatalog_active');
    if (activeChapter) {
      const li = activeChapter.closest('li');
      const orangeNum = li?.querySelector('.orangeNew');
      if (orangeNum) {
        const count = parseInt(orangeNum.textContent?.trim()) || 1;
        console.log('[学习通助手] 目录显示', count, '个未完成');
        return { unfinishCount: count, found: true, isComplete: false };
      } else {
        console.log('[学习通助手] 目录无橙色数字，已完成');
        return { unfinishCount: 0, found: true, isComplete: true };
      }
    }
    
    return { unfinishCount: -1, found: false };
  }
  
  // 获取当前章节名称
  function getCurrentChapterName() {
    const activeItem = document.querySelector('.posCatalog_select.posCatalog_active');
    return activeItem?.textContent?.trim()?.substring(0, 30) || '';
  }

  // 切换到下一个章节/视频
  function goToNextChapter() {
    // 目录可能在主页面或iframe中，都要查找
    let allItems = document.querySelectorAll('.posCatalog_select');
    
    // 如果主页面没找到，尝试在父页面查找（当前可能在iframe中）
    if (allItems.length === 0 && window.parent !== window) {
      try {
        allItems = window.parent.document.querySelectorAll('.posCatalog_select');
      } catch (e) {}
    }
    
    // 还是没找到，尝试在顶层页面查找
    if (allItems.length === 0 && window.top !== window) {
      try {
        allItems = window.top.document.querySelectorAll('.posCatalog_select');
      } catch (e) {}
    }
    
    console.log('[学习通助手] 找到章节项数量:', allItems.length);
    
    if (allItems.length === 0) {
      console.log('[学习通助手] 未找到章节列表');
      return;
    }
    
    let foundCurrent = false;
    
    for (let i = 0; i < allItems.length; i++) {
      const item = allItems[i];
      
      // 检查是否是当前选中项（有 posCatalog_active 类）
      if (item.classList.contains('posCatalog_active')) {
        foundCurrent = true;
        console.log('[学习通助手] 找到当前项:', item.textContent?.trim()?.substring(0, 20));
        continue;
      }
      
      // 找到当前项后，点击下一个（跳过大章节标题 firstLayer）
      if (foundCurrent && !item.classList.contains('firstLayer')) {
        console.log('[学习通助手] 切换到:', item.textContent?.trim()?.substring(0, 20));
        
        // 尝试多种点击方式
        // 方式1: 点击内部的链接
        const link = item.querySelector('a, .posCatalog_name, .catalog_name, span');
        if (link) {
          console.log('[学习通助手] 点击链接元素');
          link.click();
        } else {
          // 方式2: 直接点击
          item.click();
        }
        
        // 方式3: 模拟鼠标事件
        setTimeout(() => {
          const clickEvent = new MouseEvent('click', {
            bubbles: true,
            cancelable: true,
            view: window
          });
          item.dispatchEvent(clickEvent);
        }, 100);
        
        return;
      }
    }

    console.log('[学习通助手] 未找到下一个章节，可能已经是最后一个');
  }

  // 检测并回答视频弹题
  async function checkAndAnswerVideoQuiz() {
    // 学习通视频弹题的各种可能选择器
    const quizContainer = document.querySelector('.ans-videoquiz-wrap, .popupWrap, [class*="videoquiz"], .TiMu');
    
    if (!quizContainer || quizContainer.offsetParent === null) return;
    if (quizContainer.dataset.xxthAnswered === 'true') return;

    console.log('[学习通助手] 检测到视频弹题');

    // 获取题目文本
    const questionEl = quizContainer.querySelector('.ans-videoquiz-title, .Zy_TItle, h3, p');
    const questionText = questionEl?.textContent?.trim() || '';

    // 获取选项
    const optionEls = quizContainer.querySelectorAll('.ans-videoquiz-opt, .Zy_ulTop li, label, [class*="option"]');
    if (optionEls.length === 0) return;

    const options = [];
    optionEls.forEach((el, index) => {
      options.push({
        element: el,
        text: el.textContent.trim(),
        letter: String.fromCharCode(65 + index),
        input: el.querySelector('input[type="radio"], input[type="checkbox"]')
      });
    });

    console.log('[学习通助手] 题目:', questionText);
    console.log('[学习通助手] 选项:', options.map(o => o.text));

    // 获取设置
    const settings = await chrome.storage.local.get(['autoAnswer', 'apiKey']);
    let answerIndex = 0;

    if (settings.autoAnswer && settings.apiKey) {
      try {
        const response = await chrome.runtime.sendMessage({
          action: 'askAI',
          question: questionText,
          options: options.map(o => o.text)
        });

        if (response.success && response.answer) {
          console.log('[学习通助手] AI答案:', response.answer);
          const match = response.answer.toUpperCase().match(/[A-Z]/);
          if (match) {
            answerIndex = match[0].charCodeAt(0) - 65;
          }
        }
      } catch (e) {
        console.log('[学习通助手] AI请求失败');
      }
    }

    // 选择答案
    if (answerIndex >= 0 && answerIndex < options.length) {
      const opt = options[answerIndex];
      if (opt.input) {
        opt.input.click();
      } else {
        opt.element.click();
      }
      console.log('[学习通助手] 选择:', opt.letter, opt.text);
    }

    quizContainer.dataset.xxthAnswered = 'true';

    // 点击提交
    setTimeout(() => {
      const submitBtn = document.querySelector('.ans-videoquiz-submit, .submitBtn, button[class*="submit"], .btn-primary');
      if (submitBtn) {
        submitBtn.click();
        console.log('[学习通助手] 点击提交');
      }
    }, 1000);
  }

  // 开始运行
  async function start() {
    isRunning = true;
    updateFloatingStatus(true);
    
    const settings = await chrome.storage.local.get([
      'autoPlay', 'autoNext', 'skipAds', 'playbackRate', 'autoAnswer',
      'antiDetect', 'unlockSpeed', 'simulateMouse', 'preventPause', 'muteVideo'
    ]);

    // 防检测功能（优先启用）
    if (settings.antiDetect) {
      applyAntiDetect();
    }

    // 阻止自动暂停
    if (settings.preventPause) {
      applyPreventPause();
    }

    // 模拟鼠标活动
    if (settings.simulateMouse) {
      startMouseSimulator();
    }

    // 视频相关功能
    if (settings.autoPlay || settings.autoNext || settings.unlockSpeed || settings.muteVideo) {
      startVideoHandler(settings);
    }

    // 答题相关功能
    if (settings.autoAnswer) {
      startAnswerHandler();
    }

    console.log('[学习通助手] 已启动');
  }

  // 停止运行
  function stop() {
    isRunning = false;
    updateFloatingStatus(false);
    
    if (videoCheckInterval) {
      clearInterval(videoCheckInterval);
      videoCheckInterval = null;
    }
    
    if (answerCheckInterval) {
      clearInterval(answerCheckInterval);
      answerCheckInterval = null;
    }

    if (mouseSimulatorInterval) {
      clearInterval(mouseSimulatorInterval);
      mouseSimulatorInterval = null;
    }
    
    if (keepPlayingInterval) {
      clearInterval(keepPlayingInterval);
      keepPlayingInterval = null;
    }
    
    if (antiDetectInterval) {
      clearInterval(antiDetectInterval);
      antiDetectInterval = null;
    }
    
    if (pauseBlockInterval) {
      clearInterval(pauseBlockInterval);
      pauseBlockInterval = null;
    }

    console.log('[学习通助手] 已停止');
  }

  // ==================== 防检测功能 ====================

  // 防切屏/失焦检测
  function applyAntiDetect() {
    if (antiDetectApplied) return;
    antiDetectApplied = true;

    // 在当前文档注入防检测代码
    injectAntiDetectScript(document);

    // 在所有iframe中也注入
    const injectToAllIframes = () => {
      document.querySelectorAll('iframe').forEach(iframe => {
        try {
          const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
          if (iframeDoc && !iframeDoc.body?.dataset.xxthAntiDetect) {
            injectAntiDetectScript(iframeDoc);
            if (iframeDoc.body) {
              iframeDoc.body.dataset.xxthAntiDetect = 'true';
            }
          }
        } catch (e) {}
      });
    };

    injectToAllIframes();
    // 持续检测新的iframe（只创建一次）
    if (antiDetectInterval) clearInterval(antiDetectInterval);
    antiDetectInterval = setInterval(injectToAllIframes, 2000);

    console.log('[学习通助手] 防切屏检测已启用');
  }

  // 注入防检测脚本到指定文档
  function injectAntiDetectScript(doc) {
    try {
      const script = doc.createElement('script');
      script.textContent = `
        (function() {
          if (window.__xxthAntiDetect) return;
          window.__xxthAntiDetect = true;

          // 需要拦截的事件
          const blockedEvents = [
            'visibilitychange', 'webkitvisibilitychange', 'mozvisibilitychange',
            'blur', 'focus', 'focusin', 'focusout',
            'pagehide', 'pageshow', 'freeze', 'resume'
          ];

          // 拦截 addEventListener
          const originalAddEventListener = EventTarget.prototype.addEventListener;
          EventTarget.prototype.addEventListener = function(type, listener, options) {
            if (blockedEvents.includes(type.toLowerCase())) {
              console.log('[学习通助手] 拦截事件:', type);
              // 返回空函数，不真正绑定
              return;
            }
            return originalAddEventListener.call(this, type, listener, options);
          };

          // 拦截 onvisibilitychange 等属性设置
          const blockProperty = (obj, prop) => {
            try {
              Object.defineProperty(obj, prop, {
                get: () => null,
                set: () => {},
                configurable: true
              });
            } catch(e) {}
          };

          blockProperty(document, 'onvisibilitychange');
          blockProperty(document, 'onwebkitvisibilitychange');
          blockProperty(window, 'onblur');
          blockProperty(window, 'onfocus');
          blockProperty(document, 'onblur');
          blockProperty(document, 'onfocus');

          // 伪造 document.hidden 和 visibilityState
          Object.defineProperty(document, 'hidden', {
            get: () => false,
            configurable: true
          });
          Object.defineProperty(document, 'visibilityState', {
            get: () => 'visible',
            configurable: true
          });
          Object.defineProperty(document, 'webkitHidden', {
            get: () => false,
            configurable: true
          });
          Object.defineProperty(document, 'webkitVisibilityState', {
            get: () => 'visible',
            configurable: true
          });

          // 伪造 hasFocus
          document.hasFocus = () => true;
          window.hasFocus = () => true;

          // 拦截 setInterval/setTimeout 中可能的检测
          const originalSetInterval = window.setInterval;
          window.setInterval = function(fn, delay, ...args) {
            const fnStr = fn.toString();
            // 如果是检测函数，增加延迟或跳过
            if (fnStr.includes('hidden') || fnStr.includes('visibilityState') || fnStr.includes('hasFocus')) {
              console.log('[学习通助手] 拦截检测定时器');
              return originalSetInterval(() => {}, delay);
            }
            return originalSetInterval.call(this, fn, delay, ...args);
          };

          console.log('[学习通助手] 防检测脚本已注入');
        })();
      `;
      (doc.head || doc.documentElement).appendChild(script);
      script.remove();
    } catch (e) {
      console.log('[学习通助手] 注入失败:', e);
    }
  }

  // 阻止视频自动暂停
  function applyPreventPause() {
    const injectPauseBlock = (doc) => {
      try {
        if (doc.body?.dataset.xxthPauseBlock) return;
        if (doc.body) doc.body.dataset.xxthPauseBlock = 'true';

        const script = doc.createElement('script');
        script.textContent = `
          (function() {
            if (window.__xxthPauseBlock) return;
            window.__xxthPauseBlock = true;

            // 保存原始方法
            const originalPause = HTMLVideoElement.prototype.pause;
            const originalPlay = HTMLVideoElement.prototype.play;
            
            let userAction = false;
            let lastUserActionTime = 0;

            // 监听用户点击
            document.addEventListener('click', (e) => {
              const target = e.target;
              if (target.closest('video, .vjs-play-control, .prism-play-btn, [class*="play"], [class*="pause"]')) {
                userAction = true;
                lastUserActionTime = Date.now();
                setTimeout(() => { userAction = false; }, 500);
              }
            }, true);

            // 拦截 pause
            HTMLVideoElement.prototype.pause = function() {
              // 如果是用户操作或视频结束，允许暂停
              if (userAction || this.ended || (Date.now() - lastUserActionTime < 500)) {
                return originalPause.call(this);
              }
              console.log('[学习通助手] 阻止自动暂停');
              // 不执行暂停，返回resolved promise
              return Promise.resolve();
            };

            // 确保视频能播放
            const videos = document.querySelectorAll('video');
            videos.forEach(video => {
              video.addEventListener('pause', function(e) {
                if (!userAction && !this.ended) {
                  setTimeout(() => {
                    if (this.paused && !this.ended) {
                      this.play().catch(() => {});
                    }
                  }, 100);
                }
              });
            });

            console.log('[学习通助手] 防暂停已启用');
          })();
        `;
        (doc.head || doc.documentElement).appendChild(script);
        script.remove();
      } catch (e) {}
    };

    injectPauseBlock(document);

    // 在iframe中也注入
    const injectToIframes = () => {
      document.querySelectorAll('iframe').forEach(iframe => {
        try {
          const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
          if (iframeDoc) {
            injectPauseBlock(iframeDoc);
          }
        } catch (e) {}
      });
    };

    injectToIframes();
    if (pauseBlockInterval) clearInterval(pauseBlockInterval);
    pauseBlockInterval = setInterval(injectToIframes, 2000);
  }

  // 模拟鼠标活动
  function startMouseSimulator() {
    const simulateActivity = () => {
      if (!isRunning) return;

      // 在主页面和所有iframe中模拟
      const docs = [document];
      document.querySelectorAll('iframe').forEach(iframe => {
        try {
          const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
          if (iframeDoc) docs.push(iframeDoc);
        } catch (e) {}
      });

      docs.forEach(doc => {
        try {
          const video = doc.querySelector('video');
          const target = video || doc.body;
          if (!target) return;

          const rect = target.getBoundingClientRect ? target.getBoundingClientRect() : { left: 100, top: 100, width: 500, height: 300 };
          const x = rect.left + Math.random() * (rect.width || 500);
          const y = rect.top + Math.random() * (rect.height || 300);

          ['mousemove', 'mouseover', 'mouseenter'].forEach(type => {
            const event = new MouseEvent(type, {
              bubbles: true,
              cancelable: true,
              clientX: x,
              clientY: y,
              view: doc.defaultView
            });
            target.dispatchEvent(event);
          });
        } catch (e) {}
      });
    };

    mouseSimulatorInterval = setInterval(simulateActivity, 3000 + Math.random() * 4000);
    console.log('[学习通助手] 鼠标模拟已启用');
  }

  // 强制解锁倍速
  function unlockPlaybackRate(video, rate) {
    if (!video) return;

    try {
      // 直接设置
      video.playbackRate = rate;

      // 移除可能的倍速限制监听
      const newVideo = video.cloneNode(false);
      newVideo.playbackRate = rate;
      
      // 监听倍速被重置的情况
      video.addEventListener('ratechange', function handler(e) {
        if (isRunning && video.playbackRate !== rate) {
          video.playbackRate = rate;
        }
      });

      // 定期强制设置
      setTimeout(() => {
        if (video.playbackRate !== rate) {
          video.playbackRate = rate;
        }
      }, 1000);
    } catch (e) {
      console.log('[学习通助手] 设置倍速失败:', e);
    }
  }

  // 视频处理
  function startVideoHandler(settings) {
    // 先注入到所有iframe
    injectIntoIframes();

    videoCheckInterval = setInterval(async () => {
      if (!isRunning) return;

      // 持续注入iframe（处理动态加载的iframe）
      injectIntoIframes();

      // 查找视频元素（学习通可能使用iframe）
      const video = findVideoElement();
      if (!video) {
        console.log('[学习通助手] 未找到视频元素，尝试点击播放按钮...');
        clickPlayButton();
        return;
      }

      // 自动播放
      if (settings.autoPlay && video.paused && !video.ended) {
        try {
          await video.play();
          console.log('[学习通助手] 自动播放视频');
        } catch (e) {
          // 尝试点击播放按钮
          clickPlayButton();
        }
      }

      // 强制解锁并设置播放速度
      if (settings.playbackRate) {
        const rate = parseFloat(settings.playbackRate);
        if (settings.unlockSpeed) {
          unlockPlaybackRate(video, rate);
        }
        if (video.playbackRate !== rate) {
          video.playbackRate = rate;
        }
      }

      // 静音播放
      if (settings.muteVideo && !video.muted) {
        video.muted = true;
      }

      // 跳过弹窗/广告
      if (settings.skipAds) {
        skipPopups();
      }

      // 检查视频是否结束，自动切换下一个
      if (settings.autoNext && video.ended) {
        goToNextVideo();
      }

      // 持续保持播放状态
      if (settings.preventPause && video.paused && !video.ended) {
        try {
          await video.play();
        } catch (e) {}
      }
    }, 2000);
  }

  // 点击播放按钮
  function clickPlayButton() {
    const playSelectors = [
      '.vjs-big-play-button',
      '.prism-big-play-btn',
      '.video-play-btn',
      '[class*="play-btn"]',
      '[class*="playBtn"]',
      '.ans-attach-ct .ans-job-icon',
      '.videoArea .ans-job-icon'
    ];

    // 在主页面查找
    for (const selector of playSelectors) {
      const btn = document.querySelector(selector);
      if (btn && btn.offsetParent !== null) {
        btn.click();
        console.log('[学习通助手] 点击播放按钮');
        return;
      }
    }

    // 在iframe中查找
    const iframes = document.querySelectorAll('iframe');
    for (const iframe of iframes) {
      try {
        const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
        if (iframeDoc) {
          for (const selector of playSelectors) {
            const btn = iframeDoc.querySelector(selector);
            if (btn && btn.offsetParent !== null) {
              btn.click();
              console.log('[学习通助手] 在iframe中点击播放按钮');
              return;
            }
          }
        }
      } catch (e) {}
    }
  }

  // 查找视频元素
  function findVideoElement() {
    // 直接在页面中查找
    let video = document.querySelector('video');
    if (video) return video;

    // 在iframe中查找（多层嵌套）
    const searchInIframes = (doc) => {
      const iframes = doc.querySelectorAll('iframe');
      for (const iframe of iframes) {
        try {
          const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
          if (iframeDoc) {
            const v = iframeDoc.querySelector('video');
            if (v) return v;
            // 递归查找嵌套iframe
            const nested = searchInIframes(iframeDoc);
            if (nested) return nested;
          }
        } catch (e) {
          // 跨域iframe无法访问，尝试通过postMessage
        }
      }
      return null;
    };

    return searchInIframes(document);
  }

  // 在iframe中注入脚本
  function injectIntoIframes() {
    const iframes = document.querySelectorAll('iframe');
    iframes.forEach(iframe => {
      try {
        const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
        if (iframeDoc && !iframeDoc.querySelector('#xxth-injected')) {
          // 标记已注入
          const marker = iframeDoc.createElement('div');
          marker.id = 'xxth-injected';
          marker.style.display = 'none';
          iframeDoc.body?.appendChild(marker);

          // 查找并操作视频
          const video = iframeDoc.querySelector('video');
          if (video) {
            console.log('[学习通助手] 在iframe中找到视频');
            
            // 尝试播放
            video.play().catch(() => {});
            
            // 监听暂停事件
            video.addEventListener('pause', function(e) {
              if (isRunning) {
                setTimeout(() => {
                  if (video.paused && !video.ended) {
                    video.play().catch(() => {});
                  }
                }, 500);
              }
            });
          }

          // 递归处理嵌套iframe
          injectIntoIframes.call({ document: iframeDoc });
        }
      } catch (e) {
        // 跨域限制
      }
    });
  }

  // 跳过弹窗
  function skipPopups() {
    // 常见的弹窗关闭按钮选择器
    const closeSelectors = [
      '.layui-layer-close',
      '.layui-layer-close1',
      '.layui-layer-close2',
      '.close-btn',
      '.dialog-close',
      '.popboxclose',
      '.ans-job-icon',
      '.vjs-modal-dialog-close-button',
      '[class*="close"]',
      '.el-dialog__close',
      '.ant-modal-close'
    ];

    closeSelectors.forEach(selector => {
      document.querySelectorAll(selector).forEach(closeBtn => {
        if (closeBtn && closeBtn.offsetParent !== null) {
          closeBtn.click();
          console.log('[学习通助手] 关闭弹窗');
        }
      });
    });

    // 处理视频中的答题弹窗
    const answerPopup = document.querySelector('.ans-videoquiz-wrap');
    if (answerPopup) {
      handleVideoQuiz(answerPopup);
    }

    // 处理学习通特有的弹窗
    const chaoxingPopups = document.querySelectorAll('.xuexiPopup, .popupWrap, .alertWrap');
    chaoxingPopups.forEach(popup => {
      const confirmBtn = popup.querySelector('.confirm, .ok, [class*="confirm"]');
      if (confirmBtn) {
        confirmBtn.click();
      }
    });

    // 处理iframe中的弹窗
    try {
      const iframes = document.querySelectorAll('iframe');
      iframes.forEach(iframe => {
        try {
          const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
          if (iframeDoc) {
            closeSelectors.forEach(selector => {
              iframeDoc.querySelectorAll(selector).forEach(btn => {
                if (btn && btn.offsetParent !== null) {
                  btn.click();
                }
              });
            });
          }
        } catch (e) {}
      });
    } catch (e) {}
  }

  // 切换到下一个视频
  function goToNextVideo() {
    // 学习通的下一个按钮选择器
    const nextSelectors = [
      '.next_btn',
      '.nextBtn',
      '[class*="next"]',
      '.jb_btn.jb_btn_next',
      '.orientationright'
    ];

    for (const selector of nextSelectors) {
      const nextBtn = document.querySelector(selector);
      if (nextBtn && nextBtn.offsetParent !== null) {
        nextBtn.click();
        console.log('[学习通助手] 切换到下一个视频');
        return;
      }
    }

    // 尝试在章节列表中找下一个
    const chapters = document.querySelectorAll('.chapter_unit, .posCatalog_select');
    const currentIndex = Array.from(chapters).findIndex(ch => 
      ch.classList.contains('current') || ch.classList.contains('active')
    );
    
    if (currentIndex >= 0 && currentIndex < chapters.length - 1) {
      chapters[currentIndex + 1].click();
      console.log('[学习通助手] 从章节列表切换到下一个');
    }
  }


  // 答题处理
  function startAnswerHandler() {
    answerCheckInterval = setInterval(async () => {
      if (!isRunning) return;

      // 检测是否在答题页面
      const questions = document.querySelectorAll('.TiMu, .questionLi, [class*="question"]');
      if (questions.length === 0) return;

      for (const question of questions) {
        // 检查是否已经回答过
        if (question.dataset.answered === 'true') continue;

        await handleQuestion(question);
        question.dataset.answered = 'true';
      }
    }, 3000);
  }

  // 处理单个题目
  async function handleQuestion(questionEl) {
    const settings = await chrome.storage.local.get(['answerDelay', 'autoSubmit']);
    
    // 提取题目文本
    const questionText = extractQuestionText(questionEl);
    if (!questionText) return;

    // 提取选项
    const options = extractOptions(questionEl);
    
    console.log('[学习通助手] 检测到题目:', questionText);
    console.log('[学习通助手] 选项:', options);

    // 调用AI获取答案
    try {
      const response = await chrome.runtime.sendMessage({
        action: 'askAI',
        question: questionText,
        options: options.map(o => o.text)
      });

      if (response.success && response.answer) {
        console.log('[学习通助手] AI答案:', response.answer);
        
        // 延迟后选择答案
        await delay(settings.answerDelay * 1000 || 3000);
        
        selectAnswer(questionEl, response.answer, options);
        
        // 显示答案提示
        showAnswerHint(questionEl, response.answer);
      } else {
        console.error('[学习通助手] AI回答失败:', response.error);
      }
    } catch (error) {
      console.error('[学习通助手] 请求AI失败:', error);
    }
  }

  // 提取题目文本
  function extractQuestionText(questionEl) {
    const selectors = [
      '.Zy_TItle .clearfix',
      '.TiMu-title',
      '.question-title',
      '.stem',
      'h3',
      '.mark_name'
    ];

    for (const selector of selectors) {
      const el = questionEl.querySelector(selector);
      if (el) {
        return el.textContent.trim().replace(/^\d+[\.\、\s]+/, '');
      }
    }

    // 直接获取第一个文本节点
    return questionEl.textContent.split('\n')[0].trim();
  }

  // 提取选项
  function extractOptions(questionEl) {
    const options = [];
    const optionSelectors = [
      '.Zy_ulTop li',
      '.answerBg li',
      '.option-item',
      '[class*="option"]',
      'label'
    ];

    for (const selector of optionSelectors) {
      const optionEls = questionEl.querySelectorAll(selector);
      if (optionEls.length > 0) {
        optionEls.forEach((el, index) => {
          const text = el.textContent.trim().replace(/^[A-Za-z][\.\、\s]+/, '');
          const input = el.querySelector('input[type="radio"], input[type="checkbox"]');
          options.push({
            element: el,
            input: input,
            text: text,
            letter: String.fromCharCode(65 + index)
          });
        });
        break;
      }
    }

    return options;
  }

  // 选择答案
  function selectAnswer(questionEl, answer, options) {
    // 解析AI返回的答案（可能是 "A" 或 "A、B" 或 "选项A" 等格式）
    const answerLetters = answer.toUpperCase().match(/[A-Z]/g) || [];
    
    if (answerLetters.length === 0) {
      // 如果没有匹配到字母，尝试匹配选项内容
      for (const opt of options) {
        if (answer.includes(opt.text) || opt.text.includes(answer)) {
          clickOption(opt);
          return;
        }
      }
      return;
    }

    // 根据字母选择选项
    for (const letter of answerLetters) {
      const opt = options.find(o => o.letter === letter);
      if (opt) {
        clickOption(opt);
      }
    }
  }

  // 点击选项
  function clickOption(option) {
    if (option.input) {
      option.input.click();
    } else {
      option.element.click();
    }
    console.log('[学习通助手] 选择了选项:', option.letter);
  }

  // 处理视频中的答题弹窗
  async function handleVideoQuiz(popup) {
    const questionText = popup.querySelector('.ans-videoquiz-title')?.textContent?.trim();
    if (!questionText) return;

    const options = [];
    popup.querySelectorAll('.ans-videoquiz-opt').forEach((el, index) => {
      options.push({
        element: el,
        text: el.textContent.trim(),
        letter: String.fromCharCode(65 + index)
      });
    });

    try {
      const response = await chrome.runtime.sendMessage({
        action: 'askAI',
        question: questionText,
        options: options.map(o => o.text)
      });

      if (response.success && response.answer) {
        const answerLetters = response.answer.toUpperCase().match(/[A-Z]/g) || [];
        for (const letter of answerLetters) {
          const opt = options.find(o => o.letter === letter);
          if (opt) {
            opt.element.click();
          }
        }
      }
    } catch (error) {
      console.error('[学习通助手] 视频答题失败:', error);
    }
  }

  // 显示答案提示
  function showAnswerHint(questionEl, answer) {
    const hint = document.createElement('div');
    hint.className = 'xxth-answer-hint';
    hint.innerHTML = `<span>🤖 AI答案: ${answer}</span>`;
    hint.style.cssText = `
      background: #e8f5e9;
      color: #2e7d32;
      padding: 8px 12px;
      border-radius: 6px;
      margin-top: 10px;
      font-size: 14px;
      border-left: 4px solid #4caf50;
    `;
    
    // 移除旧的提示
    const oldHint = questionEl.querySelector('.xxth-answer-hint');
    if (oldHint) oldHint.remove();
    
    questionEl.appendChild(hint);
  }

  // 创建悬浮控制面板（只在顶层页面创建）
  async function createFloatingPanel() {
    // 如果不是顶层窗口，不创建面板
    if (window !== window.top) {
      return;
    }

    // 如果已经存在面板，不重复创建
    if (document.getElementById('xxth-floating-panel')) {
      return;
    }

    // 确保 body 存在
    if (!document.body) {
      return;
    }

    // 加载保存的设置
    const saved = await chrome.storage.local.get(['chatLang', 'chatDarkMode']);
    currentLang = saved.chatLang || 'zh';
    isDarkMode = saved.chatDarkMode || false;

    const panel = document.createElement('div');
    panel.id = 'xxth-floating-panel';
    panel.innerHTML = `
      <div class="xxth-panel-header">
        <div style="display:flex;align-items:center;gap:6px;">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
          <span id="xxth-panel-title">${t('panelTitle')}</span>
          <button id="xxth-theme-toggle" title="${t('darkMode')}">${isDarkMode ? ICONS.sun : ICONS.moon}</button>
          <button id="xxth-lang-toggle" title="${t('language')}">${currentLang.toUpperCase()}</button>
        </div>
      </div>
      <div class="xxth-panel-status">
        <span id="xxth-status">${t('notRunning')}</span>
      </div>
      <div class="xxth-panel-task">
        <span id="xxth-task-status">${t('taskPoint')}: --</span>
      </div>
      <div class="xxth-panel-chapter">
        <div id="xxth-current-chapter" title="">${t('current')}: --</div>
        <div id="xxth-next-chapter" title="">${t('next')}: --</div>
      </div>
      <div class="xxth-panel-info">
        <div id="xxth-video-info">${t('video')}: --</div>
        <div id="xxth-speed-info">${t('speed')}: --</div>
      </div>
      <div class="xxth-progress-container">
        <div class="xxth-progress-bar" id="xxth-progress-bar"></div>
        <span class="xxth-progress-text" id="xxth-progress-text">0%</span>
      </div>
      <div class="xxth-panel-buttons">
        <button id="xxth-start">${t('start')}</button>
        <button id="xxth-stop">${t('stop')}</button>
      </div>
      <div class="xxth-panel-buttons">
        <button id="xxth-chat">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="vertical-align:middle;margin-right:4px;"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
          <span id="xxth-chat-text">${t('aiChat')}</span>
        </button>
      </div>
      <div class="xxth-panel-toggle">−</div>
    `;
    
    document.body.appendChild(panel);
    
    // 应用主题
    applyPanelTheme();

    // 添加进度条和章节样式
    const style = document.createElement('style');
    style.id = 'xxth-panel-style';
    style.textContent = `
      .xxth-panel-task {
        padding: 10px 16px;
        font-size: 12px;
        border-bottom: 1px solid rgba(0, 0, 0, 0.08);
        color: #666;
      }
      .xxth-panel-chapter {
        padding: 10px 16px;
        font-size: 11px;
        border-bottom: 1px solid rgba(0, 0, 0, 0.08);
        color: #666;
      }
      .xxth-panel-chapter div {
        margin: 4px 0;
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }
      #xxth-current-chapter { font-weight: 500; }
      #xxth-next-chapter { opacity: 0.7; }
      .xxth-progress-container {
        position: relative;
        height: 24px;
        border-radius: 12px;
        margin: 12px 16px;
        overflow: hidden;
      }
      .xxth-progress-bar {
        height: 100%;
        border-radius: 12px;
        width: 0%;
      }
      .xxth-progress-text {
        position: absolute;
        top: 50%;
        left: 50%;
        transform: translate(-50%, -50%);
        font-size: 10px;
        font-weight: 700;
        z-index: 1;
      }
    `;
    document.head.appendChild(style);

    // 绑定事件
    document.getElementById('xxth-start').addEventListener('click', () => {
      chrome.storage.local.set({ isRunning: true });
      start();
    });

    document.getElementById('xxth-stop').addEventListener('click', () => {
      chrome.storage.local.set({ isRunning: false });
      stop();
    });
    
    // 主题切换
    document.getElementById('xxth-theme-toggle').addEventListener('click', async () => {
      isDarkMode = !isDarkMode;
      await chrome.storage.local.set({ chatDarkMode: isDarkMode });
      document.getElementById('xxth-theme-toggle').innerHTML = isDarkMode ? ICONS.sun : ICONS.moon;
      applyPanelTheme();
      // 如果对话框打开，也更新它
      const chatDialog = document.getElementById('xxth-chat-dialog');
      if (chatDialog) {
        applyChatStyles();
      }
    });
    
    // 语言切换
    document.getElementById('xxth-lang-toggle').addEventListener('click', async () => {
      currentLang = currentLang === 'zh' ? 'en' : 'zh';
      await chrome.storage.local.set({ chatLang: currentLang });
      document.getElementById('xxth-lang-toggle').textContent = currentLang.toUpperCase();
      updatePanelLanguage();
      // 如果对话框打开，也更新它
      const chatDialog = document.getElementById('xxth-chat-dialog');
      if (chatDialog) {
        document.getElementById('xxth-title-text').textContent = t('title');
        document.getElementById('xxth-input').placeholder = t('placeholder');
      }
    });

    // AI对话答题按钮
    document.getElementById('xxth-chat').addEventListener('click', () => {
      openChatDialog();
    });

    // 折叠/展开
    const toggle = panel.querySelector('.xxth-panel-toggle');
    toggle.addEventListener('click', () => {
      panel.classList.toggle('collapsed');
      toggle.textContent = panel.classList.contains('collapsed') ? '+' : '−';
    });

    // 拖拽功能
    makeDraggable(panel);

    // 定时更新信息（只创建一次）
    if (panelUpdateInterval) clearInterval(panelUpdateInterval);
    panelUpdateInterval = setInterval(updatePanelInfo, 1000);
  }

  // 更新面板信息
  function updatePanelInfo() {
    // 只在顶层窗口更新
    if (window !== window.top) return;

    const video = findVideoElement();
    const videoInfo = document.getElementById('xxth-video-info');
    const speedInfo = document.getElementById('xxth-speed-info');
    const progressBar = document.getElementById('xxth-progress-bar');
    const progressText = document.getElementById('xxth-progress-text');
    const taskStatus = document.getElementById('xxth-task-status');
    const currentChapter = document.getElementById('xxth-current-chapter');
    const nextChapter = document.getElementById('xxth-next-chapter');
    
    if (video && videoInfo && speedInfo) {
      const current = formatTime(video.currentTime);
      const total = formatTime(video.duration);
      const percent = video.duration ? Math.round((video.currentTime / video.duration) * 100) : 0;
      
      videoInfo.textContent = `${t('video')}: ${current}/${total}`;
      speedInfo.textContent = `${t('speed')}: ${video.playbackRate}x ${video.paused ? `(${t('paused')})` : ''}`;
      
      // 更新进度条
      if (progressBar && progressText) {
        progressBar.style.width = percent + '%';
        progressText.textContent = percent + '%';
      }
    }

    // 更新任务点状态
    if (taskStatus) {
      const taskInfo = getCurrentChapterTaskStatus();
      
      if (taskInfo.found) {
        if (taskInfo.unfinishCount > 0) {
          taskStatus.textContent = `${t('taskPoint')}: ${taskInfo.unfinishCount}${t('unfinished')}`;
          taskStatus.style.color = '#ff9500';
        } else {
          taskStatus.textContent = `${t('taskPoint')}: ${t('completed')}`;
          taskStatus.style.color = '#34c759';
        }
      } else {
        taskStatus.textContent = `${t('taskPoint')}: --`;
        taskStatus.style.color = isDarkMode ? '#aaa' : '#666';
      }
    }

    // 更新当前和下一个章节
    if (currentChapter && nextChapter) {
      const chapterInfo = getCurrentAndNextChapter();
      
      if (chapterInfo.current) {
        const currentText = chapterInfo.current.length > 12 
          ? chapterInfo.current.substring(0, 12) + '...' 
          : chapterInfo.current;
        currentChapter.textContent = `${t('current')}: ${currentText}`;
        currentChapter.title = chapterInfo.current;
      } else {
        currentChapter.textContent = `${t('current')}: --`;
        currentChapter.title = '';
      }
      
      if (chapterInfo.next) {
        const nextText = chapterInfo.next.length > 12 
          ? chapterInfo.next.substring(0, 12) + '...' 
          : chapterInfo.next;
        nextChapter.textContent = `${t('next')}: ${nextText}`;
        nextChapter.title = chapterInfo.next;
      } else {
        nextChapter.textContent = `${t('next')}: --`;
        nextChapter.title = '';
      }
    }
  }

  // 获取当前和下一个章节名称
  function getCurrentAndNextChapter() {
    let allItems = document.querySelectorAll('.posCatalog_select');
    
    // 如果主页面没找到，尝试在父页面查找
    if (allItems.length === 0 && window.parent !== window) {
      try {
        allItems = window.parent.document.querySelectorAll('.posCatalog_select');
      } catch (e) {}
    }
    
    // 还是没找到，尝试在顶层页面查找
    if (allItems.length === 0 && window.top !== window) {
      try {
        allItems = window.top.document.querySelectorAll('.posCatalog_select');
      } catch (e) {}
    }
    
    let currentName = '';
    let nextName = '';
    let foundCurrent = false;
    
    for (let i = 0; i < allItems.length; i++) {
      const item = allItems[i];
      const name = item.textContent?.trim()?.replace(/\s+/g, ' ')?.substring(0, 30) || '';
      
      // 检查是否是当前选中项
      if (item.classList.contains('posCatalog_active')) {
        currentName = name;
        foundCurrent = true;
        continue;
      }
      
      // 找到当前项后，获取下一个（跳过大章节标题）
      if (foundCurrent && !item.classList.contains('firstLayer')) {
        nextName = name;
        break;
      }
    }
    
    return { current: currentName, next: nextName };
  }

  // 格式化时间
  function formatTime(seconds) {
    if (!seconds || isNaN(seconds)) return '--:--';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }

  // 更新悬浮面板状态
  function updateFloatingStatus(running) {
    // 只在顶层窗口更新
    if (window !== window.top) return;

    const statusEl = document.getElementById('xxth-status');
    if (statusEl) {
      statusEl.textContent = running ? t('running') : t('notRunning');
      statusEl.style.color = running ? '#34c759' : '#ff3b30';
    }
  }

  // 使元素可拖拽（优化性能）
  function makeDraggable(element) {
    const header = element.querySelector('.xxth-panel-header');
    let isDragging = false;
    let startX, startY, startLeft, startTop;

    header.addEventListener('mousedown', (e) => {
      isDragging = true;
      startX = e.clientX;
      startY = e.clientY;
      startLeft = element.offsetLeft;
      startTop = element.offsetTop;
      header.style.cursor = 'grabbing';
      
      // 拖拽时禁用过渡动画
      element.style.transition = 'none';
      e.preventDefault();
    });

    document.addEventListener('mousemove', (e) => {
      if (!isDragging) return;
      
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      
      element.style.left = (startLeft + dx) + 'px';
      element.style.top = (startTop + dy) + 'px';
      element.style.right = 'auto';
    });

    document.addEventListener('mouseup', () => {
      if (isDragging) {
        isDragging = false;
        header.style.cursor = 'grab';
        // 恢复过渡动画
        element.style.transition = '';
      }
    });
  }

  // 工具函数
  function delay(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  // ==================== AI对话答题功能 ====================
  
  // 多语言支持
  const i18n = {
    zh: {
      // 悬浮面板
      panelTitle: '学习通助手',
      notRunning: '未运行',
      running: '运行中',
      taskPoint: '任务点',
      current: '当前',
      next: '下一个',
      video: '视频',
      speed: '倍速',
      start: '开始',
      stop: '停止',
      aiChat: 'AI对话答题',
      darkMode: '深色模式',
      language: '语言',
      completed: '已完成',
      unfinished: '个未完成',
      paused: '暂停',
      // AI对话
      title: 'AI答题助手',
      welcome: '你好！我是AI答题助手。',
      tips: '你可以：',
      tip1: '直接粘贴截图 (Ctrl+V)',
      tip2: '点击上传图片',
      tip3: '输入文字提问',
      placeholder: '输入问题或粘贴截图...',
      thinking: '思考中...',
      stats: '使用统计',
      textCalls: '文字问答',
      imageCalls: '图片识别',
      totalCalls: '总计调用',
      times: '次',
      reset: '重置',
      balance: '余额'
    },
    en: {
      // Panel
      panelTitle: 'Study Helper',
      notRunning: 'Stopped',
      running: 'Running',
      taskPoint: 'Task',
      current: 'Current',
      next: 'Next',
      video: 'Video',
      speed: 'Speed',
      start: 'Start',
      stop: 'Stop',
      aiChat: 'AI Chat',
      darkMode: 'Dark Mode',
      language: 'Language',
      completed: 'Done',
      unfinished: ' left',
      paused: 'Paused',
      // AI Chat
      title: 'AI Assistant',
      welcome: 'Hello! I am your AI assistant.',
      tips: 'You can:',
      tip1: 'Paste screenshot (Ctrl+V)',
      tip2: 'Upload image',
      tip3: 'Type your question',
      placeholder: 'Type question or paste image...',
      thinking: 'Thinking...',
      stats: 'Usage Stats',
      textCalls: 'Text',
      imageCalls: 'Image',
      totalCalls: 'Total',
      times: '',
      reset: 'Reset',
      balance: 'Balance'
    }
  };
  
  let currentLang = 'zh';
  let isDarkMode = false;
  const t = (key) => i18n[currentLang][key] || key;
  
  // 应用悬浮面板主题
  function applyPanelTheme() {
    const panel = document.getElementById('xxth-floating-panel');
    if (!panel) return;
    
    const dark = isDarkMode;
    
    if (dark) {
      // 深色模式 - 统一深灰色调
      panel.style.cssText = `
        position: fixed;
        top: 100px;
        right: 20px;
        width: 240px;
        background: #1e1e1e;
        border-radius: 14px;
        box-shadow: 0 8px 32px rgba(0,0,0,0.5);
        z-index: 9999999;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        overflow: hidden;
        border: 1px solid #333;
        color: #e0e0e0;
        font-size: 12px;
      `;
      
      // 头部
      const header = panel.querySelector('.xxth-panel-header');
      if (header) header.style.cssText = `
        background: #252525;
        color: #fff;
        padding: 10px 12px;
        font-weight: 600;
        font-size: 13px;
        cursor: grab;
        display: flex;
        justify-content: space-between;
        align-items: center;
        border-bottom: 1px solid #333;
      `;
      
      // 状态
      const status = panel.querySelector('.xxth-panel-status');
      if (status) status.style.cssText = `
        padding: 8px 12px;
        text-align: center;
        font-weight: 600;
        font-size: 12px;
        background: #252525;
        border-bottom: 1px solid #333;
      `;
      
      // 任务点
      const task = panel.querySelector('.xxth-panel-task');
      if (task) task.style.cssText = `
        padding: 8px 12px;
        font-size: 11px;
        border-bottom: 1px solid #333;
        color: #aaa;
        background: #1e1e1e;
      `;
      
      // 章节
      const chapter = panel.querySelector('.xxth-panel-chapter');
      if (chapter) chapter.style.cssText = `
        padding: 8px 12px;
        font-size: 10px;
        border-bottom: 1px solid #333;
        color: #888;
        background: #1e1e1e;
      `;
      
      // 信息
      const info = panel.querySelector('.xxth-panel-info');
      if (info) info.style.cssText = `
        padding: 8px 12px;
        font-size: 11px;
        color: #888;
        background: #1e1e1e;
        border-bottom: 1px solid #333;
      `;
      
      // 进度条
      const progress = panel.querySelector('.xxth-progress-container');
      if (progress) progress.style.cssText = `
        position: relative;
        height: 20px;
        background: #333;
        border-radius: 10px;
        margin: 10px 12px;
        overflow: hidden;
      `;
      
      const progressBar = panel.querySelector('.xxth-progress-bar');
      if (progressBar) progressBar.style.background = 'linear-gradient(90deg, #4a9eff, #2d7dd2)';
      
      const progressText = panel.querySelector('.xxth-progress-text');
      if (progressText) { progressText.style.color = '#fff'; progressText.style.fontSize = '9px'; }
      
      // 按钮区域
      panel.querySelectorAll('.xxth-panel-buttons').forEach(btnArea => {
        btnArea.style.cssText = `
          padding: 8px 12px;
          display: flex;
          gap: 8px;
          background: #1e1e1e;
        `;
      });
      
      // 按钮
      panel.querySelectorAll('.xxth-panel-buttons button').forEach(btn => {
        btn.style.cssText = `
          flex: 1;
          padding: 8px;
          border: none;
          border-radius: 6px;
          cursor: pointer;
          font-size: 11px;
          font-weight: 500;
          background: #333;
          color: #e0e0e0;
          transition: background 0.2s;
        `;
      });
      
      // 章节文字颜色
      const currentCh = document.getElementById('xxth-current-chapter');
      const nextCh = document.getElementById('xxth-next-chapter');
      if (currentCh) currentCh.style.color = '#e0e0e0';
      if (nextCh) nextCh.style.color = '#888';
      
    } else {
      // 浅色模式 - 白色毛玻璃
      panel.style.cssText = `
        position: fixed;
        top: 100px;
        right: 20px;
        width: 240px;
        background: rgba(255,255,255,0.95);
        backdrop-filter: blur(20px);
        border-radius: 14px;
        box-shadow: 0 8px 32px rgba(0,0,0,0.12);
        z-index: 9999999;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        overflow: hidden;
        border: 1px solid rgba(0,0,0,0.08);
        color: #333;
        font-size: 12px;
      `;
      
      // 头部
      const header = panel.querySelector('.xxth-panel-header');
      if (header) header.style.cssText = `
        background: #1a1a1a;
        color: #fff;
        padding: 10px 12px;
        font-weight: 600;
        font-size: 13px;
        cursor: grab;
        display: flex;
        justify-content: space-between;
        align-items: center;
      `;
      
      // 状态
      const status = panel.querySelector('.xxth-panel-status');
      if (status) status.style.cssText = `
        padding: 8px 12px;
        text-align: center;
        font-weight: 600;
        font-size: 12px;
        background: #fff;
        border-bottom: 1px solid rgba(0,0,0,0.08);
      `;
      
      // 任务点
      const task = panel.querySelector('.xxth-panel-task');
      if (task) task.style.cssText = `
        padding: 8px 12px;
        font-size: 11px;
        border-bottom: 1px solid rgba(0,0,0,0.08);
        color: #666;
        background: #fff;
      `;
      
      // 章节
      const chapter = panel.querySelector('.xxth-panel-chapter');
      if (chapter) chapter.style.cssText = `
        padding: 8px 12px;
        font-size: 10px;
        border-bottom: 1px solid rgba(0,0,0,0.08);
        color: #666;
        background: #fff;
      `;
      
      // 信息
      const info = panel.querySelector('.xxth-panel-info');
      if (info) info.style.cssText = `
        padding: 8px 12px;
        font-size: 11px;
        color: #666;
        background: #fff;
        border-bottom: 1px solid rgba(0,0,0,0.08);
      `;
      
      // 进度条
      const progress = panel.querySelector('.xxth-progress-container');
      if (progress) progress.style.cssText = `
        position: relative;
        height: 20px;
        background: rgba(0,0,0,0.08);
        border-radius: 10px;
        margin: 10px 12px;
        overflow: hidden;
      `;
      
      const progressBar = panel.querySelector('.xxth-progress-bar');
      if (progressBar) progressBar.style.background = 'linear-gradient(90deg, #555, #333)';
      
      const progressText = panel.querySelector('.xxth-progress-text');
      if (progressText) { progressText.style.color = '#333'; progressText.style.fontSize = '9px'; }
      
      // 按钮区域
      panel.querySelectorAll('.xxth-panel-buttons').forEach(btnArea => {
        btnArea.style.cssText = `
          padding: 8px 12px;
          display: flex;
          gap: 8px;
          background: #fff;
        `;
      });
      
      // 按钮
      panel.querySelectorAll('.xxth-panel-buttons button').forEach(btn => {
        btn.style.cssText = `
          flex: 1;
          padding: 8px;
          border: none;
          border-radius: 6px;
          cursor: pointer;
          font-size: 11px;
          font-weight: 500;
          background: #1a1a1a;
          color: #fff;
          transition: background 0.2s;
        `;
      });
      
      // 章节文字颜色
      const currentCh = document.getElementById('xxth-current-chapter');
      const nextCh = document.getElementById('xxth-next-chapter');
      if (currentCh) currentCh.style.color = '#333';
      if (nextCh) nextCh.style.color = '#888';
    }
    
    // 头部按钮样式（两种模式通用）
    const themeBtn = document.getElementById('xxth-theme-toggle');
    const langBtn = document.getElementById('xxth-lang-toggle');
    [themeBtn, langBtn].forEach(btn => {
      if (btn) btn.style.cssText = `
        width: 22px;
        height: 22px;
        border: none;
        border-radius: 50%;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        background: rgba(255,255,255,0.2);
        color: #fff;
        font-size: 9px;
        font-weight: 600;
      `;
    });
  }
  
  // 更新悬浮面板语言
  function updatePanelLanguage() {
    const panel = document.getElementById('xxth-floating-panel');
    if (!panel) return;
    
    document.getElementById('xxth-panel-title').textContent = t('panelTitle');
    document.getElementById('xxth-start').textContent = t('start');
    document.getElementById('xxth-stop').textContent = t('stop');
    document.getElementById('xxth-chat-text').textContent = t('aiChat');
    
    // 状态文字会在 updatePanelInfo 中更新
  }
  
  // SVG 图标
  const ICONS = {
    robot: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="10" rx="2"/><circle cx="12" cy="5" r="2"/><line x1="12" y1="7" x2="12" y2="11"/><circle cx="8" cy="16" r="1"/><circle cx="16" cy="16" r="1"/></svg>`,
    close: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>`,
    image: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/></svg>`,
    send: `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="22" y1="2" x2="11" y2="13"/><polygon points="22 2 15 22 11 13 2 9 22 2"/></svg>`,
    moon: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,
    sun: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"/><line x1="12" y1="1" x2="12" y2="3"/><line x1="12" y1="21" x2="12" y2="23"/></svg>`,
    chart: `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>`
  };
  
  // 打开对话框
  async function openChatDialog() {
    const saved = await chrome.storage.local.get(['chatLang', 'chatDarkMode']);
    currentLang = saved.chatLang || 'zh';
    isDarkMode = saved.chatDarkMode || false;
    
    const existing = document.getElementById('xxth-chat-dialog');
    if (existing) existing.remove();
    
    const dialog = document.createElement('div');
    dialog.id = 'xxth-chat-dialog';
    dialog.innerHTML = `
      <div class="xxth-chat-container">
        <div class="xxth-chat-header">
          <span class="xxth-chat-title">${ICONS.robot} <span id="xxth-title-text">${t('title')}</span></span>
          <div style="display:flex;gap:6px;align-items:center;">
            <button id="xxth-stats-btn" title="${t('stats')}">${ICONS.chart}</button>
            <button class="xxth-chat-close">${ICONS.close}</button>
          </div>
        </div>
        <div id="xxth-stats-panel" style="display:none;padding:10px 16px;font-size:12px;">
          <div style="font-weight:600;margin-bottom:6px;">${t('stats')}</div>
          <div style="display:flex;justify-content:space-between;"><span>${t('balance')}:</span><span id="xxth-balance">--</span></div>
          <div style="display:flex;justify-content:space-between;"><span>${t('textCalls')}:</span><span><span id="xxth-text-calls">0</span>${t('times')}</span></div>
          <div style="display:flex;justify-content:space-between;"><span>${t('imageCalls')}:</span><span><span id="xxth-image-calls">0</span>${t('times')}</span></div>
          <div style="display:flex;justify-content:space-between;"><span>${t('totalCalls')}:</span><span><span id="xxth-total-calls">0</span>${t('times')}</span></div>
          <button id="xxth-reset-stats" style="margin-top:8px;padding:4px 10px;font-size:11px;cursor:pointer;">${t('reset')}</button>
        </div>
        <div class="xxth-chat-messages" id="xxth-messages">
          <div class="xxth-message ai">
            <div class="xxth-message-content">${t('welcome')}<br><br>${t('tips')}<br>· ${t('tip1')}<br>· ${t('tip2')}<br>· ${t('tip3')}</div>
          </div>
        </div>
        <div class="xxth-chat-preview" id="xxth-preview" style="display:none;">
          <img id="xxth-preview-img" />
          <button id="xxth-preview-remove">${ICONS.close}</button>
        </div>
        <div class="xxth-chat-input">
          <input type="file" id="xxth-file-input" accept="image/*" style="display:none;">
          <button id="xxth-upload-btn" title="${t('tip2')}">${ICONS.image}</button>
          <textarea id="xxth-input" placeholder="${t('placeholder')}" rows="1"></textarea>
          <button id="xxth-send-btn">${ICONS.send}</button>
        </div>
      </div>
    `;
    
    dialog.style.cssText = `
      position: fixed;
      bottom: 20px;
      right: 20px;
      width: 380px;
      height: 540px;
      z-index: 9999999;
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'PingFang SC', 'Microsoft YaHei', sans-serif;
    `;
    
    document.body.appendChild(dialog);
    applyChatStyles();
    bindChatEvents();
    loadStats();
  }
  
  async function loadStats() {
    try {
      const response = await chrome.runtime.sendMessage({ action: 'getStats' });
      if (response.success) {
        document.getElementById('xxth-text-calls').textContent = response.stats.textCalls || 0;
        document.getElementById('xxth-image-calls').textContent = response.stats.imageCalls || 0;
        document.getElementById('xxth-total-calls').textContent = response.stats.totalCalls || 0;
      }
    } catch (e) {}
    
    // 加载余额
    try {
      const balanceEl = document.getElementById('xxth-balance');
      if (balanceEl) balanceEl.textContent = '...';
      const balanceRes = await chrome.runtime.sendMessage({ action: 'getBalance' });
      if (balanceRes.success && balanceEl) {
        balanceEl.textContent = `¥${balanceRes.balance.toFixed(2)}`;
      } else if (balanceEl) {
        balanceEl.textContent = '--';
      }
    } catch (e) {
      const balanceEl = document.getElementById('xxth-balance');
      if (balanceEl) balanceEl.textContent = '--';
    }
  }
  
  function applyChatStyles() {
    const dark = isDarkMode;
    const bg = dark ? 'rgba(30,30,30,0.95)' : 'rgba(255,255,255,0.9)';
    const headerBg = dark ? 'rgba(40,40,40,0.9)' : 'rgba(255,255,255,0.5)';
    const msgBg = dark ? 'rgba(20,20,20,0.8)' : 'rgba(245,245,245,0.5)';
    const text = dark ? '#e0e0e0' : '#333';
    const border = dark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)';
    const inputBg = dark ? 'rgba(50,50,50,0.9)' : 'rgba(255,255,255,0.8)';
    
    const container = document.querySelector('.xxth-chat-container');
    container.style.cssText = `
      display:flex;flex-direction:column;height:100%;
      background:${bg};backdrop-filter:blur(24px);
      border-radius:18px;border:1px solid ${border};
      box-shadow:0 8px 32px rgba(0,0,0,0.2);overflow:hidden;
    `;
    
    const header = document.querySelector('.xxth-chat-header');
    header.style.cssText = `
      display:flex;justify-content:space-between;align-items:center;
      padding:12px 16px;background:${headerBg};
      border-bottom:1px solid ${border};color:${text};font-weight:600;
    `;
    
    document.querySelector('.xxth-chat-title').style.cssText = `display:flex;align-items:center;gap:8px;`;
    
    // 头部按钮
    ['xxth-stats-btn'].forEach(id => {
      const btn = document.getElementById(id);
      if (btn) btn.style.cssText = `
        background:${dark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)'};
        border:none;color:${dark ? '#aaa' : '#666'};width:28px;height:28px;
        border-radius:50%;cursor:pointer;display:flex;align-items:center;
        justify-content:center;font-size:11px;font-weight:600;
      `;
    });
    
    const closeBtn = document.querySelector('.xxth-chat-close');
    if (closeBtn) closeBtn.style.cssText = `
      background:${dark ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.06)'};
      border:none;color:${dark ? '#aaa' : '#666'};width:28px;height:28px;
      border-radius:50%;cursor:pointer;display:flex;align-items:center;
      justify-content:center;
    `;
    
    const statsPanel = document.getElementById('xxth-stats-panel');
    statsPanel.style.background = dark ? 'rgba(50,50,50,0.9)' : 'rgba(240,240,240,0.9)';
    statsPanel.style.color = text;
    statsPanel.style.borderBottom = `1px solid ${border}`;
    
    const messages = document.querySelector('.xxth-chat-messages');
    messages.style.cssText = `flex:1;overflow-y:auto;padding:16px;background:${msgBg};`;
    
    messages.querySelectorAll('.xxth-message.ai .xxth-message-content').forEach(el => {
      el.style.background = dark ? 'rgba(60,60,60,0.9)' : 'rgba(255,255,255,0.9)';
      el.style.color = text;
    });
    
    const preview = document.querySelector('.xxth-chat-preview');
    preview.style.cssText = `padding:12px;background:${dark ? 'rgba(50,50,50,0.9)' : 'rgba(0,0,0,0.04)'};position:relative;display:none;border-top:1px solid ${border};`;
    
    document.getElementById('xxth-preview-img').style.cssText = `max-width:100%;max-height:150px;border-radius:10px;`;
    document.getElementById('xxth-preview-remove').style.cssText = `position:absolute;top:8px;right:8px;background:rgba(0,0,0,0.5);color:white;border:none;border-radius:50%;width:24px;height:24px;cursor:pointer;display:flex;align-items:center;justify-content:center;`;
    
    const inputArea = document.querySelector('.xxth-chat-input');
    inputArea.style.cssText = `display:flex;gap:8px;padding:12px;background:${headerBg};border-top:1px solid ${border};`;
    
    document.getElementById('xxth-upload-btn').style.cssText = `background:linear-gradient(145deg,#3a3a3a,#1a1a1a);border:none;border-radius:10px;padding:10px 12px;cursor:pointer;color:white;display:flex;align-items:center;justify-content:center;`;
    document.getElementById('xxth-input').style.cssText = `flex:1;border:1px solid ${border};border-radius:10px;padding:10px 14px;font-size:14px;resize:none;outline:none;background:${inputBg};color:${text};`;
    document.getElementById('xxth-send-btn').style.cssText = `background:linear-gradient(145deg,#3a3a3a,#1a1a1a);color:white;border:none;border-radius:10px;padding:10px 14px;cursor:pointer;display:flex;align-items:center;justify-content:center;`;
    document.getElementById('xxth-reset-stats').style.cssText = `background:${dark ? '#555' : '#ddd'};border:none;border-radius:4px;color:${text};cursor:pointer;`;
  }
  
  function bindChatEvents() {
    let pendingImage = null;
    
    const dialog = document.getElementById('xxth-chat-dialog');
    const closeBtn = document.querySelector('.xxth-chat-close');
    const input = document.getElementById('xxth-input');
    const sendBtn = document.getElementById('xxth-send-btn');
    const uploadBtn = document.getElementById('xxth-upload-btn');
    const fileInput = document.getElementById('xxth-file-input');
    const preview = document.getElementById('xxth-preview');
    const previewImg = document.getElementById('xxth-preview-img');
    const previewRemove = document.getElementById('xxth-preview-remove');
    
    closeBtn.addEventListener('click', () => dialog.remove());
    
    // 统计面板
    document.getElementById('xxth-stats-btn').addEventListener('click', () => {
      const panel = document.getElementById('xxth-stats-panel');
      panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
      if (panel.style.display === 'block') loadStats();
    });
    
    document.getElementById('xxth-reset-stats').addEventListener('click', async () => {
      await chrome.runtime.sendMessage({ action: 'resetStats' });
      loadStats();
    });
    
    uploadBtn.addEventListener('click', () => fileInput.click());
    
    fileInput.addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = (e) => {
          pendingImage = e.target.result;
          previewImg.src = pendingImage;
          preview.style.display = 'block';
        };
        reader.readAsDataURL(file);
      }
    });
    
    input.addEventListener('paste', (e) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          e.preventDefault();
          const file = item.getAsFile();
          const reader = new FileReader();
          reader.onload = (e) => {
            pendingImage = e.target.result;
            previewImg.src = pendingImage;
            preview.style.display = 'block';
          };
          reader.readAsDataURL(file);
          break;
        }
      }
    });
    
    previewRemove.addEventListener('click', () => {
      pendingImage = null;
      preview.style.display = 'none';
      previewImg.src = '';
    });
    
    const sendMessage = async () => {
      const text = input.value.trim();
      const image = pendingImage;
      
      if (!text && !image) return;
      
      addMessage('user', text, image);
      
      input.value = '';
      pendingImage = null;
      preview.style.display = 'none';
      previewImg.src = '';
      
      const loadingId = addMessage('ai', t('thinking'));
      
      try {
        let response;
        if (image) {
          response = await chrome.runtime.sendMessage({
            action: 'askAIWithImage',
            imageData: image,
            text: text || '请看这道题，给出正确答案'
          });
        } else {
          response = await chrome.runtime.sendMessage({
            action: 'askAI',
            question: text,
            options: []
          });
        }
        
        updateMessage(loadingId, response.success ? response.answer : ('Error: ' + response.error));
        loadStats(); // 更新统计
      } catch (e) {
        updateMessage(loadingId, 'Request failed: ' + e.message);
      }
    };
    
    sendBtn.addEventListener('click', sendMessage);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
      }
    });
  }
  
  function addMessage(type, text, image) {
    const messages = document.getElementById('xxth-messages');
    const id = 'msg-' + Date.now();
    const dark = isDarkMode;
    
    const msg = document.createElement('div');
    msg.className = 'xxth-message ' + type;
    msg.id = id;
    msg.style.cssText = `margin-bottom:12px;display:flex;justify-content:${type === 'user' ? 'flex-end' : 'flex-start'};`;
    
    let content = '';
    if (image) content += `<img src="${image}" style="max-width:200px;max-height:150px;border-radius:8px;margin-bottom:5px;display:block;">`;
    if (text) content += text.replace(/\n/g, '<br>');
    
    const bgColor = type === 'user' 
      ? 'linear-gradient(145deg, #3a3a3a, #1a1a1a)' 
      : (dark ? 'rgba(60,60,60,0.9)' : 'rgba(255,255,255,0.9)');
    const textColor = type === 'user' ? 'white' : (dark ? '#e0e0e0' : '#333');
    
    msg.innerHTML = `
      <div class="xxth-message-content" style="
        max-width:80%;padding:12px 16px;border-radius:14px;
        font-size:14px;line-height:1.6;
        background:${bgColor};color:${textColor};
        box-shadow:0 2px 8px rgba(0,0,0,0.08);
      ">${content}</div>
    `;
    
    messages.appendChild(msg);
    messages.scrollTop = messages.scrollHeight;
    return id;
  }
  
  function updateMessage(id, text) {
    const msg = document.getElementById(id);
    if (msg) {
      const content = msg.querySelector('.xxth-message-content');
      content.innerHTML = text.replace(/\n/g, '<br>');
    }
  }
  
  function showToast(message) {
    const toast = document.createElement('div');
    toast.textContent = message;
    toast.style.cssText = `
      position:fixed;top:50%;left:50%;transform:translate(-50%,-50%);
      background:rgba(0,0,0,0.8);color:white;padding:15px 30px;
      border-radius:8px;font-size:14px;z-index:9999999;
    `;
    document.body.appendChild(toast);
    setTimeout(() => toast.remove(), 2000);
  }

  // 启动
  init();
})();
