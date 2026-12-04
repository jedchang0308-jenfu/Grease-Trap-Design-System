// Shared real-browser steps for the two-mode session regression.
import type { Page } from "@playwright/test";
export async function createCalculatedReport(page: Page) {
  await page.getByRole("link", { name: "建立案件" }).first().click();
  await page.getByRole("button", { name: "下一步" }).click();
  await page.getByText("算法 A／B 比較", { exact: true }).click();
  await page.getByRole("button", { name: "填寫基本資料" }).click();
  await page.getByLabel("案件名稱（選填）").fill("單機與整合共用案件");
  await page.getByRole("button", { name: "建立案件" }).last().click();
  await page.getByRole("heading", { name: "單機與整合共用案件" }).waitFor();
  await page
    .getByLabel("算法 B 餐飲種類", { exact: true })
    .selectOption("CHINESE");
  await page.getByRole("spinbutton", { name: "每日用餐人數" }).fill("120");
  await page.getByRole("button", { name: "開始計算" }).click();
  await page.getByRole("link", { name: "預覽報告草稿" }).click();
  await page.locator('iframe[title="客戶設計計算報告草稿預覽"]').waitFor();
}
