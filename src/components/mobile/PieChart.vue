<template>
    <div class="pie-chart-container" :class="{ 'receipt-ring': ring }">
        <svg class="pie-chart" :viewBox="`${-diameter} ${-diameter} ${diameter * 2} ${diameter * 2}`">
            <circle v-if="ring" class="receipt-ring-track" cx="0" cy="0" :r="radius" fill="none" :stroke-width="thickness" />
            <circle v-else class="pie-chart-background" cx="0" cy="0" :r="diameter" />

            <template :key="idx" v-for="(item, idx) in validItems">
                <circle class="pie-chart-item"
                        :fill="ring ? 'none' : 'transparent'"
                        cx="0" cy="0"
                        :r="radius"
                        :class="{ 'ring-segment-selected': ring && !skeleton && idx === selectedIndex }"
                        :stroke="item.color"
                        :stroke-width="thickness"
                        :stroke-dasharray="getItemStrokeDash(item)"
                        :stroke-dashoffset="getItemDashOffset(item, validItems, ring ? -getRingGap(item) / 2 : itemCommonDashOffset)"
                        @click="switchSelectedIndex(idx)"
                        v-if="item.value > 0 && item.paintPercent > minPaintPercent">
                </circle>
            </template>

            <circle class="pie-chart-text-background"
                    cx="0" cy="0"
                    stroke="#ddd"
                    :style="{ '--pie-chart-text-background': centerTextBackground ? centerTextBackground : '#7f2020' }"
                    :r="diameter / 2.5"
                    v-if="showCenterText && !ring"/>

            <circle cx="0" cy="0"
                    stroke="#ddd"
                    fill="transparent"
                    :r="diameter / 2.5"
                    v-if="showCenterText && !ring"/>

            <clipPath :id="textClipId">
                <rect :x="-diameter / 2.5 + 2" :y="-diameter / 2.5 + 2" :width="diameter / 1.25 - 4" :height="diameter / 1.25 -4 "/>
            </clipPath>

            <g class="pie-chart-text-group" :clip-path="ring ? undefined : 'url(#' + textClipId + ')'" v-if="showCenterText">
                <slot></slot>
            </g>
        </svg>
        <div class="receipt-ring-legend" v-if="ring && !skeleton && showSelectedItemInfo && validItems.length > 1">
            <button type="button" v-for="(item, idx) in validItems.slice(0, 6)" :key="item.id"
                    :aria-pressed="idx === selectedIndex" :title="item.displayName"
                    @click="switchSelectedIndex(idx)">
                <i :style="{ background: item.color }" aria-hidden="true"></i>
                <span>{{ item.displayName }}</span>
            </button>
        </div>
        <div class="pie-chart-toolbox-container padding-horizontal" v-if="showSelectedItemInfo">
            <div class="pie-chart-toolbox">
                <f7-link class="pie-chart-toolbox-button" :class="{ 'disabled': !!skeleton || !validItems || validItems.length <= 1 }" @click="switchSelectedItem(1)">
                    <f7-icon class="icon-with-direction" f7="arrow_left"></f7-icon>
                </f7-link>

                <div class="pie-chart-toolbox-info">
                    <p v-if="showPercent && selectedItem && selectedItem.value >= 0">
                        <f7-chip class="chip-placeholder" outline v-if="skeleton">
                            <span class="skeleton-text">Percent</span>
                        </f7-chip>
                        <f7-chip outline
                                 :text="selectedItem.displayPercent"
                                 :style="getColorStyle(selectedItem?.color, '--f7-chip-outline-border-color')"
                                 v-else-if="!skeleton"></f7-chip>
                    </p>
                    <p v-else-if="showPercent && (!validItems || !validItems.length || !selectedItem || selectedItem.value < 0)">
                        <f7-chip outline text="---"></f7-chip>
                    </p>
                    <f7-link class="pie-chart-selected-item-info" :no-link-class="!enableClickItem" v-if="selectedItem" @click="clickItem(selectedItem)">
                        <span class="skeleton-text" v-if="skeleton">Name</span>
                        <span v-else-if="!skeleton && selectedItem.displayName">{{ selectedItem.displayName }}</span>
                        <span class="skeleton-text" v-if="skeleton">Value</span>
                        <span v-else-if="!skeleton && showValue" :style="getColorStyle(selectedItem?.color)">{{ selectedItem.displayValue }}</span>
                        <f7-icon class="item-navigate-icon icon-with-direction" f7="chevron_right" v-if="enableClickItem"></f7-icon>
                    </f7-link>
                    <f7-link :no-link-class="true" v-else-if="!validItems || !validItems.length">
                        {{ tt('No transaction data') }}
                    </f7-link>
                </div>

                <f7-link class="pie-chart-toolbox-button" :class="{ 'disabled': !!skeleton || !validItems || validItems.length <= 1 }" @click="switchSelectedItem(-1)">
                    <f7-icon class="icon-with-direction" f7="arrow_right"></f7-icon>
                </f7-link>
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
import { computed, useId } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import { type CommonPieChartDataItem, type CommonPieChartProps, usePieChartBase } from '@/components/base/PieChartBase.ts'

import type { BigDecimal } from '@/core/numeral.ts';
import type { ColorStyleValue } from '@/core/color.ts';
import type { CategoricalChartSourceDataItem } from '@/core/chart.ts';

import { BIG_DECIMAL_ZERO, parseBigDecimal } from '@/lib/numeral.ts';

interface MobilePieChartProps extends CommonPieChartProps {
    ring?: boolean;
    showCenterText?: boolean;
    showSelectedItemInfo?: boolean;
    centerTextBackground?: ColorStyleValue;
}

const props = defineProps<MobilePieChartProps>();

