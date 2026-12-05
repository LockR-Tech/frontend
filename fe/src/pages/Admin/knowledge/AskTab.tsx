import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Database, Loader2, MessageSquarePlus, SendHorizonal, Sparkles } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { ErrorState } from "~/components/ui/error-state";
import { Textarea } from "~/components/ui/textarea";
import {
  useAskAssistantMutation,
  type AssistantMessageView,
} from "~/stores/apis/admin/knowledge";
import { MessageBubble } from "./ConversationDetailSheet";
import { getKnowledgeErrorMessage, MAX_QUESTION_LENGTH } from "./knowledge-utils";

// `key` là message key, dịch lúc render.
const SUGGESTIONS = [
  "admin.knowledge.ask.suggestions.ordersToday",
  "admin.knowledge.ask.suggestions.overdueReports",
  "admin.knowledge.ask.suggestions.pendingRefunds",
  "admin.knowledge.ask.suggestions.pausedStations",
] as const;

/**
 * Hỏi trợ lý ngay trên web quản trị (F4-G12). Câu hỏi gửi kèm vai trò ADMIN: trợ lý đọc mọi tài liệu và
 * tra được dữ liệu toàn hệ thống (đơn, người dùng, tủ, drone, thanh toán, hoàn tiền…) bằng công cụ chỉ-đọc.
 * Mỗi lần hỏi là một hội thoại thật (xem lại ở tab "Hội thoại").
 */
export function AskTab() {
  const { t } = useTranslation();
  const [ask, { isLoading }] = useAskAssistantMutation();
  const [conversationId, setConversationId] = useState<number | null>(null);
  const [messages, setMessages] = useState<AssistantMessageView[]>([]);
  const [question, setQuestion] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [failedQuestion, setFailedQuestion] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);
  // Mã tạm âm cho câu hỏi chưa có id từ máy chủ.
  const tempId = useRef(-1);

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ behavior: "smooth", block: "end" });
  }, [messages.length, isLoading]);

  const send = async (raw: string) => {
    const text = raw.trim();
    if (!text || text.length > MAX_QUESTION_LENGTH || isLoading) return;
    setError(null);
    setFailedQuestion(null);
    setQuestion("");
    const userMessage: AssistantMessageView = {
      id: tempId.current--,
      role: "USER",
      content: text,
      refused: false,
      sources: null,
      topScore: null,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMessage]);
    try {
      const res = await ask({ conversationId, question: text, role: "ADMIN" }).unwrap();
      const answer = res.data;
      setConversationId(answer.conversationId);
      setMessages((prev) => [
        ...prev,
        {
          id: answer.messageId,
          role: "ASSISTANT",
          content: answer.answer,
          refused: answer.refused,
          sources: answer.sources,
          topScore: null,
          createdAt: answer.createdAt,
        },
      ]);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== userMessage.id));
      setFailedQuestion(text);
      setQuestion(text);
      setError(getKnowledgeErrorMessage(err, t("admin.knowledge.ask.failed")));
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    void send(question);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send(question);
    }
  };

  const startNew = () => {
    setConversationId(null);
    setMessages([]);
    setError(null);
    setFailedQuestion(null);
    setQuestion("");
  };

  const tooLong = question.trim().length > MAX_QUESTION_LENGTH;

  return (
    <Card className="flex min-h-[520px] flex-col overflow-hidden">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border/60 px-5 py-4">
        <div data-tour="knowledge-ask-intro" className="flex max-w-2xl items-start gap-3">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
            <Database className="h-4 w-4" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold">{t("admin.knowledge.ask.title")}</p>
            <p className="text-xs leading-relaxed text-muted-foreground">{t("admin.knowledge.ask.description")}</p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={startNew}
          disabled={isLoading || (messages.length === 0 && !error)}
          data-tour="knowledge-ask-new"
          className="gap-1.5"
        >
          <MessageSquarePlus className="h-4 w-4" />
          {t("admin.knowledge.ask.newConversation")}
        </Button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4" data-tour="knowledge-ask-messages">
        {messages.length === 0 && !isLoading ? (
          <div className="flex flex-col items-center gap-4 py-10 text-center">
            <Sparkles className="h-8 w-8 text-primary/70" />
            <p className="text-sm text-muted-foreground">{t("admin.knowledge.ask.empty")}</p>
            <div data-tour="knowledge-ask-suggestions" className="flex max-w-3xl flex-wrap justify-center gap-2">
              {SUGGESTIONS.map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => void send(t(key))}
                  className="rounded-full border border-border bg-muted/40 px-3 py-1.5 text-xs text-foreground transition-colors hover:border-primary/50 hover:bg-primary/5"
                >
                  {t(key)}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((message) => <MessageBubble key={message.id} message={message} />)
        )}
        {isLoading && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            {t("admin.knowledge.ask.thinking")}
          </div>
        )}
        {error && (
          <ErrorState
            variant="inline"
            title={t("admin.knowledge.ask.failed")}
            message={error}
            onRetry={failedQuestion ? () => void send(failedQuestion) : undefined}
          />
        )}
        <div ref={bottomRef} />
      </div>

      <form onSubmit={onSubmit} className="space-y-1.5 border-t border-border/60 px-5 py-4">
        <div className="flex items-end gap-2">
          <Textarea
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder={t("admin.knowledge.ask.placeholder")}
            disabled={isLoading}
            rows={2}
            data-tour="knowledge-ask-input"
            className="min-h-[60px] resize-none text-sm"
          />
          <Button
            type="submit"
            disabled={isLoading || !question.trim() || tooLong}
            data-tour="knowledge-ask-send"
            className="h-[60px] gap-1.5"
          >
            {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <SendHorizonal className="h-4 w-4" />}
            {t("admin.knowledge.ask.send")}
          </Button>
        </div>
        <p className={tooLong ? "text-xs text-destructive" : "text-[11px] text-muted-foreground"}>
          {tooLong
            ? t("admin.knowledge.ask.tooLong", { max: MAX_QUESTION_LENGTH })
            : t("admin.knowledge.ask.hint")}
        </p>
      </form>
    </Card>
  );
}
