import { useRouter } from "expo-router";
import React, { useState } from "react";
import { Body, Card, ErrorBox, Field, Notice, PrimaryButton, Screen, SoftButton } from "../src/components";
import { useApp } from "../src/context";

export default function LoginScreen() {
  const { t, login } = useApp();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!email.trim() || !password) {
      setError(t("common.required"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
      router.replace("/");
    } catch {
      setError(t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title={t("app.name")}>
      <Body muted>{t("app.tagline")}</Body>
      <Notice message={t("auth.welcome")} />
      {error ? <ErrorBox message={error} /> : null}
      <Card>
        <Field
          label={t("auth.email")}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
        />
        <Field
          label={t("auth.password")}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="password"
        />
        <PrimaryButton label={t("auth.login")} onPress={submit} busy={busy} />
        <SoftButton label={t("auth.register")} onPress={() => router.push("/register")} />
      </Card>
    </Screen>
  );
}
