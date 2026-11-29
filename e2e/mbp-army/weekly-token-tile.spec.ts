import { expect, openChat, send, test } from './fixtures';

test('Weekly token tile is opt-in and targets the same Dash origin', async ({ page, bridge }) => {
  await openChat(page, bridge);
  await send(page, '/usage');
  const usage = page.getByLabel('Usage details', { exact: true });
  await expect(usage).toBeVisible();
  const tile = usage.getByRole('link', { name: /Weekly tokens · Studio Hermes/ });
  if (process.env.EXPO_PUBLIC_DASH_WEEKLY_TOKENS === '1') {
    await expect(tile).toBeVisible();
    await expect(tile).toHaveAttribute('href', '/weekly-tokens/');
    await expect(tile).toHaveAttribute('rel', 'noopener noreferrer');
  } else {
    await expect(tile).toHaveCount(0);
  }
});
