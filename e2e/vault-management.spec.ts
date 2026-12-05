import { expect, test } from "@playwright/test";
import {
  acceptNextConfirm,
  addEntry,
  createAccount,
  createFolder,
  dismissNextConfirm,
  entryCard,
  lockAndUnlock,
  navItem,
  vaultHeading,
} from "./helpers";

test("edits and deletes entries", async ({ page }) => {
  await createAccount(page, "entries");
  await addEntry(page, {
    name: "Mail",
    username: "old@example.com",
    url: "https://mail.example.com",
  });
  await addEntry(page, { name: "Bank", username: "saver@example.com" });

  await page.getByRole("button", { name: "Edit Mail" }).click();
  const editor = page.getByRole("dialog", { name: "Edit entry" });
  await expect(editor.getByLabel("Name", { exact: true })).toHaveValue("Mail");
  await expect(editor.getByLabel("Username", { exact: true })).toHaveValue(
    "old@example.com",
  );
  await editor.getByLabel("Name", { exact: true }).fill("Work mail");
  await editor.getByLabel("Username", { exact: true }).fill("new@example.com");
  await editor.getByLabel("Secure notes").fill("rotated in e2e");
  await editor.getByRole("button", { name: "Encrypt & save" }).click();
  await expect(editor).toHaveCount(0);
  await expect(entryCard(page, "Mail")).toHaveCount(0);
  await expect(entryCard(page, "Work mail")).toContainText("new@example.com");

  dismissNextConfirm(page);
  await page.getByRole("button", { name: "Delete Bank" }).click();
  await expect(entryCard(page, "Bank")).toBeVisible();

  acceptNextConfirm(page);
  await page.getByRole("button", { name: "Delete Bank" }).click();
  await expect(entryCard(page, "Bank")).toHaveCount(0);

  await lockAndUnlock(page);
  await expect(entryCard(page, "Work mail")).toContainText("new@example.com");
  await expect(entryCard(page, "Bank")).toHaveCount(0);
  await page.getByRole("button", { name: "Edit Work mail" }).click();
  await expect(
    page.getByRole("dialog", { name: "Edit entry" }).getByLabel("Secure notes"),
  ).toHaveValue("rotated in e2e");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("creates, renames and deletes folders", async ({ page }) => {
  await createAccount(page, "folders");
  await createFolder(page, "Work");
  await expect(navItem(page, "Work")).toHaveAttribute("aria-current", "true");
  await addEntry(page, { name: "Work wiki" });

  await navItem(page, "All items").click();
  await addEntry(page, { name: "Personal mail" });
  await expect(navItem(page, "Work")).toHaveText(/Work 1$/);

  await navItem(page, "Work").click();
  await expect(vaultHeading(page, "Work")).toBeVisible();
  await expect(entryCard(page, "Work wiki")).toBeVisible();
  await expect(entryCard(page, "Personal mail")).toHaveCount(0);

  await page.getByRole("button", { name: "Rename folder Work" }).click();
  const rename = page.getByRole("dialog", { name: "Rename folder" });
  await expect(rename.getByLabel("Folder name")).toHaveValue("Work");
  await rename.getByLabel("Folder name").fill("Projects");
  await rename.getByRole("button", { name: "Rename folder" }).click();
  await expect(rename).toHaveCount(0);
  await expect(vaultHeading(page, "Projects")).toBeVisible();
  await expect(navItem(page, "Work")).toHaveCount(0);

  await lockAndUnlock(page);
  await navItem(page, "Projects").click();
  await expect(entryCard(page, "Work wiki")).toBeVisible();

  acceptNextConfirm(page);
  await page.getByRole("button", { name: "Delete folder Projects" }).click();
  await expect(navItem(page, "Projects")).toHaveCount(0);
  await expect(vaultHeading(page)).toBeVisible();
  await expect(entryCard(page, "Work wiki")).toBeVisible();
  await expect(page.getByText("No folders yet")).toBeVisible();

  await lockAndUnlock(page);
  await expect(navItem(page, "Projects")).toHaveCount(0);
  await page.getByRole("button", { name: "Edit Work wiki" }).click();
  await expect(
    page.getByRole("dialog", { name: "Edit entry" }).getByLabel("Folder"),
  ).toHaveValue("");
});

test("toggles favorites and filters by them", async ({ page }) => {
  await createAccount(page, "favorites");
  await addEntry(page, { name: "Alpha" });
  await addEntry(page, { name: "Beta" });
  await addEntry(page, { name: "Gamma" });

  const favoriteBeta = page.getByRole("button", { name: "Favorite Beta" });
  await expect(favoriteBeta).toHaveAttribute("aria-pressed", "false");
  await favoriteBeta.click();
  await expect(favoriteBeta).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Favorite Gamma" }).click();
  await expect(navItem(page, "Favorites")).toHaveText(/Favorites 2$/);

  await navItem(page, "Favorites").click();
  await expect(vaultHeading(page, "Favorites")).toBeVisible();
  await expect(page.getByRole("article")).toHaveCount(2);
  await expect(entryCard(page, "Alpha")).toHaveCount(0);

  await page.getByRole("button", { name: "Favorite Gamma" }).click();
  await expect(entryCard(page, "Gamma")).toHaveCount(0);
  await expect(page.getByRole("article")).toHaveCount(1);

  await lockAndUnlock(page);
  await expect(navItem(page, "Favorites")).toHaveText(/Favorites 1$/);
  await navItem(page, "Favorites").click();
  await expect(page.getByRole("article")).toHaveCount(1);
  await expect(entryCard(page, "Beta")).toBeVisible();

  await page.getByLabel("Search vault").fill("gamma");
  await expect(page.getByText("No matching entries")).toBeVisible();
  await navItem(page, "All items").click();
  await expect(entryCard(page, "Gamma")).toBeVisible();
});

test("renders entry icons locally without requests to other origins", async ({
  page,
  baseURL,
}) => {
  const appOrigin = new URL(baseURL!).origin;
  const requests: { url: string; type: string }[] = [];
  page.context().on("request", (request) => {
    if (/^https?:/.test(request.url()))
      requests.push({ url: request.url(), type: request.resourceType() });
  });

  await createAccount(page, "icons");
  await addEntry(page, { name: "example", url: "https://www.example.com/a" });
  await addEntry(page, { name: "Intranet", url: "http://intranet.test" });
  await addEntry(page, { name: "★ Starred", url: "https://example.org" });
  await page.reload();
  await page.getByLabel("Master password").fill("correct horse battery staple");
  await page.getByRole("button", { name: "Unlock", exact: true }).click();
  await expect(entryCard(page, "example")).toBeVisible();

  await expect(page.locator("article.entry img")).toHaveCount(0);
  await expect(entryCard(page, "example").locator(".entry-icon")).toHaveText(
    "E",
  );
  await expect(entryCard(page, "★ Starred").locator(".entry-icon")).toHaveText(
    "S",
  );

  await page.waitForLoadState("networkidle");
  expect(requests.filter(({ type }) => type === "image")).toEqual([]);
  expect(
    requests.filter(({ url }) => new URL(url).origin !== appOrigin),
  ).toEqual([]);
});
