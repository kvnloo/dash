import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, expect, openChat, chooseHarness, send } from './fixtures';

const dir = process.env.ARMY_TMP || '/tmp';
const snapshot = join(dir, 'army-swarm-snapshot.json');
mkdirSync(dir, { recursive: true });
writeFileSync(snapshot, JSON.stringify({ contractId: 'army-run', revision: 1, generatedAt: 1, nodes: [
 { id: 'E0', stage: 'engine', state: 'done', title: 'E0 ingest', card: 't_aaaaaaaa', receipt: { name: 'E0.receipt.json', passed: 3, failed: 0 } },
 { id: 'Q0', stage: 'engine', state: 'running', title: 'Q0 canary', card: 't_bbbbbbbb' },
 { id: 'G', stage: 'generated', state: 'queued', title: 'G dependency graph' },
] }));
test.use({ bridgeOptions: { generatedUI: true, env: { DASH_SWARM_SNAPSHOT: snapshot } } });

test('Ripple shows live lane state from the run snapshot and a tapped stage shows card and receipt', async ({ page, bridge }) => {
 await openChat(page, bridge);
 await chooseHarness(page, 'Hermes');
 await send(page, 'ARMY_AODL_TOPOLOGY');
 const graph = page.getByTestId('ripple-aodl-topology');
 await expect(graph.getByText('Contract hotl-0.2', { exact: false })).toContainText('Live army-run r1');
 await expect(graph.getByText('running · 1/2 done', { exact: true })).toBeVisible();
 await expect(graph.getByText('queued · 0/1 done', { exact: true })).toBeVisible();
 await graph.getByRole('button', { name: 'Build engine', exact: true }).click();
 await expect(graph.getByText('Card t_aaaaaaaa · Receipt E0.receipt.json: 3 pass, 0 fail', { exact: true })).toBeVisible();
 await expect(graph.getByText('Card t_bbbbbbbb · No receipt yet', { exact: true })).toBeVisible();
 await expect(graph.getByText('No live card or receipt reported.')).toHaveCount(0);
});
