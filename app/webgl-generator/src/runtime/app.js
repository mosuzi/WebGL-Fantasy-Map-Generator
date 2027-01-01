import {defineBiomesAndPopulation} from "../generator/biomes.js";
import {buildClimate} from "../generator/climate.js";
import {createGenerationSummary} from "../generator/index.js";
import {createNamebaseImportPreview, NAMEBASE_BINDING_TARGETS, parseNamebaseDocument} from "../generator/namebase-store.js";
import {buildMilitary, MILITARY_STATUSES} from "../generator/military.js";
import {buildRivers, renameHydronymsByCulture} from "../generator/rivers.js";
import {regeneratePackProvincesWithinStates, regeneratePackStatesAndProvinces} from "../generator/politics.js";
import {finalizeSocietyReligions} from "../generator/society.js";
import {buildZones} from "../generator/zones.js";
import {finalizeSettlements, rebuildRelocatedPopulationPointsAsync, regenerateSettlementsWithinPolitics, settlementScopeContainsCity} from "../generator/settlements.js";
import {estimateCityPopulationPotential} from "../generator/city-development.js";
import {createNotesDomainRuntime} from "../domains/notes/runtime.ts";
import {createMarkersPresentationRuntime} from "../domains/markers/runtime.ts";
import {validatePopulationWorkerOutput, validatePopulationWorkerPatch} from "../domains/population/worker-runtime.ts";
import {validateSocietyPoliticsWorkerOutput} from "../domains/society-politics/worker-runtime.ts";
import {validateSettlementZoneWorkerOutput} from "../domains/settlements/worker-runtime.ts";
import {
  validateFeaturesNetworksResourcesWorkerOutput,
  validateFeaturesNetworksResourcesWorkerOutputAsync
} from "../domains/features/worker-runtime.ts";
import {validateEconomyDiplomacyMilitaryWorkerOutput} from "../domains/economy/worker-runtime.ts";
import {
  createCommittedFoundationWorkerBinding,
  createFoundationWorkerBinding,
  validateFoundationWorkerOutput
} from "../domains/foundation/worker-runtime.ts";
import {createMapAdoptionBindingOwner, finalizeCommittedMapAdoptionInstall} from "./map-adoption-binding-owner.js";
import {maybeInjectMapReplaceDebugFault} from "./map-replace-debug-fault.js";
import {invalidateSettlementCellIndex, reconcileSettlementCellIdentity} from "./settlement-cell-index.js";
import {DEFAULT_OPTIONS, normalizeOptions} from "../generator/options.js";
import {normalizeAtmosphereDirection, normalizeClimateLatitudeMode, normalizeWindProfile, windAngleFromDirection} from "../generator/climate-options.js";
import {createRandom, createRandomSeed} from "../generator/random.js";
import {PlaceholderMapRenderer} from "../renderer/placeholder-renderer.js";
import {prepareRendererWorkerInstall} from "../renderer/prepared-render-installer.js";
import {assertMatchingPreparedDisplayIntents} from "../renderer/prepared-display-intent.js";
import {assertRenderPreparationBinding, RENDER_PREPARATION_LAYERS, renderPreparationLayersForRegeneration, renderPreparationPickingComponentsForRegeneration, retargetPreparedPointLayer} from "../renderer/render-preparation.js";
import {packShoreVisualPaths} from "../renderer/render-cache-dto.js";
import {createRenderRequestSourceBinding, createRenderResourceBinding, sameRenderResourceBinding} from "../renderer/render-resource-binding.js";
import {
  createUserVisualThemeDocument,
  exportVisualThemeDocument,
  isUserVisualTheme,
  listUserVisualThemeDocuments,
  listVisualThemes,
  mergeUserVisualThemes,
  normalizeVisualThemeDocument,
  normalizeVisualThemeId,
  resolveVisualTheme,
  replaceUserVisualThemes,
  updateUserVisualThemeDocument,
  visualThemeOptions
} from "../renderer/themes.js";
import {normalizeStateBorderBlendStyle} from "../renderer/state-border-blend-style.js";
import {PanelManager} from "../ui/panel-manager.js";
import {captureControlPanelLaunchGeometry} from "../ui/control-panel-launch-geometry.js";
import {createBrushCursorPreview} from "../ui/brush-cursor-preview.js";
import {bindRuntimePanel, DERIVED_STALE_LABELS, readControlPreferences, readOptionsFromPanel, setActiveModeButton, setEditingInteractionLock, setGenerationLoading, setSeedInput, syncLayerGroupControls, updateControlPreferences, updateLayerPreference, updatePickPanel, updateRegenerationSection, updateRuntimeDisplayPreferenceStats, updateRuntimePanel, VIEW_MODE_SELECTOR} from "../ui/panel.js";
import {DEFAULT_MAX_CITY_LABELS} from "./display-defaults.js";
import {createDisplayWorkerLedger, scheduleDisplayWorkerFrames} from "./display-worker-ledger.js";
import {formatArea as formatDisplayArea, formatDistance as formatDisplayDistance, normalizeUnitPreferences} from "../ui/display-units.js";
import {sameObjectId} from "../ui/object-id.js";
import {createBiomePanel} from "../ui/panels/biome-panel.js";
import {createCityPanel} from "../ui/panels/city-panel.js";
import {createSetCityAttributeCommand} from "./city-attribute-commands.js";
import {createClimatePanel} from "../ui/panels/climate-panel.js";
import {createCloudStoragePanel, readCloudFilenameTemplate} from "../ui/panels/cloud-storage-panel.js";
import {createCulturePanel} from "../ui/panels/culture-panel.js";
import {createDevelopmentPanel} from "../ui/panels/development-panel.js";
import {createDiplomacyPanel} from "../ui/panels/diplomacy-panel.js";
import {createEconomyPanel} from "../ui/panels/economy-panel.js";
import {createEmblemPanel} from "../ui/panels/emblem-panel.js";
import {createFeaturePanel} from "../ui/panels/feature-panel.js";
import {createGenerationPanel} from "../ui/panels/generation-panel.js";
import {createGovernmentPanel} from "../ui/panels/government-panel.js";
import {createHeightPanel} from "../ui/panels/height-panel.js";
import {createLabelNamingPanel} from "../ui/panels/label-naming-panel.js";
import {createLakePanel} from "../ui/panels/lake-panel.js";
import {createMarkerPanel} from "../ui/panels/marker-panel.js";
import {createMeasurementPanel} from "../ui/panels/measurement-panel.js";
import {createMilitaryPanel} from "../ui/panels/military-panel.js";
import {createNamebasePanel} from "../ui/panels/namebase-panel.js";
import {createNotesPanel} from "../ui/panels/notes-panel.js";
import {createOceanCurrentPanel} from "../ui/panels/ocean-current-panel.js";
import {createObjectDetailsPanel} from "../ui/panels/object-details-panel.js";
import {createPopulationPanel} from "../ui/panels/population-panel.js";
import {createProvincePanel} from "../ui/panels/province-panel.js";
import {createReligionPanel} from "../ui/panels/religion-panel.js";
import {createRiverPanel} from "../ui/panels/river-panel.js";
import {createRoutePanel} from "../ui/panels/route-panel.js";
import {createStatePanel} from "../ui/panels/state-panel.js";
import {createZonePanel} from "../ui/panels/zone-panel.js";
import {scheduleLazyVuePanelPreload} from "../ui/panels/lazy-vue-panel.js";
import CloudStoragePanelComponent from "../ui/vue/components/CloudStoragePanel.vue";
import HeightPanelComponent from "../ui/vue/components/HeightPanel.vue";
import ZonePanelComponent from "../ui/vue/components/ZonePanel.vue";
import {EDIT_REFRESH_PRESETS} from "./edit-refresh-scheduler.js";
import {createEditRefreshScheduler} from "./edit-refresh-scheduler.js";
import {BROWSER_MAP_STORAGE_KEY, decodeBrowserMapStorageImportPayload, encodeBrowserMapStorageBytesPayload, readBrowserMapStorage, shouldWriteBrowserMapStorageBinary, writeBrowserMapStorage, writeBrowserMapStorageBinary} from "./browser-map-storage.js";
import {createCloudStorageRegistry} from "./cloud-storage.js";
import {createImportFmgCellsHeightCommand} from "./fmg-cells-geojson-import.js";
import {EditHistory} from "./edit-history.js";
import {MapRevisionTracker} from "./map-revision.js";
import {getPublicMapTemplate, listPublicMapTemplates, prepareMapTemplateGeneration} from "./map-template-runtime.js";
import {createGrayscaleHeightmapFromImage, createPaletteHeightmapFromImage, normalizeHeightmapImportPayload} from "./heightmap-import.js";
import {downloadBlob, downloadText, mapFileBaseName, normalizeGeoJsonExportRange, parseGeoJsonMeasurements, parseMapDocumentPayloadAsync} from "./map-file-io.js";
import {prepareMapFileIoWorkerPayload} from "./map-file-io-worker-client.js";
import {prepareMapJsonGeometry, stageMapJsonGeometry} from "./map-json-geometry.js";
import {MAP_FILE_IO_WORKER_OPERATIONS, MAP_FILE_IO_WORKER_TASK_TYPE} from "./map-file-io-worker-task.js";
import {generatedHandoffDigest, materializeMapAdoptionHandoff} from "./map-adoption-handoff.js";
import {gunzipWebfmgV3Bytes, isWebfmgV3Bytes} from "./webfmg-v3-container.js";
import {applyMainThreadMapProjectionAsync, isEditableMap} from "./main-thread-map-projection.js";
import {normalizeMapForRuntimeAdoption, prepareLargeMapForRuntimeAdoption} from "./map-runtime-adoption.js";
import {
  validateWholeMapAdoptionDocument,
  validateGeneratedHandoff,
  validateWholeMapAdoptionEnvelope,
  validateWholeMapExportResult
} from "./whole-map-profile-protocol.js";
import {createMapArchiveFilename, normalizeMapName} from "./map-filename.js";
import {attachImportDiagnostic, createHeightmapSourceSummary, createImportFailureDiagnostic, createImportSuccessDiagnostic, createMapImportDiagnostic, formatMapImportDiagnosticLines, inspectGeoImportSource, stringifyMapImportDiagnostic} from "./map-import-diagnostics.js";
import {createAddCityAtCellCommand, createDeleteCityCommand, createRenameCitiesFromNamebaseCommand, createResetCityVisualCommand, createSetCityNoteCommand, createSetCityPopulationCommand, createSetCityVisualCommand, createSyncCityOwnerToCellCommand, inspectCityCreation} from "./city-edit-commands.js";
import {createMoveCityCommand, importCityMovePreflight, inspectCityMoveFast} from "./city-relocation.js";
import {bindCityRelocationDrag, resolveCityRelocationPointerCityId} from "./city-relocation-drag.js";
import {createAddCultureCommand, createApplyCultureAssignmentCommand, createDeleteCultureCommand, createSetCultureColorCommand, createSetCultureParentCommand} from "./culture-edit-commands.js";
import {createApplySocialExpansionCommand, createSaveCultureParametersCommand, inspectSocialExpansion, validateSocialExpansionParameters} from "./social-expansion-edit-commands.js";
import {applyBiomeAssignmentPreview, BIOME_ASSIGNMENT_PREVIEW_EFFECTS, buildBiomeAssignmentChanges, createApplyBiomeAssignmentCommand, getBiomeBrushChanges, inspectBiomeAssignment, inspectClimateWarnings} from "./biome-edit-commands.js";
import {applySuitabilityPreview, buildSuitabilityChanges, buildSuitabilityStrokeChanges, createApplySuitabilityCommand, getSuitabilityBrushChanges, inspectSuitabilityEdit, restoreSuitabilityPreview, SUITABILITY_PREVIEW_EFFECTS} from "./suitability-edit-commands.js";
import {invalidateSuitabilityStats, touchSuitabilityStats} from "./suitability-stat-index.js";
import {
  buildPopulationAdjustmentPlan,
  buildPopulationTransferPlan,
  createApplyPopulationAdjustmentCommand,
  createApplyPopulationTransferCommand,
  inspectPopulationAdjustment,
  inspectPopulationTransfer
} from "./population-adjustment-commands.js";
import {
  createChangeOverlordCommand,
  createDeclareWarCommand,
  createMakePeaceCommand,
  createRegenerateDiplomacyCommand,
  createSetDiplomacyRelationCommand,
  DIPLOMACY_RULE_ACTION,
  inspectDiplomacyRuleTransaction
} from "./diplomacy-edit-commands.js";
import {applyHeightBrushPreview, createApplyHeightBrushCommand, prewarmHeightEditorPackCellsByGrid, restoreHeightBrushPreview} from "./height-edit-commands.js";
import {createHeightBrushCommitTrace, finishHeightBrushCommitTrace, measureHeightBrushCommitStage, recordHeightBrushCommitStage} from "./height-brush-performance.js";
import {getGlobalHeightChanges, getHeightBrushChanges, getHeightLineChanges, getHeightRangeTransformChanges, inspectGlobalHeightChanges, inspectHeightFillTarget, inspectHeightRangeTransform} from "./height-brush.js";
import {sampleHeightBrushSegment} from "./height-brush-cadence.js";
import {prewarmHeightCellSpatialIndex, prewarmPackBrushIndex, queryBrushCellsInRadius} from "./height-cell-spatial-index.js";
import {composeHeightCellSelection, createHeightCellSelectionFeather, createHeightCellSelectionSet, createHeightCellSelectionSnapshot, createHeightCursorRadiusSelection, restoreHeightCellSelectionSnapshot, transformHeightCellSelection} from "./height-cell-selection.js";
import {createHeightSelectionSmoothingPlan} from "./height-selection-smoothing.js";
import {captureClimatePopulation, restoreClimatePopulation} from "./climate-population-preservation.js";
import {getHeightTerrainTemplateChanges, heightTerrainTemplateLabel, heightTerrainTemplateUsesSeed, inspectHeightTerrainTemplate} from "./height-terrain-templates.js";
import {getHeightTerrainTemplateProgramChanges, heightTerrainTemplateProgramUsesSeed, inspectHeightTerrainTemplateProgram} from "./height-terrain-template-programs.js";
import {createRegenerationResult, HEIGHT_BASE_REBUILD_STEPS, HEIGHT_DOWNSTREAM_REBUILD_STEPS} from "./height-derived-rebuild.js";
import {buildSeafloorResetPlan, seafloorResetPreviewChanges} from "./seafloor-reset.js";
import {createRegenerateOceanCurrentsCommand, createRenameOceanCurrentCommand} from "./ocean-current-edit-commands.js";
import {assertOceanCurrentWorldIdentity, snapshotOceanCurrentWorldIdentity} from "../generator/ocean-current-world.js";
import {inspectOceanCurrentWorldRebuild, OCEAN_CURRENT_WORLD_REBUILD_ORDER} from "./ocean-current-world-rebuild.js";
import {oceanCurrentBounds} from "../renderer/ocean-current-layer.js";
import {createAddCustomLabelCommand, createDeleteLabelCommand, createMoveCustomLabelCommand, createRenameCustomLabelCommand, createRestoreGeneratedLabelCommand, createSetLabelNoteCommand, ensureLabelStore} from "./label-edit-commands.js";
import {createPatchLabelStyleCommand, createResetAllLabelStylesCommand, createResetLabelStyleCommand} from "./label-style-edit-commands.js";
import {LABEL_STYLE_TYPES, readLabelStyleOverride, resolveLabelStyle} from "./label-style-registry.js";
import {createPatchLabelLayoutCommand} from "./label-layout-edit-commands.js";
import {bindLabelPathEditor} from "../ui/label-path-editor.js";
import {readLabelLayoutOverride} from "./label-layout-registry.js";
import {createAddMarkerCommand, createDeleteMarkerCommand, createMoveMarkerCommand, createRegenerateResourceMarkersCommand, createSetMarkerNoteCommand, createSetMarkerVisualCommand} from "./marker-edit-commands.js";
import {createDeleteMeasurementCommand, createImportMeasurementsCommand, createRenameMeasurementCommand, createSaveMeasurementCommand, createUpdateMeasurementPointsCommand} from "./measurement-edit-commands.js";
import {measurementHighlightObject, measurementShapeClass} from "./measurement-highlights.js";
import {
  ensureMeasurementStore,
  findMeasurement,
  MEASUREMENT_DRAW_AREA,
  MEASUREMENT_DRAW_CURVE,
  MEASUREMENT_DRAW_ROUTE,
  MEASUREMENT_DRAW_RULER,
  measurementArea,
  measurementBounds,
  measurementDisplayPoints,
  measurementDistance,
  normalizeMeasurementCellStops
} from "./measurement-objects.js";
import {simplifyMeasurementPoints} from "./measurement-geometry.js";
import {findNearestRouteMeasurementPoint, MEASUREMENT_ROUTE_FIT_NONE, MEASUREMENT_ROUTE_FIT_ROADS, normalizeMeasurementRouteFit} from "./measurement-route-fit.js";
import {
  createClearMilitaryBattleEventsCommand,
  createImportMilitaryBattleEventsCommand,
  createMoveMilitaryStationCommand,
  createRecordMilitaryBattleEventCommand,
  createRegenerateMilitaryCommand,
  createRenameMilitaryRegimentCommand,
  createResolveBattleCommand,
  createSetMilitaryBaseCommand,
  createSetMilitaryManpowerCommand,
  createSetMilitaryRatiosCommand,
  createSetMilitaryStatusBatchCommand,
  createSetMilitaryStatusCommand,
  inspectBattle,
  MILITARY_RULE_ACTION
} from "./military-edit-commands.js";
import {compareMilitaryVariation, snapshotMilitaryVariation, syncMilitaryStateMirrors} from "./military-regeneration-variation.js";
import {createClearUserNamebasesCommand, createCopyBuiltinNamebaseCommand, createCreateUserNamebaseCommand, createDeleteUserNamebaseCommand, createImportNamebasesCommand, createRenameUserNamebaseCommand, createSetNamebaseBindingCommand, createUpdateUserNamebaseCommand, createUpdateUserNamebaseOptionsCommand, createUpdateUserNamebaseSourceCommand} from "./namebase-edit-commands.js";
import {createDeleteNoteCommand, createStandaloneNoteCommand} from "./note-edit-commands.js";
import {noteRenameTargetKind} from "./notes-rename-target.js";
import {createRescueOrphanNoteCommand} from "./orphan-note-commands.js";
import {createDeleteNotesBatchCommand, createImportNotesCommand, inspectNotesImport} from "./note-import.js";
import {applyMarketAssignmentPreview, buildMarketAssignmentChanges, createApplyMarketAssignmentCommand, createRebuildEconomyCommand, createSetGoodDisplayCommand, createSetMarketDisplayCommand, getMarketAssignmentBrushChanges, inspectMarketAssignment, MARKET_ASSIGNMENT_PREVIEW_EFFECTS, restoreMarketAssignmentPreview, suspendMarketPreview} from "./economy-edit-commands.js";
import {createMapArchiveInput} from "./map-archive-input.js";
import {createRenameNamedObjectsFromNamebaseCommand, createRenameObjectCommand, createSetObjectNoteCommand, createSetProvinceColorCommand, createSetStateCapitalCommand} from "./object-edit-commands.js";
import {describeObjectDetailsActions, OBJECT_DETAILS_EDIT_MODE} from "./object-details-actions.js";
import {createApplyFeaturePatchCommand, createDeleteLakeCommand, createExcavateLakeCommand, createRenameLakesFromNamebaseCommand, createSetLakeOutletCommand, inspectFeaturePatch, inspectLakeOutletChange} from "./lake-edit-commands.js";
import {createApplyFeatureTopologyCommand, FEATURE_TOPOLOGY_MODE, inspectFeatureTopology, rebuildFeatureTopology} from "./feature-topology-edit-commands.js";
import {applyProvinceBrushPreview, createAddProvinceAtCellCommand, createApplyProvinceBrushCommand, createDeleteProvinceCommand, indexProvinceBrushMembers, inspectProvinceCreation, PROVINCE_BRUSH_PREVIEW_EFFECTS} from "./province-edit-commands.js";
import {inspectProvincialCapitalReassessment} from "../generator/provincial-capitals.js";
import {createReassessProvincialCapitalsCommand} from "./provincial-capital-edit-commands.js";
import {
  createAddReligionCommand,
  createApplyReligionAssignmentCommand,
  createDeleteReligionCommand,
  createSetReligionColorCommand,
  createSetReligionParentCommand
} from "./religion-edit-commands.js";
import {SOCIAL_ASSIGNMENT_PREVIEW_EFFECTS} from "./social-ownership-edit-commands.js";
import {prepareSocialBrush} from "./social-brush-preparation.js";
import {packCellsByGrid} from "./grid-pack-index.js";
import {resolveObject} from "./object-resolver.js";
import {MAX_PERSISTENT_OBJECT_HIGHLIGHTS, isPersistentHighlightObjectKind, normalizePersistentHighlights, persistentHighlightKey, samePersistentHighlightMembership} from "./persistent-highlights.js";
import {createAddRiverCommand, createDeleteRiverCommand, createEditRiverControlPointsCommand, createRenameRiversFromNamebaseCommand, createSetRiverNoteCommand, createSetRiverWidthFactorCommand} from "./river-edit-commands.js";
import {createRiverWaypointSession} from "./river-waypoint-session.js";
import {bindRiverControlPointEditing} from "./river-control-point-drag.js";
import {createAddRouteCommand, createDeleteRouteCommand, createEditRouteCommand, createSetRouteNoteCommand} from "./route-edit-commands.js";
import {createDeleteBatchCommand, createDeleteConfirmationRequiredError, inspectDeleteImpact, requestDeleteConfirmation} from "./delete-impact.js";
import {
  assertExistingRuleInspection,
  EXISTING_RULE_ACTION,
  inspectExistingRuleAction,
  stripRuleInspectionMetadata
} from "./existing-rule-inspectors.js";
import {
  REMAINING_RULE_ACTION,
  inspectRemainingRuleAction
} from "./remaining-rule-inspectors.js";
import {
  NAMEBASE_RULE_ACTION,
  createBindNamebaseAndRenameCommand,
  createReplaceOrRemoveNamebaseCommand,
  inspectNamebaseRuleTransaction
} from "./namebase-rule-transactions.js";
import {createRuleInspectionResult, normalizeRuleInspectionInput} from "./rule-inspection-token.js";
import {inspectClimateDownstreamRebuild} from "./climate-downstream-rebuild.js";
import {CLIMATE_DOWNSTREAM_WORKER_TASK, getClimateDownstreamPatchPolicy} from "./climate-downstream-worker-task.js";
import {captureMapMutationSnapshot, executeMapSnapshotTransaction, restoreMapMutationSnapshot} from "./map-snapshot-transaction.js";
import {createDomainPatchCommand, createMapReplacementCommand} from "./domain-patch.js";
import {captureCommandMapReplicaWrites, captureCommandMapReplicaWritesAsync, createCommandMapReplicaPatch} from "./map-replica-command-patch.js";
import {createCommittedHistoryGuard, settleHistoryActionResult} from "./history-async-boundary.js";
import {getHeightDerivedPatchPolicy, HEIGHT_DERIVED_WORKER_TASK} from "./height-derived-worker-task.js";
import {editedHeightPatchPolicy, HEIGHT_VIEW_FIELDS} from "./edited-height-impact.js";
import {getRegenerationPatchPolicy, REGENERATION_WORKER_TASK, validateOceanCurrentRegenerationOutput} from "./regeneration-worker-task.js";
import {createWorkerTaskCoordinator} from "./worker-task-coordinator.js";
import {createLatestPrewarmScheduler} from "./latest-prewarm-scheduler.js";
import {createStagedWorkerSnapshot} from "./worker-snapshot.js";
import {OCEAN_CURRENT_WORLD_WORKER_TASK} from "./ocean-current-world-worker-task.js";
import {cachedGridStructureFingerprint, primeGridStructureFingerprint} from "../generator/grid-refinement.js";
import {assertGridRefinementAuthorized, inspectGridRefinement, inspectGridStructureWrite} from "./grid-topology-api.js";
import {
  fingerprintGridTopologyLocks,
  GRID_TOPOLOGY_WORKER_ACTION,
  GRID_TOPOLOGY_WORKER_TASK
} from "./grid-topology-worker-task.js";
import {
  fingerprintSocialExpansionSource,
  getSocialExpansionPatchPolicy,
  SOCIAL_EXPANSION_WORKER_TASK
} from "./social-expansion-worker-task.js";
import {
  ECONOMY_WORKER_TASK,
  getEconomyWorkerPatchPolicy
} from "./economy-worker-task.js";
import {
  fingerprintPopulationSourceAsync,
  getPopulationWorkerPatchPolicy,
  POPULATION_WORKER_TASK
} from "./population-worker-task.js";
import {
  assertRoutePathWorkerPlanAsync,
  ROUTE_PATH_WORKER_TASK
} from "./route-path-worker-task.js";
import {
  getMilitaryPolicyWorkerPatchPolicy,
  MILITARY_POLICY_WORKER_TASK
} from "./military-policy-worker-task.js";
import {SelectionStore} from "./selection-store.js";
import {decideSelectionPanelRoute, SELECTION_PANEL_BINDINGS, SELECTION_PANEL_ROUTE} from "./selection-panel-policy.js";
import {installKeyboardShortcuts} from "./keyboard-shortcuts.js";
import {applyStateBrushPreview, createAddStateAtCellCommand, createApplyStateBrushCommand, createStateBrushPreparation, createDeleteStateCommand, createRenameStatesFromNamebaseCommand, createSetStateColorCommand, createSetStateGovernmentCommand, createSetStateProvinceSuffixCommand, createSetStatesGovernmentBatchCommand, inspectStateCreation, STATE_BRUSH_PREVIEW_EFFECTS} from "./state-edit-commands.js";
import {issueCellInspectionToken, normalizeCellCreateInput, validateCellInspectionToken} from "./cell-inspection-token.js";
import {
  createEnsureProvinceAssignmentCommand,
  createMergeProvincesCommand,
  createMergeStatesCommand,
  createProvinceTransferCommand,
  createSplitProvinceCommand,
  createSplitStateCommand,
  createTerritoryTransferCommand,
  inspectPoliticalTransferTransaction,
  inspectProvinceTopologyTransaction,
  inspectStateMerge,
  inspectStateSplit,
  POLITICAL_TRANSFER_ACTION,
  PROVINCE_TOPOLOGY_ACTION,
  regenerateProvincesForStates,
  withScopedProvinceRegenerationOptions
} from "./state-topology-commands.js";
import {createAddZoneCommand, createDeleteZoneCommand, createSetZoneContextCommand, createSetZonePropertiesCommand, createSetZoneStyleCommand} from "./zone-edit-commands.js";
import {resolveZoneEffectsAtCell} from "./zone-types.js";
import {createClearRegenerationLocksCommand, createSetRegenerationLockCommand, createSetRegenerationLocksCommand} from "./regeneration-lock-commands.js";
import {assertRegenerationLockInspection, createRegenerationLockInspection, getRegenerationLockStatus, listRegenerationLocks, lockError, normalizeRegenerationLockReference, normalizeRegenerationLockReferences, regenerationLockFingerprint, regenerationLockObjectExists} from "./regeneration-locks.js";
import {
  allRegenerationObjectsLocked,
  assertLockedRegenerationSnapshots,
  captureLockedRegenerationObjects,
  hideRegenerationLocks,
  mergeLockedRiverFeatureSnapshots,
  regenerationLockConflict
} from "./regeneration-lock-protection.js";
import {captureRegenerationConstraintBundle, captureWorldLockVerifier} from "./regeneration-constraint-bundle.js";
import {worldConflictSummary} from "./world-merge-diagnostics.js";
import {createRegenerationLockPriorityBundle, restoreExplicitLockedSocialSnapshots} from "./regeneration-lock-priority.js";
import {normalizeRegenerationWorkingCopy} from "./regeneration-working-copy.js";
import {installRegenerationLockUiSession} from "./regeneration-lock-ui-session.js";
import {
  diplomacyRelationReferenceAtPoliticalPick,
  nearestOceanCurrentAtPoint
} from "./regeneration-lock-map-pick.js";
import {captureVisualThemeState, createSetUserVisualThemesCommand} from "./visual-theme-edit-commands.js";
import {mergePersistedUserVisualThemes, persistUserVisualThemes} from "./visual-theme-storage.js";
import {collectionAffected, objectAffected, systemAffected} from "./edit-command-effects.js";
import {subscribeGlobalConfigPreferences, syncEditorStateSnapshot} from "../ui/vue/state-bridge.js";
import {completeStartupLoading, failStartupLoading} from "../ui/startup-loading.js";
import {browserMapSaveLoadingMessage} from "../ui/map-storage-user-copy.js";
import {createRegenerationUserError, regenerationErrorMessage, regenerationLoadingMessage, regenerationLoadingState, regenerationResultMessage} from "../ui/regeneration-user-copy.js";
import {LABEL_TARGET_KIND, OBJECT_KIND, OBJECT_KIND_LABEL} from "./object-kinds.js";
import {reconcileSettlementPortTopology} from "./settlement-port-topology.js";
import ComputeWorker from "./compute-worker.js?worker";
import HeightmapExportWorker from "./heightmap-export-worker.js?worker";
import {GENERATION_WORKER_TASK} from "./generation-worker-task.js";
import {getWebglGeneratorHealthMonitor} from "./health-monitor.js";
import {createRuntimeOperationError, createRuntimeOperationManager} from "./runtime-operation.js";
import {createMapStatePublication} from "./map-state-publication.js";
import {prepareCultureNameChanges} from "./culture-related-names.js";
import {createLatestDisplayIntentQueue, isSupersededDisplayIntent} from "./display-intent-queue.js";
import {createDelayedOperationFeedback} from "./delayed-operation-feedback.js";
import {MapSaveState, installMapSaveStatus} from "./map-save-state.js";
import {installMapContentSearch} from "./map-content-search.js";
import {installPngPresets} from "./png-export-presets.js";
import {createCanvasToolModeManager} from "./canvas-tool-mode-manager.js";
import {beginDirectManipulationSession, cancelAllDirectManipulationSessions} from "./direct-manipulation-session.js";
import {BRUSH_RADIUS_ID, normalizeBrushRadius, normalizeSavedBrushRadii, normalizeSavedBrushStrengths, normalizeBrushStrength} from "./brush-radius-contract.js";
import {restoreCanvasToolStrokePreview} from "./canvas-tool-preview-rollback.js";
import {
  exportAllMapData,
  blobToBase64,
  exportFeatureGeoJsonData,
  exportHeightmapPngData,
  exportMeasurementsData,
  exportNamebasesData,
  exportNotesData,
  exportPngData,
  installConsoleApi,
  resolveGeoJsonRangeOptions
} from "./console-api.js";

const LOADING_MESSAGES = Object.freeze({
  request: "星图启明",
  generate: "山海初开",
  "map-import-read": "启封舆图",
  "map-import-decode": "辨读旧卷",
  "map-import-render": "山河归卷",
  "heightmap-read": "墨影探山",
  "heightmap-generate": "借影塑岳",
  "heightmap-render": "重理水陆",
  "panel-refresh": "诸域归册",
  "normalize-options": "校准天机",
  "random-grid": "分拨星种",
  "random-main": "点燃灵机",
  heightmap: "群山起脉",
  grid: "山海初开",
  features: "水陆分判",
  "random-climate": "候风听令",
  climate: "羲和布候",
  pack: "九州成图",
  rivers: "大禹治水",
  "biomes-population": "万物择居",
  "society-cultures": "百族生烟",
  "river-names": "洛书题水",
  "settlements-initial": "城郭初立",
  politics: "诸侯封疆",
  "settlements-finalize": "车马连城",
  markers: "灵藏点星",
  economy: "市井开张",
  "religions-finalize": "神祠归位",
  diplomacy: "纵横定盟",
  military: "六军列阵",
  zones: "秘境入册",
  palette: "丹青设色",
  summary: "太史校图",
  metadata: "封存星卷",
  "object-picking-index": "司南定物",
  "cell-visual-mesh": "灵纹铺地",
  "shore-cache": "沧海描岸",
  "state-boundaries": "列国划疆",
  "province-boundaries": "郡县分野",
  "political-meshes": "诸侯着色",
  "surface-vertices": "山川上卷",
  "line-vertices": "川道刻线",
  "route-screen-mesh": "车马入途",
  "river-screen-mesh": "百川归脉",
  "point-vertices": "星标入图",
  "gpu-upload": "星火入阵",
  labels: "题名山河",
  "overlay-draw": "题名山河",
  "fit-draw": "展开乾坤"
});
const STATE_TOPOLOGY_UI_HISTORY = new WeakMap();

const LOAD_TRACE_EVENT_NAME = "webgl-generator-load-stage";
const INITIAL_MAP_IMPORT_RENDER_LAYERS = Object.freeze(RENDER_PREPARATION_LAYERS.filter(layer => !["cell-visual", "gpu-shore-surface"].includes(layer)));
const LOAD_TRACE_DELAY_PARAMS = Object.freeze(["loadStepDelay", "debugLoadDelay", "loadTraceDelay"]);
const MAX_DEBUG_LOAD_DELAY_MS = 2000;
const BROWSER_STORAGE_SAVE_ERROR_TOAST_DURATION_MS = 6000;
const NAMEBASE_PREFERENCES_STORAGE_KEY = "webgl-generator-namebase-preferences-v1";
const CLIMATE_OPTION_KEYS = Object.freeze([
  "climateLatitudeMode",
  "climateLatitudeCenter",
  "climateLatitudeSpan",
  "climateMapSizePercent",
  "climateLatitudeRangePercent",
  "climateLongitudeRangePercent",
  "atmosphereDirection",
  "winds",
  "temperatureEquator",
  "temperatureNorthPole",
  "temperatureSouthPole",
  "precipitation"
]);
const REGENERATION_TRANSACTION_EFFECTS = Object.freeze({
  render: "draw",
  selection: "refresh",
  runtimeStats: true,
  pickPanel: true,
  derived: Object.freeze(["terrain-caches", "height-field", "cell-colors", "political-boundaries", "point-layers", "line-layers", "labels", "river-mesh", "route-mesh", "object-panels", "object-index"])
});
const ROUTE_REGENERATION_TRANSACTION_EFFECTS = Object.freeze({
  render: "draw",
  selection: "refresh",
  runtimeStats: true,
  pickPanel: true,
  derived: Object.freeze(["route-mesh", "route-picking", "object-panels"])
});
// 后台标签页的 rAF 可能被节流；导入安装仍逐段让出，但不再为每个短步骤空等 120ms。
const MAP_LOAD_YIELD_FALLBACK_MS = 24;
const RIVER_REGENERATION_TRANSACTION_EFFECTS = Object.freeze({
  render: "draw",
  selection: "refresh",
  runtimeStats: true,
  pickPanel: true,
  derived: Object.freeze(["river-mesh", "river-width-stats", "river-picking", "cell-colors", "point-layers", "object-panels"])
});
const CLIMATE_DERIVED_STALE_SYSTEMS = Object.freeze(["cities", "states", "provinces", "religions", "markers", "zones", "military", "economy", "diplomacy"]);
const FEATURE_TOPOLOGY_UI_HISTORY = new WeakMap();
const CONTROL_PANEL_CHILD_OPEN_HANDLERS = Object.freeze([
  "onOpenHeightPanel",
  "onOpenStatePanel",
  "onOpenGovernmentPanel",
  "onOpenProvincePanel",
  "onOpenCityPanel",
  "onOpenBiomePanel",
  "onOpenClimatePanel",
  "onOpenPopulationPanel",
  "onOpenEmblemPanel",
  "onOpenFeaturePanel",
  "onOpenCulturePanel",
  "onOpenReligionPanel",
  "onOpenDiplomacyPanel",
  "onOpenEconomyPanel",
  "onOpenMilitaryPanel",
  "onOpenRiverPanel",
  "onOpenOceanCurrentPanel",
  "onOpenLakePanel",
  "onOpenZonePanel",
  "onOpenRoutePanel",
  "onOpenMarkerPanel",
  "onOpenLabelNamingPanel",
  "onOpenNotesPanel",
  "onOpenMeasurementPanel",
  "onOpenNamebasePanel"
]);
export const CANVAS_TOOL_MODE = Object.freeze({
  HEIGHT_BRUSH: "height:brush",
  STATE_BRUSH: "state:brush",
  STATE_ADD: "state:add",
  STATE_DELETE: "state:delete",
  PROVINCE_BRUSH: "province:brush",
  PROVINCE_ADD: "province:add",
  PROVINCE_DELETE: "province:delete",
  CITY_ADD: "city:add",
  CITY_DELETE: "city:delete",
  CITY_MOVE: "city:move",
  CULTURE_ASSIGN: "culture:assign",
  RELIGION_ASSIGN: "religion:assign",
  CULTURE_CENTER: "culture:center",
  RELIGION_CENTER: "religion:center",
  BIOME_ASSIGN: "biome:assign",
  SUITABILITY_PAINT: "biome:suitability",
  MARKET_ASSIGN: "economy:market-assign",
  MEASUREMENT_DRAW: "measurement:draw",
  MARKER_ADD: "marker:add",
  MARKER_MOVE: "marker:move",
  ROUTE_DRAW: "route:draw",
  ROUTE_EDIT_WAYPOINT: "route:edit-waypoint",
  RIVER_ADD: "river:add",
  RIVER_EDIT_WAYPOINT: "river:edit-waypoint",
  LAKE_EXCAVATE: "lake:excavate",
  FEATURE_PATCH_SELECT: "feature:patch-select",
  FEATURE_TOPOLOGY_SELECT: "feature:topology-select",
  ZONE_ADD: "zone:add",
  NOTE_ADD: "note:add",
  REGENERATION_LOCK_SELECT: "regeneration-lock:select"
});
export const CANVAS_TOOL_MODE_IDS = Object.freeze(Object.values(CANVAS_TOOL_MODE));
function canvasToolModeFeedback(name, nextAction, category, cursor) {
  return Object.freeze({name, nextAction, category, cursor});
}

export const CANVAS_TOOL_MODE_FEEDBACK = Object.freeze({
  [CANVAS_TOOL_MODE.HEIGHT_BRUSH]: canvasToolModeFeedback("高度笔刷", "在地图上拖动以调整高度。", "brush", "none"),
  [CANVAS_TOOL_MODE.STATE_BRUSH]: canvasToolModeFeedback("国家归属笔刷", "在地图上拖动以调整国家归属。", "brush", "none"),
  [CANVAS_TOOL_MODE.STATE_ADD]: canvasToolModeFeedback("新增国家", "单击一块合法陆地以创建国家。", "one-shot", "crosshair"),
  [CANVAS_TOOL_MODE.STATE_DELETE]: canvasToolModeFeedback("删除国家", "单击要删除的国家。", "one-shot", "crosshair"),
  [CANVAS_TOOL_MODE.PROVINCE_BRUSH]: canvasToolModeFeedback("省份归属笔刷", "在地图上拖动以调整省份归属。", "brush", "none"),
  [CANVAS_TOOL_MODE.PROVINCE_ADD]: canvasToolModeFeedback("新增省份", "单击合法目标以创建省份。", "one-shot", "crosshair"),
  [CANVAS_TOOL_MODE.PROVINCE_DELETE]: canvasToolModeFeedback("删除省份", "单击要删除的省份。", "one-shot", "crosshair"),
  [CANVAS_TOOL_MODE.CITY_ADD]: canvasToolModeFeedback("新增城镇", "单击合法陆地以创建城镇。", "one-shot", "crosshair"),
  [CANVAS_TOOL_MODE.CITY_DELETE]: canvasToolModeFeedback("删除城镇", "单击要删除的城镇。", "one-shot", "crosshair"),
  [CANVAS_TOOL_MODE.CITY_MOVE]: canvasToolModeFeedback("移动城镇", "拖动橙色圆环，点击别处退出。", "move", "grab"),
  [CANVAS_TOOL_MODE.CULTURE_ASSIGN]: canvasToolModeFeedback("文化归属笔刷", "在地图上拖动以调整文化归属。", "brush", "none"),
  [CANVAS_TOOL_MODE.RELIGION_ASSIGN]: canvasToolModeFeedback("宗教归属笔刷", "在地图上拖动以调整宗教归属。", "brush", "none"),
  [CANVAS_TOOL_MODE.CULTURE_CENTER]: canvasToolModeFeedback("拾取文化中心", "单击要设为文化中心的位置。", "pick", "cell"),
  [CANVAS_TOOL_MODE.RELIGION_CENTER]: canvasToolModeFeedback("拾取宗教中心", "单击要设为宗教中心的位置。", "pick", "cell"),
  [CANVAS_TOOL_MODE.BIOME_ASSIGN]: canvasToolModeFeedback("生物群系归属笔刷", "在地图上拖动以调整生物群系。", "brush", "none"),
  [CANVAS_TOOL_MODE.SUITABILITY_PAINT]: canvasToolModeFeedback("适居度笔刷", "在地图上拖动以调整适居度。", "brush", "none"),
  [CANVAS_TOOL_MODE.MARKET_ASSIGN]: canvasToolModeFeedback("市场归属笔刷", "在地图上拖动选择归属，随后在面板应用。", "brush", "none"),
  [CANVAS_TOOL_MODE.MEASUREMENT_DRAW]: canvasToolModeFeedback("测量绘制", "在地图上点击或拖动以采集测量点。", "persistent", "crosshair"),
  [CANVAS_TOOL_MODE.MARKER_ADD]: canvasToolModeFeedback("新增标记", "单击合法位置以放置标记。", "one-shot", "crosshair"),
  [CANVAS_TOOL_MODE.MARKER_MOVE]: canvasToolModeFeedback("移动标记", "单击新的合法位置以移动标记。", "move", "grab"),
  [CANVAS_TOOL_MODE.ROUTE_DRAW]: canvasToolModeFeedback("绘制路线", "依次单击路线起点和终点，成功创建后退出。", "one-shot", "crosshair"),
  [CANVAS_TOOL_MODE.ROUTE_EDIT_WAYPOINT]: canvasToolModeFeedback("拾取路线途经点", "单击新的途经位置。", "pick", "cell"),
  [CANVAS_TOOL_MODE.RIVER_ADD]: canvasToolModeFeedback("新增河流", "单击合法河源位置。", "one-shot", "crosshair"),
  [CANVAS_TOOL_MODE.RIVER_EDIT_WAYPOINT]: canvasToolModeFeedback("调整河道曲线", "单击加点，拖动调整，双击删除。", "pick", "crosshair"),
  [CANVAS_TOOL_MODE.LAKE_EXCAVATE]: canvasToolModeFeedback("开挖湖泊", "单击开挖中心位置。", "one-shot", "crosshair"),
  [CANVAS_TOOL_MODE.FEATURE_PATCH_SELECT]: canvasToolModeFeedback("拾取水陆修正区域", "单击局部水陆修正的中心。", "pick", "cell"),
  [CANVAS_TOOL_MODE.FEATURE_TOPOLOGY_SELECT]: canvasToolModeFeedback("选择海岸编辑区域", "逐次单击地图区域以组成持续选区。", "persistent", "cell"),
  [CANVAS_TOOL_MODE.ZONE_ADD]: canvasToolModeFeedback("新增地区", "单击地区中心位置。", "one-shot", "crosshair"),
  [CANVAS_TOOL_MODE.NOTE_ADD]: canvasToolModeFeedback("新增备注", "单击合法位置以放置独立备注。", "one-shot", "crosshair"),
  [CANVAS_TOOL_MODE.REGENERATION_LOCK_SELECT]: canvasToolModeFeedback("选择重生成锁对象", "逐次单击同类对象以加入或移出选区。", "persistent", "cell")
});

const canvasToolFeedbackIds = Object.keys(CANVAS_TOOL_MODE_FEEDBACK);
const missingCanvasToolFeedbackIds = CANVAS_TOOL_MODE_IDS.filter(modeId => !canvasToolFeedbackIds.includes(modeId));
const extraCanvasToolFeedbackIds = canvasToolFeedbackIds.filter(modeId => !CANVAS_TOOL_MODE_IDS.includes(modeId));
if (missingCanvasToolFeedbackIds.length || extraCanvasToolFeedbackIds.length) {
  throw new Error(`画布模式提示契约与模式分母不一致：missing=${missingCanvasToolFeedbackIds.join(",")} extra=${extraCanvasToolFeedbackIds.join(",")}`);
}
export async function createGeneratorApp(documentRef, {healthMonitor = getWebglGeneratorHealthMonitor(documentRef)} = {}) {
  const canvas = documentRef.getElementById("map-canvas");
  const panelManager = new PanelManager(documentRef, documentRef.querySelector(".map-stage"), {readHistory: () => editHistory.getStats()});
  const mapRevision = new MapRevisionTracker();
  let state = null;
  const mapPublication = createMapStatePublication({
    readCurrent: () => ({map: state.map, revision: mapRevision.getCoreSnapshot()}),
    canPublish: () => !state?.runtimeOperationSnapshot?.busy && !state?.workerAtomicCommitGuard,
    onError: error => healthMonitor?.record?.("map-state-projection-failed", {message: error?.message || String(error)}, "warning")
  });
  const previewListObject = object => {
    const renderer = state?.renderer;
    const outline = renderer?.previewListObject(object);
    if (!outline) return;
    const revision = mapRevision.mapRevision;
    return {remove: outline.remove, isCurrent: () => renderer.listHoverOutline === outline && mapRevision.mapRevision === revision};
  };
  const saveState = new MapSaveState({
    getIdentity: () => state?.map ? mapRevision.getSnapshot().mapIdentity : null,
    getPresentation: () => {
      const theme = currentVisualThemeId(documentRef);
      return {options: state?.options || {}, units: normalizeUnitPreferences(readControlPreferences(documentRef).units), brushRadii: state?.brushRadii || {}, brushStrengths: state?.brushStrengths || {}, theme,
        themeDocument: isUserVisualTheme(theme) ? exportVisualThemeDocument(theme) : null};
    }
  });
  const editHistory = new EditHistory({
    onMutation: (mutation, context) => {
      if (mutation.command?.domain !== "suitability") invalidateSuitabilityStats(state?.map);
      saveState.mutation(mutation);
      const before = mapRevision.getCoreSnapshot();
      const after = mapRevision.advance();
      mapPublication.record(mutation, before, mapRevision.getCoreSnapshot(), context?.panelProjection);
      queueCommandMapReplicaPatch(state, mutation, before, after, {
        includeCompute: !state?.workerSessionMutationGuard
      });
    },
    onSnapshot: () => ({...mapRevision.createSnapshot(), saveContent: saveState.snapshot()}),
    onRestore: snapshot => {
      invalidateSuitabilityStats(state?.map);
      mapRevision.restoreSnapshot(snapshot);
      mapPublication.restore(mapRevision.getCoreSnapshot());
      saveState.restorePosition(snapshot?.saveContent);
    }
  });
  state = {
    mapPublication,
    options: {...DEFAULT_OPTIONS},
    brushRadii: normalizeSavedBrushRadii(),
    brushStrengths: normalizeSavedBrushStrengths(),
    map: null,
    mapReplicaPatchQueue: Promise.resolve(),
    workerSessionMutationGuard: false,
    workerAtomicCommitGuard: false,
    pick: null,
    get selection() { return this.selectionStore?.selection ?? null; },
    get editingObject() { return this.selectionStore?.editingObject ?? null; },
    editHistory,
    mapRevision,
    saveState,
    notesDomain: null,
    markersDomain: null,
    editRefreshScheduler: null,
    brushCursorPreview: null,
    heightEdit: {
      activeStroke: null,
      lineStart: null,
      fillHoverCell: null,
      fillPreview: null,
      strokeSeed: 0,
      brushFrame: 0,
      summaryPending: false,
      globalToolSeed: 0,
      terrainTemplateSeed: 0,
      seafloorResetSeed: 0,
      terrainSelection: null,
      terrainSelectionSaved: null,
      terrainSelectionFeather: 0,
      terrainSelectionBox: null,
      terrainSelectionPoint: null,
      terrainSelectionPaintPending: null,
      terrainSelectionPaint: null,
      selectionPaintFrame: 0,
      pendingSelectionPaintPointer: null,
      lastAffected: 0,
      lastHeight: "none",
      lastDelta: "none",
      lastNotice: "",
      activeCommitTrace: null,
      lastCommitPerformance: null,
      lastCacheWarmup: null
    },
    stateEdit: {
      activeStroke: null,
      addMode: false,
      deleteMode: false,
      lastAffected: 0,
      sourceStateId: null,
      lastPointer: null
    },
    provinceEdit: {
      activeStroke: null,
      addMode: false,
      deleteMode: false,
      lastAffected: 0,
      sourceProvinceId: null,
      lastPointer: null
    },
    cultureEdit: {activeStroke: null, lastAffected: 0},
    religionEdit: {activeStroke: null, lastAffected: 0},
    biomeEdit: {activeStroke: null, lastAffected: 0, preview: null},
    suitabilityEdit: {activeStroke: null, lastAffected: 0, preview: null},
    economyEdit: {activeStroke: null, originals: new Map(), preview: null},
    cityEdit: {
      addMode: false,
      deleteMode: false,
      moveMode: false,
      moveCityId: null,
      activeDrag: null,
      dragController: null,
      movePreview: null,
      movePending: false,
      moveCommit: null,
      movePerformanceSamples: [],
      lastCommitPerformance: null,
      lastMoveError: null,
      populationRefreshToken: 0,
      populationRefreshHandle: null,
      populationRefreshPerformanceSamples: [],
      selectionPerformanceSamples: [],
      lastCreatedCityId: null
    },
    markerEdit: {
      mode: null,
      type: "mines",
      markerId: null,
      lastPackCell: null
    },
    routeCreate: {active: false, type: "road", startPackCell: null},
    routeEdit: {waypointRouteId: null},
    riverCreate: {active: false},
    riverEdit: {waypointRiverId: null, waypointDraft: null, session: null},
    lakeCreate: {active: false, radius: 0},
    featurePatch: {active: false, draft: null},
    featureTopology: {active: false},
    zoneCreate: {active: false, type: "Disaster", radius: 1},
    noteCreate: {active: false},
    customLabelDrag: null,
    pendingCustomLabelPlacement: null,
    measurement: {
      active: false,
      points: [],
      pointer: null,
      drag: null,
      routeFit: MEASUREMENT_ROUTE_FIT_NONE,
      drawMode: MEASUREMENT_DRAW_AREA,
      closed: true,
      smooth: false,
      sampling: {mode: "click", minDistancePx: 4, simplifyTolerance: 0, rawPointCount: 0, segmentsPerSpan: 6},
      notice: "",
      editingMeasurementId: null
    },
    lastEditRefresh: null,
    lastHistoryPerformance: null,
    lastMapImportDiagnostic: null,
    selectionStore: null,
    renderer: null,
    panelManager,
    pendingGenerateId: 0,
    pendingGenerateRequestId: 0,
    pendingMapAdoptionBindingOwner: null,
    lastMapAdoptionBindingReceipt: null,
    heightmapImportId: 0,
    healthMonitor,
    runtimeOperation: null,
    runtimeOperationSnapshot: null,
    mapWorkerCoordinator: null,
    workerTaskCoordinator: null,
    renderTaskCoordinator: null,
    prewarmedComputeWorkers: [],
    computeWorkerPrewarmHandle: null,
    viewPrewarmScheduler: null,
    viewPrewarmStats: null,
    operationFeedback: null,
    canvasToolModes: createCanvasToolModeManager({declaredModeIds: CANVAS_TOOL_MODE_IDS}),
    lazyPanelPreloadScheduled: false,
    panels: {}
  };
  let selectionStore = null;
  let runtimeActions = null;
  // 紧接驱动预热，以最终显示尺寸取得画布。面板就绪后才安装绘制资源并发布渲染器。
  const renderer = new PlaceholderMapRenderer(canvas, viewChange => {
    if (state.map) {
      if (viewChange?.phase !== "preview") {
        if (viewChange?.phase === "worker-render-context") {
          syncLayerGroupControls(documentRef, state.renderer?.getStats?.()?.layerVisibility || state.renderer?.layerVisibility || {});
          updatePickPanel(documentRef, state);
        }
        updateRuntimePanel(documentRef, state);
        updateMeasurementOverlay(state, documentRef);
      }
      state.brushCursorPreview?.refresh();
    }
  }, pick => {
    if (!state.renderer) return;
    state.pick = pick;
    updatePickPanel(documentRef, state);
    updateEditingInteractionLock(state, documentRef);
  }, selection => {
    if (!state.renderer) return;
    if (state.canvasToolModes.isActive(CANVAS_TOOL_MODE.RIVER_EDIT_WAYPOINT)) return;
    if (queueSelectionDuringCommit(state, selection)) return;
    selectionStore.setSelection(selection);
  }, {deferWebGlResources: true});
  await new Promise(resolve => setTimeout(resolve, 0));
  mapPublication.subscribe(["*"], event => {
    panelManager.refreshOpenHistoryActions();
    if (event.replaced) return;
    const changes = event.changes.filter(change => change.panelProjection);
    if (changes.some(change => change.panelProjection.full)) {
      refreshPanelsForEdit(state, {derived: ["object-panels"]});
      return;
    }
    for (const change of changes) refreshPanelsForEdit(state, change);
  });
  mapPublication.subscribe(["route-mesh", "river-mesh", "city-relocation", "object-index", "regeneration", "regeneration-locks"], event => {
    if (event.replaced) return;
    if (event.changes.some(({domain, effects}) => (effects?.derived?.includes("river-picking") && !effects.derived.includes("route-mesh")) ||
      (domain === OBJECT_KIND.RIVER && effects?.derived?.includes("river-mesh") && effects.derived.includes("object-index")) ||
      (domain === "regeneration-locks" && effects?.affected?.some(({kind}) => kind === OBJECT_KIND.RIVER)))) {
      state.renderer?.refreshRouteRiverPaths();
    }
    if (event.changes.some(({domain, effects}) =>
      domain === "regeneration" || effects?.derived?.some(tag => tag === "route-mesh" || tag === "river-mesh" || tag === "city-relocation")
      || effects?.derived?.includes("object-index") && effects?.affected?.some(({kind}) => kind === OBJECT_KIND.CITY))) {
      state.renderer?.invalidateHeightShoreProtection();
    }
  });
  // 城市表格可能在启动空闲期间提前挂载，所有列表订阅前必须已有同一个锁定会话。
  state.regenerationLockUiSession = installRegenerationLockUiSession(documentRef, {
    getMap: () => state.map,
    setLock: (reference, locked) => runtimeActions.regenerationLocks.set(reference, locked),
    setLocks: (references, locked) => runtimeActions.regenerationLocks.setMany(references, locked),
    startMapSelection: context => enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.REGENERATION_LOCK_SELECT, context),
    stopMapSelection: reason => cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.REGENERATION_LOCK_SELECT, reason),
    updateHighlights: (references, {active}) => updateRegenerationLockSelectionHighlights(state, references, active)
  });
  const refreshBrushCursor = () => state.brushCursorPreview?.refresh();
  const saveBrushSetting = (group, id, value) => {
    if (state[group][id] === value) return;
    state[group] = {...state[group], [id]: value};
    if (state.map) state.map.display = {...state.map.display, [group]: state[group]};
    saveState.invalidate();
  };
  const saveBrushRadius = (id, radius) => {
    saveBrushSetting("brushRadii", id, normalizeBrushRadius(id, radius));
    if (id === BRUSH_RADIUS_ID.HEIGHT_SELECTION && state.heightEdit.terrainSelectionPaintPending) {
      state.heightEdit.terrainSelectionPaintPending.request.radius = state.brushRadii[id];
    }
    refreshBrushCursor();
  };
  const generationPanel = createGenerationPanel(documentRef, panelManager);
  state.panels.generation = generationPanel;
  await generationPanel.ready;
  state.panels.development = createDevelopmentPanel(documentRef, panelManager, () => {
    state.provinceBrushDiagnosticsPending = false;
    updateRuntimePanel(documentRef, state);
  });
  const mapHistoryActions = {
    getHistory: () => state.editHistory.getStats(),
    onUndo: () => executeHistoryCommand(state, documentRef, "undo"),
    onRedo: () => executeHistoryCommand(state, documentRef, "redo")
  };
  state.panels.climate = createClimatePanel(documentRef, panelManager, {
    historyActions: mapHistoryActions,
    onInspectDownstreamRebuild: options => runtimeActions.climate.inspectDownstreamRebuild(options),
    onApplyDownstreamRebuild: options => runtimeActions.climate.applyDownstreamRebuild(options)
  });
  state.panels.biome = createBiomePanel(documentRef, panelManager, {
    onBrushRadiusChange: saveBrushRadius,
    onAssignmentActive: active => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.BIOME_ASSIGN);
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.BIOME_ASSIGN, "panel-toggle");
    },
    onSuitabilityActive: active => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.SUITABILITY_PAINT);
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.SUITABILITY_PAINT, "panel-toggle");
    },
    onUndo: () => executeHistoryCommand(state, documentRef, "undo"),
    onRedo: () => executeHistoryCommand(state, documentRef, "redo")
  });
  state.panels.population = createPopulationPanel(documentRef, panelManager, {
    onInspectAdjustment: (target, editOptions = {}) => runtimeActions.edit.population.inspectAdjustment(target, editOptions),
    onApplyAdjustment: (target, editOptions = {}) => runtimeActions.edit.population.applyAdjustment(target, editOptions),
    onInspectTransfer: (source, target, editOptions = {}) => runtimeActions.edit.population.inspectTransfer(source, target, editOptions),
    onApplyTransfer: (source, target, editOptions = {}) => runtimeActions.edit.population.transfer(source, target, editOptions),
    onUndo: () => executeHistoryCommand(state, documentRef, "undo"),
    onRedo: () => executeHistoryCommand(state, documentRef, "redo")
  });
  state.panels.emblem = createEmblemPanel(documentRef, panelManager);
  state.panels.feature = createFeaturePanel(documentRef, panelManager, {
    historyActions: mapHistoryActions,
    onSelect: row => {
      const object = resolveObject(state.map, {kind: OBJECT_KIND.FEATURE, id: row?.id});
      if (object) selectFromPanel("feature-panel", object);
    },
    onTopologyDraftChange: draft => {
      if (state.featureTopology.active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.FEATURE_TOPOLOGY_SELECT, draft);
    },
    onTopologySelectMode: (active, draft) => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.FEATURE_TOPOLOGY_SELECT, draft || {});
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.FEATURE_TOPOLOGY_SELECT, "panel-toggle");
    },
    onTopologyInspect: options => state.runtimeActions.edit.features.inspectTopology(options),
    onTopologyApply: options => state.runtimeActions.edit.features.applyTopology(options),
    onTopologyClear: () => clearFeatureTopologyPreview(state),
    onTopologyCancel: () => cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.FEATURE_TOPOLOGY_SELECT, "edit-cancel"),
    onClose: () => cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.FEATURE_TOPOLOGY_SELECT, "panel-close")
  });
  let heightPanel = null;
  let statePanel = null;
  let governmentPanel = null;
  let provincePanel = null;
  let cityPanel = null;
  let culturePanel = null;
  let religionPanel = null;
  let diplomacyPanel = null;
  let economyPanel = null;
  let militaryPanel = null;
  let riverPanel = null;
  let oceanCurrentPanel = null;
  let lakePanel = null;
  let routePanel = null;
  let zonePanel = null;
  let markerPanel = null;
  let labelNamingPanel = null;
  let namebasePanel = null;
  let notesPanel = null;
  let measurementPanel = null;
  let suppressNextRiverPanelOpen = false;
  const selectFromPanel = (panelId, object) => {
    if (queueSelectionDuringCommit(state, {object}, panelId)) return;
    selectionStore.setSelection({object}, {sourcePanelId: panelId});
  };
  const locateAndSelectObject = (panelId, object, {afterSelect = null, locate = null, sourcePanelId = panelId} = {}) => {
    const located = object ? (locate ? locate(object) : state.renderer.locateObject(object)) : false;
    if (located) {
      if (sourcePanelId) selectFromPanel(sourcePanelId, object);
      else if (!queueSelectionDuringCommit(state, {object})) selectionStore.setSelection({object});
      afterSelect?.(object);
    } else {
      const kindLabel = OBJECT_KIND_LABEL[object?.kind] || "对象";
      const objectLabel = object?.name || object?.fullName || object?.id;
      setFileOperationStatus(documentRef, `无法定位${kindLabel}${objectLabel === undefined ? "" : `“${objectLabel}”`}：对象不存在、已删除或已成为孤儿。`);
    }
    refreshRuntimeAndPickPanels(documentRef, state);
    return located;
  };
  state.locateAndSelectObject = locateAndSelectObject;
  const startObjectEditing = (object, {select = true, afterStart = null} = {}) => {
    if (!object) return false;
    selectionStore.startEditing(object, {select});
    afterStart?.(object);
    updateEditingInteractionLock(state, documentRef);
    updateRuntimePanel(documentRef, state);
    return true;
  };
  const stopObjectEditing = ({afterStop = null, ifKind = null} = {}) => {
    if (ifKind && state.editingObject?.kind !== ifKind) return false;
    selectionStore.stopEditing();
    afterStop?.();
    updateEditingInteractionLock(state, documentRef);
    updateRuntimePanel(documentRef, state);
    return true;
  };
  const toggleObjectEditing = (object, options = {}) => {
    const sameObject = object && state.editingObject?.kind === object.kind && sameObjectId(state.editingObject.id, object.id);
    if (sameObject) return stopObjectEditing({afterStop: options.afterStop});
    return startObjectEditing(object, options);
  };
  state.startObjectEditing = startObjectEditing;
  state.stopObjectEditing = stopObjectEditing;
  state.toggleObjectEditing = toggleObjectEditing;
  const openSelectionAwarePanel = options => openSelectionAwarePanelForState(state, options);
  state.openSelectionAwarePanel = openSelectionAwarePanel;
  function changeCityPopulation(cityId, population) {
    if (state.runtimeOperationSnapshot?.busy || state.workerAtomicCommitGuard) return {executed: false, message: "当前还有操作正在进行，请稍后再试。"};
    const command = createSetCityPopulationCommand(cityId, population);
    const execution = executeEditCommand(state, documentRef, command, {context: {map: state.map}, throwOnError: false});
    updateEditingInteractionLock(state, documentRef);
    return execution.error ? {...execution, message: "人口更新失败，请重新选择城市后重试。"} : execution;
  }
  const objectDetailsPanel = createObjectDetailsPanel(documentRef, panelManager, {
    onPopulationChange: changeCityPopulation,
    onEdit: object => {
      const action = describeObjectDetailsActions(object).edit;
      if (action?.mode === OBJECT_DETAILS_EDIT_MODE.INLINE_NAME) startObjectEditing(object, {select: false});
      else if (action?.mode === OBJECT_DETAILS_EDIT_MODE.DOMAIN_PANEL) openObjectEditorFromDetails(state, documentRef, object);
    },
    onCancelEdit: () => {
      stopObjectEditing();
    },
    onLocate: object => {
      locateObjectFromDetails(state, documentRef, object, locateAndSelectObject);
    },
    onOpenCityPanel: () => {
      openSelectionAwarePanel({
        kind: OBJECT_KIND.CITY,
        beforeOpen: object => state.panels.city.setSelectedCityId(object.id),
        open: () => state.panels.city.open(state.map, state.selection, state.editHistory.getStats())
      });
    },
    onRename: (object, name) => {
      const context = {map: state.map};
      const command = createRenameObjectCommand(object, name);
      const execute = () => executeEditCommand(state, documentRef, command, {context});
      if (object?.kind === OBJECT_KIND.NOTE) executeNotesDomainCommand(state, "notes.set", command, execute, "ui");
      else execute();
      updateEditingInteractionLock(state, documentRef);
    },
    onRenameFromNamebase: object => renameSelectedObjectFromNamebase(state, documentRef, object)
  });
  state.panels.objectDetails = objectDetailsPanel;
  heightPanel = createHeightPanel(documentRef, panelManager, HeightPanelComponent, {
    onBrushRadiusChange: saveBrushRadius,
    onBrushStrengthChange: (key, value) => saveBrushSetting("brushStrengths", key, normalizeBrushStrength(key, value)),
    onActiveChange: active => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.HEIGHT_BRUSH);
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.HEIGHT_BRUSH, "panel-toggle");
      updatePickPanel(documentRef, state);
    },
    onActionChange: action => {
      cancelHeightLine(state, documentRef);
      state.heightEdit.lastNotice = action === "line" ? "单击地图选择线段起点。" : "";
      updateHeightPanel(state);
      state.brushCursorPreview?.scheduleRefresh();
    },
    onUndo: () => {
      cancelHeightLine(state, documentRef);
      return executeHistoryCommand(state, documentRef, "undo", {
        afterRefresh: () => updateHeightPanel(state)
      });
    },
    onRedo: () => {
      cancelHeightLine(state, documentRef);
      return executeHistoryCommand(state, documentRef, "redo", {
        afterRefresh: () => updateHeightPanel(state)
      });
    },
    onGlobalToolPreview: action => {
      cancelHeightLine(state, documentRef);
      const scope = heightPanel.getBrush().scope;
      const seed = action === "disrupt" ? state.heightEdit.globalToolSeed + 1 : 0;
      const allowedCells = heightToolAllowedCells(state);
      const preview = runtimeActions.edit.height.inspectGlobalTransform({action, scope, seed, allowedCells, _includeAllChanges: true});
      const rendererPreview = preview.valid ? state.renderer?.setHeightTransformPreview?.(preview.changes) || null : null;
      heightPanel.updateGlobalToolPreview({...preview, rendererPreview});
      updateEditingInteractionLock(state, documentRef);
      return preview;
    },
    onGlobalToolApply: () => {
      const reserved = heightPanel.getGlobalToolPreview();
      cancelHeightLine(state, documentRef);
      if (!reserved?.valid) {
        state.heightEdit.lastAffected = 0;
        state.heightEdit.lastHeight = "none";
        state.heightEdit.lastDelta = "none";
        state.heightEdit.lastNotice = "请先生成有效的全局工具预览。";
        updateHeightPanel(state);
        return false;
      }
      const scope = heightPanel.getBrush().scope;
      const options = {action: reserved.action, scope, seed: reserved.seed, allowedCells: heightToolAllowedCells(state), inspectionToken: reserved.inspectionToken};
      const result = runtimeActions.edit.height.applyGlobalTransform(options);
      if (!result.executed) {
        state.heightEdit.lastAffected = 0;
        state.heightEdit.lastHeight = "none";
        state.heightEdit.lastDelta = "none";
        state.heightEdit.lastNotice = result.notice;
        updateHeightPanel(state);
        return false;
      }
      state.heightEdit.lastNotice = `已${reserved.action === "smooth" ? "全局平滑" : "全局扰动"} ${reserved.changeCount} cells。`;
      updateHeightPanel(state);
      updateEditingInteractionLock(state, documentRef);
      return result.executed;
    },
    onPreviewCancel: () => {
      clearHeightTransformPreview(state);
      updateHeightPanel(state);
      updateEditingInteractionLock(state, documentRef);
    },
    onTerrainTemplatePreview: () => {
      cancelHeightLine(state, documentRef);
      const template = heightPanel.getTerrainTemplate();
      const options = {
        ...template,
        scope: heightPanel.getBrush().scope,
        seed: heightTerrainTemplateUsesSeed(template.templateId) ? state.heightEdit.terrainTemplateSeed + 1 : 0,
        allowedCells: heightTemplateAllowedCells(state)
      };
      const preview = runtimeActions.edit.height.inspectTerrainTemplate({...options, _includeAllChanges: true});
      const rendererPreview = preview.valid ? state.renderer?.setHeightTransformPreview?.(preview.changes) || null : null;
      heightPanel.updateTerrainTemplatePreview({...preview, rendererPreview});
      updateEditingInteractionLock(state, documentRef);
      return preview;
    },
    onTerrainTemplateApply: () => {
      const reserved = heightPanel.getTerrainTemplatePreview();
      cancelHeightLine(state, documentRef);
      if (!reserved?.valid) {
        state.heightEdit.lastAffected = 0;
        state.heightEdit.lastHeight = "none";
        state.heightEdit.lastDelta = "none";
        state.heightEdit.lastNotice = "请先生成有效的地形模板预览。";
        updateHeightPanel(state);
        return false;
      }
      const options = {
        templateId: reserved.templateId,
        intensity: reserved.intensity,
        targetHeight: reserved.targetHeight,
        terraceStep: reserved.terraceStep,
        amplitude: reserved.amplitude,
        seed: reserved.seed,
        scope: reserved.scope,
        allowedCells: heightTemplateAllowedCells(state),
        inspectionToken: reserved.inspectionToken
      };
      const result = runtimeActions.edit.height.applyTerrainTemplate(options);
      if (!result.executed) {
        state.heightEdit.lastAffected = 0;
        state.heightEdit.lastHeight = "none";
        state.heightEdit.lastDelta = "none";
        state.heightEdit.lastNotice = result.notice;
        updateHeightPanel(state);
        return false;
      }
      const label = heightTerrainTemplateLabel(options.templateId);
      state.heightEdit.lastNotice = `已应用${label} ${reserved.changeCount} cells。`;
      updateHeightPanel(state);
      updateEditingInteractionLock(state, documentRef);
      return result.executed;
    },
    onTerrainTemplateChange: () => {
      clearHeightTransformPreview(state);
      updateEditingInteractionLock(state, documentRef);
    },
    onTerrainProgramPreview: () => {
      cancelHeightLine(state, documentRef);
      const program = heightPanel.getTerrainProgram();
      const options = {
        scope: heightPanel.getBrush().scope,
        seed: heightTerrainTemplateProgramUsesSeed(program) ? state.heightEdit.terrainTemplateSeed + 1 : 0,
        allowedCells: heightTemplateAllowedCells(state)
      };
      const preview = runtimeActions.edit.height.inspectTerrainProgram(program, {...options, _includeAllChanges: true});
      const rendererPreview = preview.valid ? state.renderer?.setHeightTransformPreview?.(preview.changes) || null : null;
      heightPanel.updateTerrainProgramPreview({...preview, program, rendererPreview});
      updateEditingInteractionLock(state, documentRef);
      return preview;
    },
    onTerrainProgramApply: () => {
      const reserved = heightPanel.getTerrainProgramPreview();
      cancelHeightLine(state, documentRef);
      if (!reserved?.valid || !reserved.program) {
        state.heightEdit.lastAffected = 0;
        state.heightEdit.lastHeight = "none";
        state.heightEdit.lastDelta = "none";
        state.heightEdit.lastNotice = "请先生成有效的多步骤模板预览。";
        updateHeightPanel(state);
        return false;
      }
      const options = {
        scope: reserved.scope,
        seed: reserved.seed,
        allowedCells: heightTemplateAllowedCells(state),
        inspectionToken: reserved.inspectionToken
      };
      const result = runtimeActions.edit.height.applyTerrainProgram(reserved.program, options);
      if (!result.executed) {
        state.heightEdit.lastAffected = 0;
        state.heightEdit.lastHeight = "none";
        state.heightEdit.lastDelta = "none";
        state.heightEdit.lastNotice = result.notice || "地图或选区已变化，请重新预览多步骤模板。";
        clearHeightTransformPreview(state);
        heightPanel.updateTerrainProgramPreview(result);
        updateHeightPanel(state);
        return false;
      }
      state.heightEdit.lastNotice = `已应用${reserved.program.name} ${reserved.changeCount} cells / ${reserved.program.steps.length} 步。`;
      if (result.executed) clearHeightTransformPreview(state);
      updateHeightPanel(state);
      updateEditingInteractionLock(state, documentRef);
      return result.executed;
    },
    onConditionalTransformPreview: () => {
      const options = {...heightPanel.getConditionalTransform(), allowedCells: heightToolAllowedCells(state)};
      cancelHeightLine(state, documentRef);
      const preview = runtimeActions.edit.height.inspectRangeTransform({...options, _includeAllChanges: true});
      const rendererPreview = preview.valid ? state.renderer?.setHeightTransformPreview?.(preview.changes) || null : null;
      heightPanel.updateConditionalTransformPreview({...preview, rendererPreview});
      updateEditingInteractionLock(state, documentRef);
      return preview;
    },
    onConditionalTransformApply: () => {
      const options = {...heightPanel.getConditionalTransform(), allowedCells: heightToolAllowedCells(state)};
      cancelHeightLine(state, documentRef);
      const reserved = heightPanel.getConditionalTransformSnapshot?.().preview;
      const result = runtimeActions.edit.height.applyRangeTransform({...options, inspectionToken: reserved?.inspectionToken});
      heightPanel.updateConditionalTransformPreview(result);
      if (!result.executed) {
        state.heightEdit.lastAffected = 0;
        state.heightEdit.lastHeight = "none";
        state.heightEdit.lastDelta = "none";
        state.heightEdit.lastNotice = result.notice;
        updateHeightPanel(state);
        return false;
      }
      const label = conditionalHeightTransformLabel(options.operator);
      state.heightEdit.lastNotice = `已${label} ${reserved?.changeCount || 0} cells。`;
      heightPanel.updateConditionalTransformPreview(null);
      updateHeightPanel(state);
      updateEditingInteractionLock(state, documentRef);
      return result.executed;
    },
    onConditionalTransformChange: () => {
      clearHeightTransformPreview(state);
      updateEditingInteractionLock(state, documentRef);
    },
    onTerrainSelectionLock: request => {
      const options = request && typeof request === "object"
        ? {...request}
        : heightPanel.getTerrainSelectionRequest(typeof request === "string" ? request : "replace");
      if (options.source === "rectangle") {
        cancelHeightLine(state, documentRef);
        state.heightEdit.terrainSelectionBox = {request: options, start: null};
        state.heightEdit.lastNotice = "请在地图上依次单击矩形的两个角。";
        updateHeightPanel(state);
        updateEditingInteractionLock(state, documentRef);
        return {pending: true, operation: options.operation, source: options.source};
      }
      if (options.source === "connected-height") {
        cancelHeightLine(state, documentRef);
        state.heightEdit.terrainSelectionPoint = {request: options};
        state.heightEdit.lastNotice = "请在地图上单击连通等高区的中心。";
        updateHeightPanel(state);
        updateEditingInteractionLock(state, documentRef);
        return {pending: true, operation: options.operation, source: options.source};
      }
      if (options.source === "paint") {
        cancelHeightLine(state, documentRef);
        state.heightEdit.terrainSelectionPaintPending = {request: options};
        state.heightEdit.lastNotice = "请在地图上按住并拖动画笔选区，抬手后提交。";
        updateHeightPanel(state);
        updateEditingInteractionLock(state, documentRef);
        state.brushCursorPreview?.scheduleRefresh();
        return {pending: true, operation: options.operation, source: options.source};
      }
      if (options.source === "cursor-circle") options.centerCell = resolveHeightSelectionCenterCell(state, canvas, documentRef);
      const selection = composeHeightCellSelection(state.map, state.heightEdit.terrainSelection?.cellIds, options);
      if (!selection.summary.valid) {
        state.heightEdit.lastNotice = selection.summary.notice;
        updateHeightPanel(state);
        return selection.summary;
      }
      const summary = commitHeightTerrainSelection(state, selection);
      state.heightEdit.lastNotice = summary.notice;
      updateHeightPanel(state);
      updateEditingInteractionLock(state, documentRef);
      return summary;
    },
    onTerrainSelectionClear: () => {
      cancelHeightSelectionBox(state, documentRef);
      cancelHeightSelectionPoint(state);
      cancelHeightSelectionPaint(state);
      clearHeightTransformPreview(state);
      clearHeightTerrainSelection(state);
      state.heightEdit.lastNotice = "已清除锁定地形选区。";
      updateHeightPanel(state);
      updateEditingInteractionLock(state, documentRef);
    },
    onTerrainSelectionSave: () => {
      cancelHeightLine(state, documentRef);
      const current = state.heightEdit.terrainSelection;
      const snapshot = createHeightCellSelectionSnapshot(state.map, current?.cellIds, {
        useForTools: current?.useForTools,
        featherRings: current?.featherRings
      });
      if (!snapshot.summary.valid) {
        state.heightEdit.lastNotice = snapshot.summary.notice;
        updateHeightPanel(state);
        return snapshot.summary;
      }
      state.heightEdit.terrainSelectionSaved = snapshot;
      heightPanel.updateTerrainSelectionSaved(snapshot.summary);
      state.heightEdit.lastNotice = snapshot.summary.notice;
      updateHeightPanel(state);
      return snapshot.summary;
    },
    onTerrainSelectionRestore: () => {
      cancelHeightLine(state, documentRef);
      const restored = restoreHeightCellSelectionSnapshot(state.map, state.heightEdit.terrainSelectionSaved);
      if (!restored.summary.valid) {
        state.heightEdit.lastNotice = restored.summary.notice;
        updateHeightPanel(state);
        return restored.summary;
      }
      state.heightEdit.terrainSelectionFeather = restored.featherRings;
      heightPanel.updateTerrainSelectionFeather(restored.featherRings);
      const summary = commitHeightTerrainSelection(state, restored, {useForTools: restored.useForTools, featherRings: restored.featherRings});
      state.heightEdit.lastNotice = summary.notice;
      updateHeightPanel(state);
      updateEditingInteractionLock(state, documentRef);
      return summary;
    },
    onTerrainSelectionFeatherChange: value => {
      const rings = Math.max(0, Math.min(8, Math.trunc(Number(value) || 0)));
      state.heightEdit.terrainSelectionFeather = rings;
      clearHeightTransformPreview(state);
      const summary = updateHeightTerrainSelectionFeather(state, rings);
      state.heightEdit.lastNotice = summary?.notice || `选区羽化已设为 ${rings} 圈。`;
      updateHeightPanel(state);
      updateEditingInteractionLock(state, documentRef);
      return summary;
    },
    onTerrainSelectionSavedClear: () => {
      cancelHeightLine(state, documentRef);
      state.heightEdit.terrainSelectionSaved = null;
      heightPanel.updateTerrainSelectionSaved(null);
      state.heightEdit.lastNotice = "已删除暂存地形选区。";
      updateHeightPanel(state);
    },
    onTerrainSelectionTransform: operation => {
      cancelHeightLine(state, documentRef);
      const current = state.heightEdit.terrainSelection;
      const transformed = transformHeightCellSelection(state.map, current?.cellIds, {
        operation,
        scope: heightPanel.getBrush().scope,
        steps: 1
      });
      if (!transformed.summary.valid) {
        state.heightEdit.lastNotice = transformed.summary.notice;
        updateHeightPanel(state);
        return transformed.summary;
      }
      const summary = commitHeightTerrainSelection(state, transformed, {useForTools: current?.useForTools});
      state.heightEdit.lastNotice = summary.notice;
      updateHeightPanel(state);
      updateEditingInteractionLock(state, documentRef);
      return summary;
    },
    onTerrainSelectionCancel: () => {
      cancelHeightSelectionBox(state, documentRef);
      cancelHeightSelectionPoint(state);
      cancelHeightSelectionPaint(state);
      state.heightEdit.lastNotice = "";
      updateHeightPanel(state);
      updateEditingInteractionLock(state, documentRef);
    },
    onTerrainSelectionUseChange: value => {
      if (!state.heightEdit.terrainSelection) return;
      clearHeightTransformPreview(state);
      state.heightEdit.terrainSelection.useForTools = Boolean(value);
      heightPanel.updateTerrainSelection(state.heightEdit.terrainSelection.summary, value);
      updateEditingInteractionLock(state, documentRef);
    },
    onTerrainSelectionSmooth: smoothness => {
      cancelHeightLine(state, documentRef);
      clearHeightTransformPreview(state);
      const options = {
        cellIds: state.heightEdit.terrainSelection?.cellIds,
        smoothness
      };
      const inspection = runtimeActions.edit.height.inspectSelectionSmoothing(options);
      if (!inspection.valid) {
        state.heightEdit.lastAffected = 0;
        state.heightEdit.lastHeight = "none";
        state.heightEdit.lastDelta = "none";
        state.heightEdit.lastNotice = inspection.notice;
        updateHeightPanel(state);
        return inspection;
      }
      const result = runtimeActions.edit.height.applySelectionSmoothing({...options, inspectionToken: inspection.inspectionToken});
      state.heightEdit.lastNotice = result.executed ? `已平滑所选范围，共调整 ${inspection.changeCount} 处陆地。` : "所选范围没有变化。";
      updateHeightPanel(state);
      updateEditingInteractionLock(state, documentRef);
      return {...inspection, executed: result.executed};
    },
    onSeafloorResetPreview: () => {
      cancelHeightLine(state, documentRef);
      clearHeightTransformPreview(state);
      const seed = `${state.map?.metadata?.seed || state.map?.options?.seed || "map"}|seafloor|${state.heightEdit.seafloorResetSeed + 1}`;
      try {
        const preview = runtimeActions.edit.height.inspectSeafloorReset({seed});
        const plan = preview.valid ? buildSeafloorResetPlan(state.map, {seed: preview.seed}) : null;
        const rendererPreview = preview.valid
          ? state.renderer?.setHeightTransformPreview?.(seafloorResetPreviewChanges(plan)) || null
          : null;
        heightPanel.updateSeafloorResetPreview({...preview, rendererPreview});
        updateEditingInteractionLock(state, documentRef);
        return preview;
      } catch (error) {
        const preview = {valid: false, notice: error.message || "无法预览重设海底。"};
        heightPanel.updateSeafloorResetPreview(preview);
        return preview;
      }
    },
    onSeafloorResetApply: async () => {
      const reserved = heightPanel.getSeafloorResetPreview();
      cancelHeightLine(state, documentRef);
      if (!reserved?.valid) {
        state.heightEdit.lastNotice = "请先生成有效的海底预览。";
        updateHeightPanel(state);
        return false;
      }
      try {
        const result = await runtimeActions.edit.height.applySeafloorReset({
          confirm: true,
          seed: reserved.seed,
          inspectionToken: reserved.inspectionToken
        });
        state.heightEdit.lastAffected = reserved.changedCells;
        state.heightEdit.lastHeight = `${reserved.minHeight}..${reserved.maxHeight}`;
        state.heightEdit.lastDelta = "none";
        state.heightEdit.lastNotice = result.executed
          ? `已重设 ${reserved.changedCells} 处开放海洋，并完成洋流、气候及世界派生重算。`
          : "当前海底无需调整。";
        if (result.executed) {
          state.heightEdit.seafloorResetSeed++;
          runtimeActions.layers.setShowOceanHeight(true);
        }
        clearHeightTransformPreview(state);
        updateHeightPanel(state);
        updateEditingInteractionLock(state, documentRef);
        return result.executed;
      } catch (error) {
        state.heightEdit.lastNotice = error.message || "重设海底失败。";
        updateHeightPanel(state);
        return false;
      }
    },
    onRegenerateRivers: async () => {
      cancelHeightLine(state, documentRef);
      try {
        return await runtimeActions.generate.regenerate("rivers", {confirm: true});
      } finally {
        updateHeightPanel(state);
      }
    },
    onRegenerateBase: async () => {
      cancelHeightLine(state, documentRef);
      try {
        return await runtimeActions.edit.height.rebuildBaseDerived({confirm: true});
      } catch (error) {
        state.heightEdit.lastNotice = heightDerivedRebuildFailureMessage(error);
        updateHeightPanel(state);
        return false;
      }
    },
    onRegenerateDownstream: async () => {
      cancelHeightLine(state, documentRef);
      try {
        return await runtimeActions.edit.height.rebuildDownstreamDerived({confirm: true});
      } catch (error) {
        state.heightEdit.lastNotice = heightDerivedRebuildFailureMessage(error);
        updateHeightPanel(state);
        return false;
      }
    },
    onRegenerateAll: async () => {
      cancelHeightLine(state, documentRef);
      try {
        return await runtimeActions.edit.height.rebuildAllDerived({confirm: true, mode: "edited-height"});
      } catch (error) {
        state.heightEdit.lastNotice = heightDerivedRebuildFailureMessage(error);
        updateHeightPanel(state);
        return false;
      }
    }
  });
  state.panels.height = heightPanel;
  statePanel = createStatePanel(documentRef, panelManager, {
    onBrushRadiusChange: radius => saveBrushRadius(BRUSH_RADIUS_ID.STATE, radius),
    onActiveChange: active => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.STATE_BRUSH);
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.STATE_BRUSH, "panel-toggle");
    },
    onSampleSelection: () => {
      setStatePanelTarget(state, getStateIdFromSelection(state));
    },
    onSampleHover: () => {
      setStatePanelTarget(state, getStateIdFromPick(state));
    },
    onSelect: object => {
      selectFromPanel("state-panel", object);
      setStatePanelTarget(state, object.id);
    },
    onLocate: object => {
      locateAndSelectObject("state-panel", object, {
        afterSelect: target => setStatePanelTarget(state, target.id)
      });
    },
    onRegenerate: () => invokeRuntimeRegenerationFromUi(state, documentRef, () => runtimeActions.generate.regenerate("states", {confirm: true})),
    onHover: previewListObject,
    onEdit: object => {
      startObjectEditing(object, {
        afterStart: target => {
          setStatePanelTarget(state, target.id);
          renderer.setColorMode("states");
          setActiveModeButton(documentRef, "states");
        }
      });
    },
    onAddMode: active => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.STATE_ADD);
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.STATE_ADD, "panel-toggle");
    },
    onDeleteMode: active => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.STATE_DELETE);
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.STATE_DELETE, "panel-toggle");
    },
    onDeleteState: stateId => {
      const result = executeDeleteWithPreflight(state, documentRef, {
        kind: OBJECT_KIND.STATE,
        ids: [stateId],
        createCommand: id => createDeleteStateCommand(id),
        label: "删除国家",
        confirmation: "none",
        executeOptions: {
          refresh: refreshAfterStateEdit,
          preparePanelRefresh: targetState => {
            targetState.selectionStore.clear();
            targetState.panels.state.setTargetStateId(0);
          }
        }
      });
      if (!result.executed) return;
      updateEditingInteractionLock(state, documentRef);
    },
    onRename: (stateId, name) => {
      const object = {kind: "state", id: stateId};
      const context = {map: state.map};
      const command = createRenameObjectCommand(object, name);
      executeEditCommand(state, documentRef, command, {context, refresh: refreshAfterStateEdit});
      updateEditingInteractionLock(state, documentRef);
    },
    onRenameVisibleFromNamebase: stateIds => {
      const context = {map: state.map};
      const command = createRenameStatesFromNamebaseCommand(stateIds, {drawSeed: createRandomSeed()});
      const result = executeEditCommand(state, documentRef, command, {
        context,
        refresh: refreshAfterStateEdit,
        noopStatus: "当前筛选国家没有可按名称库更新的名称。"
      });
      if (result.executed) {
        setFileOperationStatus(documentRef, `已按当前名称库重命名 ${result.result?.renamed || 0} 个国家。`);
      }
      updateEditingInteractionLock(state, documentRef);
    },
    onColorChange: (stateId, color) => {
      const context = {map: state.map};
      const beforeColor = state.map?.politics?.states?.[stateId]?.color || null;
      const command = createSetStateColorCommand(stateId, color, {beforeColor});
      executeStateColorWithTrace(state, documentRef, command, {context, refresh: refreshAfterStateEdit});
      updateEditingInteractionLock(state, documentRef);
    },
    onGovernmentChange: (stateId, governmentKey, formName) => {
      const context = {map: state.map};
      const command = createSetStateGovernmentCommand(stateId, governmentKey, {formName});
      executeEditCommand(state, documentRef, command, {context, refresh: refreshAfterStateEdit});
      updateEditingInteractionLock(state, documentRef);
    },
    onProvinceSuffixChange: (stateId, formName, overwriteCustom) => {
      const context = {map: state.map};
      const command = createSetStateProvinceSuffixCommand(stateId, formName, {overwriteCustom});
      const execution = executeEditCommand(state, documentRef, command, {
        context,
        refresh: refreshAfterStateEdit,
        noopStatus: executed => executed.getResult?.()?.summary || "没有需要更新的省份后缀。",
        status: executed => executed.getResult?.()?.summary || "省份后缀已更新。",
        throwOnError: false
      });
      updateEditingInteractionLock(state, documentRef);
      return {...execution, result: execution.result || command.getResult?.() || null};
    },
    onCapitalChange: (stateId, burgId) => {
      const context = {map: state.map};
      const command = createSetStateCapitalCommand(stateId, burgId);
      executeEditCommand(state, documentRef, command, {context, refresh: refreshAfterStateEdit});
      updateEditingInteractionLock(state, documentRef);
    },
    onNoteChange: (stateId, body) => {
      const stateItem = state.map?.politics?.states?.[stateId];
      const object = {kind: OBJECT_KIND.STATE, id: stateId};
      runtimeActions.edit.notes.set(object, body, {name: stateItem?.fullName || stateItem?.name || `国家 #${stateId}`});
    },
    onBeginTopology: () => state.renderer?.warmPoliticalBrushWorker?.(),
    onInspectMerge: options => runtimeActions.edit.states.inspectMerge(options),
    onMerge: options => runtimeActions.edit.states.merge({...options, confirm: true}),
    onInspectSplit: options => runtimeActions.edit.states.inspectSplit(options),
    onSplit: options => runtimeActions.edit.states.split({...options, confirm: true}),
    onUndo: () => {
      return executeHistoryCommand(state, documentRef, "undo", {refresh: refreshAfterStateEdit});
    },
    onRedo: () => {
      return executeHistoryCommand(state, documentRef, "redo", {refresh: refreshAfterStateEdit});
    }
  });
  state.panels.state = statePanel;
  governmentPanel = createGovernmentPanel(documentRef, panelManager, {
    onSelectState: object => {
      selectFromPanel("government-panel", object);
      setStatePanelTarget(state, object.id);
    },
    onLocateState: object => {
      locateAndSelectObject("government-panel", object, {
        afterSelect: target => {
          state.panels.government.setSelectedStateId(target.id);
          setStatePanelTarget(state, target.id);
        }
      });
    },
    onHover: previewListObject,
    onOpenState: object => {
      selectionStore.setSelection({object});
      setStatePanelTarget(state, object.id);
      state.panels.state.open(state.map, state.editHistory.getStats());
    },
    onOpenDiplomacy: object => {
      selectionStore.setSelection({object});
      setStatePanelTarget(state, object.id);
      setDiplomacyThemeSubject(state, documentRef, object.id);
      state.panels.diplomacy.open(state.map, state.selection, state.editHistory.getStats());
      updateDiplomacyPanel(state);
    },
    onBatchGovernmentChange: (stateIds, governmentKey) => {
      const context = {map: state.map};
      const command = createSetStatesGovernmentBatchCommand(stateIds, governmentKey);
      executeEditCommand(state, documentRef, command, {context, refresh: refreshAfterStateEdit});
      updateEditingInteractionLock(state, documentRef);
    },
    onUndo: () => {
      return executeHistoryCommand(state, documentRef, "undo", {
        refresh: refreshAfterStateEdit,
        afterRefresh: () => updateRuntimePanel(documentRef, state)
      });
    },
    onRedo: () => {
      return executeHistoryCommand(state, documentRef, "redo", {
        refresh: refreshAfterStateEdit,
        afterRefresh: () => updateRuntimePanel(documentRef, state)
      });
    }
  });
  state.panels.government = governmentPanel;
  provincePanel = createProvincePanel(documentRef, panelManager, {
    onBrushRadiusChange: radius => saveBrushRadius(BRUSH_RADIUS_ID.PROVINCE, radius),
    onActiveChange: active => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.PROVINCE_BRUSH);
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.PROVINCE_BRUSH, "panel-toggle");
    },
    onAddMode: active => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.PROVINCE_ADD);
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.PROVINCE_ADD, "panel-toggle");
    },
    onDeleteMode: active => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.PROVINCE_DELETE);
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.PROVINCE_DELETE, "panel-toggle");
    },
    onDeleteProvince: provinceId => {
      const result = executeDeleteWithPreflight(state, documentRef, {
        kind: OBJECT_KIND.PROVINCE,
        ids: [provinceId],
        createCommand: id => createDeleteProvinceCommand(id),
        label: "删除省份",
        executeOptions: {
          refresh: refreshAfterProvinceEdit,
          preparePanelRefresh: targetState => {
            targetState.selectionStore.clear();
            provincePanel.setSelectedProvinceId(0);
          }
        }
      });
      if (!result.executed) return;
      updateEditingInteractionLock(state, documentRef);
    },
    onRegenerate: () => invokeRuntimeRegenerationFromUi(state, documentRef, () => runtimeActions.generate.regenerate("provinces", {confirm: true})),
    onPreviewCapitalReassessment: request => inspectProvincialCapitalsViaApi(state, request),
    onConfirmCapitalReassessment: (request, preview) => executeProvincialCapitalsViaApi(state, documentRef, request, {
      confirm: true,
      expectedFingerprint: preview?.fingerprint
    }),
    onSampleSelection: () => {
      setProvincePanelTarget(state, getProvinceIdFromSelection(state));
    },
    onSampleHover: () => {
      setProvincePanelTarget(state, getProvinceIdFromPick(state));
    },
    onSelect: object => {
      selectFromPanel("province-panel", object);
      provincePanel.setSelectedProvinceId(object.id);
    },
    onLocate: object => {
      locateAndSelectObject("province-panel", object, {
        afterSelect: target => provincePanel.setSelectedProvinceId(target.id)
      });
    },
    onHover: previewListObject,
    onEdit: object => {
      startObjectEditing(object, {
        afterStart: target => {
          provincePanel.setSelectedProvinceId(target.id);
          renderer.setColorMode("provinces");
          setActiveModeButton(documentRef, "provinces");
        }
      });
    },
    onRename: (provinceId, name) => {
      const object = {kind: "province", id: provinceId};
      const context = {map: state.map};
      const command = createRenameObjectCommand(object, name);
      executeEditCommand(state, documentRef, command, {context, refresh: refreshAfterProvinceEdit});
      updateEditingInteractionLock(state, documentRef);
    },
    onRenameVisibleFromNamebase: provinceIds => executeNamedObjectNamebaseRename(state, documentRef, OBJECT_KIND.PROVINCE, provinceIds, {refresh: refreshAfterProvinceEdit}),
    onColorChange: (provinceId, color) => {
      const context = {map: state.map};
      const province = state.map?.politics?.provinces?.[provinceId] || state.map?.pack?.provinces?.[provinceId];
      const command = createSetProvinceColorCommand(provinceId, color, {beforeColor: province?.color || null});
      executeEditCommand(state, documentRef, command, {context, refresh: refreshAfterProvinceEdit});
      updateEditingInteractionLock(state, documentRef);
    },
    onNoteChange: (provinceId, body) => {
      const province = state.map?.politics?.provinces?.[provinceId] || state.map?.pack?.provinces?.[provinceId];
      const object = {kind: OBJECT_KIND.PROVINCE, id: provinceId};
      runtimeActions.edit.notes.set(object, body, {name: province?.fullName || province?.name || `省份 #${provinceId}`});
    },
    onUndo: () => {
      return executeHistoryCommand(state, documentRef, "undo", {refresh: refreshAfterProvinceEdit});
    },
    onRedo: () => {
      return executeHistoryCommand(state, documentRef, "redo", {refresh: refreshAfterProvinceEdit});
    }
  });
  state.panels.province = provincePanel;
  cityPanel = createCityPanel(documentRef, panelManager, {
    onSelect: object => {
      selectFromPanel("city-panel", object);
      cityPanel.setSelectedCityId(object.id);
    },
    onLocate: object => {
      locateAndSelectObject("city-panel", object, {
        afterSelect: target => cityPanel.setSelectedCityId(target.id)
      });
    },
    onRegenerate: async () => {
      try {
        const result = await invokeRuntimeRegenerationFromUi(state, documentRef, () => runtimeActions.generate.regenerate("cities", {confirm: true}));
        if (result?.busy) return result;
        showMapToast(documentRef, regenerationResultMessage("cities", result));
        return result;
      } catch (error) {
        showMapToast(documentRef, regenerationErrorMessage(error?.code), 2800, {tone: "error"});
        return null;
      }
    },
    onHover: previewListObject,
    onRename: (cityId, name) => {
      const object = {kind: "city", id: cityId};
      const context = {map: state.map};
      const command = createRenameObjectCommand(object, name);
      executeEditCommand(state, documentRef, command, {context});
      updateEditingInteractionLock(state, documentRef);
    },
    onRenameVisibleFromNamebase: cityIds => {
      const context = {map: state.map};
      const command = createRenameCitiesFromNamebaseCommand(cityIds, {drawSeed: createRandomSeed()});
      executeEditCommand(state, documentRef, command, {
        context,
        status: executed => `已按当前名称库重命名 ${executed.getResult?.().renamed || 0} 个城市。`,
        noopStatus: "当前筛选城市没有可按名称库更新的名称。"
      });
      updateEditingInteractionLock(state, documentRef);
    },
    onAddMode: active => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.CITY_ADD);
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.CITY_ADD, "panel-toggle");
    },
    onDeleteMode: active => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.CITY_DELETE);
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.CITY_DELETE, "panel-toggle");
    },
    onMoveMode: (active, cityId) => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.CITY_MOVE, {cityId});
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.CITY_MOVE, "panel-toggle");
    },
    onClose: () => cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.CITY_MOVE, "panel-close"),
    onDeleteCity: cityId => {
      executeDeleteWithPreflight(state, documentRef, {
        kind: OBJECT_KIND.CITY,
        ids: [cityId],
        createCommand: id => createDeleteCityCommand(id),
        label: "删除城市",
        executeOptions: {
          preparePanelRefresh: targetState => {
            targetState.selectionStore.clear();
            cityPanel.setSelectedCityId(null);
          }
        }
      });
      updateEditingInteractionLock(state, documentRef);
    },
    onPopulationChange: changeCityPopulation,
    onPopulationRecalculate: cityId => {
      if (state.runtimeOperationSnapshot?.busy || state.workerAtomicCommitGuard) return {executed: false, message: "当前还有操作正在进行，请稍后再试。"};
      const city = state.map?.settlements?.cities?.[cityId];
      if (!city || city.removed) return;
      const population = estimateCityPopulationPotential(state.map.pack, city, state.map.options?.seed);
      const command = createSetCityPopulationCommand(cityId, population, {label: "采用潜在人口"});
      const execution = executeEditCommand(state, documentRef, command, {context: {map: state.map}, throwOnError: false});
      updateEditingInteractionLock(state, documentRef);
      return execution.error ? {...execution, message: "人口重算失败，请重新选择城市后重试。"} : execution;
    },
    onAttributeChange: (cityId, key, enabled) => {
      if (state.runtimeOperationSnapshot?.busy || state.workerAtomicCommitGuard) return {executed: false, message: "当前还有操作正在进行，请稍后再试。"};
      const command = createSetCityAttributeCommand(cityId, key, enabled);
      const execution = executeEditCommand(state, documentRef, command, {context: {map: state.map}, throwOnError: false});
      updateEditingInteractionLock(state, documentRef);
      return execution;
    },
    onSyncOwnerToCell: cityId => {
      const context = {map: state.map};
      const command = createSyncCityOwnerToCellCommand(cityId);
      const result = executeEditCommand(state, documentRef, command, {context, noopStatus: "所在区域没有可同步的归属变化。", throwOnError: false});
      if (result.error) setFileOperationStatus(documentRef, result.error.message);
      updateEditingInteractionLock(state, documentRef);
    },
    onVisualChange: (cityId, patch) => {
      const context = {map: state.map};
      const command = createSetCityVisualCommand(cityId, patch);
      executeEditCommand(state, documentRef, command, {context});
      updateEditingInteractionLock(state, documentRef);
    },
    onVisualReset: cityId => {
      const context = {map: state.map};
      const command = createResetCityVisualCommand(cityId);
      executeEditCommand(state, documentRef, command, {context});
      updateEditingInteractionLock(state, documentRef);
    },
    onNoteChange: (cityId, body) => {
      const city = state.map?.settlements?.cities?.[cityId];
      const context = {map: state.map};
      const command = createSetCityNoteCommand(cityId, body, {name: city?.name || `城市 #${cityId}`});
      executeEditCommand(state, documentRef, command, {context});
      updateEditingInteractionLock(state, documentRef);
    },
    onUndo: () => {
      return executeHistoryCommand(state, documentRef, "undo");
    },
    onRedo: () => {
      return executeHistoryCommand(state, documentRef, "redo");
    }
  });
  state.panels.city = cityPanel;
  culturePanel = createCulturePanel(documentRef, panelManager, {
    onBrushRadiusChange: radius => saveBrushRadius(BRUSH_RADIUS_ID.CULTURE, radius),
    onSelect: object => {
      selectFromPanel("culture-panel", object);
      culturePanel.setSelectedCultureId(object.id);
    },
    onClearSelection: () => {
      if (state.selection?.object?.kind === OBJECT_KIND.CULTURE && !queueSelectionDuringCommit(state, null)) state.selectionStore.clear();
    },
    onLocate: object => {
      locateAndSelectObject("culture-panel", object, {
        afterSelect: target => culturePanel.setSelectedCultureId(target.id)
      });
    },
    onHover: previewListObject,
    onAdd: () => {
      const command = createAddCultureCommand();
      const context = {map: state.map};
      executeEditCommand(state, documentRef, command, {
        context,
        preparePanelRefresh: (targetState, executed) => {
          const cultureId = executed.getCultureId?.();
          if (!cultureId) return;
          culturePanel.setSelectedCultureId(cultureId);
          selectFromPanel("culture-panel", {kind: OBJECT_KIND.CULTURE, id: cultureId, name: `新文化 ${cultureId}`});
        },
        status: executed => `已新增空文化 #${executed.getCultureId?.() || ""}。`
      });
      updateEditingInteractionLock(state, documentRef);
    },
    onDelete: object => deleteSocialObjectFromPanel(state, documentRef, OBJECT_KIND.CULTURE, object, createDeleteCultureCommand),
    onRename: (cultureId, name) => {
      const object = {kind: "culture", id: cultureId};
      const context = {map: state.map};
      const command = createRenameObjectCommand(object, name);
      executeEditCommand(state, documentRef, command, {context});
      updateEditingInteractionLock(state, documentRef);
    },
    onRenameVisibleFromNamebase: cultureIds => executeNamedObjectNamebaseRename(state, documentRef, OBJECT_KIND.CULTURE, cultureIds),
    onRegenerateRelatedNames: options => regenerateCultureNames(state, documentRef, options),
    onColorChange: (cultureId, color) => {
      const context = {map: state.map};
      const culture = state.map?.society?.cultures?.[cultureId] || state.map?.pack?.cultures?.[cultureId];
      const command = createSetCultureColorCommand(cultureId, color, {beforeColor: culture?.color || null});
      executeEditCommand(state, documentRef, command, {context});
      updateEditingInteractionLock(state, documentRef);
    },
    onParentChange: (cultureId, parentId) => {
      const context = {map: state.map};
      const culture = state.map?.society?.cultures?.[cultureId] || state.map?.pack?.cultures?.[cultureId];
      const command = createSetCultureParentCommand(cultureId, parentId, {beforeParent: culture?.parent ?? 0});
      executeEditCommand(state, documentRef, command, {context});
      updateEditingInteractionLock(state, documentRef);
    },
    onNoteChange: (cultureId, body) => {
      const culture = state.map?.society?.cultures?.[cultureId] || state.map?.pack?.cultures?.[cultureId];
      const object = {kind: OBJECT_KIND.CULTURE, id: cultureId};
      runtimeActions.edit.notes.set(object, body, {name: culture?.name || `文化 #${cultureId}`});
    },
    onNamebaseBinding: cultureId => {
      state.panels.namebase.open(state.map, {cultureId, history: state.editHistory.getStats()});
    },
    onAssignmentActive: active => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.CULTURE_ASSIGN);
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.CULTURE_ASSIGN, "panel-toggle");
    },
    onCenterPickActive: (active, cultureId) => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.CULTURE_CENTER, {id: cultureId});
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.CULTURE_CENTER, "panel-toggle");
    },
    onInspectExpansion: (cultureId, options) => state.runtimeActions.edit.cultures.inspectExpansion(cultureId, options),
    onApplyExpansion: (cultureId, options) => state.runtimeActions.edit.cultures.applyExpansion(cultureId, options),
    onUndo: () => {
      return executeHistoryCommand(state, documentRef, "undo");
    },
    onRedo: () => {
      return executeHistoryCommand(state, documentRef, "redo");
    }
  });
  state.panels.culture = culturePanel;
  religionPanel = createReligionPanel(documentRef, panelManager, {
    onBrushRadiusChange: radius => saveBrushRadius(BRUSH_RADIUS_ID.RELIGION, radius),
    onSelect: object => {
      selectFromPanel("religion-panel", object);
      religionPanel.setSelectedReligionId(object.id);
    },
    onLocate: object => {
      locateAndSelectObject("religion-panel", object, {
        afterSelect: target => religionPanel.setSelectedReligionId(target.id)
      });
    },
    onHover: previewListObject,
    onAdd: () => {
      const command = createAddReligionCommand();
      const context = {map: state.map};
      executeEditCommand(state, documentRef, command, {
        context,
        preparePanelRefresh: (targetState, executed) => {
          const religionId = executed.getReligionId?.();
          if (!religionId) return;
          religionPanel.setSelectedReligionId(religionId);
          selectFromPanel("religion-panel", {kind: OBJECT_KIND.RELIGION, id: religionId, name: `新宗教 ${religionId}`});
        },
        status: executed => `已新增空宗教 #${executed.getReligionId?.() || ""}。`
      });
      updateEditingInteractionLock(state, documentRef);
    },
    onDelete: object => deleteSocialObjectFromPanel(state, documentRef, OBJECT_KIND.RELIGION, object, createDeleteReligionCommand),
    onRename: (religionId, name) => {
      const object = {kind: "religion", id: religionId};
      const context = {map: state.map};
      const command = createRenameObjectCommand(object, name);
      executeEditCommand(state, documentRef, command, {context});
      updateEditingInteractionLock(state, documentRef);
    },
    onRenameVisibleFromNamebase: religionIds => executeNamedObjectNamebaseRename(state, documentRef, OBJECT_KIND.RELIGION, religionIds),
    onColorChange: (religionId, color) => {
      const context = {map: state.map};
      const religion = state.map?.society?.religions?.[religionId] || state.map?.pack?.religions?.[religionId];
      const command = createSetReligionColorCommand(religionId, color, {beforeColor: religion?.color || null});
      executeEditCommand(state, documentRef, command, {context});
      updateEditingInteractionLock(state, documentRef);
    },
    onParentChange: (religionId, parentId) => {
      const context = {map: state.map};
      const religion = state.map?.society?.religions?.[religionId] || state.map?.pack?.religions?.[religionId];
      const command = createSetReligionParentCommand(religionId, parentId, {beforeParent: religion?.parent ?? 0});
      executeEditCommand(state, documentRef, command, {context});
      updateEditingInteractionLock(state, documentRef);
    },
    onNoteChange: (religionId, body) => {
      const religion = state.map?.society?.religions?.[religionId] || state.map?.pack?.religions?.[religionId];
      const object = {kind: OBJECT_KIND.RELIGION, id: religionId};
      runtimeActions.edit.notes.set(object, body, {name: religion?.name || `宗教 #${religionId}`});
    },
    onAssignmentActive: active => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.RELIGION_ASSIGN);
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.RELIGION_ASSIGN, "panel-toggle");
    },
    onCenterPickActive: (active, religionId) => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.RELIGION_CENTER, {id: religionId});
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.RELIGION_CENTER, "panel-toggle");
    },
    onInspectExpansion: (religionId, options) => state.runtimeActions.edit.religions.inspectExpansion(religionId, options),
    onApplyExpansion: (religionId, options) => state.runtimeActions.edit.religions.applyExpansion(religionId, options),
    onUndo: () => {
      return executeHistoryCommand(state, documentRef, "undo");
    },
    onRedo: () => {
      return executeHistoryCommand(state, documentRef, "redo");
    }
  });
  state.panels.religion = religionPanel;
  diplomacyPanel = createDiplomacyPanel(documentRef, panelManager, {
    onSubjectChange: stateId => {
      if (state.renderer.getStats().colorMode === "diplomacy") {
        setDiplomacyThemeSubject(state, documentRef, stateId);
      }
    },
    onSelect: object => {
      selectFromPanel("diplomacy-panel", object);
    },
    onLocate: object => {
      locateAndSelectObject("diplomacy-panel", object);
    },
    onHover: previewListObject,
    onOpenState: object => {
      selectionStore.setSelection({object});
      setStatePanelTarget(state, object.id);
      state.panels.state.open(state.map, state.editHistory.getStats());
      updateStatePanel(state);
    },
    onRelationChange: (subjectId, objectId, relation, reason) => {
      const command = createSetDiplomacyRelationCommand(subjectId, objectId, relation, {reason, refreshSummary: refreshGenerationSummary});
      executeEditCommand(state, documentRef, command, {context: {map: state.map}});
      updateEditingInteractionLock(state, documentRef);
    },
    onRegenerate: () => invokeRuntimeRegenerationFromUi(state, documentRef, () => runtimeActions.generate.regenerate("diplomacy", {confirm: true})),
    onShowTheme: stateId => {
      setDiplomacyThemeSubject(state, documentRef, stateId);
    },
    onUndo: () => executeHistoryCommand(state, documentRef, "undo"),
    onRedo: () => executeHistoryCommand(state, documentRef, "redo")
  });
  state.panels.diplomacy = diplomacyPanel;
  economyPanel = createEconomyPanel(documentRef, panelManager, {
    historyActions: mapHistoryActions,
    onBrushRadiusChange: radius => saveBrushRadius(BRUSH_RADIUS_ID.ECONOMY_MARKET, radius),
    onLocate: object => {
      locateAndSelectObject("economy-panel", object);
    },
    onSelectMarket: object => {
      const resolved = resolveObject(state.map, object);
      if (resolved) selectFromPanel("economy-panel", resolved);
    },
    onHover: previewListObject,
    onMarketAssignmentActive: active => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.MARKET_ASSIGN);
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.MARKET_ASSIGN, "panel-toggle");
    },
    onApplyMarketAssignment: () => applyPendingMarketAssignment(state, documentRef),
    onCancelMarketAssignment: () => cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.MARKET_ASSIGN, "preview-cancel"),
    onGoodDisplayApply: (goodId, patch) => setGoodDisplayViaApi(state, documentRef, goodId, patch),
    onMarketDisplayApply: (marketId, patch) => setMarketDisplayViaApi(state, documentRef, marketId, patch),
    onRebuildEconomy: () => state.runtimeActions.edit.economy.rebuild({confirm: true, label: "重算经济链"}),
    onClose: () => cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.MARKET_ASSIGN, "panel-close")
  });
  state.panels.economy = economyPanel;
  militaryPanel = createMilitaryPanel(documentRef, panelManager, {
    onSelect: object => {
      selectFromPanel("military-panel", object);
      militaryPanel.setSelectedRegimentId(object.id);
    },
    onLocate: object => {
      locateAndSelectObject("military-panel", object, {
        afterSelect: target => militaryPanel.setSelectedRegimentId(target.id)
      });
    },
    onRegenerate: () => invokeRuntimeRegenerationFromUi(state, documentRef, () => runtimeActions.generate.regenerate("military", {confirm: true})),
    onHover: previewListObject,
    onRatiosApply: (stateId, ratios) => state.runtimeActions.edit.military.setRatios(stateId, ratios),
    onManpowerApply: (target, units) => executeMilitaryCommandViaApi(state, documentRef,
      createSetMilitaryManpowerCommand(target, units), `update military manpower: regiment=${target.id}`),
    onStatusApply: (target, status) => {
      const command = createSetMilitaryStatusCommand(target, status);
      const result = executeEditCommand(state, documentRef, command, {context: {map: state.map}});
      if (result.executed) {
        appendGenerationLog(state.map, `update military status: regiment=${target.id}, status=${status}`);
      }
      updateRuntimePanel(documentRef, state);
      updateEditingInteractionLock(state, documentRef);
    },
    onBatchStatusApply: (targets, status) => {
      const command = createSetMilitaryStatusBatchCommand(targets, status);
      const result = executeEditCommand(state, documentRef, command, {context: {map: state.map}});
      if (result.executed) {
        appendGenerationLog(state.map, `batch update military status: count=${targets.length}, status=${status}`);
      }
      updateRuntimePanel(documentRef, state);
      updateEditingInteractionLock(state, documentRef);
    },
    onStationApply: (target, destination) => {
      const command = createMoveMilitaryStationCommand(target, destination);
      const result = executeEditCommand(state, documentRef, command, {context: {map: state.map}});
      if (result.executed) {
        appendGenerationLog(state.map, `move military station: regiment=${target.id}, cell=${destination.cell}`);
      }
      updateRuntimePanel(documentRef, state);
      updateEditingInteractionLock(state, documentRef);
    },
    onBaseApply: target => {
      const command = createSetMilitaryBaseCommand(target);
      const result = executeEditCommand(state, documentRef, command, {context: {map: state.map}});
      if (result.executed) {
        appendGenerationLog(state.map, `set military base: regiment=${target.id}`);
      }
      updateRuntimePanel(documentRef, state);
      updateEditingInteractionLock(state, documentRef);
    },
    onBattleEventApply: (target, event) => {
      const command = createRecordMilitaryBattleEventCommand(target, event);
      const result = executeEditCommand(state, documentRef, command, {context: {map: state.map}});
      if (result.executed) {
        appendGenerationLog(state.map, `record military battle event: regiment=${target.id}, type=${event.type}, outcome=${event.outcome}, apply=${event.applyResult ? "yes" : "no"}`);
      }
      updateRuntimePanel(documentRef, state);
      updateEditingInteractionLock(state, documentRef);
    },
    onBattleEventsImport: file => importMilitaryBattleEvents(state, documentRef, file),
    onBattleEventsClear: (target, eventIds = null) => {
      const command = createClearMilitaryBattleEventsCommand(target, {
        eventIds,
        label: eventIds?.length ? "清空筛选战斗事件" : "清空军团战斗事件"
      });
      const result = executeEditCommand(state, documentRef, command, {context: {map: state.map}});
      if (result.executed) {
        appendGenerationLog(state.map, `clear military battle events: regiment=${target.id}, scope=${eventIds?.length ? "filtered" : "selected"}`);
      }
      updateRuntimePanel(documentRef, state);
      updateEditingInteractionLock(state, documentRef);
    },
    onRename: (target, name) => {
      const command = createRenameMilitaryRegimentCommand(target, name);
      const result = executeEditCommand(state, documentRef, command, {context: {map: state.map}});
      if (result.executed) {
        appendGenerationLog(state.map, `rename military regiment: regiment=${target.id}, name=${name}`);
      }
      updateRuntimePanel(documentRef, state);
      updateEditingInteractionLock(state, documentRef);
    },
    onUndo: () => {
      return settleMilitaryPanelHistoryResult(executeHistoryCommand(state, documentRef, "undo"), state, documentRef);
    },
    onRedo: () => {
      return settleMilitaryPanelHistoryResult(executeHistoryCommand(state, documentRef, "redo"), state, documentRef);
    }
  });
  state.panels.military = militaryPanel;
  routePanel = createRoutePanel(documentRef, panelManager, {
    onCreateMode: active => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.ROUTE_DRAW, {type: "road"});
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.ROUTE_DRAW, "panel-toggle");
    },
    onClose: () => {
      cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.ROUTE_DRAW, "panel-close");
      cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.ROUTE_EDIT_WAYPOINT, "panel-close");
    },
    onSelect: object => {
      selectFromPanel("route-panel", object);
      routePanel.setSelectedRouteId(object.id);
    },
    onLocate: object => {
      locateAndSelectObject("route-panel", object, {
        afterSelect: target => routePanel.setSelectedRouteId(target.id)
      });
    },
    onHover: previewListObject,
    onNoteChange: (routeId, body) => {
      const route = state.map?.settlements?.routes?.find(item => item.id === routeId);
      const context = {map: state.map};
      const command = createSetRouteNoteCommand(routeId, body, {name: routeDisplayName(state.map, route, routeId)});
      executeEditCommand(state, documentRef, command, {context});
      updateEditingInteractionLock(state, documentRef);
    },
    onInspectEdit: (routeId, draft) => runtimeActions.edit.routes.inspectEdit(routeId, draft),
    onWaypointMode: (active, routeId) => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.ROUTE_EDIT_WAYPOINT, {routeId});
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.ROUTE_EDIT_WAYPOINT, "panel-toggle");
    },
    onEditApply: (routeId, draft) => {
      cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.ROUTE_EDIT_WAYPOINT, "edit-apply");
      return Promise.resolve(runtimeActions.edit.routes.update(routeId, draft)).then(result => {
        if (result?.executed) routePanel.setRouteEditActive(false);
        updateEditingInteractionLock(state, documentRef);
        return result;
      });
    },
    onEditCancel: () => {
      cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.ROUTE_EDIT_WAYPOINT, "edit-cancel");
      routePanel.setRouteEditActive(false);
    },
    onDelete: object => {
      const result = executeDeleteWithPreflight(state, documentRef, {
        kind: OBJECT_KIND.ROUTE,
        ids: [object.id],
        createCommand: id => createDeleteRouteCommand(id),
        label: "删除路线"
      });
      updateEditingInteractionLock(state, documentRef);
      return result;
    },
    onDeleteMany: routeIds => {
      const result = executeDeleteWithPreflight(state, documentRef, {
        kind: OBJECT_KIND.ROUTE,
        ids: routeIds,
        createCommand: id => createDeleteRouteCommand(id),
        label: "批量删除路线"
      });
      updateEditingInteractionLock(state, documentRef);
      return result;
    },
    onRegenerateRoutes: () => invokeRuntimeRegenerationFromUi(state, documentRef, () => runtimeActions.generate.regenerate("routes", {confirm: true})),
    onUndo: () => {
      return executeHistoryCommand(state, documentRef, "undo");
    },
    onRedo: () => {
      return executeHistoryCommand(state, documentRef, "redo");
    }
  });
  state.panels.route = routePanel;
  markerPanel = createMarkerPanel(documentRef, panelManager, {
    listMarkers: () => state.markersDomain?.list?.() || [],
    onSelect: object => {
      selectFromPanel("marker-panel", object);
      markerPanel.setSelectedMarkerId(object.id);
    },
    onLocate: object => {
      locateAndSelectObject("marker-panel", object, {
        afterSelect: selected => markerPanel.setSelectedMarkerId(selected.id)
      });
    },
    onHover: previewListObject,
    onRename: (markerId, name) => {
      const object = {kind: OBJECT_KIND.MARKER, id: markerId};
      const context = {map: state.map};
      const command = createRenameObjectCommand(object, name);
      executeEditCommand(state, documentRef, command, {context});
      updateEditingInteractionLock(state, documentRef);
    },
    onVisualChange: (markerId, patch) => {
      const context = {map: state.map};
      const command = createSetMarkerVisualCommand(markerId, patch);
      executeEditCommand(state, documentRef, command, {context});
      updateEditingInteractionLock(state, documentRef);
    },
    onNoteChange: (markerId, body) => {
      const marker = (state.map?.markers?.markers || []).find(item => item?.id === markerId);
      const context = {map: state.map};
      const command = createSetMarkerNoteCommand(markerId, body, {name: marker?.name || marker?.label || `标记 #${markerId}`});
      executeEditCommand(state, documentRef, command, {context});
      updateEditingInteractionLock(state, documentRef);
    },
    onAddResourceMode: type => {
      startMarkerEditMode(state, documentRef, {mode: "add", type: type || "mines", markerId: null});
    },
    onMoveMode: markerId => {
      const marker = (state.map?.markers?.markers || []).find(item => item?.id === markerId);
      if (!marker) return;
      selectionStore.setSelection({object: {kind: OBJECT_KIND.MARKER, id: markerId}});
      startMarkerEditMode(state, documentRef, {mode: "move", type: marker.type, markerId});
    },
    onDelete: markerId => {
      const command = createDeleteMarkerCommand(markerId);
      applyMarkerCollectionCommand(state, documentRef, command);
      if (state.markerEdit.markerId === markerId) stopMarkerEditMode(state, documentRef);
    },
    onRegenerateResources: () => invokeRuntimeRegenerationFromUi(state, documentRef, () => runtimeActions.generate.regenerate("markers", {confirm: true})),
    onCancelEdit: () => {
      stopMarkerEditMode(state, documentRef);
    },
    onClose: () => {
      stopMarkerEditMode(state, documentRef, "panel-close");
    },
    onUndo: () => {
      return executeHistoryCommand(state, documentRef, "undo");
    },
    onRedo: () => {
      return executeHistoryCommand(state, documentRef, "redo");
    }
  });
  state.panels.marker = markerPanel;
  labelNamingPanel = createLabelNamingPanel(documentRef, panelManager, {
    onSelect: object => {
      selectFromPanel("label-naming-panel", object);
      labelNamingPanel.setSelectedLabelKey(labelKeyForObject(object));
    },
    onLocate: object => {
      locateAndSelectObject("label-naming-panel", object, {
        afterSelect: target => labelNamingPanel.setSelectedLabelKey(labelKeyForObject(target))
      });
    },
    onHover: previewListObject,
    onRename: (object, name) => {
      const context = {map: state.map};
      const command = object.targetKind === LABEL_TARGET_KIND.CUSTOM ? createRenameCustomLabelCommand(object.targetId ?? object.id, name) : createRenameObjectCommand(object, name);
      executeEditCommand(state, documentRef, command, {context});
      updateEditingInteractionLock(state, documentRef);
    },
    onNoteChange: (object, body) => {
      const context = {map: state.map};
      const command = createSetLabelNoteCommand(object, body, {name: object.targetName || object.text || `标签 #${object.targetId ?? object.id}`});
      executeEditCommand(state, documentRef, command, {context});
      updateEditingInteractionLock(state, documentRef);
    },
    onPriorityChange: (object, priority) => runtimeActions.edit.labels.setLayout(object, {priority}),
    onPriorityReset: object => runtimeActions.edit.labels.setLayout(object, {priority: null}),
    onPositionToggle: object => {
      const targetId = Number(object?.targetId ?? object?.id);
      const locked = Boolean(readLabelLayoutOverride(state.map, object?.targetKind, targetId).position);
      return runtimeActions.edit.labels.setPositionLock(object, !locked);
    },
    onAdd: () => {
      const point = getNewLabelPoint(state);
      const context = {map: state.map};
      const command = createAddCustomLabelCommand({text: "新标签", x: point.x, y: point.y});
      const result = executeEditCommand(state, documentRef, command, {context});
      const created = result.command?.getCreatedLabel?.();
      if (result.executed && created) {
        const object = {kind: OBJECT_KIND.LABEL, id: created.id, targetKind: LABEL_TARGET_KIND.CUSTOM, targetId: created.id, text: created.text, targetName: created.text};
        selectionStore.setSelection({object});
        labelNamingPanel.setSelectedLabelKey(labelKeyForObject(object));
        state.pendingCustomLabelPlacement = {labelId: created.id, command: result.command};
      }
      updateEditingInteractionLock(state, documentRef);
    },
    onDelete: object => {
      const context = {map: state.map};
      const command = createDeleteLabelCommand(object);
      const result = executeEditCommand(state, documentRef, command, {context});
      if (result.executed) updateRuntimePanel(documentRef, state);
      updateEditingInteractionLock(state, documentRef);
    },
    onRestore: object => {
      const context = {map: state.map};
      const command = createRestoreGeneratedLabelCommand(object);
      const result = executeEditCommand(state, documentRef, command, {context});
      if (result.executed) updateRuntimePanel(documentRef, state);
      updateEditingInteractionLock(state, documentRef);
    },
    onClose: () => {
      cancelAllDirectManipulationSessions("panel-close", {ownerId: "label-naming-panel"});
      state.pendingCustomLabelPlacement = null;
    },
    onUndo: () => {
      return executeHistoryCommand(state, documentRef, "undo");
    },
    onRedo: () => {
      return executeHistoryCommand(state, documentRef, "redo");
    }
  });
  state.panels.labelNaming = labelNamingPanel;
  namebasePanel = createNamebasePanel(documentRef, panelManager, {
    onExport: rows => exportNamebases(state, documentRef, rows, runtimeActions.namebases.export),
    onExportLegacy: rows => exportLegacyNamebases(state, documentRef, rows, runtimeActions.namebases.export),
    onImportPreview: (file, mode) => previewNamebaseImport(state, documentRef, file, mode),
    onImport: (file, mode) => importNamebases(state, documentRef, file, mode, runtimeActions.namebases.import),
    onCreateUser: () => createManualNamebase(state, documentRef),
    onCopyBuiltin: row => copyBuiltinNamebase(state, documentRef, row),
    onRenameUser: (row, name) => renameImportedNamebase(state, documentRef, row, name),
    onUpdateSource: (row, sourceText) => updateImportedNamebaseSource(state, documentRef, row, sourceText),
    onUpdateOptions: (row, options) => updateImportedNamebaseOptions(state, documentRef, row, options),
    onDeleteUser: row => deleteImportedNamebase(state, documentRef, row),
    onClearUser: () => clearImportedNamebases(state, documentRef),
    onSetGlobalBinding: (target, value) => setGlobalNamebaseBinding(state, documentRef, target, value),
    onSetCultureBinding: (cultureId, target, value) => setCultureNamebaseBinding(state, documentRef, cultureId, target, value),
    onSetAllCultureBindings: (cultureId, value) => {
      const targets = NAMEBASE_BINDING_TARGETS.map(({key}) => key);
      return setCultureNamebaseBinding(state, documentRef, cultureId, targets, value);
    },
    onUndo: () => undoNamebaseEdit(state, documentRef),
    onRedo: () => redoNamebaseEdit(state, documentRef)
  }, {mapPublication, readHistory: () => state.editHistory.getStats()});
  state.panels.namebase = namebasePanel;
  notesPanel = createNotesPanel(documentRef, panelManager, {
    listNotes: () => state.notesDomain?.list?.() || [],
    onCreateStandaloneMode: active => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.NOTE_ADD);
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.NOTE_ADD, "panel-toggle");
    },
    onClose: () => cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.NOTE_ADD, "panel-close"),
    onSelect: row => {
      if (!row?.object || row.orphan) return;
      selectFromPanel("notes-panel", row.object);
      notesPanel.setSelectedNoteId(row.id);
    },
    onLocate: row => {
      if (!row?.object || row.orphan) {
        setFileOperationStatus(documentRef, `无法定位备注“${row?.name || row?.id || "未知"}”：关联对象不存在、已删除或已成为孤儿。`);
        return;
      }
      locateAndSelectObject("notes-panel", row.object, {
        afterSelect: () => notesPanel.setSelectedNoteId(row.id)
      });
    },
    onHover: previewListObject,
    onDelete: row => {
      if (!row?.id) return;
      runtimeActions.edit.notes.delete(row.id, {name: row.name});
    },
    onRename: (row, name) => {
      if (!row?.object || row.orphan) {
        setFileOperationStatus(documentRef, `重命名备注关联对象失败：对象不存在、已删除或已成为孤儿。`);
        return;
      }
      const renameKind = noteRenameTargetKind(row.object);
      if (renameKind === "military" || renameKind === "measurement" || renameKind === "ocean-current") {
        const result = renameKind === "military"
          ? runtimeActions.edit.military.rename(row.object, name)
          : renameKind === "measurement"
            ? runtimeActions.edit.measurements.rename(row.object.id, name)
            : runtimeActions.oceanCurrents.rename(row.object.id, name);
        if (result?.executed) updateNotesPanel(state);
        return result;
      }
      if (!renameKind) {
        setFileOperationStatus(documentRef, "此类备注关联对象暂不支持重命名。");
        return;
      }
      const command = renameKind === "custom-label"
        ? createRenameCustomLabelCommand(row.object.targetId ?? row.object.id, name)
        : renameKind === "zone"
          ? createSetZonePropertiesCommand(row.object.targetId ?? row.object.id, {name})
          : createRenameObjectCommand(row.object, name);
      const execute = () => executeEditCommand(state, documentRef, command, {context: {map: state.map}});
      const result = row.object.kind === OBJECT_KIND.NOTE
        ? executeNotesDomainCommand(state, "notes.set", command, execute, "ui")
        : execute();
      updateEditingInteractionLock(state, documentRef);
      return result;
    },
    onNoteChange: (row, body) => {
      if (!row?.object || row.orphan) return;
      runtimeActions.edit.notes.set(row.object, body, {name: row.name});
    },
    onRescue: (row, patch, map) => {
      if (!row?.id || !map) return;
      const command = createRescueOrphanNoteCommand(map, row.id, patch);
      const result = executeNotesDomainCommand(state, "notes.set", command,
        () => executeEditCommand(state, documentRef, command, {context: {map: state.map}}), "ui");
      if (result?.executed && patch.target) notesPanel.setSelectedNoteId(`${patch.target.kind}:${patch.target.id}`);
    },
    onExport: rows => exportNotesSummary(state, documentRef, rows, runtimeActions.data.exportNotes),
    onImportPreview: (file, mode) => previewNotesImport(state, documentRef, file, mode),
    onImport: (file, mode) => importNotesFile(state, documentRef, file, mode, runtimeActions.edit.notes.import),
    onDeleteBatch: rows => runtimeActions.edit.notes.deleteBatch(rows.map(row => row.id), {confirm: true, label: "批量删除备注"}),
    onUndo: () => {
      return executeHistoryCommand(state, documentRef, "undo");
    },
    onRedo: () => {
      return executeHistoryCommand(state, documentRef, "redo");
    }
  });
  state.panels.notes = notesPanel;
  measurementPanel = createMeasurementPanel(documentRef, panelManager, {
    onLocate: row => {
      locateMeasurement(state, row, documentRef);
    },
    onEdit: row => {
      startMeasurementObjectEdit(state, row, documentRef);
    },
    onStart: () => {
      startMeasurementMode(state, documentRef);
    },
    onClose: () => {
      stopMeasurementMode(state, documentRef, "panel-close");
    },
    onHover: previewListObject,
    onRename: (measurementId, name) => {
      const command = createRenameMeasurementCommand(measurementId, name);
      executeEditCommand(state, documentRef, command);
      updateMeasurementOverlay(state, documentRef);
    },
    onDelete: row => {
      const command = createDeleteMeasurementCommand(row.id);
      const result = executeEditCommand(state, documentRef, command, {
        status: `已删除测量对象 ${row.name || row.id}。`
      });
      if (result.executed && state.measurement.editingMeasurementId === row.id) {
        state.measurement.editingMeasurementId = null;
        state.measurement.points = [];
        cancelMeasurementDrag(state, documentRef);
      }
      updateMeasurementOverlay(state, documentRef);
    },
    onExport: rows => exportMeasurementObjects(state, documentRef, rows, runtimeActions.data.exportMeasurements),
    onUndo: () => {
      return executeHistoryCommand(state, documentRef, "undo", {
        afterRefresh: () => updateMeasurementOverlay(state, documentRef)
      });
    },
    onRedo: () => {
      return executeHistoryCommand(state, documentRef, "redo", {
        afterRefresh: () => updateMeasurementOverlay(state, documentRef)
      });
    }
  });
  state.panels.measurement = measurementPanel;
  riverPanel = createRiverPanel(documentRef, panelManager, {
    onCreateMode: active => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.RIVER_ADD);
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.RIVER_ADD, "panel-toggle");
    },
    onSelect: object => {
      if (state.canvasToolModes.isActive(CANVAS_TOOL_MODE.RIVER_EDIT_WAYPOINT) && Number(object?.id) !== state.riverEdit.waypointRiverId) {
        cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.RIVER_EDIT_WAYPOINT, "target-switch");
      }
      riverPanel.setSelection({object}, state.editingObject);
      selectFromPanel("river-panel", object);
    },
    onLocate: object => {
      locateAndSelectObject("river-panel", object, {
        afterSelect: target => riverPanel.setSelection({object: target}, state.editingObject)
      });
    },
    onRegenerate: () => invokeRuntimeRegenerationFromUi(state, documentRef, () => runtimeActions.generate.regenerate("rivers", {confirm: true})),
    onHover: previewListObject,
    onWaypointMode: (active, object) => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.RIVER_EDIT_WAYPOINT, {riverId: object?.id});
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.RIVER_EDIT_WAYPOINT, "panel-toggle");
    },
    onApplyWaypoint: () => applyRiverWaypointDraft(state, documentRef),
    onReselectWaypoint: () => {
      clearRiverWaypointDraft(state);
      state.panels.river?.setWaypointFeedback?.({tone: "idle", code: "reselect", message: "候选已清除，请重新选择位置。"});
      setRiverWaypointFeedback(documentRef, "请重新选择位置；当前操作尚未保存。");
      setFileOperationStatus(documentRef, "河道控制点候选已清除，请重新选择位置。");
      updateRuntimePanel(documentRef, state);
    },
    onCancelWaypoint: () => cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.RIVER_EDIT_WAYPOINT, "panel-cancel"),
    onRename: (riverId, name) => {
      const object = {kind: "river", id: riverId};
      const context = {map: state.map};
      const command = createRenameObjectCommand(object, name);
      executeEditCommand(state, documentRef, command, {context});
      updateEditingInteractionLock(state, documentRef);
    },
    onRenameVisibleFromNamebase: riverIds => {
      const context = {map: state.map};
      const command = createRenameRiversFromNamebaseCommand(riverIds, {drawSeed: createRandomSeed()});
      executeEditCommand(state, documentRef, command, {
        context,
        status: executed => `已按当前名称库重命名 ${executed.getResult?.().renamed || 0} 条河流。`,
        noopStatus: "当前筛选河流没有可按名称库更新的名称。"
      });
      updateEditingInteractionLock(state, documentRef);
    },
    onDelete: riverId => {
      if (state.canvasToolModes.isActive(CANVAS_TOOL_MODE.RIVER_EDIT_WAYPOINT) && Number(riverId) === state.riverEdit.waypointRiverId) {
        cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.RIVER_EDIT_WAYPOINT, "target-deleted");
      }
      const result = executeDeleteWithPreflight(state, documentRef, {
        kind: OBJECT_KIND.RIVER,
        ids: [riverId],
        createCommand: id => createDeleteRiverCommand(id),
        label: "删除河流"
      });
      updateEditingInteractionLock(state, documentRef);
      return result;
    },
    onDeleteMany: riverIds => {
      if (state.canvasToolModes.isActive(CANVAS_TOOL_MODE.RIVER_EDIT_WAYPOINT) && riverIds.map(Number).includes(state.riverEdit.waypointRiverId)) {
        cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.RIVER_EDIT_WAYPOINT, "target-deleted");
      }
      const result = executeDeleteWithPreflight(state, documentRef, {
        kind: OBJECT_KIND.RIVER,
        ids: riverIds,
        createCommand: id => createDeleteRiverCommand(id),
        label: "批量删除河流"
      });
      updateEditingInteractionLock(state, documentRef);
      return result;
    },
    onClose: () => {
      cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.RIVER_ADD, "panel-close");
      cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.RIVER_EDIT_WAYPOINT, "panel-close");
      if (state.editingObject?.kind === OBJECT_KIND.RIVER) {
        suppressNextRiverPanelOpen = true;
        stopObjectEditing({ifKind: OBJECT_KIND.RIVER});
      }
    },
    onSetWidthFactor: (riverId, widthFactor) => {
      const context = {map: state.map};
      const command = createSetRiverWidthFactorCommand(riverId, widthFactor);
      executeEditCommand(state, documentRef, command, {context});
    },
    onNoteChange: (riverId, body) => {
      const river = state.map?.rivers?.rivers?.find(item => item.id === riverId);
      const context = {map: state.map};
      const command = createSetRiverNoteCommand(riverId, body, {name: river?.name || `河流 #${riverId}`});
      executeEditCommand(state, documentRef, command, {context});
      updateEditingInteractionLock(state, documentRef);
    },
    onUndo: () => {
      return executeHistoryCommand(state, documentRef, "undo");
    },
    onRedo: () => {
      return executeHistoryCommand(state, documentRef, "redo");
    }
  });
  state.panels.river = riverPanel;
  oceanCurrentPanel = createOceanCurrentPanel(documentRef, panelManager, {
    onSelect: current => {
      const object = resolveObject(state.map, {kind: OBJECT_KIND.OCEAN_CURRENT, id: current?.id});
      if (object) selectFromPanel("ocean-current-panel", object);
    },
    onLocate: current => {
      const bounds = oceanCurrentBounds(current);
      if (!bounds) {
        setFileOperationStatus(documentRef, `无法定位洋流“${current?.name || current?.id || "未知"}”：洋流不存在、已删除或缺少有效路径。`);
        return;
      }
      const located = state.renderer.locateBounds(bounds, {status: `洋流 ${current.name || current.id}`});
      if (!located) {
        setFileOperationStatus(documentRef, `无法定位洋流“${current?.name || current?.id || "未知"}”：洋流不存在、已删除或缺少有效路径。`);
        return;
      }
      oceanCurrentPanel.setSelectedId(current.id);
      refreshRuntimeAndPickPanels(documentRef, state);
    },
    onRename: (currentId, name) => runtimeActions.oceanCurrents.rename(currentId, name),
    onRegenerate: () => invokeRuntimeRegenerationFromUi(state, documentRef, () => runtimeActions.oceanCurrents.regenerate()),
    onWorldRebuild: () => runtimeActions.oceanCurrents.rebuildWorld({confirm: true}),
    onReviewConflict: ref => {
      const object = resolveObject(state.map, ref);
      if (!object || !locateAndSelectObject("ocean-current-panel", object)) return;
      const panel = ref.kind === OBJECT_KIND.CITY ? cityPanel : economyPanel;
      panel.open(state.map, state.selection, state.editHistory.getStats());
      if (ref.kind === OBJECT_KIND.CITY) cityPanel.setSelectedCityId(object.id);
      else economyPanel.setSelectedMarketId(object.id);
    },
    onCancelWorldRebuild: () => runtimeActions.oceanCurrents.cancelWorldRebuild(),
    onHover: previewListObject,
    onHighlight: ids => state.renderer.setOceanCurrentHighlights(ids),
    onUndo: () => executeHistoryCommand(state, documentRef, "undo", {afterRefresh: () => updateOceanCurrentPanel(state)}),
    onRedo: () => executeHistoryCommand(state, documentRef, "redo", {afterRefresh: () => updateOceanCurrentPanel(state)})
  });
  state.panels.oceanCurrent = oceanCurrentPanel;
  lakePanel = createLakePanel(documentRef, panelManager, {
    onCreateMode: active => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.LAKE_EXCAVATE, {radius: 0});
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.LAKE_EXCAVATE, "panel-toggle");
    },
    onClose: () => {
      cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.LAKE_EXCAVATE, "panel-close");
      cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.FEATURE_PATCH_SELECT, "panel-close");
    },
    onSelect: object => {
      lakePanel.setSelection({object});
      selectFromPanel("lake-panel", object);
    },
    onLocate: object => {
      locateAndSelectObject("lake-panel", object, {
        afterSelect: target => lakePanel.setSelection({object: target})
      });
    },
    onHover: previewListObject,
    onRename: (lakeId, name) => {
      const object = {kind: OBJECT_KIND.LAKE, id: lakeId};
      const context = {map: state.map};
      const command = createRenameObjectCommand(object, name);
      executeEditCommand(state, documentRef, command, {context});
      updateEditingInteractionLock(state, documentRef);
    },
    onRenameVisibleFromNamebase: lakeIds => {
      const context = {map: state.map};
      const command = createRenameLakesFromNamebaseCommand(lakeIds, {drawSeed: createRandomSeed()});
      executeEditCommand(state, documentRef, command, {
        context,
        status: executed => `已按当前名称库重命名 ${executed.getResult?.().renamed || 0} 个湖泊。`,
        noopStatus: "当前筛选湖泊没有可按名称库更新的名称。"
      });
      updateEditingInteractionLock(state, documentRef);
    },
    onInspectOutlet: (lakeId, outletRiverId) => inspectLakeOutletChange(state.map, lakeId, outletRiverId),
    onApplyOutlet: (lakeId, outletRiverId) => {
      const result = executeEditCommand(state, documentRef, createSetLakeOutletCommand(lakeId, outletRiverId), {
        context: {map: state.map},
        status: `已更新湖泊 #${lakeId} 的出口。`,
        noopStatus: "湖泊出口没有变化。"
      });
      if (result.executed) lakePanel.clearEditor("outlet");
      updateEditingInteractionLock(state, documentRef);
      return result;
    },
    onInspectPatch: draft => inspectFeaturePatch(state.map, draft),
    onPatchSelectMode: (active, draft) => {
      if (active) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.FEATURE_PATCH_SELECT, draft || {});
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.FEATURE_PATCH_SELECT, "panel-toggle");
    },
    onApplyPatch: draft => {
      cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.FEATURE_PATCH_SELECT, "patch-apply");
      const result = executeEditCommand(state, documentRef, createApplyFeaturePatchCommand(draft), {
        context: {map: state.map},
        status: executed => `已完成湖泊 #${executed.getResult?.().lakeId ?? draft?.lakeId} 的局部水陆修正。`
      });
      if (result.executed) lakePanel.clearEditor("patch");
      updateEditingInteractionLock(state, documentRef);
      return result;
    },
    onEditCancel: kind => {
      if (kind === "patch") cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.FEATURE_PATCH_SELECT, "edit-cancel");
      lakePanel.clearEditor(kind);
    },
    onDelete: lakeId => {
      const result = executeDeleteWithPreflight(state, documentRef, {
        kind: OBJECT_KIND.LAKE,
        ids: [lakeId],
        createCommand: id => createDeleteLakeCommand(id),
        label: "填平并删除湖泊"
      });
      updateEditingInteractionLock(state, documentRef);
      return result;
    },
    onDeleteMany: lakeIds => {
      const result = executeDeleteWithPreflight(state, documentRef, {
        kind: OBJECT_KIND.LAKE,
        ids: lakeIds,
        createCommand: id => createDeleteLakeCommand(id),
        label: "批量填平并删除湖泊"
      });
      updateEditingInteractionLock(state, documentRef);
      return result;
    },
    onUndo: () => {
      return executeHistoryCommand(state, documentRef, "undo");
    },
    onRedo: () => {
      return executeHistoryCommand(state, documentRef, "redo");
    }
  });
  state.panels.lake = lakePanel;
  zonePanel = createZonePanel(documentRef, panelManager, ZonePanelComponent, {
    onCreateMode: type => {
      if (type) enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.ZONE_ADD, {type, radius: 1});
      else cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.ZONE_ADD, "panel-toggle");
    },
    onClose: () => cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.ZONE_ADD, "panel-close"),
    onSelect: object => {
      zonePanel.setSelection({object});
      selectFromPanel("zone-panel", object);
    },
    onLocate: object => {
      locateAndSelectObject("zone-panel", object, {
        afterSelect: target => zonePanel.setSelection({object: target})
      });
    },
    onHover: previewListObject,
    onStyleChange: (zoneId, patch) => {
      const context = {map: state.map};
      const command = createSetZoneStyleCommand(zoneId, patch);
      executeEditCommand(state, documentRef, command, {context});
      updateEditingInteractionLock(state, documentRef);
    },
    onPropertiesChange: (zoneId, patch) => {
      executeEditCommand(state, documentRef, createSetZonePropertiesCommand(zoneId, patch), {context: {map: state.map}});
      updateEditingInteractionLock(state, documentRef);
    },
    onDelete: zoneId => {
      const result = executeEditCommand(state, documentRef, createDeleteZoneCommand(zoneId), {
        context: {map: state.map},
        noopStatus: "地区不存在或已被删除。",
        status: `已删除地区 #${zoneId}。`
      });
      updateEditingInteractionLock(state, documentRef);
      return result;
    },
    onRegenerate: async () => {
      try {
        return await invokeRuntimeRegenerationFromUi(state, documentRef, () => runtimeActions.generate.regenerate("zones", {confirm: true}));
      } catch (error) {
        throw createRegenerationUserError("zones", error);
      }
    },
    onUndo: () => {
      return executeHistoryCommand(state, documentRef, "undo");
    },
    onRedo: () => {
      return executeHistoryCommand(state, documentRef, "redo");
    }
  });
  state.panels.zone = zonePanel;
  await renderer.initializeWebGlResourcesForStartup();
  state.renderer = renderer;
  state.riverEdit.session = createRiverWaypointSession({
    onDraftChange: draft => {
      state.riverEdit.waypointDraft = draft;
      const preview = draft || (state.canvasToolModes.isActive(CANVAS_TOOL_MODE.RIVER_EDIT_WAYPOINT) ? state.riverEdit.session?.getPreview?.() : null);
      state.renderer?.setRiverWaypointPreview?.(preview);
      state.panels.river?.setWaypointPreview?.(preview);
      state.panels.river?.setWaypointDraft?.(draft);
      if (draft?.valid) {
        state.panels.river?.setWaypointFeedback?.({
          tone: "valid",
          code: "ok",
          message: "控制点预览尚未保存。"
        });
      }
    }
  });
  selectionStore = new SelectionStore(undefined, object => resolveObject(state.map, object));
  state.selectionStore = selectionStore;
  let previousSelection = null;
  selectionStore.subscribe(({selection, editingObject}, metadata = null) => {
    const selectionStartedAt = performance.now();
    const previousObject = previousSelection?.object;
    previousSelection = selection;
    const nextObject = selection?.object;
    const citySelectionSwitch = previousObject?.kind === OBJECT_KIND.CITY && nextObject?.kind === OBJECT_KIND.CITY;
    const activeRiverId = state.riverEdit.waypointRiverId;
    const selectedRiverId = selection?.object?.kind === OBJECT_KIND.RIVER ? Number(selection.object.id) : null;
    if (state.canvasToolModes.isActive(CANVAS_TOOL_MODE.RIVER_EDIT_WAYPOINT) && selectedRiverId !== activeRiverId) {
      cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.RIVER_EDIT_WAYPOINT, "target-switch");
    }
    renderer.setSelection(selection?.object || null);
    const rendererSelectedAt = performance.now();
    const handled = handleSelectionPanel(state, selection, editingObject, {
      documentRef,
      suppressNextRiverPanelOpen,
      sourcePanelId: metadata?.sourcePanelId || null,
      replayed: metadata?.replayed,
      clearRiverSuppressor: () => {
        suppressNextRiverPanelOpen = false;
      }
    });
    if (!handled || state.panels.objectDetails.isOpen()) {
      state.panels.objectDetails.show(selection, editingObject);
    }
    const panelHandledAt = performance.now();
    if (!citySelectionSwitch) updateEditingInteractionLock(state, documentRef);
    const lockUpdatedAt = performance.now();
    // 省份涂抹只改变归属；调试面板关闭时，不必重建整张诊断列表及重生成下拉框。
    if (metadata?.provinceBrush && (!state.panels.development?.enabled || state.panels.development.collapsed)) {
      state.provinceBrushDiagnosticsPending = true;
      updatePickPanel(documentRef, state);
    } else if (citySelectionSwitch) updatePickPanel(documentRef, state);
    else refreshRuntimeAndPickPanels(documentRef, state);
    const selectionCompletedAt = performance.now();
    if (selection?.object?.kind === OBJECT_KIND.CITY) {
      state.cityEdit.selectionPerformanceSamples.push({
        rendererMs: roundLoadTraceMs(rendererSelectedAt - selectionStartedAt),
        panelMs: roundLoadTraceMs(panelHandledAt - rendererSelectedAt),
        lockMs: roundLoadTraceMs(lockUpdatedAt - panelHandledAt),
        runtimePanelsMs: roundLoadTraceMs(selectionCompletedAt - lockUpdatedAt),
        totalMs: roundLoadTraceMs(selectionCompletedAt - selectionStartedAt)
      });
      if (state.cityEdit.selectionPerformanceSamples.length > 32) state.cityEdit.selectionPerformanceSamples.shift();
    }
  });
  state.editRefreshScheduler = createEditRefreshScheduler({
    state,
    documentRef,
    updateRuntimePanel,
    updatePickPanel,
    applyVisualTheme: (themeId, command) => {
      const map = state.map;
      const history = state.editHistory;
      const action = history.lastLabel === `撤销 ${command?.label}` ? "undo"
        : history.lastLabel === `重做 ${command?.label}` ? "redo" : "execute";
      const pending = {
        map, command, action, themeId,
        undoPosition: history.undoStack.length,
        redoPosition: history.redoStack.length,
        sequence: (state.visualThemeDisplayEditSequence || 0) + 1
      };
      state.visualThemeDisplayEditSequence = pending.sequence;
      state.pendingVisualThemeDisplayEdits = [...(state.pendingVisualThemeDisplayEdits || []).filter(entry => entry.map === map), pending];
      invokeRuntimeDisplayActionFromUi(state, documentRef,
        () => state.runtimeActions.layers.setTheme(themeId, {force: true}),
        {onFailure: () => rollbackFailedVisualThemeEdits(state, documentRef, pending)});
    }
  });
  registerCanvasToolModes(state, documentRef, {stopObjectEditing});
  state.canvasToolModes.subscribe((_active, transition) => {
    const refresh = () => {
      updateEditingInteractionLock(state, documentRef);
      updateRuntimePanel(documentRef, state);
      state.brushCursorPreview?.scheduleRefresh();
    };
    if (transition?.reason === "pointer-miss") documentRef.defaultView.requestAnimationFrame(refresh);
    else refresh();
  });
  state.brushCursorPreview = createBrushCursorPreview(canvas, state, documentRef);
  applyControlPreferencesToRenderer(documentRef, renderer);
  state.operationFeedback = createDelayedOperationFeedback(documentRef);
  state.runtimeOperation = createRuntimeOperationManager({
    setLoading: state.operationFeedback.setRuntimeOperation,
    waitForPaint: () => yieldToBrowser(documentRef),
    beginHealthOperation: (name, detail) => healthMonitor?.beginOperation?.(name, detail),
    recordHealth: (type, detail, severity) => healthMonitor?.record?.(type, detail, severity)
  });
  state.runtimeOperationSnapshot = state.runtimeOperation.getSnapshot();
  state.runtimeOperation.subscribe(snapshot => {
    state.runtimeOperationSnapshot = snapshot;
    documentRef.dispatchEvent(new CustomEvent("webgl-generator-runtime-operation", {
      detail: {
        busy: Boolean(snapshot.busy),
        name: String(snapshot.current?.name || ""),
        message: String(snapshot.current?.message || "")
      }
    }));
    if (snapshot.busy) state.viewPrewarmScheduler?.cancel("foreground-operation");
    else {
      mapPublication.schedule();
      scheduleGpuViewPrewarm(state, documentRef);
      saveState.invalidate();
    }
    state.keyboardShortcuts?.refreshAvailability?.();
    state.panels.oceanCurrent?.updateWorldRebuild?.(snapshot);
  });
  state.mapWorkerCoordinator = createWorkerTaskCoordinator({
    createWorker: () => takePrewarmedComputeWorker(state),
    getBinding: () => createRegenerationWorkerBinding(state),
    validateBinding: binding => validateRegenerationWorkerBinding(state, binding),
    beforeRun: () => state.mapReplicaPatchQueue,
    onFallback: detail => healthMonitor?.record?.("worker-task-fallback", detail, "info")
  });
  state.workerTaskCoordinator = state.mapWorkerCoordinator;
  state.renderTaskCoordinator = state.mapWorkerCoordinator;
  state.viewPrewarmScheduler = createLatestPrewarmScheduler({
    delayMs: 350,
    run: (task, signal) => runGpuViewPrewarmTask(state, documentRef, task, signal),
    isCurrent: task => isGpuViewPrewarmTaskCurrent(state, task),
    onAccepted: (result, task) => {
      const installed = state.renderer?.installGpuResidentShoreSurfacePrewarm?.(result?.layers?.gpuShoreSurface, task.renderBinding) === true;
      state.viewPrewarmStats = {status: installed ? "ready" : "discarded", key: task.key, modes: [...task.modes], worker: result?.worker || null};
    },
    onDiscarded: (task, reason) => {
      state.viewPrewarmStats = {status: "discarded", key: task?.key || "", modes: [...(task?.modes || [])], reason};
    }
  });
  runtimeActions = createRuntimeActions(state, documentRef, {
    locateObject: (object, locateOptions = {}) => locateAndSelectObject(null, object, {
      locate: target => state.renderer.locateObject(target, locateOptions)
    })
  });
  state.runtimeActions = runtimeActions;
  state.saveStatusUi = installMapSaveStatus(documentRef, saveState);
  mapPublication.subscribe(["*"], () => saveState.invalidate());
  subscribeGlobalConfigPreferences(preferences => JSON.stringify(preferences.units), () => saveState.invalidate());
  state.pngPresets = installPngPresets(documentRef, () => state.map);
  state.contentSearch = installMapContentSearch(documentRef, {
    mapPublication,
    getMap: () => state.map,
    getBinding: () => mapRevision.getSnapshot(),
    canLocate: object => state.renderer.canLocateObject(object),
    locate: object => locateAndSelectObject(null, object)
  });
  const cloudStorageRegistry = createCloudStorageRegistry({view: documentRef.defaultView || window});
  state.panels.cloudStorage = createCloudStoragePanel(documentRef, panelManager, cloudStorageRegistry, CloudStoragePanelComponent, {
    onCreatePayload: async ({filenameTemplate} = {}) => {
      const saveTicket = saveState.capture();
      const exported = await runtimeActions.data.exportCompressedAll({download: false, includeBase64: false, includeBlob: true, filenameTemplate});
      return {filename: exported.filename, blob: exported.blob, metadata: exported.metadata, saveTicket};
    },
    onSaved: (payload, file) => saveState.record(payload.saveTicket, "cloud", file.name || ""),
    onPreviewFilename: filenameTemplate => createMapArchiveFilename(state.map, {template: filenameTemplate}),
    onLoadPayload: (payload, sourceFile) => runtimeActions.data.importMap(payload, {confirm: true, source: "ui", sourceFile, toast: true})
  });
  state.panels.cloudStorage.updateFilenamePreview();
  syncSaveFilenameTemplateUi(documentRef, state);
  bindRegenerationLockMapSelection(canvas, state, documentRef);
  bindMeasurementTool(canvas, state, documentRef);
  bindHeightEditing(canvas, state, documentRef);
  bindStateEditing(canvas, state, documentRef);
  bindProvinceEditing(canvas, state, documentRef);
  bindSocialAssignmentEditing(canvas, state, documentRef, "culture");
  bindSocialAssignmentEditing(canvas, state, documentRef, "religion");
  bindBiomeAssignmentEditing(canvas, state, documentRef);
  bindSuitabilityEditing(canvas, state, documentRef);
  bindMarketAssignmentEditing(canvas, state, documentRef);
  bindCityEditing(canvas, state, documentRef);
  bindMarkerEditing(canvas, state, documentRef);
  state.riverEdit.controlPointDrag = bindRiverControlPointEditing(canvas, state, documentRef);
  bindObjectCreationTools(canvas, state, documentRef);
  bindCustomLabelDrag(state, documentRef);
  state.labelPathEditor = bindLabelPathEditor(documentRef, state, (object, patch) => applyLabelLayoutPatch(state, documentRef, object, patch));
  bindEditingInteractionLock(canvas, state);

  const runtimePanelHandlers = {
    onMapName: value => {
      const mapName = normalizeMapName(value);
      state.options = {...(state.options || {}), mapName};
      if (state.map) {
        state.map.options = {...(state.map.options || {}), mapName};
        state.map.metadata = {...(state.map.metadata || {}), name: mapName};
      }
      saveState.invalidate();
      state.panels.cloudStorage?.updateFilenamePreview?.();
      syncSaveFilenameTemplateUi(documentRef, state);
    },
    onMapFilenameTemplate: (value, commit = false) => {
      state.panels.cloudStorage?.updateFilenameTemplate?.(value, {commit});
      syncSaveFilenameTemplateUi(documentRef, state);
    },
    onGenerate: () => requestGenerate(state, documentRef, runtimeActions),
    onGenerateMapTemplate: () => requestMapTemplateGeneration(state, documentRef, runtimeActions),
    onRandomSeed: () => {
      setSeedInput(documentRef, createRandomSeed());
      requestGenerate(state, documentRef, runtimeActions);
    },
    onFitView: () => runtimeActions.layers.fitView(),
    onShowOceanHeight: showOceanHeight => invokeRuntimeDisplayActionFromUi(state, documentRef, () => runtimeActions.layers.setShowOceanHeight(showOceanHeight)),
    onSmoothCellBorders: smoothCellBorders => invokeRuntimeDisplayActionFromUi(state, documentRef, () => runtimeActions.layers.setSmoothCellBorders(smoothCellBorders)),
    onMapEdgeFade: mapEdgeFade => invokeRuntimeDisplayActionFromUi(state, documentRef, () => runtimeActions.layers.setMapEdgeFade(mapEdgeFade)),
    onVisualTheme: visualTheme => invokeRuntimeDisplayActionFromUi(state, documentRef, () => runtimeActions.layers.setTheme(visualTheme)),
    onCreateVisualTheme: () => runtimeActions.layers.createTheme(),
    onExportVisualTheme: () => runtimeActions.layers.exportTheme(currentVisualThemeId(documentRef), {download: true}),
    onImportVisualTheme: file => importVisualThemeFile(state, documentRef, file, runtimeActions.layers.importTheme),
    onUpdateVisualTheme: (token, color) => runtimeActions.layers.updateTheme(currentVisualThemeId(documentRef), {[token]: color}),
    onStateBorderBlend: patch => invokeRuntimeDisplayActionFromUi(state, documentRef, () => runtimeActions.layers.setStateBorderBlend(patch)),
    onDeleteVisualTheme: () => runtimeActions.layers.deleteTheme(currentVisualThemeId(documentRef)),
    onShowHoverInfo: showHoverInfo => runtimeActions.layers.setShowHoverInfo(showHoverInfo),
    onMaxCityLabels: maxCityLabels => invokeRuntimeDisplayActionFromUi(state, documentRef, () => runtimeActions.layers.setMaxCityLabels(maxCityLabels)),
    onPatchLabelStyle: (styleType, patch) => runtimeActions.edit.labels.setStyle(styleType, patch),
    onResetLabelStyle: styleType => runtimeActions.edit.labels.resetStyle(styleType),
    onResetAllLabelStyles: () => runtimeActions.edit.labels.resetStyles(),
    onUnitPreferences: () => {
      renderer.setUnitPreferences(readControlPreferences(documentRef).units);
      refreshPanelsForEdit(state, {derived: ["object-panels"]});
      refreshRuntimeAndPickPanels(documentRef, state);
      updateMeasurementOverlay(state, documentRef);
    },
    onClimateControls: () => applyClimateControls(state, documentRef, runtimeActions.climate.apply),
    onLayerVisible: (layer, visible) => invokeRuntimeDisplayActionFromUi(state, documentRef, () => runtimeActions.layers.setVisible(layer, visible)),
    onLayerGroupVisible: (layers, visible, choice) => invokeRuntimeDisplayActionFromUi(state, documentRef, () =>
      runtimeActions.layers.setManyVisible(layers.map(layer => [layer, choice?.[layer] ?? visible]))),
    onOpenGenerationPanel: () => {
      state.panels.generation.open();
    },
    onOpenHeightPanel: () => {
      state.panels.height.open(state.editHistory.getStats());
    },
    onOpenStatePanel: () => {
      openSelectionAwarePanel({
        kind: OBJECT_KIND.STATE,
        beforeOpen: object => state.panels.state.setTargetStateId(object.id),
        open: () => state.panels.state.open(state.map, state.editHistory.getStats())
      });
    },
    onOpenGovernmentPanel: () => {
      openSelectionAwarePanel({
        kind: OBJECT_KIND.STATE,
        beforeOpen: object => state.panels.government.setSelectedStateId(object.id),
        open: () => state.panels.government.open(state.map, state.selection, state.editHistory.getStats())
      });
    },
    onOpenProvincePanel: () => {
      openSelectionAwarePanel({
        kind: OBJECT_KIND.PROVINCE,
        beforeOpen: object => state.panels.province.setSelectedProvinceId(object.id),
        open: () => state.panels.province.open(state.map, state.selection, state.editHistory.getStats())
      });
    },
    onOpenCityPanel: () => {
      openSelectionAwarePanel({
        kind: OBJECT_KIND.CITY,
        beforeOpen: object => state.panels.city.setSelectedCityId(object.id),
        open: () => state.panels.city.open(state.map, state.selection, state.editHistory.getStats())
      });
    },
    onOpenBiomePanel: () => {
      state.panels.biome.open(state.map, state.editHistory.getStats());
    },
    onOpenClimatePanel: () => {
      state.panels.climate.open(state.map, state.editHistory.getStats());
    },
    onOpenPopulationPanel: () => {
      state.panels.population.open(state.map, state.editHistory.getStats());
    },
    onOpenEmblemPanel: () => {
      state.panels.emblem.open(state.map, state.editHistory.getStats());
    },
    onOpenFeaturePanel: () => {
      state.panels.feature.open(state.map, state.editHistory.getStats());
    },
    onOpenCulturePanel: () => {
      openSelectionAwarePanel({
        kind: OBJECT_KIND.CULTURE,
        beforeOpen: object => state.panels.culture.setSelectedCultureId(object.id),
        open: () => state.panels.culture.open(state.map, state.selection, state.editHistory.getStats())
      });
    },
    onOpenReligionPanel: () => {
      openSelectionAwarePanel({
        kind: OBJECT_KIND.RELIGION,
        beforeOpen: object => state.panels.religion.setSelectedReligionId(object.id),
        open: () => state.panels.religion.open(state.map, state.selection, state.editHistory.getStats())
      });
    },
    onOpenDiplomacyPanel: () => {
      openSelectionAwarePanel({
        kind: OBJECT_KIND.STATE,
        beforeOpen: object => state.panels.diplomacy.setSelectedStateId(object.id),
        open: () => state.panels.diplomacy.open(state.map, state.selection, state.editHistory.getStats())
      });
    },
    onOpenEconomyPanel: () => {
      openSelectionAwarePanel({
        kind: OBJECT_KIND.TRADE_FLOW,
        open: () => state.panels.economy.open(state.map, state.selection, state.editHistory.getStats()),
        afterOpen: object => state.panels.economy.setSelectedDealId?.(object.id)
      });
    },
    onOpenMilitaryPanel: () => {
      openSelectionAwarePanel({
        kind: OBJECT_KIND.MILITARY,
        beforeOpen: object => state.panels.military.setSelectedRegimentId(object.id),
        open: () => state.panels.military.open(state.map, state.selection, state.editHistory.getStats())
      });
    },
    onOpenRiverPanel: () => {
      state.panels.river.open(state.map, state.selection, state.editHistory.getStats(), state.editingObject);
    },
    onOpenOceanCurrentPanel: () => {
      state.panels.oceanCurrent.open(state.map, state.editHistory.getStats());
    },
    onOpenLakePanel: () => {
      state.panels.lake.open(state.map, state.selection, state.editHistory.getStats());
    },
    onOpenZonePanel: () => {
      openSelectionAwarePanel({
        kind: OBJECT_KIND.ZONE,
        beforeOpen: () => state.panels.zone.setSelection(state.selection),
        open: () => state.panels.zone.open(state.map, state.selection, state.editHistory.getStats())
      });
    },
    onOpenRoutePanel: () => {
      openSelectionAwarePanel({
        kind: OBJECT_KIND.ROUTE,
        beforeOpen: object => state.panels.route.setSelectedRouteId(object.id),
        open: () => state.panels.route.open(state.map, state.selection, state.editHistory.getStats())
      });
    },
    onOpenMarkerPanel: () => {
      openSelectionAwarePanel({
        kind: OBJECT_KIND.MARKER,
        beforeOpen: object => state.panels.marker.setSelectedMarkerId(object.id),
        open: () => state.panels.marker.open(state.map, state.selection, state.editHistory.getStats())
      });
    },
    onOpenLabelNamingPanel: () => {
      openSelectionAwarePanel({
        kind: OBJECT_KIND.LABEL,
        beforeOpen: object => state.panels.labelNaming.setSelectedLabelKey(labelKeyForObject(object)),
        open: () => state.panels.labelNaming.open(state.map, state.selection, state.editHistory.getStats())
      });
    },
    onOpenNotesPanel: () => {
      state.panels.notes.open(state.map, state.selection, state.editHistory.getStats());
    },
    onOpenMeasurementPanel: () => {
      state.panels.measurement.open(state.map, state.editHistory.getStats());
    },
    onOpenNamebasePanel: () => {
      state.panels.namebase.open(state.map, {history: state.editHistory.getStats()});
    },
    onSaveLocalFile: () => {
      void saveMapToLocalFile(state, documentRef, runtimeActions.data.exportCompressedAll);
    },
    onSaveBrowserStorage: () => {
      void saveMapToBrowserStorage(state, documentRef, runtimeActions.data.saveBrowserMap);
    },
    onOpenCloudStorage: mode => {
      state.panels.cloudStorage.open({mode});
    },
    onExportImage: () => exportMapImage(state, documentRef, runtimeActions.data.exportPNG),
    onExportHeightmapImage: () => exportHeightmapImage(state, documentRef, runtimeActions.data.exportHeightmapPNG),
    onExportMapData: () => exportMapData(state, documentRef, runtimeActions.data.exportMap),
    onExportCompressedMapData: () => {
      void exportCompressedMapData(state, documentRef, runtimeActions.data.exportCompressedAll);
    },
    onExportGeoJson: () => exportGeoJson(state, documentRef, runtimeActions.data.exportGEO),
    onExportFeatureGeoJson: () => exportFeatureGeoJson(state, documentRef, runtimeActions.data.exportFeatureGEO),
    onExportMapImportDiagnostic: () => exportMapImportDiagnostic(state, documentRef, runtimeActions.data.exportImportDiagnostic),
    onImportMapData: file => importMapData(state, documentRef, file, runtimeActions.data.importMap),
    onImportGeoData: file => importGeoData(state, documentRef, file, runtimeActions.data.importGEO),
    onImportHeightmapImage: payload => importHeightmapImage(state, documentRef, payload, runtimeActions.data.importHeightmap),
    onRegenerate: (kind, regenerationOptions = {}) => invokeRuntimeRegenerationFromUi(
      state,
      documentRef,
      () => runtimeActions.generate.regenerate(kind, {confirm: true, ...regenerationOptions})
    ),
    onDebugModeChange: () => updatePickPanel(documentRef, state),
    onMode: mode => invokeRuntimeDisplayActionFromUi(state, documentRef, () => runtimeActions.layers.setViewMode(mode))
  };
  wrapControlPanelChildOpeners(runtimePanelHandlers, panelManager);
  bindRuntimePanel(documentRef, runtimePanelHandlers);

  const view = documentRef.defaultView || window;
  view.__webglGeneratorApp = state;
  const consoleApi = installConsoleApi(documentRef, state, {actions: runtimeActions});
  state.panels.development?.configureAiBridge?.(bridgeOptions => import("./ai-browser-bridge.js")
    .then(module => module.startAiBrowserBridge({api: consoleApi, documentRef, ...bridgeOptions})));
  state.keyboardShortcuts = installKeyboardShortcuts(documentRef, {
    canExecute: item => canExecuteKeyboardShortcut(state, item),
    execute: item => executeKeyboardShortcut(state, documentRef, item, runtimePanelHandlers),
    onDisabled: item => showMapToast(documentRef, `${item.label}当前不可用`, 1800, {tone: "error"}),
    onError: (error, item) => showMapToast(documentRef, `${item.label}失败：${error?.message || error}`, 2600, {tone: "error"})
  });
  healthMonitor?.record?.("app-ready", {hasCanvas: Boolean(canvas)}, "info");
  void restoreBrowserStoredMapOrGenerate(state, documentRef);
  return state;
}

function queueCommandMapReplicaPatch(state, mutation, before, after, {includeCompute = true} = {}) {
  if (!includeCompute) return;
  const previous = state.mapReplicaPatchQueue || Promise.resolve();
  const coordinators = [state.mapWorkerCoordinator || state.workerTaskCoordinator];
  const active = coordinators.map(coordinator => ({coordinator, session: coordinator?.getSessionSnapshot?.()}))
    .filter(({session}) => session && ["idle", "patching"].includes(session.status) && session.binding?.mapIdentity === after.mapIdentity);
  if (!active.length) return;
  const sourceMap = state.map;
  // 小补丁在本次提交取值，下一笔或紧接着的撤销可以继续排队。
  const capture = async () => {
    const preparedFields = mutation.command?.getPreparedReplicaFieldWrites?.(mutation.action);
    if (preparedFields) return preparedFields;
    const command = mutation.command;
    if (!command?.effects?.captureReplicaInPackets && (command?.getReplicaRows || command?.getReplicaFields || command?.getReplicaSplices)
      && (command.effects?.changedGridCells?.length || 0) <= 4096) {
      return captureCommandMapReplicaWrites({map: sourceMap, command});
    }
    return new Promise(resolve => globalThis.setTimeout(resolve, 0)).then(() => captureCommandMapReplicaWritesAsync({
      map: sourceMap,
      command: mutation?.command,
      budgetMs: 4,
      isCurrent: () => state.map === sourceMap && state.mapRevision.getSnapshot().mapRevision === after.mapRevision
    }));
  };
  const capturedWritesOutcome = capture().then(
    value => ({ok: true, value}),
    error => ({ok: false, error})
  );
  const nextBinding = {...createRegenerationWorkerBinding(state), mapRevision: after.mapRevision};
  const patchPromise = previous.catch(() => {}).then(async () => {
    const capturedWrites = await capturedWritesOutcome;
    if (!capturedWrites.ok) throw capturedWrites.error;
    // 先让本次输入交还浏览器，副本严格按提交顺序发送。
    if (mutation.command?.effects?.cellAttributePatch && mutation.command.effects.changedGridCells?.length) {
      await new Promise(resolve => globalThis.setTimeout(resolve, 0));
    }
    if (!capturedWrites.value.length) {
      invalidateMapReplicaCoordinators(state, includeCompute, "map-revision-unpatchable");
      throw Object.assign(new Error("地图副本 mutation 没有可同步写集"), {code: "map_replica_patch_capture_empty"});
    }
    const sessions = active.map(({coordinator}) => coordinator.getSessionSnapshot?.()).filter(Boolean);
    const checksums = new Set(sessions.map(session => session.checksum).filter(Boolean));
    if (sessions.length !== active.length || checksums.size !== 1 || sessions.some(session => !session.checksum || Number(session.binding?.mapRevision) !== Number(before.mapRevision))) {
      throw Object.assign(new Error("地图副本 checksum 或 revision 不连续"), {code: "map_replica_checksum_mismatch"});
    }
    return createCommandMapReplicaPatch({
      map: state?.map,
      command: mutation?.command,
      action: mutation?.action,
      mapIdentity: after.mapIdentity,
      baseRevision: before.mapRevision,
      targetRevision: after.mapRevision,
      patchId: `history:${mutation?.action || "mutation"}:${after.mapRevision}`,
      baseChecksum: sessions[0].checksum,
      capturedWrites: capturedWrites.value
    });
  });
  const operations = active.map(({coordinator, session}) => coordinator.applySessionPatch(session.id, patchPromise, nextBinding)
    .catch(error => {
      coordinator.invalidateSession("map-replica-patch-failed");
      throw error;
    }));
  state.mapReplicaPatchQueue = Promise.all(operations).catch(() => {});
}

function invalidateMapReplicaCoordinators(state, includeCompute, reason) {
  if (!includeCompute) return;
  (state?.mapWorkerCoordinator || state?.workerTaskCoordinator)?.invalidateSession?.(reason);
}

function takePrewarmedComputeWorker(state) {
  const worker = state.prewarmedComputeWorkers?.shift?.();
  return worker || new ComputeWorker();
}

function scheduleComputeWorkerPrewarm(state, documentRef) {
  if (!state?.map || state.prewarmedComputeWorkers?.length >= 2 || state.computeWorkerPrewarmHandle) return false;
  const view = documentRef.defaultView || window;
  const prewarm = () => {
    state.computeWorkerPrewarmHandle = null;
    if (!state.map) return;
    while (state.prewarmedComputeWorkers.length < 2) {
      try {
        state.prewarmedComputeWorkers.push(new ComputeWorker());
      } catch {
        break;
      }
    }
  };
  if (typeof view.requestIdleCallback === "function") {
    state.computeWorkerPrewarmHandle = {kind: "idle", id: view.requestIdleCallback(prewarm, {timeout: 1000})};
  } else {
    state.computeWorkerPrewarmHandle = {kind: "timeout", id: view.setTimeout(prewarm, 0)};
  }
  return true;
}

function scheduleGpuViewPrewarm(state, documentRef) {
  const scheduler = state?.viewPrewarmScheduler;
  if (!scheduler || !state?.map || !state?.renderer || state.runtimeOperationSnapshot?.busy) return false;
  const modes = ["height", "states", "provinces"].filter(mode => state.renderer.needsGpuResidentShoreSurfacePrewarm?.(mode));
  if (!modes.length) {
    scheduler.schedule(null);
    return false;
  }
  const workerBinding = createRegenerationWorkerBinding(state);
  const renderBinding = state.renderer.surfaceResourceOwner;
  if (!renderBinding) return false;
  const viewOptions = structuredClone(state.renderer.viewOptions || {});
  const key = JSON.stringify([
    workerBinding.mapIdentity, workerBinding.mapRevision, workerBinding.topologyRevision,
    renderBinding.renderGeneration, viewOptions.showOceanHeight, viewOptions.smoothCellBorders,
    viewOptions.visualTheme?.id || "default", modes
  ]);
  scheduler.schedule({key, map: state.map, workerBinding, renderBinding: {...renderBinding}, modes, viewOptions, documentRef});
  state.viewPrewarmStats = {status: "queued", key, modes: [...modes]};
  return true;
}

function isGpuViewPrewarmTaskCurrent(state, task) {
  return state?.map === task?.map
    && validateRegenerationWorkerBinding(state, task.workerBinding)
    && sameRenderResourceBinding(state.renderer?.surfaceResourceOwner, task.renderBinding)
    && task.modes.some(mode => state.renderer?.needsGpuResidentShoreSurfacePrewarm?.(mode));
}

async function runGpuViewPrewarmTask(state, documentRef, task, signal) {
  const coordinator = createWorkerTaskCoordinator({
    createWorker: () => new ComputeWorker(),
    getBinding: () => task.workerBinding,
    validateBinding: binding => sameRegenerationWorkerBinding(binding, task.workerBinding) && isGpuViewPrewarmTaskCurrent(state, task)
  });
  const renderer = state.renderer;
  const size = renderer.canvasSize || {};
  return coordinator.run("render.prepare", {
    map: task.map,
    binding: task.renderBinding,
    layers: ["gpu-shore-surface"],
    gpuShoreSurfaceModes: task.modes,
    viewOptions: task.viewOptions,
    camera: {...(renderer.camera || {})},
    canvas: {
      width: Number(renderer.canvas?.width || size.width) || 1,
      height: Number(renderer.canvas?.height || size.height) || 1,
      clientWidth: Number(size.cssWidth || renderer.canvas?.width) || 1,
      clientHeight: Number(size.cssHeight || renderer.canvas?.height) || 1
    }
  }, {
    binding: task.workerBinding,
    signal,
    allowFallback: false,
    streamBudgetMs: 4,
    streamSliceBytes: 128 * 1024,
    streamYieldToMain: () => yieldToBrowser(documentRef)
  });
}

function invokeRuntimeDisplayActionFromUi(state, documentRef, task, {onFailure = null} = {}) {
  void Promise.resolve().then(task).catch(error => {
    if (isSupersededDisplayIntent(error)) return;
    try { onFailure?.(error); }
    catch (rollbackError) {
      state.healthMonitor?.record?.("visual-theme-rollback-failed", {message: rollbackError?.message || String(rollbackError)}, "error");
    }
    showMapToast(documentRef, runtimeDisplayActionErrorMessage(error), 2800, {tone: "error"});
    restoreRuntimeDisplayControls(state, documentRef);
  });
}

function rollbackFailedVisualThemeEdits(state, documentRef, failed) {
  if (state.map !== failed.map || failed.command?.domain !== "visual-theme") return;
  const pending = (state.pendingVisualThemeDisplayEdits || [])
    .filter(entry => entry.map === failed.map && entry.sequence <= failed.sequence);
  if (!pending.includes(failed)) return;
  let rolledBack = false;
  for (const entry of pending.reverse()) {
    const {command, action, undoPosition, redoPosition} = entry;
    const restored = action === "undo"
      ? state.editHistory.restoreFailedUndo(command, {map: failed.map}, undoPosition)
      : action === "redo"
        ? state.editHistory.restoreFailedRedo(command, {map: failed.map}, redoPosition)
        : state.editHistory.rollbackExecutedCommand(command, {map: failed.map});
    if (!restored) throw new Error(`主题显示失败后无法恢复历史动作：${action} ${command.label}`);
    rolledBack = true;
    state.pendingVisualThemeDisplayEdits = state.pendingVisualThemeDisplayEdits.filter(item => item !== entry);
  }
  if (!rolledBack) return;
  persistUserVisualThemes(documentRef.defaultView?.localStorage);
  documentRef.dispatchEvent(new CustomEvent("webgl-generator-visual-themes-changed", {
    detail: {current: state.renderer?.visualTheme?.id || "default", options: visualThemeOptions(),
      userTheme: isUserVisualTheme(state.renderer?.visualTheme?.id)
        ? exportVisualThemeDocument(state.renderer.visualTheme.id) : null}
  }));
  syncLabelStylesUi(state, documentRef);
  updateRuntimePanel(documentRef, state);
}

function commitPresentedVisualThemeEdits(state, throughSequence) {
  state.pendingVisualThemeDisplayEdits = (state.pendingVisualThemeDisplayEdits || [])
    .filter(entry => entry.sequence > throughSequence && entry.map === state.map);
}

function invokeRuntimeRegenerationFromUi(state, documentRef, task) {
  if (!state.runtimeOperationSnapshot?.busy) return task();
  const message = "地图正在载入或更新，完成后即可重新生成。";
  showMapToast(documentRef, message, 2400);
  return Promise.resolve({
    executed: false,
    busy: true,
    error: {code: "operation_busy", message}
  });
}

function runtimeDisplayActionErrorMessage(error) {
  if (error?.code === "operation_busy") return "当前已有地图操作正在进行，请稍后再试";
  if (error?.code === "operation_obsolete") return "地图状态已变化，请重新设置";
  if (error?.code === "worker_build_mismatch") return "页面与后台版本不一致，请先保存地图后刷新页面";
  return "显示设置未能应用，请稍后重试";
}

function restoreRuntimeDisplayControls(state, documentRef) {
  const renderer = state.renderer;
  const rendererLayers = renderer?.layerVisibility || {};
  const colorMode = renderer?.colorMode || "height";
  const visualTheme = renderer?.visualTheme?.id || "default";
  const showOceanHeight = Boolean(renderer?.viewOptions?.showOceanHeight);
  const smoothCellBorders = renderer?.viewOptions?.smoothCellBorders !== false;
  const mapEdgeFade = renderer?.viewOptions?.mapEdgeFade === true;
  const stateBorderBlend = normalizeStateBorderBlendStyle(renderer?.viewOptions?.stateBorderBlend);
  const maxCityLabels = Number(renderer?.labelOptions?.maxCityLabels) || DEFAULT_MAX_CITY_LABELS;
  setActiveModeButton(documentRef, colorMode);
  syncRuntimeControlValue(documentRef, "visual-theme-preset", visualTheme);
  syncRuntimeBooleanControl(documentRef.getElementById("show-ocean-height"), showOceanHeight);
  syncRuntimeBooleanControl(documentRef.getElementById("smooth-cell-borders"), smoothCellBorders);
  syncRuntimeBooleanControl(documentRef.getElementById("map-edge-fade"), mapEdgeFade);
  syncRuntimeControlValue(documentRef, "max-city-labels", maxCityLabels);
  for (const control of documentRef.querySelectorAll("[data-layer]")) {
    const layer = control.dataset.layer;
    if (!Object.prototype.hasOwnProperty.call(rendererLayers, layer)) continue;
    syncRuntimeBooleanControl(control, rendererLayers[layer]);
  }
  updateControlPreferences(documentRef, {colorMode, visualTheme, showOceanHeight, smoothCellBorders, mapEdgeFade, stateBorderBlend, maxCityLabels,
    layers: normalizeLayerVisibilityPreferences(rendererLayers)});
  syncLayerGroupControls(documentRef, rendererLayers);
  updateRuntimePanel(documentRef, state);
}

function createRuntimeActions(state, documentRef, options = {}) {
  const operation = state.runtimeOperation;
  // 界面提供可等待的操作上下文，控制台主入口与历史别名继续同步返回。
  const exportMap = (options = {}, context = null) => context && options.download && options.includeText === false
    ? downloadMapJsonViaWorker(state, documentRef, context)
    : exportAllMapData(state, documentRef, options);
  state.notesDomain ||= createNotesDomainRuntime({
    getMap: () => state.map,
    getLegacyRevision: () => state.mapRevision.getCoreSnapshot(),
    getHistoryFingerprint: () => JSON.stringify(state.editHistory.getStats({affectedLimit: 50}))
  });
  state.markersDomain ||= createMarkersPresentationRuntime({
    getMap: () => state.map,
    getLegacyRevision: () => state.mapRevision.getCoreSnapshot(),
    getHistoryFingerprint: () => JSON.stringify(state.editHistory.getStats({affectedLimit: 50}))
  });
  const displayIntents = createLatestDisplayIntentQueue();
  const runDisplayMutation = (name, apply, rollback, {gpuResident = false, intentKey = name, capturePrevious = () => undefined} = {}) => displayIntents.run(async intent => {
    const previous = capturePrevious();
    const useGpuResident = typeof gpuResident === "function" ? gpuResident() : gpuResident;
    const restore = () => rollback?.(previous, useGpuResident);
    const applyCurrent = () => apply(useGpuResident);
    const activeName = state.runtimeOperationSnapshot?.current?.name || "";
    const onCommitted = () => {
      if (state.renderer?.workerRenderInstallSuspended > 0) return;
      const syncAll = intent.isLatestGlobal();
      if (syncAll) restoreRuntimeDisplayControls(state, documentRef);
      if (intentKey === "view-mode") {
        const colorMode = state.renderer?.colorMode;
        if (colorMode) {
          if (!syncAll) {
            setActiveModeButton(documentRef, colorMode);
            updateRuntimePanel(documentRef, state);
          }
          updatePickPanel(documentRef, state);
        }
      }
    };
    const viewingDuringHeightUpdate = intentKey === "view-mode" && activeName.startsWith("edit.height.rebuild");
    if (viewingDuringHeightUpdate || (state.renderer?.workerRenderInstallSuspended > 0 && !activeName.startsWith("layers."))) {
      try {
        const result = await applyCurrent();
        onCommitted();
        return result;
      } catch (error) {
        await restore();
        throw error;
      }
    }
    if (useGpuResident) {
      return operation.run(name, async context => {
        const startedAt = performance.now();
        try {
          const renderer = state.renderer;
          const previous = renderer?.lastDraw;
          const deferCheck = Boolean(renderer?.gl?.fenceSync && renderer?.checkDisplayFrame);
          const result = await apply(useGpuResident, deferCheck ? {checkGlError: false} : undefined);
          const frame = renderer?.lastDraw;
          if (deferCheck && frame && frame !== previous && !frame.glErrorChecked) await renderer.checkDisplayFrame(frame);
          onCommitted();
          const totalMs = roundWorkerTelemetryMs(performance.now() - startedAt);
          state.lastDisplayRenderWorker = {
            localGpu: true,
            operation: {id: context?.id || "", name},
            layers: [],
            surface: {mode: "gpu-cell-attributes", scope: "all", cells: state.map?.grid?.cells?.i?.length || 0, colorBytes: 0, baseBytes: 0},
            cache: {reused: true, gpuResident: true},
            worker: {mode: "gpu-resident", telemetry: {inputPackets: 0, outputPackets: 0, computeMs: 0, renderPrepareMs: 0}},
            session: state.mapWorkerCoordinator?.getSessionSnapshot?.() || null,
            timings: {applyMs: totalMs, workerMs: 0, installPrepareMs: 0, installCommitMs: 0, sessionCommitMs: 0, resumeMs: 0, suspendedMs: 0, totalMs}
          };
          return result;
        } catch (error) {
          await restore();
          throw error;
        }
      }, {message: "正在整理地图画面"});
    }
    return operation.run(name, async context => {
      let selfHealAttempts = 0;
      while (true) {
        try {
          const result = await applyRuntimeDisplayMutationViaWorker(state, documentRef, context, {apply: applyCurrent, rollback: restore, onCommitted, isIntentCurrent: intent.isCurrent});
          if (selfHealAttempts > 0 && state.lastDisplayRenderWorker) state.lastDisplayRenderWorker.selfHeal = {attempts: selfHealAttempts, reason: "stale-session"};
          return result;
        } catch (error) {
          if (!intent.isCurrent()) throw error;
          if (selfHealAttempts > 0 || !isRetryableDisplaySessionError(error)) throw error;
          selfHealAttempts += 1;
          state.mapWorkerCoordinator?.invalidateSession?.("display-session-self-heal");
          state.healthMonitor?.record?.("worker-session-self-heal", {name, attempt: selfHealAttempts}, "info");
        }
      }
    }, {message: "正在整理地图画面"});
  }, {key: intentKey});
  const runMapReplace = (name, task, message, overrides = {}) => {
    let loadingOwner = "";
    let mapReplaceOperationId = null;
    const config = {
      message,
      loading: false,
      // 整图替换由 loading / load-stage / LongTask 三套门分别监控；
      // 不能再把 Worker 等待的整段墙钟当成一次同步 operation stall。
      measureHealthOperation: false,
      snapshot: async context => {
        mapReplaceOperationId = context.id;
        loadingOwner = `map-replace:${context.id}`;
        setMythicGenerationLoading(documentRef, true, message, loadingOwner);
        try {
          await yieldToBrowser(documentRef);
          return captureMapReplaceSnapshot(state, documentRef);
        } catch (error) {
          clearOwnedGenerationLoading(documentRef, loadingOwner);
          throw error;
        }
      },
      rollback: (snapshot, error, context) => restoreMapReplaceSnapshot(state, documentRef, snapshot, error, context),
      ...overrides
    };
    return operation.run(name, task, config).finally(() => {
      if (mapReplaceOperationId !== null) {
        invalidatePendingMapAdoptionBindingOwner(state, `${name}-finalize`, mapReplaceOperationId);
      }
      if (loadingOwner) clearOwnedGenerationLoading(documentRef, loadingOwner);
    });
  };
  return {
    history: {
      get: (options = {}) => state.editHistory.getStats(options),
      undo: () => executeHistoryCommand(state, documentRef, "undo"),
      redo: () => executeHistoryCommand(state, documentRef, "redo")
    },
    regenerationLocks: {
      list: (lockOptions = {}) => listRegenerationLocksViaApi(state, lockOptions),
      status: reference => getRegenerationLockStatus(state.map, reference),
      inspect: (references, locked) => inspectRegenerationLocksViaApi(state, references, locked),
      set: (reference, locked, lockOptions = {}) => setRegenerationLockViaApi(state, documentRef, reference, locked, lockOptions),
      setMany: (references, locked, lockOptions = {}) => setRegenerationLocksViaApi(state, documentRef, references, locked, lockOptions),
      clearKind: (kind, lockOptions = {}) => clearRegenerationLocksViaApi(state, documentRef, kind, lockOptions)
    },
    grid: {
      inspectWrite: document => inspectGridStructureWrite(state.map, state.mapRevision, document),
      applyWrite: (document, gridOptions = {}) => operation.run("grid.applyWrite", context => applyGridTopologyViaApi(state, documentRef, {document, options: gridOptions, context}), {message: "正在更新地图网格"}),
      inspectRefinement: (gridOptions = {}) => inspectGridRefinement(state.map, state.mapRevision, gridOptions),
      refine: (gridOptions = {}) => operation.run("grid.refine", context => applyGridTopologyViaApi(state, documentRef, {options: gridOptions, context}), {message: "正在细分现有地图网格"})
    },
    generate: {
      getOptions: () => getGenerationOptionsViaApi(state, documentRef),
      setOptions: (patch = {}) => setGenerationOptionsViaApi(state, documentRef, patch),
      listMapTemplates: () => listPublicMapTemplates(),
      getMapTemplate: templateId => getPublicMapTemplate(templateId),
      createFromTemplate: (request = {}) => runMapReplace(
        "generate.createFromTemplate",
        context => generateMapTemplateViaApi(state, documentRef, request, context),
        "正在创建地图场景"
      ),
      newMap: (options = {}) => runMapReplace("generate.newMap", context => generateNewMapViaApi(state, documentRef, options, context), loadingMessage("generate")),
      rerollSeed: (options = {}) => runMapReplace("generate.rerollSeed", context => rerollSeedViaApi(state, documentRef, options, context), loadingMessage("generate")),
      regenerate: (kind, options = {}) => operation.run("generate.regenerate", async context => {
        const profileStartedAt = documentRef.defaultView?.performance?.now?.() ?? Date.now();
        let visibleLoading = regenerationLoadingState(kind, "initial");
        const loadingOwner = `regenerate:${context.id}`;
        const visibleOperation = Object.create(context);
        visibleOperation.report = (stage, detail = {}) => {
          const reported = context.report(stage, detail);
          if (reported !== false && detail.loading !== false) {
            const nextLoading = regenerationLoadingState(kind, stage);
            if (nextLoading.rank >= visibleLoading.rank && nextLoading.message !== visibleLoading.message) {
              visibleLoading = nextLoading;
              updateGenerationLoading(documentRef, true, nextLoading.message, loadingOwner);
            }
          }
          return reported;
        };
        updateGenerationLoading(documentRef, true, visibleLoading.message, loadingOwner);
        visibleOperation.report("regenerate", {message: visibleLoading.message});
        try {
          await yieldToBrowser(documentRef);
          visibleOperation.throwIfCancelled();
          const result = await regenerateMapAttributeViaWorker(state, documentRef, kind, options, visibleOperation);
          publishRegenerationPerformanceProfile(documentRef, kind, result, profileStartedAt);
          updateGenerationLoading(documentRef, true, regenerationLoadingMessage(kind, "complete"), loadingOwner);
          return result;
        } catch (error) {
          const stage = error?.code === "operation_cancelled" || error?.name === "AbortError" ? "cancel" : "failure";
          updateGenerationLoading(documentRef, true, regenerationLoadingMessage(kind, stage), loadingOwner);
          throw error;
        } finally {
          clearOwnedGenerationLoading(documentRef, loadingOwner);
        }
      }, {
        message: "正在更新相关地图内容",
        loading: false,
        measureHealthOperation: false,
        isNoop: result => !result?.executed
      })
    },
    layers: {
      listThemes: () => listRuntimeVisualThemes(documentRef),
      setViewMode: mode => {
        return runDisplayMutation(
          "layers.setViewMode",
          async (useGpuResident, drawOptions) => {
            const renderer = state.renderer;
            if (useGpuResident && renderer?.needsGpuResidentShoreSurfacePrewarm?.(mode)) {
              const ready = await renderer.prewarmGpuResidentShoreSurfaceByRecolor(mode);
              if (!ready) throw new Error("海岸显示已变化，请重新选择视图");
            }
            return setRuntimeViewMode(state, documentRef, mode, drawOptions);
          },
          previous => setRuntimeViewMode(state, documentRef, previous),
          {intentKey: "view-mode", capturePrevious: () => state.renderer?.colorMode || "height",
            gpuResident: () => state.renderer?.canPresentGpuResidentColorMode?.(mode) === true
              && (!state.renderer?.needsGpuResidentShoreSurfacePrewarm?.(mode) || state.renderer?.canRecolorGpuResidentShoreSurface?.())}
        );
      },
      setVisible: (layer, visible) => {
        return runDisplayMutation(
          "layers.setVisible",
          (_, drawOptions) => setRuntimeLayerVisible(state, documentRef, layer, visible, drawOptions),
          previous => setRuntimeLayerVisible(state, documentRef, layer, previous),
          {intentKey: `layer:${layer}`, capturePrevious: () => Boolean(state.renderer?.layerVisibility?.[layer]),
            gpuResident: () => state.renderer?.canApplyGpuResidentLayerVisibility?.([[layer, visible]]) === true}
        );
      },
      setManyVisible: entries => {
        const layers = (entries || []).map(entry => Array.isArray(entry) ? entry[0] : entry?.layer);
        return runDisplayMutation(
          "layers.setManyVisible",
          (_, drawOptions) => setRuntimeLayersVisible(state, documentRef, entries, drawOptions),
          previous => setRuntimeLayersVisible(state, documentRef, previous),
          {intentKey: `layer-group:${[...layers].sort().join(",")}`,
            capturePrevious: () => layers.map(layer => [layer, Boolean(state.renderer?.layerVisibility?.[layer])]),
            gpuResident: () => state.renderer?.canApplyGpuResidentLayerVisibility?.(entries) === true}
        );
      },
      setTheme: (themeId, {force = false} = {}) => {
        const throughSequence = state.visualThemeDisplayEditSequence || 0;
        return runDisplayMutation(
          "layers.setTheme",
          gpuResident => setRuntimeVisualTheme(state, documentRef, themeId, {gpuResident, force}),
          (previous, gpuResident) => setRuntimeVisualTheme(state, documentRef, previous, {gpuResident}),
          {intentKey: "visual-theme", capturePrevious: () => state.renderer?.visualTheme?.id || currentVisualThemeId(documentRef),
            gpuResident: () => state.renderer?.canApplyGpuResidentVisualTheme?.() === true
              && (!state.renderer?.needsGpuResidentShoreSurfacePrewarm?.(state.renderer?.colorMode,
                {...state.renderer.viewOptions, visualTheme: resolveVisualTheme(themeId)})
                || state.renderer?.canRecolorGpuResidentShoreSurface?.() === true)}
        ).then(result => {
          commitPresentedVisualThemeEdits(state, throughSequence);
          return result;
        });
      },
      exportTheme: (themeId, options = {}) => exportRuntimeVisualTheme(documentRef, themeId, options),
      importTheme: (document, options = {}) => importRuntimeVisualTheme(state, documentRef, document, options),
      createTheme: (options = {}) => createRuntimeVisualTheme(state, documentRef, options),
      updateTheme: (themeId, colors = {}) => updateRuntimeVisualTheme(state, documentRef, themeId, colors),
      deleteTheme: themeId => deleteRuntimeVisualTheme(state, documentRef, themeId),
      fitView: () => fitRuntimeView(state, documentRef),
      setShowOceanHeight: visible => {
        return runDisplayMutation(
          "layers.setShowOceanHeight",
          () => setRuntimeOceanHeightVisible(state, documentRef, visible),
          previous => setRuntimeOceanHeightVisible(state, documentRef, previous),
          {intentKey: "ocean-height", capturePrevious: () => Boolean(state.renderer?.viewOptions?.showOceanHeight),
            gpuResident: () => state.renderer?.canApplyGpuResidentOceanHeight?.() === true}
        );
      },
      setSmoothCellBorders: enabled => {
        return runDisplayMutation(
          "layers.setSmoothCellBorders",
          () => setRuntimeSmoothCellBorders(state, documentRef, enabled),
          previous => setRuntimeSmoothCellBorders(state, documentRef, previous),
          {intentKey: "smooth-cell-borders", capturePrevious: () => state.renderer?.viewOptions?.smoothCellBorders !== false,
            gpuResident: () => state.renderer?.canApplyGpuResidentSmoothCellBorders?.() === true}
        );
      },
      setMapEdgeFade: enabled => {
        return runDisplayMutation(
          "layers.setMapEdgeFade",
          () => setRuntimeMapEdgeFade(state, documentRef, enabled),
          previous => setRuntimeMapEdgeFade(state, documentRef, previous),
          {intentKey: "map-edge-fade", capturePrevious: () => state.renderer?.viewOptions?.mapEdgeFade === true}
        );
      },
      setStateBorderBlend: patch => runDisplayMutation(
        "layers.setStateBorderBlend",
        () => setRuntimeStateBorderBlend(state, documentRef, patch),
        previous => setRuntimeStateBorderBlend(state, documentRef, previous),
        {intentKey: `state-border-blend:${Object.keys(patch || {}).sort().join(",")}`,
          capturePrevious: () => normalizeStateBorderBlendStyle(state.renderer?.viewOptions?.stateBorderBlend),
          gpuResident: true}
      ),
      setShowHoverInfo: visible => setRuntimeHoverInfoVisible(state, documentRef, visible),
      setMaxCityLabels: limit => {
        return runDisplayMutation(
          "layers.setMaxCityLabels",
          () => setRuntimeMaxCityLabels(state, documentRef, limit),
          previous => setRuntimeMaxCityLabels(state, documentRef, previous),
          {intentKey: "max-city-labels", capturePrevious: () => Number(state.renderer?.labelOptions?.maxCityLabels) || DEFAULT_MAX_CITY_LABELS}
        );
      }
    },
    selection: {
      resolve: object => resolveObjectViaApi(state, object),
      select: object => selectObjectViaApi(state, object),
      clear: () => clearSelectionViaApi(state),
      locate: (object, locateOptions = {}) => locateObjectViaApi(state, documentRef, object, {locateObject: options.locateObject, ...locateOptions}),
      flash: object => flashObjectViaApi(state, documentRef, object),
      highlight: (objects, highlightOptions = {}) => highlightObjectsViaApi(state, documentRef, objects, highlightOptions),
      clearHighlights: () => clearObjectHighlightsViaApi(state, documentRef),
      startEditing: (object, editOptions = {}) => startEditingObjectViaApi(state, object, editOptions),
      stopEditing: (editOptions = {}) => stopEditingObjectViaApi(state, editOptions),
      toggleEditing: (object, editOptions = {}) => toggleEditingObjectViaApi(state, object, editOptions),
      pick: (clientX, clientY) => pickClientPointViaApi(state, documentRef, clientX, clientY)
    },
    climate: {
      apply: (patch = {}, options = {}) => applyClimatePatchViaApi(state, documentRef, patch, options),
      setLatitude: (value, options = {}) => setClimateLatitudeViaApi(state, documentRef, value, options),
      setLatitudeRange: (percent, options = {}) => applyClimatePatchViaApi(state, documentRef, {climateLatitudeRangePercent: percent, climateMapSizePercent: percent}, options),
      setLongitudeRange: (percent, options = {}) => applyClimatePatchViaApi(state, documentRef, {climateLongitudeRangePercent: percent}, options),
      setTemperature: (patch, options = {}) => applyClimatePatchViaApi(state, documentRef, {temperature: patch}, options),
      setPrecipitation: (scale, options = {}) => applyClimatePatchViaApi(state, documentRef, {precipitation: scale}, options),
      setWind: (index, direction, options = {}) => setClimateWindViaApi(state, documentRef, index, direction, options),
      inspectDownstreamRebuild: (options = {}) => inspectClimateDownstreamRebuildViaApi(state, options),
      applyDownstreamRebuild: (options = {}) => operation.run(
        "climate.applyDownstreamRebuild",
        context => applyClimateDownstreamRebuildViaApi(state, documentRef, options, context),
        {
          message: "正在更新受气候影响的地图内容",
          isNoop: result => !result?.executed
        }
      )
    },
    oceanCurrents: {
      rename: (currentId, name) => renameOceanCurrentViaApi(state, documentRef, currentId, name),
      regenerate: (currentOptions = {}) => operation.run(
        "oceanCurrents.regenerate",
        context => regenerateOceanCurrentsViaApi(state, documentRef, currentOptions, context),
        {message: "正在重新计算洋流"}
      ),
      inspectWorldRebuild: (options = {}) => inspectOceanCurrentWorldRebuild(state.map, options),
      rebuildWorld: (options = {}) => operation.run("oceanCurrents.rebuildWorld", context => applyOceanCurrentWorldRebuildViaAction(state, documentRef, options, context), {
        message: "正在更新洋流及其影响的地图内容"
      }),
      cancelWorldRebuild: () => operation.cancelCurrent("用户取消洋流世界重算")
    },
    namebases: {
      export: (options = {}) => exportNamebasesData(state, documentRef, options),
      import: (document, options = {}) => importNamebaseDocumentViaApi(state, documentRef, document, options),
      create: payload => createNamebaseViaApi(state, documentRef, payload),
      copyBuiltin: (baseId, options = {}) => copyBuiltinNamebaseViaApi(state, documentRef, baseId, options),
      update: (baseId, patch = {}) => updateNamebaseViaApi(state, documentRef, baseId, patch),
      delete: (baseId, options = {}) => deleteNamebaseViaAction(state, documentRef, baseId, options),
      clear: (options = {}) => clearNamebasesViaApi(state, documentRef, options),
      bind: (scope, target, baseId, options = {}) => bindNamebaseViaApi(state, documentRef, scope, target, baseId, options),
      renameObjects: (kind, ids, options = {}) => renameObjectsFromNamebaseViaApi(state, documentRef, kind, ids, options),
      inspectBindAndRename: request => inspectNamebaseRuleViaApi(state, NAMEBASE_RULE_ACTION.BIND_AND_RENAME, request),
      bindAndRename: (request, options = {}) => executeBindAndRenameViaApi(state, documentRef, request, options),
      inspectReplacement: request => inspectNamebaseRuleViaApi(state, NAMEBASE_RULE_ACTION.REPLACE_OR_REMOVE, request),
      replace: (request, options = {}) => executeNamebaseReplacementViaApi(state, documentRef, request, options)
    },
    data: {
      exportAll: exportMap,
      exportMap,
      exportGEO: (options = {}) => {
        const rangeOptions = resolveGeoJsonRangeOptions(state, options.range);
        normalizeGeoJsonExportRange(state.map, rangeOptions.range, {viewportBbox: rangeOptions.viewportBbox});
        return operation.run("data.exportGEO", context => {
          context.report("geojson", {message: "正在整理地图 GeoJSON"});
          return exportPackGeoJsonViaWorker(state, documentRef, options, rangeOptions, context);
        }, {message: "正在整理地图 GeoJSON"});
      },
      exportFeatureGEO: (options = {}) => exportFeatureGeoJsonData(state, documentRef, options),
      exportCompressedAll: (options = {}) => operation.run("data.exportCompressedAll", context => {
        context.report("serialize", {message: "正在压缩完整地图数据"});
        return exportCompressedAllMapDataViaWorker(state, documentRef, options, context);
      }, {message: "正在保存地图存档", paintLoadingFirst: true}),
      exportPNG: (options = {}) => operation.run("data.exportPNG", context => {
        context.report("render-export", {message: "正在导出 PNG"});
        return exportPngData(state, documentRef, options);
      }, {message: "正在导出 PNG"}),
      exportHeightmapPNG: (options = {}) => operation.run("data.exportHeightmapPNG", context => {
        context.report("render-export", {message: "正在导出高度灰度图"});
        return exportHeightmapPngData(state, documentRef, {
          ...options,
          ...(typeof documentRef.defaultView?.Worker === "function" && typeof documentRef.defaultView?.OffscreenCanvas === "function"
            ? {heightmapExportWorkerFactory: () => new HeightmapExportWorker()}
            : {})
        });
      }, {message: "正在导出高度灰度图"}),
      exportNotes: (options = {}) => exportNotesData(state, documentRef, options),
      exportMeasurements: (options = {}) => exportMeasurementsData(state, documentRef, options),
      exportImportDiagnostic: (options = {}) => exportMapImportDiagnosticViaApi(state, documentRef, options),
      saveBrowserMap: (options = {}) => operation.run("data.saveBrowserMap", context => {
        context.report("collect", {message: browserMapSaveLoadingMessage("collect")});
        return saveMapToBrowserStorageViaApi(state, documentRef, options, context);
      }, {message: browserMapSaveLoadingMessage("initial"), paintLoadingFirst: true}),
      restoreBrowserMap: (options = {}) => runMapReplace("data.restoreBrowserMap", context => restoreMapFromBrowserStorageViaApi(state, documentRef, options, context), loadingMessage("map-import-read"), {
        isNoop: result => result?.restored === false
      }),
      inspectCollectionImport: (kind, document, options = {}) => inspectCollectionImportViaApi(state, kind, document, options),
      importMap: (document, options = {}) => runMapReplace("data.importMap", context => importMapDocumentViaApi(state, documentRef, document, options, context), loadingMessage("map-import-read")),
      importGEO: (document, options = {}) => {
        const transaction = {};
        return operation.runSync("data.importGEO", context => {
          context.report("import", {message: "正在导入 GEO 数据"});
          return importGeoDocumentViaApi(state, documentRef, document, options, transaction);
        }, {
          snapshot: () => transaction,
          rollback: () => transaction.restore?.(),
          message: "正在导入 GEO 数据",
          isNoop: result => result?.imported === false
        });
      },
      importHeightmap: (payload, options = {}) => runMapReplace("data.importHeightmap", context => importHeightmapImageViaApi(state, documentRef, payload, options, context), loadingMessage("heightmap-read"), {
        isNoop: result => result?.imported === false
      })
    },
    edit: {
      notes: {
        createStandalone: options => createStandaloneNoteViaApi(state, documentRef, options),
        set: (object, body, options = {}) => setObjectNoteViaApi(state, documentRef, object, body, options),
        delete: (noteId, options = {}) => deleteNoteViaApi(state, documentRef, noteId, options),
        import: (document, options = {}) => importNotesViaApi(state, documentRef, document, options),
        deleteBatch: (noteIds, options = {}) => deleteNotesBatchViaApi(state, documentRef, noteIds, options)
      },
      measurements: {
        save: (points, options = {}) => saveMeasurementViaApi(state, documentRef, points, options),
        rename: (measurementId, name) => renameMeasurementViaApi(state, documentRef, measurementId, name),
        updatePoints: (measurementId, points, options = {}) => updateMeasurementPointsViaApi(state, documentRef, measurementId, points, options),
        delete: measurementId => deleteMeasurementViaApi(state, documentRef, measurementId),
        import: (measurements, options = {}) => importMeasurementsViaApi(state, documentRef, measurements, options)
      },
      cities: {
        add: gridCell => addCityViaApi(state, documentRef, gridCell),
        inspectCreateAtCell: input => inspectCreateAtCellViaApi(state, "cities", input),
        createAtCell: input => createAtCellViaApi(state, documentRef, "cities", input),
        inspectDelete: cityId => inspectExistingRuleViaApi(state, EXISTING_RULE_ACTION.CITY_DELETE, {id: normalizeApiInteger(cityId, "城市 ID")}),
        delete: (cityId, options = {}) => deleteCityViaApi(state, documentRef, cityId, options),
        inspectMove: (cityId, target) => operation.run(
          "edit.cities.inspectMove",
          context => inspectRoutePathViaWorker(state, documentRef, {kind: "city-relocation", cityId: normalizeApiInteger(cityId, "城市 ID"), target}, context),
          {message: "正在查看城市移动影响"}
        ),
        move: (cityId, target) => operation.run(
          "edit.cities.move",
          context => moveCityViaApi(state, documentRef, cityId, target, context),
          {message: "正在移动城市并更新关联路线"}
        ),
        rename: (cityId, name) => renameCityViaApi(state, documentRef, cityId, name),
        setPopulation: (cityId, population) => setCityPopulationViaApi(state, documentRef, cityId, population),
        inspectOwnerSync: cityId => inspectRemainingRuleViaApi(state, REMAINING_RULE_ACTION.CITY_OWNER_SYNC, {cityId: normalizeApiInteger(cityId, "城市 ID")}),
        syncOwner: (cityId, options = {}) => syncCityOwnerViaApi(state, documentRef, cityId, options),
        setVisual: (cityId, patch) => setCityVisualViaApi(state, documentRef, cityId, patch),
        resetVisual: cityId => resetCityVisualViaApi(state, documentRef, cityId)
      },
      provinces: {
        add: gridCell => addProvinceViaApi(state, documentRef, gridCell),
        inspectCreateAtCell: input => inspectCreateAtCellViaApi(state, "provinces", input),
        createAtCell: input => createAtCellViaApi(state, documentRef, "provinces", input),
        inspectDelete: provinceId => inspectExistingRuleViaApi(state, EXISTING_RULE_ACTION.PROVINCE_DELETE, {id: normalizeApiInteger(provinceId, "省份 ID")}),
        delete: (provinceId, options = {}) => deleteProvinceViaApi(state, documentRef, provinceId, options),
        inspectEnsureAssignment: request => inspectPoliticalTransferViaApi(state, POLITICAL_TRANSFER_ACTION.ENSURE_PROVINCE_ASSIGNMENT, request),
        ensureAssignment: (request, options = {}) => executePoliticalTransferViaApi(state, documentRef, POLITICAL_TRANSFER_ACTION.ENSURE_PROVINCE_ASSIGNMENT, request, options),
        inspectTransfer: request => inspectPoliticalTransferViaApi(state, POLITICAL_TRANSFER_ACTION.PROVINCE_TRANSFER, request),
        transfer: (request, options = {}) => executePoliticalTransferViaApi(state, documentRef, POLITICAL_TRANSFER_ACTION.PROVINCE_TRANSFER, request, options),
        inspectMerge: request => inspectProvinceTopologyViaApi(state, PROVINCE_TOPOLOGY_ACTION.MERGE, request),
        merge: (request, options = {}) => executeProvinceTopologyViaApi(state, documentRef, PROVINCE_TOPOLOGY_ACTION.MERGE, request, options),
        inspectSplit: request => inspectProvinceTopologyViaApi(state, PROVINCE_TOPOLOGY_ACTION.SPLIT, request),
        split: (request, options = {}) => executeProvinceTopologyViaApi(state, documentRef, PROVINCE_TOPOLOGY_ACTION.SPLIT, request, options),
        inspectCapitalReassessment: request => inspectProvincialCapitalsViaApi(state, request),
        reassessCapitals: (request, options = {}) => executeProvincialCapitalsViaApi(state, documentRef, request, options),
        rename: (provinceId, name) => renameProvinceViaApi(state, documentRef, provinceId, name),
        setColor: (provinceId, color) => setProvinceColorViaApi(state, documentRef, provinceId, color),
        applyChanges: changes => applyProvinceChangesViaApi(state, documentRef, changes)
      },
      states: {
        add: gridCell => addStateViaApi(state, documentRef, gridCell),
        inspectCreateAtCell: input => inspectCreateAtCellViaApi(state, "states", input),
        createAtCell: input => createAtCellViaApi(state, documentRef, "states", input),
        inspectDelete: stateId => inspectExistingRuleViaApi(state, EXISTING_RULE_ACTION.STATE_DELETE, {id: normalizeApiInteger(stateId, "国家 ID")}),
        delete: (stateId, options = {}) => deleteStateViaApi(state, documentRef, stateId, options),
        inspectMerge: options => inspectStateMergeViaApi(state, options),
        merge: options => mergeStatesViaApi(state, documentRef, options),
        inspectSplit: options => inspectStateSplitViaApi(state, options),
        split: options => splitStateViaApi(state, documentRef, options),
        inspectTerritoryTransfer: request => inspectPoliticalTransferViaApi(state, POLITICAL_TRANSFER_ACTION.TERRITORY_TRANSFER, request),
        transferTerritory: (request, options = {}) => executePoliticalTransferViaApi(state, documentRef, POLITICAL_TRANSFER_ACTION.TERRITORY_TRANSFER, request, options),
        rename: (stateId, name) => renameStateViaApi(state, documentRef, stateId, name),
        setColor: (stateId, color) => setStateColorViaApi(state, documentRef, stateId, color),
        setGovernment: (stateId, governmentKey, options = {}) => setStateGovernmentViaApi(state, documentRef, stateId, governmentKey, options),
        inspectCapitalChange: (stateId, cityId) => inspectRemainingRuleViaApi(state, REMAINING_RULE_ACTION.CAPITAL_CHANGE, {
          stateId: normalizeApiInteger(stateId, "国家 ID"),
          cityId: normalizeApiInteger(cityId, "城市 ID")
        }),
        setCapital: (stateId, cityId, options = {}) => setStateCapitalViaApi(state, documentRef, stateId, cityId, options),
        setGovernmentBatch: (stateIds, governmentKey) => setStatesGovernmentBatchViaApi(state, documentRef, stateIds, governmentKey),
        applyChanges: changes => applyStateChangesViaApi(state, documentRef, changes)
      },
      height: {
        inspectChanges: changes => inspectHeightChangesViaApi(state, changes),
        applyChanges: (changes, editOptions = {}) => applyHeightChangesViaApi(state, documentRef, changes, editOptions),
        inspectGlobalTransform: (editOptions = {}) => inspectHeightSemanticAction(state, "global-transform", editOptions),
        applyGlobalTransform: (editOptions = {}) => applyHeightSemanticAction(state, documentRef, "global-transform", editOptions),
        inspectTerrainTemplate: (editOptions = {}) => inspectHeightSemanticAction(state, "terrain-template", editOptions),
        applyTerrainTemplate: (editOptions = {}) => applyHeightSemanticAction(state, documentRef, "terrain-template", editOptions),
        inspectTerrainProgram: (program, editOptions = {}) => inspectHeightSemanticAction(state, "terrain-program", editOptions, program),
        applyTerrainProgram: (program, editOptions = {}) => applyHeightSemanticAction(state, documentRef, "terrain-program", editOptions, program),
        inspectRangeTransform: (editOptions = {}) => inspectHeightSemanticAction(state, "range-transform", editOptions),
        applyRangeTransform: (editOptions = {}) => applyHeightSemanticAction(state, documentRef, "range-transform", editOptions),
        inspectSelectionSmoothing: (editOptions = {}) => inspectHeightSemanticAction(state, "selection-smoothing", editOptions),
        applySelectionSmoothing: (editOptions = {}) => applyHeightSemanticAction(state, documentRef, "selection-smoothing", editOptions),
        inspectSeafloorReset: (editOptions = {}) => inspectSeafloorResetViaApi(state, editOptions),
        applySeafloorReset: (editOptions = {}) => operation.run(
          "edit.height.applySeafloorReset",
          context => applySeafloorResetViaAction(state, documentRef, editOptions, context),
          {message: "正在重设海底并更新相关地图内容", isNoop: result => !result?.executed}
        ),
        rebuildBaseDerived: (editOptions = {}) => operation.run(
          "edit.height.rebuildBaseDerived",
          context => rebuildHeightDerivedViaAction(state, documentRef, "base", editOptions, context),
          {message: "正在更新地貌基础内容", isNoop: result => !result?.executed}
        ),
        rebuildDownstreamDerived: (editOptions = {}) => operation.run(
          "edit.height.rebuildDownstreamDerived",
          context => rebuildHeightDerivedViaAction(state, documentRef, "downstream", editOptions, context),
          {message: "正在更新受高度影响的地图内容", isNoop: result => !result?.executed}
        ),
        rebuildAllDerived: (editOptions = {}) => operation.run(
          "edit.height.rebuildAllDerived",
          context => editOptions?.mode === "edited-height"
            ? applyEditedHeightDerivedViaAction(state, documentRef, editOptions, context)
            : rebuildHeightDerivedViaAction(state, documentRef, "all", editOptions, context),
          {message: editOptions?.mode === "edited-height" ? "正在更新高度改动影响的区域" : "正在更新全部高度相关内容",
            isNoop: result => !result?.executed}
        )
      },
      biomes: {
        inspectAssignment: (biomeId, gridCellIds, editOptions = {}) => inspectBiomeAssignmentViaApi(state, biomeId, gridCellIds, editOptions),
        assignCells: (biomeId, gridCellIds, editOptions = {}) => assignBiomeCellsViaApi(state, documentRef, biomeId, gridCellIds, editOptions),
        inspectSuitability: (gridCellIds, editOptions = {}) => inspectSuitabilityViaApi(state, gridCellIds, editOptions),
        applySuitability: (gridCellIds, editOptions = {}) => applySuitabilityViaApi(state, documentRef, gridCellIds, editOptions)
      },
      population: {
        inspectAdjustment: (target, editOptions = {}) => inspectPopulationAdjustmentViaApi(state, target, editOptions),
        applyAdjustment: (target, editOptions = {}) => operation.run(
          "edit.population.applyAdjustment",
          context => applyPopulationAdjustmentViaApi(state, documentRef, target, editOptions, {}, context),
          {message: "正在调整区域人口"}
        ),
        inspectTransfer: (source, target, editOptions = {}) => inspectPopulationTransferViaApi(state, source, target, editOptions),
        transfer: (source, target, editOptions = {}) => operation.run(
          "edit.population.transfer",
          context => applyPopulationTransferViaApi(state, documentRef, source, target, editOptions, {}, context),
          {message: "正在转移区域人口"}
        )
      },
      economy: {
        inspectAssignment: (marketId, packCellIds) => inspectMarketAssignmentViaApi(state, marketId, packCellIds),
        assignCells: (marketId, packCellIds, editOptions = {}) => operation.run(
          "edit.economy.assignCells",
          context => withCommittedMarketValues(state, () => assignMarketCellsViaApi(state, documentRef, marketId, packCellIds, editOptions, context)),
          {message: "正在更新市场与贸易"}
        ),
        rebuild: (editOptions = {}) => operation.run(
          "edit.economy.rebuild",
          context => withCommittedMarketValues(state, () => rebuildEconomyViaApi(state, documentRef, editOptions, context)),
          {message: "正在更新市场与贸易"}
        ),
        setGoodDisplay: (goodId, patch) => setGoodDisplayViaApi(state, documentRef, goodId, patch),
        setMarketDisplay: (marketId, patch) => setMarketDisplayViaApi(state, documentRef, marketId, patch)
      },
      diplomacy: {
        inspectRelation: (subjectId, objectId, relation, editOptions = {}) => inspectDiplomacyRelationViaApi(state, subjectId, objectId, relation, editOptions),
        setRelation: (subjectId, objectId, relation, editOptions = {}) => setDiplomacyRelationViaApi(state, documentRef, subjectId, objectId, relation, editOptions),
        inspectDeclareWar: request => inspectDiplomacyRuleViaApi(state, DIPLOMACY_RULE_ACTION.DECLARE_WAR, request),
        declareWar: (request, options = {}) => executeDiplomacyRuleViaApi(state, documentRef, DIPLOMACY_RULE_ACTION.DECLARE_WAR, request, options),
        inspectPeace: request => inspectDiplomacyRuleViaApi(state, DIPLOMACY_RULE_ACTION.MAKE_PEACE, request),
        makePeace: (request, options = {}) => executeDiplomacyRuleViaApi(state, documentRef, DIPLOMACY_RULE_ACTION.MAKE_PEACE, request, options),
        inspectOverlordChange: request => inspectDiplomacyRuleViaApi(state, DIPLOMACY_RULE_ACTION.CHANGE_OVERLORD, request),
        changeOverlord: (request, options = {}) => executeDiplomacyRuleViaApi(state, documentRef, DIPLOMACY_RULE_ACTION.CHANGE_OVERLORD, request, options)
      },
      military: {
        inspectRatios: (stateId, ratios) => inspectMilitaryRatiosViaApi(state, stateId, ratios),
        setRatios: (stateId, ratios, options = {}) => operation.run(
          "edit.military.setRatios",
          context => setMilitaryRatiosViaApi(state, documentRef, stateId, ratios, options, context),
          {message: "正在调整兵种并更新部署"}
        ),
        inspectStatus: (targets, status) => inspectMilitaryStatusViaApi(state, targets, status),
        setStatus: (target, status, options = {}) => setMilitaryStatusViaApi(state, documentRef, target, status, options),
        setStatusBatch: (targets, status, options = {}) => setMilitaryStatusBatchViaApi(state, documentRef, targets, status, options),
        inspectMoveStation: (target, destination) => inspectMilitaryMoveViaApi(state, target, destination),
        moveStation: (target, destination, options = {}) => moveMilitaryStationViaApi(state, documentRef, target, destination, options),
        inspectBase: target => inspectMilitaryBaseViaApi(state, target),
        setBase: (target, options = {}) => setMilitaryBaseViaApi(state, documentRef, target, options),
        inspectBattle: request => inspectBattleViaApi(state, request),
        resolveBattle: (request, options = {}) => resolveBattleViaApi(state, documentRef, request, options),
        recordBattleEvent: (target, event = {}) => recordMilitaryBattleEventViaApi(state, documentRef, target, event),
        importBattleEvents: (document, options = {}) => importMilitaryBattleEventsViaApi(state, documentRef, document, options),
        clearBattleEvents: (target, editOptions = {}) => clearMilitaryBattleEventsViaApi(state, documentRef, target, editOptions),
        rename: (target, name) => renameMilitaryRegimentViaApi(state, documentRef, target, name)
      },
      zones: {
        inspectCreate: (options = {}) => inspectZoneCreationViaApi(state, options),
        create: (options = {}) => createZoneViaApi(state, documentRef, options),
        inspectDelete: zoneId => inspectExistingRuleViaApi(state, EXISTING_RULE_ACTION.ZONE_MANAGE, {operation: "delete", id: normalizeApiInteger(zoneId, "地区 ID")}),
        delete: (zoneId, options = {}) => deleteZoneViaApi(state, documentRef, zoneId, options),
        setStyle: (zoneId, patch) => setZoneStyleViaApi(state, documentRef, zoneId, patch),
        setContext: (zoneId, context) => setZoneContextViaApi(state, documentRef, zoneId, context),
        setProperties: (zoneId, patch) => setZonePropertiesViaApi(state, documentRef, zoneId, patch),
        getEffectsAtCell: packCell => resolveZoneEffectsAtCell(state.map, packCell)
      },
      cultures: {
        inspectLifecycle: (operation, input = {}) => inspectSocialLifecycleViaApi(state, "culture", operation, input),
        add: options => addCultureViaApi(state, documentRef, options),
        assignCells: (cultureId, gridCellIds, options = {}) => assignSocialCellsViaApi(state, documentRef, "culture", cultureId, gridCellIds, options),
        inspectExpansion: (cultureId, options = {}) => inspectSocialExpansionViaApi(state, "culture", cultureId, options),
        applyExpansion: (cultureId, options = {}) => operation.run(
          "edit.cultures.applyExpansion",
          context => applySocialExpansionViaApi(state, documentRef, "culture", cultureId, options, {}, context),
          {message: options?.mode === "reexpand" ? "正在重新划分文化分布" : "正在保存文化中心与分布设置"}
        ),
        delete: (cultureId, options = {}) => deleteCultureViaApi(state, documentRef, cultureId, options),
        rename: (cultureId, name) => renameCultureViaApi(state, documentRef, cultureId, name),
        setColor: (cultureId, color) => setCultureColorViaApi(state, documentRef, cultureId, color),
        setParent: (cultureId, parentId, options = {}) => setCultureParentViaApi(state, documentRef, cultureId, parentId, options)
      },
      religions: {
        inspectLifecycle: (operation, input = {}) => inspectSocialLifecycleViaApi(state, "religion", operation, input),
        add: options => addReligionViaApi(state, documentRef, options),
        assignCells: (religionId, gridCellIds, options = {}) => assignSocialCellsViaApi(state, documentRef, "religion", religionId, gridCellIds, options),
        inspectExpansion: (religionId, options = {}) => inspectSocialExpansionViaApi(state, "religion", religionId, options),
        applyExpansion: (religionId, options = {}) => operation.run(
          "edit.religions.applyExpansion",
          context => applySocialExpansionViaApi(state, documentRef, "religion", religionId, options, {}, context),
          {message: options?.mode === "reexpand" ? "正在重新划分宗教分布" : "正在保存宗教中心与分布设置"}
        ),
        delete: (religionId, options = {}) => deleteReligionViaApi(state, documentRef, religionId, options),
        rename: (religionId, name) => renameReligionViaApi(state, documentRef, religionId, name),
        setColor: (religionId, color) => setReligionColorViaApi(state, documentRef, religionId, color),
        setParent: (religionId, parentId, options = {}) => setReligionParentViaApi(state, documentRef, religionId, parentId, options)
      },
      routes: {
        create: options => operation.run(
          "edit.routes.create",
          context => createRouteViaApi(state, documentRef, options, context),
          {message: "正在绘制新路线"}
        ),
        inspectEdit: (routeId, patch = {}) => operation.run(
          "edit.routes.inspectEdit",
          context => inspectRouteEditViaApi(state, documentRef, routeId, patch, context),
          {message: "正在查看路线走向"}
        ),
        update: (routeId, patch = {}) => operation.run(
          "edit.routes.update",
          context => updateRouteViaApi(state, documentRef, routeId, patch, context),
          {message: "正在调整路线走向"}
        ),
        inspectDelete: routeId => inspectExistingRuleViaApi(state, EXISTING_RULE_ACTION.ROUTE_DELETE, {id: normalizeApiInteger(routeId, "路线 ID")}),
        delete: (routeId, options = {}) => deleteRouteViaApi(state, documentRef, routeId, options),
        setNote: (routeId, body, options = {}) => setRouteNoteViaApi(state, documentRef, routeId, body, options)
      },
      rivers: {
        inspectCreate: (options = {}) => inspectRiverCreationViaApi(state, options),
        create: (options = {}) => createRiverViaApi(state, documentRef, options),
        inspectDelete: riverId => inspectExistingRuleViaApi(state, EXISTING_RULE_ACTION.RIVER_DELETE, {id: normalizeApiInteger(riverId, "河流 ID")}),
        delete: (riverId, options = {}) => deleteRiverViaApi(state, documentRef, riverId, options),
        rename: (riverId, name) => renameRiverViaApi(state, documentRef, riverId, name),
        setWidthFactor: (riverId, widthFactor) => setRiverWidthFactorViaApi(state, documentRef, riverId, widthFactor),
        setNote: (riverId, body, options = {}) => setRiverNoteViaApi(state, documentRef, riverId, body, options)
      },
      lakes: {
        inspectCreate: (options = {}) => inspectLakeCreationViaApi(state, options),
        create: (options = {}) => createLakeViaApi(state, documentRef, options),
        inspectOutlet: (lakeId, outletRiverId) => inspectLakeOutletViaApi(state, lakeId, outletRiverId),
        setOutlet: (lakeId, outletRiverId) => setLakeOutletViaApi(state, documentRef, lakeId, outletRiverId),
        inspectDelete: lakeId => inspectExistingRuleViaApi(state, EXISTING_RULE_ACTION.LAKE_DELETE, {id: normalizeApiInteger(lakeId, "湖泊 ID")}),
        delete: (lakeId, options = {}) => deleteLakeViaApi(state, documentRef, lakeId, options),
        rename: (lakeId, name) => renameLakeViaApi(state, documentRef, lakeId, name)
      },
      features: {
        inspectPatch: options => inspectFeaturePatchViaApi(state, options),
        applyPatch: options => applyFeaturePatchViaApi(state, documentRef, options),
        inspectTopology: options => inspectFeatureTopologyViaApi(state, options),
        applyTopology: options => applyFeatureTopologyViaApi(state, documentRef, options)
      },
      labels: {
        getStyles: () => getRuntimeLabelStyles(state),
        setStyle: (styleType, patch) => setLabelStyleViaApi(state, documentRef, styleType, patch),
        resetStyle: styleType => resetLabelStyleViaApi(state, documentRef, styleType),
        resetStyles: () => resetAllLabelStylesViaApi(state, documentRef),
        setLayout: (label, patch) => setLabelLayoutViaApi(state, documentRef, label, patch),
        setPositionLock: (label, locked, editOptions = {}) => setLabelPositionLockViaApi(state, documentRef, label, locked, editOptions),
        addCustom: options => addCustomLabelViaApi(state, documentRef, options),
        delete: label => deleteLabelViaApi(state, documentRef, label),
        moveCustom: (labelId, point) => moveCustomLabelViaApi(state, documentRef, labelId, point),
        renameCustom: (labelId, text) => renameCustomLabelViaApi(state, documentRef, labelId, text),
        setNote: (label, body, options = {}) => setLabelNoteViaApi(state, documentRef, label, body, options),
        restore: label => restoreGeneratedLabelViaApi(state, documentRef, label)
      },
      markers: {
        add: options => addMarkerViaApi(state, documentRef, options),
        delete: markerId => deleteMarkerViaApi(state, documentRef, markerId),
        move: (markerId, packCell) => moveMarkerViaApi(state, documentRef, markerId, packCell),
        setNote: (markerId, body, options = {}) => setMarkerNoteViaApi(state, documentRef, markerId, body, options),
        setVisual: (markerId, patch) => setMarkerVisualViaApi(state, documentRef, markerId, patch)
      }
    }
  };
}

function measureHealthOperation(state, name, detail, task) {
  const monitor = state.healthMonitor;
  if (!monitor?.measureSyncOperation) return task();
  return monitor.measureSyncOperation(name, detail, task);
}

async function applyRuntimeDisplayMutationViaWorker(state, documentRef, operation, {apply, rollback, onCommitted, isIntentCurrent = () => true}) {
  const renderer = state.renderer;
  const map = state.map;
  if (!renderer || !map) {
    const result = apply();
    onCommitted?.();
    return result;
  }
  if (renderer.workerRenderInstallSuspended > 0) {
    throw createRuntimeOperationError("operation_busy", "当前地图显示正在更新，请稍后再试", {
      stage: "render-prepare",
      expected: true
    });
  }

  const previousPresentation = renderer.captureDeferredWorkerRenderPresentation?.();
  let install = null;
  let mutationApplied = false;
  let mutationCaptureActive = false;
  let renderSuspended = false;
  const displayStartedAt = performance.now();
  const sessionBefore = state.mapWorkerCoordinator?.getSessionSnapshot?.() || null;
  const timings = {
    applyMs: 0,
    workerMs: 0,
    installPrepareMs: 0,
    installCommitMs: 0,
    sessionCommitMs: 0,
    resumeMs: 0,
    suspendedMs: 0,
    totalMs: 0
  };
  let suspendedStartedAt = 0;
  let lastProgressStage = "";
  let lastProgressAt = Number.NEGATIVE_INFINITY;
  const reportDisplayProgress = (stage, message, force = false) => {
    const current = performance.now();
    if (!force && stage === lastProgressStage && current - lastProgressAt < 80) return;
    lastProgressStage = stage;
    lastProgressAt = current;
    operation?.report?.(stage, {message});
  };
  try {
    const applyStartedAt = performance.now();
    renderer.beginDeferredWorkerRenderMutationCapture?.();
    mutationCaptureActive = true;
    let result;
    try {
      result = apply();
    } finally {
      renderer.endDeferredWorkerRenderMutationCapture?.();
      mutationCaptureActive = false;
    }
    timings.applyMs = roundWorkerTelemetryMs(performance.now() - applyStartedAt);
    mutationApplied = true;
    const snapshot = renderer.captureDeferredWorkerRenderSnapshot?.();
    if (!snapshot?.entries?.length) {
      onCommitted?.();
      return result;
    }

    const layers = workerRegenerationDeferredReplayLayers(snapshot, "display");
    if (!layers.length) {
      suspendedStartedAt = performance.now();
      renderer.suspendWorkerRenderInstall();
      renderSuspended = true;
      renderer.resumeWorkerRenderInstall?.({draw: true});
      renderSuspended = Boolean(renderer.workerRenderInstallSuspended > 0);
      timings.suspendedMs = roundWorkerTelemetryMs(performance.now() - suspendedStartedAt);
      timings.totalMs = roundWorkerTelemetryMs(performance.now() - displayStartedAt);
      onCommitted?.();
      return result;
    }

    const binding = createRegenerationWorkerBinding(state, operation);
    const displaySurfaceOwner = renderer.surfaceResourceOwner;
    const renderRequest = createWorkerRegenerationDeferredRenderRequest(state, "display", binding, snapshot);
    const sourceToken = createWorkerRegenerationRenderContextToken(state, "display", {includeViewport: false});
    const sourceViewportToken = createWorkerRegenerationViewportToken(state);
    const isSourceCurrent = () => state.map === map
      && validateRegenerationWorkerBinding(state, binding)
      && createWorkerRegenerationRenderContextToken(state, "display", {includeViewport: false}) === sourceToken
      && isWorkerRegenerationDeferredReplaySequenceCurrent(renderer, snapshot);
    reportDisplayProgress("render-prepare", "正在整理地图画面", true);
    await yieldToBrowser(documentRef);
    operation?.throwIfCancelled?.();
    if (!isSourceCurrent()) throw runtimeDisplayObsoleteError("before-worker");

    const workerStartedAt = performance.now();
    const prepared = await state.mapWorkerCoordinator.run("render.prepare", {
      map,
      ...renderRequest
    }, {
      binding,
      signal: operation?.signal,
      sessionMode: "map-mirror",
      sessionPayload: renderRequest,
      allowFallback: false,
      streamBudgetMs: 6,
      streamSliceBytes: 256 * 1024,
      streamYieldToMain: () => yieldToBrowser(documentRef),
      onProgress: () => reportDisplayProgress("render-prepare", "正在整理地图画面")
    });
    timings.workerMs = roundWorkerTelemetryMs(performance.now() - workerStartedAt);
    if (prepared.worker?.mode !== "worker" || !prepared.worker?.session?.id || prepared.worker.session.pending !== true) {
      const error = new Error("地图显示准备未建立有效会话");
      error.code = "worker_protocol_session_stale";
      throw error;
    }
    operation?.throwIfCancelled?.();
    if (!isSourceCurrent()) throw runtimeDisplayObsoleteError("after-worker");

    reportDisplayProgress("render-install", "正在更新地图显示", true);
    const inPlaceSurfaceColorPatch = renderRequest.layers.length === 1
      && renderRequest.layers[0] === "surface"
      && prepared.layers?.surface?.mode === "cell-colors";
    const installPrepareStartedAt = performance.now();
    try {
      install = await prepareRendererWorkerInstall(renderer, map, prepared, {
        binding: renderRequest.binding,
        displayPresentation: {colorMode: renderRequest.colorMode, viewOptions: renderRequest.viewOptions},
        signal: operation?.signal,
        isCurrent: isSourceCurrent,
        inPlaceSurfaceColorPatch,
        displaySurfaceOwner,
        onProgress: () => reportDisplayProgress("render-install", "正在更新地图显示")
      });
    } catch (error) {
      throw normalizeWorkerRegenerationOuterPreparedInstallError(error, operation);
    }
    timings.installPrepareMs = roundWorkerTelemetryMs(performance.now() - installPrepareStartedAt);
    operation?.throwIfCancelled?.();
    if (!isSourceCurrent()) throw runtimeDisplayObsoleteError("after-install-prepare");
    suspendedStartedAt = performance.now();
    renderer.suspendWorkerRenderInstall();
    renderSuspended = true;
    if (createWorkerRegenerationViewportToken(state) !== sourceViewportToken) {
      renderer.markWorkerRenderInstallViewportChanged?.();
    }
    renderer.applyDeferredWorkerRenderPresentationOnly?.(snapshot);
    const targetToken = createWorkerRegenerationRenderContextToken(state, "display", {includeViewport: false});
    const isTargetCurrent = () => state.map === map
      && validateRegenerationWorkerBinding(state, binding)
      && createWorkerRegenerationRenderContextToken(state, "display", {includeViewport: false}) === targetToken
      && isWorkerRegenerationDeferredReplaySequenceCurrent(renderer, snapshot);
    const isTargetCommitted = () => state.map === map
      && validateRegenerationWorkerBinding(state, binding)
      && createWorkerRegenerationRenderContextToken(state, "display", {includeViewport: false}) === targetToken
      && isWorkerRegenerationDeferredReplaySequenceCommitted(renderer, snapshot);
    const installCommitStartedAt = performance.now();
    await install.prepareCommit?.({
      signal: operation?.signal,
      isCurrent: isTargetCurrent
    });
    install.commit();
    timings.installCommitMs = roundWorkerTelemetryMs(performance.now() - installCommitStartedAt);
    if (!isTargetCurrent()) throw runtimeDisplayObsoleteError("after-install-commit");

    operation?.throwIfCancelled?.();
    if (!isTargetCurrent()) throw runtimeDisplayObsoleteError("before-resume");
    const resumeStartedAt = performance.now();
    renderer.resumePreparedWorkerRenderInstall?.(snapshot, {draw: true});
    timings.resumeMs = roundWorkerTelemetryMs(performance.now() - resumeStartedAt);
    renderSuspended = Boolean(renderer.workerRenderInstallSuspended > 0);
    timings.suspendedMs = roundWorkerTelemetryMs(performance.now() - suspendedStartedAt);
    operation?.throwIfCancelled?.();
    if (!isTargetCommitted()) throw runtimeDisplayObsoleteError("after-resume");
    onCommitted?.();
    const sessionCommitStartedAt = performance.now();
    const committed = await state.mapWorkerCoordinator.commitSession(prepared.worker.session.id, binding, {expectedRevisionDelta: 0});
    timings.sessionCommitMs = roundWorkerTelemetryMs(performance.now() - sessionCommitStartedAt);
    if (!committed) {
      const error = new Error("地图显示会话提交已被拒绝");
      error.code = "worker_session_commit_rejected";
      throw error;
    }
    timings.totalMs = roundWorkerTelemetryMs(performance.now() - displayStartedAt);
    try {
      install.finalize?.();
    } catch {
      // 已提交显示的旧资源释放失败不能反向破坏当前画面。
    }
    const evidence = {
      operation: {id: operation?.id || "", name: operation?.name || ""},
      layers: [...renderRequest.layers],
      surface: prepared.layers?.surface ? {
        mode: prepared.layers.surface.mode || "full",
        scope: prepared.layers.surface.scope || "all",
        cells: prepared.layers.surface.cellIds?.length || 0,
        colorBytes: prepared.layers.surface.colors?.byteLength || 0,
        baseBytes: prepared.layers.surface.base?.byteLength || 0
      } : null,
      cache: structuredClone(prepared.cache || null),
      worker: structuredClone(prepared.worker),
      session: state.mapWorkerCoordinator.getSessionSnapshot?.() || null,
      timings: {...timings},
      ledger: createDisplayWorkerLedger({sessionBefore, binding, worker: prepared.worker})
    };
    state.lastDisplayRenderWorker = evidence;
    scheduleDisplayWorkerFrames(evidence.ledger, displayStartedAt, documentRef?.defaultView?.requestAnimationFrame?.bind(documentRef.defaultView));
    return result;
  } catch (error) {
    const rollbackFailures = [];
    const ownerCurrent = state.map === map;
    const canUseCompatibilityPath = error?.code === "worker_fallback_disabled" && ownerCurrent && isIntentCurrent() && !isRetryableDisplaySessionError(error);
    state.mapWorkerCoordinator?.invalidateSession?.("display-render-failed");
    if (install) {
      try {
        if (ownerCurrent && typeof install.rollbackAsync === "function") await install.rollbackAsync();
        else if (ownerCurrent || !install.committed) install.rollback?.();
        else install.finalize?.();
      } catch (failure) {
        rollbackFailures.push(failure);
      }
    }
    if (ownerCurrent) {
      if (mutationApplied) {
        try {
          rollback?.();
        } catch (failure) {
          rollbackFailures.push(failure);
        }
      }
      try {
        renderer.restoreDeferredWorkerRenderPresentation?.(previousPresentation);
        renderer.abortWorkerRenderInstall?.();
        renderer.draw?.({updateDynamicBuffers: false});
        renderSuspended = false;
      } catch (failure) {
        rollbackFailures.push(failure);
      }
    }
    if (!rollbackFailures.length && canUseCompatibilityPath) {
      operation?.report?.("compatibility", {message: "正在改用兼容方式继续处理"});
      state.healthMonitor?.record?.("worker-task-fallback", {
        task: "render.prepare",
        operation: operation?.name || "",
        cause: error?.cause?.message || error?.message || "unavailable"
      }, "info");
      return apply();
    }
    if (rollbackFailures.length) {
      throw createRuntimeOperationError("operation_rollback_failed", `地图显示更新失败且恢复未完整完成：${error?.message || error}`, {
        stage: "rollback",
        cause: new AggregateError([error, ...rollbackFailures], "地图显示更新与恢复失败")
      });
    }
    if (!isIntentCurrent()) {
      const obsolete = runtimeDisplayObsoleteError("superseded-intent");
      obsolete.expected = true;
      throw obsolete;
    }
    throw error;
  } finally {
    if (mutationCaptureActive) renderer.endDeferredWorkerRenderMutationCapture?.();
    if (renderSuspended && state.map === map && !renderer.hasDeferredWorkerRenderMutations?.()) {
      renderer.abortWorkerRenderInstall?.();
    }
  }
}

function isRetryableDisplaySessionError(error) {
  const retryable = new Set(["worker_protocol_session_stale", "worker_session_commit_rejected"]);
  const visited = new Set();
  let current = error;
  while (current && typeof current === "object" && !visited.has(current)) {
    visited.add(current);
    if (retryable.has(current.code)) return true;
    current = current.cause;
  }
  return false;
}

function runtimeDisplayObsoleteError(displayPhase = "") {
  const error = new Error("地图或显示状态已变化，请重试");
  error.code = "operation_obsolete";
  error.details = {displayPhase};
  return error;
}

function setRuntimeViewMode(state, documentRef, mode, drawOptions) {
  const nextMode = String(mode || "").trim();
  if (!nextMode) throw new Error("缺少视图模式");
  const availableModes = [...documentRef.querySelectorAll(VIEW_MODE_SELECTOR)].map(item => item.dataset.mode).filter(Boolean);
  if (availableModes.length && !availableModes.includes(nextMode)) throw new Error(`未知视图模式：${nextMode}`);
  return measureHealthOperation(state, "set-view-mode", {mode: nextMode}, () => {
    if (nextMode === "diplomacy") {
      const subjectId = state.selection?.object?.kind === OBJECT_KIND.STATE ? state.selection.object.id : firstDiplomacyStateId(state.map);
      state.panels.diplomacy?.setSelectedStateId?.(subjectId);
      state.renderer?.setDiplomacySubjectId?.(subjectId);
    }
    state.renderer?.setColorMode?.(nextMode, drawOptions);
    if (state.renderer?.colorMode === nextMode) {
      setActiveModeButton(documentRef, nextMode);
      updateRuntimePanel(documentRef, state);
      updatePickPanel(documentRef, state);
    }
    return {
      ...runtimeDisplayActionResult(state, documentRef, ["display-preference", "renderer", "runtime-panel"]),
      colorMode: nextMode
    };
  });
}

function setRuntimeLayerVisible(state, documentRef, layer, visible, drawOptions) {
  return setRuntimeLayersVisible(state, documentRef, [[layer, visible]], drawOptions);
}

function setRuntimeLayersVisible(state, documentRef, entries, drawOptions) {
  const normalized = [];
  const knownLayers = state.renderer?.layerVisibility || state.renderer?.getStats?.()?.layerVisibility || {};
  for (const entry of entries || []) {
    const [rawLayer, rawVisible] = Array.isArray(entry) ? entry : [entry?.layer, entry?.visible];
    const layer = String(rawLayer || "").trim();
    if (!layer) throw new Error("缺少图层名称");
    if (!Object.prototype.hasOwnProperty.call(knownLayers, layer)) throw new Error(`未知图层：${layer}`);
    normalized.push([layer, Boolean(rawVisible)]);
  }
  if (!normalized.length) throw new Error("缺少图层名称");
  const operation = normalized.length === 1 ? "set-layer-visible" : "set-layer-group-visible";
  const detail = normalized.length === 1
    ? {layer: normalized[0][0], visible: normalized[0][1]}
    : {layers: normalized.map(([layer]) => layer), visible: normalized.every(([, visible]) => visible)};
  return measureHealthOperation(state, operation, detail, () => {
    const layerControls = [...documentRef.querySelectorAll("[data-layer]")];
    let updatesMeasurements = false;
    if (normalized.length === 1) updateLayerPreference(documentRef, ...normalized[0]);
    else updateControlPreferences(documentRef, {layers: normalizeLayerVisibilityPreferences(Object.fromEntries(normalized))});
    for (const [layer, visible] of normalized) {
      state.canvasToolRevealedLayers?.delete(layer);
      const controls = layer === "coastline" ? ["coastline", "lakeShore"] : [layer];
      for (const item of controls) syncRuntimeBooleanControl(layerControls.find(control => control.dataset.layer === item), visible);
      if (layer === "measurements") updatesMeasurements = true;
    }
    state.renderer?.setLayersVisible?.(normalized, drawOptions);
    const rendererLayers = state.renderer?.layerVisibility || state.renderer?.getStats?.()?.layerVisibility || {};
    const preferredLayers = normalizeLayerVisibilityPreferences(readControlPreferences(documentRef).layers || {});
    syncLayerGroupControls(documentRef, {...rendererLayers, ...preferredLayers});
    updateRuntimePanel(documentRef, state);
    if (updatesMeasurements) updateMeasurementOverlay(state, documentRef);
    return runtimeDisplayActionResult(state, documentRef, ["display-preference", "renderer", "runtime-panel", ...(updatesMeasurements ? ["measurement-overlay"] : [])]);
  });
}

function setRuntimeVisualTheme(state, documentRef, themeId, {gpuResident = false, force = false} = {}) {
  const rawThemeId = String(themeId || "").trim();
  if (!rawThemeId) throw new Error("缺少视觉主题");
  const nextThemeId = normalizeVisualThemeId(rawThemeId);
  if (nextThemeId !== rawThemeId) throw new Error(`未知视觉主题：${themeId}`);
  const useGpuResident = gpuResident && !(state.renderer?.workerRenderInstallSuspended > 0);
  return measureHealthOperation(state, "set-visual-theme", {visualTheme: nextThemeId}, () => {
    const applied = applyRuntimeVisualThemeState(state, documentRef, nextThemeId, {gpuResident: useGpuResident, force});
    if (applied && typeof applied.then === "function") {
      return applied.then(() => runtimeDisplayActionResult(state, documentRef, ["display-preference", "renderer", "runtime-panel"]));
    }
    return runtimeDisplayActionResult(state, documentRef, ["display-preference", "renderer", "runtime-panel"]);
  });
}

function listRuntimeVisualThemes(documentRef) {
  const current = currentVisualThemeId(documentRef);
  const userDocuments = new Map(listUserVisualThemeDocuments().map(document => [document.id, document]));
  return {
    current,
    themes: listVisualThemes().map(theme => ({
      ...theme,
      colors: userDocuments.get(theme.value)?.colors ? {...userDocuments.get(theme.value).colors} : null
    }))
  };
}

function exportRuntimeVisualTheme(documentRef, themeId, options = {}) {
  const document = exportVisualThemeDocument(themeId || currentVisualThemeId(documentRef));
  const text = JSON.stringify(document, null, 2);
  const filename = `${document.id}.webgl-theme.json`;
  if (options.download === true) downloadText(documentRef, text, filename, "application/json;charset=utf-8");
  return {document, text: options.includeText === false ? undefined : text, filename, downloaded: options.download === true};
}

function createRuntimeVisualTheme(state, documentRef, options = {}) {
  ensureThemeEditableMap(state.map);
  const baseThemeId = options.baseThemeId || currentVisualThemeId(documentRef);
  const document = createUserVisualThemeDocument({label: options.label, baseThemeId: isUserVisualTheme(baseThemeId) ? exportVisualThemeDocument(baseThemeId).base : baseThemeId});
  if (isUserVisualTheme(baseThemeId)) document.colors = {...exportVisualThemeDocument(baseThemeId).colors};
  const before = captureVisualThemeState(state.map, currentVisualThemeId(documentRef));
  const after = {
    preset: document.id,
    presentationPreset: document.id,
    userThemes: upsertVisualThemeDocuments(before.userThemes, document),
    registryUserThemes: upsertVisualThemeDocuments(before.registryUserThemes, document)
  };
  return executeVisualThemeCommand(state, documentRef, createSetUserVisualThemesCommand(before, after, {label: `创建用户主题 ${document.label}`}));
}

function importRuntimeVisualTheme(state, documentRef, source, options = {}) {
  ensureThemeEditableMap(state.map);
  const document = normalizeVisualThemeDocument(source);
  const before = captureVisualThemeState(state.map, currentVisualThemeId(documentRef));
  const alreadyExists = before.registryUserThemes.some(theme => theme.id === document.id)
    || before.userThemes.some(theme => theme.id === document.id);
  if (alreadyExists && options.replace !== true) throw new Error(`用户主题已存在：${document.id}`);
  const after = {
    preset: options.select === false ? before.preset : document.id,
    presentationPreset: options.select === false ? before.presentationPreset : document.id,
    userThemes: upsertVisualThemeDocuments(before.userThemes, document),
    registryUserThemes: upsertVisualThemeDocuments(before.registryUserThemes, document)
  };
  return executeVisualThemeCommand(state, documentRef, createSetUserVisualThemesCommand(before, after, {label: `导入用户主题 ${document.label}`}));
}

function updateRuntimeVisualTheme(state, documentRef, themeId, colors = {}) {
  ensureThemeEditableMap(state.map);
  const id = String(themeId || currentVisualThemeId(documentRef));
  const updatedDocument = updateUserVisualThemeDocument(id, colors);
  const before = captureVisualThemeState(state.map, currentVisualThemeId(documentRef));
  const after = {
    preset: id,
    presentationPreset: id,
    userThemes: upsertVisualThemeDocuments(before.userThemes, updatedDocument),
    registryUserThemes: upsertVisualThemeDocuments(before.registryUserThemes, updatedDocument)
  };
  return executeVisualThemeCommand(state, documentRef, createSetUserVisualThemesCommand(before, after, {label: `编辑用户主题 ${updatedDocument.label}`}));
}

function deleteRuntimeVisualTheme(state, documentRef, themeId) {
  ensureThemeEditableMap(state.map);
  const id = String(themeId || currentVisualThemeId(documentRef));
  if (!isUserVisualTheme(id)) throw new Error("内置主题不能删除");
  const before = captureVisualThemeState(state.map, currentVisualThemeId(documentRef));
  const after = {
    preset: before.preset === id ? "default" : before.preset,
    presentationPreset: before.presentationPreset === id ? "default" : before.presentationPreset,
    userThemes: removeVisualThemeDocument(before.userThemes, id),
    registryUserThemes: removeVisualThemeDocument(before.registryUserThemes, id)
  };
  return executeVisualThemeCommand(state, documentRef, createSetUserVisualThemesCommand(before, after, {label: `删除用户主题 ${id}`}));
}

function executeVisualThemeCommand(state, documentRef, command) {
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: refreshAfterEdit,
    refreshPanels: false
  });
  return editApiResult(state, result);
}

function applyRuntimeVisualThemeState(state, documentRef, themeId, {force = false, preparedPresentation = false, gpuResident = false} = {}) {
  const id = normalizeVisualThemeId(themeId);
  persistUserVisualThemes(documentRef.defaultView?.localStorage);
  documentRef.dispatchEvent(new CustomEvent("webgl-generator-visual-themes-changed", {
    detail: {current: id, options: visualThemeOptions(), userTheme: isUserVisualTheme(id) ? exportVisualThemeDocument(id) : null}
  }));
  syncRuntimeControlValue(documentRef, "visual-theme-preset", id);
  updateControlPreferences(documentRef, {visualTheme: id});
  let applied;
  if (preparedPresentation) applied = state.renderer?.setPreparedPresentation?.({visualTheme: id});
  else if (gpuResident) applied = state.renderer?.setVisualThemeGpuResident?.(id, {force});
  else applied = state.renderer?.setVisualTheme?.(id, {force});
  const finalize = () => {
    state.saveState?.invalidate();
    syncLabelStylesUi(state, documentRef);
    updateRuntimePanel(documentRef, state);
  };
  if (applied && typeof applied.then === "function") return applied.then(finalize);
  finalize();
  return applied;
}

function ensureThemeEditableMap(map) {
  if (!map) throw new Error("当前没有可编辑的地图");
}

function upsertVisualThemeDocuments(documents, document) {
  const next = (documents || []).map(cloneRuntimeVisualThemeDocument);
  const normalized = cloneRuntimeVisualThemeDocument(document);
  const index = next.findIndex(theme => theme.id === normalized.id);
  if (index >= 0) next.splice(index, 1, normalized);
  else next.push(normalized);
  return next;
}

function removeVisualThemeDocument(documents, themeId) {
  return (documents || [])
    .filter(theme => theme.id !== themeId)
    .map(cloneRuntimeVisualThemeDocument);
}

function cloneRuntimeVisualThemeDocument(document) {
  return {...document, colors: {...(document?.colors || {})}};
}

async function importVisualThemeFile(state, documentRef, file, importTheme) {
  try {
    if (!file?.text) throw new Error("未选择主题文件");
    const result = importTheme(await file.text());
    showMapToast(documentRef, `已导入用户主题：${result?.result?.preset || "完成"}`);
    return result;
  } catch (error) {
    showMapToast(documentRef, `主题导入失败：${error?.message || error}`, 2800, {tone: "error"});
    return {executed: false, error};
  }
}

function fitRuntimeView(state, documentRef) {
  if (typeof state.renderer?.fitToView !== "function") throw new Error("当前 renderer 不支持适配视图");
  return measureHealthOperation(state, "fit-view", {}, () => {
    state.renderer.fitToView();
    updateRuntimePanel(documentRef, state);
    updateMeasurementOverlay(state, documentRef);
    return runtimeDisplayActionResult(state, documentRef, ["camera", "runtime-panel", "measurement-overlay"]);
  });
}

function setRuntimeOceanHeightVisible(state, documentRef, visible) {
  return setRuntimeBooleanDisplayPreference(state, documentRef, {
    id: "show-ocean-height",
    key: "showOceanHeight",
    value: visible,
    operation: "set-ocean-height-visibility",
    apply: value => state.renderer?.setViewOptions?.({showOceanHeight: value})
  });
}

function setRuntimeSmoothCellBorders(state, documentRef, enabled) {
  return setRuntimeBooleanDisplayPreference(state, documentRef, {
    id: "smooth-cell-borders",
    key: "smoothCellBorders",
    value: enabled,
    operation: "set-smooth-cell-borders",
    apply: value => state.renderer?.setViewOptions?.({smoothCellBorders: value})
  });
}

function setRuntimeMapEdgeFade(state, documentRef, enabled) {
  return setRuntimeBooleanDisplayPreference(state, documentRef, {
    id: "map-edge-fade",
    key: "mapEdgeFade",
    value: enabled,
    operation: "set-map-edge-fade",
    apply: value => state.renderer?.setViewOptions?.({mapEdgeFade: value})
  });
}

async function setRuntimeStateBorderBlend(state, documentRef, patch = {}) {
  const current = normalizeStateBorderBlendStyle(readControlPreferences(documentRef).stateBorderBlend);
  const next = normalizeStateBorderBlendStyle({...current, ...(patch || {})});
  const renderer = state.renderer;
  if (next.enabled && next.strength > 0 && renderer?.colorMode === "states"
    && !renderer.workerRenderInstallSuspended && renderer.stateVisualPaths?.boundaries?.length
    && renderer.stateBorderHazeCompositor?.prepare?.()) await yieldToBrowser(documentRef);
  return measureHealthOperation(state, "set-state-border-blend", {stateBorderBlend: next, timings: {}}, () => {
    updateControlPreferences(documentRef, {stateBorderBlend: next});
    state.renderer?.setViewOptions?.({stateBorderBlend: next});
    // 晕染没有独立统计行，显示操作提交后再统一同步面板。
    return runtimeDisplayActionResult(state, documentRef, ["display-preference", "renderer", "runtime-panel"]);
  });
}

function setRuntimeHoverInfoVisible(state, documentRef, visible) {
  const nextVisible = Boolean(visible);
  return measureHealthOperation(state, "set-hover-info-visibility", {showHoverInfo: nextVisible}, () => {
    syncRuntimeBooleanControl(documentRef.getElementById("show-hover-info"), nextVisible);
    updateControlPreferences(documentRef, {showHoverInfo: nextVisible});
    updatePickPanel(documentRef, state);
    return runtimeDisplayActionResult(state, documentRef, ["display-preference", "pick-panel"]);
  });
}

function setRuntimeMaxCityLabels(state, documentRef, limit) {
  const number = Number(limit);
  if (!Number.isFinite(number)) throw new Error("最大城市标签数必须是有效数字");
  const nextLimit = Math.max(8, Math.min(5000, Math.round(number)));
  return measureHealthOperation(state, "set-max-city-labels", {maxCityLabels: nextLimit}, () => {
    syncRuntimeControlValue(documentRef, "max-city-labels", nextLimit);
    updateControlPreferences(documentRef, {maxCityLabels: nextLimit});
    state.renderer?.setLabelOptions?.({maxCityLabels: nextLimit});
    updateRuntimePanel(documentRef, state);
    return runtimeDisplayActionResult(state, documentRef, ["display-preference", "renderer", "runtime-panel"]);
  });
}

function setRuntimeBooleanDisplayPreference(state, documentRef, {id, key, value, operation, apply}) {
  const nextValue = Boolean(value);
  const healthDetail = {[key]: nextValue, timings: {}};
  const timed = (name, task) => {
    const startedAt = performance.now();
    try {
      return task();
    } finally {
      healthDetail.timings[name] = Math.round((performance.now() - startedAt) * 10) / 10;
    }
  };
  return measureHealthOperation(state, operation, healthDetail, () => {
    timed("control", () => syncRuntimeBooleanControl(documentRef.getElementById(id), nextValue));
    timed("preferences", () => updateControlPreferences(documentRef, {[key]: nextValue}));
    timed("renderer", () => apply(nextValue));
    if (key === "smoothCellBorders" && state.renderer?.lastBoundaryRefreshTimings) {
      for (const [name, durationMs] of Object.entries(state.renderer.lastBoundaryRefreshTimings)) {
        healthDetail.timings[`renderer-${name}`] = durationMs;
      }
    }
    timed("panel", () => {
      if (key === "smoothCellBorders" || key === "mapEdgeFade") updateRuntimeDisplayPreferenceStats(documentRef, state, key);
      else updateRuntimePanel(documentRef, state);
    });
    return timed("result", () => runtimeDisplayActionResult(state, documentRef, ["display-preference", "renderer", "runtime-panel"]));
  });
}

function runtimeDisplayActionResult(state, documentRef, effects) {
  const preferences = readControlPreferences(documentRef);
  const stats = state.renderer?.getDisplayState?.() || {
    colorMode: state.renderer?.colorMode,
    viewOptions: state.renderer?.viewOptions,
    layerVisibility: state.renderer?.layerVisibility,
    camera: state.renderer?.camera
  };
  return {
    colorMode: preferences.colorMode || stats.colorMode || "height",
    visualTheme: preferences.visualTheme || stats.viewOptions?.visualTheme?.id || state.options?.visualTheme || "default",
    layers: {...(stats.layerVisibility || {}), ...normalizeLayerVisibilityPreferences(preferences.layers || {})},
    display: {
      showOceanHeight: Boolean(preferences.showOceanHeight),
      smoothCellBorders: Boolean(preferences.smoothCellBorders),
      mapEdgeFade: preferences.mapEdgeFade === true,
      stateBorderBlend: normalizeStateBorderBlendStyle(preferences.stateBorderBlend),
      showHoverInfo: Boolean(preferences.showHoverInfo),
      maxCityLabels: Number(preferences.maxCityLabels) || DEFAULT_MAX_CITY_LABELS
    },
    camera: {...(stats.camera || {})},
    effects: [...effects]
  };
}

function syncRuntimeBooleanControl(control, value) {
  if (!control) return;
  const enabled = Boolean(value);
  if (control.tagName === "BUTTON") {
    control.classList.toggle("active", enabled);
    control.setAttribute("aria-pressed", enabled ? "true" : "false");
    return;
  }
  control.checked = enabled;
}

function syncRuntimeControlValue(documentRef, id, value) {
  const control = documentRef.getElementById(id);
  if (control) control.value = String(value);
}

function applyControlPreferencesToRenderer(documentRef, renderer) {
  const preferences = readControlPreferences(documentRef);
  const monitor = getWebglGeneratorHealthMonitor(documentRef);
  const operation = monitor?.beginOperation?.("apply-render-preferences", {
    colorMode: preferences.colorMode || "",
    layers: Object.keys(preferences.layers || {}).length
  });
  try {
    if (typeof preferences.colorMode === "string") renderer.setColorMode(preferences.colorMode);
    if (typeof preferences.visualTheme === "string") renderer.setVisualTheme?.(preferences.visualTheme);
    if (typeof preferences.showOceanHeight === "boolean") renderer.setViewOptions({showOceanHeight: preferences.showOceanHeight});
    if (typeof preferences.smoothCellBorders === "boolean") renderer.setViewOptions({smoothCellBorders: preferences.smoothCellBorders});
    if (typeof preferences.mapEdgeFade === "boolean") renderer.setViewOptions({mapEdgeFade: preferences.mapEdgeFade});
    renderer.setViewOptions({stateBorderBlend: normalizeStateBorderBlendStyle(preferences.stateBorderBlend)});
    if (typeof preferences.maxCityLabels === "number") renderer.setLabelOptions({maxCityLabels: preferences.maxCityLabels});
    renderer.setUnitPreferences(preferences.units);
    const layers = normalizeLayerVisibilityPreferences(preferences.layers || {});
    for (const [layer, visible] of Object.entries(layers)) {
      renderer.setLayerVisible(layer, visible);
    }
  } finally {
    operation?.end();
  }
}

function setDiplomacyThemeSubject(state, documentRef, stateId) {
  const subjectId = normalizedDiplomacyStateId(state.map, stateId) || firstDiplomacyStateId(state.map);
  if (!subjectId) return;
  state.panels.diplomacy?.setSelectedStateId?.(subjectId);
  state.renderer.setDiplomacySubjectId?.(subjectId);
  state.renderer.setColorMode("diplomacy");
  setActiveModeButton(documentRef, "diplomacy");
  updateRuntimePanel(documentRef, state);
}

function normalizedDiplomacyStateId(map, stateId) {
  const id = Number(stateId);
  if (!Number.isInteger(id) || id <= 0) return 0;
  const state = map?.politics?.states?.[id] || map?.pack?.states?.[id];
  return state?.i && !state.removed ? id : 0;
}

function firstDiplomacyStateId(map) {
  return (map?.politics?.states || map?.pack?.states || []).find(stateItem => stateItem?.i && !stateItem.removed)?.i || 0;
}

function normalizeLayerVisibilityPreferences(layers = {}) {
  const normalized = {...layers};
  delete normalized.tradeFlows;
  if (Object.prototype.hasOwnProperty.call(normalized, "coastline")) normalized.lakeShore = normalized.coastline;
  return normalized;
}

function setMythicGenerationLoading(documentRef, visible, stageOrKey, owner = "") {
  if (!visible) {
    updateGenerationLoading(documentRef, false);
    return;
  }
  updateGenerationLoading(documentRef, true, loadingMessage(stageOrKey), owner);
}

function updateGenerationLoading(documentRef, visible, message = "山海初开", owner = "") {
  setGenerationLoading(documentRef, visible, message);
  const loading = documentRef.getElementById("generation-loading");
  if (loading) {
    if (visible && owner) loading.dataset.owner = owner;
    else if (!visible) delete loading.dataset.owner;
  }
  getWebglGeneratorHealthMonitor(documentRef)?.markLoading(visible, message);
}

function clearOwnedGenerationLoading(documentRef, owner) {
  const loading = documentRef.getElementById("generation-loading");
  if (!loading || loading.dataset.owner !== owner) return false;
  updateGenerationLoading(documentRef, false);
  return true;
}

function loadingMessage(stageOrKey) {
  if (typeof stageOrKey === "string") return LOADING_MESSAGES[stageOrKey] || stageOrKey;
  const stageId = stageOrKey?.id;
  if (stageId && LOADING_MESSAGES[stageId]) return LOADING_MESSAGES[stageId];
  return stageOrKey?.label || "山海流转";
}

function resetLoadTrace(documentRef) {
  if (!isLoadTraceEnabled(documentRef)) return;
  const view = documentRef.defaultView || window;
  view.__webglGeneratorLoadTraceStartedAt = currentLoadTraceTime(view);
  view.__webglGeneratorDebug?.clearLoadTrace?.();
}

function emitLoadTrace(documentRef, event = {}) {
  const view = documentRef.defaultView || window;
  const now = currentLoadTraceTime(view);
  if (!Number.isFinite(view.__webglGeneratorLoadTraceStartedAt)) {
    view.__webglGeneratorLoadTraceStartedAt = now;
  }
  const stage = {
    phase: event.phase || "stage",
    id: String(event.id || "unknown"),
    label: event.label || "",
    message: event.message || loadingMessage(event),
    at: roundLoadTraceMs(now - view.__webglGeneratorLoadTraceStartedAt)
  };
  if (Number.isFinite(event.ms)) stage.ms = roundLoadTraceMs(event.ms);
  if (Number.isFinite(event.delayMs)) stage.delayMs = roundLoadTraceMs(event.delayMs);

  getWebglGeneratorHealthMonitor(documentRef)?.markLoadStage(stage);
  if (!isLoadTraceEnabled(documentRef)) return;

  view.__webglGeneratorDebug?.recordLoadStage?.(stage);
  if (typeof view.CustomEvent === "function") {
    view.dispatchEvent(new view.CustomEvent(LOAD_TRACE_EVENT_NAME, {detail: stage}));
  }
  view.console?.debug?.("[FMG load]", `${stage.phase} ${stage.id}`, stage);
}

function isLoadTraceEnabled(documentRef) {
  const view = documentRef.defaultView || window;
  if (view.__webglGeneratorDebug?.enabled) return true;
  const params = readSearchParams(documentRef);
  return readBooleanSearchParam(params, "debug") || readBooleanSearchParam(params, "debugLoad") || readBooleanSearchParam(params, "loadTrace");
}

function readDebugLoadDelayMs(documentRef) {
  if (!isLoadTraceEnabled(documentRef)) return 0;
  const view = documentRef.defaultView || window;
  const debugDelay = Number(view.__webglGeneratorDebug?.loadStepDelayMs ?? view.__webglGeneratorLoadStepDelayMs);
  if (Number.isFinite(debugDelay)) return clampDebugLoadDelay(debugDelay);

  const params = readSearchParams(documentRef);
  for (const key of LOAD_TRACE_DELAY_PARAMS) {
    const value = params.get(key);
    if (value === null) continue;
    const delayMs = Number(value);
    if (Number.isFinite(delayMs)) return clampDebugLoadDelay(delayMs);
  }
  return 0;
}

function readSearchParams(documentRef) {
  try {
    return new URLSearchParams((documentRef.defaultView || window).location.search);
  } catch {
    return new URLSearchParams();
  }
}

function readBooleanSearchParam(params, key) {
  if (!params.has(key)) return false;
  const value = params.get(key);
  if (value === "" || value === null) return true;
  return ["1", "true", "yes", "on"].includes(String(value).toLowerCase());
}

function currentLoadTraceTime(view) {
  return typeof view.performance?.now === "function" ? view.performance.now() : Date.now();
}

function roundLoadTraceMs(value) {
  return Math.round(value * 10) / 10;
}

function clampDebugLoadDelay(value) {
  return Math.max(0, Math.min(MAX_DEBUG_LOAD_DELAY_MS, Math.round(value)));
}

function requestGenerate(state, documentRef, actions = state.runtimeActions, temporary = false) {
  try {
    const activeOperation = state.runtimeOperation?.getSnapshot?.().current;
    if (activeOperation) {
      showMapToast(documentRef, `当前正在执行${activeOperation.message ? `“${activeOperation.message}”` : "另一项任务"}，请稍候再生成`, 2600, {tone: "error"});
      return false;
    }
    if (documentRef.getElementById("auto-random-seed").checked) {
      setSeedInput(documentRef, createRandomSeed());
    }
    const options = readOptionsFromPanel(documentRef, state.options);
    state.pendingGenerateRequestId = (state.pendingGenerateRequestId || 0) + 1;
    const requestId = state.pendingGenerateRequestId;
    const loadingOwner = `generate-request:${requestId}`;
    setGenerationStatus(documentRef, options, "等待生成任务");
    setMythicGenerationLoading(documentRef, true, "request", loadingOwner);
    void actions.generate.newMap({...options, confirm: true}).then(() => {
      if (temporary && requestId === state.pendingGenerateRequestId) {
        showMapToast(documentRef, "浏览器存档未能恢复，当前为临时地图。原档已保留，可刷新重试或将当前地图另存为文件。", 9000, {tone: "error"});
      }
    }).catch(error => {
      if (requestId !== state.pendingGenerateRequestId) return;
      clearOwnedGenerationLoading(documentRef, loadingOwner);
      if (!state.map) failStartupLoading(documentRef, error);
    });
    return true;
  } catch (error) {
    updateGenerationLoading(documentRef, false);
    reportGenerateError(documentRef, error);
    return false;
  }
}

function requestMapTemplateGeneration(state, documentRef, actions = state.runtimeActions) {
  try {
    const templateId = documentRef.getElementById("map-template-select")?.value || "";
    if (!templateId) {
      showMapToast(documentRef, "请先选择地图模板", 2200, {tone: "error"});
      return false;
    }
    if (state.runtimeOperation?.getSnapshot?.().current) {
      showMapToast(documentRef, "当前已有地图操作正在进行，请稍后再试", 2600, {tone: "error"});
      return false;
    }
    const panelOptions = readOptionsFromPanel(documentRef, state.options);
    const seed = documentRef.getElementById("auto-random-seed")?.checked ? createRandomSeed() : panelOptions.seed;
    if (seed !== panelOptions.seed) setSeedInput(documentRef, seed);
    void actions.generate.createFromTemplate({
      templateId,
      cellsTarget: panelOptions.cellsTarget,
      seed,
      confirm: true
    }).catch(error => reportGenerateError(documentRef, error));
    return true;
  } catch (error) {
    reportGenerateError(documentRef, error);
    return false;
  }
}

async function restoreBrowserStoredMapOrGenerate(state, documentRef) {
  try {
    const result = await state.runtimeActions.data.restoreBrowserMap({confirm: true, startup: true, toast: false});
    if (result.restored) return;
  } catch {
    state.browserSaveProtected = true;
  }
  requestGenerate(state, documentRef, state.runtimeActions, state.browserSaveProtected);
}

async function restoreMapFromBrowserStorageViaApi(state, documentRef, options = {}, operation = null) {
  if (options.confirm !== true) throw new Error("恢复浏览器存档会替换当前地图并清空编辑历史，需要显式传入 {confirm: true}");
  dismissMapToast(documentRef);
  // 保护的是浏览器里的存档位置，切换前台地图也不能解除。
  state.browserSaveProtected = true;
  let stored;
  try {
    stored = await readBrowserMapStorage(documentRef);
  } catch (cause) {
    throw new Error("浏览器存档读取失败，原档已保留，请稍后重试。", {cause});
  }
  if (!stored) {
    state.browserSaveProtected = false;
    updateGenerationLoading(documentRef, false);
    return {restored: false, reason: "missing", effects: []};
  }
  const raw = stored.raw;

  try {
    resetLoadTrace(documentRef);
    operation?.report("read-storage", {message: loadingMessage("map-import-read")});
    emitLoadTrace(documentRef, {phase: "request", id: "map-import-read", message: loadingMessage("map-import-read")});
    setFileOperationStatus(documentRef, "正在读取浏览器保存的地图...");
    setMythicGenerationLoading(documentRef, true, "map-import-read");
    operation?.report("decode-storage", {message: loadingMessage("map-import-decode")});
    state.pendingGenerateId = (state.pendingGenerateId || 0) + 1;
    const importedDocument = await parseMapDocumentViaWorker(state, documentRef, raw, {
      operation,
      source: "browser-storage"
    });
    const document = importedDocument.document;
    if (importedDocument.upgrade?.needed) {
      operation?.report("upgrade", {message: "旧卷待整，正依今制重理山河"});
      setMythicGenerationLoading(documentRef, true, "旧卷待整，正依今制重理山河");
      await yieldToBrowser(documentRef);
    }
    const imported = await importParsedMapDocumentViaApi(state, documentRef, document, {
      source: "browser-storage",
      toast: false,
      upgrade: importedDocument.upgrade,
      preparedRender: importedDocument.preparedRender,
      renderBinding: importedDocument.preparedRender?.binding,
      isCurrent: importedDocument.isCurrent,
      worker: importedDocument.worker,
      workerTimings: importedDocument.timings
    }, operation);
    updateGenerationLoading(documentRef, false);
    state.browserSaveProtected = Boolean(stored.partialRead);
    const warning = "只能读取一份副本，可能不是最新存档。请刷新重试或将当前地图另存为文件。";
    setFileOperationStatus(documentRef, stored.partialRead ? warning : "已恢复浏览器保存的地图。");
    if (stored.partialRead) {
      showMapToast(documentRef, warning, 9000, {tone: "error"});
    } else if (!importedDocument.upgrade?.needed && options.toast !== false) {
      showMapToast(documentRef, options.startup ? "已恢复浏览器保存的地图" : "地图已从浏览器恢复");
    }
    return {
      ...imported,
      restored: true,
      partialRead: Boolean(stored.partialRead),
      storageKey: stored.storageKey || BROWSER_MAP_STORAGE_KEY,
      storageBackend: stored.backend,
      effects: [...new Set([...(imported.effects || []), "browser-storage-read", ...(stored.directBinary ? ["browser-storage-binary-read"] : []), ...(stored.fallback ? ["browser-storage-fallback-read"] : [])])]
    };
  } catch (error) {
    if (!operation) updateGenerationLoading(documentRef, false);
    reportMapImportError(state, documentRef, error, null, {
      source: "browser-storage",
      prefix: "浏览器地图恢复失败，原存档已保留"
    });
    throw error;
  }
}

function generationOptionsWithNamebases(options, namebaseSnapshot) {
  return namebaseSnapshot ? {...options, namebases: namebaseSnapshot} : options;
}

function resolveGenerationNamebaseSnapshot(state, documentRef) {
  return createGenerationNamebaseSnapshot(state.map) || readNamebasePreferenceSnapshot(documentRef);
}

function createGenerationNamebaseSnapshot(map, metadata = {}) {
  const namebases = map?.namebases;
  if (!namebases || typeof namebases !== "object") return null;
  const bases = Array.isArray(namebases.bases)
    ? namebases.bases.map(base => ({
      id: String(base?.id || "").trim(),
      sourceId: String(base?.sourceId || ""),
      name: String(base?.name || base?.id || ""),
      kind: String(base?.kind || "generic"),
      category: String(base?.category || "用户名称库"),
      note: String(base?.note || ""),
      source: Array.isArray(base?.source) ? base.source.map(value => String(value || "").trim()).filter(Boolean) : [],
      builtin: false,
      origin: String(base?.origin || "继承"),
      importedAt: base?.importedAt || "",
      importedFrom: base?.importedFrom || "",
      minLength: Number(base?.minLength ?? base?.min) || 1,
      maxLength: Number(base?.maxLength ?? base?.max) || 8,
      duplicateChars: String(base?.duplicateChars ?? base?.d ?? "").trim(),
      legacyMultiwordRate: Math.max(0, Math.min(1, Number(base?.legacyMultiwordRate ?? base?.multiwordRate ?? base?.m) || 0))
    })).filter(base => base.id && base.source.length)
    : [];
  const bindings = {
    global: {
      stateRoot: String(namebases.bindings?.global?.stateRoot || "").trim(),
      place: String(namebases.bindings?.global?.place || "").trim(),
      hydro: String(namebases.bindings?.global?.hydro || "").trim(),
      culture: String(namebases.bindings?.global?.culture || "").trim(),
      religion: String(namebases.bindings?.global?.religion || "").trim()
    },
    cultures: normalizeGenerationCultureNamebaseBindings(namebases.bindings?.cultures)
  };
  const hasBindings = Object.values(bindings.global).some(Boolean) || Object.values(bindings.cultures).some(culture => Object.values(culture).some(Boolean));
  if (!bases.length && !hasBindings) return null;
  return {
    version: 1,
    bases,
    bindings,
    metadata: {
      ...(namebases.metadata || {}),
      ...metadata,
      bases: bases.length,
      inheritedFromMap: map.metadata?.checksum || map.summary?.checksum || ""
    }
  };
}

function readNamebasePreferenceSnapshot(documentRef) {
  try {
    const storage = documentRef.defaultView?.localStorage;
    if (!storage) return null;
    const raw = storage.getItem(NAMEBASE_PREFERENCES_STORAGE_KEY);
    if (!raw) return null;
    const namebases = JSON.parse(raw);
    return createGenerationNamebaseSnapshot({
      namebases,
      metadata: {checksum: "local-namebase-preferences"}
    }, {inheritedFromPreference: true});
  } catch {
    return null;
  }
}

function persistNamebasePreferences(state, documentRef) {
  try {
    const storage = documentRef.defaultView?.localStorage;
    if (!storage) return false;
    const snapshot = createGenerationNamebaseSnapshot(state.map, {savedAt: new Date().toISOString()});
    if (!snapshot) {
      storage.removeItem(NAMEBASE_PREFERENCES_STORAGE_KEY);
      return false;
    }
    storage.setItem(NAMEBASE_PREFERENCES_STORAGE_KEY, JSON.stringify(snapshot));
    return true;
  } catch {
    return false;
  }
}

function normalizeGenerationCultureNamebaseBindings(cultures) {
  if (!cultures || typeof cultures !== "object") return {};
  const result = {};
  for (const [cultureId, binding] of Object.entries(cultures)) {
    if (!binding || typeof binding !== "object") continue;
    result[String(cultureId)] = {
      stateRoot: String(binding.stateRoot || "").trim(),
      place: String(binding.place || "").trim(),
      hydro: String(binding.hydro || "").trim(),
      culture: String(binding.culture || "").trim(),
      religion: String(binding.religion || "").trim()
    };
  }
  return result;
}

function getGenerationOptionsViaApi(state, documentRef) {
  const options = normalizeOptions(readOptionsFromPanel(documentRef, state.options));
  return {
    options: cloneGenerationOptions(options),
    map: generationApiMapSummary(state.map)
  };
}

function setGenerationOptionsViaApi(state, documentRef, patch = {}) {
  const options = normalizeApiGenerationOptions(state, documentRef, patch);
  state.options = options;
  syncGenerationInputs(documentRef, options);
  updateRuntimePanel(documentRef, state);
  return {
    options: cloneGenerationOptions(options),
    map: generationApiMapSummary(state.map),
    effects: ["generation-options", "runtime-panel"]
  };
}

async function generateNewMapViaApi(state, documentRef, options = {}, operation = null) {
  operation?.report("validate", {message: "正在校验生成参数"});
  if (options?.confirm !== true) throw new Error("生成新地图会替换当前地图并清空编辑历史，需要显式传入 {confirm: true}");
  const nextOptions = normalizeApiGenerationOptions(state, documentRef, options);
  return generateMapViaApi(state, documentRef, nextOptions, {completionToast: state.map ? "生成完成" : "", operation});
}

async function rerollSeedViaApi(state, documentRef, options = {}, operation = null) {
  operation?.report("validate", {message: "正在校验随机生成参数"});
  if (options?.confirm !== true) throw new Error("随机 seed 生成会替换当前地图并清空编辑历史，需要显式传入 {confirm: true}");
  const seed = String(options.seed || createRandomSeed()).trim() || createRandomSeed();
  const nextOptions = normalizeApiGenerationOptions(state, documentRef, {...options, seed});
  return generateMapViaApi(state, documentRef, nextOptions, {completionToast: "生成完成", operation});
}

async function generateMapTemplateViaApi(state, documentRef, input = {}, operation = null) {
  operation?.report("validate", {message: "正在校验地图模板"});
  if (input?.confirm !== true) throw new Error("地图模板创建会替换当前地图并清空编辑历史，需要显式传入 {confirm: true}");
  operation?.report("load-template", {message: "正在载入地图模板资源"});
  let prepared;
  try {
    prepared = await prepareMapTemplateGeneration(input, {
      fallbackCells: state.options?.cellsTarget,
      fetch: documentRef.defaultView?.fetch?.bind(documentRef.defaultView)
    });
  } catch (cause) {
    const error = new Error(`地图模板资源未能载入：${cause?.message || cause}`);
    error.code = "map-template-resource-load-failed";
    error.stage = "map-template-resource";
    error.suggestion = "请检查本地资源是否完整，然后重新创建地图场景。";
    error.cause = cause;
    throw error;
  }
  operation?.throwIfCancelled?.();
  const baseOptions = normalizeApiGenerationOptions(state, documentRef, {
    cellsTarget: prepared.request.cellsTarget,
    seed: prepared.request.seed,
    mapName: prepared.template.name
  });
  const result = await generateMapViaApi(state, documentRef, baseOptions, {
    completionToast: `${prepared.template.name}创建完成`,
    operation,
    generationOverrides: {mapTemplate: prepared.workerPayload}
  });
  return {...result, template: prepared.template};
}

async function generateMapViaApi(state, documentRef, options, {completionToast = "", operation = null, generationOverrides = {}} = {}) {
  state.options = options;
  syncGenerationInputs(documentRef, options);
  const namebaseSnapshot = resolveGenerationNamebaseSnapshot(state, documentRef);
  state.pendingGenerateId = (state.pendingGenerateId || 0) + 1;
  const generateId = state.pendingGenerateId;
  const startedAt = currentLoadTraceTime(documentRef.defaultView || window);
  let generated = null;
  try {
    resetLoadTrace(documentRef);
    emitLoadTrace(documentRef, {phase: "request", id: "api-generate", message: loadingMessage("request")});
    setGenerationStatus(documentRef, state.options, "生成中");
    setMythicGenerationLoading(documentRef, true, "generate");
    operation?.report("generate", {message: loadingMessage("generate")});
    await yieldToBrowser(documentRef, {debugDelay: true});
    generated = await generateMapOffMainThread(
      state,
      documentRef,
      generationOptionsWithNamebases(state.options, namebaseSnapshot),
      generateId,
      operation,
      generationOverrides
    );
    const map = generated.map;
    if (generateId !== state.pendingGenerateId) throw new Error("生成请求已被新的生成任务取代");
    operation?.report("load-map", {message: loadingMessage("cell-visual-mesh")});
    await loadMapIntoRuntime(state, documentRef, map, {
      loadingMessages: [loadingMessage("cell-visual-mesh"), loadingMessage("panel-refresh")],
      completionToast,
      operation,
      preparedRender: generated.preparedRender,
      renderBinding: generated.preparedRender?.binding,
      workerAdoption: generated.worker,
      isCurrent: () => generateId === state.pendingGenerateId
    });
    return {
      options: cloneGenerationOptions(state.options),
      map: generationApiMapSummary(state.map),
      timings: {
        totalMs: roundLoadTraceMs(currentLoadTraceTime(documentRef.defaultView || window) - startedAt),
        generation: {...(state.map?.metadata?.generationTiming || {})},
        loadMap: state.renderer?.getStats?.().loadMap || null,
        handoff: generated.timings || null,
        worker: generated.worker || null
      },
      history: state.editHistory.getStats(),
      effects: ["replace-map", "clear-history", "renderer", "runtime-panel", "object-panels", "object-index"]
    };
  } catch (error) {
    invalidatePendingWholeMapWorkerSession(state, generated, "generation-adoption-load-failed");
    if (!operation) updateGenerationLoading(documentRef, false);
    reportGenerateError(documentRef, error);
    throw error;
  }
}

function normalizeApiGenerationOptions(state, documentRef, patch = {}) {
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw new Error("生成选项必须是对象");
  const base = normalizeOptions(readOptionsFromPanel(documentRef, state.options));
  const {confirm: _confirm, ...rest} = patch;
  return normalizeOptions({...base, ...rest});
}

function cloneGenerationOptions(options) {
  return JSON.parse(JSON.stringify(options || {}));
}

function generationApiMapSummary(map) {
  if (!map) return {ready: false};
  return {
    ready: true,
    seed: map.metadata?.seed || map.options?.seed || "",
    checksum: map.metadata?.checksum || map.summary?.checksum || "",
    gridCells: map.metadata?.gridCells || map.grid?.metadata?.actualCells || 0,
    packCells: map.metadata?.packCells || map.pack?.metadata?.cells || 0,
    states: countPoliticalItems(map.politics?.states || []),
    provinces: countPoliticalItems(map.politics?.provinces || []),
    cities: map.settlements?.cities?.filter(city => city && !city.removed).length || 0,
    routes: map.settlements?.routes?.filter(Boolean).length || 0,
    rivers: map.rivers?.rivers?.filter(Boolean).length || 0,
    markers: map.markers?.markers?.filter(Boolean).length || 0,
    mapTemplate: map.metadata?.mapTemplate ? cloneGenerationOptions(map.metadata.mapTemplate) : null
  };
}

async function loadMapIntoRuntime(state, documentRef, map, {
  loadingMessages = [],
  completionToast = "",
  operation = null,
  preparedRender = null,
  renderBinding = null,
  workerAdoption = null,
  isCurrent = () => true
} = {}) {
  emitLoadTrace(documentRef, {phase: "start", id: "load-map", message: "接入地图运行时", delayMs: readDebugLoadDelayMs(documentRef)});
  operation?.report("prepare-map", {message: "正在打开新地图"});
  let preparedInstall = null;
  try {
    if (workerAdoption?.session?.id) {
      beginPendingMapAdoptionLoad(state, workerAdoption, renderBinding || preparedRender?.binding);
    }
    if (preparedRender && map !== state.map && map.grid?.cells?.i?.length >= 20000) {
      await prepareLargeMapForRuntimeAdoption(map, () => yieldMapHandoffDecode(documentRef));
      operation?.throwIfCancelled?.();
    } else normalizeMapForRuntimeAdoption(map);
  if (preparedRender) {
    operation?.report("prepare-map-render", {message: "正在准备地图画面"});
    const installProfile = {startedAt: performance.now(), stages: []};
    state.lastPreparedMapInstallProfile = installProfile;
    emitLoadTrace(documentRef, {phase: "start", id: "prepared-install", message: "安装首屏资源"});
    try {
      preparedInstall = await prepareRendererWorkerInstall(state.renderer, map, preparedRender, {
        binding: renderBinding || preparedRender.binding,
        signal: operation?.signal || null,
        isCurrent,
        resetViewport: true,
        prewarmStateLabels: true,
        rebuildPickingFromMap: true,
        deferOverlayLayout: true,
        requireDisplayIntent: true,
        budgetMs: 16,
        uploadSliceBytes: 1024 * 1024,
        onProgress: (stage, detail = {}) => {
          installProfile.stages.push({stage, at: performance.now(), completed: detail.completed ?? null, total: detail.total ?? null});
          operation?.report("prepare-map-render", {...detail, message: "正在准备地图画面"});
        },
        onProfile: isLoadTraceEnabled(documentRef)
          ? (stage, detail = {}) => emitLoadTrace(documentRef, {
            phase: "metric",
            id: `prepared-install:${stage}`,
            message: `安装首屏资源：${stage}`,
            ms: detail.ms
          })
          : null
      });
    } finally {
      installProfile.endedAt = performance.now();
      emitLoadTrace(documentRef, {
        phase: "end",
        id: "prepared-install",
        message: "安装首屏资源",
        ms: installProfile.endedAt - installProfile.startedAt
      });
    }
  }
  // 只接入当前实图的预编码列，导入和恢复等没有提前交接的入口在这里分段准备。
  if (map !== state.map) {
    operation?.throwIfCancelled?.();
    await prepareMapJsonGeometry(map, documentRef.defaultView?.scheduler, operation?.signal);
    operation?.throwIfCancelled?.();
  }
  if (preparedInstall) {
    operation?.throwIfCancelled?.();
    if (!isCurrent()) {
      const error = new Error("地图生成结果已被新的请求取代");
      error.code = "operation_obsolete";
      throw error;
    }
    await yieldMapLoadToBrowser(documentRef);
  }
  cancelAllDirectManipulationSessions("map-replace");
  state.labelPathEditor?.close();
  cancelCityPopulationPointRefresh(state, documentRef);
  state.cityEdit.populationRefreshToken++;
  state.pendingCustomLabelPlacement = null;
  state.customLabelDrag = null;
  state.canvasToolModes.reset("map-replace");
  clearCanvasToolModeFeedback(state, documentRef);
  state.brushCursorPreview?.reset();
  if (!workerAdoption?.session?.id) invalidateMapReplicaCoordinators(state, true, "map-replaced");
  state.map = map;
  restoreSavedBrushSettings(state, map.display);
  state.regenerationLockUiSession?.clear({keepContext: false});
  state.pick = null;
  state.editHistory.clear();
  state.heightEdit.activeStroke = null;
  cancelHeightLine(state, documentRef);
  clearHeightTerrainSelection(state);
  clearSavedHeightTerrainSelection(state);
  state.heightEdit.terrainSelectionFeather = 0;
  state.panels.height?.updateTerrainSelectionFeather?.(0);
  state.heightEdit.strokeSeed = 0;
  state.heightEdit.globalToolSeed = 0;
  state.heightEdit.terrainTemplateSeed = 0;
  state.heightEdit.seafloorResetSeed = 0;
  state.heightEdit.lastAffected = 0;
  state.heightEdit.lastHeight = "none";
  state.heightEdit.lastDelta = "none";
  state.heightEdit.lastNotice = "";
  state.heightEdit.activeCommitTrace = null;
  state.heightEdit.lastCommitPerformance = null;
  state.stateEdit.activeStroke = null;
  state.stateEdit.addMode = false;
  state.stateEdit.deleteMode = false;
  state.stateEdit.lastAffected = 0;
  state.stateEdit.sourceStateId = null;
  state.stateEdit.lastPointer = null;
  state.provinceEdit.activeStroke = null;
  state.provinceEdit.addMode = false;
  state.provinceEdit.deleteMode = false;
  state.provinceEdit.lastAffected = 0;
  state.provinceEdit.sourceProvinceId = null;
  state.provinceEdit.lastPointer = null;
  state.cultureEdit.activeStroke = null;
  state.cultureEdit.lastAffected = 0;
  state.religionEdit.activeStroke = null;
  state.religionEdit.lastAffected = 0;
  state.biomeEdit.activeStroke = null;
  state.biomeEdit.lastAffected = 0;
  state.biomeEdit.preview = null;
  state.suitabilityEdit.activeStroke = null;
  state.suitabilityEdit.lastAffected = 0;
  state.suitabilityEdit.preview = null;
  state.panels.culture?.setAssignmentActive?.(false);
  state.panels.religion?.setAssignmentActive?.(false);
  state.cityEdit.addMode = false;
  state.cityEdit.deleteMode = false;
  state.cityEdit.lastCreatedCityId = null;
  state.markerEdit.mode = null;
  state.markerEdit.type = "mines";
  state.markerEdit.markerId = null;
  state.markerEdit.lastPackCell = null;
  state.measurement.points = [];
  state.measurement.active = false;
  state.measurement.pointer = null;
  state.measurement.drag = null;
  state.measurement.editingMeasurementId = null;
  ensureMeasurementStore(state.map);
  state.lastEditRefresh = null;
  const runtimeMapIdentity = renderBinding?.mapIdentity || preparedRender?.binding?.mapIdentity || null;
  state.mapRevision.replaceMap(runtimeMapIdentity);
  if (loadingMessages[0]) {
    updateGenerationLoading(documentRef, true, loadingMessages[0]);
    await yieldMapLoadToBrowser(documentRef, {debugDelay: true});
  }
  const rendererLoadOptions = {
    onStage: stage => {
      operation?.report(stage.id || "renderer", {message: loadingMessage(stage)});
      setMythicGenerationLoading(documentRef, true, stage);
      emitLoadTrace(documentRef, {
        phase: "start",
        id: stage.id,
        label: stage.label,
        message: loadingMessage(stage),
        delayMs: readDebugLoadDelayMs(documentRef)
      });
    },
    onStageEnd: stage => {
      emitLoadTrace(documentRef, {
        phase: stage.error ? "error" : "end",
        id: stage.id,
        label: stage.label,
        message: stage.error ? `${loadingMessage(stage)}：${stage.error.message || "失败"}` : loadingMessage(stage),
        ms: stage.ms
      });
    },
    yieldToBrowser: options => yieldMapLoadToBrowser(documentRef, options),
    revealPreparedOverlay: Boolean(preparedInstall),
    binding: preparedRender
      ? (renderBinding || preparedRender.binding)
      : state.renderer?.issueRenderResourceBinding?.(state.mapRevision.getCoreSnapshot(), {replaceResources: true})
        || createFallbackRenderResourceBinding(state.mapRevision.getCoreSnapshot(), "map-load"),
    signal: operation?.signal || null,
    isCurrent
  };
  if (preparedInstall && typeof state.renderer.completePreparedMapLoadAsync === "function") {
    operation?.throwIfCancelled?.();
    if (!isCurrent()) {
      const error = new Error("地图生成结果已被新的请求取代");
      error.code = "operation_obsolete";
      throw error;
    }
    preparedInstall.commit();
    await state.renderer.completePreparedMapLoadAsync(state.map, rendererLoadOptions);
  } else if (typeof state.renderer.loadMapAsync === "function") {
    if (preparedInstall) {
      preparedInstall.rollback();
      preparedInstall = null;
    }
    await state.renderer.loadMapAsync(state.map, rendererLoadOptions);
  } else {
    if (preparedInstall) {
      preparedInstall.rollback();
      preparedInstall = null;
    }
    state.renderer.loadMap(state.map, rendererLoadOptions.binding);
  }
  maybeInjectMapReplaceDebugFault(documentRef, {stage: "after-renderer-load", operationName: operation?.name || ""});
  emitLoadTrace(documentRef, {phase: "start", id: "panel-refresh", message: loadingMessage("panel-refresh"), delayMs: readDebugLoadDelayMs(documentRef)});
  operation?.report("panel-refresh", {message: loadingMessage("panel-refresh")});
  if (loadingMessages[1]) {
    updateGenerationLoading(documentRef, true, loadingMessages[1]);
    await yieldMapLoadToBrowser(documentRef, {debugDelay: true});
  }
  state.selectionStore.clear();
  await refreshRuntimeAfterMapLoadAsync(state, documentRef, {
    restorePanels: true,
    operation,
    isCurrent
  });
  state.panels.cloudStorage?.updateFilenamePreview?.();
  syncSaveFilenameTemplateUi(documentRef, state);
  syncLabelStylesUi(state, documentRef);
  if (workerAdoption?.session?.id) {
    const adoptedBinding = createCanonicalRegenerationWorkerBinding(state, operation);
    beginPendingMapAdoptionCommit(state, adoptedBinding);
    const adopted = await state.mapWorkerCoordinator.commitSession(workerAdoption.session.id, adoptedBinding, {adoptResultMap: true});
    if (!adopted) {
      const error = new Error("地图 Worker owner 接纳新地图失败");
      error.code = "worker_session_commit_rejected";
      throw error;
    }
    workerAdoption.session = {...workerAdoption.session, pending: false, committed: true, invalidated: false};
    completePendingMapAdoptionBindingOwner(state);
  }
  emitLoadTrace(documentRef, {phase: "end", id: "panel-refresh", message: loadingMessage("panel-refresh")});
  emitLoadTrace(documentRef, {phase: "end", id: "load-map", message: "接入地图运行时"});
  emitLoadTrace(documentRef, {phase: "complete", id: "complete", message: "地图进入可交互状态"});
  getWebglGeneratorHealthMonitor(documentRef)?.markMapReady({
    seed: state.map?.metadata?.seed || state.options?.seed || "",
    gridCells: state.map?.metadata?.gridCells || state.map?.grid?.metadata?.actualCells || 0,
    packCells: state.map?.metadata?.packCells || state.map?.pack?.metadata?.cells || 0,
    loadMap: state.renderer?.getStats?.().loadMap || null
  });
  completeStartupLoading(documentRef);
  updateGenerationLoading(documentRef, false);
  showMapToast(documentRef, completionToast);
  scheduleLazyPanelsAfterMapReady(state, documentRef);
  scheduleGpuViewPrewarm(state, documentRef);
  scheduleComputeWorkerPrewarm(state, documentRef);
  const installFinalization = finalizeCommittedMapAdoptionInstall(preparedInstall);
  if (installFinalization.error) {
    state.healthMonitor?.record?.("map-adoption-finalize-failed", {message: installFinalization.error?.message || String(installFinalization.error)}, "warning");
  }
  state.mapPublication.replace(state.mapRevision.getCoreSnapshot());
  } catch (error) {
    invalidatePendingMapAdoptionBindingOwner(state, "map-adoption-failed");
    if (workerAdoption?.session?.id && workerAdoption.session.committed !== true) {
      state.mapWorkerCoordinator.invalidateSession("map-adoption-failed");
      workerAdoption.session = {...workerAdoption.session, pending: false, committed: false, invalidated: true};
    }
    if (preparedInstall) {
      try {
        preparedInstall.rollback();
      } catch (rollbackError) {
        const failure = new Error(`地图画面安装失败且回滚未完成：${error?.message || error}`);
        failure.code = "map-render-install-rollback-failed";
        failure.cause = new AggregateError([error, rollbackError], "地图画面安装与回滚均失败");
        throw failure;
      }
    }
    throw error;
  }
}

function refreshRuntimeAfterMapLoad(state, documentRef, {restorePanels = false} = {}) {
  for (const entry of runtimeAfterMapLoadGroups(state, documentRef, restorePanels)) entry.run();
}

async function refreshRuntimeAfterMapLoadAsync(state, documentRef, {restorePanels = false, operation = null, isCurrent = null} = {}) {
  const profile = [];
  state.lastRuntimeRefreshProfile = profile;
  let lastYieldAt = performance.now();
  for (const entry of runtimeAfterMapLoadGroups(state, documentRef, restorePanels)) {
    operation?.throwIfCancelled?.();
    if (typeof isCurrent === "function" && isCurrent() !== true) {
      const error = new Error("地图运行时刷新结果已被新的请求取代");
      error.code = "operation_obsolete";
      throw error;
    }
    const sample = {id: entry.id, startedAt: performance.now()};
    profile.push(sample);
    entry.run();
    sample.syncEndedAt = performance.now();
    if (sample.syncEndedAt - lastYieldAt >= 8) {
      await yieldToBrowser(documentRef);
      lastYieldAt = performance.now();
    }
    sample.endedAt = performance.now();
  }
}

function runtimeAfterMapLoadGroups(state, documentRef, restorePanels) {
  return [
    {id: "generation-inputs", run: () => {
      syncGenerationInputs(documentRef, state.options);
    }},
    {id: "height", run: () => updateHeightPanel(state)},
    {id: "state", run: () => updateStatePanel(state)},
    {id: "government", run: () => updateGovernmentPanel(state)},
    {id: "province", run: () => updateProvincePanel(state)},
    {id: "city", run: () => updateCityPanel(state)},
    {id: "climate", run: () => updateClimatePanel(state)},
    {id: "biome", run: () => updateBiomePanel(state)},
    {id: "population", run: () => updatePopulationPanel(state)},
    {id: "emblem", run: () => updateEmblemPanel(state)},
    {id: "feature", run: () => updateFeaturePanel(state)},
    {id: "culture", run: () => updateCulturePanel(state)},
    {id: "religion", run: () => updateReligionPanel(state)},
    {id: "diplomacy", run: () => updateDiplomacyPanel(state)},
    {id: "economy", run: () => updateEconomyPanel(state)},
    {id: "marker", run: () => updateMarkerPanel(state)},
    {id: "label-naming", run: () => updateLabelNamingPanel(state)},
    {id: "route", run: () => state.panels.route.update(state.map, state.selection, state.editHistory.getStats())},
    {id: "river", run: () => state.panels.river.update(state.map, state.selection, state.editHistory.getStats(), state.editingObject)},
    {id: "ocean-current", run: () => state.panels.oceanCurrent.update(state.map, state.editHistory.getStats())},
    {id: "lake", run: () => updateLakePanel(state)},
    {id: "measurement-panel", run: () => updateMeasurementPanel(state)},
    {id: "restore-panels", run: () => {
      if (restorePanels) restorePersistedPanels(state);
    }},
    {id: "editing-lock", run: () => updateEditingInteractionLock(state, documentRef)},
    {id: "runtime-pick", run: () => refreshRuntimeAndPickPanels(documentRef, state)},
    {id: "measurement-overlay", run: () => updateMeasurementOverlay(state, documentRef)}
  ];
}

function captureMapReplaceSnapshot(state, documentRef) {
  return {
    map: state.map,
    brushRadii: {...state.brushRadii},
    brushStrengths: {...state.brushStrengths},
    options: cloneGenerationOptions(state.options),
    pendingGenerateId: state.pendingGenerateId,
    mapRevision: state.mapRevision.createSnapshot(),
    history: state.editHistory.createSnapshot(),
    selection: state.selectionStore.getSnapshot(),
    canvasToolMode: state.canvasToolModes.getActive(),
    unitPreferences: normalizeUnitPreferences(readControlPreferences(documentRef).units),
    lastEditRefresh: state.lastEditRefresh,
    visualTheme: currentVisualThemeId(documentRef),
    userVisualThemes: listUserVisualThemeDocuments()
  };
}

async function restoreMapReplaceRendererAsync(state, documentRef, map, operation) {
  const renderer = state.renderer;
  const reportStage = stage => {
    const message = `正在恢复地图：${loadingMessage(stage)}`;
    operation?.report(stage.id || "rollback-renderer", {message});
    setMythicGenerationLoading(documentRef, true, message);
  };
  const rendererLoadOptions = {
    onStage: reportStage,
    yieldToBrowser: options => yieldToBrowser(documentRef, options)
  };
  const canPrepareRollbackRender = typeof renderer?.completePreparedMapLoadAsync === "function"
    && typeof state.workerTaskCoordinator?.run === "function";
  if (!canPrepareRollbackRender) {
    const restoredRevision = state.mapRevision.createSnapshot();
    const fallbackBinding = renderer?.issueRenderResourceBinding?.(restoredRevision, {replaceResources: true})
      || createFallbackRenderResourceBinding(restoredRevision, "map-rollback");
    if (typeof renderer?.loadMapAsync === "function") {
      await renderer.loadMapAsync(map, {...rendererLoadOptions, binding: fallbackBinding});
    } else renderer?.loadMap?.(map, fallbackBinding);
    return;
  }

  const binding = createRegenerationWorkerBinding(state, operation);
  const renderRequest = createWorkerRegenerationRenderRequest(state, "generation", binding, [...RENDER_PREPARATION_LAYERS]);
  const isCurrent = () => state.map === map && validateRegenerationWorkerBinding(state, binding);
  operation?.report("rollback-render-prepare", {message: "正在恢复地图显示"});
  const staged = await createStagedWorkerSnapshot(map, {
    signal: operation?.signal || null,
    yieldToMain: () => yieldToBrowser(documentRef),
    budgetMs: 6,
    sliceBytes: 256 * 1024
  });
  operation?.throwIfCancelled?.();
  if (!isCurrent()) throw runtimeDisplayObsoleteError("rollback-render-snapshot");
  const prepared = await state.workerTaskCoordinator.run("render.prepare", {
    map: staged.snapshot,
    ...renderRequest
  }, {
    binding,
    signal: operation?.signal || null,
    allowFallback: false,
    payloadIsolated: true,
    streamBudgetMs: 6,
    streamSliceBytes: 256 * 1024,
    onProgress: () => operation?.report("rollback-render-prepare", {message: "正在恢复地图显示"})
  });
  if (prepared.worker?.mode !== "worker" || prepared.worker?.session) {
    const error = new Error("地图替换回滚未使用独立 Worker 渲染任务");
    error.code = "worker_protocol_session_stale";
    throw error;
  }
  operation?.throwIfCancelled?.();
  if (!isCurrent()) throw runtimeDisplayObsoleteError("rollback-render-worker");

  let install = null;
  try {
    operation?.report("rollback-render-install", {message: "正在安装恢复后的地图显示"});
    install = await prepareRendererWorkerInstall(renderer, map, prepared, {
      binding: renderRequest.binding,
      signal: operation?.signal || null,
      isCurrent,
      resetViewport: true,
      retainUnpreparedResources: false,
      deferOverlayLayout: true,
      onProgress: () => operation?.report("rollback-render-install", {message: "正在安装恢复后的地图显示"})
    });
    operation?.throwIfCancelled?.();
    if (!isCurrent()) throw runtimeDisplayObsoleteError("rollback-render-install");
    install.commit();
    await renderer.completePreparedMapLoadAsync(map, {
      ...rendererLoadOptions,
      revealPreparedOverlay: true,
      binding: renderRequest.binding,
      signal: operation?.signal || null,
      isCurrent
    });
    const finalization = finalizeCommittedMapAdoptionInstall(install);
    install = null;
    if (finalization.error) {
      state.healthMonitor?.record?.("map-rollback-finalize-failed", {message: finalization.error?.message || String(finalization.error)}, "warning");
    }
  } catch (error) {
    if (install) {
      try {
        install.rollback();
      } catch (rollbackError) {
        const failure = new Error(`地图替换回滚显示安装失败且资源恢复未完成：${error?.message || error}`);
        failure.code = "operation_rollback_failed";
        failure.cause = new AggregateError([error, rollbackError], "地图替换回滚显示安装与资源恢复均失败");
        throw failure;
      }
    }
    throw error;
  }
}

async function restoreMapReplaceSnapshot(state, documentRef, snapshot, _error, operation) {
  if (operation?.mapImportParseFailed && state.map === snapshot.map) {
    // 解析和首屏预备在隔离副本上完成。此时尚未替换地图或展示设置，重装旧图反而会丢失编辑现场。
    state.pendingGenerateId = snapshot.pendingGenerateId;
    return;
  }
  const rollbackMessage = "正在恢复任务前的地图状态";
  operation?.report("rollback", {message: rollbackMessage});
  setMythicGenerationLoading(documentRef, true, rollbackMessage);
  try {
    await yieldToBrowser(documentRef);
    const mapChanged = state.map !== snapshot.map;
    state.map = snapshot.map;
    restoreSavedBrushSettings(state, snapshot);
    state.options = cloneGenerationOptions(snapshot.options);
    state.pendingGenerateId = snapshot.pendingGenerateId;
    state.lastEditRefresh = snapshot.lastEditRefresh;
    state.mapRevision.restoreSnapshot(snapshot.mapRevision);
    state.editHistory.restoreSnapshot(snapshot.history);
    syncGenerationInputs(documentRef, state.options);
    updateControlPreferences(documentRef, {units: snapshot.unitPreferences});
    replaceUserVisualThemes(snapshot.userVisualThemes || []);
    const canPreparePresentation = typeof state.renderer?.setPreparedPresentation === "function";
    if (mapChanged && snapshot.map && canPreparePresentation) {
      applyRuntimeVisualThemeState(state, documentRef, snapshot.visualTheme, {force: true, preparedPresentation: true});
      state.renderer.setPreparedPresentation({unitPreferences: snapshot.unitPreferences});
    }
    if (mapChanged && snapshot.map) {
      await restoreMapReplaceRendererAsync(state, documentRef, snapshot.map, operation);
    }
    if (!mapChanged || !snapshot.map || !canPreparePresentation) {
      state.renderer?.setUnitPreferences?.(snapshot.unitPreferences);
      applyRuntimeVisualThemeState(state, documentRef, snapshot.visualTheme, {force: true});
    }
    state.selectionStore.batch(() => {
      const selected = snapshot.selection?.selection;
      if (selected) state.selectionStore.setSelection(selected);
      else state.selectionStore.clear();
      if (snapshot.selection?.editingObject) state.selectionStore.startEditing(snapshot.selection.editingObject);
    });
    restoreCanvasToolMode(state, documentRef, snapshot.canvasToolMode);
    if (snapshot.map) refreshRuntimeAfterMapLoad(state, documentRef);
  } finally {
    updateGenerationLoading(documentRef, false);
  }
}

function restoreCanvasToolMode(state, documentRef, snapshotMode) {
  const activeMode = state.canvasToolModes.getActive();
  if (!snapshotMode?.id) {
    if (activeMode?.id) cancelCanvasToolMode(state, documentRef, activeMode.id, "map-replace-rollback");
    return;
  }
  if (activeMode?.id === snapshotMode.id && activeMode.context === snapshotMode.context) return;
  if (activeMode?.id) cancelCanvasToolMode(state, documentRef, activeMode.id, "map-replace-rollback");
  enterCanvasToolMode(state, documentRef, snapshotMode.id, snapshotMode.context);
}

function restorePersistedPanels(state) {
  const panelManager = state.panelManager;
  if (!panelManager || typeof panelManager.getSavedOpenPanelIds !== "function") return;
  for (const panelId of panelManager.getSavedOpenPanelIds()) {
    openPersistedPanel(state, panelId);
  }
}

function openPersistedPanel(state, panelId) {
  const history = state.editHistory.getStats();
  const selection = state.selection;
  const map = state.map;
  const openers = {
    "generation-panel": () => state.panels.generation?.open(),
    "development-panel": () => state.panels.development?.open(),
    "height-panel": () => state.panels.height?.open(history),
    "state-panel": () => state.panels.state?.open(map, history),
    "government-panel": () => state.panels.government?.open(map, selection, history),
    "province-panel": () => state.panels.province?.open(map, selection, history),
    "city-panel": () => state.panels.city?.open(map, selection, history),
    "climate-panel": () => state.panels.climate?.open(map, history),
    "biome-panel": () => state.panels.biome?.open(map, history),
    "population-panel": () => state.panels.population?.open(map, history),
    "emblem-panel": () => state.panels.emblem?.open(map, history),
    "feature-panel": () => state.panels.feature?.open(map, history),
    "culture-panel": () => state.panels.culture?.open(map, selection, history),
    "religion-panel": () => state.panels.religion?.open(map, selection, history),
    "diplomacy-panel": () => state.panels.diplomacy?.open(map, selection, history),
    "economy-panel": () => state.panels.economy?.open(map, selection, history),
    "military-panel": () => state.panels.military?.open(map, selection, history),
    "route-panel": () => state.panels.route?.open(map, selection, history),
    "river-panel": () => state.panels.river?.open(map, selection, history, state.editingObject),
    "ocean-current-panel": () => state.panels.oceanCurrent?.open(map, history),
    "lake-panel": () => state.panels.lake?.open(map, selection, history),
    "zone-panel": () => state.panels.zone?.open(map, selection, history),
    "marker-panel": () => state.panels.marker?.open(map, selection, history),
    "label-naming-panel": () => state.panels.labelNaming?.open(map, selection, history),
    "notes-panel": () => state.panels.notes?.open(map, selection, history),
    "measurement-panel": () => state.panels.measurement?.open(map, history),
    "namebase-panel": () => state.panels.namebase?.open(map, {history})
  };
  openers[panelId]?.();
}

function scheduleLazyPanelsAfterMapReady(state, documentRef) {
  if (state.lazyPanelPreloadScheduled) return;
  state.lazyPanelPreloadScheduled = true;
  scheduleAfterPaint(documentRef, () => {
    scheduleLazyVuePanelPreload(documentRef, {reason: "map-ready", execute: false});
  });
}

function scheduleAfterPaint(documentRef, callback) {
  const view = documentRef.defaultView || window;
  let called = false;
  const run = () => {
    if (called) return;
    called = true;
    callback();
  };

  const fallback = view.setTimeout(run, 120);
  const finish = () => {
    view.clearTimeout(fallback);
    run();
  };
  if (typeof view.requestAnimationFrame === "function") {
    view.requestAnimationFrame(() => view.setTimeout(finish, 0));
    return;
  }
  view.setTimeout(finish, 0);
}

function yieldToBrowser(documentRef, options = {}) {
  const view = documentRef.defaultView || window;
  return new Promise(resolve => {
    let resolved = false;
    const finish = () => {
      if (resolved) return;
      resolved = true;
      const delayMs = options.debugDelay ? readDebugLoadDelayMs(documentRef) : 0;
      if (delayMs > 0) {
        view.setTimeout(resolve, delayMs);
        return;
      }
      resolve();
    };
    const fallbackMs = Number.isFinite(Number(options.fallbackMs)) ? Math.max(0, Number(options.fallbackMs)) : 120;
    const fallback = view.setTimeout(finish, fallbackMs);
    const finishAfterPaint = () => {
      view.clearTimeout(fallback);
      finish();
    };
    if (typeof view.requestAnimationFrame === "function") {
      view.requestAnimationFrame(() => view.setTimeout(finishAfterPaint, 0));
      return;
    }
    view.setTimeout(finishAfterPaint, 0);
  });
}

function yieldMapLoadToBrowser(documentRef, options = {}) {
  return yieldToBrowser(documentRef, {...options, fallbackMs: MAP_LOAD_YIELD_FALLBACK_MS});
}

function yieldMapHandoffDecode(documentRef) {
  const view = documentRef.defaultView || window;
  if (typeof view.scheduler?.yield === "function") return view.scheduler.yield();
  return new Promise(resolve => view.setTimeout(resolve, 0));
}

async function generateMapOffMainThread(state, documentRef, options, generateId, operation = null, overrides = {}) {
  const renderBinding = {mapIdentity: `generated:${generateId}`, mapRevision: 0, topologyRevision: 0};
  const requestBinding = beginPendingMapAdoptionBindingOwner(state, {kind: "generation", targetMapIdentity: renderBinding.mapIdentity, operation});
  let output = null;
  let earlyDocument = null;
  let handoffDecodeMs = 0;
  const decodeHandoff = async handoff => {
    const started = performance.now();
    const document = await materializeMapAdoptionHandoff(handoff, {yieldToMain: () => yieldMapHandoffDecode(documentRef)});
    handoffDecodeMs = performance.now() - started;
    return document;
  };
  try {
    const layers = INITIAL_MAP_IMPORT_RENDER_LAYERS.filter(layer => layer !== "political" || state.renderer?.politicalMeshDebugMode !== "none");
    const render = createWorkerRegenerationRenderRequest(state, "generation", renderBinding, layers);
    render.surfaceComposition = "core";
    render.surfaceTransferMode = "gpu-resident-compact";
    render.cellVisualGeometryMode = "boundary-only";
    render.linePathTransferMode = "reuse-shore-vertices";
    render.camera = {scale: 1, offsetX: 0, offsetY: 0};
    render.selection = null;
    render.objectHighlights = [];
    render.oceanCurrentHighlightIds = [];
    output = await state.workerTaskCoordinator.run(GENERATION_WORKER_TASK, {
      options,
      parallelHandoff: Boolean(globalThis.crypto?.subtle),
      heightmapPayload: overrides.heightmapPayload || null,
      mapTemplate: overrides.mapTemplate || null,
      render
    }, {
      binding: requestBinding,
      signal: operation?.signal || null,
      sessionMode: "adopt-result-map",
      allowFallback: false,
      onGeneratedHandoff: handoff => {
        if (earlyDocument) throw new Error("新地图资料重复返回");
        validateGeneratedHandoff(handoff);
        earlyDocument = Promise.all([generatedHandoffDigest(handoff, () => yieldMapHandoffDecode(documentRef)), decodeHandoff(handoff)])
          .then(async ([digest, document]) => {
            if (generateId === state.pendingGenerateId) {
              await stageMapJsonGeometry(document.map, documentRef.defaultView?.scheduler, operation?.signal);
            }
            return [digest, document];
          });
        earlyDocument.catch(() => {});
      },
      onProgress: (stage, detail = {}) => {
        if (stage === "generation-stage" && detail.stage) {
          const generationStage = detail.stage;
          setMythicGenerationLoading(documentRef, true, generationStage);
          emitLoadTrace(documentRef, {
            phase: detail.phase === "end" ? "end" : "start",
            id: generationStage.id,
            label: generationStage.label,
            message: loadingMessage(generationStage),
            ...(detail.phase === "end" ? {ms: generationStage.ms} : {})
          });
          return;
        }
        operation?.report(stage, {
          ...detail,
          message: detail.message || (stage === "render-prepare" ? "正在准备地图画面" : "正在整理地图生成结果")
        });
      }
    });
    validateWholeMapAdoptionEnvelope({
      profile: "generation-adoption",
      binding: requestBinding,
      output,
      externalCanonical: Boolean(earlyDocument),
      renderBinding
    });
    acceptPendingMapAdoptionWorkerResult(state, output, renderBinding);
    const [digest, document] = earlyDocument ? await earlyDocument : [null, await decodeHandoff(output.handoff)];
    if (earlyDocument && digest !== output.handoffDigest) throw new Error("新地图资料校验不一致");
    validateWholeMapAdoptionDocument({profile: "generation-adoption", metadata: output.metadata, document});
    return {
      ...output,
      document,
      map: document.map,
      timings: {
        ...(output.timings || {}),
        handoffDecodeMs: roundLoadTraceMs(handoffDecodeMs)
      }
    };
  } catch (error) {
    invalidatePendingWholeMapWorkerSession(state, output, "generation-adoption-preload-failed");
    throw error;
  }
}

function setGenerationStatus(documentRef, options, status) {
  const appStatus = documentRef.getElementById("app-status");
  if (appStatus) appStatus.textContent = `${status}，seed ${options.seed}`;
}

function showMapToast(documentRef, message, durationMs = 2200, options = {}) {
  const text = String(message || "").trim();
  if (!text) return;
  const toast = documentRef.getElementById("map-toast");
  if (!toast) return;
  const view = documentRef.defaultView || window;
  if (view.__webglGeneratorToastTimer) view.clearTimeout(view.__webglGeneratorToastTimer);
  toast.textContent = text;
  toast.dataset.tone = options.tone || "success";
  toast.hidden = false;
  documentRef.dispatchEvent(new CustomEvent("webgl-generator-map-toast-change", {detail: {visible: true, tone: toast.dataset.tone}}));
  view.__webglGeneratorToastTimer = view.setTimeout(() => {
    toast.hidden = true;
    toast.textContent = "";
    delete toast.dataset.tone;
    view.__webglGeneratorToastTimer = null;
    documentRef.dispatchEvent(new CustomEvent("webgl-generator-map-toast-change", {detail: {visible: false}}));
  }, durationMs);
}

function dismissMapToast(documentRef) {
  const toast = documentRef.getElementById("map-toast");
  if (!toast || toast.hidden) return;
  const view = documentRef.defaultView || window;
  if (view.__webglGeneratorToastTimer) view.clearTimeout(view.__webglGeneratorToastTimer);
  view.__webglGeneratorToastTimer = null;
  toast.hidden = true;
  toast.textContent = "";
  delete toast.dataset.tone;
  documentRef.dispatchEvent(new CustomEvent("webgl-generator-map-toast-change", {detail: {visible: false}}));
}

function canExecuteKeyboardShortcut(state, item) {
  const busy = Boolean(state.runtimeOperation?.getSnapshot?.().busy);
  const history = state.editHistory?.getStats?.() || {};
  if (item.when === "map-idle") return Boolean(state.map) && !busy;
  if (item.when === "map-ready") return Boolean(state.map);
  if (item.when === "undo") return !busy && Number(history.undo) > 0;
  if (item.when === "redo") return !busy && Number(history.redo) > 0;
  if (item.when === "selection-or-editing") return Boolean(state.selection || state.editingObject || state.canvasToolModes.getActive());
  return true;
}

async function executeKeyboardShortcut(state, documentRef, item, runtimePanelHandlers) {
  const action = item.action || {};
  if (item.id === "selection.cancel") {
    const activeModeId = state.canvasToolModes.getActive()?.id;
    if (activeModeId) return cancelCanvasToolMode(state, documentRef, activeModeId, "escape");
    if (state.editingObject) return invokePublicApi(documentRef, "selection.stopEditing");
    if (state.selection) return invokePublicApi(documentRef, "selection.clear");
    return null;
  }
  if (action.type === "panel") {
    const handler = runtimePanelHandlers[action.handler];
    if (typeof handler !== "function") throw new Error(`面板 action 不存在：${action.handler}`);
    return handler();
  }
  if (action.type === "toggle-layer") {
    const snapshot = await invokePublicApi(documentRef, "layers.get");
    const visible = Boolean(snapshot.layers?.[action.layer]);
    return invokePublicApi(documentRef, "layers.setVisible", [action.layer, !visible]);
  }
  if (action.type === "api-sequence") {
    let result = null;
    for (const path of action.paths || []) result = await invokePublicApi(documentRef, path);
    return result;
  }
  if (action.type !== "api") throw new Error(`快捷键 action 类型不受支持：${action.type || "未知"}`);
  const result = await invokePublicApi(documentRef, action.path, action.args || []);
  if (action.feedback) showMapToast(documentRef, action.feedback);
  return result;
}

async function invokePublicApi(documentRef, path, args = []) {
  const api = documentRef.defaultView?.webglGeneratorApi;
  const parts = String(path || "").split(".").filter(Boolean);
  const methodName = parts.pop();
  const owner = parts.reduce((target, key) => target?.[key], api);
  const method = owner?.[methodName];
  if (typeof method !== "function") throw new Error(`公开 API 不存在：${path}`);
  const response = await method.apply(owner, args);
  if (!response?.ok) throw new Error(response?.error?.message || `${path} 调用失败`);
  return response.data;
}

function reportGenerateError(documentRef, error) {
  const message = error instanceof Error ? error.message : String(error);
  const appStatus = documentRef.getElementById("app-status");
  if (appStatus) appStatus.textContent = `生成失败：${message}`;
  console.error(error);
}

async function exportMapImage(state, documentRef, exportAction = state.runtimeActions?.data?.exportPNG) {
  try {
    const pixelScale = readPngExportScale(documentRef);
    const includeMapOverlays = documentRef.getElementById("export-png-overlays")?.checked !== false;
    const transparentBackground = documentRef.getElementById("export-png-transparent")?.checked === true;
    setFileOperationStatus(documentRef, "正在导出图片...");
    const outputWidth = documentRef.getElementById("export-png-explicit-size")?.checked ? Number(documentRef.getElementById("export-png-output-width")?.value) : undefined;
    const result = await exportAction({download: true, includeMapOverlays, transparentBackground, pixelScale, outputWidth});
    setFileOperationStatus(documentRef, `图片已导出：${result.width} x ${result.height}px，倍率 ${result.pixelScale}x，标注${result.includeMapOverlays ? "包含" : "关闭"}，背景${result.transparentBackground ? "图外透明" : "保持画布"}，${formatStorageBytes(result.bytes)}。`);
    return result;
  } catch (error) {
    reportFileOperationError(documentRef, "图片导出失败", error);
    return null;
  }
}

async function exportHeightmapImage(state, documentRef, exportAction = state.runtimeActions?.data?.exportHeightmapPNG) {
  try {
    const pixelScale = readPngExportScale(documentRef);
    setFileOperationStatus(documentRef, "正在导出高度灰度图...");
    const result = await exportAction({download: true, pixelScale});
    setFileOperationStatus(documentRef, `高度灰度图已导出：${result.width} x ${result.height}px，倍率 ${result.pixelScale}x，${result.cellCount} 个 Grid Cells，${formatStorageBytes(result.bytes)}。`);
    return result;
  } catch (error) {
    reportFileOperationError(documentRef, "高度灰度图导出失败", error);
    return null;
  }
}

function readPngExportScale(documentRef) {
  const control = documentRef.getElementById("export-png-scale");
  const value = Number(control?.value);
  if (!Number.isFinite(value)) return 1;
  return Math.max(1, Math.min(4, Math.round(value)));
}

async function saveMapToLocalFile(state, documentRef, exportAction = state.runtimeActions?.data?.exportCompressedAll) {
  try {
    setFileOperationStatus(documentRef, "正在保存地图到本地...");
    const result = await exportAction({
      download: true,
      includeBase64: false,
      filenameTemplate: readCloudFilenameTemplate(documentRef.defaultView?.localStorage)
    });
    setFileOperationStatus(documentRef, "地图已保存到本地文件。");
    showMapToast(documentRef, "保存成功");
    return result;
  } catch (error) {
    reportFileOperationError(documentRef, "保存到本地失败", error);
    showMapToast(documentRef, "保存失败", 2600, {tone: "error"});
    return null;
  }
}

async function saveMapToBrowserStorage(state, documentRef, saveAction = state.runtimeActions?.data?.saveBrowserMap) {
  clearLegacyBrowserStorageSaveStatus(documentRef);
  try {
    const result = await saveAction({source: "ui"});
    if (result?.cancelled) {
      showMapToast(documentRef, "已取消保存，原存档已保留");
      return result;
    }
    showMapToast(documentRef, "保存成功");
    return result;
  } catch (error) {
    showMapToast(documentRef, browserStorageSaveErrorMessage(error), BROWSER_STORAGE_SAVE_ERROR_TOAST_DURATION_MS, {tone: "error"});
    return null;
  }
}

async function saveMapToBrowserStorageViaApi(state, documentRef, options = {}, operation = null) {
  assertMapAvailable(state);
  if (state.browserSaveProtected) {
    const stored = await readBrowserMapStorage(documentRef).catch(() => undefined);
    if (stored === undefined || stored?.partialRead) {
      throw new Error("仍无法核实原存档，请稍后重试或将地图另存为文件。");
    }
    if (stored) {
      if (options.source !== "ui") throw new Error("原存档尚未完整恢复，请重新读取或从保存菜单确认覆盖。");
      if (!documentRef.defaultView?.confirm?.("浏览器中有未完整恢复的存档。用当前地图覆盖后，原档将无法恢复。确定覆盖吗？")) {
        return {saved: false, cancelled: true, effects: []};
      }
    }
  }
  const saveTicket = state.saveState?.capture();
  const exported = await exportMapArchiveViaWorker(state, documentRef, {
    operation,
    encoding: "webfmg-v3",
    resultType: "bytes",
    progressMessage: stage => browserMapSaveLoadingMessage(stage)
  });
  operation?.report("storage-package", {message: browserMapSaveLoadingMessage("package")});
  const envelopeStartedAt = storageClock(documentRef);
  const directBinary = shouldWriteBrowserMapStorageBinary(exported.data.byteLength);
  const payload = directBinary ? null : await encodeBrowserMapStorageBytesPayload(documentRef, exported.data, state.map, {
    originalBytes: exported.originalBytes,
    originalCharacters: exported.originalCharacters,
    gzipMs: exported.timings?.gzipMs
  });
  const raw = payload ? JSON.stringify(payload) : "";
  const envelopeMs = elapsedStorageMs(documentRef, envelopeStartedAt);
  operation?.report("storage-write", {message: browserMapSaveLoadingMessage("write-storage")});
  const writeStartedAt = storageClock(documentRef);
  const stored = directBinary
    ? await writeBrowserMapStorageBinary(documentRef, exported.data, state.map, {originalBytes: exported.originalBytes})
    : await writeBrowserMapStorage(documentRef, raw);
  const writeMs = elapsedStorageMs(documentRef, writeStartedAt);
  state.browserSaveProtected = false;
  const storedMetadata = stored.record?.metadata || payload?.metadata || {};
  state.saveState?.record(saveTicket, "browser");
  return {
    saved: true,
    storageKey: stored.storageKey || BROWSER_MAP_STORAGE_KEY,
    storageBackend: stored.backend,
    encoding: directBinary ? "gzip" : payload.encoding,
    bytes: exported.data.byteLength,
    originalBytes: directBinary ? exported.originalBytes : payload.originalBytes,
    storageBytes: directBinary ? exported.data.byteLength : raw.length,
    metadata: {...storedMetadata},
    timings: {
      rawJsonMs: exported.timings?.stringifyMs || 0,
      normalizeMs: exported.timings?.normalizeMs || 0,
      gzipMs: exported.timings?.gzipMs || 0,
      packageMs: exported.timings?.packageMs || 0,
      workerTotalMs: exported.timings?.totalMs || 0,
      inputPackets: exported.worker?.telemetry?.inputPackets || 0,
      inputStreamMs: exported.worker?.telemetry?.inputStreamMs || 0,
      outputPackets: exported.worker?.telemetry?.outputPackets || 0,
      outputReceiveMs: exported.worker?.telemetry?.outputReceiveMs || 0,
      base64Ms: payload?.__timings?.base64Ms || 0,
      encodingMs: payload?.__timings?.encodingMs || 0,
      envelopeMs,
      writeMs
    },
    effects: ["browser-storage-write", ...(stored.directBinary ? ["browser-storage-binary-write"] : []), ...(stored.fallback ? ["browser-storage-fallback-write"] : [])]
  };
}

async function downloadMapJsonViaWorker(state, documentRef, operation) {
  const saveTicket = state.saveState?.capture();
  const filename = `${mapFileBaseName(state.map)}.webgl-map.json`;
  const exported = await exportMapArchiveViaWorker(state, documentRef, {operation, encoding: "plain"});
  downloadBlob(documentRef, new Blob([exported.data], {type: exported.mimeType}), filename);
  state.saveState?.record(saveTicket, "download", filename);
  return {filename, mimeType: exported.mimeType, bytes: exported.originalCharacters, metadata: exported.metadata, effects: ["download"]};
}

async function exportCompressedAllMapDataViaWorker(state, documentRef, options = {}, operation = null) {
  assertMapAvailable(state);
  const saveTicket = state.saveState?.capture();
  const map = state.map;
  const exported = await exportMapArchiveViaWorker(state, documentRef, {
    operation,
    encoding: "webfmg-v3",
    resultType: "bytes"
  });
  const filename = createMapArchiveFilename(map, {
    template: options.filenameTemplate === undefined ? "{name}.{ext}" : options.filenameTemplate
  });
  const blob = new Blob([exported.data], {type: exported.mimeType});
  if (options.download === true) {
    downloadBlob(documentRef, blob, filename);
    state.saveState?.record(saveTicket, "download", filename);
  }
  const result = {
    filename,
    mimeType: exported.mimeType,
    originalBytes: exported.originalBytes,
    compressedBytes: exported.bytes,
    metadata: {
      type: exported.metadata.type,
      version: exported.metadata.version,
      name: exported.metadata.name,
      seed: exported.metadata.seed,
      checksum: exported.metadata.checksum
    }
  };
  if (options.includeBlob === true) result.blob = blob;
  if (options.includeBase64 !== false && options.download !== true) result.base64 = await blobToBase64(documentRef, blob);
  Object.defineProperty(result, "worker", {enumerable: false, value: exported.worker || null});
  Object.defineProperty(result, "saveTicket", {enumerable: false, value: saveTicket});
  return result;
}

async function exportPackGeoJsonViaWorker(state, documentRef, options = {}, rangeOptions = {}, operation = null) {
  assertMapAvailable(state);
  const map = state.map;
  const output = await state.workerTaskCoordinator.run(MAP_FILE_IO_WORKER_TASK_TYPE, {
    operation: MAP_FILE_IO_WORKER_OPERATIONS.EXPORT_GEOJSON,
    map,
    options: rangeOptions
  }, {
    binding: createRegenerationWorkerBinding(state, operation),
    signal: operation?.signal || null,
    onProgress: (stage, detail = {}) => operation?.report(stage, {
      ...detail,
      message: detail.message || "正在整理地图 GeoJSON"
    })
  });
  const filename = `${mapFileBaseName(map)}.geojson`;
  const blob = new Blob([output.data], {type: output.mimeType});
  if (options.download === true) downloadBlob(documentRef, blob, filename);
  const result = {
    filename,
    mimeType: output.mimeType,
    bytes: output.bytes,
    metadata: output.metadata
  };
  if (options.includeText !== false) result.text = await blob.text();
  Object.defineProperty(result, "worker", {enumerable: false, value: output.timings || null});
  return result;
}

async function exportMapArchiveViaWorker(state, documentRef, {operation = null, encoding = "webfmg-v3", resultType = "bytes", progressMessage = null} = {}) {
  assertMapAvailable(state);
  const map = createMapArchiveInput(state);
  const units = normalizeUnitPreferences(readControlPreferences(documentRef).units);
  const archive = {
    operation: MAP_FILE_IO_WORKER_OPERATIONS.EXPORT,
    options: {
      ...(state.options || {}),
      visualTheme: currentVisualThemeId(documentRef),
      display: {units, brushRadii: state.brushRadii, brushStrengths: state.brushStrengths}
    },
    presentation: {
      visualThemeDocument: isUserVisualTheme(currentVisualThemeId(documentRef))
        ? exportVisualThemeDocument(currentVisualThemeId(documentRef))
        : null
    },
    encoding,
    resultType
  };
  const binding = createRegenerationWorkerBinding(state, operation);
  // 存档必须包含当前地图的全部编辑，计算副本只同步命令声明的字段。
  const output = await state.workerTaskCoordinator.run(REGENERATION_WORKER_TASK, {map, mode: "archive-export", archive}, {
    binding,
    signal: operation?.signal || null,
    streamPacketUnits: 16 * 1024,
    streamPackReferenceArrays: true,
    onProgress: (stage, detail = {}) => operation?.report(stage, {
      ...detail,
      message: progressMessage?.(stage, detail) || detail.message || "正在整理地图存档"
    })
  });
  if (output.mode !== "archive-export" || !output.archive || !sameRegenerationWorkerBinding(output.binding, binding)) {
    const error = new Error("地图存档 Worker 返回了无效结果");
    error.code = "worker_protocol_binding_mismatch";
    throw error;
  }
  validateWholeMapExportResult({binding, output: output.archive, sourceMap: map});
  return {...output.archive, worker: output.worker};
}

async function parseMapDocumentViaWorker(state, documentRef, input, {operation = null, source = "api", sourceFile = null} = {}) {
  const importId = (state.pendingMapImportId || 0) + 1;
  state.pendingMapImportId = importId;
  const renderBinding = {mapIdentity: `imported:${importId}`, mapRevision: 0, topologyRevision: 0};
  // 首屏已经由 surface / line 使用 Worker 内的 cell visual cache 完整生成；
  // 34MB 左右的编辑期三角缓存改为后续真正需要 surface 重建时再交接，避免阻塞存档进入可交互状态。
  const render = createWorkerRegenerationRenderRequest(state, "generation", renderBinding, [...INITIAL_MAP_IMPORT_RENDER_LAYERS]);
  const fallbackUnits = normalizeUnitPreferences(readControlPreferences(documentRef).units);
  Object.assign(render, {
    unitPreferences: fallbackUnits,
    cellVisualGeometryMode: "boundary-only",
    linePathTransferMode: "reuse-shore-vertices",
    lineResidentMode: "smooth-hard-pair",
    camera: {scale: 1, offsetX: 0, offsetY: 0},
    selection: null,
    objectHighlights: [],
    oceanCurrentHighlightIds: []
  });
  const prepared = await prepareMapFileIoWorkerPayload({
    operation: MAP_FILE_IO_WORKER_OPERATIONS.IMPORT,
    input,
    filename: sourceFile?.name || "",
    mimeType: sourceFile?.type || "",
    render
  }, {
    signal: operation?.signal || null,
    Blob: documentRef.defaultView?.Blob || Blob,
    yieldToMain: () => yieldToBrowser(documentRef)
  });
  const canonicalInput = await shareMapImportInput(prepared.payload.input, documentRef.defaultView || window);
  prepared.payload.input = canonicalInput;
  const requestBinding = beginPendingMapAdoptionBindingOwner(state, {kind: "import", targetMapIdentity: renderBinding.mapIdentity, operation});
  const secondaryCoordinator = createWorkerTaskCoordinator({
    createWorker: () => takePrewarmedComputeWorker(state),
    getBinding: () => requestBinding
  });
  const primaryRender = {
    ...render,
    layers: ["shore", "shore-surface", "line", "route"],
    surfaceTransferMode: "gpu-resident-compact",
    lineComposition: "shore"
  };
  const secondaryRender = {
    ...render,
    layers: ["state-paths", "province-paths", "surface", "line", "picking", "labels", "river", "point",
      ...(render.politicalMeshDebugMode !== "none" ? ["political"] : [])],
    lineComposition: "core",
    surfaceComposition: "core",
    surfaceTransferMode: "gpu-resident-compact"
  };
  const parallelDecodeStartedAt = currentLoadTraceTime(documentRef.defaultView || window);
  const useWorkerCanonicalHandoff = shouldUseMapImportWorkerCanonicalHandoff(canonicalInput);
  let canonicalDecodeMs = 0;
  let signalReading;
  const inputsReceived = new Promise(resolve => { signalReading = resolve; });
  const readers = new Set();
  function reportRead(worker, stage) {
    if (stage !== "read") return;
    readers.add(worker);
    if (readers.size === 2) signalReading();
  }
  let output = null;
  try {
    const primaryPayload = useWorkerCanonicalHandoff
      ? {...prepared.payload, render: primaryRender}
      : {...prepared.payload, render: primaryRender, omitAdoptionHandoff: true};
    const primaryPromise = state.workerTaskCoordinator.run(MAP_FILE_IO_WORKER_TASK_TYPE, primaryPayload, {
      binding: requestBinding,
      signal: operation?.signal || null,
      sessionMode: "adopt-result-map",
      allowFallback: false,
      readyTimeoutMs: 10000,
      onProgress: (stage, detail = {}) => {
        reportRead("shore", stage);
        if (stage === "upgrade") {
          dismissMapToast(documentRef);
          setMythicGenerationLoading(documentRef, true, detail.message);
        }
        operation?.report(stage, {
          ...detail,
          message: detail.message || (stage === "render-prepare" ? "正在准备地图画面" : "正在辨读地图存档")
        });
      }
    });
    const secondaryPromise = secondaryCoordinator.run(MAP_FILE_IO_WORKER_TASK_TYPE, {
      ...prepared.payload,
      render: secondaryRender,
      renderOnly: true
    }, {
      binding: requestBinding,
      signal: operation?.signal || null,
      allowFallback: false,
      readyTimeoutMs: 10000,
      onProgress: (stage, detail = {}) => {
        reportRead("core", stage);
        if (stage === "upgrade") {
          dismissMapToast(documentRef);
          setMythicGenerationLoading(documentRef, true, detail.message);
        }
        operation?.report(stage, {
          ...detail,
          message: detail.message || (stage === "render-prepare" ? "正在并行准备地图交互资源" : "正在并行辨读地图存档")
        });
      }
    });
    const rendering = Promise.all([primaryPromise, secondaryPromise]);
    // 主线程先送出两份输入。立即开始分片解码会反复抢在输入确认消息前运行，导致绘制一直等候。
    const canonicalDocumentPromise = useWorkerCanonicalHandoff ? null : Promise.race([inputsReceived, rendering]).then(async () => {
      const startedAt = currentLoadTraceTime(documentRef.defaultView || window);
      const payload = await unwrapPreparedMapImportInput(documentRef, canonicalInput);
      const document = await parseMapDocumentPayloadAsync(documentRef, payload, {fallbackUnits, budgetMs: 4, yieldToMain: () => yieldMapHandoffDecode(documentRef)});
      await applyMainThreadMapProjectionAsync(document.map, {yieldToMain: () => yieldMapHandoffDecode(documentRef), signal: operation?.signal});
      canonicalDecodeMs = roundLoadTraceMs(currentLoadTraceTime(documentRef.defaultView || window) - startedAt);
      return document;
    });
    const [[primaryOutput, secondaryOutput], externalCanonicalDocument] = await Promise.all([rendering, canonicalDocumentPromise]);
    output = primaryOutput;
    if (state.pendingMapImportId !== importId) {
      const error = new Error("地图导入结果已被新的请求取代");
      error.code = "operation_obsolete";
      throw error;
    }
    validateParallelMapImportRenderResult(secondaryOutput, requestBinding, secondaryRender.binding);
    if (useWorkerCanonicalHandoff) {
      validateWholeMapAdoptionEnvelope({profile: "persistence-import", binding: requestBinding, output, renderBinding});
    } else {
      validateWholeMapAdoptionEnvelope({
        profile: "persistence-import",
        binding: requestBinding,
        output,
        renderBinding,
        externalCanonical: true
      });
    }
    acceptPendingMapAdoptionWorkerResult(state, output, renderBinding);
    const handoffDecodeStartedAt = currentLoadTraceTime(documentRef.defaultView || window);
    const document = useWorkerCanonicalHandoff
      ? await materializeMapAdoptionHandoff(output.handoff, {fallbackUnits, yieldToMain: () => yieldMapHandoffDecode(documentRef)})
      : externalCanonicalDocument;
    const handoffDecodeMs = useWorkerCanonicalHandoff
      ? roundLoadTraceMs(currentLoadTraceTime(documentRef.defaultView || window) - handoffDecodeStartedAt)
      : 0;
    validateWholeMapAdoptionDocument({profile: "persistence-import", metadata: output.metadata, document});
    const preparedRender = mergeParallelMapImportPreparedRender(output.preparedRender, secondaryOutput.preparedRender);
    output.handoff?.chunks?.fill?.(null);
    return {
      document,
      upgrade: output.upgrade || null,
      preparedRender,
      worker: output.worker || null,
      timings: {
        ...(output.timings || {}),
        handoffDecodeMs,
        parallelDecodeMs: roundLoadTraceMs(currentLoadTraceTime(documentRef.defaultView || window) - parallelDecodeStartedAt),
        canonicalDecodeMs,
        secondaryWorker: secondaryOutput.timings || null,
        secondaryTelemetry: secondaryOutput.worker || null
      },
      source,
      isCurrent: () => state.pendingMapImportId === importId
    };
  } catch (error) {
    secondaryCoordinator.invalidateSession?.("map-import-preload-failed");
    invalidatePendingWholeMapWorkerSession(state, output, "map-import-preload-failed");
    throw error;
  }
}

async function shareMapImportInput(input, view) {
  // 字符串不可变。两个导入任务各自持有分片目录即可，避免整张地图的文本再复制一遍。
  if (input?.kind === "text-chunks" && Array.isArray(input.chunks) && input.chunks.every(chunk => typeof chunk === "string")) {
    return {...input, chunks: input.chunks.slice()};
  }
  const source = input?.kind === "bytes" ? input.bytes : input;
  const bytes = source instanceof ArrayBuffer ? new Uint8Array(source)
    : ArrayBuffer.isView(source) ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength) : null;
  // 两份渲染输入流各自复制要交接的分片，可以共读同一份解包字节。
  if (bytes?.[0] === 0x1f && bytes[1] === 0x8b && typeof view.DecompressionStream === "function") {
    const decoded = await gunzipWebfmgV3Bytes(bytes, view);
    return {kind: "bytes", bytes: decoded};
  }
  return structuredClone(input);
}

function shouldUseMapImportWorkerCanonicalHandoff(input) {
  const source = input?.kind === "bytes" ? input.bytes : input;
  const bytes = source instanceof Uint8Array
    ? source
    : source instanceof ArrayBuffer
      ? new Uint8Array(source)
      : ArrayBuffer.isView(source)
        ? new Uint8Array(source.buffer, source.byteOffset, source.byteLength)
        : null;
  if (bytes) {
    if (isWebfmgV3Bytes(bytes)) return false;
    const gzip = bytes[0] === 0x1f && bytes[1] === 0x8b;
    return !gzip || /\.json\.gz$/iu.test(String(input?.filename || ""));
  }
  return true;
}

async function unwrapPreparedMapImportInput(documentRef, input) {
  const unwrapped = input?.kind === "bytes"
    ? input.bytes
    : input?.kind === "text-chunks"
      ? input.chunks.join("")
      : input;
  return decodeBrowserMapStorageImportPayload(documentRef, unwrapped);
}

function validateParallelMapImportRenderResult(output, requestBinding, renderBinding) {
  if (output?.kind !== "map-file-import-render-result"
    || !sameRegenerationWorkerBinding(output.binding, requestBinding)
    || !sameRenderResourceBinding(output.preparedRender?.binding, renderBinding)
    || !output.preparedRender?.layers?.surface) {
    const error = new Error("地图导入并行渲染结果无效");
    error.code = "worker_protocol_parallel_render_invalid";
    throw error;
  }
  return true;
}

function mergeParallelMapImportPreparedRender(primary, secondary) {
  const shoreSurface = primary?.layers?.shoreSurface;
  if (!primary?.layers || !secondary?.layers || !shoreSurface || !secondary.layers.surface) {
    const error = new Error("地图导入并行渲染结果缺少 surface 分区");
    error.code = "worker_protocol_parallel_render_invalid";
    throw error;
  }
  assertMatchingPreparedDisplayIntents(primary.presentation?.display, secondary.presentation?.display);
  const primaryLayers = {...primary.layers};
  delete primaryLayers.shoreSurface;
  const line = {
    ...(secondary.layers.line || {}),
    shoreVertices: primary.layers.line?.shoreVertices,
    gpuResidentSmoothShoreVertices: primary.layers.line?.gpuResidentSmoothShoreVertices,
    gpuResidentHardShoreVertices: primary.layers.line?.gpuResidentHardShoreVertices,
    shorePathCache: primary.layers.line?.shorePathCache
  };
  const surface = {
    ...secondary.layers.surface,
    landCorrections: shoreSurface.landCorrections,
    waterCorrections: shoreSurface.waterCorrections,
    landCovers: shoreSurface.landCovers,
    waterCovers: shoreSurface.waterCovers,
    shorePathEnds: shoreSurface.shorePathEnds,
    shoreSurfaceCellRanges: shoreSurface.cellRanges,
    smoothShoreSurfaceKey: primary.presentation.display.shoreSurfaceKey,
    shoreSurfaceEnabled: primary.presentation.display.smoothCellBorders
  };
  return {
    ...primary,
    presentation: secondary.presentation || primary.presentation,
    layers: {...primaryLayers, ...secondary.layers, line, surface},
    cache: {
      ...(primary.cache || {}),
      ...(secondary.cache || {}),
      reused: Boolean(primary.cache?.reused && secondary.cache?.reused)
    }
  };
}

function invalidatePendingWholeMapWorkerSession(state, output, reason) {
  let invalidated = invalidatePendingMapAdoptionBindingOwner(state, reason);
  if (output?.worker?.session?.pending === true) {
    state.workerTaskCoordinator.invalidateSession(reason);
    output.worker.session = {...output.worker.session, pending: false, committed: false, invalidated: true};
    invalidated = true;
  }
  return invalidated;
}

function storageClock(documentRef) {
  return currentLoadTraceTime(documentRef.defaultView || window);
}

function elapsedStorageMs(documentRef, startedAt) {
  return Math.max(0, Number((storageClock(documentRef) - startedAt).toFixed(1)));
}

async function exportMapData(state, documentRef, exportAction = state.runtimeActions?.data?.exportMap) {
  try {
    setFileOperationStatus(documentRef, "正在导出地图数据...");
    const result = await state.runtimeOperation.run("data.exportMap",
      context => exportAction({download: true, includeText: false}, context),
      {message: "正在导出地图数据", paintLoadingFirst: true});
    setFileOperationStatus(documentRef, "地图数据已导出。");
    return result;
  } catch (error) {
    reportFileOperationError(documentRef, "地图数据导出失败", error);
    return null;
  }
}

async function exportCompressedMapData(state, documentRef, exportAction = state.runtimeActions?.data?.exportCompressedAll) {
  try {
    setFileOperationStatus(documentRef, "正在导出压缩地图数据...");
    const result = await exportAction({
      download: true,
      includeBase64: false,
      filenameTemplate: readCloudFilenameTemplate(documentRef.defaultView?.localStorage)
    });
    setFileOperationStatus(documentRef, `压缩地图数据已导出：原始 ${formatStorageBytes(result.originalBytes)}，压缩后 ${formatStorageBytes(result.compressedBytes)}。`);
    return result;
  } catch (error) {
    reportFileOperationError(documentRef, "压缩地图数据导出失败", error);
    return null;
  }
}

async function exportGeoJson(state, documentRef, exportAction = state.runtimeActions?.data?.exportGEO) {
  try {
    const range = readGeoJsonExportRangeOption(documentRef);
    setFileOperationStatus(documentRef, "正在导出 GeoJSON...");
    const result = await exportAction({download: true, includeText: false, range});
    setFileOperationStatus(documentRef, `GeoJSON 已导出，共 ${result.metadata.features} 个 cell 面，范围：${geoJsonRangeLabel(result.metadata.exportRange)}。`);
    return result;
  } catch (error) {
    reportFileOperationError(documentRef, "GeoJSON 导出失败", error);
    return null;
  }
}

function exportFeatureGeoJson(state, documentRef, exportAction = state.runtimeActions?.data?.exportFeatureGEO) {
  try {
    const layers = readFeatureGeoJsonLayerOptions(documentRef);
    const dissolvePolitical = readFeatureGeoJsonDissolveOption(documentRef);
    const range = readGeoJsonExportRangeOption(documentRef);
    setFileOperationStatus(documentRef, "正在导出要素 GeoJSON...");
    const result = exportAction({download: true, includeText: false, layers, dissolvePolitical, range});
    const dissolveStatus = result.metadata.dissolvedPolitical ? "，已合并政治面边界" : "";
    setFileOperationStatus(documentRef, `要素 GeoJSON 已导出，共 ${result.metadata.features} 个要素，图层：${result.metadata.layerSet}，范围：${geoJsonRangeLabel(result.metadata.exportRange)}${dissolveStatus}。`);
    return result;
  } catch (error) {
    reportFileOperationError(documentRef, "要素 GeoJSON 导出失败", error);
    return null;
  }
}

function exportNotesSummary(state, documentRef, rows = [], exportAction = state.runtimeActions?.data?.exportNotes) {
  try {
    const noteIds = (rows || []).map(row => String(row?.id || "")).filter(Boolean);
    const result = exportAction({noteIds, download: true, includeText: false});
    setFileOperationStatus(documentRef, `备注摘要已导出，共 ${result.metadata.notes} 条。`);
    return result;
  } catch (error) {
    reportFileOperationError(documentRef, "备注摘要导出失败", error);
    return null;
  }
}

async function previewNotesImport(state, documentRef, file, mode = "append") {
  try {
    const preview = inspectNotesImport(await file.text(), state.map, {mode});
    const result = {...preview, filename: file.name || "备注摘要.json"};
    setFileOperationStatus(documentRef, preview.canImport
      ? `备注导入预检完成：可导入 ${preview.valid} 条，孤儿 ${preview.missingObjects} 条，无效 ${preview.invalid} 条。`
      : `备注导入预检失败：${preview.diagnostics?.[0]?.message || "没有可导入记录"}`);
    return result;
  } catch (error) {
    reportFileOperationError(documentRef, "备注导入预检失败", error);
    return null;
  }
}

async function importNotesFile(state, documentRef, file, mode = "append", importAction = state.runtimeActions?.edit?.notes?.import) {
  try {
    const result = importAction(await file.text(), {mode});
    if (result?.error) throw new Error(result.error.message || "备注导入失败");
    setFileOperationStatus(documentRef, result?.executed
      ? `备注摘要已${mode === "replace" ? "替换" : "追加"}导入，共 ${result.result?.valid || 0} 条。`
      : "备注摘要与当前地图一致，没有写入变化。");
    return result;
  } catch (error) {
    reportFileOperationError(documentRef, "备注摘要导入失败", error);
    return null;
  }
}

function exportNamebases(state, documentRef, rows = null, exportAction = state.runtimeActions?.namebases?.export) {
  try {
    const selectedIds = selectedNamebaseIds(rows);
    const result = exportAction({baseIds: selectedIds, download: true, includeText: false, format: "json"});
    setFileOperationStatus(documentRef, `${selectedIds ? "选中名称库" : "名称库"}已导出，共 ${result.metadata.bases} 个词池，用户库 ${result.metadata.user} 个。`);
    return result;
  } catch (error) {
    reportFileOperationError(documentRef, "名称库导出失败", error);
    return null;
  }
}

function exportLegacyNamebases(state, documentRef, rows = null, exportAction = state.runtimeActions?.namebases?.export) {
  try {
    const selectedIds = selectedNamebaseIds(rows);
    const result = exportAction({baseIds: selectedIds, download: true, includeText: false, format: "legacy"});
    if (!result.bytes) {
      setFileOperationStatus(documentRef, "当前没有可导出的名称库。");
      return result;
    }
    setFileOperationStatus(documentRef, `${selectedIds ? "选中" : ""}原版文本名称库已导出，共 ${result.metadata.bases} 个词池。`);
    return result;
  } catch (error) {
    reportFileOperationError(documentRef, "原版文本名称库导出失败", error);
    return null;
  }
}

function selectedNamebaseIds(rows) {
  if (!Array.isArray(rows)) return null;
  return rows.map(row => String(row?.id || "").trim()).filter(Boolean);
}

function executeNamebaseEdit(state, documentRef, command) {
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: (state, command) => {
      refreshAfterEdit(state, command);
      refreshAfterNamebaseEdit(state, documentRef);
    }
  });
  return result.result;
}

function undoNamebaseEdit(state, documentRef) {
  return executeNamebaseHistoryCommand(state, documentRef, "undo");
}

function redoNamebaseEdit(state, documentRef) {
  return executeNamebaseHistoryCommand(state, documentRef, "redo");
}

function executeNamebaseHistoryCommand(state, documentRef, action) {
  const complete = result => {
    if (!result?.executed) {
      setFileOperationStatus(documentRef, action === "redo" ? "没有可重做的名称库编辑。" : "没有可撤销的名称库编辑。");
      return null;
    }
    setFileOperationStatus(documentRef, `已${action === "redo" ? "重做" : "撤销"}：${result.label}。`);
    return result;
  };
  const fail = error => {
    reportFileOperationError(documentRef, action === "redo" ? "重做名称库编辑失败" : "撤销名称库编辑失败", error);
    return null;
  };
  try {
    const result = executeHistoryCommand(state, documentRef, action, {
      refresh: (state, command) => refreshAfterNamebaseHistoryCommand(state, documentRef, command)
    });
    return settleHistoryActionResult(result, complete, fail);
  } catch (error) {
    return fail(error);
  }
}

function refreshAfterNamebaseEdit(state, documentRef) {
  persistNamebasePreferences(state, documentRef);
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
}

function refreshAfterNamebaseHistoryCommand(state, documentRef, command) {
  refreshAfterEdit(state, command);
  if (command?.domain === "namebase") {
    refreshAfterNamebaseEdit(state, documentRef);
    return;
  }
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
}

async function importNamebases(state, documentRef, file, mode = "append", importAction = state.runtimeActions?.namebases?.import) {
  if (!file) return;
  try {
    setFileOperationStatus(documentRef, "正在导入名称库...");
    const document = parseNamebaseDocument(await file.text());
    const actionResult = importAction(document, {filename: file.name, mode, label: "导入名称库"});
    if (actionResult.error) throw new Error(actionResult.error.message);
    if (!actionResult.executed) {
      setFileOperationStatus(documentRef, "未导入名称库：文件中没有可写入的词池。");
      return null;
    }
    const result = actionResult.result || {};
    const replacedText = result.replaced ? `，已替换原用户库 ${result.replaced} 个` : "";
    setFileOperationStatus(documentRef, `名称库已导入 ${result.imported} 个词池${replacedText}，当前用户库 ${result.total} 个，已保存为本地偏好。`);
    return actionResult;
  } catch (error) {
    reportFileOperationError(documentRef, "名称库导入失败", error);
    return null;
  }
}

async function previewNamebaseImport(state, documentRef, file, mode = "append") {
  if (!file) return null;
  try {
    assertMapAvailable(state);
    setFileOperationStatus(documentRef, "正在读取名称库导入预览...");
    const document = parseNamebaseDocument(await file.text());
    const preview = createNamebaseImportPreview(state.map, document, {filename: file.name, mode});
    const replaceText = preview.replaceCount ? `，确认后会替换 ${preview.replaceCount} 个用户库` : "";
    const conflictText = preview.existingConflicts ? `，其中 ${preview.existingConflicts} 个可能与现有用户库重名或同源` : "";
    setFileOperationStatus(documentRef, `已读取名称库预览：可导入 ${preview.valid} 个词池${replaceText}${conflictText}。`);
    return preview;
  } catch (error) {
    reportFileOperationError(documentRef, "名称库导入预览失败", error);
    return null;
  }
}

function setGlobalNamebaseBinding(state, documentRef, target, value) {
  try {
    assertMapAvailable(state);
    const targetLabel = NAMEBASE_BINDING_TARGETS.find(item => item.key === target)?.label || target;
    const sourceLabel = String(value || "").trim() || "内置策略";
    const command = createSetNamebaseBindingCommand(target, value);
    if (command.isNoop({map: state.map})) {
      setFileOperationStatus(documentRef, `全局${targetLabel}名称库没有变化。`);
      return null;
    }
    const result = executeNamebaseEdit(state, documentRef, command);
    const invalidText = result.invalidCount ? `；当前还有 ${result.invalidCount} 个失效绑定引用` : "";
    setFileOperationStatus(documentRef, `已设置全局${targetLabel}名称库：${sourceLabel}${invalidText}。`);
    return result;
  } catch (error) {
    reportFileOperationError(documentRef, "设置名称库绑定失败", error);
    return null;
  }
}

function setCultureNamebaseBinding(state, documentRef, cultureId, target, value) {
  try {
    assertMapAvailable(state);
    const cultureKey = String(cultureId || "").trim();
    if (!cultureKey) throw new Error("请先选择文化");
    const culture = state.map.pack?.cultures?.[cultureKey] || state.map.society?.cultures?.[cultureKey] || null;
    const allTargets = Array.isArray(target);
    if (allTargets && (!culture || culture.removed || cultureKey === "0")) throw new Error("请先选择有效文化");
    const targetLabel = allTargets ? "五项命名" : NAMEBASE_BINDING_TARGETS.find(item => item.key === target)?.label || target;
    const cultureLabel = culture?.name || culture?.root || `文化 #${cultureKey}`;
    const sourceLabel = String(value || "").trim() || "内置策略";
    const command = createSetNamebaseBindingCommand(target, value, {cultureId: cultureKey});
    if (command.isNoop({map: state.map})) {
      setFileOperationStatus(documentRef, `${cultureLabel}${targetLabel}名称库没有变化。`);
      return null;
    }
    const result = executeNamebaseEdit(state, documentRef, command);
    const invalidText = result.invalidCount ? `；当前还有 ${result.invalidCount} 个失效绑定引用` : "";
    setFileOperationStatus(documentRef, `已设置${cultureLabel}${targetLabel}名称库：${sourceLabel}${invalidText}。`);
    return result;
  } catch (error) {
    reportFileOperationError(documentRef, "设置文化名称库绑定失败", error);
    return null;
  }
}

function importNamebaseDocumentViaApi(state, documentRef, document, options = {}) {
  assertMapAvailable(state);
  assertRemainingRuleExecution(state, REMAINING_RULE_ACTION.COLLECTION_IMPORT, {
    kind: "namebases",
    document: normalizeRuleInspectionInput(document),
    options: normalizeRuleInspectionInput(stripRuleControlMetadata(options))
  }, options);
  const parsedDocument = normalizeApiNamebaseImportDocument(document);
  const mode = normalizeApiNamebaseImportMode(options.mode);
  const filename = String(options.filename || "api-namebases.json").trim();
  const command = createImportNamebasesCommand(parsedDocument, {
    filename,
    mode,
    label: options.label || "导入名称库"
  });
  return executeNamebaseCommandViaApi(state, documentRef, command, {
    noopStatus: "未导入名称库：文档中没有可写入的词池。",
    status: command => {
      const payload = command.getResult?.() || {};
      const replacedText = payload.replaced ? `，已替换 ${payload.replaced} 个用户库` : "";
      return `已导入名称库 ${payload.imported || 0} 个词池${replacedText}。`;
    }
  });
}

function createNamebaseViaApi(state, documentRef, payload = {}) {
  assertMapAvailable(state);
  const command = createCreateUserNamebaseCommand({
    payload,
    label: "API 新建用户名称库"
  });
  const result = executeNamebaseCommandViaApi(state, documentRef, command, {
    status: command => {
      const payload = command.getResult?.() || {};
      return `已新建用户名称库“${payload.name || payload.id || ""}”。`;
    }
  });
  return result;
}

function copyBuiltinNamebaseViaApi(state, documentRef, baseId, options = {}) {
  assertMapAvailable(state);
  const id = String(baseId || "").trim();
  const command = createCopyBuiltinNamebaseCommand(id, {
    name: options.name || id,
    label: "API 复制内置名称库"
  });
  return executeNamebaseCommandViaApi(state, documentRef, command, {
    noopStatus: "未找到可复制的内置名称库。",
    status: command => {
      const payload = command.getResult?.() || {};
      return `已复制内置名称库为“${payload.name || payload.id || id}”。`;
    }
  });
}

function updateNamebaseViaApi(state, documentRef, baseId, patch = {}) {
  assertMapAvailable(state);
  const id = String(baseId || "").trim();
  const command = createUpdateUserNamebaseCommand(id, patch, {label: "API 更新名称库"});
  return executeNamebaseCommandViaApi(state, documentRef, command, {
    noopStatus: "用户名称库不存在或内容未变化。",
    status: command => {
      const payload = command.getResult?.() || {};
      return `已更新用户名称库“${payload.name || id}”。`;
    }
  });
}

function deleteNamebaseViaAction(state, documentRef, baseId, options = {}, confirmation = "explicit", displayName = "") {
  assertMapAvailable(state);
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("名称库删除参数必须是对象");
  const id = String(baseId || "").trim();
  const base = state.map?.namebases?.bases?.find(item => item?.id === id && item?.builtin !== true) || null;
  const name = String(displayName || base?.name || id).trim();
  const preview = {
    kind: "namebase",
    kindLabel: "用户名称库",
    valid: Boolean(base),
    validIds: base ? [id] : [],
    deleteIds: base ? [id] : [],
    requestedCount: 1,
    objectCount: base ? 1 : 0,
    cascadeIds: [],
    cascadeCount: 0,
    dependencies: {bindings: countNamebaseBindings(state.map, id)},
    skipped: base ? [] : [{id, code: "not-found", reason: "用户名称库不存在"}],
    requiresConfirm: Boolean(base),
    impactLevel: "medium",
    summary: base ? `删除用户名称库“${name}”。` : "未找到可删除的用户名称库。",
    confirmationMessage: `确定删除用户名称库“${name}”？`
  };
  if (options.inspectOnly === true) return namebaseInspectionResult(state, preview);
  if (preview.requiresConfirm && options.confirm !== true) {
    if (confirmation === "explicit") throw createDeleteConfirmationRequiredError(preview);
    if (!requestDeleteConfirmation(preview, message => documentRef.defaultView?.confirm?.(message))) {
      return namebaseInspectionResult(state, preview, {cancelled: true});
    }
  }
  const command = createDeleteUserNamebaseCommand(id, {
    name,
    label: "API 删除名称库"
  });
  const result = executeNamebaseCommandViaApi(state, documentRef, command, {
    noopStatus: "未找到可删除的用户名称库。",
    status: command => {
      const payload = command.getResult?.() || {};
      return `已删除用户名称库“${payload.name || id}”。`;
    }
  });
  return {...result, preview, inspectOnly: false, cancelled: false};
}

function clearNamebasesViaApi(state, documentRef, options = {}, confirmation = "explicit") {
  assertMapAvailable(state);
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("名称库清空参数必须是对象");
  const users = (state.map?.namebases?.bases || []).filter(base => base?.builtin !== true);
  const preview = {
    kind: "namebase",
    kindLabel: "用户名称库",
    valid: users.length > 0,
    validIds: users.map(base => base.id),
    deleteIds: users.map(base => base.id),
    requestedCount: users.length,
    objectCount: users.length,
    cascadeIds: [],
    cascadeCount: 0,
    dependencies: {bindings: users.reduce((sum, base) => sum + countNamebaseBindings(state.map, base.id), 0)},
    skipped: [],
    requiresConfirm: users.length > 0,
    impactLevel: "high",
    summary: `清空 ${users.length} 个用户名称库。`,
    confirmationMessage: `确定清空 ${users.length} 个用户名称库？`
  };
  if (options.inspectOnly === true) return namebaseInspectionResult(state, preview);
  if (preview.requiresConfirm && options.confirm !== true) {
    if (confirmation === "explicit") throw createDeleteConfirmationRequiredError(preview);
    if (!requestDeleteConfirmation(preview, message => documentRef.defaultView?.confirm?.(message))) {
      return namebaseInspectionResult(state, preview, {cancelled: true});
    }
  }
  const command = createClearUserNamebasesCommand({label: "API 清空用户名称库"});
  const result = executeNamebaseCommandViaApi(state, documentRef, command, {
    noopStatus: "当前没有可清空的用户名称库。",
    status: command => {
      const payload = command.getResult?.() || {};
      return `已清空 ${payload.removed || 0} 个用户名称库。`;
    }
  });
  return {...result, preview, inspectOnly: false, cancelled: false};
}

function namebaseInspectionResult(state, preview, options = {}) {
  return {
    executed: false,
    noop: !preview.valid,
    label: "",
    result: null,
    affected: [],
    stale: [],
    effects: {render: "none", selection: "none", runtimeStats: false, pickPanel: false, derived: []},
    error: null,
    history: state.editHistory.getStats(),
    preview,
    inspectOnly: !options.cancelled,
    cancelled: Boolean(options.cancelled)
  };
}

function countNamebaseBindings(map, baseId) {
  const bindings = map?.namebases?.bindings || {};
  const values = [
    ...Object.values(bindings.global || {}),
    ...Object.values(bindings.cultures || {}).flatMap(binding => Object.values(binding || {}))
  ];
  return values.filter(value => value === baseId).length;
}

function bindNamebaseViaApi(state, documentRef, scope, target, baseId, options = {}) {
  assertMapAvailable(state);
  const binding = normalizeApiNamebaseBinding(scope, target, baseId, options);
  const command = createSetNamebaseBindingCommand(binding.target, binding.baseId, {
    cultureId: binding.cultureId,
    label: "API 设置名称库绑定"
  });
  return executeNamebaseCommandViaApi(state, documentRef, command, {
    noopStatus: "名称库绑定没有变化。",
    status: `已设置${binding.cultureId ? `文化 #${binding.cultureId}` : "全局"}${binding.target}名称库绑定。`
  });
}

function renameObjectsFromNamebaseViaApi(state, documentRef, kind, ids, options = {}) {
  assertMapAvailable(state);
  if (options?.confirm !== true) throw new Error("按名称库批量重命名对象需要显式传入 {confirm: true}");
  const targetKind = normalizeApiNamebaseRenameKind(kind);
  const targetIds = normalizeApiNamebaseRenameIds(ids);
  const command = createNamebaseRenameObjectsCommand(targetKind, targetIds, {
    label: options.label || namebaseRenameApiLabel(targetKind)
  });
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: `${namebaseRenameKindLabel(targetKind)}没有可按名称库更新的名称。`,
    status: executed => {
      const payload = executed.getResult?.() || {};
      return `已按当前名称库重命名 ${payload.renamed || 0} 个${namebaseRenameKindLabel(targetKind)}。`;
    },
    throwOnError: false
  });
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function inspectNamebaseRuleViaApi(state, actionId, request) {
  assertMapAvailable(state);
  const normalizedInput = normalizeRuleInspectionInput(request);
  const evaluation = inspectNamebaseRuleTransaction(state.map, actionId, normalizedInput);
  return createRuleInspectionResult(state.mapRevision, actionId, evaluation.normalizedInput ?? normalizedInput, evaluation);
}

function assertNamebaseRuleExecution(state, actionId, request, options = {}) {
  const normalizedInput = normalizeRuleInspectionInput(request);
  const evaluation = inspectNamebaseRuleTransaction(state.map, actionId, normalizedInput);
  const tokenInput = evaluation.normalizedInput ?? normalizedInput;
  const validation = assertExistingRuleInspection(state.mapRevision, actionId, tokenInput, options);
  if (validation.legacy) {
    const error = new Error("名称库规则事务必须先调用对应 inspector 并提交 inspectionToken");
    error.code = "inspection-required";
    throw error;
  }
  if (!evaluation.allowed) {
    const error = new Error(evaluation.summary || "名称库规则事务不允许执行");
    error.code = evaluation.code || "rule-rejected";
    throw error;
  }
  if (evaluation.requiresConfirm && options?.confirm !== true) {
    const error = new Error(`${evaluation.summary || "该名称库规则事务"}需要显式传入 {confirm: true}`);
    error.code = "confirmation_required";
    throw error;
  }
  return {evaluation, normalizedInput: tokenInput};
}

function executeBindAndRenameViaApi(state, documentRef, request, options = {}) {
  assertMapAvailable(state);
  const {normalizedInput} = assertNamebaseRuleExecution(
    state,
    NAMEBASE_RULE_ACTION.BIND_AND_RENAME,
    request,
    options
  );
  const command = createBindNamebaseAndRenameCommand(normalizedInput, {
    label: options.label || "API 绑定名称库并重命名"
  });
  return executeNamebaseCommandViaApi(state, documentRef, command, {
    noopStatus: "名称库绑定和对象名称均未变化。",
    throwOnError: true,
    status: executed => {
      const payload = executed.getResult?.() || {};
      return `已原子设置名称库绑定${payload.rename?.renamed ? `并重命名 ${payload.rename.renamed} 个对象` : ""}。`;
    }
  });
}

function executeNamebaseReplacementViaApi(state, documentRef, request, options = {}) {
  assertMapAvailable(state);
  const {normalizedInput} = assertNamebaseRuleExecution(
    state,
    NAMEBASE_RULE_ACTION.REPLACE_OR_REMOVE,
    request,
    options
  );
  const command = createReplaceOrRemoveNamebaseCommand(normalizedInput, {
    label: options.label || "API 替换或移除名称库"
  });
  return executeNamebaseCommandViaApi(state, documentRef, command, {
    noopStatus: "名称库及其绑定没有变化。",
    throwOnError: true,
    status: executed => {
      const payload = executed.getResult?.() || {};
      return `已完成名称库${payload.operation || "迁移"}事务，迁移 ${payload.migrated || 0} 个绑定。`;
    }
  });
}

function inspectPoliticalTransferViaApi(state, actionId, request) {
  assertMapAvailable(state);
  const normalizedInput = normalizeRuleInspectionInput(request);
  const evaluation = inspectPoliticalTransferTransaction(state.map, actionId, normalizedInput);
  return createRuleInspectionResult(
    state.mapRevision,
    actionId,
    evaluation.normalizedInput ?? normalizedInput,
    {...evaluation, allowed: evaluation.allowed ?? evaluation.valid === true}
  );
}

function assertPoliticalTransferExecution(state, actionId, request, options = {}) {
  const normalizedInput = normalizeRuleInspectionInput(request);
  const evaluation = inspectPoliticalTransferTransaction(state.map, actionId, normalizedInput);
  const tokenInput = evaluation.normalizedInput ?? normalizedInput;
  const validation = assertExistingRuleInspection(state.mapRevision, actionId, tokenInput, options);
  if (validation.legacy) {
    const error = new Error("政治转移规则事务必须先调用对应 inspector 并提交 inspectionToken");
    error.code = "inspection-required";
    throw error;
  }
  if (!(evaluation.allowed ?? evaluation.valid === true)) {
    const error = new Error(evaluation.summary || "政治转移规则事务不允许执行");
    error.code = evaluation.code || "rule-rejected";
    throw error;
  }
  if (evaluation.requiresConfirm && options?.confirm !== true) {
    const error = new Error(`${evaluation.summary || "该政治转移规则事务"}需要显式传入 {confirm: true}`);
    error.code = "confirmation_required";
    throw error;
  }
  return {evaluation, normalizedInput: tokenInput};
}

function executePoliticalTransferViaApi(state, documentRef, actionId, request, options = {}) {
  assertMapAvailable(state);
  const {normalizedInput} = assertPoliticalTransferExecution(state, actionId, request, options);
  const commandFactory = actionId === POLITICAL_TRANSFER_ACTION.TERRITORY_TRANSFER
    ? createTerritoryTransferCommand
    : actionId === POLITICAL_TRANSFER_ACTION.ENSURE_PROVINCE_ASSIGNMENT
      ? createEnsureProvinceAssignmentCommand
      : createProvinceTransferCommand;
  const label = options.label || (actionId === POLITICAL_TRANSFER_ACTION.TERRITORY_TRANSFER
    ? "API 转移领土"
    : actionId === POLITICAL_TRANSFER_ACTION.ENSURE_PROVINCE_ASSIGNMENT
      ? "API 确保省份归属"
      : "API 转移整省");
  const command = commandFactory(normalizedInput, {label});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: refreshAfterStateEdit,
    noopStatus: "政治归属没有变化。",
    status: executed => executed.getResult?.()?.summary || `${label}完成。`,
    errorStatus: `${label}失败，地图已恢复执行前状态。`,
    throwOnError: true
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function inspectProvinceTopologyViaApi(state, actionId, request) {
  assertMapAvailable(state);
  const normalizedInput = normalizeRuleInspectionInput(request);
  const evaluation = inspectProvinceTopologyTransaction(state.map, actionId, normalizedInput);
  return createRuleInspectionResult(
    state.mapRevision,
    actionId,
    evaluation.normalizedInput ?? normalizedInput,
    {...evaluation, allowed: evaluation.allowed ?? evaluation.valid === true}
  );
}

function executeProvinceTopologyViaApi(state, documentRef, actionId, request, options = {}) {
  assertMapAvailable(state);
  const normalizedInput = normalizeRuleInspectionInput(request);
  const evaluation = inspectProvinceTopologyTransaction(state.map, actionId, normalizedInput);
  const tokenInput = evaluation.normalizedInput ?? normalizedInput;
  const validation = assertExistingRuleInspection(state.mapRevision, actionId, tokenInput, options);
  if (validation.legacy) {
    const error = new Error("省份拓扑规则事务必须先调用对应 inspector 并提交 inspectionToken");
    error.code = "inspection-required";
    throw error;
  }
  if (!(evaluation.allowed ?? evaluation.valid === true)) {
    const error = new Error(evaluation.summary || "省份拓扑规则事务不允许执行");
    error.code = evaluation.code || "rule-rejected";
    throw error;
  }
  if (options.confirm !== true) {
    const error = new Error(`${evaluation.summary || "该省份拓扑规则事务"}需要显式传入 {confirm: true}`);
    error.code = "confirmation_required";
    throw error;
  }
  const commandFactory = actionId === PROVINCE_TOPOLOGY_ACTION.MERGE
    ? createMergeProvincesCommand
    : createSplitProvinceCommand;
  const label = options.label || (actionId === PROVINCE_TOPOLOGY_ACTION.MERGE ? "API 合并省份" : "API 拆分省份");
  const result = executeEditCommand(state, documentRef, commandFactory(tokenInput, {label}), {
    context: {map: state.map},
    refresh: refreshAfterStateEdit,
    noopStatus: "省份拓扑没有变化。",
    status: `${label}完成。`,
    errorStatus: `${label}失败，地图已恢复执行前状态。`,
    throwOnError: true
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function inspectProvincialCapitalsViaApi(state, request = {}) {
  assertMapAvailable(state);
  const preview = inspectProvincialCapitalReassessment(state.map, request);
  return {
    ...preview,
    expectedFingerprint: preview.fingerprint,
    history: state.editHistory.getStats()
  };
}

function executeProvincialCapitalsViaApi(state, documentRef, request = {}, options = {}) {
  assertMapAvailable(state);
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw new Error("省会重评执行参数必须是对象");
  }
  if (options.confirm !== true) {
    const error = new Error("省会重评需要显式传入 {confirm: true, expectedFingerprint}");
    error.code = "confirmation_required";
    throw error;
  }
  const command = createReassessProvincialCapitalsCommand(request, {
    expectedFingerprint: options.expectedFingerprint,
    label: options.label || "API 重评省会",
    faultInjector: options.faultInjector
  });
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: refreshAfterProvinceEdit,
    noopStatus: "当前省会已经符合确定性选择结果。",
    status: executed => `已重评 ${executed.getResult?.()?.changed || 0} 个省份的省会。`,
    errorStatus: "省会重评失败，地图已恢复执行前状态。",
    throwOnError: true
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return {
    ...editApiResult(state, result),
    preview: command.getPreview?.() || null
  };
}

function inspectDiplomacyRuleViaApi(state, actionId, request) {
  assertMapAvailable(state);
  const normalizedInput = normalizeRuleInspectionInput(request);
  const evaluation = inspectDiplomacyRuleTransaction(state.map, actionId, normalizedInput);
  return createRuleInspectionResult(
    state.mapRevision,
    actionId,
    evaluation.normalizedInput ?? normalizedInput,
    evaluation
  );
}

function assertDiplomacyRuleExecution(state, actionId, request, options = {}) {
  const normalizedInput = normalizeRuleInspectionInput(request);
  const evaluation = inspectDiplomacyRuleTransaction(state.map, actionId, normalizedInput);
  const tokenInput = evaluation.normalizedInput ?? normalizedInput;
  const validation = assertExistingRuleInspection(state.mapRevision, actionId, tokenInput, options);
  if (validation.legacy) {
    const error = new Error("外交规则事务必须先调用对应 inspector 并提交 inspectionToken");
    error.code = "inspection-required";
    throw error;
  }
  if (!evaluation.allowed) {
    const error = new Error(evaluation.summary || "外交规则事务不允许执行");
    error.code = evaluation.code || "rule-rejected";
    throw error;
  }
  if (options?.confirm !== true) {
    const error = new Error(`${evaluation.summary || "该外交规则事务"}需要显式传入 {confirm: true}`);
    error.code = "confirmation_required";
    throw error;
  }
  return {evaluation, normalizedInput: tokenInput};
}

function executeDiplomacyRuleViaApi(state, documentRef, actionId, request, options = {}) {
  assertMapAvailable(state);
  const {normalizedInput} = assertDiplomacyRuleExecution(state, actionId, request, options);
  const commandFactory = actionId === DIPLOMACY_RULE_ACTION.DECLARE_WAR
    ? createDeclareWarCommand
    : actionId === DIPLOMACY_RULE_ACTION.MAKE_PEACE
      ? createMakePeaceCommand
      : createChangeOverlordCommand;
  const label = options.label || (actionId === DIPLOMACY_RULE_ACTION.DECLARE_WAR
    ? "API 宣战"
    : actionId === DIPLOMACY_RULE_ACTION.MAKE_PEACE
      ? "API 议和"
      : "API 变更宗藩");
  const command = commandFactory(normalizedInput, {label, refreshSummary: refreshGenerationSummary});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "外交关系没有变化。",
    status: executed => executed.getResult?.()?.summary || `${label}完成。`,
    errorStatus: `${label}失败，外交与战争上下文已恢复执行前状态。`,
    throwOnError: true
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function inspectBattleViaApi(state, request) {
  assertMapAvailable(state);
  const normalizedInput = normalizeRuleInspectionInput(request);
  const evaluation = inspectBattle(state.map, normalizedInput);
  return createRuleInspectionResult(
    state.mapRevision,
    MILITARY_RULE_ACTION.RESOLVE_BATTLE,
    evaluation.normalizedInput ?? normalizedInput,
    evaluation
  );
}

function assertBattleRuleExecution(state, request, options = {}) {
  const normalizedInput = normalizeRuleInspectionInput(request);
  const evaluation = inspectBattle(state.map, normalizedInput);
  const tokenInput = evaluation.normalizedInput ?? normalizedInput;
  const validation = assertExistingRuleInspection(
    state.mapRevision,
    MILITARY_RULE_ACTION.RESOLVE_BATTLE,
    tokenInput,
    options
  );
  if (validation.legacy) {
    const error = new Error("战斗规则事务必须先调用 inspectBattle 并提交 inspectionToken");
    error.code = "inspection-required";
    throw error;
  }
  if (!evaluation.allowed) {
    const error = new Error(evaluation.summary || "战斗规则事务不允许执行");
    error.code = evaluation.code || "rule-rejected";
    throw error;
  }
  if (options?.confirm !== true) {
    const error = new Error(`${evaluation.summary || "该战斗规则事务"}需要显式传入 {confirm: true}`);
    error.code = "confirmation_required";
    throw error;
  }
  return {evaluation, normalizedInput: tokenInput};
}

function resolveBattleViaApi(state, documentRef, request, options = {}) {
  assertMapAvailable(state);
  const {normalizedInput} = assertBattleRuleExecution(state, request, options);
  const label = options.label || "API 结算单次战斗";
  const command = createResolveBattleCommand(normalizedInput, {
    label,
    refreshSummary: refreshGenerationSummary
  });
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "战斗没有产生变化。",
    status: executed => executed.getResult?.()?.summary || `${label}完成。`,
    errorStatus: `${label}失败，军事与战报上下文已恢复执行前状态。`,
    throwOnError: true
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function executeNamedObjectNamebaseRename(state, documentRef, kind, ids, {refresh} = {}) {
  const command = createRenameNamedObjectsFromNamebaseCommand(kind, ids, {drawSeed: createRandomSeed()});
  executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh,
    status: executed => `已按当前名称库重命名 ${executed.getResult?.().renamed || 0} 个${namebaseRenameKindLabel(kind)}。`,
    noopStatus: `当前筛选${namebaseRenameKindLabel(kind)}没有可按名称库更新的名称。`
  });
  updateEditingInteractionLock(state, documentRef);
}

async function regenerateCultureNames(state, documentRef, options) {
  if (!state.map) return "当前没有可编辑的地图。";
  if (state.runtimeOperationSnapshot?.busy || state.workerAtomicCommitGuard) return "地图正在更新，请稍后重试。";
  const map = state.map;
  const revision = state.mapRevision.mapRevision;
  try {
    const outcome = await state.runtimeOperation.run("edit.cultureNames.regenerate", async operation => {
      const assertCurrent = () => {
        operation.throwIfCancelled();
        if (state.map !== map || state.mapRevision.mapRevision !== revision) {
          throw createRuntimeOperationError("operation_obsolete", "地图内容已变化，请重新生成名称。");
        }
      };
      const command = await prepareCultureNameChanges(map, options, {
        createCommand: createNamebaseRenameObjectsCommand,
        drawSeed: createRandomSeed(),
        yieldToMain: () => yieldMapHandoffDecode(documentRef),
        assertCurrent
      });
      assertCurrent();
      const result = executeEditCommand(state, documentRef, command);
      const {renamed, skipped} = command.getResult();
      const message = result.executed ? `已重新生成 ${renamed} 个名称。` : "没有可更新的名称。";
      return skipped ? `${message}已跳过 ${skipped} 个锁定对象。` : message;
    }, {loading: false});
    return outcome.result;
  } catch (error) {
    return error?.expected ? error.message : "名称生成失败，请稍后重试。";
  }
}

function createNamebaseRenameObjectsCommand(kind, ids, options = {}) {
  switch (kind) {
    case "state":
      return createRenameStatesFromNamebaseCommand(ids, options);
    case "city":
      return createRenameCitiesFromNamebaseCommand(ids, options);
    case "river":
      return createRenameRiversFromNamebaseCommand(ids, options);
    case "lake":
      return createRenameLakesFromNamebaseCommand(ids, options);
    case "province":
    case "culture":
    case "religion":
      return createRenameNamedObjectsFromNamebaseCommand(kind, ids, options);
    default:
      throw new Error(`暂不支持按名称库重命名对象类型：${kind}`);
  }
}

function normalizeApiNamebaseRenameKind(kind) {
  const value = String(kind || "").trim().toLowerCase();
  if (["state", "states", "country", "countries", "nation", "nations"].includes(value)) return "state";
  if (["city", "cities", "settlement", "settlements", "burg", "burgs", "place", "places"].includes(value)) return "city";
  if (["river", "rivers", "hydro", "hydronym", "hydronyms"].includes(value)) return "river";
  if (["lake", "lakes"].includes(value)) return "lake";
  if (["province", "provinces"].includes(value)) return "province";
  if (["culture", "cultures"].includes(value)) return "culture";
  if (["religion", "religions"].includes(value)) return "religion";
  throw new Error("名称库批量重命名对象类型必须是 state / city / river / lake / province / culture / religion");
}

function normalizeApiNamebaseRenameIds(ids) {
  if (!Array.isArray(ids)) throw new Error("名称库批量重命名对象 ids 必须是数组");
  const normalized = [...new Set(ids.map(id => Number(id)).filter(id => Number.isInteger(id) && id >= 0))];
  if (!normalized.length) throw new Error("名称库批量重命名对象 ids 不能为空");
  return normalized;
}

function namebaseRenameApiLabel(kind) {
  return `API 按名称库重命名${namebaseRenameKindLabel(kind)}`;
}

function namebaseRenameKindLabel(kind) {
  switch (kind) {
    case "state":
      return "国家";
    case "city":
      return "城市";
    case "river":
      return "河流";
    case "lake":
      return "湖泊";
    case "province":
      return "省份";
    case "culture":
      return "文化";
    case "religion":
      return "宗教";
    default:
      return "对象";
  }
}

function executeNamebaseCommandViaApi(state, documentRef, command, options = {}) {
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: (state, command) => {
      refreshAfterEdit(state, command);
      refreshAfterNamebaseEdit(state, documentRef);
    },
    noopStatus: options.noopStatus,
    status: options.status,
    throwOnError: options.throwOnError === true
  });
  return editApiResult(state, result);
}

function normalizeApiNamebaseImportDocument(document) {
  if (typeof document === "string") return parseNamebaseDocument(document);
  if (!document || typeof document !== "object" || Array.isArray(document)) throw new Error("名称库导入文档必须是字符串或对象");
  return parseNamebaseDocument(JSON.stringify(document));
}

function normalizeApiNamebaseImportMode(mode) {
  return String(mode || "").trim().toLowerCase() === "replace" ? "replace" : "append";
}

function normalizeApiNamebaseBinding(scope, target, baseId, options = {}) {
  const scopeObject = scope && typeof scope === "object" && !Array.isArray(scope) ? scope : null;
  const rawScope = scopeObject ? scopeObject.scope || (scopeObject.cultureId ? "culture" : "global") : scope || "global";
  const scopeKey = String(rawScope).trim().toLowerCase();
  const cultureId = String(options.cultureId ?? scopeObject?.cultureId ?? "").trim();
  const targetKey = String(target ?? scopeObject?.target ?? "").trim();
  const value = String(baseId ?? scopeObject?.baseId ?? scopeObject?.id ?? scopeObject?.value ?? "").trim();
  if (!targetKey) throw new Error("名称库绑定目标不能为空");
  if (scopeKey === "culture" && !cultureId) throw new Error("文化名称库绑定需要 cultureId");
  if (!["global", "culture"].includes(scopeKey)) throw new Error(`未知名称库绑定范围：${scopeKey}`);
  return {
    scope: scopeKey,
    cultureId: scopeKey === "culture" ? cultureId : "",
    target: targetKey,
    baseId: value
  };
}

async function importMilitaryBattleEvents(state, documentRef, file) {
  if (!file) return null;
  try {
    assertMapAvailable(state);
    setFileOperationStatus(documentRef, "正在导入战斗事件...");
    const document = JSON.parse(await file.text());
    const command = createImportMilitaryBattleEventsCommand(document);
    if (command.isNoop({map: state.map})) {
      const result = command.getResult();
      setFileOperationStatus(documentRef, `未导入战斗事件：${result.total} 条记录中没有匹配当前地图军团的事件。`);
      return result;
    }
    const execution = executeEditCommand(state, documentRef, command, {context: {map: state.map}});
    const result = execution.result || command.getResult();
    if (execution.executed) {
      appendGenerationLog(state.map, `import military battle events: imported=${result.imported}, skipped=${result.skipped}`);
    }
    updateRuntimePanel(documentRef, state);
    updateEditingInteractionLock(state, documentRef);
    setFileOperationStatus(documentRef, `战斗事件已导入 ${result.imported} 条，跳过 ${result.skipped} 条。`);
    return result;
  } catch (error) {
    reportFileOperationError(documentRef, "战斗事件导入失败", error);
    return null;
  }
}

function copyBuiltinNamebase(state, documentRef, row) {
  try {
    assertMapAvailable(state);
    if (!row?.id || row.builtin !== true) {
      setFileOperationStatus(documentRef, "请选择一个内置名称库进行复制。");
      return;
    }
    const command = createCopyBuiltinNamebaseCommand(row.id, {name: row.name});
    if (command.isNoop({map: state.map})) {
      setFileOperationStatus(documentRef, "未找到可复制的内置名称库。");
      return;
    }
    const result = executeNamebaseEdit(state, documentRef, command);
    if (!result.copied) {
      setFileOperationStatus(documentRef, "未找到可复制的内置名称库。");
      return;
    }
    setFileOperationStatus(documentRef, `已复制“${row.name}”为用户名称库“${result.name}”，当前用户库 ${result.total} 个，已保存为本地偏好。`);
    return result;
  } catch (error) {
    reportFileOperationError(documentRef, "复制名称库失败", error);
  }
}

function createManualNamebase(state, documentRef) {
  try {
    assertMapAvailable(state);
    const result = executeNamebaseEdit(state, documentRef, createCreateUserNamebaseCommand());
    setFileOperationStatus(documentRef, `已新建用户名称库“${result.name}”，样本 ${result.samples} 个，当前用户库 ${result.total} 个，已保存为本地偏好。`);
    return result;
  } catch (error) {
    reportFileOperationError(documentRef, "新建名称库失败", error);
    return null;
  }
}

function renameImportedNamebase(state, documentRef, row, name) {
  try {
    assertMapAvailable(state);
    if (!row?.id || row.builtin === true) {
      setFileOperationStatus(documentRef, "请选择一个用户名称库进行重命名。");
      return;
    }
    const command = createRenameUserNamebaseCommand(row.id, name);
    if (command.isNoop({map: state.map})) {
      setFileOperationStatus(documentRef, "名称库名称没有变化。");
      return;
    }
    const result = executeNamebaseEdit(state, documentRef, command);
    if (!result.renamed) {
      setFileOperationStatus(documentRef, "未找到可重命名的用户名称库。");
      return;
    }
    setFileOperationStatus(documentRef, `已重命名用户名称库“${result.previousName}”为“${result.name}”。`);
  } catch (error) {
    reportFileOperationError(documentRef, "重命名名称库失败", error);
  }
}

function updateImportedNamebaseSource(state, documentRef, row, sourceText) {
  try {
    assertMapAvailable(state);
    if (!row?.id || row.builtin === true) {
      setFileOperationStatus(documentRef, "请选择一个用户名称库编辑样本。");
      return;
    }
    const command = createUpdateUserNamebaseSourceCommand(row.id, sourceText);
    if (command.isNoop({map: state.map})) {
      setFileOperationStatus(documentRef, "名称库样本没有变化。");
      return;
    }
    const result = executeNamebaseEdit(state, documentRef, command);
    if (!result.updated) {
      setFileOperationStatus(documentRef, "未找到可编辑的用户名称库。");
      return;
    }
    setFileOperationStatus(documentRef, `已更新用户名称库“${result.name}”，样本 ${result.samples} 个。`);
  } catch (error) {
    reportFileOperationError(documentRef, "编辑名称库样本失败", error);
  }
}

function updateImportedNamebaseOptions(state, documentRef, row, options) {
  try {
    assertMapAvailable(state);
    if (!row?.id || row.builtin === true) {
      setFileOperationStatus(documentRef, "请选择一个用户名称库编辑参数。");
      return;
    }
    const command = createUpdateUserNamebaseOptionsCommand(row.id, options);
    if (command.isNoop({map: state.map})) {
      setFileOperationStatus(documentRef, "名称库生成参数没有变化。");
      return;
    }
    const result = executeNamebaseEdit(state, documentRef, command);
    if (!result.updated) {
      setFileOperationStatus(documentRef, "未找到可编辑参数的用户名称库。");
      return;
    }
    const duplicateText = result.duplicateChars ? `，允许连写“${result.duplicateChars}”` : "";
    setFileOperationStatus(documentRef, `已更新用户名称库“${result.name}”生成参数：${result.minLength}-${result.maxLength} 字${duplicateText}。`);
  } catch (error) {
    reportFileOperationError(documentRef, "编辑名称库参数失败", error);
  }
}

function clearImportedNamebases(state, documentRef) {
  try {
    const action = clearNamebasesViaApi(state, documentRef, {}, "native");
    if (action.cancelled || !action.executed) return action;
    setFileOperationStatus(documentRef, `已清空 ${action.result?.removed || 0} 个用户名称库。`);
    return action;
  } catch (error) {
    reportFileOperationError(documentRef, "清空名称库失败", error);
    return null;
  }
}

function deleteImportedNamebase(state, documentRef, row) {
  try {
    assertMapAvailable(state);
    const id = row?.id;
    if (!id) return;
    if (row.origin === "内置" || row.builtin === true) {
      setFileOperationStatus(documentRef, "内置名称库不能删除。");
      return;
    }
    const name = row.name || id;
    const action = deleteNamebaseViaAction(state, documentRef, id, {}, "native", name);
    if (action.cancelled) return action;
    if (!action.executed || !action.result?.removed) {
      setFileOperationStatus(documentRef, "未找到可删除的用户名称库。");
      return action;
    }
    setFileOperationStatus(documentRef, `已删除用户名称库“${action.result.name || name}”，当前用户库 ${action.result.total} 个，已更新本地偏好。`);
    return action;
  } catch (error) {
    reportFileOperationError(documentRef, "删除名称库失败", error);
    return null;
  }
}

function readFeatureGeoJsonLayerOptions(documentRef) {
  return {
    state: documentRef.getElementById("feature-export-layer-state")?.checked === true,
    province: documentRef.getElementById("feature-export-layer-province")?.checked === true,
    city: documentRef.getElementById("feature-export-layer-city")?.checked !== false,
    route: documentRef.getElementById("feature-export-layer-route")?.checked !== false,
    river: documentRef.getElementById("feature-export-layer-river")?.checked !== false,
    marker: documentRef.getElementById("feature-export-layer-marker")?.checked !== false,
    zone: documentRef.getElementById("feature-export-layer-zone")?.checked !== false
  };
}

function readFeatureGeoJsonDissolveOption(documentRef) {
  return documentRef.getElementById("feature-export-dissolve-political")?.checked === true;
}

function readGeoJsonExportRangeOption(documentRef) {
  const mode = String(documentRef.getElementById("geojson-export-range-mode")?.value || "full");
  if (mode !== "bbox") return {mode};
  return {
    mode,
    bbox: [
      Number(documentRef.getElementById("geojson-export-bbox-min-x")?.value),
      Number(documentRef.getElementById("geojson-export-bbox-min-y")?.value),
      Number(documentRef.getElementById("geojson-export-bbox-max-x")?.value),
      Number(documentRef.getElementById("geojson-export-bbox-max-y")?.value)
    ]
  };
}

function geoJsonRangeLabel(range) {
  if (range?.mode === "viewport") return "当前视口";
  if (range?.mode === "bbox") return `bbox ${range.worldBbox?.join(", ") || ""}`.trim();
  return "地图全幅";
}

function browserStorage(documentRef) {
  try {
    return documentRef.defaultView?.localStorage || null;
  } catch {
    return null;
  }
}

function clearLegacyBrowserStorageSaveStatus(documentRef) {
  const status = documentRef.getElementById("file-operation-status");
  if (!status || !/^(?:正在保存地图到浏览器|地图已保存到浏览器|保存到浏览器失败)/.test(status.textContent.trim())) return;
  status.textContent = "";
  delete status.dataset.state;
}

function browserStorageSaveErrorMessage(error) {
  const message = error instanceof Error ? error.message : String(error || "未知错误");
  return `保存到浏览器失败：${message}`;
}

function formatStorageBytes(bytes) {
  const value = Math.max(0, Number(bytes) || 0);
  if (value >= 1024 * 1024) return `${(value / 1024 / 1024).toFixed(2)}MB`;
  if (value >= 1024) return `${(value / 1024).toFixed(1)}KB`;
  return `${Math.round(value)}B`;
}

async function importMapData(state, documentRef, file, importAction = state.runtimeActions?.data?.importMap) {
  if (!file) return;
  try {
    return await importAction(file, {confirm: true, source: "ui"});
  } catch {
    return null;
  }
}

async function importMapDocumentViaApi(state, documentRef, document, options = {}, operation = null) {
  operation?.report("validate", {message: "正在校验地图导入参数"});
  if (options?.confirm !== true) throw new Error("导入完整地图会替换当前地图并清空编辑历史，需要显式传入 {confirm: true}");
  dismissMapToast(documentRef);
  const source = ["ui", "browser-storage"].includes(options.source) ? options.source : "api";
  const sourceLabel = source === "api" ? "通过 API " : "";
  resetLoadTrace(documentRef);
  state.lastMapImportDiagnostic = null;
  clearFileOperationDetails(documentRef);
  emitLoadTrace(documentRef, {phase: "request", id: `${source === "ui" ? "" : "api-"}map-import-read`, message: loadingMessage("map-import-read")});
  emitLoadTrace(documentRef, {phase: "start", id: "map-import-prepare", message: "解析存档并准备首屏资源"});
  setFileOperationStatus(documentRef, `正在${sourceLabel}导入地图数据...`);
  setMythicGenerationLoading(documentRef, true, "map-import-read");
  state.pendingGenerateId = (state.pendingGenerateId || 0) + 1;
  let parsed;
  try {
    operation?.report("parse", {message: loadingMessage("map-import-read")});
    parsed = await parseMapDocumentViaWorker(state, documentRef, document, {
      operation,
      source,
      sourceFile: options.sourceFile || (document instanceof Blob ? document : null)
    });
    emitLoadTrace(documentRef, {
      phase: "end",
      id: "map-import-prepare",
      message: "解析存档并准备首屏资源",
      ms: parsed.timings?.parallelDecodeMs
    });
    for (const [id, timing] of [
      ["map-import-primary-worker", parsed.timings],
      ["map-import-secondary-worker", parsed.timings?.secondaryWorker]
    ]) {
      if (!timing || typeof timing !== "object") continue;
      for (const [suffix, key] of [["", "totalMs"], [":parse", "parseMs"], [":render", "renderPrepareMs"]]) {
        if (!Number.isFinite(timing[key])) continue;
        emitLoadTrace(documentRef, {phase: "metric", id: `${id}${suffix}`, message: `${id}${suffix}`, ms: timing[key]});
      }
    }
    if (Number.isFinite(parsed.timings?.canonicalDecodeMs)) {
      emitLoadTrace(documentRef, {phase: "metric", id: "map-import-canonical-main", message: "map-import-canonical-main", ms: parsed.timings.canonicalDecodeMs});
    }
  } catch (error) {
    if (operation) operation.mapImportParseFailed = true;
    else updateGenerationLoading(documentRef, false);
    reportMapImportError(state, documentRef, error, source === "ui" ? document : null, {source, prefix: mapImportFailurePrefix(source)});
    throw error;
  }
  if (parsed.upgrade?.needed) {
    operation?.report("upgrade", {message: "旧卷待整，正依今制重理山河"});
    setMythicGenerationLoading(documentRef, true, "旧卷待整，正依今制重理山河");
    await yieldToBrowser(documentRef);
  }
  return importParsedMapDocumentViaApi(state, documentRef, parsed.document, {
    ...options,
    source,
    preparedRender: parsed.preparedRender,
    renderBinding: parsed.preparedRender?.binding,
    isCurrent: parsed.isCurrent,
    worker: parsed.worker,
    workerTimings: parsed.timings,
    upgrade: parsed.upgrade,
    traceStarted: true
  }, operation);
}

async function importParsedMapDocumentViaApi(state, documentRef, document, options = {}, operation = null) {
  const source = ["ui", "browser-storage"].includes(options.source) ? options.source : "api";
  const sourceLabel = source === "api" ? "通过 API " : "";
  const startedAt = currentLoadTraceTime(documentRef.defaultView || window);
  try {
    if (options.traceStarted !== true) {
      resetLoadTrace(documentRef);
      state.lastMapImportDiagnostic = null;
      clearFileOperationDetails(documentRef);
      emitLoadTrace(documentRef, {phase: "request", id: `${source === "ui" ? "" : "api-"}map-import-read`, message: loadingMessage("map-import-read")});
      setFileOperationStatus(documentRef, `正在${sourceLabel}导入地图数据...`);
      setMythicGenerationLoading(documentRef, true, "map-import-read");
    }
    const savedTheme = document.map.options?.visualTheme ?? document.options?.visualTheme;
    const normalizedOptions = normalizeOptions(document.map.options || document.options || state.options);
    // 主题不参与地形生成，恢复时仍需保留存档中已存在的选项镜像。
    if (typeof savedTheme === "string" && savedTheme.trim()) normalizedOptions.visualTheme = document.map.visualTheme?.preset || savedTheme;
    document.map.options = normalizedOptions;
    state.options = normalizedOptions;
    const importedUnits = document.map.display?.units;
    if (importedUnits && typeof importedUnits === "object") {
      const units = normalizeUnitPreferences(importedUnits);
      updateControlPreferences(documentRef, {units});
      state.renderer?.setPreparedPresentation?.({unitPreferences: units});
    }
    applyPersistedVisualTheme(state, documentRef, document, {preparedPresentation: true});
    syncGenerationInputs(documentRef, normalizedOptions);
    operation?.report("load-map", {message: loadingMessage("map-import-render")});
    await loadMapIntoRuntime(state, documentRef, document.map, {
      loadingMessages: [loadingMessage("map-import-render"), loadingMessage("panel-refresh")],
      completionToast: options.toast === false || options.upgrade?.needed ? "" : "地图数据已导入",
      operation,
      preparedRender: options.preparedRender || null,
      renderBinding: options.renderBinding || null,
      workerAdoption: options.worker || null,
      isCurrent: options.isCurrent || (() => true)
    });
    const persistedNamebases = createGenerationNamebaseSnapshot(state.map) ? persistNamebasePreferences(state, documentRef) : false;
    state.saveState?.record(state.saveState.capture(), options.source === "browser-storage" ? "browser" : "imported");
    updateGenerationLoading(documentRef, false);
    clearFileOperationDetails(documentRef);
    setFileOperationStatus(documentRef, `已${sourceLabel}导入地图数据。`);
    if (options.upgrade?.needed) showMapToast(documentRef, "旧卷已依今制修整，山河如故", 4200);
    return {
      map: generationApiMapSummary(state.map),
      options: cloneGenerationOptions(state.options),
      metadata: {
        type: document.type || "",
        version: document.version ?? null,
        exportedAt: document.exportedAt || "",
        sourceSeed: document.metadata?.seed || "",
        sourceChecksum: document.metadata?.checksum || ""
      },
      timings: {
        totalMs: roundLoadTraceMs(currentLoadTraceTime(documentRef.defaultView || window) - startedAt),
        loadMap: state.renderer?.getStats?.().loadMap || null,
        workerTask: options.workerTimings || null,
        worker: options.worker || null
      },
      persistedNamebases,
      history: state.editHistory.getStats(),
      effects: ["replace-map", "clear-history", "display-preferences", "renderer", "runtime-panel", "object-panels", "object-index"]
    };
  } catch (error) {
    invalidatePendingWholeMapWorkerSession(state, {worker: options.worker || null}, "map-import-load-failed");
    if (!operation) updateGenerationLoading(documentRef, false);
    reportMapImportError(state, documentRef, error, null, {source, prefix: mapImportFailurePrefix(source)});
    throw error;
  }
}

async function importGeoData(state, documentRef, file, importAction = state.runtimeActions?.data?.importGEO) {
  if (!file) return;
  try {
    setFileOperationStatus(documentRef, "正在导入 GEO 数据...");
    const text = await file.text();
    return importAction(text, {confirm: true, source: "ui", sourceFile: file});
  } catch (error) {
    if (!error?.importDiagnostic) reportFileOperationError(documentRef, "GEO 数据导入失败", error);
    return null;
  }
}

function importGeoDocumentViaApi(state, documentRef, document, options, transaction) {
  assertMapAvailable(state);
  if (options?.confirm !== true) throw new Error("导入 GEO 数据会写入当前地图，需要显式传入 {confirm: true}");
  let analysis = null;
  try {
    const text = normalizeApiGeoImportDocument(document);
    analysis = inspectGeoImportSource(text);
    const terrainCommand = createImportFmgCellsHeightCommand(text, state.map, {label: "API 导入 FMG Cells 地形"});
    const result = terrainCommand
      ? importGeoTerrainTransaction(state, documentRef, terrainCommand, options, transaction)
      : importGeoMeasurementsViaApi(state, documentRef, text, options, transaction);
    const diagnostic = createImportSuccessDiagnostic(analysis.kind, options.sourceFile, {
      ...analysis.summary,
      result: geoImportResultSummary(result)
    }, {source: options.source === "ui" ? "ui" : "api"});
    recordImportDiagnostic(state, documentRef, diagnostic);
    return {...result, diagnostic};
  } catch (error) {
    const kind = analysis?.kind || (error?.code === "invalid-cells-fields" ? "fmg-cells-geojson" : "geojson");
    const diagnostic = createImportFailureDiagnostic(kind, error, options.sourceFile, analysis?.summary || {}, {source: options.source === "ui" ? "ui" : "api"});
    reportImportDiagnostic(state, documentRef, diagnostic, options.source === "ui" ? "GEO 数据导入失败" : "API 导入 GEO 数据失败");
    throw attachImportDiagnostic(error, diagnostic);
  }
}

function importGeoTerrainTransaction(state, documentRef, terrainCommand, options, operation) {
  const snapshot = captureMapMutationSnapshot(state.map, state.editHistory);
  operation.restore = () => {
    restoreMapMutationSnapshot(state.map, state.editHistory, snapshot);
    refreshMapMutationRollback(state, documentRef);
  };
  const transaction = executeMapSnapshotTransaction({
    snapshot,
    map: state.map,
    editHistory: state.editHistory,
    label: "导入 GEO 数据",
    domain: "geo-import",
    effects: {
      ...REGENERATION_TRANSACTION_EFFECTS,
      affected: [{kind: "system", id: "geo-import"}]
    },
    execute: () => importFmgCellsGeoViaApi(state, documentRef, terrainCommand, options),
    executeCommand: command => executeEditCommand(state, documentRef, command, {
      context: {map: state.map},
      refresh: () => {},
      refreshPanels: false
    }),
    isNoop: result => result?.imported === false,
    onRestore: () => refreshMapMutationRollback(state, documentRef)
  });
  return {
    ...transaction.result,
    history: state.editHistory.getStats()
  };
}

function importFmgCellsGeoViaApi(state, documentRef, command, options = {}) {
  if (command.isNoop({map: state.map})) {
    setFileOperationStatus(documentRef, "未导入 GEO 地形：当前地图与文件高度一致。");
    return {
      mode: "fmg-cells-terrain",
      imported: false,
      reason: "noop",
      history: state.editHistory.getStats(),
      effects: []
    };
  }
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: refreshAfterEdit,
    throwOnError: false
  });
  if (!result.executed) {
    if (result.error) throw result.error;
    setFileOperationStatus(documentRef, "未导入 GEO 地形：当前地图与文件高度一致。");
    return {
      mode: "fmg-cells-terrain",
      imported: false,
      reason: "noop",
      history: state.editHistory.getStats(),
      effects: []
    };
  }
  const summary = command.getSummary?.() || {};
  const reset = state.map.metadata?.geoImportDerivedRefresh || {};
  const sourceLabel = options.source === "ui" ? "" : "通过 API ";
  setFileOperationStatus(documentRef, `已${sourceLabel}从原版 Cells GEO 导入地形并重置非 GEO 数据：源 cells ${summary.sourceCells || 0}，陆地 ${summary.sourceLandCells || 0}，水域 ${summary.sourceWaterCells || 0}，应用 ${summary.appliedCells || 0} 个当前 cells；军事 ${reset.militaryRegiments || 0}，资源点 ${reset.resourceMarkers || 0}，地区 ${reset.zones || 0}。`);
  return {
    mode: "fmg-cells-terrain",
    imported: true,
    summary,
    reset: {...reset},
    map: generationApiMapSummary(state.map),
    history: state.editHistory.getStats(),
    effects: ["map-height", "map-derived-reset", "renderer", "runtime-panel", "object-panels", "object-index"]
  };
}

function importGeoMeasurementsViaApi(state, documentRef, text, options, transaction) {
  const payload = parseGeoJsonMeasurements(text, state.map, {limit: normalizeGeoImportLimit(options.limit)});
  const sourceLabel = options.source === "ui" ? "" : "通过 API ";
  const command = createImportMeasurementsCommand(payload.measurements, {label: `${sourceLabel}导入 GEO 测量对象`.trim()});
  if (command.isNoop({map: state.map})) {
    setFileOperationStatus(documentRef, "未导入 GEO 数据：文件中没有可写入的几何。");
    return {
      mode: "measurements",
      imported: false,
      importedCount: 0,
      featureCount: payload.featureCount,
      history: state.editHistory.getStats(),
      effects: []
    };
  }
  const history = state.editHistory.createSnapshot();
  transaction.restore = () => {
    if (state.editHistory.undoStack.at(-1) !== command) return;
    command.revert({map: state.map});
    state.editHistory.restoreSnapshot(history);
    invalidateMapReplicaCoordinators(state, true, "geo-import-rollback");
    refreshAfterEdit(state, command);
    updateMeasurementOverlay(state, documentRef);
    refreshPanelsForEdit(state, command);
  };
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    preparePanelRefresh: (targetState, executed, imported) => {
      targetState.measurement.points = [];
      targetState.measurement.editingMeasurementId = null;
      targetState.measurement.active = false;
      if (imported?.[0]?.id) targetState.panels.measurement?.setSelectedMeasurementId?.(imported[0].id);
    },
    throwOnError: false
  });
  if (!result.executed) {
    if (result.error) throw result.error;
    setFileOperationStatus(documentRef, "未导入 GEO 数据：文件中没有可写入的几何。");
    return {
      mode: "measurements",
      imported: false,
      importedCount: 0,
      featureCount: payload.featureCount,
      history: state.editHistory.getStats(),
      effects: []
    };
  }
  const imported = Array.isArray(result.result) ? result.result : [];
  if (state.renderer?.layerVisibility?.measurements === false) {
    state.renderer.setLayerVisible("measurements", true);
    syncMeasurementLayerControl(documentRef, true);
  }
  updateMeasurementOverlay(state, documentRef);
  const selected = imported[0];
  if (selected && options.locate !== false) {
    state.panels.measurement?.setSelectedMeasurementId?.(selected.id);
    state.panels.measurement?.open(state.map, state.editHistory.getStats());
    locateMeasurement(state, {...selected, pointCount: selected.points?.length || 0}, documentRef);
  }
  setFileOperationStatus(documentRef, `GEO 数据已${sourceLabel}导入为 ${imported.length} 个测量对象；来源 Feature ${payload.featureCount} 个。`);
  return {
    mode: "measurements",
    imported: true,
    importedCount: imported.length,
    featureCount: payload.featureCount,
    measurements: imported.map(item => ({
      id: item.id,
      name: item.name || "",
      points: item.points?.length || 0
    })),
    history: state.editHistory.getStats(),
    effects: ["measurements", "edit-history", "measurement-overlay", "selection", "runtime-panel"]
  };
}

function normalizeApiGeoImportDocument(document) {
  if (typeof document === "string") return document;
  if (!document || typeof document !== "object" || Array.isArray(document)) throw new Error("GEO 导入文档必须是 GeoJSON 字符串或对象");
  return JSON.stringify(document);
}

function normalizeGeoImportLimit(value) {
  const limit = Number(value);
  if (!Number.isInteger(limit)) return 600;
  return Math.max(1, Math.min(5000, limit));
}

function syncMeasurementLayerControl(documentRef, visible) {
  const control = documentRef.querySelector('[data-layer="measurements"]');
  if (!control) return;
  if (control.tagName === "BUTTON") {
    control.setAttribute("aria-pressed", visible ? "true" : "false");
    control.classList.toggle("active", visible);
    return;
  }
  if ("checked" in control) control.checked = visible;
}

async function importHeightmapImage(state, documentRef, payload, importAction = state.runtimeActions?.data?.importHeightmap) {
  try {
    return await importAction(payload, {confirm: true, source: "ui"});
  } catch (error) {
    if (!error?.importDiagnostic) reportFileOperationError(documentRef, "高度图导入失败", error, ["heightmap-import-status"]);
    return null;
  }
}

async function importHeightmapImageViaApi(state, documentRef, payload, options = {}, operation = null) {
  if (options.confirm !== true) throw new Error("导入高度图会替换当前地图并清空编辑历史，需要显式传入 {confirm: true}");
  operation?.report("validate", {message: "正在校验高度图导入参数"});
  let file = null;
  let settings = {};
  const startedAt = currentLoadTraceTime(documentRef.defaultView || window);
  let generated = null;
  try {
    ({file, settings} = normalizeHeightmapImportPayload(payload, documentRef));
    if (!file) throw new Error("请选择一张高度图");
    resetLoadTrace(documentRef);
    emitLoadTrace(documentRef, {phase: "request", id: "heightmap-read", message: loadingMessage("heightmap-read")});
    setFileOperationStatus(documentRef, "正在读取高度图...", ["heightmap-import-status"]);
    setMythicGenerationLoading(documentRef, true, "heightmap-read");
    operation?.report("read-image", {message: loadingMessage("heightmap-read")});
    const generationOptions = normalizeOptions(readOptionsFromPanel(documentRef, state.options));
    const namebaseSnapshot = resolveGenerationNamebaseSnapshot(state, documentRef);
    const importGenerateId = (state.pendingGenerateId || 0) + 1;
    state.pendingGenerateId = importGenerateId;
    state.heightmapImportId = importGenerateId;
    const heightmap = settings.kind === "image-palette"
      ? await createPaletteHeightmapFromImage(documentRef, file, generationOptions, settings)
      : await createGrayscaleHeightmapFromImage(documentRef, file, generationOptions, settings);
    if (importGenerateId !== state.pendingGenerateId) {
      clearStaleHeightmapImportStatus(state, documentRef, importGenerateId);
      return {imported: false, reason: "superseded", effects: []};
    }
    state.options = generationOptions;
    setMythicGenerationLoading(documentRef, true, "heightmap-generate");
    operation?.report("generate", {message: loadingMessage("heightmap-generate")});
    emitLoadTrace(documentRef, {phase: "start", id: "heightmap-generate", message: loadingMessage("heightmap-generate")});
    await yieldToBrowser(documentRef, {debugDelay: true});
    generated = await generateMapOffMainThread(state, documentRef, generationOptionsWithNamebases(generationOptions, namebaseSnapshot), importGenerateId, operation, {
      heightmap,
      heightmapPayload: heightmap.workerPayload || null
    });
    const map = generated.map;
    emitLoadTrace(documentRef, {phase: "end", id: "heightmap-generate", message: loadingMessage("heightmap-generate")});
    if (importGenerateId !== state.pendingGenerateId) {
      invalidatePendingWholeMapWorkerSession(state, generated, "heightmap-generation-obsolete");
      clearStaleHeightmapImportStatus(state, documentRef, importGenerateId);
      return {imported: false, reason: "superseded", effects: []};
    }
    state.options = map.options;
    await loadMapIntoRuntime(state, documentRef, map, {
      loadingMessages: [loadingMessage("heightmap-render"), loadingMessage("panel-refresh")],
      completionToast: options.toast === false ? "" : "高度图已应用",
      operation,
      preparedRender: generated.preparedRender,
      renderBinding: generated.preparedRender?.binding,
      workerAdoption: generated.worker,
      isCurrent: () => importGenerateId === state.pendingGenerateId
    });
    updateGenerationLoading(documentRef, false);
    setFileOperationStatus(documentRef, heightmapImportSuccessMessage(heightmap), ["heightmap-import-status"]);
    const result = {
      imported: true,
      source: {...(heightmap.source || {})},
      map: generationApiMapSummary(state.map),
      options: cloneGenerationOptions(state.options),
      timings: {
        totalMs: roundLoadTraceMs(currentLoadTraceTime(documentRef.defaultView || window) - startedAt),
        generation: {...(state.map?.metadata?.generationTiming || {})},
        loadMap: state.renderer?.getStats?.().loadMap || null
      },
      history: state.editHistory.getStats(),
      effects: ["replace-map", "clear-history", "renderer", "runtime-panel", "object-panels", "object-index"]
    };
    const diagnostic = createImportSuccessDiagnostic("heightmap", file, createHeightmapSourceSummary(file, settings, heightmap.source), {source: options.source === "ui" ? "ui" : "api"});
    recordImportDiagnostic(state, documentRef, diagnostic);
    return {...result, diagnostic};
  } catch (error) {
    invalidatePendingWholeMapWorkerSession(state, generated, "heightmap-generation-load-failed");
    if (!operation) updateGenerationLoading(documentRef, false);
    const diagnostic = createImportFailureDiagnostic("heightmap", error, file, createHeightmapSourceSummary(file, settings), {source: options.source === "ui" ? "ui" : "api"});
    reportImportDiagnostic(state, documentRef, diagnostic, options.source === "ui" ? "高度图导入失败" : "API 导入高度图失败", ["heightmap-import-status"]);
    throw attachImportDiagnostic(error, diagnostic);
  }
}

function heightmapImportSuccessMessage(heightmap) {
  const source = heightmap.source || {};
  if (source.kind === "image-palette") {
    const assignments = Array.isArray(source.assignments) ? source.assignments.length : 0;
    return `已导入彩色高度图：${source.filename || "本地图片"}，${mappingModeStatusLabel(source.mappingMode)}，${assignments} 个色块，未分配高度 ${source.unassignedHeight}`;
  }
  return `已导入灰度高度图：${source.filename || "本地图片"}，高度 ${source.heightMin}-${source.heightMax}，${heightmapFitLabel(source.fitMode)}`;
}

function mappingModeStatusLabel(mappingMode) {
  if (mappingMode === "luminance") return "亮度映射";
  if (mappingMode === "hue") return "色相映射";
  if (mappingMode === "fmg-scheme") return "FMG 色带映射";
  if (mappingMode === "manual") return "手动映射";
  return "灰度映射";
}

function heightmapFitLabel(fitMode) {
  return fitMode === "crop" ? "保持比例裁剪" : "拉伸铺满";
}

function clearStaleHeightmapImportStatus(state, documentRef, importGenerateId) {
  if (state.heightmapImportId !== importGenerateId) return;
  setFileOperationStatus(documentRef, "", ["heightmap-import-status"]);
}

function assertMapAvailable(state) {
  if (!state.map) throw new Error("当前没有可用地图");
}

function setFileOperationStatus(documentRef, message, targetIds = ["file-operation-status"], feedbackState = fileOperationFeedbackState(message)) {
  for (const id of targetIds) {
    const status = documentRef.getElementById(id);
    if (!status) continue;
    status.textContent = message;
    if (message && feedbackState) status.dataset.state = feedbackState;
    else delete status.dataset.state;
  }
}

function fileOperationFeedbackState(message) {
  const text = String(message || "").trim();
  if (!text) return "";
  if (/失败|错误|无效|拒绝|无法|不支持/.test(text)) return "error";
  if (/已|成功|完成/.test(text)) return "success";
  return "progress";
}

function reportMapImportError(state, documentRef, error, file, options = {}) {
  if (isLoadTraceEnabled(documentRef) && error?.cause) {
    const cause = error.cause;
    documentRef.defaultView?.console?.error?.(
      `[FMG import cause] ${String(cause.code || cause.name || "unknown")}: ${String(cause.message || cause)}`
    );
  }
  const diagnostic = createMapImportDiagnostic(error, file, {source: options.source});
  reportImportDiagnostic(state, documentRef, diagnostic, options.prefix || "地图数据导入失败");
}

function reportImportDiagnostic(state, documentRef, diagnostic, prefix, targetIds) {
  const message = diagnostic.error?.message || "未知错误";
  state.lastMapImportDiagnostic = diagnostic;
  const debugEnabled = documentRef.defaultView?.__webglGeneratorDebug?.enabled === true;
  setFileOperationStatus(documentRef, debugEnabled
    ? `${prefix}：${message}`
    : diagnostic.source === "browser-storage"
      ? ""
      : diagnostic.error?.code === "invalid-gzip"
        ? "压缩地图读取失败，请检查文件是否完整。当前地图已保留。"
        : "导入失败，当前地图已保留。", targetIds, "error");
  setFileOperationDetails(documentRef, formatMapImportDiagnosticLines(diagnostic));
  const exportButton = documentRef.getElementById("export-map-import-diagnostic");
  if (exportButton) exportButton.hidden = false;
  console.warn(diagnostic.error || diagnostic);
}

function mapImportFailurePrefix(source) {
  if (source === "browser-storage") return "浏览器地图恢复失败，原存档已保留";
  return source === "ui" ? "地图数据导入失败" : "API 导入地图数据失败";
}

function recordImportDiagnostic(state, documentRef, diagnostic) {
  state.lastMapImportDiagnostic = diagnostic;
  setFileOperationDetails(documentRef, formatMapImportDiagnosticLines(diagnostic));
  const exportButton = documentRef.getElementById("export-map-import-diagnostic");
  if (exportButton) exportButton.hidden = false;
}

function geoImportResultSummary(result) {
  return {
    mode: result?.mode || "",
    imported: Boolean(result?.imported),
    importedCount: Number(result?.importedCount || result?.summary?.appliedCells || 0),
    featureCount: Number(result?.featureCount || result?.summary?.sourceCells || 0)
  };
}

function exportMapImportDiagnostic(state, documentRef, exportAction = state.runtimeActions?.data?.exportImportDiagnostic) {
  try {
    const result = exportAction({download: true});
    if (!result.available) return false;
    setFileOperationStatus(documentRef, `已导出导入诊断：${result.diagnostic.error?.code || result.diagnostic.import?.status || "success"}`);
    return true;
  } catch (error) {
    reportFileOperationError(documentRef, "导入诊断导出失败", error);
    return false;
  }
}

function exportMapImportDiagnosticViaApi(state, documentRef, options = {}) {
  const diagnostic = state.lastMapImportDiagnostic;
  if (!diagnostic) return {available: false, reason: "missing", effects: []};
  const suffix = String(diagnostic.file.name || "map-import").replace(/[^a-z0-9._-]+/gi, "-").replace(/^-+|-+$/g, "") || "map-import";
  const filename = `${suffix}.diagnostic.json`;
  const text = stringifyMapImportDiagnostic(diagnostic);
  if (options.download === true) downloadText(documentRef, text, filename, "application/json;charset=utf-8");
  return {
    available: true,
    filename,
    mimeType: "application/json;charset=utf-8",
    bytes: text.length,
    text: options.includeText === false ? undefined : text,
    diagnostic: JSON.parse(text),
    effects: options.download === true ? ["download"] : []
  };
}

function reportFileOperationError(documentRef, prefix, error, targetIds) {
  const message = error instanceof Error ? error.message : String(error);
  setFileOperationStatus(documentRef, `${prefix}：${message}`, targetIds, "error");
  console.error(error);
}

function setFileOperationDetails(documentRef, lines, targetId = "file-operation-error-details") {
  const details = documentRef.getElementById(targetId);
  if (!details) return;
  const text = lines.filter(Boolean).join("\n");
  details.textContent = text;
  details.hidden = !text;
}

function clearFileOperationDetails(documentRef, targetId = "file-operation-error-details") {
  const details = documentRef.getElementById(targetId);
  if (details) {
    details.textContent = "";
    details.hidden = true;
  }
  const exportButton = documentRef.getElementById("export-map-import-diagnostic");
  if (exportButton) exportButton.hidden = true;
}

function syncGenerationInputs(documentRef, options) {
  setInputValue(documentRef, "map-name-input", options.mapName, {emitChange: false});
  setInputValue(documentRef, "seed-input", options.seed, {emitChange: false});
  setInputValue(documentRef, "cells-input", options.cellsTarget ?? options.cells, {emitChange: false});
  setInputValue(documentRef, "width-input", options.graphWidth, {emitChange: false});
  setInputValue(documentRef, "height-input", options.graphHeight, {emitChange: false});
  setInputValue(documentRef, "heightmap-template", options.heightmapTemplate, {emitChange: false});
  syncClimateInputs(documentRef, options);
}

function syncSaveFilenameTemplateUi(documentRef, state) {
  const templateState = state.panels.cloudStorage?.getFilenameTemplateState?.();
  if (!templateState) return;
  setInputValue(documentRef, "map-filename-template-input", templateState.filenameTemplate, {emitChange: false});
  const preview = documentRef.getElementById("map-filename-template-preview");
  if (!preview) return;
  const error = templateState.filenameTemplateError;
  preview.textContent = error || templateState.filenamePreview;
  preview.dataset.state = error ? "error" : "ready";
}

function syncClimateInputs(documentRef, options) {
  const detail = climateOptionSnapshot(options);
  documentRef.dispatchEvent(new CustomEvent("webgl-generator-sync-climate-options", {detail}));
  for (const [key, id] of Object.entries({
    climateLatitudeMode: "climate-latitude-mode",
    climateLatitudeCenter: "climate-latitude-center",
    climateLatitudeSpan: "climate-latitude-span",
    climateMapSizePercent: "climate-map-size-percent",
    climateLatitudeRangePercent: "climate-latitude-range-percent",
    climateLongitudeRangePercent: "climate-longitude-range-percent",
    atmosphereDirection: "atmosphere-direction",
    winds: "atmosphere-winds",
    temperatureEquator: "temperature-equator",
    temperatureNorthPole: "temperature-north-pole",
    temperatureSouthPole: "temperature-south-pole"
  })) {
    const value = key === "winds" ? detail.winds.join(",") : detail[key];
    setInputValue(documentRef, id, value, {emitChange: false});
  }
}

function setInputValue(documentRef, id, value, {emitChange = true} = {}) {
  const input = documentRef.getElementById(id);
  if (!input || value === undefined || value === null) return;
  if (input.tagName === "SELECT" && !Array.from(input.options).some(option => option.value === String(value))) return;
  input.value = String(value);
  if (emitChange) input.dispatchEvent(new Event("change", {bubbles: true}));
}

function applyPersistedVisualTheme(state, documentRef, document, {preparedPresentation = false} = {}) {
  mergePersistedUserVisualThemes(documentRef.defaultView?.localStorage, document?.map?.visualTheme?.userThemes || []);
  const visualTheme = normalizeVisualThemeId(document?.map?.visualTheme?.preset || document?.map?.options?.visualTheme || document?.options?.visualTheme);
  applyRuntimeVisualThemeState(state, documentRef, visualTheme, {force: true, preparedPresentation});
}

function currentVisualThemeId(documentRef) {
  return normalizeVisualThemeId(readControlPreferences(documentRef).visualTheme);
}

function climateOptionSnapshot(options = {}) {
  const normalized = normalizeOptions(options);
  const snapshot = {};
  for (const key of CLIMATE_OPTION_KEYS) snapshot[key] = Array.isArray(normalized[key]) ? [...normalized[key]] : normalized[key];
  return snapshot;
}

function sameClimateOptions(left, right) {
  for (const key of CLIMATE_OPTION_KEYS) {
    const leftValue = left[key];
    const rightValue = right[key];
    if (Array.isArray(leftValue) || Array.isArray(rightValue)) {
      if (!sameNumberArray(leftValue, rightValue)) return false;
      continue;
    }
    if (leftValue !== rightValue) return false;
  }
  return true;
}

function sameNumberArray(left = [], right = []) {
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
  return left.every((value, index) => Number(value) === Number(right[index]));
}

function applyClimatePatchViaApi(state, documentRef, patch = {}, options = {}) {
  if (!state.map) throw new Error("当前没有可更新气候的地图");
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw new Error("气候配置 patch 必须是对象");
  const normalizedPatch = normalizeClimateApiPatch(patch, state.options);
  const currentClimate = climateOptionSnapshot(state.options);
  const nextOptions = normalizeOptions({...state.options, ...normalizedPatch});
  const nextClimate = climateOptionSnapshot(nextOptions);
  const changed = !sameClimateOptions(currentClimate, nextClimate);
  syncClimateInputs(documentRef, nextOptions);
  if (!changed && options.force !== true) return climateApiUpdateResult(state, false);
  return measureHealthOperation(state, "apply-climate", {keys: Object.keys(normalizedPatch)}, () => applyClimateOptions(state, documentRef, nextOptions, changed, options));
}

function setClimateLatitudeViaApi(state, documentRef, value, options = {}) {
  return applyClimatePatchViaApi(state, documentRef, normalizeClimateLatitudeApiValue(value), options);
}

function setClimateWindViaApi(state, documentRef, index, direction, options = {}) {
  const band = Number.parseInt(index, 10);
  if (!Number.isInteger(band) || band < 0 || band > 5) throw new Error("风带 index 必须是 0 到 5 的整数");
  const winds = normalizeWindProfile(state.options?.winds);
  winds[band] = normalizeWindDirectionApiValue(direction);
  return applyClimatePatchViaApi(state, documentRef, {atmosphereDirection: "customBands", winds}, options);
}

function inspectClimateDownstreamRebuildViaApi(state, options = {}) {
  assertMapAvailable(state);
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("气候下游重算预检参数必须是对象");
  return inspectClimateDownstreamRebuild(state.map, {
    systems: options.systems || options.selectedSystems || [],
    seed: options.seed
  });
}

async function applyClimateDownstreamRebuildViaApi(state, documentRef, options = {}, operationContext) {
  assertMapAvailable(state);
  if (options?.confirm !== true) throw new Error("气候下游重算会改写多个地图派生系统，需要显式传入 {confirm: true}");
  const map = state.map;
  const before = regenerationApiSummary(map);
  const systems = options.systems || options.selectedSystems || [];
  const preview = inspectClimateDownstreamRebuild(map, {systems, seed: options.seed});
  const constraintBundle = captureRegenerationConstraintBundle(map, {closure: ["world"]});
  const renderLayers = [...RENDER_PREPARATION_LAYERS];
  try {
    const response = await executeWorkerMapMutation(state, documentRef, {
      task: CLIMATE_DOWNSTREAM_WORKER_TASK,
      targetKind: "climate-downstream",
      userLabel: "气候下游内容",
      payload: {systems, seed: options.seed},
      renderLayers,
      effects: {
        ...REGENERATION_TRANSACTION_EFFECTS,
        affected: preview.selectedSystems.map(id => ({kind: "system", id}))
      },
      assertOutput: ({binding, renderBinding, output}) => validateFoundationWorkerOutput({task: CLIMATE_DOWNSTREAM_WORKER_TASK, binding, renderBinding, output}),
      createCommand: ({output, result, effects}) => createWorkerRegenerationPatchCommand(state.map, {
        patch: output.patch,
        policy: getClimateDownstreamPatchPolicy(result.steps.filter(step => step.executed !== false).map(step => step.system)),
        label: "气候下游重算",
        historyDomain: "climate-downstream",
        effects,
        result,
        workerHistory: {
          task: REGENERATION_WORKER_TASK,
          kind: "climate-downstream",
          label: "气候下游重算",
          renderLayers,
          refresh: output.refresh
        },
        restoreLockedSnapshots: currentMap => restoreExplicitLockedSocialSnapshots(currentMap, constraintBundle),
        affectedFactory: () => preview.selectedSystems.map(id => ({kind: "system", id}))
      }),
      assertCommitted: () => constraintBundle.assertDomain(state.map, "world", "after"),
      afterUiRefresh: () => {
        updateClimatePanel(state);
        setFileOperationStatus(documentRef, "已完成气候下游内容重算。");
      }
    }, operationContext);
    if (!response.executed) {
      return {
        executed: false,
        preview: response.preview || preview,
        before,
        after: before,
        history: state.editHistory.getStats(),
        effects: [],
        worker: response.worker
      };
    }
    return {
      ...response,
      before,
      after: regenerationApiSummary(map),
      history: state.editHistory.getStats(),
      effects: ["map-derived", "renderer", "runtime-panel", "object-panels", "object-index"]
    };
  } catch (error) {
    setFileOperationStatus(documentRef, "气候下游重算失败，当前地图未应用本次更改。");
    throw error;
  }
}

function renameOceanCurrentViaApi(state, documentRef, currentId, name) {
  assertMapAvailable(state);
  const result = executeEditCommand(state, documentRef, createRenameOceanCurrentCommand(currentId, name), {
    context: {map: state.map},
    status: command => `已将洋流重命名为“${command.getResult?.().name || name}”。`,
    noopStatus: "洋流名称没有变化：名称不能为空，或新名称与当前名称相同。",
    throwOnError: false
  });
  updateOceanCurrentPanel(state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

async function regenerateOceanCurrentsViaApi(state, documentRef, options = {}, operationContext = null) {
  assertMapAvailable(state);
  if (!options || typeof options !== "object" || Array.isArray(options)) throw apiActionError("invalid_argument", "洋流重生成参数必须是对象");
  const result = await regenerateMapAttributeViaWorker(state, documentRef, "ocean-current", {
    confirm: true,
    seed: options.seed
  }, operationContext);
  updateOceanCurrentPanel(state);
  updateEditingInteractionLock(state, documentRef);
  setFileOperationStatus(documentRef, result.executed ? `已重新计算 ${result.currents || 0} 条洋流。` : "当前洋流无需重新计算。");
  return result;
}

async function applyOceanCurrentWorldRebuildViaAction(state, documentRef, options = {}, operationContext) {
  assertMapAvailable(state);
  if (options.confirm !== true) throw new Error("完整洋流世界重算会改写全部派生数据，需要显式传入 {confirm: true}");
  const map = state.map;
  const identity = snapshotOceanCurrentWorldIdentity(map);
  const seafloorPlan = options.seafloorPlan || null;
  const constraintBundle = captureWorldLockVerifier(map);
  const renderLayers = [...RENDER_PREPARATION_LAYERS];
  const label = seafloorPlan ? "重设海底并重算洋流世界" : "重算洋流与世界派生";
  try {
    const result = await executeWorkerMapMutation(state, documentRef, {
      task: OCEAN_CURRENT_WORLD_WORKER_TASK,
      targetKind: "ocean-current-world",
      userLabel: "洋流与世界内容",
      payload: {seed: options.seed, seafloorPlan, faultAt: options.faultAt},
      renderLayers,
      effects: {
        ...REGENERATION_TRANSACTION_EFFECTS,
        affected: OCEAN_CURRENT_WORLD_REBUILD_ORDER.map(id => ({kind: "system", id}))
      },
      assertOutput: ({binding, renderBinding, output}) => {
        validateFoundationWorkerOutput({task: OCEAN_CURRENT_WORLD_WORKER_TASK, binding, renderBinding, output});
      },
      createCommand: ({output, result, effects}) => attachRegenerationReplacementWorkerHistory(
        createMapReplacementCommand({
          replacementMap: output.replacementMap,
          label,
          historyDomain: "ocean-current-world",
          effects,
          result,
          afterSwap: currentMap => {
            restoreExplicitLockedSocialSnapshots(currentMap, constraintBundle);
            state.options = currentMap.options;
          }
        }),
        {
          task: REGENERATION_WORKER_TASK,
          kind: "ocean-current-world",
          label,
          replacement: true,
          renderLayers,
          refresh: output.refresh
        }
      ),
      assertCommitted: () => {
        assertOceanCurrentWorldIdentity(state.map, identity);
        constraintBundle.assertDomain(state.map, "world", "after");
      },
      afterUiRefresh: () => updateOceanCurrentPanel(state)
    }, operationContext);
    if (result.executed) {
      const message = seafloorPlan ? "已重设海底并完成整链世界重算。" : "已完成洋流、气候与整链世界重算。";
      const warning = worldConflictSummary(result.mergeDiagnostics);
      setFileOperationStatus(documentRef, message + warning);
      if (warning) showMapToast(documentRef, warning + "请在洋流管理中查看。", 6000);
    }
    return result;
  } catch (error) {
    setFileOperationStatus(documentRef, "洋流与世界重算失败，当前地图未应用本次更改。");
    throw error;
  }
}

function normalizeClimateApiPatch(patch, currentOptions = {}) {
  const next = {};
  for (const key of CLIMATE_OPTION_KEYS) {
    if (Object.prototype.hasOwnProperty.call(patch, key)) next[key] = patch[key];
  }
  if (Object.prototype.hasOwnProperty.call(next, "climateLatitudeMode")) next.climateLatitudeMode = normalizeClimateLatitudeModeForApi(next.climateLatitudeMode);
  if (Object.prototype.hasOwnProperty.call(next, "atmosphereDirection")) next.atmosphereDirection = normalizeAtmosphereDirectionForApi(next.atmosphereDirection);
  if (Object.prototype.hasOwnProperty.call(patch, "latitude")) Object.assign(next, normalizeClimateLatitudeApiValue(patch.latitude));
  if (Object.prototype.hasOwnProperty.call(patch, "latitudeMode")) next.climateLatitudeMode = normalizeClimateLatitudeModeForApi(patch.latitudeMode);
  if (Object.prototype.hasOwnProperty.call(patch, "mode")) next.climateLatitudeMode = normalizeClimateLatitudeModeForApi(patch.mode);
  assignNumberPatch(next, patch, "climateLatitudeCenter", "latitudeCenter");
  assignNumberPatch(next, patch, "climateLatitudeCenter", "center");
  assignNumberPatch(next, patch, "climateLatitudeSpan", "latitudeSpan");
  assignNumberPatch(next, patch, "climateLatitudeSpan", "span");
  assignNumberPatch(next, patch, "climateLatitudeRangePercent", "latitudeRangePercent");
  assignNumberPatch(next, patch, "climateLatitudeRangePercent", "latitudeRange");
  assignNumberPatch(next, patch, "climateMapSizePercent", "mapSizePercent");
  assignNumberPatch(next, patch, "climateLongitudeRangePercent", "longitudeRangePercent");
  assignNumberPatch(next, patch, "climateLongitudeRangePercent", "longitudeRange");
  if (Object.prototype.hasOwnProperty.call(patch, "temperature")) Object.assign(next, normalizeTemperatureApiPatch(patch.temperature));
  assignNumberPatch(next, patch, "temperatureEquator", "equator");
  assignNumberPatch(next, patch, "temperatureNorthPole", "northPole");
  assignNumberPatch(next, patch, "temperatureSouthPole", "southPole");
  assignNumberPatch(next, patch, "precipitation", "precipitation");
  if (Object.prototype.hasOwnProperty.call(patch, "atmosphere")) Object.assign(next, normalizeAtmosphereApiPatch(patch.atmosphere));
  if (Object.prototype.hasOwnProperty.call(patch, "atmosphereDirection")) next.atmosphereDirection = normalizeAtmosphereDirectionForApi(patch.atmosphereDirection);
  if (Object.prototype.hasOwnProperty.call(patch, "windProfile")) next.winds = normalizeWindProfile(patch.windProfile);
  if (Object.prototype.hasOwnProperty.call(patch, "winds")) next.winds = normalizeWindProfile(patch.winds);
  if (next.climateLatitudeCenter !== undefined && next.climateLatitudeMode === undefined) next.climateLatitudeMode = "custom";
  if (next.winds !== undefined && next.atmosphereDirection === undefined) next.atmosphereDirection = "customBands";
  if (next.climateLatitudeRangePercent !== undefined && next.climateMapSizePercent === undefined) next.climateMapSizePercent = next.climateLatitudeRangePercent;
  if (Object.keys(next).length === 0) return climateOptionSnapshot(currentOptions);
  return next;
}

function normalizeClimateLatitudeApiValue(value) {
  if (typeof value === "number" || typeof value === "bigint" || numericString(value)) {
    return {climateLatitudeMode: "custom", climateLatitudeCenter: normalizeApiNumber(value, "纬度中心")};
  }
  if (typeof value === "string") return {climateLatitudeMode: normalizeClimateLatitudeModeForApi(value)};
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("纬度参数必须是数字、预设名称或对象");
  const patch = {};
  if (Object.prototype.hasOwnProperty.call(value, "mode")) patch.climateLatitudeMode = normalizeClimateLatitudeModeForApi(value.mode);
  if (Object.prototype.hasOwnProperty.call(value, "climateLatitudeMode")) patch.climateLatitudeMode = normalizeClimateLatitudeModeForApi(value.climateLatitudeMode);
  assignNumberPatch(patch, value, "climateLatitudeCenter", "center");
  assignNumberPatch(patch, value, "climateLatitudeCenter", "latitudeCenter");
  assignNumberPatch(patch, value, "climateLatitudeSpan", "span");
  assignNumberPatch(patch, value, "climateLatitudeSpan", "latitudeSpan");
  assignNumberPatch(patch, value, "climateLatitudeRangePercent", "range");
  assignNumberPatch(patch, value, "climateLatitudeRangePercent", "latitudeRange");
  assignNumberPatch(patch, value, "climateLatitudeRangePercent", "latitudeRangePercent");
  assignNumberPatch(patch, value, "climateLongitudeRangePercent", "longitudeRange");
  assignNumberPatch(patch, value, "climateLongitudeRangePercent", "longitudeRangePercent");
  if (patch.climateLatitudeCenter !== undefined && patch.climateLatitudeMode === undefined) patch.climateLatitudeMode = "custom";
  if (Object.keys(patch).length === 0) throw new Error("纬度对象缺少 mode、center 或 range 字段");
  return patch;
}

function normalizeTemperatureApiPatch(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("温度参数必须是对象");
  const patch = {};
  assignNumberPatch(patch, value, "temperatureEquator", "equator");
  assignNumberPatch(patch, value, "temperatureEquator", "temperatureEquator");
  assignNumberPatch(patch, value, "temperatureNorthPole", "northPole");
  assignNumberPatch(patch, value, "temperatureNorthPole", "temperatureNorthPole");
  assignNumberPatch(patch, value, "temperatureSouthPole", "southPole");
  assignNumberPatch(patch, value, "temperatureSouthPole", "temperatureSouthPole");
  if (Object.keys(patch).length === 0) throw new Error("温度对象缺少 equator、northPole 或 southPole 字段");
  return patch;
}

function normalizeAtmosphereApiPatch(value) {
  if (typeof value === "string") return {atmosphereDirection: normalizeAtmosphereDirectionForApi(value)};
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("大气参数必须是方向名称或对象");
  const patch = {};
  if (Object.prototype.hasOwnProperty.call(value, "direction")) patch.atmosphereDirection = normalizeAtmosphereDirectionForApi(value.direction);
  if (Object.prototype.hasOwnProperty.call(value, "atmosphereDirection")) patch.atmosphereDirection = normalizeAtmosphereDirectionForApi(value.atmosphereDirection);
  if (Object.prototype.hasOwnProperty.call(value, "winds")) patch.winds = normalizeWindProfile(value.winds);
  if (Object.prototype.hasOwnProperty.call(value, "windProfile")) patch.winds = normalizeWindProfile(value.windProfile);
  if (patch.winds !== undefined && patch.atmosphereDirection === undefined) patch.atmosphereDirection = "customBands";
  if (Object.keys(patch).length === 0) throw new Error("大气对象缺少 direction 或 winds 字段");
  return patch;
}

function normalizeClimateLatitudeModeForApi(value) {
  const normalized = normalizeClimateLatitudeMode(value);
  if (typeof value !== "string" || normalized !== value) throw new Error(`未知纬度模式：${value}`);
  return normalized;
}

function normalizeAtmosphereDirectionForApi(value) {
  const normalized = normalizeAtmosphereDirection(value);
  if (typeof value !== "string" || normalized !== value) throw new Error(`未知大气方向：${value}`);
  return normalized;
}

function normalizeWindDirectionApiValue(value) {
  if (typeof value === "number" || typeof value === "bigint" || numericString(value)) {
    const angle = Math.round(normalizeApiNumber(value, "风向角度"));
    return ((angle % 360) + 360) % 360;
  }
  const aliases = {
    ne: "northeast",
    se: "southeast",
    nw: "northwest",
    sw: "southwest",
    northeast: "northeast",
    southeast: "southeast",
    northwest: "northwest",
    southwest: "southwest"
  };
  const key = aliases[String(value || "").trim().toLowerCase()];
  if (!key) throw new Error(`未知风带方向：${value}`);
  return windAngleFromDirection(key);
}

function assignNumberPatch(target, source, targetKey, sourceKey) {
  if (!Object.prototype.hasOwnProperty.call(source, sourceKey)) return;
  target[targetKey] = normalizeApiNumber(source[sourceKey], sourceKey);
}

function normalizeApiNumber(value, name) {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new Error(`${name} 必须是有效数字`);
  return number;
}

function numericString(value) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed !== "" && Number.isFinite(Number(trimmed));
}

function applyClimateControls(state, documentRef, applyAction = state.runtimeActions?.climate?.apply) {
  if (!state.map) return;
  const options = normalizeOptions(readOptionsFromPanel(documentRef, state.options));
  if (typeof applyAction !== "function") throw new Error("气候 action 尚未初始化");
  return applyAction(climateOptionSnapshot(options), {force: true});
}

function applyClimateOptions(state, documentRef, options, changed = true, applyOptions = {}) {
  state.options = options;
  state.map.options = options;
  const preservedPopulation = applyOptions.preservePopulation === true ? captureClimatePopulation(state.map) : null;
  const climate = buildClimate(state.map.grid, state.map.features, options, createRandom(options.seed));
  const biomes = defineBiomesAndPopulation(state.map.grid, state.map.pack, state.map.options);
  if (preservedPopulation) restoreClimatePopulation(state.map, preservedPopulation);
  markDerivedFresh(state.map, ["biomes"]);
  climate.biomes = biomes.biomes;
  climate.metadata.biomeCounts = biomes.metadata.biomeCounts;
  state.map.climate = climate;
  state.map.mapCoordinates = climate.mapCoordinates;
  state.map.summary = createGenerationSummary(options, state.map.grid, state.map.features, climate, state.map.society, state.map.politics, state.map.settlements, state.map.markers, state.map.pack, state.map.rivers, state.map.layers, state.map.military, state.map.zones, state.map.economy, state.map.diplomacy);
  if (state.map.metadata) state.map.metadata.checksum = state.map.summary.checksum;
  markDerivedStale(state.map, CLIMATE_DERIVED_STALE_SYSTEMS);

  refreshAfterEdit(state, {
    climateAttributes: true,
    render: "draw",
    selection: "none",
    runtimeStats: true,
    pickPanel: true,
    derived: ["cell-colors", "point-layers", "object-panels"],
    affected: objectAffected("climate", "live")
  });
  updateCulturePanel(state);
  updateReligionPanel(state);
  updateCityPanel(state);
  updateStatePanel(state);
  updateGovernmentPanel(state);
  updateProvincePanel(state);
  state.mapRevision?.advance();
  return {...climateApiUpdateResult(state, changed), populationPreserved: Boolean(preservedPopulation)};
}

function climateApiUpdateResult(state, changed) {
  const climate = state.map?.climate || {};
  const metadata = climate.metadata || {};
  return {
    changed,
    checksum: state.map?.metadata?.checksum || state.map?.summary?.checksum || "",
    options: climateOptionSnapshot(state.options),
    climate: {
      temperatureMin: metadata.temperatureMin ?? null,
      temperatureMax: metadata.temperatureMax ?? null,
      precipitationMin: metadata.precipitationMin ?? null,
      precipitationMax: metadata.precipitationMax ?? null,
      latitudeMode: metadata.latitudeMode || "",
      latitudeLabel: metadata.latitudeLabel || "",
      atmosphereDirection: metadata.atmosphereDirection || state.options?.atmosphereDirection || "",
      atmosphereLabel: metadata.atmosphereLabel || "",
      biomeCounts: {...(metadata.biomeCounts || {})}
    },
    derivedStale: [...(state.map?.metadata?.derivedStale?.systems || [])],
    effects: ["map-climate", "derived-stale", "renderer", "runtime-panel", "pick-panel", "object-panels"]
  };
}

function locateObject(state, object, documentRef, locateOptions = {}) {
  const located = object?.kind === OBJECT_KIND.MEASUREMENT
    ? locateMeasurementBounds(state, object, locateOptions)
    : object ? state.renderer.locateObject(object, locateOptions) : false;
  if (located) {
    state.selectionStore.setSelection({object});
  }
  refreshRuntimeAndPickPanels(documentRef, state);
  return located;
}

function renameSelectedObjectFromNamebase(state, documentRef, object) {
  const target = namebaseRenameTargetForObject(object);
  if (!target || !Number.isInteger(target.id) || target.id < (target.kind === OBJECT_KIND.STATE ? 1 : 0)) return "此对象没有可更换的名称。";
  const label = `按名称库重命名选中${selectedNamebaseTargetLabel(target)}`;
  const command = createNamebaseRenameObjectsCommand(target.kind, [target.id], {label, drawSeed: createRandomSeed()});
  const noChange = "这次没有抽到不同的名称。";
  const errorMessage = "换名失败，请稍后重试。";
  if (state.workerAtomicCommitGuard) return "地图正在更新，请稍后再试。";
  const execution = executeEditCommand(state, documentRef, command, {
    noopStatus: noChange,
    errorStatus: errorMessage,
    throwOnError: false,
    status: `已${label}。`
  });
  if (execution.executed) updateEditingInteractionLock(state, documentRef);
  return execution.error ? errorMessage : execution.executed ? "" : noChange;
}

function namebaseRenameTargetForObject(object) {
  if (!object?.kind) return null;
  if (object.kind === OBJECT_KIND.LABEL && object.targetKind === LABEL_TARGET_KIND.CITY) {
    return {kind: OBJECT_KIND.CITY, id: Number(object.targetId ?? object.id)};
  }
  if (object.kind === OBJECT_KIND.LABEL && object.targetKind === LABEL_TARGET_KIND.STATE) {
    return {kind: OBJECT_KIND.STATE, id: Number(object.targetId ?? object.id)};
  }
  if (object.kind === OBJECT_KIND.CITY || object.kind === OBJECT_KIND.STATE || object.kind === OBJECT_KIND.RIVER || object.kind === OBJECT_KIND.LAKE) {
    return {kind: object.kind, id: Number(object.id)};
  }
  return null;
}

function selectedNamebaseTargetLabel(target) {
  if (target.kind === OBJECT_KIND.STATE) return "国家";
  if (target.kind === OBJECT_KIND.CITY) return "城市";
  if (target.kind === OBJECT_KIND.RIVER) return "河流";
  if (target.kind === OBJECT_KIND.LAKE) return "湖泊";
  return "对象";
}

const SELECTION_PANEL_HANDLERS = Object.freeze({
  [OBJECT_KIND.STATE]: (state, selection, editingObject, context) => {
    const governmentOpen = Boolean(state.panels.government?.isOpen?.());
    if (governmentOpen && context.sourcePanelId !== "government-panel") {
      state.panels.government.setSelectedStateId(selection.object.id);
      updateGovernmentPanel(state);
    }
    if (context.sourcePanelId === "government-panel" && state.panels.state?.isOpen?.()) {
      state.panels.state.setTargetStateId(selection.object.id);
      updateStatePanel(state);
    }
    const handled = routeSelectionToPanel(state, selection, context, {
      panel: state.panels.state,
      prepare: () => state.panels.state.setTargetStateId(selection.object.id),
      update: () => updateStatePanel(state)
    });
    return handled || governmentOpen;
  },
  [OBJECT_KIND.CITY]: (state, selection, editingObject, context) => {
    return routeSelectionToPanel(state, selection, context, {
      panel: state.panels.city,
      prepare: () => state.panels.city.setSelectedCityId(selection.object.id),
      update: () => state.panels.city.updateRelocationContext(state.map, state.selection, state.editHistory.getStats())
    });
  },
  [OBJECT_KIND.PROVINCE]: (state, selection, editingObject, context) => {
    return routeSelectionToPanel(state, selection, context, {
      panel: state.panels.province,
      prepare: () => state.panels.province.setSelectedProvinceId(selection.object.id),
      update: () => updateProvincePanel(state)
    });
  },
  [OBJECT_KIND.CULTURE]: (state, selection, editingObject, context) => {
    return routeSelectionToPanel(state, selection, context, {
      panel: state.panels.culture,
      prepare: () => state.panels.culture.setSelectedCultureId(selection.object.id),
      update: () => updateCulturePanel(state)
    });
  },
  [OBJECT_KIND.RELIGION]: (state, selection, editingObject, context) => {
    return routeSelectionToPanel(state, selection, context, {
      panel: state.panels.religion,
      prepare: () => state.panels.religion.setSelectedReligionId(selection.object.id),
      update: () => updateReligionPanel(state)
    });
  },
  [OBJECT_KIND.RIVER]: (state, selection, editingObject, context) => {
    if (context.suppressNextRiverPanelOpen) {
      context.clearRiverSuppressor();
      return true;
    }
    return routeSelectionToPanel(state, selection, context, {
      panel: state.panels.river,
      update: () => updateRiverPanel(state)
    });
  },
  [OBJECT_KIND.LAKE]: (state, selection, editingObject, context) => {
    return routeSelectionToPanel(state, selection, context, {
      panel: state.panels.lake,
      update: () => updateLakePanel(state)
    });
  },
  [OBJECT_KIND.ZONE]: (state, selection, editingObject, context) => {
    return routeSelectionToPanel(state, selection, context, {
      panel: state.panels.zone,
      prepare: () => state.panels.zone.setSelection(selection),
      update: () => updateZonePanel(state)
    });
  },
  [OBJECT_KIND.ROUTE]: (state, selection, editingObject, context) => {
    return routeSelectionToPanel(state, selection, context, {
      panel: state.panels.route,
      prepare: () => state.panels.route.setSelectedRouteId(selection.object.id),
      update: () => updateRoutePanel(state)
    });
  },
  [OBJECT_KIND.TRADE_FLOW]: (state, selection, editingObject, context) => {
    return routeSelectionToPanel(state, selection, context, {
      panel: state.panels.economy,
      prepare: () => state.panels.economy.setSelectedDealId?.(selection.object.id),
      update: () => updateEconomyPanel(state)
    });
  },
  [OBJECT_KIND.DIPLOMACY_RELATION]: (state, selection, editingObject, context) => {
    return routeSelectionToPanel(state, selection, context, {
      panel: state.panels.diplomacy,
      prepare: () => state.panels.diplomacy?.setRelation?.(selection.object.subjectId, selection.object.objectId),
      update: () => updateDiplomacyPanel(state)
    });
  },
  [OBJECT_KIND.MARKER]: (state, selection, editingObject, context) => {
    return routeSelectionToPanel(state, selection, context, {
      panel: state.panels.marker,
      prepare: () => state.panels.marker.setSelectedMarkerId(selection.object.id),
      update: () => updateMarkerPanel(state)
    });
  },
  [OBJECT_KIND.LABEL]: (state, selection, editingObject, context) => {
    return routeSelectionToPanel(state, selection, context, {
      panel: state.panels.labelNaming,
      prepare: () => state.panels.labelNaming.setSelectedLabelKey(labelKeyForObject(selection.object)),
      update: () => updateLabelNamingPanel(state)
    });
  },
  [OBJECT_KIND.NOTE]: (state, selection, editingObject, context) => {
    return routeSelectionToPanel(state, selection, context, {
      panel: state.panels.notes,
      prepare: () => state.panels.notes.setSelectedNoteId(selection.object.noteId),
      update: () => updateNotesPanel(state)
    });
  },
  [OBJECT_KIND.MEASUREMENT]: (state, selection, editingObject, context) => {
    return routeSelectionToPanel(state, selection, context, {
      panel: state.panels.measurement,
      prepare: () => state.panels.measurement?.setSelectedMeasurementId?.(selection.object.id),
      update: () => updateMeasurementPanel(state)
    });
  },
  [OBJECT_KIND.MILITARY]: (state, selection, editingObject, context) => {
    return routeSelectionToPanel(state, selection, context, {
      panel: state.panels.military,
      prepare: () => state.panels.military.setSelectedRegimentId(selection.object.id),
      update: () => updateMilitaryPanel(state)
    });
  },
  [OBJECT_KIND.FEATURE]: (state, selection, editingObject, context) => {
    return routeSelectionToPanel(state, selection, context, {
      panel: state.panels.feature,
      prepare: () => state.panels.feature.setSelectedFeatureId(selection.object.id),
      update: () => updateFeaturePanel(state)
    });
  },
  [OBJECT_KIND.OCEAN_CURRENT]: (state, selection, editingObject, context) => {
    return routeSelectionToPanel(state, selection, context, {
      panel: state.panels.oceanCurrent,
      prepare: () => state.panels.oceanCurrent.setSelectedId(selection.object.id),
      update: () => updateOceanCurrentPanel(state)
    });
  },
  [OBJECT_KIND.ECONOMY_MARKET]: (state, selection, editingObject, context) => {
    return routeSelectionToPanel(state, selection, context, {
      panel: state.panels.economy,
      prepare: () => state.panels.economy.setSelectedMarketId(selection.object.id),
      update: () => updateEconomyPanel(state)
    });
  }
});

function routeSelectionToPanel(state, selection, context, {panel, prepare = null, update = null}) {
  const binding = SELECTION_PANEL_BINDINGS[selection.object.kind];
  const route = decideSelectionPanelRoute({
    binding,
    sourcePanelId: context?.sourcePanelId || null,
    replayed: context?.replayed,
    panelOpen: Boolean(panel?.isOpen?.())
  });
  if (route === SELECTION_PANEL_ROUTE.OBJECT_DETAILS) return false;
  if (route === SELECTION_PANEL_ROUTE.SOURCE_PANEL) return true;
  prepare?.();
  update?.();
  return true;
}

function openSelectionAwarePanelForState(state, {kind = null, beforeOpen = null, open, afterOpen = null} = {}) {
  const object = kind && state.selection?.object?.kind === kind ? state.selection.object : null;
  if (object) beforeOpen?.(object);
  open?.(object);
  if (object) afterOpen?.(object);
  return object;
}

function openObjectEditorFromDetails(state, documentRef, object) {
  const resolved = resolveObject(state.map, object) || object;
  const history = state.editHistory.getStats();
  state.panels.objectDetails?.show(null);

  if (resolved.kind === OBJECT_KIND.ROUTE) {
    state.panels.route?.setSelectedRouteId(resolved.id);
    state.panels.route?.open(state.map, state.selection, history);
    state.panels.route?.startEditing?.(resolved.id);
    return true;
  }
  if (resolved.kind === OBJECT_KIND.RIVER) {
    state.panels.river?.setSelection({object: resolved}, null);
    state.panels.river?.open(state.map, state.selection, history, null);
    return true;
  }

  const openers = {
    [OBJECT_KIND.STATE]: () => {
      state.panels.state.setTargetStateId(resolved.id);
      state.panels.state.open(state.map, history);
      activateCanvasToolTheme(state, documentRef, "states");
    },
    [OBJECT_KIND.PROVINCE]: () => {
      state.panels.province?.setSelectedProvinceId(resolved.id);
      state.panels.province?.open(state.map, state.selection, history);
    },
    [OBJECT_KIND.CULTURE]: () => {
      state.panels.culture?.setSelectedCultureId(resolved.id);
      state.panels.culture?.open(state.map, state.selection, history);
    },
    [OBJECT_KIND.RELIGION]: () => {
      state.panels.religion?.setSelectedReligionId(resolved.id);
      state.panels.religion?.open(state.map, state.selection, history);
    },
    [OBJECT_KIND.ZONE]: () => {
      state.panels.zone?.setSelection(state.selection);
      state.panels.zone?.open(state.map, state.selection, history);
    },
    [OBJECT_KIND.MARKER]: () => {
      state.panels.marker?.setSelectedMarkerId(resolved.id);
      state.panels.marker?.open(state.map, state.selection, history);
    },
    [OBJECT_KIND.NOTE]: () => {
      state.panels.notes?.setSelectedNoteId(resolved.noteId ?? resolved.id);
      state.panels.notes?.open(state.map, state.selection, history);
    },
    [OBJECT_KIND.MEASUREMENT]: () => {
      state.panels.measurement?.open(state.map, history);
      startMeasurementObjectEdit(state, resolved, documentRef);
    },
    [OBJECT_KIND.MILITARY]: () => {
      state.panels.military?.setSelectedRegimentId(resolved.id);
      state.panels.military?.open(state.map, state.selection, history);
    },
    [OBJECT_KIND.FEATURE]: () => {
      state.panels.feature?.setSelectedFeatureId(resolved.id);
      state.panels.feature?.open(state.map, history);
    },
    [OBJECT_KIND.OCEAN_CURRENT]: () => {
      state.panels.oceanCurrent?.setSelectedId(resolved.id);
      state.panels.oceanCurrent?.open(state.map, history);
    },
    [OBJECT_KIND.ECONOMY_MARKET]: () => {
      state.panels.economy?.open(state.map, state.selection, history);
      state.panels.economy?.setSelectedMarketId?.(resolved.id);
    },
    [OBJECT_KIND.DIPLOMACY_RELATION]: () => {
      state.panels.diplomacy?.setRelation?.(resolved.subjectId, resolved.objectId);
      state.panels.diplomacy?.open(state.map, state.selection, history);
    },
    [OBJECT_KIND.LABEL]: () => {
      state.panels.labelNaming?.setSelectedLabelKey(labelKeyForObject(resolved));
      state.panels.labelNaming?.open(state.map, state.selection, history);
    }
  };
  const open = openers[resolved.kind];
  if (!open) return false;
  open();
  return true;
}

function locateObjectFromDetails(state, documentRef, object, locateAndSelectObject) {
  const resolved = resolveObject(state.map, object) || object;
  if (resolved.kind === OBJECT_KIND.MEASUREMENT) return locateMeasurement(state, resolved, documentRef);
  if (resolved.kind === OBJECT_KIND.OCEAN_CURRENT) {
    const current = (state.map?.oceanCurrents?.currents || []).find(item => String(item?.id) === String(resolved.id)) || resolved;
    return locateAndSelectObject(null, resolved, {locate: () => {
      const bounds = oceanCurrentBounds(current);
      return bounds ? state.renderer.locateBounds(bounds, {status: `ocean-current ${resolved.id}`}) : false;
    }});
  }
  return locateAndSelectObject(null, resolved);
}

function wrapControlPanelChildOpeners(handlers, panelManager) {
  for (const name of CONTROL_PANEL_CHILD_OPEN_HANDLERS) {
    const open = handlers[name];
    if (typeof open !== "function") continue;
    handlers[name] = event => {
      const sourcePanelId = event?.currentTarget?.closest?.(".floating-panel")?.dataset?.panelId || null;
      const launchGeometry = sourcePanelId === "generation-panel" ? captureControlPanelLaunchGeometry(event.currentTarget.ownerDocument, event.currentTarget) : null;
      return panelManager.withLaunchGeometry(launchGeometry, () => open(event));
    };
  }
}

// 领域写入与图层安装之间切换选中对象会使正在安装的标签、拾取失效，连带撤回已执行的命令。
// 只排队玩家的最后一次选择，事务自身的 selection.refresh 仍须同步校验。
function queueSelectionDuringCommit(state, selection, sourcePanelId = null) {
  if (!state.workerAtomicCommitGuard) return false;
  state.pendingCommitSelection = {map: state.map, selection, sourcePanelId};
  return true;
}

function applyPendingCommitSelection(state) {
  const pending = state.pendingCommitSelection;
  if (!pending) return;
  state.pendingCommitSelection = null;
  if (pending.map !== state.map) return;
  const {selection, sourcePanelId} = pending;
  try {
    // 使用最终地图重新解析对象，避免恢复已经失效的行或编辑目标。
    if (selection?.object && !resolveObject(state.map, selection.object)) return;
    state.selectionStore.setSelection(selection, sourcePanelId ? {sourcePanelId, replayed: true} : null);
  } catch (error) {
    state.healthMonitor?.record?.("selection-replay-failed", {message: error?.message || String(error)}, "error");
  }
}

function handleSelectionPanel(state, selection, editingObject, context) {
  const object = selection?.object;
  if (!object?.kind) return false;
  if (object.kind === OBJECT_KIND.STATE && shouldSwitchDiplomacySubjectForSelection(state)) {
    setDiplomacyThemeSubject(state, context.documentRef, object.id);
    if (state.panels.state?.isOpen?.() && context.sourcePanelId !== "state-panel") {
      state.panels.state.setTargetStateId(object.id);
      updateStatePanel(state);
    }
    if (state.panels.government?.isOpen?.() && context.sourcePanelId !== "government-panel") {
      state.panels.government.setSelectedStateId(object.id);
      updateGovernmentPanel(state);
    }
    return true;
  }
  return SELECTION_PANEL_HANDLERS[object.kind]?.(state, selection, editingObject, context) || false;
}

function refreshAfterEdit(state, commandOrEffects, binding = null) {
  if (commandOrEffects?.domain === "culture-related-names") {
    const selected = namebaseRenameTargetForObject(state.selection?.object) || state.selection?.object;
    if (selected && commandOrEffects.effects.affected.some(target => target.kind === selected.kind && target.id === Number(selected.id))) {
      state.editRefreshScheduler.run({...commandOrEffects, effects: {...commandOrEffects.effects, selection: "refresh"}}, {binding});
      return;
    }
  }
  state.editRefreshScheduler.run(commandOrEffects, {binding});
}

function refreshAfterBrushEdit(state, command) {
  // 笔迹先呈现；面板与拾取用已提交的最新地图统一刷新，避免在松手这一帧重复排版。
  const effects = command.effects;
  state.editRefreshScheduler.run({...effects, render: "none", selection: "none", runtimeStats: false, pickPanel: false});
  if (effects.render === "draw") state.renderer.draw({updateOverlay: false, checkGlError: false});
  const map = state.map;
  const view = state.renderer.canvas.ownerDocument.defaultView;
  if (state.pendingBrushPanelMap === map) {
    state.pendingProvinceBrushOnly &&= command.domain === "province";
    return;
  }
  state.pendingBrushPanelMap = map;
  state.pendingProvinceBrushOnly = command.domain === "province";
  function refreshIdleBrushPanels() {
    if (state.pendingBrushPanelMap !== map) return;
    if (state.map === map && [state.cultureEdit, state.religionEdit, state.biomeEdit, state.suitabilityEdit,
      state.heightEdit, state.stateEdit, state.provinceEdit].some(edit => edit?.activeStroke)) {
      view.setTimeout(refreshIdleBrushPanels, 32);
      return;
    }
    state.pendingBrushPanelMap = null;
    if (state.map !== map) return;
    state.selectionStore.refresh({provinceBrush: state.pendingProvinceBrushOnly});
    refreshPanelsForEdit(state, {derived: ["object-panels"]});
  }
  view.requestAnimationFrame(() => view.setTimeout(refreshIdleBrushPanels, 0));
}

function refreshAfterHeightApiEdit(state, commandOrEffects, binding = null) {
  const effects = commandOrEffects?.effects || commandOrEffects || {};
  state.editRefreshScheduler.run({...effects, runtimeStats: false, pickPanel: false}, {binding});
}

function refreshCityRelocationAfterEdit(state, command) {
  const binding = issueCurrentRetainedRenderBinding(state);
  state.editRefreshScheduler.run(command, {binding});
  const affected = command?.effects?.affected || [];
  const cityIds = affected.filter(item => item?.kind === OBJECT_KIND.CITY).map(item => Number(item.id));
  const routeIds = affected.filter(item => item?.kind === OBJECT_KIND.ROUTE).map(item => Number(item.id));
  state.renderer?.refreshRelocatedCities?.(cityIds, {routeIds, binding});
}

function issueCurrentRetainedRenderBinding(state, {refreshesSurface = false} = {}) {
  if (!state?.map || !state.renderer?.issueRenderResourceBinding || !state.mapRevision?.getCoreSnapshot) return null;
  const source = state.mapRevision.getCoreSnapshot();
  const topologyRevision = refreshesSurface
    ? source.topologyRevision
    : state.renderer.surfaceResourceOwner?.topologyRevision ?? source.topologyRevision;
  return state.renderer.issueRenderResourceBinding({...source, topologyRevision});
}

function deleteSocialObjectFromPanel(state, documentRef, kind, object, createCommand) {
  const label = OBJECT_KIND_LABEL[kind];
  const result = executeEditCommand(state, documentRef, createCommand(object.id), {
    preparePanelRefresh: targetState => {
      const selected = targetState.selectionStore.getSnapshot().selection?.object;
      if (selected?.kind !== kind || selected.id !== object.id) return;
      targetState.selectionStore.clear();
      targetState.renderer.setSelection(null, {draw: false});
    },
    noopStatus: `${label}不存在或已删除。`,
    status: `已删除${label} ${object.name || `#${object.id}`} 并清除相关归属。`,
    errorStatus: `删除${label}失败。`,
    throwOnError: false
  });
  if (result.executed) updateEditingInteractionLock(state, documentRef);
}

function executeDeleteWithPreflight(state, documentRef, {
  kind,
  ids,
  createCommand,
  label,
  options = {},
  confirmation = "native",
  executeOptions = {}
}) {
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("删除参数必须是对象");
  const preview = inspectDeleteImpact(state.map, kind, ids);
  if (!preview.valid) {
    setFileOperationStatus(documentRef, preview.summary);
    return {executed: false, cancelled: false, inspectOnly: Boolean(options.inspectOnly), preview, result: null};
  }
  if (options.inspectOnly === true) {
    return {executed: false, cancelled: false, inspectOnly: true, preview, result: null};
  }
  if (preview.requiresConfirm && options.confirm !== true && confirmation !== "none") {
    if (confirmation === "explicit") throw createDeleteConfirmationRequiredError(preview);
    const confirmed = requestDeleteConfirmation(preview, message => documentRef.defaultView?.confirm?.(message));
    if (!confirmed) {
      setFileOperationStatus(documentRef, `已取消：${preview.summary}`);
      return {executed: false, cancelled: true, inspectOnly: false, preview, result: null};
    }
  }
  const command = createDeleteBatchCommand({kind, ids, createCommand, label});
  const execution = executeEditCommand(state, documentRef, command, {
    ...executeOptions,
    context: {map: state.map},
    status: executeOptions.status || (executed => {
      const result = executed.getResult?.();
      return `已完成删除：${result?.deleted || 0} 个对象，跳过 ${result?.skipped?.length || 0} 项。`;
    }),
    noopStatus: executeOptions.noopStatus || "没有可删除的对象。",
    throwOnError: false
  });
  return {executed: execution.executed, cancelled: false, inspectOnly: false, preview, result: command.getResult?.() || null, execution};
}

function deleteApiResult(state, deletion) {
  const base = deletion.execution
    ? editApiResult(state, deletion.execution)
    : {
        executed: false,
        noop: false,
        label: "",
        result: null,
        affected: [],
        stale: [],
        effects: {render: "none", selection: "none", runtimeStats: false, pickPanel: false, derived: []},
        error: null,
        history: state.editHistory.getStats()
      };
  const summary = deletion.result;
  const legacyResult = summary?.subresults?.length === 1 ? summary.subresults[0].result : base.result;
  return {
    ...base,
    result: legacyResult,
    preview: deletion.preview,
    deleteSummary: summary,
    inspectOnly: Boolean(deletion.inspectOnly),
    cancelled: Boolean(deletion.cancelled)
  };
}

function listRegenerationLocksViaApi(state, options = {}) {
  const entries = listRegenerationLocks(state.map, options);
  return {
    version: Number(state.map?.regenerationLocks?.version) || 1,
    kind: options?.kind == null ? null : String(options.kind),
    count: entries.length,
    entries,
    mapRevision: state.mapRevision.getSnapshot()
  };
}

function inspectRegenerationLocksViaApi(state, references, locked) {
  return createRegenerationLockInspection(
    state.map,
    state.mapRevision.getSnapshot().mapRevision,
    references,
    locked
  );
}

function setRegenerationLockViaApi(state, documentRef, reference, locked, options = {}) {
  const normalizedReference = normalizeRegenerationLockReference(reference);
  if (!regenerationLockObjectExists(state.map, normalizedReference)) {
    throw lockError("object_not_found", `找不到可锁定对象：${normalizedReference.kind} #${normalizedReference.id}`, {reference: normalizedReference});
  }
  return executeRegenerationLockCommand(
    state,
    documentRef,
    [normalizedReference],
    locked,
    options,
    normalized => createSetRegenerationLockCommand(normalized[0], locked)
  );
}

function setRegenerationLocksViaApi(state, documentRef, references, locked, options = {}) {
  return executeRegenerationLockCommand(
    state,
    documentRef,
    references,
    locked,
    options,
    normalized => createSetRegenerationLocksCommand(normalized, locked)
  );
}

function clearRegenerationLocksViaApi(state, documentRef, kind, options = {}) {
  const revisionBefore = state.mapRevision.getSnapshot();
  const command = createClearRegenerationLocksCommand(kind);
  const execution = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: refreshAfterEdit,
    throwOnError: true
  });
  const revisionAfter = state.mapRevision.getSnapshot();
  return {
    executed: execution.executed,
    changed: execution.result?.changed || 0,
    unchanged: 0,
    kind: String(kind),
    references: execution.result?.references || [],
    mapRevisionBefore: revisionBefore,
    mapRevisionAfter: revisionAfter,
    history: state.editHistory.getStats(),
    ...(options?.inspectionToken ? {inspectionToken: String(options.inspectionToken)} : {})
  };
}

function executeRegenerationLockCommand(state, documentRef, references, locked, options, createCommand) {
  const normalized = normalizeRegenerationLockReferences(references, state.map);
  const revisionBefore = state.mapRevision.getSnapshot();
  assertRegenerationLockInspection(options?.inspectionToken ? {
    inspectionToken: options.inspectionToken,
    revision: options.revision ?? revisionBefore.mapRevision
  } : null, revisionBefore.mapRevision, normalized, locked);
  const inspection = createRegenerationLockInspection(state.map, revisionBefore.mapRevision, normalized, locked);
  const execution = executeEditCommand(state, documentRef, createCommand(normalized), {
    context: {map: state.map},
    refresh: refreshAfterEdit,
    throwOnError: true
  });
  const revisionAfter = state.mapRevision.getSnapshot();
  return {
    executed: execution.executed,
    changed: execution.result?.changed ?? 0,
    unchanged: execution.result?.unchanged ?? normalized.length,
    locked: Boolean(locked),
    references: execution.result?.references || normalized,
    inspectionToken: inspection.inspectionToken,
    mapRevisionBefore: revisionBefore,
    mapRevisionAfter: revisionAfter,
    history: state.editHistory.getStats()
  };
}

function executeNotesDomainCommand(state, commandId, command, execute, source = "api") {
  if (!state.notesDomain) return execute();
  return state.notesDomain.executeCommand({commandId, command, source, execute});
}

// 原生成摘要包含被淘汰的河道等历史信息，按已校验的地图重算无法还原。随命令释放快照。
function attachManagementSummary(command) {
  const apply = command.apply.bind(command);
  const revert = command.revert.bind(command);
  let before;
  command.apply = context => {
    before = structuredClone(context.map.summary);
    const result = apply(context);
    try {
      refreshGenerationSummary(context.map);
    } catch (error) {
      revert(context);
      context.map.summary = before;
      throw error;
    }
    return result;
  };
  command.revert = context => {
    const result = revert(context);
    context.map.summary = before;
    return result;
  };
  return command;
}

function executeEditCommand(state, documentRef, command, options = {}) {
  const context = options.context || {map: state.map};
  if (!command) return {executed: false, command: null, result: null, error: null};
  if (state.workerAtomicCommitGuard) {
    const error = new Error("Worker 地图事务正在原子提交，暂不能并发编辑");
    error.code = "operation_busy";
    throw error;
  }
  try {
    if (measureHeightBrushCommitStage(options.performanceTrace, "noopCheck", () => command.isNoop?.(context))) {
      const noopStatus = options.noopStatus || renameCommandNoopStatus(command);
      if (noopStatus) setFileOperationStatus(documentRef, messageFromOption(noopStatus, command));
      return {executed: false, command, result: null, error: null};
    }
    const panelProjection = options.refreshPanels === false ? null : {full: false};
    if (command.domain === OBJECT_KIND.MILITARY || command.effects?.derived?.includes("state-government")
      || (command.domain === OBJECT_KIND.ZONE && command.effects?.derived?.includes("zone-labels"))) {
      attachManagementSummary(command);
    }
    const executedCommand = measureHeightBrushCommitStage(options.performanceTrace, "historyExecute", () =>
      state.editHistory.execute(command, {...context, panelProjection}));
    const result = readEditCommandResult(executedCommand);
    const refresh = options.refresh || (command.effects?.derived?.includes("city-relocation") ? refreshCityRelocationAfterEdit : refreshAfterEdit);
    let highlightsChanged = false;
    if (options.batchSelection !== false) {
      measureHeightBrushCommitStage(options.performanceTrace, "selectionBatch", () => state.selectionStore.batch(() => {
        measureHeightBrushCommitStage(options.performanceTrace, "preparePanelRefresh", () => options.preparePanelRefresh?.(state, executedCommand, result));
        highlightsChanged = measureHeightBrushCommitStage(options.performanceTrace, "reconcileHighlights", () => reconcilePersistentObjectHighlights(state, documentRef, {refreshUi: false})).changed;
        measureHeightBrushCommitStage(options.performanceTrace, "refreshScheduler", () => refresh(state, executedCommand));
      }));
    } else {
      measureHeightBrushCommitStage(options.performanceTrace, "preparePanelRefresh", () => options.preparePanelRefresh?.(state, executedCommand, result));
      highlightsChanged = measureHeightBrushCommitStage(options.performanceTrace, "reconcileHighlights", () => reconcilePersistentObjectHighlights(state, documentRef, {refreshUi: false})).changed;
      measureHeightBrushCommitStage(options.performanceTrace, "refreshScheduler", () => refresh(state, executedCommand));
    }
    if (panelProjection) {
      panelProjection.full = highlightsChanged;
      if (!state.mapPublication) refreshPanelsForEdit(state, highlightsChanged ? {derived: ["object-panels"]} : executedCommand);
    }
    if (options.status) measureHeightBrushCommitStage(options.performanceTrace, "status", () => setFileOperationStatus(documentRef, messageFromOption(options.status, executedCommand)));
    return {executed: true, command: executedCommand, result, error: null};
  } catch (error) {
    const errorStatus = options.errorStatus || renameCommandErrorStatus(command, error);
    if (errorStatus) setFileOperationStatus(documentRef, messageFromOption(errorStatus, command));
    if (options.throwOnError === false) return {executed: false, command, result: null, error};
    throw error;
  }
}

function renameCommandNoopStatus(command) {
  const label = String(command?.label || "").trim();
  if (!label.startsWith("重命名")) return "";
  return `${label}没有变化：名称不能为空、对象不存在，或新名称与当前名称相同。`;
}

function renameCommandErrorStatus(command, error) {
  const label = String(command?.label || "").trim();
  if (!label.startsWith("重命名")) return "";
  return `${label}失败：${error?.message || "对象不存在或名称无效"}。`;
}

export function executeHistoryCommand(state, documentRef, action, options = {}) {
  if (state.workerAtomicCommitGuard) {
    const error = new Error("Worker 地图事务正在原子提交，暂不能撤销或重做");
    error.code = "operation_busy";
    throw error;
  }
  const pendingCommand = state.editHistory.peek(action);
  if (options.observeNotes !== false && state.notesDomain?.ownsCommand?.(pendingCommand)) {
    return state.notesDomain.executeHistory({
      action,
      command: pendingCommand,
      source: "ui",
      execute: () => executeHistoryCommand(state, documentRef, action, {...options, observeNotes: false})
    });
  }
  if (pendingCommand?.workerHistory?.task === SOCIAL_EXPANSION_WORKER_TASK) {
    const verb = action === "undo" ? "撤销" : "重做";
    return state.runtimeOperation.run(
      `history.${action}`,
      operation => executeSocialExpansionWorkerHistory(state, documentRef, action, pendingCommand, operation),
      {message: `正在${verb}${pendingCommand.workerHistory.label}扩张结果`}
    );
  }
  if (pendingCommand?.workerHistory?.task === ECONOMY_WORKER_TASK) {
    const verb = action === "undo" ? "撤销" : "重做";
    return state.runtimeOperation.run(
      `history.${action}`,
      operation => withCommittedMarketValues(state, () => executeEconomyWorkerHistory(state, documentRef, action, pendingCommand, operation)),
      {message: `正在${verb}${pendingCommand.workerHistory.label}结果`}
    );
  }
  if (pendingCommand?.workerHistory?.task === POPULATION_WORKER_TASK) {
    const verb = action === "undo" ? "撤销" : "重做";
    return state.runtimeOperation.run(
      `history.${action}`,
      operation => executePopulationWorkerHistory(state, documentRef, action, pendingCommand, operation),
      {message: `正在${verb}${pendingCommand.workerHistory.label}结果`}
    );
  }
  if (pendingCommand?.workerHistory?.task === MILITARY_POLICY_WORKER_TASK) {
    const verb = action === "undo" ? "撤销" : "重做";
    return state.runtimeOperation.run(
      `history.${action}`,
      operation => executeMilitaryPolicyWorkerHistory(state, documentRef, action, pendingCommand, operation),
      {message: `正在${verb}${pendingCommand.workerHistory.label}结果`}
    );
  }
  if (pendingCommand?.workerHistory?.task === ROUTE_PATH_WORKER_TASK) {
    const verb = action === "undo" ? "撤销" : "重做";
    return state.runtimeOperation.run(
      `history.${action}`,
      operation => executeRoutePathWorkerHistory(state, documentRef, action, pendingCommand, operation),
      {message: `正在${verb}${pendingCommand.workerHistory.label}结果`}
    );
  }
  if (pendingCommand?.workerHistory?.task === REGENERATION_WORKER_TASK) {
    const verb = action === "undo" ? "撤销" : "重做";
    return state.runtimeOperation.run(
      `history.${action}`,
      operation => executeRegenerationWorkerHistory(state, documentRef, action, pendingCommand, operation),
      {message: `正在${verb}${pendingCommand.workerHistory.label}结果`}
    );
  }
  if (pendingCommand?.domain === "regeneration") {
    const verb = action === "undo" ? "撤销" : "重做";
    return state.runtimeOperation.run(
      `history.${action}`,
      operation => executeRegenerationHistoryCommand(state, documentRef, action, operation, options),
      {message: `正在${verb}${pendingCommand.label || "重生成结果"}`}
    );
  }
  const panelProjection = options.refreshPanels === false || pendingCommand?.domain === "grid-topology" ? null : {full: false};
  const context = {map: state.map, panelProjection};
  const command = action === "redo"
    ? state.editHistory.redo(context)
    : state.editHistory.undo(context);
  if (!command) {
    return {
      executed: false,
      action,
      label: "",
      history: state.editHistory.getStats()
    };
  }
  if (command.domain === "grid-topology") {
    state.options = state.map.options;
    state.renderer?.loadMap?.(state.map);
    refreshRuntimeAfterMapLoad(state, documentRef);
    (options.updateEditingInteractionLock || updateEditingInteractionLock)(state, documentRef);
    return {
      executed: true,
      action,
      label: command.label || "",
      history: state.editHistory.getStats()
    };
  }
  const refresh = options.refresh || (command.effects?.derived?.includes("city-relocation") ? refreshCityRelocationAfterEdit : refreshAfterEdit);
  state.selectionStore.batch(() => {
    if (command.domain === "state-topology") synchronizeStateTopologyHistoryUi(state, command, action);
    if (command.domain === "feature-topology") synchronizeFeatureTopologyHistoryUi(state, command, action);
    const changed = reconcilePersistentObjectHighlights(state, documentRef, {refreshUi: false}).changed;
    if (panelProjection) panelProjection.full = changed;
    refresh(state, command);
  });
  if (panelProjection && !state.mapPublication) refreshPanelsForEdit(state, command);
  if (command.effects?.derived?.includes("city-relocation")) scheduleCityPopulationPointRefresh(state, documentRef, state.map);
  options.afterRefresh?.(state, command);
  if (command.effects?.derived?.includes("labels")) syncLabelStylesUi(state, documentRef);
  (options.updateEditingInteractionLock || updateEditingInteractionLock)(state, documentRef);
  return {
    executed: true,
    action,
    label: command.label || "",
    history: state.editHistory.getStats()
  };
}

async function executeRegenerationHistoryCommand(state, documentRef, action, operation, options = {}) {
  const historyStartedAt = performance.now();
  const historyTimings = {};
  const sourceMap = state.map;
  const mutationStartedAt = performance.now();
  const command = action === "redo"
    ? state.editHistory.redo({map: state.map})
    : state.editHistory.undo({map: state.map});
  historyTimings.mutationMs = roundWorkerTelemetryMs(performance.now() - mutationStartedAt);
  if (!command) {
    return {executed: false, action, label: "", history: state.editHistory.getStats()};
  }
  state.lastHistoryPerformance = {
    action,
    label: command.label || "",
    timings: {...historyTimings}
  };
  const assertCurrent = createCommittedHistoryGuard({
    state,
    sourceMap,
    revision: state.mapRevision.getSnapshot(),
    operation
  });
  assertCurrent();
  if (options.refresh === refreshAfterStateEdit) updateStatePickAtLastPointer(state);
  if (options.refresh === refreshAfterProvinceEdit) updateProvincePickAtLastPointer(state);
  state.selectionStore.batch(() => reconcilePersistentObjectHighlights(state, documentRef, {refreshUi: false}));
  const refreshStartedAt = performance.now();
  await state.editRefreshScheduler.runAsync(command, {
    yieldToMain: () => yieldToBrowser(documentRef),
    assertCurrent
  });
  historyTimings.refreshMs = roundWorkerTelemetryMs(performance.now() - refreshStartedAt);
  state.lastHistoryPerformance = {
    action,
    label: command.label || "",
    timings: {...historyTimings}
  };
  assertCurrent();
  if (options.refreshPanels !== false) refreshPanelsForEdit(state, {derived: ["object-panels"]});
  assertCurrent();
  options.afterRefresh?.(state, command);
  assertCurrent();
  if (command.effects?.derived?.includes("labels")) syncLabelStylesUi(state, documentRef);
  (options.updateEditingInteractionLock || updateEditingInteractionLock)(state, documentRef);
  await yieldToBrowser(documentRef);
  assertCurrent();
  historyTimings.totalMs = roundWorkerTelemetryMs(performance.now() - historyStartedAt);
  state.lastHistoryPerformance = {
    action,
    label: command.label || "",
    timings: historyTimings
  };
  return {
    executed: true,
    action,
    label: command.label || "",
    history: state.editHistory.getStats()
  };
}

function settleMilitaryPanelHistoryResult(result, state, documentRef) {
  const complete = settled => {
    updateRuntimePanel(documentRef, state);
    return settled;
  };
  return settleHistoryActionResult(result, complete, error => {
    updateRuntimePanel(documentRef, state);
    throw error;
  });
}

async function executeSocialExpansionWorkerHistory(state, documentRef, action, command, operation) {
  const metadata = command.workerHistory;
  const patch = command.getHistoryPatch(action);
  const verb = action === "undo" ? "撤销" : "重做";
  return executeWorkerMapMutation(state, documentRef, {
    task: metadata.task,
    targetKind: `${metadata.kind}-expansion`,
    userLabel: `${verb}${metadata.label}扩张结果`,
    payload: {
      historyTransition: {
        action,
        label: command.label,
        request: metadata.request,
        patch
      }
    },
    includeBindingInPayload: true,
    renderLayers: metadata.renderLayers,
    effects: command.effects,
    assertOutput: ({state: currentState, sourceMap, binding, renderBinding, output}) => {
      if (currentState.map !== sourceMap || currentState.editHistory.peek(action) !== command) {
        const error = new Error(`${verb}${metadata.label}结果已被新的地图状态取代`);
        error.code = "operation_obsolete";
        throw error;
      }
      if (output?.kind !== "social-expansion-history"
        || output?.history?.action !== action
        || output?.history?.kind !== metadata.kind
        || Number(output?.history?.id) !== Number(metadata.request.id)) {
        const error = new Error(`${verb}${metadata.label}准备结果结构无效`);
        error.code = "social-expansion-worker-history-result-invalid";
        throw error;
      }
    },
    createCommand: () => command,
    commitCommand: ({state: currentState}) => {
      const moved = action === "undo"
        ? currentState.editHistory.undo({map: currentState.map})
        : currentState.editHistory.redo({map: currentState.map});
      if (moved !== command) throw new Error(`${verb}${metadata.label}时历史栈已变化`);
    },
    rollbackCommand: ({map}) => {
      if (action === "undo") command.apply({map});
      else command.revert({map});
    },
    afterUiRefresh: () => setFileOperationStatus(documentRef, `已${verb}${metadata.label}。`)
  }, operation);
}

async function executeRegenerationWorkerHistory(state, documentRef, action, command, operation) {
  const metadata = command.workerHistory;
  const replacement = metadata.replacement === true;
  const patch = replacement ? null : command.getHistoryPatch(action);
  const replacementMap = replacement ? command.getHistoryReplacement(action) : null;
  const verb = action === "undo" ? "撤销" : "重做";
  return executeWorkerMapMutation(state, documentRef, {
    task: metadata.task,
    targetKind: metadata.kind,
    userLabel: `${verb}${metadata.label}结果`,
    payload: replacement
      ? {replacementTransition: {
          action,
          kind: metadata.kind,
          label: command.label,
          replacementMap,
          refresh: metadata.refresh
        }}
      : {historyTransition: {
          action,
          kind: metadata.kind,
          label: command.label,
          patch,
          policy: metadata.policy,
          refresh: metadata.refresh
        }},
    renderLayers: metadata.renderLayers,
    preserveRoutePicking: metadata.preserveRoutePicking,
    rebuildPickingFromMap: metadata.rebuildPickingFromMap,
    pickingComponents: metadata.refresh?.pickingComponents,
    effects: command.effects,
    assertOutput: ({state: currentState, sourceMap, output}) => {
      if (currentState.map !== sourceMap || currentState.editHistory.peek(action) !== command) {
        const error = new Error(`${verb}${metadata.label}结果已被新的地图状态取代`);
        error.code = "operation_obsolete";
        throw error;
      }
      const outputWriteSet = output?.history?.writeSet;
      if (output?.kind !== (replacement ? "regeneration-replacement-history" : "regeneration-history")
        || output?.history?.action !== action
        || output?.history?.kind !== metadata.kind
        || !replacement && (!Array.isArray(outputWriteSet)
          || outputWriteSet.length !== patch.writeSet.length
          || outputWriteSet.some(path => !patch.writeSet.includes(path)))) {
        const error = new Error(`${verb}${metadata.label}准备结果结构无效`);
        error.code = "worker_regeneration_history_result_invalid";
        throw error;
      }
    },
    createCommand: () => command,
    commitCommand: ({state: currentState}) => {
      const moved = action === "undo"
        ? currentState.editHistory.undo({map: currentState.map})
        : currentState.editHistory.redo({map: currentState.map});
      if (moved !== command) throw new Error(`${verb}${metadata.label}时历史栈已变化`);
    },
    rollbackCommand: ({map}) => {
      if (action === "undo") command.apply({map});
      else command.revert({map});
    },
    afterUiRefresh: () => {
      updateRuntimePanel(documentRef, state);
      setFileOperationStatus(documentRef, `已${verb}${metadata.label}。`);
    }
  }, operation);
}

async function executeEconomyWorkerHistory(state, documentRef, action, command, operation) {
  const metadata = command.workerHistory;
  const patch = command.getHistoryPatch(action);
  const verb = action === "undo" ? "撤销" : "重做";
  return executeWorkerMapMutation(state, documentRef, {
    task: metadata.task,
    targetKind: "economy",
    userLabel: `${verb}${metadata.label}结果`,
    payload: {
      historyTransition: {
        action,
        label: command.label,
        request: metadata.request,
        patch
      }
    },
    includeBindingInPayload: true,
    renderLayers: metadata.renderLayers,
    effects: command.effects,
    assertOutput: ({state: currentState, sourceMap, output}) => {
      if (currentState.map !== sourceMap || currentState.editHistory.peek(action) !== command) {
        const error = new Error(`${verb}${metadata.label}结果已被新的地图状态取代`);
        error.code = "operation_obsolete";
        throw error;
      }
      if (output?.kind !== "economy-history"
        || output?.history?.action !== action
        || output?.history?.kind !== metadata.kind) {
        const error = new Error(`${verb}${metadata.label}准备结果结构无效`);
        error.code = "economy-worker-history-result-invalid";
        throw error;
      }
    },
    createCommand: () => command,
    commitCommand: ({state: currentState}) => {
      const moved = action === "undo"
        ? currentState.editHistory.undo({map: currentState.map})
        : currentState.editHistory.redo({map: currentState.map});
      if (moved !== command) throw new Error(`${verb}${metadata.label}时历史栈已变化`);
    },
    rollbackCommand: ({map}) => {
      if (action === "undo") command.apply({map});
      else command.revert({map});
    },
    afterUiRefresh: () => {
      updateEconomyPanel(state);
      updateRuntimePanel(documentRef, state);
      setFileOperationStatus(documentRef, `已${verb}${metadata.label}。`);
    }
  }, operation);
}

async function executePopulationWorkerHistory(state, documentRef, action, command, operation) {
  const metadata = command.workerHistory;
  const patch = command.getHistoryPatch(action);
  validatePopulationWorkerPatch(patch);
  const verb = action === "undo" ? "撤销" : "重做";
  return executeWorkerMapMutation(state, documentRef, {
    task: metadata.task,
    targetKind: "population",
    userLabel: `${verb}${metadata.label}结果`,
    payload: {historyTransition: {action, label: command.label, request: metadata.request, patch}},
    includeBindingInPayload: true,
    renderLayers: metadata.renderLayers,
    effects: command.effects,
    assertOutput: ({state: currentState, sourceMap, binding, output}) => {
      if (currentState.map !== sourceMap || currentState.editHistory.peek(action) !== command) {
        const error = new Error(`${verb}${metadata.label}结果已被新的地图状态取代`);
        error.code = "operation_obsolete";
        throw error;
      }
      validatePopulationWorkerOutput({
        binding,
        output,
        expectation: {kind: "population-history", requestKind: metadata.kind, action}
      });
    },
    createCommand: () => command,
    commitCommand: ({state: currentState}) => {
      const moved = action === "undo"
        ? currentState.editHistory.undo({map: currentState.map})
        : currentState.editHistory.redo({map: currentState.map});
      if (moved !== command) throw new Error(`${verb}${metadata.label}时历史栈已变化`);
    },
    rollbackCommand: ({map}) => {
      if (action === "undo") command.apply({map});
      else command.revert({map});
    },
    afterUiRefresh: () => {
      updatePopulationPanel(state);
      updateRuntimePanel(documentRef, state);
      setFileOperationStatus(documentRef, `已${verb}${metadata.label}。`);
    }
  }, operation);
}

async function executeMilitaryPolicyWorkerHistory(state, documentRef, action, command, operation) {
  const metadata = command.workerHistory;
  const patch = command.getHistoryPatch(action);
  const verb = action === "undo" ? "撤销" : "重做";
  return executeWorkerMapMutation(state, documentRef, {
    task: metadata.task,
    targetKind: "military-policy",
    userLabel: `${verb}${metadata.label}结果`,
    payload: {historyTransition: {action, label: command.label, request: metadata.request, patch}},
    includeBindingInPayload: true,
    renderLayers: metadata.renderLayers,
    effects: command.effects,
    assertOutput: ({state: currentState, sourceMap, output}) => {
      if (currentState.map !== sourceMap || currentState.editHistory.peek(action) !== command) {
        const error = new Error(`${verb}${metadata.label}结果已被新的地图状态取代`);
        error.code = "operation_obsolete";
        throw error;
      }
      if (output?.kind !== "military-policy-history"
        || output?.history?.action !== action
        || Number(output?.history?.stateId) !== Number(metadata.request.stateId)) {
        const error = new Error(`${verb}${metadata.label}准备结果结构无效`);
        error.code = "military-policy-worker-history-result-invalid";
        throw error;
      }
    },
    createCommand: () => command,
    commitCommand: ({state: currentState}) => {
      const moved = action === "undo"
        ? currentState.editHistory.undo({map: currentState.map})
        : currentState.editHistory.redo({map: currentState.map});
      if (moved !== command) throw new Error(`${verb}${metadata.label}时历史栈已变化`);
    },
    rollbackCommand: ({map}) => {
      if (action === "undo") command.apply({map});
      else command.revert({map});
    },
    afterUiRefresh: () => {
      updateMilitaryPanel(state);
      updateRuntimePanel(documentRef, state);
      updateEditingInteractionLock(state, documentRef);
      setFileOperationStatus(documentRef, `已${verb}${metadata.label}。`);
    }
  }, operation);
}

async function executeRoutePathWorkerHistory(state, documentRef, action, command, operation) {
  const metadata = command.workerHistory;
  const verb = action === "undo" ? "撤销" : "重做";
  const patch = action === "undo" ? metadata.beforePatch : metadata.afterPatch;
  return executeWorkerMapMutation(state, documentRef, {
    task: metadata.task,
    targetKind: metadata.request.kind === "city-relocation" ? "city-relocation" : "route-path",
    userLabel: `${verb}${metadata.label}结果`,
    payload: {historyTransition: {action, label: command.label, request: metadata.request, patch}},
    includeBindingInPayload: true,
    renderLayers: metadata.renderLayers,
    effects: command.effects,
    assertOutput: ({state: currentState, sourceMap, output}) => {
      if (currentState.map !== sourceMap || currentState.editHistory.peek(action) !== command) {
        const error = new Error(`${verb}${metadata.label}结果已被新的地图状态取代`);
        error.code = "operation_obsolete";
        throw error;
      }
      if (output?.kind !== "route-path-history"
        || output?.history?.action !== action
        || output?.history?.kind !== metadata.kind) {
        const error = new Error(`${verb}${metadata.label}准备结果结构无效`);
        error.code = "route-path-worker-history-result-invalid";
        throw error;
      }
    },
    createCommand: () => command,
    skipCommandNoopCheck: true,
    commitCommand: ({state: currentState}) => {
      const moved = action === "undo"
        ? currentState.editHistory.undo({map: currentState.map})
        : currentState.editHistory.redo({map: currentState.map});
      if (moved !== command) throw new Error(`${verb}${metadata.label}时历史栈已变化`);
    },
    rollbackCommand: ({map}) => {
      if (action === "undo") command.apply({map});
      else command.revert({map});
    },
    afterUiRefresh: () => {
      updateRuntimePanel(documentRef, state);
      updateEditingInteractionLock(state, documentRef);
      setFileOperationStatus(documentRef, `已${verb}${metadata.label}。`);
    }
  }, operation);
}

function synchronizeFeatureTopologyHistoryUi(state, command, action) {
  const snapshot = FEATURE_TOPOLOGY_UI_HISTORY.get(command);
  if (!snapshot) return;
  const featureId = action === "redo" ? snapshot.redoFeatureId : snapshot.undoFeatureId;
  state.panels?.feature?.setSelectedFeatureId?.(featureId);
}

function resolveObjectViaApi(state, object) {
  const target = normalizeApiObjectIdentifier(object);
  if (!Object.values(OBJECT_KIND).includes(target.kind)) throw new Error(`未知对象类型：${target.kind}`);
  const resolved = resolveObject(state.map, target);
  if (!resolved || resolved === target) throw new Error(`找不到对象：${target.kind} #${target.id ?? target.targetId ?? ""}`);
  return resolved;
}

function selectObjectViaApi(state, object) {
  const resolved = resolveObjectViaApi(state, object);
  state.selectionStore.setSelection({object: resolved});
  return {
    object: resolved,
    selection: state.selectionStore.getSnapshot().selection
  };
}

function clearSelectionViaApi(state) {
  state.selectionStore.clear();
  return state.selectionStore.getSnapshot();
}

function locateObjectViaApi(state, documentRef, object, options = {}) {
  const resolved = resolveObjectViaApi(state, object);
  const locateOptions = normalizeApiLocateOptions(options);
  const located = options.locateObject
    ? options.locateObject(resolved, locateOptions)
    : locateObject(state, resolved, documentRef, locateOptions);
  const rendererStats = state.renderer?.getStats?.() || {};
  return {
    located,
    object: resolved,
    selection: state.selectionStore.getSnapshot().selection,
    camera: {...(rendererStats.camera || {})},
    locateStatus: rendererStats.locateStatus || ""
  };
}

function flashObjectViaApi(state, documentRef, object) {
  const resolved = resolveObjectViaApi(state, object);
  state.selectionStore.setSelection({object: resolved});
  if (typeof state.renderer?.startLocateFlash !== "function") throw new Error("当前 renderer 不支持临时高亮");
  state.renderer.startLocateFlash(resolved);
  if (resolved.kind === OBJECT_KIND.MEASUREMENT) updateMeasurementOverlay(state, documentRef);
  const rendererStats = state.renderer.getStats?.() || {};
  return {
    flashed: true,
    object: resolved,
    selection: state.selectionStore.getSnapshot().selection,
    highlightMode: rendererStats.selectionHighlightMode || ""
  };
}

function highlightObjectsViaApi(state, documentRef, objects, options = {}) {
  const targets = Array.isArray(objects) ? objects : [objects];
  if (!targets.length || targets.some(target => target === null || target === undefined)) throw new Error("缺少高亮对象");
  if (targets.length > MAX_PERSISTENT_OBJECT_HIGHLIGHTS) throw new Error(`最多同时高亮 ${MAX_PERSISTENT_OBJECT_HIGHLIGHTS} 个对象`);
  if (typeof state.renderer?.setObjectHighlights !== "function") throw new Error("当前 renderer 不支持多对象高亮");
  const resolved = targets.map(target => resolveObjectViaApi(state, target));
  const unsupported = resolved.filter(object => !isPersistentHighlightObjectKind(object.kind));
  if (unsupported.length) {
    const kinds = [...new Set(unsupported.map(object => object.kind))].join("、");
    throw new Error(`当前 renderer 不支持高亮对象类型：${kinds}`);
  }
  setPersistentObjectHighlights(state, documentRef, resolved, {...options, strictLimit: true});
  const rendererStats = state.renderer.getStats?.() || {};
  return {
    highlighted: rendererStats.objectHighlightCount || 0,
    requested: targets.length,
    appended: options.append === true,
    mode: "persistent-object-highlight",
    objects: (rendererStats.objectHighlights || []).map(item => ({...item})),
    highlightMode: rendererStats.selectionHighlightMode || ""
  };
}

function clearObjectHighlightsViaApi(state, documentRef) {
  if (typeof state.renderer?.clearObjectHighlights !== "function") throw new Error("当前 renderer 不支持清除对象高亮");
  const previous = state.renderer.getStats?.()?.objectHighlightCount || 0;
  clearPersistentObjectHighlights(state, documentRef);
  return {
    cleared: previous,
    highlighted: state.renderer.getStats?.()?.objectHighlightCount || 0,
    mode: "none"
  };
}

function setPersistentObjectHighlights(state, documentRef, objects, options = {}) {
  if (typeof state.renderer?.setObjectHighlights !== "function") return 0;
  const current = options.append === true ? state.renderer.objectHighlights || [] : [];
  const normalized = normalizePersistentHighlights(state.map, [...current, ...(Array.isArray(objects) ? objects : [])]);
  const requested = normalized.highlights;
  if (requested.length > MAX_PERSISTENT_OBJECT_HIGHLIGHTS && options.strictLimit === true) {
    throw new Error(`最多同时高亮 ${MAX_PERSISTENT_OBJECT_HIGHLIGHTS} 个对象`);
  }
  const next = requested.slice(0, MAX_PERSISTENT_OBJECT_HIGHLIGHTS);
  state.renderer.setObjectHighlights(next);
  refreshPersistentHighlightUi(state, documentRef);
  const count = persistentObjectHighlightCount(state);
  const truncated = requested.length > next.length;
  const skipped = normalized.rejected.length;
  const duplicates = normalized.duplicates;
  setFileOperationStatus(documentRef, truncated
    ? `已高亮前 ${count} 个地图对象；单次最多 ${MAX_PERSISTENT_OBJECT_HIGHLIGHTS} 个。`
    : skipped
      ? `已高亮 ${count} 个地图对象；跳过 ${skipped} 个无效或不支持对象。`
      : duplicates
        ? `已高亮 ${count} 个地图对象；已去重 ${duplicates} 个重复对象。`
        : `已高亮 ${count} 个地图对象。`);
  return count;
}

function clearPersistentObjectHighlights(state, documentRef) {
  if (typeof state.renderer?.clearObjectHighlights !== "function") return 0;
  const previous = persistentObjectHighlightCount(state);
  state.renderer.clearObjectHighlights();
  refreshPersistentHighlightUi(state, documentRef);
  setFileOperationStatus(documentRef, previous ? `已清除 ${previous} 个地图对象高亮。` : "当前没有地图对象高亮。");
  return 0;
}

function persistentObjectHighlightCount(state) {
  return Math.max(0, Number(state.renderer?.getStats?.()?.objectHighlightCount) || 0);
}

function reconcilePersistentObjectHighlights(state, documentRef, {refreshUi = true} = {}) {
  const current = Array.isArray(state.renderer?.objectHighlights) ? state.renderer.objectHighlights : [];
  if (!current.length || typeof state.renderer?.setObjectHighlights !== "function") return {count: 0, changed: false};
  const next = normalizePersistentHighlights(state.map, current).highlights;
  const changed = !samePersistentHighlightResolution(current, next);
  if (!changed) return {count: next.length, changed: false};
  state.renderer.setObjectHighlights(next);
  if (refreshUi && changed) refreshPersistentHighlightUi(state, documentRef);
  return {count: next.length, changed};
}

function samePersistentHighlightResolution(current, next) {
  if (!samePersistentHighlightMembership(current, next)) return false;
  const nextByKey = new Map(next.map(item => [persistentHighlightKey(item), item]));
  return current.every(item => sameShallowObject(item, nextByKey.get(persistentHighlightKey(item))));
}

function sameShallowObject(left, right) {
  if (!left || !right) return left === right;
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every(key => Object.prototype.hasOwnProperty.call(right, key) && Object.is(left[key], right[key]));
}

function refreshPersistentHighlightUi(state, documentRef) {
  updateRuntimePanel(documentRef, state);
  updateMeasurementOverlay(state, documentRef);
}

function startEditingObjectViaApi(state, object, options = {}) {
  const resolved = resolveObjectViaApi(state, object);
  const started = state.startObjectEditing?.(resolved, {select: options.select !== false}) === true;
  return {
    started,
    object: resolved,
    ...state.selectionStore.getSnapshot()
  };
}

function stopEditingObjectViaApi(state, options = {}) {
  const before = state.selectionStore.getSnapshot().editingObject;
  const stopped = state.stopObjectEditing?.({ifKind: options.ifKind}) === true;
  const snapshot = state.selectionStore.getSnapshot();
  return {
    stopped,
    previousEditingObject: before,
    ...snapshot
  };
}

function toggleEditingObjectViaApi(state, object, options = {}) {
  const resolved = resolveObjectViaApi(state, object);
  state.toggleObjectEditing?.(resolved, {select: options.select !== false});
  const snapshot = state.selectionStore.getSnapshot();
  return {
    editing: Boolean(snapshot.editingObject),
    object: resolved,
    ...snapshot
  };
}

function pickClientPointViaApi(state, documentRef, clientX, clientY) {
  const x = Number(clientX);
  const y = Number(clientY);
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error("clientX / clientY 必须是有限数");
  const pick = state.renderer?.pickClientPoint?.(x, y) || null;
  state.pick = pick;
  updatePickPanel(documentRef, state);
  return pick;
}

function normalizeApiLocateOptions(options = {}) {
  const normalized = {};
  for (const key of ["padding", "minScale", "maxScale"]) {
    if (options[key] === undefined || options[key] === null) continue;
    const value = Number(options[key]);
    if (!Number.isFinite(value)) throw new Error(`定位选项 ${key} 必须是有限数`);
    normalized[key] = value;
  }
  if (normalized.padding !== undefined && (normalized.padding < 0 || normalized.padding >= 0.95)) {
    throw new Error("定位选项 padding 必须大于等于 0 且小于 0.95");
  }
  for (const key of ["minScale", "maxScale"]) {
    if (normalized[key] !== undefined && normalized[key] <= 0) throw new Error(`定位选项 ${key} 必须大于 0`);
  }
  if (
    normalized.minScale !== undefined &&
    normalized.maxScale !== undefined &&
    normalized.minScale > normalized.maxScale
  ) {
    throw new Error("定位选项 minScale 不能大于 maxScale");
  }
  return normalized;
}

function normalizeApiObjectIdentifier(object) {
  if (!object || typeof object !== "object") throw new Error("对象标识必须是对象");
  const kind = typeof object.kind === "string" ? object.kind.trim() : "";
  if (!kind) throw new Error("缺少对象 kind");
  const id = object.id ?? object.i ?? object.targetId;
  if (id === undefined || id === null || id === "") throw new Error("缺少对象 id");
  return {...object, kind, id: Number.isFinite(Number(id)) ? Number(id) : id};
}

function deleteNoteViaApi(state, documentRef, noteId, options = {}) {
  const id = String(noteId || "").trim();
  const name = String(options.name || id);
  const command = createDeleteNoteCommand(id, {name});
  const result = executeNotesDomainCommand(state, "notes.delete", command, () => executeEditCommand(state, documentRef, command, {
    noopStatus: "备注不存在或已被删除。",
    status: `已删除备注 ${name || id}。`,
    throwOnError: false
  }));
  updateEditingInteractionLock(state, documentRef);
  return {
    executed: result.executed,
    label: result.command?.label || "",
    result: result.result,
    error: result.error ? {
      name: result.error.name || "Error",
      message: result.error.message || String(result.error)
    } : null,
    history: state.editHistory.getStats()
  };
}

function importNotesViaApi(state, documentRef, document, options = {}) {
  assertRemainingRuleExecution(state, REMAINING_RULE_ACTION.COLLECTION_IMPORT, {
    kind: "notes",
    document: normalizeRuleInspectionInput(document),
    options: normalizeRuleInspectionInput(stripRuleControlMetadata(options))
  }, options);
  const command = createImportNotesCommand(document, {
    mode: options.mode,
    label: options.label || "导入备注摘要"
  });
  const result = executeNotesDomainCommand(state, "notes.import", command, () => executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "导入备注与当前地图一致。",
    status: executed => `已${options.mode === "replace" ? "替换" : "追加"}导入 ${executed.getResult?.()?.valid || 0} 条备注。`,
    throwOnError: false
  }));
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function deleteNotesBatchViaApi(state, documentRef, noteIds, options = {}) {
  if (!Array.isArray(noteIds)) throw new Error("批量删除备注必须提供 noteIds 数组");
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("批量删除备注参数必须是对象");
  const preview = {
    kind: OBJECT_KIND.NOTE,
    kindLabel: "备注",
    valid: noteIds.length > 0,
    requestedCount: noteIds.length,
    objectCount: noteIds.length,
    validIds: [...noteIds],
    deleteIds: [...noteIds],
    cascadeIds: [],
    cascadeCount: 0,
    dependencies: {},
    skipped: [],
    requiresConfirm: noteIds.length > 0,
    impactLevel: "high",
    summary: `批量删除 ${noteIds.length} 条备注。`,
    confirmationMessage: `确定批量删除 ${noteIds.length} 条备注？`
  };
  if (options.inspectOnly === true) return namebaseInspectionResult(state, preview);
  if (preview.requiresConfirm && options.confirm !== true) throw createDeleteConfirmationRequiredError(preview);
  const command = createDeleteNotesBatchCommand(noteIds, {label: options.label || "批量删除备注"});
  const result = executeNotesDomainCommand(state, "notes.deleteBatch", command, () => executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "没有可删除的备注。",
    status: executed => `已批量删除 ${executed.getDeletedCount?.() || 0} 条备注。`,
    throwOnError: false
  }));
  updateEditingInteractionLock(state, documentRef);
  return {...editApiResult(state, result), preview};
}

function saveMeasurementViaApi(state, documentRef, points, options = {}) {
  const payload = normalizeApiMeasurementOptions(options, {defaultRouteFit: MEASUREMENT_ROUTE_FIT_NONE});
  const command = createSaveMeasurementCommand(points, {
    name: payload.name,
    routeFit: payload.routeFit,
    drawMode: payload.drawMode,
    closed: payload.closed,
    smooth: payload.smooth,
    sampling: payload.sampling,
    label: payload.label || "保存测量对象"
  });
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "至少需要 2 个有效测量点才能保存。",
    status: command => {
      const measurement = command.getMeasurement?.();
      return `已保存测量对象 ${measurement?.name || measurement?.id || ""}。`;
    },
    preparePanelRefresh: (targetState, executed) => {
      const created = executed.getMeasurement?.();
      if (created?.id) targetState.panels.measurement?.setSelectedMeasurementId?.(created.id);
    },
    throwOnError: false
  });
  updateMeasurementOverlay(state, documentRef);
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function renameMeasurementViaApi(state, documentRef, measurementId, name) {
  const id = String(measurementId || "").trim();
  const nextName = String(name || "").trim();
  const command = createRenameMeasurementCommand(id, nextName, {label: `重命名测量对象 ${id}`});
  const result = executeEditCommand(state, documentRef, command, {
    noopStatus: "测量对象不存在或名称未变化。",
    status: `已重命名测量对象 ${nextName || id}。`,
    throwOnError: false
  });
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function updateMeasurementPointsViaApi(state, documentRef, measurementId, points, options = {}) {
  const id = String(measurementId || "").trim();
  const payload = normalizeApiMeasurementOptions(options, {defaultRouteFit: null});
  const command = createUpdateMeasurementPointsCommand(id, points, {
    routeFit: payload.routeFit,
    drawMode: payload.drawMode,
    closed: payload.closed,
    smooth: payload.smooth,
    sampling: payload.sampling,
    label: payload.label || `更新测量对象 ${id}`
  });
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "测量对象不存在、点列无效或形状未变化。",
    status: `已更新测量对象 ${id}。`,
    preparePanelRefresh: targetState => targetState.panels.measurement?.setSelectedMeasurementId?.(id),
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function deleteMeasurementViaApi(state, documentRef, measurementId) {
  const id = String(measurementId || "").trim();
  const command = createDeleteMeasurementCommand(id, {label: `删除测量对象 ${id}`});
  const result = executeEditCommand(state, documentRef, command, {
    noopStatus: "测量对象不存在或已被删除。",
    status: `已删除测量对象 ${id}。`,
    throwOnError: false
  });
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function importMeasurementsViaApi(state, documentRef, input, options = {}) {
  assertRemainingRuleExecution(state, REMAINING_RULE_ACTION.COLLECTION_IMPORT, {
    kind: "measurements",
    document: normalizeRuleInspectionInput(input),
    options: normalizeRuleInspectionInput(stripRuleControlMetadata(options))
  }, options);
  const measurements = Array.isArray(input) ? input : input?.measurements;
  if (!Array.isArray(measurements)) throw new Error("测量导入内容必须是数组或包含 measurements 数组的对象");
  const command = createImportMeasurementsCommand(measurements, {label: "API 导入测量对象"});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    preparePanelRefresh: (targetState, executed, imported) => {
      targetState.measurement.points = [];
      targetState.measurement.editingMeasurementId = null;
      targetState.measurement.active = false;
      if (imported?.[0]?.id) targetState.panels.measurement?.setSelectedMeasurementId?.(imported[0].id);
    },
    noopStatus: "没有可导入的测量对象。",
    status: executed => `已通过 API 导入 ${executed.getResult?.().length || 0} 个测量对象。`,
    throwOnError: false
  });
  updateMeasurementOverlay(state, documentRef);
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function normalizeApiMeasurementOptions(options = {}, {defaultRouteFit = MEASUREMENT_ROUTE_FIT_NONE} = {}) {
  const preserve = defaultRouteFit === null;
  if (options === null || options === undefined) return {name: "", routeFit: defaultRouteFit, drawMode: preserve ? null : undefined, closed: preserve ? null : undefined, smooth: preserve ? null : undefined, sampling: preserve ? null : undefined, label: ""};
  if (typeof options !== "object") throw new Error("测量对象选项必须是对象");
  const drawMode = options.drawMode === undefined
    ? preserve ? null : undefined
    : normalizeApiMeasurementDrawMode(options.drawMode);
  return {
    name: typeof options.name === "string" ? options.name.trim() : "",
    routeFit: options.routeFit === undefined ? defaultRouteFit : normalizeMeasurementRouteFit(options.routeFit),
    drawMode,
    closed: options.closed === undefined ? preserve ? null : undefined : Boolean(options.closed),
    smooth: options.smooth === undefined ? preserve ? null : undefined : Boolean(options.smooth),
    sampling: options.sampling === undefined ? preserve ? null : undefined : normalizeApiMeasurementSampling(options.sampling),
    label: typeof options.label === "string" ? options.label.trim() : ""
  };
}

function normalizeApiMeasurementDrawMode(value) {
  const mode = String(value || "").trim().toLowerCase();
  if ([MEASUREMENT_DRAW_RULER, MEASUREMENT_DRAW_CURVE, MEASUREMENT_DRAW_ROUTE, MEASUREMENT_DRAW_AREA].includes(mode)) return mode;
  throw new Error("测量 drawMode 必须是 ruler、curve、route 或 area");
}

function normalizeApiMeasurementSampling(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("测量 sampling 必须是对象");
  return {...value};
}

function setObjectNoteViaApi(state, documentRef, object, body, options = {}) {
  const target = normalizeApiObjectIdentifier(object);
  const command = createSetObjectNoteCommand(target, body, {name: options.name || ""});
  const result = executeNotesDomainCommand(state, "notes.set", command, () => executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "对象不存在或备注未变化。",
    status: `已更新 ${target.kind}#${target.id} 备注。`,
    throwOnError: false
  }));
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function createStandaloneNoteViaApi(state, documentRef, options = {}) {
  if (!options || typeof options !== "object") throw new Error("独立备注创建参数必须是对象");
  const command = createStandaloneNoteCommand(options);
  const result = executeNotesDomainCommand(state, "notes.createStandalone", command, () => executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    status: "已新增独立备注。",
    preparePanelRefresh: (targetState, executed, created) => {
      if (!created?.objectId) return;
      targetState.panels.notes?.setSelectedNoteId(created.id);
      targetState.selectionStore.setSelection({object: {kind: OBJECT_KIND.NOTE, id: created.objectId}});
    },
    throwOnError: false
  }));
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

async function createRouteViaApi(state, documentRef, options = {}, operationContext = null) {
  if (!options || typeof options !== "object") throw new Error("路线创建参数必须是对象");
  const response = await applyRoutePathMutationViaWorker(state, documentRef, {
    request: {kind: "create", options},
    operationContext,
    userLabel: "路线绘制"
  });
  return routePathApiResult(response, "路线绘制");
}

async function inspectRouteEditViaApi(state, documentRef, routeId, patch = {}, operationContext = null) {
  assertMapAvailable(state);
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw new Error("路线编辑预检参数必须是对象");
  return inspectRoutePathViaWorker(state, documentRef, {
    kind: "edit",
    routeId: normalizeApiInteger(routeId, "路线 ID"),
    patch
  }, operationContext);
}

function inspectExistingRuleViaApi(state, actionId, input) {
  assertMapAvailable(state);
  return inspectExistingRuleAction(state.map, state.mapRevision, actionId, input);
}

function inspectRemainingRuleViaApi(state, actionId, input) {
  assertMapAvailable(state);
  const normalizedInput = normalizeRuleInspectionInput(input);
  const evaluation = inspectRemainingRuleAction(state.map, actionId, normalizedInput);
  return createRuleInspectionResult(state.mapRevision, actionId, normalizedInput, evaluation);
}

function assertRemainingRuleExecution(state, actionId, input, options = {}) {
  const validation = assertExistingRuleInspection(state.mapRevision, actionId, input, options);
  if (validation.legacy) return validation;
  const evaluation = inspectRemainingRuleAction(state.map, actionId, normalizeRuleInspectionInput(input));
  if (!evaluation.allowed) {
    const error = new Error(evaluation.summary || "规则事务不允许执行");
    error.code = evaluation.code || "rule-rejected";
    throw error;
  }
  if (evaluation.requiresConfirm && options?.confirm !== true) {
    const error = new Error(`${evaluation.summary || "该规则事务"}需要显式传入 {confirm: true}`);
    error.code = "confirmation_required";
    throw error;
  }
  return validation;
}

function stripRuleControlMetadata(options = {}) {
  const normalized = stripRuleInspectionMetadata(options);
  if (!normalized || typeof normalized !== "object" || Array.isArray(normalized)) return normalized;
  const semantic = {...normalized};
  delete semantic.confirm;
  return semantic;
}

function inspectDiplomacyRelationViaApi(state, subjectId, objectId, relation, options = {}) {
  const input = diplomacyRelationRuleInput(subjectId, objectId, relation, options);
  return inspectRemainingRuleViaApi(state, REMAINING_RULE_ACTION.DIPLOMACY_RELATION, input);
}

function diplomacyRelationRuleInput(subjectId, objectId, relation, options = {}) {
  return {
    subjectId: normalizeApiInteger(subjectId, "外交主体国家 ID"),
    objectId: normalizeApiInteger(objectId, "外交对象国家 ID"),
    relation: String(relation || "").trim(),
    options: normalizeRuleInspectionInput(stripRuleControlMetadata(options))
  };
}

function inspectMilitaryRatiosViaApi(state, stateId, ratios) {
  const input = {
    stateId: normalizeApiInteger(stateId, "国家 ID"),
    ratios: normalizeRuleInspectionInput(ratios)
  };
  return inspectRemainingRuleViaApi(state, REMAINING_RULE_ACTION.MILITARY_RATIOS, input);
}

function inspectMilitaryStatusViaApi(state, targets, status) {
  const input = {
    targets: normalizeRuleInspectionInput(Array.isArray(targets) ? targets : [targets]),
    status: normalizeApiMilitaryStatus(status)
  };
  return inspectRemainingRuleViaApi(state, REMAINING_RULE_ACTION.MILITARY_STATUS, input);
}

function inspectMilitaryMoveViaApi(state, target, destination) {
  return inspectRemainingRuleViaApi(state, REMAINING_RULE_ACTION.MILITARY_MOVE, {
    target: normalizeRuleInspectionInput(target),
    destination: normalizeRuleInspectionInput(destination)
  });
}

function inspectMilitaryBaseViaApi(state, target) {
  return inspectRemainingRuleViaApi(state, REMAINING_RULE_ACTION.MILITARY_BASE, {
    target: normalizeRuleInspectionInput(target)
  });
}

function inspectSocialLifecycleViaApi(state, kind, operation, input = {}) {
  if (!input || typeof input !== "object" || Array.isArray(input)) throw new Error("社会生命周期预检 input 必须是对象");
  const actionId = kind === "culture"
    ? REMAINING_RULE_ACTION.CULTURE_LIFECYCLE
    : REMAINING_RULE_ACTION.RELIGION_LIFECYCLE;
  return inspectRemainingRuleViaApi(state, actionId, {
    operation: String(operation || "").trim(),
    ...stripRuleControlMetadata(input)
  });
}

function inspectCollectionImportViaApi(state, kind, document, options = {}) {
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("集合导入预检参数必须是对象");
  return inspectRemainingRuleViaApi(state, REMAINING_RULE_ACTION.COLLECTION_IMPORT, {
    kind: String(kind || "").trim(),
    document: normalizeRuleInspectionInput(document),
    options: normalizeRuleInspectionInput(stripRuleControlMetadata(options))
  });
}

function inspectHeightChangesViaApi(state, changes) {
  if (!Array.isArray(changes)) throw new Error("高度变更必须是数组");
  return inspectExistingRuleViaApi(state, EXISTING_RULE_ACTION.HEIGHT_EDIT_REGION, {changes});
}

function inspectRiverCreationViaApi(state, options = {}) {
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("河流创建参数必须是对象");
  const semanticOptions = stripRuleInspectionMetadata(options);
  return inspectExistingRuleViaApi(state, EXISTING_RULE_ACTION.RIVER_CREATE, {options: semanticOptions});
}

function inspectLakeCreationViaApi(state, options = {}) {
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("湖泊创建参数必须是对象");
  const semanticOptions = stripRuleInspectionMetadata(options);
  return inspectExistingRuleViaApi(state, EXISTING_RULE_ACTION.LAKE_EXCAVATE, {options: semanticOptions});
}

function inspectBiomeAssignmentViaApi(state, biomeId, gridCellIds, options = {}) {
  if (!Array.isArray(gridCellIds)) throw new Error("生物群系 grid cells 必须是数组");
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("生物群系分配参数必须是对象");
  const target = normalizeApiInteger(biomeId, "生物群系 ID");
  const semanticOptions = stripRuleInspectionMetadata(options);
  return inspectExistingRuleViaApi(state, EXISTING_RULE_ACTION.BIOME_ASSIGN, {
    biomeId: target,
    gridCellIds,
    options: semanticOptions
  });
}

function inspectZoneCreationViaApi(state, options = {}) {
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("地区创建参数必须是对象");
  const semanticOptions = stripRuleInspectionMetadata(options);
  return inspectExistingRuleViaApi(state, EXISTING_RULE_ACTION.ZONE_MANAGE, {
    operation: "create",
    options: semanticOptions
  });
}

async function updateRouteViaApi(state, documentRef, routeId, patch = {}, operationContext = null) {
  assertMapAvailable(state);
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw new Error("路线编辑参数必须是对象");
  const id = normalizeApiInteger(routeId, "路线 ID");
  const response = await applyRoutePathMutationViaWorker(state, documentRef, {
    request: {kind: "edit", routeId: id, patch},
    operationContext,
    userLabel: `路线 #${id} 改线`
  });
  return routePathApiResult(response, `API 编辑路线 #${id}`);
}

async function applyRoutePathMutationViaWorker(state, documentRef, {request, operationContext, userLabel}) {
  const renderLayers = ["route", "picking"];
  const effects = {
    render: "draw",
    selection: "refresh",
    runtimeStats: true,
    pickPanel: true,
    affected: objectAffected(OBJECT_KIND.ROUTE, request.kind === "edit" ? request.routeId : "new"),
    derived: ["route-mesh", "object-panels", "object-index", "economy-stale"]
  };
  return executeWorkerMapMutation(state, documentRef, {
    task: ROUTE_PATH_WORKER_TASK,
    targetKind: "route-path",
    userLabel,
    payload: {request},
    includeBindingInPayload: true,
    renderLayers,
    effects,
    assertOutput: async ({state: currentState, sourceMap, binding, output}) => {
      if (currentState.map !== sourceMap) {
        const error = new Error(`${userLabel}准备结果已被新的地图状态取代`);
        error.code = "operation_obsolete";
        throw error;
      }
      if (output?.kind !== "route-path" || output?.plan?.request?.kind !== request.kind) {
        const error = new Error(`${userLabel}准备结果结构无效`);
        error.code = "route-path-worker-result-invalid";
        throw error;
      }
      await assertRoutePathWorkerPlanAsync(output.plan, sourceMap, binding, {yieldToMain: () => yieldMapHandoffDecode(documentRef)});
    },
    createCommand: ({output}) => {
      const command = request.kind === "create"
        ? createAddRouteCommand(request.options, {preflight: output.inspection})
        : createEditRouteCommand(request.routeId, request.patch, {label: "API 编辑路线", preflight: output.inspection});
      return attachRoutePathWorkerHistory(command, {request, userLabel, renderLayers, history: output.history});
    },
    rollbackCommand: ({command, map}) => command.revert({map}),
    afterUiRefresh: ({result, settleRenderContext}) => {
      const routeId = Number(result?.routeId);
      if (Number.isInteger(routeId)) {
        state.panels.route?.setSelectedRouteId(routeId);
        state.selectionStore.setSelection({object: {kind: OBJECT_KIND.ROUTE, id: routeId}});
      }
      updateRuntimePanel(documentRef, state);
      updateEditingInteractionLock(state, documentRef);
      setFileOperationStatus(documentRef, request.kind === "create"
        ? `已绘制路线 #${Number.isInteger(routeId) ? routeId : ""}。`
        : `已更新路线 #${request.routeId}。`);
      settleRenderContext?.();
    }
  }, operationContext);
}

function attachRoutePathWorkerHistory(command, metadata) {
  if (!metadata.history?.beforePatch || !metadata.history?.afterPatch) return command;
  Object.defineProperty(command, "workerHistory", {
    value: Object.freeze({
      task: ROUTE_PATH_WORKER_TASK,
      kind: metadata.request.kind,
      label: metadata.userLabel,
      request: structuredClone(metadata.request),
      renderLayers: Object.freeze([...metadata.renderLayers]),
      // 返回的前后快照已与地图隔离，由这条历史命令持有。
      beforePatch: metadata.history.beforePatch,
      afterPatch: metadata.history.afterPatch
    })
  });
  return command;
}

async function inspectRoutePathViaWorker(state, documentRef, request, operation) {
  assertMapAvailable(state);
  const binding = createRegenerationWorkerBinding(state, operation);
  let sessionCommitted = false;
  try {
    operation?.report("worker-plan", {message: "正在规划路径"});
    const output = await state.workerTaskCoordinator.run(ROUTE_PATH_WORKER_TASK, {
      map: state.map,
      binding,
      request,
      planOnly: true
    }, {
      binding,
      signal: operation?.signal,
      sessionMode: "map-mirror",
      sessionPayload: {binding, request, planOnly: true},
      allowFallback: false,
      streamBudgetMs: 6,
      streamSliceBytes: 256 * 1024
    });
    operation?.throwIfCancelled?.();
    if (output?.kind !== "route-path" || output?.plan?.request?.kind !== request.kind) {
      const error = new Error("路径规划 Worker 返回结构无效");
      error.code = "route-path-worker-inspection-invalid";
      throw error;
    }
    await assertRoutePathWorkerPlanAsync(output.plan, state.map, binding, {yieldToMain: () => yieldMapHandoffDecode(documentRef)});
    const sessionId = output.worker?.session?.id;
    if (!sessionId || !validateRegenerationWorkerBinding(state, binding)) {
      const error = new Error("路径规划 Worker 会话已过期");
      error.code = "operation_obsolete";
      throw error;
    }
    const committed = await state.workerTaskCoordinator.commitSession(sessionId, binding, {expectedRevisionDelta: 0});
    if (!committed) {
      const error = new Error("路径规划 Worker 会话确认失败");
      error.code = "worker_session_commit_rejected";
      throw error;
    }
    sessionCommitted = true;
    return output.inspection;
  } finally {
    if (!sessionCommitted) state.workerTaskCoordinator.invalidateSession("route-path-inspection-not-committed");
  }
}

function routePathApiResult(response, label) {
  const result = response?.executed ? {
    ...(Number.isInteger(Number(response.routeId)) ? {
      routeId: Number(response.routeId),
      type: response.type,
      level: response.level,
      from: response.from,
      to: response.to,
      cells: Number(response.cells) || 0
    } : {}),
    ...(Number.isInteger(Number(response.cityId)) ? {
      cityId: Number(response.cityId),
      burgId: Number(response.burgId),
      source: response.source,
      target: response.target,
      owners: response.owners,
      roles: response.roles,
      politics: response.politics,
      port: response.port,
      routes: response.routes,
      staleSystems: response.staleSystems
    } : {})
  } : null;
  const affected = Number.isInteger(result?.routeId)
    ? objectAffected(OBJECT_KIND.ROUTE, result.routeId)
    : Number.isInteger(result?.cityId)
      ? [
          ...objectAffected(OBJECT_KIND.CITY, result.cityId),
          ...(result.routes?.items || []).map(route => ({kind: OBJECT_KIND.ROUTE, id: route.id}))
        ]
      : [];
  return {
    ...response,
    noop: response?.executed !== true,
    label,
    result,
    affected,
    stale: ["economy", "military", "diplomacy"],
    effects: {
      render: "draw",
      selection: "refresh",
      runtimeStats: true,
      pickPanel: true,
      derived: ["route-mesh", "object-panels", "object-index", "economy-stale"]
    },
    error: null
  };
}

function deleteRouteViaApi(state, documentRef, routeId, options = {}) {
  const id = normalizeApiInteger(routeId, "路线 ID");
  assertExistingRuleInspection(state.mapRevision, EXISTING_RULE_ACTION.ROUTE_DELETE, {id}, options);
  const deletion = executeDeleteWithPreflight(state, documentRef, {
    kind: OBJECT_KIND.ROUTE,
    ids: [id],
    createCommand: targetId => createDeleteRouteCommand(targetId, {label: `删除路线 #${targetId}`}),
    label: "API 删除路线",
    options: stripRuleInspectionMetadata(options),
    confirmation: "explicit",
    executeOptions: {noopStatus: "路线不存在或已被删除。"}
  });
  updateEditingInteractionLock(state, documentRef);
  return deleteApiResult(state, deletion);
}

function createRiverViaApi(state, documentRef, options = {}) {
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("河流创建参数必须是对象");
  const semanticOptions = stripRuleInspectionMetadata(options);
  assertExistingRuleInspection(state.mapRevision, EXISTING_RULE_ACTION.RIVER_CREATE, {options: semanticOptions}, options);
  const command = createAddRiverCommand(semanticOptions);
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    status: executed => `已新增河流 #${executed.getResult?.().riverId ?? ""}。`,
    preparePanelRefresh: (targetState, executed, created) => {
      if (!Number.isInteger(created?.riverId)) return;
      targetState.selectionStore.setSelection({object: {kind: OBJECT_KIND.RIVER, id: created.riverId}});
    },
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function setRouteNoteViaApi(state, documentRef, routeId, body, options = {}) {
  const id = normalizeApiInteger(routeId, "路线 ID");
  const route = state.map?.settlements?.routes?.find(item => item.id === id);
  const command = createSetRouteNoteCommand(id, body, {
    name: options.name || routeDisplayName(state.map, route, id)
  });
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "路线不存在或备注未变化。",
    status: `已更新路线 #${id} 备注。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function renameRiverViaApi(state, documentRef, riverId, name) {
  return renameObjectViaApi(state, documentRef, OBJECT_KIND.RIVER, riverId, name, {
    idLabel: "河流 ID",
    noopStatus: "河流不存在或名称未变化。",
    status: id => `已重命名河流 #${id}。`
  });
}

function createLakeViaApi(state, documentRef, options = {}) {
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("湖泊创建参数必须是对象");
  const semanticOptions = stripRuleInspectionMetadata(options);
  assertExistingRuleInspection(state.mapRevision, EXISTING_RULE_ACTION.LAKE_EXCAVATE, {options: semanticOptions}, options);
  const command = createExcavateLakeCommand(semanticOptions);
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    status: executed => `已开挖湖泊 #${executed.getResult?.().lakeId ?? ""}。`,
    preparePanelRefresh: (targetState, executed, created) => {
      if (!Number.isInteger(created?.lakeId)) return;
      targetState.selectionStore.setSelection({object: {kind: OBJECT_KIND.LAKE, id: created.lakeId}});
    },
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function inspectLakeOutletViaApi(state, lakeId, outletRiverId) {
  assertMapAvailable(state);
  return inspectLakeOutletChange(state.map, normalizeApiInteger(lakeId, "湖泊 ID"), normalizeApiInteger(outletRiverId ?? 0, "河流 ID"));
}

function setLakeOutletViaApi(state, documentRef, lakeId, outletRiverId) {
  assertMapAvailable(state);
  const id = normalizeApiInteger(lakeId, "湖泊 ID");
  const outlet = normalizeApiInteger(outletRiverId ?? 0, "河流 ID");
  const command = createSetLakeOutletCommand(id, outlet, {label: "API 编辑湖泊出口"});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    status: outlet ? `已将湖泊 #${id} 出口设为河流 #${outlet}。` : `已清除湖泊 #${id} 出口。`,
    noopStatus: "湖泊出口没有变化。",
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function inspectFeaturePatchViaApi(state, options = {}) {
  assertMapAvailable(state);
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("局部水陆修正预检参数必须是对象");
  return inspectFeaturePatch(state.map, options);
}

function applyFeaturePatchViaApi(state, documentRef, options = {}) {
  assertMapAvailable(state);
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("局部水陆修正参数必须是对象");
  const command = createApplyFeaturePatchCommand(options, {label: "API 局部水陆修正"});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    status: executed => {
      const applied = executed.getResult?.();
      return `已修正湖泊 #${applied?.lakeId ?? options.lakeId} 周边 ${applied?.packCells || 0} 个 pack cells。`;
    },
    noopStatus: "局部水陆修正没有变化。",
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

export function inspectFeatureTopologyViaApi(state, options = {}) {
  assertMapAvailable(state);
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("Feature 拓扑预检参数必须是对象");
  return inspectFeatureTopology(state.map, options);
}

export function applyFeatureTopologyViaApi(state, documentRef, options = {}, runtimeUi = {}) {
  assertMapAvailable(state);
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("Feature 拓扑编辑参数必须是对象");
  if (options.confirm !== true) throw new Error("Feature 拓扑编辑会改写水陆连通和岸线，需要显式传入 {confirm: true}");
  if (state.canvasToolModes?.getActive?.()?.id === CANVAS_TOOL_MODE.FEATURE_TOPOLOGY_SELECT) {
    cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.FEATURE_TOPOLOGY_SELECT, "topology-apply");
  } else {
    clearFeatureTopologyPreview(state);
  }
  const commandOptions = {...options};
  delete commandOptions.confirm;
  const undoFeatureId = state.panels?.feature?.getSelectedFeatureId?.() ?? null;
  const command = createApplyFeatureTopologyCommand(commandOptions, {label: "编辑海岸"});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    preparePanelRefresh: (targetState, executed, topologyResult) => {
      const featureId = Number(topologyResult?.selectionTarget?.id);
      if (Number.isInteger(featureId) && featureId > 0) targetState.panels?.feature?.setSelectedFeatureId?.(featureId);
    },
    status: "已完成海岸修改。",
    noopStatus: "海岸没有变化。",
    throwOnError: false
  });
  if (result.executed) {
    FEATURE_TOPOLOGY_UI_HISTORY.set(result.command, {
      undoFeatureId,
      redoFeatureId: state.panels?.feature?.getSelectedFeatureId?.() ?? null
    });
    state.panels?.feature?.clearTopologyDraft?.();
  }
  (runtimeUi.updateRuntimePanel || updateRuntimePanel)(documentRef, state);
  (runtimeUi.updateEditingInteractionLock || updateEditingInteractionLock)(state, documentRef);
  return editApiResult(state, result);
}

function deleteRiverViaApi(state, documentRef, riverId, options = {}) {
  const id = normalizeApiInteger(riverId, "河流 ID");
  assertExistingRuleInspection(state.mapRevision, EXISTING_RULE_ACTION.RIVER_DELETE, {id}, options);
  const deletion = executeDeleteWithPreflight(state, documentRef, {
    kind: OBJECT_KIND.RIVER,
    ids: [id],
    createCommand: targetId => createDeleteRiverCommand(targetId),
    label: "API 删除河流",
    options: stripRuleInspectionMetadata(options),
    confirmation: "explicit",
    executeOptions: {noopStatus: "河流不存在，未执行删除。"}
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return deleteApiResult(state, deletion);
}

function setRiverWidthFactorViaApi(state, documentRef, riverId, widthFactor) {
  const id = normalizeApiInteger(riverId, "河流 ID");
  const numeric = Number(widthFactor);
  if (!Number.isFinite(numeric)) throw new Error("河流宽度因子必须是有效数字");
  const command = createSetRiverWidthFactorCommand(id, numeric);
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "河流不存在或宽度因子未变化。",
    status: `已更新河流 #${id} 宽度因子。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function setRiverNoteViaApi(state, documentRef, riverId, body, options = {}) {
  const id = normalizeApiInteger(riverId, "河流 ID");
  const river = state.map?.rivers?.rivers?.find(item => item.id === id);
  const command = createSetRiverNoteCommand(id, body, {name: options.name || river?.name || `河流 #${id}`});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "河流不存在或备注未变化。",
    status: `已更新河流 #${id} 备注。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function renameLakeViaApi(state, documentRef, lakeId, name) {
  return renameObjectViaApi(state, documentRef, OBJECT_KIND.LAKE, lakeId, name, {
    idLabel: "湖泊 ID",
    noopStatus: "湖泊不存在或名称未变化。",
    status: id => `已重命名湖泊 #${id}。`
  });
}

function deleteLakeViaApi(state, documentRef, lakeId, options = {}) {
  const id = normalizeApiInteger(lakeId, "湖泊 ID");
  assertExistingRuleInspection(state.mapRevision, EXISTING_RULE_ACTION.LAKE_DELETE, {id}, options);
  const deletion = executeDeleteWithPreflight(state, documentRef, {
    kind: OBJECT_KIND.LAKE,
    ids: [id],
    createCommand: targetId => createDeleteLakeCommand(targetId),
    label: "API 填平并删除湖泊",
    options: stripRuleInspectionMetadata(options),
    confirmation: "explicit",
    executeOptions: {noopStatus: "湖泊不存在，未执行删除。"}
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return deleteApiResult(state, deletion);
}

function inspectCreateAtCellViaApi(state, domain, input) {
  const normalized = normalizeCellCreateInput(input);
  const actionId = `${domain}.createAtCell`;
  const inspection = createAtCellInspector(domain)(state.map, normalized.cell.id);
  const token = issueCellInspectionToken(state.mapRevision, actionId, normalized);
  return {
    allowed: Boolean(inspection.valid),
    code: inspection.code,
    summary: inspection.summary,
    reasons: inspection.valid ? [] : [{
      code: inspection.code,
      blocking: true,
      details: {...(inspection.details || {})}
    }],
    details: {...(inspection.details || {})},
    cell: {
      ref: {...normalized.cell},
      primaryPackCell: Number.isInteger(inspection.details?.packCell) ? inspection.details.packCell : null,
      stateId: Number.isInteger(inspection.details?.stateId) ? inspection.details.stateId : null,
      provinceId: Number.isInteger(inspection.details?.provinceId) ? inspection.details.provinceId : null
    },
    predicted: inspection.valid ? predictedCreateAtCell(state.map, domain, inspection.details) : null,
    warnings: [],
    ...token
  };
}

function createAtCellViaApi(state, documentRef, domain, input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    const error = new Error("createAtCell 必须提供 cell、inspectionToken 与 expectedRevision");
    error.code = "invalid_argument";
    throw error;
  }
  const normalized = normalizeCellCreateInput(input);
  const actionId = `${domain}.createAtCell`;
  const token = validateCellInspectionToken(
    state.mapRevision,
    input.inspectionToken,
    actionId,
    normalized,
    input.expectedRevision
  );
  if (!token.valid) return createAtCellRefusal(state, token.code, null, token.snapshot);
  const inspection = inspectCreateAtCellViaApi(state, domain, normalized);
  if (!inspection.allowed) return createAtCellRefusal(state, inspection.code, inspection, token.snapshot);

  const revisionBefore = state.mapRevision.getSnapshot();
  const result = createAtCellExecutor(domain)(state, documentRef, normalized.cell.id);
  const revisionAfter = state.mapRevision.getSnapshot();
  if (result.error) {
    const error = new Error(result.error.message || `${actionId} 执行失败`);
    error.code = "create-failed";
    error.details = {
      actionId,
      rollback: {available: true, attempted: true, complete: true},
      mapRevisionBefore: revisionBefore,
      mapRevisionAfter: revisionAfter
    };
    throw error;
  }
  const code = result.executed ? "created" : inspection.code;
  return {
    ...result,
    code,
    inspection,
    created: result.executed ? result.result : null,
    rollback: {
      available: true,
      attempted: Boolean(result.error),
      complete: Boolean(result.error) || !result.executed
    },
    mapRevisionBefore: revisionBefore,
    mapRevisionAfter: revisionAfter
  };
}

function createAtCellRefusal(state, code, inspection = null, snapshot = null) {
  return {
    executed: false,
    noop: true,
    code,
    inspection,
    result: null,
    created: null,
    affected: [],
    effects: {render: "none", selection: "none", runtimeStats: false, pickPanel: false, derived: []},
    error: null,
    history: state.editHistory.getStats(),
    rollback: {available: true, attempted: false, complete: true},
    mapRevisionBefore: snapshot || state.mapRevision.getSnapshot(),
    mapRevisionAfter: state.mapRevision.getSnapshot()
  };
}

function createAtCellInspector(domain) {
  if (domain === "states") return inspectStateCreation;
  if (domain === "provinces") return inspectProvinceCreation;
  if (domain === "cities") return inspectCityCreation;
  throw new Error(`未知 createAtCell 领域：${domain}`);
}

function createAtCellExecutor(domain) {
  if (domain === "states") return addStateViaApi;
  if (domain === "provinces") return addProvinceViaApi;
  if (domain === "cities") return addCityViaApi;
  throw new Error(`未知 createAtCell 领域：${domain}`);
}

function predictedCreateAtCell(map, domain, details = {}) {
  if (domain === "states") {
    return {
      tentativeStateId: map?.politics?.states?.length || 0,
      tentativeProvinceId: map?.politics?.provinces?.length || 0,
      capitalMode: "reuse-burg-or-create",
      seedGridCells: [details.gridCell]
    };
  }
  if (domain === "provinces") {
    return {
      tentativeProvinceId: map?.politics?.provinces?.length || 0,
      stateId: details.stateId,
      seedGridCells: [details.gridCell]
    };
  }
  return {
    tentativeCityId: map?.settlements?.cities?.length || 0,
    tentativeBurgId: map?.pack?.burgs?.length || 0,
    packCell: details.packCell
  };
}

function addCityViaApi(state, documentRef, gridCell) {
  const targetGridCell = normalizeApiInteger(gridCell, "grid cell");
  const command = createAddCityAtCellCommand(targetGridCell);
  const result = executeEditCommand(state, documentRef, command, {
    noopStatus: "目标 grid cell 无效、不是陆地或已存在城市。",
    status: command => {
      const created = command.getResult?.();
      return Number.isInteger(created?.cityId)
        ? `已新增城市 #${created.cityId}。`
        : "已新增城市。";
    },
    preparePanelRefresh: (targetState, executed, created) => {
      if (!Number.isInteger(created?.cityId)) return;
      targetState.cityEdit.lastCreatedCityId = created.cityId;
      targetState.panels.city?.setSelectedCityId(created.cityId);
      targetState.selectionStore.setSelection({object: {kind: OBJECT_KIND.CITY, id: created.cityId}});
    },
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function deleteCityViaApi(state, documentRef, cityId, options = {}) {
  const id = normalizeApiInteger(cityId, "城市 ID");
  assertExistingRuleInspection(state.mapRevision, EXISTING_RULE_ACTION.CITY_DELETE, {id}, options);
  const deletion = executeDeleteWithPreflight(state, documentRef, {
    kind: OBJECT_KIND.CITY,
    ids: [id],
    createCommand: targetId => createDeleteCityCommand(targetId),
    label: "API 删除城市",
    options: stripRuleInspectionMetadata(options),
    confirmation: "explicit",
    executeOptions: {
      noopStatus: "城市不存在或已被删除。",
      preparePanelRefresh: targetState => {
        targetState.selectionStore.clear();
        targetState.panels.city?.setSelectedCityId(null);
      }
    }
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return deleteApiResult(state, deletion);
}

async function moveCityViaApi(state, documentRef, cityId, target, operationContext = null) {
  const id = normalizeApiInteger(cityId, "城市 ID");
  const request = {kind: "city-relocation", cityId: id, target};
  const renderLayers = ["point", "labels", "route", "picking"];
  const effects = {
    render: "draw",
    selection: "refresh",
    runtimeStats: true,
    pickPanel: true,
    affected: objectAffected(OBJECT_KIND.CITY, id),
    derived: ["city-relocation", "route-mesh", "state-statistics", "economy-stale", "zones-stale", "defer:population-points"]
  };
  const response = await executeWorkerMapMutation(state, documentRef, {
    task: ROUTE_PATH_WORKER_TASK,
    targetKind: "city-relocation",
    userLabel: `城市 #${id} 移动`,
    payload: {request},
    includeBindingInPayload: true,
    renderLayers,
    effects,
    assertOutput: async ({state: currentState, sourceMap, binding, output}) => {
      if (currentState.map !== sourceMap || output?.kind !== "route-path" || output?.plan?.request?.kind !== request.kind) {
        const error = new Error(`城市 #${id} 移动准备结果已过期或结构无效`);
        error.code = "route-path-worker-city-result-invalid";
        throw error;
      }
      await assertRoutePathWorkerPlanAsync(output.plan, sourceMap, binding, {yieldToMain: () => yieldMapHandoffDecode(documentRef)});
    },
    createCommand: ({output}) => {
      const preflight = importCityMovePreflight(output.cityPreflight);
      const command = createMoveCityCommand(id, target, {preflight});
      return attachRoutePathWorkerHistory(command, {request, userLabel: `城市 #${id} 移动`, renderLayers, history: output.history});
    },
    rollbackCommand: ({command, map}) => command.revert({map}),
    afterUiRefresh: ({settleRenderContext}) => {
      state.panels.city?.setSelectedCityId(id);
      state.selectionStore.setSelection({object: {kind: OBJECT_KIND.CITY, id}});
      scheduleCityPopulationPointRefresh(state, documentRef, state.map);
      updateRuntimePanel(documentRef, state);
      updateEditingInteractionLock(state, documentRef);
      setFileOperationStatus(documentRef, `已移动城市 #${id}。`);
      settleRenderContext?.();
    }
  }, operationContext);
  return routePathApiResult(response, `移动城市 #${id}`);
}

function addProvinceViaApi(state, documentRef, gridCell) {
  const targetGridCell = normalizeApiInteger(gridCell, "grid cell");
  const command = createAddProvinceAtCellCommand(targetGridCell);
  const result = executeEditCommand(state, documentRef, command, {
    noopStatus: "目标 grid cell 无效、不是陆地或不在已有国家内。",
    status: command => {
      const created = command.getResult?.();
      return Number.isInteger(created?.provinceId)
        ? `已新增省份 #${created.provinceId}。`
        : "已新增省份。";
    },
    refresh: refreshAfterProvinceEdit,
    preparePanelRefresh: (targetState, executed, created) => {
      targetState.provinceEdit.addMode = false;
      targetState.provinceEdit.lastAffected = created?.cells || 0;
      targetState.provinceEdit.sourceProvinceId = created?.provinceId || null;
      if (!Number.isInteger(created?.provinceId)) return;
      targetState.panels.province?.setSelectedProvinceId(created.provinceId);
      targetState.selectionStore.setSelection({object: {kind: OBJECT_KIND.PROVINCE, id: created.provinceId}});
    },
    throwOnError: false
  });
  state.panels.province?.updateAddMode?.(false);
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function deleteProvinceViaApi(state, documentRef, provinceId, options = {}) {
  const id = normalizeApiInteger(provinceId, "省份 ID");
  assertExistingRuleInspection(state.mapRevision, EXISTING_RULE_ACTION.PROVINCE_DELETE, {id}, options);
  const deletion = executeDeleteWithPreflight(state, documentRef, {
    kind: OBJECT_KIND.PROVINCE,
    ids: [id],
    createCommand: targetId => createDeleteProvinceCommand(targetId),
    label: "API 删除省份",
    options: stripRuleInspectionMetadata(options),
    confirmation: "explicit",
    executeOptions: {
      noopStatus: "省份不存在、为中立省份或已被删除。",
      refresh: refreshAfterProvinceEdit,
      preparePanelRefresh: targetState => {
        targetState.provinceEdit.deleteMode = false;
        targetState.provinceEdit.lastAffected = 0;
        targetState.selectionStore.clear();
        targetState.panels.province?.setSelectedProvinceId(0);
      }
    }
  });
  if (deletion.executed) state.panels.province?.updateDeleteMode?.(false);
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return deleteApiResult(state, deletion);
}

function addStateViaApi(state, documentRef, gridCell) {
  const targetGridCell = normalizeApiInteger(gridCell, "grid cell");
  const command = createAddStateAtCellCommand(targetGridCell);
  const trace = createHeightBrushCommitTrace({kind: "state-add", gridCell: targetGridCell});
  const result = executeEditCommand(state, documentRef, command, {
    noopStatus: current => current.getInspection?.()?.summary || "目标 grid cell 无效或不能创建国家。",
    status: command => {
      const created = command.getResult?.();
      return Number.isInteger(created?.stateId)
        ? `已新增国家 #${created.stateId}。`
        : "已新增国家。";
    },
    refresh: refreshAfterStateEdit,
    preparePanelRefresh: (targetState, executed, created) => {
      targetState.stateEdit.addMode = false;
      targetState.stateEdit.lastAffected = created?.cells || 0;
      targetState.stateEdit.sourceStateId = created?.stateId || null;
      if (!Number.isInteger(created?.stateId)) return;
      const object = resolveObject(targetState.map, {kind: OBJECT_KIND.STATE, id: created.stateId}) || {kind: OBJECT_KIND.STATE, id: created.stateId};
      targetState.panels.state?.setTargetStateId(created.stateId);
      targetState.selectionStore.setSelection({object});
    },
    throwOnError: false,
    performanceTrace: trace
  });
  measureHeightBrushCommitStage(trace, "completeMode", () => {
    state.panels.state?.updateAddMode?.(false);
    updateRuntimePanel(documentRef, state);
    updateEditingInteractionLock(state, documentRef);
  });
  if (result.executed) {
    const sample = finishHeightBrushCommitTrace(trace);
    state.healthMonitor?.recordCanvasSample?.("state-add", {
      durationMs: sample.totalMs,
      cells: result.result?.cells || 0,
      stages: sample.stages,
      apply: command.getLastApplyPerformance?.() || null
    });
  }
  return editApiResult(state, result);
}

function deleteStateViaApi(state, documentRef, stateId, options = {}) {
  const id = normalizeApiInteger(stateId, "国家 ID");
  assertExistingRuleInspection(state.mapRevision, EXISTING_RULE_ACTION.STATE_DELETE, {id}, options);
  const deletion = executeDeleteWithPreflight(state, documentRef, {
    kind: OBJECT_KIND.STATE,
    ids: [id],
    createCommand: targetId => createDeleteStateCommand(targetId),
    label: "API 删除国家",
    options: stripRuleInspectionMetadata(options),
    confirmation: "none",
    executeOptions: {
      noopStatus: "国家不存在、为中立国家或已被删除。",
      refresh: refreshAfterStateEdit,
      preparePanelRefresh: targetState => {
        targetState.stateEdit.deleteMode = false;
        targetState.stateEdit.lastAffected = 0;
        targetState.selectionStore.clear();
        targetState.panels.state?.setTargetStateId(0);
      }
    }
  });
  if (deletion.executed) state.panels.state?.updateDeleteMode?.(false);
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return deleteApiResult(state, deletion);
}

function inspectStateMergeViaApi(state, options = {}) {
  assertMapAvailable(state);
  return decorateStateTopologyInspection(state.map, inspectStateMerge(state.map, options));
}

function inspectStateSplitViaApi(state, options = {}) {
  assertMapAvailable(state);
  return decorateStateTopologyInspection(state.map, inspectStateSplit(state.map, options));
}

function mergeStatesViaApi(state, documentRef, options = {}) {
  return executeStateTopologyViaApi(state, documentRef, "merge", options);
}

function splitStateViaApi(state, documentRef, options = {}) {
  return executeStateTopologyViaApi(state, documentRef, "split", options);
}

export function executeStateTopologyViaApi(state, documentRef, operation, options, runtimeUi = {}) {
  assertMapAvailable(state);
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("国家拓扑参数必须是对象");
  if (options.confirm !== true) throw new Error(`${operation === "merge" ? "合并" : "拆分"}国家需要显式传入 {confirm: true}`);
  const {confirm, ...commandOptions} = options;
  commandOptions.refreshSummary = refreshGenerationSummary;
  const command = operation === "merge" ? createMergeStatesCommand(commandOptions) : createSplitStateCommand(commandOptions);
  const beforeUi = captureStateTopologyUiHistory(state);
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: refreshAfterStateEdit,
    preparePanelRefresh: (targetState, executed, topologyResult) => applyStateTopologyUiResult(targetState, documentRef, topologyResult),
    noopStatus: operation === "merge" ? "国家合并预检未通过。" : "国家拆分预检未通过。",
    status: executed => executed.getResult?.()?.selectionTarget?.id
      ? `${operation === "merge" ? "国家合并" : "国家拆分"}完成，当前国家 #${executed.getResult().selectionTarget.id}。`
      : `${operation === "merge" ? "国家合并" : "国家拆分"}完成。`,
    errorStatus: operation === "merge" ? "国家合并失败，地图与界面已保持执行前状态。" : "国家拆分失败，地图与界面已保持执行前状态。",
    throwOnError: false
  });
  if (result.executed) {
    STATE_TOPOLOGY_UI_HISTORY.set(result.command, {
      undo: beforeUi,
      redo: captureStateTopologyUiHistory(state)
    });
  }
  (runtimeUi.updateRuntimePanel || updateRuntimePanel)(documentRef, state);
  (runtimeUi.updateEditingInteractionLock || updateEditingInteractionLock)(state, documentRef);
  return editApiResult(state, result);
}

function applyStateTopologyUiResult(state, documentRef, result) {
  if (!result?.selectionTarget) return;
  const redirects = new Map((result.redirects || []).map(item => [`${item.kind}:${item.from}`, item]));
  const redirectObject = object => {
    const redirect = object ? redirects.get(`${object.kind}:${object.id}`) : null;
    return redirect ? {...object, id: redirect.to} : object;
  };
  if (Array.isArray(state.renderer?.objectHighlights) && redirects.size && typeof state.renderer?.setObjectHighlights === "function") {
    state.renderer.setObjectHighlights(state.renderer.objectHighlights.map(redirectObject));
  }
  if (state.editingObject) {
    const redirectedEditing = redirectObject(state.editingObject);
    if (redirectedEditing !== state.editingObject) state.selectionStore.startEditing(redirectedEditing, {select: false});
  }
  const target = resolveObject(state.map, result.selectionTarget) || result.selectionTarget;
  state.panels.state?.setTargetStateId(result.selectionTarget.id);
  state.selectionStore.setSelection({object: target});
  state.stateEdit.sourceStateId = result.selectionTarget.id;
  const topologyRefresh = result.topologyRefresh || {};
  state.stateEdit.lastAffected = (topologyRefresh.gridCells?.length || 0) + (topologyRefresh.packCells?.length || 0);
  reconcilePersistentObjectHighlights(state, documentRef, {refreshUi: false});
}

function synchronizeStateTopologyHistoryUi(state, command, action) {
  if (command?.domain !== "state-topology") return;
  const stored = STATE_TOPOLOGY_UI_HISTORY.get(command)?.[action === "redo" ? "redo" : "undo"];
  if (stored) {
    restoreStateTopologyUiHistory(state, stored);
    return;
  }
  const inspection = command.getInspection?.();
  const result = command.getResult?.();
  const stateId = action === "redo"
    ? result?.selectionTarget?.id
    : inspection?.operation === "split" ? inspection.sourceStateId : inspection?.survivorStateId;
  if (!Number.isInteger(stateId) || !state.map?.politics?.states?.[stateId] || state.map.politics.states[stateId].removed) return;
  state.panels.state?.setTargetStateId(stateId);
  state.selectionStore.setSelection({object: resolveObject(state.map, {kind: OBJECT_KIND.STATE, id: stateId}) || {kind: OBJECT_KIND.STATE, id: stateId}});
  state.stateEdit.sourceStateId = stateId;
  if (state.editingObject && !resolveObject(state.map, state.editingObject)) {
    state.selectionStore.startEditing({kind: OBJECT_KIND.STATE, id: stateId}, {select: false});
  }
}

function captureStateTopologyUiHistory(state) {
  const selection = state.selectionStore.getSnapshot();
  return {
    selection: cloneStateTopologySelection(selection.selection),
    editingObject: cloneStateTopologyObject(selection.editingObject),
    objectHighlights: Array.isArray(state.renderer?.objectHighlights)
      ? state.renderer.objectHighlights.map(cloneStateTopologyObject).filter(Boolean)
      : [],
    panelStateId: state.panels.state?.getBrush?.().targetStateId ?? null,
    sourceStateId: state.stateEdit.sourceStateId ?? null
  };
}

function restoreStateTopologyUiHistory(state, snapshot) {
  if (snapshot.selection) state.selectionStore.setSelection(cloneStateTopologySelection(snapshot.selection));
  else state.selectionStore.clear();
  if (snapshot.editingObject) state.selectionStore.startEditing(cloneStateTopologyObject(snapshot.editingObject), {select: false});
  else state.selectionStore.stopEditing();
  if (typeof state.renderer?.setObjectHighlights === "function") {
    state.renderer.setObjectHighlights((snapshot.objectHighlights || []).map(cloneStateTopologyObject).filter(Boolean));
  }
  if (Number.isInteger(snapshot.panelStateId)) state.panels.state?.setTargetStateId(snapshot.panelStateId);
  state.stateEdit.sourceStateId = snapshot.sourceStateId ?? null;
}

function cloneStateTopologySelection(selection) {
  return selection?.object ? {...selection, object: cloneStateTopologyObject(selection.object)} : null;
}

function cloneStateTopologyObject(object) {
  return object?.kind ? {...object} : null;
}

function decorateStateTopologyInspection(map, inspection) {
  if (!inspection?.valid) {
    return {
      ...inspection,
      rejection: {code: inspection?.code || "invalid", reason: inspection?.summary || "国家拓扑预检未通过"},
      preview: null
    };
  }
  const stateIds = inspection.operation === "merge"
    ? [inspection.survivorStateId, inspection.victimStateId]
    : [inspection.sourceStateId];
  const stateIdSet = new Set(stateIds);
  const affectedProvinceIds = new Set(inspection.affectedOldProvinceIds || []);
  const military = stateIds.reduce((sum, id) => sum + (map.politics?.states?.[id]?.military?.length || 0), 0);
  const wars = new Set(stateIds.flatMap(id => (map.politics?.states?.[id]?.campaigns || [])
    .filter(item => item && !item.ended && !item.end)
    .map(item => JSON.stringify([item.attacker, item.defender, item.start, item.name])))).size;
  const markets = (map.pack?.markets || map.economy?.markets || []).filter(item => item && stateIdSet.has(Number(item.state))).length;
  const routes = (map.settlements?.routes || []).filter(route => {
    if (!route) return false;
    if (stateIdSet.has(Number(route.state))) return true;
    const fromState = map.settlements?.cities?.[route.from]?.state;
    const toState = map.settlements?.cities?.[route.to]?.state;
    return stateIdSet.has(Number(fromState)) || stateIdSet.has(Number(toState));
  }).length;
  const notes = (map.notes?.notes || []).filter(note => note && (
    (note.kind === "state" && stateIdSet.has(Number(note.objectId ?? note.targetId)))
    || (note.kind === "province" && affectedProvinceIds.has(Number(note.objectId ?? note.targetId)))
  )).length;
  const capital = inspection.operation === "merge"
    ? stateTopologyCityName(map, inspection.capitalCityId)
    : `${stateTopologyCityName(map, inspection.sourceCapitalCityId)} / ${stateTopologyCityName(map, inspection.newCapitalCityId)}`;
  const preview = {
    capital,
    oldProvinceCount: inspection.affectedOldProvinceIds?.length || 0,
    newProvinceCount: inspection.newProvinceIds?.length || 0,
    military,
    wars,
    markets,
    routes,
    notes,
    staleSystems: ["economy", "diplomacy", "military", "zones", "state-markers"]
  };
  preview.rows = [
    {label: "首都", value: preview.capital},
    {label: "旧省 / 新省", value: `${preview.oldProvinceCount} / ${preview.newProvinceCount}`},
    {label: "军团 / 活动战争", value: `${preview.military} / ${preview.wars}`},
    {label: "市场 / 路线 / 备注", value: `${preview.markets} / ${preview.routes} / ${preview.notes}`},
    {label: "需要更新", value: preview.staleSystems.map(key => DERIVED_STALE_LABELS[key]).join("、")}
  ];
  return {...inspection, preview};
}

function stateTopologyCityName(map, cityId) {
  const city = (map.settlements?.cities || []).find(item => item?.id === cityId);
  return city?.name || (Number.isInteger(cityId) ? `城市 #${cityId}` : "无");
}

function renameCityViaApi(state, documentRef, cityId, name) {
  return renameObjectViaApi(state, documentRef, OBJECT_KIND.CITY, cityId, name, {
    idLabel: "城市 ID",
    noopStatus: "城市不存在或名称未变化。",
    status: id => `已重命名城市 #${id}。`
  });
}

function setCityPopulationViaApi(state, documentRef, cityId, population) {
  const id = normalizeApiInteger(cityId, "城市 ID");
  const command = createSetCityPopulationCommand(id, population);
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "城市不存在或人口未变化。",
    status: `已更新城市 #${id} 人口。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function syncCityOwnerViaApi(state, documentRef, cityId, options = {}) {
  const id = normalizeApiInteger(cityId, "城市 ID");
  assertRemainingRuleExecution(state, REMAINING_RULE_ACTION.CITY_OWNER_SYNC, {cityId: id}, options);
  const command = createSyncCityOwnerToCellCommand(id);
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "城市不存在或归属已经与所在 cell 一致。",
    status: `已同步城市 #${id} 归属。`,
    throwOnError: false
  });
  if (result.error?.code) throw result.error;
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function setCityVisualViaApi(state, documentRef, cityId, patch) {
  const id = normalizeApiInteger(cityId, "城市 ID");
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw new Error("城市剪影参数必须是对象");
  const command = createSetCityVisualCommand(id, patch);
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "城市不存在、剪影参数无效或未变化。",
    status: `已更新城市 #${id} 剪影。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function resetCityVisualViaApi(state, documentRef, cityId) {
  const id = normalizeApiInteger(cityId, "城市 ID");
  const command = createResetCityVisualCommand(id);
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "城市不存在或已经使用自动剪影。",
    status: `已恢复城市 #${id} 自动剪影。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function renameProvinceViaApi(state, documentRef, provinceId, name) {
  return renameObjectViaApi(state, documentRef, OBJECT_KIND.PROVINCE, provinceId, name, {
    idLabel: "省份 ID",
    refresh: refreshAfterProvinceEdit,
    noopStatus: "省份不存在或名称未变化。",
    status: id => `已重命名省份 #${id}。`
  });
}

function setProvinceColorViaApi(state, documentRef, provinceId, color) {
  const id = normalizeApiInteger(provinceId, "省份 ID");
  const nextColor = normalizeApiHexColor(color, "省份颜色");
  const province = state.map?.politics?.provinces?.[id] || state.map?.pack?.provinces?.[id];
  const command = createSetProvinceColorCommand(id, nextColor, {beforeColor: province?.color || null});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: refreshAfterProvinceEdit,
    noopStatus: "省份不存在或颜色未变化。",
    status: `已更新省份 #${id} 颜色。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function applyProvinceChangesViaApi(state, documentRef, changes) {
  const normalized = normalizeApiGridChanges(state.map, changes, {field: "province", valueKeys: ["after", "provinceId"], label: "省份", targetKind: "province"});
  const command = createApplyProvinceBrushCommand(normalized, {label: "API 省份归属"});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: refreshAfterProvinceEdit,
    noopStatus: "没有需要更新的省份归属。",
    status: `已通过 API 更新 ${normalized.length} 个 grid cells 的省份归属。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function renameStateViaApi(state, documentRef, stateId, name) {
  return renameObjectViaApi(state, documentRef, OBJECT_KIND.STATE, stateId, name, {
    idLabel: "国家 ID",
    refresh: refreshAfterStateEdit,
    noopStatus: "国家不存在或名称未变化。",
    status: id => `已重命名国家 #${id}。`
  });
}

function setStateColorViaApi(state, documentRef, stateId, color) {
  const id = normalizeApiInteger(stateId, "国家 ID");
  const nextColor = normalizeApiHexColor(color, "国家颜色");
  const beforeColor = state.map?.politics?.states?.[id]?.color || null;
  const command = createSetStateColorCommand(id, nextColor, {beforeColor});
  const result = executeStateColorWithTrace(state, documentRef, command, {
    context: {map: state.map},
    refresh: refreshAfterStateEdit,
    noopStatus: "国家不存在或颜色未变化。",
    status: `已更新国家 #${id} 颜色。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function executeStateColorWithTrace(state, documentRef, command, options) {
  const trace = createHeightBrushCommitTrace({kind: "state-color"});
  const previousTrace = state.stateEdit.activeCommitTrace;
  state.stateEdit.activeCommitTrace = trace;
  let result;
  try {
    result = executeEditCommand(state, documentRef, command, {...options, performanceTrace: trace});
  } finally {
    state.stateEdit.activeCommitTrace = previousTrace;
  }
  if (result.executed) {
    const sample = finishHeightBrushCommitTrace(trace);
    state.healthMonitor?.recordCanvasSample?.("state-color", {durationMs: sample.totalMs, stages: sample.stages});
  }
  return result;
}

function setStateGovernmentViaApi(state, documentRef, stateId, governmentKey, options = {}) {
  const id = normalizeApiInteger(stateId, "国家 ID");
  const key = String(governmentKey || "").trim();
  if (!key) throw new Error("政体 key 不能为空");
  const command = createSetStateGovernmentCommand(id, key, {formName: options?.formName});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: refreshAfterStateEdit,
    noopStatus: "国家不存在、政体无效或政体未变化。",
    status: `已更新国家 #${id} 政体。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function setStateCapitalViaApi(state, documentRef, stateId, cityId, options = {}) {
  const id = normalizeApiInteger(stateId, "国家 ID");
  const capitalId = normalizeApiInteger(cityId, "城市 ID");
  assertRemainingRuleExecution(state, REMAINING_RULE_ACTION.CAPITAL_CHANGE, {stateId: id, cityId: capitalId}, options);
  const city = state.map?.settlements?.cities?.[capitalId];
  const burgId = Number(city?.burgId ?? city?.burg ?? capitalId);
  const command = createSetStateCapitalCommand(id, burgId);
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: refreshAfterStateEdit,
    noopStatus: "国家或城市不存在、城市不属于该国或已经是首都。",
    status: `已把城市 #${capitalId} 设为国家 #${id} 首都。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function setStatesGovernmentBatchViaApi(state, documentRef, stateIds, governmentKey) {
  if (!Array.isArray(stateIds)) throw new Error("国家 ID 必须是数组");
  const ids = [...new Set(stateIds.map(value => normalizeApiInteger(value, "国家 ID")))];
  const key = String(governmentKey || "").trim();
  if (!key) throw new Error("政体 key 不能为空");
  const command = createSetStatesGovernmentBatchCommand(ids, key);
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: refreshAfterStateEdit,
    noopStatus: "没有可调整政体的国家。",
    status: `已批量更新 ${ids.length} 个国家的政体。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function applyStateChangesViaApi(state, documentRef, changes) {
  const normalized = normalizeApiGridChanges(state.map, changes, {field: "state", valueKeys: ["after", "stateId"], label: "国家", targetKind: "state"});
  const command = createApplyStateBrushCommand(normalized, {label: "API 国家归属"});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: refreshAfterStateEdit,
    noopStatus: "没有需要更新的国家归属。",
    status: `已通过 API 更新 ${normalized.length} 个 grid cells 的国家归属。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function applyHeightChangesViaApi(state, documentRef, changes, options = {}) {
  if (!Array.isArray(changes)) throw new Error("高度变更必须是数组");
  assertExistingRuleInspection(state.mapRevision, EXISTING_RULE_ACTION.HEIGHT_EDIT_REGION, {changes}, options);
  const normalized = normalizeApiGridChanges(state.map, changes, {field: "h", valueKeys: ["after", "height"], label: "高度", clamp: [0, 100]});
  const semanticOptions = stripRuleInspectionMetadata(options);
  const label = String(semanticOptions.label || "API 高度编辑").trim() || "API 高度编辑";
  const command = createApplyHeightBrushCommand(normalized, {label});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: refreshAfterHeightApiEdit,
    noopStatus: "没有需要更新的高度。",
    status: `已通过 API 更新 ${normalized.length} 个 grid cells 的高度。`,
    throwOnError: false
  });
  if (state.heightEdit) {
    state.heightEdit.lastAffected = result.executed ? normalized.length : 0;
    state.heightEdit.lastHeight = result.executed ? summarizeChangedHeights(normalized) : "none";
    state.heightEdit.lastDelta = result.executed ? summarizeChangedHeightDelta(normalized) : "none";
  }
  updateRuntimePanel(documentRef, state);
  updatePickPanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function inspectHeightSemanticAction(state, kind, options = {}, program = null) {
  assertMapAvailable(state);
  if (!options || typeof options !== "object" || Array.isArray(options)) throw apiActionError("invalid_argument", "高度语义工具参数必须是对象");
  const normalized = {...options};
  delete normalized.inspectionToken;
  delete normalized.includeChanges;
  delete normalized.changeOffset;
  delete normalized.changeLimit;
  delete normalized._includeAllChanges;
  let inspection;
  let changes;
  if (kind === "global-transform") {
    inspection = inspectGlobalHeightChanges(state.map, normalized);
    changes = inspection.valid ? getGlobalHeightChanges(state.map, normalized) : [];
  } else if (kind === "terrain-template") {
    inspection = inspectHeightTerrainTemplate(state.map, normalized);
    changes = inspection.valid ? getHeightTerrainTemplateChanges(state.map, normalized) : [];
  } else if (kind === "terrain-program") {
    inspection = inspectHeightTerrainTemplateProgram(state.map, program, normalized);
    changes = inspection.valid ? getHeightTerrainTemplateProgramChanges(state.map, program, normalized) : [];
  } else if (kind === "range-transform") {
    inspection = inspectHeightRangeTransform(state.map, normalized);
    changes = inspection.valid ? getHeightRangeTransformChanges(state.map, normalized) : [];
  } else if (kind === "selection-smoothing") {
    const plan = createHeightSelectionSmoothingPlan(state.map, normalized);
    inspection = plan.inspection;
    changes = inspection.valid ? plan.changes : [];
  } else {
    throw apiActionError("invalid_argument", `未知高度语义工具：${kind}`);
  }
  const inspectionToken = heightSemanticInspectionToken(state.map, kind, changes, program);
  const sample = changes.slice(0, 12).map(change => ({gridCell: change.gridCell, before: change.before, after: change.after}));
  const includeAll = options._includeAllChanges === true;
  const includeChanges = includeAll || options.includeChanges === true;
  const offset = includeAll ? 0 : normalizeHeightChangePageInteger(options.changeOffset, 0, 0, changes.length);
  const limit = includeAll ? changes.length : normalizeHeightChangePageInteger(options.changeLimit, 100, 1, 200);
  const pageChanges = includeChanges
    ? changes.slice(offset, offset + limit).map(change => ({gridCell: change.gridCell, before: change.before, after: change.after}))
    : undefined;
  return {
    ...inspection,
    inspectionToken,
    changeSample: sample,
    ...(includeChanges ? {
      changes: pageChanges,
      changePage: {
        offset,
        limit,
        returned: pageChanges.length,
        total: changes.length,
        hasMore: offset + pageChanges.length < changes.length
      }
    } : {})
  };
}

function applyHeightSemanticAction(state, documentRef, kind, options = {}, program = null) {
  const inspection = inspectHeightSemanticAction(state, kind, options, program);
  if (!inspection.valid) return {...inspection, executed: false, history: state.editHistory.getStats()};
  if (!options.inspectionToken) throw apiActionError("inspection_required", "请先调用对应 inspect 方法并传入 inspectionToken");
  if (String(options.inspectionToken) !== inspection.inspectionToken) throw apiActionError("operation_obsolete", "地图、选区或参数已变化，请重新预检高度工具");
  const label = heightSemanticActionLabel(kind, options, program);
  const planOptions = {...options, _includeAllChanges: true};
  const plan = inspectHeightSemanticAction(state, kind, planOptions, program);
  const result = applyHeightChangesViaApi(state, documentRef, plan.changes, {label});
  if (result.executed && kind === "global-transform" && options.action === "disrupt") state.heightEdit.globalToolSeed = Number(options.seed) || 0;
  if (result.executed && kind === "terrain-template" && heightTerrainTemplateUsesSeed(options.templateId)) state.heightEdit.terrainTemplateSeed = Number(options.seed) || 0;
  if (result.executed && kind === "terrain-program" && heightTerrainTemplateProgramUsesSeed(program)) state.heightEdit.terrainTemplateSeed = Number(options.seed) || 0;
  return {...result, inspection: {...inspection, changes: undefined}};
}

function normalizeHeightChangePageInteger(value, fallback, min, max) {
  if (value === undefined || value === null || value === "") return fallback;
  const number = Number(value);
  if (!Number.isInteger(number) || number < min || number > max) throw apiActionError("invalid_argument", `高度变更分页值必须是 ${min}..${max} 的整数`);
  return number;
}

function heightSemanticActionLabel(kind, options, program) {
  if (kind === "global-transform") return options.action === "smooth" ? "全局平滑" : "全局扰动";
  if (kind === "terrain-template") return heightTerrainTemplateLabel(options.templateId);
  if (kind === "terrain-program") return String(program?.name || "多步骤地形模板");
  if (kind === "range-transform") return conditionalHeightTransformLabel(options.operator);
  return "平滑所选范围";
}

function heightSemanticInspectionToken(map, kind, changes, program) {
  let hash = 2166136261;
  for (const character of `${kind}|${map?.metadata?.seed || ""}|${map?.grid?.cells?.h?.length || 0}|${JSON.stringify(program || null)}`) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16777619);
  }
  for (const change of changes) {
    hash ^= Number(change.gridCell) || 0;
    hash = Math.imul(hash, 16777619);
    hash ^= (Number(change.before) || 0) << 8 | (Number(change.after) || 0);
    hash = Math.imul(hash, 16777619);
  }
  return `height-v1-${(hash >>> 0).toString(16).padStart(8, "0")}`;
}

function inspectSeafloorResetViaApi(state, options = {}) {
  assertMapAvailable(state);
  const plan = buildSeafloorResetPlan(state.map, {seed: options.seed});
  const inspection = {
    valid: plan.stats.oceanCells > 0 && plan.stats.changedCells > 0,
    seed: plan.seed,
    topologyChecksum: plan.topologyChecksum,
    resultChecksum: plan.resultChecksum,
    ...plan.stats
  };
  return {
    ...inspection,
    inspectionToken: seafloorInspectionToken(inspection),
    notice: inspection.valid
      ? `可重设 ${inspection.oceanCells} 处开放海洋，形成大陆架、陆坡、洋中脊与海沟。`
      : inspection.oceanCells ? "当前海底无需调整。" : "当前地图没有可重设的开放海洋。"
  };
}

async function applySeafloorResetViaAction(state, documentRef, options = {}, operationContext) {
  if (options.confirm !== true) throw apiActionError("confirmation_required", "重设海底会连同洋流、气候和全部世界派生重算，需要显式传入 {confirm: true}");
  const inspection = inspectSeafloorResetViaApi(state, options);
  if (!inspection.valid) return {...inspection, executed: false};
  if (!options.inspectionToken) throw apiActionError("inspection_required", "请先调用 edit.height.inspectSeafloorReset 并传入 inspectionToken");
  if (String(options.inspectionToken) !== inspection.inspectionToken) throw apiActionError("operation_obsolete", "地图或海陆拓扑已变化，请重新预检海底重设");
  const seafloorPlan = buildSeafloorResetPlan(state.map, {seed: inspection.seed});
  return applyOceanCurrentWorldRebuildViaAction(state, documentRef, {confirm: true, seed: options.worldSeed, seafloorPlan}, operationContext);
}

function seafloorInspectionToken(inspection) {
  return `seafloor-v1-${inspection.seed}-${inspection.topologyChecksum}-${inspection.resultChecksum}`;
}

function apiActionError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function assignBiomeCellsViaApi(state, documentRef, biomeId, gridCellIds, options = {}) {
  assertMapAvailable(state);
  if (!Array.isArray(gridCellIds)) throw new Error("生物群系 grid cells 必须是数组");
  const target = normalizeApiInteger(biomeId, "生物群系 ID");
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("生物群系分配参数必须是对象");
  const semanticOptions = stripRuleInspectionMetadata(options);
  assertExistingRuleInspection(state.mapRevision, EXISTING_RULE_ACTION.BIOME_ASSIGN, {
    biomeId: target,
    gridCellIds,
    options: semanticOptions
  }, options);
  const changes = buildBiomeAssignmentChanges(state.map, target, gridCellIds, semanticOptions);
  const command = createApplyBiomeAssignmentCommand(changes, {label: "API 生物群系归属"});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    status: executed => `已通过 API 更新 ${executed.getResult?.().gridCells || 0} 个 grid cells 的生物群系。`,
    noopStatus: "生物群系归属没有变化。",
    throwOnError: false
  });
  state.biomeEdit.lastAffected = result.executed ? changes.length : 0;
  state.biomeEdit.preview = null;
  updateBiomePanel(state);
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

export function inspectSuitabilityViaApi(state, gridCellIds, options = {}) {
  assertMapAvailable(state);
  if (!Array.isArray(gridCellIds)) throw new Error("适居度 grid cells 必须是数组");
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("适居度预检参数必须是对象");
  return inspectSuitabilityEdit(state.map, gridCellIds, options);
}

export function applySuitabilityViaApi(state, documentRef, gridCellIds, options = {}, runtimeUi = {}) {
  assertMapAvailable(state);
  if (!Array.isArray(gridCellIds)) throw new Error("适居度 grid cells 必须是数组");
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("适居度编辑参数必须是对象");
  const changes = buildSuitabilityChanges(state.map, gridCellIds, options);
  const command = createApplySuitabilityCommand(changes, {label: options.label || "API 数值适居度"});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    ...(runtimeUi.refresh ? {refresh: runtimeUi.refresh} : {}),
    ...(runtimeUi.refreshPanels !== undefined ? {refreshPanels: runtimeUi.refreshPanels} : {}),
    status: executed => {
      const summary = executed.getResult?.();
      return `已通过 API 更新 ${summary?.gridCells || 0} 个 grid cells 的数值适居度。`;
    },
    noopStatus: "数值适居度没有变化。",
    throwOnError: false
  });
  state.suitabilityEdit.lastAffected = result.executed ? changes.length : 0;
  state.suitabilityEdit.preview = null;
  (runtimeUi.updateBiomePanel || updateBiomePanel)(state);
  (runtimeUi.updateRuntimePanel || updateRuntimePanel)(documentRef, state);
  (runtimeUi.updateEditingInteractionLock || updateEditingInteractionLock)(state, documentRef);
  return editApiResult(state, result);
}

export function inspectPopulationAdjustmentViaApi(state, target, options = {}) {
  assertMapAvailable(state);
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("人口调整预检参数必须是对象");
  return inspectPopulationAdjustment(state.map, target, options);
}

export function applyPopulationAdjustmentViaApi(state, documentRef, target, options = {}, runtimeUi = {}, operationContext = null) {
  assertMapAvailable(state);
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("人口调整参数必须是对象");
  if (operationContext) {
    return applyPopulationMutationViaWorker(state, documentRef, {
      request: {kind: "adjustment", target, delta: options.delta, label: options.label || "区域人口增减"},
      operationContext,
      runtimeUi,
      userLabel: "区域人口调整"
    });
  }
  const plan = buildPopulationAdjustmentPlan(state.map, target, options);
  const command = createApplyPopulationAdjustmentCommand(plan, {label: options.label || "区域人口增减"});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    ...(runtimeUi.refresh ? {refresh: runtimeUi.refresh} : {}),
    ...(runtimeUi.refreshPanels !== undefined ? {refreshPanels: runtimeUi.refreshPanels} : {}),
    status: executed => {
      const summary = executed.getResult?.();
      return `已调整 ${summary?.packCells || 0} 个人口 cells 和 ${summary?.cities || 0} 个城市。`;
    },
    noopStatus: "区域人口没有变化。",
    throwOnError: false
  });
  (runtimeUi.updatePopulationPanel || updatePopulationPanel)(state);
  (runtimeUi.updateRuntimePanel || updateRuntimePanel)(documentRef, state);
  (runtimeUi.updateEditingInteractionLock || updateEditingInteractionLock)(state, documentRef);
  return editApiResult(state, result);
}

export function inspectPopulationTransferViaApi(state, source, target, options = {}) {
  assertMapAvailable(state);
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("人口转移预检参数必须是对象");
  return inspectPopulationTransfer(state.map, source, target, options);
}

export function applyPopulationTransferViaApi(state, documentRef, source, target, options = {}, runtimeUi = {}, operationContext = null) {
  assertMapAvailable(state);
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("人口转移参数必须是对象");
  if (options.confirm !== true) throw new Error("区域人口转移会同时改写两个区域，需要显式传入 {confirm: true}");
  if (operationContext) {
    return applyPopulationMutationViaWorker(state, documentRef, {
      request: {kind: "transfer", source, target, amount: options.amount, confirm: true, label: options.label || "区域人口转移"},
      operationContext,
      runtimeUi,
      userLabel: "区域人口转移"
    });
  }
  const plan = buildPopulationTransferPlan(state.map, source, target, options);
  const command = createApplyPopulationTransferCommand(plan, {label: options.label || "区域人口转移"});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    ...(runtimeUi.refresh ? {refresh: runtimeUi.refresh} : {}),
    ...(runtimeUi.refreshPanels !== undefined ? {refreshPanels: runtimeUi.refreshPanels} : {}),
    status: executed => {
      const summary = executed.getResult?.();
      return `已转移 ${summary?.amount || 0} 人口，更新 ${summary?.packCells || 0} 个人口 cells 和 ${summary?.cities || 0} 个城市。`;
    },
    noopStatus: "区域人口没有变化。",
    throwOnError: false
  });
  (runtimeUi.updatePopulationPanel || updatePopulationPanel)(state);
  (runtimeUi.updateRuntimePanel || updateRuntimePanel)(documentRef, state);
  (runtimeUi.updateEditingInteractionLock || updateEditingInteractionLock)(state, documentRef);
  return editApiResult(state, result);
}

async function applyPopulationMutationViaWorker(state, documentRef, {request, operationContext, runtimeUi, userLabel}) {
  const renderLayers = ["surface", "point", "labels", "picking"];
  const targets = request.kind === "transfer" ? [request.source, request.target] : [request.target];
  const effects = {
    render: "draw",
    selection: "refresh",
    runtimeStats: true,
    pickPanel: true,
    affected: systemAffected("population-adjustment", targets.map(target => ({kind: target.scope, id: target.id}))),
    derived: ["population-carrying", "population-stats", "point-layers", "labels", "object-panels", "economy-demand", "derived-stale"]
  };
  const sourceMap = state.map;
  const sourceRevision = state.mapRevision.getCoreSnapshot();
  const sourceFingerprint = await fingerprintPopulationSourceAsync(sourceMap, request);
  operationContext?.throwIfCancelled?.();
  const currentRevision = state.mapRevision.getCoreSnapshot();
  if (state.map !== sourceMap
    || currentRevision.mapIdentity !== sourceRevision.mapIdentity
    || Number(currentRevision.mapRevision) !== Number(sourceRevision.mapRevision)
    || Number(currentRevision.topologyRevision) !== Number(sourceRevision.topologyRevision)) {
    const error = new Error(`${userLabel}来源在指纹计算期间已发生变化`);
    error.code = "operation_obsolete";
    throw error;
  }
  return executeWorkerMapMutation(state, documentRef, {
    task: POPULATION_WORKER_TASK,
    targetKind: "population",
    userLabel,
    payload: {request, sourceFingerprint},
    includeBindingInPayload: true,
    renderLayers,
    effects,
    assertOutput: ({state: currentState, sourceMap, binding, output}) => {
      if (currentState.map !== sourceMap) {
        const error = new Error(`${userLabel}准备结果已被新的地图状态取代`);
        error.code = "operation_obsolete";
        throw error;
      }
      validatePopulationWorkerOutput({
        binding,
        output,
        expectation: {kind: "population", requestKind: request.kind, sourceFingerprint}
      });
    },
    createCommand: ({output, result}) => attachPopulationWorkerHistory(createDomainPatchCommand({
      patch: output.patch,
      policy: getPopulationWorkerPatchPolicy(state.map, output.patch),
      label: request.label,
      historyDomain: request.kind === "transfer" ? "population-transfer" : "population-adjustment",
      effects,
      result
    }), {request, label: userLabel, renderLayers}),
    afterUiRefresh: () => {
      (runtimeUi.updatePopulationPanel || updatePopulationPanel)(state);
      (runtimeUi.updateRuntimePanel || updateRuntimePanel)(documentRef, state);
      (runtimeUi.updateEditingInteractionLock || updateEditingInteractionLock)(state, documentRef);
      setFileOperationStatus(documentRef, request.kind === "transfer" ? "已转移区域人口。" : "已调整区域人口。");
    }
  }, operationContext);
}

function attachPopulationWorkerHistory(command, metadata) {
  Object.defineProperty(command, "workerHistory", {
    value: Object.freeze({
      task: POPULATION_WORKER_TASK,
      kind: metadata.request.kind,
      label: metadata.label,
      request: structuredClone(metadata.request),
      renderLayers: Object.freeze([...metadata.renderLayers])
    })
  });
  return attachManagementSummary(command);
}

async function rebuildHeightDerivedViaAction(state, documentRef, scope, options = {}, operation = null) {
  assertMapAvailable(state);
  if (options?.confirm !== true) throw new Error("高度派生重建会改写当前地图派生数据，需要显式传入 {confirm: true}");
  const before = regenerationApiSummary(state.map);
  const kinds = scope === "all"
    ? [...HEIGHT_BASE_REBUILD_STEPS, ...HEIGHT_DOWNSTREAM_REBUILD_STEPS]
    : scope === "base"
      ? [...HEIGHT_BASE_REBUILD_STEPS]
      : [...HEIGHT_DOWNSTREAM_REBUILD_STEPS];
  const constraintBundle = captureRegenerationConstraintBundle(state.map, {closure: ["world"]});
  const label = `高度${scope === "all" ? "全部" : scope === "base" ? "基础" : "下游"}派生重建`;
  const renderLayers = [...RENDER_PREPARATION_LAYERS];
  const response = await executeWorkerMapMutation(state, documentRef, {
    task: HEIGHT_DERIVED_WORKER_TASK,
    targetKind: "height-derived",
    userLabel: label,
    payload: {scope},
    renderLayers,
    effects: {
      ...REGENERATION_TRANSACTION_EFFECTS,
      affected: kinds.map(id => ({kind: "system", id}))
    },
    assertOutput: ({binding, renderBinding, output}) => validateFoundationWorkerOutput({task: HEIGHT_DERIVED_WORKER_TASK, binding, renderBinding, output}),
    createCommand: ({output, result, effects}) => createWorkerRegenerationPatchCommand(state.map, {
      patch: output.patch,
      policy: getHeightDerivedPatchPolicy(scope, result.changedKinds),
      label,
      historyDomain: "height-derived",
      effects,
      result,
      workerHistory: {
        task: REGENERATION_WORKER_TASK,
        kind: "height-derived",
        label,
        renderLayers,
        refresh: output.refresh
      },
      restoreLockedSnapshots: currentMap => restoreExplicitLockedSocialSnapshots(currentMap, constraintBundle),
      affectedFactory: () => kinds.map(id => ({kind: "system", id}))
    }),
    assertCommitted: () => constraintBundle.assertDomain(state.map, "world", "after")
  }, operation);
  return {
    ...response,
    scope,
    before,
    after: response.executed ? regenerationApiSummary(state.map) : before,
    staleSystems: [...(state.map?.metadata?.derivedStale?.systems || [])],
    history: state.editHistory.getStats(),
    effects: ["map-derived", "renderer", "runtime-panel", "height-panel", "object-index"]
  };
}

async function applyEditedHeightDerivedViaAction(state, documentRef, options, operation) {
  assertMapAvailable(state);
  if (options?.confirm !== true) throw new Error("应用高度编辑需要显式传入 {confirm: true}");
  const scope = "all";
  const before = regenerationApiSummary(state.map);
  const kinds = [...HEIGHT_BASE_REBUILD_STEPS, ...HEIGHT_DOWNSTREAM_REBUILD_STEPS];
  const label = "更新高度编辑影响";
  const map = state.map;
  let computed = null;
  const previewed = new Set();
  let previewFrame = 0;
  const footprint = map.metadata?.derivedStale?.heightEdits;
  const crossesShore = !footprint || Object.entries(footprint).some(([cell, before]) => (before >= 20) !== (map.grid.cells.h[cell] >= 20));
  // Brush previews have already installed the local shoreline and terrain.
  // These attributes serve every resident view, including a view opened later.
  const resident = state.renderer?.canPresentGpuResidentColorMode?.(state.renderer.colorMode);
  const renderLayers = resident
    ? crossesShore ? ["shore", "state-paths", "province-paths", "political", "line", "point", "route", "river", "picking", "labels"] : ["point"]
    : [...RENDER_PREPARATION_LAYERS];
  const mutation = {
    task: HEIGHT_DERIVED_WORKER_TASK,
    targetKind: "height-derived",
    userLabel: "高度改动",
    payload: {scope, mode: "edited-height", localColors: Boolean(resident), localPicking: Boolean(state.renderer?.objectPickingIndex)},
    renderLayers,
    onWorkerProgress(stage, detail) {
      if (stage !== "height-view-cells") return false;
      if (state.map !== map || operation?.signal?.aborted || !state.renderer?.cellAttributeStore) return true;
      const cells = Object.create(map.grid.cells), ids = [];
      for (const field of HEIGHT_VIEW_FIELDS) cells[field] = Object.create(map.grid.cells[field] || null);
      for (const [id, ...values] of detail.rows) {
        if (!Number.isInteger(id) || id < 0 || id >= cells.h.length) continue;
        ids.push(id);
        previewed.add(id);
        HEIGHT_VIEW_FIELDS.forEach((field, index) => { cells[field][id] = values[index]; });
      }
      if (!ids.length) return true;
      state.renderer.refreshCellAttributeCells(ids, {...map, grid: {...map.grid, cells}});
      if (!previewFrame) previewFrame = documentRef.defaultView.requestAnimationFrame(() => {
        previewFrame = 0;
        if (state.map === map && !operation?.signal?.aborted) state.renderer.draw();
      });
      return true;
    },
    effects: {
      ...REGENERATION_TRANSACTION_EFFECTS,
      affected: kinds.map(id => ({kind: "system", id}))
    },
    followActiveView: true,
    assertOutput: ({binding, renderBinding, output}) => {
      validateFoundationWorkerOutput({task: HEIGHT_DERIVED_WORKER_TASK, binding, renderBinding, output});
      computed = {patch: output.patch, result: output.result, refresh: output.refresh};
    },
    createCommand: ({output, result, effects}) => createWorkerRegenerationPatchCommand(state.map, {
      patch: output.patch,
      policy: editedHeightPatchPolicy(output.patch),
      label,
      historyDomain: "height-derived",
      effects,
      result,
      workerHistory: {
        task: REGENERATION_WORKER_TASK,
        kind: "height-derived",
        label,
        renderLayers: output.refresh?.renderLayers || renderLayers,
        refresh: output.refresh
      },
      affectedFactory: () => kinds.map(id => ({kind: "system", id}))
    })
  };
  let response;
  for (let attempt = 0; ; attempt++) {
    const presentation = createWorkerRegenerationRenderContextToken(state, "height-derived");
    const revision = state.mapRevision.getCoreSnapshot().mapRevision;
    const primary = ({"states": "state-paths", "governments": "state-paths", "diplomacy": "state-paths",
      "provinces": "province-paths", "population": "point"})[state.renderer?.colorMode] || "shore";
    mutation.renderLayers = renderLayers.includes(primary) ? [primary, ...renderLayers.filter(layer => layer !== primary)] : renderLayers;
    try {
      response = await executeWorkerMapMutation(state, documentRef, mutation, operation);
      break;
    } catch (error) {
      if (previewFrame) documentRef.defaultView.cancelAnimationFrame(previewFrame);
      previewFrame = 0;
      if (state.map === map && previewed.size) {
        const ids = [...previewed];
        for (let offset = 0; offset < ids.length && state.map === map; offset += 256) {
          state.renderer.refreshCellAttributeCells(ids.slice(offset, offset + 256));
          if (offset + 256 < ids.length) await yieldToBrowser(documentRef);
        }
        if (state.map === map) state.renderer.draw();
      }
      previewed.clear();
      if (error?.code !== "operation_obsolete" || attempt >= 19 || state.map !== map ||
          state.mapRevision.getCoreSnapshot().mapRevision !== revision ||
          createWorkerRegenerationRenderContextToken(state, "height-derived") === presentation) throw error;
      operation?.throwIfCancelled?.();
      if (computed) mutation.payload = {...mutation.payload, mode: "present-edited-height", computed,
        localPicking: Boolean(state.renderer?.objectPickingIndex)};
    }
  }
  return {
    ...response,
    scope,
    before,
    after: response.executed ? regenerationApiSummary(state.map) : before,
    staleSystems: [...(state.map?.metadata?.derivedStale?.systems || [])],
    history: state.editHistory.getStats(),
    effects: ["map-derived", "renderer", "runtime-panel", "height-panel", "object-index"]
  };
}

function heightDerivedRebuildFailureMessage(error) {
  if (error?.name === "AbortError" || error?.code === "operation_cancelled") return "高度派生重建已取消。";
  if (error?.code === "operation_obsolete") return "地图已发生变化，本次高度派生结果未应用。";
  if (error?.code === "regeneration_lock_conflict") return "锁定数据本身已损坏或缺少依赖，请检查对应对象后重试。";
  return "高度派生重建失败，当前地图未应用本次更改。";
}

function inspectMarketAssignmentViaApi(state, marketId, packCellIds) {
  assertMapAvailable(state);
  const changes = buildMarketAssignmentChanges(createMapArchiveInput(state), marketId, packCellIds);
  return {
    marketId: Number(marketId),
    packCellIds: changes.map(change => change.packCell),
    ...inspectMarketAssignment(state.map, changes)
  };
}

function assignMarketCellsViaApi(state, documentRef, marketId, packCellIds, options = {}, operationContext = null) {
  assertMapAvailable(state);
  const changes = buildMarketAssignmentChanges(state.map, marketId, packCellIds);
  const preview = inspectMarketAssignment(state.map, changes);
  if (!preview.valid) throw new Error(`市场归属预检失败：无效市场 ${preview.invalidMarketCells}，水域 ${preview.waterCells}`);
  if (options?.confirm !== true) throw new Error(`市场归属会重算经济链（跨国 ${preview.crossStateCells} cells、无国家 ${preview.unassignedStateCells} cells），需要显式传入 {confirm: true}`);
  const command = createApplyMarketAssignmentCommand(changes, {label: options.label || "API 市场归属"});
  if (operationContext) {
    return applyEconomyMutationViaWorker(state, documentRef, {
      request: {kind: "market-assignment", changes, confirm: true, label: command.label},
      command,
      operationContext,
      userLabel: "市场归属"
    }).then(response => ({...response, preview}));
  }
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    afterRefresh: () => refreshGenerationSummary(state.map),
    noopStatus: "没有需要更新的市场归属。",
    status: `已通过 API 更新 ${changes.length} 个 pack cells 的市场归属并重算经济链。`,
    throwOnError: true
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return {...editApiResult(state, result), preview};
}

function rebuildEconomyViaApi(state, documentRef, options = {}, operationContext = null) {
  assertMapAvailable(state);
  if (options?.confirm !== true) throw new Error("经济链重算会改写生产、交易、价格压力和财政，需要显式传入 {confirm: true}");
  if (operationContext) {
    const command = createRebuildEconomyCommand({label: options.label || "API 重算经济链"});
    return applyEconomyMutationViaWorker(state, documentRef, {
      request: {kind: "rebuild", confirm: true, label: command.label},
      command,
      operationContext,
      userLabel: "经济链"
    });
  }
  return editApiResult(state, rebuildEconomyViaAction(state, documentRef, {label: options.label || "API 重算经济链"}));
}

async function applyEconomyMutationViaWorker(state, documentRef, {request, command, operationContext, userLabel}) {
  const renderLayers = ["point", "labels", "picking"];
  return executeWorkerMapMutation(state, documentRef, {
    task: ECONOMY_WORKER_TASK,
    targetKind: "economy",
    userLabel,
    payload: {request},
    includeBindingInPayload: true,
    renderLayers,
    effects: command.effects,
    assertOutput: ({state: currentState, sourceMap, binding, renderBinding, output}) => {
      if (currentState.map !== sourceMap) {
        const error = new Error(`${userLabel}准备结果已被新的地图状态取代`);
        error.code = "operation_obsolete";
        throw error;
      }
      if (output?.kind !== "economy"
        || typeof output?.plan?.sourceFingerprint !== "string"
        || !output.plan.sourceFingerprint
        || output?.plan?.request?.kind !== request.kind) {
        const error = new Error(`${userLabel}准备结果结构无效`);
        error.code = "economy-worker-result-invalid";
        throw error;
      }
      validateEconomyDiplomacyMilitaryWorkerOutput({kind: "economy", sourceMap, binding, renderBinding, output, policy: getEconomyWorkerPatchPolicy(sourceMap, output.patch)});
    },
    createCommand: ({output, result, effects}) => attachEconomyWorkerHistory(createDomainPatchCommand({
      patch: output.patch,
      policy: getEconomyWorkerPatchPolicy(state.map, output.patch),
      label: command.label,
      historyDomain: "economy",
      effects,
      result
    }), {request, label: userLabel, renderLayers}),
    afterUiRefresh: () => {
      updateEconomyPanel(state);
      updateRuntimePanel(documentRef, state);
      setFileOperationStatus(documentRef, request.kind === "rebuild"
        ? "已重算经济链。"
        : "已应用市场归属并重算经济链。");
    }
  }, operationContext);
}

function attachEconomyWorkerHistory(command, metadata) {
  Object.defineProperty(command, "workerHistory", {
    value: Object.freeze({
      task: ECONOMY_WORKER_TASK,
      kind: metadata.request.kind,
      label: metadata.label,
      request: structuredClone(metadata.request),
      renderLayers: Object.freeze([...metadata.renderLayers])
    })
  });
  return attachManagementSummary(command);
}

function setGoodDisplayViaApi(state, documentRef, goodId, patch = {}) {
  assertMapAvailable(state);
  const id = normalizeApiInteger(goodId, "商品 ID");
  const result = executeEditCommand(state, documentRef, createSetGoodDisplayCommand(id, patch), {
    context: {map: state.map},
    noopStatus: "商品展示属性没有变化。",
    status: `已更新商品 #${id} 的展示属性。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function setMarketDisplayViaApi(state, documentRef, marketId, patch = {}) {
  assertMapAvailable(state);
  const id = normalizeApiInteger(marketId, "市场 ID");
  const result = executeEditCommand(state, documentRef, createSetMarketDisplayCommand(id, patch), {
    context: {map: state.map},
    noopStatus: "市场展示属性没有变化。",
    status: `已更新市场 #${id} 的展示属性。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function setDiplomacyRelationViaApi(state, documentRef, subjectId, objectId, relation, options = {}) {
  const subject = normalizeApiInteger(subjectId, "外交主体国家 ID");
  const object = normalizeApiInteger(objectId, "外交对象国家 ID");
  assertRemainingRuleExecution(
    state,
    REMAINING_RULE_ACTION.DIPLOMACY_RELATION,
    diplomacyRelationRuleInput(subject, object, relation, options),
    options
  );
  const command = createSetDiplomacyRelationCommand(subject, object, relation, {reason: options.reason, refreshSummary: refreshGenerationSummary});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "国家不存在、关系无效或关系未变化。",
    status: `已更新国家 #${subject} 与 #${object} 的外交关系。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function setMilitaryRatiosViaApi(state, documentRef, stateId, ratios, options = {}, operationContext = null) {
  const id = normalizeApiInteger(stateId, "国家 ID");
  if (!ratios || typeof ratios !== "object" || Array.isArray(ratios)) throw new Error("兵种比例必须是对象");
  assertRemainingRuleExecution(state, REMAINING_RULE_ACTION.MILITARY_RATIOS, {
    stateId: id,
    ratios: normalizeRuleInspectionInput(ratios)
  }, options);
  const command = createSetMilitaryRatiosCommand(id, ratios);
  if (!operationContext) return executeMilitaryCommandViaApi(state, documentRef, command, `update military ratios: state=${id}`);
  return applyMilitaryPolicyMutationViaWorker(state, documentRef, {
    request: {stateId: id, ratios, confirm: true, label: command.label},
    command,
    operationContext,
    userLabel: `国家 #${id} 兵种比例`
  });
}

async function applyMilitaryPolicyMutationViaWorker(state, documentRef, {request, command, operationContext, userLabel}) {
  const renderLayers = ["point", "line", "labels", "picking"];
  return executeWorkerMapMutation(state, documentRef, {
    task: MILITARY_POLICY_WORKER_TASK,
    targetKind: "military-policy",
    userLabel,
    payload: {request},
    includeBindingInPayload: true,
    renderLayers,
    effects: command.effects,
    assertOutput: ({state: currentState, sourceMap, binding, renderBinding, output}) => {
      if (currentState.map !== sourceMap) {
        const error = new Error(`${userLabel}准备结果已被新的地图状态取代`);
        error.code = "operation_obsolete";
        throw error;
      }
      if (output?.kind !== "military-policy"
        || typeof output?.plan?.sourceFingerprint !== "string"
        || !output.plan.sourceFingerprint
        || Number(output?.plan?.request?.stateId) !== Number(request.stateId)) {
        const error = new Error(`${userLabel}准备结果结构无效`);
        error.code = "military-policy-worker-result-invalid";
        throw error;
      }
      validateEconomyDiplomacyMilitaryWorkerOutput({kind: "military-policy", sourceMap, binding, renderBinding, output, policy: getMilitaryPolicyWorkerPatchPolicy(sourceMap, output.patch, request.stateId), expectation: {stateId: request.stateId}});
    },
    createCommand: ({output, result, effects}) => attachMilitaryPolicyWorkerHistory(createDomainPatchCommand({
      patch: output.patch,
      policy: getMilitaryPolicyWorkerPatchPolicy(state.map, output.patch, request.stateId),
      label: command.label,
      historyDomain: "military-policy",
      effects,
      result
    }), {request, label: userLabel, renderLayers}),
    afterUiRefresh: ({result}) => {
      // 只调整目标国家的部署，不能清除其它国家仍需重算的标记。
      appendGenerationLog(state.map, `update military ratios: state=${request.stateId}, regiments=${state.map.military?.metadata?.regiments || 0}`);
      updateMilitaryPanel(state);
      updateRuntimePanel(documentRef, state);
      updateEditingInteractionLock(state, documentRef);
      setFileOperationStatus(documentRef, result?.executed === false ? "兵种比例没有变化。" : `已调整国家 #${request.stateId} 的兵种比例。`);
    }
  }, operationContext);
}

function attachMilitaryPolicyWorkerHistory(command, metadata) {
  Object.defineProperty(command, "workerHistory", {
    value: Object.freeze({
      task: MILITARY_POLICY_WORKER_TASK,
      label: metadata.label,
      request: structuredClone(metadata.request),
      renderLayers: Object.freeze([...metadata.renderLayers])
    })
  });
  return attachManagementSummary(command);
}

function setMilitaryStatusViaApi(state, documentRef, target, status, options = {}) {
  const nextStatus = normalizeApiMilitaryStatus(status);
  const targets = normalizeRuleInspectionInput([target]);
  assertRemainingRuleExecution(state, REMAINING_RULE_ACTION.MILITARY_STATUS, {targets, status: nextStatus}, options);
  return executeMilitaryCommandViaApi(state, documentRef, createSetMilitaryStatusCommand(target, nextStatus), `update military status: regiment=${target?.id || ""}, status=${nextStatus}`);
}

function setMilitaryStatusBatchViaApi(state, documentRef, targets, status, options = {}) {
  if (!Array.isArray(targets)) throw new Error("军团目标必须是数组");
  const nextStatus = normalizeApiMilitaryStatus(status);
  const normalizedTargets = normalizeRuleInspectionInput(targets);
  assertRemainingRuleExecution(state, REMAINING_RULE_ACTION.MILITARY_STATUS, {targets: normalizedTargets, status: nextStatus}, options);
  return executeMilitaryCommandViaApi(state, documentRef, createSetMilitaryStatusBatchCommand(targets, nextStatus), `batch update military status: count=${targets.length}, status=${nextStatus}`);
}

function moveMilitaryStationViaApi(state, documentRef, target, destination, options = {}) {
  if (!destination || typeof destination !== "object" || Array.isArray(destination)) throw new Error("军团驻地目标必须是对象");
  const input = {
    target: normalizeRuleInspectionInput(target),
    destination: normalizeRuleInspectionInput(destination)
  };
  assertRemainingRuleExecution(state, REMAINING_RULE_ACTION.MILITARY_MOVE, input, options);
  return executeMilitaryCommandViaApi(state, documentRef, createMoveMilitaryStationCommand(target, destination), `move military station: regiment=${target?.id || ""}, cell=${destination.cell ?? destination.packCell ?? ""}`);
}

function setMilitaryBaseViaApi(state, documentRef, target, options = {}) {
  const input = {target: normalizeRuleInspectionInput(target)};
  assertRemainingRuleExecution(state, REMAINING_RULE_ACTION.MILITARY_BASE, input, options);
  return executeMilitaryCommandViaApi(state, documentRef, createSetMilitaryBaseCommand(target), `set military base: regiment=${target?.id || ""}`);
}

function recordMilitaryBattleEventViaApi(state, documentRef, target, event) {
  if (!event || typeof event !== "object" || Array.isArray(event)) throw new Error("战斗事件必须是对象");
  return executeMilitaryCommandViaApi(state, documentRef, createRecordMilitaryBattleEventCommand(target, event), `record military battle event: regiment=${target?.id || ""}, type=${event.type || ""}, outcome=${event.outcome || ""}`);
}

function importMilitaryBattleEventsViaApi(state, documentRef, document, options = {}) {
  if (!document || typeof document !== "object") throw new Error("战斗事件导入文档必须是对象或数组");
  assertRemainingRuleExecution(state, REMAINING_RULE_ACTION.COLLECTION_IMPORT, {
    kind: "military-events",
    document: normalizeRuleInspectionInput(document),
    options: normalizeRuleInspectionInput(stripRuleControlMetadata(options))
  }, options);
  return executeMilitaryCommandViaApi(state, documentRef, createImportMilitaryBattleEventsCommand(document), "import military battle events");
}

function clearMilitaryBattleEventsViaApi(state, documentRef, target, options = {}) {
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("清空战斗事件参数必须是对象");
  const eventIds = options.eventIds === undefined || options.eventIds === null ? null : options.eventIds;
  if (eventIds !== null && !Array.isArray(eventIds)) throw new Error("eventIds 必须是数组");
  const preview = {
    kind: OBJECT_KIND.MILITARY,
    kindLabel: "战斗事件",
    valid: Boolean(target),
    requestedCount: eventIds?.length || 1,
    objectCount: eventIds?.length || 1,
    validIds: eventIds ? [...eventIds] : [target?.id].filter(Boolean),
    deleteIds: eventIds ? [...eventIds] : [target?.id].filter(Boolean),
    cascadeIds: [],
    cascadeCount: 0,
    dependencies: {},
    skipped: [],
    requiresConfirm: Boolean(target),
    impactLevel: "high",
    summary: eventIds?.length ? `清空筛选出的 ${eventIds.length} 条战斗事件。` : "清空当前军团的全部战斗事件。",
    confirmationMessage: eventIds?.length
      ? `确定清空筛选出的 ${eventIds.length} 条战斗事件？`
      : "确定清空当前军团的全部战斗事件？"
  };
  if (options.inspectOnly === true) return namebaseInspectionResult(state, preview);
  if (preview.requiresConfirm && options.confirm !== true) throw createDeleteConfirmationRequiredError(preview);
  const command = createClearMilitaryBattleEventsCommand(target, {
    eventIds,
    label: eventIds?.length ? "清空筛选战斗事件" : "清空军团战斗事件"
  });
  return {
    ...executeMilitaryCommandViaApi(state, documentRef, command, `clear military battle events: regiment=${target?.id || ""}, scope=${eventIds?.length ? "filtered" : "selected"}`),
    preview
  };
}

function renameMilitaryRegimentViaApi(state, documentRef, target, name) {
  const nextName = String(name || "").trim();
  if (!nextName) throw new Error("军团名称不能为空");
  return executeMilitaryCommandViaApi(state, documentRef, createRenameMilitaryRegimentCommand(target, nextName), `rename military regiment: regiment=${target?.id || ""}`);
}

function executeMilitaryCommandViaApi(state, documentRef, command, logMessage) {
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "军事数据不存在或未发生变化。",
    throwOnError: false
  });
  if (result.executed) {
    appendGenerationLog(state.map, logMessage);
  }
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function setZoneStyleViaApi(state, documentRef, zoneId, patch) {
  const id = normalizeApiInteger(zoneId, "地区 ID");
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw new Error("地区样式必须是对象");
  const command = createSetZoneStyleCommand(id, patch);
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "地区不存在、样式无效或未变化。",
    status: `已更新地区 #${id} 样式。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function setZoneContextViaApi(state, documentRef, zoneId, context) {
  const id = normalizeApiInteger(zoneId, "地区 ID");
  const command = createSetZoneContextCommand(id, context);
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "地区不存在、语义无效或未变化。",
    status: `已更新地区 #${id} 事件语义。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function setZonePropertiesViaApi(state, documentRef, zoneId, patch) {
  const id = normalizeApiInteger(zoneId, "地区 ID");
  const result = executeEditCommand(state, documentRef, createSetZonePropertiesCommand(id, patch), {
    context: {map: state.map},
    noopStatus: "地区不存在、属性无效或未变化。",
    status: `已更新地区 #${id} 属性。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function createZoneViaApi(state, documentRef, options = {}) {
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error("地区创建参数必须是对象");
  const semanticOptions = stripRuleInspectionMetadata(options);
  assertExistingRuleInspection(state.mapRevision, EXISTING_RULE_ACTION.ZONE_MANAGE, {
    operation: "create",
    options: semanticOptions
  }, options);
  const command = createAddZoneCommand(semanticOptions);
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    status: executed => `已新增地区 #${executed.getResult?.().zoneId ?? ""}。`,
    preparePanelRefresh: (targetState, executed, created) => {
      if (!Number.isInteger(created?.zoneId)) return;
      const object = {kind: OBJECT_KIND.ZONE, id: created.zoneId};
      targetState.panels.zone?.setSelection({object});
      targetState.selectionStore.setSelection({object});
    },
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function deleteZoneViaApi(state, documentRef, zoneId, options = {}) {
  const id = normalizeApiInteger(zoneId, "地区 ID");
  assertExistingRuleInspection(state.mapRevision, EXISTING_RULE_ACTION.ZONE_MANAGE, {operation: "delete", id}, options);
  const result = executeEditCommand(state, documentRef, createDeleteZoneCommand(id), {
    context: {map: state.map},
    noopStatus: "地区不存在或已被删除。",
    status: `已删除地区 #${id}。`,
    preparePanelRefresh: targetState => {
      const selected = targetState.selectionStore.getSnapshot().selection?.object;
      if (selected?.kind === OBJECT_KIND.ZONE && Number(selected.id) === id) targetState.selectionStore.clear();
    },
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function renameObjectViaApi(state, documentRef, kind, objectId, name, options = {}) {
  const id = normalizeApiInteger(objectId, options.idLabel || "对象 ID");
  const nextName = String(name || "").trim();
  if (!nextName) throw new Error("名称不能为空");
  const command = createRenameObjectCommand({kind, id}, nextName);
  const execute = () => executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: options.refresh,
    noopStatus: options.noopStatus || "对象不存在或名称未变化。",
    status: typeof options.status === "function" ? options.status(id) : options.status,
    throwOnError: false
  });
  const result = kind === OBJECT_KIND.NOTE ? executeNotesDomainCommand(state, "notes.set", command, execute) : execute();
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function addCultureViaApi(state, documentRef, options = {}) {
  const semanticOptions = stripRuleInspectionMetadata(options);
  const payload = normalizeApiObjectOptions(semanticOptions);
  assertRemainingRuleExecution(state, REMAINING_RULE_ACTION.CULTURE_LIFECYCLE, {
    operation: "create",
    name: payload.name
  }, options);
  const command = createAddCultureCommand({name: payload.name});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "当前地图没有文化数据。",
    status: command => {
      const cultureId = command.getCultureId?.();
      return cultureId ? `已新增空文化 #${cultureId}。` : "已新增空文化。";
    },
    preparePanelRefresh: (targetState, executed) => {
      const cultureId = executed.getCultureId?.();
      if (!cultureId) return;
      targetState.panels.culture?.setSelectedCultureId(cultureId);
      targetState.selectionStore.setSelection({
        object: {kind: OBJECT_KIND.CULTURE, id: cultureId, name: payload.name || `新文化 ${cultureId}`}
      });
    },
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function deleteCultureViaApi(state, documentRef, cultureId, options = {}) {
  const id = normalizeApiInteger(cultureId, "文化 ID");
  assertRemainingRuleExecution(state, REMAINING_RULE_ACTION.CULTURE_LIFECYCLE, {
    operation: "delete",
    id
  }, options);
  const deletion = executeDeleteWithPreflight(state, documentRef, {
    kind: OBJECT_KIND.CULTURE,
    ids: [id],
    createCommand: targetId => createDeleteCultureCommand(targetId),
    label: "API 删除文化",
    options: stripRuleInspectionMetadata(options),
    confirmation: "explicit",
    executeOptions: {
      noopStatus: "文化不存在或已删除。",
      preparePanelRefresh: targetState => {
        const selectedObject = targetState.selectionStore.getSnapshot().selection?.object;
        if (selectedObject?.kind !== OBJECT_KIND.CULTURE || Number(selectedObject.id) !== id) return;
        targetState.selectionStore.clear();
        targetState.panels.culture?.setSelectedCultureId(null);
      }
    }
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return deleteApiResult(state, deletion);
}

function assignSocialCellsViaApi(state, documentRef, kind, targetId, gridCellIds, options = {}) {
  const label = kind === "culture" ? "文化" : "宗教";
  const id = normalizeApiInteger(targetId, `${label} ID`);
  const actionId = kind === "culture"
    ? REMAINING_RULE_ACTION.CULTURE_LIFECYCLE
    : REMAINING_RULE_ACTION.RELIGION_LIFECYCLE;
  assertRemainingRuleExecution(state, actionId, {
    operation: "assign",
    id,
    gridCellIds: normalizeRuleInspectionInput(gridCellIds)
  }, options);
  const store = kind === "culture"
    ? state.map?.society?.cultures || state.map?.pack?.cultures
    : state.map?.society?.religions || state.map?.pack?.religions;
  if (id > 0 && (!store?.[id] || store[id].removed)) throw new Error(`${label}不存在或已删除`);
  if (!Array.isArray(gridCellIds)) throw new Error("gridCellIds 必须是数组");
  const field = kind === "culture" ? "culture" : "religion";
  const cells = state.map?.grid?.cells;
  const changes = [...new Set(gridCellIds.map(value => normalizeApiInteger(value, "grid cell ID")))]
    .filter(gridCell => gridCell >= 0 && gridCell < (cells?.[field]?.length || 0) && isGridLandCell(state.map, gridCell))
    .filter(gridCell => Number(cells[field][gridCell] || 0) !== id)
    .map(gridCell => ({gridCell, before: Number(cells[field][gridCell] || 0), after: id}));
  const command = kind === "culture"
    ? createApplyCultureAssignmentCommand(changes)
    : createApplyReligionAssignmentCommand(changes);
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: refreshAfterEdit,
    noopStatus: `没有需要更新的${label}归属。`,
    status: `已更新 ${changes.length} 个 grid cells 的${label}归属。`,
    preparePanelRefresh: targetState => {
      targetState[`${kind}Edit`].lastAffected = changes.length;
    },
    throwOnError: false
  });
  if (!result.executed) {
    state[`${kind}Edit`].lastAffected = 0;
    refreshPanelsForEdit(state, {affected: [{kind, id}]});
  }
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

export function inspectSocialExpansionViaApi(state, kind, objectId, options = {}) {
  assertMapAvailable(state);
  const label = kind === "culture" ? "文化" : "宗教";
  const id = normalizeApiInteger(objectId, `${label} ID`);
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error(`${label}扩张预检参数必须是对象`);
  return inspectSocialExpansion(state.map, {...options, kind, id}, {targeted: true});
}

export function applySocialExpansionViaApi(state, documentRef, kind, objectId, options = {}, runtimeUi = {}, operationContext = null) {
  assertMapAvailable(state);
  const label = kind === "culture" ? "文化" : "宗教";
  const id = normalizeApiInteger(objectId, `${label} ID`);
  if (!options || typeof options !== "object" || Array.isArray(options)) throw new Error(`${label}扩张编辑参数必须是对象`);
  const semanticOptions = stripRuleInspectionMetadata(options);
  const actionId = kind === "culture"
    ? REMAINING_RULE_ACTION.CULTURE_LIFECYCLE
    : REMAINING_RULE_ACTION.RELIGION_LIFECYCLE;
  assertRemainingRuleExecution(state, actionId, {
    operation: "expand",
    id,
    options: stripRuleControlMetadata(options)
  }, options);
  if (semanticOptions.mode === "reexpand" && options.confirm !== true) throw new Error(`${label}重新扩张需要显式传入 {confirm: true}`);
  const request = {...semanticOptions, kind, id};
  const inspection = validateSocialExpansionParameters(state.map, request, {targeted: true});
  if (!inspection.valid) throw new Error(inspection.reason);
  if (!operationContext && inspection.code === "regeneration_locked_noop") {
    return editApiResult(state, {executed: false, result: {executed: false, reason: "regeneration-locked-noop"}});
  }
  const localSave = kind === "culture" && inspection.mode === "save" && !inspection.centerChanged;
  const command = localSave
    ? createSaveCultureParametersCommand(state.map, inspection)
    : createApplySocialExpansionCommand(request, {label: `${label}${semanticOptions.mode === "reexpand" ? "重新扩张" : "中心与参数"}`});
  if (operationContext && !localSave) {
    return applySocialExpansionViaWorker(state, documentRef, {
      kind,
      label,
      request,
      command,
      operationContext
    });
  }
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    ...(runtimeUi.refresh ? {refresh: runtimeUi.refresh} : {}),
    ...(runtimeUi.refreshPanels !== undefined ? {refreshPanels: runtimeUi.refreshPanels} : {}),
    status: executed => {
      const applied = executed.getResult?.();
      return applied?.mode === "reexpand"
        ? `已重新扩张${label}，更新 ${applied.changedPackCells || 0} 个 pack cells。`
        : `已保存${label}中心与扩张参数。`;
    },
    noopStatus: `${label}中心、参数和覆盖均未变化。`,
    throwOnError: Boolean(operationContext)
  });
  (runtimeUi.updateRuntimePanel || updateRuntimePanel)(documentRef, state);
  (runtimeUi.updateEditingInteractionLock || updateEditingInteractionLock)(state, documentRef);
  if (operationContext && localSave) return {...command.getResult(), history: state.editHistory.getStats()};
  return editApiResult(state, result);
}

async function applySocialExpansionViaWorker(state, documentRef, {kind, label, request, command, operationContext}) {
  const sourceFingerprint = fingerprintSocialExpansionSource(state.map, request);
  return executeWorkerMapMutation(state, documentRef, {
    task: SOCIAL_EXPANSION_WORKER_TASK,
    targetKind: `${kind}-expansion`,
    userLabel: `${label}${request.mode === "reexpand" ? "扩张范围" : "中心与参数"}`,
    payload: {request, sourceFingerprint},
    includeBindingInPayload: true,
    renderLayers: request.mode === "reexpand"
      ? ["surface", "point", "labels", "picking"]
      : ["point", "labels", "picking"],
    effects: command.effects,
    assertOutput: ({state: currentState, sourceMap, output}) => {
      if (currentState.map !== sourceMap || fingerprintSocialExpansionSource(sourceMap, request) !== sourceFingerprint) {
        const error = new Error(`${label}扩张准备结果已被新的地图状态取代`);
        error.code = "operation_obsolete";
        throw error;
      }
      if (output?.kind !== "social-expansion"
        || output?.plan?.sourceFingerprint !== sourceFingerprint
        || output?.plan?.request?.kind !== kind
        || Number(output?.plan?.request?.id) !== request.id) {
        const error = new Error(`${label}扩张准备结果结构无效`);
        error.code = "social-expansion-worker-result-invalid";
        throw error;
      }
    },
    createCommand: ({output, result, effects}) => attachSocialExpansionWorkerHistory(createDomainPatchCommand({
      patch: output.patch,
      policy: getSocialExpansionPatchPolicy(state.map, request),
      label: command.label,
      historyDomain: `${kind}-expansion`,
      effects,
      result
    }), {kind, label, request, renderLayers: request.mode === "reexpand" ? ["surface", "point", "labels", "picking"] : ["point", "labels", "picking"]}),
    afterUiRefresh: () => {
      setFileOperationStatus(documentRef, request.mode === "reexpand"
        ? `已重新扩张${label}。`
        : `已保存${label}中心与扩张参数。`);
    }
  }, operationContext);
}

function attachSocialExpansionWorkerHistory(command, metadata) {
  Object.defineProperty(command, "workerHistory", {
    value: Object.freeze({
      task: SOCIAL_EXPANSION_WORKER_TASK,
      kind: metadata.kind,
      label: metadata.label,
      request: structuredClone(metadata.request),
      renderLayers: Object.freeze([...metadata.renderLayers])
    })
  });
  return command;
}

function renameCultureViaApi(state, documentRef, cultureId, name) {
  return renameObjectViaApi(state, documentRef, OBJECT_KIND.CULTURE, cultureId, name, {
    idLabel: "文化 ID",
    noopStatus: "文化不存在或名称未变化。",
    status: id => `已重命名文化 #${id}。`
  });
}

function setCultureColorViaApi(state, documentRef, cultureId, color) {
  const id = normalizeApiInteger(cultureId, "文化 ID");
  const nextColor = normalizeApiHexColor(color, "文化颜色");
  const culture = state.map?.society?.cultures?.[id] || state.map?.pack?.cultures?.[id];
  const command = createSetCultureColorCommand(id, nextColor, {beforeColor: culture?.color ?? null});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "文化不存在或颜色未变化。",
    status: `已更新文化 #${id} 颜色。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function setCultureParentViaApi(state, documentRef, cultureId, parentId, options = {}) {
  const id = normalizeApiInteger(cultureId, "文化 ID");
  const parent = normalizeApiInteger(parentId, "文化父级 ID");
  assertRemainingRuleExecution(state, REMAINING_RULE_ACTION.CULTURE_LIFECYCLE, {
    operation: "reparent",
    id,
    parentId: parent
  }, options);
  const culture = state.map?.society?.cultures?.[id] || state.map?.pack?.cultures?.[id];
  const command = createSetCultureParentCommand(id, parent, {beforeParent: culture?.parent ?? 0});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "文化不存在、父级无效或继承未变化。",
    status: `已更新文化 #${id} 继承父级。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function addReligionViaApi(state, documentRef, options = {}) {
  const semanticOptions = stripRuleInspectionMetadata(options);
  const payload = normalizeApiObjectOptions(semanticOptions);
  assertRemainingRuleExecution(state, REMAINING_RULE_ACTION.RELIGION_LIFECYCLE, {
    operation: "create",
    name: payload.name
  }, options);
  const command = createAddReligionCommand({name: payload.name});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "当前地图没有宗教数据。",
    status: command => {
      const religionId = command.getReligionId?.();
      return religionId ? `已新增空宗教 #${religionId}。` : "已新增空宗教。";
    },
    preparePanelRefresh: (targetState, executed) => {
      const religionId = executed.getReligionId?.();
      if (!religionId) return;
      targetState.panels.religion?.setSelectedReligionId(religionId);
      targetState.selectionStore.setSelection({
        object: {kind: OBJECT_KIND.RELIGION, id: religionId, name: payload.name || `新宗教 ${religionId}`}
      });
    },
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function deleteReligionViaApi(state, documentRef, religionId, options = {}) {
  const id = normalizeApiInteger(religionId, "宗教 ID");
  assertRemainingRuleExecution(state, REMAINING_RULE_ACTION.RELIGION_LIFECYCLE, {
    operation: "delete",
    id
  }, options);
  const deletion = executeDeleteWithPreflight(state, documentRef, {
    kind: OBJECT_KIND.RELIGION,
    ids: [id],
    createCommand: targetId => createDeleteReligionCommand(targetId),
    label: "API 删除宗教",
    options: stripRuleInspectionMetadata(options),
    confirmation: "explicit",
    executeOptions: {
      noopStatus: "宗教不存在或已删除。",
      preparePanelRefresh: targetState => {
        const selectedObject = targetState.selectionStore.getSnapshot().selection?.object;
        if (selectedObject?.kind !== OBJECT_KIND.RELIGION || Number(selectedObject.id) !== id) return;
        targetState.selectionStore.clear();
        targetState.panels.religion?.setSelectedReligionId(null);
      }
    }
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return deleteApiResult(state, deletion);
}

function renameReligionViaApi(state, documentRef, religionId, name) {
  return renameObjectViaApi(state, documentRef, OBJECT_KIND.RELIGION, religionId, name, {
    idLabel: "宗教 ID",
    noopStatus: "宗教不存在或名称未变化。",
    status: id => `已重命名宗教 #${id}。`
  });
}

function setReligionColorViaApi(state, documentRef, religionId, color) {
  const id = normalizeApiInteger(religionId, "宗教 ID");
  const nextColor = normalizeApiHexColor(color, "宗教颜色");
  const religion = state.map?.society?.religions?.[id] || state.map?.pack?.religions?.[id];
  const command = createSetReligionColorCommand(id, nextColor, {beforeColor: religion?.color ?? null});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "宗教不存在或颜色未变化。",
    status: `已更新宗教 #${id} 颜色。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function setReligionParentViaApi(state, documentRef, religionId, parentId, options = {}) {
  const id = normalizeApiInteger(religionId, "宗教 ID");
  const parent = normalizeApiInteger(parentId, "宗教父级 ID");
  assertRemainingRuleExecution(state, REMAINING_RULE_ACTION.RELIGION_LIFECYCLE, {
    operation: "reparent",
    id,
    parentId: parent
  }, options);
  const religion = state.map?.society?.religions?.[id] || state.map?.pack?.religions?.[id];
  const command = createSetReligionParentCommand(id, parent, {beforeParent: religion?.parent ?? 0});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "宗教不存在、父级无效或继承未变化。",
    status: `已更新宗教 #${id} 继承父级。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function applyLabelLayoutPatch(state, documentRef, object, patch) {
  if (!state.map) return null;
  const command = createPatchLabelLayoutCommand(object, patch);
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "标签布局没有变化。",
    status: "已更新标签排布。",
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return result;
}

function toggleLabelPositionLock(state, documentRef, object) {
  const targetId = Number(object?.targetId ?? object?.id);
  const targetKind = object?.targetKind;
  const override = readLabelLayoutOverride(state.map, targetKind, targetId);
  if (override.position) return applyLabelLayoutPatch(state, documentRef, object, {position: null});
  const rendered = state.renderer?.getLabelLayoutSnapshot?.(targetKind, targetId);
  const x = Number(rendered?.x ?? object?.x);
  const y = Number(rendered?.y ?? object?.y);
  if (!Number.isFinite(x) || !Number.isFinite(y)) {
    setFileOperationStatus(documentRef, `标签 ${targetKind} #${targetId} 当前没有可锁定的世界锚点。`);
    return null;
  }
  const result = applyLabelLayoutPatch(state, documentRef, object, {position: {x, y}});
  if (result?.executed && targetKind === LABEL_TARGET_KIND.CUSTOM && state.pendingCustomLabelPlacement?.labelId === targetId) {
    state.pendingCustomLabelPlacement = null;
  }
  return result;
}

function setLabelLayoutViaApi(state, documentRef, label, patch) {
  const target = normalizeApiLabelTarget(label);
  if (!patch || typeof patch !== "object" || Array.isArray(patch)) throw apiActionError("invalid_argument", "标签布局修改必须是对象");
  const result = applyLabelLayoutPatch(state, documentRef, target, patch);
  return {
    ...editApiResult(state, result),
    layout: readLabelLayoutOverride(state.map, target.targetKind, target.targetId)
  };
}

function setLabelPositionLockViaApi(state, documentRef, label, locked, options = {}) {
  const target = normalizeApiLabelTarget(label);
  const shouldLock = Boolean(locked);
  let position = null;
  if (shouldLock) {
    const rendered = state.renderer?.getLabelLayoutSnapshot?.(target.targetKind, target.targetId);
    const x = Number(options.position?.x ?? rendered?.x ?? label?.x);
    const y = Number(options.position?.y ?? rendered?.y ?? label?.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw apiActionError("invalid_argument", `标签 ${target.targetKind} #${target.targetId} 当前没有可锁定的世界锚点`);
    position = {x, y};
  }
  const result = setLabelLayoutViaApi(state, documentRef, target, {position});
  if (result.executed && shouldLock && target.targetKind === LABEL_TARGET_KIND.CUSTOM && state.pendingCustomLabelPlacement?.labelId === target.targetId) {
    state.pendingCustomLabelPlacement = null;
  }
  return {...result, locked: Boolean(result.layout?.position)};
}

function getRuntimeLabelStyles(state) {
  if (!state.map) return {version: 1, overrides: {}, styles: {}};
  const store = ensureLabelStore(state.map).styles;
  const styles = {};
  const overrides = {};
  for (const styleType of LABEL_STYLE_TYPES) {
    const override = readLabelStyleOverride(store, styleType);
    styles[styleType] = {styleType, override, resolved: {...resolveLabelStyle(store, styleType, state.renderer?.visualTheme)}};
    if (Object.keys(override).length) overrides[styleType] = {...override};
  }
  return {version: store.version, overrides, styles};
}

function syncLabelStylesUi(state, documentRef) {
  documentRef.dispatchEvent(new CustomEvent("webgl-generator-label-styles-changed", {detail: getRuntimeLabelStyles(state)}));
}

function setLabelStyleViaApi(state, documentRef, styleType, patch) {
  return executeLabelStyleCommand(state, documentRef, createPatchLabelStyleCommand(styleType, patch));
}

function resetLabelStyleViaApi(state, documentRef, styleType) {
  return executeLabelStyleCommand(state, documentRef, createResetLabelStyleCommand(styleType));
}

function resetAllLabelStylesViaApi(state, documentRef) {
  return executeLabelStyleCommand(state, documentRef, createResetAllLabelStylesCommand());
}

function executeLabelStyleCommand(state, documentRef, command) {
  if (!state.map) throw new Error("当前没有可编辑的地图");
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: refreshAfterEdit,
    refreshPanels: false
  });
  syncLabelStylesUi(state, documentRef);
  return editApiResult(state, result);
}

function addCustomLabelViaApi(state, documentRef, options = {}) {
  const payload = normalizeApiCustomLabelOptions(options);
  const command = createAddCustomLabelCommand(payload);
  const result = executeEditCommand(state, documentRef, command, {
    noopStatus: "标签文字或坐标无效，无法新增手工标签。",
    status: command => {
      const created = command.getCreatedLabel?.();
      return created ? `已新增手工标签 #${created.id}。` : "已新增手工标签。";
    },
    preparePanelRefresh: (targetState, executed) => {
      const created = executed.getCreatedLabel?.();
      if (!created) return;
      const object = {
        kind: OBJECT_KIND.LABEL,
        id: created.id,
        targetKind: LABEL_TARGET_KIND.CUSTOM,
        targetId: created.id,
        text: created.text,
        targetName: created.text
      };
      targetState.selectionStore.setSelection({object});
      targetState.panels.labelNaming?.setSelectedLabelKey?.(labelKeyForObject(object));
    },
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function deleteLabelViaApi(state, documentRef, label) {
  const target = normalizeApiLabelTarget(label);
  const command = createDeleteLabelCommand(target);
  const result = executeEditCommand(state, documentRef, command, {
    noopStatus: "标签不存在或已被隐藏。",
    status: `已删除或隐藏标签 ${formatApiLabelTarget(target)}。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function moveCustomLabelViaApi(state, documentRef, labelId, point) {
  const id = normalizeApiInteger(labelId, "手工标签 ID");
  const nextPoint = normalizeApiPoint(point, "手工标签坐标");
  const current = ensureLabelStore(state.map).custom.find(item => item.id === id);
  const command = createMoveCustomLabelCommand(id, nextPoint, {
    previousPoint: current ? {x: current.x, y: current.y} : null
  });
  const result = executeEditCommand(state, documentRef, command, {
    noopStatus: "手工标签不存在、坐标无效或位置未变化。",
    status: `已移动手工标签 #${id}。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function renameCustomLabelViaApi(state, documentRef, labelId, text) {
  const id = normalizeApiInteger(labelId, "手工标签 ID");
  const command = createRenameCustomLabelCommand(id, text);
  const result = executeEditCommand(state, documentRef, command, {
    noopStatus: "手工标签不存在、文字为空或名称未变化。",
    status: `已重命名手工标签 #${id}。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function setLabelNoteViaApi(state, documentRef, label, body, options = {}) {
  const target = normalizeApiLabelTarget(label);
  const noteOptions = {
    ...options,
    name: options.name || label?.targetName || label?.text || `标签 ${formatApiLabelTarget(target)}`
  };
  const command = createSetLabelNoteCommand(target, body, noteOptions);
  const result = executeEditCommand(state, documentRef, command, {
    noopStatus: "标签不存在或备注未变化。",
    status: `已更新标签备注 ${formatApiLabelTarget(target)}。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function restoreGeneratedLabelViaApi(state, documentRef, label) {
  const target = normalizeApiLabelTarget(label);
  const command = createRestoreGeneratedLabelCommand(target);
  const result = executeEditCommand(state, documentRef, command, {
    noopStatus: "生成标签不存在或未隐藏。",
    status: `已恢复生成标签 ${formatApiLabelTarget(target)}。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function normalizeApiCustomLabelOptions(options) {
  if (!options || typeof options !== "object") throw new Error("手工标签选项必须是对象");
  return {
    text: typeof options.text === "string" ? options.text.trim() : "",
    ...normalizeApiPoint(options, "手工标签坐标")
  };
}

function normalizeApiPoint(point, name = "坐标") {
  if (!point || typeof point !== "object") throw new Error(`${name} 必须是对象`);
  return {
    x: normalizeApiNumber(point.x, `${name}.x`),
    y: normalizeApiNumber(point.y, `${name}.y`)
  };
}

function normalizeApiLabelTarget(label) {
  const id = Number(label?.targetId ?? label?.id);
  if (!Number.isFinite(id)) throw new Error("缺少标签 ID");
  const targetKind = label?.targetKind || LABEL_TARGET_KIND.CITY;
  if (![LABEL_TARGET_KIND.CITY, LABEL_TARGET_KIND.STATE, LABEL_TARGET_KIND.PROVINCE, LABEL_TARGET_KIND.CUSTOM].includes(targetKind)) {
    throw new Error(`未知标签类型：${targetKind}`);
  }
  return {id, targetId: id, targetKind};
}

function formatApiLabelTarget(target) {
  return `${target.targetKind} #${target.id}`;
}

function addMarkerViaApi(state, documentRef, options = {}) {
  const targetPackCell = normalizeApiInteger(options?.packCell, "pack cell");
  const command = createAddMarkerCommand({
    id: options?.id,
    type: options?.type,
    packCell: targetPackCell,
    name: options?.name
  });
  const result = executeMarkerCollectionApiCommand(state, documentRef, command, {
    noopStatus: "目标 pack cell 无效，无法新增标记。",
    status: `已新增标记到 pack cell ${targetPackCell}。`,
    includeCreatedMarker: true,
    selectCreated: true
  });
  return editApiResult(state, result);
}

function deleteMarkerViaApi(state, documentRef, markerId) {
  const id = normalizeApiInteger(markerId, "标记 ID");
  const command = createDeleteMarkerCommand(id);
  const result = executeMarkerCollectionApiCommand(state, documentRef, command, {
    noopStatus: "标记不存在或已被删除。",
    status: `已删除标记 #${id}。`,
    clearSelectedMarkerId: id,
    clearMarkerEditId: id
  });
  return editApiResult(state, result);
}

function moveMarkerViaApi(state, documentRef, markerId, packCell) {
  const id = normalizeApiInteger(markerId, "标记 ID");
  const targetPackCell = normalizeApiInteger(packCell, "pack cell");
  const command = createMoveMarkerCommand(id, targetPackCell);
  const result = executeMarkerCollectionApiCommand(state, documentRef, command, {
    noopStatus: "标记不存在、目标 pack cell 无效或位置未变化。",
    status: `已移动标记 #${id} 到 pack cell ${targetPackCell}。`,
    selectMarkerId: id
  });
  return editApiResult(state, result);
}

function setMarkerNoteViaApi(state, documentRef, markerId, body, options = {}) {
  const id = normalizeApiInteger(markerId, "标记 ID");
  const marker = (state.map?.markers?.markers || []).find(item => item?.id === id);
  const command = createSetMarkerNoteCommand(id, body, {
    ...options,
    name: options.name || marker?.name || marker?.label || `标记 #${id}`
  });
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "标记不存在或备注未变化。",
    status: `已更新标记 #${id} 备注。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function setMarkerVisualViaApi(state, documentRef, markerId, patch) {
  const id = normalizeApiInteger(markerId, "标记 ID");
  const visualPatch = normalizeApiMarkerVisualPatch(patch);
  const command = createSetMarkerVisualCommand(id, visualPatch);
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    noopStatus: "标记不存在、视觉参数为空或未变化。",
    status: `已更新标记 #${id} 图标。`,
    throwOnError: false
  });
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return editApiResult(state, result);
}

function executeMarkerCollectionApiCommand(state, documentRef, command, options = {}) {
  const context = {map: state.map};
  if (!state.map || !command) return {executed: false, command, result: null, error: null};
  try {
    const execution = executeEditCommand(state, documentRef, command, {
      context,
      noopStatus: options.noopStatus,
      refresh: (targetState, executedCommand) => {
        markDerivedFresh(targetState.map, ["markers", "economy"]);
        markDerivedStale(targetState.map, ["military", "diplomacy"]);
        refreshGenerationSummary(targetState.map);
        refreshAfterEdit(targetState, executedCommand);
      },
      preparePanelRefresh: targetState => {
        if (
          Number.isInteger(options.clearMarkerEditId) &&
          targetState.markerEdit.markerId === options.clearMarkerEditId
        ) {
          clearMarkerEditMode(targetState);
        }
        const selectedObject = targetState.selectionStore.getSnapshot().selection?.object;
        if (
          Number.isInteger(options.clearSelectedMarkerId) &&
          selectedObject?.kind === OBJECT_KIND.MARKER &&
          Number(selectedObject.id) === options.clearSelectedMarkerId
        ) {
          targetState.selectionStore.clear();
          targetState.panels.marker?.setSelectedMarkerId(null);
          return;
        }
        const createdMarker = options.selectCreated ? command.getCreatedMarker?.() : null;
        const markerId = Number.isInteger(options.selectMarkerId) ? options.selectMarkerId : createdMarker?.id;
        if (!Number.isInteger(markerId) || !(targetState.map.markers?.markers || []).some(marker => marker?.id === markerId)) return;
        targetState.selectionStore.setSelection({object: {kind: OBJECT_KIND.MARKER, id: markerId}});
        targetState.panels.marker?.setSelectedMarkerId(markerId);
      },
      throwOnError: false
    });
    if (!execution.executed) return execution;
    const activeModeId = state.canvasToolModes.getActive()?.id;
    if (
      Number.isInteger(options.clearMarkerEditId) &&
      [CANVAS_TOOL_MODE.MARKER_ADD, CANVAS_TOOL_MODE.MARKER_MOVE].includes(activeModeId)
    ) {
      cancelCanvasToolMode(state, documentRef, activeModeId, "target-deleted");
    }
    const createdMarker = options.selectCreated ? command.getCreatedMarker?.() : null;
    updateRuntimePanel(documentRef, state);
    updateEditingInteractionLock(state, documentRef);
    if (options.status) setFileOperationStatus(documentRef, messageFromOption(options.status, execution.command));
    const result = options.includeCreatedMarker && createdMarker
      ? {createdMarker}
      : execution.result;
    return {executed: true, command: execution.command, result, error: null};
  } catch (error) {
    return {executed: false, command, result: null, error};
  }
}

function normalizeApiInteger(value, name) {
  const numeric = Number(value);
  if (!Number.isInteger(numeric)) throw new Error(`${name} 必须是整数`);
  return numeric;
}

function normalizeApiGridChanges(map, changes, {field, valueKeys, label, clamp = null, targetKind = null}) {
  if (!Array.isArray(changes)) throw new Error(`${label} changes 必须是数组`);
  const values = map?.grid?.cells?.[field];
  if (!values) throw new Error(`当前地图缺少 grid.cells.${field}`);
  const targets = targetKind === "state"
    ? map?.politics?.states || map?.pack?.states
    : targetKind === "province"
      ? map?.politics?.provinces || map?.pack?.provinces
      : null;
  const byCell = new Map();
  for (const source of changes) {
    if (!source || typeof source !== "object") throw new Error(`${label} change 必须是对象`);
    const gridCell = normalizeApiInteger(source.gridCell ?? source.cell, `${label} grid cell ID`);
    if (gridCell < 0 || gridCell >= values.length) throw new Error(`${label} grid cell ID 越界：${gridCell}`);
    const rawAfter = valueKeys.find(key => source[key] !== undefined);
    if (!rawAfter) throw new Error(`${label} change 缺少 ${valueKeys.join(" / ")}`);
    let after = Number(source[rawAfter]);
    if (!Number.isFinite(after)) throw new Error(`${label}目标值必须是有限数`);
    if (clamp) after = Math.max(clamp[0], Math.min(clamp[1], Math.round(after)));
    else if (!Number.isInteger(after) || after < 0) throw new Error(`${label}目标 ID 必须是非负整数`);
    if (targets && after > 0 && (!targets[after] || targets[after].removed)) throw new Error(`找不到${label} #${after}`);
    const before = Number(values[gridCell] || 0);
    if (before === after) {
      byCell.delete(gridCell);
      continue;
    }
    byCell.set(gridCell, {gridCell, before, after});
  }
  return [...byCell.values()];
}

function normalizeApiMilitaryStatus(status) {
  const value = String(status || "").trim();
  if (!Object.prototype.hasOwnProperty.call(MILITARY_STATUSES, value)) throw new Error(`未知军团态势：${status}`);
  return value;
}

function normalizeApiObjectOptions(options) {
  if (options === null || options === undefined) return {};
  if (typeof options === "string") return {name: options.trim()};
  if (typeof options !== "object") throw new Error("对象选项必须是对象");
  return {
    ...options,
    name: typeof options.name === "string" ? options.name.trim() : ""
  };
}

function normalizeApiHexColor(color, name = "颜色") {
  if (typeof color !== "string") throw new Error(`${name} 必须是 #rrggbb`);
  const match = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  if (!match) throw new Error(`${name} 必须是 #rrggbb`);
  return `#${match[1].toLowerCase()}`;
}

function normalizeApiMarkerVisualPatch(patch) {
  if (!patch || typeof patch !== "object") throw new Error("标记视觉参数必须是对象");
  const next = {};
  for (const key of ["symbol", "palette", "shape", "cultureStyle"]) {
    if (patch[key] === undefined) continue;
    if (typeof patch[key] !== "string" || !patch[key].trim()) throw new Error(`标记视觉参数 ${key} 必须是非空字符串`);
    next[key] = patch[key].trim();
  }
  if (!Object.keys(next).length) throw new Error("标记视觉参数不能为空");
  return next;
}

function editApiResult(state, result) {
  const effects = result.command?.effects || {};
  const derived = Array.isArray(effects.derived) ? effects.derived : [];
  return {
    executed: result.executed,
    noop: !result.executed && !result.error,
    label: result.command?.label || "",
    result: result.result,
    affected: Array.isArray(effects.affected) ? effects.affected.map(item => ({...item})) : [],
    stale: derived.filter(item => typeof item === "string" && item.startsWith("defer:")).map(item => item.slice(6)),
    effects: {
      render: effects.render || "none",
      selection: effects.selection || "none",
      runtimeStats: Boolean(effects.runtimeStats),
      pickPanel: Boolean(effects.pickPanel),
      derived: [...derived]
    },
    error: result.error ? {
      name: result.error.name || "Error",
      message: result.error.message || String(result.error)
    } : null,
    history: state.editHistory.getStats()
  };
}

function readEditCommandResult(command) {
  return typeof command?.getResult === "function" ? command.getResult() : null;
}

function refreshPanelsForEdit(state, commandOrEffects) {
  const effects = commandOrEffects?.effects || commandOrEffects || {};
  const affected = Array.isArray(effects.affected) ? effects.affected : [];
  const kinds = new Set(affected.map(item => item?.kind).filter(Boolean));
  const derived = Array.isArray(effects.derived) ? effects.derived : [];
  if (derived.includes("city-local-edit")) {
    if (isPanelOpen(state.panels.city)) state.panels.city.update(state.map, state.selection, state.editHistory.getStats(),
      affected.filter(item => item.kind === "city").map(item => Number(item.id)));
    for (const refresh of [updateStatePanel, updateProvincePanel, updateCulturePanel, updateReligionPanel,
      updatePopulationPanel, updateEconomyPanel, updateMilitaryPanel, updateNotesPanel]) refresh(state);
    if (derived.includes("state-capital")) {updateGovernmentPanel(state); updateDiplomacyPanel(state);}
    return;
  }
  if (derived.includes("city-relocation")) {
    state.panels.city?.updateRelocationContext?.(state.map, state.selection, state.editHistory.getStats());
    return;
  }
  const domain = commandOrEffects?.domain;
  if (!kinds.size && !derived.length && !SCOPED_MAP_PANEL_DOMAINS.has(domain)) {
    updateAllObjectPanels(state);
    return;
  }
  if (derived.includes("object-panels") && !SCOPED_MAP_PANEL_DOMAINS.has(domain)) {
    updateAllObjectPanels(state);
    return;
  }
  if (SCOPED_MAP_PANEL_DOMAINS.has(domain)) kinds.add(domain);
  // Open notes resolve their display names and orphan status from the live target.
  if (isPanelOpen(state.panels.notes) && Object.values(OBJECT_KIND).some(kind => kinds.has(kind))) kinds.add(OBJECT_KIND.NOTE);
  if (domain === "culture-related-names" && kinds.has(OBJECT_KIND.STATE) && !kinds.has(OBJECT_KIND.CULTURE)) {
    updateCulturePanel(state);
  }
  for (const kind of kinds) {
    updatePanelForAffectedKind(state, kind);
  }
}

const SCOPED_MAP_PANEL_DOMAINS = new Set([
  "namebase", "namebase-rule", "measurement", "marker", "note", "label", "label-style", "regeneration-locks"
]);

function updatePanelForAffectedKind(state, kind) {
  switch (kind) {
    case OBJECT_KIND.STATE:
      updateStatePanel(state);
      updateGovernmentPanel(state);
      updateProvincePanel(state);
      updateCityPanel(state);
      updateDiplomacyPanel(state);
      updateEconomyPanel(state);
      updateMilitaryPanel(state);
      break;
    case OBJECT_KIND.PROVINCE:
      updateProvincePanel(state);
      updateCityPanel(state);
      break;
    case OBJECT_KIND.CITY:
      updateCityPanel(state);
      updateStatePanel(state);
      updateProvincePanel(state);
      break;
    case OBJECT_KIND.CULTURE:
      updateCulturePanel(state);
      updateStatePanel(state);
      updateProvincePanel(state);
      updateCityPanel(state);
      break;
    case OBJECT_KIND.RELIGION:
      updateReligionPanel(state);
      break;
    case OBJECT_KIND.RIVER:
      updateRiverPanel(state);
      break;
    case "ocean-current":
      updateOceanCurrentPanel(state);
      break;
    case OBJECT_KIND.LAKE:
      updateLakePanel(state);
      break;
    case OBJECT_KIND.ROUTE:
      updateRoutePanel(state);
      break;
    case OBJECT_KIND.MARKER:
      updateMarkerPanel(state);
      break;
    case OBJECT_KIND.LABEL:
      updateLabelNamingPanel(state);
      break;
    case OBJECT_KIND.ZONE:
      updateZonePanel(state);
      break;
    case "note":
      updateNotesPanel(state);
      break;
    case "label-style":
      updateLabelNamingPanel(state);
      break;
    case "measurement":
      updateMeasurementPanel(state);
      break;
    default:
      break;
  }
}

function messageFromOption(message, command) {
  return typeof message === "function" ? message(command) : message;
}

function refreshAfterStateEdit(state, commandOrEffects) {
  if (!Array.isArray(commandOrEffects?.effects?.changedGridCells)) updateStatePickAtLastPointer(state);
  refreshAfterEdit(state, commandOrEffects);
}

function refreshAfterProvinceEdit(state, commandOrEffects) {
  if (!Array.isArray(commandOrEffects?.effects?.changedGridCells)) updateProvincePickAtLastPointer(state);
  refreshAfterEdit(state, commandOrEffects);
}

function regenerateMapAttribute(state, kind, documentRef, options = {}) {
  if (!state.map) return regenerationResult(kind, "未执行", "当前没有可重算的地图。");
  const explicitBundle = options.constraintBundle || captureRegenerationConstraintBundle(state.map, {closure: ["world"]});
  const restoreLockStore = hideRegenerationLocks(state.map);
  try {
    explicitBundle.hide(state.map);
    normalizeRegenerationWorkingCopy(state.map);
    const generationBundle = createRegenerationLockPriorityBundle(
      state.map,
      captureRegenerationConstraintBundle(state.map, {closure: ["world"]})
    );
    const generationOptions = {...options, constraintBundle: generationBundle};
    let result;
    switch (kind) {
      case "features": result = regenerateFeatures(state, documentRef, generationOptions); break;
      case "routes": result = regenerateRoutes(state, documentRef, generationOptions); break;
      case "rivers": result = regenerateRivers(state, documentRef, generationOptions); break;
      case "cities": result = regenerateCities(state, documentRef, generationOptions, explicitBundle); break;
      case "states": result = regenerateStates(state, documentRef, generationOptions); break;
      case "provinces": result = regenerateProvinces(state, documentRef, generationOptions); break;
      case "markers": result = regenerateMarkerResources(state, documentRef, generationOptions); break;
      case "diplomacy": result = regenerateDiplomacy(state, documentRef, generationOptions); break;
      case "religions": result = regenerateReligions(state, documentRef, generationOptions); break;
      case "military": result = regenerateMilitary(state, documentRef, generationOptions); break;
      case "zones": result = regenerateZones(state, documentRef, generationOptions); break;
      default: result = regenerationResult(kind, "暂未执行", "该属性尚未接入受约束重算。");
    }
    explicitBundle.restore(state.map);
    explicitBundle.assertDomain(state.map, "world", "after");
    return result;
  } finally {
    restoreLockStore();
  }
}

function regenerateFeatures(state, documentRef, options = {}) {
  const map = state.map;
  const constraintBundle = options.constraintBundle;
  const activeFeatures = (map?.pack?.features || []).filter(feature => feature?.i && !feature.removed);
  if (activeFeatures.length && allRegenerationObjectsLocked(map, OBJECT_KIND.FEATURE, activeFeatures)) {
    return regenerationResult("features", "未执行", "当前 Feature 已全部锁定且拓扑一致，未推进扰动序号。");
  }
  const lockedFeatures = constraintBundle ? constraintBundle.lockedFeatures : captureLockedRegenerationObjects(map, OBJECT_KIND.FEATURE).snapshots;
  const lockedRivers = constraintBundle ? constraintBundle.lockedRivers : captureLockedRegenerationObjects(map, OBJECT_KIND.RIVER).snapshots;
  const featureLocks = {snapshots: mergeLockedRiverFeatureSnapshots(map, lockedFeatures, lockedRivers)};
  const before = map.features?.metadata?.featureCount || 0;
  const previousSalt = captureRegenerationSalt(map, "features");
  let result;
  try {
    nextRegenerationSalt(map, "features");
    result = rebuildFeatureTopology(map, {
      lockedFeatures: featureLocks.snapshots,
      lockedCities: constraintBundle?.lockedCities || [],
      lockedRoutes: constraintBundle?.lockedRoutes || [],
      lockedMarkers: constraintBundle?.lockedMarkers || [],
      resetUnlockedIdentity: true
    });
    if (constraintBundle) constraintBundle.assertDomain(map, "features", "feature-topology");
    else assertLockedRegenerationSnapshots(map, featureLocks);
  } catch (error) {
    restoreRegenerationSalt(map, previousSalt);
    throw error;
  }
  markDerivedFresh(map, ["features"]);
  markDerivedStale(map, ["rivers", "routes", "biomes", "cities", "states", "provinces", "religions", "markers", "zones", "military", "economy", "diplomacy"]);
  refreshGenerationSummary(map);
  appendGenerationLog(map, `regenerate features: ${before} -> ${map.features?.metadata?.featureCount || 0}, removed=${result.removedFeatureIds.length}`);
  refreshRegeneratedLayers(state, documentRef, {
    derived: ["terrain-caches", "height-field", "cell-colors", "line-layers", "point-layers", "labels", "object-panels", "object-index"],
    affected: systemAffected("features", result.activeFeatureIds.map(id => ({kind: "feature", id})))
  });
  return regenerationResult(
    "features",
    `Feature 与岸线已按当前海平面重建：${before} -> ${map.features?.metadata?.featureCount || 0}`,
    "已先刷新水陆连通、岸线、haven / harbor 和 Feature 身份；河流、道路、国家、省份等后续步骤将继续按顺序重算。"
  );
}

function regenerateMapAttributeViaApi(state, documentRef, kind, options = {}) {
  assertMapAvailable(state);
  if (options?.confirm !== true) throw new Error("受约束重算会改写当前地图派生数据，需要显式传入 {confirm: true}");
  const targetKind = normalizeApiRegenerationKind(kind);
  if (options?.preservePopulation === true && !["features", "routes", "rivers"].includes(targetKind)) {
    throw new Error("preservePopulation 仅支持 features、routes 和 rivers 地理派生重算");
  }
  if (targetKind === "rivers" && allCurrentRiversLocked(state.map)) {
    return regenerateMapAttributeCoreViaApi(state, documentRef, targetKind, options);
  }
  const riverRouteIdentity = targetKind === "rivers" ? captureRiverRouteIdentity(state.map) : null;
  const riverLockStoreIdentity = targetKind === "rivers" ? state.map.regenerationLocks : null;
  const riverHistoryBefore = targetKind === "rivers" ? captureRiverBuildDomain(state.map) : null;
  const transaction = executeMapSnapshotTransaction({
    map: state.map,
    editHistory: state.editHistory,
    label: `受约束重生成 ${targetKind}`,
    domain: "regeneration",
    effects: {
      ...(targetKind === "rivers" ? RIVER_REGENERATION_TRANSACTION_EFFECTS : REGENERATION_TRANSACTION_EFFECTS),
      affected: [{kind: "system", id: targetKind}]
    },
    execute: () => {
      const populationSnapshot = options?.preservePopulation === true
        ? captureClimatePopulation(state.map)
        : null;
      const constraintBundle = options.constraintBundle
        || captureRegenerationConstraintBundle(state.map, {closure: ["world"]});
      const result = regenerateMapAttributeCoreViaApi(state, documentRef, targetKind, {
        ...options,
        constraintBundle
      });
      if (populationSnapshot) restoreClimatePopulation(state.map, populationSnapshot);
      if (constraintBundle) constraintBundle.assertDomain(state.map, "world", "after");
      return populationSnapshot ? {...result, populationPreserved: true} : result;
    },
    executeCommand: command => executeEditCommand(state, documentRef, command, {
      context: {map: state.map},
      refresh: () => {},
      refreshPanels: false
    }),
    shouldRestoreOnError: error => !(targetKind === "rivers" && error?.riverRegenerationRestored === true),
    commandFactory: targetKind === "rivers"
      ? commandOptions => createRiverRegenerationHistoryCommand({
          ...commandOptions,
          beforeDomain: riverHistoryBefore,
          afterDomain: captureRiverBuildDomain(state.map)
        })
      : undefined,
    onRestore: (_reason, _error, {restored = true} = {}) => {
      if (!restored) {
        state.options = state.map.options;
        return;
      }
      if (riverRouteIdentity) {
        refreshRiverMutationRollback(state, documentRef, riverRouteIdentity, riverLockStoreIdentity);
        return;
      }
      refreshMapMutationRollback(state, documentRef);
    }
  });
  if (transaction.executed) refreshPanelsForEdit(state, {derived: ["object-panels"]});
  return {
    ...transaction.result,
    history: state.editHistory.getStats()
  };
}

async function regenerateMapAttributeViaWorker(state, documentRef, kind, options = {}, operation = null) {
  assertMapAvailable(state);
  if (options?.confirm !== true) throw new Error("受约束重算会改写当前地图派生数据，需要显式传入 {confirm: true}");
  const targetKind = normalizeApiRegenerationKind(kind);
  if (options?.preservePopulation === true && !["features", "routes", "rivers"].includes(targetKind)) {
    throw new Error("preservePopulation 仅支持 features、routes 和 rivers 地理派生重算");
  }
  const constraintBundle = options.constraintBundle || captureRegenerationConstraintBundle(state.map, {closure: ["world"]});
  const workerOptions = normalizeWorkerRegenerationOptions(options);
  const renderLayers = renderPreparationLayersForRegeneration(targetKind, {
    colorMode: state.renderer?.colorMode,
    visibility: state.renderer?.layerVisibility,
    viewOptions: state.renderer?.viewOptions,
    politicalMeshDebugMode: state.renderer?.politicalMeshDebugMode,
    hasCellVisual: Boolean(state.renderer?.cellVisualMesh?.cells?.length)
  });
  const mutation = {
    task: "regeneration.compute",
    targetKind,
    userLabel: targetKind,
    payload: {kind: targetKind, options: workerOptions},
    renderLayers,
    followActiveView: targetKind === "routes",
    preserveRoutePicking: targetKind === "rivers",
    rebuildPickingFromMap: targetKind === "cities",
    effects: {
      ...(targetKind === "rivers"
        ? {...RIVER_REGENERATION_TRANSACTION_EFFECTS, derived: [...RIVER_REGENERATION_TRANSACTION_EFFECTS.derived, "route-mesh"]}
        : targetKind === "routes"
          ? ROUTE_REGENERATION_TRANSACTION_EFFECTS
          : REGENERATION_TRANSACTION_EFFECTS),
      affected: []
    },
    assertOutput: targetKind === "ocean-current"
      ? ({sourceMap, binding, output}) => validateOceanCurrentRegenerationOutput({sourceMap, binding, output, policy: getRegenerationPatchPolicy(targetKind)})
      : ["religions", "states", "provinces"].includes(targetKind)
      ? ({sourceMap, binding, renderBinding, output}) => validateSocietyPoliticsWorkerOutput({
          kind: targetKind,
          sourceMap,
          binding,
          renderBinding,
          output,
          policy: getRegenerationPatchPolicy(targetKind)
        })
      : ["cities", "zones"].includes(targetKind)
        ? ({sourceMap, binding, renderBinding, output}) => validateSettlementZoneWorkerOutput({
            kind: targetKind,
            sourceMap,
            binding,
            renderBinding,
            output,
            policy: getRegenerationPatchPolicy(targetKind)
          })
        : ["features", "routes", "rivers", "markers"].includes(targetKind)
          ? ({state: currentState, sourceMap, binding, renderBinding, output, operation: currentOperation}) => targetKind === "rivers"
            ? validateFeaturesNetworksResourcesWorkerOutputAsync({
                kind: targetKind,
                sourceMap,
                binding,
                renderBinding,
                output,
                policy: getRegenerationPatchPolicy(targetKind)
              }, {
                yieldToMain: () => yieldToBrowser(documentRef),
                assertCurrent: () => assertWorkerRegenerationOutputCurrent(currentState, binding, output, currentOperation)
              })
            : validateFeaturesNetworksResourcesWorkerOutput({
                kind: targetKind,
                sourceMap,
                binding,
                renderBinding,
                output,
                policy: getRegenerationPatchPolicy(targetKind)
              })
          : ["diplomacy", "military"].includes(targetKind)
            ? ({sourceMap, binding, renderBinding, output}) => validateEconomyDiplomacyMilitaryWorkerOutput({
                kind: targetKind,
                sourceMap,
                binding,
                renderBinding,
                output,
                policy: getRegenerationPatchPolicy(targetKind)
              })
      : undefined,
    createCommand: ({output, result, effects}) => createWorkerRegenerationPatchCommand(state.map, {
      patch: output.patch,
      policy: getRegenerationPatchPolicy(targetKind),
      label: `受约束重生成 ${targetKind}`,
      historyDomain: targetKind === "rivers" ? "river-regeneration" : "regeneration",
      effects,
      result,
      workerHistory: {
        task: REGENERATION_WORKER_TASK,
        kind: targetKind,
        label: targetKind,
        renderLayers,
        preserveRoutePicking: targetKind === "rivers",
        rebuildPickingFromMap: targetKind === "cities",
        refresh: output.refresh
      },
      restoreLockedSnapshots: map => restoreExplicitLockedSocialSnapshots(map, constraintBundle),
      affectedFactory: map => workerRegenerationAffected(map, targetKind)
    }),
    assertCommitted: phase => assertWorkerRegenerationConstraint(constraintBundle, state.map, targetKind, phase)
  };
  if (targetKind !== "routes") return executeWorkerMapMutation(state, documentRef, mutation, operation);

  const map = state.map;
  const binding = createRegenerationWorkerBinding(state, operation);
  const viewport = createWorkerRegenerationViewportToken(state);
  try {
    return await executeWorkerMapMutation(state, documentRef, mutation, operation);
  } catch (error) {
    // 画面安装期间的视口变化会回滚本次提交。只有原地图和事务绑定都复原时才重新应用。
    if (error?.code !== "operation_obsolete" || state.map !== map || !validateRegenerationWorkerBinding(state, binding) ||
        createWorkerRegenerationViewportToken(state) === viewport) throw error;
    await yieldToBrowser(documentRef);
    operation?.throwIfCancelled?.();
    if (state.map !== map || !validateRegenerationWorkerBinding(state, binding)) throw error;
    return executeWorkerMapMutation(state, documentRef, mutation, operation);
  }
}

// 这些操作会在保留地图对象的情况下替换格子数据或调色板来源。
const CELL_ATTRIBUTE_MUTATIONS = new Set([
  "population", "states", "provinces", "religions", "rivers", "features", "diplomacy", "markers",
  "culture-expansion", "religion-expansion", "climate-downstream", "ocean-current-world", "grid-topology"
]);

async function executeWorkerMapMutation(state, documentRef, mutation, operation = null) {
  assertMapAvailable(state);
  const task = String(mutation?.task || "");
  const targetKind = String(mutation?.targetKind || "map-derived");
  const userLabel = String(mutation?.userLabel || "地图内容");
  const payload = mutation?.payload && typeof mutation.payload === "object" ? mutation.payload : {};
  const sourceMap = state.map;
  const operationStartCityIconLayerStats = {...(state.renderer?.cityIconLayer?.stats || {})};
  const binding = mutation.createBinding?.(state, operation) || createRegenerationWorkerBinding(state, operation);
  const taskPayload = mutation.includeBindingInPayload === true ? {...payload, binding} : payload;
  operation?.report("stream-input", {message: `正在整理${userLabel}所需资料`});
  operation?.throwIfCancelled?.();
  let renderRequest = createWorkerRegenerationRenderRequest(state, targetKind, binding, mutation.renderLayers, {
    sourceRevisionDelta: 1,
    topologyRevisionDelta: 1,
    pickingComponents: mutation.pickingComponents
  });
  let renderContextToken = createWorkerRegenerationRenderContextToken(state, targetKind);
  let output;
  try {
    output = await state.workerTaskCoordinator.run(task, {
      map: state.map,
      ...taskPayload,
      render: renderRequest
    }, {
      binding,
      signal: operation?.signal,
      sessionMode: "map-mirror",
      sessionPayload: {...taskPayload, render: renderRequest},
      // 撤销、重做携带整张替换图，与大图导出使用同一个保留引用关系的编码。
      ...(targetKind === "ocean-current-world" && payload.replacementTransition
        ? {streamPacketUnits: 16 * 1024, streamPackReferenceArrays: true} : {}),
      streamBudgetMs: 6,
      streamSliceBytes: 256 * 1024,
      fallbackPayloadFactory: async () => {
        operation?.report("fallback-snapshot", {message: `正在为${userLabel}准备兼容处理资料`});
        if (!validateRegenerationWorkerBinding(state, binding)) {
          const error = new Error("Worker 降级前地图、revision、generation token 或锁已变化");
          error.code = "operation_obsolete";
          throw error;
        }
        const fallbackPrepared = await createStagedWorkerSnapshot(state.map, {
          signal: operation?.signal,
          yieldToMain: () => yieldToBrowser(documentRef),
          budgetMs: 6,
          sliceBytes: 256 * 1024
        });
        if (!validateRegenerationWorkerBinding(state, binding)) {
          const error = new Error("Worker 降级快照已因地图、revision、generation token 或锁变化而过期");
          error.code = "operation_obsolete";
          throw error;
        }
        return {map: fallbackPrepared.snapshot, ...taskPayload, render: renderRequest};
      },
      onProgress: (stage, detail) => {
        if (!mutation.onWorkerProgress?.(stage, detail)) operation?.report(stage, detail);
      }
    });
  } catch (error) {
    if (state.map === sourceMap) restoreCityIconLayerStatistics(state.renderer, operationStartCityIconLayerStats);
    throw error;
  }
  try {
    assertWorkerRegenerationOutputCurrent(state, binding, output, operation);
    if (output?.preparedRender !== undefined && output.preparedRender !== null) {
      assertRenderPreparationBinding(output.preparedRender, renderRequest.binding);
    }
    if (typeof mutation.assertOutput === "function") {
      await yieldToBrowser(documentRef);
      assertWorkerRegenerationOutputCurrent(state, binding, output, operation);
      await mutation.assertOutput({state, sourceMap, binding, renderBinding: renderRequest.binding, output, operation});
      // 细分网格等整图替换在独立候选上分段展开可编辑列，历史事务只负责交换。
      if (output.replacementMap && output.replacementMap !== sourceMap && isEditableMap(sourceMap)) {
        await applyMainThreadMapProjectionAsync(output.replacementMap, {
          yieldToMain: () => yieldMapHandoffDecode(documentRef), signal: operation?.signal
        });
      }
      await yieldToBrowser(documentRef);
      assertWorkerRegenerationOutputCurrent(state, binding, output, operation);
    }
    while (mutation.followActiveView && output.result?.executed &&
        renderContextToken !== createWorkerRegenerationRenderContextToken(state, targetKind)) {
      const latestToken = createWorkerRegenerationRenderContextToken(state, targetKind);
      const latest = createWorkerRegenerationRenderRequest(state, targetKind, binding, output.refresh.renderLayers, {
        sourceRevisionDelta: 1, topologyRevisionDelta: 1, pickingComponents: output.refresh.pickingComponents
      });
      let retargeted = retargetPreparedPointLayer(output.preparedRender, latest);
      if (!retargeted && output.worker?.session?.id) {
        const {worker, ...prepared} = await state.workerTaskCoordinator.preparePendingView(output.worker.session.id, latest, binding, operation?.signal);
        assertWorkerRegenerationOutputCurrent(state, binding, output, operation);
        assertRenderPreparationBinding(prepared, latest.binding);
        output.worker = worker;
        retargeted = prepared;
      }
      if (!retargeted) {
        // A compatibility run without a resident map can replay the computed patch.
        throw Object.assign(new Error("视图已切换，正在准备当前画面"), {code: "operation_obsolete"});
      }
      output.preparedRender = retargeted;
      renderRequest = latest;
      renderContextToken = latestToken;
    }
  } catch (error) {
    state.workerTaskCoordinator.invalidateSession("result-obsolete");
    if (state.map === sourceMap) restoreCityIconLayerStatistics(state.renderer, operationStartCityIconLayerStats);
    throw error;
  }
  let workerSessionFinalized = !output.worker?.session?.id;
  let preparedInstall = null;
  const deferredPreparedInstalls = [];
  let renderInstallSuspended = false;
  let renderInstallFinalized = false;
  let renderInstallCleanupAttempted = false;
  let atomicCommitGuarded = false;
  let expectedRenderContextToken = renderContextToken;
  let workerOperationSucceeded = false;
  let committedMap = sourceMap;
  try {
  const result = output.result || {};
  if (!result.executed) {
    const worker = await commitRegenerationWorkerSession(state, output.worker, operation, {expectedRevisionDelta: 0});
    operation?.throwIfCancelled?.();
    if (state.map !== sourceMap || !validateRegenerationWorkerBinding(state, binding)) {
      const error = new Error("Worker no-op 会话提交期间地图或绑定已变化");
      error.code = "operation_obsolete";
      throw error;
    }
    workerSessionFinalized = true;
    if (result.rejection) {
      const rejection = result.rejection;
      throw createRuntimeOperationError(rejection.code || "regeneration_preflight_rejected", result.constraint || "重生成预检未通过", {
        stage: rejection.stage || "preflight",
        suggestion: rejection.suggestion || "修复冲突数据后重试。",
        expected: true,
        details: {
          ...(rejection.details || {}),
          worker: appendWorkerCommitTelemetry(worker, {...(output.timings || {}), commitInstallMs: 0, refreshMs: 0, commitTotalMs: 0})
        }
      });
    }
    updateRegenerationSection(documentRef, result);
    updateEditingInteractionLock(state, documentRef);
    workerOperationSucceeded = true;
    return {
      ...result,
      history: state.editHistory.getStats(),
      worker: appendWorkerCommitTelemetry(worker, {commitInstallMs: 0, refreshMs: 0, commitTotalMs: 0})
    };
  }
  operation?.report("commit", {message: `正在应用${userLabel}结果`});
  const effects = cloneWorkerMutationEffects(mutation.effects);
  const command = mutation.createCommand?.({output, result, effects, map: state.map});
  if (!command || typeof command.apply !== "function" || typeof command.revert !== "function") {
    const error = new Error(`${targetKind} 缺少可提交的领域命令`);
    error.code = "worker_mutation_command_missing";
    throw error;
  }
  const historySnapshot = state.editHistory.createSnapshot();
  const uiSnapshot = captureWorkerRegenerationUiSnapshot(state, documentRef);
  if (uiSnapshot.renderer) uiSnapshot.renderer.cityIconLayerStats = {...operationStartCityIconLayerStats};
  committedMap = state.map;
  let execution = null;
  const readCommitTime = () => documentRef.defaultView?.performance?.now?.() ?? Date.now();
  const commitStartedAt = readCommitTime();
  let commitInstallMs = 0;
  let renderInstallPrepareMs = 0;
  let renderInstallCommitMs = 0;
  let uiRefreshMs = 0;
  let refreshMs = 0;
  const renderInstallStages = {};
  try {
    if (mutation.skipCommandNoopCheck !== true && command.isNoop?.({map: state.map})) {
      const worker = await commitRegenerationWorkerSession(state, output.worker, operation, {expectedRevisionDelta: 0});
      operation?.throwIfCancelled?.();
      if (state.map !== committedMap || !validateRegenerationWorkerBinding(state, binding)) {
        const error = new Error("Worker patch no-op 会话提交期间地图或绑定已变化");
        error.code = "operation_obsolete";
        throw error;
      }
      workerSessionFinalized = true;
      workerOperationSucceeded = true;
      return {
        ...result,
        executed: false,
        history: state.editHistory.getStats(),
        worker: appendWorkerCommitTelemetry(worker, {commitInstallMs: 0, refreshMs: 0, commitTotalMs: 0})
      };
    }
    if (!output.preparedRender) {
      const error = new Error(`${targetKind} Worker 没有返回绑定的渲染准备结果`);
      error.code = "worker_regeneration_render_missing";
      throw error;
    }
    if (!isWorkerRegenerationRenderContextCurrent(state, targetKind, binding, renderContextToken, 0)) {
      const error = new Error("Worker 渲染结果已因地图或视口变化而过期");
      error.code = "operation_obsolete";
      throw error;
    }
    state.renderer?.suspendWorkerRenderInstall?.();
    renderInstallSuspended = true;
    state.workerAtomicCommitGuard = true;
    atomicCommitGuarded = true;
    state.workerSessionMutationGuard = true;
    try {
      if (typeof mutation.commitCommand === "function") mutation.commitCommand({state, command, map: state.map});
      else state.editHistory.execute(command, {map: state.map});
    } finally {
      state.workerSessionMutationGuard = false;
    }
    execution = {executed: true};
    refreshHeightImpactCells(state, output.refresh);
    const committedBinding = createCommittedFoundationWorkerBinding(binding, state.mapRevision.getCoreSnapshot());
    mutation.assertCommitted?.("domain", committedBinding);
    commitInstallMs = roundWorkerTelemetryMs(readCommitTime() - commitStartedAt);
    const installIsCurrent = () => isWorkerRegenerationRenderContextCurrent(state, targetKind, committedBinding, renderContextToken, 0);
    if (!installIsCurrent()) {
      const error = new Error("Worker 渲染安装前地图或视口已变化");
      error.code = "operation_obsolete";
      throw error;
    }
    operation?.report("render-install", {message: `正在更新${userLabel}画面`});
    const renderPrepareStartedAt = readCommitTime();
    const inPlaceSurfaceColorPatch = output.preparedRender.layers?.surface?.mode === "cell-colors";
    try {
      preparedInstall = await prepareRendererWorkerInstall(state.renderer, state.map, output.preparedRender, {
        binding: renderRequest.binding,
        signal: operation?.signal,
        preserveRoutePicking: Boolean(mutation.preserveRoutePicking),
        populationSurface: renderRequest.surfaceTransferMode === "population-column",
        replaceWorldGeometry: renderRequest.surfaceComposition === "core",
        // 局部高度更新按格提交，完整重建及其历史则可能替换整列归属和气候数据。
        refreshCellAttributes: CELL_ATTRIBUTE_MUTATIONS.has(targetKind)
          || (targetKind === "height-derived" && Boolean(output.preparedRender.layers?.surface)),
        retainUnchangedIcons: targetKind === "city-relocation",
        rebuildPickingFromMap: Boolean(mutation.rebuildPickingFromMap),
        inPlaceSurfaceColorPatch,
        prewarmStateLabels: state.renderer?.layerVisibility?.stateLabels !== false,
        isCurrent: installIsCurrent,
        onProgress: (stage, detail) => {
          recordWorkerRenderInstallStage(renderInstallStages, stage, detail, readCommitTime() - renderPrepareStartedAt);
          operation?.report(`render-install-${stage}`, {...detail, message: `正在更新${userLabel}画面`});
        }
      });
    } catch (error) {
      throw normalizeWorkerRegenerationOuterPreparedInstallError(error, operation);
    }
    renderInstallPrepareMs = roundWorkerTelemetryMs(readCommitTime() - renderPrepareStartedAt);
    operation?.throwIfCancelled?.();
    if (!installIsCurrent()) {
      const error = new Error("Worker 渲染安装提交前地图或视口已变化");
      error.code = "operation_obsolete";
      throw error;
    }
    const renderCommitStartedAt = readCommitTime();
    await preparedInstall.prepareCommit?.({signal: operation?.signal, isCurrent: installIsCurrent});
    preparedInstall.commit();
    renderInstallCommitMs = roundWorkerTelemetryMs(readCommitTime() - renderCommitStartedAt);
    maybeInjectWorkerRegenerationRefreshFault(documentRef, {targetKind, stage: "after-render", phase: "forward"});
    mutation.assertCommitted?.("world", committedBinding);
    await yieldToBrowser(documentRef);
    operation?.throwIfCancelled?.();
    if (!installIsCurrent()) {
      const error = new Error("Worker 渲染提交后地图或视口已变化");
      error.code = "operation_obsolete";
      throw error;
    }
    const uiRefreshStartedAt = readCommitTime();
    await refreshWorkerRegenerationPreparedUi(state, documentRef, targetKind, output.refresh, result, command.effects.affected, {
      faultPhase: "forward",
      onRenderContextSettled: () => {
        expectedRenderContextToken = createWorkerRegenerationRenderContextToken(state, targetKind);
      },
      yieldToMain: () => yieldToBrowser(documentRef),
      assertCurrent: () => {
        operation?.throwIfCancelled?.();
        const current = state.map === committedMap
          && validateRegenerationWorkerBinding(state, committedBinding)
          && createWorkerRegenerationRenderContextToken(state, targetKind) === expectedRenderContextToken;
        if (current) return;
        const error = new Error("Worker selection 刷新后地图或视口已变化");
        error.code = "operation_obsolete";
        throw error;
      }
    });
    await mutation.afterUiRefresh?.({
      state,
      documentRef,
      result,
      output,
      command,
      committedBinding,
      settleRenderContext: () => {
        expectedRenderContextToken = createWorkerRegenerationRenderContextToken(state, targetKind);
      }
    });
    uiRefreshMs = roundWorkerTelemetryMs(readCommitTime() - uiRefreshStartedAt);
    refreshMs = roundWorkerTelemetryMs(renderInstallPrepareMs + renderInstallCommitMs + uiRefreshMs);
    if (targetKind === "military") {
      result.details = {
        ...(result.details || {}),
        affected: {
          summary: state.lastEditRefresh?.affected || "none",
          count: state.lastEditRefresh?.affectedCount || command.effects.affected.length,
          kinds: state.lastEditRefresh?.affectedKinds || []
        }
      };
    }
    let committedWorker = await commitRegenerationWorkerSession(state, output.worker, operation, {expectedRevisionDelta: 1});
    operation?.throwIfCancelled?.();
    const sessionRenderContextCurrent = createWorkerRegenerationRenderContextToken(state, targetKind) === expectedRenderContextToken;
    if (state.map !== committedMap || !validateRegenerationWorkerBinding(state, committedBinding) || !sessionRenderContextCurrent) {
      const error = new Error("Worker 会话提交期间地图或视口已变化");
      error.code = "operation_obsolete";
      throw error;
    }
    workerSessionFinalized = true;
    let renderReplayTelemetry = {attempts: 0, layers: [], computeMs: 0, prepareMs: 0, commitMs: 0, totalMs: 0, attemptDetails: []};
    if (renderInstallSuspended && committedWorker?.session?.id && state.renderer?.hasDeferredWorkerRenderMutations?.()) {
      workerSessionFinalized = false;
      const replay = await replayWorkerRegenerationDeferredPresentation(
        state,
        documentRef,
        targetKind,
        operation,
        committedWorker,
        deferredPreparedInstalls,
        readCommitTime,
        task
      );
      committedWorker = replay.worker;
      renderReplayTelemetry = replay.telemetry;
      workerSessionFinalized = true;
      renderInstallSuspended = Boolean(state.renderer?.workerRenderInstallSuspended > 0);
    } else if (renderInstallSuspended) {
      state.renderer?.resumeWorkerRenderInstall?.({draw: true, preserveRoutes: Boolean(mutation.preserveRoutePicking)});
      renderInstallSuspended = Boolean(state.renderer?.workerRenderInstallSuspended > 0);
    }
    operation?.throwIfCancelled?.();
    const response = {
      ...result,
      ...(output.populationPreserved !== undefined ? {populationPreserved: Boolean(output.populationPreserved)} : {}),
      history: state.editHistory.getStats(),
      worker: appendWorkerCommitTelemetry(committedWorker, {
        ...(output.timings || {}),
        commitInstallMs,
        renderInstallPrepareMs,
        renderInstallCommitMs,
        renderInstallStages,
        uiRefreshMs,
        refreshMs,
        commitTotalMs: roundWorkerTelemetryMs(readCommitTime() - commitStartedAt),
        renderReplayAttempts: renderReplayTelemetry.attempts,
        renderReplayLayers: renderReplayTelemetry.layers,
        renderReplayComputeMs: renderReplayTelemetry.computeMs,
        renderReplayPrepareMs: renderReplayTelemetry.prepareMs,
        renderReplayCommitMs: renderReplayTelemetry.commitMs,
        renderReplayTotalMs: renderReplayTelemetry.totalMs,
        renderReplayAttemptDetails: renderReplayTelemetry.attemptDetails
      })
    };
    workerSessionFinalized = true;
    workerOperationSucceeded = true;
    finalizeWorkerRegenerationPreparedInstalls(deferredPreparedInstalls);
    try {
      preparedInstall?.finalize?.();
    } catch {
      // 已提交结果不得因资源终结失败反向进入事务回滚。
    }
    renderInstallFinalized = Boolean(preparedInstall);
    return response;
  } catch (error) {
    const rollbackFailures = error?.rollbackFailed ? [error.cause || error] : [];
    const mapStillCurrent = state.map === committedMap;
    const operationRoutesDirty = Boolean(uiSnapshot.renderer?.dynamicBuffersDirty?.routes);
    let recoveryError = null;
    renderInstallCleanupAttempted = true;
    const preparedCleanup = mapStillCurrent
      ? {mode: "rollback-current", ownerCurrent: true}
      : {mode: "release-detached", ownerCurrent: false};

    rollbackFailures.push(...cleanupWorkerRegenerationPreparedInstalls(deferredPreparedInstalls, preparedCleanup));
    if (preparedInstall && mapStillCurrent && typeof preparedInstall.rollbackAsync === "function") {
      try {
        await preparedInstall.rollbackAsync({isCurrent: () => state.map === committedMap});
      } catch (failure) {
        rollbackFailures.push(failure);
      }
    } else {
      rollbackFailures.push(...cleanupWorkerRegenerationPreparedInstalls(preparedInstall ? [preparedInstall] : [], preparedCleanup));
    }
    renderInstallFinalized = Boolean(preparedInstall);

    if (mapStillCurrent && execution?.executed) {
      try {
        if (typeof mutation.rollbackCommand === "function") mutation.rollbackCommand({state, command, map: committedMap});
        else command.revert({map: committedMap});
      } catch (failure) {
        rollbackFailures.push(failure);
      }
      try {
        state.editHistory.restoreSnapshot(historySnapshot);
      } catch (failure) {
        rollbackFailures.push(failure);
      }
      state.options = committedMap.options;
      const hasDeferredPresentation = Boolean(state.renderer?.hasDeferredWorkerRenderMutations?.());
      const preserveRenderContext = createWorkerRegenerationRenderContextToken(state, targetKind) !== expectedRenderContextToken
        || hasDeferredPresentation;
      try {
        restoreWorkerRegenerationUiSnapshot(state, documentRef, uiSnapshot, targetKind, output.refresh, {
          preserveRenderContext,
          redraw: Boolean(preparedInstall) || preserveRenderContext,
          restoreDeferredPresentation: hasDeferredPresentation
        });
      } catch (failure) {
        rollbackFailures.push(failure);
      }
    }
    if (mapStillCurrent && mutation.preserveRoutePicking && state.renderer?.dynamicBuffersDirty) {
      state.renderer.dynamicBuffersDirty.routes = operationRoutesDirty;
    }
    if (mapStillCurrent) {
      try {
        restoreWorkerRegenerationRendererStatistics(state.renderer, uiSnapshot.renderer);
      } catch (failure) {
        rollbackFailures.push(failure);
      }
    }

    try {
      state.workerTaskCoordinator.invalidateSession("commit-or-render-install-failed");
    } catch (failure) {
      rollbackFailures.push(failure);
    }
    workerSessionFinalized = true;

    if (!mapStillCurrent) {
      if (rollbackFailures.length && error && typeof error === "object") {
        try {
          error.cleanupFailures = [...rollbackFailures];
        } catch {
          // 换图后的清理诊断不得覆盖原 operation_obsolete。
        }
      }
      throw error;
    }

    const hasDeferredPresentation = Boolean(state.renderer?.hasDeferredWorkerRenderMutations?.());
    if (hasDeferredPresentation) {
      try {
        await recoverWorkerRegenerationDeferredPresentation(
          state,
          documentRef,
          targetKind,
          operation,
          uiSnapshot.renderer?.deferredPresentation,
          operationRoutesDirty
        );
      } catch (failure) {
        recoveryError = failure;
      }
      renderInstallSuspended = Boolean(state.renderer?.workerRenderInstallSuspended > 0);
    } else if (renderInstallSuspended) {
      try {
        state.renderer?.resumeWorkerRenderInstall?.({draw: true, preserveRoutes: Boolean(mutation.preserveRoutePicking)});
        renderInstallSuspended = Boolean(state.renderer?.workerRenderInstallSuspended > 0);
      } catch (failure) {
        rollbackFailures.push(failure);
      }
    }

    if (mapStillCurrent) {
      try {
        restoreWorkerRegenerationRendererStatistics(state.renderer, uiSnapshot.renderer);
      } catch (failure) {
        rollbackFailures.push(failure);
      }
    }
    if (rollbackFailures.length || recoveryError) {
      const combined = new Error(`Worker 重生成提交失败且地图恢复未完整完成：${error?.message || error}`);
      combined.code = "operation_rollback_failed";
      combined.originalError = error;
      combined.recoveryError = recoveryError;
      combined.cause = new AggregateError(
        [error, ...rollbackFailures, recoveryError].filter(Boolean),
        "Worker 重生成失败、回滚或显示恢复存在错误"
      );
      throw combined;
    }
    throw error;
  }
  } finally {
    if (!renderInstallFinalized && !renderInstallCleanupAttempted) {
      const ownerCurrent = state.map === committedMap;
      const preparedCleanup = ownerCurrent
        ? {mode: "rollback-current", ownerCurrent: true}
        : {mode: "release-detached", ownerCurrent: false};
      cleanupWorkerRegenerationPreparedInstalls(deferredPreparedInstalls, preparedCleanup);
      cleanupWorkerRegenerationPreparedInstalls(preparedInstall ? [preparedInstall] : [], preparedCleanup);
    }
    if (renderInstallSuspended && !renderInstallCleanupAttempted && !state.renderer?.hasDeferredWorkerRenderMutations?.()) {
      try {
        state.renderer?.resumeWorkerRenderInstall?.({draw: true, preserveRoutes: Boolean(mutation.preserveRoutePicking)});
      } catch {
        // finally 仅对无 deferred 的旧路径作便宜解冻，不能覆盖主事务错误。
      }
    }
    if (atomicCommitGuarded) {
      state.workerAtomicCommitGuard = false;
      state.mapPublication?.schedule();
      applyPendingCommitSelection(state);
    }
    if (!workerSessionFinalized) state.workerTaskCoordinator.invalidateSession("worker-result-not-committed");
    if (!workerOperationSucceeded && state.map === committedMap) {
      restoreCityIconLayerStatistics(state.renderer, operationStartCityIconLayerStats);
    }
  }
}

function assertWorkerRegenerationOutputCurrent(state, binding, output, operation) {
  operation?.throwIfCancelled?.();
  if (!validateRegenerationWorkerBinding(state, binding)) {
    const error = new Error("Worker 结果已因地图、revision、generation token 或锁变化而过期");
    error.code = "operation_obsolete";
    throw error;
  }
  if (!sameRegenerationWorkerBinding(output?.binding, binding)) {
    const error = new Error("Worker 结果绑定与当前请求不一致");
    error.code = "worker_protocol_binding_mismatch";
    throw error;
  }
}

async function commitRegenerationWorkerSession(state, worker, operation, {expectedRevisionDelta = 1} = {}) {
  const sessionId = worker?.session?.id;
  if (!sessionId) return worker;
  const binding = createRegenerationWorkerBinding(state, operation);
  try {
    const committed = await state.workerTaskCoordinator.commitSession(sessionId, binding, {expectedRevisionDelta});
    if (!committed) {
      state.workerTaskCoordinator.invalidateSession("session-commit-rejected");
      const error = new Error("Worker 镜像会话提交已被拒绝");
      error.code = "worker_session_commit_rejected";
      throw error;
    }
    return {
      ...worker,
      session: {...worker.session, pending: false, committed: true, invalidated: false}
    };
  } catch (error) {
    state.workerTaskCoordinator.invalidateSession("session-commit-error");
    throw error;
  }
}

function invalidateRegenerationWorkerResultSession(state, worker, reason) {
  if (!worker?.session?.id) return worker;
  state.workerTaskCoordinator.invalidateSession(reason);
  return {
    ...worker,
    session: {...worker.session, pending: false, committed: false, invalidated: true, reason}
  };
}

function appendWorkerCommitTelemetry(worker, telemetry) {
  return {
    ...(worker || {}),
    telemetry: {...(worker?.telemetry || {}), ...telemetry}
  };
}

function roundWorkerTelemetryMs(value) {
  return Math.round(Number(value || 0) * 1000) / 1000;
}

function publishRegenerationPerformanceProfile(documentRef, kind, result, startedAt) {
  const view = documentRef.defaultView || window;
  if (new URLSearchParams(view.location?.search || "").get("debug") !== "1") return;
  const telemetry = result?.worker?.telemetry || {};
  const timingKeys = [
    "inputPackets", "inputStreamMs", "inputPostMaxMs",
    "setupMs", "domainComputeMs", "patchCaptureMs", "renderPrepareWorkerMs", "totalTaskMs",
    "outputPackets", "outputWorkerStreamMs", "outputWorkerPostMaxMs", "outputReceiveMs", "outputDecodeMaxMs",
    "commitInstallMs", "renderInstallPrepareMs", "renderInstallCommitMs", "uiRefreshMs", "commitTotalMs",
    "renderReplayAttempts", "renderReplayComputeMs", "renderReplayPrepareMs", "renderReplayCommitMs", "renderReplayTotalMs"
  ];
  const profile = {
    version: 1,
    kind: String(kind || ""),
    elapsedMs: roundWorkerTelemetryMs((view.performance?.now?.() ?? Date.now()) - Number(startedAt || 0)),
    executed: Boolean(result?.executed),
    replacementMode: String(result?.details?.replacementMode || ""),
    marineCities: Number(result?.details?.marineCities) || 0,
    sessionReused: Boolean(result?.worker?.session?.reused),
    timings: Object.fromEntries(timingKeys.map(key => [key, roundWorkerTelemetryMs(telemetry[key])])),
    renderInstallStages: Object.fromEntries(Object.entries(telemetry.renderInstallStages || {}).map(([stage, detail]) => [
      stage,
      {
        count: Number(detail?.count) || 0,
        firstMs: roundWorkerTelemetryMs(detail?.firstMs),
        lastMs: roundWorkerTelemetryMs(detail?.lastMs),
        completed: Number(detail?.completed) || 0,
        total: Number(detail?.total) || 0
      }
    ]))
  };
  const serialized = JSON.stringify(profile);
  documentRef.documentElement.dataset.regenerationPerformanceProfile = serialized;
  documentRef.dispatchEvent(new CustomEvent("webgl-generator-regeneration-performance-profile", {detail: serialized}));
}

function recordWorkerRenderInstallStage(target, stage, detail, elapsedMs) {
  const key = String(stage || "unknown");
  const current = target[key] || {count: 0, firstMs: roundWorkerTelemetryMs(elapsedMs), lastMs: 0, completed: 0, total: 0};
  current.count += 1;
  current.lastMs = roundWorkerTelemetryMs(elapsedMs);
  current.completed = Number(detail?.completed) || current.completed;
  current.total = Number(detail?.total) || current.total;
  target[key] = current;
}

function assertWorkerRegenerationConstraint(constraintBundle, map, kind, phase) {
  if (typeof constraintBundle?.assertDomain !== "function") return true;
  if (phase === "world") return constraintBundle.assertDomain(map, "world", "after");
  const assertions = {
    features: [["features", "feature-topology"]],
    routes: [],
    rivers: [["rivers", "river-build"]],
    cities: [["cities-routes", "settlement-routes"]],
    states: [["states-provinces", "politics-settlements"]],
    provinces: [["states-provinces", "province-settlements"]],
    markers: [["markers-economy", "marker-economy"]],
    diplomacy: [["diplomacy", "diplomacy-build"]],
    religions: [["religions", "religion-finalize"], ["cultures", "religion-culture-support"]],
    military: [["military", "military-build"]],
    zones: [["zones", "zone-build"]]
  };
  for (const [domain, assertionPhase] of assertions[kind] || []) constraintBundle.assertDomain(map, domain, assertionPhase);
  return true;
}

function cloneWorkerMutationEffects(effects = REGENERATION_TRANSACTION_EFFECTS) {
  return {
    ...effects,
    derived: [...(effects.derived || [])],
    affected: (effects.affected || []).map(item => ({...item}))
  };
}

function createWorkerRegenerationPatchCommand(map, options) {
  const {affectedFactory, restoreLockedSnapshots, workerHistory, ...domainOptions} = options;
  const domainCommand = createDomainPatchCommand(domainOptions);
  const beforeSummary = map.summary;
  let afterSummary = null;
  const command = {
    label: domainCommand.label,
    domain: domainCommand.domain,
    effects: domainCommand.effects,
    apply(context) {
      let domainApplied = false;
      try {
        domainCommand.apply(context);
        domainApplied = true;
        restoreLockedSnapshots?.(context.map);
        afterSummary ||= rebuildGenerationSummary(context.map);
        context.map.summary = afterSummary;
        if (typeof affectedFactory === "function") {
          domainCommand.effects.affected.splice(0, domainCommand.effects.affected.length, ...affectedFactory(context.map));
        }
      } catch (error) {
        if (domainApplied) domainCommand.revert(context);
        context.map.summary = beforeSummary;
        throw error;
      }
    },
    revert(context) {
      domainCommand.revert(context);
      context.map.summary = beforeSummary;
    },
    isNoop: context => domainCommand.isNoop(context),
    getResult: () => domainCommand.getResult(),
    getReplicaPaths: () => domainCommand.getReplicaPaths(),
    getHistoryPatch: action => domainCommand.getHistoryPatch(action)
  };
  if (workerHistory) {
    Object.defineProperty(command, "workerHistory", {
      value: Object.freeze({
        ...workerHistory,
        policy: Object.freeze({
          ...domainOptions.policy,
          allowedPaths: Object.freeze([...(domainOptions.policy?.allowedPaths || [])]),
          forbiddenPaths: Object.freeze([...(domainOptions.policy?.forbiddenPaths || [])])
        }),
        renderLayers: Object.freeze([...(workerHistory.renderLayers || [])])
      })
    });
  }
  return command;
}

function attachRegenerationReplacementWorkerHistory(command, workerHistory) {
  Object.defineProperty(command, "workerHistory", {
    value: Object.freeze({
      ...workerHistory,
      renderLayers: Object.freeze([...(workerHistory.renderLayers || [])])
    })
  });
  return command;
}

function workerRegenerationAffected(map, kind) {
  switch (kind) {
    case "features":
      return systemAffected("features", collectionAffected(OBJECT_KIND.FEATURE, map?.pack?.features, {includeZero: false}));
    case "routes":
      return systemAffected("routes", collectionAffected(OBJECT_KIND.ROUTE, map?.settlements?.routes));
    case "rivers":
      return systemAffected("rivers", collectionAffected(OBJECT_KIND.RIVER, map?.rivers?.rivers));
    case "cities":
      return systemAffected("cities", [
        ...collectionAffected(OBJECT_KIND.CITY, map?.settlements?.cities),
        ...collectionAffected(OBJECT_KIND.ROUTE, map?.settlements?.routes)
      ]);
    case "states":
      return systemAffected("states", [
        ...collectionAffected(OBJECT_KIND.STATE, map?.politics?.states, {includeZero: false}),
        ...collectionAffected(OBJECT_KIND.PROVINCE, map?.politics?.provinces, {includeZero: false}),
        ...collectionAffected(OBJECT_KIND.CITY, map?.settlements?.cities),
        ...collectionAffected(OBJECT_KIND.ROUTE, map?.settlements?.routes)
      ]);
    case "provinces":
      return systemAffected("provinces", [
        ...collectionAffected(OBJECT_KIND.PROVINCE, map?.politics?.provinces, {includeZero: false}),
        ...collectionAffected(OBJECT_KIND.CITY, map?.settlements?.cities),
        ...collectionAffected(OBJECT_KIND.ROUTE, map?.settlements?.routes)
      ]);
    case "markers":
      return systemAffected("markers", objectAffected(OBJECT_KIND.MARKER, "resources"));
    case "diplomacy":
      return systemAffected("diplomacy-regeneration", [{kind: OBJECT_KIND.STATE, id: "all"}]);
    case "religions":
      return systemAffected("religions", collectionAffected(OBJECT_KIND.RELIGION, map?.society?.religions, {includeZero: false}));
    case "military":
      return systemAffected("military", collectionAffected(OBJECT_KIND.MILITARY, militaryRegiments(map)));
    case "zones":
      return systemAffected("zones", collectionAffected(OBJECT_KIND.ZONE, map?.zones?.zones));
    case "ocean-current":
      return systemAffected("ocean-currents", objectAffected(OBJECT_KIND.OCEAN_CURRENT, "all"));
    default:
      return systemAffected(kind);
  }
}

function rebuildGenerationSummary(map) {
  return createGenerationSummary(
    map.options,
    map.grid,
    map.features,
    map.climate,
    map.society,
    map.politics,
    map.settlements,
    map.markers,
    map.pack,
    map.rivers,
    map.layers,
    map.military,
    map.zones,
    map.economy,
    map.diplomacy
  );
}

function createWorkerRegenerationRenderRequest(state, targetKind, binding, layers = null, {
  sourceRevisionDelta = 0,
  topologyRevisionDelta = 0,
  surfacePatchScope: requestedSurfacePatchScope = null,
  pickingComponents: requestedPickingComponents = null
} = {}) {
  const renderer = state.renderer;
  const canvasSize = renderer?.canvasSize || {};
  let requestedLayers = Array.isArray(layers) ? [...layers] : renderPreparationLayersForRegeneration(targetKind);
  // 完整派生和历史回放沿用载图时的紧凑网格，避免在撤销时改用另一套高度三角形。
  const compactWorld = sourceRevisionDelta === 1 && ["ocean-current-world", "climate-downstream", "height-derived"].includes(targetKind)
    && renderer?.politicalMeshDebugMode === "none" && renderer.canPresentGpuResidentColorMode?.(renderer.colorMode)
    && RENDER_PREPARATION_LAYERS.every(layer => requestedLayers.includes(layer));
  if (compactWorld) requestedLayers = INITIAL_MAP_IMPORT_RENDER_LAYERS.filter(layer => layer !== "political");
  // 河流、国家重算与人口调整不会改地块几何。常驻画面只消费共享边修正。
  const boundaryOnlySurface = (targetKind === "rivers" || targetKind === "states" || targetKind === "population")
    && requestedLayers.includes("surface")
    && !requestedLayers.includes("cell-visual")
    && renderer?.canPresentGpuResidentColorMode?.(renderer.colorMode);
  if (!boundaryOnlySurface && !compactWorld && targetKind !== "generation"
    && requestedLayers.includes("surface")
    && !requestedLayers.includes("cell-visual")
    && !state.renderer?.cellVisualMesh?.cells?.length) {
    requestedLayers.unshift("cell-visual");
  }
  const pickingComponents = requestedLayers.includes("picking")
    ? renderer?.objectPickingIndex && targetKind !== "generation"
      ? requestedPickingComponents ?? renderPreparationPickingComponentsForRegeneration(targetKind)
      : ["cities", "markers", "military", "routeSegments", "riverSegments"]
    : [];
  const regenerationSurfacePatchScope = targetKind === "provinces"
    && requestedLayers.includes("surface")
    && String(renderer?.colorMode || "height") === "provinces"
    && renderer.surfaceResourceOwner?.sourceRevision === binding.mapRevision
    && renderer.surfaceResourceOwner?.topologyRevision === binding.topologyRevision
    && renderer.surfaceResourceOwner?.renderGeneration === renderer.nextRenderGeneration
    && renderer?.canPrepareSurfaceColorPatch?.("all")
    ? "all"
    : null;
  const surfacePatchScope = requestedLayers.includes("surface")
    ? requestedSurfacePatchScope || regenerationSurfacePatchScope
    : null;
  // 人口只更新地表的数值通道。调整、转移及历史共用此条件，缺少有效几何时仍走完整构建。
  const populationSurface = sourceRevisionDelta === 1 && targetKind === "population" && boundaryOnlySurface && !surfacePatchScope
    && renderer.map === state.map && renderer.surfaceResourceOwner?.mapIdentity === binding.mapIdentity
    && state.map.grid.cells.pop?.length === state.map.grid.cells.i.length;
  const replaceResources = requestedLayers.includes("surface") && !surfacePatchScope && !populationSurface;
  const targetBinding = createRenderRequestSourceBinding(binding, {
    sourceRevisionDelta,
    topologyRevisionDelta,
    replacesSurface: replaceResources,
    commitsSurfacePatch: Boolean(surfacePatchScope && sourceRevisionDelta),
    surfaceOwner: renderer?.surfaceResourceOwner || null
  });
  const renderBinding = renderer?.issueRenderResourceBinding?.(targetBinding, {replaceResources})
    || createFallbackRenderResourceBinding(targetBinding, `regeneration:${targetKind}`);
  // 局部海陆变化后岸段的排列可能不同于完整遍历。保留现有岸线的操作须按当前顺序生成线和面。
  const retainEditedShore = targetKind !== "generation" && !populationSurface && !requestedLayers.includes("shore")
    && (requestedLayers.includes("line") || requestedLayers.includes("surface"))
    && renderer?.shoreVisualPaths?.topology?.incremental;
  return {
    binding: renderBinding,
    layers: requestedLayers,
    ...(retainEditedShore ? {caches: {shore: packShoreVisualPaths(renderer.shoreVisualPaths, renderBinding)}} : {}),
    ...(targetKind !== "generation" && requestedLayers.includes("route") && !requestedLayers.includes("shore")
      && renderer?.landCorrectionVertices instanceof Float32Array ? {
        routeShoreVertices: renderer.landCorrectionVertices,
        routeShoreWaterVertices: renderer.waterCorrectionVertices
      } : {}),
    ...(targetKind === "generation" ? {cellVisualTransferMode: "runtime-compact"} : {}),
    ...(compactWorld ? {
      surfaceComposition: "core", surfaceTransferMode: "gpu-resident-compact",
      cellVisualGeometryMode: "boundary-only", linePathTransferMode: "reuse-shore-vertices"
    } : {}),
    ...(populationSurface ? {surfaceTransferMode: "population-column"} : {}),
    ...(boundaryOnlySurface ? {cellVisualGeometryMode: "boundary-only"} : {}),
    ...(pickingComponents.length ? {pickingComponents} : {}),
    ...(surfacePatchScope ? {surfacePatchScope} : {}),
    camera: {...(renderer?.camera || {})},
    canvas: {
      width: Number(renderer?.canvas?.width || canvasSize.width) || 1,
      height: Number(renderer?.canvas?.height || canvasSize.height) || 1,
      clientWidth: Number(canvasSize.cssWidth || renderer?.canvas?.width) || 1,
      clientHeight: Number(canvasSize.cssHeight || renderer?.canvas?.height) || 1
    },
    selection: workerRenderObject(renderer?.selection),
    objectHighlights: (renderer?.objectHighlights || []).map(workerRenderObject).filter(Boolean),
    visualTheme: structuredClone(renderer?.visualTheme || {}),
    unitPreferences: structuredClone(renderer?.unitPreferences || {}),
    politicalMeshDebugMode: String(renderer?.politicalMeshDebugMode || "none"),
    visibility: {...(renderer?.layerVisibility || {})},
    colorMode: String(renderer?.colorMode || "height"),
    viewOptions: structuredClone(renderer?.viewOptions || {}),
    labelOptions: structuredClone(renderer?.labelOptions || {}),
    oceanCurrentHighlightIds: [...(renderer?.oceanCurrentHighlights || [])]
  };
}

function workerRenderObject(object) {
  if (!object?.kind || object.id === undefined || object.id === null) return null;
  return {kind: String(object.kind), id: object.id};
}

function createFallbackRenderResourceBinding(source, label) {
  const mapIdentity = String(source?.mapIdentity || source?.runtimeMapSessionId || "local-map");
  const sourceRevision = Number(source?.sourceRevision ?? source?.mapRevision);
  const topologyRevision = Number(source?.topologyRevision);
  return createRenderResourceBinding({mapIdentity, sourceRevision, topologyRevision}, {
    renderGeneration: 0,
    renderPreparationId: `fallback:${label}:${mapIdentity}:${sourceRevision}:${topologyRevision}`
  });
}

function createWorkerRegenerationRenderContextToken(state, targetKind, {includeViewport = true} = {}) {
  const renderer = state.renderer;
  const size = renderer?.canvasSize || {};
  return JSON.stringify({
    targetKind,
    ...(includeViewport ? {
      camera: renderer?.camera || null,
      canvas: [renderer?.canvas?.width || 0, renderer?.canvas?.height || 0, size.cssWidth || 0, size.cssHeight || 0]
    } : {}),
    selection: workerRenderObject(renderer?.selection),
    highlights: (renderer?.objectHighlights || []).map(workerRenderObject).filter(Boolean),
    visualTheme: renderer?.visualTheme || null,
    unitPreferences: renderer?.unitPreferences || null,
    politicalMeshDebugMode: renderer?.politicalMeshDebugMode || "none",
    visibility: renderer?.layerVisibility || null,
    colorMode: renderer?.colorMode || "height",
    viewOptions: renderer?.viewOptions || null,
    labelOptions: renderer?.labelOptions || null,
    oceanCurrentHighlightIds: [...(renderer?.oceanCurrentHighlights || [])]
  });
}

function createWorkerRegenerationViewportToken(state) {
  const renderer = state.renderer;
  const size = renderer?.canvasSize || {};
  return JSON.stringify({
    camera: renderer?.camera || null,
    canvas: [renderer?.canvas?.width || 0, renderer?.canvas?.height || 0, size.cssWidth || 0, size.cssHeight || 0]
  });
}

function isWorkerRegenerationRenderContextCurrent(state, targetKind, binding, token, revisionDelta) {
  const expected = {...binding, mapRevision: Number(binding.mapRevision) + Number(revisionDelta || 0)};
  return validateRegenerationWorkerBinding(state, expected)
    && createWorkerRegenerationRenderContextToken(state, targetKind) === token;
}

function workerRegenerationDeferredReplayLayers(snapshot, targetKind) {
  const effects = snapshot?.effects || {};
  const layers = [];
  if (effects.surface) layers.push("surface");
  if (effects.lines) layers.push("line");
  if (effects.points) layers.push("point");
  if (effects.labels) layers.push("labels");
  if (effects.political) layers.push("political");
  if (effects.routes && targetKind !== "rivers" && snapshot?.finalPresentation?.layerVisibility?.routes !== false) layers.push("route");
  return [...new Set(layers)];
}

function createWorkerRegenerationDeferredRenderRequest(state, targetKind, binding, snapshot) {
  const layers = workerRegenerationDeferredReplayLayers(snapshot, targetKind);
  const surfacePatchScope = layers.includes("surface") && state.renderer?.canPrepareDeferredSurfaceColorPatch?.(snapshot)
    ? snapshot.effects.surfacePatchScope
    : null;
  const presentation = snapshot?.finalPresentation || {};
  return {
    ...createWorkerRegenerationRenderRequest(state, targetKind, binding, layers, {surfacePatchScope}),
    layers,
    visualTheme: structuredClone(presentation.visualTheme || {}),
    unitPreferences: structuredClone(presentation.unitPreferences || {}),
    politicalMeshDebugMode: String(presentation.politicalMeshDebugMode || "none"),
    visibility: {...(presentation.layerVisibility || {})},
    colorMode: String(presentation.colorMode || "height"),
    viewOptions: structuredClone(presentation.viewOptions || {}),
    labelOptions: structuredClone(presentation.labelOptions || {}),
    oceanCurrentHighlightIds: [...(presentation.oceanCurrentHighlights || [])]
  };
}

function isWorkerRegenerationDeferredReplayContextCurrent(state, targetKind, map, binding, token) {
  return state.map === map
    && validateRegenerationWorkerBinding(state, binding)
    && createWorkerRegenerationRenderContextToken(state, targetKind) === token;
}

function isWorkerRegenerationDeferredReplaySequenceCurrent(renderer, snapshot) {
  return renderer?.hasDeferredWorkerRenderMutations?.()
    && Number(renderer.workerRenderInstallMutationSequence) === Number(snapshot?.maxSequence);
}

function isWorkerRegenerationDeferredReplaySequenceCommitted(renderer, snapshot) {
  return Number(renderer?.workerRenderInstallMutationSequence) === Number(snapshot?.maxSequence);
}

function decideWorkerRegenerationDeferredReplay(contextCurrent, sequenceCurrent) {
  if (!contextCurrent) return "obsolete";
  return sequenceCurrent ? "current" : "retry";
}

function assertWorkerRegenerationDeferredReplayState(state, targetKind, map, binding, token, sequenceCurrent, phase) {
  const decision = decideWorkerRegenerationDeferredReplay(
    isWorkerRegenerationDeferredReplayContextCurrent(state, targetKind, map, binding, token),
    sequenceCurrent
  );
  if (decision !== "obsolete") return decision;
  const error = new Error(`最终显示${phase || "处理"}期间地图或视图已变化`);
  error.code = "operation_obsolete";
  throw error;
}

function discardWorkerRegenerationPreparedInstall(installs, install) {
  try {
    install?.rollback?.();
  } finally {
    const index = installs.lastIndexOf(install);
    if (index >= 0) installs.splice(index, 1);
  }
}

function isWorkerRegenerationPreparedInstallObsolete(error) {
  return new Set([
    "render-install-obsolete",
    "render-cache-unpack-obsolete",
    "label-descriptor-rebind-obsolete",
    "render-overlay-preparation-obsolete"
  ]).has(String(error?.code || ""));
}

function normalizeWorkerRegenerationOuterPreparedInstallError(error, operation) {
  const code = String(error?.code || "");
  if (!new Set([
    "render-install-obsolete",
    "render-cache-unpack-obsolete",
    "label-descriptor-rebind-obsolete",
    "render-overlay-preparation-obsolete",
    "picking-rebind-obsolete"
  ]).has(code)) return error;
  return createRuntimeOperationError("operation_obsolete", error?.message || "渲染准备结果已过期", {
    stage: operation?.stage || "render-install",
    cause: error,
    expected: true,
    details: {internalCode: code}
  });
}

function applyWorkerRegenerationDeferredPresentation(state, targetKind, snapshot) {
  const renderer = state.renderer;
  const routesDirty = targetKind === "rivers" ? Boolean(renderer?.dynamicBuffersDirty?.routes) : null;
  const result = renderer?.applyDeferredWorkerRenderPresentationOnly?.(snapshot);
  if (targetKind === "rivers" && renderer?.dynamicBuffersDirty) renderer.dynamicBuffersDirty.routes = routesDirty;
  return {result, routesDirty};
}

function resumeWorkerRegenerationPreparedPresentation(state, targetKind, snapshot, routesDirty) {
  const renderer = state.renderer;
  try {
    return renderer?.resumePreparedWorkerRenderInstall?.(snapshot, {
      draw: true,
      preserveRoutes: targetKind === "rivers"
    });
  } finally {
    if (targetKind === "rivers" && renderer?.dynamicBuffersDirty) renderer.dynamicBuffersDirty.routes = routesDirty;
  }
}

async function replayWorkerRegenerationDeferredPresentation(state, documentRef, targetKind, operation, worker, installs, readTime, workerTask = "regeneration.compute") {
  const renderer = state.renderer;
  const expectedSessionId = worker?.session?.id;
  const startedAt = readTime();
  const telemetry = {
    attempts: 0,
    layers: [],
    computeMs: 0,
    prepareMs: 0,
    commitMs: 0,
    totalMs: 0,
    attemptDetails: []
  };
  let committedWorker = worker;
  if (!expectedSessionId || !renderer?.hasDeferredWorkerRenderMutations?.()) return {worker: committedWorker, telemetry};

  for (let attempt = 1; attempt <= 3; attempt++) {
    operation?.throwIfCancelled?.();
    await yieldToBrowser(documentRef);
    operation?.throwIfCancelled?.();
    if (!renderer.hasDeferredWorkerRenderMutations()) break;
    const snapshot = renderer.captureDeferredWorkerRenderSnapshot?.();
    if (!snapshot?.entries?.length) break;
    telemetry.attempts = attempt;
    const {routesDirty} = applyWorkerRegenerationDeferredPresentation(state, targetKind, snapshot);
    const binding = createRegenerationWorkerBinding(state, operation);
    const renderRequest = createWorkerRegenerationDeferredRenderRequest(state, targetKind, binding, snapshot);
    const token = createWorkerRegenerationRenderContextToken(state, targetKind);
    const map = state.map;
    const contextCurrent = () => isWorkerRegenerationDeferredReplayContextCurrent(state, targetKind, map, binding, token);
    const sequenceCurrent = () => isWorkerRegenerationDeferredReplaySequenceCurrent(renderer, snapshot);
    const isCurrent = () => contextCurrent() && sequenceCurrent();
    const detail = {
      attempt,
      mutations: snapshot.entries.length,
      layers: [...renderRequest.layers],
      computeMs: 0,
      prepareMs: 0,
      commitMs: 0
    };
    telemetry.layers.push(...renderRequest.layers);

    if (!renderRequest.layers.length) {
      if (assertWorkerRegenerationDeferredReplayState(state, targetKind, map, binding, token, sequenceCurrent(), "确认") === "retry") continue;
      resumeWorkerRegenerationPreparedPresentation(state, targetKind, snapshot, routesDirty);
      telemetry.attemptDetails.push(detail);
      if (!renderer.hasDeferredWorkerRenderMutations()) break;
      continue;
    }

    operation?.report("render-prepare", {message: "正在准备最终显示效果"});
    const computeStartedAt = readTime();
    const replayOutput = await state.workerTaskCoordinator.run(workerTask, {
      map,
      mode: "render-only",
      render: renderRequest
    }, {
      binding,
      signal: operation?.signal,
      sessionMode: "map-mirror",
      sessionPayload: {mode: "render-only", render: renderRequest},
      allowFallback: false,
      streamBudgetMs: 6,
      streamSliceBytes: 256 * 1024,
      onProgress: () => operation?.report("render-prepare", {message: "正在准备最终显示效果"})
    });
    detail.computeMs = roundWorkerTelemetryMs(readTime() - computeStartedAt);
    telemetry.computeMs = roundWorkerTelemetryMs(telemetry.computeMs + detail.computeMs);
    if (replayOutput?.mode !== "render-only"
      || replayOutput.worker?.session?.id !== expectedSessionId
      || replayOutput.worker?.session?.reused !== true
      || replayOutput.worker?.session?.pending !== true) {
      const error = new Error("最终显示准备未复用当前地图会话");
      error.code = "worker_protocol_session_stale";
      throw error;
    }
    committedWorker = replayOutput.worker;
    if (assertWorkerRegenerationDeferredReplayState(state, targetKind, map, binding, token, sequenceCurrent(), "计算") === "retry") {
      committedWorker = await commitRegenerationWorkerSession(state, replayOutput.worker, operation, {expectedRevisionDelta: 0});
      operation?.throwIfCancelled?.();
      telemetry.attemptDetails.push(detail);
      continue;
    }

    operation?.report("render-install", {message: "正在更新最终显示效果"});
    const prepareStartedAt = readTime();
    let install;
    try {
      install = await prepareRendererWorkerInstall(renderer, map, replayOutput.preparedRender, {
        binding: renderRequest.binding,
        signal: operation?.signal,
        preserveRoutePicking: targetKind === "rivers",
        rebuildPickingFromMap: targetKind === "cities",
        prewarmStateLabels: renderer.layerVisibility?.stateLabels !== false,
        isCurrent,
        onProgress: () => operation?.report("render-install", {message: "正在更新最终显示效果"})
      });
    } catch (error) {
      const decision = assertWorkerRegenerationDeferredReplayState(state, targetKind, map, binding, token, sequenceCurrent(), "准备");
      if (decision === "retry" && isWorkerRegenerationPreparedInstallObsolete(error)) {
        committedWorker = await commitRegenerationWorkerSession(state, replayOutput.worker, operation, {expectedRevisionDelta: 0});
        operation?.throwIfCancelled?.();
        telemetry.attemptDetails.push(detail);
        continue;
      }
      throw error;
    }
    detail.prepareMs = roundWorkerTelemetryMs(readTime() - prepareStartedAt);
    telemetry.prepareMs = roundWorkerTelemetryMs(telemetry.prepareMs + detail.prepareMs);
    installs.push(install);
    operation?.throwIfCancelled?.();
    if (assertWorkerRegenerationDeferredReplayState(state, targetKind, map, binding, token, sequenceCurrent(), "安装准备") === "retry") {
      discardWorkerRegenerationPreparedInstall(installs, install);
      committedWorker = await commitRegenerationWorkerSession(state, replayOutput.worker, operation, {expectedRevisionDelta: 0});
      operation?.throwIfCancelled?.();
      telemetry.attemptDetails.push(detail);
      continue;
    }
    const commitStartedAt = readTime();
    install.commit();
    detail.commitMs = roundWorkerTelemetryMs(readTime() - commitStartedAt);
    telemetry.commitMs = roundWorkerTelemetryMs(telemetry.commitMs + detail.commitMs);
    if (assertWorkerRegenerationDeferredReplayState(state, targetKind, map, binding, token, sequenceCurrent(), "安装提交") === "retry") {
      discardWorkerRegenerationPreparedInstall(installs, install);
      committedWorker = await commitRegenerationWorkerSession(state, replayOutput.worker, operation, {expectedRevisionDelta: 0});
      operation?.throwIfCancelled?.();
      telemetry.attemptDetails.push(detail);
      continue;
    }
    committedWorker = await commitRegenerationWorkerSession(state, replayOutput.worker, operation, {expectedRevisionDelta: 0});
    operation?.throwIfCancelled?.();
    if (assertWorkerRegenerationDeferredReplayState(state, targetKind, map, binding, token, sequenceCurrent(), "会话确认") === "retry") {
      discardWorkerRegenerationPreparedInstall(installs, install);
      telemetry.attemptDetails.push(detail);
      continue;
    }
    resumeWorkerRegenerationPreparedPresentation(state, targetKind, snapshot, routesDirty);
    telemetry.attemptDetails.push(detail);
    if (!renderer.hasDeferredWorkerRenderMutations()) break;
  }

  telemetry.layers = [...new Set(telemetry.layers)];
  telemetry.totalMs = roundWorkerTelemetryMs(readTime() - startedAt);
  if (renderer.hasDeferredWorkerRenderMutations()) {
    const error = new Error("最终显示在多次确认期间仍持续变化");
    error.code = "operation_obsolete";
    throw error;
  }
  return {worker: committedWorker, telemetry};
}

function workerRegenerationPreparedInstallCleanupAction(install, {mode, ownerCurrent} = {}) {
  if (mode === "rollback-current" && ownerCurrent === true) return "rollback";
  if (mode === "release-detached" && ownerCurrent === false) return install?.committed ? "finalize" : "rollback";
  return null;
}

function cleanupWorkerRegenerationPreparedInstalls(installs, options) {
  const failures = [];
  for (const install of [...(installs || [])].reverse()) {
    const action = workerRegenerationPreparedInstallCleanupAction(install, options);
    if (!action) {
      failures.push(new Error("渲染安装清理缺少明确的地图所有权模式"));
      continue;
    }
    try {
      install?.[action]?.();
    } catch (error) {
      failures.push(error);
    }
  }
  if (Array.isArray(installs)) installs.length = 0;
  return failures;
}

function finalizeWorkerRegenerationPreparedInstalls(installs) {
  for (const install of [...(installs || [])].reverse()) {
    try {
      install?.finalize?.();
    } catch {
      // finalize 仅释放已脱离的资源，不能覆盖已经完成的地图恢复。
    }
  }
  if (Array.isArray(installs)) installs.length = 0;
}

async function recoverWorkerRegenerationDeferredPresentation(state, documentRef, targetKind, operation, presentation, routesDirty) {
  const renderer = state.renderer;
  const recoveryMap = state.map;
  const view = documentRef.defaultView || globalThis;
  const controller = new AbortController();
  const timeout = view.setTimeout?.(() => controller.abort("地图显示恢复超时"), 60_000);
  const installs = [];
  try {
    for (let attempt = 1; attempt <= 3; attempt++) {
      await yieldToBrowser(documentRef);
      if (state.map !== recoveryMap) {
        const error = new Error("地图显示恢复期间当前地图已被替换");
        error.code = "operation_obsolete";
        throw error;
      }
      if (!renderer?.hasDeferredWorkerRenderMutations?.()) break;
      const snapshot = renderer.captureDeferredWorkerRenderSnapshot?.();
      if (!snapshot?.entries?.length) break;
      applyWorkerRegenerationDeferredPresentation(state, targetKind, snapshot);
      if (targetKind === "rivers" && renderer?.dynamicBuffersDirty) renderer.dynamicBuffersDirty.routes = routesDirty;
      const binding = createRegenerationWorkerBinding(state, operation);
      const renderRequest = createWorkerRegenerationDeferredRenderRequest(state, targetKind, binding, snapshot);
      const token = createWorkerRegenerationRenderContextToken(state, targetKind);
      const map = recoveryMap;
      const contextCurrent = () => isWorkerRegenerationDeferredReplayContextCurrent(state, targetKind, map, binding, token);
      const sequenceCurrent = () => isWorkerRegenerationDeferredReplaySequenceCurrent(renderer, snapshot);
      const isCurrent = () => contextCurrent() && sequenceCurrent();

      if (!renderRequest.layers.length) {
        if (assertWorkerRegenerationDeferredReplayState(state, targetKind, map, binding, token, sequenceCurrent(), "恢复确认") === "retry") continue;
        resumeWorkerRegenerationPreparedPresentation(state, targetKind, snapshot, routesDirty);
        if (!renderer.hasDeferredWorkerRenderMutations()) break;
        continue;
      }

      operation?.report?.("render-prepare", {message: "正在恢复地图显示"});
      const staged = await createStagedWorkerSnapshot(map, {
        signal: controller.signal,
        yieldToMain: () => yieldToBrowser(documentRef),
        budgetMs: 6,
        sliceBytes: 256 * 1024
      });
      const stagedDecision = assertWorkerRegenerationDeferredReplayState(state, targetKind, map, binding, token, sequenceCurrent(), "恢复资料准备");
      if (stagedDecision === "retry") continue;
      const prepared = await state.workerTaskCoordinator.run("render.prepare", {
        map: staged.snapshot,
        ...renderRequest
      }, {
        binding,
        signal: controller.signal,
        allowFallback: false,
        payloadIsolated: true,
        streamBudgetMs: 6,
        streamSliceBytes: 256 * 1024,
        onProgress: () => operation?.report?.("render-prepare", {message: "正在恢复地图显示"})
      });
      if (prepared.worker?.mode !== "worker" || prepared.worker?.session) {
        const error = new Error("地图显示恢复未使用独立渲染任务");
        error.code = "worker_protocol_session_stale";
        throw error;
      }
      if (assertWorkerRegenerationDeferredReplayState(state, targetKind, map, binding, token, sequenceCurrent(), "恢复计算") === "retry") continue;

      let install;
      try {
        install = await prepareRendererWorkerInstall(renderer, map, prepared, {
          binding: renderRequest.binding,
          signal: controller.signal,
          preserveRoutePicking: targetKind === "rivers",
          rebuildPickingFromMap: targetKind === "cities",
          isCurrent,
          onProgress: () => operation?.report?.("render-install", {message: "正在恢复地图显示"})
        });
      } catch (error) {
        const decision = assertWorkerRegenerationDeferredReplayState(state, targetKind, map, binding, token, sequenceCurrent(), "恢复准备");
        if (decision === "retry" && isWorkerRegenerationPreparedInstallObsolete(error)) continue;
        throw error;
      }
      installs.push(install);
      if (assertWorkerRegenerationDeferredReplayState(state, targetKind, map, binding, token, sequenceCurrent(), "恢复安装准备") === "retry") {
        discardWorkerRegenerationPreparedInstall(installs, install);
        continue;
      }
      install.commit();
      if (assertWorkerRegenerationDeferredReplayState(state, targetKind, map, binding, token, sequenceCurrent(), "恢复安装提交") === "retry") {
        discardWorkerRegenerationPreparedInstall(installs, install);
        continue;
      }
      resumeWorkerRegenerationPreparedPresentation(state, targetKind, snapshot, routesDirty);
      if (!renderer.hasDeferredWorkerRenderMutations()) break;
    }
    if (renderer?.hasDeferredWorkerRenderMutations?.()) {
      const error = new Error("地图显示在恢复期间持续变化");
      error.code = "operation_obsolete";
      throw error;
    }
    finalizeWorkerRegenerationPreparedInstalls(installs);
    return true;
  } catch (error) {
    const ownerCurrent = state.map === recoveryMap;
    const cleanupFailures = cleanupWorkerRegenerationPreparedInstalls(installs, ownerCurrent
      ? {mode: "rollback-current", ownerCurrent: true}
      : {mode: "release-detached", ownerCurrent: false});
    if (!ownerCurrent) {
      if (cleanupFailures.length && error && typeof error === "object") {
        try {
          error.cleanupFailures = new AggregateError(cleanupFailures, "已换图的旧渲染资源清理存在失败");
        } catch {
          // 诊断附加失败不得覆盖原 operation_obsolete。
        }
      }
      throw error;
    }
    try {
      renderer?.restoreDeferredWorkerRenderPresentation?.(presentation);
      if (targetKind === "rivers" && renderer?.dynamicBuffersDirty) renderer.dynamicBuffersDirty.routes = routesDirty;
    } catch (failure) {
      cleanupFailures.push(failure);
    }
    if (!cleanupFailures.length) throw error;
    const combined = new Error(`地图显示恢复失败：${error?.message || error}`);
    combined.code = "operation_rollback_failed";
    combined.cause = new AggregateError([error, ...cleanupFailures], "地图显示恢复与临时资源清理均存在失败");
    throw combined;
  } finally {
    if (installs.length) {
      const ownerCurrent = state.map === recoveryMap;
      cleanupWorkerRegenerationPreparedInstalls(installs, ownerCurrent
        ? {mode: "rollback-current", ownerCurrent: true}
        : {mode: "release-detached", ownerCurrent: false});
    }
    if (timeout !== undefined) view.clearTimeout?.(timeout);
  }
}

async function refreshWorkerRegenerationPreparedUi(state, documentRef, targetKind, refresh, result, affected = null, {
  faultPhase = "",
  onRenderContextSettled = null,
  yieldToMain = null,
  assertCurrent = null
} = {}) {
  const targets = affected || systemAffected(targetKind);
  const affectedKinds = [...new Set(targets.map(item => String(item?.kind || "")).filter(Boolean))];
  state.lastEditRefresh = {
    render: "worker-prepared-install",
    selection: "refresh",
    derived: (refresh?.derived || []).join(", "),
    pendingDerived: "none",
    affected: targets.length ? `${targets.length} 个对象` : "none",
    affectedCount: targets.length,
    affectedPreview: targets.slice(0, 8),
    affectedKinds
  };
  reconcilePersistentObjectHighlights(state, documentRef, {refreshUi: false});
  state.selectionStore.refresh();
  onRenderContextSettled?.();
  await yieldToMain?.();
  assertCurrent?.();
  updateRegenerationSection(documentRef, result);
  maybeInjectWorkerRegenerationRefreshFault(documentRef, {targetKind, stage: "after-status", phase: faultPhase});
  refreshPanelsForEdit(state, {derived: ["object-panels"], affected: targets});
  updateHeightPanel(state, {includeMapSummary: false});
  updateRuntimePanel(documentRef, state);
  updatePickPanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  maybeInjectWorkerRegenerationRefreshFault(documentRef, {targetKind, stage: "after-panels", phase: faultPhase});
  state.renderer?.updateSelectionBuffer?.();
  state.renderer?.draw?.({updateDynamicBuffers: false});
}

function maybeInjectWorkerRegenerationRefreshFault(documentRef, {targetKind, stage, phase}) {
  if (phase !== "forward") return;
  const fault = documentRef.defaultView?.__webglGeneratorWorkerRefreshFault;
  if (!fault || typeof fault !== "object" || fault.enabled === false) return;
  if (fault.kind && String(fault.kind) !== String(targetKind)) return;
  if (fault.stage && String(fault.stage) !== String(stage)) return;
  fault.hits = (Number(fault.hits) || 0) + 1;
  if (fault.mode === "once" && fault.hits > 1) return;
  const error = new Error(`Worker 重生成刷新故障注入：${targetKind}/${stage}`);
  error.code = "worker_regeneration_refresh_fault";
  error.stage = "render-install";
  error.suggestion = "故障注入已验证回滚；清除故障注入后重试。";
  error.details = {kind: targetKind, stage, mode: fault.mode === "persistent" ? "persistent" : "once", hits: fault.hits};
  throw error;
}

function captureWorkerRegenerationRendererPresentation(renderer) {
  if (!renderer) return null;
  return {
    camera: {...(renderer.camera || {})},
    overlayCommittedCamera: {...(renderer.overlayCommittedCamera || renderer.camera || {})},
    selection: renderer.selection || null,
    objectHighlights: [...(renderer.objectHighlights || [])],
    locateFlash: renderer.locateFlash || null,
    dynamicBuffersDirty: {...(renderer.dynamicBuffersDirty || {})},
    cityIconLayerStats: {...(renderer.cityIconLayer?.stats || {})},
    deferredPresentation: renderer.captureDeferredWorkerRenderPresentation?.() || null
  };
}

function restoreWorkerRegenerationRendererPresentation(renderer, snapshot) {
  if (!renderer || !snapshot) return;
  Object.assign(renderer.camera || {}, snapshot.camera || {});
  renderer.overlayCommittedCamera = {...(snapshot.overlayCommittedCamera || snapshot.camera || {})};
  renderer.locateFlash = snapshot.locateFlash || null;
  renderer.setSelection?.(snapshot.selection, {draw: false});
  renderer.setObjectHighlights?.(snapshot.objectHighlights, {draw: false});
  if (renderer.dynamicBuffersDirty) Object.assign(renderer.dynamicBuffersDirty, snapshot.dynamicBuffersDirty || {});
}

function restoreWorkerRegenerationRendererStatistics(renderer, snapshot) {
  restoreCityIconLayerStatistics(renderer, snapshot?.cityIconLayerStats);
}

function restoreCityIconLayerStatistics(renderer, statistics) {
  const target = renderer?.cityIconLayer?.stats;
  if (!target || !statistics) return;
  for (const key of Object.keys(target)) {
    if (!Object.prototype.hasOwnProperty.call(statistics, key)) delete target[key];
  }
  Object.assign(target, statistics);
}

function captureWorkerRegenerationUiSnapshot(state, documentRef) {
  return {
    selection: state.selectionStore.getSnapshot(),
    renderer: captureWorkerRegenerationRendererPresentation(state.renderer),
    lastEditRefresh: state.lastEditRefresh,
    regenerationSection: captureWorkerRegenerationStatus(documentRef)
  };
}

function refreshHeightImpactCells(state, refresh) {
  if (!refresh?.editedGrid) return;
  touchSuitabilityStats(state.map, refresh.editedGrid, refresh.editedPack || []);
  if (refresh.settlementLocations) invalidateSettlementCellIndex(state.map);
  if (refresh.editedGrid.length) state.renderer?.refreshEditedCellColors(refresh.editedGrid, {draw: false});
}

function restoreWorkerRegenerationUiSnapshot(state, documentRef, snapshot, targetKind, refresh, {preserveRenderContext = false, restoreDeferredPresentation = false, redraw = true} = {}) {
  refreshHeightImpactCells(state, refresh);
  if (!snapshot) return;
  if (restoreDeferredPresentation) {
    state.renderer?.restoreDeferredWorkerRenderPresentation?.(snapshot.renderer?.deferredPresentation);
  }
  if (!preserveRenderContext) {
    restoreWorkerRegenerationRendererPresentation(state.renderer, snapshot.renderer);
    const selection = snapshot.selection || {};
    state.selectionStore.batch(() => {
      if (selection.selection) state.selectionStore.setSelection(selection.selection);
      else state.selectionStore.clear();
      if (selection.editingObject) state.selectionStore.startEditing(selection.editingObject, {select: false});
      else state.selectionStore.stopEditing();
    });
  } else {
    reconcilePersistentObjectHighlights(state, documentRef, {refreshUi: false});
    state.selectionStore.refresh();
    if (state.renderer?.dynamicBuffersDirty) {
      state.renderer.dynamicBuffersDirty.selection = true;
      state.renderer.dynamicBuffersDirty.routes = true;
    }
  }
  state.lastEditRefresh = snapshot.lastEditRefresh;
  refreshPanelsForEdit(state, {derived: ["object-panels"], affected: workerRegenerationAffected(state.map, targetKind)});
  updateHeightPanel(state, {includeMapSummary: false});
  updateRuntimePanel(documentRef, state);
  updatePickPanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  // 若领域校验在安装前拒绝且视口未变，原有画面和选中缓冲仍完整。
  if (redraw) {
    state.renderer?.updateSelectionBuffer?.();
    state.renderer?.draw?.({updateDynamicBuffers: false});
  }
  restoreWorkerRegenerationStatus(documentRef, snapshot.regenerationSection);
}

function captureWorkerRegenerationStatus(documentRef) {
  const result = {};
  for (const id of ["regeneration-status", "regeneration-constraint", "app-status"]) {
    const element = documentRef?.getElementById?.(id);
    if (element) result[id] = {textContent: element.textContent, hidden: Boolean(element.hidden)};
  }
  return result;
}

function restoreWorkerRegenerationStatus(documentRef, snapshot) {
  for (const [id, state] of Object.entries(snapshot || {})) {
    const element = documentRef?.getElementById?.(id);
    if (!element) continue;
    element.textContent = state.textContent || "";
    element.hidden = Boolean(state.hidden);
  }
}

function normalizeWorkerRegenerationOptions(options) {
  const normalized = {};
  for (const key of ["scope", "regenerationScope", "stateId", "provinceId", "id", "preservePopulation", "seed"]) {
    if (options?.[key] !== undefined) normalized[key] = structuredClone(options[key]);
  }
  return normalized;
}

function createRegenerationWorkerBinding(state, operation = null) {
  const pendingBinding = state.pendingMapAdoptionBindingOwner?.currentBinding(operation?.id ?? null);
  if (pendingBinding) return pendingBinding;
  return createCanonicalRegenerationWorkerBinding(state, operation);
}

function createCanonicalRegenerationWorkerBinding(state, operation = null) {
  return createFoundationWorkerBinding({
    revision: state.mapRevision.getCoreSnapshot(),
    generationToken: Number(state.pendingGenerateId) || 0,
    lockFingerprint: regenerationLockFingerprint(state.map),
    operation
  });
}

function beginPendingMapAdoptionBindingOwner(state, {kind, targetMapIdentity, operation}) {
  if (state.pendingMapAdoptionBindingOwner) {
    const error = new Error("已有地图接纳 binding owner 尚未结束");
    error.code = "map_adoption_owner_busy";
    throw error;
  }
  const sourceRevision = state.mapRevision.getCoreSnapshot();
  const requestBinding = createFoundationWorkerBinding({
    revision: sourceRevision.mapIdentity ? sourceRevision : {...sourceRevision, mapIdentity: targetMapIdentity},
    generationToken: Number(state.pendingGenerateId) || 0,
    lockFingerprint: regenerationLockFingerprint(state.map),
    operation
  });
  state.pendingMapAdoptionBindingOwner = createMapAdoptionBindingOwner({
    kind,
    targetMapIdentity,
    requestBinding,
    operationId: requestBinding.operationId
  });
  state.lastMapAdoptionBindingReceipt = null;
  return requestBinding;
}

function acceptPendingMapAdoptionWorkerResult(state, output, renderBinding) {
  const owner = requirePendingMapAdoptionBindingOwner(state);
  return owner.acceptWorkerResult({
    sessionId: output?.worker?.session?.id,
    binding: output?.binding,
    targetMapIdentity: renderBinding?.mapIdentity
  });
}

function beginPendingMapAdoptionLoad(state, workerAdoption, renderBinding) {
  const owner = requirePendingMapAdoptionBindingOwner(state);
  return owner.beginLoad({
    sessionId: workerAdoption?.session?.id,
    targetMapIdentity: renderBinding?.mapIdentity
  });
}

function beginPendingMapAdoptionCommit(state, binding) {
  return requirePendingMapAdoptionBindingOwner(state).beginCommit(binding);
}

function completePendingMapAdoptionBindingOwner(state) {
  const owner = requirePendingMapAdoptionBindingOwner(state);
  const receipt = owner.commit();
  state.lastMapAdoptionBindingReceipt = receipt;
  state.pendingMapAdoptionBindingOwner = null;
  return receipt;
}

function invalidatePendingMapAdoptionBindingOwner(state, reason, operationId = null) {
  const owner = state.pendingMapAdoptionBindingOwner;
  if (!owner) return false;
  const receipt = operationId === null ? owner.invalidate(reason) : owner.invalidateForOperation(operationId, reason);
  if (receipt.status !== "invalidated") return false;
  state.lastMapAdoptionBindingReceipt = receipt;
  state.pendingMapAdoptionBindingOwner = null;
  return true;
}

function requirePendingMapAdoptionBindingOwner(state) {
  const owner = state.pendingMapAdoptionBindingOwner;
  if (owner) return owner;
  const error = new Error("地图接纳 binding owner 不存在");
  error.code = "map_adoption_owner_missing";
  throw error;
}

function sameRegenerationWorkerBinding(left, right) {
  return left?.mapIdentity === right?.mapIdentity
    && Number(left?.mapRevision) === Number(right?.mapRevision)
    && Number(left?.topologyRevision ?? 0) === Number(right?.topologyRevision ?? 0)
    && Number(left?.generationToken) === Number(right?.generationToken)
    && left?.lockFingerprint === right?.lockFingerprint
    && Number(left?.operationId) === Number(right?.operationId)
    && String(left?.operationName || "") === String(right?.operationName || "");
}

function validateRegenerationWorkerBinding(state, binding) {
  const currentOperation = state.runtimeOperation?.getSnapshot?.().current || null;
  const operation = binding?.operationId ? {id: currentOperation?.id, name: currentOperation?.name} : null;
  return sameRegenerationWorkerBinding(binding, createRegenerationWorkerBinding(state, operation));
}

function allCurrentRiversLocked(map) {
  const currentRivers = map?.rivers?.rivers || [];
  return currentRivers.length > 0 && allRegenerationObjectsLocked(map, OBJECT_KIND.RIVER, currentRivers);
}

function captureRiverRouteIdentity(map) {
  return {
    settlementRoutes: map?.settlements?.routes,
    packRoutes: map?.pack?.routes,
    packCellRoutes: map?.pack?.cells?.routes
  };
}

function restoreRiverRouteIdentity(map, snapshot) {
  if (map?.settlements) map.settlements.routes = snapshot.settlementRoutes;
  if (map?.pack) map.pack.routes = snapshot.packRoutes;
  if (map?.pack?.cells) map.pack.cells.routes = snapshot.packCellRoutes;
}

function refreshRiverMutationRollback(state, documentRef, routeIdentity, lockStoreIdentity) {
  restoreRiverRouteIdentity(state.map, routeIdentity);
  if (lockStoreIdentity) state.map.regenerationLocks = lockStoreIdentity;
  const retainedBinding = issueCurrentRetainedRenderBinding(state);
  state.renderer?.refreshObjectPickingIndexPreservingRoutes?.(retainedBinding);
  refreshRegeneratedLayers(state, documentRef, {
    derived: ["river-mesh", "river-width-stats", "cell-colors", "point-layers", "object-panels"],
    affected: systemAffected("rivers", collectionAffected(OBJECT_KIND.RIVER, state.map.rivers?.rivers)),
    picking: "rivers"
  });
  state.options = state.map.options;
}

function createRiverRegenerationHistoryCommand({beforeDomain, afterDomain, label, effects, result}) {
  let initialApply = true;
  return {
    label: String(label || "受约束重生成 rivers"),
    domain: "river-regeneration",
    effects,
    apply(context) {
      if (initialApply) {
        initialApply = false;
        return;
      }
      restoreRiverBuildDomain(context.map, afterDomain);
    },
    revert(context) {
      restoreRiverBuildDomain(context.map, beforeDomain);
    },
    getResult() {
      return result;
    }
  };
}

function regenerateMapAttributeCoreViaApi(state, documentRef, kind, options = {}) {
  assertMapAvailable(state);
  const targetKind = normalizeApiRegenerationKind(kind);
  const before = regenerationApiSummary(state.map);
  const scope = normalizeRegenerationScope(state.map, targetKind, options);
  const result = regenerateMapAttribute(state, targetKind, documentRef, {
    ...scope,
    constraintBundle: options.constraintBundle || null
  });
  updateRegenerationSection(documentRef, result);
  updateEditingInteractionLock(state, documentRef);
  return {
    kind: targetKind,
    action: result.action || targetKind,
    executed: Boolean(result.executed),
    status: result.status || "",
    constraint: result.constraint || "",
    details: result.details || null,
    before,
    after: regenerationApiSummary(state.map),
    staleSystems: [...(state.map?.metadata?.derivedStale?.systems || [])],
    history: state.editHistory.getStats(),
    effects: ["map-derived", "renderer", "runtime-panel", "object-panels", "object-index"]
  };
}

function refreshMapMutationRollback(state, documentRef) {
  state.options = state.map.options;
  syncGenerationInputs(documentRef, state.options);
  const binding = issueCurrentRetainedRenderBinding(state, {refreshesSurface: true});
  state.renderer?.refreshObjectPickingIndex?.(binding);
  const effects = {effects: REGENERATION_TRANSACTION_EFFECTS};
  state.selectionStore.batch(() => {
    reconcilePersistentObjectHighlights(state, documentRef, {refreshUi: false});
    refreshAfterEdit(state, effects, binding);
  });
  refreshPanelsForEdit(state, effects);
  updateHeightPanel(state);
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
}

async function applyGridTopologyViaApi(state, documentRef, {document = null, options = {}, context = null} = {}) {
  assertMapAvailable(state);
  const action = document ? GRID_TOPOLOGY_WORKER_ACTION.APPLY_WRITE : GRID_TOPOLOGY_WORKER_ACTION.REFINE;
  if (!document) {
    const inspection = inspectGridRefinement(state.map, state.mapRevision, options);
    if (inspection.noOp) {
      assertGridRefinementAuthorized(inspection, options);
      return {
        executed: false,
        action: "grid.refine",
        reason: inspection.reason,
        source: inspection.source,
        target: inspection.target,
        inspectionToken: inspection.inspectionToken,
        history: state.editHistory.getStats(),
        binding: state.mapRevision.getSnapshot()
      };
    }
  }
  const sourceMap = state.map;
  let expectedTarget = null;
  const result = await executeWorkerMapMutation(state, documentRef, {
    task: GRID_TOPOLOGY_WORKER_TASK,
    targetKind: "grid-topology",
    userLabel: document ? "受控网格结构" : "网格拓扑",
    payload: {action, document, options},
    createBinding: createGridTopologyWorkerBinding,
    includeBindingInPayload: true,
    renderLayers: [...RENDER_PREPARATION_LAYERS],
    effects: {
      render: "draw",
      selection: "refresh",
      runtimeStats: true,
      pickPanel: true,
      derived: ["render-mesh", "terrain-caches", "political-boundaries", "line-layers", "point-layers", "labels", "object-index", "object-panels"]
    },
    assertOutput: ({binding, renderBinding, output}) => assertGridTopologyWorkerOutputCurrent(state, sourceMap, binding, renderBinding, action, output, context),
    createCommand: ({output, result: workerResult, effects}) => {
      expectedTarget = workerResult.target;
      return createMapReplacementCommand({
        replacementMap: output.replacementMap,
        label: document ? "写入受控网格结构" : `细分网格至 ${workerResult.target.cells} cells`,
        historyDomain: "grid-topology",
        effects,
        result: workerResult,
        afterSwap: currentMap => {
          state.options = currentMap.options;
        }
      });
    },
    assertCommitted: (_phase, committedBinding) => {
      if (!expectedTarget) {
        const error = new Error("网格拓扑提交缺少 Worker 目标");
        error.code = "grid-worker-commit-invalid";
        throw error;
      }
      primeGridStructureFingerprint(state.map.grid, committedBinding, expectedTarget.fingerprint);
      if (state.map.grid.points.length !== Number(expectedTarget.cells)
        || cachedGridStructureFingerprint(state.map.grid, committedBinding) !== expectedTarget.fingerprint) {
        const error = new Error("网格拓扑提交结果与 Worker 目标不一致");
        error.code = "grid-worker-commit-invalid";
        throw error;
      }
    },
    afterUiRefresh: async ({committedBinding}) => {
      state.options = state.map.options;
      syncGenerationInputs(documentRef, state.options);
      await refreshRuntimeAfterMapLoadAsync(state, documentRef, {
        operation: context,
        isCurrent: () => state.map === sourceMap && validateRegenerationWorkerBinding(state, committedBinding)
      });
    }
  }, context);
  return {...result, binding: state.mapRevision.getSnapshot()};
}

function createGridTopologyWorkerBinding(state, operation = null) {
  const binding = createRegenerationWorkerBinding(state, operation);
  return {
    ...binding,
    sourceFingerprint: cachedGridStructureFingerprint(state.map.grid, binding),
    lockFingerprint: fingerprintGridTopologyLocks(state.map)
  };
}

function assertGridTopologyWorkerOutputCurrent(state, sourceMap, binding, renderBinding, action, output, operation = null) {
  validateFoundationWorkerOutput({task: GRID_TOPOLOGY_WORKER_TASK, binding, renderBinding, output});
  if (state.map !== sourceMap
    || !sameRegenerationWorkerBinding(binding, createRegenerationWorkerBinding(state, operation))
    || binding.sourceFingerprint !== cachedGridStructureFingerprint(sourceMap.grid, binding)
    || binding.lockFingerprint !== fingerprintGridTopologyLocks(sourceMap)) {
    const error = new Error("网格准备结果已被新的地图状态取代");
    error.code = "operation_obsolete";
    throw error;
  }
  const shapeValid = output?.kind === "grid-topology-worker-result"
    && output.action === action
    && typeof output.executed === "boolean"
    && (output.executed
      ? Boolean(output.replacementMap && output.preparedRender && output.result)
      : output.replacementMap === null && output.preparedRender === null);
  if (!shapeValid) {
    const error = new Error("网格准备结果结构无效");
    error.code = "grid-worker-result-invalid";
    throw error;
  }
}

function normalizeApiRegenerationKind(kind) {
  const value = String(kind || "").trim().toLowerCase();
  if (["feature", "features", "shore", "shoreline"].includes(value)) return "features";
  if (["route", "routes", "road", "roads"].includes(value)) return "routes";
  if (["river", "rivers", "hydro", "hydrology"].includes(value)) return "rivers";
  if (["city", "cities", "settlement", "settlements", "burg", "burgs"].includes(value)) return "cities";
  if (["state", "states", "country", "countries", "nation", "nations"].includes(value)) return "states";
  if (["province", "provinces"].includes(value)) return "provinces";
  if (["marker", "markers", "resource", "resources"].includes(value)) return "markers";
  if (["diplomacy", "diplomatic", "relations"].includes(value)) return "diplomacy";
  if (["religion", "religions"].includes(value)) return "religions";
  if (["military", "army", "armies"].includes(value)) return "military";
  if (["zone", "zones", "region-event", "region-events"].includes(value)) return "zones";
  if (["ocean-current", "ocean-currents", "current", "currents"].includes(value)) return "ocean-current";
  throw new Error("受约束重算类型必须是 features / routes / rivers / cities / states / provinces / markers / diplomacy / religions / military / zones / ocean-current");
}

function normalizeRegenerationScope(map, kind, options = {}) {
  const rawScope = typeof options?.scope === "object" ? options.scope?.kind : options?.scope ?? options?.regenerationScope;
  const scopeKind = String(rawScope || "all").trim().toLowerCase();
  if (scopeKind === "all") return {kind: "all"};
  if (!["provinces", "cities"].includes(kind)) throw new Error(`${kind} 暂不支持局部重设`);
  if (kind === "provinces" && scopeKind !== "state") throw new Error("省份只能按全图或国家范围重设");
  if (kind === "cities" && !["state", "province"].includes(scopeKind)) throw new Error("城镇只能按全图、国家或省份范围重设");

  const objectScope = typeof options?.scope === "object" ? options.scope : null;
  const id = Number(scopeKind === "state"
    ? options?.stateId ?? objectScope?.id ?? options?.id
    : options?.provinceId ?? objectScope?.id ?? options?.id);
  if (!Number.isInteger(id) || id <= 0) throw new Error(`按${scopeKind === "state" ? "国家" : "省份"}重设时必须指定有效编号`);
  const collection = scopeKind === "state" ? map?.politics?.states : map?.politics?.provinces;
  const record = collection?.[id];
  if (!record || record.removed || Number(record.i ?? record.id) !== id) {
    throw new Error(`${scopeKind === "state" ? "国家" : "省份"} #${id} 不存在或已移除`);
  }
  return {kind: scopeKind, id};
}

function regenerationScopeLabel(map, scope) {
  if (scope.kind === "all") return "全图";
  const collection = scope.kind === "state" ? map?.politics?.states : map?.politics?.provinces;
  const record = collection?.[scope.id];
  return `“${record?.fullName || record?.name || `${scope.kind === "state" ? "国家" : "省份"} #${scope.id}`}”`;
}

function regenerationScopeLog(scope) {
  return scope.kind === "all" ? "all" : `${scope.kind}:${scope.id}`;
}

function regenerationApiSummary(map) {
  return {
    checksum: map?.metadata?.checksum || map?.summary?.checksum || "",
    states: countPoliticalItems(map?.politics?.states || []),
    provinces: countPoliticalItems(map?.politics?.provinces || []),
    cities: map?.settlements?.cities?.filter(city => city && !city.removed).length || 0,
    routes: map?.settlements?.routes?.filter(Boolean).length || 0,
    rivers: map?.rivers?.rivers?.filter(Boolean).length || 0,
    markers: map?.markers?.markers?.filter(Boolean).length || 0,
    resourceMarkers: Number(map?.markers?.metadata?.resourceMarkers) || 0,
    religions: Number(map?.society?.metadata?.religions) || 0,
    militaryRegiments: Number(map?.military?.metadata?.regiments) || 0,
    militaryFronts: Number(map?.military?.metadata?.fronts) || map?.military?.fronts?.length || 0,
    militaryCampaigns: Number(map?.military?.metadata?.campaigns) || map?.military?.campaigns?.length || 0,
    zones: Number(map?.zones?.metadata?.zones) || 0,
    economyDeals: Number(map?.economy?.metadata?.deals) || 0,
    diplomacyPairs: Number(map?.diplomacy?.metadata?.pairs) || 0,
    diplomacyEnemies: Number(map?.diplomacy?.metadata?.enemies) || 0
  };
}

function mergeLockedPoliticalProvinces(map, lockedStates, lockedProvinces) {
  const byId = new Map();
  for (const province of lockedProvinces || []) {
    const id = Number(province?.i ?? province?.id);
    if (Number.isInteger(id) && id > 0) byId.set(id, JSON.parse(JSON.stringify(province)));
  }
  for (const state of lockedStates || []) {
    for (const provinceId of state?.provinces || []) {
      const id = Number(provinceId);
      const province = map?.politics?.provinces?.[id] || map?.pack?.provinces?.[id];
      if (Number.isInteger(id) && id > 0 && province && !province.removed && !byId.has(id)) {
        byId.set(id, JSON.parse(JSON.stringify(province)));
      }
    }
  }
  return [...byId.values()];
}

function mergeLockedPoliticalCities(map, lockedStates, lockedProvinces, lockedCities) {
  const byId = new Map();
  for (const city of lockedCities || []) {
    if (city?.id !== undefined) byId.set(String(city.id), JSON.parse(JSON.stringify(city)));
  }
  const stateIds = new Set((lockedStates || []).map(state => Number(state?.i ?? state?.id)).filter(Number.isInteger));
  const provinceIds = new Set((lockedProvinces || []).map(province => Number(province?.i ?? province?.id)).filter(Number.isInteger));
  for (const city of map?.settlements?.cities || []) {
    if (!city || city.removed || city.id === undefined) continue;
    const packCell = Number(city.packCell);
    const stateId = Number.isInteger(packCell) ? Number(map?.pack?.cells?.state?.[packCell]) : Number(city.state);
    const provinceId = Number.isInteger(packCell) ? Number(map?.pack?.cells?.province?.[packCell]) : Number(city.province);
    if ((stateIds.has(stateId) || provinceIds.has(provinceId)) && !byId.has(String(city.id))) {
      byId.set(String(city.id), JSON.parse(JSON.stringify(city)));
    }
  }
  return [...byId.values()];
}

function regenerateStates(state, documentRef, options = {}) {
  const map = state.map;
  const constraintBundle = options.constraintBundle;
  const currentStates = (map.politics?.states || []).filter(item => item?.i && !item.removed);
  if (currentStates.length && allRegenerationObjectsLocked(map, OBJECT_KIND.STATE, currentStates)) {
    return regenerationResult("states", "未执行", "当前国家已全部锁定，未推进扰动序号。");
  }
  const capturedStateLocks = constraintBundle
    ? {snapshots: constraintBundle.lockedStates}
    : captureLockedRegenerationObjects(map, OBJECT_KIND.STATE);
  const stateLocks = constraintBundle
    ? {snapshots: mergeLockedEconomicStates(map, capturedStateLocks.snapshots, constraintBundle)}
    : capturedStateLocks;
  const provinceLocks = constraintBundle
    ? {snapshots: constraintBundle.lockedProvinces}
    : captureLockedRegenerationObjects(map, OBJECT_KIND.PROVINCE);
  const lockedPoliticalProvinces = mergeLockedPoliticalProvinces(map, stateLocks.snapshots, provinceLocks.snapshots);
  const capturedCityLocks = constraintBundle
    ? {snapshots: constraintBundle.lockedCities}
    : captureLockedRegenerationObjects(map, OBJECT_KIND.CITY);
  const cityLocks = constraintBundle
    ? {snapshots: mergeLockedEconomicCities(map, capturedCityLocks.snapshots, constraintBundle)}
    : capturedCityLocks;
  const lockedPoliticalCities = mergeLockedPoliticalCities(map, stateLocks.snapshots, lockedPoliticalProvinces, cityLocks.snapshots);
  const routeLocks = constraintBundle
    ? {snapshots: constraintBundle.lockedRoutes}
    : captureLockedRegenerationObjects(map, OBJECT_KIND.ROUTE);
  const beforeStates = map.politics?.metadata?.states || 0;
  const beforeProvinces = map.politics?.metadata?.provinces || 0;
  const beforeRoutes = map.settlements?.routes?.length || 0;
  const previousSalt = captureRegenerationSalt(map, "states");
  let stateSalt;
  let result;
  try {
    stateSalt = nextRegenerationSalt(map, "states");
    result = regeneratePackStatesAndProvinces(map.grid, map.society, {
      ...map.options,
      namebases: map.namebases,
      lockedStates: stateLocks.snapshots,
      lockedProvinces: lockedPoliticalProvinces,
      lockedFeatures: constraintBundle?.lockedFeatures || [],
      lockedCities: lockedPoliticalCities,
      lockedRoutes: routeLocks.snapshots,
      reassessProvincialCapitals: true,
      repairInconsistentProvincialCapitals: true
    }, map.pack, map.settlements, {salt: stateSalt});
    if (!result) {
      restoreRegenerationSalt(map, previousSalt);
      return regenerationResult("states", "未执行", "当前地图缺少可用城镇或 pack 语义图，无法重选首都并扩张国家。");
    }
    applyPoliticsRegenerationResult(map, result);
    finalizeSettlements(map.grid, map.features, map.politics, map.settlements, map.pack, {
      ...map.options,
      namebases: map.namebases,
      pruneNeutralSettlements: true,
      routeRegenerationSalt: stateSalt,
      lockedStates: stateLocks.snapshots,
      lockedProvinces: lockedPoliticalProvinces,
      lockedFeatures: constraintBundle?.lockedFeatures || [],
      lockedCities: lockedPoliticalCities,
      lockedRoutes: routeLocks.snapshots,
      reassessProvincialCapitals: true,
      repairInconsistentProvincialCapitals: true
    });
    if (constraintBundle) constraintBundle.assertDomain(map, "states-provinces", "politics-settlements");
    else {
      assertLockedRegenerationSnapshots(map, stateLocks);
      assertLockedRegenerationSnapshots(map, provinceLocks);
      assertLockedRegenerationSnapshots(map, cityLocks);
      assertLockedRegenerationSnapshots(map, routeLocks);
    }
  } catch (error) {
    restoreRegenerationSalt(map, previousSalt);
    throw error;
  }
  markDerivedFresh(map, ["states", "provinces", "cities"]);
  markDerivedStale(map, ["religions", "markers", "zones", "military", "economy", "diplomacy"]);
  refreshGenerationSummary(map);
  appendGenerationLog(map, `regenerate states: salt=${stateSalt}, states=${map.politics.metadata.states}, provinces=${map.politics.metadata.provinces}, routes=${map.settlements.metadata.routes}, ${riverBoundaryLog(result.riverBoundaries)}, stale=${map.metadata.derivedStale?.systems?.join(",") || "none"}`);

  refreshRegeneratedLayers(state, documentRef, {
    derived: ["cell-colors", "political-boundaries", "point-layers", "labels", "route-mesh", "object-panels", "object-index"],
    affected: systemAffected("states", [
      ...collectionAffected(OBJECT_KIND.STATE, map.politics?.states, {includeZero: false}),
      ...collectionAffected(OBJECT_KIND.PROVINCE, map.politics?.provinces, {includeZero: false}),
      ...collectionAffected(OBJECT_KIND.CITY, map.settlements?.cities),
      ...collectionAffected(OBJECT_KIND.ROUTE, map.settlements?.routes)
    ])
  });

  return regenerationResult(
    "states",
    `国家已重选首都并按当前文化、人口和地形约束重算（扰动 #${stateSalt}）：${beforeStates} -> ${map.politics.metadata.states}；省份 ${beforeProvinces} -> ${map.politics.metadata.provinces}；道路 ${beforeRoutes} -> ${map.settlements.metadata.routes}`,
    "已刷新国家/省份归属、城市政区、路线、标签、边界和对象索引；宗教、标记、区域、军事、经济已标记为待派生。",
    {riverBoundaries: result.riverBoundaries}
  );
}

function mergeLockedEconomicStates(map, lockedStates = [], constraintBundle = null) {
  const byId = new Map((lockedStates || []).map(state => [Number(state?.i ?? state?.id), state]));
  const marketById = new Map((map?.pack?.markets || []).filter(Boolean).map(market => [Number(market.i ?? market.id), market]));
  const addState = stateId => {
    const id = Number(stateId);
    const state = map?.politics?.states?.[id] || map?.pack?.states?.[id];
    if (Number.isInteger(id) && id > 0 && state && !byId.has(id)) byId.set(id, structuredClone(state));
  };
  for (const market of constraintBundle?.lockedMarkets || []) addState(market?.state);
  for (const deal of constraintBundle?.lockedDeals || []) {
    for (const [type, value] of [[deal?.sellerType, deal?.seller], [deal?.buyerType, deal?.buyer]]) {
      if (type === "market") addState(marketById.get(Number(value))?.state);
      if (type === "burg") addState(map?.pack?.burgs?.[Number(value)]?.state);
    }
  }
  for (const relation of constraintBundle?.lockedDiplomacyRelations || []) {
    addState(relation?.leftId);
    addState(relation?.rightId);
  }
  for (const regiment of constraintBundle?.lockedMilitaryRegiments || []) addState(regiment?.stateId);
  return [...byId.values()];
}

function mergeLockedEconomicCities(map, lockedCities = [], constraintBundle = null) {
  const byId = new Map((lockedCities || []).map(city => [String(city?.id ?? city?.i), city]));
  const burgIds = new Set();
  const marketById = new Map((map?.pack?.markets || []).filter(Boolean).map(market => [Number(market.i ?? market.id), market]));
  for (const market of constraintBundle?.lockedMarkets || []) {
    const burgId = Number(market?.centerBurgId);
    if (Number.isInteger(burgId) && burgId > 0) burgIds.add(burgId);
  }
  for (const deal of constraintBundle?.lockedDeals || []) {
    for (const [type, value] of [[deal?.sellerType, deal?.seller], [deal?.buyerType, deal?.buyer]]) {
      const burgId = type === "burg"
        ? Number(value)
        : type === "market"
          ? Number(marketById.get(Number(value))?.centerBurgId)
          : 0;
      if (Number.isInteger(burgId) && burgId > 0) burgIds.add(burgId);
    }
  }
  for (const city of map?.settlements?.cities || []) {
    if (!city || city.removed || !burgIds.has(Number(city.burgId))) continue;
    const id = String(city.id ?? city.i);
    if (!byId.has(id)) byId.set(id, structuredClone(city));
  }
  return [...byId.values()];
}

function regenerateProvinces(state, documentRef, scope = {kind: "all"}) {
  const map = state.map;
  const constraintBundle = scope.constraintBundle || null;
  const targetProvinces = (map.politics?.provinces || []).filter(province =>
    province?.i && !province.removed && (scope.kind === "all" || Number(province.state) === scope.id)
  );
  if (targetProvinces.length && allRegenerationObjectsLocked(map, OBJECT_KIND.PROVINCE, targetProvinces)) {
    return regenerationResult("provinces", "未执行", `${regenerationScopeLabel(map, scope)}省份已全部锁定，未推进扰动序号。`);
  }
  const provinceLocks = constraintBundle
    ? {snapshots: constraintBundle.lockedProvinces}
    : captureLockedRegenerationObjects(map, OBJECT_KIND.PROVINCE);
  const cityLocks = constraintBundle
    ? {snapshots: constraintBundle.lockedCities}
    : captureLockedRegenerationObjects(map, OBJECT_KIND.CITY);
  const lockedPoliticalCities = mergeLockedPoliticalCities(map, [], provinceLocks.snapshots, cityLocks.snapshots);
  const routeLocks = constraintBundle
    ? {snapshots: constraintBundle.lockedRoutes}
    : captureLockedRegenerationObjects(map, OBJECT_KIND.ROUTE);
  const beforeProvinces = map.politics?.metadata?.provinces || 0;
  const beforeRoutes = map.settlements?.routes?.length || 0;
  const previousSalt = captureRegenerationSalt(map, "provinces");
  let provinceSalt;
  let result;
  try {
    provinceSalt = nextRegenerationSalt(map, "provinces");
    result = scope.kind === "state"
      ? withScopedProvinceRegenerationOptions(map, {
        lockedProvinces: provinceLocks.snapshots,
        lockedCities: cityLocks.snapshots
      }, () => regenerateProvincesForStates(map, [scope.id]))
      : regeneratePackProvincesWithinStates(map.grid, map.society, {
        ...map.options,
        namebases: map.namebases,
        lockedProvinces: provinceLocks.snapshots,
        lockedCities: cityLocks.snapshots
      }, map.pack, {salt: provinceSalt});
    if (!result) {
      restoreRegenerationSalt(map, previousSalt);
      return regenerationResult("provinces", "未执行", "当前地图缺少可用国家或 pack 语义图，无法在国家内重建省份。");
    }
    if (scope.kind === "all") applyPoliticsRegenerationResult(map, result);
    finalizeSettlements(map.grid, map.features, map.politics, map.settlements, map.pack, {
      ...map.options,
      namebases: map.namebases,
      routeRegenerationSalt: provinceSalt,
      lockedProvinces: provinceLocks.snapshots,
      lockedFeatures: constraintBundle?.lockedFeatures || [],
      lockedCities: lockedPoliticalCities,
      lockedRoutes: routeLocks.snapshots,
      settlementScope: scope.kind === "state" ? {kind: "state", id: scope.id} : null,
      reassessProvincialCapitals: true,
      repairInconsistentProvincialCapitals: true
    });
    if (constraintBundle) constraintBundle.assertDomain(map, "states-provinces", "province-settlements");
    else {
      assertLockedRegenerationSnapshots(map, provinceLocks);
      assertLockedRegenerationSnapshots(map, cityLocks);
      assertLockedRegenerationSnapshots(map, routeLocks);
    }
  } catch (error) {
    restoreRegenerationSalt(map, previousSalt);
    throw error;
  }
  markDerivedFresh(map, ["provinces", "cities"]);
  markDerivedStale(map, ["markers", "zones", "military", "economy", "diplomacy"]);
  refreshGenerationSummary(map);
  appendGenerationLog(map, `regenerate provinces: scope=${regenerationScopeLog(scope)}, salt=${provinceSalt}, provinces=${map.politics.metadata.provinces}, routes=${map.settlements.metadata.routes}, ${riverBoundaryLog(result.riverBoundaries)}, stale=${map.metadata.derivedStale?.systems?.join(",") || "none"}`);

  refreshRegeneratedLayers(state, documentRef, {
    derived: ["cell-colors", "political-boundaries", "point-layers", "labels", "route-mesh", "object-panels", "object-index"],
    affected: systemAffected("provinces", [
      ...collectionAffected(OBJECT_KIND.PROVINCE, map.politics?.provinces, {includeZero: false}),
      ...collectionAffected(OBJECT_KIND.CITY, map.settlements?.cities),
      ...collectionAffected(OBJECT_KIND.ROUTE, map.settlements?.routes)
    ])
  });

  return regenerationResult(
    "provinces",
    `省份已在${regenerationScopeLabel(map, scope)}内重算（扰动 #${provinceSalt}）：${beforeProvinces} -> ${map.politics.metadata.provinces}；道路 ${beforeRoutes} -> ${map.settlements.metadata.routes}`,
    "已刷新省份归属、省会/城市省份、路线、标签、边界和对象索引；标记、区域、军事、经济已标记为待派生。",
    {riverBoundaries: result.riverBoundaries}
  );
}

function regenerateRoutes(state, documentRef, options = {}) {
  const map = state.map;
  const currentRoutes = map.settlements?.routes || [];
  if (currentRoutes.length && allRegenerationObjectsLocked(map, OBJECT_KIND.ROUTE, currentRoutes)) {
    return regenerationResult("routes", "未执行", "当前道路已全部锁定，未推进扰动序号。");
  }
  const before = map.settlements?.routes?.length || 0;
  const previousSalt = captureRegenerationSalt(map, "routes");
  let routeSalt;
  let portTopology;
  try {
  const constraintBundle = options.constraintBundle;
  const routeLocks = constraintBundle ? {snapshots: constraintBundle.lockedRoutes} : captureLockedRegenerationObjects(map, OBJECT_KIND.ROUTE);
  const cityLocks = constraintBundle ? {snapshots: constraintBundle.lockedCities} : captureLockedRegenerationObjects(map, OBJECT_KIND.CITY);
    reconcileSettlementCellIdentity(map);
    portTopology = reconcileSettlementPortTopology(map, {mode: "routes", preserveProtected: true});
    routeSalt = nextRegenerationSalt(map, "routes");
    finalizeSettlements(map.grid, map.features, map.politics, map.settlements, map.pack, {
      ...map.options,
      routeRegenerationSalt: routeSalt,
      lockedStates: constraintBundle?.lockedStates || [],
      lockedProvinces: constraintBundle?.lockedProvinces || [],
      lockedFeatures: constraintBundle?.lockedFeatures || [],
      lockedCities: cityLocks.snapshots,
      lockedRoutes: routeLocks.snapshots
    });
    if (constraintBundle) constraintBundle.assertDomain(map, "world", "routes-finalize");
    else {
      assertLockedRegenerationSnapshots(map, routeLocks);
      assertLockedRegenerationSnapshots(map, cityLocks);
    }
  } catch (error) {
    restoreRegenerationSalt(map, previousSalt);
    throw error;
  }
  const after = map.settlements?.routes?.length || 0;
  markDerivedFresh(map, ["routes"]);
  refreshGenerationSummary(map);
  appendGenerationLog(map, `regenerate routes: salt=${routeSalt}, routes=${map.settlements.metadata.routes}, segments=${map.settlements.metadata.routeSegments}, ports-moved=${portTopology?.moved || 0}, ports-cleared=${portTopology?.cleared || 0}`);
  refreshRegeneratedLayers(state, documentRef, {
    derived: ["route-mesh", "object-panels", "object-index"],
    affected: systemAffected("routes", collectionAffected(OBJECT_KIND.ROUTE, map.settlements?.routes))
  });
  return regenerationResult(
    "routes",
    `道路已按当前国家、城镇、港口和陆海约束重算（扰动 #${routeSalt}）：${before} -> ${after}`,
    `港口拓扑迁移 ${portTopology?.moved || 0}、清除 ${portTopology?.cleared || 0}、保守跳过 ${portTopology?.skipped || 0}；陆路仍通过 pack 邻接寻路并避开水域，海路只连接同水体港口。`
  );
}

function regenerateRivers(state, documentRef, options = {}) {
  const map = state.map;
  const constraintBundle = options.constraintBundle;
  const currentRivers = map.rivers?.rivers || [];
  if (currentRivers.length && allRegenerationObjectsLocked(map, OBJECT_KIND.RIVER, currentRivers)) {
    return regenerationResult("rivers", "未执行", "当前河流已全部锁定，未推进扰动序号。");
  }
  const riverLocks = constraintBundle
    ? {snapshots: constraintBundle.lockedRivers, ids: new Set(constraintBundle.ids(OBJECT_KIND.RIVER))}
    : captureLockedRegenerationObjects(map, OBJECT_KIND.RIVER);
  const beforeRivers = map.rivers?.rivers?.length || 0;
  const previousSalt = captureRegenerationSalt(map, "rivers");
  const previousRiverDomain = captureRiverBuildDomain(map);
  let riverOptions;
  try {
    riverOptions = {
      ...map.options,
      namebases: map.namebases,
      riverRegenerationSalt: nextRegenerationSalt(map, "rivers"),
      lockedRivers: riverLocks.snapshots
    };
    const nextRivers = buildRivers(map.grid, map.features, map.pack, riverOptions);
    renameHydronymsByCulture(nextRivers, map.pack, {
      ...riverOptions,
      frozenRiverIds: [...riverLocks.ids].map(Number)
    });
    map.rivers = nextRivers;

    const biomes = defineBiomesAndPopulation(map.grid, map.pack, map.options);
    map.climate.biomes = biomes.biomes;
    map.climate.metadata.biomeCounts = biomes.metadata.biomeCounts;

    if (constraintBundle) {
      constraintBundle.assertDomain(map, "rivers", "river-build");
    } else {
      assertLockedRegenerationSnapshots(map, riverLocks);
    }
  } catch (error) {
    restoreRiverBuildDomain(map, previousRiverDomain);
    restoreRegenerationSalt(map, previousSalt);
    error.riverRegenerationRestored = true;
    throw error;
  }
  markDerivedFresh(map, ["rivers", "biomes"]);
  markDerivedStale(map, ["routes", "cities", "provinces", "states", "religions", "markers", "zones", "military", "diplomacy"]);
  refreshGenerationSummary(map);
  appendGenerationLog(map, `regenerate rivers: salt=${riverOptions.riverRegenerationSalt}, rivers=${map.rivers.metadata.rivers}, stale=${map.metadata.derivedStale.systems.join(",")}`);

  refreshRegeneratedLayers(state, documentRef, {
    derived: ["river-mesh", "river-width-stats", "cell-colors", "point-layers", "object-panels"],
    affected: systemAffected("rivers", collectionAffected(OBJECT_KIND.RIVER, map.rivers?.rivers)),
    picking: "rivers"
  });

  return regenerationResult(
    "rivers",
    `河流已按当前高度、降水和湖泊约束重算（扰动 #${riverOptions.riverRegenerationSalt}）：${beforeRivers} -> ${map.rivers.metadata.rivers}`,
    "已刷新水文通量、生物群系/人口评分、河流 mesh 和对象索引；道路及其它下游系统已标记为待派生，不会自动重算。"
  );
}

function captureRiverBuildDomain(map) {
  return {
    fields: [
      captureObjectProperty(map, "rivers"),
      captureObjectProperty(map.pack, "rivers"),
      ...["fl", "r", "conf", "biome", "s", "pop", "good", "goodSupply", "goodSource", "suitabilityBase", "suitabilityOverride"]
        .map(key => captureObjectProperty(map.pack?.cells, key)),
      ...["biome", "s", "pop"].map(key => captureObjectProperty(map.grid?.cells, key)),
      captureObjectProperty(map.pack, "goods"),
      captureObjectProperty(map.pack?.metadata, "rankCellsInputs"),
      captureObjectProperty(map.pack?.metadata, "resourceGoods"),
      captureObjectProperty(map.climate, "biomes"),
      captureObjectProperty(map.climate?.metadata, "biomeCounts"),
      captureObjectProperty(map, "summary"),
      ...[map.military, map.zones, map.markers, map.economy, map.diplomacy]
        .map(system => captureObjectProperty(system?.metadata, "stale"))
    ],
    metadata: map.metadata,
    metadataValue: structuredClone(map.metadata),
    generationLogExists: Object.prototype.hasOwnProperty.call(map, "generationLog"),
    generationLogValue: structuredClone(map.generationLog),
    packFeatures: map.pack?.features,
    featureValues: (map.pack?.features || []).map(feature => feature && typeof feature === "object" ? structuredClone(feature) : feature)
  };
}

function restoreRiverBuildDomain(map, snapshot) {
  for (const field of snapshot.fields) restoreObjectProperty(field);
  restoreObjectValue(snapshot.metadata, snapshot.metadataValue);
  if (snapshot.generationLogExists) map.generationLog = structuredClone(snapshot.generationLogValue);
  else delete map.generationLog;
  if (map.pack) map.pack.features = snapshot.packFeatures;
  for (let index = 0; index < (snapshot.packFeatures?.length || 0); index++) {
    restoreObjectValue(snapshot.packFeatures[index], snapshot.featureValues[index]);
  }
}

function captureObjectProperty(owner, key) {
  return {owner, key, exists: Boolean(owner && Object.prototype.hasOwnProperty.call(owner, key)), value: owner?.[key]};
}

function restoreObjectProperty({owner, key, exists, value}) {
  if (!owner) return;
  if (exists) owner[key] = value;
  else delete owner[key];
}

function restoreObjectValue(target, value) {
  if (!target || typeof target !== "object" || !value || typeof value !== "object") return;
  for (const key of Object.keys(target)) delete target[key];
  Object.assign(target, structuredClone(value));
}

function regenerateCities(state, documentRef, scope = {kind: "all"}, preserved) {
  const map = state.map;
  const constraintBundle = scope.constraintBundle || null;
  const settlementScope = scope.kind === "all" ? null : {kind: scope.kind, id: scope.id};
  const targetCities = (map.settlements?.cities || []).filter(city =>
    city && !city.removed && settlementScopeContainsCity(map.pack, settlementScope, city)
  );
  if (targetCities.length && allRegenerationObjectsLocked(map, OBJECT_KIND.CITY, targetCities)) {
    return regenerationResult("cities", "未执行", `${regenerationScopeLabel(map, scope)}城镇已全部锁定，未推进扰动序号。`);
  }
  const cityLocks = constraintBundle
    ? {snapshots: constraintBundle.lockedCities}
    : captureLockedRegenerationObjects(map, OBJECT_KIND.CITY);
  const routeLocks = constraintBundle
    ? {snapshots: constraintBundle.lockedRoutes}
    : captureLockedRegenerationObjects(map, OBJECT_KIND.ROUTE);
  const scopedLockedIds = new Set(cityLocks.snapshots.map(city => Number(city.id)));
  const beforeCities = map.settlements?.cities?.filter(city => city && !city.removed).length || 0;
  const beforePorts = map.settlements?.cities?.filter(city => city?.port).length || 0;
  const beforeRoutes = map.settlements?.routes?.length || 0;
  const previousSalt = captureRegenerationSalt(map, "cities");
  let citySalt;
  let landCheck;
  const targetCityIds = settlementScope
    ? targetCities.filter(city => !scopedLockedIds.has(Number(city.id))).map(city => city.id)
    : null;
  try {
    citySalt = nextRegenerationSalt(map, "cities");
    regenerateSettlementsWithinPolitics(map.grid, map.features, map.politics, map.settlements, map.pack, {
      ...map.options,
      namebases: map.namebases,
      settlementRegenerationSalt: citySalt,
      routeRegenerationSalt: citySalt,
      settlementScope,
      cityEntriesForMerge: preserved?.cityEntriesForMerge,
      lockedStates: constraintBundle?.lockedStates || [],
      lockedProvinces: constraintBundle?.lockedProvinces || [],
      lockedFeatures: constraintBundle?.lockedFeatures || [],
      lockedCities: cityLocks.snapshots,
      lockedRoutes: routeLocks.snapshots,
      reassessProvincialCapitals: true,
      repairInconsistentProvincialCapitals: true
    });
    if (settlementScope) for (const city of preserved?.lockedCities || []) scopedLockedIds.add(Number(city.id));
    landCheck = assertRegeneratedCitiesOnLand(map, settlementScope, scopedLockedIds);
    if (constraintBundle) constraintBundle.assertDomain(map, "cities-routes", "settlement-routes");
    else {
      assertLockedRegenerationSnapshots(map, cityLocks);
      assertLockedRegenerationSnapshots(map, routeLocks);
    }
  } catch (error) {
    restoreRegenerationSalt(map, previousSalt);
    throw error;
  }
  clearGeneratedCityLabelHides(map, targetCityIds);
  markDerivedFresh(map, ["cities"]);
  markDerivedStale(map, ["provinces", "states", "religions", "markers", "zones", "military", "diplomacy"]);
  refreshGenerationSummary(map);
  appendGenerationLog(map, `regenerate settlements: scope=${regenerationScopeLog(scope)}, salt=${citySalt}, cities=${map.settlements.metadata.cities}, ports=${map.settlements.metadata.ports}, routes=${map.settlements.metadata.routes}, stale=${map.metadata.derivedStale?.systems?.join(",") || "none"}`);

  refreshRegeneratedLayers(state, documentRef, {
    derived: ["point-layers", "labels", "route-mesh", "object-panels", "object-index"],
    affected: systemAffected("cities", [
      ...collectionAffected(OBJECT_KIND.CITY, map.settlements?.cities),
      ...collectionAffected(OBJECT_KIND.ROUTE, map.settlements?.routes)
    ])
  });

  return regenerationResult(
    "cities",
    `${regenerationScopeLabel(map, scope)}城镇已从空结果按当前适居度、文化、政区、港口和间距约束重算（扰动 #${citySalt}）：${beforeCities} -> ${map.settlements.metadata.cities}；港口 ${beforePorts} -> ${map.settlements.metadata.ports}；道路 ${beforeRoutes} -> ${map.settlements.metadata.routes}`,
    "目标范围内只保留显式锁城镇；其它旧城镇、旧位置与旧行政锚点均未参与生成，国家首都和省会已在新城镇生成后重选，新生成城镇均落在陆地；范围外城镇不变。",
    {replacementMode: "from-empty", ...landCheck}
  );
}

function assertRegeneratedCitiesOnLand(map, settlementScope, lockedIds) {
  const checked = (map.settlements?.cities || []).filter(city => city && !city.removed
    && !lockedIds.has(Number(city.id))
    && settlementScopeContainsCity(map.pack, settlementScope, city));
  const marine = checked.filter(city => !(Number(map.pack?.cells?.h?.[city.packCell]) >= 20));
  if (marine.length) {
    const error = new Error(`城镇重算产生了 ${marine.length} 个水域落点，已拒绝提交`);
    error.code = "city_regeneration_water_anchor";
    throw error;
  }
  return {checkedCities: checked.length, marineCities: 0};
}

function regenerateReligions(state, documentRef, options = {}) {
  const map = state.map;
  const constraintBundle = options.constraintBundle;
  if (!map?.pack?.cells?.s || !map?.society || !map?.settlements) return regenerationResult("religions", "未执行", "当前地图缺少 pack 社会、文化或城镇数据，无法重新扩张宗教。");
  const activeReligions = (map.society?.religions || map.pack?.religions || []).filter(religion => religion?.i && !religion.removed);
  if (activeReligions.length && allRegenerationObjectsLocked(map, OBJECT_KIND.RELIGION, activeReligions)) {
    return regenerationResult("religions", "未执行", "当前宗教已全部锁定，未推进扰动序号。");
  }
  const religionLocks = constraintBundle
    ? {snapshots: constraintBundle.lockedReligions}
    : captureLockedRegenerationObjects(map, OBJECT_KIND.RELIGION);
  const cultureLocks = constraintBundle
    ? {snapshots: constraintBundle.lockedCultures}
    : captureLockedRegenerationObjects(map, OBJECT_KIND.CULTURE);
  const lockedProvinces = constraintBundle
    ? mergeLockedPoliticalProvinces(map, constraintBundle.lockedStates, constraintBundle.lockedProvinces)
    : [];
  const lockedCities = constraintBundle
    ? mergeLockedPoliticalCities(map, constraintBundle.lockedStates, lockedProvinces, constraintBundle.lockedCities)
    : [];
  const before = Number(map.society?.metadata?.religions) || 0;
  const previousSalt = captureRegenerationSalt(map, "religions");
  let salt;
  try {
    salt = nextRegenerationSalt(map, "religions");
    const seed = `${map.options?.seed || "map"}:regenerate-religions:${salt}`;
    finalizeSocietyReligions(map.grid, map.society, map.pack, createRandom(seed), map.settlements, {
      ...map.options,
      namebases: map.namebases,
      seed,
      lockedReligions: religionLocks.snapshots,
      lockedCultures: cultureLocks.snapshots,
      lockedStates: constraintBundle?.lockedStates || [],
      lockedProvinces,
      lockedCities
    });
    if (constraintBundle) {
      constraintBundle.assertDomain(map, "religions", "religion-finalize");
      constraintBundle.assertDomain(map, "cultures", "religion-culture-support");
    } else {
      assertLockedRegenerationSnapshots(map, religionLocks);
      assertLockedRegenerationSnapshots(map, cultureLocks);
    }
  } catch (error) {
    restoreRegenerationSalt(map, previousSalt);
    throw error;
  }
  markDerivedFresh(map, ["religions"]);
  markDerivedStale(map, ["diplomacy", "military", "zones"]);
  refreshGenerationSummary(map);
  appendGenerationLog(map, `regenerate religions: salt=${salt}, religions=${map.society.metadata.religions}`);
  refreshRegeneratedLayers(state, documentRef, {
    derived: ["cell-colors", "object-panels", "object-index"],
    affected: systemAffected("religions", collectionAffected(OBJECT_KIND.RELIGION, map.society?.religions, {includeZero: false}))
  });
  return regenerationResult("religions", `宗教已按当前文化、城镇和人口重新扩张（扰动 #${salt}）：${before} -> ${map.society.metadata.religions}`, "已刷新宗教归属、覆盖统计和对象索引；外交、军事和地区仍标记为待派生。");
}

function regenerateMilitary(state, documentRef, options = {}) {
  const map = state.map;
  const constraintBundle = options.constraintBundle;
  const validStates = (map?.pack?.states || []).filter(state => state?.i && !state.removed);
  if (!map?.pack?.cells?.i?.length || !validStates.length) return regenerationResult("military", "未执行", "当前地图缺少 pack cells 或有效国家数据，无法重建军事。");
  const currentRegiments = militaryRegiments(map);
  if (currentRegiments.length && allRegenerationObjectsLocked(map, OBJECT_KIND.MILITARY, currentRegiments)) {
    return regenerationResult("military", "未执行", "当前军团已全部锁定，未推进扰动序号。");
  }
  const lockCapture = constraintBundle
    ? {snapshots: constraintBundle.lockedMilitaryRegiments}
    : captureLockedRegenerationObjects(map, OBJECT_KIND.MILITARY);
  const before = militaryRegenerationCounts(map);
  const previousEvents = Number(map.military?.events?.length || 0);
  const previousSalt = captureRegenerationSalt(map, "military");
  let salt;
  let commandResult;
  try {
    salt = nextRegenerationSalt(map, "military");
    const seed = `${map.options?.seed || "map"}:regenerate-military:${salt}`;
    const command = createRegenerateMilitaryCommand({
      seed,
      preservedRegiments: lockCapture.snapshots,
      lockedStates: constraintBundle?.lockedStates || []
    });
    const execution = executeEditCommand(state, documentRef, command, {
      context: {map},
      refresh: () => {},
      refreshPanels: false
    });
    if (!execution.executed) {
      restoreRegenerationSalt(map, previousSalt);
      return regenerationResult("military", "未执行", "当前军事数据不存在或全部军团已锁定，未推进扰动序号。");
    }
    commandResult = command.getResult?.() || {};
    if (constraintBundle) constraintBundle.assertDomain(map, "military", "military-build");
    else assertLockedRegenerationSnapshots(map, lockCapture);
  } catch (error) {
    restoreRegenerationSalt(map, previousSalt);
    throw error;
  }
  const variation = commandResult.variation || compareMilitaryVariation(snapshotMilitaryVariation(map), snapshotMilitaryVariation(map));
  const attempts = Number(commandResult.attempts) || 1;
  markDerivedFresh(map, ["military"]);
  markDerivedStale(map, ["zones"]);
  refreshGenerationSummary(map);
  appendGenerationLog(map, `regenerate military: salt=${salt}, attempts=${attempts}, changed=${variation.changedRegiments}, regiments=${map.military.metadata.regiments}, troops=${map.military.metadata.troops}`);
  const affected = systemAffected("military", collectionAffected(OBJECT_KIND.MILITARY, militaryRegiments(map)));
  refreshRegeneratedLayers(state, documentRef, {
    derived: ["point-layers", "line-layers", "labels", "object-panels", "object-index"],
    affected
  });
  const after = militaryRegenerationCounts(map);
  return regenerationResult(
    "military",
    `军事已按当前国家、人口、经济和外交重算（扰动 #${salt}）：变化军团 ${variation.changedRegiments}；兵力 ${variation.troopChanges}；编成 ${variation.compositionChanges}；态势 ${variation.statusChanges}；驻地 ${variation.positionChanges}`,
    `军团 ${before.regiments} -> ${after.regiments}；战线 ${before.fronts} -> ${after.fronts}；战役 ${before.campaigns} -> ${after.campaigns}。已刷新军事图标、标签、战线和对象索引；地区仍标记为待派生。`,
    {
      regenerationSalt: salt,
      attempts,
      variation,
      before,
      after,
      preservedBattleEvents: Number(commandResult.preservedBattleEvents) || previousEvents,
      affected: {
        summary: state.lastEditRefresh?.affected || "none",
        count: state.lastEditRefresh?.affectedCount || affected.length,
        kinds: state.lastEditRefresh?.affectedKinds || []
      }
    }
  );
}

function militaryRegenerationCounts(map) {
  return {
    regiments: Number(map?.military?.metadata?.regiments) || militaryRegiments(map).length,
    fronts: Number(map?.military?.metadata?.fronts) || map?.military?.fronts?.length || 0,
    campaigns: Number(map?.military?.metadata?.campaigns) || map?.military?.campaigns?.length || 0
  };
}

function regenerateZones(state, documentRef, options = {}) {
  const map = state.map;
  const constraintBundle = options.constraintBundle;
  if (!map?.pack?.cells?.i?.length) return regenerationResult("zones", "未执行", "当前地图缺少 pack cells，无法重建地区。");
  const currentZones = map.zones?.zones || map.pack?.zones || [];
  if (currentZones.length > 0 && allRegenerationObjectsLocked(map, OBJECT_KIND.ZONE, currentZones)) {
    return regenerationResult("zones", "未执行", "当前地区已全部锁定，未推进扰动序号。");
  }
  const lockCapture = constraintBundle
    ? {snapshots: constraintBundle.lockedZones}
    : captureLockedRegenerationObjects(map, OBJECT_KIND.ZONE);
  const before = Number(map.zones?.metadata?.zones) || 0;
  const previousZones = map.zones;
  const previousPackZones = map.pack.zones;
  const previousSalt = captureRegenerationSalt(map, "zones");
  let salt;
  try {
    salt = nextRegenerationSalt(map, "zones");
    const seed = `${map.options?.seed || "map"}:regenerate-zones:${salt}`;
    map.zones = buildZones(map.pack, {...map.options, seed, preservedZones: lockCapture.snapshots});
    if (constraintBundle) constraintBundle.assertDomain(map, "zones", "zone-build");
    else assertLockedRegenerationSnapshots(map, lockCapture);
  } catch (error) {
    map.zones = previousZones;
    map.pack.zones = previousPackZones;
    restoreRegenerationSalt(map, previousSalt);
    throw error;
  }
  markDerivedFresh(map, ["zones"]);
  refreshGenerationSummary(map);
  appendGenerationLog(map, `regenerate zones: salt=${salt}, zones=${map.zones.metadata.zones}, cells=${map.zones.metadata.cells}`);
  refreshRegeneratedLayers(state, documentRef, {
    derived: ["cell-colors", "line-layers", "labels", "object-panels", "object-index"],
    affected: systemAffected("zones", collectionAffected(OBJECT_KIND.ZONE, map.zones?.zones))
  });
  return regenerationResult("zones", `地区已按当前战争、宗教、军事与地形上下文重算（扰动 #${salt}）：${before} -> ${map.zones.metadata.zones}`, "已刷新地区覆盖、名称、统计和对象索引。");
}

function regenerateMarkerResources(state, documentRef, {deferRefresh = false, constraintBundle = null} = {}) {
  const map = state.map;
  const resources = (map?.markers?.markers || []).filter(marker => marker?.category === "resource");
  if (!map?.pack?.cells?.i?.length
    || !Array.isArray(map?.markers?.markers)
    || resources.length > 0 && allRegenerationObjectsLocked(map, OBJECT_KIND.MARKER, resources)) {
    return regenerationResult("markers", "未执行", "当前资源点已全部锁定，未推进扰动序号。");
  }
  const beforeResources = map.markers?.metadata?.resourceMarkers || 0;
  const beforePotential = map.markers?.metadata?.resourcePotential || 0;
  const previousSalt = captureRegenerationSalt(map, "markers");
  const salt = nextRegenerationSalt(map, "markers");
  const command = createRegenerateResourceMarkersCommand({salt, constraintBundle});
  let executed;
  try {
    executed = deferRefresh
      ? executeDeferredMarkerRegeneration(state, command)
      : applyMarkerCollectionCommand(state, documentRef, command);
  } catch (error) {
    restoreRegenerationSalt(map, previousSalt);
    throw error;
  }
  if (!executed) {
    restoreRegenerationSalt(map, previousSalt);
    return regenerationResult("markers", "未执行", "当前地图缺少可用 pack 语义图或标记集合，无法重生成资源点。");
  }
  if (constraintBundle) constraintBundle.assertDomain(map, "markers-economy", "marker-economy");

  appendGenerationLog(map, `regenerate resources: salt=${salt}, resources=${map.markers.metadata.resourceMarkers}, resourcePotential=${map.markers.metadata.resourcePotential}, markerResourceDeals=${map.economy?.metadata?.resourceTrade?.markerResourceDeals || 0}`);
  return regenerationResult(
    "markers",
    `资源点已按当前地形、河流、生物群系、温度和降水约束重算（扰动 #${salt}）：${beforeResources} -> ${map.markers.metadata.resourceMarkers}；资源潜力 ${beforePotential} -> ${map.markers.metadata.resourcePotential}`,
    "已刷新资源 marker、正式货物来源、市场库存、交易、国家/省份资源潜力、点图层、对象索引和统计；军事与外交已标记为待派生。"
  );
}

function executeDeferredMarkerRegeneration(state, command) {
  const execution = executeEditCommand(state, null, command, {
    context: {map: state.map},
    refresh: () => {},
    refreshPanels: false,
    throwOnError: true
  });
  if (!execution.executed) return null;
  markDerivedFresh(state.map, ["markers", "economy"]);
  markDerivedStale(state.map, ["military", "diplomacy"]);
  refreshGenerationSummary(state.map);
  return execution.command;
}

function militaryRegiments(map) {
  return (map?.pack?.states || map?.politics?.states || []).flatMap(state => state?.military || []);
}

function regenerateDiplomacy(state, documentRef, options = {}) {
  const map = state.map;
  const constraintBundle = options.constraintBundle;
  const activeStates = (map?.pack?.states || map?.politics?.states || []).filter(item => item?.i && !item.removed);
  if (activeStates.length < 2) return regenerationResult("diplomacy", "未执行", "当前地图至少需要两个有效国家才能重生成外交。");
  const pairs = [];
  for (let left = 0; left < activeStates.length; left++) {
    for (let right = left + 1; right < activeStates.length; right++) {
      pairs.push({id: `${Math.min(activeStates[left].i, activeStates[right].i)}:${Math.max(activeStates[left].i, activeStates[right].i)}`});
    }
  }
  if (pairs.length && allRegenerationObjectsLocked(map, OBJECT_KIND.DIPLOMACY_RELATION, pairs)) {
    return regenerationResult("diplomacy", "未执行", "当前外交国家对已全部锁定，未推进扰动序号。");
  }
  const lockCapture = constraintBundle
    ? {snapshots: constraintBundle.lockedDiplomacyRelations}
    : captureLockedRegenerationObjects(map, OBJECT_KIND.DIPLOMACY_RELATION);
  const beforePairs = map.diplomacy?.metadata?.pairs || 0;
  const beforeEnemies = map.diplomacy?.metadata?.enemies || 0;
  const previousSalt = captureRegenerationSalt(map, "diplomacy");
  const militaryStale = captureMilitaryStaleShape(map);
  let salt;
  try {
    salt = nextRegenerationSalt(map, "diplomacy");
    const command = createRegenerateDiplomacyCommand({
      salt,
      preservedRelations: lockCapture.snapshots,
      lockedStates: constraintBundle?.explicitLockedStates || constraintBundle?.lockedStates || []
    });
    const result = executeEditCommand(state, documentRef, command, {
      context: {map},
      refresh: refreshAfterEdit,
      preparePanelRefresh: targetState => {
        markDerivedFresh(targetState.map, ["diplomacy"]);
        restoreMilitaryStaleShape(targetState.map, militaryStale);
        refreshGenerationSummary(targetState.map);
      }
    });
    if (!result.executed) {
      restoreRegenerationSalt(map, previousSalt);
      return regenerationResult("diplomacy", "未执行", "当前外交国家对已全部锁定，未推进扰动序号。");
    }
    if (constraintBundle) constraintBundle.assertDomain(map, "diplomacy", "diplomacy-build");
    else assertLockedRegenerationSnapshots(map, lockCapture);
  } catch (error) {
    restoreRegenerationSalt(map, previousSalt);
    throw error;
  }
  appendGenerationLog(map, `regenerate diplomacy: salt=${salt}, pairs=${map.diplomacy.metadata.pairs}, enemies=${map.diplomacy.metadata.enemies}`);
  updateRuntimePanel(documentRef, state);

  return regenerationResult(
    "diplomacy",
    `外交已按当前国家邻接、文化、宗教、国力、资源竞争和海洋势力重算（扰动 #${salt}）：关系 ${beforePairs} -> ${map.diplomacy.metadata.pairs}；战争 ${beforeEnemies} -> ${map.diplomacy.metadata.enemies}`,
    "外交重算不会改写国家边界、城镇、经济或军队；战争状态只保留为外交记录和静态军事摘要上下文。"
  );
}

function refreshRegeneratedLayers(state, documentRef, {derived, affected, picking = "all", onPhase = null, binding = null}) {
  const retainedBinding = binding || issueCurrentRetainedRenderBinding(state, {
    refreshesSurface: derived.includes("cell-colors") || derived.includes("terrain-caches")
  });
  if (picking === "rivers") state.renderer.refreshRiverPickingIndex?.(retainedBinding);
  else if (picking !== "none") state.renderer.refreshObjectPickingIndex?.(retainedBinding);
  onPhase?.("after-picking");
  const highlightsChanged = reconcilePersistentObjectHighlights(state, documentRef, {refreshUi: false}).changed;
  refreshAfterEdit(state, {
    render: "draw",
    selection: "refresh",
    runtimeStats: true,
    pickPanel: true,
    derived,
    affected
  }, retainedBinding);
  onPhase?.("after-render");
  refreshPanelsForEdit(state, highlightsChanged ? {derived: ["object-panels"]} : {derived, affected});
  updateHeightPanel(state);
  updateRuntimePanel(documentRef, state);
  onPhase?.("after-panels");
}

function refreshGenerationSummary(map) {
  map.summary = createGenerationSummary(map.options, map.grid, map.features, map.climate, map.society, map.politics, map.settlements, map.markers, map.pack, map.rivers, map.layers, map.military, map.zones, map.economy, map.diplomacy);
}

function applyPoliticsRegenerationResult(map, result) {
  if (!result) return;
  if (result.states) {
    map.politics.states = result.states;
    map.pack.states = result.states;
  }
  if (result.provinces) {
    map.politics.provinces = result.provinces;
    map.pack.provinces = result.provinces;
  }
  if (result.timing) map.politics.timing = result.timing;
  if (result.provinceTiming) map.politics.provinceTiming = result.provinceTiming;
  map.politics.metadata = {
    ...(map.politics.metadata || {}),
    ...result.metadata,
    states: result.metadata?.states ?? map.politics.metadata?.states ?? countPoliticalItems(map.politics.states),
    provinces: result.metadata?.provinces ?? map.politics.metadata?.provinces ?? countPoliticalItems(map.politics.provinces),
    regions: map.politics.metadata?.regions ?? countPoliticalItems(map.politics.regions),
    stateNames: result.metadata?.stateNames ?? politicalNames(map.politics.states),
    provinceNames: result.metadata?.provinceNames ?? politicalNames(map.politics.provinces),
    regionNames: map.politics.metadata?.regionNames ?? politicalNames(map.politics.regions)
  };
}

function countPoliticalItems(items = []) {
  return items.filter(item => item && !item.removed && (item.i > 0 || (item.i === undefined && Number.isInteger(item.id)))).length;
}

function politicalNames(items = []) {
  return items.filter(item => item && !item.removed && (item.i > 0 || (item.i === undefined && Number.isInteger(item.id)))).map(item => item.fullName || item.name);
}

function appendGenerationLog(map, message) {
  if (!Array.isArray(map.generationLog)) map.generationLog = [];
  map.generationLog.push(message);
}

function nextRegenerationSalt(map, kind) {
  if (!map.metadata.regeneration || typeof map.metadata.regeneration !== "object") map.metadata.regeneration = {};
  const current = Number(map.metadata.regeneration[kind]) || 0;
  const next = current + 1;
  map.metadata.regeneration[kind] = next;
  return next;
}

function captureRegenerationSalt(map, kind) {
  const regeneration = map?.metadata?.regeneration;
  return {
    kind,
    hadStore: Boolean(regeneration && typeof regeneration === "object"),
    hadValue: Boolean(regeneration && Object.prototype.hasOwnProperty.call(regeneration, kind)),
    value: regeneration?.[kind]
  };
}

function restoreRegenerationSalt(map, snapshot) {
  if (!snapshot?.hadStore) {
    delete map.metadata.regeneration;
    return;
  }
  map.metadata.regeneration ||= {};
  if (snapshot.hadValue) map.metadata.regeneration[snapshot.kind] = snapshot.value;
  else delete map.metadata.regeneration[snapshot.kind];
}

function markDerivedStale(map, systems) {
  const stale = {
    systems: [...new Set([...(map?.metadata?.derivedStale?.systems || []), ...systems])],
    updatedAt: new Date().toISOString()
  };
  if (map?.metadata) map.metadata.derivedStale = stale;
  if (map?.military?.metadata) map.military.metadata.stale = stale.systems.includes("military");
  if (map?.zones?.metadata) map.zones.metadata.stale = stale.systems.includes("zones");
  if (map?.markers?.metadata) map.markers.metadata.stale = stale.systems.includes("markers");
  if (map?.economy?.metadata) map.economy.metadata.stale = stale.systems.includes("economy");
  if (map?.diplomacy?.metadata) map.diplomacy.metadata.stale = stale.systems.includes("diplomacy");
}

function markDerivedFresh(map, systems) {
  if (!map?.metadata) return;
  const fresh = new Set(systems);
  const nextSystems = (map.metadata.derivedStale?.systems || []).filter(system => !fresh.has(system));
  if (nextSystems.length) {
    map.metadata.derivedStale = {
      systems: nextSystems,
      updatedAt: new Date().toISOString()
    };
  } else {
    delete map.metadata.derivedStale;
  }
  if (map?.military?.metadata) map.military.metadata.stale = nextSystems.includes("military");
  if (map?.zones?.metadata) map.zones.metadata.stale = nextSystems.includes("zones");
  if (map?.markers?.metadata) map.markers.metadata.stale = nextSystems.includes("markers");
  if (map?.economy?.metadata) map.economy.metadata.stale = nextSystems.includes("economy");
  if (map?.diplomacy?.metadata) map.diplomacy.metadata.stale = nextSystems.includes("diplomacy");
}

function captureMilitaryStaleShape(map) {
  const metadata = map?.military?.metadata;
  return {exists: Boolean(metadata && Object.prototype.hasOwnProperty.call(metadata, "stale")), value: metadata?.stale};
}

function restoreMilitaryStaleShape(map, snapshot) {
  const metadata = map?.military?.metadata;
  if (!metadata) return;
  if (snapshot.exists) metadata.stale = snapshot.value;
  else delete metadata.stale;
}

function clearGeneratedCityLabelHides(map, cityIds = null) {
  const store = ensureLabelStore(map);
  if (Array.isArray(cityIds)) {
    const targets = new Set(cityIds.map(Number));
    store.hidden[LABEL_TARGET_KIND.CITY] = store.hidden[LABEL_TARGET_KIND.CITY].filter(id => !targets.has(Number(id)));
  } else {
    store.hidden[LABEL_TARGET_KIND.CITY] = [];
  }
  ensureLabelStore(map);
}

function regenerationResult(kind, status, constraint, details = null) {
  const result = createRegenerationResult(kind, status, constraint);
  return details ? {...result, details} : result;
}

function riverBoundaryLog(diagnostics) {
  const model = diagnostics?.model;
  const states = diagnostics?.states;
  const provinces = diagnostics?.provinces;
  return `river-boundaries=${model?.strong || 0}/${model?.candidates || 0}, state-adoption=${states?.adoptionRate || 0}, province-adoption=${provinces?.adoptionRate || 0}`;
}

function shouldSwitchDiplomacySubjectForSelection(state) {
  return state.renderer?.getStats?.().colorMode === "diplomacy";
}

// 点选工具不能要求玩家先离开面板去开图层。临时显示不写入地图或偏好，手动切换始终优先。
function revealCanvasToolLayers(state, documentRef, modeId, context) {
  const kind = modeId === CANVAS_TOOL_MODE.REGENERATION_LOCK_SELECT ? context?.kind : modeId.split(":")[0];
  const targets = {
    marker: ["resources", "markers"], military: ["military"], river: ["rivers"],
    route: ["routes"], city: ["cities"], "ocean-current": ["oceanCurrents"]
  }[kind];
  const hidden = targets?.filter(layer => state.renderer?.layerVisibility?.[layer] === false);
  if (!hidden?.length) return;
  state.canvasToolRevealedLayers = new Set(hidden);
  applyCanvasToolLayers(state, documentRef, hidden, true);
}

function applyCanvasToolLayers(state, documentRef, layers, visible) {
  if (!layers.length) return;
  state.renderer.setLayersVisible(layers.map(layer => [layer, visible]));
  for (const layer of layers) syncRuntimeBooleanControl(documentRef.querySelector(`[data-layer="${layer}"]`), visible);
  syncLayerGroupControls(documentRef, state.renderer.layerVisibility);
}

function registerCanvasToolModes(state, documentRef, {stopObjectEditing} = {}) {
  const register = (modeId, panelId, hooks = {}) => {
    const exit = payload => {
      state.brushCursorPreview?.clear();
      clearCanvasToolModeFeedback(state, documentRef);
      if (state.canvasToolRevealedLayers) {
        const layers = [...state.canvasToolRevealedLayers];
        state.canvasToolRevealedLayers = null;
        applyCanvasToolLayers(state, documentRef, layers, false);
      }
      hooks.onExit?.(payload);
    };
    state.canvasToolModes.register(modeId, {
      locksInteraction: hooks.locksInteraction,
      allowedPanelIds: Array.isArray(panelId) ? panelId : panelId ? [panelId] : [],
      onEnter: payload => {
        revealCanvasToolLayers(state, documentRef, modeId, payload.context);
        hooks.onEnter?.(payload);
        showCanvasToolModeFeedback(state, documentRef, modeId);
      },
      onRepeat: payload => {
        hooks.onRepeat?.(payload);
        showCanvasToolModeFeedback(state, documentRef, modeId);
      },
      onCancel: exit,
      onComplete: exit,
      onError: payload => {
        clearCanvasToolModeFeedback(state, documentRef);
        hooks.onError?.(payload);
      }
    });
  };

  register(CANVAS_TOOL_MODE.HEIGHT_BRUSH, "height-panel", {
    onEnter: () => {
      state.panels.height?.setActive(true);
      prewarmHeightEditorCaches(state);
      activateCanvasToolTheme(state, documentRef, "height");
      restoreHeightEditorVisualState(state);
    },
    onExit: () => {
      rollbackCanvasToolStroke(state, "height");
      state.panels.height?.setActive(false);
      cancelHeightLine(state, documentRef);
      cancelHeightSelectionBox(state, documentRef);
      cancelHeightSelectionPoint(state);
      cancelHeightSelectionPaint(state);
      clearHeightTransformPreview(state);
      updateHeightPanel(state);
    }
  });

  register(CANVAS_TOOL_MODE.STATE_BRUSH, "state-panel", {
    onEnter: () => {
      prewarmHeightCellSpatialIndex(state.map);
      state.stateEdit.addMode = false;
      state.stateEdit.deleteMode = false;
      state.panels.state?.setActive(true);
      syncPoliticalModePanel(state, "state");
      activateCanvasToolTheme(state, documentRef, "states");
      state.renderer.onPoliticalBrushRefresh = sample => state.healthMonitor?.recordCanvasSample?.("state-brush-boundary-apply", sample);
      const workerWarmStartedAt = performance.now();
      state.renderer.warmPoliticalBrushWorker?.();
      state.healthMonitor?.recordCanvasSample?.("state-brush-worker-warm", {durationMs: performance.now() - workerWarmStartedAt});
    },
    onExit: () => {
      rollbackCanvasToolStroke(state, "state");
      state.panels.state?.setActive(false);
      stopObjectEditing?.({ifKind: OBJECT_KIND.STATE});
      syncPoliticalModePanel(state, "state");
    }
  });
  registerPoliticalOneShotMode(state, documentRef, register, {
    modeId: CANVAS_TOOL_MODE.STATE_ADD,
    kind: "state",
    flag: "addMode",
    panelId: "state-panel",
    colorMode: "states",
    objectKind: OBJECT_KIND.STATE,
    stopObjectEditing
  });
  registerPoliticalOneShotMode(state, documentRef, register, {
    modeId: CANVAS_TOOL_MODE.STATE_DELETE,
    kind: "state",
    flag: "deleteMode",
    panelId: "state-panel",
    colorMode: "states",
    objectKind: OBJECT_KIND.STATE,
    stopObjectEditing
  });

  register(CANVAS_TOOL_MODE.PROVINCE_BRUSH, "province-panel", {
    onEnter: () => {
      prewarmHeightCellSpatialIndex(state.map);
      state.provinceEdit.addMode = false;
      state.provinceEdit.deleteMode = false;
      state.panels.province?.setActive(true);
      syncPoliticalModePanel(state, "province");
      activateCanvasToolTheme(state, documentRef, "provinces");
    },
    onExit: () => {
      rollbackCanvasToolStroke(state, "province");
      state.panels.province?.setActive(false);
      stopObjectEditing?.({ifKind: OBJECT_KIND.PROVINCE});
      syncPoliticalModePanel(state, "province");
    }
  });
  registerPoliticalOneShotMode(state, documentRef, register, {
    modeId: CANVAS_TOOL_MODE.PROVINCE_ADD,
    kind: "province",
    flag: "addMode",
    panelId: "province-panel",
    colorMode: "provinces",
    objectKind: OBJECT_KIND.PROVINCE,
    stopObjectEditing
  });
  registerPoliticalOneShotMode(state, documentRef, register, {
    modeId: CANVAS_TOOL_MODE.PROVINCE_DELETE,
    kind: "province",
    flag: "deleteMode",
    panelId: "province-panel",
    colorMode: "provinces",
    objectKind: OBJECT_KIND.PROVINCE,
    stopObjectEditing
  });

  registerCityOneShotMode(state, documentRef, register, CANVAS_TOOL_MODE.CITY_ADD, "addMode");
  registerCityOneShotMode(state, documentRef, register, CANVAS_TOOL_MODE.CITY_DELETE, "deleteMode");
  register(CANVAS_TOOL_MODE.CITY_MOVE, "city-panel", {
    locksInteraction: false,
    onEnter: ({context}) => {
      const cityId = Number(context.cityId);
      if (!Number.isInteger(cityId) || cityId < 0) throw new Error("移动城市前必须选择城市");
      state.cityEdit.addMode = false;
      state.cityEdit.deleteMode = false;
      state.cityEdit.moveMode = true;
      state.cityEdit.moveCityId = cityId;
      state.cityEdit.movePreview = null;
      state.cityEdit.movePending = false;
      state.cityEdit.lastMoveError = null;
      state.renderer?.clearCityMovePreview?.({draw: false});
      state.panels.city?.updateAddMode?.(false);
      state.panels.city?.updateDeleteMode?.(false);
      state.panels.city?.updateMoveMode?.(true, cityId);
      state.panels.city?.updateMovePreview?.(null);
      queueMicrotask(() => {
        if (!state.cityEdit.moveMode || state.cityEdit.moveCityId !== cityId || state.cityEdit.activeDrag) return;
        showCityMoveStartHandle(state, cityId);
      });
    },
    onExit: () => {
      state.cityEdit.dragController?.cancel("mode-exit", false);
      if (state.cityEdit.activeDrag) releasePointer(state.renderer?.canvas, state.cityEdit.activeDrag.pointerId);
      state.cityEdit.activeDrag = null;
      state.cityEdit.moveMode = false;
      state.cityEdit.moveCityId = null;
      state.cityEdit.movePreview = null;
      state.cityEdit.movePending = false;
      state.cityEdit.moveCommit = null;
      state.renderer?.clearCityMovePreview?.();
      state.panels.city?.updateMoveMode?.(false, null);
      state.panels.city?.updateMovePreview?.(null);
    }
  });
  registerSocialAssignmentMode(state, documentRef, register, "culture");
  registerSocialAssignmentMode(state, documentRef, register, "religion");
  registerSocialCenterMode(state, documentRef, register, "culture");
  registerSocialCenterMode(state, documentRef, register, "religion");
  register(CANVAS_TOOL_MODE.BIOME_ASSIGN, "biome-panel", {
    onEnter: () => {
      prewarmHeightCellSpatialIndex(state.map);
      packCellsByGrid(state.map);
      state.biomeEdit.activeStroke = null;
      state.biomeEdit.preview = null;
      state.panels.biome?.setAssignmentActive(true);
      activateCanvasToolTheme(state, documentRef, "biomes");
    },
    onExit: () => {
      rollbackCanvasToolStroke(state, "biome");
      state.biomeEdit.preview = null;
      state.panels.biome?.setAssignmentActive(false);
      state.panels.biome?.updateAssignment({preview: null});
    }
  });
  register(CANVAS_TOOL_MODE.SUITABILITY_PAINT, "biome-panel", {
    onEnter: () => {
      prewarmHeightCellSpatialIndex(state.map);
      packCellsByGrid(state.map);
      state.suitabilityEdit.activeStroke = null;
      state.suitabilityEdit.preview = null;
      state.panels.biome?.setSuitabilityActive(true);
      state.panels.biome?.updateSuitability({preview: null});
      activateCanvasToolTheme(state, documentRef, "population");
    },
    onExit: () => {
      rollbackCanvasToolStroke(state, "suitability");
      state.suitabilityEdit.preview = null;
      state.panels.biome?.setSuitabilityActive(false);
      state.panels.biome?.updateSuitability({preview: null});
    }
  });
  register(CANVAS_TOOL_MODE.MARKET_ASSIGN, "economy-panel", {
    onEnter: () => {
      prewarmPackBrushIndex(state.map);
      state.economyEdit.activeStroke = null;
      state.economyEdit.originals = new Map();
      state.economyEdit.preview = null;
      state.panels.economy?.setMarketAssignmentActive(true);
      state.panels.economy?.updateMarketAssignmentPreview(null);
    },
    onExit: () => {
      cancelMarketAssignmentPreview(state);
      state.panels.economy?.setMarketAssignmentActive(false);
    }
  });

  register(CANVAS_TOOL_MODE.MEASUREMENT_DRAW, "measurement-panel", {
    locksInteraction: false,
    onEnter: () => {
      state.measurement.active = true;
      state.measurement.pointer = null;
      state.measurement.notice = "";
      updateMeasurementOverlay(state, documentRef);
    },
    onExit: ({reason}) => {
      state.measurement.active = false;
      state.measurement.pointer = null;
      cancelMeasurementDrag(state, documentRef);
      if (["switch", "panel-close", "map-replace", "enter-error"].includes(reason)) {
        state.measurement.points = [];
        state.measurement.editingMeasurementId = null;
        state.measurement.notice = "";
      }
      updateMeasurementOverlay(state, documentRef);
    }
  });

  register(CANVAS_TOOL_MODE.MARKER_ADD, "marker-panel", {
    onEnter: ({context}) => activateMarkerModeState(state, {mode: "add", ...context}),
    onRepeat: ({context}) => activateMarkerModeState(state, {mode: "add", ...context}),
    onExit: () => clearMarkerModeState(state)
  });
  register(CANVAS_TOOL_MODE.MARKER_MOVE, "marker-panel", {
    onEnter: ({context}) => activateMarkerModeState(state, {mode: "move", ...context}),
    onRepeat: ({context}) => activateMarkerModeState(state, {mode: "move", ...context}),
    onExit: () => clearMarkerModeState(state)
  });
  register(CANVAS_TOOL_MODE.ROUTE_DRAW, "route-panel", {
    onEnter: ({context}) => {
      state.routeCreate.active = true;
      state.routeCreate.type = context.type || "road";
      state.routeCreate.startPackCell = null;
      state.panels.route?.setCreateMode(true);
    },
    onExit: () => {
      state.routeCreate.active = false;
      state.routeCreate.startPackCell = null;
      state.panels.route?.setCreateMode(false);
    }
  });
  register(CANVAS_TOOL_MODE.ROUTE_EDIT_WAYPOINT, "route-panel", {
    onEnter: ({context}) => {
      state.routeEdit.waypointRouteId = Number(context.routeId);
      state.panels.route?.setWaypointMode(true);
    },
    onExit: () => {
      state.routeEdit.waypointRouteId = null;
      state.panels.route?.setWaypointMode(false);
    }
  });
  register(CANVAS_TOOL_MODE.RIVER_ADD, "river-panel", {
    onEnter: () => {
      state.riverCreate.active = true;
      state.panels.river?.setCreateMode(true);
    },
    onExit: () => {
      state.riverCreate.active = false;
      state.panels.river?.setCreateMode(false);
    }
  });
  register(CANVAS_TOOL_MODE.RIVER_EDIT_WAYPOINT, "river-panel", {
    locksInteraction: false,
    onEnter: ({context}) => {
      const riverId = Number(context.riverId);
      if (!Number.isInteger(riverId) || riverId < 0) throw new Error("添加河道控制点前必须选择河流");
      state.riverEdit.waypointRiverId = riverId;
      state.riverEdit.session?.begin(state.map, riverId);
      state.renderer?.setRiverWaypointPreview?.(state.riverEdit.session?.getPreview?.());
      state.panels.river?.setWaypointPreview?.(state.riverEdit.session?.getPreview?.());
      state.panels.river?.setWaypointMode(true);
      state.panels.river?.setWaypointFeedback?.({tone: "idle", code: "begin", message: "单击任意地图位置添加控制点；拖动已有点调整，双击已有点删除。"});
    },
    onExit: ({reason}) => {
      state.riverEdit.controlPointDrag?.cancel(reason || "mode-exit");
      state.riverEdit.session?.end(reason || "mode-exit");
      state.renderer?.clearRiverWaypointPreview?.();
      state.riverEdit.waypointRiverId = null;
      state.panels.river?.setWaypointMode(false);
    }
  });
  register(CANVAS_TOOL_MODE.LAKE_EXCAVATE, "lake-panel", {
    onEnter: ({context}) => {
      state.lakeCreate.active = true;
      state.lakeCreate.radius = Number(context.radius) || 0;
      state.panels.lake?.setCreateMode(true);
    },
    onExit: () => {
      state.lakeCreate.active = false;
      state.panels.lake?.setCreateMode(false);
    }
  });
  register(CANVAS_TOOL_MODE.FEATURE_PATCH_SELECT, "lake-panel", {
    onEnter: ({context}) => {
      state.featurePatch.active = true;
      state.featurePatch.draft = {...context};
      state.panels.lake?.setPatchSelectMode(true);
    },
    onRepeat: ({context}) => {
      state.featurePatch.draft = {...context};
      state.panels.lake?.setPatchSelectMode(true);
    },
    onExit: () => {
      state.featurePatch.active = false;
      state.featurePatch.draft = null;
      state.panels.lake?.setPatchSelectMode(false);
    }
  });
  register(CANVAS_TOOL_MODE.FEATURE_TOPOLOGY_SELECT, "feature-panel", {
    onEnter: ({context}) => {
      state.featureTopology.active = true;
      state.panels.feature?.setTopologySelectMode(true);
      previewFeatureTopologyDraft(state, context);
    },
    onRepeat: ({context}) => {
      state.featureTopology.active = true;
      state.panels.feature?.setTopologySelectMode(true);
      previewFeatureTopologyDraft(state, context);
    },
    onExit: () => {
      state.featureTopology.active = false;
      clearFeatureTopologyPreview(state);
      state.panels.feature?.setTopologySelectMode(false);
    }
  });
  register(CANVAS_TOOL_MODE.ZONE_ADD, "zone-panel", {
    onEnter: ({context}) => {
      state.zoneCreate.active = true;
      state.zoneCreate.type = context.type || "Disaster";
      state.zoneCreate.radius = Number.isInteger(Number(context.radius)) ? Number(context.radius) : 1;
      state.panels.zone?.setCreateMode(true, state.zoneCreate.type);
    },
    onRepeat: ({context}) => {
      state.zoneCreate.type = context.type || state.zoneCreate.type;
      state.panels.zone?.setCreateMode(true, state.zoneCreate.type);
    },
    onExit: () => {
      state.zoneCreate.active = false;
      state.panels.zone?.setCreateMode(false);
    }
  });
  register(CANVAS_TOOL_MODE.NOTE_ADD, "notes-panel", {
    onEnter: () => {
      state.noteCreate.active = true;
      state.panels.notes?.setCreateMode(true);
    },
    onExit: () => {
      state.noteCreate.active = false;
      state.panels.notes?.setCreateMode(false);
    }
  });
  register(CANVAS_TOOL_MODE.REGENERATION_LOCK_SELECT, [
    "state-panel", "province-panel", "city-panel", "route-panel", "river-panel", "marker-panel",
    "diplomacy-panel", "religion-panel", "culture-panel", "military-panel", "zone-panel",
    "feature-panel", "ocean-current-panel", "economy-panel"
  ], {
    onEnter: () => {
      state.regenerationLockMapSelection = {
        previousHighlights: [...(state.renderer?.objectHighlights || [])]
      };
    },
    onExit: ({reason}) => {
      const previous = state.regenerationLockMapSelection?.previousHighlights || [];
      state.regenerationLockMapSelection = null;
      state.renderer?.setObjectHighlights?.(previous);
      state.regenerationLockUiSession?.finishMapSelection(reason, {clearSelection: reason !== "selection-pause"});
    }
  });
  state.canvasToolModes.assertRegistrationComplete();
}

function prewarmHeightEditorCaches(state) {
  if (!state?.map) return null;
  const startedAt = performance.now();
  const spatialIndex = prewarmHeightCellSpatialIndex(state.map);
  const packCellsByGrid = prewarmHeightEditorPackCellsByGrid(state.map);
  state.renderer?.prewarmHeightShorePaths?.();
  const result = {
    version: 1,
    gridCells: state.map.grid?.cells?.h?.length || 0,
    spatialIndex,
    packCellsByGrid,
    totalMs: Math.round((performance.now() - startedAt) * 10) / 10
  };
  state.heightEdit.lastCacheWarmup = result;
  return result;
}

function restoreHeightEditorVisualState(state) {
  const selection = state?.heightEdit?.terrainSelection;
  const cellIds = selection?.cellIds;
  let restoredSelection = false;
  if (cellIds?.length && typeof state.renderer?.setHeightCellSelection === "function") {
    state.renderer.setHeightCellSelection(cellIds, {weights: selection.featherWeights, draw: false});
    restoredSelection = true;
  }
  state.brushCursorPreview?.scheduleRefresh();
  if (restoredSelection) state.renderer.draw();
  return restoredSelection;
}

function registerPoliticalOneShotMode(state, documentRef, register, {modeId, kind, flag, panelId, colorMode, objectKind, stopObjectEditing}) {
  register(modeId, panelId, {
    onEnter: () => {
      const editState = state[`${kind}Edit`];
      editState.addMode = flag === "addMode";
      editState.deleteMode = flag === "deleteMode";
      state.panels[kind]?.setActive(false);
      stopObjectEditing?.({ifKind: objectKind});
      syncPoliticalModePanel(state, kind);
      activateCanvasToolTheme(state, documentRef, colorMode);
    },
    onExit: () => {
      rollbackCanvasToolStroke(state, kind);
      state[`${kind}Edit`][flag] = false;
      syncPoliticalModePanel(state, kind);
    }
  });
}

function registerCityOneShotMode(state, documentRef, register, modeId, flag) {
  register(modeId, "city-panel", {
    onEnter: () => {
      state.cityEdit.addMode = flag === "addMode";
      state.cityEdit.deleteMode = flag === "deleteMode";
      state.cityEdit.moveMode = false;
      state.cityEdit.moveCityId = null;
      state.cityEdit.movePreview = null;
      state.panels.city?.updateAddMode?.(state.cityEdit.addMode);
      state.panels.city?.updateDeleteMode?.(state.cityEdit.deleteMode);
      state.panels.city?.updateMoveMode?.(false, null);
      state.panels.city?.updateMovePreview?.(null);
      activateCanvasToolTheme(state, documentRef, "states");
    },
    onExit: () => {
      state.cityEdit[flag] = false;
      state.panels.city?.updateAddMode?.(state.cityEdit.addMode);
      state.panels.city?.updateDeleteMode?.(state.cityEdit.deleteMode);
    }
  });
}

function registerSocialAssignmentMode(state, documentRef, register, kind) {
  const modeId = kind === "culture" ? CANVAS_TOOL_MODE.CULTURE_ASSIGN : CANVAS_TOOL_MODE.RELIGION_ASSIGN;
  register(modeId, `${kind}-panel`, {
    onEnter: () => {
      prewarmHeightCellSpatialIndex(state.map);
      packCellsByGrid(state.map);
      state[`${kind}Edit`].activeStroke = null;
      prepareSocialBrush(state, kind);
      state.panels[kind]?.setAssignmentActive(true);
      activateCanvasToolTheme(state, documentRef, `${kind}s`);
    },
    onExit: () => {
      rollbackCanvasToolStroke(state, kind);
      state.socialBrushPreparation?.dispose();
      state.panels[kind]?.setAssignmentActive(false);
    }
  });
}

function registerSocialCenterMode(state, documentRef, register, kind) {
  const modeId = kind === "culture" ? CANVAS_TOOL_MODE.CULTURE_CENTER : CANVAS_TOOL_MODE.RELIGION_CENTER;
  register(modeId, `${kind}-panel`, {
    onEnter: () => {
      state.panels[kind]?.setCenterPickActive?.(true);
      activateCanvasToolTheme(state, documentRef, `${kind}s`);
    },
    onExit: () => state.panels[kind]?.setCenterPickActive?.(false)
  });
}

function activateCanvasToolTheme(state, documentRef, colorMode) {
  state.renderer?.setColorMode(colorMode);
  setActiveModeButton(documentRef, colorMode);
}

function showCanvasToolModeFeedback(state, documentRef, modeId) {
  const contract = CANVAS_TOOL_MODE_FEEDBACK[modeId];
  const feedback = documentRef.getElementById("canvas-tool-mode-feedback");
  if (!contract || !feedback) return false;
  feedback.querySelector("[data-canvas-tool-name]")?.replaceChildren(contract.name);
  feedback.querySelector("[data-canvas-tool-next-action]")?.replaceChildren(contract.nextAction);
  feedback.dataset.modeId = modeId;
  feedback.dataset.category = contract.category;
  feedback.hidden = false;
  state.renderer?.canvas?.style.setProperty("cursor", contract.cursor);
  return true;
}

function clearCanvasToolModeFeedback(state, documentRef) {
  const feedback = documentRef.getElementById("canvas-tool-mode-feedback");
  if (feedback) {
    feedback.hidden = true;
    delete feedback.dataset.modeId;
    delete feedback.dataset.category;
  }
  state.renderer?.canvas?.style.removeProperty("cursor");
}

function setRiverWaypointFeedback(documentRef, message) {
  const feedback = documentRef.getElementById("canvas-tool-mode-feedback");
  if (!feedback || feedback.dataset.modeId !== CANVAS_TOOL_MODE.RIVER_EDIT_WAYPOINT) return;
  feedback.querySelector("[data-canvas-tool-next-action]")?.replaceChildren(String(message || ""));
}

function clearRiverWaypointDraft(state) {
  if (state.riverEdit.session) {
    state.riverEdit.session.clear("clear");
    if (state.canvasToolModes.isActive(CANVAS_TOOL_MODE.RIVER_EDIT_WAYPOINT)) {
      const preview = state.riverEdit.session.getPreview?.();
      state.renderer?.setRiverWaypointPreview?.(preview);
      state.panels.river?.setWaypointPreview?.(preview);
    }
    return;
  }
  state.riverEdit.waypointDraft = null;
  state.renderer?.clearRiverWaypointPreview?.();
  state.panels.river?.setWaypointDraft?.(null);
}

function applyRiverWaypointDraft(state, documentRef) {
  const riverId = state.riverEdit.waypointRiverId;
  const validation = state.riverEdit.session?.validate(state.map) || {valid: false, code: "missing-session", reason: "当前没有可应用的河道控制点预览"};
  const draft = validation.draft;
  if (!state.canvasToolModes.isActive(CANVAS_TOOL_MODE.RIVER_EDIT_WAYPOINT) || !validation.valid || Number(draft?.riverId) !== riverId) {
    state.panels.river?.setWaypointFeedback?.({tone: "error", code: validation.code || "missing-draft", message: validation.reason || "当前没有可应用的河道控制点预览。"});
    setFileOperationStatus(documentRef, validation.reason || "当前没有可应用的河道控制点预览。");
    updateRuntimePanel(documentRef, state);
    return {executed: false, reason: validation.code || "missing-draft"};
  }
  const command = createEditRiverControlPointsCommand(riverId, draft.working);
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    status: executed => `已为河流 #${executed.getResult?.().riverId ?? riverId} 应用河道控制点。`,
    errorStatus: executed => `${executed.label}失败，候选位置可能已失效，请重新选择。`,
    throwOnError: false
  });
  if (result.executed) {
    completeCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.RIVER_EDIT_WAYPOINT, {packCell: draft.packCell, riverId, result});
  } else {
    state.riverEdit.session?.clear("apply-failed");
    state.panels.river?.setWaypointFeedback?.({tone: "error", code: "apply-failed", message: "应用失败，候选位置可能已经失效，请重新选择。"});
  }
  updateRuntimePanel(documentRef, state);
  return result;
}

function syncPoliticalModePanel(state, kind) {
  const editState = state[`${kind}Edit`];
  state.panels[kind]?.updateAddMode?.(editState.addMode);
  state.panels[kind]?.updateDeleteMode?.(editState.deleteMode);
}

function activateMarkerModeState(state, {mode, type = "mines", markerId = null} = {}) {
  state.markerEdit.mode = mode || null;
  state.markerEdit.type = type || state.markerEdit.type || "mines";
  state.markerEdit.markerId = Number.isInteger(markerId) ? markerId : null;
  state.markerEdit.lastPackCell = null;
  updateMarkerPanel(state);
}

function clearMarkerModeState(state) {
  clearMarkerEditMode(state);
  updateMarkerPanel(state);
}

function enterCanvasToolMode(state, _documentRef, modeId, context = {}) {
  return state.canvasToolModes.enter(modeId, context);
}

function cancelCanvasToolMode(state, _documentRef, modeId, reason = "cancel") {
  return state.canvasToolModes.cancel(modeId, reason);
}

function cancelCanvasToolModeAfterPointerMiss(state, _documentRef, modeId) {
  return state.canvasToolModes.cancel(modeId, "pointer-miss");
}

function completeCanvasToolMode(state, _documentRef, modeId, detail = {}) {
  return state.canvasToolModes.complete(modeId, detail);
}

function rollbackCanvasToolStroke(state, kind) {
  const editState = state[`${kind}Edit`];
  const stroke = editState?.activeStroke;
  if (!stroke) return false;
  if (kind === "culture" || kind === "religion") state.socialBrushPreparation?.dispose();
  if (kind === "height") cancelScheduledHeightBrush(state, state.renderer?.canvas?.ownerDocument);
  editState.activeStroke = null;
  releasePointer(state.renderer?.canvas, stroke.pointerId);
  if (!stroke.originals?.size || !state.map) return false;
  if (kind === "suitability") {
    const changes = buildSuitabilityStrokeChanges(state.map, stroke.originals);
    if (!changes.length) return false;
    restoreSuitabilityPreview(state.map, changes, stroke.originals);
    state.editRefreshScheduler?.run({...SUITABILITY_PREVIEW_EFFECTS, changedGridCells: changes.map(change => change.gridCell)});
    state.suitabilityEdit.preview = null;
    state.panels.biome?.updateSuitability({preview: null});
    return true;
  }
  if (kind === "height") {
    restoreHeightBrushPreview(state.map, stroke);
    state.editRefreshScheduler?.run({
      ...EDIT_REFRESH_PRESETS.HEIGHT_BRUSH_PREVIEW,
      changedGridCells: [...stroke.originals.keys()]
    });
    return true;
  }
  const restored = restoreCanvasToolStrokePreview(state.map, kind, stroke);
  if (!restored.restoredGridCells) return false;
  if (kind === "state") state.editRefreshScheduler?.run({...STATE_BRUSH_PREVIEW_EFFECTS, changedGridCells: [...stroke.originals.keys()]});
  else if (kind === "province") state.editRefreshScheduler?.run({...PROVINCE_BRUSH_PREVIEW_EFFECTS, changedGridCells: [...stroke.originals.keys()]});
  else if (kind === "biome") {
    state.editRefreshScheduler?.run({...BIOME_ASSIGNMENT_PREVIEW_EFFECTS, changedGridCells: [...stroke.originals.keys()]});
    state.biomeEdit.preview = null;
    state.panels.biome?.updateAssignment({preview: null});
  }
  else state.editRefreshScheduler?.run({...SOCIAL_ASSIGNMENT_PREVIEW_EFFECTS, socialField: kind, changedGridCells: [...stroke.originals.keys()]});
  return true;
}

function previewFeatureTopologyDraft(state, draft = {}) {
  const gridCells = [...new Set((draft.gridCells || []).map(Number).filter(cell => Number.isInteger(cell) && cell >= 0 && cell < (state.map?.grid?.cells?.h?.length || 0)))].sort((a, b) => a - b);
  if (!gridCells.length || !state.map) {
    state.renderer?.clearHeightTransformPreview?.({draw: false});
    state.renderer?.clearHeightCellSelection?.();
    return 0;
  }
  const fillHeight = [FEATURE_TOPOLOGY_MODE.RECLAIM_COAST, FEATURE_TOPOLOGY_MODE.CLOSE_STRAIT].includes(draft.mode) ? 20 : 19;
  const changes = gridCells.map(gridCell => {
    const before = Number(state.map.grid.cells.h[gridCell]);
    return {gridCell, before, after: fillHeight};
  });
  state.renderer?.setHeightTransformPreview?.(changes, {draw: false});
  state.renderer?.setHeightCellSelection?.(gridCells);
  return gridCells.length;
}

function clearFeatureTopologyPreview(state) {
  state.renderer?.clearHeightTransformPreview?.({draw: false});
  state.renderer?.clearHeightCellSelection?.();
}

function startMeasurementMode(state, documentRef, {status = "已进入测量模式。"} = {}) {
  enterCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.MEASUREMENT_DRAW);
  if (status) setFileOperationStatus(documentRef, status);
}

function stopMeasurementMode(state, documentRef, reason = "toggle-off") {
  cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.MEASUREMENT_DRAW, reason);
}

function bindMeasurementTool(canvas, state, documentRef) {
  const toggle = documentRef.getElementById("toggle-measurement");
  const clear = documentRef.getElementById("measurement-clear");
  const undo = documentRef.getElementById("measurement-undo");
  const exportButton = documentRef.getElementById("measurement-export");
  const saveButton = documentRef.getElementById("measurement-save");
  const objectsButton = documentRef.getElementById("measurement-objects");
  const routeFitButton = documentRef.getElementById("measurement-route-fit");
  const drawModeButton = documentRef.getElementById("measurement-draw-mode");
  const smoothCloseButton = documentRef.getElementById("measurement-smooth-close");
  toggle?.addEventListener("click", () => {
    if (state.measurement.active) stopMeasurementMode(state, documentRef);
    else startMeasurementMode(state, documentRef, {status: ""});
  });
  clear?.addEventListener("click", () => {
    cancelMeasurementDrag(state, documentRef);
    state.measurement.points = [];
    state.measurement.editingMeasurementId = null;
    state.measurement.sampling = {...state.measurement.sampling, rawPointCount: 0};
    state.measurement.notice = "";
    updateMeasurementOverlay(state, documentRef);
  });
  undo?.addEventListener("click", () => undoMeasurementPoint(state, documentRef));
  exportButton?.addEventListener("click", () => exportMeasurement(state, documentRef));
  saveButton?.addEventListener("click", () => saveCurrentMeasurement(state, documentRef));
  objectsButton?.addEventListener("click", () => state.panels.measurement?.open(state.map, state.editHistory.getStats()));
  routeFitButton?.addEventListener("click", () => {
    state.measurement.routeFit = measurementRouteFitActive(state) ? MEASUREMENT_ROUTE_FIT_NONE : MEASUREMENT_ROUTE_FIT_ROADS;
    state.measurement.sampling = {...state.measurement.sampling, mode: measurementRouteFitActive(state) ? "click" : state.measurement.drawMode === MEASUREMENT_DRAW_CURVE ? "continuous" : "click", rawPointCount: 0};
    state.measurement.notice = "";
    updateMeasurementOverlay(state, documentRef);
  });
  drawModeButton?.addEventListener("click", () => {
    if (measurementRouteFitActive(state)) return;
    const modes = [MEASUREMENT_DRAW_AREA, MEASUREMENT_DRAW_RULER, MEASUREMENT_DRAW_CURVE];
    const current = modes.indexOf(state.measurement.drawMode);
    state.measurement.drawMode = modes[(current + 1) % modes.length];
    state.measurement.closed = state.measurement.drawMode === MEASUREMENT_DRAW_AREA;
    state.measurement.smooth = state.measurement.drawMode === MEASUREMENT_DRAW_CURVE;
    state.measurement.sampling = {...state.measurement.sampling, mode: state.measurement.drawMode === MEASUREMENT_DRAW_CURVE ? "continuous" : "click", rawPointCount: 0};
    state.measurement.notice = "";
    updateMeasurementOverlay(state, documentRef);
  });
  smoothCloseButton?.addEventListener("click", () => {
    if (measurementRouteFitActive(state) || state.measurement.drawMode === MEASUREMENT_DRAW_RULER) return;
    if (state.measurement.drawMode === MEASUREMENT_DRAW_CURVE) {
      state.measurement.closed = !state.measurement.closed;
      state.measurement.smooth = true;
    } else {
      state.measurement.closed = true;
      state.measurement.smooth = !state.measurement.smooth;
    }
    state.measurement.notice = "";
    updateMeasurementOverlay(state, documentRef);
  });

  canvas.addEventListener("pointerdown", event => {
    if (!state.measurement.active || event.button !== 0) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const continuous = measurementContinuousSamplingActive(state);
    const measurementPoint = continuous ? measurementPointFromPointer(state, documentRef, event) : null;
    if (continuous && !measurementPoint) return;
    const sampling = state.measurement.sampling || {};
    state.measurement.pointer = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      moved: false,
      continuous,
      strokeStartIndex: state.measurement.points.length,
      rawPointCount: continuous ? 1 : 0,
      simplifyTolerance: continuous ? measurementPixelDistanceInWorld(state, event, 2) : 0,
      minDistancePx: Math.max(1, Number(sampling.minDistancePx) || 4)
    };
    if (measurementPoint) {
      state.measurement.points.push(measurementPoint);
      updateMeasurementOverlay(state, documentRef);
    }
    capturePointer(canvas, event.pointerId);
  }, true);

  canvas.addEventListener("pointermove", event => {
    const pointer = state.measurement.pointer;
    if (!state.measurement.active || !pointer || pointer.id !== event.pointerId) return;
    if (pointer.continuous) {
      if (Math.hypot(event.clientX - pointer.lastX, event.clientY - pointer.lastY) >= pointer.minDistancePx) {
        const point = measurementPointFromPointer(state, documentRef, event);
        if (point) {
          state.measurement.points.push(point);
          pointer.lastX = event.clientX;
          pointer.lastY = event.clientY;
          pointer.rawPointCount++;
          pointer.moved = true;
          updateMeasurementOverlay(state, documentRef);
        }
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      return;
    }
    if (Math.hypot(event.clientX - pointer.startX, event.clientY - pointer.startY) > 4) pointer.moved = true;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);

  canvas.addEventListener("pointerup", event => {
    const pointer = state.measurement.pointer;
    if (!state.measurement.active || !pointer || pointer.id !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    state.measurement.pointer = null;
    releasePointer(canvas, event.pointerId);
    if (pointer.continuous) {
      finishContinuousMeasurementStroke(state, pointer, event, documentRef);
      return;
    }
    if (pointer.moved || !state.map || !state.renderer) return;
    const measurementPoint = measurementPointFromPointer(state, documentRef, event);
    if (!measurementPoint) {
      updateMeasurementOverlay(state, documentRef);
      return;
    }
    const insertIndex = shouldInsertMeasurementPoint(event) ? findMeasurementInsertIndex(state, canvas, event) : -1;
    if (insertIndex >= 0) state.measurement.points.splice(insertIndex + 1, 0, measurementPoint);
    else state.measurement.points.push(measurementPoint);
    state.measurement.notice = "";
    updateMeasurementOverlay(state, documentRef);
  }, true);

  canvas.addEventListener("pointercancel", event => {
    const pointer = state.measurement.pointer;
    if (!pointer || pointer.id !== event.pointerId) return;
    if (pointer.continuous) state.measurement.points.splice(pointer.strokeStartIndex);
    state.measurement.pointer = null;
    releasePointer(canvas, event.pointerId);
    updateMeasurementOverlay(state, documentRef);
  }, true);
}

function measurementContinuousSamplingActive(state) {
  return !measurementRouteFitActive(state) && state.measurement.drawMode === MEASUREMENT_DRAW_CURVE;
}

function finishContinuousMeasurementStroke(state, pointer, event, documentRef) {
  if (Math.hypot(event.clientX - pointer.lastX, event.clientY - pointer.lastY) >= 1) {
    const point = measurementPointFromPointer(state, documentRef, event);
    if (point) {
      state.measurement.points.push(point);
      pointer.rawPointCount++;
    }
  }
  const start = pointer.strokeStartIndex;
  const rawPoints = state.measurement.points.slice(start);
  const simplified = simplifyMeasurementPoints(rawPoints, pointer.simplifyTolerance, {closed: false});
  state.measurement.points.splice(start, rawPoints.length, ...simplified);
  state.measurement.sampling = {
    mode: "continuous",
    minDistancePx: pointer.minDistancePx,
    simplifyTolerance: roundMeasurementExport(pointer.simplifyTolerance),
    rawPointCount: pointer.rawPointCount,
    segmentsPerSpan: Math.max(2, Number(state.measurement.sampling?.segmentsPerSpan) || 6)
  };
  state.measurement.notice = `连续采样 ${pointer.rawPointCount} 点，简化为 ${simplified.length} 点`;
  updateMeasurementOverlay(state, documentRef);
}

function measurementPixelDistanceInWorld(state, event, pixels) {
  if (!state.renderer) return Number(pixels) || 0;
  const start = state.renderer.screenToWorld(event.clientX, event.clientY);
  const end = state.renderer.screenToWorld(event.clientX + pixels, event.clientY);
  const distance = Math.hypot(end.x - start.x, end.y - start.y);
  return Number.isFinite(distance) && distance > 0 ? distance : Number(pixels) || 0;
}

function updateMeasurementOverlay(state, documentRef) {
  const overlay = documentRef.getElementById("measurement-overlay");
  const svg = documentRef.getElementById("measurement-svg");
  const readout = documentRef.getElementById("measurement-readout");
  const summary = documentRef.getElementById("measurement-summary");
  const clear = documentRef.getElementById("measurement-clear");
  const undo = documentRef.getElementById("measurement-undo");
  const exportButton = documentRef.getElementById("measurement-export");
  const saveButton = documentRef.getElementById("measurement-save");
  const routeFitButton = documentRef.getElementById("measurement-route-fit");
  const drawModeButton = documentRef.getElementById("measurement-draw-mode");
  const smoothCloseButton = documentRef.getElementById("measurement-smooth-close");
  const toggle = documentRef.getElementById("toggle-measurement");
  const canvas = documentRef.getElementById("map-canvas");
  if (!overlay || !svg || !readout || !summary || !clear || !undo || !exportButton || !saveButton || !routeFitButton || !drawModeButton || !smoothCloseButton || !toggle || !canvas) return;

  const active = Boolean(state.measurement.active);
  const points = state.measurement.points || [];
  const savedMeasurements = visibleSavedMeasurements(state);
  const showOverlay = active || savedMeasurements.length > 0;
  documentRef.body.classList.toggle("measurement-active", active);
  toggle.classList.toggle("active", active);
  toggle.setAttribute("aria-pressed", active ? "true" : "false");
  toggle.textContent = active ? "退出测量" : "测量";
  saveButton.textContent = state.measurement.editingMeasurementId ? "保存修改" : "保存";
  routeFitButton.classList.toggle("active", measurementRouteFitActive(state));
  routeFitButton.setAttribute("aria-pressed", measurementRouteFitActive(state) ? "true" : "false");
  routeFitButton.textContent = measurementRouteFitActive(state) ? "贴路" : "自由";
  routeFitButton.title = measurementRouteFitActive(state) ? "点击道路附近添加测量点" : "自由折线、曲线或面积测量";
  const drawMode = activeMeasurementDrawMode(state);
  const closed = activeMeasurementClosed(state);
  drawModeButton.disabled = measurementRouteFitActive(state);
  drawModeButton.classList.toggle("active", drawMode === MEASUREMENT_DRAW_CURVE);
  drawModeButton.setAttribute("aria-pressed", drawMode === MEASUREMENT_DRAW_CURVE ? "true" : "false");
  drawModeButton.textContent = measurementDrawModeLabel(drawMode);
  drawModeButton.title = measurementRouteFitActive(state) ? "贴路模式固定使用路线尺" : "切换面积尺、折线尺和连续采样曲线尺";
  smoothCloseButton.disabled = measurementRouteFitActive(state) || drawMode === MEASUREMENT_DRAW_RULER;
  smoothCloseButton.classList.toggle("active", Boolean(state.measurement.smooth && closed));
  smoothCloseButton.setAttribute("aria-pressed", state.measurement.smooth && closed ? "true" : "false");
  smoothCloseButton.textContent = measurementClosureLabel(state, drawMode, closed);
  smoothCloseButton.title = drawMode === MEASUREMENT_DRAW_AREA ? "切换直线闭合或平滑闭合" : "切换开放曲线或平滑闭合曲线";
  overlay.hidden = !showOverlay;
  readout.hidden = !active;
  clear.disabled = points.length === 0;
  undo.disabled = points.length === 0;
  exportButton.disabled = points.length === 0;
  saveButton.disabled = points.length < 2 || !state.map;
  svg.replaceChildren();
  if (!showOverlay) return;

  const rect = canvas.getBoundingClientRect();
  svg.setAttribute("viewBox", `0 0 ${Math.max(1, rect.width)} ${Math.max(1, rect.height)}`);
  appendSavedMeasurementShapes(documentRef, svg, state, savedMeasurements, rect);
  if (!active) return;

  const displayPoints = activeMeasurementDisplayPoints(state);
  const screenPoints = displayPoints.map(point => state.renderer.worldToScreen(point.x, point.y, rect));
  const controlScreenPoints = points.map(point => state.renderer.worldToScreen(point.x, point.y, rect));
  if (closed && screenPoints.length >= 3) {
    const polygon = documentRef.createElementNS("http://www.w3.org/2000/svg", "polygon");
    polygon.setAttribute("class", "measurement-area");
    polygon.setAttribute("points", screenPoints.map(point => `${roundMeasurementDisplay(point.x)},${roundMeasurementDisplay(point.y)}`).join(" "));
    svg.append(polygon);
  }
  if (screenPoints.length > 1) {
    const polyline = documentRef.createElementNS("http://www.w3.org/2000/svg", "polyline");
    polyline.setAttribute("class", "measurement-path");
    polyline.setAttribute("points", screenPoints.map(point => `${roundMeasurementDisplay(point.x)},${roundMeasurementDisplay(point.y)}`).join(" "));
    svg.append(polyline);
  }
  for (const [index, point] of controlScreenPoints.entries()) {
    const circle = documentRef.createElementNS("http://www.w3.org/2000/svg", "circle");
    circle.setAttribute("class", measurementPointClass(state, index));
    circle.dataset.measurementPoint = String(index);
    circle.setAttribute("cx", roundMeasurementDisplay(point.x));
    circle.setAttribute("cy", roundMeasurementDisplay(point.y));
    circle.setAttribute("r", "4.5");
    circle.setAttribute("tabindex", "0");
    circle.setAttribute("aria-label", `测量点 ${index + 1}`);
    circle.addEventListener("pointerdown", event => handleMeasurementPointPointerDown(event, state, documentRef, index));
    circle.addEventListener("contextmenu", event => event.preventDefault());
    circle.addEventListener("keydown", event => {
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      event.preventDefault();
      event.stopPropagation();
      deleteMeasurementPoint(state, documentRef, index);
    });
    svg.append(circle);
  }

  const units = normalizeUnitPreferences(readControlPreferences(documentRef).units);
  const distance = measurementDistance(displayPoints, {closed});
  const area = closed && displayPoints.length >= 3 ? measurementArea(displayPoints) : 0;
  const notice = state.measurement.notice ? `${state.measurement.notice} / ` : "";
  summary.textContent = `${notice}${measurementSummary(points.length, distance, area, units, editingMeasurementLabel(state), measurementDrawModeLabel(drawMode))}`;
}

function visibleSavedMeasurements(state) {
  if (state.renderer?.layerVisibility?.measurements === false) return [];
  const editingId = state.measurement.active ? state.measurement.editingMeasurementId : null;
  return (state.map?.measurements?.items || [])
    .filter(item => item?.id !== editingId && Array.isArray(item?.points) && item.points.length >= 1);
}

function appendSavedMeasurementShapes(documentRef, svg, state, measurements, rect) {
  if (!measurements.length || !state.renderer) return;
  for (const item of measurements) {
    const shapeClass = baseClass => measurementShapeClass(baseClass, state.renderer.objectHighlights, state.renderer.locateFlash, item.id);
    const displayPoints = measurementDisplayPoints(item, state.map);
    const screenPoints = displayPoints.map(point => state.renderer.worldToScreen(point.x, point.y, rect));
    if (screenPoints.length === 1 || item.type === "point") {
      const point = screenPoints[0];
      if (!point) continue;
      const circle = documentRef.createElementNS("http://www.w3.org/2000/svg", "circle");
      circle.setAttribute("class", shapeClass("measurement-object-point"));
      circle.dataset.measurementObject = String(item.id || "");
      circle.setAttribute("cx", roundMeasurementDisplay(point.x));
      circle.setAttribute("cy", roundMeasurementDisplay(point.y));
      circle.setAttribute("r", "4.8");
      svg.append(circle);
      continue;
    }
    if (screenPoints.length >= 3 && normalizeMeasurementRouteFit(item.routeFit) !== MEASUREMENT_ROUTE_FIT_ROADS && (item.closed || item.type === "polygon")) {
      const polygon = documentRef.createElementNS("http://www.w3.org/2000/svg", "polygon");
      polygon.setAttribute("class", shapeClass("measurement-object-area"));
      polygon.dataset.measurementObject = String(item.id || "");
      polygon.setAttribute("points", screenPoints.map(point => `${roundMeasurementDisplay(point.x)},${roundMeasurementDisplay(point.y)}`).join(" "));
      svg.append(polygon);
    }
    const polyline = documentRef.createElementNS("http://www.w3.org/2000/svg", "polyline");
    polyline.setAttribute("class", shapeClass("measurement-object-path"));
    polyline.dataset.measurementObject = String(item.id || "");
    polyline.setAttribute("points", screenPoints.map(point => `${roundMeasurementDisplay(point.x)},${roundMeasurementDisplay(point.y)}`).join(" "));
    svg.append(polyline);
  }
}

function undoMeasurementPoint(state, documentRef) {
  cancelMeasurementDrag(state, documentRef);
  if (state.measurement.points?.length) state.measurement.points.pop();
  updateMeasurementOverlay(state, documentRef);
}

function handleMeasurementPointPointerDown(event, state, documentRef, index) {
  if (shouldDeleteMeasurementPoint(event)) {
    event.preventDefault();
    event.stopPropagation();
    deleteMeasurementPoint(state, documentRef, index);
    return;
  }
  if (event.button !== 0) return;
  startMeasurementPointDrag(event, state, documentRef, index);
}

function shouldDeleteMeasurementPoint(event) {
  return event.button === 2 || event.altKey || event.shiftKey;
}

function shouldInsertMeasurementPoint(event) {
  return event.button === 0 && (event.altKey || event.shiftKey);
}

function findMeasurementInsertIndex(state, canvas, event) {
  const points = state.measurement.points || [];
  if (!state.renderer || points.length < 2) return -1;
  const rect = canvas.getBoundingClientRect();
  const target = {x: event.clientX - rect.left, y: event.clientY - rect.top};
  const screenPoints = points.map(point => state.renderer.worldToScreen(point.x, point.y, rect));
  const segmentCount = points.length >= 3 ? points.length : points.length - 1;
  let bestIndex = -1;
  let bestDistance = Infinity;
  for (let index = 0; index < segmentCount; index += 1) {
    const nextIndex = (index + 1) % points.length;
    const distance = distanceToMeasurementSegment(target, screenPoints[index], screenPoints[nextIndex]);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestIndex = index;
    }
  }
  return bestDistance <= 18 ? bestIndex : -1;
}

function distanceToMeasurementSegment(point, start, end) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (!lengthSquared) return Math.hypot(point.x - start.x, point.y - start.y);
  const t = clampMeasurementValue(((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared, 0, 1);
  const x = start.x + dx * t;
  const y = start.y + dy * t;
  return Math.hypot(point.x - x, point.y - y);
}

function deleteMeasurementPoint(state, documentRef, index) {
  const points = state.measurement.points;
  if (!Array.isArray(points) || index < 0 || index >= points.length) return;
  cancelMeasurementDrag(state, documentRef);
  points.splice(index, 1);
  updateMeasurementOverlay(state, documentRef);
}

function measurementPointFromPointer(state, documentRef, event) {
  if (measurementRouteFitActive(state)) {
    const snap = routeMeasurementSnapFromPointer(state, event);
    if (!snap) {
      state.measurement.notice = "贴路测量需要点击道路附近";
      setFileOperationStatus(documentRef, "贴路测量需要点击道路附近；切到“自由”可离开道路。");
      return null;
    }
    return snap.point;
  }
  const world = state.renderer.screenToWorld(event.clientX, event.clientY);
  return {
    x: clampMeasurementValue(world.x, 0, state.map.metadata.graphWidth),
    y: clampMeasurementValue(world.y, 0, state.map.metadata.graphHeight)
  };
}

function routeMeasurementSnapFromPointer(state, event) {
  if (!state.map || !state.renderer) return null;
  const world = state.renderer.screenToWorld(event.clientX, event.clientY);
  const maxDistanceWorld = measurementRouteFitThresholdWorld(state, event);
  const snap = findNearestRouteMeasurementPoint(state.map, world, maxDistanceWorld);
  if (!snap?.point) return null;
  return {
    ...snap,
    point: {
      x: clampMeasurementValue(snap.point.x, 0, state.map.metadata.graphWidth),
      y: clampMeasurementValue(snap.point.y, 0, state.map.metadata.graphHeight),
      cellStop: {
        routeId: snap.routeId,
        routeType: snap.routeType,
        segmentIndex: snap.segmentIndex,
        packCell: snap.packCell,
        x: snap.point.x,
        y: snap.point.y
      }
    }
  };
}

function measurementRouteFitThresholdWorld(state, event, thresholdPx = 18) {
  const world = state.renderer.screenToWorld(event.clientX, event.clientY);
  const shifted = state.renderer.screenToWorld(event.clientX + thresholdPx, event.clientY);
  const distance = Math.hypot(shifted.x - world.x, shifted.y - world.y);
  return Number.isFinite(distance) && distance > 0 ? distance : thresholdPx;
}

function measurementRouteFitActive(state) {
  return normalizeMeasurementRouteFit(state.measurement.routeFit) === MEASUREMENT_ROUTE_FIT_ROADS;
}

function activeMeasurementDrawMode(state) {
  return measurementRouteFitActive(state) ? MEASUREMENT_DRAW_ROUTE : state.measurement.drawMode || MEASUREMENT_DRAW_AREA;
}

function activeMeasurementClosed(state) {
  return !measurementRouteFitActive(state) && state.measurement.points?.length >= 3 && Boolean(state.measurement.closed);
}

function activeMeasurementObjectOptions(state) {
  const routeFit = normalizeMeasurementRouteFit(state.measurement.routeFit);
  const drawMode = activeMeasurementDrawMode(state);
  return {
    routeFit,
    drawMode,
    closed: activeMeasurementClosed(state),
    smooth: routeFit === MEASUREMENT_ROUTE_FIT_ROADS ? false : Boolean(state.measurement.smooth),
    sampling: {
      ...(state.measurement.sampling || {}),
      mode: drawMode === MEASUREMENT_DRAW_CURVE ? "continuous" : "click",
      rawPointCount: Math.max(state.measurement.points?.length || 0, Number(state.measurement.sampling?.rawPointCount) || 0)
    }
  };
}

function measurementDrawModeLabel(drawMode) {
  if (drawMode === MEASUREMENT_DRAW_ROUTE) return "路线尺";
  if (drawMode === MEASUREMENT_DRAW_CURVE) return "曲线尺";
  if (drawMode === MEASUREMENT_DRAW_RULER) return "折线尺";
  return "面积尺";
}

function measurementClosureLabel(state, drawMode, closed) {
  if (drawMode === MEASUREMENT_DRAW_ROUTE) return "路线开放";
  if (drawMode === MEASUREMENT_DRAW_RULER) return "开放折线";
  if (drawMode === MEASUREMENT_DRAW_CURVE) return closed ? "平滑闭合" : "开放曲线";
  return state.measurement.smooth ? "平滑闭合" : "直线闭合";
}

function activeMeasurementDisplayPoints(state) {
  const points = state.measurement.points || [];
  const routeFit = normalizeMeasurementRouteFit(state.measurement.routeFit);
  const cellStops = routeFit === MEASUREMENT_ROUTE_FIT_ROADS ? normalizeMeasurementCellStops([], points, points) : [];
  return measurementDisplayPoints({
    points,
    routeFit,
    cellStops,
    drawMode: activeMeasurementDrawMode(state),
    closed: activeMeasurementClosed(state),
    smooth: Boolean(state.measurement.smooth),
    sampling: state.measurement.sampling
  }, state.map);
}

function exportMeasurement(state, documentRef) {
  if (!state.map || !state.measurement.points?.length) return;
  const units = normalizeUnitPreferences(readControlPreferences(documentRef).units);
  const options = activeMeasurementObjectOptions(state);
  const {routeFit, drawMode, closed, smooth, sampling} = options;
  const cellStops = routeFit === MEASUREMENT_ROUTE_FIT_ROADS ? normalizeMeasurementCellStops([], state.measurement.points, state.measurement.points) : [];
  const points = state.measurement.points.map((point, index) => ({
    index,
    x: roundMeasurementExport(point.x),
    y: roundMeasurementExport(point.y)
  }));
  const displayPoints = measurementDisplayPoints({points: state.measurement.points, routeFit, cellStops, drawMode, closed, smooth, sampling}, state.map);
  const distance = measurementDistance(displayPoints, {closed});
  const area = closed && displayPoints.length >= 3 ? measurementArea(displayPoints) : 0;
  const payload = {
    type: "webgl-generator-measurement",
    version: 1,
    exportedAt: new Date().toISOString(),
    metadata: {
      seed: state.map.metadata?.seed || "",
      checksum: state.map.metadata?.checksum || "",
      graphWidth: state.map.metadata?.graphWidth || 0,
      graphHeight: state.map.metadata?.graphHeight || 0,
      pointCount: points.length,
      displayPointCount: displayPoints.length,
      routeFit,
      drawMode,
      closed,
      smooth,
      sampling,
      routeStopCount: cellStops.filter(Boolean).length
    },
    units: {
      distanceUnit: units.distanceUnit,
      areaUnit: units.areaUnit,
      mapScaleKmPerCm: units.mapScaleKmPerCm,
      customUnits: units.customUnits
    },
    summary: {
      distanceMapUnits: roundMeasurementExport(distance),
      distanceLabel: formatDisplayDistance(distance, units),
      areaMapUnits: roundMeasurementExport(area),
      areaLabel: area ? formatDisplayArea(area, units) : ""
    },
    points,
    cellStops,
    drawMode,
    closed,
    smooth,
    sampling
  };
  downloadText(documentRef, JSON.stringify(payload, null, 2), `${mapFileBaseName(state.map)}.measurement.json`, "application/json;charset=utf-8");
}

function saveCurrentMeasurement(state, documentRef) {
  if (!state.map || !state.measurement.points?.length) return;
  const context = {map: state.map};
  const options = activeMeasurementObjectOptions(state);
  if (state.measurement.editingMeasurementId) {
    const measurementId = state.measurement.editingMeasurementId;
    const command = createUpdateMeasurementPointsCommand(measurementId, state.measurement.points, options);
    const result = executeEditCommand(state, documentRef, command, {
      context,
      noopStatus: "测量对象没有可保存的形状变化，或点数不足。",
      preparePanelRefresh: targetState => {
        targetState.measurement.editingMeasurementId = null;
        targetState.measurement.points = [];
        targetState.measurement.sampling = {...targetState.measurement.sampling, rawPointCount: 0};
        targetState.panels.measurement?.setSelectedMeasurementId?.(measurementId);
      }
    });
    if (!result.executed) return;
    cancelMeasurementDrag(state, documentRef);
    updateMeasurementOverlay(state, documentRef);
    setFileOperationStatus(documentRef, `已更新测量对象 ${measurementId}。`);
    return;
  }

  const command = createSaveMeasurementCommand(state.measurement.points, options);
  const result = executeEditCommand(state, documentRef, command, {
    context,
    noopStatus: "至少需要 2 个测量点才能保存。",
    preparePanelRefresh: (targetState, executed, created) => {
      targetState.measurement.points = [];
      targetState.measurement.sampling = {...targetState.measurement.sampling, rawPointCount: 0};
      targetState.panels.measurement?.setSelectedMeasurementId?.(created?.id);
    }
  });
  if (!result.executed) return;
  const created = result.result;
  cancelMeasurementDrag(state, documentRef);
  updateMeasurementOverlay(state, documentRef);
  setFileOperationStatus(documentRef, `已保存测量对象 ${created?.name || created?.id || ""}。`);
}

function startMeasurementObjectEdit(state, row, documentRef) {
  const item = findMeasurement(state.map, row.id);
  if (!item || !Array.isArray(item.points) || item.points.length < 1) return;
  cancelMeasurementDrag(state, documentRef);
  state.measurement.editingMeasurementId = item.id;
  state.measurement.points = item.points.map((point, index) => ({
    x: point.x,
    y: point.y,
    ...(item.cellStops?.[index] ? {cellStop: item.cellStops[index]} : {})
  }));
  state.measurement.routeFit = normalizeMeasurementRouteFit(item.routeFit);
  state.measurement.drawMode = item.drawMode || (item.closed ? MEASUREMENT_DRAW_AREA : MEASUREMENT_DRAW_RULER);
  state.measurement.closed = Boolean(item.closed);
  state.measurement.smooth = Boolean(item.smooth);
  state.measurement.sampling = {...state.measurement.sampling, ...(item.sampling || {}), rawPointCount: item.sampling?.rawPointCount || item.points.length};
  startMeasurementMode(state, documentRef, {status: ""});
  state.panels.measurement?.setSelectedMeasurementId?.(item.id);
  locateMeasurement(state, {...row, points: item.points}, documentRef);
  updateMeasurementOverlay(state, documentRef);
  setFileOperationStatus(documentRef, `正在编辑测量对象 ${item.name || item.id}，拖动、插入或删除节点后可保存修改。`);
}

function locateMeasurement(state, row, documentRef) {
  const object = measurementObject(row);
  const locate = () => locateMeasurementBounds(state, row);
  if (typeof state.locateAndSelectObject === "function") {
    return state.locateAndSelectObject("measurement-panel", object, {
      locate,
      afterSelect: () => state.panels.measurement?.setSelectedMeasurementId?.(row.id)
    });
  }
  const located = locate();
  if (located) state.selectionStore?.setSelection({object});
  refreshRuntimeAndPickPanels(documentRef, state);
  return located;
}

function locateMeasurementBounds(state, row, options = {}) {
  const bounds = measurementBounds(row, 48, state.map);
  return bounds ? state.renderer.locateBounds(bounds, {
    status: `measurement ${row.id}`,
    padding: options.padding,
    minScale: options.minScale ?? (row.pointCount <= 2 ? 2.2 : 1.4),
    maxScale: options.maxScale ?? 18
  }) : false;
}

function measurementObject(row) {
  return measurementHighlightObject(row);
}

function exportMeasurementObjects(state, documentRef, rows, exportAction = state.runtimeActions?.data?.exportMeasurements) {
  try {
    const measurementIds = (rows || []).map(row => String(row?.id || "")).filter(Boolean);
    const result = exportAction({measurementIds, download: true, includeText: false});
    setFileOperationStatus(documentRef, `测量对象已导出，共 ${result.metadata.measurements} 条。`);
    return result;
  } catch (error) {
    reportFileOperationError(documentRef, "测量对象导出失败", error);
    return null;
  }
}

function startMeasurementPointDrag(event, state, documentRef, index) {
  if (!state.measurement.active || !state.map || !state.renderer) return;
  event.preventDefault();
  event.stopPropagation();
  const view = documentRef.defaultView || window;
  const pointBefore = {...state.measurement.points[index]};
  const captureTarget = state.renderer.overlay || event.currentTarget;
  const drag = {
    pointerId: event.pointerId,
    index,
    move: moveEvent => {
      if (moveEvent.pointerId !== drag.pointerId) return;
      moveEvent.preventDefault();
      moveEvent.stopPropagation();
      moveMeasurementPoint(state, moveEvent);
      updateMeasurementOverlay(state, documentRef);
    },
    end: endEvent => {
      if (endEvent.pointerId !== drag.pointerId) return;
      endEvent.preventDefault();
      endEvent.stopPropagation();
      drag.session.finish(endEvent.type, endEvent);
    }
  };
  state.measurement.drag = drag;
  capturePointer(captureTarget, event.pointerId);
  drag.session = beginDirectManipulationSession({
    kind: "measurement-point",
    pointerId: event.pointerId,
    captureTarget,
    onRollback: () => {
      const point = state.measurement.points?.[index];
      if (!point) return;
      point.x = pointBefore.x;
      point.y = pointBefore.y;
      if ("cellStop" in pointBefore) point.cellStop = pointBefore.cellStop;
      else delete point.cellStop;
    },
    onCleanup: () => {
      view.removeEventListener("pointermove", drag.move, true);
      view.removeEventListener("pointerup", drag.end, true);
      view.removeEventListener("pointercancel", drag.end, true);
      captureTarget?.removeEventListener?.("lostpointercapture", drag.end, true);
      if (state.measurement.drag === drag) state.measurement.drag = null;
      updateMeasurementOverlay(state, documentRef);
    }
  });
  moveMeasurementPoint(state, event);
  view.addEventListener("pointermove", drag.move, true);
  view.addEventListener("pointerup", drag.end, true);
  view.addEventListener("pointercancel", drag.end, true);
  captureTarget?.addEventListener?.("lostpointercapture", drag.end, true);
  updateMeasurementOverlay(state, documentRef);
}

function moveMeasurementPoint(state, event) {
  const drag = state.measurement.drag;
  const point = state.measurement.points?.[drag?.index];
  if (!point || !state.map || !state.renderer) return;
  if (measurementRouteFitActive(state)) {
    const snap = routeMeasurementSnapFromPointer(state, event);
    if (!snap) return;
    point.x = snap.point.x;
    point.y = snap.point.y;
    point.cellStop = snap.point.cellStop;
    return;
  }
  const world = state.renderer.screenToWorld(event.clientX, event.clientY);
  point.x = clampMeasurementValue(world.x, 0, state.map.metadata.graphWidth);
  point.y = clampMeasurementValue(world.y, 0, state.map.metadata.graphHeight);
  delete point.cellStop;
}

function cancelMeasurementDrag(state, documentRef, reason = "cancel") {
  const drag = state.measurement.drag;
  if (!drag) return;
  drag.session?.cancel(reason);
}

function measurementPointClass(state, index) {
  return state.measurement.drag?.index === index ? "measurement-point dragging" : "measurement-point";
}

function measurementSummary(pointCount, distance, area, units, editingLabel = "", modeLabel = "") {
  const prefix = editingLabel ? `编辑 ${editingLabel} / ` : "";
  const mode = modeLabel ? `${modeLabel} / ` : "";
  if (pointCount === 0) return `${prefix}${mode}${modeLabel === "曲线尺" ? "按住并拖动地图连续采样" : "点击地图添加起点"}`;
  if (pointCount === 1) return `${prefix}${mode}${modeLabel === "曲线尺" ? "继续拖动采样曲线" : "继续点击添加测量点"}`;
  const distanceText = `${mode}${pointCount} 点 / 总长 ${formatDisplayDistance(distance, units)}`;
  if (pointCount < 3) return `${prefix}${distanceText}`;
  return `${prefix}${distanceText} / 面积 ${formatDisplayArea(area, units)}`;
}

function editingMeasurementLabel(state) {
  const item = findMeasurement(state.map, state.measurement.editingMeasurementId);
  return item?.name || item?.id || "";
}

function clampMeasurementValue(value, min, max) {
  const number = Number(value);
  if (!Number.isFinite(number)) return min;
  return Math.max(min, Math.min(max, number));
}

function roundMeasurementDisplay(value) {
  return Math.round(value * 10) / 10;
}

function roundMeasurementExport(value) {
  return Math.round(Number(value || 0) * 1000) / 1000;
}

function bindHeightEditing(canvas, state, documentRef) {
  let releasing = null;
  const waiting = [];
  const register = (type, handle) => canvas.addEventListener(type, event => {
    if (releasing && state.heightEdit.activeStroke !== releasing) {
      releasing = null;
      waiting.length = 0;
    }
    if (releasing && state.panels.height?.getBrush()?.active) {
      if (!waiting.length && type === "pointermove" && !event.buttons) return;
      if (type === "pointerdown") {
        if (!isPrimaryPointerDown(event)) return;
        capturePointer(canvas, event.pointerId);
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      waiting.push({handle, event, map: state.map});
    } else handle(event);
  }, true);
  register("pointerdown", event => {
    const brush = state.panels.height?.getBrush();
    if (!brush?.active || !state.map) return;
    if (!isPrimaryPointerDown(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (state.heightEdit.activeStroke) return;
    if (state.heightEdit.terrainSelectionBox) {
      handleHeightSelectionBoxClick(state, event, documentRef);
      return;
    }
    if (state.heightEdit.terrainSelectionPoint) {
      handleHeightSelectionPointClick(state, event, documentRef);
      return;
    }
    if (state.heightEdit.terrainSelectionPaintPending) {
      startHeightSelectionPaint(state, event, documentRef, canvas);
      return;
    }
    clearHeightTransformPreview(state);
    if (brush.action === "line") {
      handleHeightLineClick(state, event, brush, documentRef);
      return;
    }
    if (brush.action === "fill") {
      state.heightEdit.fillHoverCell = null;
      state.heightEdit.fillPreview = null;
    }
    state.heightEdit.activeStroke = {
      pointerId: event.pointerId,
      pointers: [],
      originalPackHeights: new Map(),
      originals: new Map(),
      seed: ++state.heightEdit.strokeSeed,
      iteration: 0
    };
    capturePointer(canvas, event.pointerId);
    scheduleHeightBrushAtEvent(state, event, documentRef);
  });

  register("pointermove", event => {
    const brush = state.panels.height?.getBrush();
    if (state.heightEdit.terrainSelectionPaint?.pointerId === event.pointerId) {
      event.preventDefault();
      event.stopImmediatePropagation();
      scheduleHeightSelectionPaintAtEvent(state, event, documentRef);
      return;
    }
    if (!state.heightEdit.activeStroke && brush?.active) {
      state.pick = state.renderer.pickClientPoint(event.clientX, event.clientY);
      updatePickPanel(documentRef, state);
    }
    if (state.heightEdit.terrainSelectionBox?.start) {
      updateHeightSelectionBoxPreview(documentRef, state.heightEdit.terrainSelectionBox.start, event.clientX, event.clientY);
      return;
    }
    if (!state.heightEdit.activeStroke && brush?.active && brush.action === "fill") {
      updateHeightFillPreviewAtEvent(state, event, brush, documentRef);
      return;
    }
    if (!state.heightEdit.activeStroke && brush?.active && brush.action === "line" && state.heightEdit.lineStart) {
      updateHeightLinePreview(documentRef, state.heightEdit.lineStart, event.clientX, event.clientY);
      return;
    }
    if (!state.heightEdit.activeStroke || state.heightEdit.activeStroke.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    scheduleHeightBrushAtEvent(state, event, documentRef);
  });

  register("pointerup", event => {
    if (state.heightEdit.terrainSelectionPaint?.pointerId === event.pointerId) {
      event.preventDefault();
      event.stopImmediatePropagation();
      flushScheduledHeightSelectionPaint(state, documentRef, event);
      finishHeightSelectionPaint(state, documentRef);
      releasePointer(canvas, event.pointerId);
      return;
    }
    if (!state.heightEdit.activeStroke || state.heightEdit.activeStroke.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const stroke = state.heightEdit.activeStroke;
    stroke.released = true;
    releasePointer(canvas, event.pointerId);
    const finish = changed => {
      if (state.heightEdit.activeStroke !== stroke) {
        if (releasing === stroke) waiting.length = 0;
        return;
      }
      const commitTrace = finishHeightStroke(state, documentRef);
      try {
        if (changed && !commitTrace?.changedCells) state.renderer.draw({updateOverlay: false, checkGlError: false});
        updateHeightPanel(state, {includeMapSummary: false});
        scheduleHeightPanelSummary(state, documentRef);
      } finally {
        if (commitTrace) {
          state.heightEdit.lastCommitPerformance = finishHeightBrushCommitTrace(commitTrace, {
            changedCells: commitTrace.changedCells,
            renderer: state.renderer?.getPerformanceEvents?.() || null
          });
          state.heightEdit.activeCommitTrace = null;
        }
      }
    };
    const changed = flushScheduledHeightBrush(state, documentRef, event, {draw: false});
    if (!changed?.then) return finish(changed);
    releasing = stroke;
    void changed.then(finish).finally(() => {
      if (releasing !== stroke) return;
      releasing = null;
      while (!releasing && waiting.length) {
        const input = waiting.shift();
        if (input.map === state.map && state.panels.height?.getBrush()?.active) input.handle(input.event);
      }
    });
  });

  register("pointercancel", event => {
    if (state.heightEdit.terrainSelectionPaint?.pointerId === event.pointerId) {
      cancelScheduledHeightSelectionPaint(state, documentRef);
      cancelHeightSelectionPaint(state);
      releasePointer(canvas, event.pointerId);
      updateHeightPanel(state);
      updateEditingInteractionLock(state, documentRef);
      return;
    }
    if (!state.heightEdit.activeStroke || state.heightEdit.activeStroke.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    cancelScheduledHeightBrush(state, documentRef);
    rollbackCanvasToolStroke(state, "height");
    releasePointer(canvas, event.pointerId);
    updateHeightPanel(state);
  });

  canvas.addEventListener("pointerleave", event => {
    const brush = state.panels.height?.getBrush();
    const enteringShortcutHelp = event.relatedTarget?.closest?.(".hover-shortcut-help");
    if (!state.heightEdit.activeStroke && brush?.active && !enteringShortcutHelp) {
      state.pick = null;
      updatePickPanel(documentRef, state);
    }
    if (state.heightEdit.activeStroke || !brush?.active || brush.action !== "fill") return;
    state.heightEdit.fillHoverCell = null;
    state.heightEdit.fillPreview = null;
    state.panels.height?.updateFillPreview?.(null);
  }, true);
}

function updateHeightFillPreviewAtEvent(state, event, brush, documentRef) {
  const pick = state.renderer.pickClientPoint(event.clientX, event.clientY);
  state.pick = pick;
  updatePickPanel(documentRef, state);
  const gridCell = Number.isInteger(pick?.gridCell) && pick.gridCell >= 0 ? pick.gridCell : null;
  if (state.heightEdit.fillHoverCell === gridCell) return;
  state.heightEdit.fillHoverCell = gridCell;
  state.heightEdit.fillPreview = inspectHeightFillTarget(state.map, gridCell, brush);
  state.panels.height?.updateFillPreview?.(state.heightEdit.fillPreview);
}

function handleHeightLineClick(state, event, brush, documentRef) {
  const point = state.renderer.screenToWorld(event.clientX, event.clientY);
  const start = state.heightEdit.lineStart;
  if (!start) {
    state.heightEdit.lineStart = {point, clientX: event.clientX, clientY: event.clientY};
    state.heightEdit.lastNotice = "已选择线段起点，移动指针预览并单击终点。";
    updateHeightLinePreview(documentRef, state.heightEdit.lineStart, event.clientX, event.clientY);
    updateHeightPanel(state, {includeMapSummary: false});
    return;
  }

  const stroke = {originals: new Map()};
  const changes = getHeightLineChanges(state.map, start.point, point, brush, stroke);
  cancelHeightLine(state, documentRef);
  state.heightEdit.lastNotice = stroke.notice || "";
  if (!changes.length) {
    state.heightEdit.lastAffected = 0;
    state.heightEdit.lastHeight = "none";
    state.heightEdit.lastDelta = "none";
    updateHeightPanel(state, {includeMapSummary: false});
    return;
  }

  state.heightEdit.lastAffected = changes.length;
  state.heightEdit.lastHeight = summarizeChangedHeights(changes);
  state.heightEdit.lastDelta = summarizeChangedHeightDelta(changes);
  const label = Number(brush.linePower) < 0 ? "线段沟槽" : "线段山脊";
  executeEditCommand(state, documentRef, createApplyHeightBrushCommand(changes, {label}), {
    context: {map: state.map},
    refresh: refreshAfterEdit,
    refreshPanels: false
  });
  updateHeightPanel(state, {includeMapSummary: false});
}

function updateHeightLinePreview(documentRef, start, clientX, clientY) {
  const stage = documentRef.querySelector(".map-stage");
  if (!stage || !start) return;
  let line = stage.querySelector(".height-line-preview");
  if (!line) {
    line = documentRef.createElement("div");
    line.className = "height-line-preview";
    stage.append(line);
  }
  const rect = stage.getBoundingClientRect();
  const x1 = start.clientX - rect.left;
  const y1 = start.clientY - rect.top;
  const x2 = clientX - rect.left;
  const y2 = clientY - rect.top;
  line.style.left = `${x1}px`;
  line.style.top = `${y1}px`;
  line.style.width = `${Math.hypot(x2 - x1, y2 - y1)}px`;
  line.style.transform = `rotate(${Math.atan2(y2 - y1, x2 - x1)}rad)`;
}

function handleHeightSelectionBoxClick(state, event, documentRef) {
  const pending = state.heightEdit.terrainSelectionBox;
  if (!pending) return;
  const point = state.renderer.screenToWorld(event.clientX, event.clientY);
  if (!pending.start) {
    pending.start = {point, clientX: event.clientX, clientY: event.clientY};
    state.heightEdit.lastNotice = "已选择矩形起角，移动指针预览并单击对角。";
    updateHeightSelectionBoxPreview(documentRef, pending.start, event.clientX, event.clientY);
    updateHeightPanel(state);
    updateEditingInteractionLock(state, documentRef);
    return;
  }
  const selection = composeHeightCellSelection(state.map, state.heightEdit.terrainSelection?.cellIds, {
    ...pending.request,
    fromPoint: pending.start.point,
    toPoint: point
  });
  cancelHeightSelectionBox(state, documentRef);
  if (!selection.summary.valid) {
    state.heightEdit.lastNotice = selection.summary.notice;
    updateHeightPanel(state);
    updateEditingInteractionLock(state, documentRef);
    return;
  }
  const summary = commitHeightTerrainSelection(state, selection);
  state.heightEdit.lastNotice = summary.notice;
  updateHeightPanel(state);
  updateEditingInteractionLock(state, documentRef);
}

function handleHeightSelectionPointClick(state, event, documentRef) {
  const pending = state.heightEdit.terrainSelectionPoint;
  if (!pending) return;
  const pick = state.renderer.pickClientPoint(event.clientX, event.clientY);
  const selection = composeHeightCellSelection(state.map, state.heightEdit.terrainSelection?.cellIds, {
    ...pending.request,
    centerCell: pick?.gridCell
  });
  cancelHeightSelectionPoint(state);
  if (!selection.summary.valid) {
    state.heightEdit.lastNotice = selection.summary.notice;
    updateHeightPanel(state);
    updateEditingInteractionLock(state, documentRef);
    return;
  }
  state.pick = pick;
  updatePickPanel(documentRef, state);
  const summary = commitHeightTerrainSelection(state, selection);
  state.heightEdit.lastNotice = summary.notice;
  updateHeightPanel(state);
  updateEditingInteractionLock(state, documentRef);
}

function startHeightSelectionPaint(state, event, documentRef, canvas) {
  const pending = state.heightEdit.terrainSelectionPaintPending;
  if (!pending) return;
  state.heightEdit.terrainSelectionPaintPending = null;
  state.heightEdit.terrainSelectionPaint = {
    request: pending.request,
    pointerId: event.pointerId,
    candidateCellIds: new Set(),
    stampCount: 0,
    lastCenterCell: null,
    lastCenterPoint: null,
    previewSelection: null,
    invalidNotice: ""
  };
  capturePointer(canvas, event.pointerId);
  applyHeightSelectionPaintAtEvent(state, event, documentRef);
  updateEditingInteractionLock(state, documentRef);
}

function scheduleHeightSelectionPaintAtEvent(state, event, documentRef) {
  state.heightEdit.pendingSelectionPaintPointer = {pointerId: event.pointerId, clientX: event.clientX, clientY: event.clientY};
  if (state.heightEdit.selectionPaintFrame) return;
  const view = documentRef.defaultView;
  const run = () => {
    state.heightEdit.selectionPaintFrame = 0;
    const pointer = state.heightEdit.pendingSelectionPaintPointer;
    state.heightEdit.pendingSelectionPaintPointer = null;
    if (!pointer || state.heightEdit.terrainSelectionPaint?.pointerId !== pointer.pointerId) return;
    applyHeightSelectionPaintAtEvent(state, pointer, documentRef);
  };
  state.heightEdit.selectionPaintFrame = typeof view?.requestAnimationFrame === "function" ? view.requestAnimationFrame(run) : view?.setTimeout?.(run, 0) || 0;
}

function flushScheduledHeightSelectionPaint(state, documentRef, finalPointer = null) {
  const pointer = state.heightEdit.pendingSelectionPaintPointer;
  cancelScheduledHeightSelectionPaint(state, documentRef);
  const resolvedPointer = finalPointer && state.heightEdit.terrainSelectionPaint?.pointerId === finalPointer.pointerId ? finalPointer : pointer;
  if (resolvedPointer && state.heightEdit.terrainSelectionPaint?.pointerId === resolvedPointer.pointerId) applyHeightSelectionPaintAtEvent(state, resolvedPointer, documentRef);
}

function cancelScheduledHeightSelectionPaint(state, documentRef) {
  const frame = state.heightEdit.selectionPaintFrame;
  const view = documentRef?.defaultView;
  if (frame && typeof view?.cancelAnimationFrame === "function") view.cancelAnimationFrame(frame);
  else if (frame) view?.clearTimeout?.(frame);
  state.heightEdit.selectionPaintFrame = 0;
  state.heightEdit.pendingSelectionPaintPointer = null;
}

function applyHeightSelectionPaintAtEvent(state, event, documentRef) {
  const active = state.heightEdit.terrainSelectionPaint;
  if (!active) return;
  const pick = state.renderer.pickClientPoint(event.clientX, event.clientY);
  state.pick = pick;
  updatePickPanel(documentRef, state);
  const gridCell = Number.isInteger(pick?.gridCell) && pick.gridCell >= 0 ? pick.gridCell : null;
  const centerPoint = state.renderer.screenToWorld(event.clientX, event.clientY);
  if (gridCell === null || !Number.isFinite(centerPoint?.x) || !Number.isFinite(centerPoint?.y)) return;
  if (active.lastCenterPoint && Math.hypot(centerPoint.x - active.lastCenterPoint.x, centerPoint.y - active.lastCenterPoint.y) < 0.01) return;
  active.lastCenterCell = gridCell;
  active.lastCenterPoint = centerPoint;
  const stamp = createHeightCursorRadiusSelection(state.map, gridCell, {
    scope: active.request.scope,
    radius: active.request.radius,
    centerPoint
  });
  if (!stamp.summary.valid) {
    active.invalidNotice = stamp.summary.notice;
    state.heightEdit.lastNotice = stamp.summary.notice;
    updateHeightPanel(state, {includeMapSummary: false});
    return;
  }
  const previousCount = active.candidateCellIds.size;
  for (const cellId of stamp.cellIds) active.candidateCellIds.add(cellId);
  if (active.candidateCellIds.size === previousCount) return;
  active.stampCount += 1;
  const selection = composeHeightCellSelection(state.map, state.heightEdit.terrainSelection?.cellIds, {
    ...active.request,
    candidateCellIds: active.candidateCellIds,
    stampCount: active.stampCount
  });
  if (!selection.summary.valid) {
    active.previewSelection = null;
    active.invalidNotice = selection.summary.notice;
    restoreHeightTerrainSelectionBuffer(state);
    state.heightEdit.lastNotice = selection.summary.notice;
    updateHeightPanel(state, {includeMapSummary: false});
    return;
  }
  active.previewSelection = selection;
  active.invalidNotice = "";
  const feather = createHeightCellSelectionFeather(state.map, selection.cellIds, {rings: state.heightEdit.terrainSelectionFeather});
  const rendererPreview = state.renderer?.setHeightCellSelection?.(selection.cellIds, {weights: feather.summary.valid ? feather.weights : null, draw: false}) || null;
  state.renderer?.draw({updateOverlay: false, checkGlError: false});
  state.heightEdit.lastNotice = `画笔选区预览 ${selection.summary.count} cells（${active.stampCount} stamps${rendererPreview ? ` / GPU ${rendererPreview.triangleCount} triangles` : ""}）。`;
  updateHeightPanel(state, {includeMapSummary: false});
}

function finishHeightSelectionPaint(state, documentRef) {
  const active = state.heightEdit.terrainSelectionPaint;
  state.heightEdit.terrainSelectionPaint = null;
  state.brushCursorPreview?.clear();
  if (!active?.previewSelection?.summary.valid || active.invalidNotice) {
    restoreHeightTerrainSelectionBuffer(state);
    state.heightEdit.lastNotice = active?.invalidNotice || "画笔没有形成有效选区，未提交。";
    updateHeightPanel(state);
    updateEditingInteractionLock(state, documentRef);
    return false;
  }
  const summary = commitHeightTerrainSelection(state, active.previewSelection);
  state.heightEdit.lastNotice = summary.notice;
  updateHeightPanel(state);
  updateEditingInteractionLock(state, documentRef);
  return true;
}

function updateHeightSelectionBoxPreview(documentRef, start, clientX, clientY) {
  const stage = documentRef.querySelector(".map-stage");
  if (!stage || !start) return;
  let box = stage.querySelector(".height-selection-box-preview");
  if (!box) {
    box = documentRef.createElement("div");
    box.className = "height-selection-box-preview";
    stage.append(box);
  }
  const rect = stage.getBoundingClientRect();
  const x1 = start.clientX - rect.left;
  const y1 = start.clientY - rect.top;
  const x2 = clientX - rect.left;
  const y2 = clientY - rect.top;
  box.style.left = `${Math.min(x1, x2)}px`;
  box.style.top = `${Math.min(y1, y2)}px`;
  box.style.width = `${Math.abs(x2 - x1)}px`;
  box.style.height = `${Math.abs(y2 - y1)}px`;
}

function cancelHeightSelectionBox(state, documentRef) {
  state.heightEdit.terrainSelectionBox = null;
  documentRef.querySelector(".height-selection-box-preview")?.remove();
}

function cancelHeightSelectionPoint(state) {
  state.heightEdit.terrainSelectionPoint = null;
}

function cancelHeightSelectionPaint(state) {
  const active = state.heightEdit.terrainSelectionPaint;
  const hadPreview = Boolean(active?.previewSelection);
  cancelScheduledHeightSelectionPaint(state, state.renderer?.canvas?.ownerDocument);
  if (active) releasePointer(state.renderer?.canvas, active.pointerId);
  state.heightEdit.terrainSelectionPaintPending = null;
  state.heightEdit.terrainSelectionPaint = null;
  state.brushCursorPreview?.clear();
  if (hadPreview) restoreHeightTerrainSelectionBuffer(state);
}

function cancelHeightLine(state, documentRef) {
  state.heightEdit.lineStart = null;
  state.heightEdit.fillHoverCell = null;
  state.heightEdit.fillPreview = null;
  clearHeightTransformPreview(state);
  cancelHeightSelectionBox(state, documentRef);
  cancelHeightSelectionPoint(state);
  cancelHeightSelectionPaint(state);
  documentRef.querySelector(".height-line-preview")?.remove();
}

function clearHeightTransformPreview(state, {draw = true} = {}) {
  state.panels.height?.updateConditionalTransformPreview?.(null);
  state.panels.height?.updateGlobalToolPreview?.(null);
  state.panels.height?.updateTerrainTemplatePreview?.(null);
  state.panels.height?.updateTerrainProgramPreview?.(null);
  state.panels.height?.updateSeafloorResetPreview?.(null);
  state.renderer?.clearHeightTransformPreview?.({draw});
}

function clearHeightTerrainSelection(state, {draw = true} = {}) {
  state.heightEdit.terrainSelection = null;
  state.panels.height?.updateTerrainSelection?.(null, false);
  state.renderer?.clearHeightCellSelection?.({draw});
}

function commitHeightTerrainSelection(state, selection, {useForTools = true, featherRings = state.heightEdit.terrainSelectionFeather} = {}) {
  clearHeightTransformPreview(state, {draw: false});
  const cellSet = createHeightCellSelectionSet(selection.cellIds);
  const feather = createHeightCellSelectionFeather(state.map, selection.cellIds, {rings: featherRings});
  const featherWeights = feather.summary.valid ? feather.weights : new Map([...cellSet].map(gridCell => [gridCell, 1]));
  const rendererSelection = state.renderer?.setHeightCellSelection?.(selection.cellIds, {weights: featherWeights}) || null;
  const summary = {...selection.summary, feather: feather.summary, rendererSelection};
  state.heightEdit.terrainSelection = {cellIds: selection.cellIds, cellSet, featherWeights, featherRings: feather.summary.rings, summary, useForTools: Boolean(useForTools)};
  state.panels.height?.updateTerrainSelection?.(summary, useForTools);
  return summary;
}

function updateHeightTerrainSelectionFeather(state, rings) {
  const selection = state.heightEdit.terrainSelection;
  if (!selection?.cellIds?.length) return null;
  const feather = createHeightCellSelectionFeather(state.map, selection.cellIds, {rings});
  if (!feather.summary.valid) return feather.summary;
  const rendererSelection = state.renderer?.setHeightCellSelection?.(selection.cellIds, {weights: feather.weights}) || null;
  selection.featherWeights = feather.weights;
  selection.featherRings = feather.summary.rings;
  selection.summary = {...selection.summary, feather: feather.summary, rendererSelection};
  state.panels.height?.updateTerrainSelection?.(selection.summary, selection.useForTools);
  return feather.summary;
}

function clearSavedHeightTerrainSelection(state) {
  state.heightEdit.terrainSelectionSaved = null;
  state.panels.height?.updateTerrainSelectionSaved?.(null);
}

function restoreHeightTerrainSelectionBuffer(state) {
  const selection = state.heightEdit.terrainSelection;
  if (selection?.cellIds?.length) return state.renderer?.setHeightCellSelection?.(selection.cellIds, {weights: selection.featherWeights}) || null;
  return state.renderer?.clearHeightCellSelection?.() || null;
}

function heightToolAllowedCells(state) {
  const selection = state.heightEdit.terrainSelection;
  if (!selection?.useForTools) return null;
  return selection.featherRings > 0 ? selection.featherWeights : selection.cellSet;
}

function heightTemplateAllowedCells(state) {
  const selection = state.heightEdit.terrainSelection;
  if (!selection) return null;
  return selection.featherRings > 0 ? selection.featherWeights : selection.cellSet;
}

function resolveHeightSelectionCenterCell(state, canvas, documentRef) {
  if (Number.isInteger(state.pick?.gridCell) && state.pick.gridCell >= 0) return state.pick.gridCell;
  const rect = canvas?.getBoundingClientRect?.();
  if (!rect?.width || !rect?.height) return null;
  const pick = state.renderer?.pickClientPoint?.(rect.left + rect.width / 2, rect.top + rect.height / 2) || null;
  state.pick = pick;
  updatePickPanel(documentRef, state);
  return Number.isInteger(pick?.gridCell) && pick.gridCell >= 0 ? pick.gridCell : null;
}

function bindStateEditing(canvas, state, documentRef) {
  canvas.addEventListener("pointerdown", event => {
    if (state.stateEdit.deleteMode && state.map) {
      if (!isPrimaryPointerDown(event)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const stateId = getStateIdAtEvent(state, event);
      if (!Number.isInteger(stateId) || stateId <= 0) return;
      const targetDocument = canvas.ownerDocument || document;
      const result = executeDeleteWithPreflight(state, targetDocument, {
        kind: OBJECT_KIND.STATE,
        ids: [stateId],
        createCommand: id => createDeleteStateCommand(id),
        label: "画布删除国家",
        confirmation: "none",
        executeOptions: {
          refresh: refreshAfterStateEdit,
          preparePanelRefresh: targetState => {
            targetState.stateEdit.deleteMode = false;
            targetState.stateEdit.lastAffected = 0;
            targetState.selectionStore.clear();
            targetState.panels.state?.setTargetStateId(0);
          }
        }
      });
      if (!result.executed) return;
      completeCanvasToolMode(state, targetDocument, CANVAS_TOOL_MODE.STATE_DELETE, {command: result.execution?.command});
      return;
    }
    if (state.stateEdit.addMode && state.map) {
      if (!isPrimaryPointerDown(event)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const pick = state.renderer.pickClientPoint(event.clientX, event.clientY, {cellOnly: true});
      if (!Number.isInteger(pick?.gridCell) || pick.gridCell < 0) return;
      const command = createAddStateAtCellCommand(pick.gridCell);
      const trace = createHeightBrushCommitTrace({kind: "state-add", gridCell: pick.gridCell});
      const execution = executeEditCommand(state, canvas.ownerDocument || document, command, {
        context: {map: state.map},
        noopStatus: current => current.getInspection?.()?.summary || "目标 grid cell 无效或不能创建国家。",
        refresh: refreshAfterStateEdit,
        preparePanelRefresh: (targetState, executed, result) => {
          targetState.stateEdit.addMode = false;
          targetState.stateEdit.lastAffected = result?.cells || 0;
          targetState.stateEdit.sourceStateId = result?.stateId || null;
          if (!Number.isInteger(result?.stateId)) return;
          const stateObject = resolveObject(targetState.map, {kind: OBJECT_KIND.STATE, id: result.stateId}) || {kind: OBJECT_KIND.STATE, id: result.stateId};
          targetState.panels.state?.setTargetStateId(result.stateId);
          targetState.selectionStore.setSelection({object: stateObject});
        },
        throwOnError: false,
        performanceTrace: trace
      });
      if (!execution.executed) return;
      measureHeightBrushCommitStage(trace, "completeMode", () => completeCanvasToolMode(state, canvas.ownerDocument || document, CANVAS_TOOL_MODE.STATE_ADD, {command: execution.command}));
      const sample = finishHeightBrushCommitTrace(trace);
      state.healthMonitor?.recordCanvasSample?.("state-add", {
        durationMs: sample.totalMs,
        cells: execution.result?.cells || 0,
        stages: sample.stages,
        apply: command.getLastApplyPerformance?.() || null
      });
      return;
    }
    if (!state.panels.state?.getBrush().active || !state.map) return;
    if (!isPrimaryPointerDown(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const sourceStateId = getStateIdAtEvent(state, event);
    state.stateEdit.activeStroke = {
      pointerId: event.pointerId,
      originals: new Map(),
      originalPackStates: new Map(),
      boundaryScan: createStateBrushPreparation(state.map),
      revision: state.mapRevision.mapRevision,
      sourceStateId
    };
    state.stateEdit.lastPointer = {clientX: event.clientX, clientY: event.clientY};
    state.stateEdit.sourceStateId = sourceStateId;
    capturePointer(canvas, event.pointerId);
    applyStateBrushAtEvent(state, event);
  }, true);

  canvas.addEventListener("pointermove", event => {
    if (!state.stateEdit.activeStroke || state.stateEdit.activeStroke.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    applyStateBrushAtEvent(state, event);
  }, true);

  canvas.addEventListener("pointerup", event => {
    if (!state.stateEdit.activeStroke || state.stateEdit.activeStroke.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    finishStateStroke(state, documentRef);
    releasePointer(canvas, event.pointerId);
  }, true);

  canvas.addEventListener("pointercancel", event => {
    if (!state.stateEdit.activeStroke || state.stateEdit.activeStroke.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    rollbackCanvasToolStroke(state, "state");
    releasePointer(canvas, event.pointerId);
  }, true);
}

function bindRegenerationLockMapSelection(canvas, state, documentRef) {
  canvas.addEventListener("pointerdown", event => {
    if (!state.canvasToolModes?.isActive?.(CANVAS_TOOL_MODE.REGENERATION_LOCK_SELECT) || !state.map || !isPrimaryPointerDown(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const active = state.canvasToolModes.getActive();
    const pick = state.renderer?.pickClientPoint?.(event.clientX, event.clientY) || null;
    state.pick = pick;
    updatePickPanel(documentRef, state);
    const reference = regenerationLockReferenceAtPick(state.map, pick, active?.context);
    if (reference) state.regenerationLockUiSession?.mapPicked(reference);
  }, true);
}

function regenerationLockReferenceAtPick(map, pick, context) {
  const kind = context?.kind;
  if (!pick || !kind) return null;
  const direct = [
    pick.object,
    pick.cityObject,
    pick.route,
    pick.river,
    pick.marker,
    pick.military,
    pick.tradeFlow,
    pick.diplomacyRelation,
    pick.politicalObject
  ].find(object => object?.kind === kind);
  if (direct) return normalizeRegenerationLockReference(direct);
  if (kind === OBJECT_KIND.DIPLOMACY_RELATION) {
    return diplomacyRelationReferenceAtPoliticalPick(map, pick, context.subjectId);
  }
  const packCell = Number(pick.packCell);
  if (Number.isInteger(packCell) && packCell >= 0) {
    const field = {
      [OBJECT_KIND.STATE]: "state",
      [OBJECT_KIND.PROVINCE]: "province",
      [OBJECT_KIND.CULTURE]: "culture",
      [OBJECT_KIND.RELIGION]: "religion",
      [OBJECT_KIND.FEATURE]: "f",
      [OBJECT_KIND.ECONOMY_MARKET]: "market"
    }[kind];
    const id = field ? map.pack?.cells?.[field]?.[packCell] : null;
    if (id !== null && id !== undefined && id !== 0) return normalizeRegenerationLockReference({kind, id});
    if (kind === OBJECT_KIND.ZONE) {
      const zone = (map.zones?.zones || map.pack?.zones || []).find(item => item?.cells?.includes(packCell));
      if (zone) return normalizeRegenerationLockReference({kind, id: zone.i ?? zone.id});
    }
  }
  if (kind === OBJECT_KIND.OCEAN_CURRENT) {
    const current = nearestOceanCurrentAtPoint(map, Number(pick.worldX), Number(pick.worldY));
    if (current) return normalizeRegenerationLockReference({kind, id: current.id});
  }
  return null;
}

function updateRegenerationLockSelectionHighlights(state, references, active) {
  if (!active || !state.regenerationLockMapSelection || typeof state.renderer?.setObjectHighlights !== "function") return;
  const resolved = (references || []).map(reference => resolveObject(state.map, reference)).filter(Boolean);
  state.renderer.setObjectHighlights(resolved.slice(0, MAX_PERSISTENT_OBJECT_HIGHLIGHTS));
}

function bindProvinceEditing(canvas, state, documentRef) {
  canvas.addEventListener("pointerdown", event => {
    if (state.provinceEdit.deleteMode && state.map) {
      if (!isPrimaryPointerDown(event)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const provinceId = getProvinceIdAtEvent(state, event);
      if (!Number.isInteger(provinceId) || provinceId <= 0) return;
      const targetDocument = canvas.ownerDocument || document;
      const result = executeDeleteWithPreflight(state, targetDocument, {
        kind: OBJECT_KIND.PROVINCE,
        ids: [provinceId],
        createCommand: id => createDeleteProvinceCommand(id),
        label: "画布删除省份",
        executeOptions: {
          refresh: refreshAfterProvinceEdit,
          preparePanelRefresh: targetState => {
            targetState.provinceEdit.deleteMode = false;
            targetState.provinceEdit.lastAffected = 0;
            targetState.selectionStore.clear();
            targetState.panels.province?.setSelectedProvinceId(0);
          }
        }
      });
      if (!result.executed) return;
      completeCanvasToolMode(state, targetDocument, CANVAS_TOOL_MODE.PROVINCE_DELETE, {command: result.execution?.command});
      return;
    }
    if (state.provinceEdit.addMode && state.map) {
      if (!isPrimaryPointerDown(event)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const pick = state.renderer.pickClientPoint(event.clientX, event.clientY, {cellOnly: true});
      if (!Number.isInteger(pick?.gridCell) || pick.gridCell < 0) return;
      const command = createAddProvinceAtCellCommand(pick.gridCell);
      const execution = executeEditCommand(state, canvas.ownerDocument || document, command, {
        context: {map: state.map},
        refresh: refreshAfterProvinceEdit,
        preparePanelRefresh: (targetState, executed, result) => {
          targetState.provinceEdit.addMode = false;
          targetState.provinceEdit.lastAffected = result?.cells || 0;
          targetState.provinceEdit.sourceProvinceId = result?.provinceId || null;
          if (!Number.isInteger(result?.provinceId)) return;
          targetState.panels.province?.setSelectedProvinceId(result.provinceId);
          targetState.selectionStore.setSelection({object: {kind: OBJECT_KIND.PROVINCE, id: result.provinceId}});
        }
      });
      if (!execution.executed) return;
      completeCanvasToolMode(state, canvas.ownerDocument || document, CANVAS_TOOL_MODE.PROVINCE_ADD, {command: execution.command});
      return;
    }
    if (!state.panels.province?.getBrush().active || !state.map) return;
    if (!isPrimaryPointerDown(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const sourceProvinceId = getProvinceIdAtEvent(state, event);
    state.provinceEdit.activeStroke = {
      pointerId: event.pointerId,
      originals: new Map(),
      originalPackProvinces: new Map(),
      memberIndex: indexProvinceBrushMembers(state.map),
      revision: state.mapRevision.mapRevision,
      sourceProvinceId
    };
    state.provinceEdit.lastPointer = {clientX: event.clientX, clientY: event.clientY};
    state.provinceEdit.sourceProvinceId = sourceProvinceId;
    capturePointer(canvas, event.pointerId);
    applyProvinceBrushAtEvent(state, event);
  }, true);

  canvas.addEventListener("pointermove", event => {
    if (!state.provinceEdit.activeStroke || state.provinceEdit.activeStroke.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    applyProvinceBrushAtEvent(state, event);
  }, true);

  canvas.addEventListener("pointerup", event => {
    if (!state.provinceEdit.activeStroke || state.provinceEdit.activeStroke.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    finishProvinceStroke(state, documentRef);
    releasePointer(canvas, event.pointerId);
  }, true);

  canvas.addEventListener("pointercancel", event => {
    if (!state.provinceEdit.activeStroke || state.provinceEdit.activeStroke.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    rollbackCanvasToolStroke(state, "province");
    releasePointer(canvas, event.pointerId);
  }, true);
}

function bindSocialAssignmentEditing(canvas, state, documentRef, kind) {
  const editState = state[`${kind}Edit`];
  const panel = () => state.panels[kind];
  canvas.addEventListener("pointerdown", event => {
    const brush = panel()?.getBrush?.();
    if (!brush?.active || !state.map || !isPrimaryPointerDown(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    editState.activeStroke = {pointerId: event.pointerId, originals: new Map(), preparation: prepareSocialBrush(state, kind)};
    capturePointer(canvas, event.pointerId);
    applySocialAssignmentAtEvent(state, event, kind);
  }, true);
  canvas.addEventListener("pointermove", event => {
    if (!editState.activeStroke || editState.activeStroke.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    applySocialAssignmentAtEvent(state, event, kind);
  }, true);
  canvas.addEventListener("pointerup", event => {
    if (!editState.activeStroke || editState.activeStroke.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    finishSocialAssignmentStroke(state, documentRef, kind);
    releasePointer(canvas, event.pointerId);
  }, true);
  canvas.addEventListener("pointercancel", event => {
    if (!editState.activeStroke || editState.activeStroke.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    rollbackCanvasToolStroke(state, kind);
    releasePointer(canvas, event.pointerId);
  }, true);
}

function bindBiomeAssignmentEditing(canvas, state, documentRef) {
  canvas.addEventListener("pointerdown", event => {
    const brush = state.panels.biome?.getBrush?.();
    if (!brush?.active || !state.map || !isPrimaryPointerDown(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const picked = state.renderer.pickCellClientPoint(event.clientX, event.clientY);
    const preview = inspectBiomeAssignment(state.map, brush.targetId, [picked?.gridCell], {scope: brush.scope});
    if (!preview.valid) {
      state.biomeEdit.preview = preview;
      state.panels.biome?.updateAssignment({preview});
      return;
    }
    state.biomeEdit.activeStroke = {pointerId: event.pointerId, brush, originals: new Map(), preview: {
      ...preview, changed: true, packCells: [], changedGridCells: [], changedPackCells: [], warningCells: 0, warnings: []
    }};
    capturePointer(canvas, event.pointerId);
    applyBiomeAssignmentAtEvent(state, event);
  }, true);
  canvas.addEventListener("pointermove", event => {
    if (!state.biomeEdit.activeStroke || state.biomeEdit.activeStroke.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    applyBiomeAssignmentAtEvent(state, event);
  }, true);
  canvas.addEventListener("pointerup", event => {
    if (!state.biomeEdit.activeStroke || state.biomeEdit.activeStroke.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    finishBiomeAssignmentStroke(state, documentRef);
    releasePointer(canvas, event.pointerId);
  }, true);
  canvas.addEventListener("pointercancel", event => {
    if (!state.biomeEdit.activeStroke || state.biomeEdit.activeStroke.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    rollbackCanvasToolStroke(state, "biome");
    state.biomeEdit.preview = null;
    state.panels.biome?.updateAssignment({preview: null});
    releasePointer(canvas, event.pointerId);
  }, true);
}

function bindSuitabilityEditing(canvas, state, documentRef) {
  canvas.addEventListener("pointerdown", event => {
    const brush = state.panels.biome?.getSuitabilityBrush?.();
    if (!brush?.active || !state.map || !isPrimaryPointerDown(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const picked = state.renderer.pickCellClientPoint(event.clientX, event.clientY);
    const preview = inspectSuitabilityEdit(state.map, [picked?.gridCell], brush);
    if (!preview.valid) {
      state.suitabilityEdit.preview = preview;
      state.panels.biome?.updateSuitability({preview});
      return;
    }
    state.suitabilityEdit.activeStroke = {pointerId: event.pointerId, originals: new Map()};
    capturePointer(canvas, event.pointerId);
    applySuitabilityAtEvent(state, event);
  }, true);
  canvas.addEventListener("pointermove", event => {
    if (state.suitabilityEdit.activeStroke?.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    applySuitabilityAtEvent(state, event);
  }, true);
  canvas.addEventListener("pointerup", event => {
    if (state.suitabilityEdit.activeStroke?.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    finishSuitabilityStroke(state, documentRef);
    releasePointer(canvas, event.pointerId);
  }, true);
  canvas.addEventListener("pointercancel", event => {
    if (state.suitabilityEdit.activeStroke?.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    rollbackCanvasToolStroke(state, "suitability");
    releasePointer(canvas, event.pointerId);
  }, true);
}

function bindMarketAssignmentEditing(canvas, state, documentRef) {
  canvas.addEventListener("pointerdown", event => {
    const brush = state.panels.economy?.getMarketBrush?.();
    if (!brush?.active || !state.map || !isPrimaryPointerDown(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    state.economyEdit.activeStroke = {pointerId: event.pointerId};
    capturePointer(canvas, event.pointerId);
    applyMarketAssignmentAtEvent(state, event);
  }, true);
  canvas.addEventListener("pointermove", event => {
    if (state.economyEdit.activeStroke?.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    applyMarketAssignmentAtEvent(state, event);
  }, true);
  canvas.addEventListener("pointerup", event => {
    if (state.economyEdit.activeStroke?.pointerId !== event.pointerId) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    state.economyEdit.activeStroke = null;
    releasePointer(canvas, event.pointerId);
  }, true);
  canvas.addEventListener("pointercancel", event => {
    if (state.economyEdit.activeStroke?.pointerId !== event.pointerId) return;
    state.economyEdit.activeStroke = null;
    releasePointer(canvas, event.pointerId);
    updateMarketAssignmentPreview(state);
  }, true);
}

function bindCityEditing(canvas, state, documentRef) {
  const postponePopulationRefresh = () => {
    if (!state.map?.metadata?.derivedStale?.systems?.includes("population-points")) return;
    scheduleCityPopulationPointRefresh(state, documentRef, state.map);
  };
  canvas.addEventListener("pointerdown", postponePopulationRefresh, true);
  documentRef.addEventListener("keydown", postponePopulationRefresh, true);
  state.cityEdit.dragController = bindCityRelocationDrag(canvas, {
    isActive: () => Boolean(state.cityEdit.moveMode && !state.cityEdit.moveCommit && state.map),
    isPrimaryPointerDown,
    getCityId: event => getCityIdAtEvent(state, event),
    getSelectedCityId: () => state.cityEdit.moveCityId,
    getTarget: event => cityMoveTargetAtEvent(state, event),
    inspectFast: (cityId, target) => inspectCityMoveFast(state.map, cityId, target),
    capturePointer: pointerId => capturePointer(canvas, pointerId),
    releasePointer: pointerId => releasePointer(canvas, pointerId),
    onDragChange: drag => {
      state.cityEdit.activeDrag = drag;
      // 面板让位引起的镜头平移可能尚未落定。拖动期间保留预览，结束或取消后再提交。
      if (drag) state.renderer.beginViewportPointerInteraction({kind: "city-move"});
      else state.renderer.endViewportPointerInteraction({kind: "city-move"});
    },
    onPerformance: sample => {
      state.cityEdit.movePerformanceSamples.push(sample);
      if (state.cityEdit.movePerformanceSamples.length > 1024) state.cityEdit.movePerformanceSamples.shift();
    },
    onPointerMiss: () => {
      cancelCanvasToolModeAfterPointerMiss(state, documentRef, CANVAS_TOOL_MODE.CITY_MOVE);
      setFileOperationStatus(documentRef, "已退出城市移动。");
    },
    onPreview: preview => {
      state.cityEdit.movePreview = preview;
      if (!state.cityEdit.activeDrag || preview?.phase !== "fast") state.panels.city?.updateMovePreview?.(preview);
      state.renderer?.setCityMovePreview?.(preview);
    },
    onPendingChange: pending => {
      state.cityEdit.movePending = Boolean(pending);
      if (!pending) return;
      const preview = state.cityEdit.movePreview;
      const pendingPreview = preview ? {...preview, phase: "pending", summary: "正在规划关联路线，仍可按 Esc 取消……"} : null;
      state.cityEdit.movePreview = pendingPreview;
      state.panels.city?.updateMovePreview?.(pendingPreview);
    },
    onInvalid: preview => {
      showCityMoveStartHandle(state, state.cityEdit.moveCityId);
      setFileOperationStatus(documentRef, preview.summary);
    },
    onError: error => {
      state.cityEdit.movePending = false;
      state.cityEdit.lastMoveError = error?.message || String(error);
      state.renderer?.clearCityMovePreview?.();
      setFileOperationStatus(documentRef, `城市移动失败：${error?.message || "未知错误"}`);
    },
    onCancel: reason => cancelCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.CITY_MOVE, reason),
    onCommit: (cityId, target) => {
      const commitStartedAt = performance.now();
      // 指针释放后，提交和渲染仍在进行。已退出的上一轮不能覆盖下一轮的起拖环。
      const commit = state.cityEdit.moveCommit = {cityId};
      state.cityEdit.movePending = true;
      void Promise.resolve(state.runtimeActions.edit.cities.move(cityId, target)).then(execution => {
        if (!execution?.executed) throw new Error("城市移动命令未执行");
        if (state.cityEdit.moveCommit !== commit) return;
        const cleanupStartedAt = performance.now();
        state.cityEdit.movePreview = null;
        state.cityEdit.lastMoveError = null;
        state.renderer?.clearCityMovePreview?.({draw: false});
        state.panels.city?.updateMovePreview?.(null);
        showCityMoveStartHandle(state, cityId);
        state.cityEdit.lastCommitPerformance = {
          totalMs: roundLoadTraceMs(performance.now() - commitStartedAt),
          cleanupMs: roundLoadTraceMs(performance.now() - cleanupStartedAt),
          stageOrder: [],
          stages: {}
        };
      }).catch(error => {
        if (state.cityEdit.moveCommit !== commit) return;
        state.cityEdit.lastMoveError = error?.message || String(error);
        state.renderer?.clearCityMovePreview?.({draw: false});
        showCityMoveStartHandle(state, cityId);
        setFileOperationStatus(documentRef, `城市移动失败：${error?.message || "未知错误"}`);
      }).finally(() => {
        if (state.cityEdit.moveCommit !== commit) return;
        state.cityEdit.moveCommit = null;
        state.cityEdit.movePending = false;
      });
    }
  });
  canvas.addEventListener("pointerdown", event => {
    if (state.cityEdit.moveMode && state.map) return;
    if (state.cityEdit.deleteMode && state.map) {
      if (!isPrimaryPointerDown(event)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const cityId = getCityIdAtEvent(state, event);
      if (!Number.isInteger(cityId) || cityId < 0) return;
      const execution = executeDeleteWithPreflight(state, documentRef, {
        kind: OBJECT_KIND.CITY,
        ids: [cityId],
        createCommand: id => createDeleteCityCommand(id),
        label: "画布删除城市",
        executeOptions: {
          preparePanelRefresh: targetState => {
            targetState.cityEdit.deleteMode = false;
            targetState.selectionStore.clear();
            targetState.panels.city?.setSelectedCityId(null);
          }
        }
      });
      if (!execution.executed) return;
      completeCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.CITY_DELETE, {command: execution.execution?.command});
      return;
    }
    if (!state.cityEdit.addMode || !state.map) return;
    if (!isPrimaryPointerDown(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const pick = state.renderer.pickClientPoint(event.clientX, event.clientY, {cellOnly: true});
    if (!Number.isInteger(pick?.gridCell) || pick.gridCell < 0) return;
    const command = createAddCityAtCellCommand(pick.gridCell);
    const execution = executeEditCommand(state, documentRef, command, {
      context: {map: state.map},
      preparePanelRefresh: (targetState, executed, result) => {
        targetState.cityEdit.addMode = false;
        targetState.cityEdit.lastCreatedCityId = result?.cityId ?? null;
        if (!Number.isInteger(result?.cityId)) return;
        targetState.panels.city?.setSelectedCityId(result.cityId);
        targetState.selectionStore.setSelection({object: {kind: OBJECT_KIND.CITY, id: result.cityId}});
      }
    });
    if (!execution.executed) return;
    completeCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.CITY_ADD, {command: execution.command});
  }, true);
}

function ensureCityMoveStartVisible(state, city) {
  const renderer = state.renderer;
  const rect = renderer?.canvas?.getBoundingClientRect?.();
  if (!city || !rect?.width || !rect.height || typeof renderer.worldToScreen !== "function") return false;
  const screen = renderer.worldToScreen(city.x, city.y, rect);
  const padding = 28;
  const target = state.panelManager?.findOpenCanvasPoint?.(rect, screen, padding);
  if (target && target !== screen) {
    renderer.camera.offsetX += 2 * (target.x - screen.x) / rect.width;
    renderer.camera.offsetY -= 2 * (target.y - screen.y) / rect.height;
    renderer.drawViewportPreview();
  }
  return true;
}

function showCityMoveStartHandle(state, cityId) {
  if (!state.cityEdit.moveMode || state.cityEdit.moveCityId !== cityId || state.cityEdit.activeDrag) return false;
  const city = state.map?.settlements?.cities?.find(item => Number(item?.id) === Number(cityId) && !item?.removed);
  if (!city) {
    state.renderer?.clearCityMovePreview?.();
    return false;
  }
  ensureCityMoveStartVisible(state, city);
  state.renderer?.setCityMovePreview?.({
    valid: true,
    changed: false,
    phase: "ready",
    city,
    target: {
      gridCell: city.cell,
      packCell: city.packCell,
      point: [city.x, city.y]
    }
  });
  return true;
}

function cityMoveTargetAtEvent(state, event) {
  const pick = state.renderer?.pickCellClientPoint?.(event.clientX, event.clientY) || {};
  return {gridCell: pick.gridCell, packCell: pick.packCell, x: pick.worldX, y: pick.worldY};
}

function scheduleCityPopulationPointRefresh(state, documentRef, map) {
  if (!map || !map.metadata?.derivedStale?.systems?.includes("population-points")) return;
  cancelCityPopulationPointRefresh(state, documentRef);
  const token = ++state.cityEdit.populationRefreshToken;
  const revision = state.mapRevision.getSnapshot();
  const view = documentRef.defaultView || globalThis;
  const run = async () => {
    const startedAt = performance.now();
    state.cityEdit.populationRefreshHandle = null;
    if (token !== state.cityEdit.populationRefreshToken || state.map !== map) return;
    const currentRevision = state.mapRevision.getSnapshot();
    if (currentRevision.mapIdentity !== revision.mapIdentity || currentRevision.mapRevision !== revision.mapRevision) {
      scheduleCityPopulationPointRefresh(state, documentRef, map);
      return;
    }
    if (!map.metadata?.derivedStale?.systems?.includes("population-points")) return;
    try {
      const stillCurrent = () => token === state.cityEdit.populationRefreshToken && state.map === map;
      const populationPoints = await rebuildRelocatedPopulationPointsAsync(map.grid, map.features, {
        sliceMs: 2,
        shouldContinue: stillCurrent,
        yieldToMain: () => new Promise(resolve => view.setTimeout(resolve, 0))
      });
      if (!stillCurrent()) return;
      const scannedAt = performance.now();
      map.settlements.populationPoints = populationPoints;
      map.settlements.metadata ||= {};
      map.settlements.metadata.ruralPopulationPoints = populationPoints.length;
      map.metadata.derivedStale.systems = map.metadata.derivedStale.systems.filter(system => system !== "population-points");
      state.renderer?.refreshPointLayers?.({draw: false});
      const completedAt = performance.now();
      state.cityEdit.populationRefreshPerformanceSamples.push({scanMs: roundLoadTraceMs(scannedAt - startedAt), pointRefreshMs: roundLoadTraceMs(completedAt - scannedAt), totalMs: roundLoadTraceMs(completedAt - startedAt)});
      if (state.cityEdit.populationRefreshPerformanceSamples.length > 32) state.cityEdit.populationRefreshPerformanceSamples.shift();
    } catch (error) {
      if (error?.code === "operation_cancelled") return;
      state.healthMonitor?.record?.("city-population-refresh", {message: error?.message || String(error)}, "error");
      setFileOperationStatus(documentRef, "城市已移动，但人口显示未能更新。");
    }
  };
  const queueIdle = () => {
    if (token !== state.cityEdit.populationRefreshToken || state.map !== map) return;
    if (typeof view.requestIdleCallback === "function") {
      const id = view.requestIdleCallback(run, {timeout: 1600});
      state.cityEdit.populationRefreshHandle = {kind: "idle", id};
      return;
    }
    const id = view.setTimeout(run, 0);
    state.cityEdit.populationRefreshHandle = {kind: "timeout", id};
  };
  const delayId = view.setTimeout(queueIdle, 1200);
  state.cityEdit.populationRefreshHandle = {kind: "timeout", id: delayId};
}

function cancelCityPopulationPointRefresh(state, documentRef) {
  const pending = state.cityEdit.populationRefreshHandle;
  state.cityEdit.populationRefreshToken++;
  if (!pending) return false;
  const view = documentRef.defaultView || globalThis;
  if (pending.kind === "idle") view.cancelIdleCallback?.(pending.id);
  else view.clearTimeout?.(pending.id);
  state.cityEdit.populationRefreshHandle = null;
  return true;
}

function bindMarkerEditing(canvas, state, documentRef) {
  canvas.addEventListener("pointerdown", event => {
    if (!state.markerEdit.mode || !state.map) return;
    if (!isPrimaryPointerDown(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();

    const packCell = getMarkerPackCellAtEvent(state, event);
    if (!Number.isInteger(packCell)) return;

    const activeModeId = state.markerEdit.mode === "move" ? CANVAS_TOOL_MODE.MARKER_MOVE : CANVAS_TOOL_MODE.MARKER_ADD;
    const command = state.markerEdit.mode === "move"
      ? createMoveMarkerCommand(state.markerEdit.markerId, packCell)
      : createAddMarkerCommand({type: state.markerEdit.type, packCell});
    const selectedMarkerId = state.markerEdit.mode === "move" ? state.markerEdit.markerId : null;
    const executed = applyMarkerCollectionCommand(state, documentRef, command, {selectCreated: state.markerEdit.mode !== "move", selectMarkerId: selectedMarkerId});
    if (!executed) return;
    state.markerEdit.lastPackCell = packCell;
    completeCanvasToolMode(state, documentRef, activeModeId, {command: executed});
  }, true);
}

function bindObjectCreationTools(canvas, state, documentRef) {
  canvas.addEventListener("pointerdown", event => {
    const activeMode = state.canvasToolModes.getActive()?.id;
    if (![CANVAS_TOOL_MODE.ROUTE_DRAW, CANVAS_TOOL_MODE.ROUTE_EDIT_WAYPOINT, CANVAS_TOOL_MODE.RIVER_ADD, CANVAS_TOOL_MODE.LAKE_EXCAVATE, CANVAS_TOOL_MODE.FEATURE_PATCH_SELECT, CANVAS_TOOL_MODE.FEATURE_TOPOLOGY_SELECT, CANVAS_TOOL_MODE.CULTURE_CENTER, CANVAS_TOOL_MODE.RELIGION_CENTER, CANVAS_TOOL_MODE.ZONE_ADD, CANVAS_TOOL_MODE.NOTE_ADD].includes(activeMode) || !state.map || !isPrimaryPointerDown(event)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (activeMode === CANVAS_TOOL_MODE.FEATURE_TOPOLOGY_SELECT) {
      const pick = state.renderer?.pickClientPoint?.(event.clientX, event.clientY) || {};
      if (!Number.isInteger(pick.gridCell) || pick.gridCell < 0) return;
      const added = state.panels.feature?.setTopologyCell?.(pick.gridCell);
      if (added) setFileOperationStatus(documentRef, "已将一处地图区域加入海岸编辑选区。");
      updateRuntimePanel(documentRef, state);
      return;
    }
    const packCell = getMarkerPackCellAtEvent(state, event);
    if (!Number.isInteger(packCell)) return;

    if (activeMode === CANVAS_TOOL_MODE.CULTURE_CENTER || activeMode === CANVAS_TOOL_MODE.RELIGION_CENTER) {
      const kind = activeMode === CANVAS_TOOL_MODE.CULTURE_CENTER ? "culture" : "religion";
      state.panels[kind]?.setExpansionCenter?.(packCell);
      setFileOperationStatus(documentRef, `${kind === "culture" ? "文化" : "宗教"}中心已拾取 pack cell #${packCell}，请先预检再保存。`);
      completeCanvasToolMode(state, documentRef, activeMode, {packCell});
      return;
    }

    if (activeMode === CANVAS_TOOL_MODE.ROUTE_DRAW) {
      if (!Number.isInteger(state.routeCreate.startPackCell)) {
        state.routeCreate.startPackCell = packCell;
        setFileOperationStatus(documentRef, `路线起点已选 pack cell #${packCell}，请选择终点。`);
        updateRuntimePanel(documentRef, state);
        return;
      }
      void Promise.resolve(state.runtimeActions.edit.routes.create({
        startPackCell: state.routeCreate.startPackCell,
        endPackCell: packCell,
        type: state.routeCreate.type
      })).then(result => {
        if (result?.executed) completeCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.ROUTE_DRAW, {result});
      }).catch(error => {
        setFileOperationStatus(documentRef, `路线绘制失败：${error?.message || "未知错误"}`);
      });
      return;
    }

    if (activeMode === CANVAS_TOOL_MODE.ROUTE_EDIT_WAYPOINT) {
      state.panels.route?.setEditWaypoint(packCell);
      setFileOperationStatus(documentRef, `路线改线点已选 pack cell #${packCell}。`);
      completeCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.ROUTE_EDIT_WAYPOINT, {packCell, routeId: state.routeEdit.waypointRouteId});
      updateRuntimePanel(documentRef, state);
      return;
    }

    if (activeMode === CANVAS_TOOL_MODE.RIVER_ADD) {
      const result = state.runtimeActions.edit.rivers.create({sourcePackCell: packCell});
      if (result?.executed) completeCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.RIVER_ADD, {result});
      return;
    }

    if (activeMode === CANVAS_TOOL_MODE.LAKE_EXCAVATE) {
      const result = state.runtimeActions.edit.lakes.create({packCell, radius: state.lakeCreate.radius});
      if (result?.executed) completeCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.LAKE_EXCAVATE, {result});
      return;
    }

    if (activeMode === CANVAS_TOOL_MODE.FEATURE_PATCH_SELECT) {
      state.panels.lake?.setPatchCell(packCell);
      setFileOperationStatus(documentRef, `局部水陆修正中心已选 pack cell #${packCell}。`);
      completeCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.FEATURE_PATCH_SELECT, {packCell});
      updateRuntimePanel(documentRef, state);
      return;
    }

    if (activeMode === CANVAS_TOOL_MODE.ZONE_ADD) {
      const result = state.runtimeActions.edit.zones.create({centerPackCell: packCell, radius: state.zoneCreate.radius, type: state.zoneCreate.type});
      if (result?.executed) completeCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.ZONE_ADD, {result});
      return;
    }

    const result = state.runtimeActions.edit.notes.createStandalone({packCell, name: "独立备注", body: "新建独立备注"});
    if (result?.executed) completeCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.NOTE_ADD, {result});
  }, true);
}

function bindCustomLabelDrag(state, documentRef) {
  const overlay = state.renderer?.overlay;
  const canvas = state.renderer?.canvas;
  if (!overlay || !canvas) return;

  canvas.addEventListener("pointerdown", event => {
    const placement = state.pendingCustomLabelPlacement;
    if (!placement || !state.map || !isPrimaryPointerDown(event)) return;
    const label = findCustomLabel(state.map, placement.labelId);
    if (!label) {
      state.pendingCustomLabelPlacement = null;
      return;
    }
    if (readLabelLayoutOverride(state.map, LABEL_TARGET_KIND.CUSTOM, label.id).position) {
      state.pendingCustomLabelPlacement = null;
      setFileOperationStatus(documentRef, `手工标签 #${label.id} 已锁定位置；已结束待放置状态。`);
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    const startedAt = {x: label.x, y: label.y};
    const point = state.renderer.screenToWorld(event.clientX, event.clientY);
    setCustomLabelLivePosition(state, label, point);
    placement.command?.setCreatedPoint?.(point);
    startCustomLabelDrag(state, documentRef, event, label, {
      placementCommand: placement.command,
      captureTarget: canvas,
      startedAt
    });
  }, true);

  overlay.addEventListener("pointerdown", event => {
    if (!state.map || !isPrimaryPointerDown(event)) return;
    const node = event.target?.closest?.(".custom-label");
    const labelId = Number(node?.dataset?.labelTargetId);
    if (!node || !Number.isInteger(labelId)) return;
    if (node.dataset.labelPositionLocked === "true") {
      event.preventDefault();
      event.stopPropagation();
      setFileOperationStatus(documentRef, `手工标签 #${labelId} 已锁定位置；请先在标签管理中解锁。`);
      return;
    }
    const label = findCustomLabel(state.map, labelId);
    if (!label) return;

    event.preventDefault();
    event.stopPropagation();
    const placement = state.pendingCustomLabelPlacement?.labelId === labelId ? state.pendingCustomLabelPlacement : null;
    startCustomLabelDrag(state, documentRef, event, label, {
      node,
      placementCommand: placement?.command || null,
      captureTarget: overlay
    });
  }, true);
}

function startCustomLabelDrag(state, documentRef, event, label, {node = null, placementCommand = null, captureTarget = null, startedAt = null} = {}) {
  const object = labelObjectFromCustomLabel(label);
  state.selectionStore.setSelection({object});
  state.panels.labelNaming?.setSelectedLabelKey?.(labelKeyForObject(object));
  const labelNode = node || customLabelNode(state, label.id);
  state.customLabelDrag = {
    pointerId: event.pointerId,
    labelId: label.id,
    node: labelNode,
    captureTarget: captureTarget || labelNode,
    startedAt: startedAt || {x: label.x, y: label.y},
    placementCommand,
    moved: false
  };
  labelNode?.classList.add("dragging");
  capturePointer(state.customLabelDrag.captureTarget, event.pointerId);

  const view = documentRef.defaultView || window;
  const move = moveEvent => updateCustomLabelDrag(state, documentRef, moveEvent);
  const end = endEvent => finishCustomLabelDrag(state, documentRef, endEvent);
  state.customLabelDrag.move = move;
  state.customLabelDrag.end = end;
  const drag = state.customLabelDrag;
  drag.session = beginDirectManipulationSession({
    kind: "custom-label",
    pointerId: event.pointerId,
    captureTarget: drag.captureTarget,
    ownerId: "label-naming-panel",
    onCommit: () => commitCustomLabelDrag(state, documentRef, drag),
    onRollback: () => rollbackCustomLabelDrag(state, documentRef, drag),
    onCleanup: () => {
      view.removeEventListener("pointermove", move, true);
      view.removeEventListener("pointerup", end, true);
      view.removeEventListener("pointercancel", end, true);
      drag.captureTarget?.removeEventListener?.("lostpointercapture", end, true);
      drag.node?.classList.remove("dragging");
      if (state.customLabelDrag === drag) state.customLabelDrag = null;
    }
  });
  view.addEventListener("pointermove", move, true);
  view.addEventListener("pointerup", end, true);
  view.addEventListener("pointercancel", end, true);
  drag.captureTarget?.addEventListener?.("lostpointercapture", end, true);
}

function updateCustomLabelDrag(state, documentRef, event) {
  const drag = state.customLabelDrag;
  if (!drag || drag.pointerId !== event.pointerId) return;
  event.preventDefault();
  event.stopPropagation();
  const point = state.renderer.screenToWorld(event.clientX, event.clientY);
  const label = findCustomLabel(state.map, drag.labelId);
  if (!label || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return;
  setCustomLabelLivePosition(state, label, point);
  drag.moved = true;
  drag.placementCommand?.setCreatedPoint?.(point);
  updateLabelNamingPanel(state);
  updateRuntimePanel(documentRef, state);
}

function finishCustomLabelDrag(state, documentRef, event) {
  const drag = state.customLabelDrag;
  if (!drag || drag.pointerId !== event.pointerId) return;
  event.preventDefault();
  event.stopPropagation();
  drag.session.finish(event.type, event);
}

function commitCustomLabelDrag(state, documentRef, drag) {
  const label = findCustomLabel(state.map, drag.labelId);
  if (!label) {
    updateLabelNamingPanel(state);
    return;
  }
  const finalPoint = {x: label.x, y: label.y};
  if (drag.placementCommand) {
    drag.placementCommand.setCreatedPoint?.(finalPoint);
    if (state.pendingCustomLabelPlacement?.labelId === drag.labelId) state.pendingCustomLabelPlacement = null;
    refreshAfterEdit(state, drag.placementCommand);
    updateLabelNamingPanel(state);
    updateRuntimePanel(documentRef, state);
    return;
  }

  const command = createMoveCustomLabelCommand(drag.labelId, finalPoint, {previousPoint: drag.startedAt});
  const result = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: refreshAfterEdit
  });
  if (!result.executed) {
    state.renderer.refreshLabels?.();
    updateLabelNamingPanel(state);
  }
  updateRuntimePanel(documentRef, state);
}

function rollbackCustomLabelDrag(state, documentRef, drag) {
  const label = findCustomLabel(state.map, drag.labelId);
  if (label) setCustomLabelLivePosition(state, label, drag.startedAt);
  drag.placementCommand?.setCreatedPoint?.(drag.startedAt);
  state.renderer.refreshLabels?.();
  updateLabelNamingPanel(state);
  updateRuntimePanel(documentRef, state);
}

function bindEditingInteractionLock(canvas, state) {
  for (const eventName of ["pointerdown", "pointermove", "pointerup", "pointercancel", "wheel"]) {
    canvas.addEventListener(eventName, event => {
      if (!isEditingInteractionLocked(state)) return;
      if (isMouseButtonNavigationEvent(event)) return;
      // 空手移动仅更新光标下的信息，避免删除等工具继续显示进入模式前的对象。
      if (eventName === "pointermove" && event.buttons === 0 && event.pointerType !== "touch") return;
      event.preventDefault();
      event.stopImmediatePropagation();
    }, true);
  }
}

function isPrimaryPointerDown(event) {
  return event.button === 0;
}

function isMouseButtonNavigationEvent(event) {
  if (!event.type?.startsWith("pointer") || event.pointerType !== "mouse") return false;
  if (event.type === "pointermove") return (event.buttons & 6) !== 0;
  if (event.type === "pointercancel") return true;
  return event.button === 1 || event.button === 2;
}

function startMarkerEditMode(state, documentRef, {mode, type = "mines", markerId = null} = {}) {
  const modeId = mode === "move" ? CANVAS_TOOL_MODE.MARKER_MOVE : CANVAS_TOOL_MODE.MARKER_ADD;
  enterCanvasToolMode(state, documentRef, modeId, {type, markerId});
}

function stopMarkerEditMode(state, documentRef, reason = "cancel") {
  const modeId = state.markerEdit.mode === "move" ? CANVAS_TOOL_MODE.MARKER_MOVE : CANVAS_TOOL_MODE.MARKER_ADD;
  cancelCanvasToolMode(state, documentRef, modeId, reason);
}

function clearMarkerEditMode(state) {
  state.markerEdit.mode = null;
  state.markerEdit.markerId = null;
  state.markerEdit.lastPackCell = null;
}

function applyMarkerCollectionCommand(state, documentRef, command, {selectCreated = false, selectMarkerId = null} = {}) {
  if (!state.map || !command) return null;
  const execution = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: (targetState, executedCommand) => {
      markDerivedFresh(targetState.map, ["markers", "economy"]);
      markDerivedStale(targetState.map, ["military", "diplomacy"]);
      refreshGenerationSummary(targetState.map);
      refreshAfterEdit(targetState, executedCommand);
    },
    preparePanelRefresh: targetState => {
      const created = selectCreated ? command.getCreatedMarker?.() : null;
      const markerId = Number.isInteger(selectMarkerId) ? selectMarkerId : created?.id;
      if (!Number.isInteger(markerId) || !(targetState.map.markers?.markers || []).some(marker => marker?.id === markerId)) return;
      targetState.selectionStore.setSelection({object: {kind: OBJECT_KIND.MARKER, id: markerId}});
      targetState.panels.marker?.setSelectedMarkerId(markerId);
    },
    throwOnError: false
  });
  if (!execution.executed) return null;
  updateRuntimePanel(documentRef, state);
  updateEditingInteractionLock(state, documentRef);
  return execution.command;
}

function getMarkerPackCellAtEvent(state, event) {
  const pick = state.renderer.pickClientPoint(event.clientX, event.clientY);
  if (Number.isInteger(pick?.packCell) && pick.packCell >= 0) return pick.packCell;
  const world = pick ? {x: pick.worldX, y: pick.worldY} : state.renderer.screenToWorld(event.clientX, event.clientY);
  const maxDistance = typeof state.renderer.pickThresholdWorld === "function" ? state.renderer.pickThresholdWorld(18) : 28;
  return nearestPackCell(state.map, world, maxDistance);
}

function nearestPackCell(map, point, maxDistance) {
  if (!map?.pack?.cells?.p || !Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return null;
  let bestCell = null;
  let bestDistanceSq = maxDistance * maxDistance;
  for (const packCell of map.pack.cells.i || []) {
    const cellPoint = map.pack.cells.p[packCell];
    if (!cellPoint) continue;
    const dx = cellPoint[0] - point.x;
    const dy = cellPoint[1] - point.y;
    const distanceSq = dx * dx + dy * dy;
    if (distanceSq > bestDistanceSq) continue;
    bestDistanceSq = distanceSq;
    bestCell = packCell;
  }
  return bestCell;
}

function findCustomLabel(map, labelId) {
  return (map?.labels?.custom || []).find(label => label?.id === labelId) || null;
}

function setCustomLabelLivePosition(state, label, point) {
  if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y)) return;
  label.x = point.x;
  label.y = point.y;
  state.renderer.updateCustomLabelPosition?.(label.id, point);
}

function customLabelNode(state, labelId) {
  return state.renderer?.overlay?.querySelector?.(`.custom-label[data-label-target-id="${labelId}"]`) || null;
}

function labelObjectFromCustomLabel(label) {
  return {
    kind: OBJECT_KIND.LABEL,
    id: label.id,
    targetKind: LABEL_TARGET_KIND.CUSTOM,
    targetId: label.id,
    text: label.text,
    targetName: label.text
  };
}

function scheduleHeightBrushAtEvent(state, event, documentRef) {
  const stroke = state.heightEdit.activeStroke;
  if (!stroke || stroke.pointerId !== event.pointerId) return;
  const samples = event.getCoalescedEvents?.();
  if (samples?.length) stroke.pointers.push(...samples);
  stroke.pointers.push(event);
  if (state.heightEdit.brushFrame) return;
  state.heightEdit.brushFrame = documentRef.defaultView.requestAnimationFrame(() => {
    state.heightEdit.brushFrame = 0;
    if (state.heightEdit.activeStroke === stroke) applyPendingHeightBrush(state, documentRef, false, true);
  });
}

function flushScheduledHeightBrush(state, documentRef, finalPointer, {draw = true} = {}) {
  cancelScheduledHeightBrush(state, documentRef);
  state.heightEdit.activeStroke.pointers.push(finalPointer);
  return applyPendingHeightBrush(state, documentRef, true, draw);
}

function cancelScheduledHeightBrush(state, documentRef) {
  const frame = state.heightEdit.brushFrame;
  if (frame) documentRef?.defaultView?.cancelAnimationFrame(frame);
  state.heightEdit.brushFrame = 0;
}

function applyPendingHeightBrush(state, documentRef, final, draw) {
  const stroke = state.heightEdit.activeStroke;
  if (stroke.pendingShore) return final ? stroke.pendingShore.then(() =>
    state.heightEdit.activeStroke === stroke && applyPendingHeightBrush(state, documentRef, true, draw)) : false;
  const brush = state.panels.height.getBrush();
  const pointers = stroke.pointers.splice(0);
  if (!brush.active || !pointers.length) return;

  const map = state.map;
  const heights = map.grid.cells.h;
  const batch = new Map();
  let preparing;
  try {
    for (let index = 0; index < pointers.length; index++) {
      const pointer = pointers[index];
      const end = state.renderer.screenToWorld(pointer.clientX, pointer.clientY);
      for (const point of sampleHeightBrushSegment(stroke, end, brush.radius, final && index === pointers.length - 1)) {
        for (const change of getHeightBrushChanges(map, point, brush, stroke)) {
          const cell = change.gridCell;
          const existing = batch.get(cell);
          if (existing) existing.after = change.after;
          else batch.set(cell, {...change, previous: heights[cell]});
          heights[cell] = change.after;
        }
      }
    }
    if (batch.size) preparing = state.renderer.prepareHeightBrushShore?.([...batch.keys()],
      () => state.map === map && state.heightEdit.activeStroke === stroke);
  } finally {
    for (const change of batch.values()) heights[change.gridCell] = change.previous;
  }

  const pointer = pointers[pointers.length - 1];
  state.pick = state.renderer.pickClientPoint(pointer.clientX, pointer.clientY);
  if (batch.size) {
    const cells = [...batch.keys()];
    const paint = (changes, changedGridCells, redraw) => {
      applyHeightBrushPreview(map, changes, stroke.originalPackHeights);
      state.heightEdit.lastAffected = changedGridCells.length;
      state.heightEdit.lastNotice = stroke.notice || "";
      state.editRefreshScheduler.run({...EDIT_REFRESH_PRESETS.HEIGHT_BRUSH_PREVIEW, render: "none", changedGridCells});
      if (redraw) state.renderer.draw({updateOverlay: false, checkGlError: false});
    };
    const publish = prepared => {
      try {
        if (state.map !== map || state.heightEdit.activeStroke !== stroke) return false;
        prepared?.accept();
        paint(batch.values(), cells, draw);
        if (!final) updatePickPanel(documentRef, state);
        return true;
      } finally {
        prepared?.discard?.();
      }
    };
    if (!preparing) return publish();
    // 不跨海平面的格子先着色。其余格子的高度、岸线和填色在同一帧发布。
    const stable = [...batch.values()].filter(change => (change.previous < 20) === (change.after < 20));
    if (stable.length) paint(stable, stable.map(change => change.gridCell), true);
    stroke.pendingShore = preparing.then(publish).finally(() => {
      stroke.pendingShore = null;
      if (!stroke.released && state.heightEdit.activeStroke === stroke && stroke.pointers.length && !state.heightEdit.brushFrame) {
        state.heightEdit.brushFrame = documentRef.defaultView.requestAnimationFrame(() => {
          state.heightEdit.brushFrame = 0;
          if (state.heightEdit.activeStroke === stroke) applyPendingHeightBrush(state, documentRef, false, true);
        });
      }
    });
    return stroke.pendingShore;
  } else if (brush.action === "fill" && !stroke.originals.size) {
    state.heightEdit.lastAffected = 0;
    state.heightEdit.lastHeight = "none";
    state.heightEdit.lastDelta = "none";
    state.heightEdit.lastNotice = stroke.notice || "未找到可填充的连通区域。";
    updateHeightPanel(state, {includeMapSummary: false});
  }
  if (!final) updatePickPanel(documentRef, state);
  return false;
}

function applyStateBrushAtEvent(state, event) {
  const brush = state.panels.state.getBrush();
  const stroke = state.stateEdit.activeStroke;
  if (!brush.active || !stroke || brush.targetStateId === null || brush.targetStateId === undefined || brush.targetStateId < 0) return;

  const startedAt = performance.now();
  const point = state.renderer.screenToWorld(event.clientX, event.clientY);
  state.stateEdit.lastPointer = {clientX: event.clientX, clientY: event.clientY};
  const anchorGridCell = state.renderer.pickCellClientPoint(event.clientX, event.clientY)?.gridCell;
  const changes = getStateBrushChanges(state.map, point, brush, stroke.originals, anchorGridCell);
  stroke.boundaryScan?.advance();
  if (!changes.length) {
    const durationMs = Math.round((performance.now() - startedAt) * 10) / 10;
    if (durationMs >= 8) state.healthMonitor?.recordCanvasSample?.("state-brush-noop", {durationMs});
    return;
  }

  const sampledAt = performance.now();
  applyStateBrushPreview(state.map, changes, stroke.originalPackStates);
  stroke.boundaryScan?.record(changes, stroke.originalPackStates);
  const appliedAt = performance.now();
  state.stateEdit.lastAffected = changes.length;
  state.stateEdit.sourceStateId = stroke.sourceStateId;
  state.editRefreshScheduler.run({...STATE_BRUSH_PREVIEW_EFFECTS, render: "none", changedGridCells: changes.map(change => change.gridCell)});
  state.renderer.draw({updateOverlay: false, checkGlError: false});
  const renderedAt = performance.now();
  state.panels.state.updateBrushFeedback(stroke.sourceStateId, changes.length);
  state.healthMonitor?.recordCanvasSample?.("state-brush-preview", {
    durationMs: Math.round((performance.now() - startedAt) * 10) / 10,
    sampleMs: Math.round((sampledAt - startedAt) * 10) / 10,
    applyMs: Math.round((appliedAt - sampledAt) * 10) / 10,
    renderMs: Math.round((renderedAt - appliedAt) * 10) / 10,
    cells: changes.length
  });
}

function applyProvinceBrushAtEvent(state, event) {
  const brush = state.panels.province.getBrush();
  const stroke = state.provinceEdit.activeStroke;
  if (!brush.active || !stroke || brush.targetProvinceId === null || brush.targetProvinceId === undefined || brush.targetProvinceId < 0) return;

  const point = state.renderer.screenToWorld(event.clientX, event.clientY);
  state.provinceEdit.lastPointer = {clientX: event.clientX, clientY: event.clientY};
  const anchorGridCell = state.renderer.pickCellClientPoint(event.clientX, event.clientY)?.gridCell;
  const changes = getProvinceBrushChanges(state.map, point, brush, stroke.originals, anchorGridCell);
  if (!changes.length) return;

  applyProvinceBrushPreview(state.map, changes, stroke.originalPackProvinces);
  state.provinceEdit.lastAffected = changes.length;
  state.provinceEdit.sourceProvinceId = stroke.sourceProvinceId;
  state.editRefreshScheduler.run({...PROVINCE_BRUSH_PREVIEW_EFFECTS, render: "none", changedGridCells: changes.map(change => change.gridCell)});
  state.renderer.draw({updateOverlay: false, checkGlError: false});
  state.panels.province.updateBrushFeedback(stroke.sourceProvinceId, changes.length);
}

function applySocialAssignmentAtEvent(state, event, kind) {
  const brush = state.panels[kind]?.getBrush?.();
  const editState = state[`${kind}Edit`];
  if (!brush?.active || !editState.activeStroke || brush.targetId < 0) return;
  const point = state.renderer.screenToWorld(event.clientX, event.clientY);
  const anchorGridCell = state.renderer.pickCellClientPoint(event.clientX, event.clientY)?.gridCell;
  const changes = getSocialAssignmentChanges(state.map, point, brush, editState.activeStroke.originals, kind, anchorGridCell);
  if (!changes.length) return;
  // 色面只读取 grid；关联地块与城市资料在提交时一次性同步。
  for (const {gridCell, after} of changes) state.map.grid.cells[kind][gridCell] = after;
  editState.lastAffected = changes.length;
  state.editRefreshScheduler.run({...SOCIAL_ASSIGNMENT_PREVIEW_EFFECTS, render: "none", socialField: kind, changedGridCells: changes.map(change => change.gridCell)});
  state.renderer.draw({updateOverlay: false, checkGlError: false});
  editState.activeStroke.preparation?.edit(changes, editState.activeStroke.originals);
  state.panels[kind].setLastAffected(changes.length);
}

function applyBiomeAssignmentAtEvent(state, event) {
  const stroke = state.biomeEdit.activeStroke;
  const brush = stroke?.brush;
  if (!brush?.active || !stroke || brush.targetId < 0) return;
  const point = state.renderer.screenToWorld(event.clientX, event.clientY);
  const anchorGridCell = state.renderer.pickCellClientPoint(event.clientX, event.clientY)?.gridCell;
  const changes = getBiomeBrushChanges(state.map, point, brush, stroke.originals, anchorGridCell);
  if (!changes.length) return;
  applyBiomeAssignmentPreview(state.map, changes);
  const gridCells = changes.map(change => change.gridCell);
  const preview = stroke.preview;
  const warnings = inspectClimateWarnings(state.map, brush.targetId, gridCells);
  preview.warningCells += warnings.cells;
  preview.warnings = [...new Set([...preview.warnings, ...warnings.reasons])];
  preview.changedGridCells.push(...gridCells);
  for (const change of changes) for (const entry of change.packBefore) {
    preview.packCells.push(entry.packCell);
    if (entry.before !== brush.targetId) preview.changedPackCells.push(entry.packCell);
  }
  preview.gridCells = preview.changedGridCells;
  state.biomeEdit.lastAffected = stroke.originals.size;
  state.biomeEdit.preview = preview;
  state.editRefreshScheduler.run({...BIOME_ASSIGNMENT_PREVIEW_EFFECTS, render: "none", changedGridCells: gridCells});
  state.renderer.draw({updateOverlay: false, checkGlError: false});
  state.panels.biome.updateAssignment({lastAffected: stroke.originals.size, preview: {...preview}});
}

function applySuitabilityAtEvent(state, event) {
  const brush = state.panels.biome?.getSuitabilityBrush?.();
  const stroke = state.suitabilityEdit.activeStroke;
  if (!brush?.active || !stroke) return;
  const point = state.renderer.screenToWorld(event.clientX, event.clientY);
  const anchorGridCell = state.renderer.pickCellClientPoint(event.clientX, event.clientY)?.gridCell;
  const changes = getSuitabilityBrushChanges(state.map, point, brush, stroke.originals, anchorGridCell);
  if (!changes.length) return;
  applySuitabilityPreview(state.map, changes);
  const strokeChanges = buildSuitabilityStrokeChanges(state.map, stroke.originals);
  const changedGridCells = strokeChanges.map(change => change.gridCell);
  const changedPackCells = strokeChanges.flatMap(change => change.packChanges.map(entry => entry.packCell));
  const preview = {
    valid: true,
    code: "ok",
    reason: "",
    changed: changedPackCells.length > 0,
    mode: brush.mode,
    scope: brush.scope,
    value: brush.mode === "reset" ? null : brush.value,
    changedGridCells,
    changedPackCells
  };
  state.suitabilityEdit.lastAffected = changedGridCells.length;
  state.suitabilityEdit.preview = preview;
  state.editRefreshScheduler.run({...SUITABILITY_PREVIEW_EFFECTS, render: "none", changedGridCells: changes.map(change => change.gridCell)});
  state.renderer.draw({updateOverlay: false, checkGlError: false});
  state.panels.biome?.updateSuitability({lastAffected: changedGridCells.length, preview});
}

function applyMarketAssignmentAtEvent(state, event) {
  if (state.runtimeOperationSnapshot?.busy || state.workerAtomicCommitGuard) return;
  const brush = state.panels.economy?.getMarketBrush?.();
  if (!brush?.active || !state.economyEdit.activeStroke) return;
  const point = state.renderer.screenToWorld(event.clientX, event.clientY);
  const anchor = state.renderer.pickCellClientPoint(event.clientX, event.clientY)?.packCell;
  const changes = getMarketAssignmentBrushChanges(state.map, point, brush, state.economyEdit.originals, anchor);
  if (!changes.length) return;
  applyMarketAssignmentPreview(state.map, changes);
  state.editRefreshScheduler.run({...MARKET_ASSIGNMENT_PREVIEW_EFFECTS, render: "none"});
  updateMarketAssignmentSelection(state);
  state.renderer.draw({updateOverlay: false, checkGlError: false});
  updateMarketAssignmentPreview(state);
}

function pendingMarketAssignmentChanges(state) {
  const values = state.map?.pack?.cells?.market;
  if (!values) return [];
  return [...state.economyEdit.originals.entries()]
    .map(([packCell, before]) => ({packCell, before: Number(before || 0), after: Number(values[packCell] || 0)}))
    .filter(change => change.before !== change.after)
    .sort((a, b) => a.packCell - b.packCell);
}

function updateMarketAssignmentPreview(state) {
  const changes = pendingMarketAssignmentChanges(state);
  const preview = changes.length ? inspectMarketAssignment(state.map, changes) : null;
  state.economyEdit.preview = preview;
  state.panels.economy?.updateMarketAssignmentPreview(preview);
  return preview;
}

function updateMarketAssignmentSelection(state) {
  const gridCells = [...state.economyEdit.originals.keys()]
    .map(packCell => Number(state.map?.pack?.cells?.g?.[packCell]))
    .filter(cell => Number.isInteger(cell) && cell >= 0);
  state.renderer?.setHeightCellSelection?.(gridCells, {draw: false});
}

function cancelMarketAssignmentPreview(state) {
  const changes = pendingMarketAssignmentChanges(state);
  if (changes.length) restoreMarketAssignmentPreview(state.map, changes);
  state.economyEdit.activeStroke = null;
  state.economyEdit.originals = new Map();
  state.economyEdit.preview = null;
  state.renderer?.clearHeightCellSelection?.();
  state.panels.economy?.updateMarketAssignmentPreview(null);
  if (changes.length) {
    state.editRefreshScheduler?.run(MARKET_ASSIGNMENT_PREVIEW_EFFECTS);
    updateEconomyPanel(state);
  }
  return changes.length;
}

function redrawMarketDraft(state) {
  updateMarketAssignmentSelection(state);
  state.editRefreshScheduler.run(MARKET_ASSIGNMENT_PREVIEW_EFFECTS);
  updateMarketAssignmentPreview(state);
}

async function withCommittedMarketValues(state, run) {
  if (!state.economyEdit.originals.size) return run();
  const resume = suspendMarketPreview(state, pendingMarketAssignmentChanges(state));
  try {
    return await run();
  } finally {
    if (resume()) redrawMarketDraft(state);
  }
}

async function applyPendingMarketAssignment(state, documentRef) {
  const changes = pendingMarketAssignmentChanges(state);
  const preview = changes.length ? inspectMarketAssignment(state.map, changes) : null;
  if (!preview?.valid) {
    setFileOperationStatus(documentRef, preview?.waterCells || preview?.invalidMarketCells
      ? "市场归属预览含水域或无效市场，无法应用。"
      : "当前没有可应用的市场归属变化。");
    return {executed: false, reason: "invalid-preview", preview};
  }
  const command = createApplyMarketAssignmentCommand(changes);
  const finish = suspendMarketPreview(state, changes);
  try {
    const response = await state.runtimeOperation.run(
      "edit.economy.assignCells",
      operationContext => applyEconomyMutationViaWorker(state, documentRef, {
        request: {kind: "market-assignment", changes, confirm: true, label: command.label},
        command,
        operationContext,
        userLabel: "市场归属"
      }),
      {message: "正在更新市场与贸易"}
    );
    if (!response.executed) {
      if (finish()) redrawMarketDraft(state);
      return {...response, preview};
    }
    if (!finish(true)) return {...response, preview};
    state.economyEdit.preview = null;
    state.renderer?.clearHeightCellSelection?.();
    completeCanvasToolMode(state, documentRef, CANVAS_TOOL_MODE.MARKET_ASSIGN, {command});
    updateEconomyPanel(state);
    return {...response, preview};
  } catch (error) {
    if (finish()) redrawMarketDraft(state);
    throw error;
  }
}

function rebuildEconomyViaAction(
  state,
  documentRef,
  {label = "重算经济链", deferRefresh = false, constraintBundle = null} = {}
) {
  const command = createRebuildEconomyCommand({label, constraintBundle});
  const execution = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    afterRefresh: () => refreshGenerationSummary(state.map),
    refresh: deferRefresh ? () => {} : undefined,
    refreshPanels: !deferRefresh,
    status: executed => `已重算经济链：${executed.getResult?.().deals || 0} 笔交易。`,
    noopStatus: "当前地图没有可重算的市场。"
  });
  if (!deferRefresh) updateEditingInteractionLock(state, documentRef);
  return execution;
}

function finishSocialAssignmentStroke(state, documentRef, kind) {
  const editState = state[`${kind}Edit`];
  const stroke = editState.activeStroke;
  editState.activeStroke = null;
  if (!stroke?.originals?.size) return;
  const values = state.map.grid.cells[kind];
  const changes = [];
  for (const [gridCell, original] of stroke.originals) {
    const before = original.gridBefore;
    const after = Number(values[gridCell] || 0);
    if (before !== after) changes.push({gridCell, before, after, packBefore: original.packBefore});
  }
  const job = stroke.preparation;
  const current = job && job === state.socialBrushPreparation && job.map === state.map && job.revision === state.mapRevision.mapRevision;
  const options = {preparedCoverage: current ? job.read() : null};
  const command = kind === "culture"
    ? createApplyCultureAssignmentCommand(changes, options)
    : createApplyReligionAssignmentCommand(changes, options);
  if (command.isNoop({map: state.map})) return;
  editState.lastAffected = changes.length;
  executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: refreshAfterBrushEdit,
    refreshPanels: false
  });
  if (current) job.revision = state.mapRevision.mapRevision;
}

function finishBiomeAssignmentStroke(state, documentRef) {
  const stroke = state.biomeEdit.activeStroke;
  state.biomeEdit.activeStroke = null;
  if (!stroke?.originals?.size) return;
  const changes = [];
  for (const [gridCell, original] of stroke.originals) {
    const after = Number(state.map.grid.cells.biome?.[gridCell]) || 0;
    if (original.gridBefore !== after || original.packBefore.some(entry => entry.before !== after)) {
      changes.push({gridCell, before: original.gridBefore, after, packBefore: original.packBefore});
    }
  }
  restoreCanvasToolStrokePreview(state.map, "biome", stroke);
  const command = createApplyBiomeAssignmentCommand(changes);
  const execution = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: refreshAfterBrushEdit,
    refreshPanels: false,
    throwOnError: false,
    errorStatus: changes.length > 4096 ? "单笔最多修改 4096 个区域，请分笔涂抹。" : "这次群系修改未生效，已还原预览。",
    status: executed => {
      const result = executed.getResult?.();
      return `已更新 ${result?.gridCells || 0} 个区域的生物群系${result?.warningCells ? `，其中 ${result.warningCells} 个存在气候或高度异常` : ""}。`;
    },
    noopStatus: "生物群系归属没有变化。"
  });
  state.biomeEdit.lastAffected = execution.executed ? changes.length : 0;
  if (!execution.executed) state.editRefreshScheduler.run({...BIOME_ASSIGNMENT_PREVIEW_EFFECTS, changedGridCells: [...stroke.originals.keys()]});
  state.biomeEdit.preview = null;
  state.panels.biome.updateAssignment({lastAffected: state.biomeEdit.lastAffected, preview: null});
}

function finishSuitabilityStroke(state, documentRef) {
  const stroke = state.suitabilityEdit.activeStroke;
  state.suitabilityEdit.activeStroke = null;
  if (!stroke?.originals?.size) return;
  const changes = buildSuitabilityStrokeChanges(state.map, stroke.originals);
  restoreSuitabilityPreview(state.map, changes, stroke.originals);
  const command = createApplySuitabilityCommand(changes);
  const execution = executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: refreshAfterBrushEdit,
    refreshPanels: false,
    status: executed => {
      const result = executed.getResult?.();
      return `已更新 ${result?.gridCells || 0} 个 grid cells、${result?.packCells || 0} 个 pack cells 的数值适居度。`;
    },
    noopStatus: "数值适居度没有变化。"
  });
  state.suitabilityEdit.lastAffected = execution.executed ? changes.length : 0;
  if (!execution.executed) state.editRefreshScheduler.run({...SUITABILITY_PREVIEW_EFFECTS, changedGridCells: changes.map(change => change.gridCell)});
  state.suitabilityEdit.preview = null;
  state.panels.biome?.updateSuitability({lastAffected: state.suitabilityEdit.lastAffected, preview: null});
}

function finishHeightStroke(state, documentRef) {
  const stroke = state.heightEdit.activeStroke;
  state.heightEdit.activeStroke = null;
  if (!stroke?.originals?.size) return;

  const trace = createHeightBrushCommitTrace({
    originalCells: stroke.originals.size,
    pointerId: stroke.pointerId ?? null
  });
  state.heightEdit.activeCommitTrace = trace;
  const changes = measureHeightBrushCommitStage(trace, "collectChanges", () => {
    const next = [];
    for (const [gridCell, before] of stroke.originals.entries()) {
      const after = state.map.grid.cells.h[gridCell];
      if (before !== after) next.push({gridCell, before, after});
    }
    return next;
  });
  trace.changedCells = changes.length;
  const command = measureHeightBrushCommitStage(trace, "createCommand", () => createApplyHeightBrushCommand(changes, {originalPackHeights: stroke.originalPackHeights}));
  if (command.isNoop({map: state.map})) {
    state.heightEdit.lastCommitPerformance = finishHeightBrushCommitTrace(trace, {changedCells: 0, noop: true});
    state.heightEdit.activeCommitTrace = null;
    return trace;
  }
  state.heightEdit.lastAffected = changes.length;
  state.heightEdit.lastHeight = summarizeChangedHeights(changes);
  state.heightEdit.lastDelta = summarizeChangedHeightDelta(changes);
  executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: refreshAfterEdit,
    refreshPanels: false,
    performanceTrace: trace
  });
  return trace;
}

function finishStateStroke(state, documentRef) {
  const stroke = state.stateEdit.activeStroke;
  state.stateEdit.activeStroke = null;
  if (!stroke?.originals?.size) return;

  const trace = createHeightBrushCommitTrace({kind: "state-brush-commit", originalCells: stroke.originals.size});
  const changes = [];
  for (const [gridCell, before] of stroke.originals.entries()) {
    const after = state.map.grid.cells.state[gridCell];
    if (before !== after) changes.push({gridCell, before, after});
  }
  const boundaryScan = stroke.revision === state.mapRevision.mapRevision ? stroke.boundaryScan : null;
  const command = createApplyStateBrushCommand(changes, {originalPackStates: stroke.originalPackStates, boundaryScan});
  if (command.isNoop({map: state.map})) return;
  state.stateEdit.lastAffected = changes.length;
  state.stateEdit.sourceStateId = stroke.sourceStateId;
  state.stateEdit.activeCommitTrace = trace;
  try {
    executeEditCommand(state, documentRef, command, {
      context: {map: state.map},
      refresh: refreshAfterBrushEdit,
      refreshPanels: false,
      performanceTrace: trace
    });
  } finally {
    state.stateEdit.activeCommitTrace = null;
  }
  const result = finishHeightBrushCommitTrace(trace);
  state.healthMonitor?.recordCanvasSample?.("state-brush-commit", {
    durationMs: result.totalMs,
    cells: changes.length,
    stages: result.stages,
    apply: command.getLastApplyPerformance?.() || null
  });
}

function finishProvinceStroke(state, documentRef) {
  const stroke = state.provinceEdit.activeStroke;
  state.provinceEdit.activeStroke = null;
  if (!stroke?.originals?.size) return;

  const changes = [];
  for (const [gridCell, before] of stroke.originals.entries()) {
    const after = state.map.grid.cells.province[gridCell];
    if (before !== after) changes.push({gridCell, before, after});
  }
  const memberIndex = stroke.revision === state.mapRevision.mapRevision ? stroke.memberIndex : null;
  const command = createApplyProvinceBrushCommand(changes, {originalPackProvinces: stroke.originalPackProvinces, memberIndex});
  if (command.isNoop({map: state.map})) return;
  state.provinceEdit.lastAffected = changes.length;
  state.provinceEdit.sourceProvinceId = stroke.sourceProvinceId;
  executeEditCommand(state, documentRef, command, {
    context: {map: state.map},
    refresh: refreshAfterBrushEdit,
    refreshPanels: false
  });
}

function getStateBrushChanges(map, point, brush, originals, anchorGridCell = null) {
  const radius = normalizeBrushRadius(BRUSH_RADIUS_ID.STATE, brush?.radius);
  const affected = [];
  const cells = map.grid.cells;

  for (const {gridCell} of queryBrushCellsInRadius(map, point, radius, anchorGridCell)) {
    if (!isGridLandCell(map, gridCell)) continue;
    if (cells.state[gridCell] === brush.targetStateId) continue;
    affected.push(stateChange(cells, originals, gridCell, brush.targetStateId));
  }

  return affected;
}

function getProvinceBrushChanges(map, point, brush, originals, anchorGridCell = null) {
  const radius = normalizeBrushRadius(BRUSH_RADIUS_ID.PROVINCE, brush?.radius);
  const affected = [];
  const cells = map.grid.cells;
  const targetStateId = getProvinceStateId(map, brush.targetProvinceId);
  const eraseProvince = brush.targetProvinceId === 0;
  if (!eraseProvince && !targetStateId) return affected;

  for (const {gridCell} of queryBrushCellsInRadius(map, point, radius, anchorGridCell)) {
    if (!isGridLandCell(map, gridCell)) continue;
    if (!eraseProvince && cells.state[gridCell] !== targetStateId) continue;
    if (cells.province[gridCell] === brush.targetProvinceId) continue;
    affected.push(provinceChange(cells, originals, gridCell, brush.targetProvinceId));
  }

  return affected;
}

function getSocialAssignmentChanges(map, point, brush, originals, kind, anchorGridCell = null) {
  const radiusId = kind === "religion" ? BRUSH_RADIUS_ID.RELIGION : BRUSH_RADIUS_ID.CULTURE;
  const radius = normalizeBrushRadius(radiusId, brush?.radius);
  const cells = map.grid.cells;
  const values = cells[kind];
  const packIndex = packCellsByGrid(map);
  const affected = [];
  for (const {gridCell} of queryBrushCellsInRadius(map, point, radius, anchorGridCell)) {
    if (!isGridLandCell(map, gridCell)) continue;
    if (Number(values[gridCell] || 0) === brush.targetId) continue;
    if (!originals.has(gridCell)) {
      const packBefore = [];
      for (const packCell of packIndex?.get(gridCell) || []) {
        if (Number(map.pack.cells.h?.[packCell]) < 20) continue;
        packBefore.push({packCell, before: Number(map.pack.cells[kind]?.[packCell]) || 0});
      }
      originals.set(gridCell, {gridBefore: Number(values[gridCell] || 0), packBefore});
    }
    affected.push({gridCell, before: originals.get(gridCell).gridBefore, after: brush.targetId});
  }
  return affected;
}

function stateChange(cells, originals, gridCell, nextValue) {
  if (!originals.has(gridCell)) originals.set(gridCell, cells.state[gridCell] || 0);
  return {
    gridCell,
    before: originals.get(gridCell),
    after: nextValue
  };
}

function provinceChange(cells, originals, gridCell, nextValue) {
  if (!originals.has(gridCell)) originals.set(gridCell, cells.province[gridCell] || 0);
  return {
    gridCell,
    before: originals.get(gridCell),
    after: nextValue
  };
}

function scheduleHeightPanelSummary(state, documentRef) {
  if (state.heightEdit.summaryPending) return;
  const view = documentRef.defaultView;
  state.heightEdit.summaryPending = true;
  const refresh = () => {
    state.heightEdit.summaryPending = false;
    if (!state.heightEdit.activeStroke) updateHeightPanel(state);
  };
  if (view.requestIdleCallback) view.requestIdleCallback(refresh);
  else view.requestAnimationFrame(refresh);
}

function updateHeightPanel(state, {includeMapSummary = true} = {}) {
  const trace = state.heightEdit.activeCommitTrace;
  const update = {
    lastAffected: state.heightEdit.lastAffected,
    lastHeight: state.heightEdit.lastHeight,
    lastDelta: state.heightEdit.lastDelta,
    lastNotice: state.heightEdit.lastNotice,
    fillPreview: state.heightEdit.fillPreview,
    terrainSelection: state.heightEdit.terrainSelection?.summary || null,
    terrainSelectionSaved: state.heightEdit.terrainSelectionSaved?.summary || null,
    terrainSelectionFeather: state.heightEdit.terrainSelectionFeather,
    terrainSelectionPaintState: state.heightEdit.terrainSelectionPaint ? "painting" : state.heightEdit.terrainSelectionPaintPending ? "pending" : null,
    useTerrainSelection: Boolean(state.heightEdit.terrainSelection?.useForTools),
    graphWidth: state.options?.graphWidth,
    graphHeight: state.options?.graphHeight,
    derivedStaleSystems: heightDerivedStaleSystems(state.map),
    history: state.editHistory.getStats()
  };
  if (includeMapSummary) {
    if (trace) {
      const statsStartedAt = globalThis.performance?.now?.() ?? Date.now();
      update.currentHeightStats = summarizeCurrentHeightStats(state.map);
      recordHeightBrushCommitStage(trace, "heightPanelStats", statsStartedAt, {gridCells: state.map?.grid?.cells?.h?.length || 0});
      const previewStartedAt = globalThis.performance?.now?.() ?? Date.now();
      update.currentHeightPreview = buildCurrentHeightPreview(state.map);
      recordHeightBrushCommitStage(trace, "heightPanelPreview", previewStartedAt, {gridCells: state.map?.grid?.cells?.h?.length || 0});
    } else {
      update.currentHeightStats = summarizeCurrentHeightStats(state.map);
      update.currentHeightPreview = buildCurrentHeightPreview(state.map);
    }
  }
  if (trace) {
    const panelStartedAt = globalThis.performance?.now?.() ?? Date.now();
    state.panels.height?.update(update);
    recordHeightBrushCommitStage(trace, includeMapSummary ? "heightPanelDom" : "heightPanelLight", panelStartedAt);
  } else {
    state.panels.height?.update(update);
  }
}

function restoreSavedBrushSettings(state, display) {
  const radii = normalizeSavedBrushRadii(display?.brushRadii);
  state.brushRadii = radii;
  state.brushStrengths = normalizeSavedBrushStrengths(display?.brushStrengths);
  state.panels.height?.setBrushSettings?.(radii, state.brushStrengths);
  state.panels.economy?.setBrushRadius?.(radii[BRUSH_RADIUS_ID.ECONOMY_MARKET]);
  state.panels.state?.setBrushRadius?.(radii.state);
  state.panels.province?.setBrushRadius?.(radii.province);
  state.panels.culture?.setBrushRadius?.(radii.culture);
  state.panels.religion?.setBrushRadius?.(radii.religion);
  state.panels.biome?.setBrushRadii?.({biome: radii.biome, suitability: radii.suitability});
  state.brushCursorPreview?.refresh();
}

function heightDerivedStaleSystems(map) {
  const pending = map?.metadata?.derivedStale;
  if (!pending) return [];
  if (pending.heightEdits) return Object.keys(pending.heightEdits).length ? [...(pending.systems || [])] : [];
  return pending.systems?.includes("features") ? [...pending.systems] : [];
}

function summarizeCurrentHeightStats(map) {
  const heights = map?.grid?.cells?.h;
  if (!heights?.length) return null;
  let min = Infinity;
  let max = -Infinity;
  let water = 0;
  let land = 0;
  let lowland = 0;
  let hill = 0;
  let mountain = 0;
  let seaLevelBand = 0;
  let sum = 0;
  for (const height of heights) {
    const value = Number(height) || 0;
    if (value < min) min = value;
    if (value > max) max = value;
    if (value < 20) water += 1;
    else {
      land += 1;
      if (value < 45) lowland += 1;
      else if (value < 65) hill += 1;
      else mountain += 1;
    }
    if (value >= 18 && value <= 22) seaLevelBand += 1;
    sum += value;
  }
  const total = heights.length;
  return {
    min: Math.round(min),
    max: Math.round(max),
    water,
    land,
    lowland,
    hill,
    mountain,
    seaLevelBand,
    total,
    average: Math.round((sum / Math.max(1, total)) * 10) / 10
  };
}

const heightPreviewBins = new WeakMap();

function buildCurrentHeightPreview(map) {
  const cells = map?.grid?.cells;
  const points = map?.grid?.points;
  const heights = cells?.h;
  if (!heights?.length || !points?.length || !cells?.p?.length) return null;
  const graphWidth = Math.max(1, Number(map.metadata?.graphWidth) || Number(map.options?.graphWidth) || 1440);
  const graphHeight = Math.max(1, Number(map.metadata?.graphHeight) || Number(map.options?.graphHeight) || 960);
  const width = 96;
  const height = Math.max(32, Math.round(width * graphHeight / graphWidth));
  const totals = new Float32Array(width * height);
  // 笔触只改高度；各格在预览小图中的位置及每个像素覆盖格数由几何决定。
  let bins = heightPreviewBins.get(points);
  if (!bins || bins.pointIds !== cells.p || bins.index.length !== heights.length || bins.graphWidth !== graphWidth || bins.graphHeight !== graphHeight) {
    const index = new Int32Array(heights.length).fill(-1);
    const counts = new Uint32Array(width * height);
    for (let cell = 0; cell < index.length; cell++) {
      const point = points[cells.p[cell]];
      if (!point) continue;
      const x = clampInteger(Math.floor(point[0] / graphWidth * width), 0, width - 1);
      const y = clampInteger(Math.floor(point[1] / graphHeight * height), 0, height - 1);
      index[cell] = y * width + x;
      counts[index[cell]]++;
    }
    bins = {index, counts, pointIds: cells.p, graphWidth, graphHeight};
    heightPreviewBins.set(points, bins);
  }
  const {counts} = bins;
  let globalSum = 0;

  for (let cell = 0; cell < heights.length; cell += 1) {
    const index = bins.index[cell];
    if (index < 0) continue;
    const value = clampInteger(Math.round(Number(heights[cell]) || 0), 0, 100);
    totals[index] += value;
    globalSum += value;
  }

  const fallback = clampInteger(Math.round(globalSum / Math.max(1, heights.length)), 0, 100);
  const samples = Array.from({length: totals.length}, (_, index) => (
    counts[index] ? clampInteger(Math.round(totals[index] / counts[index]), 0, 100) : fallback
  ));
  return {width, height, samples};
}

function clampInteger(value, min, max) {
  return Math.max(min, Math.min(max, Math.round(Number(value) || 0)));
}

function updateStatePanel(state) {
  if (!isPanelOpen(state.panels.state)) return;
  state.panels.state?.update({
    map: state.map,
    lastAffected: state.stateEdit.lastAffected,
    sourceStateId: state.stateEdit.sourceStateId,
    history: state.editHistory.getStats()
  });
}

function updateGovernmentPanel(state) {
  if (!isPanelOpen(state.panels.government)) return;
  state.panels.government?.update(state.map, state.selection, state.editHistory.getStats());
}

function updateProvincePanel(state) {
  if (!isPanelOpen(state.panels.province)) return;
  state.panels.province?.update(state.map, state.selection, state.editHistory.getStats(), {
    lastAffected: state.provinceEdit.lastAffected,
    sourceProvinceId: state.provinceEdit.sourceProvinceId
  });
}

function updateCityPanel(state) {
  if (!isPanelOpen(state.panels.city)) return;
  state.panels.city?.update(state.map, state.selection, state.editHistory.getStats());
}

function updateClimatePanel(state) {
  if (!isPanelOpen(state.panels.climate)) return;
  state.panels.climate?.update(state.map, state.editHistory.getStats());
}

function updateBiomePanel(state) {
  if (!isPanelOpen(state.panels.biome)) return;
  state.panels.biome?.update(state.map, state.editHistory.getStats(), {
    active: state.panels.biome?.getBrush?.().active,
    lastAffected: state.biomeEdit.lastAffected,
    preview: state.biomeEdit.preview
  }, {
    active: state.panels.biome?.getSuitabilityBrush?.().active,
    lastAffected: state.suitabilityEdit.lastAffected,
    preview: state.suitabilityEdit.preview
  });
}

function updatePopulationPanel(state) {
  if (!isPanelOpen(state.panels.population)) return;
  state.panels.population?.update(state.map, state.editHistory.getStats());
}

function updateEmblemPanel(state) {
  if (!isPanelOpen(state.panels.emblem)) return;
  state.panels.emblem?.update(state.map, state.editHistory.getStats());
}

function updateFeaturePanel(state) {
  if (!isPanelOpen(state.panels.feature)) return;
  state.panels.feature?.update(state.map, state.editHistory.getStats());
}

function updateCulturePanel(state) {
  if (!isPanelOpen(state.panels.culture)) return;
  state.panels.culture?.update(state.map, state.selection, state.editHistory.getStats(), {
    active: state.panels.culture?.getBrush?.().active,
    lastAffected: state.cultureEdit.lastAffected
  });
}

function updateReligionPanel(state) {
  if (!isPanelOpen(state.panels.religion)) return;
  state.panels.religion?.update(state.map, state.selection, state.editHistory.getStats(), {
    active: state.panels.religion?.getBrush?.().active,
    lastAffected: state.religionEdit.lastAffected
  });
}

function updateDiplomacyPanel(state) {
  if (!isPanelOpen(state.panels.diplomacy)) return;
  state.panels.diplomacy?.update(state.map, state.selection, state.editHistory.getStats());
}

function updateEconomyPanel(state) {
  if (!isPanelOpen(state.panels.economy)) return;
  state.panels.economy?.update(state.map, state.selection, state.editHistory.getStats());
}

function updateMilitaryPanel(state) {
  if (!isPanelOpen(state.panels.military)) return;
  state.panels.military?.update(state.map, state.selection, state.editHistory.getStats());
}

function updateMarkerPanel(state) {
  if (!isPanelOpen(state.panels.marker)) return;
  state.panels.marker?.update(state.map, state.selection, state.editHistory.getStats());
  state.panels.marker?.updateEditMode?.(state.markerEdit);
}

function updateLabelNamingPanel(state) {
  if (!isPanelOpen(state.panels.labelNaming)) return;
  state.panels.labelNaming?.update(state.map, state.selection, state.editHistory.getStats());
}

function updateNotesPanel(state) {
  if (isPanelOpen(state.panels.notes)) state.panels.notes?.update(state.map, state.selection, state.editHistory.getStats());
}

function updateAllObjectPanels(state) {
  updateStatePanel(state);
  updateGovernmentPanel(state);
  updateProvincePanel(state);
  updateCityPanel(state);
  updateClimatePanel(state);
  updateBiomePanel(state);
  updatePopulationPanel(state);
  updateEmblemPanel(state);
  updateFeaturePanel(state);
  updateCulturePanel(state);
  updateReligionPanel(state);
  updateDiplomacyPanel(state);
  updateEconomyPanel(state);
  updateMilitaryPanel(state);
  updateMarkerPanel(state);
  updateLabelNamingPanel(state);
  updateRoutePanel(state);
  updateRiverPanel(state);
  updateOceanCurrentPanel(state);
  updateLakePanel(state);
  updateZonePanel(state);
  updateNotesPanel(state);
  updateMeasurementPanel(state);
}

function updateLakePanel(state) {
  if (isPanelOpen(state.panels.lake)) state.panels.lake?.update(state.map, state.selection, state.editHistory.getStats());
}

function updateZonePanel(state) {
  if (isPanelOpen(state.panels.zone)) state.panels.zone?.update(state.map, state.selection, state.editHistory.getStats());
}

function updateMeasurementPanel(state) {
  if (isPanelOpen(state.panels.measurement)) state.panels.measurement?.update(state.map, state.editHistory.getStats());
}

function updateRoutePanel(state) {
  if (isPanelOpen(state.panels.route)) state.panels.route?.update(state.map, state.selection, state.editHistory.getStats());
}

function updateRiverPanel(state) {
  if (isPanelOpen(state.panels.river)) state.panels.river?.update(state.map, state.selection, state.editHistory.getStats(), state.editingObject);
}

function updateOceanCurrentPanel(state) {
  if (isPanelOpen(state.panels.oceanCurrent)) state.panels.oceanCurrent?.update(state.map, state.editHistory.getStats());
}

function isPanelOpen(panel) {
  return Boolean(panel?.isOpen?.());
}

function refreshRuntimeAndPickPanels(documentRef, state) {
  updateRuntimePanel(documentRef, state);
  updatePickPanel(documentRef, state);
}

function labelKeyForObject(object) {
  if (!object?.kind) return null;
  if (object.kind === OBJECT_KIND.LABEL) return `${object.targetKind || OBJECT_KIND.CITY}:${object.targetId ?? object.id}`;
  if (object.kind === OBJECT_KIND.CITY || object.kind === OBJECT_KIND.STATE) return `${object.kind}:${object.id}`;
  return null;
}

function routeDisplayName(map, route, routeId) {
  if (!route) return `路线 #${routeId}`;
  const from = map?.settlements?.cities?.[route.from]?.name || (route.from >= 0 ? `#${route.from}` : "");
  const to = map?.settlements?.cities?.[route.to]?.name || (route.to >= 0 ? `#${route.to}` : "");
  if (from && to) return `${from} -> ${to}`;
  return `路线 #${routeId}`;
}

function getNewLabelPoint(state) {
  if (Number.isFinite(state.pick?.worldX) && Number.isFinite(state.pick?.worldY)) {
    return {x: state.pick.worldX, y: state.pick.worldY};
  }
  const object = state.selection?.object;
  if (object?.kind === OBJECT_KIND.CITY) {
    const city = state.map?.settlements?.cities?.[object.id];
    if (city) return {x: city.x, y: city.y};
  }
  if (object?.kind === OBJECT_KIND.LABEL && object.targetKind === LABEL_TARGET_KIND.CUSTOM) {
    const label = (state.map?.labels?.custom || []).find(item => item.id === (object.targetId ?? object.id));
    if (label) return {x: label.x, y: label.y};
  }
  return {
    x: (state.map?.metadata?.graphWidth || 1440) / 2,
    y: (state.map?.metadata?.graphHeight || 960) / 2
  };
}

function setStatePanelTarget(state, stateId) {
  if (!Number.isInteger(stateId) || stateId < 0) return;
  state.panels.state?.setTargetStateId(stateId);
  updateStatePanel(state);
}

function getStateIdFromSelection(state) {
  const object = state.selection?.object;
  if (object?.kind === OBJECT_KIND.STATE) return object.id;
  if (Number.isInteger(object?.stateId)) return object.stateId;
  return null;
}

function getStateIdFromPick(state) {
  if (Number.isInteger(state.pick?.gridCell)) return state.map.grid.cells.state[state.pick.gridCell] ?? null;
  if (state.pick?.politicalObject?.kind === OBJECT_KIND.STATE) return state.pick.politicalObject.id;
  return null;
}

function getStateIdAtEvent(state, event) {
  const pick = state.renderer.pickCellClientPoint(event.clientX, event.clientY);
  if (Number.isInteger(pick?.gridCell) && pick.gridCell >= 0) {
    return state.map.grid.cells.state[pick.gridCell] ?? null;
  }
  return null;
}

function setProvincePanelTarget(state, provinceId) {
  if (!Number.isInteger(provinceId) || provinceId < 0) return;
  state.panels.province?.setSelectedProvinceId(provinceId);
  updateProvincePanel(state);
}

function getProvinceIdFromSelection(state) {
  const object = state.selection?.object;
  if (object?.kind === OBJECT_KIND.PROVINCE) return object.id;
  if (Number.isInteger(object?.provinceId)) return object.provinceId;
  if (object?.kind === OBJECT_KIND.CITY) return state.map?.settlements?.cities?.[object.id]?.province || null;
  return null;
}

function getProvinceIdFromPick(state) {
  if (Number.isInteger(state.pick?.gridCell)) return state.map.grid.cells.province[state.pick.gridCell] ?? null;
  if (state.pick?.politicalObject?.kind === OBJECT_KIND.PROVINCE) return state.pick.politicalObject.id;
  return null;
}

function getProvinceIdAtEvent(state, event) {
  const pick = state.renderer.pickCellClientPoint(event.clientX, event.clientY);
  if (Number.isInteger(pick?.gridCell) && pick.gridCell >= 0) {
    return state.map.grid.cells.province[pick.gridCell] ?? null;
  }
  return null;
}

function getCityIdAtEvent(state, event) {
  const pick = state.renderer.pickClientPoint(event.clientX, event.clientY);
  const selectedMoveCityId = state.cityEdit?.moveMode ? state.cityEdit.moveCityId : null;
  const relocationCityId = resolveCityRelocationPointerCityId(pick, selectedMoveCityId);
  if (Number.isInteger(relocationCityId)) return relocationCityId;
  const object = pick?.cityObject || pick?.object;
  if (object?.kind === OBJECT_KIND.CITY || object?.kind === "city") {
    const id = Number(object.id);
    return Number.isInteger(id) ? id : null;
  }
  const packCell = Number.isInteger(pick?.packCell) ? pick.packCell : null;
  const burgId = Number.isInteger(packCell) ? state.map?.pack?.cells?.burg?.[packCell] : null;
  if (!Number.isInteger(burgId) || burgId <= 0) return null;
  const city = (state.map?.settlements?.cities || []).find(item => item && (item.burgId === burgId || item.id === burgId));
  return Number.isInteger(city?.id) ? city.id : null;
}

function updateProvincePickAtLastPointer(state) {
  const pointer = state.provinceEdit.lastPointer;
  if (!pointer) return;
  state.pick = state.renderer.pickClientPoint(pointer.clientX, pointer.clientY);
}

function updateStatePickAtLastPointer(state) {
  const pointer = state.stateEdit.lastPointer;
  if (!pointer) return;
  state.pick = state.renderer.pickClientPoint(pointer.clientX, pointer.clientY);
}

function updateEditingInteractionLock(state, documentRef) {
  const interactionLocked = isEditingInteractionLocked(state);
  const allowedPanelIds = getAllowedEditingPanelIds(state);
  const signature = `${interactionLocked ? 1 : 0}:${allowedPanelIds.join(",")}`;
  if (state.editingInteractionLockSignature !== signature) {
    setEditingInteractionLock(documentRef, interactionLocked, {allowedPanelIds});
    state.editingInteractionLockSignature = signature;
  }
  syncEditorStateSnapshot(buildEditorStateSnapshot(state, interactionLocked, allowedPanelIds));
}

function isEditingInteractionLocked(state) {
  return Boolean(state.canvasToolModes.getActive()?.locksInteraction || state.editingObject);
}

function getAllowedEditingPanelIds(state) {
  const activeMode = state.canvasToolModes.getActive();
  if (activeMode?.locksInteraction) return activeMode.allowedPanelIds;
  if (state.editingObject?.kind === OBJECT_KIND.RIVER) return ["river-panel"];
  if (state.editingObject) return ["object-details"];
  return [];
}

function buildEditorStateSnapshot(state, interactionLocked, allowedPanelIds) {
  const heightBrush = state.panels.height?.getBrush?.() || {};
  const stateBrush = state.panels.state?.getBrush?.() || {};
  const provinceBrush = state.panels.province?.getBrush?.() || {};
  return {
    activeEditor: getActiveEditorKind(state),
    canvasToolMode: state.canvasToolModes.getSnapshot(),
    interactionLocked,
    allowedPanelIds,
    editingObject: state.editingObject ? {...state.editingObject} : null,
    height: {
      active: Boolean(heightBrush.active),
      action: heightBrush.action || "raise",
      scope: heightBrush.scope || "all",
      radius: Number(heightBrush.radius) || 0,
      strength: Number(heightBrush.strength) || 0,
      fillTolerance: Number(heightBrush.fillTolerance) || 0,
      lineWidth: Number(heightBrush.lineWidth) || 0,
      linePower: Number(heightBrush.linePower) || 0,
      falloff: Boolean(heightBrush.falloff),
      globalToolSeed: state.heightEdit.globalToolSeed,
      lineStart: state.heightEdit.lineStart ? {x: Math.round(state.heightEdit.lineStart.point.x), y: Math.round(state.heightEdit.lineStart.point.y)} : null,
      lastAffected: state.heightEdit.lastAffected,
      lastHeight: state.heightEdit.lastHeight,
      lastDelta: state.heightEdit.lastDelta,
      lastNotice: state.heightEdit.lastNotice,
      fillPreview: state.heightEdit.fillPreview ? {...state.heightEdit.fillPreview} : null,
      terrainSelectionBox: state.heightEdit.terrainSelectionBox ? {
        operation: state.heightEdit.terrainSelectionBox.request?.operation || "replace",
        start: state.heightEdit.terrainSelectionBox.start ? {
          x: Math.round(state.heightEdit.terrainSelectionBox.start.point.x * 10) / 10,
          y: Math.round(state.heightEdit.terrainSelectionBox.start.point.y * 10) / 10
        } : null
      } : null,
      terrainSelectionPoint: state.heightEdit.terrainSelectionPoint ? {
        operation: state.heightEdit.terrainSelectionPoint.request?.operation || "replace",
        source: state.heightEdit.terrainSelectionPoint.request?.source || "connected-height"
      } : null,
      terrainSelectionPaint: state.heightEdit.terrainSelectionPaint ? {
        active: true,
        operation: state.heightEdit.terrainSelectionPaint.request?.operation || "replace",
        stampCount: state.heightEdit.terrainSelectionPaint.stampCount,
        candidateCount: state.heightEdit.terrainSelectionPaint.candidateCellIds.size
      } : state.heightEdit.terrainSelectionPaintPending ? {
        active: false,
        operation: state.heightEdit.terrainSelectionPaintPending.request?.operation || "replace",
        stampCount: 0,
        candidateCount: 0
      } : null
    },
    conditionalHeightTransform: state.panels.height?.getConditionalTransformSnapshot?.() || null,
    globalHeightToolPreview: state.panels.height?.getGlobalToolPreview?.() || null,
    terrainHeightTemplate: state.panels.height?.getTerrainTemplateSnapshot?.() || null,
    terrainHeightSelection: state.panels.height?.getTerrainSelectionSnapshot?.() || null,
    stateBrush: {
      active: Boolean(stateBrush.active),
      addMode: Boolean(state.stateEdit.addMode),
      deleteMode: Boolean(state.stateEdit.deleteMode),
      targetStateId: stateBrush.targetStateId ?? null,
      lastAffected: state.stateEdit.lastAffected,
      sourceStateId: state.stateEdit.sourceStateId
    },
    provinceBrush: {
      active: Boolean(provinceBrush.active),
      addMode: Boolean(state.provinceEdit.addMode),
      deleteMode: Boolean(state.provinceEdit.deleteMode),
      targetProvinceId: provinceBrush.targetProvinceId ?? null,
      lastAffected: state.provinceEdit.lastAffected,
      sourceProvinceId: state.provinceEdit.sourceProvinceId
    },
    city: {
      addMode: Boolean(state.cityEdit.addMode),
      deleteMode: Boolean(state.cityEdit.deleteMode),
      lastCreatedCityId: state.cityEdit.lastCreatedCityId
    },
    marker: {
      mode: state.markerEdit.mode,
      type: state.markerEdit.type,
      markerId: state.markerEdit.markerId,
      lastPackCell: state.markerEdit.lastPackCell
    },
    history: state.editHistory.getStats(),
    lastEditRefresh: state.lastEditRefresh
  };
}

function conditionalHeightTransformLabel(operator) {
  if (operator === "add") return "条件加高";
  if (operator === "subtract") return "条件降低";
  if (operator === "multiply") return "条件乘算";
  if (operator === "divide") return "条件除算";
  return "条件指数变换";
}

function getActiveEditorKind(state) {
  const modeId = state.canvasToolModes.getActive()?.id;
  if (modeId === CANVAS_TOOL_MODE.HEIGHT_BRUSH) return "height";
  if (modeId === CANVAS_TOOL_MODE.STATE_BRUSH) return "state";
  if (modeId === CANVAS_TOOL_MODE.PROVINCE_BRUSH) return "province";
  if (modeId === CANVAS_TOOL_MODE.CULTURE_ASSIGN) return "culture";
  if (modeId === CANVAS_TOOL_MODE.RELIGION_ASSIGN) return "religion";
  if (modeId === CANVAS_TOOL_MODE.BIOME_ASSIGN) return "biome";
  if (modeId === CANVAS_TOOL_MODE.SUITABILITY_PAINT) return "suitability";
  if (modeId === CANVAS_TOOL_MODE.MARKET_ASSIGN) return "economy";
  if (modeId === CANVAS_TOOL_MODE.MEASUREMENT_DRAW) return "measurement";
  if (modeId) return modeId;
  if (state.editingObject?.kind) return state.editingObject.kind;
  return null;
}

function getProvinceStateId(map, provinceId) {
  const province = map?.politics?.provinces?.[provinceId] || map?.pack?.provinces?.[provinceId];
  return province?.state || 0;
}

function isGridLandCell(map, gridCell) {
  if (map.grid.cells.h?.[gridCell] < 20) return false;
  const featureId = map.grid.cells.f?.[gridCell];
  const feature = map.features.features?.[featureId];
  return feature ? Boolean(feature.land) : true;
}

function summarizeChangedHeights(changes) {
  if (!changes.length) return "none";
  const values = changes.map(change => change.after);
  return `${Math.min(...values)}..${Math.max(...values)}`;
}

function summarizeChangedHeightDelta(changes) {
  if (!changes.length) return "none";
  const average = changes.reduce((sum, change) => sum + change.after - change.before, 0) / changes.length;
  const rounded = Math.round(average * 10) / 10;
  return rounded > 0 ? `+${rounded}` : String(rounded);
}

function capturePointer(element, pointerId) {
  try {
    element.setPointerCapture(pointerId);
  } catch {
    // Synthetic pointer events and some browser paths may not allow capture.
  }
}

function releasePointer(element, pointerId) {
  try {
    if (element.hasPointerCapture(pointerId)) element.releasePointerCapture(pointerId);
  } catch {
    // Pointer capture may already be gone after cancel/up.
  }
}
