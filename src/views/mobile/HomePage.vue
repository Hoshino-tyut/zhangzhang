<template>
    <f7-page class="ledger-home" :class="{ 'receipt-home': useReceiptLayout, 'receipt-calendar-page': calendarOpen && useReceiptLayout }" :data-receipt-palette="useReceiptLayout ? normalizeReceiptPalette(settingsStore.appSettings.receiptPalette) : undefined" :no-navbar="useReceiptLayout" :page-content="!useReceiptLayout" ptr @ptr:refresh="reload" @page:afterin="onPageAfterIn" @click.capture="animateReceiptControl">
        <f7-navbar v-if="!useReceiptLayout">
            <f7-nav-title :title="tt('global.app.title')"></f7-nav-title>
            <f7-nav-right>
                <f7-link class="receipt-settings-shortcut" href="/settings" icon-f7="gear_alt" :aria-label="tt('Settings')" />
            </f7-nav-right>
        </f7-navbar>

        <div v-if="useReceiptLayout" class="receipt-tabs-shell">
            <transition name="receipt-tab">
                <section v-show="activeTab === 'overview' || activeTab === 'calendar'" class="receipt-panel"
                         :inert="activeTab !== 'overview' && activeTab !== 'calendar'" data-receipt-panel="receipts">
                    <f7-page-content class="receipt-pane-content" ptr @ptr:refresh="reload">
                        <receipt-overview ref="receiptView" :calendar="calendarOpen" :loading="loading"
                                          @templates="openTransactionTemplatePopover" />
                    </f7-page-content>
                </section>
            </transition>
            <transition name="receipt-tab">
                <section v-if="openedTabs.statistics" v-show="activeTab === 'statistics'" class="receipt-panel"
                         :inert="activeTab !== 'statistics'" data-receipt-panel="statistics">
                    <statistics-page ref="statisticsView" :f7router="f7router" embedded />
                </section>
            </transition>
            <transition name="receipt-tab">
                <section v-if="openedTabs.accounts" v-show="activeTab === 'accounts'" class="receipt-panel"
                         :inert="activeTab !== 'accounts'" data-receipt-panel="accounts">
                    <accounts-page ref="accountsView" :f7router="f7router" embedded />
                </section>
            </transition>
        </div>
        <overview-dashboard v-else :layout="layout" :loading="loading" @navigate="onNavigate" />

        <f7-toolbar v-if="useReceiptLayout" bottom class="receipt-dock">
            <receipt-dock :active-tab="activeTab" @select="switchReceiptTab" />
            <f7-link class="receipt-dock-search" href="/transaction/list?search=true" :aria-label="tt('Search')"><f7-icon f7="search" /></f7-link>
        </f7-toolbar>
        <f7-toolbar v-else tabbar icons bottom class="main-tabbar">
            <f7-link class="link" href="/transaction/list" :aria-label="tt('Details')">
                <f7-icon f7="square_list" aria-hidden="true"></f7-icon>
                <span class="tabbar-label">{{ tt('Details') }}</span>
            </f7-link>
            <f7-link class="link" href="/account/list" :aria-label="tt('Accounts')">
                <f7-icon f7="creditcard" aria-hidden="true"></f7-icon>
                <span class="tabbar-label">{{ tt('Accounts') }}</span>
            </f7-link>
            <!-- "homepage-add-button" must have the "dragenabled" class, otherwise the popover disappears immediately after the second long press -->
            <f7-link id="homepage-add-button" class="link dragenabled"
                     href="/transaction/add"
                     :aria-label="tt('Add Transaction')"
                     @taphold="openTransactionTemplatePopover">
                <f7-icon f7="plus" aria-hidden="true"></f7-icon>
            </f7-link>
            <f7-link class="link" href="/statistic/transaction" :aria-label="tt('Statistics')">
                <f7-icon f7="chart_pie" aria-hidden="true"></f7-icon>
                <span class="tabbar-label">{{ tt('Statistics') }}</span>
            </f7-link>

        </f7-toolbar>

        <f7-popover class="template-popover-menu" target-el="#homepage-add-button"
                    v-model:opened="showTransactionTemplatePopover">
            <f7-list dividers v-if="hasTransactionAddMenuItems">
                <f7-list-item key="AIClipboardTextRecognition" link="#" no-chevron popover-close
                              :title="tt('AI Clipboard Text Recognition')"
                              @click="addByRecognizingClipboardText"
                              v-if="isTransactionFromAITextRecognitionEnabled()">
                    <template #media>
                        <f7-icon f7="wand_stars"></f7-icon>
                    </template>
                </f7-list-item>
                <f7-list-item key="AIImageRecognition" link="#" no-chevron popover-close
                              :title="tt('AI Image Recognition')"
                              @click="showAIReceiptImageRecognitionSheet = true"
                              v-if="isTransactionFromAIImageRecognitionEnabled()">
                    <template #media>
                        <f7-icon f7="wand_stars"></f7-icon>
                    </template>
                </f7-list-item>
                <f7-list-item popover-close :key="template.id" :title="template.name"
                              :link="'/transaction/add?templateId=' + template.id"
                              v-for="template in allNormalTransactionTemplates">
                    <template #media>
                        <f7-icon f7="doc_plaintext"></f7-icon>
                    </template>
                </f7-list-item>
            </f7-list>
        </f7-popover>

        <a-i-image-recognition-sheet ref="aiImageRecognitionSheet"
                                     v-model:show="showAIReceiptImageRecognitionSheet"
                                     @recognition:change="onReceiptRecognitionChanged"/>
    </f7-page>
