<template>
    <nav class="receipt-dock-tabs" :class="{ 'is-dock-dragging': dragPosition !== null, 'is-dock-pressed': pressed }"
         :aria-label="tt('Overview')" :style="{ '--dock-offset': (dragPosition ?? selectedIndex) * 100 + '%' }"
         @pointerdown="beginDrag" @pointermove="moveDrag" @pointerup="finishDrag"
         @pointerleave.self="leaveDock" @pointercancel="cancelDrag" @lostpointercapture.self="cancelDrag" @click.capture="guardClick">
        <i class="receipt-dock-indicator" aria-hidden="true"></i>
        <button v-for="(tab, index) in tabs" :key="tab.id" type="button"
                :aria-pressed="activeTab === tab.id" :class="{ 'is-dock-preview': previewIndex === index }"
                @click="emit('select', tab.id)" @keydown.enter.prevent="selectFromKeyboard($event, tab.id)" @keydown.space.prevent="selectFromKeyboard($event, tab.id)">
            <f7-icon :f7="tab.icon" aria-hidden="true" /><span>{{ tt(tab.label) }}</span>
        </button>
    </nav>
</template>

<script lang="ts">
export type ReceiptTab = 'overview' | 'calendar' | 'statistics' | 'accounts';
</script>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from '@/locales/helpers.ts';

const props = defineProps<{ activeTab: ReceiptTab }>();
const emit = defineEmits<{ select: [tab: ReceiptTab] }>();
const { tt } = useI18n();

const tabs = [
    { id: 'overview', label: 'Overview', icon: 'rectangle_grid_1x2' },
    { id: 'calendar', label: 'Transaction Calendar', icon: 'calendar' },
    { id: 'statistics', label: 'Statistics', icon: 'chart_bar' },
    { id: 'accounts', label: 'Accounts', icon: 'wallet' }
] as const;

const selectedIndex = computed(() => tabs.findIndex(tab => tab.id === props.activeTab));
const dragPosition = ref<number | null>(null);
const pressed = ref(false);
const previewIndex = computed(() => dragPosition.value === null ? selectedIndex.value : Math.round(dragPosition.value));

const dragThreshold = 7;
let pointer: { id: number; x: number; y: number; firstCenter: number; step: number } | undefined;
let suppressClick = false;

function beginDrag(event: PointerEvent): void {
    if (!event.isPrimary || event.button !== 0 || pointer) return;
    suppressClick = false;
    const dock = event.currentTarget as HTMLElement;
    const buttons = dock.querySelectorAll('button');
    const first = buttons[0]?.getBoundingClientRect();
    const last = buttons[tabs.length - 1]?.getBoundingClientRect();
    if (!first || !last || !first.width) return;

    const firstCenter = first.x + first.width / 2;
    const step = (last.x + last.width / 2 - firstCenter) / (tabs.length - 1);
    if (!step) return;

    pointer = { id: event.pointerId, x: event.clientX, y: event.clientY, firstCenter, step };
    pressed.value = true;
}

function positionAt(x: number, firstCenter: number, step: number): number {
    return Math.max(0, Math.min(tabs.length - 1, (x - firstCenter) / step));
}

function moveDrag(event: PointerEvent): void {
    if (!pointer || event.pointerId !== pointer.id) return;
    if (dragPosition.value === null) {
        const dx = Math.abs(event.clientX - pointer.x);
        const dy = Math.abs(event.clientY - pointer.y);
        if (dy >= dragThreshold && dy > dx) {
            cancelDrag(event);
            return;
        }
        if (dx < dragThreshold || dx <= dy) return;

        const dock = event.currentTarget as HTMLElement;
        dock.setPointerCapture(event.pointerId);
        suppressClick = true;
    }
    dragPosition.value = positionAt(event.clientX, pointer.firstCenter, pointer.step);
}

function finishDrag(event: PointerEvent): void {
    if (!pointer || event.pointerId !== pointer.id) return;
    const tracking = pointer;
    const dragged = dragPosition.value !== null;
    pointer = undefined;
    pressed.value = false;
    dragPosition.value = null;
    if (!dragged) return;

    const dock = event.currentTarget as HTMLElement;
    const { top, bottom } = dock.getBoundingClientRect();
    if (event.clientY < top - 36 || event.clientY > bottom + 36) return;

    const tab = tabs[Math.round(positionAt(event.clientX, tracking.firstCenter, tracking.step))];
    if (tab) emit('select', tab.id);
}

function cancelDrag(event: PointerEvent): void {
    if (pointer?.id !== event.pointerId) return;
    pointer = undefined;
    pressed.value = false;
    dragPosition.value = null;
}

function leaveDock(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && dragPosition.value === null) cancelDrag(event);
}

function selectFromKeyboard(event: KeyboardEvent, tab: ReceiptTab): void {
    if (!event.repeat) emit('select', tab);
}

function guardClick(event: MouseEvent): void {
    if (!suppressClick || event.detail === 0) return;
    suppressClick = false;
    event.preventDefault();
    event.stopImmediatePropagation();
}
</script>
