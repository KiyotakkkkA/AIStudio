use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;
use serde::de::DeserializeOwned;
use serde_json::Value;
use zvs_contract::{
    AccountDto, AccountLinkInput, AccountLinkResult, AccountRef, AccountsCancelLinkOutput,
    AccountsUnlinkOutput, AdapterCapabilitiesDto, AdapterDescriptorDto, AddGraphEdgeInput,
    AddVectorEvalCaseInput, AddVectorSourceInput, AppErrorCode, BrowserBounds, BrowserCommand,
    CreateProviderInput, CreateSecretInput, CreateVectorStoreInput, DeviceGpuDto, DeviceProfileDto,
    DeviceTier, DiscoveredModelDto, GraphEdgeDto, GraphNeighborDto, GraphNeighborsInput,
    GraphPathDto, GraphReconcileDto, GraphRelationTypeDto, GraphRemoveEdgeOutput,
    GraphShortestPathInput, GraphSubgraphDto, GraphSubgraphInput, HostEvent, Json, ModelDto, Page,
    PageRequest, PickVectorSourceInput, PickVectorSourceResult, ProbeOutcomeDto, ProbeRequest,
    ProbeResultDto, ProviderConnectionInput, ProviderDto, ProviderId, ProviderListFilter,
    ProviderRef, ProviderSettingsDto, ProviderSummaryDto, ProvidersGetInput, ProvidersRemoveOutput,
    RemoveGraphEdgeInput, ResourceSampleDto, ResultEnvelope, RunOutcomeDto, SecretDto,
    SecretFilter, SecretRef, SecretSummaryDto, SecretsRemoveOutput, SetDefaultModelInput,
    SettingsGetInput, SettingsGetOutput, SettingsSetInput, SettingsSetOutput, Sort, SortDirection,
    StreamId, SystemDemoJobInput, SystemDemoStreamInput, SystemDemoStreamOutput, SystemDeviceInput,
    SystemNativePingInput, SystemNativePingOutput, SystemPingInput, SystemPingOutput,
    UpdateProviderInput, UpdateSecretInput, UpdateVectorStoreInput, Validate, VectorChunkDto,
    VectorChunksInput, VectorDocumentDto, VectorDocumentsRemoveInput, VectorDocumentsRemoveOutput,
    VectorEvalCaseDto, VectorEvalCaseRef, VectorEvalRemoveOutput, VectorEvalRunDto,
    VectorEvalRunInput, VectorEvalSetDto, VectorOcrConfig, VectorRerankConfig, VectorSearchHitDto,
    VectorSearchInput, VectorSearchResultDto, VectorSourceDto, VectorSourceRef,
    VectorSourcesRemoveOutput, VectorStoreDto, VectorStoreRef, VectorStoresRemoveOutput,
};

type Check = fn(Value) -> Result<Value, String>;

