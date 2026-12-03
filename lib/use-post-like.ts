"use client";

import { useEffect, useState, type MouseEvent } from "react";
import api from "@/lib/api";
import { handleLike } from "@/lib/handleLike";
import { celebrateLike, likeOrigin } from "@/components/christmas/effects/globe-events";

const pending = new Set<string>();
const updateEvent = "mural:post-like";

type LikeState = { liked: boolean | null; count: number };

export function usePostLike(postId: string, count: number, knownLiked: boolean | null, token: string | null) {
  const [confirmed, setConfirmed] = useState<(LikeState & { id: string; token: string | null }) | null>(null);
  const [busy, setBusy] = useState(false);
  const state = confirmed?.id === postId && confirmed.token === token ? confirmed : { liked: knownLiked, count };

  useEffect(() => {
    const update = (event: Event) => {
      const detail = (event as CustomEvent<LikeState & { id: string; token: string }>).detail;
      if (detail.id === postId && detail.token === token) setConfirmed(detail);
    };
    window.addEventListener(updateEvent, update);
    return () => window.removeEventListener(updateEvent, update);
  }, [postId, token]);

  async function toggle(event: MouseEvent<HTMLButtonElement>) {
    if (!token || pending.has(postId)) return;
    const origin = likeOrigin(event);
    const path = window.location.pathname + window.location.search;
    pending.add(postId);
    setBusy(true);
    try {
      // Cards have no initial liked state. Read it only when the visitor acts.
      const liked = state.liked ?? Boolean((await api.get(`posts/${postId}/liked`, {
        headers: { Authorization: `Bearer ${token}`, accept: "*/*" },
      })).data);
      if (!await handleLike(postId, token, liked)) return;
      const next = { id: postId, token, liked: !liked, count: Math.max(0, state.count + (liked ? -1 : 1)) };
      setConfirmed(next);
      window.dispatchEvent(new CustomEvent(updateEvent, { detail: next }));
      if (next.liked && path === window.location.pathname + window.location.search) celebrateLike(origin);
    } catch (error) {
      console.error("Erro ao consultar curtida:", error);
    } finally {
      pending.delete(postId);
      setBusy(false);
    }
  }

  return { ...state, busy, toggle };
}
