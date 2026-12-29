# Host administration

The **Host** section of the admin sidebar shows the machine Outpost runs on. It has two tabs: **Overview** and **Metrics**. Outpost is a game manager, so use your operating system’s own tools for services, packages, accounts, networking and security policy.

## Access model

- **Who can use it:** active administrators with a normal panel sign-in. API keys are rejected.
- **Limited access:** reading runs as the Outpost service account.
- **Admin Mode:** every change needs Admin Mode for this browser session. Use the lock button at the top of the Host pages; for this host it's the same session as the top-bar button. Admin Mode starts a small privileged helper through sudo. The helper only runs a fixed list of operations and re-checks every argument, because it runs as root. See [Admin Mode](#admin-mode).
- **Auditing:** every change is recorded in the audit log under `host.*` or `panel.tls.*`.
- **Platform:** most features need Linux with systemd. Other hosts show what is unavailable and why.

## Admin Mode

The **Limited access / Admin Mode** button in the top bar switches to administrative access:

- On Linux, enter the service account's **operating-system password** (the one sudo asks for, not your Outpost password). Outpost runs `sudo -S -k` once to start the helper, and passes the password to sudo's stdin without storing it. With passwordless sudo, no password is needed. Policies with `requiretty` are not supported.
- While it is on, host changes in **that browser session** run as **root** through the helper. Other sessions of the same Outpost user stay limited.
- Click the button again and choose **Limit access** to turn it off. It also ends after 15 minutes without activity, after eight hours, on sign-out and when Outpost stops.
- If Outpost already runs as root (or elevated on Windows), Admin Mode always shows as on.
- On Windows, a running service cannot be elevated without a UAC prompt, so Admin Mode is unavailable unless Outpost itself runs as an administrator.

The helper does not open a shell and does not load Outpost's database or secrets. Turning Admin Mode on, off and failed attempts are audited (`host.admin.*`). Five failed password attempts in five minutes block further attempts for a while.

## Overview

- Host name and pretty name, OS, kernel, hardware, CPU, memory, uptime and machine ID.
- **Time:**
  - Time zone.
  - NTP on/off and sync state.
  - NTP servers. With chrony, Outpost writes `outpost.sources` into the configured `sourcedir`. With systemd-timesyncd, it writes `/etc/systemd/timesyncd.conf.d/50-outpost.conf`. Empty restores the distribution default.
  - Setting the clock by hand when NTP is off.
- **Power:** restart or shut down now or after a delay, with a message for logged-in users. A scheduled action shows a banner with **Cancel it**. Restarting stops every instance on the host.
- **Performance profile:** `tuned` profiles, with the recommended one marked.
- **Administration from linked panels:** see [Linked hosts](#linked-hosts).
- **Panel HTTPS:** Outpost can serve itself over HTTPS on a second port, 8643 by default, while HTTP keeps working.
  - **Certificate sources:**
    - **Let's Encrypt:** runs `certbot certonly --standalone` in Admin Mode. The domain must point at the host, and port 80 must be reachable and free. certbot's deploy hook copies the certificate into `<data>/tls`, owned by the Outpost account, and does the same on every renewal.
    - **Upload:** a PEM chain and an unencrypted key. Outpost checks that they match.
    - **Self-signed:** created with `openssl`.
  - **Reloads:** certificate changes are picked up within a minute, without a restart.
  - **Redirect:** **Send browsers on HTTP to HTTPS** redirects browsers. Node-link traffic, ACME challenges and requests from the host itself stay on HTTP.

## Metrics

Outpost records one row per minute for a week:

- **Host:** CPU, memory, load, network in/out and disk read/write.
- **Per service:** CPU, memory and disk I/O for the busiest services, read from the systemd cgroup tree (cgroup v2, with basic v1 support).

The page shows the last hour, 6 hours, 24 hours or 7 days. Red dots mark minutes more than three standard deviations above the average for the range shown; each series needs at least 30 points. Network traffic can't be attributed to services without eBPF, so it is host-wide only. Outpost samples these figures itself and doesn't use PCP.

## Linked hosts

If other Outpost panels are linked under **Settings → Operations**, a host switcher appears on the Host pages.

- **Allowing it:** the linked host must turn on **Administration from linked panels** in its own Overview. It is off by default and can only be changed on that host.
- **How it works:** requests go to `/api/remote-host/<node>/…` on this panel. This panel forwards them to the node's `/api/node-link/host/…` with the node key, the acting administrator's name and a session id derived from your browser session.
- **Admin Mode on the linked host:** the lock button then controls Admin Mode on that host, using that host's sudo password. The session belongs to your browser session only.
- **Auditing:** changes are audited on both panels: as `host.remote` here, and under `<you>@<this host>` there.
- **If Outpost runs as root on the linked host:** linked administrators get root there without a password, so only allow it between panels you trust equally.

## Verification

```sh
npm run build
node server/test/host-admin.mjs
```

The tests run on any OS with an isolated database. They cover:

- Parsing of tuned profiles, shutdown schedules and cgroups.
- Validation of host names, NTP servers, certbot hooks and folders.
- TLS certificate checks (self-signed generation when `openssl` is installed).
- Metrics downsampling and anomaly detection.
- The helper refusing invalid arguments and unknown operations.
- The local routes, the node-link routes (off by default, local-only switch unreachable), and the proxy to a linked host, including that a rejected node key doesn't sign the browser out.
