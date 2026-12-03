"use client";

import api from "@/lib/api";

export async function handleLike(postId: string, token: string, wasLiked: boolean) {
  const url = "posts/" + postId + "/like";
  const config = { headers: { Authorization: "Bearer " + token } };

  try {
    if (wasLiked) await api.delete(url, config);
    else await api.post(url, {}, config);
    return true;
  } catch (error) {
    console.error("Erro ao atualizar curtida:", error);
    return false;
  }
}
