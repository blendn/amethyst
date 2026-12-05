import { useState } from "react";
import { Field } from "../../components/Field";
import { Modal } from "../../components/Modal";

type FolderEditorProps = {
  mode: "create" | "rename";
  initialName?: string;
  busy: boolean;
  error: string;
  onCancel: () => void;
  onSave: (name: string) => void;
};

export function FolderEditor({
  mode,
  initialName = "",
  busy,
  error,
  onCancel,
  onSave,
}: FolderEditorProps) {
  const [name, setName] = useState(initialName);
  const action = mode === "create" ? "Create folder" : "Rename folder";

  return (
    <Modal
      className="folder-modal"
      eyebrow="ENCRYPTED FOLDER"
      title={mode === "create" ? "New folder" : "Rename folder"}
      error={error}
      submitLabel={busy ? "Encrypting…" : action}
      submitDisabled={busy || !name.trim()}
      onCancel={onCancel}
      onSubmit={() => onSave(name)}
    >
      <Field label="Folder name" value={name} onChange={setName} autoFocus />
    </Modal>
  );
}
