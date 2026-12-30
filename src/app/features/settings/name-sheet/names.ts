import { skipErrorSnackbar } from '../../../core/interceptors/http-context.tokens';
import { AuthService } from '../../../core/services/auth.service';
import { GroupService } from '../../../core/services/group.service';
import { FormWindow } from '../../../shared/components/form/form-window';
import { NameSheet } from './name-sheet';

/** Your account › Your name (R74 AC6). */
export function openMyName(forms: FormWindow, auth: AuthService): void {
  NameSheet.open(forms, {
    title: 'Your name',
    value: auth.userMe()?.user.name ?? '',
    empty: 'Name is required',
    saved: 'Name saved',
    autocomplete: 'name',
    save: (name) => auth.updateName(name, skipErrorSnackbar()),
  });
}

/** Members & group › Group name (R81 AC1): the owner only; everyone sees the new name at their next load. */
export function openGroupName(forms: FormWindow, groups: GroupService): void {
  NameSheet.open(forms, {
    title: 'Group name',
    note: 'Everyone in the group sees the new name.',
    value: groups.group()?.name ?? '',
    empty: 'Enter a group name',
    saved: 'Group name saved',
    save: (name) => groups.rename(name),
  });
}
