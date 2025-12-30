// 注入到页面上下文的脚本 - 防检测核心
(function() {
  if (window.__xxthInjected) return;
  window.__xxthInjected = true;

  console.log('[学习通助手] inject.js 已加载');

  // ========== 防切屏检测 ==========
  const blockedEvents = [
    'visibilitychange', 'webkitvisibilitychange', 'mozvisibilitychange',
    'blur', 'focus', 'focusin', 'focusout',
    'pagehide', 'pageshow', 'freeze', 'resume'
  ];

  // 拦截 addEventListener
  const originalAddEventListener = EventTarget.prototype.addEventListener;
  EventTarget.prototype.addEventListener = function(type, listener, options) {
    if (blockedEvents.includes(type?.toLowerCase?.())) {
      console.log('[学习通助手] 拦截事件监听:', type);
      return;
    }
    return originalAddEventListener.call(this, type, listener, options);
  };

  // 拦截 on 属性
  ['onvisibilitychange', 'onblur', 'onfocus'].forEach(prop => {
    try {
      Object.defineProperty(document, prop, { get: () => null, set: () => {}, configurable: true });
      Object.defineProperty(window, prop, { get: () => null, set: () => {}, configurable: true });
    } catch(e) {}
  });

  // 伪造 visibility 状态
  try {
    Object.defineProperty(document, 'hidden', { get: () => false, configurable: true });
    Object.defineProperty(document, 'visibilityState', { get: () => 'visible', configurable: true });
    Object.defineProperty(document, 'webkitHidden', { get: () => false, configurable: true });
    Object.defineProperty(document, 'webkitVisibilityState', { get: () => 'visible', configurable: true });
  } catch(e) {}

  // 伪造 hasFocus
  document.hasFocus = () => true;

  // ========== 防视频暂停 ==========
  const originalPause = HTMLVideoElement.prototype.pause;
  let allowPause = false;

  HTMLVideoElement.prototype.pause = function() {
    if (allowPause || this.ended) {
      return originalPause.call(this);
    }
    console.log('[学习通助手] 阻止视频暂停');
    return Promise.resolve();
  };

  // 用户点击时允许暂停
  document.addEventListener('click', (e) => {
    if (e.target.closest('video, [class*="play"], [class*="pause"], .vjs-control')) {
      allowPause = true;
      setTimeout(() => { allowPause = false; }, 300);
    }
  }, true);

  // 监听视频暂停，自动恢复
  document.addEventListener('pause', (e) => {
    if (e.target.tagName === 'VIDEO' && !allowPause && !e.target.ended) {
      setTimeout(() => {
        if (e.target.paused && !e.target.ended) {
          e.target.play().catch(() => {});
        }
      }, 100);
    }
  }, true);

  // ========== 解锁倍速 ==========
  try {
    const descriptor = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'playbackRate');
    Object.defineProperty(HTMLMediaElement.prototype, 'playbackRate', {
      get: descriptor.get,
      set: function(val) {
        // 允许设置任意倍速
        descriptor.set.call(this, val);
      },
      configurable: true
    });
  } catch(e) {}

  console.log('[学习通助手] 防检测已启用');
})();
