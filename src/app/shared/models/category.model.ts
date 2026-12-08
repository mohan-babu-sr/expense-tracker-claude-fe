/** Category as returned by the API (design §1, R5). */
export interface Category {
  id: string;
  name: string;
  /** Material icon name, e.g. `restaurant`. */
  icon: string;
  /** Hex color, e.g. `#E57373`. */
  color: string;
  isDefault: boolean;
  /** Only "Other" — cannot be deleted. */
  isSystem: boolean;
  /** Only present on GET /categories. */
  expenseCount?: number;
  /** R42 (v12): THE not-counted category of the group (whatever the R43 AC1 setting). */
  notCounted?: boolean;
}

/** Body for POST/PUT /categories. */
export interface CategoryInput {
  name: string;
  icon: string;
  color: string;
  /** R42 AC1 (v12, owner only): false = make it THE not-counted category. Omit to leave as is. */
  countInTotals?: boolean;
  /** R42 AC2: the user chose "Switch" — the current not-counted category is counted again. */
  replaceNotCounted?: boolean;
}
