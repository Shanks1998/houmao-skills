// Run in the custom page's frame during acceptance only. Never sends a message.
async function verifyHoumaoConversation(steps, timeoutMs = 120000) {
  if (!window.Houmao || !Array.isArray(steps) || steps.length < 2 || !(timeoutMs > 0))
    throw new Error('请在已连接 SDK 的自定义页面中配置至少两轮验收。');
  const results = [];
  const initial = await window.Houmao.getState();
  let thread = initial.threadId;
  let previous = initial.messages.at(-1)?.id;
  for (const step of steps) {
    const round = results.length + 1;
    const event = step.change ? 'change' : 'click';
    const target = step.change || step.click;
    const files = step.files || [];
    const fields = Object.entries(step.fields || {});
    if (!target || !Array.isArray(files) || (!fields.length && !step.reply) || !document.querySelector(target))
      throw new Error('每轮请指定触发控件以及预期字段值或回复关键词。');
    const row = { round, event, mode: initial.mode, files: files.length, passed: false };
    results.push(row);
    await new Promise(resolve => {
      let start;
      let timer;
      const begin = e => {
        if (!e.isTrusted || !e.target.closest?.(target)) return;
        if (start !== undefined) return finish('主操作被重复触发');
        start = performance.now();
      };
      const finish = reason => {
        clearInterval(timer);
        clearTimeout(deadline);
        window.removeEventListener(event, begin, true);
        row.passed = !reason;
        if (reason) row.reason = reason;
        if (start !== undefined) row.elapsedMs = Math.round(performance.now() - start);
        resolve();
      };
      let waiting = '未观察到指定用户操作';
      const deadline = setTimeout(() => finish(waiting), timeoutMs);
      window.addEventListener(event, begin, true);
      console.info('等待手动操作，第', round, '轮');
      timer = setInterval(async () => {
        if (start === undefined) return;
        try {
          const s = await window.Houmao.getState();
          if (s.error) return finish('平台报告错误');
          if (s.mode !== initial.mode || s.agent.id !== initial.agent.id ||
              (thread && thread !== s.threadId)) return finish('入口、智能体或会话改变');
          if (s.threadId) thread = s.threadId;
          const index = previous ? s.messages.findIndex(m => m.id === previous) : -1;
          if (previous && index < 0) return finish('缺少上一轮消息');
          const next = s.messages.slice(index + 1).filter(m => m.role !== 'system');
          waiting = '未发现新用户消息';
          if (!next.length) return;
          row.userVisibleMs ??= Math.round(performance.now() - start);
          const [user, answer] = next;
          if (next.length > 2 || user.role !== 'user' || (answer && answer.role !== 'assistant'))
            return finish('消息重复或顺序异常');
          waiting = '尚无完整助手回复';
          if (s.busy || answer?.pending || !answer?.text.trim()) return;
          row.replyMs ??= Math.round(performance.now() - start);
          const names = (user.attachments || []).map(a => a.name);
          if (files.length !== names.length || files.some((v, i) => v !== names[i]))
            return finish('本轮附件数量、文件名或顺序不符');
          if (step.reply && !answer.text.includes(step.reply)) return finish('回复缺少预期内容');
          waiting = '回填结果不符或控件未恢复';
          if (fields.some(([css, value]) => document.querySelector(css)?.value !== value)) return;
          if (step.ready && !document.querySelector(step.ready)?.matches(':enabled')) return;
          if (s.mode === 'live' && !thread) return finish('未确认对话归属');
          previous = answer.id;
          finish();
        } catch {
          finish('请检查选择器与 SDK 状态');
        }
      }, 80);
    });
    if (!row.passed) break;
  }
  console.table(results);
  return { passed: results.length === steps.length && results.every(r => r.passed), results };
}
