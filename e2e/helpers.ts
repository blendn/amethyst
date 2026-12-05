import { expect, type Locator, type Page } from "@playwright/test";

export const masterPassword = "correct horse battery staple";

export function uniqueEmail(label: string) {
  return `e2e-${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

export function vaultHeading(page: Page, name = "Your vault") {
  return page.getByRole("heading", { level: 1, name, exact: true });
}

export async function createAccount(page: Page, label: string) {
  const email = uniqueEmail(label);
  await page.goto("/");
  await page.getByRole("button", { name: "Create account" }).click();
  await page.getByLabel("Email").fill(email);
  await page
    .getByLabel("Master password", { exact: true })
    .fill(masterPassword);
  await page.getByLabel("Confirm master password").fill(masterPassword);
  await page.getByRole("button", { name: "Create encrypted vault" }).click();
  await expect(vaultHeading(page)).toBeVisible();
  return email;
}

export async function signIn(page: Page, email: string) {
  await page.goto("/");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Master password").fill(masterPassword);
  await page.getByRole("button", { name: "Unlock vault" }).click();
  await expect(vaultHeading(page)).toBeVisible();
}

export async function lockAndUnlock(page: Page) {
  await page.getByRole("button", { name: "Lock" }).click();
  await expect(
    page.getByRole("heading", { name: "Vault locked" }),
  ).toBeVisible();
  await page.getByLabel("Master password").fill(masterPassword);
  await page.getByRole("button", { name: "Unlock", exact: true }).click();
  await expect(vaultHeading(page)).toBeVisible();
}

export type EntryInput = {
  name: string;
  username?: string;
  url?: string;
  password?: string;
};

export async function addEntry(page: Page, input: EntryInput) {
  await page.getByRole("button", { name: "New entry" }).click();
  const dialog = page.getByRole("dialog", { name: "New entry" });
  // Username and website are required fields in the entry form.
  await dialog.getByLabel("Name", { exact: true }).fill(input.name);
  await dialog
    .getByLabel("Username", { exact: true })
    .fill(input.username ?? "demo@example.com");
  await dialog
    .getByLabel("Website", { exact: true })
    .fill(input.url ?? "https://example.com");
  await dialog
    .locator(".password-field input")
    .fill(input.password ?? `pw-${input.name}`);
  await dialog.getByRole("button", { name: "Encrypt & save" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(entryCard(page, input.name)).toBeVisible();
}

export function entryCard(page: Page, name: string) {
  return page.getByRole("article", { name, exact: true });
}

export function vaultNav(page: Page) {
  return page.getByRole("navigation", { name: "Vault" });
}

/** A view button in the vault navigation, e.g. "Favorites 2" for "Favorites". */
export function navItem(page: Page, label: string): Locator {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return vaultNav(page).getByRole("button", {
    name: new RegExp(`^${escaped} \\d+$`),
  });
}

export async function createFolder(page: Page, name: string) {
  await page.getByRole("button", { name: "Create folder" }).click();
  const dialog = page.getByRole("dialog", { name: "New folder" });
  await dialog.getByLabel("Folder name").fill(name);
  await dialog.getByRole("button", { name: "Create folder" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(vaultHeading(page, name)).toBeVisible();
}

/** Accept the next native confirm() dialog. */
export function acceptNextConfirm(page: Page) {
  page.once("dialog", (dialog) => void dialog.accept());
}

export function dismissNextConfirm(page: Page) {
  page.once("dialog", (dialog) => void dialog.dismiss());
}
