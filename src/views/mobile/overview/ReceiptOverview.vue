<template>
    <main ref="surface" class="receipt-surface" :aria-busy="busy">
        <header class="receipt-mast">
            <div>
                <h1>{{ calendar ? monthLabel : selectedTitle }}</h1>
                <p><span class="receipt-brand">{{ tt('global.app.title') }}</span>{{ calendar ? formatDateTimeToGregorianLikeLongYear(monthStart) : selectedDateLabel }}</p>
            </div>
            <div class="receipt-tools">
                <template v-if="calendar">
                    <button :aria-label="tt('Previous')" @click="moveMonth(-1)"><f7-icon f7="chevron_left" /></button>
                    <button :aria-label="tt('Next')" @click="moveMonth(1)"><f7-icon f7="chevron_right" /></button>
                </template>
                <template v-else>
                    <button class="receipt-privacy" :aria-label="tt(showAmountInHomePage ? 'Hide Amount' : 'Show Amount')" @click="showAmountInHomePage = !showAmountInHomePage">
                        <f7-icon :f7="showAmountInHomePage ? 'eye' : 'eye_slash'" />
                    </button>
                    <f7-link id="homepage-add-button" class="dragenabled" href="/transaction/add" :aria-label="tt('Add Transaction')" @taphold="emit('templates')">
                        <f7-icon f7="plus" />
                    </f7-link>
                </template>
                <f7-link v-if="!calendar" href="/transaction/import" aria-label="账单导入" title="账单导入"><f7-icon f7="arrow_down_doc" /></f7-link>
                <f7-link class="receipt-settings-shortcut" href="/settings" :aria-label="tt('Settings')" :title="tt('Settings')">
                    <f7-icon f7="gear_alt" aria-hidden="true" />
                </f7-link>
            </div>
        </header>

        <div v-if="!calendar" class="receipt-stage" :class="{ 'is-scrubbing': isReceiptScrubbing, 'is-receipt-pressed': isReceiptPressed }"
             @pointerdown="beginReceiptScrub" @pointermove="moveReceiptScrub"
             @pointerup="endReceiptScrub" @pointercancel="endReceiptScrub" @pointerleave.self="leaveReceiptScrub"
             @lostpointercapture.self="endReceiptScrub" @dragstart.prevent @click.capture="preventReceiptScrubClick">
            <div class="receipt-fan">
                <f7-link v-for="card in receiptStackCards" :key="card.row.id"
                         class="receipt-stack-card"
                         :class="{ 'front-ticket': card.focused, 'rear-ticket': !card.focused }"
                         :style="card.style" :href="card.focused ? card.row.href : undefined"
                         :tabindex="card.focused ? 0 : -1" :aria-hidden="!card.focused">
                    <span class="front-ticket-top">
                        <span class="ticket-emblem" :style="{ '--badge-color': card.row.color }">
                            <item-icon :icon-type="card.row.iconType" :icon-id="card.row.icon" />
                        </span>
                        <strong>{{ card.row.title }}</strong>
                        <small>{{ dateLabel(card.row.day) }}</small>
                    </span>
                    <span class="front-ticket-stub">
                        <b>{{ card.row.amount }}</b>
                        <small>{{ card.row.account }}</small>
                    </span>
                </f7-link>
                <f7-link v-if="!active" class="front-ticket blank-ticket" href="/transaction/add">
                    <f7-icon f7="ticket" /><strong>{{ tt(busy ? 'Loading...' : 'No transaction data') }}</strong>
                    <small>{{ tt('Add Transaction') }}</small>
                </f7-link>
            </div>
            <div v-if="dayReceipts.length > 1" class="ticket-counter">
                <button @click="cycleDay(-1)" :aria-label="tt('Previous')">‹</button>
                <span>{{ ticketIndex + 1 }} / {{ dayReceipts.length }}</span>
                <button @click="cycleDay(1)" :aria-label="tt('Next')">›</button>
            </div>
        </div>

        <div class="receipt-ruler" v-if="!calendar">
            <button v-for="day in rulerDays" :key="day" :class="{ chosen: day === selectedDay, marked: byDay.has(day) }"
                    :aria-label="dateLabel(day)" :aria-pressed="day === selectedDay" @click="selectDay(day)">
                <i></i><span>{{ number(day) }}</span>
            </button>
        </div>

        <template v-if="calendar">
            <div class="calendar-total">
                <div><small>{{ tt('Expense') }}</small><strong>{{ monthlyExpense }}</strong></div>
                <span>{{ countLabel }}</span>
            </div>
            <section class="glass-month" :aria-label="monthLabel" :class="{ 'is-calendar-pressed': calendarPressedDay !== null }"
                     @pointerdown="beginCalendarPress" @pointermove="moveCalendarPress"
                     @pointerup="endCalendarPress" @pointercancel="endCalendarPress" @pointerleave.self="endCalendarPress"
                     @click.capture="guardCalendarClick">
                <div class="weekday" v-for="name in weekdayNames" :key="name">{{ name }}</div>
                <div v-for="n in leadingDays" :key="'blank' + n"></div>
                <button v-for="day in monthLength" :key="day" class="calendar-cell" :data-calendar-day="day"
                        :class="{ selected: day === selectedDay, today: isCurrentMonth && day === today.getGregorianCalendarDay(), 'is-calendar-contact': day === calendarPressedDay }"
                        :aria-label="dateLabel(day)" :aria-pressed="day === selectedDay" @click="selectDay(day)">
                    <span v-if="byDay.get(day)?.length" class="calendar-sticker" :style="{ '--badge-color': byDay.get(day)![0]!.color }">
                        <item-icon :icon-type="byDay.get(day)![0]!.iconType" :icon-id="byDay.get(day)![0]!.icon" />
                        <small>{{ number(day) }}</small>
                    </span>
                    <span v-else>{{ number(day) }}</span>
                </button>
            </section>
        </template>

        <section :class="calendar ? 'calendar-receipts' : 'receipt-sheet'">
            <template v-if="!calendar">
                <div class="sheet-handle" aria-hidden="true"></div>
                <div class="sheet-heading">
                    <div><small>{{ monthLabel }} · {{ tt('Expense') }}</small><strong>{{ monthlyExpense }}</strong></div>
                    <span>{{ countLabel }}</span>
                </div>
                <div class="sheet-split">
                    <div><small>{{ tt('Income') }}</small><strong>{{ currentDisplayIncomeAmount || '—' }}</strong></div>
                    <div><small>{{ tt('Net Income') }}</small><strong>{{ currentDisplayNetIncomeAmount || '—' }}</strong></div>
                </div>
            </template>
            <div class="receipt-list-heading">
                <h2>{{ calendar ? selectedDateLabel : tt('Recent Transactions') }}</h2>
                <f7-link href="/transaction/list" :aria-label="tt('Transaction List')"><f7-icon f7="list_bullet" size="19" /></f7-link>
            </div>
            <p v-if="historyError" class="paper-empty"><button @click="refreshHistory">{{ tt('Retry') }}</button></p>
            <p v-else-if="!visibleRows.length" class="paper-empty">{{ tt(busy ? 'Loading...' : 'No transaction data') }}</p>
            <f7-link v-for="row in visibleRows" :key="row.id" class="receipt-row" :href="row.href">
                <span class="receipt-row-badge" :style="{ '--badge-color': row.color }"><item-icon :icon-type="row.iconType" :icon-id="row.icon" /></span>
                <span class="receipt-row-title"><b>{{ row.title }}</b><small>{{ row.shortDate }} · {{ row.account }}</small></span>
                <strong>{{ row.amount }}</strong>
            </f7-link>

        </section>
    </main>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef, useTemplateRef, watch } from 'vue';
