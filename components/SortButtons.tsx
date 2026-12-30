/** The words above a list that sort it. The chosen one shows, and says, which way. */
export function SortButtons({ label, sorts, sort, descending, onSort }: {
  label: string;
  sorts: readonly (readonly [string, string])[];
  sort: string;
  descending: boolean;
  onSort: (key: string) => void;
}) {
  return <div className="contract-sort" role="group" aria-label={label}>
    {sorts.map(([key, name]) => <button key={key} type="button" aria-pressed={sort === key} onClick={() => onSort(key)}>
      {name}{sort === key && <><span aria-hidden="true">{descending ? " ↓" : " ↑"}</span><span className="sr-only">{descending ? ", descending" : ", ascending"}</span></>}</button>)}
  </div>;
}
