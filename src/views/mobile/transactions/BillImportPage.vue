<template>
    <f7-page>
        <f7-navbar title="账单导入" :back-link="tt('Back')" />
        <div class="bill-page">
            <section class="bill-section">
                <h2>把账单一次导进来</h2>
                <p>支持微信支付 XLSX／CSV，或银行 OFX。文件交给你的账账服务器解析，确认之前不会入账。</p>
                <label>账单来源
                    <select v-model="source" :disabled="working" @change="reset">
                        <option value="wechat">微信支付</option>
                        <option value="bank">银行卡（OFX）</option>
                    </select>
                </label>
                <label>选择账单
                    <input :key="fileInputKey" type="file" :disabled="working" :accept="source === 'wechat' ? '.xlsx,.csv' : '.ofx'" @change="pick">
                </label>
                <button type="button" :disabled="!file || working" @click="preview">{{ working && !rows.length ? '正在读取…' : '预览账单' }}</button>
                <p role="status" aria-live="polite">{{ message }}</p>
            </section>
            <template v-if="rows.length">
                <section class="bill-section">
                    <h2>批量补全</h2>
                    <p>仅填没有匹配到的项目。已匹配的账户不会被覆盖；请确认微信绑卡付款落在实际扣款账户里。</p>
                    <label>默认账户
                        <select v-model="defaultAccount" :disabled="working">
                            <option value="">不补全</option>
                            <option v-for="account in accounts.allVisiblePlainAccounts" :key="account.id" :value="account.id">{{ account.name }}</option>
                        </select>
                    </label>
                    <label>默认支出分类
                        <select v-model="expenseCategory" :disabled="working">
                            <option value="">不补全</option>
                            <option v-for="item in categoryOptions(TransactionType.Expense)" :key="item.id" :value="item.id">{{ item.name }}</option>
                        </select>
                    </label>
                    <label>默认收入分类
                        <select v-model="incomeCategory" :disabled="working">
                            <option value="">不补全</option>
                            <option v-for="item in categoryOptions(TransactionType.Income)" :key="item.id" :value="item.id">{{ item.name }}</option>
                        </select>
                    </label>
                    <button type="button" :disabled="working" @click="selectReady">勾选已补全且无疑似重复的记录</button>
                    <p>同账户、类型、金额且相差不超过 3 天的已有流水会标记为疑似重复，不会自动勾选。</p>
                </section>
                <section class="bill-section" aria-label="账单明细">
                    <article v-for="(row, index) in pageRows" :key="row.index">
                        <label class="bill-row">
                            <input type="checkbox" :checked="selected.has(row.index) && valid(row)" :disabled="working || !valid(row)" @change="toggle(row.index)">
                            <span>
                                <b>{{ row.comment || row.originalCategoryName || '账单记录' }}</b>
                                <small>{{ timing(row) }} · {{ row.type === TransactionType.Income ? '收入' : row.type === TransactionType.Expense ? '支出' : '暂不支持的类型' }} · {{ money(row) }}</small>
                                <small v-if="duplicates.has(page * pageSize + index)" class="bill-warning">疑似重复，比对原账后再手动勾选</small>
                            </span>
                        </label>
                        <div v-if="isMobileBillType(row.type)" class="bill-fields">
                            <select :value="row.sourceAccountId || '0'" aria-label="账户" :disabled="working" @change="edit(row, 'sourceAccountId', $event)">
                                <option value="0">选择账户</option>
                                <option v-for="account in accounts.allVisiblePlainAccounts" :key="account.id" :value="account.id">{{ account.name }}</option>
                            </select>
                            <select :value="row.categoryId || '0'" aria-label="分类" :disabled="working" @change="edit(row, 'categoryId', $event)">
                                <option value="0">选择分类</option>
                                <option v-for="item in categoryOptions(row.type)" :key="item.id" :value="item.id">{{ item.name }}</option>
                            </select>
                        </div>
                    </article>
                    <div class="bill-paging" v-if="pages > 1">
                        <button type="button" :disabled="page === 0" @click="page--">上一页</button>
                        <span>{{ page + 1 }} / {{ pages }}</span>
                        <button type="button" :disabled="page + 1 === pages" @click="page++">下一页</button>
                    </div>
                </section>
                <section class="bill-section">
                    <p>已勾选 {{ toImport.length }} / {{ rows.length }} 笔。未勾选记录不入账。</p>
                    <button type="button" :disabled="working || !toImport.length || mustPreview" @click="commit">{{ confirm ? '确认写入 ' + toImport.length + ' 笔' : '入账前确认' }}</button>
                    <button v-if="confirm" type="button" :disabled="working" @click="confirm = false">取消确认</button>
                    <p role="status" aria-live="polite">{{ message }}</p>
                </section>
            </template>
        </div>
    </f7-page>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { CategoryType } from '@/core/category.ts';
