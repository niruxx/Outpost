# File structure and server management

Print this guide without installing anything:

- Linux or Git Bash: `./install.sh --guide`
- Windows PowerShell: `.\install.ps1 --guide`
- Command Prompt: `install.cmd --guide`

The same `--guide` option works on the root update/uninstall launchers.

## What lives where

| Path | Purpose |
| --- | --- |
| `install.sh`, `update.sh`, `uninstall.sh` | OS-detecting Bash launchers |
| Root `.ps1` / `.cmd` launchers | Windows PowerShell / Command Prompt entry points |
| `dist/linux/` | Linux installation, update and uninstall scripts |
| `dist/windows/` | Windows PowerShell installation, update and uninstall scripts |
| `scripts/` | Shared installer helpers and checks |
| `server/src/`, `web/src/` | Backend and frontend source |
| `server/dist/`, `web/dist/` | Generated app build output; separate from the root platform scripts |
| `server/data/outpost.db` | Accounts, instance settings and panel database |
| `server/data/servers/<instance-id>/` | Minecraft/server files and worlds |
| `server/data/backups/` | Default instance backups |
| `server/data/runtimes/<major>/` | Managed Java versions |
| `../outpost-update-backups/` | Host updater data archives and rollback information |

The data root defaults to `server/data`; `DATA_DIR`, `OUTPOST_DATA_DIR` or the legacy `MULTICRAFT_DATA_DIR` can override it. Relative data paths resolve from `server/`. Check your configured instance backup paths too. Stop Outpost before copying its database, and explicitly stop game instances before making an offline copy of their worlds. Panel shutdown alone leaves supervised games running. Keep the data directory when rebuilding or reinstalling.

## Panel service versus game instances

The OS service runs the Outpost panel. Use the browser at `http://localhost:8642` to create individual instances and use their Start, Stop, Restart, Console, Files and Backups controls. New instance launches use persistent supervisors, so panel updates and restarts leave their game processes running and reconnect their consoles. Older running instances need one stop/start to adopt supervision. See [persistent instances](persistent-instances.md) for service configuration, backup behavior and limitations. Never run a foreground panel and a background panel against the same data directory at once.

## Linux (systemd, if enabled during installation)

```bash
./install.sh
./update.sh
./uninstall.sh
sudo systemctl status outpost
sudo systemctl stop outpost
sudo systemctl start outpost
sudo systemctl restart outpost
journalctl -u outpost -f
```

If the Linux updater reports that the folder is not a Git checkout, check `git status` in the install directory to see Git’s actual error. Older updater versions hid ownership and permission errors behind that message. Current versions handle Git’s `dubious ownership` error with an exact-path exception scoped to the updater process, including when invoked through `sudo`; they do not change global Git configuration. A source ZIP or copied directory without `.git` cannot be updated with `git pull`. Keep its data intact and use a Git clone instead; do not run `git init` or delete the install to bypass the check.

For manual/pm2 deployments use the process manager you selected, such as `pm2 restart outpost`, or `npm start` from the checkout. Linux retains distro-specific dependencies, container/Wine options and richer backup/rollback/uninstall options; see each command's `--help`. Temperature collection uses Linux hwmon/thermal sysfs.

## Windows (per-user scheduled task)

```powershell
.\install.ps1
.\update.ps1
.\uninstall.ps1
Get-ScheduledTask -TaskName 'Outpost Panel'
Stop-ScheduledTask -TaskName 'Outpost Panel'
Start-ScheduledTask -TaskName 'Outpost Panel'
```

Restart by stopping then starting the task. The generated `state/windows-launch.ps1` records the panel's runtime, working directory, port and data path. Task Scheduler shows task status and last-run results. Stop the task before running `npm start` in a Terminal for console troubleshooting. Root `.cmd` wrappers work from Command Prompt and invoke PowerShell with a process-scoped execution policy. Windows setup uses WinGet for missing Node.js/Java packages; see `--help` for current options. Native Windows temperature sensors are not implemented.

## Removal and backups

The Windows uninstaller keeps data, shared Node.js/Java installations and update backups by default. Its `--purge` option requires typing `delete`; data outside the checkout is retained for manual cleanup. Linux's `--purge` has broader package/checkout removal semantics. Read the platform's `--help` before using destructive options. Never delete the root `dist/` directory as build cleanup: it contains the platform management scripts, unlike `server/dist/` and `web/dist/`.
## Core Keeper dedicated servers

