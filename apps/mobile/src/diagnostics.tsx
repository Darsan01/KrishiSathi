import React, { useState } from "react";
import { Body, Card, Chip, ChipRow, ErrorBox, Notice, SectionTitle, SoftButton } from "./components";
import { API_CONFIG, useApp, type ConnectionResult } from "./context";

/** Connection diagnostics: real /health test, never a fake success. */
export function ConnectionDiagnostics() {
  const { t, testConnection } = useApp();
  const [result, setResult] = useState<ConnectionResult | null>(null);
  const [busy, setBusy] = useState(false);

  async function run() {
    setBusy(true);
    try { setResult(await testConnection()); } finally { setBusy(false); }
  }

  return (
    <Card>
      <SectionTitle>{t("settings.diagnostics")}</SectionTitle>
      <Body muted>{API_CONFIG.url}</Body>
      {API_CONFIG.warning ? <ErrorBox message={t(API_CONFIG.warning)} /> : null}
      {result ? (
        result.ok ? (
          <Notice message={`${t("common.connected")} · ${result.responseMs ?? 0}ms${result.database ? ` · DB: ${result.database}` : ""}`} />
        ) : (
          <ErrorBox message={t(result.messageKey)} />
        )
      ) : null}
      <ChipRow>
        <Chip label={API_CONFIG.valid ? t("common.connected") : t("common.api_not_configured")} tone={API_CONFIG.valid ? "primary" : "danger"} />
      </ChipRow>
      <SoftButton label={busy ? t("common.loading") : t("settings.test_connection")} onPress={run} />
    </Card>
  );
}