const TABLE: &[(&str, Check)] = &[
    (
        "dataTransfer/TransferCategory",
        round_trip::<zvs_contract::TransferCategory>,
    ),
    (
        "dataTransfer/TransferSelection",
        round_trip::<zvs_contract::TransferSelection>,
    ),
    (
        "dataTransfer/TransferCategoryDto",
        round_trip::<zvs_contract::TransferCategoryDto>,
    ),
    (
        "dataTransfer/TransferPreviewDto",
        round_trip::<zvs_contract::TransferPreviewDto>,
    ),
    (
        "dataTransfer/TransferUploadInput",
        round_trip::<zvs_contract::TransferUploadInput>,
    ),
    (
        "dataTransfer/TransferRef",
        round_trip::<zvs_contract::TransferRef>,
    ),
    (
        "dataTransfer/TransferChunkInput",
        round_trip::<zvs_contract::TransferChunkInput>,
    ),
    (
        "dataTransfer/TransferImportInput",
        round_trip::<zvs_contract::TransferImportInput>,
    ),
    (
        "dataTransfer/TransferExportDto",
        round_trip::<zvs_contract::TransferExportDto>,
    ),
    (
        "dataTransfer/TransferImportDto",
        round_trip::<zvs_contract::TransferImportDto>,
    ),
    ("primitives/ProviderId", round_trip::<ProviderId>),
    (
        "providers/ProviderUsageDto",
        round_trip::<zvs_contract::ProviderUsageDto>,
    ),
    (
        "providers/ProviderUsageWindowDto",
        round_trip::<zvs_contract::ProviderUsageWindowDto>,
    ),
    ("primitives/StreamId", round_trip::<StreamId>),
    ("primitives/PageRequest", round_trip::<PageRequest>),
    ("primitives/Page", round_trip::<Page<Json>>),
    ("primitives/Sort", round_trip::<Sort<String>>),
    ("primitives/SortDirection", round_trip::<SortDirection>),
    ("errors/AppErrorCode", round_trip::<AppErrorCode>),
    ("errors/ResultEnvelope", round_trip::<ResultEnvelope<Json>>),
    ("events/RunOutcomeDto", round_trip::<RunOutcomeDto>),
    ("events/HostEvent", round_trip::<HostEvent>),
    ("runs/RunStatus", round_trip::<zvs_contract::RunStatus>),
    ("runs/RunKind", round_trip::<zvs_contract::RunKind>),
    ("runs/StepStatus", round_trip::<zvs_contract::StepStatus>),
    ("runs/GraphNode", round_trip::<zvs_contract::GraphNode>),
    ("runs/RunGraph", round_trip::<zvs_contract::RunGraph>),
    (
        "runs/StartRunInput",
        round_trip::<zvs_contract::StartRunInput>,
    ),
    ("runs/RunIdInput", round_trip::<zvs_contract::RunIdInput>),
    (
        "runs/RunHandleDto",
        round_trip::<zvs_contract::RunHandleDto>,
    ),
    (
        "runs/RunsApproveInput",
        round_trip::<zvs_contract::RunsApproveInput>,
    ),
    (
        "runs/RunsDenyInput",
        round_trip::<zvs_contract::RunsDenyInput>,
    ),
    ("runs/RunDto", round_trip::<zvs_contract::RunDto>),
    ("runs/StepDto", round_trip::<zvs_contract::StepDto>),
    (
        "runs/RunListFilter",
        round_trip::<zvs_contract::RunListFilter>,
    ),
    (
        "runs/RunCountsDto",
        round_trip::<zvs_contract::RunCountsDto>,
    ),
    (
        "runs/RunSummaryDto",
        round_trip::<zvs_contract::RunSummaryDto>,
    ),
    ("runs/RunPageDto", round_trip::<zvs_contract::RunPageDto>),
    (
        "runs/RunDetailDto",
        round_trip::<zvs_contract::RunDetailDto>,
    ),
    (
        "runs/RunsClearFinishedOutput",
        round_trip::<zvs_contract::RunsClearFinishedOutput>,
    ),
    ("tools/ToolTier", round_trip::<zvs_contract::ToolTier>),
    ("tools/ToolSource", round_trip::<zvs_contract::ToolSource>),
    (
        "tools/ToolReferenceKind",
        round_trip::<zvs_contract::ToolReferenceKind>,
    ),
    (
        "tools/ToolReferenceDto",
        round_trip::<zvs_contract::ToolReferenceDto>,
    ),
    ("tools/ToolDto", round_trip::<zvs_contract::ToolDto>),
    (
        "tools/ToolDetailDto",
        round_trip::<zvs_contract::ToolDetailDto>,
    ),
    (
        "tools/ToolUsageDto",
        round_trip::<zvs_contract::ToolUsageDto>,
    ),
    ("tools/ToolRef", round_trip::<zvs_contract::ToolRef>),
    (
        "tools/ToolListFilter",
        round_trip::<zvs_contract::ToolListFilter>,
    ),
    (
        "tools/SetToolTierInput",
        round_trip::<zvs_contract::SetToolTierInput>,
    ),
    (
        "tools/SetToolEnabledInput",
        round_trip::<zvs_contract::SetToolEnabledInput>,
    ),
    ("mcp/McpTransport", round_trip::<zvs_contract::McpTransport>),
    ("mcp/McpStartup", round_trip::<zvs_contract::McpStartup>),
    (
        "mcp/McpServerStatus",
        round_trip::<zvs_contract::McpServerStatus>,
    ),
    (
        "mcp/McpOAuthState",
        round_trip::<zvs_contract::McpOAuthState>,
    ),
    (
        "mcp/McpCapabilityKind",
        round_trip::<zvs_contract::McpCapabilityKind>,
    ),
    ("mcp/McpValue", round_trip::<zvs_contract::McpValue>),
    ("mcp/McpServerDto", round_trip::<zvs_contract::McpServerDto>),
    (
        "mcp/McpCapabilityDto",
        round_trip::<zvs_contract::McpCapabilityDto>,
    ),
    (
        "mcp/McpServerDetailDto",
        round_trip::<zvs_contract::McpServerDetailDto>,
    ),
    (
        "mcp/McpTestResultDto",
        round_trip::<zvs_contract::McpTestResultDto>,
    ),
    (
        "mcp/McpLogLineDto",
        round_trip::<zvs_contract::McpLogLineDto>,
    ),
    ("mcp/McpHealthDto", round_trip::<zvs_contract::McpHealthDto>),
    ("mcp/McpServerRef", round_trip::<zvs_contract::McpServerRef>),
    (
        "integrations/CreateIntegrationInput",
        round_trip::<zvs_contract::CreateIntegrationInput>,
    ),
    (
        "integrations/IntegrationAccountDetailDto",
        round_trip::<zvs_contract::IntegrationAccountDetailDto>,
    ),
    (
        "integrations/IntegrationAccountDto",
        round_trip::<zvs_contract::IntegrationAccountDto>,
    ),
    (
        "integrations/IntegrationActivityDto",
        round_trip::<zvs_contract::IntegrationActivityDto>,
    ),
    (
        "integrations/IntegrationActivityInput",
        round_trip::<zvs_contract::IntegrationActivityInput>,
    ),
    (
        "integrations/IntegrationActivityLevel",
        round_trip::<zvs_contract::IntegrationActivityLevel>,
    ),
    (
        "integrations/IntegrationCheckDto",
        round_trip::<zvs_contract::IntegrationCheckDto>,
    ),
    (
        "integrations/IntegrationKind",
        round_trip::<zvs_contract::IntegrationKind>,
    ),
    (
        "integrations/IntegrationKindDto",
        round_trip::<zvs_contract::IntegrationKindDto>,
    ),
    (
        "integrations/IntegrationRef",
        round_trip::<zvs_contract::IntegrationRef>,
    ),
    (
        "integrations/IntegrationRemoveOutput",
        round_trip::<zvs_contract::IntegrationRemoveOutput>,
    ),
    (
        "integrations/IntegrationStatus",
        round_trip::<zvs_contract::IntegrationStatus>,
    ),
    (
        "integrations/GitRepositoryDto",
        round_trip::<zvs_contract::integrations::GitRepositoryDto>,
    ),
    (
        "integrations/IntegrationTestResultDto",
        round_trip::<zvs_contract::IntegrationTestResultDto>,
    ),
    (
        "integrations/IntegrationToolDto",
        round_trip::<zvs_contract::IntegrationToolDto>,
    ),
    (
        "integrations/IntegrationTriggerDto",
        round_trip::<zvs_contract::IntegrationTriggerDto>,
    ),
    (
        "integrations/IntegrationValue",
        round_trip::<zvs_contract::IntegrationValue>,
    ),
    (
        "integrations/UpdateIntegrationInput",
        round_trip::<zvs_contract::UpdateIntegrationInput>,
    ),
    (
        "mail/UntrustedTextDto",
        round_trip::<zvs_contract::UntrustedTextDto>,
    ),
    ("mail/MailRefDto", round_trip::<zvs_contract::MailRefDto>),
    (
        "mail/MailMessageDto",
        round_trip::<zvs_contract::MailMessageDto>,
    ),
    ("mail/MailBodyDto", round_trip::<zvs_contract::MailBodyDto>),
    (
        "mail/MailDraftDto",
        round_trip::<zvs_contract::MailDraftDto>,
    ),
    (
        "mail/MailApprovalDto",
        round_trip::<zvs_contract::MailApprovalDto>,
    ),
    (
        "integrations/WorkerDto",
        round_trip::<zvs_contract::WorkerDto>,
    ),
    (
        "integrations/WorkerRef",
        round_trip::<zvs_contract::WorkerRef>,
    ),
    (
        "integrations/WorkerStatus",
        round_trip::<zvs_contract::WorkerStatus>,
    ),
    (
        "mcp/CreateMcpServerInput",
        round_trip::<zvs_contract::CreateMcpServerInput>,
    ),
    (
        "mcp/UpdateMcpServerInput",
        round_trip::<zvs_contract::UpdateMcpServerInput>,
    ),
    (
        "mcp/McpContentDto",
        round_trip::<zvs_contract::McpContentDto>,
    ),
    (
        "mcp/McpCallResultDto",
        round_trip::<zvs_contract::McpCallResultDto>,
    ),
    (
        "mcp/McpRemoveOutput",
        round_trip::<zvs_contract::McpRemoveOutput>,
    ),
    ("system/DeviceTier", round_trip::<DeviceTier>),
    ("system/DeviceGpuDto", round_trip::<DeviceGpuDto>),
    ("system/DeviceProfileDto", round_trip::<DeviceProfileDto>),
    ("system/ResourceSampleDto", round_trip::<ResourceSampleDto>),
    ("system/SystemPingInput", round_trip::<SystemPingInput>),
    ("system/SystemPingOutput", round_trip::<SystemPingOutput>),
    (
        "system/SystemDemoStreamInput",
        round_trip::<SystemDemoStreamInput>,
    ),
    (
        "system/SystemDemoStreamOutput",
        round_trip::<SystemDemoStreamOutput>,
    ),
    (
        "system/SystemDemoJobInput",
        round_trip::<SystemDemoJobInput>,
    ),
    ("system/SystemDeviceInput", round_trip::<SystemDeviceInput>),
    (
        "system/SystemNativePingInput",
        round_trip::<SystemNativePingInput>,
    ),
    (
        "system/SystemNativePingOutput",
        round_trip::<SystemNativePingOutput>,
    ),
    ("settings/SettingsGetInput", round_trip::<SettingsGetInput>),
    (
        "settings/SettingsGetOutput",
        round_trip::<SettingsGetOutput>,
    ),
    ("settings/SettingsSetInput", round_trip::<SettingsSetInput>),
    (
        "settings/SettingsSetOutput",
        round_trip::<SettingsSetOutput>,
    ),
    ("secrets/SecretFilter", round_trip::<SecretFilter>),
    ("secrets/SecretRef", round_trip::<SecretRef>),
    ("secrets/CreateSecretInput", round_trip::<CreateSecretInput>),
    ("secrets/UpdateSecretInput", round_trip::<UpdateSecretInput>),
    ("secrets/SecretSummaryDto", round_trip::<SecretSummaryDto>),
    ("secrets/SecretDto", round_trip::<SecretDto>),
    (
        "secrets/SecretsRemoveOutput",
        round_trip::<SecretsRemoveOutput>,
    ),
    (
        "ai/AdapterCapabilitiesDto",
        round_trip::<AdapterCapabilitiesDto>,
    ),
    (
        "ai/AdapterDescriptorDto",
        round_trip::<AdapterDescriptorDto>,
    ),
    (
        "providers/ProviderSettingsDto",
        round_trip::<ProviderSettingsDto>,
    ),
    (
        "providers/DiscoveredModelDto",
        round_trip::<DiscoveredModelDto>,
    ),
    ("providers/ModelDto", round_trip::<ModelDto>),
    (
        "providers/ProviderSummaryDto",
        round_trip::<ProviderSummaryDto>,
    ),
    ("providers/ProviderDto", round_trip::<ProviderDto>),
    (
        "providers/ProviderConnectionInput",
        round_trip::<ProviderConnectionInput>,
    ),
    (
        "providers/CreateProviderInput",
        round_trip::<CreateProviderInput>,
    ),
    (
        "providers/UpdateProviderInput",
        round_trip::<UpdateProviderInput>,
    ),
    (
        "providers/ProviderListFilter",
        round_trip::<ProviderListFilter>,
    ),
    ("providers/ProviderRef", round_trip::<ProviderRef>),
    (
        "providers/ProvidersGetInput",
        round_trip::<ProvidersGetInput>,
    ),
    (
        "providers/SetDefaultModelInput",
        round_trip::<SetDefaultModelInput>,
    ),
    (
        "providers/ProvidersRemoveOutput",
        round_trip::<ProvidersRemoveOutput>,
    ),
    ("providers/ProbeOutcomeDto", round_trip::<ProbeOutcomeDto>),
    ("providers/ProbeRequest", round_trip::<ProbeRequest>),
    ("providers/ProbeResultDto", round_trip::<ProbeResultDto>),
    ("browser/BrowserBounds", round_trip::<BrowserBounds>),
    ("browser/BrowserCommand", round_trip::<BrowserCommand>),
    (
        "computer/ComputerCommand",
        round_trip::<zvs_contract::ComputerCommand>,
    ),
    (
        "computer/AddAppGrantInput",
        round_trip::<zvs_contract::AddAppGrantInput>,
    ),
    (
        "computer/AppGrantDto",
        round_trip::<zvs_contract::AppGrantDto>,
    ),
    (
        "computer/AppGrantRef",
        round_trip::<zvs_contract::AppGrantRef>,
    ),
    (
        "computer/AnswerAppRequestInput",
        round_trip::<zvs_contract::AnswerAppRequestInput>,
    ),
    (
        "access/ToolGrantDto",
        round_trip::<zvs_contract::ToolGrantDto>,
    ),
    (
        "access/AccessListDto",
        round_trip::<zvs_contract::AccessListDto>,
    ),
    ("accounts/AccountDto", round_trip::<AccountDto>),
    ("accounts/AccountLinkInput", round_trip::<AccountLinkInput>),
    ("accounts/AccountRef", round_trip::<AccountRef>),
    (
        "accounts/AccountLinkResult",
        round_trip::<AccountLinkResult>,
    ),
    (
        "accounts/AccountsCancelLinkOutput",
        round_trip::<AccountsCancelLinkOutput>,
    ),
    (
        "accounts/AccountsUnlinkOutput",
        round_trip::<AccountsUnlinkOutput>,
    ),
    (
        "vectorStores/VectorRerankConfig",
        round_trip::<VectorRerankConfig>,
    ),
    (
        "vectorStores/VectorOcrConfig",
        round_trip::<VectorOcrConfig>,
    ),
    ("vectorStores/VectorStoreDto", round_trip::<VectorStoreDto>),
    ("vectorStores/VectorStoreRef", round_trip::<VectorStoreRef>),
    (
        "vectorStores/CreateVectorStoreInput",
        round_trip::<CreateVectorStoreInput>,
    ),
    (
        "vectorStores/UpdateVectorStoreInput",
        round_trip::<UpdateVectorStoreInput>,
    ),
    (
        "vectorStores/VectorStoresRemoveOutput",
        round_trip::<VectorStoresRemoveOutput>,
    ),
    (
        "vectorStores/VectorSearchInput",
        round_trip::<VectorSearchInput>,
    ),
    (
        "vectorStores/VectorSearchHitDto",
        round_trip::<VectorSearchHitDto>,
    ),
    (
        "vectorStores/VectorSearchResultDto",
        round_trip::<VectorSearchResultDto>,
    ),
    (
        "vectorStores/VectorChunksInput",
        round_trip::<VectorChunksInput>,
    ),
    ("vectorStores/VectorChunkDto", round_trip::<VectorChunkDto>),
    (
        "vectorStores/VectorSourceDto",
        round_trip::<VectorSourceDto>,
    ),
    (
        "vectorStores/AddVectorSourceInput",
        round_trip::<AddVectorSourceInput>,
    ),
    (
        "vectorStores/VectorSourceRef",
        round_trip::<VectorSourceRef>,
    ),
    (
        "vectorStores/VectorSourcesRemoveOutput",
        round_trip::<VectorSourcesRemoveOutput>,
    ),
    (
        "vectorStores/PickVectorSourceInput",
        round_trip::<PickVectorSourceInput>,
    ),
    (
        "vectorStores/PickVectorSourceResult",
        round_trip::<PickVectorSourceResult>,
    ),
    (
        "vectorStores/VectorIndexInput",
        round_trip::<zvs_contract::VectorIndexInput>,
    ),
    (
        "vectorStores/VectorIndexReportDto",
        round_trip::<zvs_contract::VectorIndexReportDto>,
    ),
    (
        "vectorStores/VectorDocumentDto",
        round_trip::<VectorDocumentDto>,
    ),
    (
        "vectorStores/VectorDocumentsRemoveInput",
        round_trip::<VectorDocumentsRemoveInput>,
    ),
    (
        "vectorStores/VectorDocumentsRemoveOutput",
        round_trip::<VectorDocumentsRemoveOutput>,
    ),
    (
        "vectorStores/VectorEvalCaseDto",
        round_trip::<VectorEvalCaseDto>,
    ),
    (
        "vectorStores/AddVectorEvalCaseInput",
        round_trip::<AddVectorEvalCaseInput>,
    ),
    (
        "vectorStores/VectorEvalCaseRef",
        round_trip::<VectorEvalCaseRef>,
    ),
    (
        "vectorStores/VectorEvalRemoveOutput",
        round_trip::<VectorEvalRemoveOutput>,
    ),
    (
        "vectorStores/VectorEvalRunInput",
        round_trip::<VectorEvalRunInput>,
    ),
    (
        "vectorStores/VectorEvalRunDto",
        round_trip::<VectorEvalRunDto>,
    ),
    (
        "vectorStores/VectorEvalSetDto",
        round_trip::<VectorEvalSetDto>,
    ),
    (
        "graph/GraphRelationTypeDto",
        round_trip::<GraphRelationTypeDto>,
    ),
    ("graph/GraphEdgeDto", round_trip::<GraphEdgeDto>),
    ("graph/AddGraphEdgeInput", round_trip::<AddGraphEdgeInput>),
    (
        "graph/RemoveGraphEdgeInput",
        round_trip::<RemoveGraphEdgeInput>,
    ),
    (
        "graph/GraphRemoveEdgeOutput",
        round_trip::<GraphRemoveEdgeOutput>,
    ),
    ("graph/GraphNeighborDto", round_trip::<GraphNeighborDto>),
    ("graph/GraphPathDto", round_trip::<GraphPathDto>),
    (
        "graph/GraphShortestPathOutput",
        round_trip::<Option<GraphPathDto>>,
    ),
    ("graph/GraphSubgraphDto", round_trip::<GraphSubgraphDto>),
    (
        "graph/GraphNeighborsInput",
        round_trip::<GraphNeighborsInput>,
    ),
    (
        "graph/GraphShortestPathInput",
        round_trip::<GraphShortestPathInput>,
    ),
    ("graph/GraphSubgraphInput", round_trip::<GraphSubgraphInput>),
    ("graph/GraphReconcileDto", round_trip::<GraphReconcileDto>),
    (
        "downloads/DownloadItemKind",
        round_trip::<zvs_contract::DownloadItemKind>,
    ),
    (
        "downloads/DownloadStatus",
        round_trip::<zvs_contract::DownloadStatus>,
    ),
    (
        "downloads/CatalogueItemState",
        round_trip::<zvs_contract::CatalogueItemState>,
    ),
    (
        "downloads/DiskCategory",
        round_trip::<zvs_contract::DiskCategory>,
    ),
    (
        "downloads/ChecksumDto",
        round_trip::<zvs_contract::ChecksumDto>,
    ),
    (
        "downloads/CatalogueItemDto",
        round_trip::<zvs_contract::CatalogueItemDto>,
    ),
    (
        "downloads/DownloadDto",
        round_trip::<zvs_contract::DownloadDto>,
    ),
    (
        "downloads/DiskUsageDto",
        round_trip::<zvs_contract::DiskUsageDto>,
    ),
    (
        "downloads/DownloadRef",
        round_trip::<zvs_contract::DownloadRef>,
    ),
    (
        "downloads/PrioritiseDownloadInput",
        round_trip::<zvs_contract::PrioritiseDownloadInput>,
    ),
    (
        "downloads/StartDownloadInput",
        round_trip::<zvs_contract::StartDownloadInput>,
    ),
    (
        "downloads/DownloadListFilter",
        round_trip::<zvs_contract::DownloadListFilter>,
    ),
    (
        "downloads/CatalogueFilter",
        round_trip::<zvs_contract::CatalogueFilter>,
    ),
    (
        "downloads/DownloadsDiskInput",
        round_trip::<zvs_contract::DownloadsDiskInput>,
    ),
    (
        "downloads/DownloadsRemoveOutput",
        round_trip::<zvs_contract::DownloadsRemoveOutput>,
    ),
    (
        "downloads/DownloadFetchInput",
        round_trip::<zvs_contract::DownloadFetchInput>,
    ),
    (
        "downloads/DownloadReportDto",
        round_trip::<zvs_contract::DownloadReportDto>,
    ),
    (
        "storage/StorageCategory",
        round_trip::<zvs_contract::StorageCategory>,
    ),
    (
        "storage/StoragePart",
        round_trip::<zvs_contract::StoragePart>,
    ),
    (
        "storage/StorageUsageDto",
        round_trip::<zvs_contract::StorageUsageDto>,
    ),
    (
        "storage/StorageUsageInput",
        round_trip::<zvs_contract::StorageUsageInput>,
    ),
    (
        "storage/StorageClearCacheOutput",
        round_trip::<zvs_contract::StorageClearCacheOutput>,
    ),
    (
        "storage/StorageResetConfirmation",
        round_trip::<zvs_contract::StorageResetConfirmation>,
    ),
    (
        "runtimes/ModelFormat",
        round_trip::<zvs_contract::ModelFormat>,
    ),
    (
        "runtimes/Accelerator",
        round_trip::<zvs_contract::Accelerator>,
    ),
    (
        "runtimes/RuntimeEngine",
        round_trip::<zvs_contract::RuntimeEngine>,
    ),
    (
        "runtimes/RuntimeState",
        round_trip::<zvs_contract::RuntimeState>,
    ),
    (
        "runtimes/RuntimeDto",
        round_trip::<zvs_contract::RuntimeDto>,
    ),
    (
        "runtimes/RuntimePlanDto",
        round_trip::<zvs_contract::RuntimePlanDto>,
    ),
    (
        "runtimes/RuntimeOverviewDto",
        round_trip::<zvs_contract::RuntimeOverviewDto>,
    ),
    (
        "runtimes/RuntimeRef",
        round_trip::<zvs_contract::RuntimeRef>,
    ),
    (
        "runtimes/InstallRuntimeInput",
        round_trip::<zvs_contract::InstallRuntimeInput>,
    ),
    (
        "runtimes/RuntimesStopOutput",
        round_trip::<zvs_contract::RuntimesStopOutput>,
    ),
    (
        "runtimes/RuntimesRemoveOutput",
        round_trip::<zvs_contract::RuntimesRemoveOutput>,
    ),
    (
        "chat/ChatSettings",
        round_trip::<zvs_contract::ChatSettings>,
    ),
    (
        "chat/ChatCitationDto",
        round_trip::<zvs_contract::ChatCitationDto>,
    ),
    (
        "chat/ChatToolCallStatus",
        round_trip::<zvs_contract::ChatToolCallStatus>,
    ),
    (
        "chat/ChatRoundDto",
        round_trip::<zvs_contract::ChatRoundDto>,
    ),
    (
        "chat/ChatToolCallDto",
        round_trip::<zvs_contract::ChatToolCallDto>,
    ),
    (
        "chat/OfferedToolSource",
        round_trip::<zvs_contract::OfferedToolSource>,
    ),
    (
        "chat/OfferedToolDto",
        round_trip::<zvs_contract::OfferedToolDto>,
    ),
    (
        "chat/ThinkingEffort",
        round_trip::<zvs_contract::ThinkingEffort>,
    ),
    (
        "chat/VendorTurnOptions",
        round_trip::<zvs_contract::VendorTurnOptions>,
    ),
    (
        "chat/WebSourceDto",
        round_trip::<zvs_contract::WebSourceDto>,
    ),
    (
        "chat/ChatSourceDto",
        round_trip::<zvs_contract::ChatSourceDto>,
    ),
    (
        "chat/CreateConversationInput",
        round_trip::<zvs_contract::CreateConversationInput>,
    ),
    (
        "chat/ConversationRef",
        round_trip::<zvs_contract::ConversationRef>,
    ),
    (
        "chat/GetConversationInput",
        round_trip::<zvs_contract::GetConversationInput>,
    ),
    (
        "chat/SearchConversationsInput",
        round_trip::<zvs_contract::SearchConversationsInput>,
    ),
    (
        "chat/ConversationExportFormat",
        round_trip::<zvs_contract::ConversationExportFormat>,
    ),
    (
        "chat/ExportConversationInput",
        round_trip::<zvs_contract::ExportConversationInput>,
    ),
    (
        "chat/ConversationExportDto",
        round_trip::<zvs_contract::ConversationExportDto>,
    ),
    (
        "chat/ConversationDto",
        round_trip::<zvs_contract::ConversationDto>,
    ),
    (
        "images/ImageAttachmentDto",
        round_trip::<zvs_contract::ImageAttachmentDto>,
    ),
    (
        "images/CliImageImportInput",
        round_trip::<zvs_contract::CliImageImportInput>,
    ),
    (
        "images/ImageReadInput",
        round_trip::<zvs_contract::ImageReadInput>,
    ),
    (
        "images/ImageDataDto",
        round_trip::<zvs_contract::ImageDataDto>,
    ),
    ("chat/MessageDto", round_trip::<zvs_contract::MessageDto>),
    (
        "chat/ConversationDetailDto",
        round_trip::<zvs_contract::ConversationDetailDto>,
    ),
    (
        "chat/ChatAttachInput",
        round_trip::<zvs_contract::ChatAttachInput>,
    ),
    (
        "chat/ChatAttachDto",
        round_trip::<zvs_contract::ChatAttachDto>,
    ),
    (
        "chat/ChatSendInput",
        round_trip::<zvs_contract::ChatSendInput>,
    ),
    (
        "chat/ChatContextInput",
        round_trip::<zvs_contract::ChatContextInput>,
    ),
    (
        "chat/ChatContextDto",
        round_trip::<zvs_contract::ChatContextDto>,
    ),
    (
        "profile/ProfileAvatarDto",
        round_trip::<zvs_contract::ProfileAvatarDto>,
    ),
    (
        "chat/ChatActivityDto",
        round_trip::<zvs_contract::ChatActivityDto>,
    ),
    (
        "chat/ChatStatsDto",
        round_trip::<zvs_contract::ChatStatsDto>,
    ),
    (
        "chat/TruncateConversationInput",
        round_trip::<zvs_contract::TruncateConversationInput>,
    ),
    (
        "chat/BranchConversationInput",
        round_trip::<zvs_contract::BranchConversationInput>,
    ),
    (
        "chat/RenameConversationInput",
        round_trip::<zvs_contract::RenameConversationInput>,
    ),
    (
        "chat/UpdateConversationStoresInput",
        round_trip::<zvs_contract::UpdateConversationStoresInput>,
    ),
    (
        "chat/UpdateConversationRelationsInput",
        round_trip::<zvs_contract::UpdateConversationRelationsInput>,
    ),
    (
        "chat/PinConversationInput",
        round_trip::<zvs_contract::PinConversationInput>,
    ),
    (
        "chat/PinMessageInput",
        round_trip::<zvs_contract::PinMessageInput>,
    ),
    ("chat/ChatCommand", round_trip::<zvs_contract::ChatCommand>),
    ("chat/GoalStatus", round_trip::<zvs_contract::GoalStatus>),
    ("chat/GoalReason", round_trip::<zvs_contract::GoalReason>),
    (
        "chat/GoalBudgetDto",
        round_trip::<zvs_contract::GoalBudgetDto>,
    ),
    (
        "chat/GoalUsageDto",
        round_trip::<zvs_contract::GoalUsageDto>,
    ),
    ("chat/ChatGoalDto", round_trip::<zvs_contract::ChatGoalDto>),
    (
        "chat/ChatEventDto",
        round_trip::<zvs_contract::ChatEventDto>,
    ),
    (
        "chat/ChatWakeStepDto",
        round_trip::<zvs_contract::ChatWakeStepDto>,
    ),
    (
        "chat/ChatGoalStepDto",
        round_trip::<zvs_contract::ChatGoalStepDto>,
    ),
    (
        "chat/ChatGoalInput",
        round_trip::<zvs_contract::ChatGoalInput>,
    ),
    (
        "chat/ChatQueueDto",
        round_trip::<zvs_contract::ChatQueueDto>,
    ),
    (
        "chat/ChatQueueStepDto",
        round_trip::<zvs_contract::ChatQueueStepDto>,
    ),
    (
        "chat/ChatQueueInput",
        round_trip::<zvs_contract::ChatQueueInput>,
    ),
    (
        "chat/ChatQueueAddInput",
        round_trip::<zvs_contract::ChatQueueAddInput>,
    ),
    (
        "chat/ChatQueueEditInput",
        round_trip::<zvs_contract::ChatQueueEditInput>,
    ),
    (
        "chat/ChatQueueRemoveInput",
        round_trip::<zvs_contract::ChatQueueRemoveInput>,
    ),
    (
        "chat/ChatCommandDto",
        round_trip::<zvs_contract::ChatCommandDto>,
    ),
    (
        "files/FileChangeKind",
        round_trip::<zvs_contract::files::FileChangeKind>,
    ),
    (
        "files/FileDiffDto",
        round_trip::<zvs_contract::files::FileDiffDto>,
    ),
    (
        "files/FileChangesDto",
        round_trip::<zvs_contract::files::FileChangesDto>,
    ),
    (
        "files/FilesApprovalDto",
        round_trip::<zvs_contract::files::FilesApprovalDto>,
    ),
    (
        "process/CodeLanguage",
        round_trip::<zvs_contract::process::CodeLanguage>,
    ),
    (
        "process/ProcessPlanDto",
        round_trip::<zvs_contract::process::ProcessPlanDto>,
    ),
    (
        "process/ProcessResultDto",
        round_trip::<zvs_contract::process::ProcessResultDto>,
    ),
    (
        "process/ProcessApprovalDto",
        round_trip::<zvs_contract::process::ProcessApprovalDto>,
    ),
    (
        "questions/QuestionKind",
        round_trip::<zvs_contract::questions::QuestionKind>,
    ),
    (
        "questions/QuestionOptionDto",
        round_trip::<zvs_contract::questions::QuestionOptionDto>,
    ),
    (
        "questions/QuestionDto",
        round_trip::<zvs_contract::questions::QuestionDto>,
    ),
    (
        "questions/QuestionRequestDto",
        round_trip::<zvs_contract::questions::QuestionRequestDto>,
    ),
    (
        "questions/QuestionAnswerDto",
        round_trip::<zvs_contract::questions::QuestionAnswerDto>,
    ),
    (
        "questions/QuestionRecordDto",
        round_trip::<zvs_contract::questions::QuestionRecordDto>,
    ),
    (
        "questions/ChatAnswerInput",
        round_trip::<zvs_contract::questions::ChatAnswerInput>,
    ),
    (
        "questions/ChatSkipInput",
        round_trip::<zvs_contract::questions::ChatSkipInput>,
    ),
    (
        "memory/MemoryScope",
        round_trip::<zvs_contract::memory::MemoryScope>,
    ),
    (
        "memory/MemorySource",
        round_trip::<zvs_contract::memory::MemorySource>,
    ),
    (
        "memory/MemoryChatDto",
        round_trip::<zvs_contract::memory::MemoryChatDto>,
    ),
    (
        "memory/MemoryDto",
        round_trip::<zvs_contract::memory::MemoryDto>,
    ),
    (
        "memory/CreateMemoryInput",
        round_trip::<zvs_contract::memory::CreateMemoryInput>,
    ),
    (
        "memory/UpdateMemoryInput",
        round_trip::<zvs_contract::memory::UpdateMemoryInput>,
    ),
    (
        "memory/MemoryRef",
        round_trip::<zvs_contract::memory::MemoryRef>,
    ),
    (
        "memory/ClearMemoryInput",
        round_trip::<zvs_contract::memory::ClearMemoryInput>,
    ),
    (
        "notes/NoteSourceDto",
        round_trip::<zvs_contract::notes::NoteSourceDto>,
    ),
    (
        "notes/NoteMetaDto",
        round_trip::<zvs_contract::notes::NoteMetaDto>,
    ),
    (
        "notes/NoteSummaryDto",
        round_trip::<zvs_contract::notes::NoteSummaryDto>,
    ),
    ("notes/NoteDto", round_trip::<zvs_contract::notes::NoteDto>),
    ("notes/NoteRef", round_trip::<zvs_contract::notes::NoteRef>),
    (
        "notes/NoteReadInput",
        round_trip::<zvs_contract::notes::NoteReadInput>,
    ),
    (
        "notes/NoteSaveInput",
        round_trip::<zvs_contract::notes::NoteSaveInput>,
    ),
    (
        "notes/NoteRenameInput",
        round_trip::<zvs_contract::notes::NoteRenameInput>,
    ),
    (
        "agentic/AgenticPermissionMode",
        round_trip::<zvs_contract::agentic::AgenticPermissionMode>,
    ),
    (
        "agentic/AgenticSessionStatus",
        round_trip::<zvs_contract::agentic::AgenticSessionStatus>,
    ),
    (
        "agentic/AgenticStopReason",
        round_trip::<zvs_contract::agentic::AgenticStopReason>,
    ),
    (
        "agentic/AgenticPlanStepStatus",
        round_trip::<zvs_contract::agentic::AgenticPlanStepStatus>,
    ),
    (
        "agentic/AgenticBudgetDto",
        round_trip::<zvs_contract::agentic::AgenticBudgetDto>,
    ),
    (
        "agentic/AgenticUsageDto",
        round_trip::<zvs_contract::agentic::AgenticUsageDto>,
    ),
    (
        "agentic/AgenticPlanStepDto",
        round_trip::<zvs_contract::agentic::AgenticPlanStepDto>,
    ),
    (
        "agentic/AgenticPlanEditDto",
        round_trip::<zvs_contract::agentic::AgenticPlanEditDto>,
    ),
    (
        "agentic/AgenticChangedFileDto",
        round_trip::<zvs_contract::agentic::AgenticChangedFileDto>,
    ),
    (
        "agentic/AgenticSessionDto",
        round_trip::<zvs_contract::agentic::AgenticSessionDto>,
    ),
    (
        "agentic/CreateAgenticSessionInput",
        round_trip::<zvs_contract::agentic::CreateAgenticSessionInput>,
    ),
    (
        "agentic/AgenticSessionRef",
        round_trip::<zvs_contract::agentic::AgenticSessionRef>,
    ),
    (
        "agentic/UpdateAgenticPlanInput",
        round_trip::<zvs_contract::agentic::UpdateAgenticPlanInput>,
    ),
    (
        "agentic/SetAgenticModeInput",
        round_trip::<zvs_contract::agentic::SetAgenticModeInput>,
    ),
    (
        "agentic/AgenticInstructInput",
        round_trip::<zvs_contract::agentic::AgenticInstructInput>,
    ),
    (
        "agentic/ExtendAgenticSessionInput",
        round_trip::<zvs_contract::agentic::ExtendAgenticSessionInput>,
    ),
    (
        "notifications/NotificationTargetDto",
        round_trip::<zvs_contract::notifications::NotificationTargetDto>,
    ),
    (
        "explorer/ExplorerEntryKind",
        round_trip::<zvs_contract::explorer::ExplorerEntryKind>,
    ),
    (
        "explorer/ExplorerChangeKind",
        round_trip::<zvs_contract::explorer::ExplorerChangeKind>,
    ),
    (
        "explorer/ExplorerEntryDto",
        round_trip::<zvs_contract::explorer::ExplorerEntryDto>,
    ),
    (
        "explorer/ExplorerListInput",
        round_trip::<zvs_contract::explorer::ExplorerListInput>,
    ),
    (
        "explorer/ExplorerListingDto",
        round_trip::<zvs_contract::explorer::ExplorerListingDto>,
    ),
    (
        "explorer/ExplorerReadInput",
        round_trip::<zvs_contract::explorer::ExplorerReadInput>,
    ),
    (
        "explorer/ExplorerFileDto",
        round_trip::<zvs_contract::explorer::ExplorerFileDto>,
    ),
    (
        "explorer/ExplorerChangeDto",
        round_trip::<zvs_contract::explorer::ExplorerChangeDto>,
    ),
    (
        "explorer/ExplorerChangesDto",
        round_trip::<zvs_contract::explorer::ExplorerChangesDto>,
    ),
    (
        "explorer/ExplorerWatchDto",
        round_trip::<zvs_contract::explorer::ExplorerWatchDto>,
    ),
    (
        "shells/BackgroundShellStatus",
        round_trip::<zvs_contract::shells::BackgroundShellStatus>,
    ),
    (
        "shells/BackgroundShellDto",
        round_trip::<zvs_contract::shells::BackgroundShellDto>,
    ),
    (
        "shells/BackgroundShellStatusDto",
        round_trip::<zvs_contract::shells::BackgroundShellStatusDto>,
    ),
    (
        "shells/ShellsListInput",
        round_trip::<zvs_contract::shells::ShellsListInput>,
    ),
    (
        "shells/ShellRef",
        round_trip::<zvs_contract::shells::ShellRef>,
    ),
    (
        "shells/ShellsOutputInput",
        round_trip::<zvs_contract::shells::ShellsOutputInput>,
    ),
    (
        "shells/ShellOutputDto",
        round_trip::<zvs_contract::shells::ShellOutputDto>,
    ),
    (
        "shells/EndedShellDto",
        round_trip::<zvs_contract::shells::EndedShellDto>,
    ),
    (
        "terminal/TerminalShell",
        round_trip::<zvs_contract::terminal::TerminalShell>,
    ),
    (
        "terminal/TerminalStatus",
        round_trip::<zvs_contract::terminal::TerminalStatus>,
    ),
    (
        "terminal/TerminalSessionDto",
        round_trip::<zvs_contract::terminal::TerminalSessionDto>,
    ),
    (
        "terminal/TerminalCreateInput",
        round_trip::<zvs_contract::terminal::TerminalCreateInput>,
    ),
    (
        "terminal/TerminalRef",
        round_trip::<zvs_contract::terminal::TerminalRef>,
    ),
    (
        "terminal/TerminalWriteInput",
        round_trip::<zvs_contract::terminal::TerminalWriteInput>,
    ),
    (
        "terminal/TerminalResizeInput",
        round_trip::<zvs_contract::terminal::TerminalResizeInput>,
    ),
    (
        "terminal/TerminalRenameInput",
        round_trip::<zvs_contract::terminal::TerminalRenameInput>,
    ),
    (
        "terminal/TerminalAttachDto",
        round_trip::<zvs_contract::terminal::TerminalAttachDto>,
    ),
    (
        "terminal/TerminalStatusDto",
        round_trip::<zvs_contract::terminal::TerminalStatusDto>,
    ),
    (
        "sites/OpenSiteInput",
        round_trip::<zvs_contract::OpenSiteInput>,
    ),
    (
        "sites/SiteIconInput",
        round_trip::<zvs_contract::SiteIconInput>,
    ),
    ("sites/SiteIconDto", round_trip::<zvs_contract::SiteIconDto>),
    ("execPolicy/ExecMode", round_trip::<zvs_contract::ExecMode>),
    (
        "execPolicy/ExecJudgeDto",
        round_trip::<zvs_contract::ExecJudgeDto>,
    ),
    (
        "browserLibrary/BrowserImportKind",
        round_trip::<zvs_contract::BrowserImportKind>,
    ),
    (
        "browserLibrary/BrowserHistoryEntryDto",
        round_trip::<zvs_contract::BrowserHistoryEntryDto>,
    ),
    (
        "browserLibrary/BrowserHistoryDto",
        round_trip::<zvs_contract::BrowserHistoryDto>,
    ),
    (
        "browserLibrary/BrowserHistoryQuery",
        round_trip::<zvs_contract::BrowserHistoryQuery>,
    ),
    (
        "browserLibrary/BrowserLibraryRef",
        round_trip::<zvs_contract::BrowserLibraryRef>,
    ),
    (
        "browserLibrary/BrowserBookmarkDto",
        round_trip::<zvs_contract::BrowserBookmarkDto>,
    ),
    (
        "browserLibrary/BrowserBookmarksDto",
        round_trip::<zvs_contract::BrowserBookmarksDto>,
    ),
    (
        "browserLibrary/BrowserBookmarkRenameInput",
        round_trip::<zvs_contract::BrowserBookmarkRenameInput>,
    ),
    (
        "browserLibrary/BrowserImportSourceDto",
        round_trip::<zvs_contract::BrowserImportSourceDto>,
    ),
    (
        "browserLibrary/BrowserImportSourcesDto",
        round_trip::<zvs_contract::BrowserImportSourcesDto>,
    ),
    (
        "browserLibrary/BrowserImportInput",
        round_trip::<zvs_contract::BrowserImportInput>,
    ),
    (
        "browserLibrary/BrowserImportResultDto",
        round_trip::<zvs_contract::BrowserImportResultDto>,
    ),
    (
        "browserExtensions/BrowserExtensionDto",
        round_trip::<zvs_contract::BrowserExtensionDto>,
    ),
    (
        "browserExtensions/BrowserExtensionsDto",
        round_trip::<zvs_contract::BrowserExtensionsDto>,
    ),
    (
        "browserExtensions/BrowserExtensionRef",
        round_trip::<zvs_contract::BrowserExtensionRef>,
    ),
    (
        "browserExtensions/BrowserExtensionToggleInput",
        round_trip::<zvs_contract::BrowserExtensionToggleInput>,
    ),
    (
        "browserData/BrowserDownloadState",
        round_trip::<zvs_contract::BrowserDownloadState>,
    ),
    (
        "browserData/BrowserDownloadDto",
        round_trip::<zvs_contract::BrowserDownloadDto>,
    ),
    (
        "browserData/BrowserDownloadRef",
        round_trip::<zvs_contract::BrowserDownloadRef>,
    ),
    (
        "browserData/BrowserDownloadsDto",
        round_trip::<zvs_contract::BrowserDownloadsDto>,
    ),
    (
        "browserSettings/BrowserLinkTarget",
        round_trip::<zvs_contract::BrowserLinkTarget>,
    ),
    (
        "browserSettings/BrowserSettingsDto",
        round_trip::<zvs_contract::BrowserSettingsDto>,
    ),
    (
        "browserSites/BrowserSiteAction",
        round_trip::<zvs_contract::BrowserSiteAction>,
    ),
    (
        "browserSites/BrowserSiteDecision",
        round_trip::<zvs_contract::BrowserSiteDecision>,
    ),
    (
        "browserSites/BrowserSitesDto",
        round_trip::<zvs_contract::BrowserSitesDto>,
    ),
    (
        "browserSites/BrowserSiteDefaultInput",
        round_trip::<zvs_contract::BrowserSiteDefaultInput>,
    ),
    (
        "browserSites/BrowserSitePutInput",
        round_trip::<zvs_contract::BrowserSitePutInput>,
    ),
    (
        "browserSites/BrowserSiteRef",
        round_trip::<zvs_contract::BrowserSiteRef>,
    ),
    (
        "execPolicy/ExecPolicyDto",
        round_trip::<zvs_contract::ExecPolicyDto>,
    ),
    (
        "execPolicy/ToolAuthorisationKind",
        round_trip::<zvs_contract::ToolAuthorisationKind>,
    ),
    (
        "execPolicy/ToolAuthorisationDto",
        round_trip::<zvs_contract::ToolAuthorisationDto>,
    ),
    (
        "execPolicy/AllowRuleScope",
        round_trip::<zvs_contract::AllowRuleScope>,
    ),
    (
        "execPolicy/AllowRuleInput",
        round_trip::<zvs_contract::AllowRuleInput>,
    ),
    (
        "execPolicy/PolicyRuleDto",
        round_trip::<zvs_contract::PolicyRuleDto>,
    ),
    (
        "execPolicy/PolicyRuleEffect",
        round_trip::<zvs_contract::PolicyRuleEffect>,
    ),
    (
        "execPolicy/UserRuleDto",
        round_trip::<zvs_contract::UserRuleDto>,
    ),
    (
        "execPolicy/UserRulesDto",
        round_trip::<zvs_contract::UserRulesDto>,
    ),
    (
        "execPolicy/RemoveRuleInput",
        round_trip::<zvs_contract::RemoveRuleInput>,
    ),
    (
        "execPolicy/ConfirmRulePackInput",
        round_trip::<zvs_contract::ConfirmRulePackInput>,
    ),
    (
        "subagents/SubagentModelDto",
        round_trip::<zvs_contract::SubagentModelDto>,
    ),
    (
        "subagents/SubagentPreferencesDto",
        round_trip::<zvs_contract::SubagentPreferencesDto>,
    ),
    (
        "subagents/CliSubagentCancelInput",
        round_trip::<zvs_contract::CliSubagentCancelInput>,
    ),
    ("cli/CliOpenInput", round_trip::<zvs_contract::CliOpenInput>),
    (
        "cli/CliVectorReadInput",
        round_trip::<zvs_contract::CliVectorReadInput>,
    ),
    (
        "cli/CliVectorSearchInput",
        round_trip::<zvs_contract::CliVectorSearchInput>,
    ),
    (
        "cli/CliSessionDto",
        round_trip::<zvs_contract::CliSessionDto>,
    ),
    (
        "cli/CliInstallDto",
        round_trip::<zvs_contract::CliInstallDto>,
    ),
    ("cli/CliThemeDto", round_trip::<zvs_contract::CliThemeDto>),
    (
        "cli/CliPreferencesDto",
        round_trip::<zvs_contract::CliPreferencesDto>,
    ),
    (
        "assistant/AssistantPreferencesDto",
        round_trip::<zvs_contract::AssistantPreferencesDto>,
    ),
    (
        "chat/ChatCompactionDto",
        round_trip::<zvs_contract::ChatCompactionDto>,
    ),
    (
        "chat/ChatCompactInput",
        round_trip::<zvs_contract::ChatCompactInput>,
    ),
    (
        "chat/ChatCompactionRef",
        round_trip::<zvs_contract::ChatCompactionRef>,
    ),
    (
        "chat/ChatCompactionStepDto",
        round_trip::<zvs_contract::ChatCompactionStepDto>,
    ),
    (
        "chat/ChatRecapStepDto",
        round_trip::<zvs_contract::ChatRecapStepDto>,
    ),
    (
        "cli/CliConnectionDto",
        round_trip::<zvs_contract::CliConnectionDto>,
    ),
    (
        "cli/CliConnectionRef",
        round_trip::<zvs_contract::CliConnectionRef>,
    ),
    (
        "cli/CliConsentDto",
        round_trip::<zvs_contract::CliConsentDto>,
    ),
    (
        "cli/CliConsentAnswerInput",
        round_trip::<zvs_contract::CliConsentAnswerInput>,
    ),
    (
        "voice/RecordingDeviceDto",
        round_trip::<zvs_contract::RecordingDeviceDto>,
    ),
    (
        "voice/VoiceDevicesDto",
        round_trip::<zvs_contract::VoiceDevicesDto>,
    ),
    (
        "voice/VoiceSelectInput",
        round_trip::<zvs_contract::VoiceSelectInput>,
    ),
    (
        "voice/SpeechModelDto",
        round_trip::<zvs_contract::SpeechModelDto>,
    ),
    (
        "voice/VoiceModelsDto",
        round_trip::<zvs_contract::VoiceModelsDto>,
    ),
    (
        "voice/VoiceModelInput",
        round_trip::<zvs_contract::VoiceModelInput>,
    ),
    (
        "voice/VoiceSelectModelInput",
        round_trip::<zvs_contract::VoiceSelectModelInput>,
    ),
    (
        "voice/VoiceTranscriptDto",
        round_trip::<zvs_contract::VoiceTranscriptDto>,
    ),
    (
        "artifacts/ArtifactDto",
        round_trip::<zvs_contract::artifacts::ArtifactDto>,
    ),
    (
        "artifacts/ArtifactRef",
        round_trip::<zvs_contract::artifacts::ArtifactRef>,
    ),
    (
        "artifacts/ArtifactSaveResult",
        round_trip::<zvs_contract::artifacts::ArtifactSaveResult>,
    ),
    (
        "artifacts/ArtifactApplicationDto",
        round_trip::<zvs_contract::artifacts::ArtifactApplicationDto>,
    ),
    (
        "artifacts/InstalledBrowserDto",
        round_trip::<zvs_contract::artifacts::InstalledBrowserDto>,
    ),
    (
        "artifacts/ArtifactBrowsersDto",
        round_trip::<zvs_contract::artifacts::ArtifactBrowsersDto>,
    ),
    (
        "artifacts/OpenArtifactInBrowserInput",
        round_trip::<zvs_contract::artifacts::OpenArtifactInBrowserInput>,
    ),
    (
        "artifacts/DashboardStatusDto",
        round_trip::<zvs_contract::artifacts::DashboardStatusDto>,
    ),
    (
        "artifacts/DashboardApproveInput",
        round_trip::<zvs_contract::artifacts::DashboardApproveInput>,
    ),
    (
        "artifacts/DashboardIntervalInput",
        round_trip::<zvs_contract::artifacts::DashboardIntervalInput>,
    ),
    (
        "artifacts/GalleryKind",
        round_trip::<zvs_contract::artifacts::GalleryKind>,
    ),
    (
        "artifacts/GalleryItemDto",
        round_trip::<zvs_contract::artifacts::GalleryItemDto>,
    ),
    (
        "artifacts/GalleryListDto",
        round_trip::<zvs_contract::artifacts::GalleryListDto>,
    ),
    (
        "artifacts/GalleryThumbnailDto",
        round_trip::<zvs_contract::artifacts::GalleryThumbnailDto>,
    ),
    (
        "chat/DocumentSelectionDto",
        round_trip::<zvs_contract::chat::DocumentSelectionDto>,
    ),
    (
        "documents/DocumentSaveResult",
        round_trip::<zvs_contract::documents::DocumentSaveResult>,
    ),
    (
        "documents/DocumentKind",
        round_trip::<zvs_contract::documents::DocumentKind>,
    ),
    (
        "documents/DocumentOfficeFormat",
        round_trip::<zvs_contract::documents::DocumentOfficeFormat>,
    ),
    (
        "documents/DocumentTextEncoding",
        round_trip::<zvs_contract::documents::DocumentTextEncoding>,
    ),
    (
        "documents/DocumentRef",
        round_trip::<zvs_contract::documents::DocumentRef>,
    ),
    (
        "documents/DocumentDto",
        round_trip::<zvs_contract::documents::DocumentDto>,
    ),
    (
        "documents/DocumentHandle",
        round_trip::<zvs_contract::documents::DocumentHandle>,
    ),
    (
        "documents/DocumentPageInput",
        round_trip::<zvs_contract::documents::DocumentPageInput>,
    ),
    (
        "documents/DocumentPageDto",
        round_trip::<zvs_contract::documents::DocumentPageDto>,
    ),
    (
        "folders/FolderGrantScope",
        round_trip::<zvs_contract::folders::FolderGrantScope>,
    ),
    (
        "folders/WorkingFolderAccess",
        round_trip::<zvs_contract::folders::WorkingFolderAccess>,
    ),
    (
        "folders/FolderAccessAnswer",
        round_trip::<zvs_contract::folders::FolderAccessAnswer>,
    ),
    (
        "folders/FolderGrantDto",
        round_trip::<zvs_contract::folders::FolderGrantDto>,
    ),
    (
        "folders/FolderGrantRef",
        round_trip::<zvs_contract::folders::FolderGrantRef>,
    ),
    (
        "folders/FolderRequestEntryDto",
        round_trip::<zvs_contract::folders::FolderRequestEntryDto>,
    ),
    (
        "folders/FolderApprovalDto",
        round_trip::<zvs_contract::folders::FolderApprovalDto>,
    ),
    (
        "folders/AnswerFolderRequestInput",
        round_trip::<zvs_contract::folders::AnswerFolderRequestInput>,
    ),
    (
        "folders/BindFolderInput",
        round_trip::<zvs_contract::folders::BindFolderInput>,
    ),
    (
        "folders/BindFolderResultDto",
        round_trip::<zvs_contract::folders::BindFolderResultDto>,
    ),
    (
        "folders/PickFolderResultDto",
        round_trip::<zvs_contract::folders::PickFolderResultDto>,
    ),
    (
        "skills/SkillSource",
        round_trip::<zvs_contract::skills::SkillSource>,
    ),
    (
        "skills/SkillStatus",
        round_trip::<zvs_contract::skills::SkillStatus>,
    ),
    (
        "skills/SkillFileEncoding",
        round_trip::<zvs_contract::skills::SkillFileEncoding>,
    ),
    (
        "skills/SkillIssueRule",
        round_trip::<zvs_contract::skills::SkillIssueRule>,
    ),
    (
        "skills/SkillModelDto",
        round_trip::<zvs_contract::skills::SkillModelDto>,
    ),
    (
        "skills/SkillIssueDto",
        round_trip::<zvs_contract::skills::SkillIssueDto>,
    ),
    (
        "skills/SkillFileDto",
        round_trip::<zvs_contract::skills::SkillFileDto>,
    ),
    (
        "skills/SkillUpdateDto",
        round_trip::<zvs_contract::skills::SkillUpdateDto>,
    ),
    (
        "skills/SkillDto",
        round_trip::<zvs_contract::skills::SkillDto>,
    ),
    (
        "skills/SkillDetailDto",
        round_trip::<zvs_contract::skills::SkillDetailDto>,
    ),
    (
        "skills/SkillRef",
        round_trip::<zvs_contract::skills::SkillRef>,
    ),
    (
        "skills/SkillFileRef",
        round_trip::<zvs_contract::skills::SkillFileRef>,
    ),
    (
        "skills/SkillFileContentDto",
        round_trip::<zvs_contract::skills::SkillFileContentDto>,
    ),
    (
        "skills/SetSkillEnabledInput",
        round_trip::<zvs_contract::skills::SetSkillEnabledInput>,
    ),
    (
        "skills/SkillFileInput",
        round_trip::<zvs_contract::skills::SkillFileInput>,
    ),
    (
        "skills/CreateSkillInput",
        round_trip::<zvs_contract::skills::CreateSkillInput>,
    ),
    (
        "skills/UpdateSkillInput",
        round_trip::<zvs_contract::skills::UpdateSkillInput>,
    ),
    (
        "skills/SkillImportInput",
        round_trip::<zvs_contract::skills::SkillImportInput>,
    ),
    (
        "skills/SkillImportResultDto",
        round_trip::<zvs_contract::skills::SkillImportResultDto>,
    ),
    (
        "skills/SkillExportInput",
        round_trip::<zvs_contract::skills::SkillExportInput>,
    ),
    (
        "skills/SkillExportResultDto",
        round_trip::<zvs_contract::skills::SkillExportResultDto>,
    ),
    (
        "skills/SkillRemoveOutput",
        round_trip::<zvs_contract::skills::SkillRemoveOutput>,
    ),
    (
        "skills/SkillTriggerSettingsDto",
        round_trip::<zvs_contract::skills::SkillTriggerSettingsDto>,
    ),
    (
        "scenarios/ScenarioSlot",
        round_trip::<zvs_contract::scenarios::ScenarioSlot>,
    ),
    (
        "scenarios/ScenarioTriggerKind",
        round_trip::<zvs_contract::scenarios::ScenarioTriggerKind>,
    ),
    (
        "scenarios/ScenarioIssueRule",
        round_trip::<zvs_contract::scenarios::ScenarioIssueRule>,
    ),
    (
        "scenarios/ScenarioPositionDto",
        round_trip::<zvs_contract::scenarios::ScenarioPositionDto>,
    ),
    (
        "scenarios/ScenarioNodeDto",
        round_trip::<zvs_contract::scenarios::ScenarioNodeDto>,
    ),
    (
        "scenarios/ScenarioEdgeDto",
        round_trip::<zvs_contract::scenarios::ScenarioEdgeDto>,
    ),
    (
        "scenarios/ScenarioAttachmentDto",
        round_trip::<zvs_contract::scenarios::ScenarioAttachmentDto>,
    ),
    (
        "scenarios/ScenarioGraphDto",
        round_trip::<zvs_contract::scenarios::ScenarioGraphDto>,
    ),
    (
        "scenarios/ScenarioIssueDto",
        round_trip::<zvs_contract::scenarios::ScenarioIssueDto>,
    ),
    (
        "scenarios/ScenarioTriggerDto",
        round_trip::<zvs_contract::scenarios::ScenarioTriggerDto>,
    ),
    (
        "scenarios/ScenarioDiffDto",
        round_trip::<zvs_contract::scenarios::ScenarioDiffDto>,
    ),
    (
        "scenarios/ScenarioDto",
        round_trip::<zvs_contract::scenarios::ScenarioDto>,
    ),
    (
        "scenarios/ScenarioDetailDto",
        round_trip::<zvs_contract::scenarios::ScenarioDetailDto>,
    ),
    (
        "scenarios/ScenarioVersionDto",
        round_trip::<zvs_contract::scenarios::ScenarioVersionDto>,
    ),
    (
        "scenarios/ScenarioRef",
        round_trip::<zvs_contract::scenarios::ScenarioRef>,
    ),
    (
        "scenarios/CreateScenarioInput",
        round_trip::<zvs_contract::scenarios::CreateScenarioInput>,
    ),
    (
        "scenarios/UpdateScenarioInput",
        round_trip::<zvs_contract::scenarios::UpdateScenarioInput>,
    ),
    (
        "scenarios/ScenarioValidateInput",
        round_trip::<zvs_contract::scenarios::ScenarioValidateInput>,
    ),
    (
        "scenarios/ScenarioValidationDto",
        round_trip::<zvs_contract::scenarios::ScenarioValidationDto>,
    ),
    (
        "scenarios/SetScenarioActiveInput",
        round_trip::<zvs_contract::scenarios::SetScenarioActiveInput>,
    ),
    (
        "scenarios/ScenarioRemoveOutput",
        round_trip::<zvs_contract::scenarios::ScenarioRemoveOutput>,
    ),
    (
        "scenarios/ScenarioOverlap",
        round_trip::<zvs_contract::scenarios::ScenarioOverlap>,
    ),
    (
        "scenarios/ScenarioOnError",
        round_trip::<zvs_contract::scenarios::ScenarioOnError>,
    ),
    (
        "scenarios/ScenarioNodeSettingsDto",
        round_trip::<zvs_contract::scenarios::ScenarioNodeSettingsDto>,
    ),
    (
        "scenarios/ScenarioRunInput",
        round_trip::<zvs_contract::scenarios::ScenarioRunInput>,
    ),
    (
        "scenarios/ScenarioRunNodeInput",
        round_trip::<zvs_contract::scenarios::ScenarioRunNodeInput>,
    ),
    (
        "scenarios/ScenarioRetryStepInput",
        round_trip::<zvs_contract::scenarios::ScenarioRetryStepInput>,
    ),
    (
        "scenarios/ScenarioNodeRole",
        round_trip::<zvs_contract::scenarios::ScenarioNodeRole>,
    ),
    (
        "scenarios/ScenarioSlotSpecDto",
        round_trip::<zvs_contract::scenarios::ScenarioSlotSpecDto>,
    ),
    (
        "scenarios/ScenarioNodeTypeDto",
        round_trip::<zvs_contract::scenarios::ScenarioNodeTypeDto>,
    ),
    (
        "scenarios/ScenarioDraftDto",
        round_trip::<zvs_contract::scenarios::ScenarioDraftDto>,
    ),
    (
        "scenarios/SaveScenarioDraftInput",
        round_trip::<zvs_contract::scenarios::SaveScenarioDraftInput>,
    ),
    (
        "toolchain/ToolchainRuntime",
        round_trip::<zvs_contract::ToolchainRuntime>,
    ),
    (
        "toolchain/ToolchainSource",
        round_trip::<zvs_contract::ToolchainSource>,
    ),
    (
        "toolchain/ToolchainStatus",
        round_trip::<zvs_contract::ToolchainStatus>,
    ),
    (
        "toolchain/ToolchainDto",
        round_trip::<zvs_contract::ToolchainDto>,
    ),
    (
        "toolchain/ToolchainListInput",
        round_trip::<zvs_contract::ToolchainListInput>,
    ),
    (
        "toolchain/ToolchainRef",
        round_trip::<zvs_contract::ToolchainRef>,
    ),
    (
        "toolchain/ToolchainSelectInput",
        round_trip::<zvs_contract::ToolchainSelectInput>,
    ),
];

