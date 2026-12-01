# Redis Bridge API reference

For operators and integrators. The extension declares two data surfaces and three grants, listed here. It exposes no function, route, webhook, table, schedule, setting or event, and it defines no error code of its own, so the sections for those are omitted.

## Contents

1. [Surfaces and grants](#1-surfaces-and-grants)

## 1. Surfaces and grants

| Surface | Value |
|---|---|
| `analytics_write` | target `install-bound`, source vendor `redis` |
| `analytics_read` | target `install-bound`, sink vendor `redis` |
| `console`, `runtime_api`, `background_logic` | `null` |

The surface names `analytics_write` and `analytics_read` are the identifiers the manifest uses. `analytics_write` declares Redis as a source, and `analytics_read` declares Redis as a sink.

| Grant | Qualifier |
|---|---|
| `databridge` `write_analytics` | `*` |
| `databridge` `read_analytics` | `*` |
| `egress` `fetch` | `@binding` |

The `egress` grant on `@binding` covers the host in the install's binding and no other host.
