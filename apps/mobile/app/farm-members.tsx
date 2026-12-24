import { useFocusEffect, useLocalSearchParams } from "expo-router";
import React, { useCallback, useRef, useState } from "react";
import type { Farm } from "@chiya/shared-types";
import {
  Body,
  Card,
  Chip,
  ChipRow,
  Empty,
  ErrorBox,
  Loading,
  Screen,
  SectionTitle,
} from "../src/components";
import { useApp } from "../src/context";

/**
 * Farm members are read from GET /farms/{id}/members. The response is
 * normalised defensively because membership payloads may be a bare array or
 * wrapped, and a member may carry either a nested user or flat user fields.
 */
interface FarmMember {
  id?: string;
  user_id?: string;
  farm_id?: string;
  name?: string;
  first_name?: string;
  last_name?: string;
  email?: string;
  phone?: string | null;
  role?: string;
  member_role?: string;
  status?: string;
  is_owner?: boolean;
  joined_at?: string;
  created_at?: string;
  user?: {
    id?: string;
    first_name?: string;
    last_name?: string;
    name?: string;
    email?: string;
    phone?: string | null;
    role?: string;
  };
}

const KNOWN_ROLES = new Set([
  "farmer",
  "farm_manager",
  "agricultural_expert",
  "agricultural_administrator",
  "iot_administrator",
  "platform_administrator",
]);

function membersFrom(payload: unknown): FarmMember[] {
  if (Array.isArray(payload)) return payload as FarmMember[];
  if (payload && typeof payload === "object") {
    const record = payload as Record<string, unknown>;
    for (const key of ["members", "items", "users", "results"]) {
      if (Array.isArray(record[key])) return record[key] as FarmMember[];
    }
  }
  return [];
}

export default function FarmMembersScreen() {
  const { t, api, apiFetch } = useApp();
  const params = useLocalSearchParams<{ farmId?: string }>();
  const requestedFarmId = typeof params.farmId === "string" ? params.farmId : null;
  const [farms, setFarms] = useState<Farm[]>([]);
  const [farmId, setFarmId] = useState<string | null>(requestedFarmId);
  const [members, setMembers] = useState<FarmMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastRequestedFarmId = useRef<string | null>(null);

  const loadMembers = useCallback(
    async (id: string) => {
      setLoadingMembers(true);
      setError(null);
      try {
        const payload = await apiFetch<unknown>(`/farms/${encodeURIComponent(id)}/members`);
        setMembers(membersFrom(payload));
      } catch {
        setMembers([]);
        setError(t("common.error"));
      } finally {
        setLoadingMembers(false);
      }
    },
    [apiFetch, t],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const list = await api.listFarms();
      setFarms(list);
      const requestedChanged = requestedFarmId !== lastRequestedFarmId.current;
      lastRequestedFarmId.current = requestedFarmId;
      const selected =
        (requestedChanged
          ? list.find((farm) => farm.id === requestedFarmId)?.id
          : undefined) ??
        list.find((farm) => farm.id === farmId)?.id ??
        list[0]?.id ??
        null;
      setFarmId(selected);
      if (selected) await loadMembers(selected);
      else setMembers([]);
    } catch {
      setError(t("common.error"));
    } finally {
      setLoading(false);
    }
  }, [api, farmId, loadMembers, requestedFarmId, t]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  function memberName(member: FarmMember): string {
    const nested = member.user;
    const fullName = [member.first_name ?? nested?.first_name, member.last_name ?? nested?.last_name]
      .filter(Boolean)
      .join(" ");
    return member.name ?? nested?.name ?? (fullName || member.email || nested?.email || t("common.name"));
  }

  function roleLabel(member: FarmMember): string | null {
    const role = member.member_role ?? member.role ?? member.user?.role;
    if (!role) return null;
    return KNOWN_ROLES.has(role) ? t(`role.${role}`) : role;
  }

  const selectedFarm = farms.find((farm) => farm.id === farmId);

  return (
    <Screen title={t("admin.users")} refreshing={loading || loadingMembers} onRefresh={load}>
      {error ? <ErrorBox message={error} onRetry={load} /> : null}

      <Card>
        <SectionTitle>{t("farm.select_farm")}</SectionTitle>
        {farms.length === 0 && !loading ? <Body muted>{t("farm.empty")}</Body> : null}
        <ChipRow>
          {farms.map((farm) => (
            <Chip
              key={farm.id}
              label={farm.name}
              selected={farm.id === farmId}
              onPress={() => {
                setFarmId(farm.id);
                loadMembers(farm.id);
              }}
            />
          ))}
        </ChipRow>
        {selectedFarm ? (
          <Body muted>
            {selectedFarm.name}
            {selectedFarm.location ? ` · ${selectedFarm.location}` : ""}
            {selectedFarm.district ? ` · ${selectedFarm.district}` : ""}
          </Body>
        ) : null}
      </Card>

      {loading || loadingMembers ? <Loading /> : null}
      {!loading && !loadingMembers && farms.length > 0 && members.length === 0 ? (
        <Empty message={t("common.empty")} />
      ) : null}

      {members.map((member, index) => {
        const role = roleLabel(member);
        const email = member.email ?? member.user?.email;
        const phone = member.phone ?? member.user?.phone;
        const joined = member.joined_at ?? member.created_at;
        return (
          <Card key={member.id ?? member.user_id ?? member.user?.id ?? index}>
            <SectionTitle>{memberName(member)}</SectionTitle>
            <ChipRow>
              {role ? <Chip label={role} tone="accent" /> : null}
              {member.status ? <Chip label={member.status} /> : null}
            </ChipRow>
            {email ? <Body muted>{email}</Body> : null}
            {phone ? <Body muted>{phone}</Body> : null}
            {joined ? (
              <Body muted>
                {t("profile.member_since")}: {new Date(joined).toLocaleDateString()}
              </Body>
            ) : null}
          </Card>
        );
      })}
    </Screen>
  );
}