const emit = defineEmits<{
    (e: 'click', value: CategoricalChartSourceDataItem): void;
}>();

const { tt } = useI18n();
const { selectedIndex, validItems } = usePieChartBase(props);

const minPaintPercent = 0.0001; // 0.01%
const diameter: number = 100;
const textClipId = useId();
const radius = computed<number>(() => props.ring ? 74 : diameter / 2);
const thickness = computed<number>(() => props.ring ? 22 : diameter);
const circumference = computed<number>(() => radius.value * 2 * Math.PI);
const paintedCount = computed(() => validItems.value.filter(item => item.value > 0 && item.paintPercent > minPaintPercent).length);

function getRingGap(item: CommonPieChartDataItem): number {
    return props.ring && paintedCount.value > 1 ? Math.min(5, item.paintPercent * circumference.value * 0.32) : 0;
}

const totalValidValue = computed<BigDecimal>(() => {
    let totalValidValue: BigDecimal = BIG_DECIMAL_ZERO;

    for (const item of validItems.value) {
        if (item.value > 0 && item.paintPercent > minPaintPercent) {
            totalValidValue = totalValidValue.add(parseBigDecimal(item.originalValue));
        }
    }

    return totalValidValue;
});

const itemCommonDashOffset = computed<number>(() => {
    if (totalValidValue.value.isNegativeOrZero()) {
        return 0;
    }

    let offset = 0;

    for (let i = 0; i < Math.min(selectedIndex.value + 1, validItems.value.length); i++) {
        const item = validItems.value[i] as CommonPieChartDataItem;

        if (item.value > 0 && item.paintPercent > minPaintPercent) {
            if (i === selectedIndex.value) {
                offset += -circumference.value * (1 - item.paintPercent) / 2;
            } else {
                offset += -circumference.value * (1 - item.paintPercent);
            }
        } else {
            if (i === selectedIndex.value) {
                offset += -circumference.value / 2;
            } else {
                offset += -circumference.value;
            }
        }
    }

    return offset;
});

function getColorStyle(color: ColorStyleValue, additionalFieldName?: string): Record<string, string> {
    const ret: Record<string, string> = {
        color: color
    };

    if (additionalFieldName) {
        ret[additionalFieldName] = color;
    }

    return ret;
}

function getItemStrokeDash(item: CommonPieChartDataItem): string {
    const length = item.paintPercent * circumference.value - getRingGap(item);
    return `${length} ${circumference.value - length}`;
}

function getItemDashOffset(item: CommonPieChartDataItem, items: CommonPieChartDataItem[], offset?: number): number {
    let allPreviousPercent = 0;

    for (const curItem of items) {
        if (curItem === item) {
            break;
        }

        allPreviousPercent += curItem.paintPercent > 0 ? curItem.paintPercent : 0;
    }

    if (offset) {
        offset += circumference.value / 4;
    } else {
        offset = circumference.value / 4;
    }

    if (allPreviousPercent <= 0) {
        return offset;
    }

    const allPreviousLength = allPreviousPercent * circumference.value;
    return circumference.value - allPreviousLength + offset;
}

const selectedItem = computed<CommonPieChartDataItem | null>(() => {
    if (!validItems.value || !validItems.value.length) {
        return null;
    }

    let index = selectedIndex.value;

    if (index < 0 || index >= validItems.value.length) {
        index = 0;
    }

    return validItems.value[index] ?? null;
});

function switchSelectedIndex(index: number): void {
    selectedIndex.value = index;
}

function switchSelectedItem(offset: number): void {
    if (validItems.value.length <= 1) return;
    let newSelectedIndex = selectedIndex.value + offset;

    while (newSelectedIndex < 0) {
        newSelectedIndex += validItems.value.length;
    }

    selectedIndex.value = newSelectedIndex % validItems.value.length;
}

function clickItem(item: CommonPieChartDataItem): void {
    if (props.enableClickItem) {
        emit('click', item.sourceItem);
    }
}
</script>

<style scoped>
.pie-chart-container {
    width: 100%;
    height: 100%;
}

.pie-chart {
    margin: 0 24px 0 24px;
}

.pie-chart-toolbox-container {
    margin-top: 16px;
    padding-bottom: 16px;
}

.pie-chart-toolbox {
    display: inline-flex;
    width: 100%;
    justify-content: space-between;
}

.pie-chart-toolbox-info {
    --f7-chip-height: var(--ebk-pie-chart-toolbox-percentage-height);
    --f7-chip-font-size: var(--ebk-pie-chart-toolbox-percentage-font-size);
    font-size: var(--ebk-pie-chart-toolbox-text-font-size);
    align-self: center;
}

.pie-chart-toolbox-info p {
    text-align: center;
    margin: 0 0 4px 0;
}

.pie-chart-toolbox-info a {
    color: var(--f7-text-color);
}

.pie-chart-toolbox-info a > span + span {
    padding-inline-start: 8px;
}

.pie-chart-toolbox-info .item-navigate-icon {
    color: var(--ebk-chevron-icon-color);
    font-size: 18px;
    font-weight: bold;
    padding-inline-start: 4px;
}

.pie-chart-toolbox-button {
    color: var(--f7-text-color);
}

.pie-chart-selected-item-info {
    display: inline-block;
    text-align: center;

    > * {
        vertical-align: middle;
    }
}

.pie-chart-background {
    fill: #f0f0f0;
}

.dark .pie-chart-background {
    fill: #181818;
}

.pie-chart-text-background {
    --pie-chart-text-background: #7f2020;
    fill: var(--pie-chart-text-background);
}

.pie-chart-text-group {
    font-size: 0.7em;
    -moz-transform: translateY(-1em);
    -ms-transform: translateY(-1em);
    -webkit-transform: translateY(-1em);
    transform: translateY(-1em);
}
</style>
