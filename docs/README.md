# Redis Bridge

The Redis Bridge (slug `redis-bridge`) declares Redis as an install-bound source and as an install-bound sink, through two data surfaces. It requests the grants those surfaces need, and egress to the host in the install's binding. The extension is a declaration: it has no function, route, table or Console page.

## Contents

1. [Quick start](#1-quick-start)
2. [What it does and does not do](#2-what-it-does-and-does-not-do)
3. [Requirements](#3-requirements)
4. [Install and configure](#4-install-and-configure)
5. [Troubleshooting](#5-troubleshooting)
6. [What it stores and where it sends data](#6-what-it-stores-and-where-it-sends-data)
7. [Limits](#7-limits)
8. [Placeholders](#8-placeholders)
9. [Where to go next](#9-where-to-go-next)

## 1. Quick start

1. Install Redis Bridge (`redis-bridge`) in your project from the catalogue ([section 4](#4-install-and-configure)).
2. Open the install's permissions. They list the surfaces and grants below ([section 3](#3-requirements)).

The install declares:

`snippets/illustrative/the-declaration.ts`

Illustrative: shows the declaration as the manifest holds it.

```ts
export const declaration = {
  surfaces: {
    analytics_write: { target: "install-bound", source_vendor: "redis" },
    analytics_read: { target: "install-bound", sink_vendor: "redis" },
    console: null,
    runtime_api: null,
    background_logic: null,
  },
  permissions: [
    { domain: "databridge", action: "write_analytics", qualifier: "*" },
    { domain: "databridge", action: "read_analytics", qualifier: "*" },
    { domain: "egress", action: "fetch", qualifier: "@binding" },
  ],
};
```

`surfaces` names the two data surfaces (the other three are `null`), `permissions` lists the three grants, and `@binding` stands for the host in the install's binding.

The [usage guide](usage-guide.md) walks through the tasks.

## 2. What it does and does not do

**It does**

- Declare the surface `analytics_write` (target `install-bound`, source vendor `redis`): Redis is a source.
- Declare the surface `analytics_read` (target `install-bound`, sink vendor `redis`): Redis is a sink.
- Declare the `databridge` grants `write_analytics` and `read_analytics`, each with qualifier `*`, and an `egress` `fetch` grant with qualifier `@binding`, the host in the install's binding.
- Hold no connection string, no password and no host in the manifest.

**It does not**

- Serve a Console page, a runtime API or background logic. The manifest sets `console`, `runtime_api` and `background_logic` to `null`.
- Ship a function, a table, a migration or a schema block.
- Declare a grant beyond the three above.
- Declare a setting.
- Carry a pricing block.
- Store data.

## 3. Requirements

| Need | Detail |
|---|---|
| Install | A project, and permission to install an extension in it. |
| Binding | The host the `egress` grant covers is the host in the install's binding. |
| Network | If you keep an outbound allow-list, the host and port in the binding are the ones the grant covers. |

Grants the manifest declares:

| Grant | Qualifier |
|---|---|
| `databridge` `write_analytics` | `*` |
| `databridge` `read_analytics` | `*` |
| `egress` `fetch` | `@binding` (the host in the install's binding) |

## 4. Install and configure

Install the bridge in the project from the catalogue. The extension declares no install settings, so there is nothing to set.

| Surface | Value |
|---|---|
| `analytics_write` | target `install-bound`, source vendor `redis` |
| `analytics_read` | target `install-bound`, sink vendor `redis` |
| `console`, `runtime_api`, `background_logic` | none |

## 5. Troubleshooting

The extension returns no error code of its own, because it has no function or route.

| You see | Cause | Fix |
|---|---|---|
| The egress host is not the one you expect | The `egress` grant has qualifier `@binding`, so it covers the host in the install's binding. | Correct the host in the binding. |

## 6. What it stores and where it sends data

The extension stores nothing. It has no tables, no migrations and no schema.

It declares egress to the host in the install's binding, and to no other host. The extension names no host itself, so there is nothing to allow-list beyond the host you bind.

## 7. Limits

| Limit | Value |
|---|---|
| Request size, rate, timeout | none set by the extension; the platform applies its own |

## 8. Placeholders

| Placeholder | Stands for | Where to find it |
|---|---|---|
| `@binding` | The host in the install's binding, as the qualifier of the `egress` grant. | The install's binding in the Console. |

## 9. Where to go next

- [Usage guide](usage-guide.md): install the bridge, check what it declares, stop and remove it.
- [API reference](api-reference.md): the surfaces and the grants.
