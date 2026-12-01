# Redis Bridge API reference

For operators and integrators. The extension declares two surfaces and three grants. It exposes no function, route, webhook, table, schedule, setting or event, and it defines no error code of its own.

## Contents

1. [Surfaces and grants](#1-surfaces-and-grants)

## 1. Surfaces and grants

### Surfaces

| Surface | Value | Meaning |
|---|---|---|
| `analytics_write` | target `install-bound`, source vendor `redis` | Redis is the source: data comes from Redis into a dataset. |
| `analytics_read` | target `install-bound`, sink vendor `redis` | Redis is the sink: a dataset goes out to Redis. |
| `console`, `runtime_api`, `background_logic` | `null` | None. |

### Grants

| Grant | Qualifier | Meaning |
|---|---|---|
| `databridge` `write_analytics` | `*` | Lets the `analytics_write` surface write into a dataset. |
| `databridge` `read_analytics` | `*` | Lets the `analytics_read` surface read a dataset. |
| `egress` `fetch` | `@binding` | Lets the bridge reach the host in the install's binding, and no other host. |
