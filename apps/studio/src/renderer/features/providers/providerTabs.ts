import { PROVIDER_CAPABILITIES, type ProviderCapability } from "@zvs/shared";
import { CAPABILITY_LABELS } from "./providerPresentation";

export const ACCOUNTS_TAB = "accounts";

export type ProvidersTab = ProviderCapability | typeof ACCOUNTS_TAB;

export const PROVIDERS_TABS: readonly ProvidersTab[] = [...PROVIDER_CAPABILITIES, ACCOUNTS_TAB];

export const TAB_LABELS: Record<ProvidersTab, string> = {
  text: "Текст",
  embedding: CAPABILITY_LABELS.embedding,
  image: "Изображения",
  [ACCOUNTS_TAB]: "Аккаунты",
};
