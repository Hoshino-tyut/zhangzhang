<template>
    <section class="ledger-timeline" :aria-label="title || tt('Recent Transactions')" :aria-busy="loading">
        <h2 v-if="showTitle">{{ title || tt('Recent Transactions') }}</h2>
        <div v-if="loading && !days.length" class="ledger-placeholder skeleton-text" aria-hidden="true">
            <div v-for="idx in itemCount" :key="idx">00:00 · 000.00</div>
        </div>
        <div v-else-if="!days.length" class="ledger-empty">
            <f7-icon f7="tray" size="25" aria-hidden="true" />
            <span>{{ tt('No transaction data') }}</span>
        </div>
        <div v-for="day in days" :key="day.date" class="ledger-day">
            <h3><time :datetime="day.date">{{ day.title }}</time><span>{{ day.weekday }}</span></h3>
            <ul class="ledger-entries">
                <li v-for="transaction in day.transactions" :key="transaction.id">
                    <f7-link class="ledger-entry" :href="editing ? undefined : `/transaction/detail?id=${transaction.id}&type=${transaction.type}`">
                        <span class="ledger-icon" aria-hidden="true">
                            <item-icon v-if="getTransactionCategory(transaction)?.color"
                                       :icon-type="getCategoryIconType(getTransactionCategory(transaction)?.iconType)"
                                       :icon-id="getTransactionCategory(transaction)?.icon ?? ''"
                                       :color="getTransactionCategory(transaction)?.color" />
                            <f7-icon v-else f7="pencil_ellipsis_rectangle" size="18" />
                        </span>
                        <span class="ledger-details">
                            <strong>{{ getTransactionCategoryName(transaction) }}</strong>
                            <span class="ledger-comment" v-if="transaction.comment">{{ transaction.comment }}</span>
                            <small>{{ getDisplayTime(transaction) }}<template v-if="getSourceAccount(transaction)"> · {{ getSourceAccount(transaction)?.name }}</template><template v-if="transaction.type === TransactionType.Transfer && getDestinationAccount(transaction) && transaction.sourceAccountId !== transaction.destinationAccountId"> → {{ getDestinationAccount(transaction)?.name }}</template></small>
                        </span>
                        <b class="ledger-amount" :class="{ 'text-expense': transaction.type === TransactionType.Expense, 'text-income': transaction.type === TransactionType.Income }">
                            {{ getDisplayAmount(transaction) }}
                        </b>
                    </f7-link>
                </li>
            </ul>
        </div>
    </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { useI18n } from '@/locales/helpers.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';
import { useOverviewStore } from '@/stores/overview.ts';

import { TransactionType } from '@/core/transaction.ts';
import type { OverviewRecentTransactionsQuery } from '@/core/overview_layout.ts';
import { DISPLAY_HIDDEN_AMOUNT } from '@/consts/numeral.ts';

import type { Account } from '@/models/account.ts';
import type { TransactionCategory } from '@/models/transaction_category.ts';
import type { TransactionInfoResponse } from '@/models/transaction.ts';

import { parseBigDecimal } from '@/lib/numeral.ts';
import { parseDateTimeFromUnixTimeWithTimezoneOffset } from '@/lib/datetime.ts';
import { getCategoryIconType } from '@/lib/icon.ts';
import { getOverviewRecentTransactionsQuery } from '@/lib/overview_layout.ts';

const props = defineProps<{
    loading: boolean;
    title?: string;
    showTitle: boolean;
    editing?: boolean;
    itemCount: number;
    accountIds?: string[];
    categoryIds?: string[];
    tagFilter?: string;
    amountFilter?: string;
    keyword?: string;
}>();

const {
    tt,
    getWeekdayShortName,
    formatDateTimeToLongDate,
    formatDateTimeToShortTime,
    formatAmountToLocalizedNumeralsWithCurrency
} = useI18n();

const settingsStore = useSettingsStore();
const accountsStore = useAccountsStore();
const transactionCategoriesStore = useTransactionCategoriesStore();
const overviewStore = useOverviewStore();

const showAmountInHomePage = computed<boolean>(() => settingsStore.appSettings.showAmountInHomePage);
const recentTransactionsQuery = computed<OverviewRecentTransactionsQuery>(() => getOverviewRecentTransactionsQuery({
    itemCount: props.itemCount,
    accountIds: props.accountIds ?? [],
    categoryIds: props.categoryIds ?? [],
    tagFilter: props.tagFilter ?? '',
    amountFilter: props.amountFilter ?? '',
    keyword: props.keyword ?? ''
}));
const transactions = computed<TransactionInfoResponse[]>(() => overviewStore.getRecentTransactions(recentTransactionsQuery.value).slice(0, props.itemCount));

interface TransactionDay {
    date: string;
    title: string;
    weekday: string;
    transactions: TransactionInfoResponse[];
}

