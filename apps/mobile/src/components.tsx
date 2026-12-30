import React from "react";
import {
  ActivityIndicator,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useApp } from "./context";

/** Shared mobile UI primitives. All visible text comes from t() at call sites. */

export function Screen({
  title,
  children,
  refreshing,
  onRefresh,
}: {
  title: string;
  children: React.ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
}) {
  const { theme } = useApp();
  return (
    <SafeAreaView edges={["top", "left", "right"]} style={{ flex: 1, backgroundColor: theme.surface2 }}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView
          style={{ flex: 1, backgroundColor: theme.surface2 }}
          contentContainerStyle={styles.screenContent}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          refreshControl={
            onRefresh ? (
              <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={theme.primary} />
            ) : undefined
          }
        >
          <Text style={[styles.title, { color: theme.text }]} accessibilityRole="header">
            {title}
          </Text>
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export function Card({ children }: { children: React.ReactNode }) {
  const { theme } = useApp();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.surface, borderColor: theme.line, borderRadius: theme.radius.lg },
      ]}
    >
      {children}
    </View>
  );
}

export function SectionTitle({ children }: { children: React.ReactNode }) {
  const { theme } = useApp();
  return <Text style={[styles.section, { color: theme.text }]} accessibilityRole="header">{children}</Text>;
}

export function Body({ children, muted }: { children: React.ReactNode; muted?: boolean }) {
  const { theme } = useApp();
  return (
    <Text style={[styles.body, { color: muted ? theme.muted : theme.text }]}>{children}</Text>
  );
}

export function PrimaryButton({
  label,
  onPress,
  disabled,
  busy,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
}) {
  const { theme } = useApp();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled || !!busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={[
        styles.button,
        {
          backgroundColor: theme.primary,
          borderRadius: theme.radius.md,
          opacity: disabled || busy ? 0.6 : 1,
        },
      ]}
    >
      {busy ? (
        <ActivityIndicator color={theme.onPrimary} />
      ) : (
        <Text style={[styles.buttonText, { color: theme.onPrimary }]}>{label}</Text>
      )}
    </Pressable>
  );
}

export function SoftButton({ label, onPress }: { label: string; onPress: () => void }) {
  const { theme } = useApp();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[
        styles.button,
        { backgroundColor: theme.primarySoft, borderRadius: theme.radius.md },
      ]}
    >
      <Text style={[styles.buttonText, { color: theme.primaryDark }]}>{label}</Text>
    </Pressable>
  );
}

export const Field = React.forwardRef<React.ComponentRef<typeof TextInput>, TextInputProps & { label: string; error?: string }>(
function Field({ label, error, ...props }, ref) {
  const { theme } = useApp();
  return (
    <View style={styles.fieldWrap}>
      <Text style={[styles.label, { color: theme.text }]}>{label}</Text>
      <TextInput
        ref={ref}
        {...props}
        accessibilityLabel={label}
        placeholderTextColor={theme.muted}
        style={[
          styles.input,
          {
            color: theme.text,
            borderColor: error ? theme.danger : theme.line,
            backgroundColor: theme.surface,
            borderRadius: theme.radius.md,
          },
        ]}
      />
      {error ? <Text style={[styles.errorText, { color: theme.danger }]}>{error}</Text> : null}
    </View>
  );
});

export function Chip({
  label,
  selected,
  onPress,
  tone,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  tone?: "primary" | "accent" | "danger" | "muted";
}) {
  const { theme } = useApp();
  const bg =
    tone === "danger"
      ? theme.dangerSoft
      : tone === "accent"
        ? theme.primarySoft
        : selected
          ? theme.primary
          : theme.surface3;
  const fg = selected && tone !== "danger" ? theme.onPrimary : theme.text;
  const content = (
    <View style={[styles.chip, { backgroundColor: bg, borderRadius: theme.radius.pill }]}>
      <Text style={[styles.chipText, { color: fg }]}>{label}</Text>
    </View>
  );
  if (!onPress) return content;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={styles.chipTouch}
    >
      {content}
    </Pressable>
  );
}

export function ChipRow({ children }: { children: React.ReactNode }) {
  return <View style={styles.chipRow}>{children}</View>;
}

export function Loading() {
  const { t, theme } = useApp();
  return (
    <View style={styles.center} accessibilityLabel={t("common.loading")}>
      <ActivityIndicator color={theme.primary} size="large" />
      <Body muted>{t("common.loading")}</Body>
    </View>
  );
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const { t, theme } = useApp();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.dangerSoft, borderColor: theme.line, borderRadius: theme.radius.lg },
      ]}
      accessibilityRole="alert"
    >
      <Body>{message}</Body>
      {onRetry ? <SoftButton label={t("common.retry")} onPress={onRetry} /> : null}
    </View>
  );
}

export function Empty({ message }: { message: string }) {
  return (
    <Card>
      <Body muted>{message}</Body>
    </Card>
  );
}

export function Notice({ message }: { message: string }) {
  const { theme } = useApp();
  return (
    <View
      style={[
        styles.card,
        { backgroundColor: theme.primarySoft, borderColor: theme.line, borderRadius: theme.radius.lg },
      ]}
    >
      <Body>{message}</Body>
    </View>
  );
}

const styles = StyleSheet.create({
  screenContent: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 32, gap: 14 },
  title: { fontSize: 24, fontWeight: "800", marginBottom: 4 },
  section: { fontSize: 17, fontWeight: "700", marginTop: 8 },
  body: { fontSize: 15, lineHeight: 21 },
  card: {
    borderWidth: 1,
    padding: 16,
    gap: 10,
    shadowColor: "#142018",
    shadowOpacity: 0.06,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  button: {
    minHeight: 48, // large touch target
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  buttonText: { fontSize: 15, fontWeight: "700" },
  fieldWrap: { gap: 6 },
  label: { fontSize: 14, fontWeight: "600" },
  input: { borderWidth: 1, minHeight: 48, paddingHorizontal: 12, fontSize: 15 },
  errorText: { fontSize: 13 },
  chip: { paddingHorizontal: 14, paddingVertical: 10 },
  chipText: { fontSize: 13, fontWeight: "600" },
  chipTouch: { minHeight: 48, justifyContent: "center" },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  center: { alignItems: "center", justifyContent: "center", padding: 32, gap: 12 },
});