import { DateRange } from '@/core/datetime.ts';
import { TransactionType } from '@/core/transaction.ts';
import { DISPLAY_HIDDEN_AMOUNT } from '@/consts/numeral.ts';
import { getYearMonthDayDateTime, parseDateTimeFromUnixTime, parseDateTimeFromUnixTimeWithTimezoneOffset } from '@/lib/datetime.ts';
import { getCategoryIconType } from '@/lib/icon.ts';
import { BIG_DECIMAL_ZERO, parseBigDecimal } from '@/lib/numeral.ts';
import { useI18n } from '@/locales/helpers.ts';
import type { TransactionInfoResponse } from '@/models/transaction.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { useOverviewStore } from '@/stores/overview.ts';
import { useTransactionsStore } from '@/stores/transaction.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';
import { useUserStore } from '@/stores/user.ts';
import { usePeriodStatisticsWidgetBase } from '@/views/base/overview/PeriodStatisticsWidgetBase.ts';

const props = defineProps<{ calendar: boolean; loading: boolean }>();
const emit = defineEmits<{ (e: 'templates'): void }>();
const surface = useTemplateRef<HTMLElement>('surface');
const overview = useOverviewStore();
const accounts = useAccountsStore();
const categories = useTransactionCategoriesStore();
const user = useUserStore();
const transactions = useTransactionsStore();
const { tt, formatDateTimeToLongMonthDay, formatDateTimeToGregorianLikeLongMonth, formatDateTimeToGregorianLikeLongYear,
    getWeekdayShortName, getAllShortWeekdayNames, formatAmountToLocalizedNumeralsWithCurrency,
    formatNumberToLocalizedNumerals: number } = useI18n();
