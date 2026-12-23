import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { firebase } from '../firebase.js';
import { demoAccounts, ensureDemoIdentities, seedDemoData } from './demo-data.js';

/**
 * Seeds the configured Firebase project with one verified account per role
 * and demo shop lots. Idempotent. Credentials go only to the git-ignored
 * .demo-accounts.json.
 */
const credentialsPath = resolve(process.cwd(), '.demo-accounts.json');
const previous = await readFile(credentialsPath, 'utf8')
  .then((text) => JSON.parse(text) as Record<string, unknown>)
  .catch(() => ({}));

const { store, auth } = firebase();
const ids = await ensureDemoIdentities(auth);
await seedDemoData(store, ids);

const credentials = Object.fromEntries(
  demoAccounts.map((a) => [a.key, { email: a.email, password: a.password, uid: ids[a.key] }]),
);
await writeFile(credentialsPath, `${JSON.stringify({ ...previous, ...credentials }, null, 2)}\n`, {
  encoding: 'utf8',
  mode: 0o600,
});
console.log(
  'Demo users and shop lots are ready. Credentials were saved only to .demo-accounts.json.',
);
