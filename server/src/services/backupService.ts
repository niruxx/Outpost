import { backupDir, acquireBackupStorage } from './backupStorageService.js';
import fs from 'node:fs';
import path from 'node:path';
import AdmZip from 'adm-zip';
import { instanceDir, safeJoinReal } from '../utils/paths.js';
import { isRunning } from './processManager.js';
import { HttpError } from '../utils/asyncHandler.js';
import { logger } from '../utils/logger.js';
import { scanIngestedPath } from './antivirusService.js';
import { beginJob, progressJob, finishJob } from './jobService.js';
import { getServer } from './serverService.js';
import { CORE_KEEPER_DATA, coreKeeperData, isCoreKeeper } from './coreKeeper.js';
import { deleteSnapshotMetadata, snapshotMetadata, updateSnapshotMetadata, type SnapshotMetadata } from './snapshotMetadataService.js';

export interface BackupInfo extends SnapshotMetadata {
  fileName: string;
  sizeBytes: number;
  createdAt: string;
  scheduled: boolean;
}

function defaultBackupDetails(fileName: string) {
  const tag = /^backup-\d{4}-\d{2}-\d{2}T[\d-]+Z-(.+)\.zip$/.exec(fileName)?.[1];
  return { name: null, label: tag && tag !== 'auto' ? tag : null, scheduled: tag === 'auto' };
}

function timestampSlug(): string {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

export async function holdCoreKeeperBackup(id: string) {
  const server = getServer(id);
  if (!server || !isCoreKeeper(server)) return null;
  const { holdBackupOperation } = await import('./verifiedBackupService.js');
  const current = getServer(id);
  if (!current || !['stopped', 'crashed'].includes(current.status) || isRunning(id)) {
    throw new HttpError(409, 'Stop Core Keeper and wait for it to finish saving before backing up or restoring its files');
  }
  checkCoreKeeperData(coreKeeperData(current));
  return holdBackupOperation(id);
}

function checkCoreKeeperData(directory: string) {
  const root = fs.lstatSync(directory, { throwIfNoEntry: false });
  if (!root) return;
  if (!root.isDirectory()) throw new HttpError(409, 'Core Keeper backups need an instance-local data directory');
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) checkCoreKeeperData(file);
    else if (!entry.isFile()) throw new HttpError(409, 'Remove links or special files from Core Keeper’s data before backing it up');
  }
}

/**
 * Adds everything under dir, including the contents of links that lead outside it (a world kept
 * on another disk, for example). adm-zip's own addLocalFolder leaves those out without an error,
 * which would make the backup incomplete.
 */
function addFolderFollowingLinks(zip: AdmZip, dir: string, prefix = '', parents: string[] = []) {
  const real = fs.realpathSync(dir);
  if (parents.includes(real)) return; // a link back to a folder we're already inside
  for (const name of fs.readdirSync(dir)) {
    const file = path.join(dir, name);
    const stat = fs.statSync(file, { throwIfNoEntry: false });
    if (!stat) {
      logger.warn(`Backup skipped a broken link or a file that was just removed: ${file}`);
    } else if (stat.isDirectory()) {
      zip.addFile(`${prefix}${name}/`, Buffer.alloc(0), '', stat);
      addFolderFollowingLinks(zip, file, `${prefix}${name}/`, [...parents, real]);
    } else if (stat.isFile()) {
      zip.addFile(prefix + name, fs.readFileSync(file), '', stat);
    }
  }
}

/** Zips the entire instance directory into the server's backup folder. Skips old backup archives. */
export async function createBackup(serverId: string, label?: string): Promise<BackupInfo> {
  const release = acquireBackupStorage(serverId);
  const job = beginJob('backup', serverId);
  let unlock: (() => void) | null = null;
  try {
    unlock = await holdCoreKeeperBackup(serverId);
    const srcDir = instanceDir(serverId);
    if (!fs.existsSync(srcDir)) throw new HttpError(404, 'Server directory not found');
    const destDir = backupDir(serverId);
    fs.mkdirSync(destDir, { recursive: true });

    const safeLabel = label ? '-' + label.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 40) : '';
    const fileName = `backup-${timestampSlug()}${safeLabel}.zip`;
    const destPath = path.join(destDir, fileName);

    const zip = new AdmZip();
    progressJob(job, 'Archiving instance files', null);
    addFolderFollowingLinks(zip, srcDir);
    await zip.writeZipPromise(destPath);

    const stat = fs.statSync(destPath);
    finishJob(job);
    logger.info(`Created backup for server ${serverId}: ${fileName} (${stat.size} bytes)`);
    // Copy it off-site (in the background) when destinations are set up.
    void import('./offsiteService.js').then((o) => o.enqueueCopy(serverId, fileName)).catch(() => {});
    return { fileName, sizeBytes: stat.size, createdAt: new Date().toISOString(), ...defaultBackupDetails(fileName) };
  } catch (err) { finishJob(job, err); throw err; } finally { unlock?.(); release(); }
}

