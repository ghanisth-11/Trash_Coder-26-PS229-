import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { firebase } from '../firebase.js';
import {
  demoAccounts,
  ensureDemoIdentities,
  publicDemoAccounts,
  seedDemoData,
} from './demo-data.js';

/**
 * Seeds the configured Firebase project with the collector, aggregator and
 * recycler demo accounts and demo shop lots. The admin and QC operator demo
 * accounts are created only on the emulator: their passwords are public, so on
 * a real project anyone could use them. Idempotent. Credentials go only to the
 * git-ignored .demo-accounts.json.
 */
const accounts = process.env.FIREBASE_AUTH_EMULATOR_HOST ? demoAccounts : publicDemoAccounts;
const credentialsPath = resolve(process.cwd(), '.demo-accounts.json');
const previous = await readFile(credentialsPath, 'utf8')
  .then((text) => JSON.parse(text) as Record<string, unknown>)
  .catch(() => ({}));

const { store, auth } = firebase();
const ids = await ensureDemoIdentities(auth, accounts);
await seedDemoData(store, ids);

const credentials = Object.fromEntries(
  accounts.map((a) => [a.key, { email: a.email, password: a.password, uid: ids[a.key] }]),
);
await writeFile(credentialsPath, `${JSON.stringify({ ...previous, ...credentials }, null, 2)}\n`, {
  encoding: 'utf8',
  mode: 0o600,
});
console.log(
  'Demo users and shop lots are ready. Credentials were saved only to .demo-accounts.json.',
);
