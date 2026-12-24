# Role permission matrix
| Role | Scope |
|---|---|
| farmer | own/shared farms, soil, scan, sensors, tasks, finance, community, marketplace, learning, expert requests |
| farm_manager | assigned farm operations, team/tasks/irrigation/harvest, no platform admin |
| agricultural_expert | consultation queue, diagnosis verification, soil/lab review |
| agricultural_administrator | knowledge/disease/crop content + admin-lite read, no system ownership/secrets |
| iot_administrator | devices/telemetry/calibration/provisioning, no farmer passwords/secrets |
| platform_administrator | users/operations/moderation within bounds, cannot create/change super_admin |
| super_admin | owner-level: roles incl super_admin, Model Studio, deployment approval, audit, system config (no secrets displayed) |
Backend enforces; frontend visibility follows permissions; direct routes guarded.