const days = computed<TransactionDay[]>(() => {
    const groups = new Map<string, TransactionDay>();
    for (const transaction of transactions.value) {
        const time = getTransactionDateTime(transaction);
        const date = time.getGregorianCalendarYearDashMonthDashDay();
        let group = groups.get(date);
        if (!group) {
            group = { date, title: formatDateTimeToLongDate(time), weekday: getWeekdayShortName(time.getWeekDay()), transactions: [] };
            groups.set(date, group);
        }
        group.transactions.push(transaction);
    }
    return [...groups.values()];
});

function getTransactionDateTime(transaction: TransactionInfoResponse) {
    return parseDateTimeFromUnixTimeWithTimezoneOffset(transaction.time, transaction.utcOffset);
}

function getDisplayTime(transaction: TransactionInfoResponse): string {
    return formatDateTimeToShortTime(getTransactionDateTime(transaction));
}

function getDisplayAmount(transaction: TransactionInfoResponse): string {
    const account = getSourceAccount(transaction);
    const amount = !showAmountInHomePage.value || transaction.hideAmount ? DISPLAY_HIDDEN_AMOUNT : parseBigDecimal(transaction.sourceAmount);
    return formatAmountToLocalizedNumeralsWithCurrency(amount, account?.currency ?? '');
}

function getSourceAccount(transaction: TransactionInfoResponse): Account | undefined {
    return accountsStore.allAccountsMap[transaction.sourceAccountId];
}

function getDestinationAccount(transaction: TransactionInfoResponse): Account | undefined {
    return accountsStore.allAccountsMap[transaction.destinationAccountId];
}

function getTransactionCategory(transaction: TransactionInfoResponse): TransactionCategory | undefined {
    if (transaction.type === TransactionType.ModifyBalance) {
        return undefined;
    }

    return transactionCategoriesStore.allTransactionCategoriesMap[transaction.categoryId];
}

function getTransactionCategoryName(transaction: TransactionInfoResponse): string {
    if (transaction.type === TransactionType.ModifyBalance) {
        return tt('Modify Balance');
    }

    const category = getTransactionCategory(transaction);

    if (category) {
        return category.name;
    } else if (transaction.type === TransactionType.Income) {
        return tt('Income');
    } else if (transaction.type === TransactionType.Expense) {
        return tt('Expense');
    } else if (transaction.type === TransactionType.Transfer) {
        return tt('Transfer');
    } else {
        return tt('Transaction');
    }
}
</script>

<style scoped>
.ledger-timeline {
    margin-inline: var(--f7-list-inset-margin, 16px);
    color: var(--f7-text-color);
    --ledger-line: color-mix(in srgb, currentColor 15%, transparent);
    --ledger-glass: color-mix(in srgb, var(--f7-card-bg-color, white) 88%, transparent);
}
.ledger-timeline h2 { margin: 0 0 16px; font-size: 1.38em; letter-spacing: -0.025em; line-height: 1.3; }
.ledger-day { position: relative; padding-inline-start: 17px; padding-block-end: 16px; }
.ledger-day:last-child { padding-block-end: 0; }
.ledger-day::before {
    content: '';
    position: absolute;
    inset-inline-start: 3px;
    top: 12px;
    bottom: -12px;
    border-inline-start: 1px solid var(--ledger-line);
}
.ledger-day:last-child::before { bottom: 16px; }
.ledger-day h3 {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 8px;
    margin: 0 0 7px;
    font-size: 0.9em;
    font-weight: 650;
    line-height: 24px;
}
.ledger-day h3::before {
    content: '';
    position: absolute;
    inset-inline-start: -17px;
    top: 8px;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #528a7b;
}
.ledger-day h3 span, .ledger-details small { opacity: 0.68; font-weight: 400; }
.ledger-entries, .ledger-empty, .ledger-placeholder {
    margin: 0;
    padding: 0;
    border: 1px solid var(--ledger-line);
    border-radius: 18px;
    background: var(--ledger-glass);
    -webkit-backdrop-filter: blur(12px);
    backdrop-filter: blur(12px);
    box-shadow: 0 4px 12px rgb(21 56 51 / 4%);
}
.ledger-entries { list-style: none; overflow: hidden; }
.ledger-entries li + li { border-block-start: 1px solid var(--ledger-line); }
.ledger-entry.link {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) fit-content(46%);
    align-items: center;
    gap: 10px;
    padding: 12px;
    color: inherit;
    white-space: normal;
    height: auto;
}
.ledger-entry:focus-visible { outline-offset: -3px; }
.ledger-icon {
    display: grid;
    place-items: center;
    width: 34px;
    height: 38px;
    border-radius: 11px;
    background: color-mix(in srgb, currentColor 6%, transparent);
}
.ledger-icon :deep(i), .ledger-icon :deep(img) { font-size: 18px; max-width: 22px; max-height: 22px; }
.ledger-details { min-width: 0; display: grid; gap: 2px; }
.ledger-details > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.ledger-comment { opacity: 0.78; font-size: 0.92em; }
.ledger-amount { text-align: end; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
.ledger-empty, .ledger-placeholder { padding: 22px 16px; }
.ledger-empty { display: flex; align-items: center; justify-content: center; gap: 9px; }
.ledger-placeholder > div { padding-block: 10px; }
</style>
