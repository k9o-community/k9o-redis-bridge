# Redis Bridge usage guide

For integrators and operators. Each task starts from a project and ends in a result you can check. The bridge has no route and no Console page: the platform runs the two data surfaces, and the install's binding configures them. The [README](README.md) has the settings, limits and placeholders. The [API reference](api-reference.md) has the surfaces and grants.

## Contents

1. [Bind the bridge to a Redis server](#1-bind-the-bridge-to-a-redis-server)
2. [Follow the data from end to end](#2-follow-the-data-from-end-to-end)
3. [Change the connection or rotate the password](#3-change-the-connection-or-rotate-the-password)
4. [Stop the bridge and remove its data](#4-stop-the-bridge-and-remove-its-data)

## 1. Bind the bridge to a Redis server

**Goal:** Connect a project to a Redis server.

**Before you start**

- A Redis server the platform can reach: a single node, a Sentinel setup or a Cluster.
- Its connection URL (`<redis-url>`), authentication mode and a stream key prefix.
- A project admin, and permission to install an extension in the project.

**Steps**

1. Install Redis Bridge (`redis-bridge`) from the catalogue.
2. Bind it to your Redis server with the URL, the authentication mode (`acl`, `password` or `tls_client_cert`) and the stream key prefix. The extension has no other setting.
3. If your deployment restricts outbound traffic, allow the host and port in the URL.

**Check**

- The binding shows the URL with the scheme `redis`, `rediss`, `redis+sentinel` or `redis+cluster`, the authentication mode and the stream key prefix.

**When it goes wrong**

- The bridge cannot connect: the URL has another scheme or no host. Use one of the four schemes.
- The prefix is refused: it has an upper-case letter or a character outside `: _ . -`, or is longer than 64 characters.

**Next:** [Follow the data from end to end](#2-follow-the-data-from-end-to-end).

## 2. Follow the data from end to end

**Goal:** Know what arrives, where it is stored and what leaves.

The bridge has two directions. Both use the host in the install's binding and no other host.

| Direction | Surface | What arrives | Where it is stored | What leaves |
|---|---|---|---|---|
| Redis into a dataset | `analytics_write`, source vendor `redis` | Rows read from Redis keys | In the dataset that receives them | Nothing leaves Redis except the reads |
| A dataset out to Redis | `analytics_read`, sink vendor `redis` | Rows from the dataset | In Redis | Key names and values go to the Redis server |

The extension holds nothing in between: it has no table.

**Check:** The `egress` grant has qualifier `@binding`, so the only host the bridge reaches is the one in the binding.

**Next:** [Change the connection or rotate the password](#3-change-the-connection-or-rotate-the-password).

## 3. Change the connection or rotate the password

**Goal:** Point the bridge at a new URL or a new password.

**Steps**

1. Replace the connection URL in the install's binding.
2. Enter the password only as part of the URL, and keep the URL in the platform's credential custody, never in a file.

**Check:** The binding shows the new URL.

**When it goes wrong:** The bridge cannot authenticate. A password with a reserved character such as `@` or `/` must be percent-encoded.

**Next:** [Stop the bridge and remove its data](#4-stop-the-bridge-and-remove-its-data).

## 4. Stop the bridge and remove its data

**Goal:** Remove the bridge cleanly.

**Steps**

1. Remove the install from the project.

**Check:** The extension itself holds no data, so removing the install leaves nothing behind in the extension. Keys already written to Redis stay there; delete them in Redis.