const SECRET_OUTPUTS: &[&str] = &[
    "secrets/SecretSummaryDto",
    "secrets/SecretDto",
    "secrets/SecretsRemoveOutput",
];

const PLAINTEXT_KEYS: &[&str] = &["value", "cipher", "plaintext", "secret", "apiKey"];

fn round_trip<T: DeserializeOwned + Serialize + Validate>(value: Value) -> Result<Value, String> {
    let parsed: T = serde_json::from_value(value).map_err(|error| error.to_string())?;
    parsed.validate().map_err(|error| error.to_string())?;
    serde_json::to_value(&parsed).map_err(|error| error.to_string())
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Kind {
    Valid,
    Invalid,
}

struct Fixture {
    name: String,
    kind: Kind,
    path: PathBuf,
}

fn fixtures_root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../../packages/shared/fixtures")
}

fn collect(dir: &Path, root: &Path, out: &mut Vec<Fixture>) {
    let entries = fs::read_dir(dir).unwrap_or_else(|error| panic!("{}: {error}", dir.display()));
    for entry in entries {
        let path = entry.expect("directory entry").path();
        if path.is_dir() {
            collect(&path, root, out);
            continue;
        }
        let relative = path
            .strip_prefix(root)
            .expect("inside the fixtures root")
            .to_string_lossy()
            .replace('\\', "/");
        let (name, kind) = if let Some(name) = relative.strip_suffix(".valid.json") {
            (name.to_owned(), Kind::Valid)
        } else if let Some(name) = relative.strip_suffix(".invalid.json") {
            (name.to_owned(), Kind::Invalid)
        } else {
            panic!("{relative} is neither <Name>.valid.json nor <Name>.invalid.json");
        };
        out.push(Fixture { name, kind, path });
    }
}

