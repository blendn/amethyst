import { devices, expect, test, type Page } from "@playwright/test";
import {
  acceptNextConfirm,
  addEntry,
  createAccount,
  entryCard,
  navItem,
  vaultHeading,
  vaultNav,
} from "./helpers";

// CI installs Chromium only, so phone presets run in Chromium with their
// viewport, touch, and user-agent settings.
const { defaultBrowserType: _iphoneBrowser, ...iphoneSe } =
  devices["iPhone SE (3rd gen)"];
const { defaultBrowserType: _pixelBrowser, ...pixel7 } = devices["Pixel 7"];

const phones = [
  { name: "Pixel 7", device: pixel7 },
  { name: "iPhone SE", device: iphoneSe },
];

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

for (const phone of phones) {
  test.describe(`${phone.name} layout`, () => {
    test.use(phone.device);

    test("switches folders and favorites from the navigation drawer", async ({
      page,
    }) => {
      await createAccount(page, "mobile-nav");
      const toggle = page.getByRole("button", { name: "Folders & favorites" });
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await expect(vaultNav(page)).toBeHidden();
      await expectNoHorizontalOverflow(page);

      await toggle.click();
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await expect(vaultNav(page)).toBeVisible();
      await vaultNav(page)
        .getByRole("button", { name: "Create folder" })
        .click();
      const folderDialog = page.getByRole("dialog", { name: "New folder" });
      await folderDialog.getByLabel("Folder name").fill("Travel");
      await folderDialog.getByRole("button", { name: "Create folder" }).click();
      await expect(vaultHeading(page, "Travel")).toBeVisible();
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await expect(toggle).toBeFocused();

      await addEntry(page, { name: "Boarding pass", url: "https://air.test" });
      await page
        .getByRole("button", { name: "Favorite Boarding pass" })
        .click();
      await expect(
        page.getByRole("button", { name: "Favorite Boarding pass" }),
      ).toHaveAttribute("aria-pressed", "true");

      // Keyboard: open with Enter, move into the drawer, close with Escape.
      await toggle.focus();
      await page.keyboard.press("Enter");
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await page.keyboard.press("Tab");
      await expect(navItem(page, "All items")).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await expect(toggle).toBeFocused();

      await toggle.click();
      await navItem(page, "All items").click();
      await expect(vaultHeading(page)).toBeVisible();
      await expect(vaultNav(page)).toBeHidden();

      await toggle.click();
      await navItem(page, "Favorites").click();
      await expect(vaultHeading(page, "Favorites")).toBeVisible();
      await expect(entryCard(page, "Boarding pass")).toBeVisible();

      await toggle.click();
      await page.getByRole("button", { name: "Rename folder Travel" }).click();
      const rename = page.getByRole("dialog", { name: "Rename folder" });
      await rename.getByLabel("Folder name").fill("Trips");
      await rename.getByRole("button", { name: "Rename folder" }).click();
      await expect(navItem(page, "Trips")).toBeVisible();

      acceptNextConfirm(page);
      await page.getByRole("button", { name: "Delete folder Trips" }).click();
      await expect(navItem(page, "Trips")).toHaveCount(0);
      await expectNoHorizontalOverflow(page);

      await page.getByRole("button", { name: "Sign out" }).click();
      await expect(
        page.getByRole("heading", { name: "Sign in" }),
      ).toBeVisible();
    });

    test("reveals, edits and deletes entries from the actions menu", async ({
      page,
    }) => {
      await createAccount(page, "mobile-entry");
      await addEntry(page, {
        name: "Streaming service with a long name",
        username: "viewer@example.com",
        password: "mobile-secret-123",
      });
      await addEntry(page, { name: "Forum" });
      await expectNoHorizontalOverflow(page);

      const card = entryCard(page, "Streaming service with a long name");
      await expect(
        page.getByRole("button", {
          name: "Delete Streaming service with a long name",
        }),
      ).toBeHidden();
      await expect(card.getByText("mobile-secret-123")).toBeHidden();

      const menuButton = page.getByRole("button", {
        name: "More actions for Streaming service with a long name",
      });
      await menuButton.click();
      await expect(menuButton).toHaveAttribute("aria-expanded", "true");
      const menu = page.getByRole("menu", {
        name: "More actions for Streaming service with a long name",
      });
      await expect(menu.getByRole("menuitem")).toHaveText([
        "Show password",
        "Edit",
        "Delete",
      ]);
      await menu.getByRole("menuitem", { name: "Show password" }).click();
      await expect(menu).toHaveCount(0);
      await expect(card.getByText("mobile-secret-123")).toBeVisible();
      await expectNoHorizontalOverflow(page);

      // Keyboard: arrows move between items, Escape returns to the button.
      await menuButton.focus();
      await page.keyboard.press("Enter");
      await expect(
        menu.getByRole("menuitem", { name: "Hide password" }),
      ).toBeFocused();
      await page.keyboard.press("ArrowDown");
      await expect(menu.getByRole("menuitem", { name: "Edit" })).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(menu).toHaveCount(0);
      await expect(menuButton).toBeFocused();

      await menuButton.click();
      await menu.getByRole("menuitem", { name: "Edit" }).click();
      const editor = page.getByRole("dialog", { name: "Edit entry" });
      await editor.getByLabel("Name", { exact: true }).fill("Streaming");
      await editor.getByRole("button", { name: "Encrypt & save" }).click();
      await expect(editor).toHaveCount(0);
      await expect(entryCard(page, "Streaming")).toContainText(
        "viewer@example.com",
      );

      await page
        .getByRole("button", { name: "More actions for Forum" })
        .click();
      acceptNextConfirm(page);
      await page
        .getByRole("menu", { name: "More actions for Forum" })
        .getByRole("menuitem", { name: "Delete" })
        .click();
      await expect(entryCard(page, "Forum")).toHaveCount(0);
      await expect(entryCard(page, "Streaming")).toBeVisible();
    });
  });
}