export function listBackups(serverId: string): BackupInfo[] {
  const dir = backupDir(serverId);
  if (!fs.existsSync(dir)) return [];
  const details = snapshotMetadata(serverId, 'zip');
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.zip'))
    .map((fileName) => {
      const stat = fs.statSync(path.join(dir, fileName));
      return { fileName, sizeBytes: stat.size, createdAt: stat.mtime.toISOString(), ...defaultBackupDetails(fileName), ...details.get(fileName) };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function editZipSnapshot(serverId: string, fileName: string, input: unknown) {
  if (!fileName.endsWith('.zip')) throw new HttpError(404, 'Snapshot not found.');
  const archive = resolveBackupPath(serverId, fileName);
  const stat = fs.lstatSync(archive);
  if (!stat.isFile()) throw new HttpError(404, 'Snapshot not found.');
  const defaults = defaultBackupDetails(fileName);
  return {
    fileName, sizeBytes: stat.size, createdAt: stat.mtime.toISOString(), scheduled: defaults.scheduled,
    ...updateSnapshotMetadata(serverId, 'zip', fileName, input, defaults),
  };
}

export function resolveBackupPath(serverId: string, fileName: string): string {
  if (fileName.includes('/') || fileName.includes('\\') || fileName.includes('..')) {
    throw new HttpError(400, 'Invalid backup file name');
  }
  const filePath = path.join(backupDir(serverId), fileName);
  if (!fs.existsSync(filePath)) throw new HttpError(404, 'Backup not found');
  return filePath;
}

export function deleteBackup(serverId: string, fileName: string): void {
  const filePath = resolveBackupPath(serverId, fileName);
  fs.rmSync(filePath);
  deleteSnapshotMetadata(serverId, 'zip', fileName);
}

/** Restores a backup by wiping the current instance directory and extracting the archive in its place. */
export async function restoreBackup(serverId: string, fileName: string): Promise<void> {
  const release = acquireBackupStorage(serverId);
  let unlock: (() => void) | null = null;
  try {
    unlock = await holdCoreKeeperBackup(serverId);
    if (isRunning(serverId)) {
      throw new HttpError(409, 'Stop the server before restoring a backup');
    }
    const filePath = resolveBackupPath(serverId, fileName);
    await scanIngestedPath(filePath);
    const dir = instanceDir(serverId);
    if (unlock) {
      const scratch = fs.mkdtempSync(path.join(path.dirname(dir), '.core-keeper-restore-'));
      const next = path.join(scratch, 'next');
      const previous = path.join(scratch, 'previous');
      let keepPrevious = false;
      try {
        const zip = new AdmZip(filePath);
        const entries = zip.getEntries();
        if (entries.length === 0) throw new HttpError(400, 'The backup is empty');
        for (const entry of entries) {
          const name = entry.entryName.replace(/\\/g, '/').replace(/\/$/, '');
          if (!name || name.startsWith('/') || name.includes(':') || name.split('/').some((part) => !part || part === '.' || part === '..') ||
              ((entry.attr >>> 16) & 0xf000) === 0xa000) {
            throw new HttpError(400, 'The backup contains an invalid file path or symbolic link');
          }
        }
        fs.mkdirSync(next);
        zip.extractAllTo(next, true);
        checkCoreKeeperData(path.join(next, CORE_KEEPER_DATA));
        if (fs.existsSync(dir)) fs.renameSync(dir, previous);
        keepPrevious = fs.existsSync(previous);
        try {
          fs.renameSync(next, dir);
          keepPrevious = false;
        } catch (error) {
          if (keepPrevious) { fs.renameSync(previous, dir); keepPrevious = false; }
          throw error;
        }
      } finally {
        if (!keepPrevious) fs.rmSync(scratch, { recursive: true, force: true });
        else logger.error(`Core Keeper restore rollback needs attention at ${previous}`);
      }
      logger.info(`Restored Core Keeper ${serverId} from backup ${fileName}`);
      return;
    }
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const zip = new AdmZip(filePath);
    zip.extractAllTo(dir, true);
    logger.info(`Restored server ${serverId} from backup ${fileName}`);
  } finally { unlock?.(); release(); }
}

export function enforceRetention(serverId: string, retentionCount: number): void {
  const backups = listBackups(serverId);
  if (backups.length <= retentionCount) return;
  const toDelete = backups.slice(retentionCount);
  for (const b of toDelete) {
    fs.rmSync(path.join(backupDir(serverId), b.fileName), { force: true });
    deleteSnapshotMetadata(serverId, 'zip', b.fileName);
    logger.info(`Pruned old backup ${b.fileName} for server ${serverId} (retention ${retentionCount})`);
  }
}

// ---------------------------------------------------------------------------
// Snapshot browsing & single-file restore
// ---------------------------------------------------------------------------

export interface SnapshotEntry {
  path: string; // forward-slash path relative to the instance root
  size: number;
}

export interface FileSide {
  exists: boolean;
  size: number;
  binary: boolean;
  /** Text content, when the file is text and small enough to diff. */
  text: string | null;
}

const MAX_DIFF_BYTES = 1024 * 1024;

function normalizeEntryPath(raw: string): string {
  const cleaned = raw.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!cleaned || cleaned.split('/').some((part) => part === '..')) throw new HttpError(400, 'Invalid file path');
  return cleaned;
}

function describe(buffer: Buffer | null): FileSide {
  if (!buffer) return { exists: false, size: 0, binary: false, text: null };
  const binary = buffer.subarray(0, 8192).includes(0);
  return {
    exists: true,
    size: buffer.length,
    binary,
    text: !binary && buffer.length <= MAX_DIFF_BYTES ? buffer.toString('utf8') : null,
  };
}

function openSnapshot(serverId: string, fileName: string): AdmZip {
  return new AdmZip(resolveBackupPath(serverId, fileName));
}

/** Every file in a snapshot (directories omitted). */
export function listSnapshotEntries(serverId: string, fileName: string): SnapshotEntry[] {
  return openSnapshot(serverId, fileName)
    .getEntries()
    .filter((e) => !e.isDirectory)
    .map((e) => ({ path: e.entryName.replace(/\\/g, '/'), size: e.header.size }))
    .sort((a, b) => a.path.localeCompare(b.path));
}

/** The snapshot's copy of one file next to the live copy, for a diff before restoring. */
export function compareSnapshotFile(serverId: string, fileName: string, rawPath: string): { snapshot: FileSide; current: FileSide } {
  const entryPath = normalizeEntryPath(rawPath);
  const entry = openSnapshot(serverId, fileName).getEntry(entryPath);
  if (!entry || entry.isDirectory) throw new HttpError(404, 'That file is not in this snapshot');
  let livePath: string;
  try {
    livePath = safeJoinReal(instanceDir(serverId), entryPath);
  } catch {
    throw new HttpError(400, 'Invalid file path');
  }
  const live = fs.existsSync(livePath) && fs.statSync(livePath).isFile() ? fs.readFileSync(livePath) : null;
  return { snapshot: describe(entry.getData()), current: describe(live) };
}

/** Copies one file out of a snapshot over the live instance's copy. */
export function restoreSnapshotFile(serverId: string, fileName: string, rawPath: string): void {
  const server = getServer(serverId);
  if (server && isCoreKeeper(server)) {
    if (isRunning(serverId) || !['stopped', 'crashed'].includes(server.status)) throw new HttpError(409, 'Stop Core Keeper before restoring a file');
    checkCoreKeeperData(coreKeeperData(server));
  }
  const entryPath = normalizeEntryPath(rawPath);
  const entry = openSnapshot(serverId, fileName).getEntry(entryPath);
  if (!entry || entry.isDirectory) throw new HttpError(404, 'That file is not in this snapshot');
  let livePath: string;
  try {
    livePath = safeJoinReal(instanceDir(serverId), entryPath);
  } catch {
    throw new HttpError(400, 'Invalid file path');
  }
  fs.mkdirSync(path.dirname(livePath), { recursive: true });
  fs.writeFileSync(livePath, entry.getData());
  logger.info(`Restored ${entryPath} for server ${serverId} from snapshot ${fileName}`);
}