fn all_fixtures() -> Vec<Fixture> {
    let root = fixtures_root();
    let mut out = Vec::new();
    collect(&root, &root, &mut out);
    out.sort_by(|a, b| a.path.cmp(&b.path));
    out
}

fn cases(path: &Path) -> Vec<(String, Value)> {
    let text =
        fs::read_to_string(path).unwrap_or_else(|error| panic!("{}: {error}", path.display()));
    let parsed: Vec<Value> =
        serde_json::from_str(&text).unwrap_or_else(|error| panic!("{}: {error}", path.display()));
    assert!(!parsed.is_empty(), "{} has no cases", path.display());
    parsed
        .into_iter()
        .map(|case| {
            let name = case["name"]
                .as_str()
                .unwrap_or_else(|| panic!("{}: a case without a name", path.display()))
                .to_owned();
            let value = case
                .get("value")
                .cloned()
                .unwrap_or_else(|| panic!("{}: case {name} has no value", path.display()));
            (name, value)
        })
        .collect()
}

fn check_for(name: &str) -> Option<Check> {
    TABLE
        .iter()
        .find(|(entry, _)| *entry == name)
        .map(|(_, check)| *check)
}

#[test]
fn every_fixture_has_a_rust_type_and_every_type_has_a_valid_fixture() {
    let fixtures = all_fixtures();
    let mut problems = Vec::new();
    for fixture in &fixtures {
        if check_for(&fixture.name).is_none() {
            problems.push(format!(
                "{} has no entry in the Rust fixture table",
                fixture.name
            ));
        }
    }
    let valid: BTreeSet<&str> = fixtures
        .iter()
        .filter(|fixture| fixture.kind == Kind::Valid)
        .map(|fixture| fixture.name.as_str())
        .collect();
    for (name, _) in TABLE {
        if !valid.contains(name) {
            problems.push(format!(
                "{name} is in the table but has no {name}.valid.json"
            ));
        }
    }
    assert!(problems.is_empty(), "\n{}", problems.join("\n"));
}

