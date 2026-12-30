import { useRouter } from "expo-router";
import React, { useRef, useState } from "react";
import { TextInput } from "react-native";
import { Body, Card, Chip, ChipRow, ErrorBox, Field, Notice, PrimaryButton, Screen, SoftButton } from "../src/components";
import { authErrorKey, useApp } from "../src/context";
import { ConnectionDiagnostics } from "../src/diagnostics";

export default function LoginScreen() {
  const { t, login } = useApp();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [totp, setTotp] = useState("");
  const [needTotp, setNeedTotp] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const totpRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  async function submit() {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError(t("common.invalid_email")); return; }
    if (!password) { setError(t("common.required")); return; }
    setBusy(true); setError(null);
    try {
      await login(email.trim(), password, totp.trim() || undefined);
      router.replace("/");
    } catch (err) {
      const key = authErrorKey(err);
      if (key === "auth.totp_required") { setNeedTotp(true); setTimeout(() => totpRef.current?.focus(), 50); }
      setError(t(key));
    } finally { setBusy(false); }
  }

  return (
    <Screen title={t("app.name")}>
      <Body muted>{t("app.tagline")}</Body>
      <Notice message={t("auth.welcome")} />
      {error ? <ErrorBox message={error} /> : null}
      <Card>
        <Field label={t("auth.email")} value={email} onChangeText={setEmail} autoCapitalize="none"
          keyboardType="email-address" autoComplete="email" returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()} />
        <Field ref={passwordRef} label={t("auth.password")} value={password} onChangeText={setPassword}
          secureTextEntry={!showPassword} autoComplete="password" returnKeyType={needTotp ? "next" : "go"}
          onSubmitEditing={() => (needTotp ? totpRef.current?.focus() : submit())} />
        <ChipRow>
          <Chip label={showPassword ? t("auth.hide_password") : t("auth.show_password")}
            selected={showPassword} onPress={() => setShowPassword(!showPassword)} />
        </ChipRow>
        {needTotp ? (
          <Field ref={totpRef} label={t("auth.totp")} value={totp} onChangeText={setTotp}
            keyboardType="number-pad" autoComplete="one-time-code" returnKeyType="go" onSubmitEditing={submit} />
        ) : null}
        <PrimaryButton label={t("auth.login")} onPress={submit} busy={busy} />
        <SoftButton label={t("auth.register")} onPress={() => router.push("/register")} />
      </Card>
      <ConnectionDiagnostics />
    </Screen>
  );
}
