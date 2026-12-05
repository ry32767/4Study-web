export async function navigate(page, label) {
  const nav = page.locator("#main-navigation");
  await nav.waitFor({ state: "attached" });
  if (label === "暗記シート") {
    if (!(await page.getByRole("navigation", { name: "学習方法" }).isVisible()))
      await navigate(page, "教科別の演習");
    await page
      .getByRole("navigation", { name: "学習方法" })
      .getByRole("link", { name: label, exact: true })
      .click();
    return;
  }
  const toggle = page.getByRole("button", { name: "メニュー", exact: true });
  if ((await toggle.isVisible()) && !(await nav.isVisible()))
    await toggle.click();
  await nav.getByRole("link", { name: label, exact: true }).click();
}
