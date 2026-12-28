import ReactNativeBlobUtil from 'react-native-blob-util';

const FILE_PATH = `${ReactNativeBlobUtil.fs.dirs.DocumentDir}/onboarding_completed_v1.json`;

let cachedCompleted: boolean | null = null;

export async function hasCompletedOnboarding(): Promise<boolean> {
  if (cachedCompleted !== null) return cachedCompleted;
  try {
    const exists = await ReactNativeBlobUtil.fs.exists(FILE_PATH);
    if (!exists) {
      cachedCompleted = false;
      return false;
    }
    const raw = await ReactNativeBlobUtil.fs.readFile(FILE_PATH, 'utf8');
    const parsed = JSON.parse(raw) as { completed?: boolean };
    cachedCompleted = parsed?.completed === true;
    return cachedCompleted;
  } catch {
    cachedCompleted = false;
    return false;
  }
}

export async function markOnboardingCompleted(): Promise<void> {
  cachedCompleted = true;
  try {
    await ReactNativeBlobUtil.fs.writeFile(
      FILE_PATH,
      JSON.stringify({ completed: true, completedAt: new Date().toISOString() }),
      'utf8',
    );
  } catch {
    // Non-fatal: in-memory flag already updated for current session.
  }
}
