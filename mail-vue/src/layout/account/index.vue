<template>
  <div class="account-box">
    <div class="head-opt">
      <Icon v-perm="'account:add'" class="icon add" icon="ion:add-outline" width="23" height="23" @click="add"/>
      <Icon class="icon refresh" icon="ion:reload" width="18" height="18" @click="refresh"/>
      <el-button v-perm="'account:add'" class="batch-create" size="small" type="primary" plain
                 @click="showBatchAdd = true">{{ $t('batchCreateAccounts') }}</el-button>
    </div>
    <el-scrollbar class="scrollbar" ref="scrollbarRef">
      <div :aria-busy="loading">
        <MailboxDomain v-for="bucket in accountDomains" :key="bucket.domain"
                       :bucket="bucket" :ready="ready" v-slot="{item}">
          <div class="item" :class="itemBg(item.accountId)">
            <button type="button" class="account-name" translate="no" :title="item.email" :aria-label="item.email"
                    :aria-pressed="accountStore.currentAccountId === item.accountId" @click="changeAccount(item)">
              {{ item.email.split('@')[0] }}
            </button>
            <button type="button" class="account-actions account-copy"
                    :title="`${$t('copyMailboxAddress')}: ${item.email}`"
                    :aria-label="`${$t('copyMailboxAddress')}: ${item.email}`"
                    @click.stop="copyAccount(item.email)">
              <Icon icon="ion:copy-outline" width="16" height="16" aria-hidden="true"/>
            </button>
            <el-dropdown trigger="click" placement="bottom-end" @click.stop>
              <button type="button" class="account-actions" :class="{'is-active': isAllMailView(item)}"
                      :title="$t('mailboxActions', {email: item.email})"
                      :aria-label="$t('mailboxActions', {email: item.email})" @click.stop>
                <Icon icon="ion:ellipsis-horizontal" width="18" height="18" aria-hidden="true"/>
              </button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item disabled>{{ item.email }}</el-dropdown-item>
                  <el-dropdown-item @click="setAllReceive(item)">
                    {{ isAllMailView(item) ? $t('showOnlyMailboxMail') : $t('showAllMailboxMail') }}
                  </el-dropdown-item>
                  <el-dropdown-item v-if="hasPerm('email:send')" @click="openSetName(item)">{{ $t('rename') }}</el-dropdown-item>
                  <el-dropdown-item v-if="item.accountId !== userStore.user.account.accountId" @click="setAsTop(item)">{{ $t('pin') }}</el-dropdown-item>
                  <el-dropdown-item v-if="item.accountId !== userStore.user.account.accountId && hasPerm('account:delete')"
                                    @click="remove(item)">{{ $t('delete') }}
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
          </div>
        </MailboxDomain>
        <el-skeleton v-if="loading && !ready" :rows="3" animated class="skeleton-rows"/>
        <div v-if="loadFailed" class="retry">
          <el-button text size="small" @click="refresh">{{ $t('retryMailboxList') }}</el-button>
        </div>
      </div>
    </el-scrollbar>
    <BatchAccountDialog v-model="showBatchAdd" @settled="refreshAfterBatch" />
    <el-dialog v-model="showAdd" :title="$t('addAccount')">
      <div class="container">
        <el-input v-model="addForm.email" ref="addRef" type="text" :placeholder="$t('emailAccount')" autocomplete="off" @keyup.enter="submit">
          <template #append>
            <div @click.stop="openSelect">
              <el-select
                  ref="mySelect"
                  v-model="addForm.suffix"
                  :placeholder="$t('select')"
                  class="select"
              >
                <el-option
                    v-for="item in domainList"
                    :key="item"
                    :label="item"
                    :value="item"
                />
              </el-select>
              <div>
                <span>{{ addForm.suffix }}</span>
                <Icon class="setting-icon" icon="mingcute:down-small-fill" width="20" height="20"/>
              </div>
            </div>
          </template>
        </el-input>
        <el-button class="btn" type="primary" @click="submit" :loading="addLoading"
        >{{ $t('add') }}
        </el-button>
      </div>
      <div
          ref="turnstileContainer"
          :key="turnstileContainerKey"
          class="add-email-turnstile"
          :class="verifyShow ? 'turnstile-show' : 'turnstile-hide'"
          :data-sitekey="settingStore.settings.siteKey"
          data-callback="onTurnstileSuccess"
          data-error-callback="onTurnstileError"
      >
        <span style="font-size: 12px;color: #F56C6C" v-if="botJsError">{{ $t('verifyModuleFailed', {action: $t('add')}) }}</span>
      </div>
    </el-dialog>
    <el-dialog v-model="setNameShow" :title="$t('changeUserName')">
      <div class="container">
        <el-input v-model="accountName" type="text" :placeholder="$t('username')" autocomplete="off" @keyup.enter="setName">
        </el-input>
        <el-button class="btn" type="primary" @click="setName" :loading="setNameLoading"
        >{{ $t('save') }}
        </el-button>
      </div>
    </el-dialog>
  </div>
