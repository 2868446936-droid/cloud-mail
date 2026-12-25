<template>
  <section class="mailbox-domain" :aria-labelledby="id">
    <h2 class="domain-heading">
      <button type="button" class="domain-title" :aria-expanded="open"
              :aria-controls="id + '-groups'" @click="open = !open">
        <Icon icon="ion:chevron-down-outline" width="15" height="15" class="chevron" aria-hidden="true"/>
        <span v-if="bucket.domain" :id="id" class="label" :title="bucket.domain" translate="no">@{{ bucket.domain }}</span>
        <span v-else :id="id" class="label">{{ $t('otherMailboxDomain') }}</span>
        <span v-if="ready" class="count">{{ bucket.count }}</span>
      </button>
    </h2>
    <div :id="id + '-groups'" v-show="open">
      <section v-for="group in bucket.groups" :key="group.key" class="account-group"
               :aria-labelledby="id + ' ' + id + '-' + group.key + '-label'">
        <h3>
          <button type="button" class="group-title" :aria-expanded="expanded[group.key]"
                  :aria-controls="id + '-' + group.key" @click="expanded[group.key] = !expanded[group.key]">
            <Icon icon="ion:chevron-down-outline" width="13" height="13" class="chevron" aria-hidden="true"/>
            <span :id="id + '-' + group.key + '-label'" class="label">{{ $t(group.title) }}</span>
            <span v-if="ready" class="count">{{ group.items.length }}</span>
          </button>
        </h3>
        <div :id="id + '-' + group.key" v-show="expanded[group.key]">
          <template v-if="open && expanded[group.key]">
            <p v-if="ready && !group.items.length" class="group-empty">{{ $t('accountGroupEmpty') }}</p>
            <template v-for="item in group.items.slice(0, limits[group.key])" :key="item.accountId">
              <slot :item="item"/>
            </template>
            <button v-if="group.items.length > limits[group.key]" class="load-more" type="button"
                    @click="limits[group.key] += pageSize">{{ $t('loadMoreMailboxes') }}</button>
          </template>
        </div>
      </section>
    </div>
  </section>
</template>

<script setup>
import {Icon} from '@iconify/vue'
import {reactive, ref, useId} from 'vue'

defineProps({
  bucket: {type: Object, required: true},
  ready: Boolean,
})

// The parent keys this component by domain, so regrouping keeps each disclosure independent.
const id = useId()
const open = ref(true)
const expanded = reactive({received: false, neverReceived: true})
// Only mount menus for visible rows, even in accounts with thousands of aliases.
const pageSize = 100
const limits = reactive({received: pageSize, neverReceived: pageSize})
</script>

<style scoped lang="scss">
.mailbox-domain {
  padding-bottom: 4px;
}

.domain-heading {
  position: sticky;
  top: 0;
  z-index: 1;
  background: var(--el-bg-color);
}

.domain-title, .group-title, .load-more {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  text-align: left;
  cursor: pointer;
  font-size: 12px;
  color: var(--el-text-color-regular);

  &:focus-visible {
    outline: 2px solid var(--el-color-primary);
    outline-offset: -2px;
  }
}

.domain-title {
  padding: 7px 12px 7px 10px;
  min-height: 35px;
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
  background: var(--el-fill-color-light);

  &:hover {
    background: var(--el-fill-color);
  }

  .count {
    min-width: 22px;
    line-height: 19px;
    padding: 0 6px;
    border-radius: 10px;
    font-size: 11px;
    text-align: center;
    background: var(--el-bg-color);
    color: var(--el-text-color-regular);
  }
}

.group-title {
  min-height: 30px;
  padding: 4px 18px 4px 20px;
  scroll-margin-top: 36px;
  font-weight: 500;

  @media (pointer: coarse) {
    min-height: 36px;
  }

  &:hover {
    background: var(--el-fill-color-light);
  }
}

.label {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.count {
  flex-shrink: 0;
  font-weight: 400;
  font-variant-numeric: tabular-nums;
  color: var(--regular-text-color);
}

.chevron {
  flex-shrink: 0;
  transition: transform .15s;
}

[aria-expanded="false"] .chevron {
  transform: rotate(-90deg);
}

.group-empty {
  padding: 4px 12px 10px 39px;
  font-size: 12px;
  color: var(--regular-text-color);
}

.load-more {
  justify-content: center;
  padding: 8px 0;
  color: var(--el-color-primary);
}
</style>
