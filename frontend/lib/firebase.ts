import { getApp, getApps, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};
/** Set to e.g. 127.0.0.1:9099 to sign in against the local Auth emulator. */
const emulatorHost = process.env.NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST;

let auth: Auth | null = null;

/** Firebase Auth for this browser. Throws a readable error when not configured. */
export function getFirebaseAuth(): Auth {
  if (auth) return auth;
  if (emulatorHost) {
    const app = getApps().length
      ? getApp()
      : initializeApp({ apiKey: 'local-emulator', projectId: 'demo-kabadiwala' });
    auth = getAuth(app);
    connectAuthEmulator(auth, `http://${emulatorHost}`, { disableWarnings: true });
    return auth;
  }
  if (!config.apiKey || !config.authDomain || !config.projectId || !config.appId)
    throw new Error('Firebase web configuration is missing. Check frontend/.env.local.');
  auth = getAuth(getApps().length ? getApp() : initializeApp(config));
  return auth;
}

export const usingAuthEmulator = Boolean(emulatorHost);
