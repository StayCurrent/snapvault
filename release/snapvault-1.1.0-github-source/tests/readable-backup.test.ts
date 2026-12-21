import fs from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { BackupEngine } from "../src/core/backup-engine";
import { makeBackupFolderName } from "../src/core/format";
import {
  deleteReadableBackupFolder,
  listReadableBackupFolders,
  materializeReadableBackup,
  readableBackupFileKey,
  readableBackupPrefix,
} from "../src/core/readable-backup";
import { BackupRepository } from "../src/core/repository";
import { discoverBackupSets } from "../src/core/repository";
import { applyRetention } from "../src/core/retention";
import { LocalTarget } from "../src/targets/local-target";
import { binaryBytes, exists, makeTempDir, removeTempDir, writeFiles } from "./helpers";

const SET_ID = "vs-0123456789abcdef01234567";

describe("timestamped readable backup folders", () => {
  let root: string;
  let vault: string;
  let target: LocalTarget;
  let targetRoot: string;
  let clock: { now: Date };

  beforeEach(async () => {
    root = await makeTempDir("snapvault-readable");
    vault = path.join(root, "vault");
    targetRoot = path.join(root, "target");
    target = new LocalTarget(targetRoot);
    await target.testConnection();
    await writeFiles(vault, {
      "Notes/A.md": "# A source\n",
      "Notes/B.md": "B source",
      "attachments/image.png": binaryBytes(2048, 9),
      ".obsidian/app.json": '{"safe":true}',
    });
    clock = { now: new Date("2026-12-19T08:00:00.123Z") };
  });

  afterEach(async () => {
    await removeTempDir(root);
  });

  function engine(): BackupEngine {
    return new BackupEngine({
      target,
      backupSetId: SET_ID,
      vaultRoot: vault,
      profile: "notes",
      deviceId: "device-test",
      deviceName: "Test Device",
      now: () => clock.now,
    });
  }

  const text = async (folderName: string, relative: string): Promise<string> =>
    new TextDecoder().decode(await target.get(readableBackupFileKey(folderName, relative)));

  it("creates a complete .md folder per recovery point named to milliseconds + type, hides internals, and cleans old folders", async () => {
    const repo = new BackupRepository(target, SET_ID);
    const first = await engine().run("full");
    const firstFolder = first.manifest.backupFolderName;
    expect(firstFolder).toBe(makeBackupFolderName(clock.now, "full"));
    expect(firstFolder).toMatch(/^\d{17}_全量$/);

    const published = await materializeReadableBackup(repo, first.manifest, "markdown", { now: () => clock.now });
    expect(published).toMatchObject({ mode: "markdown", folderName: firstFolder, files: 2, uploadedFiles: 2 });
    expect(published.totalBytes).toBe(Buffer.byteLength("# A source\n") + Buffer.byteLength("B source"));
    expect(await text(firstFolder, "Notes/A.md")).toBe("# A source\n");
    expect(await text(firstFolder, "Notes/B.md")).toBe("B source");
    expect(await exists(path.join(targetRoot, ...firstFolder.split("/"), "attachments", "image.png"))).toBe(false);
    // Internal checksummed store is hidden away from the visible folder list.
    expect(await target.listDirs("")).toEqual(expect.arrayContaining([".snapvault", firstFolder]));
    expect(await listReadableBackupFolders(target)).toEqual([firstFolder]);
    expect((await discoverBackupSets(target)).sets.map((set) => set.marker.backupSetId)).toEqual([SET_ID]);
    const visibleFiles = (await target.list(readableBackupPrefix(firstFolder))).map((entry) => entry.key).sort();
    expect(visibleFiles).toEqual([
      readableBackupFileKey(firstFolder, "Notes/A.md"),
      readableBackupFileKey(firstFolder, "Notes/B.md"),
    ]);
    // No state/manifest/object files appear inside a visible backup folder.
    expect(visibleFiles.every((key) => key.endsWith(".md"))).toBe(true);

    // Second recovery point gets its own timestamp+type folder and a complete Markdown tree.
    await writeFiles(vault, {
      "Notes/A.md": "# A version 2\n",
      "New.md": "new note",
      "Notes/Sub/Deep.md": "deep note",
    });
    await fs.rm(path.join(vault, "Notes", "B.md"));
    clock.now = new Date("2026-12-19T08:30:00.456Z");
    const second = await engine().run("incremental");
    const secondFolder = second.manifest.backupFolderName;
    expect(secondFolder).not.toBe(firstFolder);
    expect(secondFolder).toMatch(/_增量$/);
    const secondPublished = await materializeReadableBackup(repo, second.manifest, "markdown", { now: () => clock.now });
    expect(secondPublished).toMatchObject({ mode: "markdown", folderName: secondFolder, files: 3, uploadedFiles: 3 });
    expect(await text(secondFolder, "Notes/A.md")).toBe("# A version 2\n");
    expect(await text(secondFolder, "New.md")).toBe("new note");
    expect(await text(secondFolder, "Notes/Sub/Deep.md")).toBe("deep note");
    expect(await exists(path.join(targetRoot, ...secondFolder.split("/"), "Notes", "B.md"))).toBe(false);
    // The old timestamp folder remains complete and unchanged.
    expect(await text(firstFolder, "Notes/A.md")).toBe("# A source\n");
    expect(await text(firstFolder, "Notes/B.md")).toBe("B source");
    expect((await listReadableBackupFolders(target)).sort()).toEqual([firstFolder, secondFolder].sort());

    // "all" includes attachment bytes for this new recovery point.
    await writeFiles(vault, { "Notes/A.md": "# A version 3\n" });
    clock.now = new Date("2026-12-19T09:00:00.789Z");
    const third = await engine().run("incremental");
    const thirdFolder = third.manifest.backupFolderName;
    const all = await materializeReadableBackup(repo, third.manifest, "all", { now: () => clock.now });
    expect(all).toMatchObject({ mode: "all", folderName: thirdFolder, files: 4, uploadedFiles: 4 });
    const mirroredImage = await target.get(readableBackupFileKey(thirdFolder, "attachments/image.png"));
    expect(Buffer.from(mirroredImage).equals(Buffer.from(binaryBytes(2048, 9)))).toBe(true);
    expect(await text(thirdFolder, "Notes/A.md")).toBe("# A version 3\n");

    // Existing folder names are never overwritten by a colliding publish.
    await expect(materializeReadableBackup(repo, third.manifest, "markdown")).rejects.toMatchObject({
      code: "TARGET_CONFLICT",
    });
    expect(await text(thirdFolder, "Notes/A.md")).toBe("# A version 3\n");

    // Deleting one visible folder leaves snapshots and other folders intact.
    expect(await deleteReadableBackupFolder(target, secondFolder)).toBe(3);
    expect(await exists(path.join(targetRoot, secondFolder))).toBe(false);
    expect(await text(firstFolder, "Notes/A.md")).toBe("# A source\n");
    expect(await text(thirdFolder, "Notes/A.md")).toBe("# A version 3\n");
    expect(await repo.readObject(third.manifest.files.find((file) => file.path === "attachments/image.png")!.hash, 2048)).toBeTruthy();
  });

  it("removes a visible readable folder when retention expires its recovery point, while keeping newer folders intact", async () => {
    const repo = new BackupRepository(target, SET_ID);
    const day = 24 * 60 * 60 * 1000;
    const base = clock.now.getTime();
    const first = await engine().run("full");
    const firstFolder = first.manifest.backupFolderName;
    await materializeReadableBackup(repo, first.manifest, "markdown", { now: () => clock.now });

    clock.now = new Date(base + 2 * day);
    await writeFiles(vault, { "Notes/A.md": "# Newer A\n" });
    const second = await engine().run("incremental");
    const secondFolder = second.manifest.backupFolderName;
    await materializeReadableBackup(repo, second.manifest, "markdown", { now: () => clock.now });

    const cleanup = await applyRetention(repo, new Date(base + 3 * day), { days: 1, minPoints: 1, graceDays: 7 });
    expect(cleanup.removedSnapshotIds).toEqual([first.manifest.id]);
    expect(cleanup.removedReadableFolders).toEqual([firstFolder]);
    expect(await exists(path.join(targetRoot, firstFolder))).toBe(false);
    expect(await exists(path.join(targetRoot, secondFolder, "Notes", "A.md"))).toBe(true);
    expect(await text(secondFolder, "Notes/A.md")).toBe("# Newer A\n");
    expect((await repo.listTrashSnapshots()).map((entry) => entry.manifest.id)).toEqual([first.manifest.id]);
    expect((await discoverBackupSets(target)).sets[0]?.snapshotIds).toEqual([second.manifest.id]);
  });

  it("delta readable modes keep full folders complete but write only added or modified files for incrementals", async () => {
    const repo = new BackupRepository(target, SET_ID);
    const first = await engine().run("full");
    const firstFolder = first.manifest.backupFolderName;
    const firstDelta = await materializeReadableBackup(repo, first.manifest, "delta-markdown", { now: () => clock.now });
    expect(firstDelta).toMatchObject({ mode: "delta-markdown", folderName: firstFolder, files: 2, folderCreated: true });
    expect(await text(firstFolder, "Notes/A.md")).toBe("# A source\n");
    expect(await text(firstFolder, "Notes/B.md")).toBe("B source");
    expect(await exists(path.join(targetRoot, firstFolder, "attachments", "image.png"))).toBe(false);

    // Change one note and the attachment, add one note, and delete one note.
    await writeFiles(vault, {
      "Notes/A.md": "# A changed\n",
      "Notes/C.md": "C added",
      "attachments/image.png": binaryBytes(3072, 17),
    });
    await fs.rm(path.join(vault, "Notes", "B.md"));
    clock.now = new Date("2026-12-19T08:30:00.456Z");
    const second = await engine().run("incremental");
    const secondFolder = second.manifest.backupFolderName;
    expect(second.manifest.previousSnapshotId).toBe(first.manifest.id);
    const deltaAll = await materializeReadableBackup(repo, second.manifest, "delta-all", { now: () => clock.now });
    expect(deltaAll).toMatchObject({ mode: "delta-all", folderName: secondFolder, files: 3, uploadedFiles: 3, folderCreated: true });
    expect(await text(secondFolder, "Notes/A.md")).toBe("# A changed\n");
    expect(await text(secondFolder, "Notes/C.md")).toBe("C added");
    const deltaImage = await target.get(readableBackupFileKey(secondFolder, "attachments/image.png"));
    expect(Buffer.from(deltaImage).equals(Buffer.from(binaryBytes(3072, 17)))).toBe(true);
    // Unchanged and deleted notes are absent from the incremental delta folder.
    expect(await exists(path.join(targetRoot, secondFolder, "Notes", "B.md"))).toBe(false);
    expect(await exists(path.join(targetRoot, secondFolder, "Notes", "Sub", "Deep.md"))).toBe(false);
    // Earlier full folder is untouched; the new authoritative manifest has the three live files and records the deletion in stats.
    expect(await text(firstFolder, "Notes/A.md")).toBe("# A source\n");
    expect(second.manifest.files.map((file) => file.path).sort()).toEqual(["Notes/A.md", "Notes/C.md", "attachments/image.png"].sort());
    const repoSecond = await repo.getSnapshot(second.manifest.id);
    expect(repoSecond.files).toHaveLength(3);
    expect(second.manifest.stats).toMatchObject({ added: 1, modified: 2, deleted: 1, unchanged: 0 });

    // Only the attachment changes now: Markdown delta has nothing to publish; all-files delta has one.
    await writeFiles(vault, { "attachments/image.png": binaryBytes(4096, 29) });
    clock.now = new Date("2026-12-19T09:00:00.789Z");
    const third = await engine().run("incremental");
    const thirdFolder = third.manifest.backupFolderName;
    const noMarkdown = await materializeReadableBackup(repo, third.manifest, "delta-markdown", { now: () => clock.now });
    expect(noMarkdown).toMatchObject({ files: 0, uploadedFiles: 0, totalBytes: 0, folderCreated: false });
    expect(await target.list(readableBackupPrefix(thirdFolder))).toEqual([]);
    expect(await exists(path.join(targetRoot, thirdFolder))).toBe(false);
    const changedOnly = await materializeReadableBackup(repo, third.manifest, "delta-all", { now: () => clock.now });
    expect(changedOnly).toMatchObject({ files: 1, uploadedFiles: 1, folderCreated: true });
    expect((await target.list(readableBackupPrefix(thirdFolder))).map((entry) => entry.key)).toEqual([
      readableBackupFileKey(thirdFolder, "attachments/image.png"),
    ]);
    // The old complete folders and internal versions remain intact.
    expect(await text(firstFolder, "Notes/B.md")).toBe("B source");
    expect(await text(secondFolder, "Notes/C.md")).toBe("C added");
    expect((await repo.getSnapshot(third.manifest.id)).files).toHaveLength(3);
  });
});