const { showAmountInHomePage, currentDisplayExpenseAmount, currentDisplayIncomeAmount, currentDisplayNetIncomeAmount, getDisplayAmount } =
    usePeriodStatisticsWidgetBase({ dateType: DateRange.ThisMonth.type });

const today = computed(() => parseDateTimeFromUnixTime(overview.transactionDataRange.today.startTime));
const monthOffset = ref(0);
const monthStart = computed(() => getYearMonthDayDateTime(today.value.getGregorianCalendarYear(), today.value.getGregorianCalendarMonth(), 1).add(monthOffset.value, 'months'));
const monthLength = computed(() => monthStart.value.getMaxDayOfGregorianCalendarMonth());
const monthLabel = computed(() => formatDateTimeToGregorianLikeLongMonth(monthStart.value));
const isCurrentMonth = computed(() => monthOffset.value === 0);
const leadingDays = computed(() => (monthStart.value.getWeekDay().type - user.currentUserFirstDayOfWeek + 7) % 7);
const weekdayNames = computed(() => {
    const names = getAllShortWeekdayNames();
    return [...names.slice(user.currentUserFirstDayOfWeek), ...names.slice(0, user.currentUserFirstDayOfWeek)];
});
const selectedDay = ref(today.value.getGregorianCalendarDay());
const ticketIndex = ref(0);
const historyRows = shallowRef<TransactionInfoResponse[]>([]);
const historyExpense = shallowRef(BIG_DECIMAL_ZERO);
const incompleteExpense = ref(false);
const historyLoading = ref(false);
const historyError = ref(false);
let requestVersion = 0;
const busy = computed(() => props.loading || historyLoading.value);
const monthlyExpense = computed(() => {
    if (busy.value || historyError.value) return '—';
    return isCurrentMonth.value ? currentDisplayExpenseAmount.value || '—' : getDisplayAmount(historyExpense.value, incompleteExpense.value);
});

function dateLabel(day: number): string {
    const date = monthStart.value.set({ dayOfMonth: day });
    return formatDateTimeToLongMonthDay(date) + ' · ' + getWeekdayShortName(date.getWeekDay());
}