#[test]
fn valid_fixtures_deserialise_validate_and_round_trip_exactly() {
    let mut problems = Vec::new();
    for fixture in all_fixtures()
        .iter()
        .filter(|fixture| fixture.kind == Kind::Valid)
    {
        let Some(check) = check_for(&fixture.name) else {
            continue;
        };
        for (case, value) in cases(&fixture.path) {
            match check(value.clone()) {
                Ok(output) if output == value => {}
                Ok(output) => problems.push(format!(
                    "{} / {case}: re-serialised JSON differs\n  fixture: {value}\n  serde:   {output}",
                    fixture.name
                )),
                Err(error) => problems.push(format!("{} / {case}: rejected: {error}", fixture.name)),
            }
        }
    }
    assert!(problems.is_empty(), "\n{}", problems.join("\n"));
}

#[test]
fn invalid_fixtures_fail_deserialisation_or_validation() {
    let mut problems = Vec::new();
    for fixture in all_fixtures()
        .iter()
        .filter(|fixture| fixture.kind == Kind::Invalid)
    {
        let Some(check) = check_for(&fixture.name) else {
            continue;
        };
        for (case, value) in cases(&fixture.path) {
            if check(value).is_ok() {
                problems.push(format!(
                    "{} / {case}: accepted but must be rejected",
                    fixture.name
                ));
            }
        }
    }
    assert!(problems.is_empty(), "\n{}", problems.join("\n"));
}

