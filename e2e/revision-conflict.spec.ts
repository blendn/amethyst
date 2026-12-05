import { expect, test, type Page } from "@playwright/test";
import {
  acceptNextConfirm,
  addEntry,
  createAccount,
  entryCard,
  signIn,
} from "./helpers";

function rejectedWrite(page: Page, method: "PUT" | "DELETE") {
  return page.waitForResponse(
    (response) =>
      response.request().method() === method &&
      response.url().includes("/api/v1/vault/objects/") &&
      response.status() === 409,
  );
}

test("recovers from a stale save without losing either session's data", async ({
  page,
  browser,
  baseURL,
}) => {
  const email = await createAccount(page, "conflict");
  await addEntry(page, {
    name: "Shared login",
    username: "first@example.com",
  });

  const otherContext = await browser.newContext({ baseURL: baseURL! });
  try {
    const other = await otherContext.newPage();
    await signIn(other, email);
    await other.getByRole("button", { name: "Edit Shared login" }).click();
    const otherEditor = other.getByRole("dialog", { name: "Edit entry" });
    await otherEditor
      .getByLabel("Username", { exact: true })
      .fill("second@example.com");
    await otherEditor.getByRole("button", { name: "Encrypt & save" }).click();
    await expect(otherEditor).toHaveCount(0);

    // The first page still holds the old revision; its save must be rejected.
    await page.getByRole("button", { name: "Edit Shared login" }).click();
    const editor = page.getByRole("dialog", { name: "Edit entry" });
    await editor
      .getByLabel("Username", { exact: true })
      .fill("third@example.com");
    await editor.getByLabel("Secure notes").fill("draft kept after conflict");
    const conflict = rejectedWrite(page, "PUT");
    await editor.getByRole("button", { name: "Encrypt & save" }).click();
    await conflict;

    await expect(editor.getByRole("alert")).toContainText(
      "changed in another session",
    );
    await expect(editor.getByLabel("Username", { exact: true })).toHaveValue(
      "third@example.com",
    );
    await expect(editor.getByLabel("Secure notes")).toHaveValue(
      "draft kept after conflict",
    );
    // The vault behind the dialog was reloaded with the other session's save.
    await expect(entryCard(page, "Shared login")).toContainText(
      "second@example.com",
    );

    // Saving again is an explicit choice and now uses the latest revision.
    await editor.getByRole("button", { name: "Encrypt & save" }).click();
    await expect(editor).toHaveCount(0);
    await expect(entryCard(page, "Shared login")).toContainText(
      "third@example.com",
    );

    // The other session is now stale too: its delete is refused, not applied.
    const staleDelete = rejectedWrite(other, "DELETE");
    acceptNextConfirm(other);
    await other.getByRole("button", { name: "Delete Shared login" }).click();
    await staleDelete;
    await expect(other.getByRole("alert")).toContainText(
      "changed in another session, so it was not deleted",
    );
    await expect(entryCard(other, "Shared login")).toContainText(
      "third@example.com",
    );

    await other.reload();
    await other
      .getByLabel("Master password")
      .fill("correct horse battery staple");
    await other.getByRole("button", { name: "Unlock", exact: true }).click();
    await expect(entryCard(other, "Shared login")).toContainText(
      "third@example.com",
    );
    await other.getByRole("button", { name: "Edit Shared login" }).click();
    await expect(
      other
        .getByRole("dialog", { name: "Edit entry" })
        .getByLabel("Secure notes"),
    ).toHaveValue("draft kept after conflict");
  } finally {
    await otherContext.close();
  }
});

test("keeps a draft when the entry was deleted in another session", async ({
  page,
  browser,
  baseURL,
}) => {
  const email = await createAccount(page, "conflict-deleted");
  await addEntry(page, { name: "Old router", username: "admin" });

  const otherContext = await browser.newContext({ baseURL: baseURL! });
  try {
    const other = await otherContext.newPage();
    await signIn(other, email);
    acceptNextConfirm(other);
    await other.getByRole("button", { name: "Delete Old router" }).click();
    await expect(entryCard(other, "Old router")).toHaveCount(0);
  } finally {
    await otherContext.close();
  }

  await page.getByRole("button", { name: "Edit Old router" }).click();
  const editor = page.getByRole("dialog", { name: "Edit entry" });
  await editor.getByLabel("Username", { exact: true }).fill("root");
  const conflict = rejectedWrite(page, "PUT");
  await editor.getByRole("button", { name: "Encrypt & save" }).click();
  await conflict;

  const recovered = page.getByRole("dialog", { name: "New entry" });
  await expect(recovered.getByRole("alert")).toContainText(
    "deleted in another session",
  );
  await expect(recovered.getByLabel("Username", { exact: true })).toHaveValue(
    "root",
  );
  await expect(entryCard(page, "Old router")).toHaveCount(0);

  await recovered.getByRole("button", { name: "Encrypt & save" }).click();
  await expect(recovered).toHaveCount(0);
  await expect(entryCard(page, "Old router")).toContainText("root");
});