</template>

<script setup lang="ts">
import AIImageRecognitionSheet, { type AIImageRecognitionResult } from '@/components/mobile/AIImageRecognitionSheet.vue';
import ReceiptOverview from './overview/ReceiptOverview.vue';
import ReceiptDock, { type ReceiptTab } from './overview/ReceiptDock.vue';
import OverviewDashboard from './overview/OverviewDashboard.vue';
import StatisticsPage from './statistics/TransactionPage.vue';
import AccountsPage from './accounts/ListPage.vue';

import { ref, computed, nextTick, useTemplateRef } from 'vue';
import type { Router } from 'framework7/types';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents, isiOS } from '@/lib/ui/mobile.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';
import { useTransactionTemplatesStore } from '@/stores/transactionTemplate.ts';
import { useOverviewStore } from '@/stores/overview.ts';

import type { PartialRecord } from '@/core/base.ts';
import { normalizeReceiptPalette } from '@/core/setting.ts';
import {
    type MobileOverviewLayout,
    OverviewWidgetDataRequirement,
    MobileOverviewWidgetNavigationType
} from '@/core/overview_layout.ts';
import { MOBILE_OVERVIEW_WIDGET_DEFINITIONS, DEFAULT_MOBILE_OVERVIEW_LAYOUT } from '@/consts/overview_layout.ts';

import { TransactionTemplate } from '@/models/transaction_template.ts';

import { isFunction } from '@/lib/common.ts';
import {
    getOverviewDataRequirements,
    getOverviewTransactionOverviewMonths,
    getOverviewUnreconciledTransactionAccountIds,
    getOverviewRecentTransactionsQueries,
    getOverviewAssetTrendMonths,
    getOverviewCalendarHeatmapMonths,
    getOverviewTransactionCategoryStatisticDateTypes,
    parseMobileOverviewLayout,
    isDefaultMobileOverviewLayout
} from '@/lib/overview_layout.ts';
import { isUserLogined, isUserUnlocked } from '@/lib/userstate.ts';
import { getShareCacheImageBlob } from '@/lib/cache.ts';
import {
    isTransactionFromAITextRecognitionEnabled,
    isTransactionFromAIImageRecognitionEnabled
} from '@/lib/server_settings.ts';
import logger from '@/lib/logger.ts';

type AIImageRecognitionSheetType = InstanceType<typeof AIImageRecognitionSheet>;

const props = defineProps<{
    f7router: Router.Router;
}>();

const { tt } = useI18n();
const { showToast } = useI18nUIComponents();

const settingsStore = useSettingsStore();
const accountsStore = useAccountsStore();
const transactionCategoriesStore = useTransactionCategoriesStore();
const transactionTemplatesStore = useTransactionTemplatesStore();
const overviewStore = useOverviewStore();

const aiImageRecognitionSheet = useTemplateRef<AIImageRecognitionSheetType>('aiImageRecognitionSheet');