</template>
<script setup>
import {Icon} from "@iconify/vue";
import {computed, nextTick, onBeforeUnmount, reactive, ref, watch} from "vue";
import {
  accountList,
  accountAdd,
  accountDelete,
  accountSetName,
  accountSetAsTop
} from "@/request/account.js";
import {isEmail} from "@/utils/verify-utils.js";
import {useSettingStore} from "@/store/setting.js";
import {useAccountStore} from "@/store/account.js";
import {useUserStore} from "@/store/user.js";
import {hasPerm} from "@/perm/perm.js"
import {useI18n} from "vue-i18n";
import {reloadTurnstileScript} from "@/utils/turnstile-script.js";
import BatchAccountDialog from "@/components/BatchAccountDialog.vue";
import MailboxDomain from "./MailboxDomain.vue";
import {groupAccountsByDomain} from "@/utils/account-groups.js";

const {t} = useI18n();
const userStore = useUserStore();
const accountStore = useAccountStore();
const settingStore = useSettingStore();
const showAdd = ref(false)
const showBatchAdd = ref(false)
const addLoading = ref(false);
const domainList = computed(() => settingStore.domainList)
const accounts = ref([])
const accountDomains = computed(() =>
  groupAccountsByDomain(accounts.value, domainList.value, accountStore.receivedAccountIds)
)
const ready = ref(false)
const loading = ref(false)
const loadFailed = ref(false)
let refreshPending = false
let disposed = false
const verifyShow = ref(false)
const setNameShow = ref(false)
const setNameLoading = ref(false)
const accountName = ref(null)
const addRef = ref({})
const scrollbarRef = ref({})
let account = null
let turnstileId = null
const botJsError = ref(false)
let verifyToken = ''
let verifyErrorCount = 0
let turnstileRecoveryAttempted = false
const turnstileContainer = ref(null)
const turnstileContainerKey = ref(0)
const addForm = reactive({
  email: '',
  suffix: settingStore.domainList[0]
})
const accountPageSize = 30

const mySelect = ref()

if (hasPerm('account:query')) {
  getAccountList()
}

onBeforeUnmount(() => { disposed = true })

watch(() => accountStore.changeUserAccountName, name => {
  const main = accounts.value.find(item => item.accountId === userStore.user.account.accountId)
  if (main) main.name = name
})

watch(() => settingStore.domainList, (list) => {
  if (!addForm.suffix && list.length > 0) {
    addForm.suffix = list[0]
  }
}, {immediate: true})


const openSelect = () => {
  mySelect.value.toggleMenu()
}

async function recoverTurnstile() {
  if (turnstileRecoveryAttempted) return
  turnstileRecoveryAttempted = true
  botJsError.value = false
  verifyToken = ''
  turnstileId = null
  turnstileContainerKey.value++
  try {
    const api = await reloadTurnstileScript()
    await nextTick()
    if (!showAdd.value || !turnstileContainer.value) return
    turnstileId = api.render(turnstileContainer.value)
  } catch (error) {
    botJsError.value = true
    console.warn('Turnstile recovery failed', error)
  } finally {
    turnstileRecoveryAttempted = false
  }
}

window.onTurnstileError = (e) => {
  if (verifyErrorCount >= 4) {
    return
  }
  verifyErrorCount++
  console.warn('人机验加载失败', e)
  setTimeout(() => {
    nextTick(() => {
      if (!turnstileId) {
        turnstileId = window.turnstile.render('.add-email-turnstile')
      } else {
        window.turnstile.reset(turnstileId);
      }
    })
  }, 1500)
};

window.onTurnstileSuccess = (token) => {
  verifyToken = token;
};

function setName() {

  if (setNameLoading.value) return

  let name = accountName.value

  if (name === account.name) {
    setNameShow.value = false
    return
  }

  if (!name) {
    ElMessage({
      message: t('emptyUserNameMsg'),
      type: 'error',
      plain: true,
    })
    return;
  }

  setNameLoading.value = true
  accountSetName(account.accountId, name).then(() => {
    account.name = name
    setNameShow.value = false

    if (account.accountId === userStore.user.account.accountId) {
      userStore.user.name = name
    }

    ElMessage({
      message: t('saveSuccessMsg'),
      type: "success",
      plain: true
    })
  }).finally(() => {
    setNameLoading.value = false
  })
}

