import { describe, expect, it } from 'vitest';
import { TransactionType } from '@/core/transaction.ts';
import { BILL_MATCH_SECONDS, billFileType, findBillDuplicateCandidates } from '@/lib/mobile_bill_import.ts';

const expense = { type: TransactionType.Expense, sourceAccountId: 'card', sourceAmount: 1800, time: 1700000000 };

describe('mobile bill import', () => {
    it('recognizes WeChat file extensions and restricts bank import to OFX', () => {
        expect(billFileType('wechat', 'bill.XLSX')).toBe('wechat_pay_app_xlsx');
        expect(billFileType('wechat', 'bill.csv')).toBe('wechat_pay_app_csv');
        expect(billFileType('bank', 'bank.ofx')).toBe('ofx');
        expect(billFileType('bank', 'bank.csv')).toBeUndefined();
        expect(billFileType('wechat', 'bill.csv.exe')).toBeUndefined();
    });

    it('flags the bank counterpart without treating equal amounts on a different account or type as a duplicate', () => {
        const rows = [expense, { ...expense, sourceAccountId: 'cash' }, { ...expense, type: TransactionType.Income }];
        expect([...findBillDuplicateCandidates(rows, [{ ...expense, time: expense.time + BILL_MATCH_SECONDS }])]).toEqual([0]);
        expect([...findBillDuplicateCandidates(rows, [{ ...expense, time: expense.time + BILL_MATCH_SECONDS + 1 }])]).toEqual([]);
    });

    it('only flags exact-time collisions within a file and skips unmapped rows', () => {
        const rows = [expense, { ...expense, time: expense.time + 1 }, { ...expense }, { ...expense, sourceAccountId: '0' }];
        expect([...findBillDuplicateCandidates(rows, [])]).toEqual([2]);
    });
});