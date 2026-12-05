<script setup lang="ts">
import { computed } from "vue";
import { X } from "lucide-vue-next";
import { useI18n } from "vue-i18n";
import Select from "./Select.vue";
import UserChip from "./UserChip.vue";
import type { UserSelectOption } from "./user-select";

defineOptions({
  name: "MwUserSelect",
});

const props = defineProps<{
  modelValue: string[];
  users: UserSelectOption[];
  placeholder?: string;
  disabled?: boolean;
  emptyMessage?: string;
}>();
const emit = defineEmits<{ (e: "update:modelValue", value: string[]): void }>();
const { t } = useI18n();

const placeholderText = computed(() => props.placeholder ?? t("common.userSelect.placeholder"));
const emptyMessageText = computed(() => props.emptyMessage ?? t("common.userSelect.empty"));

function isUserOption(option: unknown): option is UserSelectOption {
  return typeof option === "object" && option !== null && typeof (option as UserSelectOption).name === "string";
}

function asUser(option: unknown): UserSelectOption {
  return option as UserSelectOption;
}

function filterUser(option: unknown, query: string): boolean {
  if (!isUserOption(option)) return String(option ?? "").toLowerCase().includes(query);
  return option.name.toLowerCase().includes(query) || (option.email ?? "").toLowerCase().includes(query);
}

function onUpdate(value: unknown) {
  emit("update:modelValue", Array.isArray(value) ? (value as string[]) : []);
}
</script>

<template>
  <Select
    :model-value="modelValue"
    :options="users"
    option-label="name"
    option-value="id"
    multiple
    filter
    filter-mode="inline"
    display="chip"
    fluid
    :show-check="false"
    :option-filter="filterUser"
    :placeholder="placeholderText"
    :disabled="disabled"
    :empty-message="emptyMessageText"
    :empty-filter-message="emptyMessageText"
    @update:model-value="onUpdate"
  >
    <template #chip="{ option, label, remove }">
      <span class="mw-user-select__chip">
        <UserChip v-if="isUserOption(option)" :user="option" variant="tag" :show-card="false" />
        <span v-else class="mw-select__chip-label">{{ label || String(option ?? "") }}</span>
        <X class="mw-user-select__remove" aria-hidden="true" @mousedown.stop.prevent="remove()" />
      </span>
    </template>
    <template #option="{ option }">
      <span class="tw:flex tw:items-center tw:gap-2 tw:min-w-0">
        <UserChip :user="asUser(option)" variant="avatar" :show-card="false" class="tw:shrink-0" />
        <span class="tw:truncate">{{ asUser(option).name }}</span>
        <span v-if="asUser(option).email" class="tw:truncate tw:text-muted tw:text-xs">{{ asUser(option).email }}</span>
      </span>
    </template>
  </Select>
</template>
