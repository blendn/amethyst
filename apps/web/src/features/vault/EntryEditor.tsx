import { useState } from "react";
import { Field } from "../../components/Field";
import { Modal } from "../../components/Modal";
import { generatePassword, type VaultEntry } from "../../crypto";
import type { FolderRecord } from "../../state/vault-state";

export type EditorState = Pick<
  VaultEntry,
  "name" | "username" | "password" | "url" | "notes" | "favorite" | "folderId"
>;

export const emptyEditor: EditorState = {
  name: "",
  username: "",
  password: "",
  url: "",
  notes: "",
  favorite: false,
  folderId: null,
};

/** Copies only the editable fields, never identifiers or timestamps. */
export function toEditorState(source: EditorState): EditorState {
  return {
    name: source.name,
    username: source.username,
    password: source.password,
    url: source.url,
    notes: source.notes,
    favorite: source.favorite,
    folderId: source.folderId,
  };
}

type EntryEditorProps = {
  initial: EditorState;
  mode: "create" | "edit";
  folders: FolderRecord[];
  busy: boolean;
  error: string;
  onCancel: () => void;
  onSave: (editor: EditorState) => void;
};

export function EntryEditor({
  initial,
  mode,
  folders,
  busy,
  error,
  onCancel,
  onSave,
}: EntryEditorProps) {
  const [editor, setEditor] = useState<EditorState>(() =>
    toEditorState(initial),
  );

  function update<K extends keyof EditorState>(key: K, value: EditorState[K]) {
    setEditor((current) => ({ ...current, [key]: value }));
  }

  return (
    <Modal
      className="modal"
      eyebrow="ENCRYPTED LOGIN"
      title={mode === "edit" ? "Edit entry" : "New entry"}
      error={error}
      submitLabel={busy ? "Encrypting…" : "Encrypt & save"}
      submitDisabled={busy || !editor.name || !editor.password}
      onCancel={onCancel}
      onSubmit={() => onSave(editor)}
    >
      <Field
        label="Name"
        value={editor.name}
        onChange={(value) => update("name", value)}
        autoFocus
      />
      <div className="field-row">
        <Field
          label="Username"
          value={editor.username}
          onChange={(value) => update("username", value)}
        />
        <Field
          label="Website"
          type="url"
          value={editor.url}
          onChange={(value) => update("url", value)}
        />
      </div>
      <label className="field">
        <span>Password</span>
        <div className="password-field">
          <input
            required
            value={editor.password}
            onChange={(event) => update("password", event.target.value)}
          />
          <button
            type="button"
            onClick={() => update("password", generatePassword())}
          >
            Generate
          </button>
        </div>
      </label>
      <label className="field">
        <span>Folder</span>
        <select
          value={editor.folderId ?? ""}
          onChange={(event) => update("folderId", event.target.value || null)}
        >
          <option value="">No folder</option>
          {folders.map(({ folder }) => (
            <option key={folder.objectId} value={folder.objectId}>
              {folder.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Secure notes</span>
        <textarea
          rows={4}
          value={editor.notes}
          onChange={(event) => update("notes", event.target.value)}
        />
      </label>
      <label className="check">
        <input
          type="checkbox"
          checked={editor.favorite}
          onChange={(event) => update("favorite", event.target.checked)}
        />{" "}
        Mark as favorite
      </label>
    </Modal>
  );
}
