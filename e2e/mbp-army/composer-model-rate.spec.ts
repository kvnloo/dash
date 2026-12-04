import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test, expect, openChat, chatRow, composer, send } from "./fixtures";

test.use({ viewport: { width: 390, height: 844 } });

test("composer harness chooser is attached to the input and never sends a turn", async ({ page, bridge }) => {
  await openChat(page, bridge);
  const draft = "A draft stays while the harness chooser opens";
  await composer(page).fill(draft);
  const chooser = page.getByTestId("composer-harness-button");
  await expect(chooser).toBeVisible();
  await chooser.click({ noWaitAfter: true });
  const close = page.getByRole("button", { name: "Close harness picker" });
  await expect(close).toBeVisible();
  await close.click({ noWaitAfter: true });
  await expect(composer(page)).toHaveValue(draft);
  await chooser.click({ noWaitAfter: true });
  await page.getByRole("button", { name: /^Hermes/ }).last().click({ noWaitAfter: true });
  await expect(page.getByTestId("composer-harness-button")).toContainText(/hermes/i);
  expect(bridge.logs()).not.toContain("turn.start");
});

test("composer model edit applies ACP set_model before prompting and rejects unsupported models", async ({ page, bridge }) => {
  await openChat(page, bridge);
  const editModel = page.getByTestId("composer-model-button");
  await editModel.click({ noWaitAfter: true });
  const input = page.getByTestId("composer-model-input");
  await input.fill("invalid model");
  await expect(page.getByRole("button", { name: "Apply model" })).toBeDisabled();
  await input.fill("army/custom-model");
  await page.getByRole("button", { name: "Apply model" }).click({ noWaitAfter: true });
  await expect(editModel).toContainText("Requested · army/custom-model");

  await send(page, "ARMY_H120 selected model");
  await expect(page.getByTestId("transcript-viewport").getByText(/ARMY_REPLY: ARMY_H120 selected model/)).toBeVisible({ timeout: 15000 });
  const path = join(bridge.dir, "army-acp-calls.jsonl");
  await expect.poll(async () => (await readFile(path, "utf8")).includes('"modelId":"army/custom-model"')).toBe(true);
  const calls = (await readFile(path, "utf8")).trim().split("\n");
  const setModel = calls.findIndex(line => line.includes('"method":"session/set_model"') && line.includes('"modelId":"army/custom-model"'));
  const turnsPath = join(bridge.dir, "army-acp-turns.jsonl");
  const turns = (await readFile(turnsPath, "utf8")).trim().split("\n");
  const modelSelected = turns.findIndex(line => line.includes('"event":"model"') && line.includes('"text":"army/custom-model"'));
  const prompted = turns.findIndex(line => line.includes('"event":"start"') && line.includes("ARMY_H120 selected model"));
  expect(setModel).toBeGreaterThan(-1);
  expect(modelSelected).toBeGreaterThan(-1);
  expect(prompted).toBeGreaterThan(modelSelected);

  await page.reload({ waitUntil: "domcontentloaded" });
  await page.getByRole("tab").nth(1).click({ noWaitAfter: true });
  await chatRow(page).click({ noWaitAfter: true });
  await expect(page.getByTestId("composer-model-button")).toContainText("army/custom-model");
  await page.getByTestId("composer-model-button").click({ noWaitAfter: true });
  await page.getByTestId("composer-model-input").fill("army-unsupported");
  await page.getByRole("button", { name: "Apply model" }).click({ noWaitAfter: true });
  await send(page, "ARMY_H120 must not run unsupported model");
  await expect(page.getByTestId("transcript-viewport").getByText(/harness did not accept the selected model/i)).toBeVisible({ timeout: 15000 });
  const after = (await readFile(turnsPath, "utf8")).trim().split("\n");
  expect(after.filter(line => line.includes('"event":"start"'))).toHaveLength(
    turns.filter(line => line.includes('"event":"start"')).length,
  );
  const afterCalls = (await readFile(path, "utf8")).trim().split("\n");
  expect(afterCalls.some(line => line.includes('"method":"session/set_model"') && line.includes('"modelId":"army-unsupported"'))).toBe(true);
});

