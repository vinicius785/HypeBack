/**
 * Conexão socket.io em tempo real de uma live — namespace `/community/live`.
 *
 * Mesmo canal usado pelo app (chat/curtidas/viewers); o backoffice pluga para o
 * criador acompanhar a própria live. Auth via Bearer no handshake, igual ao
 * `use-payment-socket`. Em prod o nginx roteia `/socket.io/*`.
 *
 * Protocolo (ver hypeapp-api/docs/backoffice-community-lives.md §8):
 *  - cliente → `join_live { liveId }`, `leave_live`
 *  - servidor → evento único `frame` com `{ type, data }`:
 *      type `comment`      → novo comentário
 *      type `like_burst`   → `{ likes_count }`
 *      type `viewer_count` → `{ views_count }`
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { io, type Socket } from "socket.io-client";

import { getAuthToken } from "@/lib/utils/api";
import type { LiveChatAttachment, LiveComment, LivePollDto } from "@/shared/types";

type LiveFrame =
  | { type: "comment"; data: LiveComment }
  | { type: "like_burst"; data: { likes_count: number } }
  | { type: "viewer_count"; data: { views_count: number } }
  | { type: "poll"; data: LivePollDto }
  | { type: "poll_closed"; data: LivePollDto };

interface UseLiveSocketOptions {
  liveId: string | null | undefined;
  enabled?: boolean;
  onComment?: (comment: LiveComment) => void;
  onLikeBurst?: (likesCount: number) => void;
  onViewerCount?: (viewsCount: number) => void;
  /** Enquete aberta ou com a contagem atualizada (no máximo 1 por segundo). */
  onPoll?: (poll: LivePollDto) => void;
  /** Resultado final da enquete (fechada à mão, por tempo ou ao fim da live). */
  onPollClosed?: (poll: LivePollDto) => void;
  onError?: (message: string) => void;
}

function getSocketBaseUrl(): string {
  const serverUrl = import.meta.env.VITE_SERVER_URL as string;
  return serverUrl.replace(/\/api\/backoffice\/?$/, "");
}

export function useLiveSocket({
  liveId,
  enabled = true,
  onComment,
  onLikeBurst,
  onViewerCount,
  onPoll,
  onPollClosed,
  onError,
}: UseLiveSocketOptions) {
  const socketRef = useRef<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  // Refs evitam reconectar quando só a identidade dos callbacks muda.
  const handlers = useRef({ onComment, onLikeBurst, onViewerCount, onPoll, onPollClosed, onError });
  useEffect(() => {
    handlers.current = { onComment, onLikeBurst, onViewerCount, onPoll, onPollClosed, onError };
  }, [onComment, onLikeBurst, onViewerCount, onPoll, onPollClosed, onError]);

  useEffect(() => {
    if (!enabled || !liveId) return;

    const token = getAuthToken();
    const socket: Socket = io(`${getSocketBaseUrl()}/community/live`, {
      auth: { token: `Bearer ${token}` },
      reconnectionAttempts: 5,
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      setConnected(true);
      socket.emit("join_live", { liveId });
    });
    socket.on("disconnect", () => setConnected(false));
    socket.on("error", (payload: { message?: string } | string) => {
      const message =
        typeof payload === "string"
          ? payload
          : payload?.message || "Falha no chat da live.";
      handlers.current.onError?.(message);
    });

    socket.on("frame", (frame: LiveFrame) => {
      switch (frame.type) {
        case "comment":
          handlers.current.onComment?.(frame.data);
          break;
        case "like_burst":
          handlers.current.onLikeBurst?.(frame.data.likes_count);
          break;
        case "viewer_count":
          handlers.current.onViewerCount?.(frame.data.views_count);
          break;
        case "poll":
          handlers.current.onPoll?.(frame.data);
          break;
        case "poll_closed":
          handlers.current.onPollClosed?.(frame.data);
          break;
      }
    });

    return () => {
      socket.emit("leave_live");
      socket.disconnect();
      socketRef.current = null;
      setConnected(false);
    };
  }, [liveId, enabled]);

  const sendComment = useCallback((content: string, attachment?: LiveChatAttachment): boolean => {
    const socket = socketRef.current;
    const clean = content.trim();
    // Com arquivo o texto é opcional; sem arquivo precisa ter texto.
    if (!socket?.connected || clean.length > 200 || (clean.length === 0 && !attachment)) {
      return false;
    }
    const clientMessageId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `web-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
    socket.emit("comment", {
      type: "comment",
      data: {
        ...(clean ? { content: clean } : {}),
        ...(attachment ? { attachments: [{ url: attachment.url, name: attachment.name, size: attachment.size }] } : {}),
        client_message_id: clientMessageId,
      },
    });
    return true;
  }, []);

  return { connected, sendComment };
}
