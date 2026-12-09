'use strict';

const $ = (id) => document.getElementById(id);
const esc = (value) =>
    String(value == null ? '' : value).replace(
        /[&<>"']/g,
        (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
    );
const money = (n, currency) => (currency === 'CNY' ? '¥' : currency + ' ') + (n / 100).toFixed(2);
const day = (date) => [date.getFullYear(), pad(date.getMonth() + 1), pad(date.getDate())].join('-');
const pad = (n) => ('0' + n).slice(-2);
const toDay = (d) => new Date((d.time + d.utcOffset * 60) * 1000).toISOString().slice(0, 10);
const timeInput = (d) => new Date((d.time + d.utcOffset * 60) * 1000).toISOString().slice(0, 16);
const labels = { overview: '账账', calendar: '交易日历', stats: '统计', accounts: '账户' };
const types = { 1: '余额调整', 2: '收入', 3: '支出', 4: '转账' };
const reqs = new Map();
let counter = 0,
    tab = 'overview',
    chosen = day(new Date()),
    month = chosen.slice(0, 7);
let ticket = 0,
    noticeTimer,
    syncError = '',
    modal = '',
    ledger;
function call(origin, path, body, token) {
    return new Promise((resolve, reject) => {
        const id = ++counter;
        reqs.set(id, { resolve, reject });
        Phone.request(id, origin, path, body ? JSON.stringify(body) : '', token || '');
    });
}
window.receiveLedgerResponse = (id, text) => {
    const slot = reqs.get(id);
    if (!slot) return;
    reqs.delete(id);
    try {
        const v = JSON.parse(text);
        if (v.success) return slot.resolve(v.result);
        const msg =
            v.httpStatus === 401 ? '登录已失效，请在设置中重新登录' : v.errorMessage || '服务器未能完成请求';
        const error = Error(msg);
        error.definite = !v.transportError && v.httpStatus < 500 && v.httpStatus !== 408;
        slot.reject(error);
    } catch (e) {
        slot.reject(e);
    }
};
function notify(message) {
    $('notice').textContent = message;
    $('notice').hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(() => {
        $('notice').hidden = true;
    }, 3800);
}
function sheet(title, html, name) {
    $('form').onclick = null;
    modal = name;
    $('sheet-title').textContent = title;
    $('form').innerHTML = html + '<p class="error" role="alert" id="error"></p>';
    $('sheet').hidden = false;
    document.body.classList.add('open');
    $('form').parentNode.scrollTop = 0;
}
function close() {
    modal = '';
    $('sheet').hidden = true;
    $('form').textContent = '';
    document.body.classList.remove('open');
}
window.ledgerBack = () => {
    if (modal) {
        close();
        return true;
    }
    if (tab !== 'overview') {
        tab = 'overview';
        render();
        return true;
    }
    return false;
};
$('close').onclick = close;
$('sheet').onclick = (e) => {
    if (e.target === $('sheet')) close();
};
function problem(e) {
    if (modal && $('error')) $('error').textContent = e.message;
    else notify(e.message);
}
function button(label, action, className) {
    return (
        '<button type="button" class="' +
        (className || 'secondary') +
        '" data-do="' +
        esc(action) +
        '">' +
        esc(label) +
        '</button>'
    );
}
function pick(items, selected) {
    return items
        .map(
            (v) =>
                '<option value="' +
                esc(v.id) +
                '"' +
                (v.id === selected ? ' selected' : '') +
                '>' +
                esc(v.name) +
                '</option>',
        )
        .join('');
}
function account(d) {
    const id = d.sourceAccountId === 'local' ? ledger.meta().account : d.sourceAccountId;
    return (
        ledger.catalog().accounts.find((a) => a.id === id) || {
            id: 'local',
            name: '本机账户',
            currency: 'CNY',
            balance: 0,
        }
    );
}
function category(d) {
    const c = ledger.catalog().categories.find((a) => a.id === d.categoryId);
    return c ? c.name : types[d.type];
}
function all() {
    return ledger
        .entries()
        .filter((r) => !r.deleted)
        .sort((a, b) => b.d.time - a.d.time || a.key.localeCompare(b.key));
}
function total(rows, type) {
    const sums = new Map();
    for (const r of rows.filter((r) => r.d.type === type)) {
        const c = account(r.d).currency;
        sums.set(c, (sums.get(c) || 0) + r.d.sourceAmount);
    }
    return Array.from(sums, ([c, n]) => money(n, c)).join(' · ') || money(0, 'CNY');
}
function badge(r) {
    if (r.conflict || r.sent) return ' · 需核对';
    return r.dirty && ledger.meta().owner ? ' · 待同步' : '';
}
function displayAmount(d) {
    return d.hideAmount
        ? '••••'
        : (d.type === 3 ? '−' : d.type === 2 ? '+' : '') + money(d.sourceAmount, account(d).currency);
}
function rowsView(rows) {
    if (!rows.length) return '<p class="empty">还没有流水</p>';
    return (
        '<div class="card">' +
        rows
            .map(
                (r) =>
                    '<button class="row" data-key="' +
                    esc(r.key) +
                    '"><span><strong>' +
                    esc(r.d.comment || category(r.d)) +
                    '</strong><small>' +
                    esc(toDay(r.d) + ' · ' + account(r.d).name + badge(r)) +
                    '</small></span><b class="number ' +
                    (r.d.type === 2 ? 'in' : 'out') +
                    '">' +
                    esc(displayAmount(r.d)) +
                    '</b></button>',
            )
            .join('') +
        '</div>'
    );
}
function monthControls() {
    return (
        '<div class="month">' +
        button('‹', 'prev') +
        '<b>' +
        esc(month) +
        '</b>' +
        button('›', 'next') +
        '</div>'
    );
}
function render() {
    if (!ledger) return;
    const cfg = ledger.meta(),
        rows = all(),
        current = rows.filter((r) => toDay(r.d).startsWith(month));
    $('context').textContent = ledger.busy()
        ? '正在同步'
        : cfg.enabled
          ? syncError
              ? '同步需处理'
              : '本机账本 · 同步已开启'
          : '本机账本';
    $('heading').textContent = labels[tab];
    document
        .querySelectorAll('nav button')
        .forEach((b) => b.setAttribute('aria-current', b.dataset.tab === tab ? 'page' : 'false'));
    document.body.classList.toggle('cool', tab === 'calendar');
    let html = '';
    if (tab === 'overview') {
        const now = day(new Date()),
            recent = rows.filter((r) => toDay(r.d).startsWith(now.slice(0, 7)));
        const tickets = rows.filter((r) => toDay(r.d) === now);
        html =
            '<div class="receipt"><small>' +
            esc(now.slice(0, 7)) +
            ' · 本月支出</small><strong>' +
            esc(total(recent, 3)) +
            '</strong><div class="band"><div><small>本月收入</small><b>' +
            esc(total(recent, 2)) +
            '</b></div><div><small>本月流水</small><b>' +
            recent.length +
            ' 笔</b></div></div></div>';
        if (tickets.length) {
            ticket = Math.min(ticket, tickets.length - 1);
            const r = tickets[ticket];
            html +=
                '<div class="receipt ticket" role="button" tabindex="0" data-ticket="' +
                esc(r.key) +
                '"><small>今日小票　' +
                (ticket + 1) +
                ' / ' +
                tickets.length +
                '</small><strong>' +
                esc(displayAmount(r.d)) +
                '</strong><span>' +
                esc(r.d.comment || category(r.d)) +
                '</span></div>';
        }
        html += button('＋ 记一笔', 'add', 'action') + '<h3>最近流水</h3>' + rowsView(rows.slice(0, 30));
        if (rows.length > 30) html += button('全部流水', 'all');
    } else if (tab === 'calendar') {
        const start = new Date(month + '-01T12:00:00'),
            end = new Date(start.getFullYear(), start.getMonth() + 1, 0);
        html =
            monthControls() +
            '<div class="card"><div class="week">' +
            ['一', '二', '三', '四', '五', '六', '日'].map((v) => '<small>' + v + '</small>').join('');
        for (let i = 0; i < (start.getDay() + 6) % 7; i++) html += '<span></span>';
        const marked = new Set(current.map((r) => toDay(r.d)));
        for (let i = 1; i <= end.getDate(); i++) {
            const date = month + '-' + pad(i);
            html +=
                '<button data-day="' +
                date +
                '" class="' +
                (chosen === date ? 'selected ' : '') +
                (marked.has(date) ? 'has' : '') +
                '">' +
                i +
                '</button>';
        }
        html +=
            '</div></div><h3>' +
            chosen +
            '</h3>' +
            rowsView(current.filter((r) => toDay(r.d) === chosen)) +
            button('＋ 记一笔', 'add', 'action');
    } else if (tab === 'stats') {
        html =
            monthControls() +
            '<div class="receipt"><small>本月支出</small><strong>' +
            esc(total(current, 3)) +
            '</strong><div class="band"><div><small>本月收入</small><b>' +
            esc(total(current, 2)) +
            '</b></div><div><small>笔数</small><b>' +
            current.length +
            '</b></div></div></div><h3>按分类汇总</h3>';
        const groups = new Map();
        for (const r of current) {
            const k = category(r.d) + ' · ' + account(r.d).currency;
            groups.set(k, (groups.get(k) || []).concat(r));
        }
        html +=
            '<div class="card">' +
            (Array.from(
                groups,
                ([k, group]) =>
                    '<div class="stat line"><span>' +
                    esc(k) +
                    '</span><b>' +
                    esc(total(group, group[0].d.type)) +
                    '</b></div>',
            ).join('') || '<p class="empty">本月还没有流水</p>') +
            '</div>';
    } else {
        let accounts = ledger.catalog().accounts.slice();
        if (!cfg.owner) accounts = [{ id: 'local', name: '本机账户', currency: 'CNY', balance: 0 }];
        function effect(d, id) {
            if (!d) return 0;
            const src = account(d).id;
            return (
                (src === id ? (d.type === 3 || d.type === 4 ? -d.sourceAmount : d.sourceAmount) : 0) +
                (d.type === 4 && d.destinationAccountId === id ? d.destinationAmount : 0)
            );
        }
        html =
            '<div class="card">' +
            accounts
                .map((a) => {
                    let n = a.balance;
                    for (const r of ledger.entries().filter((r) => r.dirty)) {
                        if (!r.deleted) n += effect(r.d, a.id);
                        n -= effect(r.base, a.id);
                    }
                    return (
                        '<div class="stat line"><span>' +
                        esc(a.name) +
                        '<small>' +
                        esc(a.currency) +
                        '</small></span><b>' +
                        esc(money(n, a.currency)) +
                        '</b></div>'
                    );
                })
                .join('') +
            '</div>';
    }
    $('content').innerHTML = html;
    const t = document.querySelector('[data-ticket]');
    if (t) {
        let first = 0,
            moved = false;
        function drag(x) {
            if (Math.abs(x - first) < 28) return;
            const direction = x < first ? 1 : -1;
            const list = all().filter((r) => toDay(r.d) === day(new Date()));
            ticket = Math.max(0, Math.min(list.length - 1, ticket + direction));
            first = x;
            moved = true;
            const r = list[ticket];
            t.dataset.ticket = r.key;
            t.querySelector('small').textContent = '今日小票　' + (ticket + 1) + ' / ' + list.length;
            t.querySelector('strong').textContent = displayAmount(r.d);
            t.querySelector('span').textContent = r.d.comment || category(r.d);
        }
        t.ontouchstart = (e) => {
            first = e.touches[0].clientX;
            moved = false;
        };
        t.ontouchmove = (e) => drag(e.touches[0].clientX);
        t.onclick = () => {
            if (!moved) detail(t.dataset.ticket);
            moved = false;
        };
        t.onkeydown = (e) => {
            if (e.key === 'Enter') detail(t.dataset.ticket);
        };
    }
}
function entryForm(row) {
    const cfg = ledger.meta(),
        original = row && row.d,
        refs = ledger.catalog();
    const now = new Date(),
        offset = -now.getTimezoneOffset(),
        defaultTime =
            tab === 'calendar'
                ? chosen + 'T' + pad(now.getHours()) + ':' + pad(now.getMinutes())
                : timeInput({ time: Math.floor(now / 1000), utcOffset: offset });
    const acc = cfg.owner
        ? refs.accounts.filter((a) => !a.hidden)
        : [{ id: 'local', name: '本机账户 · CNY' }];
    const id =
        original && original.sourceAccountId !== 'local' ? original.sourceAccountId : cfg.account || 'local';
    sheet(
        row ? '编辑流水' : '记一笔',
        '<form id="entry" class="fields"><label>收支类型<select id="type">' +
            pick(
                [
                    { id: '3', name: '支出' },
                    { id: '2', name: '收入' },
                ],
                String(original ? original.type : 3),
            ) +
            '</select></label><label>金额<input id="amount" inputmode="decimal" placeholder="0.00" required value="' +
            (original ? (original.sourceAmount / 100).toFixed(2) : '') +
            '"></label><label>账户<select id="account">' +
            pick(acc, id) +
            '</select></label><label id="category-wrap">分类<select id="category"></select></label><label>日期和时间<input id="date" type="datetime-local" required value="' +
            esc(original ? timeInput(original) : defaultTime) +
            '"></label><label>备注<input id="memo" maxlength="210" value="' +
            esc(original ? original.comment : '') +
            '"></label><button type="submit" class="primary">保存到手机</button></form>',
        'entry',
    );
    function cats() {
        const type = Number($('type').value);
        const options = refs.categories.filter((c) => !c.hidden && c.type === type - 1);
        $('category-wrap').hidden = !options.length;
        $('category').innerHTML = pick(
            options,
            original && original.type === type ? original.categoryId : type === 2 ? cfg.income : cfg.expense,
        );
    }
    cats();
    $('type').onchange = cats;
    $('entry').onsubmit = (e) => {
        e.preventDefault();
        try {
            const amount = $('amount').value.trim();
            if (!/^\d{1,11}(\.\d{1,2})?$/.test(amount)) throw Error('请输入正数金额，最多两位小数');
            const parts = amount.split('.'),
                dt = $('date').value;
            const utcOffset =
                original && dt === timeInput(original)
                    ? original.utcOffset
                    : -new Date(dt).getTimezoneOffset();
            const time =
                original && dt === timeInput(original)
                    ? original.time
                    : Date.parse(dt + 'Z') / 1000 - utcOffset * 60;
            const d = Object.assign({}, original, {
                type: Number($('type').value),
                sourceAmount: Number(parts[0]) * 100 + Number(((parts[1] || '') + '00').slice(0, 2)),
                sourceAccountId: $('account').value,
                categoryId: $('category').value || '',
                comment: $('memo').value.trim(),
                time,
                utcOffset,
            });
            ledger.save(d, row && row.key);
            close();
            notify('已保存到手机');
            autoSync();
        } catch (error) {
            problem(error);
        }
    };
}
function detail(key) {
    const r = ledger.entries().find((row) => row.key === key);
    if (!r) return;
    const d = r.d;
    let html =
        '<div class="receipt"><small>' +
        esc(types[d.type]) +
        '</small><strong>' +
        esc(displayAmount(d)) +
        '</strong><p>' +
        esc(d.comment || category(d)) +
        '</p><small>' +
        esc(timeInput(d).replace('T', ' ') + ' · ' + account(d).name) +
        '</small></div>';
    if (r.conflict) {
        const remote = r.conflict.remote;
        html +=
            '<p>服务器上的这笔流水也有变化。你的本地版本已保留。</p><p>' +
            esc(
                remote
                    ? '服务器版本 ' +
                          timeInput(remote).replace('T', ' ') +
                          ' · ' +
                          displayAmount(remote) +
                          ' · ' +
                          (remote.comment || category(remote))
                    : '服务器已删除这笔流水',
            ) +
            '</p>' +
            button('采用服务器版本', 'remote');
        if (r.editable !== false) html += button('采用本地版本', 'local');
    } else if (r.sent) {
        html +=
            '<p>上次发送后未收到回执。请先立即同步核对服务器记录；确认服务器上没有这笔流水后，可手动重发。</p>' +
            button('我已核对，允许重发', 'retry');
    } else if ([2, 3].includes(d.type) && r.editable !== false && !r.deleted)
        html +=
            '<div class="actions">' + button('编辑', 'edit') + button('删除', 'delete', 'danger') + '</div>';
    sheet('流水详情', html, 'detail');
    $('form').onclick = (e) => {
        const b = e.target.closest('[data-do]');
        if (!b) return;
        try {
            const a = b.dataset.do;
            if (a === 'edit') {
                entryForm(r);
                return;
            }
            if (a === 'delete') {
                sheet(
                    '删除这笔流水？',
                    '<p>开启同步后，删除操作也会同步到同一账本。</p>' +
                        button('确认删除', 'confirm', 'danger'),
                    'confirm',
                );
                $('form').onclick = (ev) => {
                    if (ev.target.dataset.do === 'confirm')
                        try {
                            ledger.remove(key);
                            close();
                            autoSync();
                        } catch (err) {
                            problem(err);
                        }
                };
                return;
            }
            if (['remote', 'local', 'retry'].includes(a)) {
                ledger.resolve(key, a !== 'remote');
                close();
                autoSync();
            }
        } catch (err) {
            problem(err);
        }
    };
}
function syncSettings() {
    const cfg = ledger.meta(),
        pending = ledger.entries().filter((r) => r.dirty),
        issues = pending.filter((r) => r.conflict || r.sent);
    let html = '<p>账本保存在这台手机。' + (cfg.enabled ? '同步已开启。' : '同步已关闭。') + '</p>';
    if (cfg.owner)
        html +=
            '<p class="sub">' +
            esc(cfg.username + ' · ' + cfg.origin) +
            '<br>' +
            esc(cfg.lastSync ? '最近同步 ' + new Date(cfg.lastSync).toLocaleString() : '等待首次同步') +
            ' · 待同步 ' +
            pending.length +
            ' 笔</p>';
    if (syncError) html += '<p class="error">' + esc(syncError) + '</p>';
    html +=
        '<div class="btn-list">' +
        (cfg.enabled
            ? button('立即同步', 'sync', 'primary') +
              button('暂停同步', 'pause') +
              button('重新登录 / 调整映射', 'connect')
            : button('开启同步', 'connect', 'primary')) +
        button('打开服务器网页版', 'hosted') +
        '</div>';
    if (issues.length) html += '<h3>需要核对</h3>' + rowsView(issues);
    sheet('设置', html, 'settings');
    $('form').onclick = async (e) => {
        const b = e.target.closest('button');
        if (!b) return;
        try {
            if (b.dataset.key) {
                detail(b.dataset.key);
                return;
            }
            if (b.dataset.do === 'connect') connectionForm();
            if (b.dataset.do === 'pause') {
                ledger.pause();
                syncError = '';
                syncSettings();
            }
            if (b.dataset.do === 'sync') {
                await doSync();
                if (modal === 'settings') syncSettings();
            }
            if (b.dataset.do === 'hosted') Phone.hosted();
        } catch (err) {
            problem(err);
        }
    };
}
function connectionForm() {
    if (ledger.busy()) throw Error('请等待本次同步结束');
    const cfg = ledger.meta();
    sheet(
        '连接同步账户',
        '<form class="fields" id="login"><label>账账服务器地址<input id="url" required placeholder="https://…" value="' +
            esc(cfg.origin || Phone.legacyOrigin()) +
            '"></label><label>用户名或邮箱<input id="username" required value="' +
            esc(cfg.username || '') +
            '"></label><label>密码<input id="password" type="password" required></label><label>两步验证码（如已开启）<input id="code" inputmode="numeric"></label><label class="check"><input type="checkbox" id="lan">允许在受信任的局域网用 HTTP 测试（密码和账本将明文传输）</label><button class="primary" type="submit">登录并选择账户</button></form>',
        'login',
    );
    $('login').onsubmit = async (e) => {
        e.preventDefault();
        const form = e.currentTarget,
            submit = form.querySelector('button');
        submit.disabled = true;
        try {
            const origin = Phone.origin($('url').value, $('lan').checked);
            if (!origin) throw Error('请输入 HTTPS 服务器地址，或明确允许局域网 HTTP 测试');
            if (cfg.origin && cfg.origin !== origin) throw Error('请选择已绑定的服务器，以免混合不同账本');
            const otp = $('code').value.trim();
            let auth = await call(
                origin,
                'authorize.json',
                { loginName: $('username').value.trim(), password: $('password').value },
                '',
            );
            if (auth.need2FA) {
                if (!otp) throw Error('此账户需要两步验证码');
                auth = await call(origin, '2fa/authorize.json', { passcode: otp }, auth.token);
            }
            const token = auth.token;
            const api = (path, body) => call(origin, path, body, token);
            const profile = await api('v1/users/profile/get.json');
            const owner = origin + '|' + profile.username;
            if (cfg.owner && cfg.owner !== owner) throw Error('请选择已绑定的用户，以免混合不同账本');
            const refs = await ledger.referenceData(api);
            if (modal !== 'login' || !document.contains(form)) return;
            const initial = ledger
                .entries()
                .filter((r) => !r.deleted && !r.rid && r.d.sourceAccountId === 'local');
            const accounts = refs.accounts.filter(
                (a) => !a.hidden && (!initial.length || a.currency === 'CNY'),
            );
            if (!accounts.length)
                throw Error(
                    initial.length
                        ? '本机已有人民币流水，请先在服务器创建人民币账户，再选择对应关系'
                        : '请先在服务器建立账户',
                );
            function catOptions(type) {
                const items = refs.categories.filter((c) => !c.hidden && c.type === type);
                if (!items.length && initial.some((r) => r.d.type === type + 1))
                    throw Error(
                        '请先在服务器创建待上传流水对应的' + (type === 1 ? '收入' : '支出') + '子分类',
                    );
                return items.length ? items : [{ id: '', name: '尚未设置' }];
            }
            sheet(
                '选择同步映射',
                '<p>本机流水将写入所选账户和分类，服务器已有流水会下载到手机。</p><form id="mapping" class="fields"><label>本机账户对应<select id="map-a">' +
                    pick(accounts, cfg.account || profile.defaultAccountId) +
                    '</select></label><label>默认支出分类<select id="map-e">' +
                    pick(catOptions(2), cfg.expense) +
                    '</select></label><label>默认收入分类<select id="map-i">' +
                    pick(catOptions(1), cfg.income) +
                    '</select></label><button type="submit" class="primary">开启双向同步</button></form>',
                'mapping',
            );
            $('mapping').onsubmit = (ev) => {
                ev.preventDefault();
                try {
                    ledger.bind(
                        {
                            owner,
                            origin,
                            username: profile.username,
                            account: $('map-a').value,
                            expense: $('map-e').value,
                            income: $('map-i').value,
                        },
                        refs,
                        token,
                    );
                    syncError = '';
                    close();
                    doSync();
                } catch (err) {
                    problem(err);
                }
            };
        } catch (err) {
            problem(err);
        } finally {
            submit.disabled = false;
        }
    };
}
async function doSync() {
    if (!ledger.meta().enabled || ledger.busy()) return;
    try {
        await ledger.sync();
        syncError = '';
    } catch (e) {
        syncError = e.message;
    }
    render();
    if (modal === 'settings') syncSettings();
}
let timer;
function autoSync() {
    clearTimeout(timer);
    if (ledger && ledger.meta().enabled) timer = setTimeout(doSync, 350);
}
window.ledgerResume = autoSync;
window.addEventListener('online', autoSync);
setInterval(() => {
    if (document.visibilityState === 'visible') autoSync();
}, 60000);
$('settings').onclick = syncSettings;
document.querySelector('nav').onclick = (e) => {
    const b = e.target.closest('[data-tab]');
    if (b) {
        tab = b.dataset.tab;
        render();
        window.scrollTo(0, 0);
    }
};
$('content').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.key) {
        detail(b.dataset.key);
        return;
    }
    if (b.dataset.day) {
        chosen = b.dataset.day;
        render();
        return;
    }
    if (b.dataset.do === 'add') entryForm();
    else if (b.dataset.do === 'all') {
        sheet('全部流水', rowsView(all()), 'all');
        $('form').onclick = (ev) => {
            const r = ev.target.closest('[data-key]');
            if (r) detail(r.dataset.key);
        };
    } else if (['prev', 'next'].includes(b.dataset.do)) {
        const dt = new Date(month + '-01T12:00:00');
        dt.setMonth(dt.getMonth() + (b.dataset.do === 'next' ? 1 : -1));
        chosen = day(dt);
        month = chosen.slice(0, 7);
        render();
    }
};
try {
    ledger = createLedger(Phone, call, render);
    render();
    autoSync();
} catch (e) {
    $('content').textContent = '无法读取本机账本，请检查存储后重新打开。';
    $('settings').disabled = true;
}
