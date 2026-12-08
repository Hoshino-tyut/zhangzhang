<template>
    <section class="month-summary" :class="['month-summary-size-' + height, { 'skeleton-text': loading }]"
             :style="cardStyle" :aria-label="tt('This month')" :aria-busy="loading">
        <div class="month-summary-top">
            <span class="month-summary-date">
                <f7-icon f7="calendar" size="16" aria-hidden="true" />
                {{ displayDateRange.thisMonth?.displayTime || tt('This month') }}
            </span>
            <button type="button" class="month-summary-toggle" :aria-label="showAmountInHomePage ? tt('Hide Amount') : tt('Show Amount')"
                    @click="showAmountInHomePage = !showAmountInHomePage">
                <f7-icon :f7="showAmountInHomePage ? 'eye' : 'eye_slash'" size="19" aria-hidden="true" />
            </button>
        </div>
        <div class="month-summary-balance">
            <span>{{ tt('Net Income') }}</span>
            <strong dir="auto">{{ loading ? '••••' : currentDisplayNetIncomeAmount || '—' }}</strong>
        </div>
        <dl class="month-summary-totals">
            <div>
                <dt><f7-icon f7="arrow_down_left" size="13" aria-hidden="true" /> {{ tt('Income') }}</dt>
                <dd>{{ loading ? '••••' : currentDisplayIncomeAmount || '—' }}</dd>
            </div>
            <div>
                <dt><f7-icon f7="arrow_up_right" size="13" aria-hidden="true" /> {{ tt('Expense') }}</dt>
                <dd>{{ loading ? '••••' : currentDisplayExpenseAmount || '—' }}</dd>
            </div>
        </dl>
    </section>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from '@/locales/helpers.ts';
import { usePeriodStatisticsWidgetBase } from '@/views/base/overview/PeriodStatisticsWidgetBase.ts';
import { useEnvironmentsStore } from '@/stores/environment.ts';
import { DateRange } from '@/core/datetime.ts';
import type { ColorValue } from '@/core/color.ts';
import {
    DEFAULT_MOBILE_OVERVIEW_WIDGET_LIGHT_BACKGROUND_COLOR,
    DEFAULT_MOBILE_OVERVIEW_WIDGET_DARK_BACKGROUND_COLOR
} from '@/consts/color.ts';
import { getContrastTextColor, getDisplayColor } from '@/lib/color.ts';

const props = defineProps<{
    loading: boolean;
    height: number;
    lightBackgroundColor?: ColorValue;
    darkBackgroundColor?: ColorValue;
}>();

const { tt } = useI18n();
const environmentsStore = useEnvironmentsStore();
const {
    showAmountInHomePage,
    displayDateRange,
    currentDisplayNetIncomeAmount,
    currentDisplayIncomeAmount,
    currentDisplayExpenseAmount
} = usePeriodStatisticsWidgetBase({ dateType: DateRange.ThisMonth.type });

const cardStyle = computed(() => {
    const color = environmentsStore.framework7DarkMode ?
        props.darkBackgroundColor ?? DEFAULT_MOBILE_OVERVIEW_WIDGET_DARK_BACKGROUND_COLOR :
        props.lightBackgroundColor ?? DEFAULT_MOBILE_OVERVIEW_WIDGET_LIGHT_BACKGROUND_COLOR;
    return { backgroundColor: getDisplayColor(color), color: getDisplayColor(getContrastTextColor(color)) };
});
</script>

<style scoped>
.month-summary {
    position: relative;
    isolation: isolate;
    overflow: hidden;
    margin-inline: var(--f7-list-inset-margin, 16px);
    padding: 10px 21px 18px;
    border: 1px solid rgb(255 255 255 / 19%);
    border-radius: 24px;
    box-shadow: inset 0 1px rgb(255 255 255 / 13%), 0 8px 24px rgb(18 53 47 / 12%);
    font-variant-numeric: tabular-nums;
}
.month-summary::before {
    content: '';
    position: absolute;
    z-index: -1;
    inset: 0;
    background:
        repeating-radial-gradient(ellipse at 100% -65%, transparent 0 18px, rgb(255 255 255 / 8%) 19px, transparent 20px 34px),
        linear-gradient(116deg, transparent 42%, rgb(179 243 212 / 14%));
    mask-image: linear-gradient(100deg, transparent 28%, black);
}
.month-summary-top, .month-summary-date, .month-summary-toggle, .month-summary-totals dt {
    display: flex;
    align-items: center;
}
.month-summary-top { justify-content: space-between; }
.month-summary-date { gap: 7px; font-weight: 600; }
.month-summary-toggle {
    width: 44px;
    height: 44px;
    justify-content: center;
    margin-inline-end: -8px;
    border: 0;
    border-radius: 50%;
    background: transparent;
    color: inherit;
    cursor: pointer;
}
.month-summary-balance { padding-block: 2px 12px; }
.month-summary-size-2 .month-summary-balance { padding-block: 8px 18px; }
.month-summary-size-3 .month-summary-balance { padding-block: 20px 28px; }
.month-summary-balance > span, .month-summary-totals dt { font-size: 0.9em; opacity: 0.88; }
.month-summary-balance strong {
    display: block;
    font-size: clamp(1.85em, 8vw, 2.8em);
    font-weight: 600;
    letter-spacing: -0.035em;
    line-height: 1.24;
    overflow-wrap: anywhere;
}
.month-summary-totals {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    margin: 0;
    padding-block-start: 13px;
    border-top: 1px solid currentColor;
    border-color: color-mix(in srgb, currentColor 23%, transparent);
}
.month-summary-totals div + div { padding-inline-start: 16px; border-inline-start: 1px solid color-mix(in srgb, currentColor 23%, transparent); }
.month-summary-totals dt { gap: 5px; }
.month-summary-totals dd { margin: 3px 0 0; font-size: 1.08em; font-weight: 600; overflow-wrap: anywhere; }
</style>
