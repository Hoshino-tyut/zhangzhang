'use strict';

// Local writes commit to SQLite before any observer or network request can see them.
function createLedger(native, request, changed) {
    const state = JSON.parse(native.snapshot());
    const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    const meta = () => state.settings || { enabled: false };
    const catalog = () => state.catalog || { accounts: [], categories: [] };
    const entries = () =>
        Object.keys(state)
            .filter((k) => k.startsWith('tx:'))
            .map((k) => state[k]);
    let running = false;
    let generation = 0;

    function commit(changes) {
        if (!Object.keys(changes).length) return;
        if (!native.commit(JSON.stringify(changes))) throw Error('手机存储写入失败，请检查剩余空间');
        for (const key of Object.keys(changes)) {
            if (changes[key] === null) delete state[key];
            else state[key] = changes[key];
        }
        changed();
    }
    function uuid() {
        const bytes = new Uint8Array(16);
        crypto.getRandomValues(bytes);
        return Array.from(bytes, (n) => ('0' + n.toString(16)).slice(-2)).join('');
    }
    function save(d, key) {
        if (
            ![2, 3].includes(d.type) ||
            !Number.isSafeInteger(d.sourceAmount) ||
            d.sourceAmount < 1 ||
            !Number.isSafeInteger(d.time) ||
            d.time < 1 ||
            Array.from(d.comment).length > 210
        )
            throw Error('请检查金额、日期和备注');
        const old = key && state[key];
        if (key && (!old || running || old.conflict || old.sent || old.editable === false))
            throw Error('这笔流水暂时无法修改');
        key = key || 'tx:' + uuid();
        commit({ [key]: Object.assign({}, old, { key, d, dirty: true, deleted: false }) });
    }
    function remove(key) {
        const row = state[key];
        if (!row || running || row.sent || row.conflict || row.editable === false)
            throw Error('这笔流水暂时无法删除');
        commit({ [key]: row.rid ? Object.assign({}, row, { dirty: true, deleted: true }) : null });
    }
    const marker = /(?:^|\n)\[zz:([0-9a-f]{32})\]$/;
    function unpack(t) {
        const comment = t.comment || '';
        const found = comment.match(marker);
        return {
            type: t.type,
            time: t.time,
            utcOffset: t.utcOffset,
            sourceAccountId: t.sourceAccountId,
            sourceAmount: t.sourceAmount,
            categoryId: t.categoryId,
            comment: found ? comment.slice(0, found.index) : comment,
            mark: found ? found[1] : '',
            destinationAccountId: t.destinationAccountId || '0',
            destinationAmount: t.destinationAmount || 0,
            tagIds: (t.tagIds || []).slice().sort(),
            pictureIds: (t.pictures || []).map((p) => p.pictureId).sort(),
            hideAmount: !!t.hideAmount,
            geoLocation: t.geoLocation || null,
        };
    }
    function mapped(row) {
        const cfg = meta();
        return Object.assign({}, row.d, {
            sourceAccountId: row.d.sourceAccountId === 'local' ? cfg.account : row.d.sourceAccountId,
            categoryId: row.d.categoryId || (row.d.type === 2 ? cfg.income : cfg.expense),
            mark: row.d.mark || (!row.rid ? row.key.slice(3) : ''),
        });
    }
    function payload(d) {
        const body = Object.assign({}, d);
        if (d.mark) body.comment += '\n[zz:' + d.mark + ']';
        delete body.mark;
        return body;
    }
    function stableData(d) {
        // Build the same field order for a local form and an API response.
        return unpack(
            Object.assign(payload(d), { pictures: (d.pictureIds || []).map((pictureId) => ({ pictureId })) }),
        );
    }
    function flatten(items, children, parent) {
        const result = [];
        for (const item of items || []) {
            const nested = item[children] || [];
            if (nested.length) result.push(...flatten(nested, children, item));
            else
                result.push({
                    id: item.id,
                    name: parent ? parent.name + ' / ' + item.name : item.name,
                    currency: item.currency,
                    type: item.type,
                    balance: Number(item.balance || 0),
                    hidden: !!item.hidden || !!(parent && parent.hidden),
                    parentId: item.parentId,
                });
        }
        return result;
    }
    async function referenceData(api) {
        const accounts = flatten(await api('v1/accounts/list.json?visible_only=false'), 'subAccounts');
        const groups = await api('v1/transaction/categories/list.json');
        const categories = [];
        for (const key of Object.keys(groups))
            categories.push(...flatten(groups[key], 'subCategories').filter((c) => c.parentId !== '0'));
        return { accounts, categories };
    }
    function bind(config, refs, token) {
        if (running) throw Error('请等待本次同步结束');
        if (meta().owner && meta().owner !== config.owner) throw Error('本机账本已经绑定其他服务器或用户');
        if (!native.saveToken(config.owner, token)) throw Error('手机未能保存登录凭据');
        generation++;
        commit({ settings: Object.assign({}, config, { enabled: true }), catalog: refs });
    }
    function pause() {
        generation++;
        commit({ settings: Object.assign({}, meta(), { enabled: false }) });
        native.saveToken(meta().owner || '', '');
    }
    function merge(remote) {
        const changes = {};
        const byId = new Map(remote.map((t) => [t.id, t]));
        const byMark = new Map();
        for (const t of remote) {
            const match = (t.comment || '').match(marker);
            if (match) byMark.set(match[1], t);
        }
        for (const row of entries()) {
            const t = row.rid ? byId.get(row.rid) : row.sent && byMark.get(row.key.slice(3));
            if (!t) {
                if (row.rid && (!row.dirty || row.deleted)) changes[row.key] = null;
                else if (row.rid) changes[row.key] = Object.assign({}, row, { conflict: { remote: null } });
                continue;
            }
            byId.delete(t.id);
            const d = unpack(t);
            if (!row.dirty || (!row.deleted && same(stableData(mapped(row)), d))) {
                changes[row.key] = {
                    key: row.key,
                    rid: t.id,
                    d,
                    base: d,
                    editable: t.editable,
                    dirty: false,
                };
            } else if (!same(row.base, d)) {
                changes[row.key] = Object.assign({}, row, {
                    rid: t.id,
                    sent: false,
                    conflict: { remote: d },
                    editable: t.editable,
                });
            }
        }
        for (const [id, t] of byId) {
            const d = unpack(t),
                key = 'tx:r' + id;
            changes[key] = { key, rid: id, d, base: d, editable: t.editable, dirty: false };
        }
        for (const key of Object.keys(changes)) if (same(changes[key], state[key])) delete changes[key];
        commit(changes);
    }
    function resolve(key, useLocal) {
        if (running) throw Error('同步中，请稍后重试');
        const row = state[key];
        if (!row) return;
        if (row.conflict) {
            const d = row.conflict.remote;
            if (!useLocal)
                commit({
                    [key]: d ? { key, rid: row.rid, d, base: d, editable: row.editable, dirty: false } : null,
                });
            else if (d) commit({ [key]: Object.assign({}, row, { base: d, conflict: null, dirty: true }) });
            else {
                const newKey = 'tx:' + uuid();
                commit({
                    [key]: null,
                    [newKey]: { key: newKey, d: Object.assign({}, row.d, { mark: '' }), dirty: true },
                });
            }
        } else if (row.sent && !row.rid && useLocal)
            commit({ [key]: Object.assign({}, row, { sent: false }) });
    }
    async function sync() {
        if (running || !meta().enabled) return;
        const cfg = meta(),
            gen = generation;
        const check = () => {
            if (gen !== generation || !meta().enabled) throw Error('同步已暂停');
        };
        const token = native.token(cfg.owner);
        if (!token) throw Error('请在设置中重新登录同步账户');
        const api = async (path, body) => {
            check();
            const result = await request(cfg.origin, path, body, token);
            check();
            return result;
        };
        async function pull() {
            const all = [],
                seen = new Set();
            let cursor = '0';
            do {
                if (seen.has(cursor)) throw Error('服务器返回了重复的分页位置');
                seen.add(cursor);
                const page = await api(
                    'v1/transactions/list.json?count=50&page=1&with_pictures=true&trim_account=true&trim_category=true&trim_tag=true&max_time=' +
                        cursor,
                );
                if (!Array.isArray(page.items)) throw Error('服务器流水格式有误');
                for (const t of page.items) all.push(t);
                cursor = page.nextTimeSequenceId;
            } while (cursor && cursor !== '0');
            merge(all);
        }
        running = true;
        changed();
        try {
            const profile = await api('v1/users/profile/get.json');
            if (profile.username !== cfg.username) throw Error('当前登录账户与本机绑定不符');
            const refs = await referenceData(api);
            await pull();
            commit({ catalog: refs });
            let wrote = false;
            for (const item of entries()) {
                const row = state[item.key];
                if (!row || !row.dirty || row.conflict || row.sent) continue;
                check();
                const d = stableData(mapped(row));
                const body = payload(d);
                if (
                    !row.deleted &&
                    (!refs.accounts.some((a) => a.id === d.sourceAccountId && !a.hidden) ||
                        !refs.categories.some((c) => c.id === d.categoryId && !c.hidden))
                )
                    throw Error('同步账户或分类已停用，请在设置中重新选择');
                if (row.rid) {
                    // Re-read immediately before modifying. Preserve tags, attachments and other clients' changes.
                    const fresh = await api('v1/transactions/get.json?id=' + row.rid + '&with_pictures=true');
                    const current = unpack(fresh);
                    if (!same(current, row.base) || !fresh.editable) {
                        commit({
                            [row.key]: Object.assign({}, row, {
                                conflict: { remote: current },
                                editable: fresh.editable,
                            }),
                        });
                        continue;
                    }
                    if (row.deleted) {
                        await api('v1/transactions/delete.json', { id: row.rid });
                        commit({ [row.key]: null });
                    } else {
                        await api('v1/transactions/modify.json', Object.assign(body, { id: row.rid }));
                        commit({
                            [row.key]: {
                                key: row.key,
                                rid: row.rid,
                                d,
                                base: d,
                                dirty: false,
                                editable: true,
                            },
                        });
                    }
                } else {
                    commit({ [row.key]: Object.assign({}, row, { sent: true }) });
                    try {
                        const created = await api(
                            'v1/transactions/add.json',
                            Object.assign(body, { clientSessionId: row.key.slice(3) }),
                        );
                        if (!created || !created.id) throw Error('未收到服务器的流水编号');
                        commit({
                            [row.key]: {
                                key: row.key,
                                rid: created.id,
                                d,
                                base: d,
                                dirty: false,
                                editable: true,
                            },
                        });
                    } catch (e) {
                        if (e.definite) commit({ [row.key]: Object.assign({}, row, { sent: false }) });
                        throw e;
                    }
                }
                wrote = true;
            }
            if (wrote) {
                const updated = await referenceData(api);
                await pull();
                commit({ catalog: updated });
            }
            commit({ settings: Object.assign({}, meta(), { lastSync: Date.now() }) });
        } finally {
            running = false;
            changed();
        }
    }
    return {
        meta,
        catalog,
        entries,
        save,
        remove,
        bind,
        pause,
        resolve,
        sync,
        referenceData,
        busy: () => running,
    };
}
