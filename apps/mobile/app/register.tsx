import { useRouter } from "expo-router";
import React, { useState } from "react";
import { Card, Chip, ChipRow, ErrorBox, Field, PrimaryButton, Screen, SoftButton } from "../src/components";
import { useApp } from "../src/context";
import type { Locale } from "@chiya/i18n";

// Language names are shown in their own language (proper nouns, not UI copy).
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
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!firstName.trim() || !lastName.trim() || !email.trim() || password.length < 8) {
      setError(t("common.required"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await register({
        email: email.trim(),
        password,
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        phone: phone.trim() || undefined,
        district: district.trim() || undefined,
      });
      router.replace("/");
    } catch {
      setError(t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen title={t("auth.register")}>
      {error ? <ErrorBox message={error} /> : null}
      <Card>
        <Field label={t("auth.first_name")} value={firstName} onChangeText={setFirstName} autoComplete="given-name" />
        <Field label={t("auth.last_name")} value={lastName} onChangeText={setLastName} autoComplete="family-name" />
        <Field
          label={t("auth.email")}
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          keyboardType="email-address"
          autoComplete="email"
        />
        <Field label={t("auth.phone")} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" />
        <Field label={t("auth.district")} value={district} onChangeText={setDistrict} />
        <Field
          label={t("auth.password")}
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="new-password"
        />
        <ChipRow>
          {(Object.keys(LANGUAGE_NAMES) as Locale[]).map((code) => (
            <Chip
              key={code}
              label={LANGUAGE_NAMES[code]}
              selected={locale === code}
              onPress={() => setLocale(code)}
            />
          ))}
        </ChipRow>
        <PrimaryButton label={t("auth.register")} onPress={submit} busy={busy} />
        <SoftButton label={t("auth.login")} onPress={() => router.replace("/login")} />
      </Card>
    </Screen>
  );
}
