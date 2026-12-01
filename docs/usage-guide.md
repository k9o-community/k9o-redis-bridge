# Redis Bridge usage guide

For integrators and operators. Each task starts from a project and ends in a result you can check. The extension is a declaration of two data surfaces. It has no function, route or Console page to call. The [README](README.md) has the requirements, limits and troubleshooting, and the [API reference](api-reference.md) lists the surfaces and grants.

## Contents

1. [Install the bridge and check what it declares](#1-install-the-bridge-and-check-what-it-declares)
2. [Know what it holds and where it can reach](#2-know-what-it-holds-and-where-it-can-reach)
3. [Stop it and remove it](#3-stop-it-and-remove-it)

## 1. Install the bridge and check what it declares

**Goal:** Give the project an Redis Bridge install and confirm the surfaces and grants it declares.

**Before you start**

- A project, and permission to install an extension in it.

**Steps**

1. Install Redis Bridge (`redis-bridge`) from the catalogue.
2. Open the install's permissions.

**Check**

- The permissions list `databridge` `write_analytics` and `databridge` `read_analytics` with qualifier `*`, and `egress` `fetch` with qualifier `@binding`.
- The install declares the surfaces `analytics_write` (source vendor `redis`) and `analytics_read` (sink vendor `redis`), both with target `install-bound`, and no Console page, runtime API or background logic.

**When it goes wrong**

- The egress host is not the one you expect: the `egress` grant covers the host in the install's binding, so correct the binding.

**Next:** [Know what it holds and where it can reach](#2-know-what-it-holds-and-where-it-can-reach).

## 2. Know what it holds and where it can reach

**Goal:** Know what the extension keeps and which host it may reach.

| Question | Answer |
|---|---|
| What does the extension hold? | Nothing. It has no table, no migration and no stored data. |
| Which host may it reach? | The host in the install's binding, through the `egress` grant with qualifier `@binding`, and no other host. |

**Check:** the grants in [task 1](#1-install-the-bridge-and-check-what-it-declares) show the host as `@binding`.

**Next:** [Stop it and remove it](#3-stop-it-and-remove-it).

## 3. Stop it and remove it

**Goal:** Remove the bridge from the project.

**Steps**

1. Remove the install from the project.

**Check**

- The project no longer lists the install or its grants.
