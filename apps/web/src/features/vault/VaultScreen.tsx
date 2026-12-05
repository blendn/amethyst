import {
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import { api, isStaleWrite, type SessionData } from "../../api";
import { ActionsMenu } from "../../components/ActionsMenu";
import {
  encryptVaultObject,
  type VaultEntry,
  type VaultFolder,
} from "../../crypto";
import type { EntryRecord, FolderRecord } from "../../state/vault-state";
import { IDLE_LOCK_MINUTES } from "../../state/idle-lock";
import {
  EntryEditor,
  emptyEditor,
  toEditorState,
  type EditorState,
} from "./EntryEditor";
import { EntryIcon } from "./EntryIcon";
import { FolderEditor } from "./FolderEditor";
import { loadVault } from "./loadVault";

type VaultScreenProps = {
  session: SessionData;
  vaultKey: CryptoKey;
  entries: EntryRecord[];
  setEntries: Dispatch<SetStateAction<EntryRecord[]>>;
  folders: FolderRecord[];
  setFolders: Dispatch<SetStateAction<FolderRecord[]>>;
  busy: boolean;
  setBusy: (value: boolean) => void;
  error: string;
  setError: (value: string) => void;
  onLock: () => void;
  onLogout: () => void;
};

type EntryTarget = EntryRecord | "new";
type FolderTarget =
  { mode: "create" } | { mode: "rename"; record: FolderRecord };
type LoadedVault = Awaited<ReturnType<typeof loadVault>>;

const VAULT_RELOADED =
  "Your vault changed in another session, so this change was not saved. The latest version has been loaded; review it and try again.";

function messageOf(caught: unknown, fallback: string) {
  return caught instanceof Error ? caught.message : fallback;
}

export function VaultScreen({
  session,
  vaultKey,
  entries,
  setEntries,
  folders,
  setFolders,
  busy,
  setBusy,
  error,
  setError,
  onLock,
  onLogout,
}: VaultScreenProps) {
  const [query, setQuery] = useState("");
  const [editing, setEditing] = useState<EntryTarget | null>(null);
  const [folderDialog, setFolderDialog] = useState<FolderTarget | null>(null);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [view, setView] = useState<"all" | "favorites" | string>("all");
  const [navOpen, setNavOpen] = useState(false);
  const navToggle = useRef<HTMLButtonElement>(null);
  const sortedFolders = useMemo(
    () =>
      [...folders].sort((left, right) =>
        left.folder.name.localeCompare(right.folder.name),
      ),
    [folders],
  );
  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return entries.filter(({ entry }) => {
      const inView =
        view === "all" ||
        (view === "favorites" ? entry.favorite : entry.folderId === view);
      const matches =
        !needle ||
        [entry.name, entry.username, entry.url].some((value) =>
          value.toLocaleLowerCase().includes(needle),
        );
      return inView && matches;
    });
  }, [entries, query, view]);
  const viewTitle =
    view === "all"
      ? "Your vault"
      : view === "favorites"
        ? "Favorites"
        : (folders.find(({ folder }) => folder.objectId === view)?.folder
            .name ?? "Folder");
  const dialogOpen = editing !== null || folderDialog !== null;

  function closeNav() {
    if (!navOpen) return;
    setNavOpen(false);
    navToggle.current?.focus();
  }

  function selectView(next: typeof view) {
    setView(next);
    closeNav();
  }

  function openEditor(target: EntryTarget) {
    setError("");
    setEditing(target);
  }

  function openFolderDialog(target: FolderTarget) {
    setError("");
    setFolderDialog(target);
  }

  /**
   * The server rejects writes based on a stale revision. Replace local state
   * with the authoritative vault instead of retrying, so nothing written by
   * another session is overwritten without the user seeing it first.
   */
  async function recover(
    caught: unknown,
    fallback: string,
    describe?: (latest: LoadedVault) => string | undefined,
  ) {
    if (!isStaleWrite(caught)) {
      setError(messageOf(caught, fallback));
      return;
    }
    try {
      const latest = await loadVault(vaultKey, session);
      setEntries(latest.entries);
      setFolders(latest.folders);
      setView((current) =>
        current === "all" ||
        current === "favorites" ||
        latest.folders.some(({ folder }) => folder.objectId === current)
          ? current
          : "all",
      );
      setError(describe?.(latest) ?? VAULT_RELOADED);
    } catch (reloadError) {
      setError(
        `Your vault changed in another session and could not be reloaded (${messageOf(reloadError, "unknown error")}). Lock and unlock the vault to refresh it.`,
      );
    }
  }

  async function save(editor: EditorState) {
    const target = editing;
    if (!target) return;
    setBusy(true);
    setError("");
    try {
      const now = new Date().toISOString();
      if (target === "new") {
        const entry: VaultEntry = {
          ...toEditorState(editor),
          schemaVersion: 1,
          objectType: "login",
          objectId: crypto.randomUUID(),
          createdAt: now,
          updatedAt: now,
        };
        const encrypted = await encryptVaultObject(
          vaultKey,
          session.userId,
          entry,
        );
        const envelope = await api.createObject(encrypted);
        setEntries((current) => [{ entry, envelope }, ...current]);
      } else {
        const entry: VaultEntry = {
          ...target.entry,
          ...toEditorState(editor),
          updatedAt: now,
        };
        const encrypted = await encryptVaultObject(
          vaultKey,
          session.userId,
          entry,
        );
        const envelope = await api.updateObject(entry.objectId, {
          ...encrypted,
          expectedRevision: target.envelope.revision,
        });
        setEntries((current) =>
          current.map((record) =>
            record.entry.objectId === entry.objectId
              ? { entry, envelope }
              : record,
          ),
        );
      }
      setEditing(null);
    } catch (caught) {
      // The editor stays open with the user's draft in every failure case.
      await recover(caught, "Could not save entry.", (latest) => {
        if (target === "new") return undefined;
        const current = latest.entries.find(
          ({ entry }) => entry.objectId === target.entry.objectId,
        );
        if (current) {
          setEditing(current);
          return "This entry was changed in another session and the latest version has been loaded. Your edits are still in this form: save again to replace the other version, or cancel to keep it.";
        }
        setEditing("new");
        return "This entry was deleted in another session. Your edits are still in this form: save to keep them as a new entry, or cancel to discard them.";
      });
    } finally {
      setBusy(false);
    }
  }

  async function remove(record: EntryRecord) {
    if (!window.confirm(`Delete “${record.entry.name}”?`)) return;
    setBusy(true);
    setError("");
    try {
      await api.deleteObject(record.entry.objectId, record.envelope.revision);
      setEntries((current) =>
        current.filter(({ entry }) => entry.objectId !== record.entry.objectId),
      );
    } catch (caught) {
      await recover(
        caught,
        "Could not delete entry.",
        () =>
          "This entry changed in another session, so it was not deleted. The latest version has been loaded; review it and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  async function toggleFavorite(record: EntryRecord) {
    setBusy(true);
    setError("");
    try {
      const entry: VaultEntry = {
        ...record.entry,
        favorite: !record.entry.favorite,
        updatedAt: new Date().toISOString(),
      };
      const encrypted = await encryptVaultObject(
        vaultKey,
        session.userId,
        entry,
      );
      const envelope = await api.updateObject(entry.objectId, {
        ...encrypted,
        expectedRevision: record.envelope.revision,
      });
      setEntries((current) =>
        current.map((item) =>
          item.entry.objectId === entry.objectId ? { entry, envelope } : item,
        ),
      );
    } catch (caught) {
      await recover(caught, "Could not update favorite.");
    } finally {
      setBusy(false);
    }
  }

  async function createFolder(name: string) {
    setBusy(true);
    setError("");
    try {
      const now = new Date().toISOString();
      const folder: VaultFolder = {
        schemaVersion: 1,
        objectType: "folder",
        objectId: crypto.randomUUID(),
        name: name.trim(),
        createdAt: now,
        updatedAt: now,
      };
      const encrypted = await encryptVaultObject(
        vaultKey,
        session.userId,
        folder,
      );
      const envelope = await api.createObject(encrypted);
      setFolders((current) => [...current, { folder, envelope }]);
      selectView(folder.objectId);
      setFolderDialog(null);
    } catch (caught) {
      await recover(caught, "Could not create folder.");
    } finally {
      setBusy(false);
    }
  }

  async function renameFolder(record: FolderRecord, name: string) {
    setBusy(true);
    setError("");
    try {
      const folder: VaultFolder = {
        ...record.folder,
        name: name.trim(),
        updatedAt: new Date().toISOString(),
      };
      const encrypted = await encryptVaultObject(
        vaultKey,
        session.userId,
        folder,
      );
      const envelope = await api.updateObject(folder.objectId, {
        ...encrypted,
        expectedRevision: record.envelope.revision,
      });
      setFolders((current) =>
        current.map((item) =>
          item.folder.objectId === folder.objectId
            ? { folder, envelope }
            : item,
        ),
      );
      setFolderDialog(null);
    } catch (caught) {
      await recover(caught, "Could not rename folder.", (latest) => {
        const current = latest.folders.find(
          ({ folder }) => folder.objectId === record.folder.objectId,
        );
        if (current) {
          setFolderDialog({ mode: "rename", record: current });
          return "This folder was changed in another session and the latest version has been loaded. Your new name is still in this form: save again to replace the other version, or cancel to keep it.";
        }
        setFolderDialog({ mode: "create" });
        return "This folder was deleted in another session. Save to create a new folder with this name, or cancel.";
      });
    } finally {
      setBusy(false);
    }
  }

  async function removeFolder(record: FolderRecord) {
    if (
      !window.confirm(
        `Delete “${record.folder.name}”? Entries inside it will move to All items.`,
      )
    )
      return;
    setBusy(true);
    setError("");
    try {
      const affected = entries.filter(
        ({ entry }) => entry.folderId === record.folder.objectId,
      );
      // Settle every move before reacting so a conflict reload cannot race
      // with writes that are still in flight.
      const results = await Promise.allSettled(
        affected.map(async (item) => {
          const entry: VaultEntry = {
            ...item.entry,
            folderId: null,
            updatedAt: new Date().toISOString(),
          };
          const encrypted = await encryptVaultObject(
            vaultKey,
            session.userId,
            entry,
          );
          const envelope = await api.updateObject(entry.objectId, {
            ...encrypted,
            expectedRevision: item.envelope.revision,
          });
          return { entry, envelope };
        }),
      );
      const failure = results.find((result) => result.status === "rejected");
      if (failure) throw failure.reason;
      const moved = results.flatMap((result) =>
        result.status === "fulfilled" ? [result.value] : [],
      );
      await api.deleteObject(record.folder.objectId, record.envelope.revision);
      const movedById = new Map(
        moved.map((item) => [item.entry.objectId, item]),
      );
      setEntries((current) =>
        current.map((item) => movedById.get(item.entry.objectId) ?? item),
      );
      setFolders((current) =>
        current.filter(
          ({ folder }) => folder.objectId !== record.folder.objectId,
        ),
      );
      if (view === record.folder.objectId) setView("all");
    } catch (caught) {
      await recover(
        caught,
        "Could not delete folder.",
        () =>
          "Your vault changed in another session, so the folder was not deleted. The latest version has been loaded; review it and try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={`vault-layout${navOpen ? " nav-open" : ""}`}>
      <div className="mobile-nav-bar">
        <button
          ref={navToggle}
          type="button"
          className="nav-toggle"
          aria-expanded={navOpen}
          aria-controls="vault-navigation"
          onClick={() => setNavOpen((current) => !current)}
        >
          <span aria-hidden="true">☰</span> Folders &amp; favorites
        </button>
      </div>
      <aside
        id="vault-navigation"
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !navOpen) return;
          event.preventDefault();
          closeNav();
        }}
      >
        <nav aria-label="Vault">
          <span className="side-label">VAULT</span>
          <button
            type="button"
            className={view === "all" ? "nav-active" : ""}
            aria-current={view === "all" ? "true" : undefined}
            onClick={() => selectView("all")}
          >
            <span aria-hidden="true">◇</span> All items{" "}
            <strong>{entries.length}</strong>
          </button>
          <button
            type="button"
            className={view === "favorites" ? "nav-active" : ""}
            aria-current={view === "favorites" ? "true" : undefined}
            onClick={() => selectView("favorites")}
          >
            <span aria-hidden="true">☆</span> Favorites{" "}
            <strong>
              {entries.filter(({ entry }) => entry.favorite).length}
            </strong>
          </button>
          <div className="folder-heading">
            <span className="side-label">FOLDERS</span>
            <button
              type="button"
              title="Create folder"
              aria-label="Create folder"
              onClick={() => openFolderDialog({ mode: "create" })}
            >
              ＋
            </button>
          </div>
          <div className="folder-list">
            {sortedFolders.map((record) => (
              <div className="folder-row" key={record.folder.objectId}>
                <button
                  type="button"
                  className={
                    view === record.folder.objectId ? "nav-active" : ""
                  }
                  aria-current={
                    view === record.folder.objectId ? "true" : undefined
                  }
                  onClick={() => selectView(record.folder.objectId)}
                >
                  <span aria-hidden="true">□</span> {record.folder.name}{" "}
                  <strong>
                    {
                      entries.filter(
                        ({ entry }) =>
                          entry.folderId === record.folder.objectId,
                      ).length
                    }
                  </strong>
                </button>
                <button
                  type="button"
                  className="folder-action"
                  title={`Rename folder ${record.folder.name}`}
                  aria-label={`Rename folder ${record.folder.name}`}
                  disabled={busy}
                  onClick={() => openFolderDialog({ mode: "rename", record })}
                >
                  ✎
                </button>
                <button
                  type="button"
                  className="folder-action folder-delete"
                  title={`Delete folder ${record.folder.name}`}
                  aria-label={`Delete folder ${record.folder.name}`}
                  disabled={busy}
                  onClick={() => void removeFolder(record)}
                >
                  ×
                </button>
              </div>
            ))}
            {folders.length === 0 && (
              <p className="folder-empty">No folders yet</p>
            )}
          </div>
        </nav>
        <div className="account">
          <span>{session.email}</span>
          <button type="button" onClick={onLogout}>
            Sign out
          </button>
        </div>
      </aside>
      <div className="vault-main">
        <div className="vault-toolbar">
          <div>
            <h1>{viewTitle}</h1>
            <p className="muted">
              {filtered.length} {filtered.length === 1 ? "entry" : "entries"} ·
              decrypted locally · locks after {IDLE_LOCK_MINUTES} minutes of
              inactivity
            </p>
          </div>
          <div className="toolbar-actions">
            <button className="secondary" onClick={onLock}>
              ▣ Lock
            </button>
            <button
              className="primary compact"
              onClick={() => openEditor("new")}
            >
              ＋ New entry
            </button>
          </div>
        </div>
        <div className="search">
          <span>⌕</span>
          <input
            aria-label="Search vault"
            placeholder="Search names, usernames, and websites…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        {error && !dialogOpen && (
          <div className="error" role="alert">
            {error}
          </div>
        )}
        <div className="entry-list">
          {filtered.length === 0 ? (
            <div className="empty">
              <div>◇</div>
              <h3>
                {entries.length ? "No matching entries" : "Your vault is empty"}
              </h3>
              <p>
                {entries.length
                  ? "Try another search."
                  : "Create your first encrypted credential."}
              </p>
            </div>
          ) : (
            filtered.map((record) => {
              const { entry } = record;
              const isRevealed = revealed === entry.objectId;
              const toggleReveal = () =>
                setRevealed(isRevealed ? null : entry.objectId);
              return (
                <article
                  className="entry"
                  key={entry.objectId}
                  aria-label={entry.name}
                >
                  <EntryIcon name={entry.name} url={entry.url} />
                  <div className="entry-summary">
                    <strong>{entry.name}</strong>
                    <span>{entry.username || "No username"}</span>
                    <small>{entry.url}</small>
                  </div>
                  <code className={isRevealed ? "revealed" : undefined}>
                    {isRevealed ? entry.password : "••••••••••••"}
                  </code>
                  <button
                    type="button"
                    className={`icon-button favorite${entry.favorite ? " active" : ""}`}
                    title={
                      entry.favorite
                        ? "Remove from favorites"
                        : "Add to favorites"
                    }
                    aria-label={`Favorite ${entry.name}`}
                    aria-pressed={entry.favorite}
                    disabled={busy}
                    onClick={() => void toggleFavorite(record)}
                  >
                    {entry.favorite ? "★" : "☆"}
                  </button>
                  <button
                    type="button"
                    className="icon-button entry-inline-action"
                    title={isRevealed ? "Hide password" : "Reveal password"}
                    aria-label={`Show password for ${entry.name}`}
                    aria-pressed={isRevealed}
                    onClick={toggleReveal}
                  >
                    ◉
                  </button>
                  <button
                    type="button"
                    className="icon-button entry-inline-action"
                    title="Edit"
                    aria-label={`Edit ${entry.name}`}
                    onClick={() => openEditor(record)}
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    className="icon-button danger entry-inline-action"
                    title="Delete"
                    aria-label={`Delete ${entry.name}`}
                    disabled={busy}
                    onClick={() => void remove(record)}
                  >
                    ×
                  </button>
                  <ActionsMenu
                    className="entry-actions-menu"
                    label={`More actions for ${entry.name}`}
                    actions={[
                      {
                        label: isRevealed ? "Hide password" : "Show password",
                        onSelect: toggleReveal,
                      },
                      { label: "Edit", onSelect: () => openEditor(record) },
                      {
                        label: "Delete",
                        danger: true,
                        disabled: busy,
                        onSelect: () => void remove(record),
                      },
                    ]}
                  />
                </article>
              );
            })
          )}
        </div>
      </div>
      {editing && (
        <EntryEditor
          mode={editing === "new" ? "create" : "edit"}
          initial={
            editing === "new"
              ? {
                  ...emptyEditor,
                  folderId:
                    view !== "all" && view !== "favorites" ? view : null,
                }
              : editing.entry
          }
          folders={sortedFolders}
          busy={busy}
          error={error}
          onCancel={() => {
            setEditing(null);
            setError("");
          }}
          onSave={save}
        />
      )}
      {folderDialog && (
        <FolderEditor
          mode={folderDialog.mode}
          initialName={
            folderDialog.mode === "rename"
              ? folderDialog.record.folder.name
              : ""
          }
          busy={busy}
          error={error}
          onCancel={() => {
            setFolderDialog(null);
            setError("");
          }}
          onSave={(name) =>
            void (folderDialog.mode === "rename"
              ? renameFolder(folderDialog.record, name)
              : createFolder(name))
          }
        />
      )}
    </section>
  );
}