test.describe("OMP-shaped ACP model config option", () => {
  // omp acp advertises the model as a `configOptions` select and has no session/set_model.
  test.use({ bridgeOptions: { env: { ARMY_ACP_MODEL_CONFIG: "1" } } });

  test("composer model edit on OMP applies the model config option before prompting and the turn runs on it", async ({ page, bridge }) => {
    await openChat(page, bridge);
    await page.getByTestId("composer-harness-button").click({ noWaitAfter: true });
    await page.getByRole("button", { name: /^OMP/ }).last().click({ noWaitAfter: true });
    await expect(page.getByTestId("composer-harness-button")).toContainText(/omp/i);
    const editModel = page.getByTestId("composer-model-button");
    await editModel.click({ noWaitAfter: true });
    await page.getByTestId("composer-model-input").fill("google/gemini-3.5-flash-lite");
    await page.getByRole("button", { name: "Apply model" }).click({ noWaitAfter: true });
    await expect(editModel).toContainText("google/gemini-3.5-flash-lite");

    await send(page, "ARMY_OMP_MODEL chosen model");
    await expect(page.getByTestId("transcript-viewport").getByText(/ARMY_REPLY: ARMY_OMP_MODEL chosen model ARMY_RAN_ON google\/gemini-3\.5-flash-lite/)).toBeVisible({ timeout: 15000 });
    const path = join(bridge.dir, "army-acp-calls.jsonl");
    const calls = (await readFile(path, "utf8")).trim().split("\n");
    expect(calls.some(line => line.includes('"method":"session/set_config_option"') && line.includes('"configId":"model"') && line.includes('"modelId":"google/gemini-3.5-flash-lite"'))).toBe(true);
    expect(calls.some(line => line.includes('"method":"session/set_model"'))).toBe(false);
    const turnsPath = join(bridge.dir, "army-acp-turns.jsonl");
    const turns = (await readFile(turnsPath, "utf8")).trim().split("\n");
    const modelSelected = turns.findIndex(line => line.includes('"event":"model"') && line.includes('"text":"google/gemini-3.5-flash-lite"'));
    const prompted = turns.findIndex(line => line.includes('"event":"start"') && line.includes("ARMY_OMP_MODEL chosen model"));
    expect(modelSelected).toBeGreaterThan(-1);
    expect(prompted).toBeGreaterThan(modelSelected);

    // A model the agent's select does not offer is still refused before any prompt.
    await editModel.click({ noWaitAfter: true });
    await page.getByTestId("composer-model-input").fill("army-unsupported");
    await page.getByRole("button", { name: "Apply model" }).click({ noWaitAfter: true });
    await send(page, "ARMY_OMP_MODEL must not run unsupported model");
    await expect(page.getByTestId("transcript-viewport").getByText(/harness did not accept the selected model/i)).toBeVisible({ timeout: 15000 });
    const after = (await readFile(turnsPath, "utf8")).trim().split("\n");
    expect(after.some(line => line.includes('"event":"start"') && line.includes("must not run unsupported model"))).toBe(false);
  });
});

test("composer shows only estimated live token speed and expires after the turn", async ({ page, bridge }) => {
  await openChat(page, bridge);
  await expect(page.getByTestId("composer-stat-rate")).toHaveCount(0);
  await send(page, "ARMY_RATE_STREAM honest samples");
  const rate = page.getByTestId("composer-stat-rate");
  await expect(rate).toContainText(/≈\d+(?:\.\d+)? tok\/s/, { timeout: 12000 });
  await expect(rate).not.toContainText(/^\d+(?:\.\d+)? tok\/s$/);
  await expect(page.getByText(/ARMY_REPLY: ARMY_RATE_STREAM honest samples/)).toBeVisible({ timeout: 15000 });
  // The finished rate is retained only for five seconds, then the chip disappears.
  await expect(rate).toHaveCount(0, { timeout: 9000 });
});
