import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import vm from 'node:vm'
import {createPinia, setActivePinia} from 'pinia'
import {computed, effectScope, nextTick, reactive, ref, watch} from 'vue'
import {useAccountStore} from '../src/store/account.js'
import {groupAccountsByDomain} from '../src/utils/account-groups.js'

const domains = ['@example.com', '@example.net']
const row = (id, email, received = false, sort = 0) => ({
  accountId: id, email, sort, latestEmailTime: received ? '2026-12-01 00:00:00' : null,
})
const ids = buckets => buckets.map(d => d.groups.map(g => g.items.map(a => a.accountId)))

test('group by the full domain before receipt history, even for matching local parts', () => {
  const accounts = Object.freeze([
    row(5, 'same@EXAMPLE.NET', true, 99),
    row(8, 'test@example.com', true, 98),
    row(1, 'same@example.com'),
    row(2, 'alias+tag@example.net'),
    row(3, 'later@example.com', true),
  ].map(Object.freeze))
  const buckets = groupAccountsByDomain(accounts, domains)
  assert.deepEqual(buckets.map(d => [d.domain, d.count]), [['example.com', 3], ['example.net', 2]])
  assert.deepEqual(ids(buckets), [[[8, 3], [1]], [[5], [2]]])
  assert.strictEqual(buckets[1].groups[0].items[0], accounts[0])
  assert.equal(accounts.at(-1).accountId, 3)
})

test('configured empty domains, subdomains and legacy addresses are visible exactly once', () => {
  const buckets = groupAccountsByDomain([
    row(1, 'same@mail.example.com'), row(2, 'same@example.com'), row(3, 'other@old.example'),
  ], ['@EXAMPLE.com', 'example.net', '@example.COM'])
  assert.deepEqual(buckets.map(d => d.domain), ['example.com', 'example.net', 'mail.example.com', 'old.example'])
  assert.deepEqual(ids(buckets), [[[], [2]], [[], []], [[], [1]], [[], [3]]])
  assert.deepEqual(ids(groupAccountsByDomain([], domains)), [[[], []], [[], []]])
})

test('a first receipt only moves the intended domain and keeps the selected account', () => {
  setActivePinia(createPinia())
  const store = useAccountStore()
  const rows = [row(1, 'same@example.com'), row(2, 'same@example.net')]
  store.selectAccount(rows[1])
  const list = computed(() => groupAccountsByDomain(rows, domains, store.receivedAccountIds))
  assert.deepEqual(ids(list.value), [[[], [1]], [[], [2]]])
  store.markReceived('2')
  store.markReceived(2)
  assert.deepEqual(ids(list.value), [[[], [1]], [[2], []]])
  assert.equal(store.currentAccountId, 2)
  assert.equal(store.currentAllReceive, 0)
})

// Exercise the actual sidebar setup script with real Vue reactivity and a paged transport.
const sidebar = readFileSync(new URL('../src/layout/account/index.vue', import.meta.url), 'utf8')
  .match(/<script setup>([\s\S]*?)<\/script>/)[1]
  .replace(/^import [\s\S]*? from [^\n]+/gm, '')

function mount(t, accountList) {
  setActivePinia(createPinia())
  const store = useAccountStore()
  const scope = effectScope()
  let dispose
  const context = vm.createContext({
    window: {}, computed, reactive, ref, nextTick, watch, groupAccountsByDomain, accountList,
    onBeforeUnmount: callback => { dispose = callback },
    useAccountStore: () => store, useUserStore: () => ({user:{account:{accountId: 1}}}),
    useSettingStore: () => ({domainList: domains}), useI18n: () => ({t: k => k}),
    hasPerm: () => false, // Trigger the first load explicitly so the test can await it.
  })
  scope.run(() => vm.runInContext(sidebar +
    '\nglobalThis.view = {getAccountList, accountDomains, ready, loadFailed, changeAccount, setAllReceive}', context))
  t.after(() => { dispose(); scope.stop() })
  return {store, dispose, ...context.view}
}

function oldPage() {
  return Array.from({length: 30}, (_, i) => row(i + 1, 'mail' + i + '@example.com', true, 9))
}

test('follows the raw cursor through full pages to the last domain without changing selection', async t => {
  const calls = []
  const later = row(122, 'new@example.net')
  const pages = [oldPage(), oldPage().map((r, i) => row(i + 31, 'new' + i + '@example.com')), [later]]
  const view = mount(t, async (...args) => { calls.push(args); return pages.shift() })
  view.store.selectAccount(later, true)
  await view.getAccountList()
  assert.deepEqual(calls, [[0, 30, null], [30, 30, 9], [60, 30, 0]])
  assert.equal(view.ready.value, true)
  assert.deepEqual(view.accountDomains.value.map(d => d.count), [60, 1])
  assert.deepEqual(ids(view.accountDomains.value)[1], [[], [122]])
  assert.equal(view.store.currentAccountId, 122)
  assert.equal(view.store.currentAllReceive, 1)
  view.changeAccount(later)
  assert.equal(view.store.currentAllReceive, 0)
})

test('an exact full page ends on an empty page and retries cannot replace a complete list with partial data', async t => {
  const pages = [oldPage(), [], oldPage(), null, [row(55, 'added@example.net')]]
  const view = mount(t, async () => {
    const page = pages.shift()
    if (!page) throw Error('network error')
    return page
  })
  await view.getAccountList()
  const before = view.accountDomains.value
  assert.deepEqual(before.map(d => d.count), [30, 0])
  await view.getAccountList()
  assert.equal(view.loadFailed.value, true)
  assert.strictEqual(view.accountDomains.value, before)
  await view.getAccountList()
  assert.equal(view.loadFailed.value, false)
  assert.deepEqual(view.accountDomains.value.map(d => d.count), [0, 1])
})

test('a repeated cursor ends loading with a retry instead of looping or duplicating accounts', async t => {
  let calls = 0
  const view = mount(t, async () => { if (++calls > 2) throw Error('loop'); return oldPage() })
  await view.getAccountList()
  assert.equal(calls, 2)
  assert.equal(view.ready.value, false)
  assert.equal(view.loadFailed.value, true)
})

test('a pending refresh discards stale results and coalesces requests from bulk creation', async t => {
  let done, calls = 0
  const view = mount(t, async () => {
    calls++
    if (calls === 1) return new Promise(resolve => { done = resolve })
    return [row(2, 'new@example.net')]
  })
  const original = view.getAccountList()
  await view.getAccountList()
  await view.getAccountList()
  done(oldPage())
  await original
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(calls, 2)
  assert.deepEqual(ids(view.accountDomains.value), [[[], []], [[], [2]]])
})

test('leaving the view stops outstanding pages from changing the active account', async t => {
  const view = mount(t, async () => [row(8, 'other@example.net')])
  const request = view.getAccountList()
  view.dispose()
  await request
  assert.equal(view.ready.value, false)
  assert.equal(view.store.currentAccountId, 0)
})