function openSetName(accountItem) {
  accountName.value = accountItem.name
  account = accountItem
  setNameShow.value = true
}

function setAllReceive(account) {
  accountStore.selectAccount(account, !isAllMailView(account))
}

function isAllMailView(account) {
  return accountStore.currentAccountId === account.accountId && accountStore.showAllMail
}


function itemBg(accountId) {
  return accountStore.currentAccountId === accountId ? 'item-choose' : ''
}



function remove(account) {
  ElMessageBox.confirm(t('delConfirm', {msg: account.email}), {
    confirmButtonText: t('confirm'),
    cancelButtonText: t('cancel'),
    type: 'warning'
  }).then(() => {
    accountDelete(account.accountId).then(() => {
      accounts.value = accounts.value.filter(item => item.accountId !== account.accountId)
      if (accountStore.currentAccountId === account.accountId) {
        changeAccount(accounts.value[0] || null)
      }
      if (loading.value) refreshPending = true
      ElMessage({
        message: t('delSuccessMsg'),
        type: 'success',
        plain: true,
      })
    })
  });
}

function refresh() {
  scrollbarRef.value?.setScrollTop?.(0)
  getAccountList()
}

function refreshAfterBatch() {
  refresh()
  userStore.refreshUserInfo()
}

watch(() => accountStore.listRefreshVersion, () => {
  if (hasPerm('account:query')) getAccountList()
})

function changeAccount(account) {
  accountStore.selectAccount(account)
}

function add() {
  addForm.suffix = addForm.suffix || settingStore.domainList[0]
  showAdd.value = true
  setTimeout(() => {
    addRef.value.focus()
  }, 100)
}

function setAsTop(account) {
  accountSetAsTop(account.accountId).then(() => {
    ElMessage({
      message: t('setSuccess'),
      type: 'success',
      plain: true,
    })

    refresh()

  });
}

async function copyAccount(account) {
  try {
    await navigator.clipboard.writeText(account);
    ElMessage({
      message: t('copySuccessMsg'),
      type: 'success',
      plain: true,
    })
  } catch (err) {
    console.error(`${t('copyFailMsg')}:`, err);
    ElMessage({
      message: t('copyFailMsg'),
      type: 'error',
      plain: true,
    })
  }
}

async function getAccountList() {
  if (loading.value) {
    refreshPending = true
    return
  }
  loading.value = true
  loadFailed.value = false

  try {
    // A later domain may first appear several pages in. Use the API's raw
    // (sort, accountId) cursor and publish one complete snapshot for all counts.
    const snapshot = new Map()
    let cursor
    while (true) {
      const page = await accountList(cursor?.accountId ?? 0, accountPageSize, cursor?.sort ?? null)
      if (disposed || refreshPending) return
      const previousSize = snapshot.size
      for (const item of page) snapshot.set(item.accountId, item)
      if (page.length < accountPageSize) break
      if (snapshot.size === previousSize) throw new Error('Mailbox cursor did not advance')
      cursor = page.at(-1)
    }

    accounts.value = [...snapshot.values()]
    ready.value = true
    const selected = accounts.value.find(item => item.accountId === accountStore.currentAccountId)
    if (selected) accountStore.currentAccount = selected
    else changeAccount(accounts.value[0] || null)
  } catch {
    // Keep the previous complete listing usable if the next page failed.
    if (!disposed) loadFailed.value = true
  } finally {
    loading.value = false
    if (refreshPending && !disposed) {
      refreshPending = false
      getAccountList()
    }
  }
}

