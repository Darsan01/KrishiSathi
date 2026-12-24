import { useFocusEffect } from "expo-router";
import React, { useCallback, useState } from "react";
import type { Task } from "@chiya/shared-types";
import {
  Body,
  Card,
  Chip,
  ChipRow,
  Empty,
  ErrorBox,
  Field,
  Loading,
  Notice,
  PrimaryButton,
  Screen,
  SoftButton,
} from "../src/components";
import { useApp } from "../src/context";
import {
  cacheGet,
  cacheSet,
  getPendingTasks,
  queueTask,
  type PendingTask,
} from "../src/storage";

export default function TasksScreen() {
  const { t, api, pendingCount, syncPendingTasks, refreshSyncState } = useApp();
  const [tasks, setTasks] = useState<Task[]>([]);
  const [pending, setPending] = useState<PendingTask[]>([]);
  const [filter, setFilter] = useState<"all" | "pending" | "completed">("all");
  const [title, setTitle] = useState("");
  const [due, setDue] = useState("");
  const [loading, setLoading] = useState(true);
  const [offline, setOffline] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setPending(await getPendingTasks());
    try {
      const list = await api.listTasks();
      setTasks(list);
      setOffline(false);
      await cacheSet("tasks", list);
    } catch {
      const cached = await cacheGet<Task[]>("tasks");
      if (cached) {
        setTasks(cached);
        setOffline(true);
      } else {
        setError(t("common.error"));
      }
    } finally {
      setLoading(false);
      await refreshSyncState();
    }
  }, [api, refreshSyncState, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function addTask() {
    if (!title.trim()) {
      setError(t("common.required"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.createTask({
        title: title.trim(),
        due_date: due.trim() || undefined,
        status: "pending",
      });
      setTitle("");
      setDue("");
      await load();
    } catch {
      // Offline-first: queue locally, clearly pending, never silently lost.
      await queueTask({ title: title.trim(), due_date: due.trim() || null });
      setTitle("");
      setDue("");
      setOffline(true);
      setPending(await getPendingTasks());
      await refreshSyncState();
    } finally {
      setBusy(false);
    }
  }

  async function repeat(task: Task) {
    // Repeat = same task again next week. Prefer a backend repeat endpoint
    // if present; otherwise create a copy due 7 days after the original
    // due date (or today). Never edits the original task.
    setBusy(true); setError(null);
    const base = task.due_date ? new Date(task.due_date) : new Date();
    const next = new Date(base.getTime() + 7 * 24 * 60 * 60 * 1000);
    const dueDate = next.toISOString().slice(0, 10);
    try {
      await api.raw(`/tasks/${task.id}/repeat`, {
        method: "POST", body: JSON.stringify({ days: 7, due_date: dueDate }),
      });
    } catch {
      try {
        await api.createTask({
          title: task.title,
          description: task.description ?? undefined,
          farm_id: task.farm_id ?? undefined,
          plot_id: task.plot_id ?? undefined,
          priority: task.priority,
          due_date: dueDate,
          status: "pending",
        });
      } catch {
        await queueTask({ title: task.title, due_date: dueDate });
        setOffline(true);
        setPending(await getPendingTasks());
        await refreshSyncState();
      }
    } finally { setBusy(false); }
    await load();
  }

  async function toggle(task: Task) {
    const next = task.status === "completed" ? "pending" : "completed";
    try {
      await api.updateTask(task.id, { status: next });
      await load();
    } catch {
      setError(t("common.error"));
    }
  }

  const visible = tasks.filter((task) =>
    filter === "all" ? true : filter === "completed" ? task.status === "completed" : task.status !== "completed",
  );

  return (
    <Screen title={t("nav.tasks")} refreshing={loading} onRefresh={load}>
      {offline ? <Notice message={t("common.offline_banner")} /> : null}
      {error ? <ErrorBox message={error} onRetry={load} /> : null}
      <ChipRow>
        <Chip label={t("nav.tasks")} selected={filter === "all"} onPress={() => setFilter("all")} />
        <Chip label={t("task.pending")} selected={filter === "pending"} onPress={() => setFilter("pending")} />
        <Chip
          label={t("task.completed")}
          selected={filter === "completed"}
          onPress={() => setFilter("completed")}
        />
      </ChipRow>

      {loading && tasks.length === 0 ? <Loading /> : null}
      {!loading && visible.length === 0 && pending.length === 0 ? (
        <Empty message={t("task.empty")} />
      ) : null}

      {visible.map((task) => (
        <Card key={task.id}>
          <Body>{task.title}</Body>
          <ChipRow>
            <Chip
              label={task.status === "completed" ? t("task.completed") : t("task.pending")}
              tone={task.status === "completed" ? "muted" : "accent"}
            />
            {task.due_date ? <Chip label={`${t("task.due")}: ${task.due_date}`} /> : null}
          </ChipRow>
          <SoftButton
            label={task.status === "completed" ? t("task.pending") : t("task.completed")}
            onPress={() => toggle(task)}
          />
          <SoftButton label={`↻ ${t("task.add")}`} onPress={() => repeat(task)} />
        </Card>
      ))}

      {pending.map((task) => (
        <Card key={task.localId}>
          <Body>{task.title}</Body>
          <ChipRow>
            <Chip label={t("common.sync_pending")} tone="accent" />
          </ChipRow>
        </Card>
      ))}
      {pendingCount > 0 ? (
        <PrimaryButton
          label={t("common.retry")}
          onPress={async () => {
            await syncPendingTasks();
            load();
          }}
        />
      ) : null}

      <Card>
        <Field label={t("task.title")} value={title} onChangeText={setTitle} />
        <Field label={t("task.due")} value={due} onChangeText={setDue} placeholder="2026-12-31" />
        <PrimaryButton label={t("task.add")} onPress={addTask} busy={busy} />
      </Card>
    </Screen>
  );
}