#[test]
fn the_error_code_fixture_lists_every_rust_code() {
    let path = fixtures_root().join("errors/AppErrorCode.valid.json");
    let listed: Vec<Value> = cases(&path).into_iter().map(|(_, value)| value).collect();
    let ours: Vec<Value> = AppErrorCode::ALL
        .iter()
        .map(|code| Value::String(code.as_str().to_owned()))
        .collect();
    assert_eq!(listed, ours);
}

#[test]
fn every_host_event_variant_and_outcome_has_a_fixture() {
    let path = fixtures_root().join("events/HostEvent.valid.json");
    let values: Vec<Value> = cases(&path).into_iter().map(|(_, value)| value).collect();
    let types: BTreeSet<&str> = values
        .iter()
        .filter_map(|value| value["type"].as_str())
        .collect();
    for variant in [
        "token", "progress", "step", "log", "approval", "question", "end",
    ] {
        assert!(
            types.contains(variant),
            "no fixture for the {variant} event"
        );
    }
    let outcomes: BTreeSet<&str> = values
        .iter()
        .filter_map(|value| value["outcome"]["status"].as_str())
        .collect();
    for status in ["ok", "cancelled", "failed"] {
        assert!(
            outcomes.contains(status),
            "no end fixture with status {status}"
        );
    }
}

