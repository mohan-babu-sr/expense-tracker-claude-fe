import { AbstractControl } from '@angular/forms';
import { ErrorStateMatcher } from '@angular/material/core';

/**
 * v16.1 (R66 AC2): on a form shown in steps, Material's default ("invalid and touched, or the form was submitted")
 * would paint every field of the next step red the moment it opens — Continue on step 1 counts as a submit. Here a
 * field shows its error only once it was touched; a step's Continue touches that step's fields.
 */
export class TouchedErrorStateMatcher implements ErrorStateMatcher {
  isErrorState(control: AbstractControl | null): boolean {
    return !!control && control.invalid && control.touched;
  }
}