const selectedDateLabel = computed(() => dateLabel(selectedDay.value));
const selectedTitle = computed(() => {
    const date = monthStart.value.set({ dayOfMonth: selectedDay.value });
    if (date.getGregorianCalendarYearDashMonthDashDay() === today.value.getGregorianCalendarYearDashMonthDashDay()) return tt('Today');
    if (date.getGregorianCalendarYearDashMonthDashDay() === today.value.subtract(1, 'days').getGregorianCalendarYearDashMonthDashDay()) return tt('Yesterday');
    return getWeekdayShortName(date.getWeekDay());
});

function toReceipt(tx: TransactionInfoResponse) {
    const date = parseDateTimeFromUnixTimeWithTimezoneOffset(tx.time, tx.utcOffset);
    const account = accounts.allAccountsMap[tx.sourceAccountId] ?? tx.sourceAccount;
    const category = categories.allTransactionCategoriesMap[tx.categoryId] ?? tx.category;
    const typeName = TransactionType[tx.type as TransactionType];
    const title = category?.name || tt(tx.type === TransactionType.ModifyBalance ? 'Modify Balance' : typeName || 'Transaction');
    const amount = tx.hideAmount || !showAmountInHomePage.value ? DISPLAY_HIDDEN_AMOUNT : parseBigDecimal(tx.sourceAmount);
    return {
        id: tx.id, time: tx.time, date: date.getGregorianCalendarYearDashMonth(), day: date.getGregorianCalendarDay(),
        shortDate: formatDateTimeToLongMonthDay(date), title, account: account?.name || tt('Account'),
        color: category?.color && /^[0-9a-f]{6}$/i.test(category.color) && category.color !== '000000' ? '#' + category.color : '#a45f41',
        iconType: category ? getCategoryIconType(category.iconType) : 'fixed-f7' as const,
        icon: category?.icon || 'ticket', amount: formatAmountToLocalizedNumeralsWithCurrency(amount, account?.currency ?? ''),
        href: '/transaction/detail?id=' + tx.id + '&type=' + tx.type
    };
}
const receipts = computed(() => (isCurrentMonth.value ? overview.currentMonthTransactions : historyRows.value)
    .map(toReceipt).filter(row => row.date === monthStart.value.getGregorianCalendarYearDashMonth()).sort((a, b) => b.time - a.time));
const byDay = computed(() => {
    const groups = new Map<number, ReturnType<typeof toReceipt>[]>();
    for (const row of receipts.value) {
        const group = groups.get(row.day);
        if (group) group.push(row);
        else groups.set(row.day, [row]);
    }
    return groups;
});
const dayReceipts = computed(() => byDay.value.get(selectedDay.value) ?? []);
const active = computed(() => dayReceipts.value[ticketIndex.value] ?? dayReceipts.value[0]);
const activeReceiptIndex = computed(() => receipts.value.findIndex(row => row.id === active.value?.id));
const scrubPosition = ref<number>();
const receiptStackCards = computed(() => {
    if (activeReceiptIndex.value < 0) return [];

    // Keep the same keyed receipt mounted as it moves from the back to the front.
    // The floating position controls motion; selection is still a discrete receipt.
    const position = scrubPosition.value ?? activeReceiptIndex.value;
    const last = receipts.value.length - 1;
    const start = Math.max(0, Math.floor(position) - 2);
    const end = Math.min(last, Math.ceil(position) + 2);
    const bias = (Math.max(0, 1 - (last - position)) - Math.max(0, 1 - position)) * 22;

    return receipts.value.slice(start, end + 1).flatMap((row, i) => {
        const index = start + i;
        const offset = index - position;
        const distance = Math.abs(offset);
        if (distance >= 2.5) return [];

        const depth = Math.min(distance, 2);
        const side = Math.sign(offset);
        const spread = depth <= 1 ? depth : 1 + (depth - 1) * .28;

        return [{
            row,
            focused: index === activeReceiptIndex.value,
            style: {
                '--card-x': side * spread,
                '--card-bias': bias + 'px',
                '--card-y': depth * 13 + 'px',
                '--card-rotation': side * (Math.min(depth, 1) * 10 + Math.max(0, depth - 1) * 5) + 'deg',
                '--card-scale': 1 - depth * .095,
                '--card-order': Math.round(100 - distance * 25),
                '--card-opacity': Math.max(0, 1 - Math.max(0, distance - 1) * .13 - Math.max(0, distance - 2) * 1.74),
                '--card-detail-x': Math.max(-35, Math.min(35, offset * 31)) + 'px',
                '--card-detail-scale': 1 - Math.min(distance, 1) * .28
            }
        }];
    });
});
const visibleRows = computed(() => props.calendar ? dayReceipts.value : receipts.value.slice(0, 5));
const countLabel = computed(() => tt('format.misc.batchTransactionCount', { count: number(receipts.value.length) }));
const rulerDays = computed(() => {
    const start = Math.min(Math.max(1, selectedDay.value - 3), monthLength.value - 6);
    return Array.from({ length: 7 }, (_, index) => start + index);
});