import { TransactionType } from '@/core/transaction.ts';
import { useI18n } from '@/locales/helpers.ts';
import services from '@/lib/services.ts';
import { generateRandomUUID } from '@/lib/misc.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';
import { useTransactionsStore } from '@/stores/transaction.ts';
import { useOverviewStore } from '@/stores/overview.ts';
import { useStatisticsStore } from '@/stores/statistics.ts';
import { useUserStore } from '@/stores/user.ts';
import { ImportTransaction } from '@/models/imported_transaction.ts';
import { BILL_MATCH_SECONDS, billFileType, findBillDuplicateCandidates, isMobileBillType, type BillMatchFields } from '@/lib/mobile_bill_import.ts';

const { tt } = useI18n();
const accounts = useAccountsStore();
const categories = useTransactionCategoriesStore();
const tx = useTransactionsStore();
const user = useUserStore();
const overview = useOverviewStore();
const statistics = useStatisticsStore();
const source = ref<'wechat' | 'bank'>('wechat');
const file = ref<File>();
const fileInputKey = ref(0);
const rows = ref<ImportTransaction[]>([]);
const existing = ref<BillMatchFields[]>([]);
const selected = ref(new Set<number>());
const message = ref('');
const working = ref(false);
const confirm = ref(false);
const mustPreview = ref(false);
const page = ref(0);
const pageSize = 30;
const pages = computed(() => Math.ceil(rows.value.length / pageSize));
const pageRows = computed(() => rows.value.slice(page.value * pageSize, (page.value + 1) * pageSize));
const defaultAccount = ref('');
const expenseCategory = ref('');
const incomeCategory = ref('');
const duplicates = computed(() => findBillDuplicateCandidates(rows.value, existing.value));
const toImport = computed(() => rows.value.filter(row => selected.value.has(row.index) && valid(row)));
const ruleKey = computed(() => 'zz.mobileBillDefaults.v1.' + (user.currentUserBasicInfo?.username || '') + '.' + source.value);

function categoryOptions(type: number) {
    const group = type === TransactionType.Expense ? CategoryType.Expense : CategoryType.Income;
    return (categories.allTransactionCategories[group] || []).flatMap(item => item.hidden ? [] : (item.subCategories || []).filter(child => !child.hidden));
}
function valid(row: ImportTransaction): boolean {
    return isMobileBillType(row.type) && accounts.allVisiblePlainAccounts.some(a => a.id === row.sourceAccountId && (!row.originalSourceAccountCurrency || a.currency === row.originalSourceAccountCurrency)) &&
        categoryOptions(row.type).some(c => c.id === row.categoryId) && row.isTransactionValid() && Number.isSafeInteger(row.sourceAmount);
}
function applyDefaults() {
    for (const row of rows.value) {
        const account = accounts.allVisiblePlainAccounts.find(a => a.id === defaultAccount.value);
        const compatible = !row.originalSourceAccountCurrency || (account?.currency === row.originalSourceAccountCurrency);
        if (account && compatible && (!row.sourceAccountId || row.sourceAccountId === '0')) row.sourceAccountId = account.id;
        const fallback = row.type === TransactionType.Expense ? expenseCategory.value : incomeCategory.value;
        if (fallback && (!row.categoryId || row.categoryId === '0')) row.categoryId = fallback;
    }
}
function loadRules() {
    try {
        const saved = JSON.parse(localStorage.getItem(ruleKey.value) || '{}');
        defaultAccount.value = accounts.allVisiblePlainAccounts.some(a => a.id === saved.account) ? saved.account : '';
        expenseCategory.value = categoryOptions(TransactionType.Expense).some(c => c.id === saved.expense) ? saved.expense : '';
        incomeCategory.value = categoryOptions(TransactionType.Income).some(c => c.id === saved.income) ? saved.income : '';
    } catch { /* Storage is optional. */ }
}
function saveRules() {
    try { localStorage.setItem(ruleKey.value, JSON.stringify({ account: defaultAccount.value, expense: expenseCategory.value, income: incomeCategory.value })); }
    catch { /* Import succeeds without browser storage. */ }
}
watch([defaultAccount, expenseCategory, incomeCategory], () => { confirm.value = false; });
function selectReady() {
    applyDefaults();
    selected.value = new Set(rows.value.filter((row, index) => valid(row) && !duplicates.value.has(index)).map(row => row.index));
    confirm.value = false;
}
function clearPreview() {
    rows.value = [];
    existing.value = [];
    selected.value.clear();
    page.value = 0;
    confirm.value = false;
    mustPreview.value = false;
    message.value = '';
}
function reset() {
    clearPreview();
    file.value = undefined;
    fileInputKey.value++;
    defaultAccount.value = expenseCategory.value = incomeCategory.value = '';
}
function pick(event: Event) {
    clearPreview();
    file.value = (event.target as HTMLInputElement).files?.[0];
}
function edit(row: ImportTransaction, field: 'sourceAccountId' | 'categoryId', event: Event) {
    row[field] = (event.target as HTMLSelectElement).value;
    selected.value.delete(row.index);
    confirm.value = false;
}
function toggle(index: number) {
    confirm.value = false;
    if (selected.value.has(index)) selected.value.delete(index);
    else selected.value.add(index);
}
function timing(row: ImportTransaction) {
    const local = new Date((row.time + row.utcOffset * 60) * 1000);
    return Number.isNaN(local.getTime()) ? '' : local.toISOString().slice(0, 16).replace('T', ' ');
}
function money(row: ImportTransaction) {
    const currency = accounts.allAccountsMap[row.sourceAccountId]?.currency || row.originalSourceAccountCurrency;
    const amount = row.sourceAmount / 100;
    try { return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount); }
    catch { return amount.toFixed(2); }
}

