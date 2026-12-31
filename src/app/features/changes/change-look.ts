import { Change } from '../../shared/models';

/** The icon of what was done; `over` = red, for something that is gone. The words say the same (NFR5). */
export function changeLook(action: Change['action']): { icon: string; over: boolean } {
  switch (action) {
    case 'set':
    case 'added':
      return { icon: 'add', over: false };
    case 'removed':
    case 'deleted':
      return { icon: 'delete', over: true };
    case 'paid':
    case 'done':
    case 'finished':
      return { icon: 'check_circle', over: false };
    case 'restored':
    case 'unpaid':
    case 'reopened':
      return { icon: 'undo', over: false };
    default:
      return { icon: 'edit', over: false };
  }
}
