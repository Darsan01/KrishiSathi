import { useRouter } from "expo-router";
import React, { useState } from "react";
import type { Locale } from "@chiya/i18n";
import { Body, Card, Chip, ChipRow, ErrorBox, Field, PrimaryButton, Screen, SoftButton } from "../src/components";
import { authErrorKey, useApp } from "../src/context";
import { ConnectionDiagnostics } from "../src/diagnostics";

const LANGUAGE_NAMES: Record<Locale, string> = { en: "English", ne: "नेपाली", hi: "हिन्दी" };

export default function RegisterScreen() {
  const { t, register, locale, setLocale } = useApp();
  const router = useRouter();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [district, setDistrict] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [consent, setConsent] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    const errors: Record<string, string> = {};
    if (!firstName.trim()) errors.firstName = t("common.required");
    if (!lastName.trim()) errors.lastName = t("common.required");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) errors.email = t("common.invalid_email");
    if (password.length < 8) errors.password = t("common.password_short");
    if (confirm !== password) errors.confirm = t("auth.password_mismatch");
    if (!consent) errors.consent = t("auth.consent_required");
    setFieldErrors(errors);
    if (Object.keys(errors).length) return;
    setBusy(true); setError(null);
    try {
      // Public registration always creates a farmer (backend-enforced); auto-login on success.
      await register({
        email: email.trim(), password,
        first_name: firstName.trim(), last_name: lastName.trim(),
        phone: phone.trim() || undefined, district: district.trim() || undefined,
      });
      router.replace("/");
    } catch (err) {
      const key = authErrorKey(err);
      if (key === "auth.email_already_registered") setFieldErrors({ email: t(key) });
      setError(t(key));
    } finally { setBusy(false); }
  }

  return (
    <Screen title={t("auth.register")}>
      {error ? <ErrorBox message={error} /> : null}
      <Card>
        <Field label={t("auth.first_name")} value={firstName} onChangeText={setFirstName}
          autoComplete="given-name" returnKeyType="next" error={fieldErrors.firstName} />
        <Field label={t("auth.last_name")} value={lastName} onChangeText={setLastName}
          autoComplete="family-name" returnKeyType="next" error={fieldErrors.lastName} />
        <Field label={t("auth.email")} value={email} onChangeText={setEmail} autoCapitalize="none"
          keyboardType="email-address" autoComplete="email" returnKeyType="next" error={fieldErrors.email} />
        <Field label={t("auth.phone")} value={phone} onChangeText={setPhone}
          keyboardType="phone-pad" autoComplete="tel" returnKeyType="next" />
        <Field label={t("auth.district")} value={district} onChangeText={setDistrict} returnKeyType="next" />
        <Field label={t("auth.password")} value={password} onChangeText={setPassword}
          secureTextEntry={!showPassword} autoComplete="new-password" returnKeyType="next" error={fieldErrors.password} />
        <Field label={t("auth.confirm_password")} value={confirm} onChangeText={setConfirm}
          secureTextEntry={!showPassword} autoComplete="new-password" returnKeyType="go"
          onSubmitEditing={submit} error={fieldErrors.confirm} />
        <ChipRow>
          <Chip label={showPassword ? t("auth.hide_password") : t("auth.show_password")}
            selected={showPassword} onPress={() => setShowPassword(!showPassword)} />
        </ChipRow>
        <ChipRow>
          {(Object.keys(LANGUAGE_NAMES) as Locale[]).map((code) => (
            <Chip key={code} label={LANGUAGE_NAMES[code]} selected={locale === code}
              onPress={() => setLocale(code)} />
          ))}
        </ChipRow>
        <ChipRow>
          <Chip label={t("auth.consent")} selected={consent} onPress={() => setConsent(!consent)} />
        </ChipRow>
        {fieldErrors.consent ? <Body muted>{fieldErrors.consent}</Body> : null}
        <PrimaryButton label={t("auth.register")} onPress={submit} busy={busy} />
        <SoftButton label={t("auth.login")} onPress={() => router.replace("/login")} />
      </Card>
      <ConnectionDiagnostics />
    </Screen>
  );
}
