import { useTranslation } from "react-i18next";
import { ShieldX } from "lucide-react";
import { Badge } from "~/components/ui/badge";
import {
  useGetAssistantConversationQuery,
  type AssistantConversationView,
} from "~/stores/apis/admin/knowledge";

interface AssistantReplyPreviewProps {
  conversation: AssistantConversationView;
  onOpen?: () => void;
}

/** Hiển thị câu trả lời gần nhất của chatbot ngay trong bảng; tự fallback gọi chi tiết nếu API danh sách chưa trả `lastAnswer`. */
export function AssistantReplyPreview({
  conversation,
  onOpen,
}: AssistantReplyPreviewProps) {
  const { t } = useTranslation();
  const hasInlineField = conversation.lastAnswer !== undefined;
  const { data, isFetching } = useGetAssistantConversationQuery(conversation.id, {
    skip: hasInlineField,
  });

  const messages = data?.data?.messages ?? [];
  const lastAssistantMsg = [...messages].reverse().find((m) => m.role === "ASSISTANT");
  const answerText = hasInlineField
    ? conversation.lastAnswer
    : lastAssistantMsg?.content ?? null;
  const refused = hasInlineField
    ? Boolean(conversation.lastAnswerRefused)
    : Boolean(lastAssistantMsg?.refused);

  if (!hasInlineField && isFetching && !lastAssistantMsg) {
    return (
      <span className="text-xs text-muted-foreground italic">
        {t("common.loadingEllipsis")}
      </span>
    );
  }

  if (!answerText?.trim()) {
    return (
      <span className="text-xs text-muted-foreground italic">
        {t("admin.users.activity.noAssistantReply")}
      </span>
    );
  }

  const content = (
    <div className="space-y-1 max-w-[380px] text-left">
      <p className="line-clamp-2 text-xs text-foreground leading-relaxed">
        {answerText.trim()}
      </p>
      {refused && (
        <Badge
          variant="outline"
          className="h-4 border-amber-300 bg-amber-50 px-1.5 text-[10px] font-medium text-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
        >
          <ShieldX className="mr-1 h-2.5 w-2.5" />
          {t("admin.knowledge.conversations.refusedBadge")}
        </Badge>
      )}
    </div>
  );

  if (!onOpen) return content;

  return (
    <button
      type="button"
      onClick={onOpen}
      className="text-left hover:opacity-80 cursor-pointer transition-opacity"
      title={t("admin.knowledge.conversations.view")}
    >
      {content}
    </button>
  );
}
