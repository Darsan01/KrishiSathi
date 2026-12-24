import { useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import type { ExpertRequest } from "@chiya/shared-types";
import { Body, Card, Chip, ChipRow, Empty, ErrorBox, Field, Loading, Notice, PrimaryButton, Screen, SectionTitle, SoftButton } from "../src/components";
import { useApp } from "../src/context";

function asArray<T>(data: unknown, keys: string[]): T[] {
  if (Array.isArray(data)) return data as T[];
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    for (const key of keys) if (Array.isArray(obj[key])) return obj[key] as T[];
  }
  return [];
}

export default function ExpertScreen() {
  const { t, api, user } = useApp();
  const isExpert = !!user && ["agricultural_expert", "agricultural_administrator",
    "platform_administrator"].includes(user.role);
  const [replyDraft, setReplyDraft] = useState<Record<string, string>>({});
  const [requests, setRequests] = useState<ExpertRequest[]>([]);
  const [topic, setTopic] = useState("");
  const [description, setDescription] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      setRequests(asArray<ExpertRequest>(
        await api.raw<unknown>("/expert-requests"), ["requests", "items"]));
    } catch {
      setError(t("common.api_unreachable"));
    } finally { setLoading(false); }
  }, [api, t]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  async function submit() {
    if (!description.trim()) { setError(t("common.required")); return; }
    setBusy(true); setError(null);
    try {
      await api.createExpertRequest({ topic: topic.trim() || undefined, description: description.trim() });
      setTopic(""); setDescription("");
      setMessage(t("expert.submitted"));
      await load();
    } catch { setError(t("common.error")); } finally { setBusy(false); }
  }

  async function saveReply(request: ExpertRequest) {
    const reply = (replyDraft[request.id] ?? "").trim();
    if (!reply) { setError(t("common.required")); return; }
    setBusy(true); setError(null);
    try {
      await api.raw(`/expert-requests/${request.id}`, {
        method: "PATCH", body: JSON.stringify({ reply, status: "answered" }),
      });
      setReplyDraft({ ...replyDraft, [request.id]: "" });
      setMessage(t("common.success_saved"));
      await load();
    } catch { setError(t("common.error")); } finally { setBusy(false); }
  }

  async function setStatus(request: ExpertRequest, status: string) {
    try {
      await api.raw(`/expert-requests/${request.id}`, {
        method: "PATCH", body: JSON.stringify({ status }),
      });
      await load();
    } catch { setError(t("common.error")); }
  }

  async function cancel(request: ExpertRequest) {
    try {
      await api.raw(`/expert-requests/${request.id}`, {
        method: "PATCH", body: JSON.stringify({ status: "cancelled" }),
      });
      await load();
    } catch { setError(t("common.error")); }
  }

  return (
    <Screen title={t("expert.title")} refreshing={loading} onRefresh={load}>
      {message ? <Notice message={message} /> : null}
      <Card>
        <SectionTitle>{t("expert.request")}</SectionTitle>
        <Field label={t("expert.topic")} value={topic} onChangeText={setTopic} />
        <Field label={t("expert.describe")} value={description} onChangeText={setDescription} multiline />
        <PrimaryButton label={t("expert.request")} onPress={submit} busy={busy} />
      </Card>
      <SectionTitle>{isExpert ? t("expert.title") : t("expert.my_requests")}</SectionTitle>
      {loading && requests.length === 0 ? <Loading /> : null}
      {error ? <ErrorBox message={error} onRetry={load} /> : null}
      {!loading && requests.length === 0 ? <Empty message={t("expert.empty")} /> : null}
      {[...requests].sort((a, b) =>
        (a.status === "open" ? 0 : 1) - (b.status === "open" ? 0 : 1)).map((request) => (
        <Card key={request.id}>
          {request.topic ? <SectionTitle>{request.topic}</SectionTitle> : null}
          <Body>{request.description}</Body>
          <ChipRow>
            {request.status ? <Chip label={`${t("common.status")}: ${request.status}`} /> : null}
          </ChipRow>
          {request.created_at ? <Body muted>{new Date(request.created_at).toLocaleString()}</Body> : null}
          {request.reply || request.expert_reply ? (
            <Body>{`${t("expert.reply")}: ${request.reply ?? request.expert_reply}`}</Body>
          ) : null}
          {isExpert ? (
            <>
              <Field label={t("expert.reply")} value={replyDraft[request.id] ?? ""}
                onChangeText={(v) => setReplyDraft({ ...replyDraft, [request.id]: v })}
                placeholder={t("expert.reply_placeholder")} multiline />
              <PrimaryButton label={t("expert.save_reply")} busy={busy}
                onPress={() => saveReply(request)} />
              <ChipRow>
                <Chip label={t("expert.status_in_progress")}
                  onPress={() => setStatus(request, "in_progress")} />
                <Chip label={t("expert.status_closed")}
                  onPress={() => setStatus(request, "closed")} />
              </ChipRow>
            </>
          ) : null}
          {!isExpert && request.status && !["cancelled", "closed", "resolved"].includes(request.status) ? (
            <SoftButton label={t("common.cancel")} onPress={() => cancel(request)} />
          ) : null}
        </Card>
      ))}
    </Screen>
  );
}
