export type Allocation = { musicianId?: string; feeMinor: number; attended: boolean; venueSigned: boolean; signed: boolean; paid: string };
export function reconcile(expectedMinor: number, expectedCount: number, entries: Allocation[], knownIds: ReadonlySet<string>) {
 const validAmounts = Number.isSafeInteger(expectedMinor) && expectedMinor >= 0 && entries.every(e => Number.isSafeInteger(e.feeMinor) && e.feeMinor >= 0);
 const total = entries.reduce((n,e)=>n+e.feeMinor,0);
 const identities = entries.every(e=>!!e.musicianId && knownIds.has(e.musicianId)) && new Set(entries.map(e=>e.musicianId)).size===entries.length;
 return {total, difference: expectedMinor-total, ok: validAmounts && Number.isSafeInteger(total) && Number.isSafeInteger(expectedCount) && expectedCount>0 && entries.length===expectedCount && total===expectedMinor && identities};
}
export function paymentEligible(entry: Allocation, reconciled: boolean) {
 return reconciled && entry.attended && entry.venueSigned && entry.signed && !entry.paid;
}
export function validPaidDate(value:string, performance:string, today:string) {
 const valid=(s:string)=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+"T00:00:00Z");return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===s};
 return valid(value)&&valid(performance)&&valid(today)&&value>=performance&&value<=today;
}