function selectDay(day: number): void {
    selectedDay.value = day;
    ticketIndex.value = 0;
}
function cycleDay(direction: number): void {
    const length = dayReceipts.value.length;
    if (length) ticketIndex.value = (ticketIndex.value + direction + length) % length;
}
const calendarPressedDay = ref<number | null>(null);
let calendarPointer: { id: number; x: number; y: number } | undefined;
let suppressCalendarClick = false;

function beginCalendarPress(event: PointerEvent): void {
    if (!event.isPrimary || event.button !== 0) return;
    suppressCalendarClick = false;
    const target = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-calendar-day]') : null;
    if (!target) return;
    calendarPointer = { id: event.pointerId, x: event.clientX, y: event.clientY };
    calendarPressedDay.value = Number(target.dataset['calendarDay']);
}

function moveCalendarPress(event: PointerEvent): void {
    const pointer = calendarPointer;
    if (!pointer || pointer.id !== event.pointerId) return;
    const dx = Math.abs(event.clientX - pointer.x);
    const dy = Math.abs(event.clientY - pointer.y);

    if (dy > 9 && dy > dx) {
        suppressCalendarClick = true;
        endCalendarPress(event);
        return;
    }
    if (dx < 7) return;
    suppressCalendarClick = true;
    const contact = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-calendar-day]');
    const grid = event.currentTarget as HTMLElement;
    calendarPressedDay.value = contact && grid.contains(contact) ? Number(contact.dataset['calendarDay']) : null;
}

function endCalendarPress(event: PointerEvent): void {
    if (event.pointerId !== calendarPointer?.id) return;
    calendarPointer = undefined;
    calendarPressedDay.value = null;
}

function guardCalendarClick(event: MouseEvent): void {
    if (!suppressCalendarClick || event.detail === 0) return;
    event.stopPropagation();
    event.preventDefault();
    suppressCalendarClick = false;
}

const RECEIPT_SCRUB_THRESHOLD = 10;
const RECEIPT_SCRUB_STEP = 96;
const isReceiptScrubbing = ref(false);
const isReceiptPressed = ref(false);
let pendingScrubPosition: number | undefined;
let scrubFrame: number | undefined;
let receiptPointer: { id: number; x: number; y: number; index: number; shown: number } | undefined;
let suppressReceiptClick = false;

function beginReceiptScrub(event: PointerEvent): void {
    if (!event.isPrimary || event.button !== 0 || receiptPointer) return;

    suppressReceiptClick = false;
    if (!(event.target instanceof Element) || !event.target.closest('.front-ticket:not(.blank-ticket)')) return;

    const index = activeReceiptIndex.value;
    if (index < 0 || receipts.value.length < 2) return;
    receiptPointer = { id: event.pointerId, x: event.clientX, y: event.clientY, index, shown: index };
    isReceiptPressed.value = true;
}

