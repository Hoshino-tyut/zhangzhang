const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');

const source = readFileSync(join(__dirname, '../app/src/main/assets/ledger/ledger.js'), 'utf8');
const createLedger = vm.runInNewContext(source + ';createLedger', { crypto: webcrypto });
const config = {
    origin: 'https://example.invalid',
    username: 'tester',
    owner: 'example/tester',
    account: '1',
    expense: '3',
    income: '2',
};
const expense = {
    type: 3,
    time: 1700000000,
    utcOffset: 480,
    sourceAccountId: 'local',
    categoryId: '',
    sourceAmount: 250,
    comment: '早餐',
};

function device(api) {
    const disk = {};
    let token = '';
    const bridge = {
        snapshot: () => JSON.stringify(disk),
        commit(data) {
            for (const [key, value] of Object.entries(JSON.parse(data))) {
                if (value === null) delete disk[key];
                else disk[key] = value;
            }
            return true;
        },
        token: () => token,
        saveToken(_, value) {
            token = value;
            return true;
        },
    };
    return { bridge, open: () => createLedger(bridge, api, () => {}) };
}

function server() {
    const items = new Map();
    let next = 1;
    const accounts = [{ id: '1', currency: 'CNY', balance: '0', name: '现金' }];
    const categories = {
        1: [{ id: '2', type: 1, parentId: '10' }],
        2: [{ id: '3', type: 2, parentId: '11' }],
    };
    async function api(_, url, data) {
        const path = url.split('?')[0];
        if (path === 'v1/users/profile/get.json') return { username: 'tester' };
        if (path === 'v1/accounts/list.json') return accounts;
        if (path === 'v1/transaction/categories/list.json') return categories;
        if (path === 'v1/transactions/list.json')
            return { items: Array.from(items.values()), nextTimeSequenceId: null };
        if (path === 'v1/transactions/add.json' || path === 'v1/transactions/modify.json') {
            const id = data.id || String(next++);
            const saved = { ...data, id, editable: true };
            items.set(id, saved);
            return saved;
        }
        if (path === 'v1/transactions/get.json')
            return items.get(new URL('https://example.invalid/' + url).searchParams.get('id'));
        if (path === 'v1/transactions/delete.json') {
            items.delete(data.id);
            return true;
        }
        throw Error('Unexpected endpoint ' + path);
    }
    return { api, items };
}

test('a new or paused ledger stays local and survives process restart', async () => {
    const phone = device(() => {
        throw Error('unexpected network call');
    });
    let book = phone.open();
    book.save(expense);
    book = phone.open();
    assert.equal(book.meta().enabled, false);
    await book.sync();
    assert.equal(book.entries()[0].d.sourceAmount, 250);
    phone.bridge.commit = () => false;
    assert.throws(() => book.remove(book.entries()[0].key), /写入失败/);
    assert.equal(book.entries().length, 1);
});

test('recovery finds the exact remote create after a lost acknowledgement', async () => {
    const remote = server();
    let fail = true;
    const phone = device(async (...args) => {
        const result = await remote.api(...args);
        if (fail && args[1].endsWith('/add.json')) {
            fail = false;
            throw Error('reply lost');
        }
        return result;
    });
    let book = phone.open();
    book.save(expense);
    book.bind(config, { accounts: [], categories: [] }, 'token');
    await assert.rejects(book.sync(), /reply lost/);
    book = phone.open();
    await book.sync();
    assert.equal(remote.items.size, 1);
    assert.equal(book.entries().length, 1);
    assert.equal(book.entries()[0].dirty, false);
});

test('two devices exchange edits and deletes and retain conflicting versions', async () => {
    const remote = server(),
        a = device(remote.api).open(),
        b = device(remote.api).open();
    a.bind(config, { accounts: [], categories: [] }, 'token');
    b.bind(config, { accounts: [], categories: [] }, 'token');
    a.save(expense);
    await a.sync();
    await b.sync();
    const [left] = a.entries(),
        [right] = b.entries();
    a.save({ ...left.d, sourceAmount: 330 }, left.key);
    b.save({ ...right.d, sourceAmount: 440 }, right.key);
    await a.sync();
    await b.sync();
    assert.equal(b.entries()[0].conflict.remote.sourceAmount, 330);
    assert.equal(b.entries()[0].d.sourceAmount, 440);
    b.resolve(right.key, true);
    await b.sync();
    await a.sync();
    assert.equal(a.entries()[0].d.sourceAmount, 440);
    a.pause();
    a.remove(left.key);
    await a.sync();
    assert.equal(remote.items.size, 1);
    assert.throws(() => a.bind({ ...config, owner: 'other' }, {}, 'token'), /其他服务器或用户/);
    a.bind(config, a.catalog(), 'token');
    await a.sync();
    await b.sync();
    assert.equal(b.entries().length, 0);
});
