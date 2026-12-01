# Redis Bridge

The Redis Bridge (slug `redis-bridge`) connects K9O datasets to Redis: it declares one surface that reads from Redis into a dataset and one that writes a dataset out to Redis. The connection comes from the install's binding, and the platform runs both surfaces itself. The extension ships a declaration, not a function: it has no Console page, no runtime API, no background logic and no tables.

This page is for evaluators and integrators. The [usage guide](usage-guide.md) walks through the tasks and the [API reference](api-reference.md) lists everything the extension exposes.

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

1. Install Redis Bridge from the catalogue ([section 4](#4-install-and-configure)).
2. Bind it to your Redis server: give the connection URL, the authentication mode and the stream key prefix ([section 4](#4-install-and-configure)).
3. If your deployment restricts outbound traffic, allow the host and port in the connection URL ([section 3](#3-requirements)).

Once the bridge is bound, a dataset the binding feeds or reads is queried with SQL through the SDK (`@k9o/core`, `K9O_API_KEY` in the environment):

`snippets/illustrative/query-the-dataset.ts`

Illustrative: shows the shape of the call. Replace the placeholders for your project.

```ts
import { createClient, KError } from "@k9o/core";

const k9o = createClient({
  orgSlug: "<org-slug>",
  projectSlug: "<project-slug>",
  apiKey: process.env.K9O_API_KEY,
});

try {
  const { data, meta } = await k9o.query("SELECT * FROM dataset.<dataset-slug> LIMIT 10");
  console.log(data, meta.truncated);
} catch (e) {
  if (e instanceof KError) console.error(e.code, e.message);
  else throw e;
}
```

`query` returns `{ data, meta }`: `data` is the array of rows and `meta.truncated` is `true` when the row cap cut the result short. A failure throws `KError`, and the catch block prints its `code` and `message`.

The [usage guide](usage-guide.md) walks through the tasks. The `<org-slug>`, `<project-slug>` and `<dataset-slug>` placeholders are listed in [section 8](#8-placeholders).

## 2. What it does and does not do

**It does**

- Declare the surface `analytics_write` (target `install-bound`, source vendor `redis`), which brings Redis data into a dataset, and the surface `analytics_read` (target `install-bound`, sink vendor `redis`), which sends a dataset out to Redis.
- Request the `databridge` grants `write_analytics` and `read_analytics`, each with qualifier `*`, and an `egress` `fetch` grant for the host in the install's binding.

**It does not**

- Ship a Console page, a runtime API, background logic, a schema, tables or migrations that the platform applies.
- Request a `documents`, `collections`, `attributes` or `webhooks` grant.
- Hold a connection string. The manifest has none; the binding supplies it.
- Declare a pricing block.

## 3. Requirements

| Need | Detail |
|---|---|
| Redis server | A server the platform can reach over the network: a single node, a Sentinel setup or a Cluster. |
| Binding | The connection URL (`redis://`, `rediss://` for TLS, `redis+sentinel://` or `redis+cluster://`), the authentication mode and the stream key prefix, set when the bridge is bound to a project. |
| Network | Allow outbound traffic from the platform to the host and port in the binding if your deployment restricts it. |
| Grants | `databridge` `write_analytics` and `read_analytics`, qualifier `*`; `egress` `fetch`, qualifier `@binding`. |

## 4. Install and configure

Install the bridge in the project from the catalogue, then bind it to your Redis server. The manifest declares no install settings. The binding carries the values below.

| Setting | Type | Default | Allowed values | Effect |
|---|---|---|---|---|
| `connectionString` | string | required | A URL with scheme `redis`, `rediss`, `redis+sentinel` or `redis+cluster`, and a host | Where the bridge connects. |
| `authMode` | string | `acl` | `acl`, `password`, `tls_client_cert` | Chooses how the bridge authenticates. |
| `topology` | string | `single` | `single`, `sentinel`, `cluster` | Names the server layout. |
| `streamPrefix` | string | required | 1 to 64 characters; lowercase letters, digits, `:`, `_`, `.` and `-`; starts with a letter or digit | Prefix of the stream keys the bridge reads change events from. |

## 5. Troubleshooting

| You see | Cause | Fix |
|---|---|---|
| The bridge cannot connect | The URL has a scheme other than `redis://`, `rediss://`, `redis+sentinel://` or `redis+cluster://`, or has no host. | Correct the connection URL in the binding. |
| The bridge cannot connect although the URL is valid | Outbound traffic from the platform to the host and port is blocked. | Allow the host and port, or check the egress grant `@binding`. |
| The stream key prefix is refused | The prefix has an upper-case letter or a character outside `: _ . -`, or is longer than 64 characters. | Use 1 to 64 lowercase letters, digits and `: _ . -`, starting with a letter or digit. |
| Authentication fails | `authMode` does not match the server: `acl`, `password` or `tls_client_cert`. | Set the mode the server uses. A password with a reserved character such as `@` or `/` must be percent-encoded in the URL. |

## 6. What it stores and where it sends data

**Stores.** The extension creates no table and holds no data.

**Sends.** Data moves between the platform and the Redis server in the binding, and to no other host. Key names and values reach Redis; nothing else leaves.

## 7. Limits

| Limit | Value |
|---|---|
| Stream key prefix | 64 characters |
| Request body size, rate, timeout | none set by the extension; the platform applies its own |

## 8. Placeholders

| Placeholder | Stands for | Where to find it |
|---|---|---|
| `<redis-url>` | The Redis connection URL given in the binding. | Your Redis provider, or the binding of the install. |
| `<org-slug>` | Your organization slug. | The Console, in the organization settings. |
| `<project-slug>` | The slug of the project the extension is installed in. | The Console, in the project settings. |
| `<dataset-slug>` | The dataset the binding reads from or writes to. | The operator who created the binding, or the Datasets page in the Console. |

## 9. Where to go next

- [usage-guide.md](usage-guide.md): bind the bridge, follow the data, change the connection, remove the bridge.
- [api-reference.md](api-reference.md): the surfaces and the grants.
