/**
 * OBS Blade - Exact Replication of User App
 * Pure Native Web Client (HTML5 / Vanilla ES6 / CSS3)
 */

import { buildPropertiesView } from './obs-properties-builder.js';

function pushDialogBack(id, onBack) {
  if (window.DialogBackManager && typeof window.DialogBackManager.push === 'function') {
    window.DialogBackManager.push(id, onBack);
  }
}

function popDialogBack(id) {
  if (window.DialogBackManager && typeof window.DialogBackManager.pop === 'function') {
    window.DialogBackManager.pop(id);
  }
}

// State
const state = {
  obs: new window.OBSWebSocket(),
  obsStatus: 'disconnected', // 'disconnected' | 'connecting' | 'connected'
  url: '',
  password: '',
  studioMode: true,
  currentProgramScene: 'Verse Bottom',
  currentPreviewScene: 'Testimony',
  selectedCategoryScene: '__CURRENT__',
  scenes: [],
  sceneItems: [],
  isPreviewExpanded: false,
  selectedMediaSource: null,
  isStreaming: false,
  isRecording: false,
  hiddenSceneButtons: new Set(),
  hiddenSceneTabs: new Set(),
  wakeLockEnabled: false,
  clientStudioModeControls: true,
  showScenePreview: true,
  showCurrentSceneTab: true,
  showSourceTypeInList: false,
  enableSourceLock: false,
  enableSourceFilters: false,
  enableEditMediaText: false,
  enableMediaPlayback: false,
  enablePtz: false,
  enableRenameSource: false,
  enableStreamRecord: false,
  advancedOptionsEnabled: false,
  copiedTransform: null,
  activeEditTransform: null,
};

// Wrap state.obs.call with a safety timeout so half-open mobile Wi-Fi never hangs indefinitely
(function attachObsCallTimeout(obsInstance) {
  if (!obsInstance || typeof obsInstance.call !== 'function') return;
  const rawCall = obsInstance.call.bind(obsInstance);
  obsInstance.call = function timedObsCall(requestType, requestData, timeoutMs) {
    const ms =
      typeof timeoutMs === 'number' && timeoutMs > 0
        ? timeoutMs
        : requestType === 'GetSourceScreenshot'
          ? 3500
          : 6000;
    let timer = null;
    const reqPromise = rawCall(requestType, requestData);
    const timeoutPromise = new Promise((_, reject) => {
      timer = setTimeout(() => {
        const err = new Error(`OBS request "${requestType}" timed out after ${ms}ms`);
        err.code = 'ETIMEDOUT';
        reject(err);
      }, ms);
    });
    return Promise.race([reqPromise, timeoutPromise]).finally(() => {
      if (timer) clearTimeout(timer);
    });
  };
})(state.obs);

// DOM Elements
const el = {
  // App Bar
  btnTopClose: document.getElementById('btn-top-close'),
  navTopTitle: document.getElementById('nav-top-title'),
  btnTopMenu: document.getElementById('btn-top-menu'),

  // Top Scene Buttons Grid & Studio Controls
  scenesGridTop: document.getElementById('scenes-grid-top'),
  studioModeRowContainer: document.getElementById('studio-mode-row-container'),
  studioModeToggle: document.getElementById('studio-mode-toggle'),
  checkboxStudio: document.getElementById('checkbox-studio'),
  btnTriggerTransition: document.getElementById('btn-trigger-transition'),

  // Preview Collapsible
  scenePreviewSection: document.getElementById('scene-preview-section'),
  previewToggleBar: document.getElementById('preview-toggle-bar'),
  previewChevron: document.getElementById('preview-chevron'),
  previewAccordionBody: document.getElementById('preview-accordion-body'),
  previewLiveImg: document.getElementById('preview-live-img'),
  previewEmptyText: document.getElementById('preview-empty-text'),
  btnPreviewRefresh: document.getElementById('btn-preview-refresh'),
  chkExpanderAutoRefresh: document.getElementById('chk-expander-auto-refresh'),

  // Category / Scene Text Grid
  categoryTextGrid: document.getElementById('category-text-grid'),

  // Sources List
  sourcesListScroll: document.getElementById('sources-list-scroll'),
  sourcesListContainer: document.getElementById('sources-list-container'),

  // Three-dots Anchored Dropdown Menu
  dropdownMenuOverlay: document.getElementById('dropdown-menu-overlay'),
  dropdownMenuCard: document.getElementById('dropdown-menu-card'),
  btnMenuEditButtons: document.getElementById('btn-menu-edit-buttons'),
  btnMenuEditTabs: document.getElementById('btn-menu-edit-tabs'),
  btnMenuAddScene: document.getElementById('btn-menu-add-scene'),
  btnMenuConnection: document.getElementById('btn-menu-connection'),
  btnMenuSettings: document.getElementById('btn-menu-settings'),
  dropdownDividerStreamRecord: document.getElementById('dropdown-divider-stream-record'),
  btnMenuToggleStream: document.getElementById('btn-menu-toggle-stream'),
  textMenuStream: document.getElementById('text-menu-stream'),
  btnMenuToggleRecord: document.getElementById('btn-menu-toggle-record'),
  textMenuRecord: document.getElementById('text-menu-record'),

  // Dedicated OBS WebSocket Connection Modal
  modalConnection: document.getElementById('modal-connection'),
  btnBackConnection: document.getElementById('btn-back-connection'),
  btnCloseConnection: document.getElementById('btn-close-connection'),
  formSettingsConn: document.getElementById('form-settings-conn'),
  setIp: document.getElementById('set-ip'),
  chkOverrideIp: document.getElementById('chk-override-ip'),
  setPort: document.getElementById('set-port'),
  chkOverridePort: document.getElementById('chk-override-port'),
  setPass: document.getElementById('set-pass'),
  chkOverridePass: document.getElementById('chk-override-pass'),
  setFileUrl: document.getElementById('set-file-url'),
  chkOverrideFileUrl: document.getElementById('chk-override-file-url'),
  setFilePass: document.getElementById('set-file-pass'),
  chkOverrideFilePass: document.getElementById('chk-override-file-pass'),
  btnResetConnection: document.getElementById('btn-reset-connection'),
  btnUseRealObs: document.getElementById('btn-use-real-obs'),
  btnUseSim: document.getElementById('btn-use-sim'),

  // Edit Scene Buttons Modal
  modalEditScenes: document.getElementById('modal-edit-scenes'),
  btnBackEditScenes: document.getElementById('btn-back-edit-scenes'),
  btnCloseEditScenes: document.getElementById('btn-close-edit-scenes'),
  btnResetEditScenes: document.getElementById('btn-reset-edit-scenes'),
  editScenesCheckboxList: document.getElementById('edit-scenes-checkbox-list'),

  // Edit Scene Tabs Modal
  modalEditTabs: document.getElementById('modal-edit-tabs'),
  btnBackEditTabs: document.getElementById('btn-back-edit-tabs'),
  btnCloseEditTabs: document.getElementById('btn-close-edit-tabs'),
  btnResetEditTabs: document.getElementById('btn-reset-edit-tabs'),
  editTabsCheckboxList: document.getElementById('edit-tabs-checkbox-list'),

  // Settings Modal
  modalSettings: document.getElementById('modal-settings'),
  btnBackSettings: document.getElementById('btn-back-settings'),
  btnCloseSettings: document.getElementById('btn-close-settings'),
  toggleWakeLock: document.getElementById('toggle-wake-lock'),
  toggleClientStudio: document.getElementById('toggle-client-studio'),
  toggleScenePreview: document.getElementById('toggle-scene-preview'),
  toggleCurrentSceneTab: document.getElementById('toggle-current-scene-tab'),
  toggleShowSourceType: document.getElementById('toggle-show-source-type'),

  // Edit Source / Source Settings Modal (Native Dynamic OBS Properties)
  modalMediaFile: document.getElementById('modal-media-file'),
  btnBackMediaModal: document.getElementById('btn-back-media-modal'),
  btnCloseMediaModal: document.getElementById('btn-close-media-modal'),
  mediaSourceTitle: document.getElementById('media-source-title'),
  sourceTypePill: document.getElementById('source-type-pill'),
  sourcePropertiesForm: document.getElementById('source-properties-form'),
  propertiesStatusBanner: document.getElementById('properties-status-banner'),
  btnPropertiesDefaults: document.getElementById('btn-properties-defaults'),
  btnPropertiesApply: document.getElementById('btn-properties-apply'),
  propLocalFileInput: document.getElementById('prop-local-file-input'),

  // Dedicated Edit Media Modal (Known Image & Video Sources)
  modalEditMedia: document.getElementById('modal-edit-media'),
  btnBackEditMedia: document.getElementById('btn-back-edit-media'),
  btnCloseEditMedia: document.getElementById('btn-close-edit-media'),
  editMediaTitle: document.getElementById('edit-media-title'),
  editMediaTypeBadge: document.getElementById('edit-media-type-badge'),
  editMediaStatusBanner: document.getElementById('edit-media-status-banner'),
  editMediaCurrentPath: document.getElementById('edit-media-current-path'),
  editMediaUploadDir: document.getElementById('edit-media-upload-dir'),
  btnMediaChangeFolder: document.getElementById('btn-media-change-folder'),
  inputEditMediaPath: document.getElementById('input-edit-media-path'),
  btnMediaBrowseHost: document.getElementById('btn-media-browse-host'),
  btnMediaBrowseLocal: document.getElementById('btn-media-browse-local'),
  btnApplyEditMedia: document.getElementById('btn-apply-edit-media'),

  // Dedicated Full Preview Modal
  modalFullPreview: document.getElementById('modal-full-preview'),
  btnBackFullPreview: document.getElementById('btn-back-full-preview'),
  btnCloseFullPreview: document.getElementById('btn-close-full-preview'),
  fullPreviewTitle: document.getElementById('full-preview-title'),
  fullPreviewTypeBadge: document.getElementById('full-preview-type-badge'),
  fullPreviewImg: document.getElementById('full-preview-img'),
  fullPreviewLoading: document.getElementById('full-preview-loading'),
  fullPreviewFallback: document.getElementById('full-preview-fallback'),
  fullPreviewFallbackIcon: document.getElementById('full-preview-fallback-icon'),
  fullPreviewFallbackTitle: document.getElementById('full-preview-fallback-title'),
  fullPreviewFallbackDesc: document.getElementById('full-preview-fallback-desc'),
  fullPreviewStatusText: document.getElementById('full-preview-status-text'),
  fullPreviewTimestamp: document.getElementById('full-preview-timestamp'),
  fullPreviewSceneHint: document.getElementById('full-preview-scene-hint'),
  fullPreviewResHint: document.getElementById('full-preview-res-hint'),
  btnFullPreviewRefresh: document.getElementById('btn-full-preview-refresh'),
  chkFullPreviewAutoRefresh: document.getElementById('chk-full-preview-auto-refresh'),

  // OBS Host Filesystem Browser Modal
  modalHostFileBrowser: document.getElementById('modal-host-file-browser'),
  btnBackHostBrowser: document.getElementById('btn-back-host-browser'),
  btnCloseHostBrowser: document.getElementById('btn-close-host-browser'),
  btnHostNavUp: document.getElementById('btn-host-nav-up'),
  hostBrowserBreadcrumb: document.getElementById('host-browser-breadcrumb'),
  hostBrowserEntries: document.getElementById('host-browser-entries'),
  hostBrowserFooter: document.getElementById('host-browser-footer'),
  btnSelectCurrentFolder: document.getElementById('btn-select-current-folder'),
  modalLargeUploadConfirm: document.getElementById('modal-large-upload-confirm'),
  largeUploadConfirmBody: document.getElementById('large-upload-confirm-body'),
  btnCancelLargeUpload: document.getElementById('btn-cancel-large-upload'),
  btnConfirmLargeUpload: document.getElementById('btn-confirm-large-upload'),

  // Context Menu
  contextMenuPopover: document.getElementById('context-menu-popover'),
  contextMenuHeader: document.getElementById('context-menu-header'),
  contextMenuItems: document.getElementById('context-menu-items'),

  // Filters Modal
  modalFilters: document.getElementById('modal-filters'),
  btnBackFiltersModal: document.getElementById('btn-back-filters-modal'),
  btnCloseFiltersModal: document.getElementById('btn-close-filters-modal'),
  filtersModalTitle: document.getElementById('filters-modal-title'),
  filtersTargetSubtitle: document.getElementById('filters-target-subtitle'),
  filtersTargetName: document.getElementById('filters-target-name'),
  filtersListContainer: document.getElementById('filters-list-container'),
  btnToggleAddFilter: document.getElementById('btn-toggle-add-filter'),
  formAddFilter: document.getElementById('form-add-filter'),
  selectFilterKind: document.getElementById('select-filter-kind'),
  inputFilterName: document.getElementById('input-filter-name'),
  btnCancelAddFilter: document.getElementById('btn-cancel-add-filter'),

  // Rename Modal
  modalRenameItem: document.getElementById('modal-rename-item'),
  renameModalTitle: document.getElementById('rename-modal-title'),
  renameItemLabel: document.getElementById('rename-item-label'),
  inputRenameItem: document.getElementById('input-rename-item'),
  btnCancelRename: document.getElementById('btn-cancel-rename'),
  formRenameItem: document.getElementById('form-rename-item'),

  // Create Scene Modal
  modalCreateScene: document.getElementById('modal-create-scene'),
  inputCreateSceneName: document.getElementById('input-create-scene-name'),
  btnCancelCreateScene: document.getElementById('btn-cancel-create-scene'),
  formCreateScene: document.getElementById('form-create-scene'),

  // Confirm Delete Modal
  modalConfirmDelete: document.getElementById('modal-confirm-delete'),
  confirmDeleteTitle: document.getElementById('confirm-delete-title'),
  confirmDeleteDesc: document.getElementById('confirm-delete-desc'),
  btnCancelConfirmDelete: document.getElementById('btn-cancel-confirm-delete'),
  btnExecuteConfirmDelete: document.getElementById('btn-execute-confirm-delete'),

  // Advanced Options & Feature Toggles
  toggleSourceLock: document.getElementById('toggle-source-lock'),
  toggleSourceFilters: document.getElementById('toggle-source-filters'),
  toggleEditMediaText: document.getElementById('toggle-edit-media-text'),
  toggleMediaPlayback: document.getElementById('toggle-media-playback'),
  togglePtz: document.getElementById('toggle-ptz'),
  toggleRenameSource: document.getElementById('toggle-rename-source'),
  toggleStreamRecord: document.getElementById('toggle-stream-record'),
  toggleAdvancedOptions: document.getElementById('toggle-advanced-options'),
  btnClearThumbCache: document.getElementById('btn-clear-thumb-cache'),
  btnClearAllCache: document.getElementById('btn-clear-all-cache'),
  settingsCacheStatus: document.getElementById('settings-cache-status'),
  sourcesHeaderBar: document.getElementById('sources-header-bar'),
  btnAddSource: document.getElementById('btn-add-source'),

  // Create Source Modal
  modalCreateSource: document.getElementById('modal-create-source'),
  selectSourceKind: document.getElementById('select-source-kind'),
  inputCreateSourceName: document.getElementById('input-create-source-name'),
  btnCancelCreateSource: document.getElementById('btn-cancel-create-source'),
  formCreateSource: document.getElementById('form-create-source'),

  // Edit Transform Modal (OBS 32+)
  modalEditTransform: document.getElementById('modal-edit-transform'),
  btnBackEditTransform: document.getElementById('btn-back-edit-transform'),
  btnDoneEditTransform: document.getElementById('btn-done-edit-transform'),
  editTransformTitle: document.getElementById('edit-transform-title'),
  transformSceneBadge: document.getElementById('transform-scene-badge'),
  transformTypeBadge: document.getElementById('transform-type-badge'),
  transformDimsBadge: document.getElementById('transform-dims-badge'),
  btnCopyTransform: document.getElementById('btn-copy-transform'),
  btnPasteTransform: document.getElementById('btn-paste-transform'),
  textPasteTransform: document.getElementById('text-paste-transform'),
  btnResetTransform: document.getElementById('btn-reset-transform'),
  transformStatusBanner: document.getElementById('transform-status-banner'),
  btnPresetFit: document.getElementById('btn-preset-fit'),
  btnPresetStretch: document.getElementById('btn-preset-stretch'),
  btnPresetCenter: document.getElementById('btn-preset-center'),
  btnPresetFlipH: document.getElementById('btn-preset-flip-h'),
  btnPresetFlipV: document.getElementById('btn-preset-flip-v'),
  formEditTransform: document.getElementById('form-edit-transform'),
  transformPosAlignment: document.getElementById('transform-pos-alignment'),
  transformPosX: document.getElementById('transform-pos-x'),
  transformPosY: document.getElementById('transform-pos-y'),
  transformRotation: document.getElementById('transform-rotation'),
  transformSizeW: document.getElementById('transform-size-w'),
  transformSizeH: document.getElementById('transform-size-h'),
  transformScaleX: document.getElementById('transform-scale-x'),
  transformScaleY: document.getElementById('transform-scale-y'),
  transformBoundsType: document.getElementById('transform-bounds-type'),
  transformBoundsAlignment: document.getElementById('transform-bounds-alignment'),
  transformBoundsW: document.getElementById('transform-bounds-w'),
  transformBoundsH: document.getElementById('transform-bounds-h'),
  transformCropTop: document.getElementById('transform-crop-top'),
  transformCropBottom: document.getElementById('transform-crop-bottom'),
  transformCropLeft: document.getElementById('transform-crop-left'),
  transformCropRight: document.getElementById('transform-crop-right'),
  btnRevertTransform: document.getElementById('btn-revert-transform'),
  btnApplyTransform: document.getElementById('btn-apply-transform'),

  // Pan & Zoom (PTZ) Modal Elements
  modalPtz: document.getElementById('modal-ptz'),
  btnBackPtz: document.getElementById('btn-back-ptz'),
  btnDonePtz: document.getElementById('btn-done-ptz'),
  ptzModalTitle: document.getElementById('ptz-modal-title'),
  ptzBoundsWarning: document.getElementById('ptz-bounds-warning'),
  ptzSourceBadge: document.getElementById('ptz-source-badge'),
  ptzSceneBadge: document.getElementById('ptz-scene-badge'),
  ptzZoomIndicator: document.getElementById('ptz-zoom-indicator'),
  btnPtzRefreshFrame: document.getElementById('btn-ptz-refresh-frame'),
  ptzStatusBanner: document.getElementById('ptz-status-banner'),
  ptzGestureViewport: document.getElementById('ptz-gesture-viewport'),
  ptzCropMask: document.getElementById('ptz-crop-mask'),
  ptzLiveImg: document.getElementById('ptz-live-img'),
  ptzLiveVideo: document.getElementById('ptz-live-video'),
  ptzLoadingSpinner: document.getElementById('ptz-loading-spinner'),
  ptzPreviewFallback: document.getElementById('ptz-preview-fallback'),
  ptzZoomLevelText: document.getElementById('ptz-zoom-level-text'),
  btnPtzZoomOut: document.getElementById('btn-ptz-zoom-out'),
  sliderPtzZoom: document.getElementById('slider-ptz-zoom'),
  btnPtzZoomIn: document.getElementById('btn-ptz-zoom-in'),
  btnPtzZoomReset: document.getElementById('btn-ptz-zoom-reset'),
  btnPtzPanUp: document.getElementById('btn-ptz-pan-up'),
  btnPtzPanDown: document.getElementById('btn-ptz-pan-down'),
  btnPtzPanLeft: document.getElementById('btn-ptz-pan-left'),
  btnPtzPanRight: document.getElementById('btn-ptz-pan-right'),
  btnPtzPanCenter: document.getElementById('btn-ptz-pan-center'),
  hikPtzDial: document.getElementById('hik-ptz-dial'),
  hikPtzKnob: document.getElementById('hik-ptz-knob'),
  hikPanXText: document.getElementById('hik-pan-x-text'),
  hikPanYText: document.getElementById('hik-pan-y-text'),
  ptzPresetsSectionTitle: document.getElementById('ptz-presets-section-title'),
  btnOpenSavePreset: document.getElementById('btn-open-save-preset'),
  ptzPresetsListContainer: document.getElementById('ptz-presets-list-container'),
  modalHwPresetActions: document.getElementById('modal-hw-preset-actions'),
  hwPresetSheetTitle: document.getElementById('hw-preset-sheet-title'),
  btnHwPresetActSet: document.getElementById('btn-hw-preset-act-set'),
  btnHwPresetActRename: document.getElementById('btn-hw-preset-act-rename'),
  btnHwPresetActDelete: document.getElementById('btn-hw-preset-act-delete'),
  btnHwPresetActCancel: document.getElementById('btn-hw-preset-act-cancel'),
  btnPtzReturnWide: document.getElementById('btn-ptz-return-wide'),
  btnPtzApplyNow: document.getElementById('btn-ptz-apply-now'),
  modalSavePtzPreset: document.getElementById('modal-save-ptz-preset'),
  formSavePtzPreset: document.getElementById('form-save-ptz-preset'),
  inputPtzPresetName: document.getElementById('input-ptz-preset-name'),
  btnCancelSavePtzPreset: document.getElementById('btn-cancel-save-ptz-preset'),
  btnHwRenameTemp: document.getElementById('btn-hw-rename-temp'),
  btnHwRenameOnvif: document.getElementById('btn-hw-rename-onvif'),
  btnSubmitSavePtzPreset: document.getElementById('btn-submit-save-ptz-preset'),
  ptzModeBar: document.getElementById('ptz-mode-bar'),
  btnPtzModeDigital: document.getElementById('btn-ptz-mode-digital'),
  btnPtzModeHw: document.getElementById('btn-ptz-mode-hw'),
  ptzHwDeviceWrap: document.getElementById('ptz-hw-device-wrap'),
  selectPtzHwDevice: document.getElementById('select-ptz-hw-device'),
  ptzHwStatusBadge: document.getElementById('ptz-hw-status-badge'),
  ptzHwDragIndicator: document.getElementById('ptz-hw-drag-indicator'),
  ptzHwDragAnchor: document.getElementById('ptz-hw-drag-anchor'),
  ptzHwDragPuck: document.getElementById('ptz-hw-drag-puck'),
  ptzGestureHintText: document.getElementById('ptz-gesture-hint-text'),
  groupPtzPresetSlot: document.getElementById('group-ptz-preset-slot'),
  inputPtzPresetSlot: document.getElementById('input-ptz-preset-slot'),
  ptzSavePresetHelp: document.getElementById('ptz-save-preset-help'),
  btnPtzAutofocus: document.getElementById('btn-ptz-autofocus'),
  btnPtzHwAbsPreview: document.getElementById('btn-ptz-hw-abs-preview'),
  btnPtzHwCalibrate: document.getElementById('btn-ptz-hw-calibrate'),
  modalPtzCalibrate: document.getElementById('modal-ptz-calibrate'),
  ptzCalModalTitle: document.getElementById('ptz-cal-modal-title'),
  ptzCalDesc: document.getElementById('ptz-cal-desc'),
  ptzCalProgressWrap: document.getElementById('ptz-cal-progress-wrap'),
  ptzCalProgressFill: document.getElementById('ptz-cal-progress-fill'),
  ptzCalPhaseText: document.getElementById('ptz-cal-phase-text'),
  ptzCalPctText: document.getElementById('ptz-cal-pct-text'),
  ptzCalSummary: document.getElementById('ptz-cal-summary'),
  ptzCalError: document.getElementById('ptz-cal-error'),
  ptzCalRemoteBanner: document.getElementById('ptz-cal-remote-banner'),
  ptzCalRemoteText: document.getElementById('ptz-cal-remote-text'),
  btnPtzCalRemoteCancel: document.getElementById('btn-ptz-cal-remote-cancel'),
  btnPtzCalDelete: document.getElementById('btn-ptz-cal-delete'),
  btnPtzCalCancel: document.getElementById('btn-ptz-cal-cancel'),
  btnPtzCalStart: document.getElementById('btn-ptz-cal-start'),
  btnPtzCalSave: document.getElementById('btn-ptz-cal-save'),

  // Live Stream / Recording Confirmation Modal
  modalConfirmLiveAction: document.getElementById('modal-confirm-live-action'),
  confirmLiveActionTitle: document.getElementById('confirm-live-action-title'),
  confirmLiveActionDesc: document.getElementById('confirm-live-action-desc'),
  btnCancelLiveAction: document.getElementById('btn-cancel-live-action'),
  btnExecuteLiveAction: document.getElementById('btn-execute-live-action'),

  // Quick Text / Lower-Third Editor Modal
  modalQuickText: document.getElementById('modal-quick-text'),
  btnBackQuickText: document.getElementById('btn-back-quick-text'),
  btnCloseQuickText: document.getElementById('btn-close-quick-text'),
  quickTextTitle: document.getElementById('quick-text-title'),
  quickTextStatusBanner: document.getElementById('quick-text-status-banner'),
  inputQuickText: document.getElementById('input-quick-text'),
  btnClearQuickText: document.getElementById('btn-clear-quick-text'),
  btnApplyQuickText: document.getElementById('btn-apply-quick-text'),

  // Media Playback Controls Modal (Advanced Only)
  modalMediaPlayback: document.getElementById('modal-media-playback'),
  btnBackMediaPlayback: document.getElementById('btn-back-media-playback'),
  btnCloseMediaPlayback: document.getElementById('btn-close-media-playback'),
  mediaPlaybackTitle: document.getElementById('media-playback-title'),
  mediaPlaybackStateBadge: document.getElementById('media-playback-state-badge'),
  mediaPlaybackStatusBanner: document.getElementById('media-playback-status-banner'),
  mediaTimeCurrent: document.getElementById('media-time-current'),
  mediaTimeRemaining: document.getElementById('media-time-remaining'),
  mediaTimeDuration: document.getElementById('media-time-duration'),
  sliderMediaSeek: document.getElementById('slider-media-seek'),
  btnMediaPrev: document.getElementById('btn-media-prev'),
  btnMediaRestart: document.getElementById('btn-media-restart'),
  btnMediaPlayPause: document.getElementById('btn-media-play-pause'),
  mediaPlayPauseLabel: document.getElementById('media-play-pause-label'),
  btnMediaStop: document.getElementById('btn-media-stop'),
  btnMediaNext: document.getElementById('btn-media-next'),
};

// Wake lock sentinel instance
let wakeLockSentinel = null;

let fileServerMaxUploadMb = 2048;
let fileServerFfmpegAvailable = false;
let fileServerStatusChecked = false;

function getConfiguredDefaults() {
  const cfg = window.OBS_BLADE_CONFIG || {};
  return {
    obsIp: typeof cfg.obsIp === 'string' ? cfg.obsIp.trim() : '',
    obsPort:
      cfg.obsPort !== undefined && cfg.obsPort !== null ? String(cfg.obsPort).trim() : '',
    obsPassword: typeof cfg.obsPassword === 'string' ? cfg.obsPassword : '',
    fileServerUrl: typeof cfg.fileServerUrl === 'string' ? cfg.fileServerUrl.trim() : '',
    fileServerPassword:
      typeof cfg.fileServerPassword === 'string' ? cfg.fileServerPassword : '',
    hiddenSceneButtons: Array.isArray(cfg.hiddenSceneButtons)
      ? cfg.hiddenSceneButtons.filter((name) => typeof name === 'string' && name !== '')
      : [],
    hiddenSceneTabs: Array.isArray(cfg.hiddenSceneTabs)
      ? cfg.hiddenSceneTabs.filter((name) => typeof name === 'string' && name !== '')
      : [],
  };
}

function getEffectiveConnectionConfig() {
  const defaults = getConfiguredDefaults();
  let overrideIp = null;
  let overridePort = null;
  let overridePass = null;
  let overrideFileUrl = null;
  let overrideFilePass = null;

  try {
    overrideIp = localStorage.getItem('obs_blade_ip');
    overridePort = localStorage.getItem('obs_blade_port');
    overridePass = localStorage.getItem('obs_blade_pw');
    overrideFileUrl = localStorage.getItem('obs_blade_file_server_url');
    overrideFilePass = localStorage.getItem('obs_blade_file_pw');
  } catch (_) {}

  return {
    ip: overrideIp !== null ? overrideIp.trim() : defaults.obsIp,
    port: (overridePort !== null ? overridePort.trim() : defaults.obsPort) || '4455',
    password: overridePass !== null ? overridePass : defaults.obsPassword,
    fileUrl: overrideFileUrl !== null ? overrideFileUrl.trim() : defaults.fileServerUrl,
    filePassword:
      overrideFilePass !== null ? overrideFilePass : defaults.fileServerPassword,
    overrides: {
      ip: overrideIp,
      port: overridePort,
      password: overridePass,
      fileUrl: overrideFileUrl,
      filePassword: overrideFilePass,
    },
  };
}

// Helper to resolve the File Browser microservice URL (override -> config.js -> fallback port 3000)
function getFileServerApiUrl(endpoint) {
  const effectiveUrl = getEffectiveConnectionConfig().fileUrl;
  if (effectiveUrl) {
    return effectiveUrl.replace(/\/+$/, '') + endpoint;
  }

  // If dashboard is served over HTTP from IIS or another port (e.g. port 80), connect to port 3000
  if (location.protocol === 'http:' && location.port !== '3000') {
    return `${location.protocol}//${location.hostname}:3000${endpoint}`;
  }
  return endpoint;
}

// Helper to resolve the active File Browser password (override -> config.js)
function getFileServerPassword() {
  return getEffectiveConnectionConfig().filePassword;
}

// Non-blocking asynchronous verification of File Browser server upon OBS connection
async function checkFileBrowserStatus(customUrl, password) {
  let fileUrl = customUrl;
  if (fileUrl === undefined || fileUrl === null) {
    fileUrl = getEffectiveConnectionConfig().fileUrl;
  }
  if (!fileUrl) {
    fileUrl =
      location.protocol === 'http:' && location.port !== '3000'
        ? `${location.protocol}//${location.hostname}:3000`
        : location.origin;
  }
  if (!fileUrl) return;

  const targetUrl = fileUrl.replace(/\/+$/, '') + '/api/status';
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 3500);

    const headers = password ? { Authorization: `Bearer ${password}` } : {};
    const res = await fetch(targetUrl, {
      signal: controller.signal,
      headers,
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        showGlobalNotice(`⚠️ Connected to OBS, but File Browser password was incorrect (${res.status}).`, true);
      } else {
        showGlobalNotice(`⚠️ Connected to OBS, but File Browser returned error HTTP ${res.status}.`, true);
      }
      return;
    }

    const data = await res.json();
    if (typeof data.maxUploadMb === 'number' && data.maxUploadMb > 0) {
      fileServerMaxUploadMb = data.maxUploadMb;
    }
    const prevFfmpeg = fileServerFfmpegAvailable;
    fileServerFfmpegAvailable = Boolean(data.ffmpegAvailable);
    fileServerStatusChecked = true;
    if (data.authValid === false) {
      showGlobalNotice(`⚠️ Connected to OBS, but File Browser password did not match.`, true);
    } else {
      console.log('[File Server] Verified connection to', fileUrl);
      showGlobalNotice(`✓ Connected to OBS & File Browser server`, false);
      if (fileServerFfmpegAvailable && !prevFfmpeg && Array.isArray(state.sceneItems) && state.sceneItems.length > 0) {
        retryPendingVideoCameraThumbnails();
      }
    }
  } catch (err) {
    fileServerFfmpegAvailable = false;
    fileServerStatusChecked = true;
    console.warn('[File Server Notice]', err.message);
    showGlobalNotice(`Notice: Connected to OBS. File Browser server unreachable at ${fileUrl} (media uploads disabled).`, false, 6000);
  }
}

// Global non-intrusive floating toast notice
function showGlobalNotice(message, isError = false, duration = 4500) {
  let toast = document.getElementById('global-obs-notice-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.id = 'global-obs-notice-toast';
    toast.style.position = 'fixed';
    toast.style.top = '16px';
    toast.style.left = '50%';
    toast.style.transform = 'translateX(-50%)';
    toast.style.zIndex = '99999';
    toast.style.maxWidth = '90vw';
    toast.style.padding = '10px 18px';
    toast.style.borderRadius = '8px';
    toast.style.fontSize = '12.5px';
    toast.style.fontWeight = '500';
    toast.style.boxShadow = '0 8px 24px rgba(0,0,0,0.5)';
    toast.style.display = 'flex';
    toast.style.alignItems = 'center';
    toast.style.gap = '8px';
    toast.style.transition = 'opacity 0.3s ease';
    document.body.appendChild(toast);
  }

  toast.style.background = isError ? '#3f1212' : '#14291f';
  toast.style.color = isError ? '#fca5a5' : '#86efac';
  toast.style.border = `1px solid ${isError ? '#991b1b' : '#166534'}`;
  toast.textContent = message;
  toast.style.opacity = '1';
  toast.style.display = 'flex';

  setTimeout(() => {
    if (toast && toast.textContent === message) {
      toast.style.opacity = '0';
      setTimeout(() => { toast.style.display = 'none'; }, 300);
    }
  }, duration);
}

export function init() {
  loadSavedCredentials();
  loadSavedPreferences();
  loadHiddenScenePreferences();
  loadHiddenTabPreferences();
  applyClientStudioModeControls();
  applyScenePreviewVisibility();
  applyAdvancedOptionsVisibility();
  setupSourcesColumnLayoutObserver();
  setupEventListeners();
  setupObsEvents();

  if (state.wakeLockEnabled) {
    requestWakeLock();
  }

  if (state.url) {
    connectObs(state.url, state.password);
    const effective = getEffectiveConnectionConfig();
    if (effective.fileUrl) {
      checkFileBrowserStatus(effective.fileUrl, effective.filePassword);
    }
  } else {
    connectToLocalSimulator();
  }
}

function loadSavedPreferences() {
  try {
    const rawWakeLock = localStorage.getItem('obs_blade_wakelock');
    state.wakeLockEnabled = rawWakeLock === 'true';

    const rawStudioControls = localStorage.getItem('obs_blade_client_studio_mode_controls');
    state.clientStudioModeControls = rawStudioControls === null ? true : rawStudioControls === 'true';

    const rawShowScenePreview = localStorage.getItem('obs_blade_show_scene_preview');
    state.showScenePreview = rawShowScenePreview === null ? true : rawShowScenePreview === 'true';

    const rawShowCurrentSceneTab = localStorage.getItem('obs_blade_show_current_scene_tab');
    state.showCurrentSceneTab = rawShowCurrentSceneTab === null ? true : rawShowCurrentSceneTab === 'true';

    const rawShowSourceType = localStorage.getItem('obs_blade_show_source_type_in_list');
    state.showSourceTypeInList = rawShowSourceType === 'true'; // Default disabled

    const rawSourceLock = localStorage.getItem('obs_blade_enable_source_lock');
    state.enableSourceLock = rawSourceLock === 'true'; // Default disabled

    const rawSourceFilters = localStorage.getItem('obs_blade_enable_source_filters');
    state.enableSourceFilters = rawSourceFilters === 'true'; // Default disabled

    const rawEditMediaText = localStorage.getItem('obs_blade_enable_edit_media_text');
    state.enableEditMediaText = rawEditMediaText === 'true'; // Default disabled

    const rawMediaPlayback = localStorage.getItem('obs_blade_enable_media_playback');
    state.enableMediaPlayback = rawMediaPlayback === 'true'; // Default disabled

    const rawPtz = localStorage.getItem('obs_blade_enable_ptz');
    state.enablePtz = rawPtz === 'true'; // Default disabled

    const rawRenameSource = localStorage.getItem('obs_blade_enable_rename_source');
    state.enableRenameSource = rawRenameSource === 'true'; // Default disabled

    const rawStreamRecord = localStorage.getItem('obs_blade_enable_stream_record');
    state.enableStreamRecord = rawStreamRecord === 'true'; // Default disabled

    const rawAdvanced = localStorage.getItem('obs_blade_advanced_options');
    state.advancedOptionsEnabled = rawAdvanced === 'true'; // Default disabled

    const rawCopiedTransform = localStorage.getItem('obs_blade_copied_transform');
    if (rawCopiedTransform) {
      try {
        state.copiedTransform = JSON.parse(rawCopiedTransform);
      } catch (_) {}
    }
  } catch (e) {}
}

function applyClientStudioModeControls() {
  if (el.studioModeRowContainer) {
    el.studioModeRowContainer.style.display = state.clientStudioModeControls ? 'flex' : 'none';
  }
  if (el.toggleClientStudio) {
    el.toggleClientStudio.checked = state.clientStudioModeControls;
  }
  renderTopSceneButtons();
}

function applyScenePreviewVisibility() {
  if (el.scenePreviewSection) {
    el.scenePreviewSection.style.display = state.showScenePreview ? '' : 'none';
  }
  if (el.toggleScenePreview) {
    el.toggleScenePreview.checked = state.showScenePreview;
  }
  if (!state.showScenePreview) {
    isExpanderAutoRefreshRunning = false;
  } else if (
    el.chkExpanderAutoRefresh?.checked &&
    state.isPreviewExpanded &&
    state.obsStatus === 'connected' &&
    document.visibilityState === 'visible' &&
    !isExpanderAutoRefreshRunning
  ) {
    runExpanderAutoRefreshLoop();
  }
}

async function requestWakeLock() {
  if (!('wakeLock' in navigator)) {
    console.info('[WakeLock] Screen Wake Lock API is not supported in this browser.');
    return;
  }
  try {
    if (wakeLockSentinel) {
      await wakeLockSentinel.release();
    }
    wakeLockSentinel = await navigator.wakeLock.request('screen');
    wakeLockSentinel.addEventListener('release', () => {
      wakeLockSentinel = null;
    });
    console.log('[WakeLock] Screen Wake Lock active');
  } catch (err) {
    console.warn('[WakeLock] Could not acquire lock:', err);
  }
}

async function releaseWakeLock() {
  if (wakeLockSentinel) {
    try {
      await wakeLockSentinel.release();
    } catch (_) {}
    wakeLockSentinel = null;
    console.log('[WakeLock] Screen Wake Lock released');
  }
}

// Re-acquire wake lock & automatically re-connect / health-check OBS WebSocket when tab becomes active
// Single-flight lock + 500ms cooldown prevents duplicate bursts when Android fires visibilitychange + focus + pageshow together
let tabActiveCheckInFlight = false;
let lastTabActiveCheckAt = 0;

async function handleTabActive() {
  if (state.wakeLockEnabled) {
    requestWakeLock();
  }

  // Resume paused 5 FPS preview loops when tab returns to foreground
  if (document.visibilityState === 'visible' && state.obsStatus === 'connected') {
    if (
      state.showScenePreview &&
      el.chkExpanderAutoRefresh?.checked &&
      state.isPreviewExpanded &&
      !isExpanderAutoRefreshRunning
    ) {
      runExpanderAutoRefreshLoop();
    }
    if (
      el.chkFullPreviewAutoRefresh?.checked &&
      activePreviewTarget?.item &&
      el.modalFullPreview?.classList.contains('open') &&
      !isFullPreviewAutoRefreshRunning
    ) {
      runFullPreviewAutoRefreshLoop();
    }
  }

  // If user deliberately opened connection modal, don't interrupt them
  const isConnModalOpen = el.modalConnection && el.modalConnection.classList.contains('open');
  if (isConnModalOpen) return;

  const now = Date.now();
  if (tabActiveCheckInFlight || now - lastTabActiveCheckAt < 500) {
    return;
  }
  tabActiveCheckInFlight = true;
  lastTabActiveCheckAt = now;

  try {
    console.log('[App] Tab active / visible. Checking OBS connection health...');
    if (
      state.obsStatus !== 'connected' ||
      !state.obs.identified ||
      !state.obs.socket ||
      state.obs.socket.readyState !== WebSocket.OPEN
    ) {
      if (state.url) {
        await connectObs(state.url, state.password, false);
      } else {
        connectToLocalSimulator();
      }
    } else {
      // Check health & re-sync initial state
      await checkObsConnectionHealth();
    }
  } finally {
    tabActiveCheckInFlight = false;
    lastTabActiveCheckAt = Date.now();
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    handleTabActive();
  }
});

window.addEventListener('focus', () => {
  handleTabActive();
});

window.addEventListener('pageshow', () => {
  handleTabActive();
});

window.addEventListener('online', () => {
  console.log('[App] Network recovered online.');
  handleTabActive();
});

function syncOverrideInputState(checkboxEl, inputEl, overrideValue, overridePlaceholder) {
  if (!checkboxEl || !inputEl) return;
  const isOverridden = overrideValue !== null && overrideValue !== undefined;
  checkboxEl.checked = isOverridden;
  inputEl.disabled = !isOverridden;
  inputEl.value = isOverridden ? overrideValue : '';
  inputEl.placeholder = isOverridden ? overridePlaceholder : 'Using default configuration';
}

function bindOverrideToggle(checkboxEl, inputEl, storageKey, overridePlaceholder) {
  if (!checkboxEl || !inputEl) return;
  checkboxEl.addEventListener('change', () => {
    const enabled = checkboxEl.checked;
    inputEl.disabled = !enabled;
    if (enabled) {
      let saved = null;
      try {
        saved = localStorage.getItem(storageKey);
      } catch (_) {}
      inputEl.value = saved !== null ? saved : '';
      inputEl.placeholder = overridePlaceholder;
      inputEl.focus();
    } else {
      inputEl.value = '';
      inputEl.placeholder = 'Using default configuration';
    }
  });
}

function loadSavedCredentials() {
  try {
    localStorage.removeItem('obs_blade_file_same_pass');
  } catch (_) {}

  const effective = getEffectiveConnectionConfig();
  const { overrides } = effective;

  syncOverrideInputState(el.chkOverrideIp, el.setIp, overrides.ip, '192.168.1.100');
  syncOverrideInputState(el.chkOverridePort, el.setPort, overrides.port, '4455');
  syncOverrideInputState(el.chkOverridePass, el.setPass, overrides.password, 'Leave empty if none');
  syncOverrideInputState(
    el.chkOverrideFileUrl,
    el.setFileUrl,
    overrides.fileUrl,
    'http://192.168.1.100:3001'
  );
  syncOverrideInputState(
    el.chkOverrideFilePass,
    el.setFilePass,
    overrides.filePassword,
    'Leave empty if none'
  );

  state.password = effective.password;
  if (effective.ip) {
    if (effective.ip.startsWith('ws://') || effective.ip.startsWith('wss://')) {
      state.url = effective.ip;
    } else {
      const isSecure = location.protocol === 'https:';
      const protocol = isSecure && effective.ip === location.hostname ? 'wss://' : 'ws://';
      state.url = `${protocol}${effective.ip}:${effective.port}`;
    }
  } else {
    state.url = '';
  }
}

function saveCredentials({ ip, port, password, fileUrl, filePassword }) {
  try {
    const syncKey = (key, val) => {
      if (val !== null && val !== undefined) {
        localStorage.setItem(key, val);
      } else {
        localStorage.removeItem(key);
      }
    };
    syncKey('obs_blade_ip', ip);
    syncKey('obs_blade_port', port);
    syncKey('obs_blade_pw', password);
    syncKey('obs_blade_file_server_url', fileUrl);
    syncKey('obs_blade_file_pw', filePassword);
    localStorage.removeItem('obs_blade_file_same_pass');
  } catch (e) {}
}

function loadHiddenScenePreferences() {
  state.hiddenSceneButtons = new Set(getConfiguredDefaults().hiddenSceneButtons);
  try {
    const raw = localStorage.getItem('obs_hidden_scene_buttons');
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        state.hiddenSceneButtons = new Set(parsed);
      }
    }
  } catch (e) {}
}

function saveHiddenScenePreferences() {
  try {
    localStorage.setItem(
      'obs_hidden_scene_buttons',
      JSON.stringify(Array.from(state.hiddenSceneButtons))
    );
  } catch (e) {}
}

function resetHiddenScenePreferences() {
  try {
    localStorage.removeItem('obs_hidden_scene_buttons');
  } catch (e) {}
  state.hiddenSceneButtons = new Set(getConfiguredDefaults().hiddenSceneButtons);
}

function loadHiddenTabPreferences() {
  state.hiddenSceneTabs = new Set(getConfiguredDefaults().hiddenSceneTabs);
  try {
    const raw = localStorage.getItem('obs_hidden_scene_tabs');
    if (raw !== null) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        state.hiddenSceneTabs = new Set(parsed);
      }
    }
  } catch (e) {}
}

function saveHiddenTabPreferences() {
  try {
    localStorage.setItem(
      'obs_hidden_scene_tabs',
      JSON.stringify(Array.from(state.hiddenSceneTabs))
    );
  } catch (e) {}
}

function resetHiddenTabPreferences() {
  try {
    localStorage.removeItem('obs_hidden_scene_tabs');
  } catch (e) {}
  state.hiddenSceneTabs = new Set(getConfiguredDefaults().hiddenSceneTabs);
}

let obsReconnectTimer = null;
let obsReconnectAttempts = 0;
let obsManualDisconnect = false;
let obsConnectSeq = 0;
let obsLastError = null;

function clearObsReconnectTimer() {
  if (obsReconnectTimer) {
    clearTimeout(obsReconnectTimer);
    obsReconnectTimer = null;
  }
}

function setObsStatus(status, error = null) {
  state.obsStatus = status;
  if (status === 'connected') {
    state.hasFallenBackToSimulator = false;
    const isReal = state.url && state.url.includes('/obs-real-ws');
    el.navTopTitle.textContent = isReal ? 'OBS Studio 29 (Live)' : 'OBS Dashboard';
  } else if (status === 'connecting') {
    el.navTopTitle.textContent = 'Connecting...';
  } else {
    el.navTopTitle.textContent = 'OBS Dashboard (Offline)';
    isExpanderAutoRefreshRunning = false;
    isFullPreviewAutoRefreshRunning = false;
    if (state.isRealObs && error && !state.hasFallenBackToSimulator) {
      state.hasFallenBackToSimulator = true;
      console.warn('[OBS Client] Real OBS not currently reachable, connecting to local simulator...');
      setTimeout(() => {
        connectToLocalSimulator();
      }, 300);
    }
  }
}

function scheduleObsReconnect() {
  if (obsManualDisconnect || !state.url || obsReconnectTimer) return;
  // Exponential backoff: 1.5s, 2.25s, 3.4s, 5.1s, max 8s
  const delay = Math.min(1500 * Math.pow(1.5, Math.min(obsReconnectAttempts++, 5)), 8000);
  obsReconnectTimer = setTimeout(() => {
    obsReconnectTimer = null;
    if (!obsManualDisconnect && state.obsStatus === 'disconnected') {
      console.log(`[OBS Client] Attempting auto-reconnect (${state.url})...`);
      connectObs(state.url, state.password, true);
    }
  }, delay);
}

async function syncObsInitialState({ onlyIfChanged = false } = {}) {
  try {
    const prevStudioMode = state.studioMode;
    const prevProgramScene = state.currentProgramScene;
    const prevPreviewScene = state.currentPreviewScene;
    const prevSceneKey = state.scenes.map((s) => s.sceneName).join('\0');

    const [studioMode, sceneList, streamStatus, recordStatus] = await Promise.all([
      state.obs.call('GetStudioModeEnabled').catch(() => ({ studioModeEnabled: false })),
      state.obs.call('GetSceneList').catch(() => ({ scenes: [] })),
      state.obs.call('GetStreamStatus').catch(() => null),
      state.obs.call('GetRecordStatus').catch(() => null),
    ]);

    state.studioMode = !!studioMode?.studioModeEnabled;
    state.scenes = sceneList?.scenes || [];
    state.currentProgramScene = sceneList?.currentProgramSceneName || '';
    state.currentPreviewScene =
      sceneList?.currentPreviewSceneName || state.currentProgramScene;

    if (streamStatus && typeof streamStatus.outputActive === 'boolean') {
      state.isStreaming = streamStatus.outputActive;
      if (el.textMenuStream) {
        el.textMenuStream.textContent = state.isStreaming ? 'Stop Streaming' : 'Start Streaming';
      }
    }
    if (recordStatus && typeof recordStatus.outputActive === 'boolean') {
      state.isRecording = recordStatus.outputActive;
      if (el.textMenuRecord) {
        el.textMenuRecord.textContent = state.isRecording ? 'Stop Recording' : 'Start Recording';
      }
    }

    if (!state.selectedCategoryScene) {
      state.selectedCategoryScene = '__CURRENT__';
    }

    const nextSceneKey = state.scenes.map((s) => s.sceneName).join('\0');
    const studioChanged = prevStudioMode !== state.studioMode;
    const scenesChanged = prevSceneKey !== nextSceneKey;
    const activeSceneChanged =
      prevProgramScene !== state.currentProgramScene ||
      prevPreviewScene !== state.currentPreviewScene;
    const hasChanges = studioChanged || scenesChanged || activeSceneChanged;

    if (!onlyIfChanged || studioChanged) {
      syncStudioModeCheckbox();
    }
    if (!onlyIfChanged || hasChanges || el.scenesGridTop.children.length === 0) {
      renderTopSceneButtons();
    }
    if (!onlyIfChanged || hasChanges || el.categoryTextGrid.children.length === 0) {
      renderCategoryGrid();
    }
    const sourcesUnrendered = el.sourcesListContainer.children.length === 0;
    const currentTabAffected =
      state.selectedCategoryScene === '__CURRENT__' && (activeSceneChanged || studioChanged);
    if (!onlyIfChanged || scenesChanged || currentTabAffected || sourcesUnrendered) {
      loadSourcesForScene(state.selectedCategoryScene);
    }
  } catch (err) {
    console.warn('[OBS Client] Initial sync warning:', err);
  }
}

async function connectObs(url, password = '', isAutoRetry = false) {
  const seq = ++obsConnectSeq;
  if (!isAutoRetry) {
    obsManualDisconnect = false;
    obsReconnectAttempts = 0;
  }
  clearObsReconnectTimer();

  if (url) state.url = url;
  if (password != null) state.password = password;
  obsLastError = null;
  setObsStatus('connecting');

  if (state.obs.socket) {
    try {
      await state.obs.disconnect();
    } catch (_) {}
    if (seq !== obsConnectSeq) return;
  }

  try {
    await state.obs.connect(state.url, state.password || undefined, {
      rpcVersion: 1,
      eventSubscriptions: window.OBSWebSocket.EventSubscription.All,
    });
    if (seq !== obsConnectSeq) return;

    obsReconnectAttempts = 0;
    clearObsReconnectTimer();
    setObsStatus('connected');
    await syncObsInitialState();
  } catch (err) {
    if (seq !== obsConnectSeq) return;
    obsLastError = err?.message || 'Connection failed';
    setObsStatus('disconnected', obsLastError);
    scheduleObsReconnect();
  }
}

async function disconnectObs(isManual = true) {
  obsManualDisconnect = isManual;
  obsConnectSeq++;
  clearObsReconnectTimer();
  sourceFilterCountCache.clear();
  pendingSourceFilterChecks.clear();
  setObsStatus('disconnected');
  try {
    await state.obs.disconnect();
  } catch (_) {}
}

async function checkObsConnectionHealth() {
  if (obsManualDisconnect) return false;

  if (
    state.obsStatus !== 'connected' ||
    !state.obs.identified ||
    !state.obs.socket ||
    state.obs.socket.readyState !== WebSocket.OPEN
  ) {
    console.log('[OBS Client] Socket not connected during health check. Reconnecting immediately...');
    if (state.url) {
      connectObs(state.url, state.password, false);
    }
    return false;
  }

  // Socket claims to be OPEN, verify responsiveness via quick GetVersion ping
  try {
    const pingPromise = state.obs.call('GetVersion');
    const timeoutPromise = new Promise((_, reject) =>
      setTimeout(() => reject(new Error('Health check timeout')), 1800)
    );
    await Promise.race([pingPromise, timeoutPromise]);
    // Active! Re-sync initial state only if anything changed
    await syncObsInitialState({ onlyIfChanged: true });
    return true;
  } catch (err) {
    console.warn('[OBS Client] Socket failed health check (zombie/silent drop). Reconnecting...', err);
    try {
      await state.obs.disconnect();
    } catch (_) {}
    if (state.url) {
      connectObs(state.url, state.password, false);
    }
    return false;
  }
}

function connectToLocalSimulator() {
  const isSecure = location.protocol === 'https:';
  const protocol = isSecure ? 'wss://' : 'ws://';
  state.url = `${protocol}${location.host}/obs-ws`;
  state.password = '';
  state.isRealObs = false;
  connectObs(state.url, '');
}

function connectToRealObs() {
  const isSecure = location.protocol === 'https:';
  const protocol = isSecure ? 'wss://' : 'ws://';
  state.url = `${protocol}${location.host}/obs-real-ws`;
  state.password = '';
  state.isRealObs = true;
  connectObs(state.url, '');
}

function setupObsEvents() {
  state.obs.on('ConnectionError', (err) => {
    obsLastError = err?.message || 'Network error or connection refused';
  });

  state.obs.on('ConnectionClosed', (err) => {
    resetObsPtzState(true);
    if (typeof stopPtzWebRtcSession === 'function') stopPtzWebRtcSession();
    if (state.obsStatus === 'connected') {
      const reason = err?.message || obsLastError || 'Connection closed';
      setObsStatus('disconnected', reason);
      scheduleObsReconnect();
    }
  });

  state.obs.on('CurrentProgramSceneChanged', ({ sceneName }) => {
    state.currentProgramScene = sceneName;
    renderTopSceneButtons();
    renderCategoryGrid();
    if (state.selectedCategoryScene === '__CURRENT__') {
      loadSourcesForScene('__CURRENT__');
    }
  });

  state.obs.on('CurrentPreviewSceneChanged', ({ sceneName }) => {
    state.currentPreviewScene = sceneName;
    renderTopSceneButtons();
    renderCategoryGrid();
    if (state.selectedCategoryScene === '__CURRENT__') {
      loadSourcesForScene('__CURRENT__');
    }
  });

  state.obs.on('StudioModeStateChanged', ({ studioModeEnabled }) => {
    state.studioMode = !!studioModeEnabled;
    syncStudioModeCheckbox();
    renderTopSceneButtons();
  });

  const getDisplayedSceneName = () =>
    state.selectedCategoryScene === '__CURRENT__' || !state.selectedCategoryScene
      ? getCurrentTargetScene()
      : state.selectedCategoryScene;

  const handleSceneItemsEvent = (data) => {
    const displayed = getDisplayedSceneName();
    if (data?.sceneName && displayed && data.sceneName !== displayed) return;
    loadSourcesForScene(state.selectedCategoryScene);
  };

  state.obs.on('SceneItemEnableStateChanged', (data) => {
    const displayed = getDisplayedSceneName();
    if (data?.sceneName && displayed && data.sceneName !== displayed) return;

    const itemId = data?.sceneItemId;
    const enabled = !!data?.sceneItemEnabled;
    if (itemId != null) {
      clearEyePendingTimer(itemId);
    }

    if (Array.isArray(state.sceneItems)) {
      const matched = state.sceneItems.find((i) => i.sceneItemId === itemId);
      if (matched) {
        matched.sceneItemEnabled = enabled;
        const updatedInPlace = updateSourceRowEyeInPlace(itemId, enabled);
        if (enabled && matched.sourceName) {
          thumbnailCache.delete(matched.sourceName);
          scheduleSourceThumbnailRefresh(matched.sourceName, data.sceneName || displayed, itemId, 600);
        }
        if (updatedInPlace) return;
      }
    }
    loadSourcesForScene(state.selectedCategoryScene);
  });

  state.obs.on('SceneItemLockStateChanged', (data) => {
    const displayed = getDisplayedSceneName();
    if (data?.sceneName && displayed && data.sceneName !== displayed) return;
    const itemId = data?.sceneItemId;
    const locked = !!data?.sceneItemLocked;
    if (Array.isArray(state.sceneItems)) {
      const matched = state.sceneItems.find((i) => i.sceneItemId === itemId);
      if (matched) {
        matched.sceneItemLocked = locked;
        if (updateSourceRowLockInPlace(itemId, locked)) return;
      }
    }
    loadSourcesForScene(state.selectedCategoryScene);
  });

  state.obs.on('SceneItemCreated', handleSceneItemsEvent);
  state.obs.on('SceneItemRemoved', handleSceneItemsEvent);
  state.obs.on('SceneItemListReindexed', handleSceneItemsEvent);

  state.obs.on('StreamStateChanged', ({ outputActive }) => {
    state.isStreaming = outputActive;
    el.textMenuStream.textContent = outputActive ? 'Stop Streaming' : 'Start Streaming';
  });

  state.obs.on('RecordStateChanged', ({ outputActive }) => {
    state.isRecording = outputActive;
    el.textMenuRecord.textContent = outputActive ? 'Stop Recording' : 'Start Recording';
  });

  const handleSceneListEvent = () => {
    state.obs
      .call('GetSceneList')
      .then((res) => {
        state.scenes = res?.scenes || [];
        renderTopSceneButtons();
        renderCategoryGrid();
        if (state.selectedCategoryScene === '__CURRENT__') {
          loadSourcesForScene('__CURRENT__');
        }
      })
      .catch(() => {});
  };
  state.obs.on('SceneListChanged', handleSceneListEvent);
  state.obs.on('SceneCreated', handleSceneListEvent);
  state.obs.on('SceneRemoved', handleSceneListEvent);
  state.obs.on('SceneNameChanged', handleSceneListEvent);

  const handleFilterChanged = (data) => {
    if (data?.sourceName) {
      thumbnailCache.delete(data.sourceName);
      sourceFilterCountCache.delete(data.sourceName);
      if (state.enableSourceFilters || state.enablePtz) {
        refreshSourceFilterBadge(data.sourceName, true);
      }
    }
    if (activeFiltersTarget && activeFiltersTarget.name === data?.sourceName) {
      loadFiltersForTarget(activeFiltersTarget);
    }
  };
  state.obs.on('SourceFilterCreated', handleFilterChanged);
  state.obs.on('SourceFilterRemoved', handleFilterChanged);
  state.obs.on('SourceFilterEnableStateChanged', handleFilterChanged);
  state.obs.on('SourceFilterListReindexed', handleFilterChanged);

  state.obs.on('SourceFilterSettingsChanged', (data) => {
    if (data?.sourceName) {
      thumbnailCache.delete(data.sourceName);
    }
  });

  state.obs.on('InputNameChanged', () => {
    loadSourcesForScene(state.selectedCategoryScene);
  });

  state.obs.on('VendorEvent', (data) => {
    handleObsPtzVendorEvent(data);
    handleObsGstreamerVendorEvent(data);
  });

  state.obs.on('CustomEvent', (data) => {
    handleObsPtzCalCustomEvent(data);
  });
}

function setupEventListeners() {
  // Top Close Button: Disconnect & Open Connection modal
  el.btnTopClose.addEventListener('click', (e) => {
    e.preventDefault();
    if (typeof closePtzModal === 'function') closePtzModal();
    if (typeof closeFullPreviewModal === 'function') closeFullPreviewModal();
    if (typeof closeRenameModal === 'function') closeRenameModal();
    if (typeof closeSettingsModal === 'function') closeSettingsModal();
    disconnectObs(true);
    openConnectionModal();
  });

  // Top Menu Dots Button: Toggle Anchored Dropdown Popup
  el.btnTopMenu.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    toggleDropdownMenu();
  });

  // Click outside to close dropdown
  el.dropdownMenuOverlay.addEventListener('click', (e) => {
    if (e.target === el.dropdownMenuOverlay) {
      e.preventDefault();
      closeDropdownMenu();
    }
  });

  // Three-dots dropdown menu action handlers
  if (el.btnMenuConnection) {
    el.btnMenuConnection.addEventListener('click', (e) => {
      e.preventDefault();
      closeDropdownMenu();
      openConnectionModal();
    });
  }
  el.btnMenuSettings.addEventListener('click', (e) => {
    e.preventDefault();
    closeDropdownMenu();
    openSettingsModal();
  });
  el.btnMenuEditButtons.addEventListener('click', (e) => {
    e.preventDefault();
    closeDropdownMenu();
    openEditScenesModal();
  });
  el.btnMenuEditTabs.addEventListener('click', (e) => {
    e.preventDefault();
    closeDropdownMenu();
    openEditTabsModal();
  });
  if (el.btnMenuAddScene) {
    el.btnMenuAddScene.addEventListener('click', (e) => {
      e.preventDefault();
      closeDropdownMenu();
      openCreateSceneModal();
    });
  }
  el.btnMenuToggleStream.addEventListener('click', (e) => {
    e.preventDefault();
    closeDropdownMenu();
    openLiveActionConfirmModal('stream');
  });
  el.btnMenuToggleRecord.addEventListener('click', (e) => {
    e.preventDefault();
    closeDropdownMenu();
    openLiveActionConfirmModal('record');
  });

  // Live Action Confirmation Modal
  if (el.btnCancelLiveAction) {
    el.btnCancelLiveAction.addEventListener('click', (e) => {
      e.preventDefault();
      closeLiveActionConfirmModal();
    });
  }
  if (el.btnExecuteLiveAction) {
    el.btnExecuteLiveAction.addEventListener('click', async (e) => {
      e.preventDefault();
      await executePendingLiveAction();
    });
  }

  // Quick Text Editor Modal
  if (el.btnBackQuickText) {
    el.btnBackQuickText.addEventListener('click', (e) => {
      e.preventDefault();
      closeQuickTextModal();
    });
  }
  if (el.btnCloseQuickText) {
    el.btnCloseQuickText.addEventListener('click', (e) => {
      e.preventDefault();
      closeQuickTextModal();
    });
  }
  if (el.btnClearQuickText) {
    el.btnClearQuickText.addEventListener('click', (e) => {
      e.preventDefault();
      if (el.inputQuickText) {
        el.inputQuickText.value = '';
        el.inputQuickText.focus();
      }
    });
  }
  if (el.btnApplyQuickText) {
    el.btnApplyQuickText.addEventListener('click', async (e) => {
      e.preventDefault();
      await applyQuickTextChanges();
    });
  }

  // Media Playback Controls Modal (Advanced Only)
  if (el.btnBackMediaPlayback) {
    el.btnBackMediaPlayback.addEventListener('click', (e) => {
      e.preventDefault();
      closeMediaPlaybackModal();
    });
  }
  if (el.btnCloseMediaPlayback) {
    el.btnCloseMediaPlayback.addEventListener('click', (e) => {
      e.preventDefault();
      closeMediaPlaybackModal();
    });
  }
  if (el.btnMediaPlayPause) {
    el.btnMediaPlayPause.addEventListener('click', (e) => {
      e.preventDefault();
      triggerActiveMediaAction(
        activeMediaPlaybackState === 'OBS_MEDIA_STATE_PLAYING'
          ? 'OBS_WEBSOCKET_MEDIA_INPUT_ACTION_PAUSE'
          : 'OBS_WEBSOCKET_MEDIA_INPUT_ACTION_PLAY'
      );
    });
  }
  if (el.btnMediaRestart) {
    el.btnMediaRestart.addEventListener('click', (e) => {
      e.preventDefault();
      triggerActiveMediaAction('OBS_WEBSOCKET_MEDIA_INPUT_ACTION_RESTART');
    });
  }
  if (el.btnMediaStop) {
    el.btnMediaStop.addEventListener('click', (e) => {
      e.preventDefault();
      triggerActiveMediaAction('OBS_WEBSOCKET_MEDIA_INPUT_ACTION_STOP');
    });
  }
  if (el.btnMediaPrev) {
    el.btnMediaPrev.addEventListener('click', (e) => {
      e.preventDefault();
      triggerActiveMediaAction('OBS_WEBSOCKET_MEDIA_INPUT_ACTION_PREVIOUS');
    });
  }
  if (el.btnMediaNext) {
    el.btnMediaNext.addEventListener('click', (e) => {
      e.preventDefault();
      triggerActiveMediaAction('OBS_WEBSOCKET_MEDIA_INPUT_ACTION_NEXT');
    });
  }
  if (el.sliderMediaSeek) {
    el.sliderMediaSeek.addEventListener('pointerdown', () => {
      isDraggingMediaSeek = true;
    });
    el.sliderMediaSeek.addEventListener('input', () => {
      isDraggingMediaSeek = true;
      updateMediaSeekPreviewReadout();
    });
    const commitSeek = async () => {
      isDraggingMediaSeek = false;
      await commitMediaSeekSlider();
    };
    el.sliderMediaSeek.addEventListener('change', commitSeek);
    el.sliderMediaSeek.addEventListener('pointerup', () => {
      setTimeout(() => { isDraggingMediaSeek = false; }, 120);
    });
  }

  // Edit Scene Buttons Modal
  if (el.btnBackEditScenes) {
    el.btnBackEditScenes.addEventListener('click', (e) => {
      e.preventDefault();
      closeEditScenesModal();
    });
  }
  el.btnCloseEditScenes.addEventListener('click', (e) => {
    e.preventDefault();
    closeEditScenesModal();
  });
  if (el.btnResetEditScenes) {
    el.btnResetEditScenes.addEventListener('click', (e) => {
      e.preventDefault();
      resetHiddenScenePreferences();
      renderTopSceneButtons();
      openEditScenesModal();
    });
  }

  // Edit Scene Tabs Modal
  if (el.btnBackEditTabs) {
    el.btnBackEditTabs.addEventListener('click', (e) => {
      e.preventDefault();
      closeEditTabsModal();
    });
  }
  el.btnCloseEditTabs.addEventListener('click', (e) => {
    e.preventDefault();
    closeEditTabsModal();
  });
  if (el.btnResetEditTabs) {
    el.btnResetEditTabs.addEventListener('click', (e) => {
      e.preventDefault();
      resetHiddenTabPreferences();
      renderCategoryGrid();
      openEditTabsModal();
    });
  }

  // Studio Mode Checkbox Toggle
  el.studioModeToggle.addEventListener('click', async (e) => {
    e.preventDefault();
    const next = !state.studioMode;
    try {
      await state.obs.call('SetStudioModeEnabled', { studioModeEnabled: next });
      state.studioMode = next;
      syncStudioModeCheckbox();
      renderTopSceneButtons();
    } catch (err) {
      console.error(err);
    }
  });

  // Transition Button (Oval)
  el.btnTriggerTransition.addEventListener('click', async (e) => {
    e.preventDefault();
    try {
      await state.obs.call('TriggerStudioModeTransition');
      if (state.isPreviewExpanded) {
        setTimeout(fetchPreviewSnapshot, 300);
      }
      if (state.selectedCategoryScene === '__CURRENT__') {
        setTimeout(() => loadSourcesForScene('__CURRENT__'), 150);
      }
    } catch (err) {
      console.error(err);
    }
  });

  // Preview Collapsible Header Toggle
  el.previewToggleBar.addEventListener('click', (e) => {
    e.preventDefault();
    state.isPreviewExpanded = !state.isPreviewExpanded;
    el.previewChevron.classList.toggle('expanded', state.isPreviewExpanded);
    el.previewAccordionBody.classList.toggle('open', state.isPreviewExpanded);

    if (state.isPreviewExpanded) {
      if (el.chkExpanderAutoRefresh && el.chkExpanderAutoRefresh.checked) {
        runExpanderAutoRefreshLoop();
      } else {
        fetchPreviewSnapshot();
      }
    } else {
      isExpanderAutoRefreshRunning = false;
    }
  });

  // Expander Auto Refresh Checkbox (5 FPS rate limit)
  if (el.chkExpanderAutoRefresh) {
    el.chkExpanderAutoRefresh.addEventListener('change', (e) => {
      e.stopPropagation();
      const parentLabel = el.chkExpanderAutoRefresh.closest('.preview-auto-refresh-label');
      if (parentLabel) parentLabel.classList.toggle('active', el.chkExpanderAutoRefresh.checked);
      if (el.chkExpanderAutoRefresh.checked) {
        if (!state.isPreviewExpanded) {
          state.isPreviewExpanded = true;
          el.previewChevron.classList.add('expanded');
          el.previewAccordionBody.classList.add('open');
        }
        runExpanderAutoRefreshLoop();
      } else {
        isExpanderAutoRefreshRunning = false;
      }
    });

    // Prevent clicking on the label or checkbox from toggling the preview accordion
    el.chkExpanderAutoRefresh.closest('.preview-auto-refresh-label')?.addEventListener('click', (e) => {
      e.stopPropagation();
    });
  }

  // Refresh Preview button
  el.btnPreviewRefresh.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    fetchPreviewSnapshot();
  });

  // Clicking on scene live preview image opens full preview
  if (el.previewLiveImg) {
    el.previewLiveImg.style.cursor = 'pointer';
    el.previewLiveImg.title = 'Click to open full preview';
    el.previewLiveImg.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const currentTarget = getCurrentTargetScene();
      if (currentTarget) {
        openSourceFullPreview({ sourceName: currentTarget, inputKind: 'scene' }, currentTarget);
      }
    });
  }

  // Full Preview Modal Handlers
  if (el.btnBackFullPreview) {
    el.btnBackFullPreview.addEventListener('click', (e) => {
      e.preventDefault();
      closeFullPreviewModal();
    });
  }
  if (el.btnCloseFullPreview) {
    el.btnCloseFullPreview.addEventListener('click', (e) => {
      e.preventDefault();
      closeFullPreviewModal();
    });
  }
  if (el.btnFullPreviewRefresh) {
    el.btnFullPreviewRefresh.addEventListener('click', (e) => {
      e.preventDefault();
      refreshFullPreview();
    });
  }

  // Full Preview Page Auto-refresh Checkbox (5 FPS rate limit)
  if (el.chkFullPreviewAutoRefresh) {
    el.chkFullPreviewAutoRefresh.addEventListener('change', (e) => {
      const parentLabel = el.chkFullPreviewAutoRefresh.closest('.preview-auto-refresh-label');
      if (parentLabel) parentLabel.classList.toggle('active', el.chkFullPreviewAutoRefresh.checked);
      if (el.chkFullPreviewAutoRefresh.checked) {
        runFullPreviewAutoRefreshLoop();
      } else {
        isFullPreviewAutoRefreshRunning = false;
        if (el.fullPreviewStatusText) el.fullPreviewStatusText.textContent = 'LATEST FRAME';
      }
    });
  }

  // Settings Modal Handlers
  if (el.btnBackSettings) {
    el.btnBackSettings.addEventListener('click', (e) => {
      e.preventDefault();
      closeSettingsModal();
    });
  }
  el.btnCloseSettings.addEventListener('click', (e) => {
    e.preventDefault();
    closeSettingsModal();
  });

  if (el.toggleWakeLock) {
    el.toggleWakeLock.addEventListener('change', async (e) => {
      state.wakeLockEnabled = e.target.checked;
      try {
        localStorage.setItem('obs_blade_wakelock', String(state.wakeLockEnabled));
      } catch (_) {}

      if (state.wakeLockEnabled) {
        await requestWakeLock();
      } else {
        await releaseWakeLock();
      }
    });
  }

  if (el.toggleClientStudio) {
    el.toggleClientStudio.addEventListener('change', (e) => {
      state.clientStudioModeControls = e.target.checked;
      try {
        localStorage.setItem(
          'obs_blade_client_studio_mode_controls',
          String(state.clientStudioModeControls)
        );
      } catch (_) {}

      applyClientStudioModeControls();
    });
  }

  if (el.toggleScenePreview) {
    el.toggleScenePreview.addEventListener('change', (e) => {
      state.showScenePreview = e.target.checked;
      try {
        localStorage.setItem(
          'obs_blade_show_scene_preview',
          String(state.showScenePreview)
        );
      } catch (_) {}

      applyScenePreviewVisibility();
    });
  }

  if (el.toggleCurrentSceneTab) {
    el.toggleCurrentSceneTab.addEventListener('change', (e) => {
      state.showCurrentSceneTab = e.target.checked;
      try {
        localStorage.setItem(
          'obs_blade_show_current_scene_tab',
          String(state.showCurrentSceneTab)
        );
      } catch (_) {}

      const prevSelected = state.selectedCategoryScene;
      renderCategoryGrid();
      if (state.selectedCategoryScene !== prevSelected && state.selectedCategoryScene) {
        loadSourcesForScene(state.selectedCategoryScene);
      }
    });
  }

  if (el.toggleShowSourceType) {
    el.toggleShowSourceType.addEventListener('change', (e) => {
      state.showSourceTypeInList = e.target.checked;
      try {
        localStorage.setItem(
          'obs_blade_show_source_type_in_list',
          String(state.showSourceTypeInList)
        );
      } catch (_) {}

      const target =
        state.selectedCategoryScene === '__CURRENT__'
          ? getCurrentTargetScene()
          : state.selectedCategoryScene;
      if (target) {
        renderSourcesList(target, state.sceneItems);
      }
    });
  }

  if (el.toggleSourceLock) {
    el.toggleSourceLock.addEventListener('change', (e) => {
      state.enableSourceLock = e.target.checked;
      try {
        localStorage.setItem(
          'obs_blade_enable_source_lock',
          String(state.enableSourceLock)
        );
      } catch (_) {}

      const target =
        state.selectedCategoryScene === '__CURRENT__'
          ? getCurrentTargetScene()
          : state.selectedCategoryScene;
      if (target) {
        renderSourcesList(target, state.sceneItems);
      }
    });
  }

  if (el.toggleSourceFilters) {
    el.toggleSourceFilters.addEventListener('change', (e) => {
      state.enableSourceFilters = e.target.checked;
      try {
        localStorage.setItem(
          'obs_blade_enable_source_filters',
          String(state.enableSourceFilters)
        );
      } catch (_) {}

      const target =
        state.selectedCategoryScene === '__CURRENT__'
          ? getCurrentTargetScene()
          : state.selectedCategoryScene;
      if (target) {
        renderSourcesList(target, state.sceneItems);
      }
    });
  }

  if (el.toggleEditMediaText) {
    el.toggleEditMediaText.addEventListener('change', (e) => {
      state.enableEditMediaText = e.target.checked;
      try {
        localStorage.setItem(
          'obs_blade_enable_edit_media_text',
          String(state.enableEditMediaText)
        );
      } catch (_) {}
    });
  }

  if (el.toggleMediaPlayback) {
    el.toggleMediaPlayback.addEventListener('change', (e) => {
      state.enableMediaPlayback = e.target.checked;
      try {
        localStorage.setItem(
          'obs_blade_enable_media_playback',
          String(state.enableMediaPlayback)
        );
      } catch (_) {}
    });
  }

  if (el.togglePtz) {
    el.togglePtz.addEventListener('change', (e) => {
      state.enablePtz = e.target.checked;
      try {
        localStorage.setItem(
          'obs_blade_enable_ptz',
          String(state.enablePtz)
        );
      } catch (_) {}

      const target =
        state.selectedCategoryScene === '__CURRENT__'
          ? getCurrentTargetScene()
          : state.selectedCategoryScene;
      if (target) {
        renderSourcesList(target, state.sceneItems);
      }
    });
  }

  if (el.toggleRenameSource) {
    el.toggleRenameSource.addEventListener('change', (e) => {
      state.enableRenameSource = e.target.checked;
      try {
        localStorage.setItem(
          'obs_blade_enable_rename_source',
          String(state.enableRenameSource)
        );
      } catch (_) {}
    });
  }

  if (el.toggleStreamRecord) {
    el.toggleStreamRecord.addEventListener('change', (e) => {
      state.enableStreamRecord = e.target.checked;
      try {
        localStorage.setItem(
          'obs_blade_enable_stream_record',
          String(state.enableStreamRecord)
        );
      } catch (_) {}
    });
  }

  if (el.toggleAdvancedOptions) {
    el.toggleAdvancedOptions.addEventListener('change', (e) => {
      state.advancedOptionsEnabled = e.target.checked;
      try {
        localStorage.setItem(
          'obs_blade_advanced_options',
          String(state.advancedOptionsEnabled)
        );
      } catch (_) {}

      applyAdvancedOptionsVisibility();
    });
  }

  if (el.btnClearThumbCache) {
    el.btnClearThumbCache.addEventListener('click', (e) => {
      e.preventDefault();
      clearThumbnailCacheOnly(true);
      if (el.settingsCacheStatus) {
        el.settingsCacheStatus.textContent = '✓ Thumbnail cache cleared. Refreshing source icons...';
        el.settingsCacheStatus.style.display = 'block';
        setTimeout(() => {
          if (el.settingsCacheStatus) el.settingsCacheStatus.style.display = 'none';
        }, 3000);
      }
    });
  }

  if (el.btnClearAllCache) {
    el.btnClearAllCache.addEventListener('click', async (e) => {
      e.preventDefault();
      el.btnClearAllCache.disabled = true;
      el.btnClearAllCache.textContent = 'Clearing...';
      if (el.settingsCacheStatus) {
        el.settingsCacheStatus.textContent = 'Clearing app & thumbnail cache and reloading...';
        el.settingsCacheStatus.style.display = 'block';
      }
      clearThumbnailCacheOnly(false);
      if (window.PWA && typeof window.PWA.clearAllCacheAndReload === 'function') {
        await window.PWA.clearAllCacheAndReload({ clearThumbnails: true });
      } else {
        window.location.reload();
      }
    });
  }

  // Per-field Override toggles in OBS Connection modal
  bindOverrideToggle(el.chkOverrideIp, el.setIp, 'obs_blade_ip', '192.168.1.100');
  bindOverrideToggle(el.chkOverridePort, el.setPort, 'obs_blade_port', '4455');
  bindOverrideToggle(el.chkOverridePass, el.setPass, 'obs_blade_pw', 'Leave empty if none');
  bindOverrideToggle(
    el.chkOverrideFileUrl,
    el.setFileUrl,
    'obs_blade_file_server_url',
    'http://192.168.1.100:3001'
  );
  bindOverrideToggle(
    el.chkOverrideFilePass,
    el.setFilePass,
    'obs_blade_file_pw',
    'Leave empty if none'
  );

  // OBS Connection Modal Handlers
  if (el.btnBackConnection) {
    el.btnBackConnection.addEventListener('click', (e) => {
      e.preventDefault();
      closeConnectionModal();
    });
  }
  if (el.btnCloseConnection) {
    el.btnCloseConnection.addEventListener('click', (e) => {
      e.preventDefault();
      closeConnectionModal();
    });
  }

  if (el.formSettingsConn) {
    el.formSettingsConn.addEventListener('submit', (e) => {
      e.preventDefault();
      const useCustomIp = Boolean(el.chkOverrideIp?.checked);
      const useCustomPort = Boolean(el.chkOverridePort?.checked);
      const useCustomPass = Boolean(el.chkOverridePass?.checked);
      const useCustomFileUrl = Boolean(el.chkOverrideFileUrl?.checked);
      const useCustomFilePass = Boolean(el.chkOverrideFilePass?.checked);

      if (useCustomIp && !el.setIp.value.trim()) {
        showGlobalNotice('Please enter an OBS IP address or uncheck Override.', true);
        el.setIp.focus();
        return;
      }

      saveCredentials({
        ip: useCustomIp ? el.setIp.value.trim() : null,
        port: useCustomPort ? el.setPort.value.trim() : null,
        password: useCustomPass ? el.setPass.value : null,
        fileUrl: useCustomFileUrl ? el.setFileUrl.value.trim() : null,
        filePassword: useCustomFilePass ? el.setFilePass.value : null,
      });

      const effective = getEffectiveConnectionConfig();
      if (!effective.ip) {
        showGlobalNotice('No default OBS IP configured. Enable Override to enter an OBS IP address.', true);
        return;
      }

      if (effective.ip.startsWith('ws://') || effective.ip.startsWith('wss://')) {
        state.url = effective.ip;
      } else {
        const protocol =
          location.protocol === 'https:' && effective.ip === location.hostname ? 'wss://' : 'ws://';
        state.url = `${protocol}${effective.ip}:${effective.port}`;
      }
      state.password = effective.password;
      state.isRealObs = state.url.includes('/obs-real-ws');

      connectObs(state.url, state.password);
      closeConnectionModal();

      // Non-blocking asynchronous verification of File Browser server
      checkFileBrowserStatus(effective.fileUrl, effective.filePassword);
    });
  }

  if (el.btnResetConnection) {
    el.btnResetConnection.addEventListener('click', (e) => {
      e.preventDefault();
      saveCredentials({
        ip: null,
        port: null,
        password: null,
        fileUrl: null,
        filePassword: null,
      });
      loadSavedCredentials();
      showGlobalNotice('Connection settings reset to default.', false, 2500);
    });
  }

  if (el.btnUseRealObs) {
    el.btnUseRealObs.addEventListener('click', (e) => {
      e.preventDefault();
      connectToRealObs();
      closeConnectionModal();
    });
  }

  if (el.btnUseSim) {
    el.btnUseSim.addEventListener('click', (e) => {
      e.preventDefault();
      connectToLocalSimulator();
      closeConnectionModal();
    });
  }

  // Media Modal Handlers
  if (el.btnBackMediaModal) {
    el.btnBackMediaModal.addEventListener('click', (e) => {
      e.preventDefault();
      closeMediaModal();
    });
  }
  el.btnCloseMediaModal.addEventListener('click', (e) => {
    e.preventDefault();
    closeMediaModal();
  });

  // Add Source Action & Modal Handlers
  if (el.btnAddSource) {
    el.btnAddSource.addEventListener('click', (e) => {
      e.preventDefault();
      openCreateSourceModal();
    });
  }

  if (el.btnCancelCreateSource) {
    el.btnCancelCreateSource.addEventListener('click', (e) => {
      e.preventDefault();
      closeCreateSourceModal();
    });
  }

  if (el.formCreateSource) {
    el.formCreateSource.addEventListener('submit', async (e) => {
      e.preventDefault();
      const targetScene = getCurrentTargetScene();
      const name = el.inputCreateSourceName.value.trim();
      const kind = el.selectSourceKind.value;
      if (!name || !targetScene) return;

      try {
        await state.obs.call('CreateInput', {
          sceneName: targetScene,
          inputName: name,
          inputKind: kind,
          inputSettings: {},
        });
        closeCreateSourceModal();
        loadSourcesForScene(state.selectedCategoryScene);
      } catch (err) {
        console.error(err);
      }
    });
  }

  // Backdrop click to dismiss centered dialogs
  [
    [el.modalEditScenes, closeEditScenesModal],
    [el.modalEditTabs, closeEditTabsModal],
    [el.modalSettings, closeSettingsModal],
    [el.modalConnection, closeConnectionModal],
    [el.modalMediaFile, closeMediaModal],
    [el.modalFilters, closeFiltersModal],
    [el.modalRenameItem, closeRenameModal],
    [el.modalCreateScene, closeCreateSceneModal],
    [el.modalConfirmDelete, closeDeleteModal],
    [el.modalCreateSource, closeCreateSourceModal],
    [el.modalHostFileBrowser, closeHostFileBrowser],
    [el.modalEditMedia, closeEditMediaModal],
    [el.modalFullPreview, closeFullPreviewModal],
    [el.modalConfirmLiveAction, closeLiveActionConfirmModal],
    [el.modalQuickText, closeQuickTextModal],
    [el.modalMediaPlayback, closeMediaPlaybackModal],
  ].forEach(([overlay, closeFn]) => {
    if (!overlay) return;
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        closeFn();
      }
    });
  });

  // Escape key to dismiss modals
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (el.modalFullPreview && el.modalFullPreview.classList.contains('open')) {
        closeFullPreviewModal();
      }
      if (el.modalMediaPlayback && el.modalMediaPlayback.classList.contains('open')) {
        closeMediaPlaybackModal();
      }
      if (el.modalQuickText && el.modalQuickText.classList.contains('open')) {
        closeQuickTextModal();
      }
      if (el.modalConfirmLiveAction && el.modalConfirmLiveAction.classList.contains('open')) {
        closeLiveActionConfirmModal();
      }
    }
  });

  // Context Menu outside click dismissal
  document.addEventListener('click', (e) => {
    if (el.contextMenuPopover && !el.contextMenuPopover.contains(e.target)) {
      closeContextMenu();
    }
  });

  window.addEventListener('resize', closeContextMenu);

  // Filters Modal Handlers
  if (el.btnBackFiltersModal) {
    el.btnBackFiltersModal.addEventListener('click', (e) => {
      e.preventDefault();
      closeFiltersModal();
    });
  }
  if (el.btnCloseFiltersModal) {
    el.btnCloseFiltersModal.addEventListener('click', (e) => {
      e.preventDefault();
      closeFiltersModal();
    });
  }

  if (el.btnToggleAddFilter) {
    el.btnToggleAddFilter.addEventListener('click', (e) => {
      e.preventDefault();
      const isHidden = el.formAddFilter.style.display === 'none';
      el.formAddFilter.style.display = isHidden ? 'block' : 'none';
      el.btnToggleAddFilter.style.display = isHidden ? 'none' : 'flex';
      if (isHidden) {
        el.inputFilterName.focus();
      }
    });
  }

  if (el.btnCancelAddFilter) {
    el.btnCancelAddFilter.addEventListener('click', (e) => {
      e.preventDefault();
      el.formAddFilter.style.display = 'none';
      el.btnToggleAddFilter.style.display = 'flex';
    });
  }

  if (el.selectFilterKind) {
    el.selectFilterKind.addEventListener('change', () => {
      const kind = el.selectFilterKind.value;
      const label = FILTER_KIND_LABELS[kind] || 'Filter';
      el.inputFilterName.value = label;
    });
  }

  if (el.formAddFilter) {
    el.formAddFilter.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!activeFiltersTarget) return;
      const name = el.inputFilterName.value.trim();
      const kind = el.selectFilterKind.value;
      if (!name) return;

      try {
        await state.obs.call('CreateSourceFilter', {
          sourceName: activeFiltersTarget.name,
          filterName: name,
          filterKind: kind,
          filterSettings: {},
        });
        el.formAddFilter.style.display = 'none';
        el.btnToggleAddFilter.style.display = 'flex';
        loadFiltersForTarget(activeFiltersTarget);
      } catch (err) {
        console.error(err);
      }
    });
  }

  // Rename Modal Handlers
  if (el.btnCancelRename) {
    el.btnCancelRename.addEventListener('click', (e) => {
      e.preventDefault();
      closeRenameModal();
    });
  }

  if (el.formRenameItem) {
    el.formRenameItem.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (!activeRenameTarget) return;
      const newName = el.inputRenameItem.value.trim();
      if (!newName || newName === activeRenameTarget.name) {
        closeRenameModal();
        return;
      }

      try {
        if (activeRenameTarget.type === 'scene') {
          await state.obs.call('SetSceneName', {
            sceneName: activeRenameTarget.name,
            newSceneName: newName,
          });
          if (state.currentProgramScene === activeRenameTarget.name) {
            state.currentProgramScene = newName;
          }
          if (state.currentPreviewScene === activeRenameTarget.name) {
            state.currentPreviewScene = newName;
          }
          if (state.selectedCategoryScene === activeRenameTarget.name) {
            state.selectedCategoryScene = newName;
          }
          renderTopSceneButtons();
          renderCategoryGrid();
        } else if (activeRenameTarget.type === 'filter') {
          await state.obs.call('SetSourceFilterName', {
            sourceName: activeRenameTarget.sourceName,
            filterName: activeRenameTarget.name,
            newFilterName: newName,
          });
          if (activeFiltersTarget) {
            loadFiltersForTarget(activeFiltersTarget);
          }
        } else {
          await state.obs.call('SetInputName', {
            inputName: activeRenameTarget.name,
            newInputName: newName,
          });
          thumbnailCache.delete(activeRenameTarget.name);
          deletePersistedSourceThumb(activeRenameTarget.name);
          sessionFallbackRefreshed.delete(activeRenameTarget.name);
          loadSourcesForScene(activeRenameTarget.sceneName || state.selectedCategoryScene);
        }
        closeRenameModal();
      } catch (err) {
        console.error(err);
      }
    });
  }

  // Create Scene Modal Handlers
  if (el.btnCancelCreateScene) {
    el.btnCancelCreateScene.addEventListener('click', (e) => {
      e.preventDefault();
      closeCreateSceneModal();
    });
  }

  if (el.formCreateScene) {
    el.formCreateScene.addEventListener('submit', async (e) => {
      e.preventDefault();
      const sceneName = el.inputCreateSceneName.value.trim();
      if (!sceneName) return;

      try {
        await state.obs.call('CreateScene', { sceneName });
        closeCreateSceneModal();
        const res = await state.obs.call('GetSceneList');
        state.scenes = res.scenes || [];
        renderTopSceneButtons();
        renderCategoryGrid();
      } catch (err) {
        console.error(err);
      }
    });
  }

  // Confirm Delete Modal Handlers
  if (el.btnCancelConfirmDelete) {
    el.btnCancelConfirmDelete.addEventListener('click', (e) => {
      e.preventDefault();
      closeDeleteModal();
    });
  }

  if (el.btnExecuteConfirmDelete) {
    el.btnExecuteConfirmDelete.addEventListener('click', async (e) => {
      e.preventDefault();
      if (!activeDeleteTarget) return;

      try {
        if (activeDeleteTarget.type === 'scene') {
          await state.obs.call('RemoveScene', { sceneName: activeDeleteTarget.name });
          const res = await state.obs.call('GetSceneList');
          state.scenes = res.scenes || [];
          if (state.selectedCategoryScene === activeDeleteTarget.name) {
            state.selectedCategoryScene = '__CURRENT__';
          }
          renderTopSceneButtons();
          renderCategoryGrid();
          loadSourcesForScene(state.selectedCategoryScene);
        } else {
          await state.obs.call('RemoveSceneItem', {
            sceneName: activeDeleteTarget.sceneName,
            sceneItemId: activeDeleteTarget.itemId,
          });
          loadSourcesForScene(activeDeleteTarget.sceneName || state.selectedCategoryScene);
        }
        closeDeleteModal();
      } catch (err) {
        console.error(err);
      }
    });
  }

  // Source Edit / Properties Modal Handlers
  if (el.btnPropertiesApply) {
    el.btnPropertiesApply.addEventListener('click', async (e) => {
      e.preventDefault();
      await applyPropertiesChanges();
    });
  }

  if (el.btnPropertiesDefaults) {
    el.btnPropertiesDefaults.addEventListener('click', async (e) => {
      e.preventDefault();
      await resetPropertiesDefaults();
    });
  }

  // Dedicated Edit Media Modal Handlers
  if (el.btnBackEditMedia) {
    el.btnBackEditMedia.addEventListener('click', (e) => {
      e.preventDefault();
      closeEditMediaModal();
    });
  }

  if (el.btnCloseEditMedia) {
    el.btnCloseEditMedia.addEventListener('click', (e) => {
      e.preventDefault();
      closeEditMediaModal();
    });
  }

  if (el.btnMediaBrowseHost) {
    el.btnMediaBrowseHost.addEventListener('click', (e) => {
      e.preventDefault();
      openHostFileBrowser({
        propKey: 'media_file',
        currentPath: el.inputEditMediaPath.value,
        pathType: 'file',
        onSelect: (selectedPath) => {
          el.inputEditMediaPath.value = selectedPath;
          if (!activeEditMediaUploadDirCustom) {
            const derived = getParentDirectoryFromPath(selectedPath);
            if (derived) {
              activeEditMediaUploadDir = derived;
              updateEditMediaUploadDirUI();
            }
          }
        },
      });
    });
  }

  if (el.btnMediaChangeFolder) {
    el.btnMediaChangeFolder.addEventListener('click', (e) => {
      e.preventDefault();
      openHostFileBrowser({
        propKey: 'media_upload_dir',
        currentPath: activeEditMediaUploadDir || getParentDirectoryFromPath(el.inputEditMediaPath.value),
        pathType: 'folder',
        onSelect: (selectedDir) => {
          activeEditMediaUploadDir = selectedDir;
          activeEditMediaUploadDirCustom = true;
          updateEditMediaUploadDirUI();
        },
      });
    });
  }

  if (el.btnMediaBrowseLocal) {
    el.btnMediaBrowseLocal.addEventListener('click', (e) => {
      e.preventDefault();
      const isVideo =
        activeEditMediaKind === 'ffmpeg_source' ||
        activeEditMediaKind === 'vlc_source' ||
        activeEditMediaKind.includes('video');
      const accept = isVideo ? 'video/*,audio/*' : 'image/*';
      const targetDir = activeEditMediaUploadDir || getParentDirectoryFromPath(el.inputEditMediaPath.value);
      const onUploaded = (uploadedPath) => {
        el.inputEditMediaPath.value = uploadedPath;
        showEditMediaBanner(`✓ Uploaded file selected. Click "Apply Media" to save.`, false);
      };

      if (targetDir) {
        activeEditMediaUploadDir = targetDir;
        updateEditMediaUploadDirUI();
        openLocalFileBrowser({
          propKey: 'media_file',
          accept,
          uploadDir: targetDir,
          onUploaded,
        });
      } else {
        showEditMediaBanner('Select a destination folder on the OBS host to upload into.', false);
        openHostFileBrowser({
          propKey: 'media_upload_dir',
          currentPath: '',
          pathType: 'folder',
          onSelect: (selectedDir) => {
            activeEditMediaUploadDir = selectedDir;
            activeEditMediaUploadDirCustom = true;
            updateEditMediaUploadDirUI();
            openLocalFileBrowser({
              propKey: 'media_file',
              accept,
              uploadDir: selectedDir,
              onUploaded,
            });
          },
        });
      }
    });
  }

  if (el.btnApplyEditMedia) {
    el.btnApplyEditMedia.addEventListener('click', async (e) => {
      e.preventDefault();
      await applyEditMedia();
    });
  }

  // Local File Input Change Handler (uploads to host with >100 MB prompt & progress)
  if (el.propLocalFileInput) {
    el.propLocalFileInput.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;

      const isEditMediaOpen = el.modalEditMedia && el.modalEditMedia.classList.contains('open');
      const showBanner = isEditMediaOpen ? showEditMediaBanner : showPropertiesBanner;

      if (!activeLocalUploadDir || activeLocalUploadDir === '__DRIVES__') {
        showBanner('Please select a destination folder on the OBS host first.', true);
        el.propLocalFileInput.value = '';
        return;
      }

      const maxBytes = fileServerMaxUploadMb * 1024 * 1024;
      if (file.size > maxBytes) {
        showBanner(
          `File "${file.name}" (${formatFileSize(file.size)}) exceeds server limit of ${fileServerMaxUploadMb} MB.`,
          true
        );
        el.propLocalFileInput.value = '';
        return;
      }

      if (file.size > 100 * 1024 * 1024) {
        const proceed = await confirmLargeFileUpload(file, fileServerMaxUploadMb);
        if (!proceed) {
          el.propLocalFileInput.value = '';
          showBanner('Large file upload cancelled.', false);
          return;
        }
      }

      showBanner(`Uploading "${file.name}" to OBS host (0%)...`, false);
      const formData = new FormData();
      formData.append('media', file);

      try {
        const uploadUrl = getFileServerApiUrl(`/api/upload?dir=${encodeURIComponent(activeLocalUploadDir)}`);
        const filePw = getFileServerPassword();

        const data = await uploadFileWithProgress(uploadUrl, formData, filePw, (loaded, total) => {
          const pct = total > 0 ? Math.min(100, Math.round((loaded / total) * 100)) : 0;
          showBanner(
            `Uploading "${file.name}"... ${pct}% (${formatFileSize(loaded)} / ${formatFileSize(total)})`,
            false
          );
        });

        showBanner(`✓ Uploaded "${data.filename || file.name}" to host!`, false);

        if (activeLocalUploadCallback) {
          activeLocalUploadCallback(data.path);
          activeLocalUploadCallback = null;
        }
      } catch (err) {
        console.error('[Upload Error]', err);
        if (err && err.httpStatus) {
          showBanner(err.message, true);
        } else {
          showBanner('Not possible now since file browser server not connected', true);
        }
      } finally {
        el.propLocalFileInput.value = '';
      }
    });
  }

  // OBS Host File Browser Modal Handlers
  if (el.btnBackHostBrowser) {
    el.btnBackHostBrowser.addEventListener('click', (e) => {
      e.preventDefault();
      closeHostFileBrowser();
    });
  }

  if (el.btnCloseHostBrowser) {
    el.btnCloseHostBrowser.addEventListener('click', (e) => {
      e.preventDefault();
      closeHostFileBrowser();
    });
  }

  if (el.btnHostNavUp) {
    el.btnHostNavUp.addEventListener('click', (e) => {
      e.preventDefault();
      if (currentHostParentDir) {
        loadHostDirectory(currentHostParentDir);
      }
    });
  }

  // Quick Locations buttons
  const quickLocButtons = document.querySelectorAll('.btn-quick-loc');
  quickLocButtons.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const targetDir = btn.getAttribute('data-dir');
      if (targetDir) {
        loadHostDirectory(targetDir);
      }
    });
  });

  if (el.btnSelectCurrentFolder) {
    el.btnSelectCurrentFolder.addEventListener('click', (e) => {
      e.preventDefault();
      if (!currentHostDir || currentHostDir === '__DRIVES__') {
        if (el.hostBrowserBreadcrumb) {
          el.hostBrowserBreadcrumb.textContent = 'Open a drive or folder first';
        }
        return;
      }
      const target = activeHostBrowserTarget;
      const chosenDir = currentHostDir;
      closeHostFileBrowser();
      if (target && target.onSelect) {
        target.onSelect(chosenDir);
      }
    });
  }

  // Edit Transform Modal Handlers (OBS 32+)
  if (el.btnBackEditTransform) {
    el.btnBackEditTransform.addEventListener('click', (e) => {
      e.preventDefault();
      closeEditTransformModal();
    });
  }

  if (el.btnDoneEditTransform) {
    el.btnDoneEditTransform.addEventListener('click', async (e) => {
      e.preventDefault();
      await applyTransformAction();
      closeEditTransformModal();
    });
  }

  if (el.btnCopyTransform) {
    el.btnCopyTransform.addEventListener('click', (e) => {
      e.preventDefault();
      readTransformInputsToDraft();
      copyTransformData(
        state.activeEditTransform?.draftTransform,
        state.activeEditTransform?.item?.sourceName
      );
    });
  }

  if (el.btnPasteTransform) {
    el.btnPasteTransform.addEventListener('click', (e) => {
      e.preventDefault();
      pasteTransformAction();
    });
  }

  if (el.btnResetTransform) {
    el.btnResetTransform.addEventListener('click', (e) => {
      e.preventDefault();
      resetTransformAction();
    });
  }

  if (el.btnPresetFit) {
    el.btnPresetFit.addEventListener('click', (e) => {
      e.preventDefault();
      applyPresetAction('fit');
    });
  }
  if (el.btnPresetStretch) {
    el.btnPresetStretch.addEventListener('click', (e) => {
      e.preventDefault();
      applyPresetAction('stretch');
    });
  }
  if (el.btnPresetCenter) {
    el.btnPresetCenter.addEventListener('click', (e) => {
      e.preventDefault();
      applyPresetAction('center');
    });
  }
  if (el.btnPresetFlipH) {
    el.btnPresetFlipH.addEventListener('click', (e) => {
      e.preventDefault();
      applyPresetAction('flip-h');
    });
  }
  if (el.btnPresetFlipV) {
    el.btnPresetFlipV.addEventListener('click', (e) => {
      e.preventDefault();
      applyPresetAction('flip-v');
    });
  }

  if (el.btnRevertTransform) {
    el.btnRevertTransform.addEventListener('click', async (e) => {
      e.preventDefault();
      await revertTransformAction();
    });
  }

  if (el.formEditTransform) {
    el.formEditTransform.addEventListener('submit', async (e) => {
      e.preventDefault();
      await applyTransformAction();
    });
  }

  // Quick Angle Buttons
  const angleButtons = document.querySelectorAll('.btn-angle-nudge');
  angleButtons.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      const deg = parseFloat(btn.getAttribute('data-angle') || '0');
      if (el.transformRotation) {
        el.transformRotation.value = deg;
      }
      if (state.activeEditTransform?.draftTransform) {
        state.activeEditTransform.draftTransform.rotation = deg;
      }
    });
  });

  // Dynamic Scale & Size synchronization
  if (el.transformSizeW) {
    el.transformSizeW.addEventListener('input', () => {
      const w = parseFloat(el.transformSizeW.value);
      const sW = state.activeEditTransform?.draftTransform?.sourceWidth;
      if (w > 0 && sW > 0 && el.transformScaleX) {
        const sign = Math.sign(parseFloat(el.transformScaleX.value) || 1);
        el.transformScaleX.value = Math.round((sign * (w / sW)) * 1000) / 1000;
      }
    });
  }
  if (el.transformSizeH) {
    el.transformSizeH.addEventListener('input', () => {
      const h = parseFloat(el.transformSizeH.value);
      const sH = state.activeEditTransform?.draftTransform?.sourceHeight;
      if (h > 0 && sH > 0 && el.transformScaleY) {
        const sign = Math.sign(parseFloat(el.transformScaleY.value) || 1);
        el.transformScaleY.value = Math.round((sign * (h / sH)) * 1000) / 1000;
      }
    });
  }
  if (el.transformScaleX) {
    el.transformScaleX.addEventListener('input', () => {
      const sx = Math.abs(parseFloat(el.transformScaleX.value) || 1);
      const sW = state.activeEditTransform?.draftTransform?.sourceWidth || 1920;
      if (el.transformSizeW) {
        el.transformSizeW.value = Math.round(sW * sx);
      }
    });
  }
  if (el.transformScaleY) {
    el.transformScaleY.addEventListener('input', () => {
      const sy = Math.abs(parseFloat(el.transformScaleY.value) || 1);
      const sH = state.activeEditTransform?.draftTransform?.sourceHeight || 1080;
      if (el.transformSizeH) {
        el.transformSizeH.value = Math.round(sH * sy);
      }
    });
  }

  // Pan & Zoom (PTZ) Modal Handlers (Solution B: Move Transition Plugin)
  if (el.btnBackPtz) {
    el.btnBackPtz.addEventListener('click', (e) => {
      e.preventDefault();
      closePtzModal();
    });
  }

  if (el.btnDonePtz) {
    el.btnDonePtz.addEventListener('click', (e) => {
      e.preventDefault();
      closePtzModal();
    });
  }

  if (el.btnPtzRefreshFrame) {
    el.btnPtzRefreshFrame.addEventListener('click', (e) => {
      e.preventDefault();
      if (activePtzSession) {
        fetchPtzPreviewFrame(activePtzSession.sourceName);
        if (!isPtzWebRtcPlaying()) {
          startPtzWebRtcPreview(activePtzSession.sourceName);
        }
      }
    });
  }

  if (el.btnPtzModeDigital) {
    el.btnPtzModeDigital.addEventListener('click', (e) => {
      e.preventDefault();
      setPtzModalMode('digital');
    });
  }

  if (el.btnPtzModeHw) {
    el.btnPtzModeHw.addEventListener('click', (e) => {
      e.preventDefault();
      setPtzModalMode('hardware');
    });
  }

  if (el.selectPtzHwDevice) {
    el.selectPtzHwDevice.addEventListener('change', async () => {
      if (!activePtzSession) return;
      await selectObsPtzDevice(el.selectPtzHwDevice.value, true);
    });
  }

  if (el.btnPtzZoomIn) {
    el.btnPtzZoomIn.addEventListener('click', (e) => {
      e.preventDefault();
      if (!activePtzSession) return;
      if (isHwPtzMode()) return;
      activePtzSession.hasPtzModified = true;
      const step = activePtzSession.zoom >= 5.0 ? 1.0 : activePtzSession.zoom >= 2.0 ? 0.5 : 0.2;
      activePtzSession.zoom = Math.min(20.0, Math.round((activePtzSession.zoom + step) * 10) / 10);
      queuePtzUpdate(true);
    });
    attachHwHoldAction(
      el.btnPtzZoomIn,
      () => sendHwPtzVelocity(0, 0, getHwPtzSpeedMultiplier()),
      () => stopHwPtzMovement()
    );
  }

  if (el.btnPtzZoomOut) {
    el.btnPtzZoomOut.addEventListener('click', (e) => {
      e.preventDefault();
      if (!activePtzSession) return;
      if (isHwPtzMode()) return;
      activePtzSession.hasPtzModified = true;
      const step = activePtzSession.zoom > 5.0 ? 1.0 : activePtzSession.zoom > 2.0 ? 0.5 : 0.2;
      activePtzSession.zoom = Math.max(1.0, Math.round((activePtzSession.zoom - step) * 10) / 10);
      queuePtzUpdate(true);
    });
    attachHwHoldAction(
      el.btnPtzZoomOut,
      () => sendHwPtzVelocity(0, 0, -getHwPtzSpeedMultiplier()),
      () => stopHwPtzMovement()
    );
  }

  if (el.btnPtzZoomReset) {
    el.btnPtzZoomReset.addEventListener('click', async (e) => {
      e.preventDefault();
      if (isHwPtzMode()) {
        await triggerHwPtzHome();
        return;
      }
      await returnToWideAction();
    });
  }

  if (el.btnPtzAutofocus) {
    el.btnPtzAutofocus.addEventListener('click', async (e) => {
      e.preventDefault();
      if (isHwPtzMode()) {
        await triggerHwPtzAutoFocus();
      }
    });
  }

  if (el.sliderPtzZoom) {
    const startZoomDrag = () => {
      obsPtzState.isZoomSliderDragging = true;
    };
    const endZoomDrag = () => {
      obsPtzState.isZoomSliderDragging = false;
    };
    el.sliderPtzZoom.addEventListener('pointerdown', startZoomDrag);
    el.sliderPtzZoom.addEventListener('mousedown', startZoomDrag);
    el.sliderPtzZoom.addEventListener('pointerup', endZoomDrag);
    el.sliderPtzZoom.addEventListener('pointercancel', endZoomDrag);
    el.sliderPtzZoom.addEventListener('blur', endZoomDrag);
    el.sliderPtzZoom.addEventListener('input', () => {
      if (!activePtzSession) return;
      if (isHwPtzMode()) {
        const val = parseFloat(el.sliderPtzZoom.value) || 0;
        if (el.ptzZoomLevelText) el.ptzZoomLevelText.textContent = `Z ${val.toFixed(3)}`;
        return;
      }
      activePtzSession.hasPtzModified = true;
      activePtzSession.zoom = parseFloat(el.sliderPtzZoom.value) || 1.0;
      queuePtzUpdate(false);
    });
    el.sliderPtzZoom.addEventListener('change', async () => {
      endZoomDrag();
      if (!activePtzSession) return;
      if (isHwPtzMode()) {
        const val = Math.max(0, Math.min(1, parseFloat(el.sliderPtzZoom.value) || 0));
        await moveHwPtzAbsZoom(val);
        return;
      }
      activePtzSession.hasPtzModified = true;
      activePtzSession.zoom = parseFloat(el.sliderPtzZoom.value) || 1.0;
      queuePtzUpdate(true);
    });
  }

  // Robust helper for continuous press-and-hold repeating on D-Pad arrows with Hik puck visual deflection
  function attachRepeatPress(button, onStep, directionVisual, hwDir) {
    if (!button) return;
    let timer = null;
    let interval = null;
    let isHolding = false;
    const knob = document.getElementById('hik-ptz-knob');

    function stop() {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      if (interval) {
        clearInterval(interval);
        interval = null;
      }
      if (isHolding) {
        isHolding = false;
        if (knob && !isJoystickDragging) {
          knob.classList.remove('dragging');
          knob.style.transform = 'translate(-50%, -50%)';
        }
        if (activePtzSession) {
          if (isHwPtzMode()) {
            stopHwPtzMovement();
          } else {
            queuePtzUpdate(true);
          }
        }
      }
    }

    const start = (e) => {
      e.preventDefault();
      e.stopPropagation();
      stop();
      isHolding = true;

      if (e.pointerId != null && button.setPointerCapture) {
        try {
          button.setPointerCapture(e.pointerId);
        } catch (_) {}
      }

      if (knob && directionVisual) {
        knob.classList.add('dragging');
        knob.style.transform = directionVisual;
      }

      if (isHwPtzMode() && hwDir) {
        const spd = getHwPtzSpeedMultiplier();
        sendHwPtzVelocity(hwDir.pan * spd, hwDir.tilt * spd, 0);
        return;
      }

      onStep();

      timer = setTimeout(() => {
        interval = setInterval(() => {
          onStep();
        }, 45);
      }, 160);
    };

    button.addEventListener('pointerdown', start);
    button.addEventListener('pointerup', stop);
    button.addEventListener('pointercancel', stop);
    button.addEventListener('lostpointercapture', stop);
    button.addEventListener('mouseleave', (e) => {
      if (e.buttons === 0) stop();
    });
    button.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  // Hik-Connect Style PTZ Directional Pan Buttons & Recenter with Continuous Repeat Holding
  attachRepeatPress(
    el.btnPtzPanUp,
    () => {
      if (!activePtzSession) return;
      const geom = computePtzGeometry(activePtzSession);
      if (geom.marginY <= 0.5) return;
      activePtzSession.hasPtzModified = true;
      activePtzSession.panY = Math.max(-1.0, Math.round((activePtzSession.panY - ptzPanStepSize) * 1000) / 1000);
      updatePtzUiIndicators();
      queuePtzUpdate(false);
    },
    'translate(-50%, calc(-50% - 32px))',
    { pan: 0, tilt: 1 }
  );

  attachRepeatPress(
    el.btnPtzPanDown,
    () => {
      if (!activePtzSession) return;
      const geom = computePtzGeometry(activePtzSession);
      if (geom.marginY <= 0.5) return;
      activePtzSession.hasPtzModified = true;
      activePtzSession.panY = Math.min(1.0, Math.round((activePtzSession.panY + ptzPanStepSize) * 1000) / 1000);
      updatePtzUiIndicators();
      queuePtzUpdate(false);
    },
    'translate(-50%, calc(-50% + 32px))',
    { pan: 0, tilt: -1 }
  );

  attachRepeatPress(
    el.btnPtzPanLeft,
    () => {
      if (!activePtzSession) return;
      const geom = computePtzGeometry(activePtzSession);
      if (geom.marginX <= 0.5) return;
      activePtzSession.hasPtzModified = true;
      activePtzSession.panX = Math.max(-1.0, Math.round((activePtzSession.panX - ptzPanStepSize) * 1000) / 1000);
      updatePtzUiIndicators();
      queuePtzUpdate(false);
    },
    'translate(calc(-50% - 32px), -50%)',
    { pan: -1, tilt: 0 }
  );

  attachRepeatPress(
    el.btnPtzPanRight,
    () => {
      if (!activePtzSession) return;
      const geom = computePtzGeometry(activePtzSession);
      if (geom.marginX <= 0.5) return;
      activePtzSession.hasPtzModified = true;
      activePtzSession.panX = Math.min(1.0, Math.round((activePtzSession.panX + ptzPanStepSize) * 1000) / 1000);
      updatePtzUiIndicators();
      queuePtzUpdate(false);
    },
    'translate(calc(-50% + 32px), -50%)',
    { pan: 1, tilt: 0 }
  );

  if (el.btnPtzPanCenter) {
    el.btnPtzPanCenter.addEventListener('click', async (e) => {
      e.preventDefault();
      if (!activePtzSession) return;
      if (isHwPtzMode()) {
        await triggerHwPtzHome();
        return;
      }
      activePtzSession.hasPtzModified = true;
      activePtzSession.panX = 0;
      activePtzSession.panY = 0;
      updateHikKnobVisual();
      queuePtzUpdate(true);
    });
  }

  // D-Pad Pan Step Size Toggles
  const stepButtons = document.querySelectorAll('.btn-pan-step-size');
  stepButtons.forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      stepButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      ptzPanStepSize = parseFloat(btn.getAttribute('data-step') || '0.06');
    });
  });

  // Return to Wide Action (or Stop/Home in ONVIF mode)
  if (el.btnPtzReturnWide) {
    el.btnPtzReturnWide.addEventListener('click', async (e) => {
      e.preventDefault();
      if (isHwPtzMode()) {
        await stopHwPtzMovement();
        await triggerHwPtzHome();
        return;
      }
      await returnToWideAction();
    });
  }

  // Apply PTZ Now Action (or Refresh Position in ONVIF mode)
  if (el.btnPtzApplyNow) {
    el.btnPtzApplyNow.addEventListener('click', async (e) => {
      e.preventDefault();
      if (isHwPtzMode()) {
        await refreshHwPtzStateAndPresets(true);
        return;
      }
      await dispatchPtzToObs();
      showPtzBanner('✓ PTZ framing applied to OBS Studio!', false);
    });
  }

  // Save Preset Mini Modal Handlers
  if (el.btnOpenSavePreset) {
    el.btnOpenSavePreset.addEventListener('click', (e) => {
      e.preventDefault();
      openSavePtzPresetModal();
    });
  }

  if (el.btnCancelSavePtzPreset) {
    el.btnCancelSavePtzPreset.addEventListener('click', (e) => {
      e.preventDefault();
      closeSavePtzPresetModal();
    });
  }

  if (el.formSavePtzPreset) {
    el.formSavePtzPreset.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (el.inputPtzPresetName) {
        await saveCurrentPtzPreset(el.inputPtzPresetName.value);
      }
    });
  }

  if (el.modalHwPresetActions) {
    el.modalHwPresetActions.addEventListener('click', (e) => {
      if (e.target === el.modalHwPresetActions) {
        closeHwPresetActionSheet();
      }
    });
  }
  if (el.btnHwPresetActCancel) {
    el.btnHwPresetActCancel.addEventListener('click', (e) => {
      e.preventDefault();
      closeHwPresetActionSheet();
    });
  }
  if (el.btnHwRenameTemp) {
    el.btnHwRenameTemp.addEventListener('click', async (e) => {
      e.preventDefault();
      const preset = obsPtzState.renamingPreset;
      const newName = el.inputPtzPresetName?.value || '';
      if (preset) await renameHwPtzPresetTemp(preset, newName);
    });
  }
  if (el.btnHwRenameOnvif) {
    el.btnHwRenameOnvif.addEventListener('click', async (e) => {
      e.preventDefault();
      const preset = obsPtzState.renamingPreset;
      const newName = el.inputPtzPresetName?.value || '';
      if (preset) await renameHwPtzPresetOnvifMoveAndBack(preset, newName);
    });
  }
  if (el.btnHwPresetActSet) {
    el.btnHwPresetActSet.addEventListener('click', async (e) => {
      e.preventDefault();
      const preset = obsPtzState.actionSheetPreset;
      if (!preset) return;
      if (obsPtzState.pendingSheetConfirm !== 'set') {
        obsPtzState.pendingSheetConfirm = 'set';
        syncHwPresetSheetButtons();
        return;
      }
      closeHwPresetActionSheet();
      await setHwPtzPresetPosition(preset);
    });
  }
  if (el.btnHwPresetActRename) {
    el.btnHwPresetActRename.addEventListener('click', (e) => {
      e.preventDefault();
      const preset = obsPtzState.actionSheetPreset;
      closeHwPresetActionSheet();
      if (preset) openRenameHwPtzPresetModal(preset);
    });
  }
  if (el.btnHwPresetActDelete) {
    el.btnHwPresetActDelete.addEventListener('click', async (e) => {
      e.preventDefault();
      const preset = obsPtzState.actionSheetPreset;
      if (!preset) return;
      if (obsPtzState.pendingSheetConfirm !== 'delete') {
        obsPtzState.pendingSheetConfirm = 'delete';
        syncHwPresetSheetButtons();
        return;
      }
      closeHwPresetActionSheet();
      await deleteHwPtzPreset(preset);
    });
  }

  window.addEventListener('resize', () => {
    if (activePtzSession && el.modalPtz?.classList.contains('open')) {
      updatePtzViewportSize();
      updatePtzUiIndicators();
    }
  });

  // Setup Gesture Viewport Handlers (Drag to Pan, Pinch to Zoom, Wheel)
  setupPtzGestureHandlers();

  // Setup collapsible Hik-Connect PTZ joystick card (default collapsed to save vertical space)
  const ptzJoystickCard = document.getElementById('ptz-joystick-card');
  const ptzJoystickHeader = document.getElementById('ptz-joystick-header');
  if (ptzJoystickCard && ptzJoystickHeader) {
    const JOYSTICK_EXPANDED_KEY = 'obs_blade_ptz_joystick_expanded_v1';
    const applyJoystickCollapsed = (expanded) => {
      ptzJoystickCard.classList.toggle('collapsed', !expanded);
      ptzJoystickHeader.setAttribute('aria-expanded', String(expanded));
    };
    let isExpanded = false;
    try {
      isExpanded = localStorage.getItem(JOYSTICK_EXPANDED_KEY) === '1';
    } catch (_) {}
    applyJoystickCollapsed(isExpanded);
    const toggleJoystickCard = () => {
      const next = ptzJoystickCard.classList.contains('collapsed');
      applyJoystickCollapsed(next);
      try {
        localStorage.setItem(JOYSTICK_EXPANDED_KEY, next ? '1' : '0');
      } catch (_) {}
    };
    ptzJoystickHeader.addEventListener('click', (e) => {
      if (e.target.closest('.ptz-step-toggles')) return;
      toggleJoystickCard();
    });
    ptzJoystickHeader.addEventListener('keydown', (e) => {
      if (e.target.closest('.ptz-step-toggles')) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        toggleJoystickCard();
      }
    });
  }

  // Setup Hik-Connect Style 360° Analog Joystick
  setupHikJoystick();

  // Setup ONVIF PTZ Abs Preview toggle (screenshot mode only, default off)
  if (el.btnPtzHwAbsPreview) {
    el.btnPtzHwAbsPreview.addEventListener('click', (e) => {
      e.preventDefault();
      obsPtzState.absPreviewMode = !obsPtzState.absPreviewMode;
      saveHwAbsPreviewPref(obsPtzState.absPreviewMode);
      updateHwAbsPreviewButton();
      if (!obsPtzState.absPreviewMode) {
        obsPtzState.absPreviewGesture = null;
        obsPtzState.absPreviewGen += 1;
        clearHwAbsPreviewTransform();
        showPtzBanner('Abs Preview off (using live/throttled control)', false);
      } else if (!getActiveHwCalibration()?.supportsAbs) {
        showPtzBanner('Abs Preview enabled — calibrate camera first to activate it', false);
      } else {
        showPtzBanner('Abs Preview on (screenshot mode: CSS follow + send on release)', false);
      }
    });
  }

  // Setup ONVIF PTZ Auto-Calibration modal controls
  if (el.btnPtzHwCalibrate) {
    el.btnPtzHwCalibrate.addEventListener('click', (e) => {
      e.preventDefault();
      openPtzCalModal();
    });
  }
  if (el.modalPtzCalibrate) {
    el.modalPtzCalibrate.addEventListener('click', (e) => {
      if (e.target === el.modalPtzCalibrate && !ptzCalRuntime.running) {
        closePtzCalModal();
      }
    });
  }
  if (el.btnPtzCalCancel) {
    el.btnPtzCalCancel.addEventListener('click', (e) => {
      e.preventDefault();
      if (ptzCalRuntime.running) {
        cancelObsPtzCalibration();
      } else {
        closePtzCalModal();
      }
    });
  }
  if (el.btnPtzCalRemoteCancel) {
    el.btnPtzCalRemoteCancel.addEventListener('click', (e) => {
      e.preventDefault();
      requestRemotePtzCalCancel();
    });
  }
  if (el.btnPtzCalStart) {
    el.btnPtzCalStart.addEventListener('click', (e) => {
      e.preventDefault();
      if (ptzCalRuntime.running) return;
      if (!ptzCalRuntime.startConfirmArmed) {
        ptzCalRuntime.startConfirmArmed = true;
        ptzCalRuntime.startConfirmPrevText = el.btnPtzCalStart.textContent || 'Start Calibration';
        el.btnPtzCalStart.textContent = 'Confirm Start (Up to 10 min)';
        if (ptzCalRuntime.startConfirmTimer) clearTimeout(ptzCalRuntime.startConfirmTimer);
        ptzCalRuntime.startConfirmTimer = setTimeout(() => {
          resetPtzCalStartConfirm();
        }, 6000);
        return;
      }
      resetPtzCalStartConfirm();
      runObsPtzCalibration();
    });
  }
  if (el.btnPtzCalSave) {
    el.btnPtzCalSave.addEventListener('click', async (e) => {
      e.preventDefault();
      await savePendingObsPtzCalibration();
    });
  }
  if (el.btnPtzCalDelete) {
    el.btnPtzCalDelete.addEventListener('click', async (e) => {
      e.preventDefault();
      await deleteActiveObsPtzCalibration();
    });
  }
}

// Filter labels map
const FILTER_KIND_LABELS = {
  chroma_key_filter_v2: 'Chroma Key',
  color_correction_filter_v2: 'Color Correction',
  noise_suppress_filter_v2: 'Noise Suppression',
  compressor_filter: 'Compressor',
  gain_filter: 'Gain',
  noise_gate_filter: 'Noise Gate',
  crop_filter: 'Crop / Pad',
  sharpness_filter_v2: 'Sharpen',
  scroll_filter: 'Scroll',
  move_source_filter: 'Move Source',
  move_value_filter: 'Move Value',
};

// Target tracker variables
let activeFiltersTarget = null;
let activeRenameTarget = null;
let activeDeleteTarget = null;

/**
 * Universal touch long-press & desktop right-click handler
 */
function attachLongPressAndContextMenu(element, onTrigger) {
  let timer = null;
  let startX = 0;
  let startY = 0;
  let didLongPress = false;

  element.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    onTrigger(e.clientX, e.clientY);
  });

  element.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches.length > 1) return;
      const touch = e.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      didLongPress = false;

      timer = setTimeout(() => {
        didLongPress = true;
        if (navigator.vibrate) {
          try {
            navigator.vibrate(40);
          } catch (_) {}
        }
        onTrigger(startX, startY);
      }, 480);
    },
    { passive: true }
  );

  element.addEventListener(
    'touchmove',
    (e) => {
      if (!timer) return;
      const touch = e.touches[0];
      if (Math.hypot(touch.clientX - startX, touch.clientY - startY) > 10) {
        clearTimeout(timer);
        timer = null;
      }
    },
    { passive: true }
  );

  element.addEventListener('touchend', (e) => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    if (didLongPress) {
      e.preventDefault();
      e.stopPropagation();
    }
  });

  element.addEventListener('touchcancel', () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
  });
}

function showContextMenu({ x, y, title, items }) {
  el.contextMenuHeader.textContent = title;
  el.contextMenuItems.innerHTML = '';

  items.forEach((item) => {
    if (item.divider) {
      const div = document.createElement('div');
      div.className = 'context-menu-divider';
      el.contextMenuItems.appendChild(div);
      return;
    }

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `context-menu-item ${item.danger ? 'danger' : ''}`;
    btn.innerHTML = `${item.icon || ''}<span>${escapeHtml(item.label)}</span>`;
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeContextMenu();
      item.onClick();
    });
    el.contextMenuItems.appendChild(btn);
  });

  el.contextMenuPopover.style.left = '0px';
  el.contextMenuPopover.style.top = '0px';
  el.contextMenuPopover.classList.add('open');

  const rect = el.contextMenuPopover.getBoundingClientRect();
  const pad = 12;
  let posX = x;
  let posY = y;

  if (posX + rect.width > window.innerWidth - pad) {
    posX = Math.max(pad, window.innerWidth - rect.width - pad);
  }
  if (posY + rect.height > window.innerHeight - pad) {
    posY = Math.max(pad, window.innerHeight - rect.height - pad);
  }

  el.contextMenuPopover.style.left = `${posX}px`;
  el.contextMenuPopover.style.top = `${posY}px`;
  window.addEventListener('scroll', closeContextMenu, { passive: true, capture: true });
  pushDialogBack('context-menu', closeContextMenu);
}

function closeContextMenu() {
  if (el.contextMenuPopover && el.contextMenuPopover.classList.contains('open')) {
    el.contextMenuPopover.classList.remove('open');
    window.removeEventListener('scroll', closeContextMenu, true);
  }
  popDialogBack('context-menu');
}

function openSceneContextMenu(x, y, sceneName) {
  const items = [];

  // Preview Scene / Preview Page: Available for ALL users
  items.push({
    label: 'Preview Scene',
    icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`,
    onClick: () => openSourceFullPreview({ sourceName: sceneName, inputKind: 'scene' }, sceneName),
  });

  // Rename scene is available when advanced options is enabled
  if (state.advancedOptionsEnabled) {
    items.push({
      label: 'Rename Scene',
      icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>`,
      onClick: () => openRenameModal({ type: 'scene', name: sceneName }),
    });
  }

  // Filters option: Controlled by Filters toggle
  if (state.enableSourceFilters) {
    items.push({
      label: 'Filters',
      icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><circle cx="8" cy="15" r="4"/><circle cx="16" cy="15" r="4"/></svg>`,
      onClick: () => openFiltersModal({ type: 'scene', name: sceneName }),
    });
  }

  // New Scene & Delete Scene are available for advanced users
  if (state.advancedOptionsEnabled) {
    items.push({
      label: 'New Scene',
      icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>`,
      onClick: () => openCreateSceneModal(),
    });
    items.push({ divider: true });
    items.push({
      label: 'Delete Scene',
      danger: true,
      icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>`,
      onClick: () => openDeleteModal({ type: 'scene', name: sceneName }),
    });
  }

  showContextMenu({
    x,
    y,
    title: `Scene: ${sceneName}`,
    items,
  });
}

/**
 * Check if a source item is a known image or video source type
 */
function isMediaSource(item) {
  if (!item) return false;
  const category = getSourceTypeCategory(item);
  const kind = (item?.inputKind || '').toLowerCase();
  return (
    category === 'image' ||
    category === 'video' ||
    kind === 'image_source' ||
    kind === 'ffmpeg_source' ||
    kind === 'vlc_source' ||
    kind === 'slideshow' ||
    kind.includes('image') ||
    kind.includes('video') ||
    kind.includes('media')
  );
}

function isTextSource(item) {
  if (!item) return false;
  const kind = (item?.inputKind || '').toLowerCase();
  return (
    kind.startsWith('text_') ||
    kind.includes('text_gdiplus') ||
    kind.includes('text_ft2') ||
    kind.includes('text_pango') ||
    getSourceTypeCategory(item) === 'text'
  );
}

function isPlayableMediaSource(item) {
  if (!item) return false;
  const kind = (item?.inputKind || '').toLowerCase();
  return kind === 'ffmpeg_source' || kind === 'vlc_source';
}

function isBrowserSource(item) {
  if (!item) return false;
  const kind = (item?.inputKind || '').toLowerCase();
  return kind === 'browser_source' || kind.includes('browser');
}

async function refreshBrowserSource(sourceName) {
  if (!sourceName || state.obsStatus !== 'connected') return;
  try {
    await state.obs.call('PressInputPropertiesButton', {
      inputName: sourceName,
      propertyName: 'refreshnocache',
    });
    thumbnailCache.delete(sourceName);
  } catch (err) {
    console.warn('[OBS Client] Refresh browser source failed:', err);
  }
}

function openSourceContextMenu(x, y, sceneName, item) {
  const isMedia = isMediaSource(item);
  const isText = isTextSource(item);
  const isPlayable = isPlayableMediaSource(item);
  const isBrowser = isBrowserSource(item);
  const menuItems = [];

  // Refresh Browser Source: Available on browser sources
  if (isBrowser) {
    menuItems.push({
      label: 'Refresh Browser',
      icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>`,
      onClick: () => refreshBrowserSource(item.sourceName),
    });
  }

  // Quick Text / Lower-Third Editor: Controlled by Edit Media / Text toggle
  if (isText && state.enableEditMediaText) {
    menuItems.push({
      label: 'Edit Text',
      icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="4 7 4 4 20 4 20 7"/><line x1="9" y1="20" x2="15" y2="20"/><line x1="12" y1="4" x2="12" y2="20"/></svg>`,
      onClick: () => openQuickTextModal(item.sourceName, sceneName),
    });
  }

  // Edit media(s): Controlled by Edit Media / Text toggle
  if (isMedia && state.enableEditMediaText) {
    menuItems.push({
      label: 'Edit media(s)',
      icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>`,
      onClick: () => openEditMediaModal(item.sourceName, sceneName, item),
    });
  }

  // Rename Source: Controlled by Rename Source toggle
  if (state.enableRenameSource) {
    menuItems.push({
      label: 'Rename Source',
      icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>`,
      onClick: () => openRenameModal({ type: 'source', name: item.sourceName, sceneName }),
    });
  }

  // Media Playback Controls: Controlled by Media Playback Controls toggle
  if (isPlayable && state.enableMediaPlayback) {
    menuItems.push({
      label: 'Media Playback Controls',
      icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>`,
      onClick: () => openMediaPlaybackModal(item, sceneName),
    });
  }

  // Lock / Unlock Source: Controlled by Lock / Unlock Source toggle
  if (state.enableSourceLock) {
    menuItems.push({
      label: item.sceneItemLocked ? 'Unlock Source' : 'Lock Source',
      icon: item.sceneItemLocked
        ? `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/></svg>`
        : `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`,
      onClick: () => toggleSceneItemLock(sceneName, item),
    });
  }

  // Advanced only: Move Up/Down, Edit Transform, Edit Source, Remove
  if (state.advancedOptionsEnabled) {
    if (menuItems.length > 0) {
      menuItems.push({ divider: true });
    }
    const itemIdx = Array.isArray(state.sceneItems)
      ? state.sceneItems.findIndex((i) => i.sceneItemId === item.sceneItemId)
      : -1;
    if (itemIdx !== -1 && itemIdx < state.sceneItems.length - 1) {
      menuItems.push({
        label: 'Move Up',
        icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="18 15 12 9 6 15"/></svg>`,
        onClick: () => reorderSceneItemByDelta(sceneName, item, 1),
      });
    }
    if (itemIdx > 0) {
      menuItems.push({
        label: 'Move Down',
        icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>`,
        onClick: () => reorderSceneItemByDelta(sceneName, item, -1),
      });
    }
    menuItems.push({
      label: 'Edit Transform',
      icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18"/><path d="M9 3v18"/></svg>`,
      onClick: () => openEditTransformModal(sceneName, item),
    });
    menuItems.push({
      label: 'Edit Source',
      icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>`,
      onClick: () => openMediaModal(item.sourceName, sceneName, item),
    });
    menuItems.push({
      label: 'Remove from Scene',
      danger: true,
      icon: `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>`,
      onClick: () =>
        openDeleteModal({
          type: 'source',
          name: item.sourceName,
          sceneName,
          itemId: item.sceneItemId,
        }),
    });
  }

  if (menuItems.length === 0) return;

  showContextMenu({
    x,
    y,
    title: `Source: ${item.sourceName}`,
    items: menuItems,
  });
}

function openFiltersModal(target) {
  activeFiltersTarget = target;
  el.filtersModalTitle.textContent =
    target.type === 'scene' ? 'Scene Filters' : 'Source Filters';
  el.filtersTargetName.textContent = target.name;
  el.formAddFilter.style.display = 'none';

  // Add filter section is strictly available when advanced options is enabled
  if (state.advancedOptionsEnabled) {
    el.btnToggleAddFilter.style.display = 'flex';
  } else {
    el.btnToggleAddFilter.style.display = 'none';
  }

  const defaultLabel = FILTER_KIND_LABELS[el.selectFilterKind.value] || 'Chroma Key';
  el.inputFilterName.value = defaultLabel;
  el.modalFilters.classList.add('open');
  pushDialogBack('modal-filters', closeFiltersModal);
  loadFiltersForTarget(target);
}

function closeFiltersModal() {
  el.modalFilters.classList.remove('open');
  activeFiltersTarget = null;
  popDialogBack('modal-filters');
}

async function loadFiltersForTarget(target) {
  if (!target || !target.name) return;
  el.filtersListContainer.innerHTML = `
    <div style="padding: 16px; text-align: center; color: var(--obs-text-gray); font-size: 13px;">
      Loading filters...
    </div>
  `;

  try {
    const res = await state.obs.call('GetSourceFilterList', { sourceName: target.name });
    const filters = res.filters || [];
    if (target.type === 'source') {
      const summary = summarizeSourceFilterBadges(filters);
      sourceFilterCountCache.set(target.name, summary);
      updateSourceRowFiltersInPlace(target.name, summary);
    }
    renderFiltersList(target, filters);
  } catch (err) {
    el.filtersListContainer.innerHTML = `
      <div style="padding: 16px; text-align: center; color: var(--obs-red); font-size: 13px;">
        Failed to load filters: ${escapeHtml(err.message)}
      </div>
    `;
  }
}

function renderFiltersList(target, filters) {
  el.filtersListContainer.innerHTML = '';

  if (!filters || filters.length === 0) {
    el.filtersListContainer.innerHTML = `
      <div style="padding: 24px 12px; text-align: center; color: var(--obs-text-gray); font-size: 13px; background: #080c14; border-radius: 8px; border: 1px dashed #1c2638;">
        No filters active on this ${target.type}.
        ${
          state.advancedOptionsEnabled
            ? '<br/><span style="font-size: 11px; opacity: 0.8; margin-top: 4px; display: inline-block;">Tap "+ Add New Filter" below to add video or audio filters.</span>'
            : ''
        }
      </div>
    `;
    return;
  }

  filters.forEach((filter) => {
    const card = document.createElement('div');
    card.className = 'filter-card-blade';

    const kindLabel =
      FILTER_KIND_LABELS[filter.filterKind] ||
      filter.filterKind.replace(/_filter(_v\d+)?$/, '').replace(/_/g, ' ');

    let actionsHtml = `
      <label class="switch-control" title="Toggle Filter">
        <input type="checkbox" class="filter-toggle-checkbox" ${filter.filterEnabled ? 'checked' : ''} />
        <span class="switch-slider"></span>
      </label>
    `;

    // Only show Rename and Delete filter buttons if Advanced Options is enabled!
    if (state.advancedOptionsEnabled) {
      actionsHtml += `
        <button type="button" class="btn-filter-rename" title="Rename Filter">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/>
          </svg>
        </button>
        <button type="button" class="btn-filter-trash" title="Delete Filter">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <polyline points="3 6 5 6 21 6"/>
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
          </svg>
        </button>
      `;
    }

    card.innerHTML = `
      <div class="filter-info-left">
        <span class="filter-title-text" title="${escapeHtml(filter.filterName)}">${escapeHtml(filter.filterName)}</span>
        <span class="filter-kind-pill">${escapeHtml(kindLabel)}</span>
      </div>
      <div class="filter-actions-right">
        ${actionsHtml}
      </div>
    `;

    const checkbox = card.querySelector('.filter-toggle-checkbox');
    checkbox.addEventListener('change', async (e) => {
      const next = e.target.checked;
      try {
        await state.obs.call('SetSourceFilterEnabled', {
          sourceName: target.name,
          filterName: filter.filterName,
          filterEnabled: next,
        });
        filter.filterEnabled = next;
      } catch (err) {
        console.error(err);
        e.target.checked = !next;
      }
    });

    if (state.advancedOptionsEnabled) {
      const btnRename = card.querySelector('.btn-filter-rename');
      if (btnRename) {
        btnRename.addEventListener('click', (e) => {
          e.preventDefault();
          openRenameModal({
            type: 'filter',
            name: filter.filterName,
            sourceName: target.name,
          });
        });
      }

      const btnTrash = card.querySelector('.btn-filter-trash');
      if (btnTrash) {
        btnTrash.addEventListener('click', async (e) => {
          e.preventDefault();
          try {
            await state.obs.call('RemoveSourceFilter', {
              sourceName: target.name,
              filterName: filter.filterName,
            });
            loadFiltersForTarget(target);
          } catch (err) {
            console.error(err);
          }
        });
      }
    }

    el.filtersListContainer.appendChild(card);
  });
}

function openRenameModal(target) {
  activeRenameTarget = target;
  if (target.type === 'scene') {
    el.renameModalTitle.textContent = 'Rename Scene';
  } else if (target.type === 'filter') {
    el.renameModalTitle.textContent = 'Rename Filter';
  } else {
    el.renameModalTitle.textContent = 'Rename Source';
  }
  el.renameItemLabel.textContent = `New name for "${target.name}":`;
  el.inputRenameItem.value = target.name;
  el.modalRenameItem.classList.add('open');
  pushDialogBack('modal-rename-item', closeRenameModal);
  setTimeout(() => {
    el.inputRenameItem.focus();
    el.inputRenameItem.select();
  }, 100);
}

function closeRenameModal() {
  el.modalRenameItem.classList.remove('open');
  activeRenameTarget = null;
  popDialogBack('modal-rename-item');
}

function openCreateSceneModal() {
  el.inputCreateSceneName.value = '';
  el.modalCreateScene.classList.add('open');
  pushDialogBack('modal-create-scene', closeCreateSceneModal);
  setTimeout(() => {
    el.inputCreateSceneName.focus();
  }, 100);
}

function closeCreateSceneModal() {
  el.modalCreateScene.classList.remove('open');
  popDialogBack('modal-create-scene');
}

function openCreateSourceModal() {
  el.inputCreateSourceName.value = '';
  el.modalCreateSource.classList.add('open');
  pushDialogBack('modal-create-source', closeCreateSourceModal);
  setTimeout(() => {
    el.inputCreateSourceName.focus();
  }, 100);
}

function closeCreateSourceModal() {
  el.modalCreateSource.classList.remove('open');
  popDialogBack('modal-create-source');
}

function applyAdvancedOptionsVisibility() {
  if (el.sourcesHeaderBar) {
    el.sourcesHeaderBar.style.display = state.advancedOptionsEnabled ? 'flex' : 'none';
  }
  if (el.btnMenuAddScene) {
    el.btnMenuAddScene.hidden = !state.advancedOptionsEnabled;
  }
  renderTopSceneButtons();
  if (state.sceneItems && state.sceneItems.length > 0) {
    renderSourcesList(state.selectedCategoryScene, state.sceneItems);
  }
  if (activeFiltersTarget) {
    loadFiltersForTarget(activeFiltersTarget);
  }
}

function openDeleteModal(target) {
  activeDeleteTarget = target;
  el.confirmDeleteTitle.textContent =
    target.type === 'scene' ? 'Delete Scene' : 'Remove Source';
  if (target.type === 'scene') {
    el.confirmDeleteDesc.textContent = `Are you sure you want to delete scene "${target.name}"? This removes the scene and its sources from OBS Studio.`;
  } else {
    el.confirmDeleteDesc.textContent = `Are you sure you want to remove "${target.name}" from scene "${target.sceneName}"?`;
  }
  el.modalConfirmDelete.classList.add('open');
  pushDialogBack('modal-confirm-delete', closeDeleteModal);
}

function closeDeleteModal() {
  el.modalConfirmDelete.classList.remove('open');
  activeDeleteTarget = null;
  popDialogBack('modal-confirm-delete');
}

function syncStudioModeCheckbox() {
  el.checkboxStudio.classList.toggle('checked', state.studioMode);
  el.btnTriggerTransition.classList.toggle('show', state.studioMode);
}

// 2. Render Top Scene Buttons Grid (4 Columns, with visibility filter)
// OBS WebSocket v5 returns scenes array from bottom to top.
// We reverse the array to match OBS Studio's top-to-bottom dock order 1:1.
function renderTopSceneButtons() {
  const visibleScenes = state.scenes
    .slice()
    .reverse()
    .filter((s) => !state.hiddenSceneButtons.has(s.sceneName));

  const existingByName = new Map();
  Array.from(el.scenesGridTop.children).forEach((child) => {
    const name = child.dataset?.sceneName;
    if (name !== undefined) {
      existingByName.set(name, child);
    }
  });

  const keepNames = new Set();

  visibleScenes.forEach((scene, index) => {
    keepNames.add(scene.sceneName);
    const isProgram = scene.sceneName === state.currentProgramScene;
    const isPreview =
      state.clientStudioModeControls &&
      state.studioMode &&
      scene.sceneName === state.currentPreviewScene &&
      !isProgram;

    let btn = existingByName.get(scene.sceneName);
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'scene-block-btn';
      btn.dataset.sceneName = scene.sceneName;
      btn.textContent = scene.sceneName;

      // Attach right-click and long-press context menu (rename, filters, delete, new)
      attachLongPressAndContextMenu(btn, (x, y) => {
        openSceneContextMenu(x, y, btn.dataset.sceneName);
      });

      btn.addEventListener('click', async (e) => {
        e.preventDefault();
        const targetScene = btn.dataset.sceneName;
        try {
          if (state.clientStudioModeControls && state.studioMode) {
            await state.obs.call('SetCurrentPreviewScene', { sceneName: targetScene });
            state.currentPreviewScene = targetScene;
          } else {
            // Direct Program output switch (no preview monitoring on client)
            await state.obs.call('SetCurrentProgramScene', { sceneName: targetScene });
            state.currentProgramScene = targetScene;
          }
          // Do not force-track current scene in individual scene tabs
          renderTopSceneButtons();
          renderCategoryGrid();

          if (state.selectedCategoryScene === '__CURRENT__') {
            loadSourcesForScene('__CURRENT__');
          }
        } catch (err) {
          console.error(err);
        }
      });
    }

    btn.classList.toggle('active-program', isProgram);
    btn.classList.toggle('active-preview', isPreview);

    if (el.scenesGridTop.children[index] !== btn) {
      el.scenesGridTop.insertBefore(btn, el.scenesGridTop.children[index] || null);
    }
  });

  Array.from(el.scenesGridTop.children).forEach((child) => {
    const name = child.dataset?.sceneName;
    if (name === undefined || !keepNames.has(name)) {
      child.remove();
    }
  });
}

function getCurrentTargetScene() {
  if (state.clientStudioModeControls && state.studioMode) {
    return state.currentPreviewScene || state.currentProgramScene;
  }
  return state.currentProgramScene;
}

// 4. Render Category / Scene Text Tabs (with dynamic "Current" tab as the last tab and organic flow)
// OBS WebSocket v5 returns scenes array from bottom to top.
// We reverse the array to match OBS Studio's top-to-bottom dock order 1:1.
function renderCategoryGrid() {
  // 1. Individual Pinned Scene Tabs (matching OBS Studio GUI scene order)
  const visibleTabs = state.scenes
    .slice()
    .reverse()
    .filter((s) => !state.hiddenSceneTabs.has(s.sceneName));

  if (!state.showCurrentSceneTab && state.selectedCategoryScene === '__CURRENT__' && visibleTabs.length > 0) {
    state.selectedCategoryScene = visibleTabs[0].sceneName;
  }

  const desiredTabs = visibleTabs.map((scene) => scene.sceneName);
  if (state.showCurrentSceneTab) {
    desiredTabs.push('__CURRENT__');
  }

  const existingByKey = new Map();
  Array.from(el.categoryTextGrid.children).forEach((child) => {
    const key = child.dataset?.sceneTab;
    if (key !== undefined) {
      existingByKey.set(key, child);
    }
  });

  const keepKeys = new Set(desiredTabs);
  const currentTarget = getCurrentTargetScene();

  desiredTabs.forEach((tabKey, index) => {
    const isCurrentTab = tabKey === '__CURRENT__';
    const isSelected = state.selectedCategoryScene === tabKey;

    let btn = existingByKey.get(tabKey);
    if (!btn) {
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'category-text-btn';
      btn.dataset.sceneTab = tabKey;

      if (!isCurrentTab) {
        btn.textContent = tabKey;
      }

      // Attach right-click and long-press context menu
      attachLongPressAndContextMenu(btn, (x, y) => {
        const key = btn.dataset.sceneTab;
        const target = key === '__CURRENT__' ? getCurrentTargetScene() : key;
        if (target) {
          openSceneContextMenu(x, y, target);
        }
      });

      btn.addEventListener('click', (e) => {
        e.preventDefault();
        const key = btn.dataset.sceneTab;
        state.selectedCategoryScene = key;
        renderCategoryGrid();
        loadSourcesForScene(key);
      });
    }

    btn.classList.toggle('selected', isSelected);

    if (isCurrentTab) {
      const targetStr = currentTarget || '';
      if (btn.dataset.renderedTarget !== targetStr) {
        btn.dataset.renderedTarget = targetStr;
        btn.innerHTML = targetStr
          ? `Current <span class="tab-scene-hint">(${escapeHtml(targetStr)})</span>`
          : `Current`;
        btn.title = `Current Program/Preview Output: ${targetStr || 'None'}`;
      }
    }

    if (el.categoryTextGrid.children[index] !== btn) {
      el.categoryTextGrid.insertBefore(btn, el.categoryTextGrid.children[index] || null);
    }
  });

  Array.from(el.categoryTextGrid.children).forEach((child) => {
    const key = child.dataset?.sceneTab;
    if (key === undefined || !keepKeys.has(key)) {
      child.remove();
    }
  });
}

// 5. Load and Render Sources in Pure Black List
// In-memory LRU cache for source thumbnails (max 80 entries): sourceName -> { dataUrl, isError, timestamp }
const THUMB_CACHE_MAX_ENTRIES = 80;
const thumbnailCache = new Map();
// Persistent last-good-frame localStorage cache for video & camera sources (tiny 96px JPEGs)
const SOURCE_THUMBS_STORAGE_KEY = 'obs_blade_source_thumbs_v1';
const SOURCE_THUMBS_MAX_ENTRIES = 60;
const sessionFallbackRefreshed = new Set();
const pendingFallbackThumbFetches = new Map();
const pendingVisibilityRefreshTimers = new Map();
const pendingEyeTimers = new Map(); // sceneItemId -> timeoutId
let blackDetectCanvas = null;
// Cache of uncropped base source dimensions: sourceName -> { origW, origH }
const sourceBaseSizeCache = new Map();

// In-memory mirror + debounced localStorage flush to avoid synchronous JSON churn
let persistedThumbsMemoryCache = null;
let persistedThumbsFlushTimer = null;

// Concurrency limiter for thumbnail GetSourceScreenshot bursts (max 3 in flight)
const SCREENSHOT_MAX_CONCURRENT = 3;
let screenshotActiveCount = 0;
const screenshotQueue = [];

function runScreenshotQueued(taskFn) {
  return new Promise((resolve, reject) => {
    const startNext = () => {
      screenshotActiveCount++;
      Promise.resolve()
        .then(taskFn)
        .then(resolve, reject)
        .finally(() => {
          screenshotActiveCount = Math.max(0, screenshotActiveCount - 1);
          if (screenshotQueue.length > 0) {
            const next = screenshotQueue.shift();
            next();
          }
        });
    };
    if (screenshotActiveCount < SCREENSHOT_MAX_CONCURRENT) {
      startNext();
    } else {
      screenshotQueue.push(startNext);
    }
  });
}

function setThumbnailCacheEntry(sourceName, entry) {
  if (!sourceName) return;
  if (thumbnailCache.has(sourceName)) {
    thumbnailCache.delete(sourceName);
  }
  thumbnailCache.set(sourceName, entry);
  while (thumbnailCache.size > THUMB_CACHE_MAX_ENTRIES) {
    const oldestKey = thumbnailCache.keys().next().value;
    if (oldestKey === undefined) break;
    thumbnailCache.delete(oldestKey);
  }
}

function readPersistedSourceThumbs() {
  if (persistedThumbsMemoryCache !== null) {
    return persistedThumbsMemoryCache;
  }
  try {
    const raw = localStorage.getItem(SOURCE_THUMBS_STORAGE_KEY);
    if (!raw) {
      persistedThumbsMemoryCache = {};
      return persistedThumbsMemoryCache;
    }
    const parsed = JSON.parse(raw);
    persistedThumbsMemoryCache = parsed && typeof parsed === 'object' ? parsed : {};
    return persistedThumbsMemoryCache;
  } catch (_) {
    persistedThumbsMemoryCache = {};
    return persistedThumbsMemoryCache;
  }
}

let persistedThumbsIdleHandle = null;

function cancelScheduledPersistedThumbsFlush() {
  if (persistedThumbsFlushTimer) {
    clearTimeout(persistedThumbsFlushTimer);
    persistedThumbsFlushTimer = null;
  }
  if (persistedThumbsIdleHandle !== null) {
    if (typeof window.cancelIdleCallback === 'function') {
      window.cancelIdleCallback(persistedThumbsIdleHandle);
    }
    persistedThumbsIdleHandle = null;
  }
}

function flushPersistedSourceThumbsNow() {
  cancelScheduledPersistedThumbsFlush();
  if (!persistedThumbsMemoryCache) return;
  try {
    const entries = Object.entries(persistedThumbsMemoryCache).sort(
      (a, b) => (b[1]?.ts || 0) - (a[1]?.ts || 0)
    );
    const trimmed = Object.fromEntries(entries.slice(0, SOURCE_THUMBS_MAX_ENTRIES));
    persistedThumbsMemoryCache = trimmed;
    localStorage.setItem(SOURCE_THUMBS_STORAGE_KEY, JSON.stringify(trimmed));
  } catch (_) {}
}

function schedulePersistedSourceThumbsFlush() {
  if (persistedThumbsFlushTimer || persistedThumbsIdleHandle !== null) return;
  persistedThumbsFlushTimer = setTimeout(() => {
    persistedThumbsFlushTimer = null;
    if (typeof window.requestIdleCallback === 'function') {
      persistedThumbsIdleHandle = window.requestIdleCallback(
        () => {
          persistedThumbsIdleHandle = null;
          flushPersistedSourceThumbsNow();
        },
        { timeout: 2500 }
      );
    } else {
      flushPersistedSourceThumbsNow();
    }
  }, 1200);
}

window.addEventListener('pagehide', flushPersistedSourceThumbsNow);

function clearThumbnailCacheOnly(shouldRefreshScene = true) {
  thumbnailCache.clear();
  sessionFallbackRefreshed.clear();
  pendingFallbackThumbFetches.clear();
  sourceBaseSizeCache.clear();
  cancelScheduledPersistedThumbsFlush();
  persistedThumbsMemoryCache = null;
  try {
    localStorage.removeItem(SOURCE_THUMBS_STORAGE_KEY);
  } catch (_) {}

  if (shouldRefreshScene && state.obsStatus === 'connected') {
    const target =
      state.selectedCategoryScene === '__CURRENT__'
        ? getCurrentTargetScene()
        : state.selectedCategoryScene;
    if (target && Array.isArray(state.sceneItems)) {
      renderSourcesList(target, state.sceneItems);
    }
  }
}

function getPersistedSourceThumb(sourceName) {
  if (!sourceName) return '';
  const all = readPersistedSourceThumbs();
  const rec = all[sourceName];
  return rec && typeof rec.dataUrl === 'string' && rec.dataUrl.startsWith('data:image/') ? rec.dataUrl : '';
}

function savePersistedSourceThumb(sourceName, dataUrl) {
  if (!sourceName || !dataUrl || !dataUrl.startsWith('data:image/')) return;
  const all = readPersistedSourceThumbs();
  all[sourceName] = { dataUrl, ts: Date.now() };
  schedulePersistedSourceThumbsFlush();
}

function deletePersistedSourceThumb(sourceName) {
  if (!sourceName) return;
  const all = readPersistedSourceThumbs();
  if (sourceName in all) {
    delete all[sourceName];
    schedulePersistedSourceThumbsFlush();
  }
}

function getEyeIconInnerSvg(enabled) {
  return enabled
    ? `<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3" fill="currentColor"/>`
    : `<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>`;
}

function getLockIconInnerSvg(locked) {
  return locked
    ? `<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>`
    : `<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 9.9-1"/>`;
}

function clearEyePendingTimer(sceneItemId) {
  const existing = pendingEyeTimers.get(sceneItemId);
  if (existing) {
    clearTimeout(existing);
    pendingEyeTimers.delete(sceneItemId);
  }
}

function findSourceRowByItemId(sceneItemId) {
  if (!el.sourcesListContainer || sceneItemId == null) return null;
  const rows = el.sourcesListContainer.querySelectorAll('.source-item-row-blade');
  const targetId = String(sceneItemId);
  for (const row of rows) {
    if (row.getAttribute('data-scene-item-id') === targetId) return row;
  }
  return null;
}

function updateSourceRowEyeInPlace(sceneItemId, enabled) {
  const row = findSourceRowByItemId(sceneItemId);
  if (!row) return false;
  const btnEye = row.querySelector('.btn-blade-eye');
  if (!btnEye) return false;
  btnEye.classList.remove('pending', 'visible', 'hidden');
  btnEye.classList.add(enabled ? 'visible' : 'hidden');
  const svg = btnEye.querySelector('svg');
  if (svg) svg.innerHTML = getEyeIconInnerSvg(enabled);
  return true;
}

function updateSourceRowLockInPlace(sceneItemId, locked) {
  const row = findSourceRowByItemId(sceneItemId);
  if (!row) return false;
  const btnLock = row.querySelector('.btn-blade-lock');
  if (!btnLock) return true; // Lock button only shown when Lock / Unlock Source toggle enabled
  btnLock.classList.toggle('locked', !!locked);
  btnLock.title = locked ? 'Unlock Source' : 'Lock Source';
  const svg = btnLock.querySelector('svg');
  if (svg) svg.innerHTML = getLockIconInnerSvg(locked);
  return true;
}

const sourceFilterCountCache = new Map();
const pendingSourceFilterChecks = new Set();

function isLivePtzFilter(filter) {
  if (!filter || !filter.filterName) return false;
  return (
    filter.filterName === LIVE_PTZ_FILTER_NAME ||
    LEGACY_PTZ_FILTER_NAMES.includes(filter.filterName)
  );
}

function summarizeSourceFilterBadges(filters) {
  let nonPtzFilterCount = 0;
  let hasActivePtz = false;
  if (Array.isArray(filters)) {
    for (const f of filters) {
      if (isLivePtzFilter(f)) {
        if (f.filterEnabled !== false) {
          hasActivePtz = true;
        }
      } else {
        nonPtzFilterCount++;
      }
    }
  }
  return { nonPtzFilterCount, hasActivePtz };
}

function updateSourceRowFiltersInPlace(sourceName, summary) {
  if (!el.sourcesListContainer || !sourceName) return;
  const filterCount = summary?.nonPtzFilterCount || 0;
  const hasFilters = filterCount > 0;
  const hasActivePtz = !!summary?.hasActivePtz;
  const rows = el.sourcesListContainer.querySelectorAll('.source-item-row-blade');
  rows.forEach((row) => {
    if (row.getAttribute('data-source-name') !== sourceName) return;
    const btnFilters = row.querySelector('.btn-blade-filters');
    if (btnFilters) {
      btnFilters.classList.toggle('has-filters', hasFilters);
      btnFilters.classList.toggle('no-filters', !hasFilters);
      const label = hasFilters
        ? `Filters (${filterCount})`
        : 'Filters (None)';
      btnFilters.title = label;
      btnFilters.setAttribute('aria-label', label);
    }
    const btnPtz = row.querySelector('.btn-blade-ptz');
    if (btnPtz) {
      btnPtz.classList.toggle('ptz-active', hasActivePtz);
      btnPtz.classList.toggle('ptz-inactive', !hasActivePtz);
      const ptzLabel = hasActivePtz
        ? 'Pan & Zoom (PTZ Active)'
        : 'Pan & Zoom (PTZ)';
      btnPtz.title = ptzLabel;
      btnPtz.setAttribute('aria-label', ptzLabel);
    }
  });
}

async function refreshSourceFilterBadge(sourceName, force = false) {
  if (!sourceName || state.obsStatus !== 'connected') return;
  if (!force && sourceFilterCountCache.has(sourceName)) {
    updateSourceRowFiltersInPlace(sourceName, sourceFilterCountCache.get(sourceName));
    return;
  }
  if (pendingSourceFilterChecks.has(sourceName)) return;
  pendingSourceFilterChecks.add(sourceName);
  try {
    const res = await state.obs.call('GetSourceFilterList', { sourceName });
    const summary = summarizeSourceFilterBadges(res?.filters);
    sourceFilterCountCache.set(sourceName, summary);
    updateSourceRowFiltersInPlace(sourceName, summary);
  } catch (_) {
    const emptySummary = { nonPtzFilterCount: 0, hasActivePtz: false };
    sourceFilterCountCache.set(sourceName, emptySummary);
    updateSourceRowFiltersInPlace(sourceName, emptySummary);
  } finally {
    pendingSourceFilterChecks.delete(sourceName);
  }
}

async function requestToggleSceneItemVisibility(sceneName, item) {
  if (!item || item.sceneItemId == null) return;
  const itemId = item.sceneItemId;
  const row = findSourceRowByItemId(itemId);
  const btnEye = row ? row.querySelector('.btn-blade-eye') : null;

  clearEyePendingTimer(itemId);
  if (btnEye) btnEye.classList.add('pending');

  // If OBS does not confirm with SceneItemEnableStateChanged within 1.5s, resync entire scene
  const fallbackTimer = setTimeout(() => {
    pendingEyeTimers.delete(itemId);
    if (btnEye) btnEye.classList.remove('pending');
    loadSourcesForScene(state.selectedCategoryScene);
  }, 1500);
  pendingEyeTimers.set(itemId, fallbackTimer);

  try {
    const next = !item.sceneItemEnabled;
    await state.obs.call('SetSceneItemEnabled', {
      sceneName,
      sceneItemId: itemId,
      sceneItemEnabled: next,
    });
  } catch (err) {
    console.error('[Toggle Visibility Error]', err);
    clearEyePendingTimer(itemId);
    if (btnEye) btnEye.classList.remove('pending');
    loadSourcesForScene(state.selectedCategoryScene);
  }
}

async function toggleSceneItemLock(sceneName, item) {
  if (!item || item.sceneItemId == null) return;
  try {
    const nextLocked = !item.sceneItemLocked;
    await state.obs.call('SetSceneItemLocked', {
      sceneName,
      sceneItemId: item.sceneItemId,
      sceneItemLocked: nextLocked,
    });
    item.sceneItemLocked = nextLocked;
    updateSourceRowLockInPlace(item.sceneItemId, nextLocked);
  } catch (err) {
    console.error('[Toggle Lock Error]', err);
  }
}

async function reorderSceneItemByDelta(sceneName, item, delta) {
  if (!item || item.sceneItemId == null || !Array.isArray(state.sceneItems)) return;
  const currentIdx = state.sceneItems.findIndex((i) => i.sceneItemId === item.sceneItemId);
  if (currentIdx === -1) return;
  const targetIdx = Math.max(0, Math.min(state.sceneItems.length - 1, currentIdx + delta));
  if (targetIdx === currentIdx) return;
  try {
    await state.obs.call('SetSceneItemIndex', {
      sceneName,
      sceneItemId: item.sceneItemId,
      sceneItemIndex: targetIdx,
    });
    await loadSourcesForScene(state.selectedCategoryScene);
  } catch (err) {
    console.error('[Reorder Source Error]', err);
  }
}

async function downscaleDataUrlToThumb(dataUrl, maxWidth = 96) {
  if (!dataUrl || dataUrl.startsWith('data:image/svg')) return dataUrl;
  try {
    const img = await loadImageElement(dataUrl);
    const natW = img.naturalWidth || 0;
    const natH = img.naturalHeight || 0;
    if (!natW || !natH) return dataUrl;
    if (natW <= maxWidth && dataUrl.length <= 16000) return dataUrl;
    const scale = Math.min(1, maxWidth / natW);
    const w = Math.max(1, Math.round(natW * scale));
    const h = Math.max(1, Math.round(natH * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return dataUrl;
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/jpeg', 0.8);
  } catch (_) {
    return dataUrl;
  }
}

async function isImageDataMostlyBlack(dataUrl) {
  if (!dataUrl || dataUrl.startsWith('data:image/svg')) return false;
  try {
    const img = await loadImageElement(dataUrl);
    const natW = img.naturalWidth || 0;
    const natH = img.naturalHeight || 0;
    if (!natW || !natH) return true;
    if (!blackDetectCanvas) {
      blackDetectCanvas = document.createElement('canvas');
      blackDetectCanvas.width = 24;
      blackDetectCanvas.height = 24;
    }
    const ctx = blackDetectCanvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return false;
    ctx.clearRect(0, 0, 24, 24);
    ctx.drawImage(img, 0, 0, 24, 24);
    const data = ctx.getImageData(0, 0, 24, 24).data;
    let maxLuma = 0;
    let sumLuma = 0;
    const pixelCount = 24 * 24;
    for (let i = 0; i < data.length; i += 4) {
      const luma = Math.max(data[i], data[i + 1], data[i + 2]);
      if (luma > maxLuma) maxLuma = luma;
      sumLuma += luma;
    }
    const avgLuma = sumLuma / pixelCount;
    return maxLuma <= 18 && avgLuma <= 8;
  } catch (_) {
    return false;
  }
}

function blobToThumbDataUrl(blob, maxWidth = 96) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const raw = typeof reader.result === 'string' ? reader.result : '';
        if (!raw) return resolve('');
        const small = await downscaleDataUrlToThumb(raw, maxWidth);
        resolve(small);
      } catch (err) {
        reject(err);
      }
    };
    reader.onerror = () => reject(new Error('Failed to read thumbnail blob'));
    reader.readAsDataURL(blob);
  });
}

function captureBrowserVideoThumbnail(filePath, maxWidth = 96, maxHeight = 0) {
  return new Promise((resolve) => {
    if (!filePath || typeof filePath !== 'string') return resolve('');
    const video = document.createElement('video');
    video.muted = true;
    video.playsInline = true;
    video.preload = 'metadata';
    video.crossOrigin = 'anonymous';

    let settled = false;
    const cleanup = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onseeked = null;
      video.onerror = null;
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch (_) {}
      resolve(result || '');
    };

    const timer = setTimeout(() => cleanup(''), 5500);

    video.onloadedmetadata = () => {
      try {
        const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
        const seekTo = dur > 0 ? Math.min(1, dur * 0.1) : 0;
        if (seekTo > 0.05) {
          video.currentTime = seekTo;
        } else {
          video.currentTime = 0;
        }
      } catch (_) {
        cleanup('');
      }
    };

    video.onseeked = () => {
      try {
        const vw = video.videoWidth || 0;
        const vh = video.videoHeight || 0;
        if (!vw || !vh) return cleanup('');
        let scale = Math.min(1, maxWidth / vw);
        if (maxHeight > 0) {
          scale = Math.min(scale, maxHeight / vh);
        }
        const w = Math.max(1, Math.round(vw * scale));
        const h = Math.max(1, Math.round(vh * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return cleanup('');
        ctx.drawImage(video, 0, 0, w, h);
        cleanup(canvas.toDataURL('image/jpeg', maxWidth > 200 ? 0.85 : 0.8));
      } catch (_) {
        cleanup('');
      }
    };

    video.onerror = () => cleanup('');

    let url = getFileServerApiUrl(`/api/fs/preview?path=${encodeURIComponent(filePath)}`);
    const pw = getFileServerPassword();
    if (pw) url += `&password=${encodeURIComponent(pw)}`;
    video.src = url;
  });
}

function splitGstreamerPipelineSegments(pipeline) {
  const segments = [];
  let current = '';
  let quote = '';
  for (let i = 0; i < pipeline.length; i++) {
    const ch = pipeline[i];
    if (quote) {
      current += ch;
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === '!') {
      segments.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim()) segments.push(current.trim());
  return segments;
}

function readGstreamerAttr(segment, attrName) {
  const re = new RegExp(`(?:^|\\s)${attrName}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s]+))`, 'i');
  const m = segment.match(re);
  if (!m) return '';
  return (m[1] ?? m[2] ?? m[3] ?? '').trim();
}

function extractMediaTargetFromGstreamerPipeline(pipeline) {
  if (typeof pipeline !== 'string' || !pipeline.trim()) return { rtspUrl: '', localFile: '' };
  const isRtsp = (v) => typeof v === 'string' && /^rtsps?:\/\//i.test(v.trim());
  const segments = splitGstreamerPipelineSegments(pipeline);

  for (const seg of segments) {
    const firstToken = (seg.split(/\s+/)[0] || '').toLowerCase();
    if (firstToken === 'rtspsrc') {
      const loc = readGstreamerAttr(seg, 'location') || readGstreamerAttr(seg, 'uri');
      if (isRtsp(loc)) {
        const userId = readGstreamerAttr(seg, 'user-id');
        const userPw = readGstreamerAttr(seg, 'user-pw');
        if (userId) {
          try {
            const parsed = new URL(loc);
            if (!parsed.username) {
              parsed.username = userId;
              if (userPw) parsed.password = userPw;
              return { rtspUrl: parsed.toString(), localFile: '' };
            }
          } catch (_) {}
        }
        return { rtspUrl: loc, localFile: '' };
      }
    } else if (firstToken === 'uridecodebin' || firstToken === 'uridecodebin3' || firstToken === 'playbin') {
      const uri = readGstreamerAttr(seg, 'uri');
      if (isRtsp(uri)) return { rtspUrl: uri, localFile: '' };
      if (/^file:\/\//i.test(uri)) {
        try {
          let filePath = decodeURIComponent(new URL(uri).pathname);
          if (/^\/[a-zA-Z]:\//.test(filePath)) filePath = filePath.slice(1);
          if (filePath) return { rtspUrl: '', localFile: filePath };
        } catch (_) {}
      }
    } else if (firstToken === 'filesrc') {
      const loc = readGstreamerAttr(seg, 'location');
      if (loc) return { rtspUrl: '', localFile: loc };
    }
  }

  const anyLoc = readGstreamerAttr(pipeline, 'location') || readGstreamerAttr(pipeline, 'uri');
  if (isRtsp(anyLoc)) return { rtspUrl: anyLoc, localFile: '' };
  const bareRtsp = pipeline.match(/\brtsps?:\/\/[^\s"'!]+/i);
  if (bareRtsp) return { rtspUrl: bareRtsp[0].trim(), localFile: '' };

  return { rtspUrl: '', localFile: '' };
}

function extractMediaTargetFromObsSettings(settings) {
  if (!settings || typeof settings !== 'object') return { rtspUrl: '', localFile: '' };
  const isRtsp = (v) => typeof v === 'string' && /^rtsps?:\/\//i.test(v.trim());

  if (settings.is_local_file === false && isRtsp(settings.input)) {
    return { rtspUrl: settings.input.trim(), localFile: '' };
  }
  if (isRtsp(settings.input)) {
    return { rtspUrl: settings.input.trim(), localFile: '' };
  }
  if (typeof settings.pipeline === 'string' && settings.pipeline.trim()) {
    const gstTarget = extractMediaTargetFromGstreamerPipeline(settings.pipeline);
    if (gstTarget.rtspUrl || gstTarget.localFile) return gstTarget;
  }
  if (settings.override_internal_pipeline && typeof settings.internal_pipeline === 'string' && settings.internal_pipeline.trim()) {
    const gstInternalTarget = extractMediaTargetFromGstreamerPipeline(settings.internal_pipeline);
    if (gstInternalTarget.rtspUrl || gstInternalTarget.localFile) return gstInternalTarget;
  }
  if (Array.isArray(settings.playlist)) {
    for (const entry of settings.playlist) {
      const val = typeof entry?.value === 'string' ? entry.value.trim() : '';
      if (isRtsp(val)) return { rtspUrl: val, localFile: '' };
      if (val) return { rtspUrl: '', localFile: val };
    }
  }
  if (Array.isArray(settings.files)) {
    for (const entry of settings.files) {
      const val = typeof entry?.value === 'string' ? entry.value.trim() : '';
      if (val && /\.[a-z0-9]{2,5}$/i.test(val)) return { rtspUrl: '', localFile: val };
    }
  }
  const localFile =
    (typeof settings.local_file === 'string' && settings.local_file.trim()) ||
    (typeof settings.file === 'string' && settings.file.trim()) ||
    '';
  return { rtspUrl: '', localFile };
}

function isLocalImageFilePath(filePath) {
  return typeof filePath === 'string' && /\.(png|jpe?g|gif|webp|svg|bmp|ico|tiff?|jfif|avif)$/i.test(filePath.trim());
}

function isServerThumbImagePath(filePath) {
  return typeof filePath === 'string' && /\.(png|jpe?g|gif|webp|bmp|tiff?|jfif|avif)$/i.test(filePath.trim());
}

function fetchFallbackVideoOrRtspThumbnail(sourceName) {
  if (!sourceName) return Promise.resolve('');
  if (pendingFallbackThumbFetches.has(sourceName)) {
    return pendingFallbackThumbFetches.get(sourceName);
  }

  const job = (async () => {
    try {
      const settingsRes = await state.obs.call('GetInputSettings', { inputName: sourceName });
      const { rtspUrl, localFile } = extractMediaTargetFromObsSettings(settingsRes?.inputSettings);
      const filePw = getFileServerPassword();
      const headers = filePw ? { Authorization: `Bearer ${filePw}` } : {};

      if (rtspUrl) {
        if (!fileServerFfmpegAvailable) return '';
        const res = await fetch(getFileServerApiUrl('/api/fs/thumbnail'), {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: rtspUrl, width: 160, dual: true }),
        });
        if (!res.ok) return '';
        const blob = await res.blob();
        return await blobToThumbDataUrl(blob, 96);
      }

      if (localFile) {
        const isImgFile = isLocalImageFilePath(localFile);
        const canUseFfmpegThumb = fileServerFfmpegAvailable && (!isImgFile || isServerThumbImagePath(localFile));
        if (canUseFfmpegThumb) {
          const res = await fetch(
            getFileServerApiUrl(`/api/fs/thumbnail?path=${encodeURIComponent(localFile)}&w=160&dual=1`),
            { headers }
          );
          if (res.ok) {
            const blob = await res.blob();
            const thumb = await blobToThumbDataUrl(blob, 96);
            if (thumb) return thumb;
          }
        }
        if (isImgFile) {
          const res = await fetch(
            getFileServerApiUrl(`/api/fs/preview?path=${encodeURIComponent(localFile)}`),
            { headers }
          );
          if (res.ok) {
            const blob = await res.blob();
            const thumb = await blobToThumbDataUrl(blob, 96);
            if (thumb) return thumb;
          }
          return '';
        }
        return await captureBrowserVideoThumbnail(localFile);
      }
      return '';
    } catch (_) {
      return '';
    }
  })().finally(() => {
    pendingFallbackThumbFetches.delete(sourceName);
  });

  pendingFallbackThumbFetches.set(sourceName, job);
  return job;
}

async function fetchFallbackFullPreview(sourceName) {
  if (!sourceName) return null;
  try {
    const settingsRes = await state.obs.call('GetInputSettings', { inputName: sourceName });
    const { rtspUrl, localFile } = extractMediaTargetFromObsSettings(settingsRes?.inputSettings);
    const filePw = getFileServerPassword();
    const headers = filePw ? { Authorization: `Bearer ${filePw}` } : {};

    if (rtspUrl) {
      if (!fileServerFfmpegAvailable) return null;
      const res = await fetch(getFileServerApiUrl('/api/fs/thumbnail'), {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: rtspUrl, mode: 'preview' }),
      });
      if (!res.ok) return null;
      const blob = await res.blob();
      if (!blob || !blob.size) return null;
      return { url: URL.createObjectURL(blob), isObjectUrl: true, sourceKind: 'rtsp', blob };
    }

    if (localFile) {
      const isImgFile = isLocalImageFilePath(localFile);
      const canUseFfmpegPreview = fileServerFfmpegAvailable && (!isImgFile || isServerThumbImagePath(localFile));
      if (canUseFfmpegPreview) {
        const res = await fetch(
          getFileServerApiUrl(`/api/fs/thumbnail?path=${encodeURIComponent(localFile)}&mode=preview`),
          { headers }
        );
        if (res.ok) {
          const blob = await res.blob();
          if (blob && blob.size) {
            return { url: URL.createObjectURL(blob), isObjectUrl: true, sourceKind: isImgFile ? 'image' : 'video', blob };
          }
        }
      }
      if (isImgFile) {
        const res = await fetch(
          getFileServerApiUrl(`/api/fs/preview?path=${encodeURIComponent(localFile)}`),
          { headers }
        );
        if (res.ok) {
          const blob = await res.blob();
          if (blob && blob.size) {
            return { url: URL.createObjectURL(blob), isObjectUrl: true, sourceKind: 'image', blob };
          }
        }
        return null;
      }
      const dataUrl = await captureBrowserVideoThumbnail(localFile, 1280, 720);
      if (dataUrl) {
        return { url: dataUrl, isObjectUrl: false, sourceKind: 'video', blob: null };
      }
    }
    return null;
  } catch (_) {
    return null;
  }
}

function applyThumbToSourceRows(sourceName, dataUrl) {
  if (!sourceName || !dataUrl) return;
  document
    .querySelectorAll(`[data-source-name="${CSS.escape(sourceName)}"] .source-thumb-img`)
    .forEach((imgEl) => {
      imgEl.src = dataUrl;
      imgEl.style.display = 'block';
      const fallbackEl = imgEl.parentElement?.querySelector('.source-type-icon-fallback');
      if (fallbackEl) fallbackEl.style.display = 'none';
    });
}

function scheduleSourceThumbnailRefresh(sourceName, sceneName, sceneItemId, delayMs = 600) {
  if (!sourceName) return;
  thumbnailCache.delete(sourceName);
  const existingTimer = pendingVisibilityRefreshTimers.get(sourceName);
  if (existingTimer) clearTimeout(existingTimer);
  const timer = setTimeout(() => {
    pendingVisibilityRefreshTimers.delete(sourceName);
    if (state.obsStatus !== 'connected') return;
    const item = (state.sceneItems || []).find((i) => i.sourceName === sourceName);
    if (!item || !item.sceneItemEnabled) return;
    const category = getSourceTypeCategory(item);
    document
      .querySelectorAll(`[data-source-name="${CSS.escape(sourceName)}"] .source-thumb-img`)
      .forEach((imgEl) => {
        const fallbackEl = imgEl.parentElement?.querySelector('.source-type-icon-fallback');
        if (fallbackEl) {
          loadSourceThumbnail(sourceName, category, imgEl, fallbackEl, sceneName || getCurrentTargetScene(), sceneItemId ?? item.sceneItemId);
        }
      });
  }, delayMs);
  pendingVisibilityRefreshTimers.set(sourceName, timer);
}

function retryPendingVideoCameraThumbnails() {
  if (!Array.isArray(state.sceneItems)) return;
  const scene = getCurrentTargetScene();
  state.sceneItems.forEach((item) => {
    const category = getSourceTypeCategory(item);
    if (category !== 'video' && category !== 'camera' && category !== 'image') return;
    if (sessionFallbackRefreshed.has(item.sourceName)) return;
    const cached = thumbnailCache.get(item.sourceName);
    if (cached && cached.dataUrl && !cached.isPersisted) return;
    document
      .querySelectorAll(`[data-source-name="${CSS.escape(item.sourceName)}"] .source-thumb-img`)
      .forEach((imgEl) => {
        const fallbackEl = imgEl.parentElement?.querySelector('.source-type-icon-fallback');
        if (fallbackEl) {
          loadSourceThumbnail(item.sourceName, category, imgEl, fallbackEl, scene, item.sceneItemId);
        }
      });
  });
}

function isConnectedToLocalSimulator() {
  try {
    const rawUrl = state.url || '';
    if (!rawUrl) return false;
    const parsed = new URL(rawUrl, location.href);
    return parsed.pathname === '/obs-ws';
  } catch (_) {
    return false;
  }
}

function summarizeSourceCropFilters(filters = []) {
  let totalCropX = 0;
  let totalCropY = 0;
  let hasActiveCropFilter = false;
  let allRelative = true;
  let ptzFilter = null;

  for (const f of filters) {
    if (f.filterName === LIVE_PTZ_FILTER_NAME || (!ptzFilter && LEGACY_PTZ_FILTER_NAMES.includes(f.filterName))) {
      ptzFilter = f;
    }
    if (f.filterKind === 'crop_filter' && f.filterEnabled !== false && f.filterSettings) {
      hasActiveCropFilter = true;
      const s = f.filterSettings;
      if (s.relative === false) {
        allRelative = false;
      } else {
        totalCropX += Math.max(0, Number(s.left || 0)) + Math.max(0, Number(s.right || 0));
        totalCropY += Math.max(0, Number(s.top || 0)) + Math.max(0, Number(s.bottom || 0));
      }
    }
  }

  return { ptzFilter, totalCropX, totalCropY, hasActiveCropFilter, allRelative };
}

function loadImageElement(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

async function trimCroppedObsScreenshot(dataUrl, fracW, fracH, options = {}) {
  const safeFracW = Math.max(0.001, Math.min(1, Number(fracW) || 1));
  const safeFracH = Math.max(0.001, Math.min(1, Number(fracH) || 1));

  if (!dataUrl || dataUrl.startsWith('data:image/svg') || (safeFracW >= 0.998 && safeFracH >= 0.998)) {
    return { dataUrl, wasTrimmed: false, natW: 0, natH: 0 };
  }

  try {
    const img = await loadImageElement(dataUrl);
    const natW = img.naturalWidth || 0;
    const natH = img.naturalHeight || 0;
    if (!natW || !natH) {
      return { dataUrl, wasTrimmed: false, natW: 0, natH: 0 };
    }

    const natRatio = natW / natH;
    if (
      options.visRatio &&
      options.origRatio &&
      Math.abs(natRatio - options.visRatio) < 0.02 &&
      Math.abs(options.visRatio - options.origRatio) > 0.05
    ) {
      return { dataUrl, wasTrimmed: false, natW, natH };
    }

    const cropW = Math.max(1, Math.min(natW, Math.round(natW * safeFracW)));
    const cropH = Math.max(1, Math.min(natH, Math.round(natH * safeFracH)));
    if (cropW >= natW && cropH >= natH) {
      return { dataUrl, wasTrimmed: false, natW, natH };
    }

    const canvas = document.createElement('canvas');
    canvas.width = natW;
    canvas.height = natH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      return { dataUrl, wasTrimmed: false, natW, natH };
    }

    ctx.clearRect(0, 0, natW, natH);
    ctx.drawImage(img, 0, 0, natW, natH);

    // Confirm outer right/bottom band is black OBS padding before trimming
    let sampleSum = 0;
    let sampleCount = 0;
    const samplePixelMax = (px, py) => {
      const d = ctx.getImageData(px, py, 1, 1).data;
      sampleSum += Math.max(d[0], d[1], d[2]);
      sampleCount++;
    };

    if (natW - cropW >= 2) {
      const sx = Math.min(natW - 1, cropW + Math.floor((natW - cropW) / 2));
      for (let k = 0; k < 6; k++) {
        const sy = Math.min(cropH - 1, Math.floor(((k + 0.5) / 6) * cropH));
        samplePixelMax(sx, Math.max(0, sy));
      }
    }
    if (natH - cropH >= 2) {
      const sy = Math.min(natH - 1, cropH + Math.floor((natH - cropH) / 2));
      for (let k = 0; k < 6; k++) {
        const sx = Math.min(cropW - 1, Math.floor(((k + 0.5) / 6) * cropW));
        samplePixelMax(Math.max(0, sx), sy);
      }
    }

    const avgOuterMax = sampleCount > 0 ? sampleSum / sampleCount : 255;
    if (avgOuterMax > 24) {
      return { dataUrl, wasTrimmed: false, natW, natH };
    }

    canvas.width = cropW;
    canvas.height = cropH;
    ctx.clearRect(0, 0, cropW, cropH);
    ctx.drawImage(img, 0, 0, cropW, cropH, 0, 0, cropW, cropH);

    const trimmedDataUrl = canvas.toDataURL('image/jpeg', 0.92);
    return { dataUrl: trimmedDataUrl, wasTrimmed: true, natW: cropW, natH: cropH };
  } catch (_) {
    return { dataUrl, wasTrimmed: false, natW: 0, natH: 0 };
  }
}

async function fetchCroppedSourceScreenshot(sourceName, imageWidth, options = {}) {
  const isSim = isConnectedToLocalSimulator();
  let resolvedScene = options.sceneName || null;
  let resolvedItemId = options.sceneItemId ?? null;

  if (!options.isScene && resolvedItemId == null && Array.isArray(state.sceneItems)) {
    const match = state.sceneItems.find((i) => i.sourceName === sourceName);
    if (match) {
      resolvedItemId = match.sceneItemId;
      if (!resolvedScene || resolvedScene === '__CURRENT__') {
        resolvedScene = getCurrentTargetScene();
      }
    }
  } else if (resolvedScene === '__CURRENT__') {
    resolvedScene = getCurrentTargetScene();
  }

  const cachedBase = sourceBaseSizeCache.get(sourceName);
  const needTransform =
    !isSim &&
    !options.isScene &&
    resolvedScene &&
    resolvedItemId != null &&
    (!options.reuseCachedBaseSize || !cachedBase);

  const [shotRes, filterRes, transRes] = await Promise.all([
    state.obs.call('GetSourceScreenshot', { sourceName, imageFormat: 'jpg', imageWidth }),
    isSim ? Promise.resolve(null) : state.obs.call('GetSourceFilterList', { sourceName }).catch(() => null),
    needTransform
      ? state.obs.call('GetSceneItemTransform', { sceneName: resolvedScene, sceneItemId: resolvedItemId }).catch(() => null)
      : Promise.resolve(null),
  ]);

  if (!shotRes || !shotRes.imageData) {
    return null;
  }

  if (isSim) {
    return { dataUrl: shotRes.imageData, wasTrimmed: false };
  }

  const filters = filterRes?.filters || [];
  const { totalCropX, totalCropY, hasActiveCropFilter, allRelative } = summarizeSourceCropFilters(filters);
  const trans = transRes?.sceneItemTransform || null;

  if (!hasActiveCropFilter) {
    if (trans && trans.sourceWidth > 0 && trans.sourceHeight > 0) {
      sourceBaseSizeCache.set(sourceName, {
        origW: Number(trans.sourceWidth),
        origH: Number(trans.sourceHeight),
      });
    }
    return { dataUrl: shotRes.imageData, wasTrimmed: false };
  }

  let origW = cachedBase?.origW || null;
  let origH = cachedBase?.origH || null;
  let visW = null;
  let visH = null;

  if (trans && trans.sourceWidth != null && trans.sourceHeight != null) {
    visW = Math.max(1, Number(trans.sourceWidth));
    visH = Math.max(1, Number(trans.sourceHeight));
    if (allRelative) {
      origW = Math.max(visW, visW + totalCropX);
      origH = Math.max(visH, visH + totalCropY);
      sourceBaseSizeCache.set(sourceName, { origW, origH });
    }
  } else if (origW && origH && allRelative) {
    visW = Math.max(1, origW - totalCropX);
    visH = Math.max(1, origH - totalCropY);
  }

  if (origW && origH && visW && visH && (visW < origW || visH < origH)) {
    const trimmed = await trimCroppedObsScreenshot(
      shotRes.imageData,
      visW / origW,
      visH / origH,
      { origRatio: origW / origH, visRatio: visW / visH }
    );
    return { dataUrl: trimmed.dataUrl, wasTrimmed: trimmed.wasTrimmed };
  }

  return { dataUrl: shotRes.imageData, wasTrimmed: false };
}

/**
 * Determine high-level source category for type-specific fallback icons
 */
function getSourceTypeCategory(item) {
  const kind = (item?.inputKind || '').toLowerCase();
  const name = (item?.sourceName || '').toLowerCase();

  if (
    kind.includes('image') ||
    /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(name) ||
    name.includes('slide') ||
    name.includes('banner') ||
    name.includes('logo') ||
    name.includes('graphic')
  ) {
    return 'image';
  }

  if (
    kind.includes('ffmpeg') ||
    kind.includes('vlc') ||
    kind.includes('media') ||
    /\.(mp4|mkv|mov|webm|avi|flv)$/i.test(name) ||
    name.includes('video') ||
    name.includes('countdown') ||
    name.includes('clip')
  ) {
    return 'video';
  }

  if (
    kind.includes('dshow') ||
    kind.includes('v4l2') ||
    kind.includes('av_capture') ||
    kind === 'gstreamer-source' ||
    kind === 'gstreamer-source-video' ||
    name.includes('cam') ||
    name.includes('camera') ||
    name.includes('webcam')
  ) {
    return 'camera';
  }

  if (
    kind.includes('audio') ||
    kind.includes('wasapi') ||
    kind.includes('pulse') ||
    kind.includes('alsa') ||
    kind.includes('coreaudio') ||
    name.includes('mic') ||
    name.includes('audio') ||
    name.includes('bgm') ||
    name.includes('sound') ||
    name.includes('music')
  ) {
    return 'audio';
  }

  if (
    kind.includes('browser') ||
    name.includes('browser') ||
    name.includes('web') ||
    name.includes('url')
  ) {
    return 'browser';
  }

  if (
    kind.includes('text') ||
    name.includes('text') ||
    name.includes('lyrics') ||
    name.includes('title') ||
    name.includes('lowerthird') ||
    name.includes('credits')
  ) {
    return 'text';
  }

  if (
    kind.includes('monitor') ||
    kind.includes('window') ||
    kind.includes('game') ||
    name.includes('screen') ||
    name.includes('display') ||
    name.includes('desktop')
  ) {
    return 'screen';
  }

  return 'generic';
}

/**
 * Clean SVG outline icons for each source category
 */
function getTypeIconSvg(category) {
  switch (category) {
    case 'image':
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="3" y="3" width="18" height="18" rx="2" ry="2"/>
        <circle cx="8.5" cy="8.5" r="1.5"/>
        <polyline points="21 15 16 10 5 21"/>
      </svg>`;

    case 'video':
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <polygon points="23 7 16 12 23 17 23 7"/>
        <rect x="1" y="5" width="15" height="14" rx="2" ry="2"/>
      </svg>`;

    case 'camera':
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
        <circle cx="12" cy="13" r="4"/>
      </svg>`;

    case 'audio':
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z"/>
        <path d="M19 10v2a7 7 0 0 1-14 0v-2"/>
        <line x1="12" y1="19" x2="12" y2="23"/>
        <line x1="8" y1="23" x2="16" y2="23"/>
      </svg>`;

    case 'browser':
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="10"/>
        <line x1="2" y1="12" x2="22" y2="12"/>
        <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
      </svg>`;

    case 'text':
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <polyline points="4 7 4 4 20 4 20 7"/>
        <line x1="9" y1="20" x2="15" y2="20"/>
        <line x1="12" y1="4" x2="12" y2="20"/>
      </svg>`;

    case 'screen':
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <rect x="2" y="3" width="20" height="14" rx="2" ry="2"/>
        <line x1="8" y1="21" x2="16" y2="21"/>
        <line x1="12" y1="17" x2="12" y2="21"/>
      </svg>`;

    case 'generic':
    default:
      return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <polygon points="12 2 2 7 12 12 22 7 12 2"/>
        <polyline points="2 17 12 22 22 17"/>
        <polyline points="2 12 12 17 22 12"/>
      </svg>`;
  }
}

/**
 * Load source thumbnail dynamically via OBS WebSocket GetSourceScreenshot.
 * For video & camera sources, detects solid-black frames when hidden/inactive,
 * preserves the last non-black frame in localStorage, and falls back to FFmpeg
 * (RTSP/video) or browser <video> preview once per session before using the SVG icon.
 */
async function loadSourceThumbnail(sourceName, category, imgEl, fallbackEl, sceneName = null, sceneItemId = null) {
  // Audio sources don't produce visual frames; immediately show fallback icon
  if (category === 'audio') {
    imgEl.style.display = 'none';
    fallbackEl.style.display = 'flex';
    return;
  }

  const isMediaWithFallback = category === 'video' || category === 'camera' || category === 'image';
  const showThumb = (dataUrl) => {
    imgEl.src = dataUrl;
    imgEl.onload = () => {
      imgEl.style.display = 'block';
      fallbackEl.style.display = 'none';
    };
    imgEl.onerror = () => {
      imgEl.style.display = 'none';
      fallbackEl.style.display = 'flex';
    };
  };
  const showFallback = () => {
    imgEl.style.display = 'none';
    fallbackEl.style.display = 'flex';
  };

  const now = Date.now();
  const cached = thumbnailCache.get(sourceName);
  const persistedThumb = isMediaWithFallback ? getPersistedSourceThumb(sourceName) : '';

  if (cached && now - cached.timestamp < 30000) {
    if (cached.dataUrl) {
      showThumb(cached.dataUrl);
      return;
    } else if (cached.isError) {
      if (persistedThumb) {
        showThumb(persistedThumb);
      } else {
        showFallback();
      }
      return;
    }
  }

  // Immediately show persisted last-good frame while fetching fresh frame in background
  if (persistedThumb) {
    showThumb(persistedThumb);
  }

  const runVideoCameraFallback = async () => {
    if (!isMediaWithFallback) {
      setThumbnailCacheEntry(sourceName, { isError: true, timestamp: now });
      showFallback();
      return;
    }

    // Wait for initial File Browser status check before marking session fallback complete
    const alreadyTried = sessionFallbackRefreshed.has(sourceName);
    if (!alreadyTried && (fileServerStatusChecked || fileServerFfmpegAvailable)) {
      sessionFallbackRefreshed.add(sourceName);
      const fallbackUrl = await fetchFallbackVideoOrRtspThumbnail(sourceName);
      if (fallbackUrl && (category === 'image' || !(await isImageDataMostlyBlack(fallbackUrl)))) {
        setThumbnailCacheEntry(sourceName, { dataUrl: fallbackUrl, timestamp: Date.now() });
        savePersistedSourceThumb(sourceName, fallbackUrl);
        applyThumbToSourceRows(sourceName, fallbackUrl);
        return;
      }
    }

    if (persistedThumb) {
      setThumbnailCacheEntry(sourceName, { dataUrl: persistedThumb, isPersisted: true, timestamp: Date.now() });
      showThumb(persistedThumb);
    } else {
      setThumbnailCacheEntry(sourceName, { isError: true, timestamp: Date.now() });
      showFallback();
    }
  };

  try {
    const res = await runScreenshotQueued(() =>
      fetchCroppedSourceScreenshot(sourceName, 96, { sceneName, sceneItemId })
    );
    if (res && res.dataUrl) {
      if (isMediaWithFallback && (await isImageDataMostlyBlack(res.dataUrl))) {
        await runVideoCameraFallback();
        return;
      }
      setThumbnailCacheEntry(sourceName, { dataUrl: res.dataUrl, timestamp: Date.now() });
      if (isMediaWithFallback) {
        const tiny = await downscaleDataUrlToThumb(res.dataUrl, 96);
        setThumbnailCacheEntry(sourceName, { dataUrl: tiny, timestamp: Date.now() });
        savePersistedSourceThumb(sourceName, tiny);
      }
      showThumb(res.dataUrl);
    } else {
      await runVideoCameraFallback();
    }
  } catch (err) {
    // If OBS reports error (source offline, audio-only, or inactive), gracefully fall back
    await runVideoCameraFallback();
  }
}

async function loadSourcesForScene(sceneName) {
  const target =
    sceneName === '__CURRENT__' || !sceneName
      ? getCurrentTargetScene()
      : sceneName;

  if (!target) return;

  try {
    const res = await state.obs.call('GetSceneItemList', { sceneName: target });
    state.sceneItems = res.sceneItems || [];
    renderSourcesList(target, state.sceneItems);
  } catch (err) {
    console.warn(err);
  }
}

function renderSourcesList(sceneName, items) {
  for (const timer of pendingEyeTimers.values()) {
    clearTimeout(timer);
  }
  pendingEyeTimers.clear();
  el.sourcesListContainer.innerHTML = '';

  if (!items || items.length === 0) {
    el.sourcesListContainer.innerHTML = `
      <div style="padding: 24px; text-align: center; color: var(--obs-text-gray); font-size: 13px;">
        No sources in "${escapeHtml(sceneName)}"
      </div>
    `;
    updateSourcesListColumnLayout();
    return;
  }

  // OBS WebSocket v5 returns sceneItems in bottom-to-top Z-order (index 0 is bottom layer).
  // In OBS Studio GUI, sources are displayed top-to-bottom (foreground to background).
  // We reverse the array to match OBS Studio's Sources dock 1:1.
  const displayItems = items.slice().reverse();

  displayItems.forEach((item) => {
    const row = document.createElement('div');
    row.className = 'source-item-row-blade';
    row.setAttribute('data-source-name', item.sourceName);
    row.setAttribute('data-scene-item-id', String(item.sceneItemId));

    const category = getSourceTypeCategory(item);
    const categoryLabel = category.toUpperCase();
    const isLocked = !!item.sceneItemLocked;
    const cachedSummary = sourceFilterCountCache.get(item.sourceName);
    const hasFilters = !!cachedSummary && cachedSummary.nonPtzFilterCount > 0;
    const hasActivePtz = !!cachedSummary && cachedSummary.hasActivePtz;
    const filterTitle = cachedSummary
      ? hasFilters
        ? `Filters (${cachedSummary.nonPtzFilterCount})`
        : 'Filters (None)'
      : 'Filters';
    const ptzTitle = hasActivePtz
      ? 'Pan & Zoom (PTZ Active)'
      : 'Pan & Zoom (PTZ)';

    row.innerHTML = `
      <div class="source-left-col">
        <!-- Thumbnail / Type Icon Box (Single tap/click opens full preview) -->
        <button type="button" class="source-thumb-box" title="Tap to preview ${escapeHtml(item.sourceName)} (${categoryLabel})" aria-label="Open full preview of ${escapeHtml(item.sourceName)}">
          <div class="source-type-icon-fallback type-${category}">
            ${getTypeIconSvg(category)}
          </div>
          <img class="source-thumb-img" alt="" decoding="async" style="display: none;" />
        </button>
        <div class="source-name-col">
          <span class="source-name-blade">${escapeHtml(item.sourceName)}</span>
          ${state.showSourceTypeInList ? `<span class="source-type-subtext">${categoryLabel}</span>` : ''}
        </div>
      </div>
      <div class="source-right-actions">
        ${
          state.enablePtz
            ? `<button type="button" class="btn-blade-ptz ${hasActivePtz ? 'ptz-active' : 'ptz-inactive'}" title="${ptzTitle}" aria-label="${ptzTitle}">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                  <path d="M21 17a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v2a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-2Z"/>
                  <path d="M6 15v-2"/>
                  <path d="M12 15V9"/>
                  <circle cx="12" cy="6" r="3"/>
                </svg>
              </button>`
            : ''
        }
        ${
          state.enableSourceFilters
            ? `<button type="button" class="btn-blade-filters ${hasFilters ? 'has-filters' : 'no-filters'}" title="${filterTitle}" aria-label="${filterTitle}">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
                  <circle cx="12" cy="8" r="4"/><circle cx="8" cy="15" r="4"/><circle cx="16" cy="15" r="4"/>
                </svg>
              </button>`
            : ''
        }
        ${
          state.enableSourceLock
            ? `<button type="button" class="btn-blade-lock ${isLocked ? 'locked' : ''}" title="${isLocked ? 'Unlock Source' : 'Lock Source'}" aria-label="${isLocked ? 'Unlock Source' : 'Lock Source'}">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1">
                  ${getLockIconInnerSvg(isLocked)}
                </svg>
              </button>`
            : ''
        }
        <!-- Eye Icon Button (Toggle Visibility; spinner overlays eye while awaiting OBS confirmation) -->
        <button type="button" class="btn-blade-eye ${item.sceneItemEnabled ? 'visible' : 'hidden'}" title="Toggle Visibility">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
            ${getEyeIconInnerSvg(item.sceneItemEnabled)}
          </svg>
          <span class="eye-spin-overlay" aria-hidden="true"></span>
        </button>
      </div>
    `;

    // Load actual thumbnail or display fallback icon
    const thumbImg = row.querySelector('.source-thumb-img');
    const fallbackBox = row.querySelector('.source-type-icon-fallback');
    loadSourceThumbnail(item.sourceName, category, thumbImg, fallbackBox, sceneName, item.sceneItemId);

    // Single tap / click on thumbnail opens full preview of source (latest frame)
    const thumbBox = row.querySelector('.source-thumb-box');
    thumbBox.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openSourceFullPreview(item, sceneName);
    });

    thumbBox.addEventListener(
      'touchstart',
      (e) => {
        // Prevent row touchstart from triggering row's long-press context menu
        e.stopPropagation();
      },
      { passive: true }
    );

    // Inline PTZ button (Pan & Zoom toggle)
    const btnPtz = row.querySelector('.btn-blade-ptz');
    if (btnPtz) {
      btnPtz.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openPtzModal(sceneName, item);
      });
      btnPtz.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    }

    // Inline Filters button (Filters toggle)
    const btnFilters = row.querySelector('.btn-blade-filters');
    if (btnFilters) {
      btnFilters.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openFiltersModal({ type: 'source', name: item.sourceName, sceneName });
      });
      btnFilters.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    }

    if ((btnFilters || btnPtz) && !sourceFilterCountCache.has(item.sourceName)) {
      refreshSourceFilterBadge(item.sourceName);
    }

    // Lock button toggle (Lock / Unlock Source toggle)
    const btnLock = row.querySelector('.btn-blade-lock');
    if (btnLock) {
      btnLock.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleSceneItemLock(sceneName, item);
      });
      btnLock.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });
    }

    // Eye button toggle: immediately spins over eye icon, updates in-place on OBS event (1.5s resync fallback)
    const btnEye = row.querySelector('.btn-blade-eye');
    btnEye.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      requestToggleSceneItemVisibility(sceneName, item);
    });
    btnEye.addEventListener('touchstart', (e) => e.stopPropagation(), { passive: true });

    // Right-click and long-press on source row to open source context menu (edit media, rename, filters, visibility, etc.)
    attachLongPressAndContextMenu(row, (x, y) => {
      openSourceContextMenu(x, y, sceneName, item);
    });

    el.sourcesListContainer.appendChild(row);
  });

  updateSourcesListColumnLayout();
}

let sourcesColumnLayoutObserver = null;
let sourcesColumnLayoutRafId = null;

function scheduleSourcesColumnLayoutUpdate() {
  if (sourcesColumnLayoutRafId !== null) return;
  sourcesColumnLayoutRafId = requestAnimationFrame(() => {
    sourcesColumnLayoutRafId = null;
    updateSourcesListColumnLayout();
  });
}

function updateSourcesListColumnLayout() {
  const container = el.sourcesListContainer;
  const scrollEl = el.sourcesListScroll;
  if (!container || !scrollEl) return;

  const isLandscape = window.matchMedia('(orientation: landscape)').matches;
  const rows = container.querySelectorAll('.source-item-row-blade');

  if (!isLandscape || rows.length === 0) {
    container.classList.remove('cols-auto', 'cols-balanced');
    return;
  }

  const scrollStyle = getComputedStyle(scrollEl);
  const padY =
    (parseFloat(scrollStyle.paddingTop) || 0) +
    (parseFloat(scrollStyle.paddingBottom) || 0);
  const availableHeight = Math.max(0, scrollEl.clientHeight - padY);
  const availableWidth = scrollEl.clientWidth;
  const colWidth = 320;
  const colCount = Math.max(1, Math.floor(availableWidth / colWidth));

  if (colCount <= 1 || availableHeight <= 0) {
    container.classList.remove('cols-auto', 'cols-balanced');
    return;
  }

  // Greedily simulate CSS column-fill: auto packing using sub-pixel heights + 2px safety margin
  const effectiveHeight = Math.max(0, availableHeight - 2);
  let col = 0;
  let colUsed = 0;
  let fitsInAllCols = true;

  for (let i = 0; i < rows.length; i++) {
    const h = rows[i].getBoundingClientRect().height;
    if (colUsed > 0 && colUsed + h > effectiveHeight) {
      col++;
      colUsed = 0;
      if (col >= colCount) {
        fitsInAllCols = false;
        break;
      }
    }
    colUsed += h;
  }

  container.classList.toggle('cols-auto', fitsInAllCols);
  container.classList.toggle('cols-balanced', !fitsInAllCols);

  // Authoritative browser check: never leave hidden horizontal column overflow in cols-auto
  if (fitsInAllCols && container.scrollWidth > scrollEl.clientWidth + 1) {
    container.classList.remove('cols-auto');
    container.classList.add('cols-balanced');
  }
}

function setupSourcesColumnLayoutObserver() {
  const scrollEl = el.sourcesListScroll;
  if (!scrollEl) return;

  if (typeof ResizeObserver === 'function' && !sourcesColumnLayoutObserver) {
    sourcesColumnLayoutObserver = new ResizeObserver(() => {
      scheduleSourcesColumnLayoutUpdate();
    });
    sourcesColumnLayoutObserver.observe(scrollEl);
  }

  window.addEventListener('resize', scheduleSourcesColumnLayoutUpdate);
  window.addEventListener('orientationchange', () => {
    setTimeout(scheduleSourcesColumnLayoutUpdate, 100);
  });
}

// Edit Scene Button Visibility Modal
function openEditScenesModal() {
  el.editScenesCheckboxList.innerHTML = '';

  state.scenes.slice().reverse().forEach((scene) => {
    const isVisible = !state.hiddenSceneButtons.has(scene.sceneName);

    const row = document.createElement('div');
    row.className = 'scene-checkbox-row';
    row.innerHTML = `
      <span style="font-size: 14px; font-weight: 500; color: #fff;">${escapeHtml(scene.sceneName)}</span>
      <div class="checkbox-custom ${isVisible ? 'checked' : ''}" style="width: 20px; height: 20px;">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3">
          <polyline points="20 6 9 17 4 12"/>
        </svg>
      </div>
    `;

    row.addEventListener('click', (e) => {
      e.preventDefault();
      if (state.hiddenSceneButtons.has(scene.sceneName)) {
        state.hiddenSceneButtons.delete(scene.sceneName);
      } else {
        state.hiddenSceneButtons.add(scene.sceneName);
      }
      saveHiddenScenePreferences();
      renderTopSceneButtons();
      openEditScenesModal();
    });

    el.editScenesCheckboxList.appendChild(row);
  });

  el.modalEditScenes.classList.add('open');
  pushDialogBack('modal-edit-scenes', closeEditScenesModal);
}

function closeEditScenesModal() {
  el.modalEditScenes.classList.remove('open');
  popDialogBack('modal-edit-scenes');
}

// Edit Scene Tab Visibility Modal (Lower Grid)
function openEditTabsModal() {
  el.editTabsCheckboxList.innerHTML = '';

  state.scenes.slice().reverse().forEach((scene) => {
    const isVisible = !state.hiddenSceneTabs.has(scene.sceneName);

    const row = document.createElement('div');
    row.className = 'scene-checkbox-row';
    row.innerHTML = `
      <span style="font-size: 14px; font-weight: 500; color: #fff;">${escapeHtml(scene.sceneName)}</span>
      <div class="checkbox-custom ${isVisible ? 'checked' : ''}" style="width: 20px; height: 20px;">
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3">
          <polyline points="20 6 9 17 4 12"/>
        </svg>
      </div>
    `;

    row.addEventListener('click', (e) => {
      e.preventDefault();
      if (state.hiddenSceneTabs.has(scene.sceneName)) {
        state.hiddenSceneTabs.delete(scene.sceneName);
      } else {
        state.hiddenSceneTabs.add(scene.sceneName);
      }
      saveHiddenTabPreferences();
      renderCategoryGrid();
      openEditTabsModal();
    });

    el.editTabsCheckboxList.appendChild(row);
  });

  el.modalEditTabs.classList.add('open');
  pushDialogBack('modal-edit-tabs', closeEditTabsModal);
}

function closeEditTabsModal() {
  el.modalEditTabs.classList.remove('open');
  popDialogBack('modal-edit-tabs');
}

// Preview Snapshot & Auto Refresh Loops (5 FPS, min 200ms per frame)
let isExpanderAutoRefreshRunning = false;
let isFullPreviewAutoRefreshRunning = false;

async function fetchPreviewSnapshot() {
  const target =
    state.clientStudioModeControls && state.studioMode
      ? state.currentPreviewScene
      : state.currentProgramScene;
  if (!target) return;

  try {
    const res = await state.obs.call(
      'GetSourceScreenshot',
      {
        sourceName: target,
        imageFormat: 'jpg',
        imageWidth: 640,
      },
      2500
    );
    if (res.imageData) {
      el.previewLiveImg.src = res.imageData;
      el.previewLiveImg.style.display = 'block';
      el.previewEmptyText.style.display = 'none';
    }
  } catch (err) {
    console.warn(err);
  }
}

async function runExpanderAutoRefreshLoop() {
  if (isExpanderAutoRefreshRunning) return;
  isExpanderAutoRefreshRunning = true;

  try {
    while (
      isExpanderAutoRefreshRunning &&
      state.showScenePreview &&
      document.visibilityState === 'visible' &&
      el.chkExpanderAutoRefresh &&
      el.chkExpanderAutoRefresh.checked &&
      state.isPreviewExpanded &&
      state.obsStatus === 'connected'
    ) {
      const frameStart = performance.now();
      try {
        await fetchPreviewSnapshot();
      } catch (err) {
        // Silently continue
      }
      const elapsed = performance.now() - frameStart;
      // Rate limit to 5fps: minimum 200ms between each frame, max as high as next frame comes
      const delay = Math.max(0, 200 - elapsed);
      if (delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  } finally {
    isExpanderAutoRefreshRunning = false;
  }
}

async function runFullPreviewAutoRefreshLoop() {
  if (isFullPreviewAutoRefreshRunning) return;
  isFullPreviewAutoRefreshRunning = true;

  try {
    while (
      isFullPreviewAutoRefreshRunning &&
      document.visibilityState === 'visible' &&
      el.chkFullPreviewAutoRefresh &&
      el.chkFullPreviewAutoRefresh.checked &&
      activePreviewTarget &&
      activePreviewTarget.item &&
      el.modalFullPreview &&
      el.modalFullPreview.classList.contains('open') &&
      state.obsStatus === 'connected'
    ) {
      const frameStart = performance.now();
      try {
        await fetchFullPreviewFrame(activePreviewTarget.item.sourceName, {
          isSilentAuto: true,
          allowFallback: false,
        });
      } catch (err) {
        // Silently continue
      }
      const elapsed = performance.now() - frameStart;
      // Rate limit to 5fps: minimum 200ms between each frame, max as high as next frame comes
      const delay = Math.max(0, 200 - elapsed);
      if (delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  } finally {
    isFullPreviewAutoRefreshRunning = false;
  }
}

// Full Preview Modal State & Controls
let activePreviewTarget = null; // { item, sceneName }
let activeFullPreviewObjectUrl = null;

function revokeActiveFullPreviewObjectUrl() {
  if (activeFullPreviewObjectUrl) {
    try {
      URL.revokeObjectURL(activeFullPreviewObjectUrl);
    } catch (_) {}
    activeFullPreviewObjectUrl = null;
  }
}

function setFullPreviewImageSrc(src, isObjectUrl = false) {
  revokeActiveFullPreviewObjectUrl();
  if (isObjectUrl && src) {
    activeFullPreviewObjectUrl = src;
  }
  if (!el.fullPreviewImg) return;
  if (src) {
    el.fullPreviewImg.src = src;
    el.fullPreviewImg.style.display = 'block';
  } else {
    el.fullPreviewImg.removeAttribute('src');
    el.fullPreviewImg.style.display = 'none';
  }
}

function setFullPreviewFallbackStyle(isFallback) {
  const viewport = el.modalFullPreview?.querySelector('.full-preview-viewport-container');
  const badge = el.modalFullPreview?.querySelector('.full-preview-live-badge');
  if (viewport) viewport.classList.toggle('is-fallback', Boolean(isFallback));
  if (badge) badge.classList.toggle('is-fallback', Boolean(isFallback));
}

async function openSourceFullPreview(item, sceneName) {
  if (!item || !item.sourceName) return;
  activePreviewTarget = { item, sceneName };

  const isScene = item.inputKind === 'scene' || (item.sourceName === sceneName && item.sceneItemId == null);
  const category = isScene ? 'screen' : getSourceTypeCategory(item);
  const categoryLabel = isScene ? 'SCENE' : category.toUpperCase();

  if (el.fullPreviewTitle) {
    el.fullPreviewTitle.textContent = item.sourceName;
    el.fullPreviewTitle.title = item.sourceName;
  }
  if (el.fullPreviewTypeBadge) {
    el.fullPreviewTypeBadge.textContent = categoryLabel;
  }
  if (el.fullPreviewSceneHint) {
    const sceneDisplay =
      isScene
        ? item.sourceName
        : (sceneName === '__CURRENT__'
            ? getCurrentTargetScene() || 'Current'
            : sceneName || 'Current');
    el.fullPreviewSceneHint.textContent = `Scene: ${sceneDisplay}`;
  }
  if (el.fullPreviewResHint) {
    el.fullPreviewResHint.textContent = isScene ? 'Scene Program' : (item.inputKind || 'Source Preview');
  }

  setFullPreviewFallbackStyle(false);

  // Audio-only source handling
  if (!isScene && category === 'audio') {
    setFullPreviewImageSrc(null);
    if (el.fullPreviewLoading) el.fullPreviewLoading.style.display = 'none';
    if (el.fullPreviewFallback) {
      el.fullPreviewFallback.style.display = 'flex';
      el.fullPreviewFallbackIcon.innerHTML = getTypeIconSvg('audio');
      el.fullPreviewFallbackTitle.textContent = 'Audio Device';
      el.fullPreviewFallbackDesc.textContent =
        'Audio sources do not render video frames. Monitor and mix volume levels via OBS audio controls.';
    }
    if (el.fullPreviewStatusText) el.fullPreviewStatusText.textContent = 'AUDIO DEVICE';
    if (el.fullPreviewTimestamp) el.fullPreviewTimestamp.textContent = new Date().toLocaleTimeString();
    if (el.modalFullPreview) {
      el.modalFullPreview.classList.add('open');
      pushDialogBack('modal-full-preview', closeFullPreviewModal);
    }
    return;
  }

  // Visual source handling
  if (el.fullPreviewFallback) el.fullPreviewFallback.style.display = 'none';
  if (el.fullPreviewStatusText) el.fullPreviewStatusText.textContent = 'LATEST FRAME';

  // Immediately show stretched icon placeholder if available, then replace when full frame arrives
  const cached = thumbnailCache.get(item.sourceName);
  const persistedThumb = !isScene ? getPersistedSourceThumb(item.sourceName) : '';
  const placeholderThumb = (cached && cached.dataUrl) || persistedThumb || '';
  if (placeholderThumb) {
    setFullPreviewImageSrc(placeholderThumb, false);
  } else {
    setFullPreviewImageSrc(null);
  }

  if (el.fullPreviewLoading) el.fullPreviewLoading.style.display = 'flex';
  if (el.modalFullPreview) {
    el.modalFullPreview.classList.add('open');
    pushDialogBack('modal-full-preview', closeFullPreviewModal);
  }

  await fetchFullPreviewFrame(item.sourceName, {
    isSilentAuto: false,
    allowFallback: true,
    hasPlaceholderThumb: Boolean(placeholderThumb),
  });
  if (el.chkFullPreviewAutoRefresh && el.chkFullPreviewAutoRefresh.checked) {
    runFullPreviewAutoRefreshLoop();
  }
}

async function fetchFullPreviewFrame(sourceName, options = {}) {
  const opts = typeof options === 'boolean' ? { isSilentAuto: options, allowFallback: false } : (options || {});
  const isSilentAuto = Boolean(opts.isSilentAuto);
  const allowFallback = Boolean(opts.allowFallback) && !isSilentAuto;
  const hasPlaceholderThumb = Boolean(opts.hasPlaceholderThumb);

  const targetItem = activePreviewTarget?.item || null;
  const targetScene = activePreviewTarget?.sceneName || null;
  const isScene =
    targetItem?.inputKind === 'scene' ||
    (targetItem?.sourceName === targetScene && targetItem?.sceneItemId == null);
  const targetCat = isScene ? 'screen' : (targetItem ? getSourceTypeCategory(targetItem) : 'generic');
  const isMediaWithFallback = !isScene && (targetCat === 'video' || targetCat === 'camera' || targetCat === 'image');
  const isHidden = !isScene && targetItem && targetItem.sceneItemEnabled === false;

  const showUnavailableBox = (descText) => {
    setFullPreviewFallbackStyle(false);
    setFullPreviewImageSrc(null);
    if (el.fullPreviewFallback) {
      el.fullPreviewFallback.style.display = 'flex';
      el.fullPreviewFallbackIcon.innerHTML = getTypeIconSvg(targetCat || 'generic');
      el.fullPreviewFallbackTitle.textContent = 'Frame Unavailable';
      el.fullPreviewFallbackDesc.textContent =
        descText || 'Unable to capture latest frame. Source may be inactive or hidden in OBS.';
    }
    if (el.fullPreviewStatusText) {
      el.fullPreviewStatusText.textContent = isHidden ? 'HIDDEN • OBS' : 'OBS UNAVAILABLE';
    }
  };

  const tryFileBrowserFallback = async (obsErrMsg) => {
    if (!allowFallback || !isMediaWithFallback) return false;
    const fb = await fetchFallbackFullPreview(sourceName);
    if (!activePreviewTarget || activePreviewTarget.item?.sourceName !== sourceName) {
      if (fb?.isObjectUrl && fb.url) {
        try { URL.revokeObjectURL(fb.url); } catch (_) {}
      }
      return true;
    }
    if (fb && fb.url) {
      setFullPreviewImageSrc(fb.url, fb.isObjectUrl);
      setFullPreviewFallbackStyle(true);
      if (el.fullPreviewFallback) el.fullPreviewFallback.style.display = 'none';
      if (el.fullPreviewTimestamp) el.fullPreviewTimestamp.textContent = new Date().toLocaleTimeString();
      if (el.fullPreviewStatusText) {
        const label = fb.sourceKind === 'rtsp' ? 'RTSP SNAPSHOT' : 'FILE PREVIEW';
        el.fullPreviewStatusText.textContent = isHidden ? `HIDDEN • ${label}` : label;
      }
      // Also populate the 96px icon cache if missing
      if (!thumbnailCache.get(sourceName)?.dataUrl) {
        try {
          const tiny = fb.blob
            ? await blobToThumbDataUrl(fb.blob, 96)
            : await downscaleDataUrlToThumb(fb.url, 96);
          if (tiny) {
            setThumbnailCacheEntry(sourceName, { dataUrl: tiny, timestamp: Date.now() });
            savePersistedSourceThumb(sourceName, tiny);
            applyThumbToSourceRows(sourceName, tiny);
          }
        } catch (_) {}
      }
      return true;
    }
    // If server fallback failed but we already showed a stretched cached icon on open, label it clearly
    if (hasPlaceholderThumb && el.fullPreviewImg && el.fullPreviewImg.getAttribute('src')) {
      setFullPreviewFallbackStyle(true);
      if (el.fullPreviewFallback) el.fullPreviewFallback.style.display = 'none';
      if (el.fullPreviewTimestamp) el.fullPreviewTimestamp.textContent = new Date().toLocaleTimeString();
      if (el.fullPreviewStatusText) {
        el.fullPreviewStatusText.textContent = isHidden ? 'HIDDEN • CACHED ICON' : 'CACHED ICON';
      }
      return true;
    }
    showUnavailableBox(obsErrMsg);
    return true;
  };

  try {
    if (!isSilentAuto && el.fullPreviewLoading) {
      el.fullPreviewLoading.style.display = 'flex';
    }

    // Request high-resolution frame (1280px width) from OBS and trim any crop padding
    const res = await fetchCroppedSourceScreenshot(sourceName, 1280, {
      sceneName: targetScene,
      sceneItemId: targetItem?.sceneItemId ?? null,
      isScene,
      reuseCachedBaseSize: isSilentAuto,
    });
    if (!activePreviewTarget || activePreviewTarget.item?.sourceName !== sourceName) return;

    if (res && res.dataUrl) {
      const checkBlack = !isSilentAuto && isMediaWithFallback;
      const isBlackFrame = checkBlack ? await isImageDataMostlyBlack(res.dataUrl) : false;
      if (!activePreviewTarget || activePreviewTarget.item?.sourceName !== sourceName) return;

      // On initial open only: if OBS returned an inactive black frame, fall back to File Browser 720p
      if (isBlackFrame && allowFallback) {
        const handled = await tryFileBrowserFallback('Source is currently hidden or inactive in OBS.');
        if (handled) return;
      }

      setFullPreviewFallbackStyle(false);
      setFullPreviewImageSrc(res.dataUrl, false);
      if (el.fullPreviewFallback) {
        el.fullPreviewFallback.style.display = 'none';
      }
      if (el.fullPreviewTimestamp) {
        el.fullPreviewTimestamp.textContent = new Date().toLocaleTimeString();
      }
      if (el.fullPreviewStatusText) {
        if (isSilentAuto) {
          el.fullPreviewStatusText.textContent = isHidden ? 'HIDDEN • LIVE (5 FPS)' : 'LIVE (5 FPS)';
        } else if (isBlackFrame) {
          el.fullPreviewStatusText.textContent = isHidden ? 'HIDDEN • OBS (INACTIVE)' : 'OBS • INACTIVE';
        } else {
          el.fullPreviewStatusText.textContent = isHidden ? 'HIDDEN • OBS' : 'LATEST FRAME';
        }
      }
      // Do NOT run localStorage writes or thumbnailCache overwrites during 5 FPS auto-refresh loop
      if (!isSilentAuto && !isBlackFrame) {
        const tiny = await downscaleDataUrlToThumb(res.dataUrl, 96);
        setThumbnailCacheEntry(sourceName, { dataUrl: tiny, timestamp: Date.now() });
        if (isMediaWithFallback) {
          savePersistedSourceThumb(sourceName, tiny);
        }
        applyThumbToSourceRows(sourceName, tiny);
      }
    } else {
      throw new Error('No image data returned from OBS');
    }
  } catch (err) {
    console.warn('[Full Preview Screenshot Failed]', err);
    if (!activePreviewTarget || activePreviewTarget.item?.sourceName !== sourceName) return;
    if (allowFallback) {
      const handled = await tryFileBrowserFallback(err.message);
      if (handled) return;
    }
    if (!isSilentAuto) {
      showUnavailableBox(err.message || 'Source may be inactive or hidden in OBS.');
    }
  } finally {
    if (el.fullPreviewLoading) {
      el.fullPreviewLoading.style.display = 'none';
    }
  }
}

async function refreshFullPreview() {
  if (!activePreviewTarget || !activePreviewTarget.item) return;
  // Manual Refresh is strictly OBS-only (no File Browser fallback)
  await fetchFullPreviewFrame(activePreviewTarget.item.sourceName, {
    isSilentAuto: false,
    allowFallback: false,
  });
}

function closeFullPreviewModal() {
  if (el.modalFullPreview) {
    el.modalFullPreview.classList.remove('open');
  }
  activePreviewTarget = null;
  isFullPreviewAutoRefreshRunning = false;
  setFullPreviewFallbackStyle(false);
  setFullPreviewImageSrc(null);
  if (el.chkFullPreviewAutoRefresh) {
    el.chkFullPreviewAutoRefresh.checked = false;
    const parentLabel = el.chkFullPreviewAutoRefresh.closest('.preview-auto-refresh-label');
    if (parentLabel) parentLabel.classList.remove('active');
  }
  popDialogBack('modal-full-preview');
}

// --- Edit Transform State & Functions (OBS 32+ Layout) ---
function showTransformBanner(message, isError = false) {
  if (!el.transformStatusBanner) return;
  el.transformStatusBanner.textContent = message;
  el.transformStatusBanner.className = `properties-status-banner ${isError ? 'error' : ''}`;
  el.transformStatusBanner.style.display = 'block';
  setTimeout(() => {
    if (el.transformStatusBanner && el.transformStatusBanner.textContent === message) {
      el.transformStatusBanner.style.display = 'none';
    }
  }, 4000);
}

function copyTransformData(transform, sourceName) {
  if (!transform) return;
  const toCopy = {
    sourceName: sourceName || 'Source',
    positionX: Number(transform.positionX ?? 0),
    positionY: Number(transform.positionY ?? 0),
    rotation: Number(transform.rotation ?? 0),
    scaleX: Number(transform.scaleX ?? 1),
    scaleY: Number(transform.scaleY ?? 1),
    alignment: Number(transform.alignment ?? 5),
    boundsType: transform.boundsType || 'OBS_BOUNDS_NONE',
    boundsAlignment: Number(transform.boundsAlignment ?? 0),
    boundsWidth: Number(transform.boundsWidth ?? 0),
    boundsHeight: Number(transform.boundsHeight ?? 0),
    cropLeft: Number(transform.cropLeft ?? 0),
    cropRight: Number(transform.cropRight ?? 0),
    cropTop: Number(transform.cropTop ?? 0),
    cropBottom: Number(transform.cropBottom ?? 0),
    copiedAt: Date.now(),
  };

  state.copiedTransform = toCopy;
  try {
    localStorage.setItem('obs_blade_copied_transform', JSON.stringify(toCopy));
  } catch (_) {}

  updatePasteTransformButtonState();
  showTransformBanner(`✓ Copied transform from "${toCopy.sourceName}" to clipboard!`, false);
}

function updatePasteTransformButtonState() {
  if (!el.btnPasteTransform) return;
  if (state.copiedTransform) {
    el.btnPasteTransform.disabled = false;
    if (el.textPasteTransform) {
      el.textPasteTransform.textContent = `Paste (${state.copiedTransform.sourceName || 'Transform'})`;
    }
  } else {
    el.btnPasteTransform.disabled = true;
    if (el.textPasteTransform) {
      el.textPasteTransform.textContent = 'Paste Transform';
    }
  }
}

async function applyDirectPasteTransform(sceneName, sceneItemId) {
  if (!state.copiedTransform) return;
  const payload = {
    positionX: state.copiedTransform.positionX,
    positionY: state.copiedTransform.positionY,
    rotation: state.copiedTransform.rotation,
    scaleX: state.copiedTransform.scaleX,
    scaleY: state.copiedTransform.scaleY,
    alignment: state.copiedTransform.alignment,
    boundsType: state.copiedTransform.boundsType,
    boundsAlignment: state.copiedTransform.boundsAlignment,
    boundsWidth: state.copiedTransform.boundsWidth,
    boundsHeight: state.copiedTransform.boundsHeight,
    cropLeft: state.copiedTransform.cropLeft,
    cropRight: state.copiedTransform.cropRight,
    cropTop: state.copiedTransform.cropTop,
    cropBottom: state.copiedTransform.cropBottom,
  };

  await state.obs.call('SetSceneItemTransform', {
    sceneName,
    sceneItemId,
    sceneItemTransform: payload,
  });
  if (state.isPreviewExpanded) {
    setTimeout(fetchPreviewSnapshot, 250);
  }
}

async function openEditTransformModal(sceneName, item) {
  if (!item) return;

  const resolvedScene =
    sceneName === '__CURRENT__' || !sceneName
      ? getCurrentTargetScene() || state.currentProgramScene
      : sceneName;

  state.activeEditTransform = {
    sceneName: resolvedScene,
    item,
    originalTransform: null,
    draftTransform: null,
    baseWidth: 1920,
    baseHeight: 1080,
  };

  if (el.editTransformTitle) {
    el.editTransformTitle.textContent = `Edit Transform for '${item.sourceName}'`;
  }
  if (el.transformSceneBadge) {
    el.transformSceneBadge.textContent = `Scene: ${resolvedScene}`;
  }
  if (el.transformTypeBadge) {
    const category = getSourceTypeCategory(item);
    el.transformTypeBadge.textContent = category.toUpperCase();
  }
  if (el.transformStatusBanner) {
    el.transformStatusBanner.style.display = 'none';
  }

  updatePasteTransformButtonState();
  el.modalEditTransform.classList.add('open');
  pushDialogBack('modal-edit-transform', closeEditTransformModal);

  try {
    try {
      const vid = await state.obs.call('GetVideoSettings');
      if (vid && vid.baseWidth) {
        state.activeEditTransform.baseWidth = vid.baseWidth;
        state.activeEditTransform.baseHeight = vid.baseHeight;
      }
    } catch (_) {}

    const res = await state.obs.call('GetSceneItemTransform', {
      sceneName: resolvedScene,
      sceneItemId: item.sceneItemId,
    });
    const trans = res?.sceneItemTransform || {};

    const normalized = {
      sourceWidth: Number(trans.sourceWidth || 1920),
      sourceHeight: Number(trans.sourceHeight || 1080),
      width: Number(trans.width || trans.sourceWidth || 1920),
      height: Number(trans.height || trans.sourceHeight || 1080),
      positionX: Number(trans.positionX ?? 0),
      positionY: Number(trans.positionY ?? 0),
      rotation: Number(trans.rotation ?? 0),
      scaleX: Number(trans.scaleX ?? 1),
      scaleY: Number(trans.scaleY ?? 1),
      alignment: Number(trans.alignment ?? 5),
      boundsType: trans.boundsType || 'OBS_BOUNDS_NONE',
      boundsAlignment: Number(trans.boundsAlignment ?? 0),
      boundsWidth: Number(trans.boundsWidth ?? 0),
      boundsHeight: Number(trans.boundsHeight ?? 0),
      cropLeft: Number(trans.cropLeft ?? 0),
      cropRight: Number(trans.cropRight ?? 0),
      cropTop: Number(trans.cropTop ?? 0),
      cropBottom: Number(trans.cropBottom ?? 0),
    };

    state.activeEditTransform.originalTransform = { ...normalized };
    state.activeEditTransform.draftTransform = { ...normalized };

    syncTransformInputsFromDraft();
  } catch (err) {
    console.error('Failed to load transform:', err);
    showTransformBanner(`Failed to load transform from OBS: ${err.message}`, true);
  }
}

function closeEditTransformModal() {
  if (el.modalEditTransform) {
    el.modalEditTransform.classList.remove('open');
  }
  state.activeEditTransform = null;
  popDialogBack('modal-edit-transform');
}

function syncTransformInputsFromDraft() {
  const draft = state.activeEditTransform?.draftTransform;
  if (!draft) return;

  if (el.transformPosAlignment) el.transformPosAlignment.value = String(draft.alignment ?? 5);
  if (el.transformPosX) el.transformPosX.value = Math.round(draft.positionX * 100) / 100;
  if (el.transformPosY) el.transformPosY.value = Math.round(draft.positionY * 100) / 100;
  if (el.transformRotation) el.transformRotation.value = Math.round(draft.rotation * 100) / 100;

  if (el.transformSizeW) el.transformSizeW.value = Math.round(draft.width);
  if (el.transformSizeH) el.transformSizeH.value = Math.round(draft.height);
  if (el.transformScaleX) el.transformScaleX.value = Math.round(draft.scaleX * 1000) / 1000;
  if (el.transformScaleY) el.transformScaleY.value = Math.round(draft.scaleY * 1000) / 1000;

  if (el.transformBoundsType) el.transformBoundsType.value = draft.boundsType || 'OBS_BOUNDS_NONE';
  if (el.transformBoundsAlignment) el.transformBoundsAlignment.value = String(draft.boundsAlignment ?? 0);
  if (el.transformBoundsW) el.transformBoundsW.value = Math.round(draft.boundsWidth || 0);
  if (el.transformBoundsH) el.transformBoundsH.value = Math.round(draft.boundsHeight || 0);

  if (el.transformCropTop) el.transformCropTop.value = Math.max(0, Math.round(draft.cropTop || 0));
  if (el.transformCropBottom) el.transformCropBottom.value = Math.max(0, Math.round(draft.cropBottom || 0));
  if (el.transformCropLeft) el.transformCropLeft.value = Math.max(0, Math.round(draft.cropLeft || 0));
  if (el.transformCropRight) el.transformCropRight.value = Math.max(0, Math.round(draft.cropRight || 0));

  if (el.transformDimsBadge) {
    const w = Math.round(draft.width || draft.sourceWidth || 1920);
    const h = Math.round(draft.height || draft.sourceHeight || 1080);
    el.transformDimsBadge.textContent = `${w} × ${h} px`;
  }
}

function readTransformInputsToDraft() {
  const draft = state.activeEditTransform?.draftTransform;
  if (!draft) return;

  if (el.transformPosAlignment) draft.alignment = parseInt(el.transformPosAlignment.value, 10);
  if (el.transformPosX) draft.positionX = parseFloat(el.transformPosX.value) || 0;
  if (el.transformPosY) draft.positionY = parseFloat(el.transformPosY.value) || 0;
  if (el.transformRotation) draft.rotation = parseFloat(el.transformRotation.value) || 0;

  if (el.transformScaleX) draft.scaleX = parseFloat(el.transformScaleX.value) || 1;
  if (el.transformScaleY) draft.scaleY = parseFloat(el.transformScaleY.value) || 1;

  if (draft.sourceWidth) draft.width = Math.round(draft.sourceWidth * Math.abs(draft.scaleX));
  if (draft.sourceHeight) draft.height = Math.round(draft.sourceHeight * Math.abs(draft.scaleY));

  if (el.transformBoundsType) draft.boundsType = el.transformBoundsType.value;
  if (el.transformBoundsAlignment) draft.boundsAlignment = parseInt(el.transformBoundsAlignment.value, 10);
  if (el.transformBoundsW) draft.boundsWidth = parseFloat(el.transformBoundsW.value) || 0;
  if (el.transformBoundsH) draft.boundsHeight = parseFloat(el.transformBoundsH.value) || 0;

  if (el.transformCropTop) draft.cropTop = Math.max(0, parseInt(el.transformCropTop.value, 10) || 0);
  if (el.transformCropBottom) draft.cropBottom = Math.max(0, parseInt(el.transformCropBottom.value, 10) || 0);
  if (el.transformCropLeft) draft.cropLeft = Math.max(0, parseInt(el.transformCropLeft.value, 10) || 0);
  if (el.transformCropRight) draft.cropRight = Math.max(0, parseInt(el.transformCropRight.value, 10) || 0);
}

async function applyTransformAction() {
  if (!state.activeEditTransform) return;
  readTransformInputsToDraft();

  const { sceneName, item, draftTransform } = state.activeEditTransform;
  const payload = {
    positionX: draftTransform.positionX,
    positionY: draftTransform.positionY,
    rotation: draftTransform.rotation,
    scaleX: draftTransform.scaleX,
    scaleY: draftTransform.scaleY,
    alignment: draftTransform.alignment,
    boundsType: draftTransform.boundsType,
    boundsAlignment: draftTransform.boundsAlignment,
    boundsWidth: draftTransform.boundsWidth,
    boundsHeight: draftTransform.boundsHeight,
    cropLeft: draftTransform.cropLeft,
    cropRight: draftTransform.cropRight,
    cropTop: draftTransform.cropTop,
    cropBottom: draftTransform.cropBottom,
  };

  try {
    if (el.btnApplyTransform) el.btnApplyTransform.textContent = 'Applying...';
    await state.obs.call('SetSceneItemTransform', {
      sceneName,
      sceneItemId: item.sceneItemId,
      sceneItemTransform: payload,
    });
    showTransformBanner('✓ Transform successfully applied in OBS Studio!', false);

    if (state.isPreviewExpanded) {
      setTimeout(fetchPreviewSnapshot, 250);
    }

    if (el.btnApplyTransform) {
      el.btnApplyTransform.textContent = '✓ Saved';
      setTimeout(() => {
        if (el.btnApplyTransform) el.btnApplyTransform.textContent = 'Apply Transform';
      }, 1500);
    }
  } catch (err) {
    console.error('Failed to apply transform:', err);
    showTransformBanner(`Failed to apply transform: ${err.message}`, true);
    if (el.btnApplyTransform) el.btnApplyTransform.textContent = 'Apply Transform';
  }
}

async function revertTransformAction() {
  if (!state.activeEditTransform?.originalTransform) return;
  state.activeEditTransform.draftTransform = { ...state.activeEditTransform.originalTransform };
  syncTransformInputsFromDraft();
  await applyTransformAction();
  showTransformBanner('Reverted to original transform settings.', false);
}

function pasteTransformAction() {
  if (!state.copiedTransform || !state.activeEditTransform) return;
  const draft = state.activeEditTransform.draftTransform;
  if (!draft) return;

  draft.positionX = state.copiedTransform.positionX;
  draft.positionY = state.copiedTransform.positionY;
  draft.rotation = state.copiedTransform.rotation;
  draft.scaleX = state.copiedTransform.scaleX;
  draft.scaleY = state.copiedTransform.scaleY;
  draft.alignment = state.copiedTransform.alignment;
  draft.boundsType = state.copiedTransform.boundsType;
  draft.boundsAlignment = state.copiedTransform.boundsAlignment;
  draft.boundsWidth = state.copiedTransform.boundsWidth;
  draft.boundsHeight = state.copiedTransform.boundsHeight;
  draft.cropLeft = state.copiedTransform.cropLeft;
  draft.cropRight = state.copiedTransform.cropRight;
  draft.cropTop = state.copiedTransform.cropTop;
  draft.cropBottom = state.copiedTransform.cropBottom;

  if (draft.sourceWidth) draft.width = Math.round(draft.sourceWidth * Math.abs(draft.scaleX));
  if (draft.sourceHeight) draft.height = Math.round(draft.sourceHeight * Math.abs(draft.scaleY));

  syncTransformInputsFromDraft();
  showTransformBanner(`✓ Pasted transform from "${state.copiedTransform.sourceName}". Click "Apply" to save.`, false);
}

function resetTransformAction() {
  if (!state.activeEditTransform?.draftTransform) return;
  const draft = state.activeEditTransform.draftTransform;

  draft.positionX = 0;
  draft.positionY = 0;
  draft.rotation = 0;
  draft.scaleX = 1.0;
  draft.scaleY = 1.0;
  draft.alignment = 5;
  draft.boundsType = 'OBS_BOUNDS_NONE';
  draft.boundsAlignment = 0;
  draft.boundsWidth = 0;
  draft.boundsHeight = 0;
  draft.cropLeft = 0;
  draft.cropRight = 0;
  draft.cropTop = 0;
  draft.cropBottom = 0;

  if (draft.sourceWidth) draft.width = draft.sourceWidth;
  if (draft.sourceHeight) draft.height = draft.sourceHeight;

  syncTransformInputsFromDraft();
  showTransformBanner('Reset to default transform. Click "Apply" to save.', false);
}

function applyPresetAction(preset) {
  if (!state.activeEditTransform?.draftTransform) return;
  const draft = state.activeEditTransform.draftTransform;
  const baseW = state.activeEditTransform.baseWidth || 1920;
  const baseH = state.activeEditTransform.baseHeight || 1080;
  const srcW = draft.sourceWidth || baseW;
  const srcH = draft.sourceHeight || baseH;

  switch (preset) {
    case 'fit': {
      const scale = Math.min(baseW / srcW, baseH / srcH);
      draft.scaleX = Math.sign(draft.scaleX || 1) * scale;
      draft.scaleY = Math.sign(draft.scaleY || 1) * scale;
      draft.width = Math.round(srcW * scale);
      draft.height = Math.round(srcH * scale);
      draft.positionX = Math.round((baseW - srcW * scale) / 2);
      draft.positionY = Math.round((baseH - srcH * scale) / 2);
      draft.alignment = 5;
      draft.rotation = 0;
      showTransformBanner('✓ Fitted source to canvas bounds', false);
      break;
    }
    case 'stretch': {
      draft.scaleX = baseW / srcW;
      draft.scaleY = baseH / srcH;
      draft.width = baseW;
      draft.height = baseH;
      draft.positionX = 0;
      draft.positionY = 0;
      draft.alignment = 5;
      draft.rotation = 0;
      showTransformBanner('✓ Stretched source to canvas', false);
      break;
    }
    case 'center': {
      const curW = srcW * Math.abs(draft.scaleX);
      const curH = srcH * Math.abs(draft.scaleY);
      draft.positionX = Math.round((baseW - curW) / 2);
      draft.positionY = Math.round((baseH - curH) / 2);
      draft.alignment = 5;
      showTransformBanner('✓ Centered source on canvas', false);
      break;
    }
    case 'flip-h': {
      draft.scaleX = -draft.scaleX;
      showTransformBanner('✓ Flipped horizontally', false);
      break;
    }
    case 'flip-v': {
      draft.scaleY = -draft.scaleY;
      showTransformBanner('✓ Flipped vertically', false);
      break;
    }
  }

  syncTransformInputsFromDraft();
}

// --- Pan & Zoom (Live PTZ) Engine (Built-in Crop Filter) ---
const LIVE_PTZ_FILTER_NAME = 'Temporary filter for Live PTZ (Do Not Use)';
const LEGACY_PTZ_FILTER_NAMES = ['Blade Live PTZ', 'Live PTZ (Move Transition)'];

let activePtzSession = null;
let ptzPanStepSize = 0.06;
let ptzDispatchTimeout = null;
let lastPtzDispatchTime = 0;
const activePtzPointers = new Map();
let initialPinchDistance = 0;
let initialPtzZoom = 1.0;

let hikJoystickRafId = null;
let hikJoystickLastTime = 0;
let hikJoystickDeflection = { x: 0, y: 0 };
let isJoystickDragging = false;

// --- obs-gstreamer Zero-Reencode RTSP-to-WHEP Live Preview Adapter ---
const OBS_GSTREAMER_VENDOR = 'obs-gstreamer';
const OBS_GSTREAMER_DEFAULT_PROTOCOL = 'auto';

const obsWebRtcState = {
  generation: 0,
  sourceName: '',
  streamId: '',
  whepUrl: '',
  sessionUrl: '',
  pc: null,
  stream: null,
  playing: false,
  connecting: false,
  state: 'idle',
  codec: 'unknown',
  disconnectTimer: null,
  readyWaiters: [],
};

function isPtzWebRtcPlaying() {
  return !!(
    obsWebRtcState.playing &&
    el.ptzLiveVideo &&
    el.ptzLiveVideo.style.display !== 'none' &&
    el.ptzLiveVideo.srcObject
  );
}

function getObsWebSocketPublicHost() {
  try {
    if (state.url) {
      const host = new URL(state.url).hostname;
      if (host) return host;
    }
  } catch (_) {}
  return window.location.hostname || '127.0.0.1';
}

function normalizeWhepUrlForClient(whepUrl, publicHost) {
  if (!whepUrl) return '';
  try {
    const parsed = new URL(whepUrl);
    const isLoopback = (h) => !h || h === '0.0.0.0' || h === '127.0.0.1' || h === 'localhost' || h === '::1';
    if (parsed.hostname === '0.0.0.0' || (isLoopback(parsed.hostname) && publicHost && !isLoopback(publicHost))) {
      parsed.hostname = publicHost;
      return parsed.toString();
    }
    return parsed.toString();
  } catch (_) {
    return whepUrl;
  }
}

function resolveWebRtcReadyWaiters(streamId, streamState, errorMsg = '') {
  if (!streamId || obsWebRtcState.readyWaiters.length === 0) return;
  const remaining = [];
  for (const waiter of obsWebRtcState.readyWaiters) {
    if (waiter.streamId !== streamId) {
      remaining.push(waiter);
      continue;
    }
    if (streamState === 'ready' || streamState === 'streaming') {
      waiter.resolve(streamState);
    } else if (streamState === 'failed' || streamState === 'stopped') {
      waiter.reject(new Error(errorMsg || `WebRTC stream ${streamState}`));
    } else {
      remaining.push(waiter);
    }
  }
  obsWebRtcState.readyWaiters = remaining;
}

function handleObsGstreamerVendorEvent(data) {
  if (!data || data.vendorName !== OBS_GSTREAMER_VENDOR) return;
  const eventType = data.eventType;
  const payload = data.eventData || {};
  if (eventType === 'webrtc_stream_state') {
    const streamId = String(payload.stream_id || '');
    const nextState = String(payload.state || '');
    if (streamId && streamId === obsWebRtcState.streamId) {
      obsWebRtcState.state = nextState;
      if (payload.codec) obsWebRtcState.codec = String(payload.codec);
      if (payload.whep_url) {
        obsWebRtcState.whepUrl = normalizeWhepUrlForClient(payload.whep_url, getObsWebSocketPublicHost());
      }
      if (nextState === 'failed' || nextState === 'stopped') {
        const src = obsWebRtcState.sourceName;
        stopPtzWebRtcSession();
        if (src && activePtzSession?.sourceName === src) {
          fetchPtzPreviewFrame(src, true, { width: 1280, skipCache: false });
        }
      }
    }
    resolveWebRtcReadyWaiters(streamId, nextState, payload.error || '');
  }
}

function applyPtzLiveVideoGeometry(geom) {
  if (!el.ptzLiveVideo) return;
  if (isHwPtzMode()) {
    el.ptzLiveVideo.style.width = '100%';
    el.ptzLiveVideo.style.height = '100%';
    el.ptzLiveVideo.style.left = '0px';
    el.ptzLiveVideo.style.top = '0px';
    el.ptzLiveVideo.style.objectFit = 'contain';
    el.ptzLiveVideo.style.transform = '';
    return;
  }
  if (!geom || !activePtzSession) return;
  const scaleX = activePtzSession.dispScaleX || 1;
  const scaleY = activePtzSession.dispScaleY || 1;
  el.ptzLiveVideo.style.width = `${geom.srcW * scaleX}px`;
  el.ptzLiveVideo.style.height = `${geom.srcH * scaleY}px`;
  el.ptzLiveVideo.style.left = `${-geom.left * scaleX}px`;
  el.ptzLiveVideo.style.top = `${-geom.top * scaleY}px`;
  el.ptzLiveVideo.style.objectFit = 'fill';
  el.ptzLiveVideo.style.transform = '';
}

function stopPtzWebRtcSession() {
  obsWebRtcState.generation += 1;
  if (obsWebRtcState.disconnectTimer) {
    clearTimeout(obsWebRtcState.disconnectTimer);
    obsWebRtcState.disconnectTimer = null;
  }
  const waiters = obsWebRtcState.readyWaiters;
  obsWebRtcState.readyWaiters = [];
  for (const w of waiters) {
    try {
      w.reject(new Error('WebRTC session closed'));
    } catch (_) {}
  }

  const sessionUrl = obsWebRtcState.sessionUrl;
  obsWebRtcState.sessionUrl = '';
  const pc = obsWebRtcState.pc;
  obsWebRtcState.pc = null;
  obsWebRtcState.stream = null;
  obsWebRtcState.sourceName = '';
  obsWebRtcState.streamId = '';
  obsWebRtcState.whepUrl = '';
  obsWebRtcState.playing = false;
  obsWebRtcState.connecting = false;
  obsWebRtcState.state = 'idle';
  obsWebRtcState.codec = 'unknown';

  if (pc) {
    try {
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.oniceconnectionstatechange = null;
      pc.close();
    } catch (_) {}
  }
  if (el.ptzLiveVideo) {
    try {
      el.ptzLiveVideo.pause();
    } catch (_) {}
    el.ptzLiveVideo.srcObject = null;
    el.ptzLiveVideo.style.display = 'none';
  }
  if (sessionUrl) {
    try {
      fetch(sessionUrl, { method: 'DELETE', keepalive: true }).catch(() => {});
    } catch (_) {}
  }
}

async function callObsGstreamerVendor(requestType, requestData = {}) {
  const res = await state.obs.call('CallVendorRequest', {
    vendorName: OBS_GSTREAMER_VENDOR,
    requestType,
    requestData,
  });
  const data = res?.responseData || {};
  if (data && typeof data === 'object' && data.error) {
    const err = new Error(data.message || String(data.error));
    err.vendorError = data.error;
    throw err;
  }
  return data;
}

function waitForWebRtcStreamReady(streamId, gen, timeoutMs = 8000) {
  return new Promise((resolve, reject) => {
    if (obsWebRtcState.generation !== gen) {
      reject(new Error('WebRTC session superseded'));
      return;
    }
    if (obsWebRtcState.state === 'ready' || obsWebRtcState.state === 'streaming') {
      resolve(obsWebRtcState.state);
      return;
    }
    if (obsWebRtcState.state === 'failed' || obsWebRtcState.state === 'stopped') {
      reject(new Error(`WebRTC stream ${obsWebRtcState.state}`));
      return;
    }

    let settled = false;
    let pollTimer = null;
    let timeoutTimer = null;
    const finish = (ok, val) => {
      if (settled) return;
      settled = true;
      if (pollTimer) clearInterval(pollTimer);
      if (timeoutTimer) clearTimeout(timeoutTimer);
      obsWebRtcState.readyWaiters = obsWebRtcState.readyWaiters.filter((w) => w !== waiter);
      if (ok) resolve(val);
      else reject(val);
    };

    const waiter = {
      streamId,
      resolve: (st) => finish(true, st),
      reject: (err) => finish(false, err),
    };
    obsWebRtcState.readyWaiters.push(waiter);

    pollTimer = setInterval(async () => {
      if (settled || obsWebRtcState.generation !== gen || state.obsStatus !== 'connected') {
        finish(false, new Error('WebRTC wait aborted'));
        return;
      }
      try {
        const status = await callObsGstreamerVendor('webrtc_get_status', { stream_id: streamId });
        if (settled || obsWebRtcState.generation !== gen) return;
        const st = String(status?.state || '');
        if (st) obsWebRtcState.state = st;
        if (status?.codec) obsWebRtcState.codec = String(status.codec);
        if (status?.whep_url) {
          obsWebRtcState.whepUrl = normalizeWhepUrlForClient(status.whep_url, getObsWebSocketPublicHost());
        }
        if (st === 'ready' || st === 'streaming') {
          finish(true, st);
        } else if (st === 'failed' || st === 'stopped') {
          finish(false, new Error(status?.error || `WebRTC stream ${st}`));
        }
      } catch (_) {}
    }, 400);

    timeoutTimer = setTimeout(() => {
      finish(false, new Error('Timed out waiting for WebRTC stream ready'));
    }, timeoutMs);
  });
}

function waitForIceGatheringComplete(pc, timeoutMs = 1500) {
  if (!pc || pc.iceGatheringState === 'complete') return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      pc.removeEventListener('icegatheringstatechange', onState);
      clearTimeout(timer);
      resolve();
    };
    const onState = () => {
      if (pc.iceGatheringState === 'complete') finish();
    };
    const timer = setTimeout(finish, timeoutMs);
    pc.addEventListener('icegatheringstatechange', onState);
  });
}

async function startPtzWebRtcPreview(sourceName) {
  if (!sourceName || !el.ptzLiveVideo || typeof RTCPeerConnection !== 'function') return false;
  if (state.obsStatus !== 'connected' || !state.obs?.identified) return false;
  if (!activePtzSession || activePtzSession.sourceName !== sourceName) return false;
  if (isConnectedToLocalSimulator()) return false;
  if (obsWebRtcState.sourceName === sourceName && (obsWebRtcState.playing || obsWebRtcState.connecting)) {
    return true;
  }

  stopPtzWebRtcSession();
  const gen = ++obsWebRtcState.generation;
  obsWebRtcState.sourceName = sourceName;
  obsWebRtcState.connecting = true;

  try {
    const settingsRes = await state.obs.call('GetInputSettings', { inputName: sourceName });
    if (obsWebRtcState.generation !== gen || activePtzSession?.sourceName !== sourceName) return false;
    const { rtspUrl } = extractMediaTargetFromObsSettings(settingsRes?.inputSettings);
    if (!rtspUrl) {
      obsWebRtcState.connecting = false;
      obsWebRtcState.sourceName = '';
      return false;
    }

    const publicHost = getObsWebSocketPublicHost();
    const startRes = await callObsGstreamerVendor('webrtc_start_rtsp', {
      rtsp_url: rtspUrl,
      protocol: OBS_GSTREAMER_DEFAULT_PROTOCOL,
      public_host: publicHost,
      stun_server: '',
      turn_server: '',
      max_viewers: 4,
      latency_ms: 0,
    });
    if (obsWebRtcState.generation !== gen || activePtzSession?.sourceName !== sourceName) return false;

    const streamId = String(startRes?.stream_id || '');
    const whepUrl = normalizeWhepUrlForClient(String(startRes?.whep_url || ''), publicHost);
    if (!streamId || !whepUrl) {
      throw new Error('obs-gstreamer did not return stream_id/whep_url');
    }

    obsWebRtcState.streamId = streamId;
    obsWebRtcState.whepUrl = whepUrl;
    obsWebRtcState.state = String(startRes?.state || 'starting');
    obsWebRtcState.codec = String(startRes?.codec || 'unknown');

    if (obsWebRtcState.state === 'starting') {
      await waitForWebRtcStreamReady(streamId, gen, 8000);
      if (obsWebRtcState.generation !== gen || activePtzSession?.sourceName !== sourceName) return false;
    }

    const pc = new RTCPeerConnection({ iceServers: [], bundlePolicy: 'max-bundle' });
    obsWebRtcState.pc = pc;
    pc.addTransceiver('video', { direction: 'recvonly' });

    const markVideoActive = () => {
      if (obsWebRtcState.generation !== gen || !activePtzSession || activePtzSession.sourceName !== sourceName) return;
      if (!el.ptzLiveVideo || !el.ptzLiveVideo.srcObject) return;
      obsWebRtcState.playing = true;
      obsWebRtcState.connecting = false;
      el.ptzLiveVideo.style.display = 'block';
      if (el.ptzPreviewFallback) el.ptzPreviewFallback.style.display = 'none';
      if (isHwPtzMode()) {
        applyPtzLiveVideoGeometry(null);
      } else {
        updatePtzUiIndicators();
      }
      if (obsPtzState.previewPollTimer) {
        stopHwPreviewPolling(false);
      }
    };

    const handlePlaybackLoss = () => {
      if (obsWebRtcState.generation !== gen) return;
      const src = obsWebRtcState.sourceName;
      stopPtzWebRtcSession();
      if (src && activePtzSession?.sourceName === src) {
        fetchPtzPreviewFrame(src, true, { width: 1280, skipCache: false });
      }
    };

    pc.ontrack = (ev) => {
      if (obsWebRtcState.generation !== gen) return;
      const receiver = ev.receiver;
      if (receiver) {
        try {
          if ('playoutDelayHint' in receiver) receiver.playoutDelayHint = 0;
        } catch (_) {}
        try {
          if ('jitterBufferTarget' in receiver) receiver.jitterBufferTarget = 0;
        } catch (_) {}
      }
      const stream = (ev.streams && ev.streams[0]) || new MediaStream([ev.track]);
      obsWebRtcState.stream = stream;
      if (el.ptzLiveVideo) {
        el.ptzLiveVideo.muted = true;
        el.ptzLiveVideo.playsInline = true;
        el.ptzLiveVideo.autoplay = true;
        el.ptzLiveVideo.srcObject = stream;
        el.ptzLiveVideo.onloadeddata = markVideoActive;
        el.ptzLiveVideo.onplaying = markVideoActive;
        const playPromise = el.ptzLiveVideo.play();
        if (playPromise && typeof playPromise.catch === 'function') {
          playPromise.catch(() => {});
        }
      }
    };

    pc.onconnectionstatechange = () => {
      if (obsWebRtcState.generation !== gen) return;
      const st = pc.connectionState;
      if (st === 'connected') {
        if (obsWebRtcState.disconnectTimer) {
          clearTimeout(obsWebRtcState.disconnectTimer);
          obsWebRtcState.disconnectTimer = null;
        }
        if (el.ptzLiveVideo && el.ptzLiveVideo.videoWidth > 0) markVideoActive();
      } else if (st === 'disconnected') {
        if (!obsWebRtcState.disconnectTimer) {
          obsWebRtcState.disconnectTimer = setTimeout(() => {
            if (obsWebRtcState.generation === gen && pc.connectionState !== 'connected') {
              handlePlaybackLoss();
            }
          }, 3000);
        }
      } else if (st === 'failed' || st === 'closed') {
        handlePlaybackLoss();
      }
    };

    const offer = await pc.createOffer();
    if (obsWebRtcState.generation !== gen) return false;
    await pc.setLocalDescription(offer);
    await waitForIceGatheringComplete(pc, 1500);
    if (obsWebRtcState.generation !== gen || !pc.localDescription?.sdp) return false;

    const targetWhepUrl = obsWebRtcState.whepUrl || whepUrl;
    let whepRes = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      whepRes = await fetch(targetWhepUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/sdp',
          Accept: 'application/sdp',
        },
        body: pc.localDescription.sdp,
      });
      if (obsWebRtcState.generation !== gen) return false;
      if ((whepRes.status === 404 || whepRes.status === 503) && attempt < 3) {
        await new Promise((r) => setTimeout(r, 350));
        continue;
      }
      break;
    }

    if (!whepRes || !whepRes.ok) {
      throw new Error(`WHEP HTTP ${whepRes ? whepRes.status : 'error'}`);
    }

    const locationHeader = whepRes.headers.get('Location');
    if (locationHeader) {
      try {
        obsWebRtcState.sessionUrl = new URL(locationHeader, targetWhepUrl).href;
      } catch (_) {}
    }

    const answerSdp = await whepRes.text();
    if (obsWebRtcState.generation !== gen) {
      if (obsWebRtcState.sessionUrl) {
        fetch(obsWebRtcState.sessionUrl, { method: 'DELETE', keepalive: true }).catch(() => {});
        obsWebRtcState.sessionUrl = '';
      }
      return false;
    }
    await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });
    return true;
  } catch (err) {
    if (obsWebRtcState.generation === gen) {
      console.warn('[obs-gstreamer WHEP Fallback]', err?.message || err);
      stopPtzWebRtcSession();
    }
    return false;
  }
}

if (typeof window !== 'undefined' && !window.__obsWebRtcLifecycleBound) {
  window.__obsWebRtcLifecycleBound = true;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      stopPtzWebRtcSession();
    } else if (activePtzSession?.sourceName && el.modalPtz?.classList.contains('open')) {
      startPtzWebRtcPreview(activePtzSession.sourceName);
    }
  });
  window.addEventListener('pagehide', () => {
    stopPtzWebRtcSession();
  });
}

// --- obs-ptz (v1.0.0-beta5) Hardware / ONVIF PTZ Adapter ---
const OBS_PTZ_VENDOR_CANDIDATES = ['obs-ptz', 'ca.secretlab.obs-ptz', 'ptz-controls'];
const OBS_PTZ_SOURCE_MAP_KEY = 'obs_blade_ptz_hw_map_v1';
const OBS_PTZ_ABS_PREVIEW_KEY = 'obs_blade_ptz_abs_preview_v1';
const OBS_PTZ_MOVE_THROTTLE_MS = 120;
const OBS_PTZ_PREVIEW_POLL_MS = 450;

function loadHwSourceDeviceMap() {
  try {
    const raw = localStorage.getItem(OBS_PTZ_SOURCE_MAP_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch (_) {
    return {};
  }
}

function saveHwSourceDeviceMap(sourceName, deviceId) {
  if (!sourceName || !deviceId) return;
  obsPtzState.sourceDeviceMap[sourceName] = String(deviceId);
  try {
    localStorage.setItem(OBS_PTZ_SOURCE_MAP_KEY, JSON.stringify(obsPtzState.sourceDeviceMap));
  } catch (_) {}
}

const obsPtzState = {
  vendorName: null,
  available: false,
  devices: [],
  activeDeviceId: '',
  position: { pan: 0, tilt: 0, zoom: 0 },
  connected: false,
  features: null,
  presets: [],
  presetStores: null,
  showAllPresets: false,
  isZeroBasedPresets: true,
  listReqName: null,
  moveReqName: null,
  stopReqName: null,
  homeReqName: null,
  focusReqName: null,
  stateReqName: null,
  presetsReqName: null,
  recallReqName: null,
  saveReqName: null,
  renameReqName: null,
  deleteReqName: null,
  thumbReqName: null,
  thumbsUnsupported: false,
  presetThumbs: {},
  presetNameOverrides: {},
  renamingPreset: null,
  activePresetId: null,
  actionSheetPreset: null,
  pendingSheetConfirm: '',
  absReqName: null,
  lastDiscoveryError: '',
  lastMoveSentAt: 0,
  lastMoveKey: '',
  isMoveInFlight: false,
  pendingMove: null,
  stopGeneration: 0,
  isZoomSliderDragging: false,
  wheelStopTimer: null,
  pinchStopTimer: null,
  previewPollTimer: null,
  previewSettleTimer: null,
  isPreviewPolling: false,
  dragAnchor: null,
  pinchActive: false,
  lastPinchDistance: 0,
  lastWheelZoomDir: 0,
  sourceDeviceMap: loadHwSourceDeviceMap(),
  calibrations: {},
  velCalibrations: {},
  calibrationsLoaded: false,
  absPreviewMode: loadHwAbsPreviewPref(),
  absPreviewGesture: null,
  absPreviewGen: 0,
  calDragState: null,
  calPinchState: null,
  calAbsLastSentAt: 0,
  calAbsInFlight: false,
  calAbsPending: null,
};

function resetObsPtzState(stopTimers = true) {
  if (stopTimers) {
    if (obsPtzState.wheelStopTimer) {
      clearTimeout(obsPtzState.wheelStopTimer);
      obsPtzState.wheelStopTimer = null;
    }
    if (obsPtzState.pinchStopTimer) {
      clearTimeout(obsPtzState.pinchStopTimer);
      obsPtzState.pinchStopTimer = null;
    }
    stopHwPreviewPolling(false);
  }
  obsPtzState.vendorName = null;
  obsPtzState.available = false;
  obsPtzState.devices = [];
  obsPtzState.activeDeviceId = '';
  obsPtzState.position = { pan: 0, tilt: 0, zoom: 0 };
  obsPtzState.connected = false;
  obsPtzState.features = null;
  obsPtzState.presets = [];
  obsPtzState.presetStores = null;
  obsPtzState.showAllPresets = false;
  obsPtzState.isZeroBasedPresets = true;
  obsPtzState.listReqName = null;
  obsPtzState.moveReqName = null;
  obsPtzState.stopReqName = null;
  obsPtzState.homeReqName = null;
  obsPtzState.focusReqName = null;
  obsPtzState.stateReqName = null;
  obsPtzState.presetsReqName = null;
  obsPtzState.recallReqName = null;
  obsPtzState.saveReqName = null;
  obsPtzState.renameReqName = null;
  obsPtzState.deleteReqName = null;
  obsPtzState.thumbReqName = null;
  obsPtzState.thumbsUnsupported = false;
  obsPtzState.presetThumbs = {};
  obsPtzState.renamingPreset = null;
  obsPtzState.activePresetId = null;
  obsPtzState.actionSheetPreset = null;
  obsPtzState.pendingSheetConfirm = '';
  obsPtzState.absReqName = null;
  obsPtzState.lastDiscoveryError = '';
  obsPtzState.lastMoveSentAt = 0;
  obsPtzState.lastMoveKey = '';
  obsPtzState.isMoveInFlight = false;
  obsPtzState.pendingMove = null;
  obsPtzState.stopGeneration += 1;
  obsPtzState.isZoomSliderDragging = false;
  obsPtzState.dragAnchor = null;
  obsPtzState.pinchActive = false;
  obsPtzState.calibrationsLoaded = false;
  obsPtzState.absPreviewGesture = null;
  obsPtzState.absPreviewGen += 1;
  clearHwAbsPreviewTransform();
  obsPtzState.calDragState = null;
  obsPtzState.calPinchState = null;
  obsPtzState.calAbsPending = null;
  obsPtzState.lastPinchDistance = 0;
  obsPtzState.lastWheelZoomDir = 0;
}

if (typeof window !== 'undefined' && !window.__obsPtzSafetyBound) {
  window.__obsPtzSafetyBound = true;
  const safetyStop = () => {
    if (isHwPtzMode()) {
      stopHwPtzMovement();
    }
  };
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) safetyStop();
  });
  window.addEventListener('pagehide', safetyStop);
  window.addEventListener('blur', safetyStop);
}

function isHwPtzMode() {
  return !!(activePtzSession && activePtzSession.mode === 'hardware');
}

function getHwPtzSpeedMultiplier() {
  if (ptzPanStepSize <= 0.03) return 0.25;
  if (ptzPanStepSize >= 0.12) return 1.0;
  return 0.6;
}

function attachHwHoldAction(button, onStart, onStop) {
  if (!button) return;
  let holding = false;
  const stop = () => {
    if (!holding) return;
    holding = false;
    if (isHwPtzMode()) onStop();
  };
  button.addEventListener('pointerdown', (e) => {
    if (!isHwPtzMode()) return;
    e.preventDefault();
    e.stopPropagation();
    holding = true;
    if (e.pointerId != null && button.setPointerCapture) {
      try { button.setPointerCapture(e.pointerId); } catch (_) {}
    }
    onStart();
  });
  button.addEventListener('pointerup', stop);
  button.addEventListener('pointercancel', stop);
  button.addEventListener('lostpointercapture', stop);
  button.addEventListener('mouseleave', (e) => {
    if (e.buttons === 0) stop();
  });
}

async function callObsPtzVendor(requestType, requestData = {}) {
  if (state.obsStatus !== 'connected' || !state.obs?.identified) {
    throw new Error('Not connected to OBS Studio');
  }
  const vendor = obsPtzState.vendorName || OBS_PTZ_VENDOR_CANDIDATES[0];
  const res = await state.obs.call('CallVendorRequest', {
    vendorName: vendor,
    requestType,
    requestData,
  });
  const data = res?.responseData || {};
  if (data && typeof data === 'object' && data.error) {
    const err = new Error(String(data.message || data.error));
    err.vendorError = String(data.error);
    throw err;
  }
  return data;
}

async function callObsPtzVendorFallback(cacheKey, requestNames, requestData = {}) {
  if (obsPtzState[cacheKey]) {
    return await callObsPtzVendor(obsPtzState[cacheKey], requestData);
  }
  let lastErr = null;
  for (const name of requestNames) {
    try {
      const data = await callObsPtzVendor(name, requestData);
      obsPtzState[cacheKey] = name;
      return data;
    } catch (err) {
      lastErr = err;
      const msg = String(err?.message || '').toLowerCase();
      const vErr = String(err?.vendorError || '').toLowerCase();
      // Only try next candidate if the request name itself isn't registered
      const isMissingReq =
        vErr === 'unknown_request' ||
        vErr === 'not_found' ||
        msg.includes('not found') ||
        msg.includes('unknown') ||
        msg.includes('no request') ||
        err?.code === 600 ||
        err?.code === 604;
      if (!isMissingReq) {
        throw err;
      }
    }
  }
  throw lastErr || new Error('obs-ptz request failed');
}

function normalizeObsPtzDevice(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = raw.device ?? raw.device_id ?? raw.deviceId ?? raw.id ?? raw.name ?? raw.device_name;
  const source = String(raw.source || '').trim();
  const name = String(raw.name ?? raw.device_name ?? raw.label ?? source ?? id ?? 'Camera');
  if (id === undefined || id === null || id === '') return null;
  return {
    id: String(id),
    name,
    source,
    connected: raw.connected !== false && raw.state !== 'disconnected',
    type: String(raw.type || raw.protocol || 'ONVIF'),
    raw,
  };
}

function extractDeviceArrayFromResponse(data) {
  if (Array.isArray(data)) return data;
  if (!data || typeof data !== 'object') return [];
  if (Array.isArray(data.devices)) return data.devices;
  if (Array.isArray(data.cameras)) return data.cameras;
  if (Array.isArray(data.list)) return data.list;
  return [];
}

function extractHostFromUrlOrText(value) {
  const s = String(value || '').trim();
  if (!s) return '';
  try {
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(s)) {
      return new URL(s).hostname.toLowerCase();
    }
  } catch (_) {}
  const m = s.match(/(?:^|@|\/\/)([0-9]{1,3}(?:\.[0-9]{1,3}){3})(?::\d+|\/|$)/);
  if (m) return m[1].toLowerCase();
  const hostPort = s.match(/^([a-z0-9.-]+)(?::\d+)?$/i);
  return hostPort ? hostPort[1].toLowerCase() : '';
}

async function getObsSourceRtspHost(sourceName) {
  if (!sourceName || state.obsStatus !== 'connected' || !state.obs?.identified) return '';
  try {
    const settingsRes = await state.obs.call('GetInputSettings', { inputName: sourceName });
    const { rtspUrl } = extractMediaTargetFromObsSettings(settingsRes?.inputSettings);
    return rtspUrl ? extractHostFromUrlOrText(rtspUrl) : '';
  } catch (_) {
    return '';
  }
}

function getHwDeviceHost(dev) {
  const raw = dev?.raw;
  if (!raw || typeof raw !== 'object') return '';
  const nested = raw.settings && typeof raw.settings === 'object' ? raw.settings : {};
  const candidates = [
    raw.host,
    raw.address,
    raw.ip,
    raw.url,
    raw.uri,
    raw.rtsp_url,
    nested.host,
    nested.address,
    nested.ip,
    nested.url,
    nested.uri,
  ];
  for (const c of candidates) {
    const host = extractHostFromUrlOrText(c);
    if (host) return host;
  }
  return '';
}

function findMatchingHwDeviceId(sourceName, rtspHost = '', allowFirstFallback = false) {
  const list = obsPtzState.devices;
  if (!list.length) return '';

  // 1. Saved manual mapping from localStorage
  const savedId = sourceName ? obsPtzState.sourceDeviceMap[sourceName] : '';
  if (savedId && list.some((d) => d.id === String(savedId))) {
    return String(savedId);
  }

  // 2. Exact case-insensitive OBS source match (obs-ptz v0.10 returns raw.source)
  const srcLower = String(sourceName || '').trim().toLowerCase();
  const bySource = srcLower ? list.find((d) => d.source && d.source.trim().toLowerCase() === srcLower) : null;
  if (bySource) return bySource.id;

  // 3. Exact case-insensitive device name match
  const exact = srcLower ? list.find((d) => d.name.trim().toLowerCase() === srcLower) : null;
  if (exact) return exact.id;

  // 4. RTSP host IP match
  const hostLower = String(rtspHost || '').trim().toLowerCase();
  if (hostLower) {
    const byHost = list.find((d) => {
      const devHost = getHwDeviceHost(d);
      return devHost && devHost === hostLower;
    });
    if (byHost) return byHost.id;
  }

  // 5. Partial source/name match
  const partial = srcLower
    ? list.find((d) => {
        const s = (d.source || '').toLowerCase();
        const n = (d.name || '').toLowerCase();
        return (s && (s.includes(srcLower) || srcLower.includes(s))) || n.includes(srcLower) || srcLower.includes(n);
      })
    : null;
  if (partial) return partial.id;

  return allowFirstFallback ? list[0].id : '';
}

function buildHwDevicePayload(deviceId, extra = {}) {
  const dev = obsPtzState.devices.find((d) => d.id === String(deviceId));
  const raw = dev?.raw || {};
  const payload = { ...extra };
  if ('device' in raw) payload.device = raw.device;
  else if ('device_id' in raw) payload.device_id = raw.device_id;
  else if ('deviceId' in raw) payload.deviceId = raw.deviceId;
  else if ('id' in raw) payload.id = raw.id;
  else payload.device = String(deviceId);
  return payload;
}

async function discoverObsPtzDevices() {
  if (state.obsStatus !== 'connected' || !state.obs?.identified) {
    obsPtzState.available = false;
    obsPtzState.devices = [];
    obsPtzState.lastDiscoveryError = '';
    return [];
  }

  const listCandidates = obsPtzState.listReqName
    ? [obsPtzState.listReqName]
    : ['ptz_list_devices', 'ptz_get_devices', 'ptz_device_list', 'get_devices'];
  const vendors = obsPtzState.vendorName ? [obsPtzState.vendorName] : OBS_PTZ_VENDOR_CANDIDATES;
  let foundVendorWithUnknownReq = null;
  let lastErrMsg = '';

  for (const vendor of vendors) {
    for (const reqName of listCandidates) {
      try {
        const res = await state.obs.call('CallVendorRequest', {
          vendorName: vendor,
          requestType: reqName,
          requestData: {},
        });
        const data = res?.responseData || res || {};
        if (data && typeof data === 'object' && data.error) {
          const vMsg = String(data.message || data.error);
          lastErrMsg = vMsg;
          obsPtzState.vendorName = vendor;
          foundVendorWithUnknownReq = vendor;
          continue;
        }
        obsPtzState.vendorName = vendor;
        obsPtzState.listReqName = reqName;
        obsPtzState.available = true;
        obsPtzState.lastDiscoveryError = '';
        const list = extractDeviceArrayFromResponse(data)
          .map(normalizeObsPtzDevice)
          .filter(Boolean);
        obsPtzState.devices = list;
        return list;
      } catch (err) {
        const msg = String(err?.message || '');
        const msgLower = msg.toLowerCase();
        lastErrMsg = msg;
        // Vendor exists even if this specific list request name wasn't found
        if (msgLower.includes('request') && (msgLower.includes('not found') || msgLower.includes('unknown'))) {
          obsPtzState.vendorName = vendor;
          foundVendorWithUnknownReq = vendor;
          continue;
        }
        if (msgLower.includes('vendor')) {
          break;
        }
      }
    }
  }

  obsPtzState.available = false;
  obsPtzState.devices = [];
  if (foundVendorWithUnknownReq) {
    obsPtzState.lastDiscoveryError = `Found obs-ptz vendor "${foundVendorWithUnknownReq}", but no supported device list request responded (${lastErrMsg || 'unknown request'}).`;
    console.warn('[obs-ptz Discovery]', obsPtzState.lastDiscoveryError);
  } else {
    obsPtzState.lastDiscoveryError = lastErrMsg || '';
  }
  return [];
}

function populateHwDeviceSelector(preferredSourceName, opts = {}) {
  if (!el.selectPtzHwDevice) return '';
  const { preserveSelection = false, rtspHost = '' } = opts || {};
  el.selectPtzHwDevice.innerHTML = '';
  const list = obsPtzState.devices;
  if (!list.length) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'No obs-ptz cameras';
    el.selectPtzHwDevice.appendChild(opt);
    obsPtzState.activeDeviceId = '';
    return '';
  }

  let matchedId = '';
  if (preserveSelection && obsPtzState.activeDeviceId && list.some((d) => d.id === obsPtzState.activeDeviceId)) {
    matchedId = obsPtzState.activeDeviceId;
  } else {
    matchedId = findMatchingHwDeviceId(preferredSourceName, rtspHost, true);
  }

  list.forEach((dev) => {
    const opt = document.createElement('option');
    opt.value = dev.id;
    opt.textContent =
      dev.source && dev.source.toLowerCase() !== dev.name.toLowerCase()
        ? `${dev.source} — ${dev.name}`
        : dev.name;
    el.selectPtzHwDevice.appendChild(opt);
  });
  el.selectPtzHwDevice.value = matchedId;
  obsPtzState.activeDeviceId = matchedId;
  return matchedId;
}

function updateHwAbsPreviewButton() {
  if (!el.btnPtzHwAbsPreview) return;
  const on = !!obsPtzState.absPreviewMode;
  el.btnPtzHwAbsPreview.classList.toggle('calibrated', on);
  el.btnPtzHwAbsPreview.setAttribute('aria-pressed', on ? 'true' : 'false');
  el.btnPtzHwAbsPreview.textContent = on ? 'Abs Preview: On' : 'Abs Preview';
}

function updateHwStatusBadge() {
  if (!el.ptzHwStatusBadge) return;
  const dev = obsPtzState.devices.find((d) => d.id === obsPtzState.activeDeviceId);
  const online = dev ? dev.connected !== false && obsPtzState.connected !== false : obsPtzState.connected;
  el.ptzHwStatusBadge.textContent = online ? 'Connected' : 'Offline';
  el.ptzHwStatusBadge.classList.toggle('offline', !online);
  if (el.btnPtzHwCalibrate) {
    const hasAbs = !!getActiveHwCalibration();
    const hasVel = !!getActiveHwVelCalibration();
    const hasCal = hasAbs || hasVel;
    el.btnPtzHwCalibrate.classList.toggle('calibrated', hasCal);
    el.btnPtzHwCalibrate.textContent = hasCal ? 'Calibrated' : 'Calibrate';
    const parts = [];
    if (hasAbs) parts.push('Abs');
    if (hasVel) parts.push('Vel');
    el.btnPtzHwCalibrate.title = hasCal
      ? `Calibrated (${parts.join(' + ')}) — tap to view or re-calibrate`
      : 'Auto-Calibrate ONVIF PTZ (Absolute + Velocity)';
  }
  updateHwAbsPreviewButton();
}

function formatPtzSigned(val, decimals = 3) {
  const n = Number(val);
  if (!Number.isFinite(n)) return '+0.000';
  return `${n >= 0 ? '+' : ''}${n.toFixed(decimals)}`;
}

function updateHwPositionReadout() {
  if (!isHwPtzMode()) return;
  const { pan, tilt, zoom } = obsPtzState.position;
  if (el.ptzZoomIndicator) {
    el.ptzZoomIndicator.textContent = `P ${formatPtzSigned(pan, 2)} T ${formatPtzSigned(tilt, 2)} Z ${Number(zoom || 0).toFixed(2)}`;
  }
  if (el.ptzZoomLevelText) {
    el.ptzZoomLevelText.textContent = `Z ${Number(zoom || 0).toFixed(3)}`;
  }
  if (el.sliderPtzZoom && !obsPtzState.isZoomSliderDragging) {
    el.sliderPtzZoom.min = '0';
    el.sliderPtzZoom.max = '1';
    el.sliderPtzZoom.step = '0.01';
    el.sliderPtzZoom.value = String(Math.max(0, Math.min(1, Number(zoom) || 0)));
  }
  if (el.hikPanXText) el.hikPanXText.textContent = `P: ${formatPtzSigned(pan, 3)}`;
  if (el.hikPanYText) el.hikPanYText.textContent = `T: ${formatPtzSigned(tilt, 3)}`;
  updateHwStatusBadge();
}

function startHwPreviewPolling() {
  if (!isHwPtzMode() || !activePtzSession?.sourceName) return;
  if (isPtzWebRtcPlaying()) return;
  if (obsPtzState.previewSettleTimer) {
    clearTimeout(obsPtzState.previewSettleTimer);
    obsPtzState.previewSettleTimer = null;
  }
  if (obsPtzState.previewPollTimer) return;
  const src = activePtzSession.sourceName;
  obsPtzState.previewPollTimer = setInterval(async () => {
    if (!isHwPtzMode() || !activePtzSession || activePtzSession.sourceName !== src || isPtzWebRtcPlaying()) {
      stopHwPreviewPolling(false);
      return;
    }
    if (obsPtzState.absPreviewGesture) return;
    if (obsPtzState.isPreviewPolling) return;
    obsPtzState.isPreviewPolling = true;
    try {
      await Promise.allSettled([
        fetchPtzPreviewFrame(src, true, { width: 640, skipCache: true }),
        fetchHwPtzState(),
      ]);
    } finally {
      obsPtzState.isPreviewPolling = false;
    }
  }, OBS_PTZ_PREVIEW_POLL_MS);
}

function stopHwPreviewPolling(withSettleFrame = true) {
  if (obsPtzState.previewSettleTimer) {
    clearTimeout(obsPtzState.previewSettleTimer);
    obsPtzState.previewSettleTimer = null;
  }
  if (!withSettleFrame || !isHwPtzMode() || !activePtzSession?.sourceName || isPtzWebRtcPlaying()) {
    if (obsPtzState.previewPollTimer) {
      clearInterval(obsPtzState.previewPollTimer);
      obsPtzState.previewPollTimer = null;
    }
    return;
  }
  if (!obsPtzState.previewPollTimer) {
    startHwPreviewPolling();
  }
  const src = activePtzSession.sourceName;
  obsPtzState.previewSettleTimer = setTimeout(() => {
    obsPtzState.previewSettleTimer = null;
    if (obsPtzState.previewPollTimer) {
      clearInterval(obsPtzState.previewPollTimer);
      obsPtzState.previewPollTimer = null;
    }
    if (isHwPtzMode() && activePtzSession?.sourceName === src && !isPtzWebRtcPlaying()) {
      fetchPtzPreviewFrame(src, true, { width: 1280, skipCache: false });
      fetchHwPtzState();
    }
  }, 3000);
}

async function flushHwPtzMoves() {
  if (obsPtzState.isMoveInFlight) return;
  obsPtzState.isMoveInFlight = true;
  try {
    while (obsPtzState.pendingMove) {
      const cmd = obsPtzState.pendingMove;
      obsPtzState.pendingMove = null;
      if (!obsPtzState.available || !obsPtzState.activeDeviceId) break;
      if (!cmd.isStop && cmd.gen !== obsPtzState.stopGeneration) continue;

      obsPtzState.lastMoveKey = cmd.key;
      obsPtzState.lastMoveSentAt = Date.now();
      try {
        const payload = buildHwDevicePayload(obsPtzState.activeDeviceId, {
          pan: cmd.pan,
          tilt: cmd.tilt,
          zoom: cmd.zoom,
        });
        await callObsPtzVendorFallback('moveReqName', ['ptz_move', 'ptz_pantilt'], payload);
      } catch (err) {
        if (cmd.isStop) {
          if (obsPtzState.stopReqName) {
            await callObsPtzVendor(obsPtzState.stopReqName, buildHwDevicePayload(obsPtzState.activeDeviceId)).catch(() => null);
          } else {
            try {
              await callObsPtzVendorFallback('stopReqName', ['ptz_stop', 'stop'], buildHwDevicePayload(obsPtzState.activeDeviceId));
            } catch (_) {
              console.warn('[obs-ptz Stop Failed]', err?.message || err);
            }
          }
        } else {
          console.warn('[obs-ptz Move Failed]', err?.message || err);
          showPtzBanner(`ONVIF PTZ move failed: ${err?.message || err}`, true);
        }
      }
    }
  } finally {
    obsPtzState.isMoveInFlight = false;
    if (obsPtzState.pendingMove) {
      flushHwPtzMoves();
    }
  }
}

function sendHwPtzVelocity(pan, tilt, zoom, force = false) {
  if (!obsPtzState.available || !obsPtzState.activeDeviceId) return Promise.resolve();
  const p = Math.max(-1, Math.min(1, Math.round(Number(pan || 0) * 100) / 100));
  const t = Math.max(-1, Math.min(1, Math.round(Number(tilt || 0) * 100) / 100));
  const z = Math.max(-1, Math.min(1, Math.round(Number(zoom || 0) * 100) / 100));
  const isStop = p === 0 && t === 0 && z === 0;
  const key = `${p},${t},${z}`;
  const now = Date.now();

  if (!force && !isStop) {
    if (key === obsPtzState.lastMoveKey && now - obsPtzState.lastMoveSentAt < 250) return Promise.resolve();
    if (now - obsPtzState.lastMoveSentAt < OBS_PTZ_MOVE_THROTTLE_MS) return Promise.resolve();
  }

  if (isStop) {
    obsPtzState.stopGeneration += 1;
  } else {
    notifyPtzUserActionBroadcast(obsPtzState.activeDeviceId);
    startHwPreviewPolling();
  }

  obsPtzState.pendingMove = {
    pan: p,
    tilt: t,
    zoom: z,
    isStop,
    key,
    gen: obsPtzState.stopGeneration,
  };
  return flushHwPtzMoves();
}

async function stopHwPtzMovement() {
  if (obsPtzState.wheelStopTimer) {
    clearTimeout(obsPtzState.wheelStopTimer);
    obsPtzState.wheelStopTimer = null;
  }
  if (obsPtzState.pinchStopTimer) {
    clearTimeout(obsPtzState.pinchStopTimer);
    obsPtzState.pinchStopTimer = null;
  }
  obsPtzState.lastWheelZoomDir = 0;
  hideHwDragIndicator();
  stopHwPreviewPolling(true);
  if (!obsPtzState.available || !obsPtzState.activeDeviceId) {
    obsPtzState.pendingMove = null;
    return;
  }
  obsPtzState.stopGeneration += 1;
  obsPtzState.pendingMove = {
    pan: 0,
    tilt: 0,
    zoom: 0,
    isStop: true,
    key: '0,0,0',
    gen: obsPtzState.stopGeneration,
  };
  await flushHwPtzMoves();
}

async function triggerHwPtzHome() {
  if (!obsPtzState.available || !obsPtzState.activeDeviceId) return;
  notifyPtzUserActionBroadcast(obsPtzState.activeDeviceId, true);
  startHwPreviewPolling();
  try {
    await callObsPtzVendorFallback('homeReqName', ['ptz_home', 'ptz_move_home', 'home'], buildHwDevicePayload(obsPtzState.activeDeviceId));
    showPtzBanner('✓ Sent Home command to camera', false);
    stopHwPreviewPolling(true);
  } catch (err) {
    stopHwPreviewPolling(false);
    showPtzBanner(`Home command unavailable: ${err?.message || err}`, true);
  }
}

async function triggerHwPtzAutoFocus() {
  if (!obsPtzState.available || !obsPtzState.activeDeviceId) return;
  try {
    await callObsPtzVendorFallback(
      'focusReqName',
      ['ptz_autofocus', 'ptz_focus_auto', 'autofocus'],
      buildHwDevicePayload(obsPtzState.activeDeviceId)
    );
    showPtzBanner('✓ Auto-Focus triggered', false);
  } catch (err) {
    showPtzBanner(`Auto-Focus unavailable: ${err?.message || err}`, true);
  }
}

async function moveHwPtzAbsZoom(zoomVal) {
  if (!obsPtzState.available || !obsPtzState.activeDeviceId) return;
  notifyPtzUserActionBroadcast(obsPtzState.activeDeviceId, true);
  startHwPreviewPolling();
  try {
    await callObsPtzVendorFallback(
      'absReqName',
      ['ptz_move_abs', 'ptz_set_position'],
      buildHwDevicePayload(obsPtzState.activeDeviceId, { zoom: zoomVal })
    );
    stopHwPreviewPolling(true);
  } catch (err) {
    stopHwPreviewPolling(false);
    showPtzBanner(`Direct zoom not supported: ${err?.message || err}`, true);
  }
}

// --- ONVIF PTZ Local Auto-Calibration (100% LAN, OBS Persistent Data Storage) ---
const OBS_PTZ_CAL_SLOT = 'obs_blade_ptz_cal_v1';
const OBS_PTZ_CAL_VEL_SLOT = 'obs_blade_ptz_cal_vel_v1';
const OBS_PTZ_PRESET_NAMES_SLOT = 'obs_blade_ptz_preset_names_v1';
const OBS_PTZ_CAL_REALM = 'OBS_WEBSOCKET_DATA_REALM_GLOBAL';
const OBS_PTZ_CAL_FALLBACK_KEY = 'obs_blade_ptz_cal_fallback_v1';
const OBS_PTZ_CAL_VEL_FALLBACK_KEY = 'obs_blade_ptz_cal_vel_fallback_v1';
const OBS_PTZ_PRESET_NAMES_FALLBACK_KEY = 'obs_blade_ptz_preset_names_fallback_v1';
const OBS_PTZ_CAL_ABS_MAX_MS = 5 * 60 * 1000;
const OBS_PTZ_CAL_VEL_MAX_MS = 5 * 60 * 1000;
const OBS_PTZ_CAL_MAX_MS = OBS_PTZ_CAL_ABS_MAX_MS;

function loadHwAbsPreviewPref() {
  try {
    return localStorage.getItem(OBS_PTZ_ABS_PREVIEW_KEY) === '1';
  } catch (_) {
    return false;
  }
}

function saveHwAbsPreviewPref(enabled) {
  try {
    localStorage.setItem(OBS_PTZ_ABS_PREVIEW_KEY, enabled ? '1' : '0');
  } catch (_) {}
}

function isHwAbsPreviewActive() {
  return (
    isHwPtzMode() &&
    !!obsPtzState.absPreviewMode &&
    !isPtzWebRtcPlaying() &&
    !!getActiveHwCalibration()?.supportsAbs
  );
}

function applyHwAbsPreviewTransform(g) {
  if (!el.ptzLiveImg || !g) return;
  el.ptzLiveImg.style.transition = 'none';
  el.ptzLiveImg.style.transformOrigin = 'center center';
  el.ptzLiveImg.style.transform = `translate3d(${Math.round(g.txPx * 10) / 10}px, ${Math.round(g.tyPx * 10) / 10}px, 0) scale(${g.scale.toFixed(4)})`;
}

function clearHwAbsPreviewTransform() {
  if (!el.ptzLiveImg) return;
  el.ptzLiveImg.style.transition = '';
  el.ptzLiveImg.style.transformOrigin = '';
  el.ptzLiveImg.style.transform = '';
}

const PTZ_CAL_CLIENT_ID = `ptz-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
const PTZ_CAL_EVENT_PREFIX = 'obs_blade_ptz_';
const PTZ_CAL_EXTERNAL_POS_THRESHOLD = 0.08;
let ptzCalLastUserActionBroadcastAt = 0;

const ptzCalRuntime = {
  running: false,
  cancelRequested: false,
  cancelReason: '',
  skipReturnToStart: false,
  lastExpectedPos: null,
  hasExpectedPos: false,
  lastPhase: '',
  lastPct: 0,
  lastBroadcastAt: 0,
  heartbeatTimer: null,
  startConfirmArmed: false,
  startConfirmTimer: null,
  startConfirmPrevText: 'Start Calibration',
  pendingResult: null,
  deviceId: '',
  sourceName: '',
  canvas: null,
  ctx: null,
  scaleCanvas: null,
  scaleCtx: null,
};

const ptzCalRemote = {
  running: false,
  deviceId: '',
  sourceName: '',
  phase: '',
  pct: 0,
  senderId: '',
  lastSeenAt: 0,
  expireTimer: null,
};

function resetPtzCalStartConfirm() {
  if (ptzCalRuntime.startConfirmTimer) {
    clearTimeout(ptzCalRuntime.startConfirmTimer);
    ptzCalRuntime.startConfirmTimer = null;
  }
  if (ptzCalRuntime.startConfirmArmed) {
    ptzCalRuntime.startConfirmArmed = false;
    if (el.btnPtzCalStart && !ptzCalRuntime.running) {
      el.btnPtzCalStart.textContent = ptzCalRuntime.startConfirmPrevText || 'Start Calibration';
    }
  }
}

function broadcastPtzCalEvent(eventData) {
  if (state.obsStatus !== 'connected' || !state.obs?.identified) return;
  try {
    state.obs.call('BroadcastCustomEvent', { eventData }).catch(() => {});
  } catch (_) {}
}

function notifyPtzUserActionBroadcast(deviceId, force = false) {
  if (!deviceId) return;
  if (ptzCalRuntime.running) {
    ptzCalRuntime.cancelRequested = true;
    ptzCalRuntime.cancelReason = 'external_user';
    ptzCalRuntime.skipReturnToStart = true;
    return;
  }
  const now = Date.now();
  if (!force && now - ptzCalLastUserActionBroadcastAt < 400) return;
  ptzCalLastUserActionBroadcastAt = now;
  broadcastPtzCalEvent({
    type: `${PTZ_CAL_EVENT_PREFIX}user_action`,
    deviceId,
    senderId: PTZ_CAL_CLIENT_ID,
    ts: now,
  });
}

function updateRemotePtzCalBanner() {
  if (!el.ptzCalRemoteBanner) return;
  const active = ptzCalRemote.running && !ptzCalRuntime.running && Date.now() - ptzCalRemote.lastSeenAt < 10000;
  if (!active) {
    el.ptzCalRemoteBanner.style.display = 'none';
    return;
  }
  const pctText = Number.isFinite(ptzCalRemote.pct) ? ` ${Math.round(ptzCalRemote.pct)}%` : '';
  const phaseText = ptzCalRemote.phase ? ` — ${ptzCalRemote.phase}` : '';
  if (el.ptzCalRemoteText) {
    el.ptzCalRemoteText.textContent = `Calibration running on another device (${pctText.trim() || 'active'})${phaseText}`;
  }
  el.ptzCalRemoteBanner.style.display = 'flex';
}

function requestRemotePtzCalCancel() {
  const targetDevice = ptzCalRemote.deviceId || obsPtzState.activeDeviceId;
  if (!targetDevice) return;
  broadcastPtzCalEvent({
    type: `${PTZ_CAL_EVENT_PREFIX}cal_cancel`,
    deviceId: targetDevice,
    senderId: PTZ_CAL_CLIENT_ID,
    ts: Date.now(),
  });
  showPtzBanner('Sent cancel request to running calibration', false);
}

function broadcastPtzCalState(running) {
  const now = Date.now();
  ptzCalRuntime.lastBroadcastAt = now;
  broadcastPtzCalEvent({
    type: `${PTZ_CAL_EVENT_PREFIX}cal_state`,
    running: !!running,
    deviceId: ptzCalRuntime.deviceId || obsPtzState.activeDeviceId || '',
    sourceName: ptzCalRuntime.sourceName || activePtzSession?.sourceName || '',
    phase: ptzCalRuntime.lastPhase || '',
    pct: ptzCalRuntime.lastPct || 0,
    senderId: PTZ_CAL_CLIENT_ID,
    ts: now,
  });
}

function handleObsPtzCalCustomEvent(data) {
  const ev = data?.eventData;
  if (!ev || typeof ev !== 'object' || typeof ev.type !== 'string') return;
  if (!ev.type.startsWith(PTZ_CAL_EVENT_PREFIX)) return;
  if (ev.senderId === PTZ_CAL_CLIENT_ID) return;

  if (ev.type === `${PTZ_CAL_EVENT_PREFIX}cal_state`) {
    if (ev.running) {
      ptzCalRemote.running = true;
      ptzCalRemote.deviceId = ev.deviceId || '';
      ptzCalRemote.sourceName = ev.sourceName || '';
      ptzCalRemote.phase = ev.phase || '';
      ptzCalRemote.pct = Number(ev.pct) || 0;
      ptzCalRemote.senderId = ev.senderId || '';
      ptzCalRemote.lastSeenAt = Date.now();
      if (ptzCalRemote.expireTimer) clearTimeout(ptzCalRemote.expireTimer);
      ptzCalRemote.expireTimer = setTimeout(() => {
        ptzCalRemote.running = false;
        updateRemotePtzCalBanner();
      }, 10000);
    } else {
      ptzCalRemote.running = false;
      if (ptzCalRemote.expireTimer) {
        clearTimeout(ptzCalRemote.expireTimer);
        ptzCalRemote.expireTimer = null;
      }
    }
    updateRemotePtzCalBanner();
    return;
  }

  if (ev.type === `${PTZ_CAL_EVENT_PREFIX}cal_cancel`) {
    if (ptzCalRuntime.running && (!ev.deviceId || ev.deviceId === ptzCalRuntime.deviceId)) {
      ptzCalRuntime.cancelRequested = true;
      ptzCalRuntime.cancelReason = 'remote_cancel';
      ptzCalRuntime.skipReturnToStart = false;
      setPtzCalUiProgress('Canceled from another device. Returning camera...', ptzCalRuntime.lastPct || 99);
    }
    return;
  }

  if (ev.type === `${PTZ_CAL_EVENT_PREFIX}user_action`) {
    if (ptzCalRuntime.running && (!ev.deviceId || ev.deviceId === ptzCalRuntime.deviceId)) {
      ptzCalRuntime.cancelRequested = true;
      ptzCalRuntime.cancelReason = 'external_user';
      ptzCalRuntime.skipReturnToStart = true;
      setPtzCalUiProgress('Another device took control — stopping...', ptzCalRuntime.lastPct || 99);
    }
  }
}

async function checkExternalPtzMoveBeforeStep() {
  if (ptzCalRuntime.cancelRequested) throw new Error('__CAL_CANCELED__');
  if (!ptzCalRuntime.hasExpectedPos || !ptzCalRuntime.lastExpectedPos) return;
  await fetchHwPtzState().catch(() => {});
  if (ptzCalRuntime.cancelRequested) throw new Error('__CAL_CANCELED__');
  const exp = ptzCalRuntime.lastExpectedPos;
  const cur = obsPtzState.position;
  const dp = Math.abs((Number(cur.pan) || 0) - (Number(exp.pan) || 0));
  const dt = Math.abs((Number(cur.tilt) || 0) - (Number(exp.tilt) || 0));
  const dz = Math.abs((Number(cur.zoom) || 0) - (Number(exp.zoom) || 0));
  if (
    dp > PTZ_CAL_EXTERNAL_POS_THRESHOLD ||
    dt > PTZ_CAL_EXTERNAL_POS_THRESHOLD ||
    dz > PTZ_CAL_EXTERNAL_POS_THRESHOLD
  ) {
    ptzCalRuntime.cancelRequested = true;
    ptzCalRuntime.cancelReason = 'external_move';
    ptzCalRuntime.skipReturnToStart = true;
    throw new Error('__CAL_CANCELED__');
  }
}

function getActiveHwCalibration() {
  const id = obsPtzState.activeDeviceId;
  if (!id || !obsPtzState.calibrations) return null;
  const cal = obsPtzState.calibrations[id];
  return cal && typeof cal === 'object' ? cal : null;
}

function getActiveHwVelCalibration() {
  const id = obsPtzState.activeDeviceId;
  if (!id || !obsPtzState.velCalibrations) return null;
  const cal = obsPtzState.velCalibrations[id];
  return cal && typeof cal === 'object' ? cal : null;
}

async function loadObsCalSlot(slotName, fallbackKey) {
  let loaded = null;
  if (state.obsStatus === 'connected' && state.obs?.identified) {
    try {
      const res = await state.obs.call('GetPersistentData', {
        realm: OBS_PTZ_CAL_REALM,
        slotName,
      });
      if (res?.slotValue && typeof res.slotValue === 'object') {
        loaded = res.slotValue;
      } else if (typeof res?.slotValue === 'string') {
        const parsed = JSON.parse(res.slotValue);
        if (parsed && typeof parsed === 'object') loaded = parsed;
      }
    } catch (err) {
      console.warn(`[PTZ Cal] GetPersistentData(${slotName}) fallback:`, err?.message || err);
    }
  }
  if (!loaded) {
    try {
      const raw = localStorage.getItem(fallbackKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') loaded = parsed;
      }
    } catch (_) {}
  }
  return loaded && typeof loaded === 'object' ? loaded : {};
}

async function persistObsCalSlot(slotName, fallbackKey, payload) {
  try {
    localStorage.setItem(fallbackKey, JSON.stringify(payload || {}));
  } catch (_) {}
  if (state.obsStatus === 'connected' && state.obs?.identified) {
    await state.obs.call('SetPersistentData', {
      realm: OBS_PTZ_CAL_REALM,
      slotName,
      slotValue: payload || {},
    });
    return true;
  }
  return false;
}

async function loadObsPtzCalibrationsFromObs(force = false) {
  if (obsPtzState.calibrationsLoaded && !force) return obsPtzState.calibrations;
  const [absMap, velMap, nameMap] = await Promise.all([
    loadObsCalSlot(OBS_PTZ_CAL_SLOT, OBS_PTZ_CAL_FALLBACK_KEY),
    loadObsCalSlot(OBS_PTZ_CAL_VEL_SLOT, OBS_PTZ_CAL_VEL_FALLBACK_KEY),
    loadObsCalSlot(OBS_PTZ_PRESET_NAMES_SLOT, OBS_PTZ_PRESET_NAMES_FALLBACK_KEY),
  ]);
  obsPtzState.calibrations = absMap;
  obsPtzState.velCalibrations = velMap;
  obsPtzState.presetNameOverrides = nameMap;
  obsPtzState.calibrationsLoaded = true;
  updateHwStatusBadge();
  return obsPtzState.calibrations;
}

async function persistObsPtzCalibrationsMap() {
  return persistObsCalSlot(OBS_PTZ_CAL_SLOT, OBS_PTZ_CAL_FALLBACK_KEY, obsPtzState.calibrations || {});
}

async function persistObsPtzVelCalibrationsMap() {
  return persistObsCalSlot(OBS_PTZ_CAL_VEL_SLOT, OBS_PTZ_CAL_VEL_FALLBACK_KEY, obsPtzState.velCalibrations || {});
}

async function persistObsPtzPresetNamesMap() {
  return persistObsCalSlot(OBS_PTZ_PRESET_NAMES_SLOT, OBS_PTZ_PRESET_NAMES_FALLBACK_KEY, obsPtzState.presetNameOverrides || {});
}

function getHwPresetDisplayName(preset) {
  if (!preset) return '';
  const devId = obsPtzState.activeDeviceId;
  const ov = devId && obsPtzState.presetNameOverrides?.[devId]?.[String(preset.id)];
  return typeof ov === 'string' && ov.trim() ? ov.trim() : (preset.name || `Preset ${preset.slot}`);
}

function hasHwPresetTempName(preset) {
  if (!preset) return false;
  const devId = obsPtzState.activeDeviceId;
  const ov = devId && obsPtzState.presetNameOverrides?.[devId]?.[String(preset.id)];
  return typeof ov === 'string' && ov.trim().length > 0;
}

async function setHwPresetNameOverride(deviceId, presetId, name) {
  if (!deviceId || presetId == null) return false;
  if (!obsPtzState.presetNameOverrides || typeof obsPtzState.presetNameOverrides !== 'object') {
    obsPtzState.presetNameOverrides = {};
  }
  if (!obsPtzState.presetNameOverrides[deviceId] || typeof obsPtzState.presetNameOverrides[deviceId] !== 'object') {
    obsPtzState.presetNameOverrides[deviceId] = {};
  }
  obsPtzState.presetNameOverrides[deviceId][String(presetId)] = String(name).trim();
  return persistObsPtzPresetNamesMap();
}

async function clearHwPresetNameOverride(deviceId, presetId) {
  if (!deviceId || presetId == null) return false;
  const devMap = obsPtzState.presetNameOverrides?.[deviceId];
  if (!devMap || !(String(presetId) in devMap)) return false;
  delete devMap[String(presetId)];
  if (Object.keys(devMap).length === 0) {
    delete obsPtzState.presetNameOverrides[deviceId];
  }
  return persistObsPtzPresetNamesMap();
}

function calLerp(a, b, t) {
  return a + (b - a) * t;
}

function interpolateCalCurve(points, xKey, yKey, xVal) {
  if (!Array.isArray(points) || points.length === 0) return null;
  if (points.length === 1) return Number(points[0][yKey]);
  if (xVal <= points[0][xKey]) return Number(points[0][yKey]);
  const last = points[points.length - 1];
  if (xVal >= last[xKey]) return Number(last[yKey]);
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i];
    const p1 = points[i + 1];
    if (xVal >= p0[xKey] && xVal <= p1[xKey]) {
      const span = p1[xKey] - p0[xKey];
      const t = span > 1e-6 ? (xVal - p0[xKey]) / span : 0;
      return calLerp(Number(p0[yKey]), Number(p1[yKey]), t);
    }
  }
  return Number(last[yKey]);
}

function calZoomToMag(cal, z) {
  const pts = cal?.zoomCurve;
  if (!Array.isArray(pts) || pts.length < 2) {
    return 1 + Math.max(0, Math.min(1, Number(z) || 0)) * 9;
  }
  const m = interpolateCalCurve(pts, 'z', 'mag', Math.max(0, Math.min(1, Number(z) || 0)));
  return Math.max(1, m || 1);
}

function calMagToZoom(cal, mag) {
  const pts = cal?.zoomCurve;
  if (!Array.isArray(pts) || pts.length < 2) {
    return Math.max(0, Math.min(1, ((Number(mag) || 1) - 1) / 9));
  }
  const z = interpolateCalCurve(pts, 'mag', 'z', Math.max(pts[0].mag, Math.min(pts[pts.length - 1].mag, Number(mag) || 1)));
  return Math.max(0, Math.min(1, z ?? 0));
}

function getCalPanTiltPerScreen(cal, z) {
  const pts = cal?.panTiltCurve;
  const clampedZ = Math.max(0, Math.min(1, Number(z) || 0));
  if (!Array.isArray(pts) || pts.length === 0) {
    return { panPerW: 0.25, tiltPerH: 0.2 };
  }
  const panPerW = interpolateCalCurve(pts, 'z', 'panPerW', clampedZ);
  const tiltPerH = interpolateCalCurve(pts, 'z', 'tiltPerH', clampedZ);
  return {
    panPerW: Math.max(0.002, Math.min(2.0, panPerW || 0.2)),
    tiltPerH: Math.max(0.002, Math.min(2.0, tiltPerH || 0.16)),
  };
}

function sendHwAbsMoveQueued(fields, force = false) {
  if (!obsPtzState.available || !obsPtzState.activeDeviceId) return;
  const now = Date.now();
  const payload = {};
  if (typeof fields.pan === 'number' && Number.isFinite(fields.pan)) {
    payload.pan = Math.max(-1, Math.min(1, Number(fields.pan.toFixed(5))));
  }
  if (typeof fields.tilt === 'number' && Number.isFinite(fields.tilt)) {
    payload.tilt = Math.max(-1, Math.min(1, Number(fields.tilt.toFixed(5))));
  }
  if (typeof fields.zoom === 'number' && Number.isFinite(fields.zoom)) {
    payload.zoom = Math.max(0, Math.min(1, Number(fields.zoom.toFixed(5))));
  }
  if (Object.keys(payload).length === 0) return;
  obsPtzState.calAbsPending = payload;
  if (!force && now - obsPtzState.calAbsLastSentAt < 160) return;
  flushHwAbsMoveQueue();
}

async function flushHwAbsMoveQueue() {
  if (obsPtzState.calAbsInFlight) return;
  obsPtzState.calAbsInFlight = true;
  try {
    while (obsPtzState.calAbsPending && obsPtzState.available && obsPtzState.activeDeviceId) {
      const next = obsPtzState.calAbsPending;
      obsPtzState.calAbsPending = null;
      obsPtzState.calAbsLastSentAt = Date.now();
      notifyPtzUserActionBroadcast(obsPtzState.activeDeviceId);
      startHwPreviewPolling();
      await callObsPtzVendorFallback(
        'absReqName',
        ['ptz_move_abs', 'ptz_set_position'],
        buildHwDevicePayload(obsPtzState.activeDeviceId, next)
      );
      if (next.pan != null) obsPtzState.position.pan = next.pan;
      if (next.tilt != null) obsPtzState.position.tilt = next.tilt;
      if (next.zoom != null) obsPtzState.position.zoom = next.zoom;
      updateHwPositionReadout();
    }
  } catch (err) {
    console.warn('[obs-ptz Cal Abs Move Failed]', err?.message || err);
  } finally {
    obsPtzState.calAbsInFlight = false;
  }
}

async function commitHwAbsPreviewGesture() {
  const g = obsPtzState.absPreviewGesture;
  obsPtzState.absPreviewGesture = null;
  if (!g) return;

  const src = activePtzSession?.sourceName;
  const cal = getActiveHwCalibration();
  const payload = {};
  if (g.panChanged) payload.pan = Math.max(-1, Math.min(1, Number(g.targetPan.toFixed(5))));
  if (g.tiltChanged) payload.tilt = Math.max(-1, Math.min(1, Number(g.targetTilt.toFixed(5))));
  if (g.zoomChanged) payload.zoom = Math.max(0, Math.min(1, Number(g.targetZoom.toFixed(5))));

  if (!Object.keys(payload).length || !obsPtzState.available || !obsPtzState.activeDeviceId || !src) {
    clearHwAbsPreviewTransform();
    return;
  }

  const gen = ++obsPtzState.absPreviewGen;
  notifyPtzUserActionBroadcast(obsPtzState.activeDeviceId, true);
  try {
    await callObsPtzVendorFallback(
      'absReqName',
      ['ptz_move_abs', 'ptz_set_position'],
      buildHwDevicePayload(obsPtzState.activeDeviceId, payload)
    );
    if (payload.pan != null) obsPtzState.position.pan = payload.pan;
    if (payload.tilt != null) obsPtzState.position.tilt = payload.tilt;
    if (payload.zoom != null) obsPtzState.position.zoom = payload.zoom;
    updateHwPositionReadout();
  } catch (err) {
    console.warn('[obs-ptz Abs Preview Move Failed]', err?.message || err);
    if (gen === obsPtzState.absPreviewGen && !obsPtzState.absPreviewGesture) {
      clearHwAbsPreviewTransform();
    }
    return;
  }

  const waitMs = Math.min(1800, Math.max(350, Math.round((cal?.settleMs || 700) * 0.85)));
  await calSleep(waitMs);
  if (gen !== obsPtzState.absPreviewGen || obsPtzState.absPreviewGesture) return;
  if (!isHwPtzMode() || activePtzSession?.sourceName !== src || isPtzWebRtcPlaying()) {
    clearHwAbsPreviewTransform();
    return;
  }

  try {
    const res = await state.obs.call('GetSourceScreenshot', {
      sourceName: src,
      imageFormat: 'jpg',
      imageWidth: 640,
    });
    if (gen !== obsPtzState.absPreviewGen || obsPtzState.absPreviewGesture) return;
    if (res?.imageData && el.ptzLiveImg) {
      const preload = new Image();
      preload.src = res.imageData;
      try {
        await preload.decode();
      } catch (_) {}
      if (gen !== obsPtzState.absPreviewGen || obsPtzState.absPreviewGesture) return;
      el.ptzLiveImg.src = res.imageData;
      el.ptzLiveImg.style.display = 'block';
      if (el.ptzPreviewFallback) el.ptzPreviewFallback.style.display = 'none';
      clearHwAbsPreviewTransform();
    } else {
      clearHwAbsPreviewTransform();
    }
  } catch (_) {
    if (gen === obsPtzState.absPreviewGen && !obsPtzState.absPreviewGesture) {
      clearHwAbsPreviewTransform();
    }
  }
  stopHwPreviewPolling(true);
}

function calSleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function loadImageElementFromDataUrl(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode preview frame'));
    img.src = dataUrl;
  });
}

async function grabCalGrayFrame(sourceName, width = 320) {
  let res = null;
  let lastErr = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (ptzCalRuntime.cancelRequested) throw new Error('__CAL_CANCELED__');
    try {
      res = await state.obs.call(
        'GetSourceScreenshot',
        {
          sourceName,
          imageFormat: 'jpg',
          imageWidth: width,
        },
        8000
      );
      if (res?.imageData) break;
      lastErr = new Error('OBS returned empty screenshot');
    } catch (err) {
      lastErr = err;
    }
    if (attempt < 2) {
      await calSleepCancelable(350);
    }
  }
  if (!res?.imageData) throw lastErr || new Error('OBS returned empty screenshot');
  const img = await loadImageElementFromDataUrl(res.imageData);
  const w = Math.max(64, Math.round(width));
  const aspect = img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalHeight / img.naturalWidth : 9 / 16;
  const h = Math.max(48, Math.round(w * aspect));
  if (!ptzCalRuntime.canvas) {
    ptzCalRuntime.canvas = document.createElement('canvas');
    ptzCalRuntime.ctx = ptzCalRuntime.canvas.getContext('2d', { willReadFrequently: true });
  }
  ptzCalRuntime.canvas.width = w;
  ptzCalRuntime.canvas.height = h;
  ptzCalRuntime.ctx.drawImage(img, 0, 0, w, h);
  const rgba = ptzCalRuntime.ctx.getImageData(0, 0, w, h).data;
  const gray = new Float32Array(w * h);
  let sum = 0;
  let sumSq = 0;
  for (let i = 0; i < w * h; i++) {
    const g = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2];
    gray[i] = g;
    sum += g;
    sumSq += g * g;
  }
  const n = w * h;
  const mean = sum / n;
  const std = Math.sqrt(Math.max(0, sumSq / n - mean * mean));
  return { w, h, gray, std };
}

function calFrameMad(a, b) {
  if (!a || !b || a.w !== b.w || a.h !== b.h) return 999;
  let diff = 0;
  const n = a.gray.length;
  for (let i = 0; i < n; i += 2) {
    diff += Math.abs(a.gray[i] - b.gray[i]);
  }
  return diff / Math.ceil(n / 2);
}

function computePatchZncc(ref, rx, ry, cur, cx, cy, pw, ph, stride = 2) {
  let sumR = 0;
  let sumC = 0;
  let count = 0;
  for (let y = 0; y < ph; y += stride) {
    const rRow = (ry + y) * ref.w;
    const cRow = (cy + y) * cur.w;
    for (let x = 0; x < pw; x += stride) {
      sumR += ref.gray[rRow + rx + x];
      sumC += cur.gray[cRow + cx + x];
      count++;
    }
  }
  if (count < 16) return -1;
  const meanR = sumR / count;
  const meanC = sumC / count;
  let num = 0;
  let denR = 0;
  let denC = 0;
  for (let y = 0; y < ph; y += stride) {
    const rRow = (ry + y) * ref.w;
    const cRow = (cy + y) * cur.w;
    for (let x = 0; x < pw; x += stride) {
      const dr = ref.gray[rRow + rx + x] - meanR;
      const dc = cur.gray[cRow + cx + x] - meanC;
      num += dr * dc;
      denR += dr * dr;
      denC += dc * dc;
    }
  }
  const den = Math.sqrt(denR * denC);
  return den > 1e-4 ? num / den : -1;
}

function findCalTemplateShift(ref, cur, patchRatio = 0.42, maxShiftRatio = 0.34) {
  const w = ref.w;
  const h = ref.h;
  const pw = Math.max(32, Math.floor(w * patchRatio));
  const ph = Math.max(24, Math.floor(h * patchRatio));
  const rx = Math.floor((w - pw) / 2);
  const ry = Math.floor((h - ph) / 2);
  const maxSx = Math.min(rx - 1, Math.floor(w * maxShiftRatio));
  const maxSy = Math.min(ry - 1, Math.floor(h * maxShiftRatio));

  let bestScore = -2;
  let bestDx = 0;
  let bestDy = 0;

  // Coarse search (stride 4)
  for (let dy = -maxSy; dy <= maxSy; dy += 4) {
    for (let dx = -maxSx; dx <= maxSx; dx += 4) {
      const s = computePatchZncc(ref, rx, ry, cur, rx + dx, ry + dy, pw, ph, 4);
      if (s > bestScore) {
        bestScore = s;
        bestDx = dx;
        bestDy = dy;
      }
    }
  }

  // Fine search (stride 1 around best coarse)
  const fx0 = Math.max(-maxSx, bestDx - 4);
  const fx1 = Math.min(maxSx, bestDx + 4);
  const fy0 = Math.max(-maxSy, bestDy - 4);
  const fy1 = Math.min(maxSy, bestDy + 4);
  let fBestScore = -2;
  let fBestDx = bestDx;
  let fBestDy = bestDy;
  for (let dy = fy0; dy <= fy1; dy++) {
    for (let dx = fx0; dx <= fx1; dx++) {
      const s = computePatchZncc(ref, rx, ry, cur, rx + dx, ry + dy, pw, ph, 2);
      if (s > fBestScore) {
        fBestScore = s;
        fBestDx = dx;
        fBestDy = dy;
      }
    }
  }

  // Parabolic sub-pixel refinement
  let subX = fBestDx;
  let subY = fBestDy;
  if (fBestDx > -maxSx && fBestDx < maxSx) {
    const sl = computePatchZncc(ref, rx, ry, cur, rx + fBestDx - 1, ry + fBestDy, pw, ph, 2);
    const sr = computePatchZncc(ref, rx, ry, cur, rx + fBestDx + 1, ry + fBestDy, pw, ph, 2);
    const denom = sl - 2 * fBestScore + sr;
    if (Math.abs(denom) > 1e-6) {
      subX += Math.max(-0.5, Math.min(0.5, (0.5 * (sl - sr)) / denom));
    }
  }
  if (fBestDy > -maxSy && fBestDy < maxSy) {
    const su = computePatchZncc(ref, rx, ry, cur, rx + fBestDx, ry + fBestDy - 1, pw, ph, 2);
    const sd = computePatchZncc(ref, rx, ry, cur, rx + fBestDx, ry + fBestDy + 1, pw, ph, 2);
    const denom = su - 2 * fBestScore + sd;
    if (Math.abs(denom) > 1e-6) {
      subY += Math.max(-0.5, Math.min(0.5, (0.5 * (su - sd)) / denom));
    }
  }

  return {
    dx: subX,
    dy: subY,
    dxNorm: subX / w,
    dyNorm: subY / h,
    confidence: fBestScore,
  };
}

function sampleGrayBilinear(frame, fx, fy) {
  const w = frame.w;
  const h = frame.h;
  const x0 = Math.max(0, Math.min(w - 2, Math.floor(fx)));
  const y0 = Math.max(0, Math.min(h - 2, Math.floor(fy)));
  const tx = fx - x0;
  const ty = fy - y0;
  const row0 = y0 * w;
  const row1 = (y0 + 1) * w;
  const v00 = frame.gray[row0 + x0];
  const v10 = frame.gray[row0 + x0 + 1];
  const v01 = frame.gray[row1 + x0];
  const v11 = frame.gray[row1 + x0 + 1];
  const top = v00 + (v10 - v00) * tx;
  const bot = v01 + (v11 - v01) * tx;
  return top + (bot - top) * ty;
}

function scoreZoomScaleZncc(ref, cur, scale, ox = 0, oy = 0, stride = 3) {
  const w = ref.w;
  const h = ref.h;
  const cx = w / 2;
  const cy = h / 2;
  const marginX = Math.floor(w * 0.14);
  const marginY = Math.floor(h * 0.14);
  let sumR = 0;
  let sumC = 0;
  let count = 0;
  const valsR = [];
  const valsC = [];

  for (let y = marginY; y < h - marginY; y += stride) {
    const sy = cy + (y - cy) / scale + oy;
    if (sy < 1 || sy >= h - 2) continue;
    const cRow = y * w;
    for (let x = marginX; x < w - marginX; x += stride) {
      const sx = cx + (x - cx) / scale + ox;
      if (sx < 1 || sx >= w - 2) continue;
      const rv = sampleGrayBilinear(ref, sx, sy);
      const cv = cur.gray[cRow + x];
      valsR.push(rv);
      valsC.push(cv);
      sumR += rv;
      sumC += cv;
      count++;
    }
  }
  if (count < 40) return -1;
  const meanR = sumR / count;
  const meanC = sumC / count;
  let num = 0;
  let denR = 0;
  let denC = 0;
  for (let i = 0; i < count; i++) {
    const dr = valsR[i] - meanR;
    const dc = valsC[i] - meanC;
    num += dr * dc;
    denR += dr * dr;
    denC += dc * dc;
  }
  const den = Math.sqrt(denR * denC);
  return den > 1e-4 ? num / den : -1;
}

function estimateCalZoomScale(ref, cur) {
  // Coarse scan from 0.96x to 2.45x
  let bestScale = 1.0;
  let bestScore = -2;
  for (let s = 0.96; s <= 2.45; s += 0.05) {
    const sc = scoreZoomScaleZncc(ref, cur, s, 0, 0, 5);
    if (sc > bestScore) {
      bestScore = sc;
      bestScale = s;
    }
  }

  // Refine scale + small optical center drift (±6 px)
  let bestOx = 0;
  let bestOy = 0;
  let fineScore = -2;
  let fineScale = bestScale;
  const sMin = Math.max(0.95, bestScale - 0.07);
  const sMax = Math.min(2.5, bestScale + 0.07);
  for (let s = sMin; s <= sMax; s += 0.01) {
    const sc = scoreZoomScaleZncc(ref, cur, s, 0, 0, 3);
    if (sc > fineScore) {
      fineScore = sc;
      fineScale = s;
    }
  }
  for (let oy = -5; oy <= 5; oy += 2) {
    for (let ox = -5; ox <= 5; ox += 2) {
      const sc = scoreZoomScaleZncc(ref, cur, fineScale, ox, oy, 3);
      if (sc > fineScore) {
        fineScore = sc;
        bestOx = ox;
        bestOy = oy;
      }
    }
  }
  let ultraScale = fineScale;
  let ultraScore = fineScore;
  for (let s = Math.max(0.95, fineScale - 0.018); s <= Math.min(2.5, fineScale + 0.018); s += 0.004) {
    const sc = scoreZoomScaleZncc(ref, cur, s, bestOx, bestOy, 3);
    if (sc > ultraScore) {
      ultraScore = sc;
      ultraScale = s;
    }
  }
  return { scale: ultraScale, confidence: ultraScore, ox: bestOx, oy: bestOy };
}

async function calMoveAbsAndWait(sourceName, target, startTimeMs, minWaitMs = 350, maxWaitMs = 4500, frameWidth = 320) {
  await checkExternalPtzMoveBeforeStep();
  const payload = {};
  if (typeof target.pan === 'number') payload.pan = Math.max(-1, Math.min(1, Number(target.pan.toFixed(5))));
  if (typeof target.tilt === 'number') payload.tilt = Math.max(-1, Math.min(1, Number(target.tilt.toFixed(5))));
  if (typeof target.zoom === 'number') payload.zoom = Math.max(0, Math.min(1, Number(target.zoom.toFixed(5))));

  const t0 = Date.now();
  await callObsPtzVendorFallback(
    'absReqName',
    ['ptz_move_abs', 'ptz_set_position'],
    buildHwDevicePayload(obsPtzState.activeDeviceId, payload)
  );
  await calSleepCancelable(minWaitMs);

  let prev = await grabCalGrayFrame(sourceName, frameWidth);
  let stableCount = 0;
  let lastFrame = prev;
  while (Date.now() - t0 < maxWaitMs) {
    if (ptzCalRuntime.cancelRequested) throw new Error('__CAL_CANCELED__');
    if (Date.now() - startTimeMs > OBS_PTZ_CAL_MAX_MS) break;
    await calSleep(260);
    const cur = await grabCalGrayFrame(sourceName, frameWidth);
    const mad = calFrameMad(prev, cur);
    prev = cur;
    lastFrame = cur;
    if (mad < 1.35) {
      stableCount++;
      if (stableCount >= 2) break;
    } else {
      stableCount = 0;
    }
  }
  await fetchHwPtzState().catch(() => {});
  ptzCalRuntime.lastExpectedPos = {
    pan: Number(obsPtzState.position.pan) || 0,
    tilt: Number(obsPtzState.position.tilt) || 0,
    zoom: Number(obsPtzState.position.zoom) || 0,
  };
  ptzCalRuntime.hasExpectedPos = true;
  return {
    frame: lastFrame,
    settleMs: Date.now() - t0,
    pos: { ...obsPtzState.position },
  };
}

function setPtzCalUiProgress(phase, pct) {
  if (el.ptzCalProgressWrap) el.ptzCalProgressWrap.style.display = 'flex';
  if (el.ptzCalPhaseText) el.ptzCalPhaseText.textContent = phase;
  const p = Math.max(0, Math.min(100, Math.round(pct)));
  if (el.ptzCalPctText) el.ptzCalPctText.textContent = `${p}%`;
  if (el.ptzCalProgressFill) el.ptzCalProgressFill.style.width = `${p}%`;
  ptzCalRuntime.lastPhase = phase;
  ptzCalRuntime.lastPct = p;
  if (ptzCalRuntime.running && Date.now() - ptzCalRuntime.lastBroadcastAt >= 1000) {
    broadcastPtzCalState(true);
  }
}

async function calSleepCancelable(ms) {
  const end = Date.now() + Math.max(0, ms);
  while (Date.now() < end) {
    if (ptzCalRuntime.cancelRequested) throw new Error('__CAL_CANCELED__');
    await calSleep(Math.min(100, end - Date.now()));
  }
}

async function calSendVelStop(deviceId) {
  try {
    await callObsPtzVendorFallback(
      'moveReqName',
      ['ptz_move', 'ptz_pantilt'],
      buildHwDevicePayload(deviceId, { pan: 0, tilt: 0, zoom: 0 })
    );
  } catch (_) {
    try {
      await callObsPtzVendorFallback(
        'stopReqName',
        ['ptz_stop', 'stop'],
        buildHwDevicePayload(deviceId)
      );
    } catch (__) {}
  }
}

async function calPulseVelAndWait(sourceName, deviceId, vel, durationMs, startTimeMs, maxBudgetMs, minSettleWaitMs = 280, maxSettleMs = 4000) {
  await checkExternalPtzMoveBeforeStep();
  const payload = {
    pan: Math.max(-1, Math.min(1, Number((vel.pan || 0).toFixed(3)))),
    tilt: Math.max(-1, Math.min(1, Number((vel.tilt || 0).toFixed(3)))),
    zoom: Math.max(-1, Math.min(1, Number((vel.zoom || 0).toFixed(3)))),
  };
  await callObsPtzVendorFallback(
    'moveReqName',
    ['ptz_move', 'ptz_pantilt'],
    buildHwDevicePayload(deviceId, payload)
  );
  const tPulseStart = Date.now();
  await calSleepCancelable(durationMs);
  await calSendVelStop(deviceId);
  const tStop = Date.now();
  await calSleepCancelable(minSettleWaitMs);

  let prev = await grabCalGrayFrame(sourceName, 320);
  let stableCount = 0;
  let lastFrame = prev;
  while (Date.now() - tStop < maxSettleMs) {
    if (ptzCalRuntime.cancelRequested) throw new Error('__CAL_CANCELED__');
    if (Date.now() - startTimeMs > maxBudgetMs) break;
    await calSleep(250);
    const cur = await grabCalGrayFrame(sourceName, 320);
    const mad = calFrameMad(prev, cur);
    prev = cur;
    lastFrame = cur;
    if (mad < 1.35) {
      stableCount++;
      if (stableCount >= 2) break;
    } else {
      stableCount = 0;
    }
  }
  await fetchHwPtzState().catch(() => {});
  ptzCalRuntime.lastExpectedPos = {
    pan: Number(obsPtzState.position.pan) || 0,
    tilt: Number(obsPtzState.position.tilt) || 0,
    zoom: Number(obsPtzState.position.zoom) || 0,
  };
  ptzCalRuntime.hasExpectedPos = true;
  return {
    frame: lastFrame,
    settleMs: Date.now() - tStop,
    durationMs: tStop - tPulseStart,
    pos: { ...obsPtzState.position },
  };
}

function renderPtzCalSummary(absCal, velCal, absErr = '', velErr = '') {
  if (!el.ptzCalSummary) return;
  const row = (label, val) =>
    `<div class="ptz-cal-row"><span class="ptz-cal-row-label">${escapeHtml(label)}</span><span class="ptz-cal-row-val">${escapeHtml(val)}</span></div>`;
  const heading = (title) => `<div class="ptz-cal-section-title">${escapeHtml(title)}</div>`;
  const lines = [];

  lines.push(heading(`Absolute (ptz_move_abs) — ${OBS_PTZ_CAL_SLOT}`));
  if (absCal) {
    const maxMag = Array.isArray(absCal.zoomCurve) && absCal.zoomCurve.length
      ? `${absCal.zoomCurve[absCal.zoomCurve.length - 1].mag.toFixed(1)}x`
      : 'n/a';
    const ptLine = (absCal.panTiltCurve || [])
      .map((p) => `Z${p.z.toFixed(2)}: ${p.panPerW.toFixed(3)}/${p.tiltPerH.toFixed(3)}`)
      .join(', ');
    lines.push(row('Status', absCal.supportsAbs ? 'Supported' : 'Not working'));
    lines.push(row('Settle Latency', `${absCal.settleMs} ms`));
    lines.push(row('Axis Signs (P / T)', `${absCal.panScreenSign > 0 ? '+' : '-'}1 / ${absCal.tiltScreenSign > 0 ? '+' : '-'}1`));
    lines.push(row('Deadband P / T / Z', `${absCal.deadbandPan} / ${absCal.deadbandTilt} / ${absCal.deadbandZoom}`));
    lines.push(row('Backlash P / T', `${(absCal.backlashPanPct || 0).toFixed(1)}% / ${(absCal.backlashTiltPct || 0).toFixed(1)}%`));
    lines.push(row('Optical Zoom Range', `1.0x – ${maxMag} (${(absCal.zoomCurve || []).length} pts)`));
    if (Array.isArray(absCal.zoomSkippedStops) && absCal.zoomSkippedStops.length) {
      lines.push(row('Zoom Skipped', absCal.zoomSkippedStops.join(', ')));
    }
    lines.push(row('Pan/Tilt per Screen', ptLine || 'n/a'));
    lines.push(row('Avg Match Confidence', `${Math.round((absCal.avgConfidence || 0) * 100)}%`));
    if (absCal.quirks && absCal.quirks.length) {
      lines.push(row('Quirks', absCal.quirks.join('; ')));
    }
  } else {
    lines.push(row('Status', absErr || 'Not calibrated yet'));
  }

  lines.push(heading(`Velocity (ptz_move) — ${OBS_PTZ_CAL_VEL_SLOT}`));
  if (velCal) {
    const pCurve = (velCal.panSpeedCurve || [])
      .map((p) => `${p.speed.toFixed(2)}→${p.screensPerSec.toFixed(2)}/s`)
      .join(', ');
    const tCurve = (velCal.tiltSpeedCurve || [])
      .map((p) => `${p.speed.toFixed(2)}→${p.screensPerSec.toFixed(2)}/s`)
      .join(', ');
    const zCurve = (velCal.zoomSpeedCurve || [])
      .map((p) => `${p.speed.toFixed(2)}→${p.magPerSec.toFixed(2)}x/s`)
      .join(', ');
    lines.push(row('Status', velCal.supportsVelocity ? 'Supported' : 'Not working'));
    lines.push(row('Stop/Coast Settle', `${velCal.settleMs} ms`));
    lines.push(row('Axis Signs (P / T)', `${velCal.panScreenSign > 0 ? '+' : '-'}1 / ${velCal.tiltScreenSign > 0 ? '+' : '-'}1`));
    lines.push(row('Min Speed P / T / Z', `${velCal.deadbandPanSpeed} / ${velCal.deadbandTiltSpeed} / ${velCal.deadbandZoomSpeed}`));
    lines.push(row('Pan Speed Curve', pCurve || 'n/a'));
    lines.push(row('Tilt Speed Curve', tCurve || 'n/a'));
    lines.push(row('Zoom Speed Curve', zCurve || 'n/a'));
    lines.push(row('Avg Match Confidence', `${Math.round((velCal.avgConfidence || 0) * 100)}%`));
    if (velCal.quirks && velCal.quirks.length) {
      lines.push(row('Quirks', velCal.quirks.join('; ')));
    }
  } else {
    lines.push(row('Status', velErr || 'Not calibrated yet'));
  }

  el.ptzCalSummary.innerHTML = lines.join('');
  el.ptzCalSummary.style.display = 'flex';
}

function openPtzCalModal() {
  if (!el.modalPtzCalibrate || !activePtzSession?.sourceName || !obsPtzState.activeDeviceId) return;
  resetPtzCalStartConfirm();
  ptzCalRuntime.pendingResult = null;
  if (el.ptzCalError) el.ptzCalError.style.display = 'none';
  if (el.ptzCalProgressWrap) el.ptzCalProgressWrap.style.display = 'none';
  if (el.btnPtzCalSave) el.btnPtzCalSave.style.display = 'none';
  const existingAbs = getActiveHwCalibration();
  const existingVel = getActiveHwVelCalibration();
  const hasAny = !!(existingAbs || existingVel);
  if (el.btnPtzCalStart) {
    el.btnPtzCalStart.style.display = '';
    el.btnPtzCalStart.disabled = false;
    el.btnPtzCalStart.textContent = hasAny ? 'Re-Calibrate' : 'Start Calibration';
  }
  if (el.btnPtzCalCancel) el.btnPtzCalCancel.textContent = 'Close';
  if (hasAny) {
    renderPtzCalSummary(existingAbs, existingVel);
    if (el.btnPtzCalDelete) el.btnPtzCalDelete.style.display = '';
  } else {
    if (el.ptzCalSummary) el.ptzCalSummary.style.display = 'none';
    if (el.btnPtzCalDelete) el.btnPtzCalDelete.style.display = 'none';
  }
  el.modalPtzCalibrate.classList.add('open');
  pushDialogBack('modal-ptz-calibrate', closePtzCalModal);
}

function closePtzCalModal() {
  resetPtzCalStartConfirm();
  if (ptzCalRuntime.running) {
    ptzCalRuntime.cancelRequested = true;
    ptzCalRuntime.cancelReason = 'manual';
    ptzCalRuntime.skipReturnToStart = false;
  }
  if (el.modalPtzCalibrate) {
    el.modalPtzCalibrate.classList.remove('open');
  }
  popDialogBack('modal-ptz-calibrate');
}

function cancelObsPtzCalibration() {
  if (!ptzCalRuntime.running) return;
  ptzCalRuntime.cancelRequested = true;
  ptzCalRuntime.cancelReason = 'manual';
  ptzCalRuntime.skipReturnToStart = false;
  setPtzCalUiProgress('Canceling and returning camera...', 99);
}

async function savePendingObsPtzCalibration() {
  const pending = ptzCalRuntime.pendingResult;
  const devId =
    obsPtzState.activeDeviceId ||
    ptzCalRuntime.deviceId ||
    pending?.abs?.deviceId ||
    pending?.vel?.deviceId ||
    '';
  if (!pending) {
    if (el.ptzCalError) {
      el.ptzCalError.textContent = 'Save failed: no calibration results ready yet.';
      el.ptzCalError.style.display = 'block';
    }
    return;
  }
  if (!devId) {
    if (el.ptzCalError) {
      el.ptzCalError.textContent = 'Save failed: camera device ID missing (reconnect and try again).';
      el.ptzCalError.style.display = 'block';
    }
    return;
  }
  if (!obsPtzState.calibrations || typeof obsPtzState.calibrations !== 'object') {
    obsPtzState.calibrations = {};
  }
  if (!obsPtzState.velCalibrations || typeof obsPtzState.velCalibrations !== 'object') {
    obsPtzState.velCalibrations = {};
  }
  if (el.btnPtzCalSave) {
    el.btnPtzCalSave.disabled = true;
    el.btnPtzCalSave.textContent = 'Saving...';
  }
  const savedNames = [];
  let savedToObs = true;
  try {
    if (pending.abs) {
      obsPtzState.calibrations[devId] = pending.abs;
      const ok = await persistObsPtzCalibrationsMap();
      savedToObs = savedToObs && ok;
      savedNames.push('Abs');
    }
    if (pending.vel) {
      obsPtzState.velCalibrations[devId] = pending.vel;
      const ok = await persistObsPtzVelCalibrationsMap();
      savedToObs = savedToObs && ok;
      savedNames.push('Vel');
    }
    if (!savedNames.length) {
      throw new Error('Neither Absolute nor Velocity calibration succeeded.');
    }
    updateHwStatusBadge();
    showPtzBanner(
      savedToObs
        ? `✓ Saved ${savedNames.join(' + ')} calibration to separate OBS slots`
        : `✓ Saved ${savedNames.join(' + ')} calibration locally (OBS offline)`,
      false
    );
    closePtzCalModal();
  } catch (err) {
    if (el.ptzCalError) {
      el.ptzCalError.textContent = `Save failed: ${err?.message || err}`;
      el.ptzCalError.style.display = 'block';
    }
  } finally {
    if (el.btnPtzCalSave) {
      el.btnPtzCalSave.disabled = false;
      el.btnPtzCalSave.textContent = 'Save to OBS';
    }
  }
}

async function deleteActiveObsPtzCalibration() {
  const devId = obsPtzState.activeDeviceId;
  if (!devId) return;
  delete obsPtzState.calibrations[devId];
  delete obsPtzState.velCalibrations[devId];
  try {
    await Promise.all([
      persistObsPtzCalibrationsMap(),
      persistObsPtzVelCalibrationsMap(),
    ]);
  } catch (_) {}
  updateHwStatusBadge();
  showPtzBanner('Removed saved Abs & Velocity calibrations', false);
  closePtzCalModal();
}

async function runObsPtzAbsCalibrationPhase(sourceName, deviceId, startPos, startedAt) {
  const confidences = [];
  const quirks = [];
  const baseFrame = await grabCalGrayFrame(sourceName, 320);
  if (baseFrame.std < 8) {
    throw new Error('Scene has very low contrast/detail. Point camera at a textured still scene.');
  }

  // 1. Probe ptz_move_abs support, settle latency & pan axis sign
  setPtzCalUiProgress('[Abs 1/2] Testing ptz_move_abs & pan direction...', 5);
  const panDir = startPos.pan > 0.7 ? -1 : 1;
  let panProbeDelta = 0.04;
  let probeRes = await calMoveAbsAndWait(
    sourceName,
    { pan: startPos.pan + panDir * panProbeDelta, tilt: startPos.tilt, zoom: startPos.zoom },
    startedAt
  );
  let panShift = findCalTemplateShift(baseFrame, probeRes.frame);
  if (Math.abs(panShift.dxNorm) < 0.01 || panShift.confidence < 0.4) {
    panProbeDelta = 0.08;
    probeRes = await calMoveAbsAndWait(
      sourceName,
      { pan: startPos.pan + panDir * panProbeDelta, tilt: startPos.tilt, zoom: startPos.zoom },
      startedAt
    );
    panShift = findCalTemplateShift(baseFrame, probeRes.frame);
  }
  if (Math.abs(panShift.dxNorm) < 0.008 || panShift.confidence < 0.35) {
    throw new Error('ptz_move_abs did not produce a measurable image shift (unsupported or blank scene).');
  }
  const settleMs = Math.max(400, probeRes.settleMs);
  confidences.push(panShift.confidence);
  const panScreenSign = (panDir * panShift.dxNorm) > 0 ? 1 : -1;

  // 2. Return & probe tilt axis sign
  setPtzCalUiProgress('[Abs 1/2] Testing tilt direction...', 9);
  const homeFrame1 = (await calMoveAbsAndWait(sourceName, startPos, startedAt)).frame;
  const tiltDir = startPos.tilt > 0.7 ? -1 : 1;
  const tiltProbeRes = await calMoveAbsAndWait(
    sourceName,
    { pan: startPos.pan, tilt: startPos.tilt + tiltDir * 0.04, zoom: startPos.zoom },
    startedAt
  );
  const tiltShift = findCalTemplateShift(homeFrame1, tiltProbeRes.frame);
  if (tiltShift.confidence >= 0.35) confidences.push(tiltShift.confidence);
  const tiltScreenSign = Math.abs(tiltShift.dyNorm) >= 0.005
    ? ((tiltDir * tiltShift.dyNorm) > 0 ? 1 : -1)
    : 1;

  // 3. Deadband tests (minimum effective delta)
  const testSteps = [0.001, 0.002, 0.004, 0.008, 0.015, 0.025, 0.04];
  const measureAxisDeadband = async (axis, pctBase) => {
    let detected = 0.04;
    for (let i = 0; i < testSteps.length; i++) {
      if (Date.now() - startedAt > OBS_PTZ_CAL_ABS_MAX_MS) break;
      const d = testSteps[i];
      setPtzCalUiProgress(`[Abs 1/2] Checking ${axis} deadband (${d})...`, pctBase + i * 0.7);
      const refRes = await calMoveAbsAndWait(sourceName, startPos, startedAt, 300, 3200);
      const target = { ...startPos };
      if (axis === 'pan') target.pan = startPos.pan + (startPos.pan > 0.8 ? -d : d);
      else if (axis === 'tilt') target.tilt = startPos.tilt + (startPos.tilt > 0.8 ? -d : d);
      else target.zoom = startPos.zoom + (startPos.zoom > 0.8 ? -d : d);
      const mvRes = await calMoveAbsAndWait(sourceName, target, startedAt, 300, 3200);
      if (axis === 'zoom') {
        const zs = estimateCalZoomScale(refRes.frame, mvRes.frame);
        if (zs.confidence >= 0.45 && Math.abs(zs.scale - 1.0) >= 0.018) {
          detected = d;
          break;
        }
      } else {
        const sh = findCalTemplateShift(refRes.frame, mvRes.frame);
        const moved = axis === 'pan' ? Math.abs(sh.dxNorm) : Math.abs(sh.dyNorm);
        if (sh.confidence >= 0.4 && moved >= 0.006) {
          detected = d;
          break;
        }
      }
    }
    if (detected >= 0.015) quirks.push(`large ${axis} deadband (${detected})`);
    return detected;
  };

  const deadbandPan = await measureAxisDeadband('pan', 11);
  const deadbandTilt = await measureAxisDeadband('tilt', 16);
  const deadbandZoom = await measureAxisDeadband('zoom', 21);

  // 4. Backlash / round-trip test (Pan & Tilt)
  setPtzCalUiProgress('[Abs 1/2] Measuring pan & tilt backlash...', 26);
  const blBaseRes = await calMoveAbsAndWait(sourceName, startPos, startedAt);
  const blPanStep = Math.max(0.03, deadbandPan * 3);
  await calMoveAbsAndWait(sourceName, { ...startPos, pan: startPos.pan + panDir * blPanStep }, startedAt);
  const blPanRet = await calMoveAbsAndWait(sourceName, startPos, startedAt);
  const blPanErr = findCalTemplateShift(blBaseRes.frame, blPanRet.frame);
  const backlashPanPct = blPanErr.confidence >= 0.4 ? Math.abs(blPanErr.dxNorm) * 100 : 0;

  const blTiltStep = Math.max(0.03, deadbandTilt * 3);
  await calMoveAbsAndWait(sourceName, { ...startPos, tilt: startPos.tilt + tiltDir * blTiltStep }, startedAt);
  const blTiltRet = await calMoveAbsAndWait(sourceName, startPos, startedAt);
  const blTiltErr = findCalTemplateShift(blBaseRes.frame, blTiltRet.frame);
  const backlashTiltPct = blTiltErr.confidence >= 0.4 ? Math.abs(blTiltErr.dyNorm) * 100 : 0;
  if (backlashPanPct > 2 || backlashTiltPct > 2) quirks.push('noticeable backlash');

  // 5. Dense Zoom Magnification Curve (0.0 -> 1.0 at 480px with auto-bisection & skipped-stop tracking)
  setPtzCalUiProgress('[Abs 1/2] Building zoom magnification curve...', 29);
  const zoomCurve = [];
  const zoomSkippedStops = [];
  const targetZoomStops = [0.0, 0.12, 0.25, 0.38, 0.5, 0.62, 0.74, 0.85, 0.93, 1.0];
  let zPrevRes = await calMoveAbsAndWait(sourceName, { ...startPos, zoom: 0.0 }, startedAt, 450, 5000, 480);
  let cumMag = 1.0;
  zoomCurve.push({ z: 0.0, mag: 1.0 });

  const queue = targetZoomStops.slice(1);
  while (queue.length > 0 && Date.now() - startedAt < OBS_PTZ_CAL_ABS_MAX_MS) {
    const zNext = queue.shift();
    const prevZ = zoomCurve[zoomCurve.length - 1].z;
    if (zNext <= prevZ + 0.005) continue;
    setPtzCalUiProgress(`[Abs 1/2] Zoom curve Z=${zNext.toFixed(2)}...`, 29 + zNext * 11);
    const nextRes = await calMoveAbsAndWait(sourceName, { ...startPos, zoom: zNext }, startedAt, 400, 4500, 480);
    const est = estimateCalZoomScale(zPrevRes.frame, nextRes.frame);
    if ((est.scale > 1.85 || est.confidence < 0.48) && zNext - prevZ > 0.05) {
      const midZ = Number(((prevZ + zNext) / 2).toFixed(3));
      queue.unshift(midZ, zNext);
      continue;
    }
    if (est.confidence >= 0.38 && est.scale >= 0.97) {
      cumMag *= Math.max(1.0, est.scale);
      confidences.push(est.confidence);
    } else {
      zoomSkippedStops.push(`Z${zNext.toFixed(2)} (${Math.round(Math.max(0, est.confidence) * 100)}%)`);
    }
    zoomCurve.push({ z: Number(zNext.toFixed(3)), mag: Number(cumMag.toFixed(3)) });
    zPrevRes = nextRes;
  }
  if (zoomSkippedStops.length) {
    quirks.push(`skipped ${zoomSkippedStops.length} zoom stop(s)`);
  }

  // 6. Pan & Tilt sensitivity per screen at 4 zoom stops
  const ptStops = [0.0, 0.33, 0.66, 1.0];
  const panTiltCurve = [];
  for (let i = 0; i < ptStops.length; i++) {
    if (Date.now() - startedAt > OBS_PTZ_CAL_ABS_MAX_MS) break;
    const z = ptStops[i];
    const magHere = interpolateCalCurve(zoomCurve, 'z', 'mag', z) || 1.0;
    const approxStep = Math.max(deadbandPan * 1.5, Math.min(0.08, 0.05 / Math.sqrt(magHere)));
    setPtzCalUiProgress(`[Abs 1/2] Pan/tilt scale at Z=${z.toFixed(2)}...`, 41 + i * 2);
    const zBase = await calMoveAbsAndWait(sourceName, { ...startPos, zoom: z }, startedAt, 400, 4500);

    const pTarget = startPos.pan + (startPos.pan > 0.6 ? -approxStep : approxStep);
    const pRes = await calMoveAbsAndWait(sourceName, { pan: pTarget, tilt: startPos.tilt, zoom: z }, startedAt, 350, 4200);
    const pSh = findCalTemplateShift(zBase.frame, pRes.frame);
    const panPerW = pSh.confidence >= 0.4 && Math.abs(pSh.dxNorm) > 0.008
      ? Math.abs(pTarget - startPos.pan) / Math.abs(pSh.dxNorm)
      : null;
    if (pSh.confidence >= 0.4) confidences.push(pSh.confidence);

    const tBase = await calMoveAbsAndWait(sourceName, { ...startPos, zoom: z }, startedAt, 350, 4200);
    const tStep = Math.max(deadbandTilt * 1.5, approxStep);
    const tTarget = startPos.tilt + (startPos.tilt > 0.6 ? -tStep : tStep);
    const tRes = await calMoveAbsAndWait(sourceName, { pan: startPos.pan, tilt: tTarget, zoom: z }, startedAt, 350, 4200);
    const tSh = findCalTemplateShift(tBase.frame, tRes.frame);
    const tiltPerH = tSh.confidence >= 0.4 && Math.abs(tSh.dyNorm) > 0.008
      ? Math.abs(tTarget - startPos.tilt) / Math.abs(tSh.dyNorm)
      : null;
    if (tSh.confidence >= 0.4) confidences.push(tSh.confidence);

    if (panPerW != null || tiltPerH != null) {
      panTiltCurve.push({
        z,
        panPerW: Number((panPerW || (tiltPerH ? tiltPerH * 1.25 : 0.25)).toFixed(4)),
        tiltPerH: Number((tiltPerH || (panPerW ? panPerW * 0.75 : 0.18)).toFixed(4)),
      });
    }
  }

  const avgConfidence = confidences.length
    ? confidences.reduce((a, b) => a + b, 0) / confidences.length
    : 0;

  return {
    version: 1,
    mode: 'abs',
    deviceId,
    sourceName,
    calibratedAt: new Date().toISOString(),
    supportsAbs: true,
    settleMs: Math.round(settleMs),
    panScreenSign,
    tiltScreenSign,
    deadbandPan,
    deadbandTilt,
    deadbandZoom,
    backlashPanPct: Number(backlashPanPct.toFixed(2)),
    backlashTiltPct: Number(backlashTiltPct.toFixed(2)),
    zoomCurve,
    zoomSkippedStops,
    panTiltCurve,
    avgConfidence: Number(avgConfidence.toFixed(3)),
    quirks,
  };
}

async function runObsPtzVelCalibrationPhase(sourceName, deviceId, startPos, hasAbsReturn, startedAt) {
  const confidences = [];
  const quirks = [];
  const settleSamples = [];
  let altSign = 1;

  const resetToCenter = async () => {
    if (hasAbsReturn) {
      return calMoveAbsAndWait(sourceName, startPos, startedAt, 320, 4200);
    }
    const f = await grabCalGrayFrame(sourceName, 320);
    return { frame: f, settleMs: 0 };
  };

  // 1. Axis sign probe & stop/coast settle latency
  setPtzCalUiProgress('[Vel 2/2] Testing velocity pan direction...', 53);
  const pBase = await resetToCenter();
  const pProbe = await calPulseVelAndWait(sourceName, deviceId, { pan: 0.45, tilt: 0, zoom: 0 }, 500, startedAt, OBS_PTZ_CAL_VEL_MAX_MS);
  const pShift = findCalTemplateShift(pBase.frame, pProbe.frame);
  if (Math.abs(pShift.dxNorm) < 0.008 || pShift.confidence < 0.35) {
    throw new Error('Velocity pan command (ptz_move) did not produce a measurable image shift.');
  }
  const panScreenSign = pShift.dxNorm > 0 ? 1 : -1;
  confidences.push(pShift.confidence);
  settleSamples.push(pProbe.settleMs);
  if (!hasAbsReturn) {
    await calPulseVelAndWait(sourceName, deviceId, { pan: -0.45, tilt: 0, zoom: 0 }, 500, startedAt, OBS_PTZ_CAL_VEL_MAX_MS);
  }

  setPtzCalUiProgress('[Vel 2/2] Testing velocity tilt direction...', 58);
  const tBase = await resetToCenter();
  const tProbe = await calPulseVelAndWait(sourceName, deviceId, { pan: 0, tilt: 0.45, zoom: 0 }, 500, startedAt, OBS_PTZ_CAL_VEL_MAX_MS);
  const tShift = findCalTemplateShift(tBase.frame, tProbe.frame);
  if (tShift.confidence >= 0.35) confidences.push(tShift.confidence);
  settleSamples.push(tProbe.settleMs);
  const tiltScreenSign = Math.abs(tShift.dyNorm) >= 0.005 ? (tShift.dyNorm > 0 ? 1 : -1) : 1;
  if (!hasAbsReturn) {
    await calPulseVelAndWait(sourceName, deviceId, { pan: 0, tilt: -0.45, zoom: 0 }, 500, startedAt, OBS_PTZ_CAL_VEL_MAX_MS);
  }

  // 2. Minimum effective speed deadbands
  const speedSteps = [0.05, 0.1, 0.15, 0.22, 0.3, 0.4, 0.55];
  const measureVelDeadband = async (axis, pctBase) => {
    let detected = 0.55;
    for (let i = 0; i < speedSteps.length; i++) {
      if (Date.now() - startedAt > OBS_PTZ_CAL_VEL_MAX_MS) break;
      const spd = speedSteps[i];
      const dir = hasAbsReturn ? 1 : altSign;
      altSign *= -1;
      setPtzCalUiProgress(`[Vel 2/2] Checking ${axis} min speed (${spd})...`, pctBase + i * 0.9);
      const ref = await resetToCenter();
      const vel = axis === 'pan' ? { pan: dir * spd } : axis === 'tilt' ? { tilt: dir * spd } : { zoom: dir * spd };
      const mv = await calPulseVelAndWait(sourceName, deviceId, vel, 480, startedAt, OBS_PTZ_CAL_VEL_MAX_MS, 250, 3200);
      if (axis === 'zoom') {
        const zs = dir > 0 ? estimateCalZoomScale(ref.frame, mv.frame) : estimateCalZoomScale(mv.frame, ref.frame);
        if (zs.confidence >= 0.45 && Math.abs(zs.scale - 1.0) >= 0.018) {
          detected = spd;
          break;
        }
      } else {
        const sh = findCalTemplateShift(ref.frame, mv.frame);
        const moved = axis === 'pan' ? Math.abs(sh.dxNorm) : Math.abs(sh.dyNorm);
        if (sh.confidence >= 0.4 && moved >= 0.006) {
          detected = spd;
          break;
        }
      }
    }
    if (detected >= 0.22) quirks.push(`high ${axis} min speed (${detected})`);
    return detected;
  };

  const deadbandPanSpeed = await measureVelDeadband('pan', 61);
  const deadbandTiltSpeed = await measureVelDeadband('tilt', 68);
  const deadbandZoomSpeed = await measureVelDeadband('zoom', 75);

  // 3. Speed curves (screens/sec for pan/tilt, mag/sec for zoom)
  const curveSpeeds = [0.2, 0.4, 0.65, 0.9];
  const panSpeedCurve = [];
  const tiltSpeedCurve = [];
  for (let i = 0; i < curveSpeeds.length; i++) {
    if (Date.now() - startedAt > OBS_PTZ_CAL_VEL_MAX_MS) break;
    const spd = curveSpeeds[i];
    const pulseMs = spd >= 0.65 ? 360 : 500;
    const dir = hasAbsReturn ? 1 : (i % 2 === 0 ? 1 : -1);

    setPtzCalUiProgress(`[Vel 2/2] Measuring pan speed ${spd.toFixed(2)}...`, 82 + i * 2.2);
    const pr = await resetToCenter();
    const pm = await calPulseVelAndWait(sourceName, deviceId, { pan: dir * spd }, pulseMs, startedAt, OBS_PTZ_CAL_VEL_MAX_MS);
    const ps = findCalTemplateShift(pr.frame, pm.frame);
    settleSamples.push(pm.settleMs);
    if (ps.confidence >= 0.38 && Math.abs(ps.dxNorm) > 0.005) {
      confidences.push(ps.confidence);
      panSpeedCurve.push({
        speed: spd,
        screensPerSec: Number((Math.abs(ps.dxNorm) / Math.max(0.1, pm.durationMs / 1000)).toFixed(3)),
      });
    }

    setPtzCalUiProgress(`[Vel 2/2] Measuring tilt speed ${spd.toFixed(2)}...`, 83 + i * 2.2);
    const tr = await resetToCenter();
    const tm = await calPulseVelAndWait(sourceName, deviceId, { tilt: dir * spd }, pulseMs, startedAt, OBS_PTZ_CAL_VEL_MAX_MS);
    const ts = findCalTemplateShift(tr.frame, tm.frame);
    settleSamples.push(tm.settleMs);
    if (ts.confidence >= 0.38 && Math.abs(ts.dyNorm) > 0.005) {
      confidences.push(ts.confidence);
      tiltSpeedCurve.push({
        speed: spd,
        screensPerSec: Number((Math.abs(ts.dyNorm) / Math.max(0.1, tm.durationMs / 1000)).toFixed(3)),
      });
    }
  }

  const zoomSpeedCurve = [];
  const zoomSpeeds = [0.25, 0.5, 0.8];
  for (let i = 0; i < zoomSpeeds.length; i++) {
    if (Date.now() - startedAt > OBS_PTZ_CAL_VEL_MAX_MS) break;
    const spd = zoomSpeeds[i];
    const pulseMs = spd >= 0.65 ? 420 : 580;
    setPtzCalUiProgress(`[Vel 2/2] Measuring zoom speed ${spd.toFixed(2)}...`, 92 + i * 2.5);
    const zr = await resetToCenter();
    const zm = await calPulseVelAndWait(sourceName, deviceId, { zoom: spd }, pulseMs, startedAt, OBS_PTZ_CAL_VEL_MAX_MS);
    const zs = estimateCalZoomScale(zr.frame, zm.frame);
    settleSamples.push(zm.settleMs);
    if (zs.confidence >= 0.4 && zs.scale >= 1.01) {
      confidences.push(zs.confidence);
      zoomSpeedCurve.push({
        speed: spd,
        magPerSec: Number(((zs.scale - 1.0) / Math.max(0.1, zm.durationMs / 1000)).toFixed(3)),
      });
    }
    if (!hasAbsReturn) {
      await calPulseVelAndWait(sourceName, deviceId, { zoom: -spd }, pulseMs, startedAt, OBS_PTZ_CAL_VEL_MAX_MS);
    }
  }

  const settleMs = settleSamples.length
    ? Math.round(settleSamples.reduce((a, b) => a + b, 0) / settleSamples.length)
    : 500;
  if (settleMs > 1200) quirks.push(`slow stop/coast (${settleMs}ms)`);
  const avgConfidence = confidences.length
    ? confidences.reduce((a, b) => a + b, 0) / confidences.length
    : 0;

  return {
    version: 1,
    mode: 'velocity',
    deviceId,
    sourceName,
    calibratedAt: new Date().toISOString(),
    supportsVelocity: true,
    settleMs,
    panScreenSign,
    tiltScreenSign,
    deadbandPanSpeed,
    deadbandTiltSpeed,
    deadbandZoomSpeed,
    panSpeedCurve,
    tiltSpeedCurve,
    zoomSpeedCurve,
    avgConfidence: Number(avgConfidence.toFixed(3)),
    quirks,
  };
}

async function runObsPtzCalibration() {
  if (ptzCalRuntime.running || !activePtzSession?.sourceName || !obsPtzState.activeDeviceId) return;
  const sourceName = activePtzSession.sourceName;
  const deviceId = obsPtzState.activeDeviceId;

  ptzCalRuntime.running = true;
  ptzCalRuntime.cancelRequested = false;
  ptzCalRuntime.cancelReason = '';
  ptzCalRuntime.skipReturnToStart = false;
  ptzCalRuntime.lastExpectedPos = null;
  ptzCalRuntime.hasExpectedPos = false;
  ptzCalRuntime.pendingResult = null;
  ptzCalRuntime.deviceId = deviceId;
  ptzCalRuntime.sourceName = sourceName;
  ptzCalRuntime.lastPhase = 'Starting calibration...';
  ptzCalRuntime.lastPct = 2;
  if (ptzCalRuntime.heartbeatTimer) clearInterval(ptzCalRuntime.heartbeatTimer);
  ptzCalRuntime.heartbeatTimer = setInterval(() => {
    if (ptzCalRuntime.running) broadcastPtzCalState(true);
  }, 2500);
  broadcastPtzCalState(true);
  updateRemotePtzCalBanner();

  if (el.ptzCalError) el.ptzCalError.style.display = 'none';
  if (el.ptzCalSummary) el.ptzCalSummary.style.display = 'none';
  if (el.btnPtzCalSave) el.btnPtzCalSave.style.display = 'none';
  if (el.btnPtzCalDelete) el.btnPtzCalDelete.style.display = 'none';
  if (el.btnPtzCalStart) {
    el.btnPtzCalStart.disabled = true;
    el.btnPtzCalStart.textContent = 'Running...';
  }
  if (el.btnPtzCalCancel) el.btnPtzCalCancel.textContent = 'Cancel';

  let startPos = { ...obsPtzState.position };
  let absResult = null;
  let velResult = null;
  let absErr = '';
  let velErr = '';

  try {
    await stopHwPtzMovement();
    stopHwPreviewPolling(false);
    setPtzCalUiProgress('Reading starting camera state...', 2);
    await fetchHwPtzState();
    startPos = {
      pan: Number(obsPtzState.position.pan) || 0,
      tilt: Number(obsPtzState.position.tilt) || 0,
      zoom: Number(obsPtzState.position.zoom) || 0,
    };
    ptzCalRuntime.lastExpectedPos = { ...startPos };
    ptzCalRuntime.hasExpectedPos = true;

    // Phase 1: Absolute (ptz_move_abs) calibration (up to 5 min)
    const absStart = Date.now();
    try {
      absResult = await runObsPtzAbsCalibrationPhase(sourceName, deviceId, startPos, absStart);
    } catch (err) {
      if (err?.message === '__CAL_CANCELED__') throw err;
      absErr = err?.message || String(err);
      console.warn('[PTZ Cal] Absolute phase failed, continuing to velocity:', absErr);
    }

    if (absResult?.supportsAbs) {
      try {
        await calMoveAbsAndWait(sourceName, startPos, Date.now(), 320, 4200);
      } catch (_) {}
    }

    // Phase 2: Velocity (ptz_move) calibration (up to 5 min)
    const velStart = Date.now();
    try {
      velResult = await runObsPtzVelCalibrationPhase(sourceName, deviceId, startPos, !!absResult?.supportsAbs, velStart);
    } catch (err) {
      if (err?.message === '__CAL_CANCELED__') throw err;
      velErr = err?.message || String(err);
      console.warn('[PTZ Cal] Velocity phase failed:', velErr);
    }

    if (!absResult && !velResult) {
      throw new Error(absErr || velErr || 'Both absolute and velocity calibration failed.');
    }

    ptzCalRuntime.pendingResult = { abs: absResult, vel: velResult };
    setPtzCalUiProgress('Calibration complete!', 100);
    renderPtzCalSummary(absResult, velResult, absErr, velErr);
    if (el.btnPtzCalSave) el.btnPtzCalSave.style.display = '';
    if (el.btnPtzCalStart) {
      el.btnPtzCalStart.disabled = false;
      el.btnPtzCalStart.textContent = 'Run Again';
    }
    if (el.btnPtzCalCancel) el.btnPtzCalCancel.textContent = 'Discard';
  } catch (err) {
    if (err?.message === '__CAL_CANCELED__') {
      if (el.ptzCalError) {
        const reason = ptzCalRuntime.cancelReason;
        el.ptzCalError.textContent =
          reason === 'external_user'
            ? 'Calibration canceled: another device took control.'
            : reason === 'external_move'
              ? 'Calibration canceled: camera moved externally.'
              : reason === 'remote_cancel'
                ? 'Calibration canceled from another device. Camera returned to start.'
                : 'Calibration canceled. Camera returned to start.';
        el.ptzCalError.style.display = 'block';
      }
    } else if (el.ptzCalError) {
      el.ptzCalError.textContent = `Calibration failed: ${err?.message || err}`;
      el.ptzCalError.style.display = 'block';
    }
    if (el.btnPtzCalStart) {
      el.btnPtzCalStart.disabled = false;
      el.btnPtzCalStart.textContent = 'Try Again';
    }
    if (el.btnPtzCalCancel) el.btnPtzCalCancel.textContent = 'Close';
  } finally {
    if (ptzCalRuntime.heartbeatTimer) {
      clearInterval(ptzCalRuntime.heartbeatTimer);
      ptzCalRuntime.heartbeatTimer = null;
    }
    if (!ptzCalRuntime.skipReturnToStart) {
      await calSendVelStop(deviceId);
      if (absResult?.supportsAbs) {
        try {
          await callObsPtzVendorFallback(
            'absReqName',
            ['ptz_move_abs', 'ptz_set_position'],
            buildHwDevicePayload(deviceId, startPos)
          );
        } catch (_) {}
      }
    }
    ptzCalRuntime.running = false;
    ptzCalRuntime.cancelRequested = false;
    ptzCalRuntime.hasExpectedPos = false;
    ptzCalRuntime.lastExpectedPos = null;
    broadcastPtzCalState(false);
    updateRemotePtzCalBanner();
    fetchPtzPreviewFrame(sourceName, true, { width: 1280, skipCache: false });
    fetchHwPtzState().catch(() => {});
  }
}

function applyObsPtzStateData(data) {
  if (!data || typeof data !== 'object') return;
  const st = data.state && typeof data.state === 'object' ? data.state : data;
  const pos = st.position || st;
  if (typeof pos.pan === 'number' || (pos.pan != null && Number.isFinite(Number(pos.pan)))) {
    obsPtzState.position.pan = Number(pos.pan);
  }
  if (typeof pos.tilt === 'number' || (pos.tilt != null && Number.isFinite(Number(pos.tilt)))) {
    obsPtzState.position.tilt = Number(pos.tilt);
  }
  if (typeof pos.zoom === 'number' || (pos.zoom != null && Number.isFinite(Number(pos.zoom)))) {
    obsPtzState.position.zoom = Number(pos.zoom);
  }
  if (st.features && typeof st.features === 'object') {
    obsPtzState.features = st.features;
  }
  if (typeof st.connected === 'boolean') {
    obsPtzState.connected = st.connected;
  } else if (typeof data.connected === 'boolean') {
    obsPtzState.connected = data.connected;
  } else if (typeof data.state === 'string') {
    obsPtzState.connected = data.state !== 'disconnected';
  }
  if (isHwPtzMode()) {
    updateHwPositionReadout();
    if (el.btnPtzAutofocus && obsPtzState.features && obsPtzState.features.autofocus === false) {
      el.btnPtzAutofocus.style.display = 'none';
    }
  }
}

async function fetchHwPtzState() {
  if (!obsPtzState.available || !obsPtzState.activeDeviceId) return;
  try {
    const data = await callObsPtzVendorFallback(
      'stateReqName',
      ['ptz_get_state', 'get_state'],
      buildHwDevicePayload(obsPtzState.activeDeviceId)
    );
    if (typeof data?.state?.connected !== 'boolean' && typeof data?.connected !== 'boolean') {
      obsPtzState.connected = true;
    }
    applyObsPtzStateData(data);
  } catch (err) {
    console.warn('[obs-ptz GetState Failed]', err?.message || err);
    obsPtzState.connected = false;
    updateHwStatusBadge();
  }
}

function parseSlotFromPresetId(rawId, fallbackSlot) {
  if (typeof rawId === 'string') {
    const m = rawId.match(/:(\d+)$/);
    if (m) return Math.max(1, parseInt(m[1], 10));
    const n = Number(rawId);
    if (Number.isFinite(n)) return Math.max(1, n);
  }
  if (typeof rawId === 'number' && Number.isFinite(rawId)) {
    return Math.max(1, rawId);
  }
  return Math.max(1, fallbackSlot);
}

function normalizeHwPreset(raw, idx, zeroBased = false) {
  if (raw == null) return null;
  if (typeof raw === 'string') {
    const slot = parseSlotFromPresetId(raw, idx + 1);
    return {
      id: raw,
      slot,
      name: `Preset ${slot}`,
      store: raw.includes(':') ? raw.split(':')[0] : 'camera',
      thumbnail: '',
      hasThumbnail: false,
    };
  }
  const rawId = raw.id ?? raw.preset_id ?? raw.presetId ?? raw.index ?? (zeroBased ? idx : idx + 1);
  const isStringId = typeof rawId === 'string' && rawId.includes(':');
  const numericId = Number(rawId);
  const computedSlot = isStringId
    ? parseSlotFromPresetId(rawId, idx + 1)
    : Number.isFinite(numericId)
      ? numericId + (zeroBased ? 1 : 0)
      : idx + 1;
  const slot = Number.isFinite(Number(raw.slot ?? raw.number))
    ? Number(raw.slot ?? raw.number)
    : Math.max(1, computedSlot);
  const store = String(raw.store || (isStringId ? String(rawId).split(':')[0] : 'camera'));
  const thumb = typeof raw.thumbnail === 'string' ? raw.thumbnail.trim() : '';
  return {
    id: rawId,
    slot,
    name: String(raw.name || raw.camera_name || raw.label || `Preset ${slot}`),
    store,
    thumbnail: thumb,
    hasThumbnail: !!thumb,
  };
}

function isDefaultVisibleHwPreset(preset) {
  if (!preset) return false;
  if (preset.store === 'local') return true;
  if (preset.hasThumbnail) return true;
  if (preset.slot <= 16) return true;
  const name = String(preset.name || '').trim();
  return !!(name && !/^Preset \d+$/i.test(name));
}

async function loadHwPresetThumbnail(preset, imgEl) {
  if (!imgEl || !preset || !preset.hasThumbnail || obsPtzState.thumbsUnsupported || !obsPtzState.available || !obsPtzState.activeDeviceId) return;
  imgEl.onerror = () => {
    imgEl.style.display = 'none';
    imgEl.removeAttribute('src');
  };
  const cacheKey = `${obsPtzState.activeDeviceId}:${preset.id}`;
  if (obsPtzState.presetThumbs[cacheKey]) {
    imgEl.src = obsPtzState.presetThumbs[cacheKey];
    imgEl.style.display = 'block';
    return;
  }
  if (preset.thumbnail && preset.thumbnail.startsWith('data:')) {
    obsPtzState.presetThumbs[cacheKey] = preset.thumbnail;
    imgEl.src = preset.thumbnail;
    imgEl.style.display = 'block';
    return;
  }
  try {
    const data = await callObsPtzVendorFallback(
      'thumbReqName',
      ['ptz_preset_get_thumbnail', 'preset_get_thumbnail'],
      buildHwDevicePayload(obsPtzState.activeDeviceId, { id: preset.id })
    );
    const imgData = data?.data || data?.imageData || data?.thumbnail || data?.image || (typeof data === 'string' ? data : '');
    const mime = (typeof data?.mime === 'string' && data.mime.trim()) ? data.mime.trim() : 'image/jpeg';
    if (imgData && typeof imgData === 'string') {
      const src = imgData.startsWith('data:') ? imgData : `data:${mime};base64,${imgData}`;
      obsPtzState.presetThumbs[cacheKey] = src;
      if (imgEl.isConnected) {
        imgEl.src = src;
        imgEl.style.display = 'block';
      }
    }
  } catch (err) {
    const msg = String(err?.message || '').toLowerCase();
    const vErr = String(err?.vendorError || '').toLowerCase();
    if (vErr === 'unknown_request' || msg.includes('not found') || msg.includes('unknown') || msg.includes('no request') || err?.code === 600 || err?.code === 604) {
      obsPtzState.thumbsUnsupported = true;
    }
  }
}

function renderHwPtzPresetsList() {
  if (!el.ptzPresetsListContainer) return;
  const presets = obsPtzState.presets || [];
  if (presets.length === 0) {
    el.ptzPresetsListContainer.innerHTML = `
      <div style="font-size: 11.5px; color: var(--obs-text-gray); padding: 10px 0; text-align: center;">
        No camera presets found yet. Move the camera and click "Save Preset".
      </div>
    `;
    return;
  }

  const visible = obsPtzState.showAllPresets
    ? presets
    : presets.filter(isDefaultVisibleHwPreset);
  const displayList = visible.length > 0 ? visible : presets.slice(0, 16);
  const hasHidden = presets.length > displayList.length || (obsPtzState.showAllPresets && presets.length > 16);

  el.ptzPresetsListContainer.innerHTML = '';
  el.ptzPresetsListContainer.classList.add('hik-presets-mode');
  displayList.forEach((preset) => {
    const card = document.createElement('div');
    const isActive = obsPtzState.activePresetId != null && String(obsPtzState.activePresetId) === String(preset.id);
    card.className = `ptz-preset-item-card hik-hw-preset${isActive ? ' active' : ''}`;
    const dispName = getHwPresetDisplayName(preset);
    const isTempName = hasHwPresetTempName(preset);
    card.innerHTML = `
      <div class="ptz-preset-info-left">
        <img class="ptz-preset-thumb" alt="" style="display: none;" />
        <span class="filter-kind-pill" style="font-size: 10px;">#${escapeHtml(String(preset.slot))}</span>
        <span class="ptz-preset-name" title="${escapeHtml(isTempName ? `Temp name in OBS (camera: ${preset.name})` : dispName)}">${escapeHtml(dispName)}</span>
        ${isTempName ? '<span class="ptz-preset-temp-badge" title="Temporary display name stored in OBS (not yet written to camera)">Temp</span>' : ''}
      </div>
      <div class="ptz-preset-actions-right">
        <button type="button" class="btn-ptz-preset-more" title="Preset Options" aria-label="Preset Options">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
            <circle cx="12" cy="5" r="2"/>
            <circle cx="12" cy="12" r="2"/>
            <circle cx="12" cy="19" r="2"/>
          </svg>
        </button>
      </div>
    `;
    if (preset.hasThumbnail) {
      const thumbImg = card.querySelector('.ptz-preset-thumb');
      loadHwPresetThumbnail(preset, thumbImg);
    }
    let suppressClickUntil = 0;
    attachLongPressAndContextMenu(card, () => {
      suppressClickUntil = Date.now() + 700;
      openHwPresetActionSheet(preset);
    });
    card.addEventListener('click', async (e) => {
      if (Date.now() < suppressClickUntil) {
        e.preventDefault();
        return;
      }
      if (e.target.closest('.btn-ptz-preset-more')) return;
      e.preventDefault();
      await recallHwPtzPreset(preset);
    });
    const btnMore = card.querySelector('.btn-ptz-preset-more');
    btnMore.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      openHwPresetActionSheet(preset);
    });
    el.ptzPresetsListContainer.appendChild(card);
  });

  if (hasHidden) {
    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'btn-preset-pill';
    toggleBtn.style.width = '100%';
    toggleBtn.style.marginTop = '4px';
    toggleBtn.textContent = obsPtzState.showAllPresets
      ? 'Show fewer presets'
      : `Show all ${presets.length} presets`;
    toggleBtn.addEventListener('click', (e) => {
      e.preventDefault();
      obsPtzState.showAllPresets = !obsPtzState.showAllPresets;
      renderHwPtzPresetsList();
    });
    el.ptzPresetsListContainer.appendChild(toggleBtn);
  }
}

async function loadHwPtzPresetsList() {
  if (!el.ptzPresetsListContainer) return;
  if (!obsPtzState.available || !obsPtzState.activeDeviceId) {
    el.ptzPresetsListContainer.innerHTML = `
      <div style="font-size: 11.5px; color: var(--obs-text-gray); padding: 8px 0; text-align: center;">
        Select an obs-ptz camera to view hardware presets.
      </div>
    `;
    return;
  }

  el.ptzPresetsListContainer.innerHTML = `
    <div style="font-size: 11.5px; color: var(--obs-text-gray); padding: 8px 0; text-align: center;">
      Loading camera presets...
    </div>
  `;

  try {
    const data = await callObsPtzVendorFallback(
      'presetsReqName',
      ['ptz_preset_get_list', 'ptz_get_presets', 'get_presets'],
      buildHwDevicePayload(obsPtzState.activeDeviceId)
    );
    const ret = data?.return && typeof data.return === 'object' ? data.return : data;
    obsPtzState.presetStores = ret?.stores && typeof ret.stores === 'object' ? ret.stores : null;

    let rawArr = [];
    if (Array.isArray(ret?.order) && ret.order.length > 0) {
      const map = ret.presets && typeof ret.presets === 'object' ? ret.presets : {};
      rawArr = ret.order.map((entry) => {
        const entryId = typeof entry === 'object' && entry !== null ? entry.id : entry;
        const meta = map[entryId];
        if (meta && typeof meta === 'object') {
          return { ...entry, ...meta, id: meta.id ?? entryId };
        }
        return entry;
      });
    } else if (ret?.presets && typeof ret.presets === 'object' && !Array.isArray(ret.presets)) {
      rawArr = Object.entries(ret.presets).map(([key, val]) =>
        val && typeof val === 'object' ? { ...val, id: val.id ?? key } : { id: key, name: String(val) }
      );
    } else if (Array.isArray(ret)) {
      rawArr = ret;
    } else {
      rawArr = ret?.presets || ret?.list || [];
    }

    const usesNamespacedIds = rawArr.some((r) => typeof (r?.id ?? r) === 'string' && String(r?.id ?? r).includes(':'));
    const zeroBased = usesNamespacedIds
      ? false
      : rawArr.length > 0
        ? rawArr.some((r) => r && typeof r === 'object' && (r.id === 0 || r.preset_id === 0 || r.presetId === 0 || r.index === 0))
        : obsPtzState.isZeroBasedPresets;
    obsPtzState.isZeroBasedPresets = zeroBased;
    obsPtzState.presets = rawArr.map((p, idx) => normalizeHwPreset(p, idx, zeroBased)).filter(Boolean);
    renderHwPtzPresetsList();
  } catch (err) {
    console.warn('[obs-ptz Presets Failed]', err?.message || err);
    el.ptzPresetsListContainer.innerHTML = `
      <div style="font-size: 11.5px; color: var(--obs-text-gray); padding: 8px 0; text-align: center;">
        Camera presets unavailable (${escapeHtml(err?.message || 'check obs-ptz')}).
      </div>
    `;
  }
}

function syncHwPresetSheetButtons() {
  const preset = obsPtzState.actionSheetPreset;
  const slotLabel = preset ? `#${preset.slot}` : '';
  if (el.btnHwPresetActSet) {
    const confirmingSet = obsPtzState.pendingSheetConfirm === 'set';
    el.btnHwPresetActSet.classList.toggle('confirming', confirmingSet);
    el.btnHwPresetActSet.textContent = confirmingSet
      ? `Tap again to overwrite ${slotLabel}`
      : 'Set to Current Position';
  }
  if (el.btnHwPresetActDelete) {
    const confirmingDel = obsPtzState.pendingSheetConfirm === 'delete';
    el.btnHwPresetActDelete.classList.toggle('confirming', confirmingDel);
    el.btnHwPresetActDelete.textContent = confirmingDel
      ? `Tap again to delete ${slotLabel}`
      : 'Delete';
  }
}

function openHwPresetActionSheet(preset) {
  if (!preset || !el.modalHwPresetActions) return;
  obsPtzState.actionSheetPreset = preset;
  obsPtzState.pendingSheetConfirm = '';
  if (el.hwPresetSheetTitle) {
    el.hwPresetSheetTitle.textContent = `#${preset.slot} — ${getHwPresetDisplayName(preset)}`;
  }
  syncHwPresetSheetButtons();
  el.modalHwPresetActions.classList.add('open');
  pushDialogBack('modal-hw-preset-actions', closeHwPresetActionSheet);
}

function closeHwPresetActionSheet() {
  if (el.modalHwPresetActions) {
    el.modalHwPresetActions.classList.remove('open');
  }
  popDialogBack('modal-hw-preset-actions');
  obsPtzState.actionSheetPreset = null;
  obsPtzState.pendingSheetConfirm = '';
  syncHwPresetSheetButtons();
}

async function setHwPtzPresetPosition(preset) {
  if (!obsPtzState.available || !obsPtzState.activeDeviceId || !preset) return;
  try {
    await callObsPtzVendorFallback(
      'saveReqName',
      ['ptz_preset_save', 'ptz_preset_set', 'preset_save'],
      buildHwDevicePayload(obsPtzState.activeDeviceId, { id: preset.id })
    );
    delete obsPtzState.presetThumbs[`${obsPtzState.activeDeviceId}:${preset.id}`];
    await clearHwPresetNameOverride(obsPtzState.activeDeviceId, preset.id).catch(() => {});
    obsPtzState.activePresetId = preset.id;
    showPtzBanner(`✓ Set preset #${preset.slot} "${preset.name}" to current position`, false);
    await loadHwPtzPresetsList();
  } catch (err) {
    showPtzBanner(`Error setting preset position: ${err?.message || err}`, true);
  }
}

async function recallHwPtzPreset(preset) {
  if (!obsPtzState.available || !obsPtzState.activeDeviceId || !preset) return;
  notifyPtzUserActionBroadcast(obsPtzState.activeDeviceId, true);
  obsPtzState.activePresetId = preset.id;
  renderHwPtzPresetsList();
  startHwPreviewPolling();
  try {
    await callObsPtzVendorFallback(
      'recallReqName',
      ['ptz_preset_recall', 'preset_recall'],
      buildHwDevicePayload(obsPtzState.activeDeviceId, { id: preset.id })
    );
    showPtzBanner(`✓ Called preset "${preset.name}"`, false);
    stopHwPreviewPolling(true);
  } catch (err) {
    stopHwPreviewPolling(false);
    showPtzBanner(`Error recalling preset: ${err?.message || err}`, true);
  }
}

async function saveHwPtzPreset(slot, name) {
  if (!obsPtzState.available || !obsPtzState.activeDeviceId) return;
  const cleanName = String(name || '').trim();
  const slotNum = Math.max(1, parseInt(slot, 10) || 1);
  const existing = (obsPtzState.presets || []).find((p) => p.slot === slotNum && p.store === 'camera')
    || (obsPtzState.presets || []).find((p) => p.slot === slotNum);
  const usesCameraPrefix = (obsPtzState.presets || []).some((p) => String(p.id).startsWith('camera:'));
  const presetId = existing
    ? existing.id
    : usesCameraPrefix
      ? `camera:${slotNum}`
      : (obsPtzState.isZeroBasedPresets ? slotNum - 1 : slotNum);
  try {
    await callObsPtzVendorFallback(
      'saveReqName',
      ['ptz_preset_save', 'ptz_preset_set', 'preset_save'],
      buildHwDevicePayload(obsPtzState.activeDeviceId, {
        id: presetId,
      })
    );
    const finalName = cleanName || `Preset ${slotNum}`;
    if (cleanName) {
      await callObsPtzVendor(
        'ptz_preset_update',
        buildHwDevicePayload(obsPtzState.activeDeviceId, {
          id: presetId,
          changes: { name: finalName },
        })
      ).catch((renameErr) => {
        console.warn('[obs-ptz Save Name Update Failed]', renameErr?.message || renameErr);
      });
    }
    delete obsPtzState.presetThumbs[`${obsPtzState.activeDeviceId}:${presetId}`];
    await clearHwPresetNameOverride(obsPtzState.activeDeviceId, presetId).catch(() => {});
    showPtzBanner(`✓ Saved camera preset #${slotNum} "${finalName}"`, false);
    await loadHwPtzPresetsList();
    closeSavePtzPresetModal();
  } catch (err) {
    showPtzBanner(`Error saving camera preset: ${err?.message || err}`, true);
  }
}

async function renameHwPtzPresetTemp(preset, name) {
  if (!obsPtzState.available || !obsPtzState.activeDeviceId || !preset) return;
  const cleanName = String(name || '').trim();
  if (!cleanName) return;
  try {
    const savedToObs = await setHwPresetNameOverride(obsPtzState.activeDeviceId, preset.id, cleanName);
    showPtzBanner(
      savedToObs
        ? `✓ Temp renamed preset #${preset.slot} to "${cleanName}" (OBS override, camera untouched)`
        : `✓ Temp renamed preset #${preset.slot} to "${cleanName}" (saved locally)`,
      false
    );
    renderHwPtzPresetsList();
    closeSavePtzPresetModal();
  } catch (err) {
    showPtzBanner(`Error saving temp preset name: ${err?.message || err}`, true);
  }
}

async function renameHwPtzPresetOnvifMoveAndBack(preset, name) {
  if (!obsPtzState.available || !obsPtzState.activeDeviceId || !preset) return;
  const cleanName = String(name || '').trim();
  if (!cleanName) return;
  const devId = obsPtzState.activeDeviceId;
  if (el.btnHwRenameOnvif) {
    el.btnHwRenameOnvif.disabled = true;
    el.btnHwRenameOnvif.textContent = 'Moving...';
  }
  if (el.btnHwRenameTemp) el.btnHwRenameTemp.disabled = true;
  let origPos = null;
  try {
    await fetchHwPtzState().catch(() => {});
    origPos = {
      pan: Number(obsPtzState.position.pan) || 0,
      tilt: Number(obsPtzState.position.tilt) || 0,
      zoom: Number(obsPtzState.position.zoom) || 0,
    };
    showPtzBanner(`Moving to preset #${preset.slot} before renaming in camera...`, false);
    await callObsPtzVendorFallback(
      'recallReqName',
      ['ptz_preset_recall', 'preset_recall'],
      buildHwDevicePayload(devId, { id: preset.id })
    );
    const cal = getActiveHwCalibration();
    const settleWait = Math.min(4500, Math.max(2000, Math.round((cal?.settleMs || 2500) * 0.9)));
    await calSleep(settleWait);
    await callObsPtzVendor(
      'ptz_preset_update',
      buildHwDevicePayload(devId, {
        id: preset.id,
        changes: { name: cleanName },
      })
    );
    await clearHwPresetNameOverride(devId, preset.id).catch(() => {});
    if (origPos && (cal?.supportsAbs || obsPtzState.absReqName)) {
      await callObsPtzVendorFallback(
        'absReqName',
        ['ptz_move_abs', 'ptz_set_position'],
        buildHwDevicePayload(devId, origPos)
      ).catch(() => {});
    }
    showPtzBanner(`✓ Renamed preset #${preset.slot} to "${cleanName}" in camera (ONVIF)`, false);
    await loadHwPtzPresetsList();
    closeSavePtzPresetModal();
  } catch (err) {
    showPtzBanner(`Error renaming camera preset: ${err?.message || err}`, true);
  } finally {
    if (el.btnHwRenameOnvif) {
      el.btnHwRenameOnvif.disabled = false;
      el.btnHwRenameOnvif.textContent = 'Move, Rename & Back';
    }
    if (el.btnHwRenameTemp) el.btnHwRenameTemp.disabled = false;
  }
}

async function renameHwPtzPreset(preset, name) {
  return renameHwPtzPresetTemp(preset, name);
}

async function deleteHwPtzPreset(preset) {
  if (!obsPtzState.available || !obsPtzState.activeDeviceId || !preset) return;
  try {
    await callObsPtzVendorFallback(
      'deleteReqName',
      ['ptz_preset_delete', 'ptz_preset_clear', 'ptz_preset_remove', 'preset_delete'],
      buildHwDevicePayload(obsPtzState.activeDeviceId, {
        id: preset.id,
      })
    );
    delete obsPtzState.presetThumbs[`${obsPtzState.activeDeviceId}:${preset.id}`];
    await clearHwPresetNameOverride(obsPtzState.activeDeviceId, preset.id).catch(() => {});
    showPtzBanner(`Removed camera preset #${preset.slot} "${getHwPresetDisplayName(preset)}"`, false);
    await loadHwPtzPresetsList();
  } catch (err) {
    showPtzBanner(`Error deleting camera preset: ${err?.message || err}`, true);
  }
}

function openRenameHwPtzPresetModal(preset) {
  if (!activePtzSession || !preset) return;
  obsPtzState.renamingPreset = preset;
  if (el.groupPtzPresetSlot) el.groupPtzPresetSlot.style.display = 'none';
  if (el.ptzSavePresetHelp) {
    el.ptzSavePresetHelp.textContent =
      `Choose "Rename Only (Temp)" to save a label in OBS without moving the camera, or "Move, Rename & Back" to recall preset #${preset.slot}, write the name inside the camera (ONVIF), and return.`;
  }
  const titleEl = el.modalSavePtzPreset?.querySelector('.dialog-title-blade');
  if (titleEl) titleEl.textContent = `Rename Preset #${preset.slot}`;
  if (el.btnSubmitSavePtzPreset) el.btnSubmitSavePtzPreset.style.display = 'none';
  if (el.btnHwRenameTemp) el.btnHwRenameTemp.style.display = '';
  if (el.btnHwRenameOnvif) el.btnHwRenameOnvif.style.display = '';
  if (el.inputPtzPresetName) el.inputPtzPresetName.value = getHwPresetDisplayName(preset) || '';
  if (el.modalSavePtzPreset) {
    el.modalSavePtzPreset.classList.add('open');
    pushDialogBack('modal-save-ptz-preset', closeSavePtzPresetModal);
    setTimeout(() => {
      el.inputPtzPresetName.focus();
      el.inputPtzPresetName.select();
    }, 100);
  }
}

async function refreshHwPtzStateAndPresets(showNotice = false) {
  await Promise.all([
    loadObsPtzCalibrationsFromObs(false),
    fetchHwPtzState(),
    loadHwPtzPresetsList(),
    activePtzSession?.sourceName ? fetchPtzPreviewFrame(activePtzSession.sourceName, true, { width: 1280, skipCache: false }) : Promise.resolve(),
  ]);
  if (showNotice) {
    showPtzBanner('✓ Camera position & presets refreshed', false);
  }
}

async function selectObsPtzDevice(deviceId, persistMapping = false) {
  if (!deviceId) return;
  await stopHwPtzMovement();
  obsPtzState.activeDeviceId = String(deviceId);
  if (persistMapping && activePtzSession?.sourceName) {
    saveHwSourceDeviceMap(activePtzSession.sourceName, deviceId);
  }
  await loadObsPtzCalibrationsFromObs(false);
  await refreshHwPtzStateAndPresets(false);
}

function showHwDragIndicator(anchorX, anchorY, puckX, puckY) {
  if (!el.ptzHwDragIndicator || !el.ptzHwDragAnchor || !el.ptzHwDragPuck) return;
  el.ptzHwDragIndicator.style.display = 'block';
  el.ptzHwDragAnchor.style.left = `${anchorX}px`;
  el.ptzHwDragAnchor.style.top = `${anchorY}px`;
  el.ptzHwDragPuck.style.left = `${puckX}px`;
  el.ptzHwDragPuck.style.top = `${puckY}px`;
}

function hideHwDragIndicator() {
  if (el.ptzHwDragIndicator) el.ptzHwDragIndicator.style.display = 'none';
  obsPtzState.dragAnchor = null;
}

function syncPtzModeUi() {
  const hw = isHwPtzMode();
  if (el.btnPtzModeDigital) {
    el.btnPtzModeDigital.classList.toggle('active', !hw);
    el.btnPtzModeDigital.setAttribute('aria-selected', String(!hw));
  }
  if (el.btnPtzModeHw) {
    el.btnPtzModeHw.classList.toggle('active', hw);
    el.btnPtzModeHw.setAttribute('aria-selected', String(hw));
  }
  if (el.ptzHwDeviceWrap) {
    el.ptzHwDeviceWrap.style.display = hw ? 'flex' : 'none';
  }
  if (el.ptzBoundsWarning && hw) {
    el.ptzBoundsWarning.style.display = 'none';
  } else if (el.ptzBoundsWarning && activePtzSession) {
    const hasValidBounds =
      activePtzSession.boundsType !== 'OBS_BOUNDS_NONE' &&
      activePtzSession.boundsWidth > 0 &&
      activePtzSession.boundsHeight > 0;
    el.ptzBoundsWarning.style.display = hasValidBounds ? 'none' : 'flex';
  }
  if (el.ptzGestureHintText) {
    el.ptzGestureHintText.textContent = hw
      ? 'ONVIF: Slide to Pan/Tilt • Pinch to Zoom'
      : 'Touch: Drag to Pan • Pinch to Zoom';
  }
  if (el.btnPtzZoomReset) {
    el.btnPtzZoomReset.textContent = hw ? 'Home' : 'Wide 1x';
    el.btnPtzZoomReset.title = hw ? 'Send Camera Home' : 'Reset Zoom to 1.0x (Wide)';
  }
  if (el.btnPtzAutofocus) {
    const afSupported = !obsPtzState.features || obsPtzState.features.autofocus !== false;
    el.btnPtzAutofocus.style.display = hw && afSupported ? 'inline-flex' : 'none';
  }
  if (el.btnPtzPanCenter) {
    el.btnPtzPanCenter.textContent = hw ? 'Home' : 'Center';
  }
  if (el.ptzPresetsSectionTitle) {
    el.ptzPresetsSectionTitle.textContent = hw ? 'Presets' : 'Saved PTZ Filter Presets';
  }
  if (el.btnOpenSavePreset) {
    el.btnOpenSavePreset.style.display = hw ? 'none' : '';
    const span = el.btnOpenSavePreset.querySelector('span');
    if (span) span.textContent = hw ? 'Save Preset' : 'Save as Filter Preset';
  }
  if (el.ptzPresetsListContainer && !hw) {
    el.ptzPresetsListContainer.classList.remove('hik-presets-mode');
  }
  if (el.btnPtzReturnWide) {
    el.btnPtzReturnWide.textContent = hw ? 'Stop / Home' : 'Return to Wide (Reset)';
  }
  if (el.btnPtzApplyNow) {
    el.btnPtzApplyNow.textContent = hw ? 'Refresh Position' : 'Apply PTZ to OBS';
  }
  if (!hw && el.sliderPtzZoom) {
    el.sliderPtzZoom.min = '1.0';
    el.sliderPtzZoom.max = '20.0';
    el.sliderPtzZoom.step = '0.1';
    if (activePtzSession) el.sliderPtzZoom.value = String(activePtzSession.zoom);
  }
  hideHwDragIndicator();
}

async function setPtzModalMode(mode) {
  if (!activePtzSession) return;
  const next = mode === 'hardware' && obsPtzState.available ? 'hardware' : 'digital';
  if (activePtzSession.mode === next) return;
  stopHikJoystickVelocityLoop();
  if (activePtzSession.mode === 'hardware') {
    await stopHwPtzMovement();
  }
  activePtzSession.mode = next;
  syncPtzModeUi();
  updatePtzViewportSize();

  if (next === 'hardware') {
    activePtzSession.capturedCrop = { left: 0, right: 0, top: 0, bottom: 0 };
    if (el.ptzCropMask && el.ptzLiveImg) {
      el.ptzCropMask.style.width = '100%';
      el.ptzCropMask.style.height = '100%';
      el.ptzCropMask.style.left = '0px';
      el.ptzCropMask.style.top = '0px';
      el.ptzLiveImg.style.width = '100%';
      el.ptzLiveImg.style.height = '100%';
      el.ptzLiveImg.style.left = '0px';
      el.ptzLiveImg.style.top = '0px';
      el.ptzLiveImg.style.objectFit = 'contain';
    }
    if (isPtzWebRtcPlaying()) applyPtzLiveVideoGeometry(null);
    updateHwPositionReadout();
    await refreshHwPtzStateAndPresets(false);
  } else {
    if (el.ptzLiveImg) el.ptzLiveImg.style.objectFit = '';
    updatePtzUiIndicators();
    await Promise.all([
      fetchPtzPreviewFrame(activePtzSession.sourceName, true, { width: 1280, skipCache: false }),
      loadPtzPresetsList(activePtzSession.sourceName),
    ]);
  }
}

function handleObsPtzVendorEvent(data) {
  if (!data || !obsPtzState.vendorName) return;
  if (data.vendorName !== obsPtzState.vendorName) return;
  const eventType = data.eventType;
  const payload = data.eventData || {};
  if (eventType === 'ptz_state_changed') {
    const devId = String(payload.device_id ?? payload.deviceId ?? payload.id ?? '');
    if (!devId || devId === obsPtzState.activeDeviceId) {
      applyObsPtzStateData(payload);
    }
  } else if (eventType === 'ptz_device_add' || eventType === 'ptz_device_remove') {
    discoverObsPtzDevices().then(() => {
      if (activePtzSession) {
        populateHwDeviceSelector(activePtzSession.sourceName, { preserveSelection: true });
        if (el.ptzModeBar) el.ptzModeBar.style.display = obsPtzState.available ? 'flex' : 'none';
        updateHwStatusBadge();
      }
    });
  } else if (eventType === 'ptz_preset_changed' || eventType === 'ptz_presets_changed') {
    if (isHwPtzMode()) loadHwPtzPresetsList();
  }
}

function showPtzBanner(message, isError = false) {
  if (!el.ptzStatusBanner) return;
  el.ptzStatusBanner.textContent = message;
  el.ptzStatusBanner.className = `properties-status-banner ${isError ? 'error' : ''}`;
  el.ptzStatusBanner.style.display = 'block';
  setTimeout(() => {
    if (el.ptzStatusBanner && el.ptzStatusBanner.textContent === message) {
      el.ptzStatusBanner.style.display = 'none';
    }
  }, 4000);
}

function invertPtzCrop(crop, srcW = 1920, srcH = 1080, boundsType = 'OBS_BOUNDS_NONE', boxW = 0, boxH = 0) {
  const left = Math.max(0, Number(crop?.left || 0));
  const right = Math.max(0, Number(crop?.right || 0));
  const top = Math.max(0, Number(crop?.top || 0));
  const bottom = Math.max(0, Number(crop?.bottom || 0));

  const visW = Math.max(1, srcW - left - right);
  const visH = Math.max(1, srcH - top - bottom);
  const hasBounds = boundsType !== 'OBS_BOUNDS_NONE' && boxW > 0 && boxH > 0;

  let zoom = 1.0;
  if (hasBounds && boundsType === 'OBS_BOUNDS_SCALE_INNER') {
    const scale1 = Math.min(boxW / srcW, boxH / srcH);
    const currentScale = Math.min(boxW / visW, boxH / visH);
    zoom = scale1 > 0 ? currentScale / scale1 : 1.0;
  } else if (hasBounds && boundsType === 'OBS_BOUNDS_SCALE_OUTER') {
    const scale1 = Math.max(boxW / srcW, boxH / srcH);
    const currentScale = Math.max(boxW / visW, boxH / visH);
    zoom = scale1 > 0 ? currentScale / scale1 : 1.0;
  } else if (hasBounds && boundsType === 'OBS_BOUNDS_SCALE_TO_WIDTH') {
    zoom = srcW / visW;
  } else if (hasBounds && boundsType === 'OBS_BOUNDS_SCALE_TO_HEIGHT') {
    zoom = srcH / visH;
  } else {
    zoom = Math.max(srcW / visW, srcH / visH);
  }

  zoom = Math.max(1.0, Math.min(20.0, Math.round(zoom * 100) / 100));

  const sumX = left + right;
  const sumY = top + bottom;
  const panX = sumX > 1 ? Math.max(-1.0, Math.min(1.0, (left - right) / sumX)) : 0;
  const panY = sumY > 1 ? Math.max(-1.0, Math.min(1.0, (top - bottom) / sumY)) : 0;

  return { zoom, panX, panY, left, right, top, bottom };
}

async function openPtzModal(sceneName, item) {
  if (!item || !item.sourceName) return;

  const resolvedScene =
    sceneName === '__CURRENT__' || !sceneName
      ? getCurrentTargetScene() || state.currentProgramScene
      : sceneName;

  activePtzSession = {
    sourceName: item.sourceName,
    sceneName: resolvedScene,
    item,
    mode: 'digital',
    zoom: 1.0,
    panX: 0,
    panY: 0,
    sourceWidth: 1920,
    sourceHeight: 1080,
    origWidth: 1920,
    origHeight: 1080,
    boundsType: 'OBS_BOUNDS_NONE',
    boundsWidth: 0,
    boundsHeight: 0,
    boundsAlignment: 0,
    viewportWidth: 0,
    viewportHeight: 0,
    dispScaleX: 1,
    dispScaleY: 1,
    obsAppliedCrop: { left: 0, right: 0, top: 0, bottom: 0 },
    capturedCrop: { left: 0, right: 0, top: 0, bottom: 0 },
    hasPtzModified: false,
  };

  let rawSourceW = null;
  let rawSourceH = null;
  const [transRes, filterListRes] = await Promise.all([
    item.sceneItemId != null
      ? state.obs.call('GetSceneItemTransform', { sceneName: resolvedScene, sceneItemId: item.sceneItemId }).catch(() => null)
      : Promise.resolve(null),
    state.obs.call('GetSourceFilterList', { sourceName: item.sourceName }).catch(() => null),
  ]);

  if (transRes?.sceneItemTransform) {
    const trans = transRes.sceneItemTransform;
    if (trans.sourceWidth != null) rawSourceW = Number(trans.sourceWidth);
    if (trans.sourceHeight != null) rawSourceH = Number(trans.sourceHeight);
    activePtzSession.boundsType = trans.boundsType || 'OBS_BOUNDS_NONE';
    activePtzSession.boundsWidth = Number(trans.boundsWidth || 0);
    activePtzSession.boundsHeight = Number(trans.boundsHeight || 0);
    activePtzSession.boundsAlignment = Number(trans.boundsAlignment ?? 0);
  }

  // Restore active Live PTZ crop_filter state and recover pre-crop source dimensions
  const filters = filterListRes?.filters || [];
  let { ptzFilter, totalCropX, totalCropY, allRelative } = summarizeSourceCropFilters(filters);
  if (!ptzFilter) {
    ptzFilter = await state.obs.call('GetSourceFilter', { sourceName: item.sourceName, filterName: LIVE_PTZ_FILTER_NAME }).catch(() => null);
    if (!ptzFilter) {
      for (const legacy of LEGACY_PTZ_FILTER_NAMES) {
        ptzFilter = await state.obs.call('GetSourceFilter', { sourceName: item.sourceName, filterName: legacy }).catch(() => null);
        if (ptzFilter) break;
      }
    }
  }

  const isSim = isConnectedToLocalSimulator();
  const hasActivePtz = !!(ptzFilter && ptzFilter.filterEnabled !== false && ptzFilter.filterSettings);
  const ptzSettings = hasActivePtz ? ptzFilter.filterSettings : null;
  const l = ptzSettings ? Math.max(0, Number(ptzSettings.left || 0)) : 0;
  const r = ptzSettings ? Math.max(0, Number(ptzSettings.right || 0)) : 0;
  const t = ptzSettings ? Math.max(0, Number(ptzSettings.top || 0)) : 0;
  const b = ptzSettings ? Math.max(0, Number(ptzSettings.bottom || 0)) : 0;
  const isPtzRelative = ptzSettings ? ptzSettings.relative !== false : true;

  // In real OBS, GetSceneItemTransform returns post-filter sourceWidth/sourceHeight.
  // Add back active relative crop_filter margins to recover the pre-PTZ dimensions.
  const cachedBase = sourceBaseSizeCache.get(item.sourceName);
  let prePtzW = rawSourceW && rawSourceW > 0 ? rawSourceW : 1920;
  let prePtzH = rawSourceH && rawSourceH > 0 ? rawSourceH : 1080;

  if (!isSim && rawSourceW != null && rawSourceH != null) {
    if (hasActivePtz && isPtzRelative) {
      prePtzW = Math.max(1, rawSourceW + l + r);
      prePtzH = Math.max(1, rawSourceH + t + b);
    }
    if (allRelative) {
      const origW = Math.max(1, rawSourceW + totalCropX);
      const origH = Math.max(1, rawSourceH + totalCropY);
      activePtzSession.origWidth = origW;
      activePtzSession.origHeight = origH;
      sourceBaseSizeCache.set(item.sourceName, { origW, origH });
    } else if (cachedBase) {
      activePtzSession.origWidth = cachedBase.origW;
      activePtzSession.origHeight = cachedBase.origH;
    } else {
      activePtzSession.origWidth = prePtzW;
      activePtzSession.origHeight = prePtzH;
    }
  } else {
    activePtzSession.origWidth = prePtzW;
    activePtzSession.origHeight = prePtzH;
  }

  activePtzSession.sourceWidth = prePtzW;
  activePtzSession.sourceHeight = prePtzH;

  if (hasActivePtz && l + r + t + b > 0) {
    const restored = invertPtzCrop(
      { left: l, right: r, top: t, bottom: b },
      activePtzSession.sourceWidth,
      activePtzSession.sourceHeight,
      activePtzSession.boundsType,
      activePtzSession.boundsWidth,
      activePtzSession.boundsHeight
    );
    activePtzSession.zoom = restored.zoom;
    activePtzSession.panX = restored.panX;
    activePtzSession.panY = restored.panY;
    activePtzSession.obsAppliedCrop = { left: l, right: r, top: t, bottom: b };
    activePtzSession.capturedCrop = { left: l, right: r, top: t, bottom: b };
    activePtzSession.hasPtzModified = true;
  }

  const hasValidBounds =
    activePtzSession.boundsType !== 'OBS_BOUNDS_NONE' &&
    activePtzSession.boundsWidth > 0 &&
    activePtzSession.boundsHeight > 0;
  if (el.ptzBoundsWarning) {
    el.ptzBoundsWarning.style.display = hasValidBounds ? 'none' : 'flex';
  }

  if (el.ptzModalTitle) {
    el.ptzModalTitle.textContent = `Pan & Zoom: ${item.sourceName}`;
  }
  if (el.ptzSourceBadge) {
    el.ptzSourceBadge.textContent = item.sourceName;
  }
  if (el.ptzSceneBadge) {
    el.ptzSceneBadge.textContent = `Scene: ${resolvedScene}`;
  }
  if (el.sliderPtzZoom) el.sliderPtzZoom.value = String(activePtzSession.zoom);

  // Immediate placeholder until fresh OBS screenshot arrives
  const cachedHwMatchId = obsPtzState.available && obsPtzState.devices.length
    ? findMatchingHwDeviceId(item.sourceName, '', false)
    : '';
  const startInHwMode = !!cachedHwMatchId;
  if (startInHwMode) {
    activePtzSession.mode = 'hardware';
    activePtzSession.capturedCrop = { left: 0, right: 0, top: 0, bottom: 0 };
  }

  if (el.ptzLiveImg) {
    if (!startInHwMode && activePtzSession.hasPtzModified) {
      el.ptzLiveImg.removeAttribute('src');
      el.ptzLiveImg.style.display = 'none';
      if (el.ptzPreviewFallback) el.ptzPreviewFallback.style.display = 'flex';
    } else {
      const cached = thumbnailCache.get(item.sourceName);
      if (cached && cached.dataUrl) {
        el.ptzLiveImg.src = cached.dataUrl;
        el.ptzLiveImg.style.display = 'block';
        if (el.ptzPreviewFallback) el.ptzPreviewFallback.style.display = 'none';
      } else {
        el.ptzLiveImg.src = generateSyntheticPtzFrame(item.sourceName);
        el.ptzLiveImg.style.display = 'block';
        if (el.ptzPreviewFallback) el.ptzPreviewFallback.style.display = 'none';
      }
    }
  }

  if (el.modalPtz) {
    el.modalPtz.classList.add('open');
    pushDialogBack('modal-ptz', closePtzModal);
  }

  if (startInHwMode) {
    populateHwDeviceSelector(item.sourceName);
    if (el.ptzModeBar) el.ptzModeBar.style.display = 'flex';
    syncPtzModeUi();
    updatePtzViewportSize();
    if (el.ptzCropMask && el.ptzLiveImg) {
      el.ptzCropMask.style.width = '100%';
      el.ptzCropMask.style.height = '100%';
      el.ptzCropMask.style.left = '0px';
      el.ptzCropMask.style.top = '0px';
      el.ptzLiveImg.style.width = '100%';
      el.ptzLiveImg.style.height = '100%';
      el.ptzLiveImg.style.left = '0px';
      el.ptzLiveImg.style.top = '0px';
      el.ptzLiveImg.style.objectFit = 'contain';
    }
    updateHwPositionReadout();
    fetchPtzPreviewFrame(item.sourceName, false, { width: 1280, skipCache: false });
    startPtzWebRtcPreview(item.sourceName);
    await Promise.all([loadObsPtzCalibrationsFromObs(false), fetchHwPtzState(), loadHwPtzPresetsList()]);
  } else {
    if (el.ptzModeBar) el.ptzModeBar.style.display = obsPtzState.available ? 'flex' : 'none';
    syncPtzModeUi();
    updatePtzViewportSize();
    updatePtzUiIndicators();

    // 1. Refresh fresh live preview frame from OBS & auto-start WebRTC live video if RTSP
    fetchPtzPreviewFrame(item.sourceName, false, { width: 1280, skipCache: false });
    startPtzWebRtcPreview(item.sourceName);

    // 2. Load existing PTZ filter presets on this source
    await loadPtzPresetsList(item.sourceName);
  }

  // 3. Probe obs-ptz WebSocket API in background (refreshes device list & RTSP match)
  Promise.all([
    discoverObsPtzDevices(),
    getObsSourceRtspHost(item.sourceName),
  ]).then(([devices, rtspHost]) => {
    if (!activePtzSession || activePtzSession.sourceName !== item.sourceName) return;
    if (obsPtzState.available) {
      const matchedId = findMatchingHwDeviceId(item.sourceName, rtspHost, false);
      populateHwDeviceSelector(item.sourceName, {
        preserveSelection: startInHwMode,
        rtspHost,
      });
      if (el.ptzModeBar) el.ptzModeBar.style.display = 'flex';
      updateHwStatusBadge();
      if (!startInHwMode && matchedId && devices.some((d) => d.id === matchedId)) {
        setPtzModalMode('hardware');
      }
    } else if (obsPtzState.lastDiscoveryError && !isHwPtzMode()) {
      showPtzBanner(obsPtzState.lastDiscoveryError, true);
    }
  });
}

async function closePtzModal() {
  if (el.modalPtz) {
    el.modalPtz.classList.remove('open');
  }
  popDialogBack('modal-ptz');
  activePtzPointers.clear();
  if (ptzDispatchTimeout) {
    clearTimeout(ptzDispatchTimeout);
    ptzDispatchTimeout = null;
  }
  stopHikJoystickVelocityLoop();
  stopPtzWebRtcSession();
  closeHwPresetActionSheet();
  closePtzCalModal();
  if (isHwPtzMode()) {
    await stopHwPtzMovement();
    stopHwPreviewPolling(false);
    if (el.ptzLiveImg) el.ptzLiveImg.style.objectFit = '';
    activePtzSession = null;
    return;
  }
  stopHwPreviewPolling(false);

  // User requirement: "and remove this filter as soon as reset called or window closed without any changes or window closed with all zoomed out state (no scaling)"
  if (activePtzSession?.sourceName) {
    const srcName = activePtzSession.sourceName;
    const wasModified = !!activePtzSession.hasPtzModified;
    const shouldRemove = !activePtzSession.hasPtzModified || activePtzSession.zoom <= 1.001;
    if (shouldRemove) {
      state.obs.call('RemoveSourceFilter', { sourceName: srcName, filterName: LIVE_PTZ_FILTER_NAME }).catch(() => null);
      for (const legacy of LEGACY_PTZ_FILTER_NAMES) {
        state.obs.call('RemoveSourceFilter', { sourceName: srcName, filterName: legacy }).catch(() => null);
      }
    }
    if (wasModified) {
      thumbnailCache.delete(srcName);
      if (state.obsStatus === 'connected') {
        setTimeout(() => {
          const item = (state.sceneItems || []).find((i) => i.sourceName === srcName);
          const scene = getCurrentTargetScene();
          if (!item) return;
          document
            .querySelectorAll(`[data-source-name="${CSS.escape(srcName)}"] .source-thumb-img`)
            .forEach((imgEl) => {
              const fallbackEl = imgEl.parentElement?.querySelector('.source-type-icon-fallback');
              if (fallbackEl) {
                loadSourceThumbnail(srcName, getSourceTypeCategory(item), imgEl, fallbackEl, scene, item.sceneItemId);
              }
            });
        }, 180);
      }
    }
  }

  activePtzSession = null;
}

function generateSyntheticPtzFrame(sourceName) {
  const safeName = escapeHtml(sourceName || 'Live Video Feed');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">
    <rect width="640" height="360" fill="#090e18" />
    <defs>
      <pattern id="ptzgrid" width="40" height="40" patternUnits="userSpaceOnUse">
        <path d="M 40 0 L 0 0 0 40" fill="none" stroke="rgba(255,255,255,0.05)" stroke-width="1"/>
      </pattern>
      <radialGradient id="vignette" cx="50%" cy="50%" r="50%">
        <stop offset="0%" stop-color="#182438" stop-opacity="0.8"/>
        <stop offset="100%" stop-color="#060911" stop-opacity="0.95"/>
      </radialGradient>
    </defs>
    <rect width="640" height="360" fill="url(#ptzgrid)" />
    <rect width="640" height="360" fill="url(#vignette)" />
    <!-- Viewfinder Corners -->
    <path d="M 28 48 L 28 28 L 48 28 M 592 28 L 612 28 L 612 48 M 28 312 L 28 332 L 48 332 M 592 332 L 612 332 L 612 312" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-linecap="round"/>
    <!-- Center Framing Marker -->
    <circle cx="320" cy="180" r="54" fill="none" stroke="rgba(56,189,248,0.25)" stroke-width="1.5" stroke-dasharray="5 5"/>
    <circle cx="320" cy="180" r="3.5" fill="#38bdf8"/>
    <!-- Top Badge -->
    <rect x="28" y="28" width="76" height="20" rx="4" fill="rgba(56,189,248,0.18)"/>
    <text x="66" y="42" fill="#38bdf8" font-family="-apple-system, sans-serif" font-size="10" font-weight="bold" text-anchor="middle">LIVE PTZ</text>
    <!-- Source Name -->
    <text x="320" y="172" fill="#f8fafc" font-family="-apple-system, sans-serif" font-size="18" font-weight="700" text-anchor="middle">${safeName}</text>
    <text x="320" y="196" fill="#64748b" font-family="-apple-system, sans-serif" font-size="12" text-anchor="middle">Touch &amp; Drag Preview to Pan • Pinch to Zoom</text>
  </svg>`;
  return 'data:image/svg+xml;base64,' + btoa(unescape(encodeURIComponent(svg)));
}

async function fetchPtzPreviewFrame(sourceName, silent = false, opts = {}) {
  if (!el.ptzLiveImg) return;
  const { width = 1280, skipCache = false } = opts || {};
  try {
    if (!silent && el.ptzLoadingSpinner) el.ptzLoadingSpinner.style.display = 'flex';

    let gotImage = false;
    const isSim = isConnectedToLocalSimulator();
    const obsCropAtCapture = !isHwPtzMode() && activePtzSession?.obsAppliedCrop
      ? { ...activePtzSession.obsAppliedCrop }
      : { left: 0, right: 0, top: 0, bottom: 0 };

    // 1. Fetch fresh direct source screenshot from OBS
    try {
      const res = await state.obs.call('GetSourceScreenshot', {
        sourceName,
        imageFormat: 'jpg',
        imageWidth: width,
      });
      if (!activePtzSession || activePtzSession.sourceName !== sourceName) return;

      if (res && res.imageData) {
        const prePtzW = Math.max(1, activePtzSession.sourceWidth || 1920);
        const prePtzH = Math.max(1, activePtzSession.sourceHeight || 1080);
        const capW = Math.max(1, prePtzW - obsCropAtCapture.left - obsCropAtCapture.right);
        const capH = Math.max(1, prePtzH - obsCropAtCapture.top - obsCropAtCapture.bottom);
        const origW = Math.max(capW, activePtzSession.origWidth || prePtzW);
        const origH = Math.max(capH, activePtzSession.origHeight || prePtzH);

        let finalDataUrl = res.imageData;
        let nextCapturedCrop = { left: 0, right: 0, top: 0, bottom: 0 };

        if (!isHwPtzMode() && !isSim && (capW < origW || capH < origH)) {
          const trimmed = await trimCroppedObsScreenshot(
            res.imageData,
            capW / origW,
            capH / origH,
            { origRatio: origW / origH, visRatio: capW / capH }
          );
          if (!activePtzSession || activePtzSession.sourceName !== sourceName) return;
          finalDataUrl = trimmed.dataUrl;

          const hasPtzCrop =
            obsCropAtCapture.left + obsCropAtCapture.right + obsCropAtCapture.top + obsCropAtCapture.bottom > 0;
          const matchesTightCapAspect =
            trimmed.natW > 0 &&
            trimmed.natH > 0 &&
            Math.abs(trimmed.natW / trimmed.natH - capW / capH) < 0.02 &&
            Math.abs(capW / capH - origW / origH) > 0.05;

          if (hasPtzCrop && (trimmed.wasTrimmed || matchesTightCapAspect)) {
            nextCapturedCrop = obsCropAtCapture;
          }
        }

        activePtzSession.capturedCrop = nextCapturedCrop;
        el.ptzLiveImg.src = finalDataUrl;
        el.ptzLiveImg.style.display = 'block';
        if (el.ptzPreviewFallback) el.ptzPreviewFallback.style.display = 'none';
        if (!skipCache) {
          thumbnailCache.set(sourceName, { dataUrl: finalDataUrl, timestamp: Date.now() });
        }
        gotImage = true;
      }
    } catch (_) {}

    // 2. Fallback to active scene screenshot if direct source screenshot failed
    if (!gotImage && activePtzSession?.sceneName) {
      try {
        const sceneRes = await state.obs.call('GetSourceScreenshot', {
          sourceName: activePtzSession.sceneName,
          imageFormat: 'jpg',
          imageWidth: width,
        });
        if (!activePtzSession || activePtzSession.sourceName !== sourceName) return;
        if (sceneRes && sceneRes.imageData) {
          activePtzSession.capturedCrop = { left: 0, right: 0, top: 0, bottom: 0 };
          el.ptzLiveImg.src = sceneRes.imageData;
          el.ptzLiveImg.style.display = 'block';
          if (el.ptzPreviewFallback) el.ptzPreviewFallback.style.display = 'none';
          gotImage = true;
        }
      } catch (_) {}
    }

    // 3. Fallback to synthetic active viewfinder frame if screenshot unavailable
    if (!gotImage && (!el.ptzLiveImg.src || el.ptzLiveImg.style.display === 'none')) {
      if (activePtzSession && activePtzSession.sourceName === sourceName) {
        activePtzSession.capturedCrop = { left: 0, right: 0, top: 0, bottom: 0 };
      }
      el.ptzLiveImg.src = generateSyntheticPtzFrame(sourceName);
      el.ptzLiveImg.style.display = 'block';
      if (el.ptzPreviewFallback) el.ptzPreviewFallback.style.display = 'none';
    }

    if (activePtzSession && activePtzSession.sourceName === sourceName) {
      if (isHwPtzMode()) {
        updateHwPositionReadout();
      } else {
        updatePtzUiIndicators();
      }
    }
  } catch (err) {
    console.warn('[PTZ Preview Frame Failed]', err);
    if (!el.ptzLiveImg.src || el.ptzLiveImg.style.display === 'none') {
      el.ptzLiveImg.src = generateSyntheticPtzFrame(sourceName);
      el.ptzLiveImg.style.display = 'block';
      if (el.ptzPreviewFallback) el.ptzPreviewFallback.style.display = 'none';
    }
  } finally {
    if (!silent && el.ptzLoadingSpinner) el.ptzLoadingSpinner.style.display = 'none';
  }
}

function updatePtzViewportSize() {
  if (!activePtzSession || !el.ptzGestureViewport) return;
  const container = el.ptzGestureViewport.parentElement;
  if (!container) return;
  const { boundsType, boundsWidth, boundsHeight, sourceWidth, sourceHeight } = activePtzSession;
  const hasBounds = boundsType !== 'OBS_BOUNDS_NONE' && boundsWidth > 0 && boundsHeight > 0;
  const targetAr = hasBounds
    ? boundsWidth / boundsHeight
    : Math.max(0.1, (sourceWidth || 1920) / (sourceHeight || 1080));

  const containerStyle = getComputedStyle(container);
  const padX = (parseFloat(containerStyle.paddingLeft) || 0) + (parseFloat(containerStyle.paddingRight) || 0);
  const availW = Math.max(100, container.clientWidth - padX);
  const availH = Math.max(220, Math.min(340, Math.round(window.innerHeight * 0.38)));
  const availAr = availW / availH;

  let vpW, vpH;
  if (targetAr >= availAr) {
    vpW = availW;
    vpH = availW / targetAr;
  } else {
    vpH = availH;
    vpW = availH * targetAr;
  }

  el.ptzGestureViewport.style.width = `${Math.round(vpW)}px`;
  el.ptzGestureViewport.style.height = `${Math.round(vpH)}px`;
  activePtzSession.viewportWidth = vpW;
  activePtzSession.viewportHeight = vpH;
}

function computePtzGeometry(session) {
  const srcW = Math.max(1, session?.sourceWidth || 1920);
  const srcH = Math.max(1, session?.sourceHeight || 1080);
  const z = Math.max(1.0, Math.min(20.0, session?.zoom || 1.0));
  const boundsType = session?.boundsType || 'OBS_BOUNDS_NONE';
  const hasBounds = boundsType !== 'OBS_BOUNDS_NONE' && (session?.boundsWidth || 0) > 0 && (session?.boundsHeight || 0) > 0;
  const boxW = hasBounds ? session.boundsWidth : srcW;
  const boxH = hasBounds ? session.boundsHeight : srcH;

  let visW = srcW / z;
  let visH = srcH / z;

  if (hasBounds) {
    if (boundsType === 'OBS_BOUNDS_SCALE_INNER') {
      const scale1 = Math.min(boxW / srcW, boxH / srcH);
      const targetScale = scale1 * z;
      visW = Math.min(srcW, boxW / targetScale);
      visH = Math.min(srcH, boxH / targetScale);
    } else if (boundsType === 'OBS_BOUNDS_SCALE_TO_WIDTH') {
      const scale1 = boxW / srcW;
      const targetScale = scale1 * z;
      visW = srcW / z;
      visH = srcH * scale1 <= boxH ? Math.min(srcH, boxH / targetScale) : srcH / z;
    } else if (boundsType === 'OBS_BOUNDS_SCALE_TO_HEIGHT') {
      const scale1 = boxH / srcH;
      const targetScale = scale1 * z;
      visH = srcH / z;
      visW = srcW * scale1 <= boxW ? Math.min(srcW, boxW / targetScale) : srcW / z;
    }
  }

  visW = Math.max(1, Math.min(srcW, visW));
  visH = Math.max(1, Math.min(srcH, visH));

  const marginX = Math.max(0, (srcW - visW) / 2);
  const marginY = Math.max(0, (srcH - visH) / 2);

  const px = marginX > 0.5 ? Math.max(-1.0, Math.min(1.0, session?.panX || 0)) : 0;
  const py = marginY > 0.5 ? Math.max(-1.0, Math.min(1.0, session?.panY || 0)) : 0;

  const left = Math.max(0, Math.round(marginX * (1 + px)));
  const right = Math.max(0, Math.round(marginX * (1 - px)));
  const top = Math.max(0, Math.round(marginY * (1 + py)));
  const bottom = Math.max(0, Math.round(marginY * (1 - py)));

  return {
    left,
    right,
    top,
    bottom,
    relative: true,
    visW: Math.max(1, srcW - left - right),
    visH: Math.max(1, srcH - top - bottom),
    marginX,
    marginY,
    srcW,
    srcH,
    boxW,
    boxH,
    hasBounds,
    boundsType,
    boundsAlignment: Number(session?.boundsAlignment ?? 0),
  };
}

function calculatePtzCrop(zoom, panX, panY, srcW = 1920, srcH = 1080, boundsType = 'OBS_BOUNDS_NONE', boxW = 0, boxH = 0) {
  const geom = computePtzGeometry({
    zoom,
    panX,
    panY,
    sourceWidth: srcW,
    sourceHeight: srcH,
    boundsType,
    boundsWidth: boxW,
    boundsHeight: boxH,
  });
  return {
    left: geom.left,
    right: geom.right,
    top: geom.top,
    bottom: geom.bottom,
    relative: true,
  };
}

function updatePtzUiIndicators() {
  if (!activePtzSession) return;
  if (isHwPtzMode()) {
    updateHwPositionReadout();
    return;
  }
  const z = activePtzSession.zoom;
  const zText = `${z.toFixed(2)}x`;

  if (el.ptzZoomIndicator) el.ptzZoomIndicator.textContent = zText;
  if (el.ptzZoomLevelText) {
    el.ptzZoomLevelText.textContent = z <= 1.01 ? '1.00x (Wide)' : `${zText} Zoomed`;
  }
  if (el.sliderPtzZoom) {
    el.sliderPtzZoom.value = String(z);
  }

  const geom = computePtzGeometry(activePtzSession);
  if (geom.marginX <= 0.5 && activePtzSession.panX !== 0) activePtzSession.panX = 0;
  if (geom.marginY <= 0.5 && activePtzSession.panY !== 0) activePtzSession.panY = 0;

  // Update visual framing guide crosshair position
  const crossH = document.querySelector('.ptz-crosshair-h');
  const crossV = document.querySelector('.ptz-crosshair-v');
  if (crossH) {
    const normY = 50 + (geom.marginY > 0.5 ? activePtzSession.panY : 0) * 30;
    crossH.style.top = `${normY}%`;
  }
  if (crossV) {
    const normX = 50 + (geom.marginX > 0.5 ? activePtzSession.panX : 0) * 30;
    crossV.style.left = `${normX}%`;
  }

  // 1:1 WYSIWYG preview matching OBS bounding box + crop filter
  if (el.ptzCropMask && el.ptzLiveImg && el.ptzGestureViewport) {
    if (!activePtzSession.viewportWidth || !activePtzSession.viewportHeight) {
      updatePtzViewportSize();
    }
    const vpW = activePtzSession.viewportWidth || el.ptzGestureViewport.clientWidth || 320;
    const vpH = activePtzSession.viewportHeight || el.ptzGestureViewport.clientHeight || 180;

    let scaleX;
    let scaleY;
    if (!geom.hasBounds) {
      const s = Math.min(vpW / geom.srcW, vpH / geom.srcH);
      scaleX = s;
      scaleY = s;
    } else if (geom.boundsType === 'OBS_BOUNDS_STRETCH') {
      scaleX = vpW / geom.visW;
      scaleY = vpH / geom.visH;
    } else if (geom.boundsType === 'OBS_BOUNDS_SCALE_OUTER') {
      const s = Math.max(vpW / geom.visW, vpH / geom.visH);
      scaleX = s;
      scaleY = s;
    } else if (geom.boundsType === 'OBS_BOUNDS_SCALE_TO_WIDTH') {
      const s = vpW / geom.visW;
      scaleX = s;
      scaleY = s;
    } else if (geom.boundsType === 'OBS_BOUNDS_SCALE_TO_HEIGHT') {
      const s = vpH / geom.visH;
      scaleX = s;
      scaleY = s;
    } else {
      const s = Math.min(vpW / geom.visW, vpH / geom.visH);
      scaleX = s;
      scaleY = s;
    }

    const maskW = geom.visW * scaleX;
    const maskH = geom.visH * scaleY;
    const align = geom.boundsAlignment || 0;

    let maskLeft = (vpW - maskW) / 2;
    if ((align & 1) !== 0) maskLeft = 0;
    else if ((align & 2) !== 0) maskLeft = vpW - maskW;

    let maskTop = (vpH - maskH) / 2;
    if ((align & 4) !== 0) maskTop = 0;
    else if ((align & 8) !== 0) maskTop = vpH - maskH;

    el.ptzCropMask.style.width = `${maskW}px`;
    el.ptzCropMask.style.height = `${maskH}px`;
    el.ptzCropMask.style.left = `${maskLeft}px`;
    el.ptzCropMask.style.top = `${maskTop}px`;

    const cap = activePtzSession.capturedCrop || { left: 0, right: 0, top: 0, bottom: 0 };
    const capW = Math.max(1, geom.srcW - cap.left - cap.right);
    const capH = Math.max(1, geom.srcH - cap.top - cap.bottom);

    el.ptzLiveImg.style.width = `${capW * scaleX}px`;
    el.ptzLiveImg.style.height = `${capH * scaleY}px`;
    el.ptzLiveImg.style.left = `${(cap.left - geom.left) * scaleX}px`;
    el.ptzLiveImg.style.top = `${(cap.top - geom.top) * scaleY}px`;
    el.ptzLiveImg.style.transform = '';

    activePtzSession.dispScaleX = scaleX;
    activePtzSession.dispScaleY = scaleY;
    applyPtzLiveVideoGeometry(geom);
  }

  // Update Hik-Connect 360° red joystick puck and coordinates
  updateHikKnobVisual();
}

function queuePtzUpdate(immediate = false) {
  if (!activePtzSession) return;
  updatePtzUiIndicators();

  const now = Date.now();
  const delay = immediate ? 0 : Math.max(0, 50 - (now - lastPtzDispatchTime));

  if (ptzDispatchTimeout) clearTimeout(ptzDispatchTimeout);
  ptzDispatchTimeout = setTimeout(async () => {
    lastPtzDispatchTime = Date.now();
    await dispatchPtzToObs();
  }, delay);
}

let isPtzDispatching = false;
let hasQueuedPtzDispatch = false;

async function executePtzDispatch() {
  if (!activePtzSession) return;
  const { sourceName } = activePtzSession;
  const geom = computePtzGeometry(activePtzSession);

  // If zoomed all the way out (no crop on any edge), remove the temporary filter as requested
  if (geom.left === 0 && geom.right === 0 && geom.top === 0 && geom.bottom === 0) {
    await state.obs.call('RemoveSourceFilter', { sourceName, filterName: LIVE_PTZ_FILTER_NAME }).catch(() => null);
    for (const legacy of LEGACY_PTZ_FILTER_NAMES) {
      await state.obs.call('RemoveSourceFilter', { sourceName, filterName: legacy }).catch(() => null);
    }
    if (activePtzSession && activePtzSession.sourceName === sourceName) {
      activePtzSession.obsAppliedCrop = { left: 0, right: 0, top: 0, bottom: 0 };
    }
    return;
  }

  const cropSettings = {
    left: geom.left,
    right: geom.right,
    top: geom.top,
    bottom: geom.bottom,
    relative: true,
  };

  // Fast path: Try updating existing filter settings directly
  try {
    await state.obs.call('SetSourceFilterSettings', {
      sourceName,
      filterName: LIVE_PTZ_FILTER_NAME,
      filterSettings: cropSettings,
      overlay: true,
    });
    await state.obs.call('SetSourceFilterEnabled', {
      sourceName,
      filterName: LIVE_PTZ_FILTER_NAME,
      filterEnabled: true,
    }).catch(() => null);
  } catch (setErr) {
    // If filter does not exist yet (code 600 or "not found"), create it
    try {
      await state.obs.call('CreateSourceFilter', {
        sourceName,
        filterName: LIVE_PTZ_FILTER_NAME,
        filterKind: 'crop_filter',
        filterSettings: cropSettings,
      });
    } catch (createErr) {
      // If it already exists (code 601 or "already exists"), update its settings safely
      const isAlreadyExists = createErr?.code === 601 ||
        (createErr?.message && createErr.message.toLowerCase().includes('already exists'));
      if (isAlreadyExists) {
        await state.obs.call('SetSourceFilterSettings', {
          sourceName,
          filterName: LIVE_PTZ_FILTER_NAME,
          filterSettings: cropSettings,
          overlay: true,
        }).catch(() => null);
        await state.obs.call('SetSourceFilterEnabled', {
          sourceName,
          filterName: LIVE_PTZ_FILTER_NAME,
          filterEnabled: true,
        }).catch(() => null);
      } else {
        console.warn('[PTZ Filter Create Notice]', createErr?.message || createErr);
      }
    }
  }

  if (activePtzSession && activePtzSession.sourceName === sourceName) {
    activePtzSession.obsAppliedCrop = {
      left: geom.left,
      right: geom.right,
      top: geom.top,
      bottom: geom.bottom,
    };
  }
  thumbnailCache.delete(sourceName);

  if (state.isPreviewExpanded) {
    setTimeout(fetchPreviewSnapshot, 200);
  }
}

async function dispatchPtzToObs() {
  if (!activePtzSession) return;
  if (isPtzDispatching) {
    hasQueuedPtzDispatch = true;
    return;
  }
  isPtzDispatching = true;
  try {
    do {
      hasQueuedPtzDispatch = false;
      await executePtzDispatch();
    } while (hasQueuedPtzDispatch && activePtzSession);
  } catch (err) {
    console.warn('[dispatchPtzToObs Handled]', err?.message || err);
  } finally {
    isPtzDispatching = false;
  }
}

async function returnToWideAction() {
  if (!activePtzSession) return;
  activePtzSession.zoom = 1.0;
  activePtzSession.panX = 0;
  activePtzSession.panY = 0;
  activePtzSession.hasPtzModified = true;
  updatePtzUiIndicators();

  const { sourceName } = activePtzSession;
  try {
    // User requirement: "remove this filter as soon as reset called"
    await state.obs.call('RemoveSourceFilter', { sourceName, filterName: LIVE_PTZ_FILTER_NAME }).catch(() => null);
    for (const legacy of LEGACY_PTZ_FILTER_NAMES) {
      await state.obs.call('RemoveSourceFilter', { sourceName, filterName: legacy }).catch(() => null);
    }

    if (activePtzSession && activePtzSession.sourceName === sourceName) {
      activePtzSession.obsAppliedCrop = { left: 0, right: 0, top: 0, bottom: 0 };
      thumbnailCache.delete(sourceName);
      const cap = activePtzSession.capturedCrop;
      if (cap && cap.left + cap.right + cap.top + cap.bottom > 0) {
        fetchPtzPreviewFrame(sourceName);
      }
    }

    await loadPtzPresetsList(sourceName);
    showPtzBanner('✓ Reset to Wide 1.0x (temporary PTZ filter removed)', false);

    if (state.isPreviewExpanded) {
      setTimeout(fetchPreviewSnapshot, 200);
    }
  } catch (err) {
    console.error('Failed to return to wide:', err);
    showPtzBanner(`Error returning to wide: ${err.message}`, true);
  }
}

async function loadPtzPresetsList(sourceName) {
  if (!el.ptzPresetsListContainer) return;
  if (!sourceName || state.obsStatus !== 'connected') {
    el.ptzPresetsListContainer.innerHTML = `
      <div style="font-size: 11.5px; color: var(--obs-text-gray); padding: 8px 0; text-align: center;">
        OBS Studio is offline. Connect to view presets.
      </div>
    `;
    return;
  }
  el.ptzPresetsListContainer.innerHTML = `
    <div style="font-size: 11.5px; color: var(--obs-text-gray); padding: 8px 0; text-align: center;">
      Loading filter presets...
    </div>
  `;

  try {
    const res = await state.obs.call('GetSourceFilterList', { sourceName });
    const filters = res?.filters || [];
    const ptzFilters = filters.filter(
      (f) =>
        (f.filterName.startsWith('PTZ') || f.filterKind === 'crop_filter' || f.filterKind === 'move_source_filter') &&
        f.filterName !== LIVE_PTZ_FILTER_NAME &&
        !LEGACY_PTZ_FILTER_NAMES.includes(f.filterName)
    );

    if (ptzFilters.length === 0) {
      el.ptzPresetsListContainer.innerHTML = `
        <div style="font-size: 11.5px; color: var(--obs-text-gray); padding: 10px 0; text-align: center;">
          No PTZ presets saved yet. Adjust framing above and click "Save as Filter Preset".
        </div>
      `;
      return;
    }

    el.ptzPresetsListContainer.innerHTML = '';
    ptzFilters.forEach((filter) => {
      const card = document.createElement('div');
      card.className = `ptz-preset-item-card ${filter.filterEnabled ? 'active' : ''}`;

      card.innerHTML = `
        <div class="ptz-preset-info-left">
          <span class="ptz-preset-name">${escapeHtml(filter.filterName)}</span>
          <span class="filter-kind-pill" style="font-size: 10px;">${escapeHtml(filter.filterKind)}</span>
        </div>
        <div class="ptz-preset-actions-right">
          <button type="button" class="btn-blade-eye ${filter.filterEnabled ? 'visible' : 'hidden'}" title="Toggle Preset">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2">
              ${
                filter.filterEnabled
                  ? `<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3" fill="currentColor"/>`
                  : `<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/>`
              }
            </svg>
          </button>
          <button type="button" class="btn-filter-trash" title="Delete Preset">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <polyline points="3 6 5 6 21 6"/>
              <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
            </svg>
          </button>
        </div>
      `;

      // Eye button toggles this preset exclusively
      const btnEye = card.querySelector('.btn-blade-eye');
      btnEye.addEventListener('click', async (e) => {
        e.preventDefault();
        const next = !filter.filterEnabled;
        try {
          if (next) {
            // Disable other PTZ filters for exclusive activation
            for (const other of ptzFilters) {
              if (other.filterName !== filter.filterName && other.filterEnabled) {
                await state.obs.call('SetSourceFilterEnabled', {
                  sourceName,
                  filterName: other.filterName,
                  filterEnabled: false,
                });
              }
            }
          }
          await state.obs.call('SetSourceFilterEnabled', {
            sourceName,
            filterName: filter.filterName,
            filterEnabled: next,
          });
          await loadPtzPresetsList(sourceName);
          showPtzBanner(`✓ Preset "${filter.filterName}" ${next ? 'activated' : 'disabled'}`, false);
        } catch (err) {
          console.error(err);
        }
      });

      // Delete button
      const btnTrash = card.querySelector('.btn-filter-trash');
      btnTrash.addEventListener('click', async (e) => {
        e.preventDefault();
        try {
          await state.obs.call('RemoveSourceFilter', {
            sourceName,
            filterName: filter.filterName,
          });
          await loadPtzPresetsList(sourceName);
          showPtzBanner(`Removed preset filter "${filter.filterName}"`, false);
        } catch (err) {
          console.error(err);
        }
      });

      el.ptzPresetsListContainer.appendChild(card);
    });
  } catch (err) {
    if (
      !state.obs.identified ||
      err?.message?.includes('Not connected') ||
      err?.message?.includes('disconnect') ||
      err?.message?.includes('closed') ||
      state.obsStatus !== 'connected'
    ) {
      if (el.ptzPresetsListContainer) {
        el.ptzPresetsListContainer.innerHTML = `
          <div style="font-size: 11.5px; color: var(--obs-text-gray); padding: 8px 0; text-align: center;">
            Disconnected from OBS Studio.
          </div>
        `;
      }
      return;
    }
    console.warn('Notice loading presets:', err?.message || err);
    if (el.ptzPresetsListContainer) {
      el.ptzPresetsListContainer.innerHTML = `
        <div style="font-size: 11.5px; color: var(--obs-text-gray); padding: 8px 0; text-align: center;">
          Presets temporarily unavailable.
        </div>
      `;
    }
  }
}

async function saveCurrentPtzPreset(presetName) {
  if (!activePtzSession) return;
  if (isHwPtzMode()) {
    if (obsPtzState.renamingPreset) {
      await renameHwPtzPreset(obsPtzState.renamingPreset, presetName);
      return;
    }
    await saveHwPtzPreset(el.inputPtzPresetSlot?.value || 1, presetName);
    return;
  }
  const cleanName = presetName.trim();
  if (!cleanName) return;

  const { sourceName } = activePtzSession;
  const geom = computePtzGeometry(activePtzSession);
  const cropSettings = {
    left: geom.left,
    right: geom.right,
    top: geom.top,
    bottom: geom.bottom,
    relative: true,
  };

  try {
    await state.obs.call('CreateSourceFilter', {
      sourceName,
      filterName: cleanName,
      filterKind: 'crop_filter',
      filterSettings: cropSettings,
    });
    showPtzBanner(`✓ Created PTZ filter preset "${cleanName}" in OBS Studio!`, false);
    await loadPtzPresetsList(sourceName);
    closeSavePtzPresetModal();
  } catch (err) {
    const isAlreadyExists = err?.code === 601 || (err?.message && err.message.toLowerCase().includes('already exists'));
    if (isAlreadyExists) {
      try {
        await state.obs.call('SetSourceFilterSettings', {
          sourceName,
          filterName: cleanName,
          filterSettings: cropSettings,
          overlay: true,
        });
        await state.obs.call('SetSourceFilterEnabled', {
          sourceName,
          filterName: cleanName,
          filterEnabled: true,
        }).catch(() => null);
        showPtzBanner(`✓ Updated existing PTZ preset "${cleanName}" in OBS Studio!`, false);
        await loadPtzPresetsList(sourceName);
        closeSavePtzPresetModal();
        return;
      } catch (updateErr) {
        console.error('Failed to update existing preset:', updateErr);
      }
    }
    console.error('Failed to save preset filter:', err);
    showPtzBanner(`Error saving preset filter: ${err.message}`, true);
  }
}

function openSavePtzPresetModal() {
  if (!activePtzSession) return;
  obsPtzState.renamingPreset = null;
  const hw = isHwPtzMode();
  if (el.groupPtzPresetSlot) el.groupPtzPresetSlot.style.display = hw ? 'block' : 'none';
  if (el.ptzSavePresetHelp) {
    el.ptzSavePresetHelp.textContent = hw
      ? 'Saves the current physical camera position to the selected ONVIF preset slot via obs-ptz.'
      : 'This creates a permanent Crop/Pad filter in OBS Studio under this source so you can toggle it anytime.';
  }
  const titleEl = el.modalSavePtzPreset?.querySelector('.dialog-title-blade');
  if (titleEl) titleEl.textContent = hw ? 'Save ONVIF Camera Preset' : 'Save PTZ Filter Preset';
  if (el.btnHwRenameTemp) el.btnHwRenameTemp.style.display = 'none';
  if (el.btnHwRenameOnvif) el.btnHwRenameOnvif.style.display = 'none';
  if (el.btnSubmitSavePtzPreset) {
    el.btnSubmitSavePtzPreset.style.display = '';
    el.btnSubmitSavePtzPreset.textContent = hw ? 'Save Preset' : 'Save Filter';
  }

  if (hw && el.inputPtzPresetSlot) {
    const occupiedSlots = new Set(
      (obsPtzState.presets || [])
        .filter((p) => p.store === 'local' || p.hasThumbnail || !/^Preset \d+$/i.test(String(p.name || '').trim()))
        .map((p) => Number(p.slot))
    );
    let nextSlot = 1;
    while (occupiedSlots.has(nextSlot) && nextSlot < 16) nextSlot += 1;
    if (occupiedSlots.has(nextSlot)) nextSlot = 1;
    el.inputPtzPresetSlot.value = String(nextSlot);
    if (el.inputPtzPresetName) el.inputPtzPresetName.value = `Preset ${nextSlot}`;
  } else if (el.inputPtzPresetName) {
    el.inputPtzPresetName.value = `PTZ - Zoom ${activePtzSession.zoom.toFixed(1)}x`;
  }
  if (el.modalSavePtzPreset) {
    el.modalSavePtzPreset.classList.add('open');
    pushDialogBack('modal-save-ptz-preset', closeSavePtzPresetModal);
    setTimeout(() => {
      el.inputPtzPresetName.focus();
      el.inputPtzPresetName.select();
    }, 100);
  }
}

function closeSavePtzPresetModal() {
  obsPtzState.renamingPreset = null;
  if (el.modalSavePtzPreset) {
    el.modalSavePtzPreset.classList.remove('open');
  }
  popDialogBack('modal-save-ptz-preset');
}

function setupPtzGestureHandlers() {
  if (!el.ptzGestureViewport) return;

  el.ptzGestureViewport.addEventListener('pointerdown', (e) => {
    if (!activePtzSession) return;
    try { el.ptzGestureViewport.setPointerCapture(e.pointerId); } catch (_) {}
    activePtzPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (activePtzPointers.size === 2) {
      const pts = Array.from(activePtzPointers.values());
      initialPinchDistance = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      initialPtzZoom = activePtzSession.zoom;
      if (isHwPtzMode()) {
        const wasPanning = !!obsPtzState.dragAnchor || !!obsPtzState.calDragState;
        obsPtzState.pinchActive = true;
        obsPtzState.lastPinchDistance = initialPinchDistance;
        obsPtzState.calDragState = null;
        const cal = getActiveHwCalibration();
        if (isHwAbsPreviewActive()) {
          obsPtzState.absPreviewGen += 1;
          stopHwPreviewPolling(false);
          const curG = obsPtzState.absPreviewGesture;
          const baseZoom = curG ? curG.targetZoom : (Number(obsPtzState.position.zoom) || 0);
          obsPtzState.absPreviewGesture = {
            txPx: curG ? curG.txPx : 0,
            tyPx: curG ? curG.tyPx : 0,
            scale: curG ? curG.scale : 1,
            basePan: curG ? curG.basePan : (Number(obsPtzState.position.pan) || 0),
            baseTilt: curG ? curG.baseTilt : (Number(obsPtzState.position.tilt) || 0),
            baseZoom: curG ? curG.baseZoom : baseZoom,
            targetPan: curG ? curG.targetPan : (Number(obsPtzState.position.pan) || 0),
            targetTilt: curG ? curG.targetTilt : (Number(obsPtzState.position.tilt) || 0),
            targetZoom: baseZoom,
            panChanged: curG ? curG.panChanged : false,
            tiltChanged: curG ? curG.tiltChanged : false,
            zoomChanged: curG ? curG.zoomChanged : false,
            startX: 0,
            startY: 0,
            startTx: curG ? curG.txPx : 0,
            startTy: curG ? curG.tyPx : 0,
            startPan: curG ? curG.targetPan : (Number(obsPtzState.position.pan) || 0),
            startTilt: curG ? curG.targetTilt : (Number(obsPtzState.position.tilt) || 0),
            startZoom: baseZoom,
            startDist: initialPinchDistance,
            startMag: calZoomToMag(cal, baseZoom),
            startScale: curG ? curG.scale : 1,
          };
          obsPtzState.calPinchState = null;
          hideHwDragIndicator();
          return;
        }
        if (cal?.supportsAbs) {
          obsPtzState.calPinchState = {
            startDist: initialPinchDistance,
            startZoom: Number(obsPtzState.position.zoom) || 0,
            startMag: calZoomToMag(cal, Number(obsPtzState.position.zoom) || 0),
          };
        } else {
          obsPtzState.calPinchState = null;
        }
        hideHwDragIndicator();
        if (wasPanning) {
          stopHwPtzMovement();
        }
      }
    } else if (activePtzPointers.size === 1 && isHwPtzMode()) {
      const rect = el.ptzGestureViewport.getBoundingClientRect();
      const ax = e.clientX - rect.left;
      const ay = e.clientY - rect.top;
      obsPtzState.dragAnchor = { x: ax, y: ay };
      obsPtzState.pinchActive = false;
      obsPtzState.lastPinchDistance = 0;
      obsPtzState.calPinchState = null;
      const cal = getActiveHwCalibration();
      if (isHwAbsPreviewActive()) {
        obsPtzState.absPreviewGen += 1;
        stopHwPreviewPolling(false);
        clearHwAbsPreviewTransform();
        const startPan = Number(obsPtzState.position.pan) || 0;
        const startTilt = Number(obsPtzState.position.tilt) || 0;
        const startZoom = Number(obsPtzState.position.zoom) || 0;
        obsPtzState.absPreviewGesture = {
          txPx: 0,
          tyPx: 0,
          scale: 1,
          basePan: startPan,
          baseTilt: startTilt,
          baseZoom: startZoom,
          targetPan: startPan,
          targetTilt: startTilt,
          targetZoom: startZoom,
          panChanged: false,
          tiltChanged: false,
          zoomChanged: false,
          startX: e.clientX,
          startY: e.clientY,
          startTx: 0,
          startTy: 0,
          startPan,
          startTilt,
          startZoom,
          startDist: 0,
          startMag: calZoomToMag(cal, startZoom),
          startScale: 1,
        };
        obsPtzState.calDragState = null;
        hideHwDragIndicator();
        return;
      }
      if (cal?.supportsAbs) {
        obsPtzState.calDragState = {
          startX: e.clientX,
          startY: e.clientY,
          startPan: Number(obsPtzState.position.pan) || 0,
          startTilt: Number(obsPtzState.position.tilt) || 0,
          startZoom: Number(obsPtzState.position.zoom) || 0,
        };
      } else {
        obsPtzState.calDragState = null;
        showHwDragIndicator(ax, ay, ax, ay);
      }
    }
  });

  el.ptzGestureViewport.addEventListener('pointermove', (e) => {
    if (!activePtzSession || !activePtzPointers.has(e.pointerId)) return;

    if (isHwPtzMode()) {
      activePtzPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const speedMult = getHwPtzSpeedMultiplier();
      const cal = getActiveHwCalibration();

      if (activePtzPointers.size === 2) {
        // 2-Finger Pinch to Zoom (CSS preview + send on release, calibrated throttled abs, or velocity fallback)
        const pts = Array.from(activePtzPointers.values());
        const currentDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (obsPtzState.absPreviewGesture && obsPtzState.absPreviewGesture.startDist > 10 && cal?.supportsAbs) {
          const g = obsPtzState.absPreviewGesture;
          const ratio = currentDist / g.startDist;
          const targetMag = g.startMag * ratio;
          const targetZoom = calMagToZoom(cal, targetMag);
          g.targetZoom = targetZoom;
          g.zoomChanged = Math.abs(targetZoom - g.baseZoom) >= Math.max(0.002, (cal.deadbandZoom || 0.004) * 0.6);
          g.scale = Math.max(0.5, Math.min(4.0, g.startScale * ratio));
          applyHwAbsPreviewTransform(g);
          return;
        }
        if (cal?.supportsAbs && obsPtzState.calPinchState && obsPtzState.calPinchState.startDist > 10) {
          const targetMag = obsPtzState.calPinchState.startMag * (currentDist / obsPtzState.calPinchState.startDist);
          const targetZoom = calMagToZoom(cal, targetMag);
          if (Math.abs(targetZoom - (obsPtzState.position.zoom || 0)) >= Math.max(0.002, (cal.deadbandZoom || 0.004) * 0.6)) {
            sendHwAbsMoveQueued({ zoom: targetZoom }, false);
          }
          return;
        }
        const prevDist = obsPtzState.lastPinchDistance || initialPinchDistance;
        if (prevDist > 10) {
          const delta = currentDist - prevDist;
          if (Math.abs(delta) >= 5) {
            const zDir = delta > 0 ? 1 : -1;
            const zMag = Math.min(1.0, Math.max(0.35, Math.abs(delta) / 28)) * speedMult;
            sendHwPtzVelocity(0, 0, zDir * zMag);
            obsPtzState.lastPinchDistance = currentDist;
            if (obsPtzState.pinchStopTimer) clearTimeout(obsPtzState.pinchStopTimer);
            obsPtzState.pinchStopTimer = setTimeout(() => {
              obsPtzState.pinchStopTimer = null;
              if (isHwPtzMode() && obsPtzState.pinchActive) {
                sendHwPtzVelocity(0, 0, 0);
              }
            }, 220);
          }
        } else {
          obsPtzState.lastPinchDistance = currentDist;
        }
      } else if (activePtzPointers.size === 1 && obsPtzState.dragAnchor) {
        // 1-Finger Drag to Pan/Tilt (CSS preview + send on release, calibrated throttled abs, or velocity slide)
        const rect = el.ptzGestureViewport.getBoundingClientRect();
        if (obsPtzState.absPreviewGesture && cal?.supportsAbs) {
          const g = obsPtzState.absPreviewGesture;
          const dxPx = e.clientX - g.startX;
          const dyPx = e.clientY - g.startY;
          const maxTx = Math.max(40, rect.width * 0.85);
          const maxTy = Math.max(40, rect.height * 0.85);
          g.txPx = Math.max(-maxTx, Math.min(maxTx, g.startTx + dxPx));
          g.tyPx = Math.max(-maxTy, Math.min(maxTy, g.startTy + dyPx));
          const { panPerW, tiltPerH } = getCalPanTiltPerScreen(cal, g.targetZoom);
          g.targetPan = Math.max(-1, Math.min(1, g.startPan + (dxPx / Math.max(1, rect.width)) * panPerW * (cal.panScreenSign || -1)));
          g.targetTilt = Math.max(-1, Math.min(1, g.startTilt + (dyPx / Math.max(1, rect.height)) * tiltPerH * (cal.tiltScreenSign || 1)));
          g.panChanged = Math.abs(g.targetPan - g.basePan) >= Math.max(0.002, (cal.deadbandPan || 0.004) * 0.6);
          g.tiltChanged = Math.abs(g.targetTilt - g.baseTilt) >= Math.max(0.002, (cal.deadbandTilt || 0.004) * 0.6);
          applyHwAbsPreviewTransform(g);
          return;
        }
        if (cal?.supportsAbs && obsPtzState.calDragState) {
          const dxPx = e.clientX - obsPtzState.calDragState.startX;
          const dyPx = e.clientY - obsPtzState.calDragState.startY;
          const { panPerW, tiltPerH } = getCalPanTiltPerScreen(cal, obsPtzState.calDragState.startZoom);
          const targetPan = obsPtzState.calDragState.startPan + (dxPx / Math.max(1, rect.width)) * panPerW * (cal.panScreenSign || -1);
          const targetTilt = obsPtzState.calDragState.startTilt + (dyPx / Math.max(1, rect.height)) * tiltPerH * (cal.tiltScreenSign || 1);
          const dP = Math.abs(targetPan - (obsPtzState.position.pan || 0));
          const dT = Math.abs(targetTilt - (obsPtzState.position.tilt || 0));
          if (dP >= Math.max(0.002, (cal.deadbandPan || 0.004) * 0.6) || dT >= Math.max(0.002, (cal.deadbandTilt || 0.004) * 0.6)) {
            sendHwAbsMoveQueued({ pan: targetPan, tilt: targetTilt }, false);
          }
          return;
        }
        const curX = e.clientX - rect.left;
        const curY = e.clientY - rect.top;
        const maxR = Math.max(48, Math.min(rect.width, rect.height) * 0.28);
        let dx = curX - obsPtzState.dragAnchor.x;
        let dy = curY - obsPtzState.dragAnchor.y;
        const dist = Math.hypot(dx, dy);
        if (dist > maxR) {
          dx = (dx / dist) * maxR;
          dy = (dy / dist) * maxR;
        }
        showHwDragIndicator(
          obsPtzState.dragAnchor.x,
          obsPtzState.dragAnchor.y,
          obsPtzState.dragAnchor.x + dx,
          obsPtzState.dragAnchor.y + dy
        );
        const normX = dx / maxR;
        const normY = dy / maxR;
        const mag = Math.hypot(normX, normY);
        if (mag > 0.1) {
          const shaped = Math.pow(mag, 1.35);
          const pan = (normX / mag) * shaped * speedMult;
          const tilt = -(normY / mag) * shaped * speedMult;
          sendHwPtzVelocity(pan, tilt, 0);
        } else {
          sendHwPtzVelocity(0, 0, 0);
        }
      }
      return;
    }

    if (activePtzPointers.size === 2) {
      // 2-Finger Pinch to Zoom (up to max 20x)
      activePtzPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const pts = Array.from(activePtzPointers.values());
      const currentDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (initialPinchDistance > 10) {
        const ratio = currentDist / initialPinchDistance;
        activePtzSession.hasPtzModified = true;
        activePtzSession.zoom = Math.max(1.0, Math.min(20.0, initialPtzZoom * ratio));
        queuePtzUpdate(false);
      }
    } else if (activePtzPointers.size === 1) {
      // 1-Finger Drag to Pan (1:1 pixel-matched to cropped preview)
      const prev = activePtzPointers.get(e.pointerId);
      const deltaX = e.clientX - prev.x;
      const deltaY = e.clientY - prev.y;
      activePtzPointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      const geom = computePtzGeometry(activePtzSession);
      const scaleX = activePtzSession.dispScaleX || 1;
      const scaleY = activePtzSession.dispScaleY || 1;

      activePtzSession.hasPtzModified = true;
      if (geom.marginX > 0.5) {
        const stepX = deltaX / (geom.marginX * scaleX);
        activePtzSession.panX = Math.max(-1.0, Math.min(1.0, activePtzSession.panX - stepX));
      } else {
        activePtzSession.panX = 0;
      }
      if (geom.marginY > 0.5) {
        const stepY = deltaY / (geom.marginY * scaleY);
        activePtzSession.panY = Math.max(-1.0, Math.min(1.0, activePtzSession.panY - stepY));
      } else {
        activePtzSession.panY = 0;
      }

      queuePtzUpdate(false);
    }
  });

  const onPointerEnd = (e) => {
    activePtzPointers.delete(e.pointerId);
    if (isHwPtzMode()) {
      if (activePtzPointers.size === 0) {
        const hadAbsPreview = !!obsPtzState.absPreviewGesture;
        const hadCal = !!(obsPtzState.calDragState || obsPtzState.calPinchState);
        obsPtzState.pinchActive = false;
        obsPtzState.lastPinchDistance = 0;
        obsPtzState.calDragState = null;
        obsPtzState.calPinchState = null;
        if (hadAbsPreview) {
          obsPtzState.dragAnchor = null;
          hideHwDragIndicator();
          commitHwAbsPreviewGesture();
        } else if (hadCal) {
          flushHwAbsMoveQueue();
          stopHwPreviewPolling(true);
          obsPtzState.dragAnchor = null;
          hideHwDragIndicator();
        } else {
          stopHwPtzMovement();
        }
      } else if (activePtzPointers.size === 1 && obsPtzState.pinchActive) {
        const hadAbsPreview = !!obsPtzState.absPreviewGesture;
        const hadCalPinch = !!obsPtzState.calPinchState;
        obsPtzState.pinchActive = false;
        obsPtzState.lastPinchDistance = 0;
        obsPtzState.calPinchState = null;
        if (hadAbsPreview) {
          const remaining = Array.from(activePtzPointers.values())[0];
          if (remaining && el.ptzGestureViewport) {
            const rect = el.ptzGestureViewport.getBoundingClientRect();
            obsPtzState.dragAnchor = { x: remaining.x - rect.left, y: remaining.y - rect.top };
            const g = obsPtzState.absPreviewGesture;
            g.startX = remaining.x;
            g.startY = remaining.y;
            g.startTx = g.txPx;
            g.startTy = g.tyPx;
            g.startPan = g.targetPan;
            g.startTilt = g.targetTilt;
          }
          return;
        }
        if (hadCalPinch) {
          flushHwAbsMoveQueue();
        } else {
          stopHwPtzMovement();
        }
        // Re-anchor drag to the remaining finger so panning continues seamlessly
        const remaining = Array.from(activePtzPointers.values())[0];
        if (remaining && el.ptzGestureViewport) {
          const rect = el.ptzGestureViewport.getBoundingClientRect();
          const ax = remaining.x - rect.left;
          const ay = remaining.y - rect.top;
          obsPtzState.dragAnchor = { x: ax, y: ay };
          const cal = getActiveHwCalibration();
          if (cal?.supportsAbs) {
            obsPtzState.calDragState = {
              startX: remaining.x,
              startY: remaining.y,
              startPan: Number(obsPtzState.position.pan) || 0,
              startTilt: Number(obsPtzState.position.tilt) || 0,
              startZoom: Number(obsPtzState.position.zoom) || 0,
            };
          } else {
            showHwDragIndicator(ax, ay, ax, ay);
          }
        }
      }
      return;
    }
    if (activePtzSession && activePtzPointers.size === 0) {
      queuePtzUpdate(true);
    }
  };

  el.ptzGestureViewport.addEventListener('pointerup', onPointerEnd);
  el.ptzGestureViewport.addEventListener('pointercancel', onPointerEnd);
  el.ptzGestureViewport.addEventListener('lostpointercapture', onPointerEnd);

  // Mouse wheel zoom (up to max 20x in Digital mode, throttled pulse zoom in ONVIF mode)
  el.ptzGestureViewport.addEventListener(
    'wheel',
    (e) => {
      if (!activePtzSession) return;
      e.preventDefault();
      if (isHwPtzMode()) {
        const dir = e.deltaY > 0 ? -1 : 1;
        const speed = getHwPtzSpeedMultiplier() * 0.85;
        obsPtzState.lastWheelZoomDir = dir;
        sendHwPtzVelocity(0, 0, dir * speed);
        if (obsPtzState.wheelStopTimer) clearTimeout(obsPtzState.wheelStopTimer);
        obsPtzState.wheelStopTimer = setTimeout(() => {
          stopHwPtzMovement();
        }, 220);
        return;
      }
      const delta = e.deltaY > 0 ? -0.2 : 0.2;
      activePtzSession.hasPtzModified = true;
      activePtzSession.zoom = Math.max(1.0, Math.min(20.0, activePtzSession.zoom + delta));
      queuePtzUpdate(true);
    },
    { passive: false }
  );
}

// --- Hik-Connect PTZ 360° Velocity Joystick Engine ---
function updateHikKnobVisual() {
  const knob = document.getElementById('hik-ptz-knob');
  if (!knob || !activePtzSession) return;
  // If not dragging, keep the red puck centered
  if (!isJoystickDragging) {
    knob.style.transform = 'translate(-50%, -50%)';
  }

  if (isHwPtzMode()) {
    updateHwPositionReadout();
    return;
  }

  const txtX = document.getElementById('hik-pan-x-text');
  const txtY = document.getElementById('hik-pan-y-text');
  if (txtX) txtX.textContent = `Pan: ${Math.round(activePtzSession.panX * 100)}%`;
  if (txtY) txtY.textContent = `Tilt: ${Math.round(activePtzSession.panY * 100)}%`;
}

function startHikJoystickLoop() {
  if (hikJoystickRafId) return;
  hikJoystickLastTime = performance.now();

  function loop(now) {
    const dt = Math.min(0.08, (now - hikJoystickLastTime) / 1000);
    hikJoystickLastTime = now;

    if (activePtzSession && isJoystickDragging) {
      const mag = Math.hypot(hikJoystickDeflection.x, hikJoystickDeflection.y);
      if (isHwPtzMode()) {
        if (mag > 0.06) {
          const spd = getHwPtzSpeedMultiplier();
          const shaped = Math.pow(mag, 1.4) * spd;
          const pan = (hikJoystickDeflection.x / mag) * shaped;
          const tilt = -(hikJoystickDeflection.y / mag) * shaped;
          sendHwPtzVelocity(pan, tilt, 0);
        } else {
          sendHwPtzVelocity(0, 0, 0);
        }
      } else if (mag > 0.05) {
        // Deadzone of 0.05. Above deadzone: slight move slowly moves, large/full move moves faster
        const sensMult = ptzPanStepSize / 0.06;
        const speed = Math.pow(mag, 1.7) * 0.95 * sensMult; // pan units per second
        const dirX = hikJoystickDeflection.x / mag;
        const dirY = hikJoystickDeflection.y / mag;

        const geom = computePtzGeometry(activePtzSession);
        const prevX = activePtzSession.panX;
        const prevY = activePtzSession.panY;

        if (geom.marginX > 0.5) {
          activePtzSession.panX = Math.max(-1.0, Math.min(1.0, activePtzSession.panX + dirX * speed * dt));
        } else {
          activePtzSession.panX = 0;
        }
        if (geom.marginY > 0.5) {
          activePtzSession.panY = Math.max(-1.0, Math.min(1.0, activePtzSession.panY + dirY * speed * dt));
        } else {
          activePtzSession.panY = 0;
        }

        if (activePtzSession.panX !== prevX || activePtzSession.panY !== prevY) {
          activePtzSession.hasPtzModified = true;
        }

        updatePtzUiIndicators();
        queuePtzUpdate(false);
      }
    }

    if (isJoystickDragging) {
      hikJoystickRafId = requestAnimationFrame(loop);
    } else {
      hikJoystickRafId = null;
    }
  }

  hikJoystickRafId = requestAnimationFrame(loop);
}

function stopHikJoystickVelocityLoop() {
  if (hikJoystickRafId) {
    cancelAnimationFrame(hikJoystickRafId);
    hikJoystickRafId = null;
  }
  isJoystickDragging = false;
  hikJoystickDeflection = { x: 0, y: 0 };
  const knob = document.getElementById('hik-ptz-knob');
  if (knob) {
    knob.classList.remove('dragging');
    knob.style.transform = 'translate(-50%, -50%)';
  }
}

function setupHikJoystick() {
  const dial = document.getElementById('hik-ptz-dial');
  const knob = document.getElementById('hik-ptz-knob');
  if (!dial || !knob) return;

  function handleJoystickPointer(clientX, clientY) {
    if (!activePtzSession) return;
    const rect = dial.getBoundingClientRect();
    const centerX = rect.left + rect.width / 2;
    const centerY = rect.top + rect.height / 2;

    let dx = clientX - centerX;
    let dy = clientY - centerY;
    const maxR = 56;

    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }

    knob.style.transform = `translate(calc(-50% + ${Math.round(dx * 10) / 10}px), calc(-50% + ${Math.round(dy * 10) / 10}px))`;

    hikJoystickDeflection.x = dx / maxR;
    hikJoystickDeflection.y = dy / maxR;

    startHikJoystickLoop();
  }

  const onPointerDown = (e) => {
    if (e.target.closest('.hik-arrow-btn')) return;
    e.preventDefault();
    isJoystickDragging = true;
    try {
      dial.setPointerCapture(e.pointerId);
    } catch (_) {}
    knob.classList.add('dragging');
    handleJoystickPointer(e.clientX, e.clientY);
  };

  const onPointerMove = (e) => {
    if (!isJoystickDragging) return;
    e.preventDefault();
    handleJoystickPointer(e.clientX, e.clientY);
  };

  const onPointerUp = (e) => {
    if (!isJoystickDragging) return;
    stopHikJoystickVelocityLoop();
    if (activePtzSession) {
      if (isHwPtzMode()) {
        stopHwPtzMovement();
      } else {
        queuePtzUpdate(true);
      }
    }
  };

  dial.addEventListener('pointerdown', onPointerDown);
  dial.addEventListener('pointermove', onPointerMove);
  dial.addEventListener('pointerup', onPointerUp);
  dial.addEventListener('pointercancel', onPointerUp);
  dial.addEventListener('lostpointercapture', onPointerUp);
}

// Dynamic Source Properties & Host File Browser State
let activePropertiesDraftSettings = {};
let activePropertiesDefaults = {};
let activePropertiesInputKind = '';
let activeHostBrowserTarget = null;
let activeLocalUploadCallback = null;
let activeLocalUploadDir = '';
let currentHostDir = '';
let currentHostParentDir = null;

// Dedicated Edit Media State (available for all users)
let activeEditMediaSource = null;
let activeEditMediaScene = null;
let activeEditMediaKind = '';
let activeEditMediaUploadDir = '';
let activeEditMediaUploadDirCustom = false;

function getParentDirectoryFromPath(filePath) {
  if (!filePath || typeof filePath !== 'string') return '';
  const trimmed = filePath.trim();
  if (!trimmed) return '';
  const sep = trimmed.includes('\\') ? '\\' : '/';
  const normalized = trimmed.replace(/[\\/]+$/, '');
  if (!normalized) return sep === '/' ? '/' : '';
  if (/^[a-zA-Z]:$/.test(normalized)) return `${normalized}\\`;
  const lastSep = Math.max(normalized.lastIndexOf('\\'), normalized.lastIndexOf('/'));
  if (lastSep === -1) return '';
  if (lastSep === 0) return '/';
  const parent = normalized.slice(0, lastSep);
  if (/^[a-zA-Z]:$/.test(parent)) return `${parent}\\`;
  return parent;
}

function updateEditMediaUploadDirUI() {
  if (!el.editMediaUploadDir) return;
  el.editMediaUploadDir.textContent = activeEditMediaUploadDir || '(Select folder when uploading)';
}

function showEditMediaBanner(message, isError = false) {
  if (!el.editMediaStatusBanner) return;
  el.editMediaStatusBanner.textContent = message;
  el.editMediaStatusBanner.className = `properties-status-banner ${isError ? 'error' : ''}`;
  el.editMediaStatusBanner.style.display = 'block';
  if (!isError) {
    setTimeout(() => {
      if (el.editMediaStatusBanner && el.editMediaStatusBanner.textContent === message) {
        el.editMediaStatusBanner.style.display = 'none';
      }
    }, 4000);
  }
}

async function openEditMediaModal(sourceName, sceneName, item) {
  activeEditMediaSource = sourceName;
  activeEditMediaScene = sceneName || state.selectedCategoryScene;
  activeEditMediaUploadDir = '';
  activeEditMediaUploadDirCustom = false;

  el.editMediaTitle.textContent = `Edit Media: ${sourceName}`;
  el.editMediaCurrentPath.textContent = 'Loading path...';
  el.inputEditMediaPath.value = '';
  updateEditMediaUploadDirUI();

  if (el.editMediaStatusBanner) {
    el.editMediaStatusBanner.style.display = 'none';
  }

  el.modalEditMedia.classList.add('open');
  pushDialogBack('modal-edit-media', closeEditMediaModal);

  try {
    const res = await state.obs.call('GetInputSettings', { inputName: sourceName });
    const kind = res.inputKind || (item ? item.inputKind : '');
    activeEditMediaKind = kind;

    const category = getSourceTypeCategory({ sourceName, inputKind: kind });
    const isVideo = category === 'video' || kind === 'ffmpeg_source' || kind === 'vlc_source';

    if (el.editMediaTypeBadge) {
      el.editMediaTypeBadge.textContent = isVideo ? 'VIDEO' : 'IMAGE';
    }

    const currentPath =
      res.inputSettings?.file ||
      res.inputSettings?.local_file ||
      res.inputSettings?.path ||
      '';

    el.editMediaCurrentPath.textContent = currentPath || '(No media file path configured)';
    el.inputEditMediaPath.value = currentPath;
    activeEditMediaUploadDir = getParentDirectoryFromPath(currentPath);
    updateEditMediaUploadDirUI();
  } catch (err) {
    console.error('Failed to get input settings for media edit:', err);
    el.editMediaCurrentPath.textContent = 'Failed to load media settings: ' + err.message;
  }
}

function closeEditMediaModal() {
  el.modalEditMedia.classList.remove('open');
  activeEditMediaSource = null;
  activeEditMediaScene = null;
  activeEditMediaUploadDir = '';
  activeEditMediaUploadDirCustom = false;
  popDialogBack('modal-edit-media');
}

async function applyEditMedia() {
  if (!activeEditMediaSource) return;

  const newPath = el.inputEditMediaPath.value.trim();
  if (!newPath) {
    showEditMediaBanner('Please specify or select a media file path.', true);
    return;
  }

  const category = getSourceTypeCategory({ sourceName: activeEditMediaSource, inputKind: activeEditMediaKind });
  const isVideo = category === 'video' || activeEditMediaKind === 'ffmpeg_source' || activeEditMediaKind === 'vlc_source';

  const newSettings = {};
  if (isVideo) {
    newSettings.local_file = newPath;
    newSettings.is_local_file = true;
  } else {
    newSettings.file = newPath;
  }

  try {
    if (el.btnApplyEditMedia) {
      el.btnApplyEditMedia.textContent = 'Applying...';
    }

    await state.obs.call('SetInputSettings', {
      inputName: activeEditMediaSource,
      inputSettings: newSettings,
      overlay: true,
    });

    el.editMediaCurrentPath.textContent = newPath;
    thumbnailCache.delete(activeEditMediaSource);
    deletePersistedSourceThumb(activeEditMediaSource);
    sessionFallbackRefreshed.delete(activeEditMediaSource);
    loadSourcesForScene(state.selectedCategoryScene);

    if (state.isPreviewExpanded) {
      setTimeout(fetchPreviewSnapshot, 300);
    }

    showEditMediaBanner('✓ Media updated successfully in OBS Studio!', false);

    if (el.btnApplyEditMedia) {
      el.btnApplyEditMedia.textContent = '✓ Applied';
      setTimeout(() => {
        if (el.btnApplyEditMedia) {
          el.btnApplyEditMedia.textContent = 'Apply Media';
        }
      }, 1500);
    }
  } catch (err) {
    console.error('Failed to set media settings:', err);
    showEditMediaBanner(`Failed to save media: ${err.message}`, true);
    if (el.btnApplyEditMedia) {
      el.btnApplyEditMedia.textContent = 'Apply Media';
    }
  }
}

function showPropertiesBanner(message, isError = false) {
  if (!el.propertiesStatusBanner) return;
  el.propertiesStatusBanner.textContent = message;
  el.propertiesStatusBanner.className = `properties-status-banner ${isError ? 'error' : ''}`;
  el.propertiesStatusBanner.style.display = 'block';
  if (!isError) {
    setTimeout(() => {
      if (el.propertiesStatusBanner && el.propertiesStatusBanner.textContent === message) {
        el.propertiesStatusBanner.style.display = 'none';
      }
    }, 4000);
  }
}

// Universal Source Edit Modal Logic (Dynamic OBS Properties View)
async function openMediaModal(sourceName, sceneName, item) {
  state.selectedMediaSource = sourceName;
  state.selectedMediaScene = sceneName || state.selectedCategoryScene;
  el.mediaSourceTitle.textContent = `Properties for '${sourceName}'`;

  if (el.propertiesStatusBanner) {
    el.propertiesStatusBanner.style.display = 'none';
  }

  el.sourcePropertiesForm.innerHTML = `
    <div style="text-align: center; color: var(--obs-text-gray); padding: 32px 0; font-size: 13px;">
      Loading properties from OBS...
    </div>
  `;

  el.modalMediaFile.classList.add('open');
  pushDialogBack('modal-media-file', closeMediaModal);

  try {
    const res = await state.obs.call('GetInputSettings', { inputName: sourceName });
    const kind = res.inputKind || (item ? item.inputKind : 'image_source');
    activePropertiesInputKind = kind;

    const kindLabel = kind.replace(/_source(_v\d+)?$/, '').replace(/_input$/, '').replace(/_/g, ' ');
    if (el.sourceTypePill) {
      el.sourceTypePill.textContent = kindLabel.toUpperCase();
    }

    let defRes = { defaultInputSettings: {} };
    try {
      defRes = await state.obs.call('GetInputDefaultSettings', { inputKind: kind });
    } catch (_) {}

    activePropertiesDefaults = defRes.defaultInputSettings || {};
    activePropertiesDraftSettings = { ...activePropertiesDefaults, ...(res.inputSettings || {}) };

    await buildPropertiesView({
      container: el.sourcePropertiesForm,
      sourceName,
      inputKind: kind,
      currentSettings: res.inputSettings || {},
      defaultSettings: activePropertiesDefaults,
      obsClient: state.obs,
      onBrowseHost: (args) => openHostFileBrowser(args),
      onBrowseLocal: (args) => openLocalFileBrowser(args),
      onSettingChange: (_key, _val, draft) => {
        activePropertiesDraftSettings = draft;
      },
      onTriggerButton: async (actionOrKey) => {
        if (actionOrKey === 'refresh_browser') {
          try {
            await state.obs.call('PressInputPropertiesButton', {
              inputName: sourceName,
              propertyName: 'refreshnocache',
            });
            showPropertiesBanner('✓ Browser cache reloaded in OBS', false);
          } catch (err) {
            showPropertiesBanner(`Error refreshing browser: ${err.message}`, true);
          }
        } else {
          try {
            await state.obs.call('PressInputPropertiesButton', {
              inputName: sourceName,
              propertyName: actionOrKey,
            });
            showPropertiesBanner(`✓ Action "${actionOrKey}" triggered in OBS`, false);
          } catch (err) {
            showPropertiesBanner(`Action error: ${err.message}`, true);
          }
        }
      },
    });
  } catch (err) {
    el.sourcePropertiesForm.innerHTML = `
      <div style="padding: 24px; text-align: center; color: var(--obs-red); font-size: 13px;">
        Failed to load properties: ${escapeHtml(err.message)}
      </div>
    `;
  }
}

function closeMediaModal() {
  el.modalMediaFile.classList.remove('open');
  if (el.propLocalFileInput) {
    el.propLocalFileInput.value = '';
  }
  popDialogBack('modal-media-file');
}

async function applyPropertiesChanges() {
  if (!state.selectedMediaSource) return;

  try {
    if (el.btnPropertiesApply) {
      el.btnPropertiesApply.textContent = 'Applying...';
    }

    await state.obs.call('SetInputSettings', {
      inputName: state.selectedMediaSource,
      inputSettings: activePropertiesDraftSettings,
      overlay: true,
    });

    thumbnailCache.delete(state.selectedMediaSource);
    deletePersistedSourceThumb(state.selectedMediaSource);
    sessionFallbackRefreshed.delete(state.selectedMediaSource);
    loadSourcesForScene(state.selectedCategoryScene);

    if (state.isPreviewExpanded) {
      setTimeout(fetchPreviewSnapshot, 300);
    }

    showPropertiesBanner('✓ Settings successfully saved to OBS Studio!', false);

    if (el.btnPropertiesApply) {
      el.btnPropertiesApply.textContent = '✓ Saved';
      setTimeout(() => {
        if (el.btnPropertiesApply) el.btnPropertiesApply.textContent = 'Apply Changes';
      }, 1500);
    }
  } catch (err) {
    console.error('[Apply Properties Error]', err);
    if (el.btnPropertiesApply) {
      el.btnPropertiesApply.textContent = 'Apply Changes';
    }
    showPropertiesBanner(`Failed to save settings: ${err.message}`, true);
  }
}

async function resetPropertiesDefaults() {
  if (!state.selectedMediaSource || !activePropertiesDefaults) return;
  activePropertiesDraftSettings = { ...activePropertiesDefaults };

  await buildPropertiesView({
    container: el.sourcePropertiesForm,
    sourceName: state.selectedMediaSource,
    inputKind: activePropertiesInputKind,
    currentSettings: activePropertiesDraftSettings,
    defaultSettings: activePropertiesDefaults,
    obsClient: state.obs,
    onBrowseHost: (args) => openHostFileBrowser(args),
    onBrowseLocal: (args) => openLocalFileBrowser(args),
    onSettingChange: (_k, _v, draft) => {
      activePropertiesDraftSettings = draft;
    },
    onTriggerButton: async (key) => {
      try {
        await state.obs.call('PressInputPropertiesButton', {
          inputName: state.selectedMediaSource,
          propertyName: key,
        });
        showPropertiesBanner(`✓ Action "${key}" triggered in OBS`, false);
      } catch (err) {
        showPropertiesBanner(`Action error: ${err.message}`, true);
      }
    },
  });

  showPropertiesBanner('Reset to default values. Click "Apply Changes" to save to OBS.', false);
}

// Confirmation modal helper for >100 MB uploads
function confirmLargeFileUpload(file, maxMb) {
  return new Promise((resolve) => {
    if (!el.modalLargeUploadConfirm || !el.largeUploadConfirmBody) {
      resolve(true);
      return;
    }

    el.largeUploadConfirmBody.innerHTML = `
      <p><strong>${escapeHtml(file.name)}</strong> is <strong>${escapeHtml(formatFileSize(file.size))}</strong>.</p>
      <ul style="margin: 8px 0 0 18px; color: var(--obs-text-gray); font-size: 12.5px;">
        <li>Uploading files larger than 100 MB over Wi-Fi may take several minutes.</li>
        <li>Server max upload size: <strong>${escapeHtml(String(maxMb))} MB</strong>.</li>
        <li>Keep this browser tab open until the upload completes.</li>
      </ul>
    `;
    el.modalLargeUploadConfirm.classList.add('open');

    let settled = false;
    const cleanup = (accepted) => {
      if (settled) return;
      settled = true;
      el.modalLargeUploadConfirm.classList.remove('open');
      el.btnConfirmLargeUpload.removeEventListener('click', onConfirm);
      el.btnCancelLargeUpload.removeEventListener('click', onCancel);
      popDialogBack('modal-large-upload-confirm');
      resolve(accepted);
    };
    const onConfirm = () => cleanup(true);
    const onCancel = () => cleanup(false);

    el.btnConfirmLargeUpload.addEventListener('click', onConfirm);
    el.btnCancelLargeUpload.addEventListener('click', onCancel);
    pushDialogBack('modal-large-upload-confirm', onCancel);
  });
}

// Progress-tracked XHR upload (no artificial 12s timeout; streams directly from browser)
function uploadFileWithProgress(uploadUrl, formData, password, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', uploadUrl);
    if (password) {
      xhr.setRequestHeader('Authorization', `Bearer ${password}`);
    }

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && typeof onProgress === 'function') {
        onProgress(evt.loaded, evt.total);
      }
    };

    xhr.onload = () => {
      let data = {};
      try {
        data = JSON.parse(xhr.responseText);
      } catch (_) {}

      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(data);
      } else {
        const err = new Error(data.error || `Upload failed (HTTP ${xhr.status})`);
        err.httpStatus = xhr.status;
        reject(err);
      }
    };

    xhr.onerror = () => {
      reject(new Error('Network connection error'));
    };

    xhr.send(formData);
  });
}

// Local Device File Picker / Upload Helper
function openLocalFileBrowser({ propKey, currentPath, uploadDir, accept, onUploaded }) {
  const targetDir = (uploadDir && String(uploadDir).trim()) || getParentDirectoryFromPath(currentPath);
  if (!targetDir || targetDir === '__DRIVES__') {
    openHostFileBrowser({
      propKey,
      currentPath: '',
      pathType: 'folder',
      onSelect: (selectedDir) => {
        openLocalFileBrowser({ propKey, uploadDir: selectedDir, accept, onUploaded });
      },
    });
    return;
  }
  activeLocalUploadDir = targetDir;
  activeLocalUploadCallback = onUploaded;
  if (el.propLocalFileInput) {
    el.propLocalFileInput.accept = accept || '*/*';
    el.propLocalFileInput.value = '';
    el.propLocalFileInput.click();
  }
}

// OBS Host Filesystem Browser Modal Logic
async function openHostFileBrowser({ propKey, currentPath, pathType, accept, onSelect }) {
  activeHostBrowserTarget = { propKey, currentPath, pathType, accept, onSelect };

  if (el.hostBrowserFooter) {
    el.hostBrowserFooter.style.display = pathType === 'folder' ? 'block' : 'none';
  }

  let startDir = '';
  if (currentPath && typeof currentPath === 'string') {
    const isFile = /\.[a-zA-Z0-9]+$/.test(currentPath);
    const parts = currentPath.split(/[\\/]/);
    if (isFile && parts.length > 1) {
      parts.pop();
      startDir = parts.length === 1 && /^[a-zA-Z]:$/.test(parts[0]) ? `${parts[0]}\\` : parts.join('/');
    } else {
      startDir = currentPath;
    }
  }

  el.modalHostFileBrowser.classList.add('open');
  pushDialogBack('modal-host-file-browser', closeHostFileBrowser);
  await loadHostDirectory(startDir || '__DRIVES__');
}

function closeHostFileBrowser() {
  el.modalHostFileBrowser.classList.remove('open');
  activeHostBrowserTarget = null;
  popDialogBack('modal-host-file-browser');
}

async function loadHostDirectory(dir) {
  el.hostBrowserEntries.innerHTML = `
    <div style="text-align: center; color: var(--obs-text-gray); padding: 28px 0; font-size: 13px;">
      Connecting to file browser server...
    </div>
  `;

  try {
    const apiUrl = getFileServerApiUrl(`/api/fs/browse?dir=${encodeURIComponent(dir || '')}`);
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 4000);

    const filePw = getFileServerPassword();
    const headers = filePw ? { Authorization: `Bearer ${filePw}` } : {};

    const res = await fetch(apiUrl, { signal: controller.signal, headers });
    clearTimeout(timeoutId);

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();

    currentHostDir = data.currentDir;
    currentHostParentDir = data.parentDir;

    el.hostBrowserBreadcrumb.textContent =
      data.currentDir === '__DRIVES__' ? 'All Drives' : data.currentDir;

    if (data.parentDir) {
      el.btnHostNavUp.style.display = 'flex';
    } else {
      el.btnHostNavUp.style.display = 'none';
    }

    renderHostEntries(data.entries || []);
  } catch (err) {
    el.hostBrowserEntries.innerHTML = `
      <div style="text-align: center; padding: 28px 16px; font-size: 13px; line-height: 1.6;">
        <div style="font-size: 26px; margin-bottom: 8px;">⚠️</div>
        <div style="font-weight: 600; color: #f87171; margin-bottom: 6px; font-size: 14px;">
          Not possible now since file browser server not connected
        </div>
        <div style="color: var(--obs-text-gray); font-size: 12px; margin-bottom: 16px;">
          Live OBS scene switching, audio, and broadcast controls remain active.
        </div>
        <button type="button" id="btn-retry-browse-server" class="btn-blue-primary" style="padding: 7px 18px; font-size: 12.5px; border-radius: 6px; cursor: pointer; display: inline-flex; align-items: center; gap: 6px;">
          <span>🔄</span>
          <span>Retry Connection</span>
        </button>
      </div>
    `;
    const retryBtn = document.getElementById('btn-retry-browse-server');
    if (retryBtn) {
      retryBtn.addEventListener('click', (e) => {
        e.preventDefault();
        loadHostDirectory(dir);
      });
    }
  }
}

function renderHostEntries(entries) {
  el.hostBrowserEntries.innerHTML = '';

  if (entries.length === 0) {
    el.hostBrowserEntries.innerHTML = `
      <div style="text-align: center; color: var(--obs-text-gray); padding: 32px 0; font-size: 13px;">
        Folder is empty.
      </div>
    `;
    return;
  }

  entries.forEach((entry) => {
    const row = document.createElement('div');
    row.className = 'host-entry-item';

    const icon = entry.isDrive ? '💾' : entry.isDirectory ? '📁' : getFileIcon(entry.ext);
    const sizeStr = entry.isDirectory ? '' : formatFileSize(entry.size);

    row.innerHTML = `
      <div class="host-entry-left">
        <span class="host-entry-icon">${icon}</span>
        <span class="host-entry-name">${escapeHtml(entry.name)}</span>
        ${sizeStr ? `<span class="host-entry-meta">${sizeStr}</span>` : ''}
      </div>
      <div>
        <button type="button" class="btn-host-select-file">
          ${entry.isDirectory ? 'Open' : 'Select'}
        </button>
      </div>
    `;

    row.addEventListener('click', (e) => {
      e.preventDefault();
      if (entry.isDirectory) {
        loadHostDirectory(entry.path);
      } else {
        if (activeHostBrowserTarget && activeHostBrowserTarget.onSelect) {
          activeHostBrowserTarget.onSelect(entry.path);
        }
        closeHostFileBrowser();
      }
    });

    el.hostBrowserEntries.appendChild(row);
  });
}

function getFileIcon(ext) {
  switch (ext) {
    case '.png':
    case '.jpg':
    case '.jpeg':
    case '.gif':
    case '.webp':
    case '.svg':
      return '🖼️';
    case '.mp4':
    case '.mov':
    case '.mkv':
    case '.webm':
    case '.avi':
      return '🎬';
    case '.mp3':
    case '.wav':
    case '.aac':
    case '.flac':
    case '.ogg':
      return '🎵';
    case '.html':
    case '.htm':
      return '🌐';
    case '.txt':
    case '.log':
      return '📄';
    default:
      return '📄';
  }
}

function formatFileSize(bytes) {
  if (!bytes || bytes === 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

// Three-Dots Anchored Dropdown Menu
function toggleDropdownMenu() {
  if (el.btnMenuAddScene) {
    el.btnMenuAddScene.hidden = !state.advancedOptionsEnabled;
  }
  if (el.dropdownDividerStreamRecord) {
    el.dropdownDividerStreamRecord.hidden = !state.enableStreamRecord;
  }
  if (el.btnMenuToggleStream) {
    el.btnMenuToggleStream.hidden = !state.enableStreamRecord;
  }
  if (el.btnMenuToggleRecord) {
    el.btnMenuToggleRecord.hidden = !state.enableStreamRecord;
  }
  const isOpen = el.dropdownMenuOverlay.classList.toggle('open');
  if (isOpen) {
    pushDialogBack('dropdown-menu', closeDropdownMenu);
  } else {
    popDialogBack('dropdown-menu');
  }
}

function closeDropdownMenu() {
  el.dropdownMenuOverlay.classList.remove('open');
  popDialogBack('dropdown-menu');
}

// Settings Modal
function openSettingsModal() {
  if (el.toggleWakeLock) {
    el.toggleWakeLock.checked = state.wakeLockEnabled;
  }
  if (el.toggleClientStudio) {
    el.toggleClientStudio.checked = state.clientStudioModeControls;
  }
  if (el.toggleScenePreview) {
    el.toggleScenePreview.checked = state.showScenePreview;
  }
  if (el.toggleCurrentSceneTab) {
    el.toggleCurrentSceneTab.checked = state.showCurrentSceneTab;
  }
  if (el.toggleShowSourceType) {
    el.toggleShowSourceType.checked = state.showSourceTypeInList;
  }
  if (el.toggleSourceLock) {
    el.toggleSourceLock.checked = state.enableSourceLock;
  }
  if (el.toggleSourceFilters) {
    el.toggleSourceFilters.checked = state.enableSourceFilters;
  }
  if (el.toggleEditMediaText) {
    el.toggleEditMediaText.checked = state.enableEditMediaText;
  }
  if (el.toggleMediaPlayback) {
    el.toggleMediaPlayback.checked = state.enableMediaPlayback;
  }
  if (el.togglePtz) {
    el.togglePtz.checked = state.enablePtz;
  }
  if (el.toggleRenameSource) {
    el.toggleRenameSource.checked = state.enableRenameSource;
  }
  if (el.toggleStreamRecord) {
    el.toggleStreamRecord.checked = state.enableStreamRecord;
  }
  if (el.toggleAdvancedOptions) {
    el.toggleAdvancedOptions.checked = state.advancedOptionsEnabled;
  }
  el.modalSettings.classList.add('open');
  pushDialogBack('modal-settings', closeSettingsModal);
}

function closeSettingsModal() {
  el.modalSettings.classList.remove('open');
  popDialogBack('modal-settings');
}

// Dedicated OBS Connection Modal
function openConnectionModal() {
  loadSavedCredentials();
  el.modalConnection.classList.add('open');
  pushDialogBack('modal-connection', closeConnectionModal);
}

function closeConnectionModal() {
  el.modalConnection.classList.remove('open');
  popDialogBack('modal-connection');
}

// --- Live Stream / Recording Confirmation Modal ---
let pendingLiveActionType = null; // 'stream' | 'record'

function openLiveActionConfirmModal(actionType) {
  if (!el.modalConfirmLiveAction) return;
  pendingLiveActionType = actionType;
  const isStopping = actionType === 'stream' ? state.isStreaming : state.isRecording;
  if (actionType === 'stream') {
    el.confirmLiveActionTitle.textContent = isStopping ? 'Stop Live Stream?' : 'Start Live Stream?';
    el.confirmLiveActionDesc.textContent = isStopping
      ? 'OBS Studio is currently streaming live. Are you sure you want to stop the stream?'
      : 'Start streaming to your configured OBS Studio output now?';
  } else {
    el.confirmLiveActionTitle.textContent = isStopping ? 'Stop Recording?' : 'Start Recording?';
    el.confirmLiveActionDesc.textContent = isStopping
      ? 'OBS Studio is currently recording. Are you sure you want to stop the recording?'
      : 'Start recording in OBS Studio now?';
  }
  if (el.btnExecuteLiveAction) {
    el.btnExecuteLiveAction.textContent = isStopping
      ? actionType === 'stream' ? 'Stop Stream' : 'Stop Recording'
      : actionType === 'stream' ? 'Start Stream' : 'Start Recording';
    el.btnExecuteLiveAction.className = isStopping ? 'btn-red-danger' : 'btn-blue-primary';
  }
  el.modalConfirmLiveAction.classList.add('open');
  pushDialogBack('modal-confirm-live-action', closeLiveActionConfirmModal);
}

function closeLiveActionConfirmModal() {
  if (el.modalConfirmLiveAction) el.modalConfirmLiveAction.classList.remove('open');
  pendingLiveActionType = null;
  popDialogBack('modal-confirm-live-action');
}

async function executePendingLiveAction() {
  const actionType = pendingLiveActionType;
  if (!actionType) return;
  const btn = el.btnExecuteLiveAction;
  if (btn) btn.disabled = true;
  try {
    if (actionType === 'stream') {
      await state.obs.call('ToggleStream');
    } else {
      await state.obs.call('ToggleRecord');
    }
    closeLiveActionConfirmModal();
  } catch (err) {
    console.error(`[Live Action ${actionType} Error]`, err);
    if (el.confirmLiveActionDesc) {
      el.confirmLiveActionDesc.textContent = `OBS error: ${err.message || 'Command failed'}`;
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

// --- Quick Text / Lower-Third Editor Modal ---
let activeQuickTextSource = null;

function showQuickTextBanner(message, isError = false) {
  if (!el.quickTextStatusBanner) return;
  el.quickTextStatusBanner.textContent = message;
  el.quickTextStatusBanner.className = `properties-status-banner ${isError ? 'error' : ''}`;
  el.quickTextStatusBanner.style.display = 'block';
}

async function openQuickTextModal(sourceName) {
  if (!sourceName || !el.modalQuickText) return;
  activeQuickTextSource = sourceName;
  if (el.quickTextTitle) el.quickTextTitle.textContent = sourceName;
  if (el.quickTextStatusBanner) el.quickTextStatusBanner.style.display = 'none';
  if (el.inputQuickText) {
    el.inputQuickText.value = '';
    el.inputQuickText.disabled = true;
    el.inputQuickText.placeholder = 'Loading text from OBS...';
  }
  el.modalQuickText.classList.add('open');
  pushDialogBack('modal-quick-text', closeQuickTextModal);

  try {
    const res = await state.obs.call('GetInputSettings', { inputName: sourceName });
    const settings = res?.inputSettings || {};
    if (el.inputQuickText) {
      el.inputQuickText.disabled = false;
      el.inputQuickText.placeholder = 'Enter live text or lower-third copy...';
      el.inputQuickText.value = typeof settings.text === 'string' ? settings.text : '';
      el.inputQuickText.focus();
    }
    if (settings.read_from_file || settings.from_file) {
      showQuickTextBanner('Note: This text source is set to "Read from file". Applying text will switch it to direct text.', false);
    }
  } catch (err) {
    if (el.inputQuickText) el.inputQuickText.disabled = false;
    showQuickTextBanner(`Failed to load text: ${err.message}`, true);
  }
}

function closeQuickTextModal() {
  if (el.modalQuickText) el.modalQuickText.classList.remove('open');
  activeQuickTextSource = null;
  popDialogBack('modal-quick-text');
}

async function applyQuickTextChanges() {
  if (!activeQuickTextSource || !el.inputQuickText) return;
  const sourceName = activeQuickTextSource;
  const nextText = el.inputQuickText.value;
  try {
    if (el.btnApplyQuickText) el.btnApplyQuickText.textContent = 'Applying...';
    await state.obs.call('SetInputSettings', {
      inputName: sourceName,
      inputSettings: {
        text: nextText,
        read_from_file: false,
        from_file: false,
      },
      overlay: true,
    });
    thumbnailCache.delete(sourceName);
    if (state.isPreviewExpanded) {
      setTimeout(fetchPreviewSnapshot, 250);
    }
    showQuickTextBanner('✓ Text updated live in OBS Studio!', false);
    if (el.btnApplyQuickText) {
      el.btnApplyQuickText.textContent = '✓ Applied';
      setTimeout(() => {
        if (el.btnApplyQuickText) el.btnApplyQuickText.textContent = 'Apply Text';
      }, 1200);
    }
  } catch (err) {
    if (el.btnApplyQuickText) el.btnApplyQuickText.textContent = 'Apply Text';
    showQuickTextBanner(`Failed to update text: ${err.message}`, true);
  }
}

// --- Media Playback Controls Modal (Advanced Options Only) ---
let activeMediaPlaybackItem = null;
let activeMediaPlaybackState = 'OBS_MEDIA_STATE_STOPPED';
let activeMediaDurationMs = 0;
let activeMediaCursorMs = 0;
let mediaPlaybackPollTimer = null;
let isDraggingMediaSeek = false;

function formatMediaDurationMs(ms) {
  const safe = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return hrs > 0 ? `${hrs}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function showMediaPlaybackBanner(message, isError = false) {
  if (!el.mediaPlaybackStatusBanner) return;
  if (!message) {
    el.mediaPlaybackStatusBanner.style.display = 'none';
    return;
  }
  el.mediaPlaybackStatusBanner.textContent = message;
  el.mediaPlaybackStatusBanner.className = `properties-status-banner ${isError ? 'error' : ''}`;
  el.mediaPlaybackStatusBanner.style.display = 'block';
}

function updateMediaPlaybackUi(status) {
  const mediaState = status?.mediaState || 'OBS_MEDIA_STATE_STOPPED';
  const duration = Math.max(0, Number(status?.mediaDuration) || 0);
  const cursor = Math.max(0, Number(status?.mediaCursor) || 0);
  activeMediaPlaybackState = mediaState;
  activeMediaDurationMs = duration;
  activeMediaCursorMs = cursor;

  const shortLabel = mediaState.replace(/^OBS_MEDIA_STATE_/, '') || 'STOPPED';
  if (el.mediaPlaybackStateBadge) el.mediaPlaybackStateBadge.textContent = shortLabel;
  if (el.mediaPlayPauseLabel) {
    el.mediaPlayPauseLabel.textContent = mediaState === 'OBS_MEDIA_STATE_PLAYING' ? 'Pause' : 'Play';
  }
  if (!isDraggingMediaSeek) {
    if (el.mediaTimeCurrent) el.mediaTimeCurrent.textContent = formatMediaDurationMs(cursor);
    if (el.mediaTimeDuration) el.mediaTimeDuration.textContent = formatMediaDurationMs(duration);
    if (el.mediaTimeRemaining) {
      el.mediaTimeRemaining.textContent =
        duration > 0 ? `-${formatMediaDurationMs(Math.max(0, duration - cursor))}` : '-00:00';
    }
    if (el.sliderMediaSeek) {
      el.sliderMediaSeek.disabled = duration <= 0;
      el.sliderMediaSeek.max = String(duration > 0 ? duration : 1000);
      el.sliderMediaSeek.value = String(duration > 0 ? Math.min(duration, cursor) : 0);
    }
  }
}

function updateMediaSeekPreviewReadout() {
  if (!el.sliderMediaSeek) return;
  const val = Math.max(0, Number(el.sliderMediaSeek.value) || 0);
  if (el.mediaTimeCurrent) el.mediaTimeCurrent.textContent = formatMediaDurationMs(val);
  if (el.mediaTimeRemaining && activeMediaDurationMs > 0) {
    el.mediaTimeRemaining.textContent = `-${formatMediaDurationMs(Math.max(0, activeMediaDurationMs - val))}`;
  }
}

async function commitMediaSeekSlider() {
  if (!activeMediaPlaybackItem || !el.sliderMediaSeek || activeMediaDurationMs <= 0) return;
  const targetMs = Math.max(0, Math.min(activeMediaDurationMs, Math.round(Number(el.sliderMediaSeek.value) || 0)));
  try {
    await state.obs.call('SetMediaInputCursor', {
      inputName: activeMediaPlaybackItem.sourceName,
      mediaCursor: targetMs,
    });
    activeMediaCursorMs = targetMs;
    await pollActiveMediaPlaybackStatus();
  } catch (err) {
    showMediaPlaybackBanner(`Seek failed: ${err.message}`, true);
  }
}

async function pollActiveMediaPlaybackStatus() {
  if (!activeMediaPlaybackItem || !el.modalMediaPlayback?.classList.contains('open')) return;
  if (document.visibilityState !== 'visible' || state.obsStatus !== 'connected') return;
  try {
    const res = await state.obs.call('GetMediaInputStatus', {
      inputName: activeMediaPlaybackItem.sourceName,
    });
    showMediaPlaybackBanner('');
    updateMediaPlaybackUi(res);
  } catch (err) {
    showMediaPlaybackBanner(`Status unavailable: ${err.message}`, true);
  }
}

async function triggerActiveMediaAction(mediaAction) {
  if (!activeMediaPlaybackItem) return;
  try {
    await state.obs.call('TriggerMediaInputAction', {
      inputName: activeMediaPlaybackItem.sourceName,
      mediaAction,
    });
    showMediaPlaybackBanner('');
    setTimeout(pollActiveMediaPlaybackStatus, 180);
  } catch (err) {
    showMediaPlaybackBanner(`Playback action failed: ${err.message}`, true);
  }
}

function openMediaPlaybackModal(item) {
  if (!item || !item.sourceName || !el.modalMediaPlayback) return;
  closeMediaPlaybackModal();
  activeMediaPlaybackItem = item;
  const isVlc = (item.inputKind || '').toLowerCase() === 'vlc_source';
  if (el.mediaPlaybackTitle) el.mediaPlaybackTitle.textContent = item.sourceName;
  if (el.btnMediaPrev) el.btnMediaPrev.style.display = isVlc ? 'inline-flex' : 'none';
  if (el.btnMediaNext) el.btnMediaNext.style.display = isVlc ? 'inline-flex' : 'none';
  showMediaPlaybackBanner('');
  updateMediaPlaybackUi({ mediaState: 'OBS_MEDIA_STATE_NONE', mediaDuration: 0, mediaCursor: 0 });
  el.modalMediaPlayback.classList.add('open');
  pushDialogBack('modal-media-playback', closeMediaPlaybackModal);

  pollActiveMediaPlaybackStatus();
  mediaPlaybackPollTimer = setInterval(pollActiveMediaPlaybackStatus, 750);
}

function closeMediaPlaybackModal() {
  if (mediaPlaybackPollTimer) {
    clearInterval(mediaPlaybackPollTimer);
    mediaPlaybackPollTimer = null;
  }
  isDraggingMediaSeek = false;
  activeMediaPlaybackItem = null;
  if (el.modalMediaPlayback) el.modalMediaPlayback.classList.remove('open');
  popDialogBack('modal-media-playback');
}

function escapeHtml(str) {
  if (!str) return '';
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
