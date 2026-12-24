import { useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import { Body, Card, Chip, ChipRow, Empty, ErrorBox, Loading, PrimaryButton, Screen, SectionTitle, SoftButton } from "../src/components";
import { useApp } from "../src/context";

interface Lesson {
  id: string;
  title?: string;
  body?: string;
  content?: string;
  summary?: string;
  category?: string;
  locale?: string;
  duration_minutes?: number;
  minutes?: number;
}

function asLessons(data: unknown): Lesson[] {
  if (Array.isArray(data)) return data as Lesson[];
  if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    for (const key of ["lessons", "items", "results"]) {
      if (Array.isArray(obj[key])) return obj[key] as Lesson[];
    }
  }
  return [];
}

/**
 * Normalise GET /learning/progress defensively. Accepted shapes:
 * - [{ lesson_id, completed, completed_at? }]
 * - { progress: [...] } / { items: [...] }
 * - { completed_lesson_ids: ["..."] } / { completed: ["..."] }
 * Returns completed lesson ids (empty when shape is unknown).
 */
function asCompletedIds(data: unknown): Set<string> {
  const ids = new Set<string>();
  const addRows = (rows: unknown) => {
    if (!Array.isArray(rows)) return;
    for (const row of rows) {
      if (typeof row === "string") { ids.add(row); continue; }
      if (row && typeof row === "object") {
        const r = row as Record<string, unknown>;
        const id = r.lesson_id ?? r.id;
        const done = r.completed ?? r.is_completed ?? r.done ?? (r.completed_at ? true : undefined);
        if (typeof id === "string" && done !== false) ids.add(id);
      }
    }
  };
  if (Array.isArray(data)) addRows(data);
  else if (data && typeof data === "object") {
    const obj = data as Record<string, unknown>;
    addRows(obj.progress);
    addRows(obj.items);
    addRows(obj.completed_lesson_ids);
    addRows(obj.completed);
    addRows(obj.lessons);
  }
  return ids;
}

export default function LearningScreen() {
  const { t, api } = useApp();
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [completed, setCompleted] = useState<Set<string>>(new Set());
  const [selected, setSelected] = useState<Lesson | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const [lessonData, progressData] = await Promise.all([
        api.raw<unknown>("/learning/lessons"),
        api.raw<unknown>("/learning/progress").catch(() => null),
      ]);
      setLessons(asLessons(lessonData));
      setCompleted(asCompletedIds(progressData));
    } catch {
      setError(t("common.api_unreachable"));
    } finally { setLoading(false); }
  }, [api, t]);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const markComplete = useCallback(async (lesson: Lesson) => {
    setBusyId(lesson.id); setError(null); setNotice(null);
    try {
      try {
        await api.raw(`/learning/lessons/${lesson.id}/complete`, { method: "POST", body: JSON.stringify({}) });
      } catch {
        // Fallback contract if the backend exposes progress writes instead.
        await api.raw("/learning/progress", {
          method: "POST",
          body: JSON.stringify({ lesson_id: lesson.id, completed: true }),
        });
      }
      setCompleted((prev) => new Set(prev).add(lesson.id));
      setNotice(t("common.success_saved"));
      // Re-read server progress so chips reflect stored state, not just local.
      const progressData = await api.raw<unknown>("/learning/progress").catch(() => null);
      if (progressData) setCompleted(asCompletedIds(progressData));
    } catch {
      setError(t("common.error"));
    } finally { setBusyId(null); }
  }, [api, t]);

  const minutesChip = (lesson: Lesson) => {
    const mins = lesson.duration_minutes ?? lesson.minutes;
    return mins != null ? <Chip label={`${mins} min`} /> : null;
  };

  if (selected) {
    const done = completed.has(selected.id);
    return (
      <Screen title={t("learning.title")}>
        <SoftButton label={t("common.back")} onPress={() => setSelected(null)} />
        <Card>
          <SectionTitle>{selected.title ?? t("learning.title")}</SectionTitle>
          <ChipRow>
            {selected.category ? <Chip label={selected.category} /> : null}
            {minutesChip(selected)}
            {done ? <Chip label={t("task.completed")} /> : null}
          </ChipRow>
          <Body>{selected.body ?? selected.content ?? selected.summary ?? ""}</Body>
        </Card>
        {error ? <ErrorBox message={error} onRetry={() => markComplete(selected)} /> : null}
        {notice ? <Body muted>{notice}</Body> : null}
        {!done ? (
          <PrimaryButton
            label={t("task.mark_complete")}
            busy={busyId === selected.id}
            onPress={() => markComplete(selected)}
          />
        ) : null}
      </Screen>
    );
  }

  const doneCount = lessons.filter((lesson) => completed.has(lesson.id)).length;

  return (
    <Screen title={t("learning.title")} refreshing={loading} onRefresh={load}>
      <Body muted>{t("learning.note")}</Body>
      {lessons.length > 0 ? (
        <ChipRow>
          <Chip label={`${t("task.completed")}: ${doneCount}/${lessons.length}`} />
        </ChipRow>
      ) : null}
      {notice ? <Body muted>{notice}</Body> : null}
      {loading && lessons.length === 0 ? <Loading /> : null}
      {error ? <ErrorBox message={error} onRetry={load} /> : null}
      {!loading && lessons.length === 0 ? <Empty message={t("learning.empty")} /> : null}
      {lessons.map((lesson) => (
        <Card key={lesson.id}>
          <SectionTitle>{lesson.title ?? t("learning.title")}</SectionTitle>
          {lesson.summary ? <Body muted>{lesson.summary}</Body> : null}
          <ChipRow>
            {lesson.category ? <Chip label={lesson.category} /> : null}
            {minutesChip(lesson)}
            {completed.has(lesson.id) ? <Chip label={t("task.completed")} /> : null}
          </ChipRow>
          <SoftButton label={t("learning.read")} onPress={() => setSelected(lesson)} />
          {!completed.has(lesson.id) ? (
            <SoftButton label={t("task.mark_complete")} onPress={() => markComplete(lesson)} />
          ) : null}
        </Card>
      ))}
    </Screen>
  );
}