function submit() {

  if (addLoading.value) return

  if (!addForm.email) {
    ElMessage({
      message: t('emptyEmailMsg'),
      type: "error",
      plain: true
    })
    return
  }

  if (addForm.email.length < settingStore.settings.minEmailPrefix) {
    ElMessage({
      message: t('minEmailPrefix', {msg: settingStore.settings.minEmailPrefix}),
      type: 'error',
      plain: true,
    })
    return
  }

  if (!isEmail(addForm.email + addForm.suffix)) {
    ElMessage({
      message: t('notEmailMsg'),
      type: "error",
      plain: true
    })
    return
  }

  if (!verifyToken && (settingStore.settings.addEmailVerify === 0 || (settingStore.settings.addEmailVerify === 2 && settingStore.settings.addVerifyOpen))) {
    if (turnstileRecoveryAttempted) return
    if (!verifyShow.value) {
      verifyShow.value = true
      nextTick(() => {
        if (!turnstileId) {
          try {
            turnstileId = window.turnstile.render('.add-email-turnstile')
          } catch (e) {
            botJsError.value = true
            console.log('人机验证js加载失败')
            recoverTurnstile()
          }
        } else {
          window.turnstile.reset('.add-email-turnstile')
        }
      })
    } else if (botJsError.value) {
      recoverTurnstile()
    } else {
      ElMessage({
        message: t('botVerifyMsg'),
        type: "error",
        plain: true
      })
    }
    return;
  }

  addLoading.value = true
  accountAdd(addForm.email + addForm.suffix, verifyToken).then(account => {
    addLoading.value = false
    addForm.email = ''
    refresh()
    verifyToken = ''
    settingStore.settings.addVerifyOpen = account.addVerifyOpen
    ElMessage({
      message: t('addSuccessMsg'),
      type: "success",
      plain: true
    })
    verifyShow.value = false
    showAdd.value = false
    userStore.refreshUserInfo()
  }).catch(res => {
    if (res.code === 400) {
      verifyToken = ''
      if (turnstileId) {
        window.turnstile.reset(turnstileId)
      } else {
        nextTick(() => {
          turnstileId = window.turnstile.render('.add-email-turnstile')
        })
      }
      verifyShow.value = true
    }
    addLoading.value = false
  })
}
</script>
<style>
path[fill="#ffdda1"] {
  fill: #ffdd7d;
}
</style>
<style scoped lang="scss">
.account-box {

  border-right: 1px solid var(--el-border-color) !important;
  background-color: var(--el-bg-color);
  height: 100%;
  overflow: hidden;

  .head-opt {
    display: flex;
    align-items: center;
    height: 38px;
    box-shadow: var(--header-actions-border);
    padding-left: 10px;
    padding-right: 10px;

    .icon {
      cursor: pointer;
    }

    .refresh {
      margin-left: 10px;
    }

    .add {
      margin-left: 2px;
    }

    .batch-create {
      margin-left: auto;
      padding: 5px 8px;
    }

    .head-opt:not(.add) .refresh {
      margin-left: 5px;
    }
  }

  .scrollbar {
    width: 100%;
    height: calc(100% - 38px);
    overflow: auto;
    @media (max-width: 767px) {
      height: calc(100% - 98px);
    }
  }

  .btn {
    width: 100%;
    margin-top: 15px;
  }

  .item {
    display: flex;
    align-items: center;
    margin: 0 6px 0 20px;
    scroll-margin-top: 36px;
    border-radius: 5px;
    color: var(--el-text-color-primary);
  }

  .item:hover {
    background-color: var(--el-fill-color-light);
  }

  .account-name {
    flex: 1;
    min-width: 0;
    height: 28px;
    padding: 3px 8px 3px 12px;
    border: 0;
    background: transparent;
    color: inherit;
    font-size: 13px;
    text-align: left;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    cursor: pointer;
  }

  .account-actions {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: center;
    width: 28px;
    height: 28px;
    padding: 0;
    margin-right: 2px;
    border: 0;
    border-radius: 4px;
    background: transparent;
    color: var(--el-text-color-secondary);
    cursor: pointer;
  }

  @media (pointer: coarse) {
    .account-name, .account-actions {
      height: 36px;
    }
    .account-actions {
      width: 34px;
    }
  }

  .account-actions:hover, .account-actions.is-active {
    color: var(--el-color-primary);
    background-color: var(--el-color-primary-light-9);
  }

  .account-name:focus-visible, .account-actions:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: -2px;
  }

  .skeleton-rows {
    padding: 12px 16px;
  }

  .retry {
    display: flex;
    justify-content: center;
    padding: 5px;
  }

  .item-choose {
    background: var(--choose-account-background);
  }
}


.setting-icon {
  position: relative;
  top: 6px;
}

:deep(.el-input-group__append) {
  padding: 0 !important;
  padding-left: 8px !important;
  background: var(--el-bg-color);
}

:deep(.el-dialog) {
  width: 400px !important;
  @media (max-width: 440px) {
    width: calc(100% - 40px) !important;
    margin-right: 20px !important;
    margin-left: 20px !important;
  }
}

.select {
  position: absolute;
  right: 30px;
  width: 100px;
  opacity: 0;
  pointer-events: none;
}

:deep(.el-pagination .el-select) {
  width: 100px;
  background: var(--el-bg-color);
}

.add-email-turnstile {
  margin-top: 15px;
}

.turnstile-show {
  opacity: 1;
}

.turnstile-hide {
  opacity: 0;
  pointer-events: none;
  position: fixed;
}

</style>
