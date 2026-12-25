// Group only the rendered view: the original order is the API pagination cursor.
export function groupAccounts(accounts, receivedAccountIds = {}) {
  const received = {key: 'received', title: 'accountsReceived', items: []}
  const neverReceived = {key: 'neverReceived', title: 'accountsNeverReceived', items: []}
  for (const account of accounts) {
    const group = account.latestEmailTime || receivedAccountIds[account.accountId] ? received : neverReceived
    group.items.push(account)
  }
  return [received, neverReceived]
}

// Keep configured domains visible even when a domain has no mailboxes yet.
// Also keep existing addresses if their suffix is removed from the signup list.
export function groupAccountsByDomain(accounts, domainList, receivedAccountIds = {}) {
  const buckets = new Map()
  for (const suffix of domainList) {
    const domain = suffix.trim().replace(/^@/, '').toLowerCase()
    if (domain && !buckets.has(domain)) buckets.set(domain, [])
  }
  for (const account of accounts) {
    const address = account.email || ''
    const at = address.lastIndexOf('@')
    const domain = at < 0 ? '' : address.slice(at + 1).trim().toLowerCase()
    if (!buckets.has(domain)) buckets.set(domain, [])
    buckets.get(domain).push(account)
  }
  return Array.from(buckets, ([domain, items]) => ({
    domain,
    count: items.length,
    groups: groupAccounts(items, receivedAccountIds),
  }))
}
