import React, { useState } from "react";
import { Body, Card, Chip, ChipRow, Empty, ErrorBox, Field, Notice, PrimaryButton, Screen, SectionTitle } from "../src/components";
import { useApp } from "../src/context";

interface Citation { title?: string; source?: string; url?: string }
interface AskResponse {
  answer?: string;
  citations?: Array<string | Citation>;
  confidence?: number | string | null;
  message_key?: string;
  status?: string;
}

export default function AssistantScreen() {
  const { t, api, locale } = useApp();
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<AskResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function ask() {
    if (!question.trim()) { setError(t("common.required")); return; }
    setBusy(true); setError(null);
    try {
      const res = await api.raw<AskResponse>("/assistant/ask", {
        method: "POST",
        body: JSON.stringify({ question: question.trim(), locale }),
      });
      setResult(res);
    } catch {
      setError(t("common.api_unreachable"));
    } finally { setBusy(false); }
  }

  return (
    <Screen title={t("assistant.title")}>
      <Notice message={t("assistant.empty")} />
      <Card>
        <Field label={t("assistant.title")} value={question} onChangeText={setQuestion}
          placeholder={t("assistant.placeholder")} multiline />
        <PrimaryButton label={t("common.send")} onPress={ask} busy={busy} />
      </Card>
      {error ? <ErrorBox message={error} onRetry={ask} /> : null}
      {result ? (
        <Card>
          <SectionTitle>{t("assistant.title")}</SectionTitle>
          {result.answer ? <Body>{result.answer}</Body>
            : <Body muted>{result.message_key ? t(result.message_key) : t("assistant.not_configured")}</Body>}
          {result.confidence != null ? (
            <ChipRow><Chip label={`${t("scan.confidence")}: ${result.confidence}`} /></ChipRow>
          ) : null}
          {result.citations && result.citations.length > 0 ? (
            <>
              <SectionTitle>{t("soil.sources")}</SectionTitle>
              {result.citations.map((c, i) => (
                <Body key={i} muted>
                  {typeof c === "string" ? c : [c.title, c.source, c.url].filter(Boolean).join(" — ")}
                </Body>
              ))}
            </>
          ) : null}
        </Card>
      ) : (
        <Empty message={t("assistant.empty")} />
      )}
    </Screen>
  );
}
