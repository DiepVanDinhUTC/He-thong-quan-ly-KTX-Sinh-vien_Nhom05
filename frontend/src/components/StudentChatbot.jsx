import React, { useEffect, useRef, useState } from 'react';
import { Bot, GripHorizontal, Loader2, Minus, Send, Sparkles } from 'lucide-react';
import { chatbotApi } from '../services/chatbotApi';
import { useStudentLanguage } from '../i18n/StudentLanguage';

const SIZE = 56;
const GAP = 12;
const suggestions = ['Nội quy ký túc xá là gì?', 'Thông tin phòng ở của tôi', 'Tiến độ phiếu báo hỏng của tôi'];
const clamp = (value, max) => Math.max(GAP, Math.min(value, Math.max(GAP, max)));
const readViewport = () => ({
  width: typeof window === 'undefined' ? 400 : window.visualViewport?.width || window.innerWidth,
  height: typeof window === 'undefined' ? 700 : window.visualViewport?.height || window.innerHeight,
  top: typeof window === 'undefined' ? 0 : window.visualViewport?.offsetTop || 0,
});

export default function StudentChatbot() {
  const { t } = useStudentLanguage();
  const [open, setOpen] = useState(false);
  const [viewport, setViewport] = useState(readViewport);
  const [position, setPosition] = useState(() => ({
    x: clamp(viewport.width - SIZE - 24, viewport.width - SIZE - GAP),
    y: clamp(viewport.height - SIZE - (viewport.width < 768 ? 156 : 24), viewport.height - SIZE - GAP),
  }));
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const drag = useRef(null);
  const suppressClick = useRef(false);
  const request = useRef(null);
  const launcher = useRef(null);
  const input = useRef(null);
  const transcript = useRef(null);

  useEffect(() => {
    const resize = () => {
      const { width, height, top } = readViewport();
      setViewport({ width, height, top });
      setPosition((previous) => ({
        x: clamp(previous.x, width - SIZE - GAP),
        y: clamp(previous.y, height - SIZE - GAP),
      }));
    };
    resize();
    window.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('resize', resize);
    window.visualViewport?.addEventListener('scroll', resize);
    return () => {
      window.removeEventListener('resize', resize);
      window.visualViewport?.removeEventListener('resize', resize);
      window.visualViewport?.removeEventListener('scroll', resize);
      request.current?.abort();
    };
  }, []);

  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => {
    if (open && transcript.current) transcript.current.scrollTop = transcript.current.scrollHeight;
  }, [open, messages, pending, error]);

  const close = () => { setOpen(false); launcher.current?.focus(); };
  const send = async (value) => {
    const question = value.trim();
    if (!question || question.length > 1000 || request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setMessages((previous) => [...previous, { role: 'user', text: question }]);
    setDraft('');
    setError('');
    setPending(true);
    try {
      const answer = await chatbotApi.sendMessage(question, controller.signal);
      if (!controller.signal.aborted) setMessages((previous) => [...previous, { role: 'assistant', text: answer }]);
    } catch (failure) {
      if (!controller.signal.aborted) {
        setError(failure.response?.data?.message || t('Không thể kết nối chatbot. Vui lòng thử lại.'));
        setDraft((current) => current || question);
      }
    } finally {
      if (!controller.signal.aborted) { request.current = null; setPending(false); }
    }
  };

  const move = (event) => {
    const current = drag.current;
    if (!current || current.id !== event.pointerId) return;
    const dx = event.clientX - current.startX;
    const dy = event.clientY - current.startY;
    if (Math.hypot(dx, dy) > 5) current.moved = true;
    if (current.moved) setPosition({ x: clamp(current.x + dx, viewport.width - SIZE - GAP), y: clamp(current.y + dy, viewport.height - SIZE - GAP) });
  };
  const endDrag = (event) => {
    if (drag.current?.id !== event.pointerId) return;
    suppressClick.current = drag.current.moved || event.type === 'pointercancel';
    drag.current = null;
  };
  const panelWidth = Math.min(380, viewport.width - GAP * 2);
  const panelHeight = Math.min(520, viewport.height - GAP * 2);
  const panelLeft = clamp(position.x + SIZE - panelWidth, viewport.width - panelWidth - GAP);
  const panelTop = clamp(position.y - panelHeight - GAP, viewport.height - panelHeight - GAP);

  return <>
    {open && <section id="student-chatbot-panel" role="dialog" aria-labelledby="student-chatbot-title"
      onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); close(); } }}
      style={{ left: panelLeft, top: panelTop + viewport.top, width: panelWidth, height: panelHeight }}
      className="fixed z-40 flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
      <header className="flex shrink-0 items-center gap-3 bg-blue-900 px-4 py-3 text-white">
        <span className="rounded-xl bg-white/15 p-2"><Bot className="h-5 w-5" aria-hidden="true" /></span>
        <div className="min-w-0 flex-1"><h2 id="student-chatbot-title" className="text-sm font-bold">{t('Trợ lý KTX AI')}</h2><p className="mt-0.5 text-xs text-blue-100">{t('Hỗ trợ sinh viên')}</p></div>
        <button type="button" onClick={close} aria-label={t('Thu nhỏ trò chuyện')} className="rounded-lg p-2 hover:bg-white/15 focus-visible:outline focus-visible:outline-2"><Minus className="h-5 w-5" /></button>
      </header>
      <div ref={transcript} role="log" aria-label={t('Nội dung trò chuyện')} aria-live="polite" aria-relevant="additions" className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain bg-slate-50 p-4">
        <div className="rounded-2xl rounded-tl-sm border border-slate-100 bg-white p-3 text-sm leading-relaxed text-slate-700">
          <p className="mb-1 flex items-center gap-1.5 font-semibold text-blue-900"><Sparkles className="h-4 w-4" aria-hidden="true" />{t('Xin chào! Tôi là trợ lý KTX.')}</p>
          <p>{t('Bạn cần hỗ trợ về phòng ở, hóa đơn hay nội quy ký túc xá?')}</p>
        </div>
        {messages.length === 0 && <div className="flex flex-wrap gap-2">{suggestions.map((question) => <button type="button" key={question} onClick={() => send(question)} className="rounded-xl border border-blue-100 bg-white px-3 py-2 text-left text-xs text-blue-800 hover:border-blue-300 hover:bg-blue-50">{t(question)}</button>)}</div>}
        {messages.map((message, index) => <div key={index} className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}>
          <div className={`max-w-[90%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2.5 text-sm leading-relaxed ${message.role === 'user' ? 'rounded-tr-sm bg-blue-800 text-white' : 'rounded-tl-sm border border-slate-100 bg-white text-slate-700'}`}>
            <span className="sr-only">{message.role === 'user' ? t('Bạn') : t('Trợ lý KTX AI')}: </span>{message.text}
          </div>
        </div>)}
        {pending && <p role="status" className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />{t('Đang tìm câu trả lời...')}</p>}
        {error && <p role="alert" className="rounded-xl border border-red-100 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      </div>
      <form className="shrink-0 border-t bg-white p-3" onSubmit={(event) => { event.preventDefault(); send(draft); }}>
        <div className="flex items-end gap-2 rounded-xl border border-slate-200 p-2 focus-within:border-blue-500 focus-within:ring-1 focus-within:ring-blue-500">
          <textarea ref={input} rows={2} maxLength={1000} value={draft} onChange={(event) => setDraft(event.target.value)} aria-label={t('Câu hỏi cho chatbot')} placeholder={t('Nhập câu hỏi của bạn...')}
            onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); send(draft); } }}
            className="min-w-0 flex-1 resize-none border-0 bg-transparent px-1 text-sm text-slate-800 outline-none" />
          <button type="submit" disabled={pending || !draft.trim()} aria-label={t('Gửi câu hỏi')} className="rounded-lg bg-blue-800 p-2.5 text-white hover:bg-blue-900 disabled:cursor-not-allowed disabled:opacity-40"><Send className="h-4 w-4" /></button>
        </div>
        <div className="mt-2 flex justify-between gap-2 text-[10px] text-slate-500"><span>{t('AI có thể nhầm lẫn. Hãy kiểm tra thông tin quan trọng.')}</span><span className="shrink-0">{draft.length}/1000</span></div>
      </form>
    </section>}
    <button ref={launcher} type="button" aria-label={t(open ? 'Thu nhỏ trò chuyện' : 'Mở trợ lý KTX AI')} aria-expanded={open} aria-controls="student-chatbot-panel"
      title={t('Nhấn để trò chuyện. Kéo hoặc dùng phím mũi tên để di chuyển.')}
      style={{ left: position.x, top: position.y + viewport.top, touchAction: 'none', width: SIZE, height: SIZE }}
      className={`fixed ${open ? 'z-30' : 'z-40'} flex select-none flex-col items-center justify-center rounded-full bg-blue-800 text-white shadow-lg shadow-blue-900/25 ring-4 ring-white hover:bg-blue-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-600 active:cursor-grabbing`}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0) return;
        suppressClick.current = false;
        drag.current = { id: event.pointerId, startX: event.clientX, startY: event.clientY, ...position, moved: false };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={move} onPointerUp={endDrag} onPointerCancel={endDrag} onLostPointerCapture={endDrag}
      onClick={() => { if (suppressClick.current) { suppressClick.current = false; return; } setOpen((previous) => !previous); }}
      onKeyDown={(event) => {
        const steps = { ArrowLeft: [-20, 0], ArrowRight: [20, 0], ArrowUp: [0, -20], ArrowDown: [0, 20] };
        if (!steps[event.key]) return;
        event.preventDefault();
        const [dx, dy] = steps[event.key];
        setPosition((previous) => ({ x: clamp(previous.x + dx, viewport.width - SIZE - GAP), y: clamp(previous.y + dy, viewport.height - SIZE - GAP) }));
      }}
    ><Bot className="h-6 w-6" aria-hidden="true" /><GripHorizontal className="h-3 w-3 text-blue-200" aria-hidden="true" /></button>
  </>;
}