const loading = ref<boolean>(true);
const showTransactionTemplatePopover = ref<boolean>(false);
const showAIReceiptImageRecognitionSheet = ref<boolean>(false);

const allNormalTransactionTemplates = computed<TransactionTemplate[]>(() => transactionTemplatesStore.allVisibleNormalTemplates);

const layout = computed<MobileOverviewLayout>(() => {
    try {
        return parseMobileOverviewLayout(settingsStore.appSettings.mobileOverviewPageLayout);
    } catch (error) {
        logger.warn('failed to parse mobile overview page layout, fallback to default layout', error);
        return DEFAULT_MOBILE_OVERVIEW_LAYOUT;
    }
});

const useReceiptLayout = computed(() => isDefaultMobileOverviewLayout(layout.value));
const receiptControlMotion = new WeakMap<HTMLElement, Animation>();
const receiptControlSelector = ':is(.receipt-dock-tabs button, .receipt-dock-search, .receipt-surface button, .receipt-tools a, .receipt-list-heading a, .receipt-embedded-page .navbar a, .receipt-embedded-page button, .receipt-embedded-page a.link)';

function animateReceiptControl(event: MouseEvent): void {
    if (!useReceiptLayout.value || !(event.target instanceof Element) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const control = event.target.closest<HTMLElement>(receiptControlSelector);
    if (!control || !(control instanceof HTMLElement) || control.closest('.disabled, :disabled, [aria-disabled="true"], [inert]')) return;
    if (typeof control.animate !== 'function') return;

    receiptControlMotion.get(control)?.cancel();
    const motion = control.animate([
        { scale: '0.92 0.94', offset: 0 },
        { scale: '1.075 1.035', offset: 0.42 },
        { scale: '0.982 0.992', offset: 0.72 },
        { scale: '1', offset: 1 }
    ], { duration: 235, easing: 'ease-out' });
    receiptControlMotion.set(control, motion);
}

const activeTab = ref<ReceiptTab>('overview');
const calendarOpen = ref(false);
const openedTabs = ref({ statistics: false, accounts: false });
const receiptView = useTemplateRef<InstanceType<typeof ReceiptOverview>>('receiptView');
const statisticsView = useTemplateRef<InstanceType<typeof StatisticsPage>>('statisticsView');
const accountsView = useTemplateRef<InstanceType<typeof AccountsPage>>('accountsView');

async function switchReceiptTab(tab: ReceiptTab): Promise<void> {
    if (activeTab.value === tab) return;

    const embedded = tab === 'statistics' || tab === 'accounts';
    const visited = embedded && openedTabs.value[tab];
    if (embedded) openedTabs.value[tab] = true;
    else {
        const wasCalendar = calendarOpen.value;
        calendarOpen.value = tab === 'calendar';
        if (wasCalendar !== calendarOpen.value) receiptView.value?.scrollToTop();
    }
    activeTab.value = tab;

    if (visited) {
        await nextTick();
        if (activeTab.value === tab) refreshActiveTab();
    }
}

function refreshActiveTab(): void {
    if (activeTab.value === 'statistics') statisticsView.value?.refreshIfNeeded();
    if (activeTab.value === 'accounts') accountsView.value?.refreshIfNeeded();
}

const hasTransactionAddMenuItems = computed<boolean>(() => isTransactionFromAITextRecognitionEnabled() || isTransactionFromAIImageRecognitionEnabled() || (allNormalTransactionTemplates.value && allNormalTransactionTemplates.value.length > 0));

function openTransactionTemplatePopover(): void {
    if (hasTransactionAddMenuItems.value) {
        showTransactionTemplatePopover.value = true;
    }
}

function init(): void {
    if (isUserLogined() && isUserUnlocked()) {
        loading.value = true;

        const promises: Promise<unknown>[] = [
            getShareCacheImageBlob(),
            accountsStore.loadAllAccounts({ force: false }),
            transactionCategoriesStore.loadAllCategories({ force: false }),
            transactionTemplatesStore.loadAllNormalTemplates({ force: false }),
            ...reloadOverviewData(false)
        ];

        Promise.all(promises).then(responses => {
            if (responses[0] && responses[0] instanceof Blob) {
                aiImageRecognitionSheet.value?.loadImage(responses[0]);
                showAIReceiptImageRecognitionSheet.value = true;
            }

            loading.value = false;
        }).catch(error => {
            loading.value = false;

            if (!error.processed) {
                showToast(error.message || error);
            }
        });
    }
}

function reload(done?: () => void): void {
    const force = !!done;
    const promises: Promise<unknown>[] = reloadOverviewData(force);

    if (promises.length < 1) {
        done?.();
        return;
    }

    Promise.all(promises).then(() => {
        done?.();

        if (force) {
            showToast('Data has been updated');
        }
    }).catch(error => {
        done?.();

        if (!error.processed) {
            showToast(error.message || error);
        }
    });
}

function reloadOverviewData(force: boolean): Promise<unknown>[] {
    if (useReceiptLayout.value) {
        return [
            overviewStore.loadTransactionOverview({ force, months: 1 }),
            overviewStore.loadCurrentMonthTransactions({ force }),
            ...(receiptView.value ? [receiptView.value.refreshHistory()] : [])
        ];
    }

    const requirements: PartialRecord<OverviewWidgetDataRequirement, boolean> = getOverviewDataRequirements(layout.value, MOBILE_OVERVIEW_WIDGET_DEFINITIONS);
    const promises: Promise<unknown>[] = [];

    if (requirements[OverviewWidgetDataRequirement.TransactionOverview]) {
        promises.push(overviewStore.loadTransactionOverview({
            force: force,
            months: getOverviewTransactionOverviewMonths(layout.value)
        }));
    }

    if (requirements[OverviewWidgetDataRequirement.AccountUnreconciledTransactionCounts]) {
        promises.push(overviewStore.loadTransactionUnreconciledCounts({
            force: force,
            accountIds: getOverviewUnreconciledTransactionAccountIds(layout.value)
        }));
    }

    if (requirements[OverviewWidgetDataRequirement.TransactionCategoryStatistics]) {
        for (const dateType of getOverviewTransactionCategoryStatisticDateTypes(layout.value)) {
            promises.push(overviewStore.loadTransactionCategoryStatistics({
                force: force,
                dateType: dateType
            }));
        }
    }

    if (requirements[OverviewWidgetDataRequirement.AssetTrends]) {
        promises.push(overviewStore.loadTransactionAssetTrends({
            force: force,
            months: getOverviewAssetTrendMonths(layout.value)
        }));
    }

    if (requirements[OverviewWidgetDataRequirement.RecentTransactions]) {
        promises.push(overviewStore.loadRecentTransactions({
            force: force,
            queries: getOverviewRecentTransactionsQueries(layout.value)
        }));
    }

    if (requirements[OverviewWidgetDataRequirement.CurrentMonthTransactions]) {
        promises.push(overviewStore.loadCurrentMonthTransactions({
            force: force
        }));
    }

    if (requirements[OverviewWidgetDataRequirement.DailyTransactionAmounts]) {
        promises.push(overviewStore.loadTransactionDailyAmounts({
            force: force,
            months: getOverviewCalendarHeatmapMonths(layout.value)
        }));
    }

    return promises;
}

function addByRecognizingClipboardText(): void {
    if (navigator.clipboard && isFunction(navigator.clipboard.readText) && !isiOS()) {
        navigator.clipboard.readText().then(text => {
            const clipboardText = text && text.trim() ? text.trim() : '';
            props.f7router.navigate('/transaction/add', {
                props: {
                    autoRecognizeClipboardText: clipboardText,
                }
            });
        }).catch(error => {
            logger.error('failed to read clipboard', error);
            props.f7router.navigate('/transaction/add', {
                props: {
                    autoRecognizeClipboardText: '',
                }
            });
        });
    } else {
        props.f7router.navigate('/transaction/add', {
            props: {
                autoRecognizeClipboardText: '',
            }
        });
    }
}

function onReceiptRecognitionChanged(result: AIImageRecognitionResult): void {
    const recognizedResponse = result.response;
    const autoUploadRecognizedImage = settingsStore.appSettings.autoUploadTransactionPictureForAIRecognition;
    const params: string[] = [];

    if (recognizedResponse.type) {
        params.push(`type=${recognizedResponse.type}`);
    }

    if (recognizedResponse.time) {
        params.push(`time=${recognizedResponse.time}`);
    }

    if (recognizedResponse.categoryId) {
        params.push(`categoryId=${recognizedResponse.categoryId}`);
    }

    if (recognizedResponse.sourceAccountId) {
        params.push(`accountId=${recognizedResponse.sourceAccountId}`);
    }

    if (recognizedResponse.destinationAccountId) {
        params.push(`destinationAccountId=${recognizedResponse.destinationAccountId}`);
    }

    if (recognizedResponse.sourceAmount) {
        params.push(`amount=${recognizedResponse.sourceAmount}`);
    }

    if (recognizedResponse.destinationAmount) {
        params.push(`destinationAmount=${recognizedResponse.destinationAmount}`);
    }

    if (recognizedResponse.tagIds) {
        params.push(`tagIds=${recognizedResponse.tagIds.join(',')}`);
    }

    if (recognizedResponse.comment) {
        params.push(`comment=${encodeURIComponent(recognizedResponse.comment)}`);
    }

    params.push(`noTransactionDraft=true`);

    props.f7router.navigate(`/transaction/add?${params.join('&')}`, {
        props: {
            autoUploadPicture: autoUploadRecognizedImage ? result.imageFile : undefined,
        }
    });
}

function onNavigate(type: MobileOverviewWidgetNavigationType, path?: string): void {
    if (type === MobileOverviewWidgetNavigationType.Url && path) {
        props.f7router.navigate(path);
    } else if (type === MobileOverviewWidgetNavigationType.AIClipboardTextRecognition) {
        addByRecognizingClipboardText();
    } else if (type === MobileOverviewWidgetNavigationType.AIImageRecognition) {
        showAIReceiptImageRecognitionSheet.value = true;
    }
}

function onPageAfterIn(): void {
    refreshActiveTab();
    if (!loading.value) {
        reload();
    }
}

init();
</script>

<style>
.ledger-home {
    --ledger-page-base: #f4f7f4;
    --ledger-page-glow: #dcece5;
    --ledger-accent: #285c50;
    --f7-navbar-bg-color: var(--ledger-page-base);
    --f7-toolbar-bg-color: var(--ledger-page-base);
    background: radial-gradient(ellipse 95% 46% at 95% 12%, var(--ledger-page-glow), transparent), var(--ledger-page-base);
}

.dark .ledger-home {
    --ledger-page-base: #141d1b;
    --ledger-page-glow: #223d35;
    --ledger-accent: #a1d9bf;
}

.ledger-home .mobile-overview-dashboard {
    max-width: 680px;
    margin-inline: auto;
    padding-block: 12px 20px;
}

.ledger-home .mobile-overview-dashboard-item:not(:empty) ~ .mobile-overview-dashboard-item:not(:empty) {
    margin-block-start: 24px;
}

.ledger-home #homepage-add-button .icon {
    display: grid;
    place-items: center;
    width: 44px;
    height: 38px;
    border-radius: 13px;
    background: var(--ledger-accent);
    color: var(--ledger-page-base);
    font-size: 21px;
}

.overview-transaction-list .item-title > div {
    overflow: hidden;
    text-overflow: ellipsis;
}

.overview-transaction-list .item-after {
    max-width: 100%;
}

.overview-transaction-list .overview-transaction-footer {
    padding-top: 6px;
    font-size: var(--ebk-large-footer-font-size);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.overview-transaction-list .overview-transaction-footer > span {
    margin-inline-end: 4px;
}

.overview-transaction-list .overview-transaction-amount {
    max-width: 100%;
}

.overview-transaction-list .overview-transaction-amount > div {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
}

.tabbar.main-tabbar .link i + span.tabbar-label {
    margin-top: var(--ebk-icon-text-margin);
}

.tabbar.main-tabbar .link i.ebk-tarbar-big-icon {
    font-size: var(--ebk-big-icon-button-size);
    width: var(--ebk-big-icon-button-size);
    height: var(--ebk-big-icon-button-size);
    line-height: var(--ebk-big-icon-button-size);
}

.template-popover-menu .popover-inner {
    max-height: 400px;
    overflow-y: auto;
}
</style>

<style src="./overview/receipt-home.scss" lang="scss"></style>
