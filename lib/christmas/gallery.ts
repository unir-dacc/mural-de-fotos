import api from "@/lib/api";

type Post = {
  id: string;
  caption: string | null;
  public: boolean;
  Media?: { imageUrl: string; isVideo: boolean; order: number }[];
};

export async function fetchHangingPhotos(signal: AbortSignal) {
  // Use the existing anonymous feed and additionally require an explicit public flag.
  const { data } = await api.get<{ data?: Post[] }>("/posts", {
    params: { limit: 16, orderBy: "createdAt", order: "desc", page: 1 },
    signal,
  });
  return (data.data ?? []).flatMap((post) => {
    if (!post.public) return [];
    const cover = post.Media?.find(({ order }) => order === 1) ?? post.Media?.[0];
    if (!cover || cover.isVideo || !/^https?:\/\//i.test(cover.imageUrl)) return [];
    return [{ id: post.id, title: post.caption?.trim() || "Publicação do mural", src: cover.imageUrl }];
  }).slice(0, 4);
}