Choose **Core Keeper** under Steam dedicated servers. Outpost installs the dedicated-server
app `1963720`. Linux hosts need `xvfb-run` and `xauth` for Unity’s virtual display.
Find the Steam Game ID in `GameInfo.txt`. To allow direct PC connections, enable
**Direct IP connections** in Game settings and share the configured UDP port and
direct connection password with your players.

Core Keeper stores its worlds and settings under `core-keeper-data/` in the instance
directory. After the first start, stop the server and open its `ServerConfig.json`
in Game settings to edit world selection or generation settings. Outpost keeps
existing custom Steam installations on their original paths.

**Stop** sends a normal shutdown request and waits for Core Keeper to exit.
Outpost leaves the game running if it does not exit before the stop timeout.
**Force Stop** can interrupt a save. Instance ZIP backups and environment exports
require Core Keeper to be stopped. Instance backups store the game files, saves,
and native configuration. Environment exports also include panel settings.

Use the instance’s **Mods** page to upload ZIPs from mod.io, Steam Workshop, or the
mod author. Each mod needs a `ModManifest.json` in its own folder. Install any
dependencies the author lists and use builds for the server’s operating system.
Outpost can enable, disable, or uninstall individual mods while the server is
stopped. To update a mod, select **Replace installed versions on upload** before
choosing its new ZIP. Outpost creates a full instance backup before replacing
files. Restart Core Keeper to apply changes.

Use **Download enabled mods** to give players the same versions. Players extract
the ZIP into their client’s `CoreKeeper_Data/StreamingAssets/Mods` folder. See
the [dedicated server modding guide](https://github.com/CoreKeeperMods/Core-Keeper-Docs/blob/main/playing-with-mods/installing-mods/on-dedicated-servers.md)
for player setup and packages that need manual installation.

### Worlds and characters

Open **Worlds & characters** on the Core Keeper instance. Stop the server before
downloading or changing world files. You can import a numbered `.world.gzip` into
an unused slot, choose an existing or new slot for the next start, or remove an
inactive slot. World info belongs to its original slot. Outpost creates a full
instance backup before a change, and removed files go to File Management’s
recycle bin.

Core Keeper keeps characters on players’ devices. In **Character save editor**,
open a numbered plain JSON file from the player’s `saves` directory to edit
coins, saved maximum health, inventory slots, skill XP, and talent allocations.
The editor works in the browser and downloads a separate copy with the original
slot filename. Keep the original and close the game before replacing the save.
See the [Core Keeper save format reference](https://corekeeper.atma.gg/en/Save_data)
for locations and Steam Cloud behavior.

## s&box dedicated servers

Choose **s&box** under Steam dedicated servers. Outpost installs the dedicated-server app
`1892930` and runs its native `sbox-server` binary on Linux or `sbox-server.exe` on
Windows. Game package, map package, server name and an optional Steam game-server login
token are available under **Game settings**. The default packages are
`facepunch.sandbox` and `facepunch.flatgrass`.

Steamworks needs Steam client binaries. Linux instances running in Outpost’s sandbox get
the SteamCMD client library linked automatically. On Windows, install the Steam desktop
client for the Outpost service account or configure that account’s SteamCMD client DLL
registry values as described in [Facepunch’s dedicated-server guide](https://github.com/Facepunch/sbox-docs/blob/master/docs/networking/dedicated-servers/index.md).
The server uses Steam relay by default; players connect with the lobby ID reported by
the server’s `status` command. A game-server login token is optional and gives the server
a persistent Steam ID across restarts.

## Choosing a backup

In **Settings → Backups & data**, choose **Environment export** to stream a ZIP
to your browser. Choose all or selected instances and pick the panel database,
game files, snapshots, world restore points, and host support files independently.
Use **Single instance backup** to open a specific instance’s **Backups** page.

Choose **Full instance ZIP** for a downloadable archive with file browsing and
off-site copy options, or **Deduplicated backup** to reuse unchanged files.
Deduplicated backups require a stopped instance and can be verified or restored
in **Reliability**.
