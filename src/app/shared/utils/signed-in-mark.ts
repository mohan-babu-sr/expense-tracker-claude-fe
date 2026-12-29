import { hasShapes } from './page-shape';
import { readText, removeKey, writeText } from './storage';

/**
 * Someone is signed in on this device, as far as it knows (v21.0, R113 AC3, design §72.3). It only decides whether to wait for
 * the server before the first page is drawn; it gives no access and holds no name.
 */
const KEY = 'expense-tracker.signed-in';

export const markSignedIn = (): unknown => writeText(KEY, '1');
export const clearSignedIn = (): void => removeKey(KEY);
/** Page shapes: members who signed in before v21.0 have them, but no mark yet. */
export const maybeSignedIn = (): boolean => readText(KEY) === '1' || hasShapes();
