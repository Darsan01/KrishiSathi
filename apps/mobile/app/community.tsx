import { useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import type { CommunityPost } from "@chiya/shared-types";
import { Body, Card, Chip, ChipRow, Empty, ErrorBox, Field, Loading, PrimaryButton, Screen, SectionTitle, SoftButton } from "../src/components";
import { useApp } from "../src/context";

interface Comment {
  id: string;
  author_name?: string;
  body?: string;
  content?: string;
  created_at?: string;
}

function asArray<T>(data: unknown, keys: string[]): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    for (const key of keys) if (Array.isArray(obj[key])) return obj[key] as T[];
  }
  return [];
}

export default function CommunityScreen() {
  const { t, api } = useApp();
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [comments, setComments] = useState<Record<string, Comment[]>>({});
  const [commentDraft, setCommentDraft] = useState<Record<string, string>>({});
  const [openPost, setOpenPost] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      setPosts(asArray<CommunityPost>(await api.raw<unknown>("/community"), ["posts", "items"]));
    } catch {
      setError(t("common.api_unreachable"));
    } finally { setLoading(false); }
  }, [api, t]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function createPost() {
    if (!body.trim()) { setError(t("common.required")); return; }
    setBusy(true); setError(null);
    try {
      await api.createCommunityPost({ title: title.trim() || undefined, body: body.trim() });
      setTitle(""); setBody("");
      await load();
    } catch { setError(t("common.error")); } finally { setBusy(false); }
  }

  async function like(post: CommunityPost) {
    try {
      const updated = await api.raw<CommunityPost>(`/community/posts/${post.id}/like`, { method: "POST" });
      setPosts((prev) => prev.map((p) => (p.id === post.id
        ? { ...p, likes: updated?.likes ?? (p.likes ?? 0) + 1 }
        : p)));
    } catch { setError(t("common.error")); }
  }

  async function toggleComments(post: CommunityPost) {
    if (openPost === post.id) { setOpenPost(null); return; }
    setOpenPost(post.id);
    try {
      const rows = asArray<Comment>(
        await api.raw<unknown>(`/community/posts/${post.id}/comments`), ["comments", "items"]);
      setComments((prev) => ({ ...prev, [post.id]: rows }));
    } catch { setComments((prev) => ({ ...prev, [post.id]: [] })); }
  }

  async function addComment(post: CommunityPost) {
    const text = (commentDraft[post.id] ?? "").trim();
    if (!text) return;
    try {
      await api.raw(`/community/posts/${post.id}/comments`, {
        method: "POST", body: JSON.stringify({ body: text }),
      });
      setCommentDraft((prev) => ({ ...prev, [post.id]: "" }));
      const rows = asArray<Comment>(
        await api.raw<unknown>(`/community/posts/${post.id}/comments`), ["comments", "items"]);
      setComments((prev) => ({ ...prev, [post.id]: rows }));
    } catch { setError(t("common.error")); }
  }

  return (
    <Screen title={t("community.title")} refreshing={loading} onRefresh={load}>
      <Card>
        <SectionTitle>{t("community.new_post")}</SectionTitle>
        <Field label={t("common.title_label")} value={title} onChangeText={setTitle} />
        <Field label={t("community.body")} value={body} onChangeText={setBody} multiline />
        <PrimaryButton label={t("community.post")} onPress={createPost} busy={busy} />
      </Card>
      {loading && posts.length === 0 ? <Loading /> : null}
      {error ? <ErrorBox message={error} onRetry={load} /> : null}
      {!loading && posts.length === 0 ? <Empty message={t("community.empty")} /> : null}
      {posts.map((post) => (
        <Card key={post.id}>
          {post.title ? <SectionTitle>{post.title}</SectionTitle> : null}
          <Body>{post.body ?? post.content ?? ""}</Body>
          <Body muted>
            {[post.author_name, post.created_at ? new Date(post.created_at).toLocaleDateString() : null]
              .filter(Boolean).join(" · ")}
          </Body>
          <ChipRow>
            <Chip label={`♥ ${post.likes ?? 0}`} onPress={() => like(post)} />
            <Chip label={t("common.view")} onPress={() => toggleComments(post)} />
          </ChipRow>
          {openPost === post.id ? (
            <>
              {(comments[post.id] ?? []).map((c) => (
                <Body key={c.id} muted>
                  {[c.author_name, c.body ?? c.content].filter(Boolean).join(": ")}
                </Body>
              ))}
              <Field label={t("community.body")} value={commentDraft[post.id] ?? ""}
                onChangeText={(v) => setCommentDraft((prev) => ({ ...prev, [post.id]: v }))} />
              <SoftButton label={t("common.send")} onPress={() => addComment(post)} />
            </>
          ) : null}
        </Card>
      ))}
    </Screen>
  );
}