function moveReceiptScrub(event: PointerEvent): void {
    const pointer = receiptPointer;
    if (!pointer || event.pointerId !== pointer.id) return;
    if (event.pointerType === 'mouse' && !(event.buttons & 1)) {
        endReceiptScrub(event);
        return;
    }

    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    if (!isReceiptScrubbing.value) {
        if (Math.abs(dy) >= RECEIPT_SCRUB_THRESHOLD && Math.abs(dy) > Math.abs(dx)) {
            endReceiptScrub(event);
            return;
        }
        if (Math.abs(dx) < RECEIPT_SCRUB_THRESHOLD || Math.abs(dx) <= Math.abs(dy)) return;

        (event.currentTarget as HTMLElement).setPointerCapture(pointer.id);
        isReceiptScrubbing.value = true;
        suppressReceiptClick = true;
    }

    pendingScrubPosition = Math.max(0, Math.min(receipts.value.length - 1, pointer.index - dx / RECEIPT_SCRUB_STEP));
    if (scrubFrame === undefined) scrubFrame = requestAnimationFrame(flushReceiptScrub);
}

function flushReceiptScrub(): void {
    scrubFrame = undefined;
    const pointer = receiptPointer;
    const position = pendingScrubPosition;
    pendingScrubPosition = undefined;
    if (!pointer || position === undefined) return;

    scrubPosition.value = position;
    const index = Math.round(position);
    const row = receipts.value[index];
    if (row && index !== pointer.shown) {
        pointer.shown = index;
        selectDay(row.day);
        ticketIndex.value = dayReceipts.value.findIndex(ticket => ticket.id === row.id);
    }
}

function endReceiptScrub(event: PointerEvent): void {
    if (receiptPointer?.id !== event.pointerId) return;
    if (scrubFrame !== undefined) {
        cancelAnimationFrame(scrubFrame);
        flushReceiptScrub();
    }
    receiptPointer = undefined;
    isReceiptPressed.value = false;
    isReceiptScrubbing.value = false;
    scrubPosition.value = undefined;
}

function leaveReceiptScrub(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && !isReceiptScrubbing.value) endReceiptScrub(event);
}

function preventReceiptScrubClick(event: MouseEvent): void {
    if (!suppressReceiptClick || event.detail === 0) return;
    suppressReceiptClick = false;
    event.preventDefault();
    event.stopPropagation();
}
function moveMonth(delta: number): void {
    monthOffset.value += delta;
    selectDay(isCurrentMonth.value ? today.value.getGregorianCalendarDay() : 1);
}
async function refreshHistory(): Promise<void> {
    const version = ++requestVersion;
    historyError.value = false;
    historyLoading.value = !isCurrentMonth.value;
    if (isCurrentMonth.value) return;
    try {
        const date = monthStart.value;
        const { items, accountIds } = await overview.fetchOverviewMonthTransactions(date.getGregorianCalendarYear(), date.getGregorianCalendarMonth());
        if (version !== requestVersion) return;
        const totals = transactions.getCurrentMonthTransactionDailyTotalAmounts(items, accountIds).incomeExpenseDailyTotalAmounts;
        historyRows.value = items;
        historyExpense.value = Object.values(totals).reduce((sum, day) => sum.add(day.expense), BIG_DECIMAL_ZERO);
        incompleteExpense.value = Object.values(totals).some(day => day.incompleteExpense);
    } catch {
        if (version === requestVersion) historyError.value = true;
    } finally {
        if (version === requestVersion) historyLoading.value = false;
    }
}
watch(monthStart, () => {
    historyRows.value = [];
    void refreshHistory();
});
watch(() => props.calendar, calendar => {
    if (!calendar && !isCurrentMonth.value) moveMonth(-monthOffset.value);
});
function scrollToTop(): void {
    surface.value?.closest('.page-content')?.scrollTo({ top: 0 });
}
defineExpose({ refreshHistory, scrollToTop });
</script>