async function preview() {
    if (working.value || !file.value) return;
    clearPreview();
    const fileType = billFileType(source.value, file.value.name);
    if (!fileType) { message.value = '文件格式与账单来源不匹配。'; return; }
    working.value = true;
    try {
        const [parsed] = await Promise.all([
            tx.parseImportTransaction({ fileType, importFile: file.value, fileEncoding: fileType === 'wechat_pay_app_csv' ? 'utf-8' : undefined }),
            accounts.loadAllAccounts({ force: false }),
            categories.loadAllCategories({ force: false })
        ]);
        const next = (parsed.items || []).map((item, index) => ImportTransaction.of(item, index));
        if (!next.length) { message.value = '文件里没有可预览的记录。'; return; }
        if (parsed.totalCount > next.length) { message.value = '文件记录太多，请拆成较短时段再导入。'; return; }
        const span = next.reduce((range, row) => ({
            min: Math.min(range.min, row.time), max: Math.max(range.max, row.time)
        }), { min: Infinity, max: -Infinity });
        if (!Number.isFinite(span.min) || !Number.isFinite(span.max) || span.min <= 0 || span.max - span.min > 370 * 86400) {
            message.value = '请选择时间跨度不超过一年的账单。'; return;
        }
        const result = await services.getAllTransactions({
            startTime: Math.max(1, span.min - BILL_MATCH_SECONDS), endTime: span.max + BILL_MATCH_SECONDS, withPictures: false
        });
        if (!result.data?.success || !Array.isArray(result.data.result)) throw new Error('Cannot compare existing transactions');
        existing.value = result.data.result;
        rows.value = next;
        loadRules();
        selectReady();
        message.value = '预览完成，请核对账户、分类和疑似重复项。';
    } catch {
        message.value = '无法解析账单或比对已有流水，未写入任何记录。请核对文件格式和服务器连接。';
    } finally {
        working.value = false;
    }
}
function invalidateImportedData() {
    accounts.updateAccountListInvalidState(true);
    tx.updateTransactionListInvalidState(true);
    overview.updateTransactionOverviewInvalidState(true);
    statistics.updateTransactionStatisticsInvalidState(true);
}

async function commit() {
    if (working.value || mustPreview.value || !toImport.value.length) return;
    if (!confirm.value) { confirm.value = true; return; }
    const batch = toImport.value.slice();
    confirm.value = false;
    working.value = true;
    mustPreview.value = true;
    try {
        const result = await tx.importTransactions({ transactions: batch, clientSessionId: generateRandomUUID() });
        if (result.importedCount > 0) {
            invalidateImportedData();
            saveRules();
        }
        if (result.finished && result.importedCount === batch.length) {
            reset();
            message.value = '已成功入账 ' + result.importedCount + ' 笔。';
        } else {
            message.value = '已确认入账 ' + result.importedCount + ' 笔。请重新预览后再处理剩余记录，避免重复入账。';
        }
    } catch {
        message.value = '未能确认入账结果。请重新预览并核对已有流水，不要直接重试。';
        invalidateImportedData();
    } finally {
        working.value = false;
    }
}
</script>

<style scoped>
.bill-page { max-width: 40rem; margin: 0 auto; padding: 14px 14px 32px; }
.bill-section { padding: 16px; margin-bottom: 14px; border: 1px solid var(--f7-list-border-color); border-radius: 16px; background: var(--f7-list-bg-color); }
.bill-section h2 { margin: 0 0 .6rem; font-size: 1.15rem; }
.bill-section p { margin: .55rem 0; }
.bill-section label { display: grid; gap: 5px; margin: 9px 0; font-weight: 600; }
.bill-section select, .bill-section input[type="file"], .bill-section button { box-sizing: border-box; width: 100%; min-height: 42px; padding: 7px 10px; border: 1px solid var(--f7-list-border-color, #888); border-radius: 8px; font: inherit; color: inherit; background: var(--f7-page-bg-color); }
.bill-section button { margin-top: 7px; color: var(--f7-theme-color); font-weight: 600; }
.bill-section button:disabled { opacity: .45; }
.bill-section article { padding: 7px 0 12px; border-bottom: 1px solid var(--f7-list-border-color); }
.bill-section .bill-row { grid-template-columns: 24px minmax(0, 1fr); align-items: start; overflow-wrap: anywhere; }
.bill-row small { display: block; font-weight: 400; }
.bill-row small.bill-warning { font-weight: 700; }
.bill-fields, .bill-paging { display: flex; gap: 8px; align-items: center; }
.bill-fields select, .bill-paging button { flex: 1; width: 0; }
</style>