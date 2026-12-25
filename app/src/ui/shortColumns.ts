/* The columns of a table that hold only short entries – dice results, numbers, a price. Their cells are never broken onto a
   second line (#270: "11–15" stood on two); the columns with sentences take the rest of the width. */
const SHORT = 8;

export function shortColumns(rows: readonly (readonly string[])[]): boolean[] {
  return (rows[0] ?? []).map((_, j) => rows.every((r) => (r[j] ?? '').length <= SHORT));
}