fn plaintext_keys(value: &Value, path: &str, found: &mut Vec<String>) {
    match value {
        Value::Array(items) => {
            for (index, item) in items.iter().enumerate() {
                plaintext_keys(item, &format!("{path}.{index}"), found);
            }
        }
        Value::Object(entries) => {
            for (key, entry) in entries {
                if key == "options" {
                    continue;
                }
                if PLAINTEXT_KEYS.contains(&key.as_str()) {
                    found.push(format!("{path}.{key}"));
                }
                plaintext_keys(entry, &format!("{path}.{key}"), found);
            }
        }
        _ => {}
    }
}

#[test]
fn no_secrets_output_fixture_carries_a_value_field() {
    let mut problems = Vec::new();
    for fixture in all_fixtures()
        .iter()
        .filter(|fixture| fixture.kind == Kind::Valid)
        .filter(|fixture| fixture.name.starts_with("secrets/"))
    {
        let is_output = SECRET_OUTPUTS.contains(&fixture.name.as_str());
        let is_input = fixture.name.ends_with("Input")
            || matches!(
                fixture.name.as_str(),
                "secrets/SecretFilter" | "secrets/SecretRef"
            );
        assert!(
            is_output || is_input,
            "{} is neither a known secrets output nor an input",
            fixture.name
        );
        if !is_output {
            continue;
        }
        for (case, value) in cases(&fixture.path) {
            let mut found = Vec::new();
            plaintext_keys(&value, "", &mut found);
            if !found.is_empty() {
                problems.push(format!("{} / {case}: {found:?}", fixture.name));
            }
        }
    }
    assert!(
        problems.is_empty(),
        "
{}",
        problems.join(
            "
"
        )
    );
}
