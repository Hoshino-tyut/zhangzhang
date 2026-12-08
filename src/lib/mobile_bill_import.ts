import { TransactionType } from '@/core/transaction.ts';

export interface BillMatchFields {
    readonly type: number;
    readonly sourceAccountId: string;
    readonly sourceAmount: number;
    readonly time: number;
}

export const BILL_MATCH_SECONDS = 72 * 60 * 60;

export function isMobileBillType(type: number): boolean {
    return type === TransactionType.Expense || type === TransactionType.Income;
}

export function billFileType(source: 'wechat' | 'bank', name: string): string | undefined {
    const extension = name.toLowerCase().split('.').at(-1);
    if (source === 'bank') return extension === 'ofx' ? 'ofx' : undefined;
    if (extension === 'xlsx') return 'wechat_pay_app_xlsx';
    if (extension === 'csv') return 'wechat_pay_app_csv';
    return undefined;
}

function key(row: BillMatchFields): string {
    return [row.type, row.sourceAccountId, row.sourceAmount].join('/');
}

// These are candidates, not confirmed matches. Never merge or delete a ledger row here.
export function findBillDuplicateCandidates(rows: readonly BillMatchFields[], existing: readonly BillMatchFields[]): Set<number> {
    const ledger = new Map<string, number[]>();
    for (const row of existing) {
        const group = key(row);
        if (!ledger.has(group)) ledger.set(group, []);
        ledger.get(group)?.push(row.time);
    }

    const seen = new Map<string, number[]>();
    const candidates = new Set<number>();
    rows.forEach((row, index) => {
        if (!row.sourceAccountId || row.sourceAccountId === '0' || !isMobileBillType(row.type)) return;
        const group = key(row);
        if (ledger.get(group)?.some(time => Math.abs(time - row.time) <= BILL_MATCH_SECONDS) ||
            seen.get(group)?.includes(row.time)) {
            candidates.add(index);
        }
        if (!seen.has(group)) seen.set(group, []);
        seen.get(group)?.push(row.time);
    });
    return candidates;
}