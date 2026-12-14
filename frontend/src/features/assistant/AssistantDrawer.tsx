import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useMutation } from '@tanstack/react-query';
import { X, ArrowUp, Cpu, ArrowRight, RotateCcw, Square } from 'lucide-react';
import { apiRequest, ApiClientError } from '../../lib/api-client';
import { formatVnd } from '../../lib/format';
import type { ActionableChatResponse, BuildSnapshot, ProposedChangeCard } from '../../lib/types';
import { useAppStore } from '../../stores/app-store';
import { Button } from '@/components/ui/button';

interface ChatMessageItem {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  proposals?: ProposedChangeCard[];
  routeTag?: string;
}

const STARTER_PROMPTS = [
  'Tư vấn bộ PC chơi game 2K tầm 25 triệu',
  'Cần cấu hình làm đồ họa & AI chạy êm',
];

const INITIAL_WELCOME: ChatMessageItem = {
  id: 'welcome',
  sender: 'assistant',
  text: 'Xin chào! Chọn gợi ý nhanh bên dưới hoặc hỏi trực tiếp về cấu hình bạn đang xem.',
};

export function AssistantDrawer({ docked = false }: { docked?: boolean }) {
  const {
    setChatOpen,
    activeBuildId,
    user,
    recentBuilds,
    setRecentBuilds,
    setActiveBuild,
    setAuthModalOpen,
    showToast,
  } = useAppStore();

  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [inputText, setInputText] = useState('');
  const [messages, setMessages] = useState<ChatMessageItem[]>([INITIAL_WELCOME]);

  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`;
  }, [inputText]);

  const chatMutation = useMutation({
    mutationFn: (payload: { message: string; actionType?: string; actionParams?: Record<string, unknown> }) =>
      apiRequest<ActionableChatResponse>('/assistant/chat', {
        method: 'POST',
        body: JSON.stringify({
          ...(conversationId ? { conversationId } : {}),
          ...(activeBuildId ? { activeBuildId } : {}),
          ...payload,
        }),
      }),
    onSuccess: (res) => {
      setConversationId(res.conversationId);
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          sender: 'assistant',
          text: res.replyText,
          proposals: res.proposals,
          routeTag: res.llmCallsCount === 0 ? 'Xử lý tức thì' : 'Phân tích cấu hình',
        },
      ]);
    },
    onError: (err) => {
      setMessages((prev) => [
        ...prev,
        {
          id: crypto.randomUUID(),
          sender: 'assistant',
          text: err instanceof ApiClientError ? err.message : 'Không thể phản hồi lúc này, vui lòng thử lại.',
        },
      ]);
    },
  });

  const applyProposalMutation = useMutation({
    mutationFn: (card: ProposedChangeCard) => {
      if (!activeBuildId || !card.targetSlot || !card.replacementComponentId) {
        throw new Error('Thiếu thông tin thay thế');
      }
      return apiRequest<BuildSnapshot>(`/builds/${activeBuildId}/apply-proposal`, {
        method: 'POST',
        body: JSON.stringify({
          slot: card.targetSlot,
          componentId: card.replacementComponentId,
          confirmationToken: card.confirmationToken,
        }),
      });
    },
    onSuccess: (newBuild) => {
      setRecentBuilds([newBuild, ...recentBuilds]);
      setActiveBuild(newBuild.id);
      showToast('Đã áp dụng thay đổi và tạo phiên bản cấu hình mới');
    },
    onError: (err) => {
      showToast(err instanceof ApiClientError ? err.message : 'Không thể áp dụng thay đổi');
    },
  });

  function sendMessage(text: string, actionType?: string, actionParams?: Record<string, unknown>) {
    if (!text.trim() || chatMutation.isPending) return;
    setMessages((prev) => [...prev, { id: crypto.randomUUID(), sender: 'user', text }]);
    chatMutation.mutate({ message: text, actionType, actionParams });
  }

  function submitCurrentInput() {
    const val = inputText.trim();
    if (!val || chatMutation.isPending) return;
    setInputText('');
    sendMessage(val);
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    submitCurrentInput();
  }

  function handleTextareaKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submitCurrentInput();
    }
  }

  function resetConversation() {
    setConversationId(undefined);
    setMessages([INITIAL_WELCOME]);
  }

  return (
    <aside className="ai-drawer" aria-label="Trợ lý AI cấu hình">
      {/* Calm Copilot Header */}
      <div className="flex items-center justify-between border-b border-border bg-secondary px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-card text-[var(--accent-text)]">
            <Cpu size={16} aria-hidden="true" />
          </span>
          <div>
            <div className="text-[13.5px] font-semibold text-foreground">Trợ lý Cấu hình PC</div>
            <div className="text-[11.5px] text-muted-foreground">
              {activeBuildId ? 'Đang gắn với cấu hình hiện tại' : 'Đối chiếu kho & 7 quy tắc'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={resetConversation}
            title="Làm mới hội thoại"
            aria-label="Làm mới hội thoại"
          >
            <RotateCcw size={14} aria-hidden="true" />
          </Button>
          {!docked && (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              onClick={() => setChatOpen(false)}
              aria-label="Đóng trợ lý"
            >
              <X size={16} aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      {/* Chat Stream */}
      <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3.5">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`max-w-[92%] rounded-xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
              m.sender === 'user'
                ? 'self-end bg-primary font-medium text-primary-foreground'
                : 'self-start border border-border bg-secondary text-foreground'
            }`}
          >
            {m.routeTag && (
              <div className="mb-1 inline-flex rounded-md bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-text)]">
                {m.routeTag}
              </div>
            )}
            <div className="whitespace-pre-wrap">{m.text}</div>
            {m.proposals &&
              m.proposals.map((p, idx) => (
                <div
                  key={idx}
                  className="mt-2.5 rounded-xl border border-input bg-card p-3 text-card-foreground"
                >
                  <div className="text-[12.5px] font-semibold text-[var(--accent-text)]">{p.title}</div>
                  <div className="mt-1 text-xs text-muted-foreground">{p.summary}</div>
                  <div className="mt-1.5 mb-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                    <span>
                      Giá mới:{' '}
                      <strong className="mono text-foreground">{formatVnd(p.newTotalPriceVnd)}</strong>
                    </span>
                    <span className="mono text-muted-foreground">
                      ({p.priceDeltaVnd >= 0 ? '+' : '−'}
                      {formatVnd(Math.abs(p.priceDeltaVnd))})
                    </span>
                    {p.newOverallScore !== undefined && (
                      <span>
                        Điểm: <strong className="mono text-[var(--ok)]">{p.newOverallScore}/100</strong>
                      </span>
                    )}
                  </div>
                  {p.targetSlot && p.replacementComponentId && (
                    <Button
                      type="button"
                      size="sm"
                      className="w-full text-xs"
                      disabled={applyProposalMutation.isPending}
                      onClick={() => {
                        if (!user) {
                          setAuthModalOpen(true);
                          return;
                        }
                        applyProposalMutation.mutate(p);
                      }}
                    >
                      <span>Xác nhận áp dụng thay đổi</span>
                      <ArrowRight size={13} aria-hidden="true" />
                    </Button>
                  )}
                </div>
              ))}
          </div>
        ))}

        {chatMutation.isPending && (
          <div
            className="rounded-xl border border-border bg-secondary px-3 py-2.5 text-xs text-muted-foreground"
            role="status"
            aria-busy="true"
          >
            Đang kiểm tra tương thích R1–R7 và đối chiếu tồn kho...
          </div>
        )}
      </div>

      {/* Quick Context Prompts */}
      <div className="flex flex-wrap gap-1.5 border-t border-border bg-secondary/50 px-3 py-2.5">
        {activeBuildId ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="xs"
              className="h-7 rounded-md px-2.5 text-[11.5px]"
              onClick={() => sendMessage('Kiểm tra lại giá mới nhất', 'REVALIDATE_BUILD')}
            >
              Kiểm tra lại giá
            </Button>
            <Button
              type="button"
              variant="outline"
              size="xs"
              className="h-7 rounded-md px-2.5 text-[11.5px]"
              onClick={() =>
                sendMessage('Tìm card đồ họa thay thế', 'FIND_REPLACEMENTS', { targetSlot: 'GPU' })
              }
            >
              Đổi card đồ họa
            </Button>
            <Button
              type="button"
              variant="outline"
              size="xs"
              className="h-7 rounded-md px-2.5 text-[11.5px]"
              onClick={() => sendMessage('Tối ưu vận hành êm ái', 'REOPTIMIZE_MIN_NOISE')}
            >
              Giảm độ ồn
            </Button>
          </>
        ) : (
          STARTER_PROMPTS.map((prompt) => (
            <Button
              key={prompt}
              type="button"
              variant="outline"
              size="xs"
              className="h-auto rounded-md px-2.5 py-1 text-left text-[11.5px] whitespace-normal"
              onClick={() => sendMessage(prompt)}
            >
              {prompt}
            </Button>
          ))
        )}
      </div>

      {/* Calm Auto-Growing Composer (Zero conic glow slop) */}
      <form onSubmit={handleFormSubmit} className="border-t border-border bg-card p-3">
        <div
          className="rounded-xl border border-input bg-background px-3 py-2.5 transition-colors focus-within:border-ring"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              e.preventDefault();
              textareaRef.current?.focus({ preventScroll: true });
            }
          }}
        >
          <textarea
            id="assistant-prompt"
            name="assistantPrompt"
            ref={textareaRef}
            rows={1}
            className="w-full resize-none border-0 bg-transparent p-0 text-[13px] leading-relaxed text-foreground placeholder:text-muted-foreground focus:outline-none"
            aria-label="Hỏi trợ lý về cấu hình"
            placeholder="Hỏi trợ lý về cấu hình..."
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleTextareaKeyDown}
          />
          <div className="mt-2 flex items-center justify-between gap-2 pt-1">
            <span className="text-[11px] text-muted-foreground">
              {chatMutation.isPending ? 'Đang xử lý...' : 'Enter để gửi · Shift+Enter xuống dòng'}
            </span>
            <Button
              type="submit"
              size="icon-sm"
              aria-label="Gửi tin nhắn"
              disabled={chatMutation.isPending || !inputText.trim()}
              className="rounded-lg"
            >
              {chatMutation.isPending ? (
                <Square size={12} fill="currentColor" aria-hidden="true" />
              ) : (
                <ArrowUp size={15} aria-hidden="true" />
              )}
            </Button>
          </div>
        </div>
      </form>
    </aside>
  );
}
