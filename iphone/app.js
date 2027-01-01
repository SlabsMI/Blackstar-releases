import {
  WEB_APP_URL, SEP, typedDigits, matchEmployee, findRosterPerson, signInError, parseSnapshot, normalizeNumber,
  visibleTools, statusLabel, isMine, isBroken, isWarehouse, showCheckedOut, displayJobsite, stockLabel, assignedUnit, jobsiteError,
  checkoutPayload, returnPayload, logPayload, envelope, todaySheetDate, localIsoDate, requestFormError,
  visibleForemanRequests, requestDisplayStatus, requestChipKind, requestItemTone, requestCountSummary, requestItemNote, orderWarehouseNote, canonicalRequestStatus,
  formatQuantity, parseCerts, certsUnavailable, parseLeaderboard, rankCertLeaderboard, crewHistoryStep, shouldApplyRefresh,
  writeActionsEnabled, canEditConsumableLog, canSeeFullConsumableLog, visibleConsumableLog, canScanConsumableQr, pinStepFor, pinAction, sessionRole,
  batchCheckoutEligible, batchMineEligible, batchToolsMessage, batchConsumablesMessage, batchQuantitiesReady,
  holdMovedTooFar, HOLD_MS, normalizeTheme, editLogPayload, editLogError, logDateInput,
  resolveConsumableScan, consumableSizeLabel, scanLogMode, scanLogAllowsReturn, scanLogJobsiteRequired, scanLogJobsiteValue,
  scanCameraSheet, addScanQueueItem, removeScanQueueItem, preserveScanBatch, scanBatchSheet, scanBatchError, scanBatchPayloads,
  snapshotVersion, isUnchangedPull, nextAutoSyncDelay, applyWriteSnapshot, failedBatchResults, batchFailureMessage,
  optimisticToolPull, optimisticConsumableLogPull, optimisticLogEditPull, AUTO_SYNC_MS,
  jobsiteReport, costSummaryReport, compareMonthsReport, completedJobDetail, formatMoney, consumableLogCost, reportNameMatches,
  consumableNamesMatch, managerSessionExpired, managerWriteBody,
  parseToolValues, parseConsumableUsage,
} from "./logic.js?v=1.0.48";
import { managerActive, renderManager, managerSheet, handleManagerEvent, handleToolScan, demoSnapshot } from "./manager.js?v=1.0.48";

const VERSION = "1.0.48";
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "⌫"];
const state = {
  screen: "signin",
  digits: "",
  error: "",
  pin: "",
  confirm: "",
  confirming: false,
  pending: null,
  creatingPin: false,
  pinBusy: false,
  session: null,
  snapshot: null,
  pull: null,
  sinceVersion: "",
  tab: "tools",
  filter: "available",
  query: "",
  banner: "",
  toast: "",
  busy: false,
  refreshing: false,
  saveEpoch: 0,
  refreshSeq: 0,
  settings: false,
  sheet: null,
  requestMode: "new",
  openRequest: null,
  draft: { jobsite: "", custom: "", date: "", method: "Pickup", notes: "", items: [] },
  requestsError: "",
  certs: null,
  certView: "mine",
  leaderboard: [],
  leaderboardError: "",
  crewOpen: "",
  selectMode: "",
  selectedTools: [],
  selectedItems: [],
  theme: "light",
  consumableView: "inventory",
  reportTab: "active",
  reportJob: "",
  reportCostView: "jobsite",
  reportCompleted: "",
  reportQuery: "",
  reportCostQuery: "",
  reportPeriodType: "all",
  reportPeriodOffset: 0,
  reportCompareYear: 0,
  reportCompareFilter: "all",
  reportSort: "spend",
  reportToolsOpen: false,
  reportLogOpen: false,
  signInRole: "",
  managerPage: "overview",
  managerMenu: false,
  managerQuery: "",
  overviewBubble: "",
  managerTool: "",
  managerRequest: "",
  managerRequests: [],
  managerSelected: [],
  managerSelect: false,
  toolBasket: [],
  toolStatus: "all",
  toolDraft: null,
  logDirection: "all",
  requestFilter: "",
  warehouseNote: "",
  fleet: null,
  fleetError: "",
  fleetVehicle: "",
  managerCerts: null,
  managerCertView: "people",
  toolValues: null,
  toolValuesError: "",
  toolValueRow: "",
  toolValueStatus: "All",
  toolValueCategory: "All",
  consumableUsage: null,
  consumableUsageError: "",
  usageMonths: 12,
  usageCategory: "All",
  usageQuery: "",
  hideUnused: true,
  usageItem: "",
  showInactive: false,
  trainingLevel: "beginner",
  trainingOpen: "",
  demoMode: false,
  autoSync: true,
  syncInterval: 20,
};

function applyTheme(theme) {
  state.theme = normalizeTheme(theme);
  document.documentElement.dataset.theme = state.theme;
  localStorage.setItem("blackstar.theme", state.theme);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", state.theme === "dark" ? "#0B0F17" : "#F8FAFC");
}

function loadSession() {
  try { return JSON.parse(localStorage.getItem("blackstar.session") || "null"); } catch { return null; }
}
function saveSession(session) {
  state.session = session;
  if (session) localStorage.setItem("blackstar.session", JSON.stringify(session));
  else localStorage.removeItem("blackstar.session");
}
function loadCache() {
  try { return JSON.parse(localStorage.getItem("blackstar.pull") || "null"); } catch { return null; }
}

function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 45000);
  return fetch(url, { ...options, signal: controller.signal }).finally(() => clearTimeout(timer));
}
async function readJson(response) {
  try {
    return await response.json();
  } catch {
    throw new Error("The warehouse returned something that was not JSON.");
  }
}
function sessionRejected(message) {
  return /sign-in required|unauthorized|session expired|invalid session|please sign in/i.test(String(message || ""));
}

function rejectSavedSession() {
  if (!state.session) return;
  saveSession(null);
  resetSignedOutState();
  state.screen = "signin";
  state.signInRole = "";
  state.error = "Please sign in again";
  state.banner = "";
}

async function apiPost(action, payload, session) {
  const data = await postBody(envelope(action, payload, session));
  if (data && data.ok === false && !data.needsPin) {
    if (session && sessionRejected(data.error)) {
      rejectSavedSession();
      render();
    }
    throw new Error(data.error || "The warehouse rejected that.");
  }
  return data;
}

async function postBody(body) {
  let response;
  try {
    response = await fetchWithTimeout(WEB_APP_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      body: JSON.stringify(body),
      redirect: "follow",
    });
  } catch (error) {
    if (error && error.name === "AbortError") {
      const timeout = new Error("The warehouse took too long.");
      timeout.network = true;
      throw timeout;
    }
    if (error) error.network = true;
    throw error;
  }
  if (!response.ok) throw new Error(`Warehouse returned ${response.status}`);
  return readJson(response);
}

async function apiPull({ sinceVersion, force } = {}) {
  const body = { action: "pull", token: "", payload: {} };
  if (sinceVersion) body.sinceVersion = sinceVersion;
  if (force) body.force = true;
  const data = await postBody(body);
  if (data && data.ok === false) throw new Error(data.error || "The warehouse returned an error.");
  return data;
}

async function apiWrite(action, payload, session) {
  const body = envelope(action, payload, session);
  body.respond = "sections";
  const data = await postBody(body);
  if (data && data.ok === false && session && sessionRejected(data.error)) {
    rejectSavedSession();
    render();
    throw new Error(data.error || "The warehouse rejected that.");
  }
  return data;
}

function rememberVersion(data) {
  const version = snapshotVersion(data);
  if (!version) return;
  state.sinceVersion = version;
  localStorage.setItem("blackstar.version", version);
}

function applyWriteResponse(data) {
  rememberVersion(data);
  const next = applyWriteSnapshot(state.pull, data);
  if (next && next !== state.pull) applyPull(next);
  else if (data?.syncedAt && state.snapshot) state.snapshot.syncedAt = data.syncedAt;
}

function applyPull(data) {
  const snap = parseSnapshot(data);
  if (!snap.ok) throw new Error(snap.error || "The warehouse returned an error.");
  state.snapshot = snap;
  state.pull = data;
  localStorage.setItem("blackstar.pull", JSON.stringify(data));
  rememberVersion(data);
  if (managerSessionExpired(state.session)) {
    saveSession(null);
    resetSignedOutState();
    state.screen = "signin";
    state.signInRole = "";
    state.error = "Manager session expired. Sign in again.";
    return;
  }
  if (state.session) {
    const person = findRosterPerson(snap.roster, state.session.number);
    if (!person || !person.active) {
      saveSession(null);
      resetSignedOutState();
      state.screen = "signin";
      state.error = "That employee is not active on the roster.";
      state.banner = "";
      return;
    }
    const token = state.session.token || null;
    if (!token && state.session.mode !== "manager") {
      state.pending = person;
      state.creatingPin = pinStepFor(person) === "create";
      state.pin = "";
      state.confirm = "";
      state.confirming = false;
      state.screen = "pin";
      saveSession(null);
      resetSignedOutState();
      return;
    }
    saveSession({ ...state.session, name: person.name, role: person.role, isForeman: person.role === "foreman" || person.role === "manager", isManager: person.role === "manager", token });
    if (state.tab === "requests" && !writeActionsEnabled(state.session)) state.tab = "tools";
    if (state.tab === "reports" && !canSeeReports(state.session)) state.tab = "tools";
    if (!writeActionsEnabled(state.session)) {
      state.selectMode = "";
      state.selectedTools = [];
      state.selectedItems = [];
      if (state.sheet && state.sheet.kind !== "pick") state.sheet = null;
    }
    if (state.sheet?.kind === "edit-log" && !canEditConsumableLog(state.session)) state.sheet = null;
    if ((state.sheet?.kind === "scan" || state.sheet?.kind === "scan-size" || state.sheet?.kind === "scan-batch") && !canScanConsumableQr(state.session)) {
      state.sheet = null;
      stopScanner();
    }
  }
}

function resetSignedOutState() {
  state.sheet = null;
  state.requests = [];
  state.requestsError = "";
  state.certs = null;
  state.leaderboard = [];
  state.leaderboardError = "";
  state.certView = "mine";
  state.crewOpen = "";
  state.openRequest = null;
  state.requestMode = "new";
  state.selectMode = "";
  state.selectedTools = [];
  state.selectedItems = [];
  state.query = "";
  state.banner = "";
  state.toast = "";
  state.consumableView = "inventory";
  state.reportTab = "active";
  state.reportJob = "";
  state.reportCostView = "jobsite";
  state.reportCompleted = "";
  state.reportQuery = "";
  state.reportCostQuery = "";
  state.reportPeriodType = "all";
  state.reportPeriodOffset = 0;
  state.reportCompareYear = 0;
  state.reportCompareFilter = "all";
  state.reportSort = "spend";
  state.reportToolsOpen = false;
  state.reportLogOpen = false;
  state.draft = { jobsite: "", custom: "", date: "", method: "Pickup", notes: "", items: [] };
  stopScanner();
}

let autoSyncDelay = AUTO_SYNC_MS;
let autoSyncTimer = null;

function scheduleAutoSync() {
  clearTimeout(autoSyncTimer);
  autoSyncTimer = setTimeout(() => { refresh({ auto: true }); }, autoSyncDelay);
}

function resetAutoSync() {
  autoSyncDelay = AUTO_SYNC_MS;
  scheduleAutoSync();
}

function noteSyncResult(changed) {
  autoSyncDelay = nextAutoSyncDelay(autoSyncDelay, !changed);
  scheduleAutoSync();
}

async function refresh(options = {}) {
  const auto = options.auto === true;
  if (state.busy) return;
  if (auto && (state.sheet || document.hidden)) {
    scheduleAutoSync();
    return;
  }
  const epoch = state.saveEpoch;
  const seq = ++state.refreshSeq;
  if (!auto) {
    state.refreshing = true;
    render();
  }
  let painted = !auto;
  try {
    if (state.demoMode) {
      if (!state.snapshot) applyPull(demoSnapshot());
      state.refreshing = false;
      render();
      return;
    }
    const data = auto && state.sinceVersion
      ? await apiPull({ sinceVersion: state.sinceVersion })
      : await apiPull({ force: true });
    if (!shouldApplyRefresh(epoch, state.saveEpoch) || seq !== state.refreshSeq || state.busy) return;
    if (isUnchangedPull(data)) {
      rememberVersion(data);
      if (data.syncedAt && state.snapshot) {
        state.snapshot.syncedAt = data.syncedAt;
        if (state.pull) state.pull.syncedAt = data.syncedAt;
      }
      noteSyncResult(false);
      if (!auto) {
        state.banner = "";
        painted = true;
      }
      return;
    }
    applyPull(data);
    noteSyncResult(true);
    state.banner = "";
    if (!shouldApplyRefresh(epoch, state.saveEpoch) || seq !== state.refreshSeq || state.busy) return;
    if (writeActionsEnabled(state.session)) {
      try {
        await loadRequests();
      } catch (error) {
        state.requestsError = error.message || "Couldn't load requests.";
      }
    }
    if (!shouldApplyRefresh(epoch, state.saveEpoch) || seq !== state.refreshSeq || state.busy) return;
    if (state.session) await loadCerts();
    painted = true;
  } catch (error) {
    if (shouldApplyRefresh(epoch, state.saveEpoch) && seq === state.refreshSeq && !state.busy) {
      state.banner = error.message || "Can't reach the warehouse.";
      painted = true;
    }
    if (auto) scheduleAutoSync();
  } finally {
    if (seq === state.refreshSeq) state.refreshing = false;
    if (painted || !auto) render();
  }
}

async function loadCerts() {
  if (!state.session) {
    state.certs = null;
    return;
  }
  const number = state.session.number;
  try {
    const data = await apiPost("employeeCerts", { employeeNumber: number });
    if (!state.session || state.session.number !== number) return;
    state.certs = parseCerts(data);
    await loadLeaderboard();
  } catch (error) {
    if (!state.session || state.session.number !== number) return;
    const message = error.message || "Couldn't load certs.";
    state.certs = {
      unavailable: certsUnavailable(message),
      error: certsUnavailable(message) ? "Certs not available yet" : message,
      name: "",
      certs: [],
    };
    await loadLeaderboard();
  }
}

async function loadLeaderboard() {
  if (!state.session) {
    state.leaderboard = [];
    state.leaderboardError = "";
    return;
  }
  const number = state.session.number;
  try {
    const data = await apiPost("certLeaderboard", {});
    if (!state.session || state.session.number !== number) return;
    const parsed = parseLeaderboard(data);
    state.leaderboard = parsed.people;
    state.leaderboardError = parsed.error || "";
  } catch (error) {
    if (!state.session || state.session.number !== number) return;
    state.leaderboard = [];
    state.leaderboardError = "Couldn't load crew progress";
  }
}

async function loadRequests() {
  if (!writeActionsEnabled(state.session)) {
    state.requests = [];
    state.requestsError = "";
    return;
  }
  const number = state.session.number;
  const data = await apiPost("foremanListRequests", {}, state.session.token);
  if (!state.session || state.session.number !== number) return;
  state.requests = data.requests || [];
  state.requestsError = "";
}

function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

function keypad(target) {
  return `<div class="keys">${KEYS.map((key) => `<button type="button" data-key="${key}" data-target="${target}">${key}</button>`).join("")}</div>`;
}

function renderSignIn() {
  const shown = typedDigits(state.digits);
  if (!state.signInRole) {
    return `<section class="screen">
      <div class="toprow"><span></span><button class="iconbtn" data-act="settings" aria-label="Settings">⚙</button></div>
      <img class="logo" src="logo.png" alt="Blackstar Building Group">
      <h1>Blackstar's App</h1>
      <p class="muted">Choose how you are signing in.</p>
      <button class="primary" data-act="role-employee">Employee / Foreman</button>
      <button class="primary" data-act="role-manager">Manager</button>
    </section>`;
  }
  return `<section class="screen">
    <div class="toprow"><button class="textbtn" data-act="role-back">Back</button><button class="iconbtn" data-act="settings" aria-label="Settings">⚙</button></div>
    <img class="logo" src="logo.png" alt="Blackstar Building Group">
    <h1>Blackstar's App</h1>
    <p class="muted">${state.signInRole === "manager" ? "Manager sign-in. " : ""}${state.snapshot ? "Enter your employee number." : "Syncing the roster…"}</p>
    <div class="digits">${shown || "–––"}</div>
    ${state.error ? `<p class="danger">${esc(state.error)}</p>` : ""}
    ${state.banner ? `<p class="danger">${esc(state.banner)}</p>` : ""}
    ${keypad("digits")}
    <button class="primary" data-act="signin" ${shown && state.snapshot ? "" : "disabled"}>Sign In</button>
  </section>`;
}

function renderPin() {
  const creating = state.creatingPin;
  const shown = creating && state.confirming ? state.confirm : state.pin;
  const title = !creating ? "Enter your PIN" : state.confirming ? "Confirm your PIN" : "Create a 4-digit PIN";
  return `<section class="screen">
    <div class="toprow">
      <button class="textbtn" data-act="pin-back">Back</button>
      <button class="iconbtn" data-act="settings" aria-label="Settings">⚙</button>
    </div>
    <h1>${title}</h1>
    <p class="muted">Employee #${esc(state.pending?.number || "")}</p>
    <div class="digits pin">${shown ? "•".repeat(shown.length) : "––––"}</div>
    <p class="help">Choose a 4-digit PIN. If an admin clears your PIN, you set a new one the next time you sign in.</p>
    ${state.error ? `<p class="danger">${esc(state.error)}</p>` : ""}
    ${state.banner ? `<p class="danger">${esc(state.banner)}</p>` : ""}
    ${keypad("pin")}
    <button class="primary" data-act="pin-next" ${shown.length === 4 && !state.pinBusy ? "" : "disabled"}>${
      state.pinBusy ? "Checking..." : creating && !state.confirming ? "Continue" : creating ? "Save PIN" : "Sign In"
    }</button>
  </section>`;
}

function chip(text, kind) {
  return `<span class="chip ${kind}">${esc(text)}</span>`;
}

function toolCards() {
  const name = state.session?.name || "";
  const tools = visibleTools(state.snapshot?.tools || [], state.filter, name, state.query);
  const groups = new Map();
  tools.forEach((tool) => {
    const key = tool.category || "General";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(tool);
  });
  const write = writeActionsEnabled(state.session);
  const selecting = state.selectMode === "tools";
  let html = `<input class="search" data-query="tools" placeholder="Search name, code, or category" value="${esc(state.query)}">
    <div class="seg">
      ${["available", "mine", "all"].map((id) => `<button type="button" data-filter="${id}" class="${state.filter === id ? "on" : ""}">${id === "available" ? "Available" : id === "mine" ? "My Tools" : "All"}</button>`).join("")}
    </div>`;
  if (selecting) {
    html += `<div class="select-bar"><strong>${state.selectedTools.length} selected</strong><span><button class="textbtn" data-act="select-all-tools">Select All</button><button class="textbtn" data-act="clear-select">Cancel</button></span></div>`;
  }
  if (!tools.length) html += `<p class="muted" style="padding:0 16px">No tools match.</p>`;
  for (const [group, rows] of groups) {
    html += `<div class="group">${esc(group.toUpperCase())}${SEP}${rows.length}</div>`;
    for (const tool of rows) {
      const mine = isMine(tool, name);
      const broken = isBroken(tool.jobsite);
      const kind = broken ? "bad" : mine ? "warn" : isWarehouse(tool) ? "good" : "warn";
      let marks = "";
      if (showCheckedOut(tool, name)) {
        marks = chip("Checked Out", "warn");
        const holder = String(tool.employee || "").trim();
        if (holder) marks += chip(holder, "stock");
        const site = displayJobsite(tool);
        if (site) marks += chip(site, "stock");
      } else {
        marks = chip(statusLabel(tool), kind);
      }
      const actions = selecting ? "" : write && mine
        ? `<button class="compact" data-act="return" data-id="${esc(tool.id)}" ${state.busy ? "disabled" : ""}>${state.busy ? "Saving…" : "Return"}</button><button class="compact move" data-act="checkout" data-id="${esc(tool.id)}" ${state.busy ? "disabled" : ""}>${state.busy ? "Saving…" : "Move"}</button>`
        : write && !broken
          ? `<button class="compact" data-act="checkout" data-id="${esc(tool.id)}" ${state.busy ? "disabled" : ""}>${state.busy ? "Saving…" : "Check Out"}</button>`
          : "";
      const picked = selecting && state.selectedTools.includes(tool.id);
      html += `<article class="tool-card${picked ? " picked" : ""}" data-hold="tool" data-id="${esc(tool.id)}">${selecting ? `<span class="pick-mark">${picked ? "☑" : "☐"}</span>` : ""}<strong>${esc(tool.toolName)}</strong><small>${esc(tool.toolCode)}</small><div class="tool-actions">${marks}${actions}</div></article>`;
    }
  }
  if (selecting) {
    const pickedTools = (state.snapshot?.tools || []).filter((tool) => state.selectedTools.includes(tool.id));
    const checkoutCount = pickedTools.filter(batchCheckoutEligible).length;
    const mineCount = pickedTools.filter((tool) => batchMineEligible(tool, name)).length;
    html += `<div class="batch-bar"><button class="compact" data-act="batch-checkout" ${state.busy || !checkoutCount ? "disabled" : ""}>${state.busy ? "Saving…" : "Check Out"}</button><button class="compact" data-act="batch-return" ${state.busy || !mineCount ? "disabled" : ""}>${state.busy ? "Saving…" : "Return"}</button><button class="compact move" data-act="batch-transfer" ${state.busy || !mineCount ? "disabled" : ""}>${state.busy ? "Saving…" : "Transfer"}</button></div>`;
  }
  return html;
}

function consumableCards() {
  const logView = state.consumableView === "log";
  const toggle = `<div class="seg">
    <button type="button" data-consumableview="inventory" class="${logView ? "" : "on"}">Inventory</button>
    <button type="button" data-consumableview="log" class="${logView ? "on" : ""}">Log</button>
  </div>`;
  const scan = canScanConsumableQr(state.session);
  const scanBtn = scan ? `<button class="primary scan-btn" data-act="scan-qr" ${state.busy ? "disabled" : ""}>Scan QR</button>` : "";
  if (logView) return toggle + scanBtn + consumableLogCards();
  const q = state.query.toLowerCase();
  const items = (state.snapshot?.consumables || []).filter((item) => !q || `${item.name} ${item.category}`.toLowerCase().includes(q) || consumableNamesMatch(item.name, state.query) || (q.includes("glue") && /titebond [il] wood glue/i.test(item.name)));
  const write = writeActionsEnabled(state.session);
  const selecting = state.selectMode === "consumables";
  let html = `${toggle}${scanBtn}<input class="search" data-query="consumables" placeholder="Search item or category" value="${esc(state.query)}">`;
  if (selecting) {
    html += `<div class="select-bar"><strong>${state.selectedItems.length} selected</strong><span><button class="textbtn" data-act="select-all-items">Select All</button><button class="textbtn" data-act="clear-select">Clear</button></span></div>`;
  }
  if (!items.length) html += `<p class="muted" style="padding:0 16px">No consumables match.</p>`;
  let last = "";
  for (const item of items) {
    if (item.category !== last) {
      last = item.category;
      html += `<div class="group">${esc((item.category || "General").toUpperCase())}</div>`;
    }
    const stock = stockLabel(item.onHand, item.unit);
    const picked = selecting && state.selectedItems.includes(item.sheetRow);
    html += `<article class="card${picked ? " picked" : ""}" data-hold="item" data-row="${item.sheetRow}">${selecting ? `<span class="pick-mark">${picked ? "☑" : "☐"}</span>` : ""}<div class="grow"><strong>${esc(item.name)}</strong></div>
      ${stock ? `<div class="stock-fig"><span class="in-stock">In Stock</span>${chip(stock, "stock")}</div>` : ""}
      ${write && !selecting ? `<button class="compact" data-act="use" data-row="${item.sheetRow}" ${state.busy ? "disabled" : ""}>${state.busy ? "Saving…" : "Check Out"}</button>` : ""}</article>`;
  }
  if (selecting) {
    html += `<div class="batch-bar"><button class="compact" data-act="batch-log" ${state.busy || !state.selectedItems.length ? "disabled" : ""}>${state.busy ? "Saving…" : "Log Selected"}</button></div>`;
  }
  return html;
}

function consumableLogCards() {
  const canEdit = canEditConsumableLog(state.session);
  const rows = visibleConsumableLog(state.snapshot?.consumablesLog || [], state.session, state.query);
  let html = `<input class="search" data-query="consumables" placeholder="Search the log" value="${esc(state.query)}">`;
  if (!rows.length) {
    const empty = state.query.trim()
      ? "No matching log entries."
      : canSeeFullConsumableLog(state.session)
        ? "No log entries."
        : "No consumables logged by you yet.";
    html += `<p class="muted" style="padding:0 16px">${empty}</p>`;
  }
  for (const row of rows) {
    const qty = row.unit ? `${row.qty} ${row.unit}` : row.qty;
    html += `<article class="card log-card">
      <div class="grow">
        <strong>${esc(row.item)}</strong>
        <small>${esc(row.date)} · ${esc(row.direction)} · ${esc(qty)}</small>
        <small>${esc(row.employee || "No employee")}${row.jobsite ? ` · ${esc(row.jobsite)}` : ""}</small>
        ${row.notes ? `<small>${esc(row.notes)}</small>` : ""}
      </div>
      ${canEdit ? `<button class="compact" data-act="edit-log" data-row="${row.sheetRow}" ${state.busy ? "disabled" : ""}>Edit</button>` : ""}
    </article>`;
  }
  return html;
}

function certSwitch() {
  const board = state.certView === "board";
  return `<div class="seg cert-switch">
    <button type="button" data-certview="mine" class="${board ? "" : "on"}">Mine</button>
    <button type="button" data-certview="board" class="${board ? "on" : ""}">Crew Progress</button>
  </div>`;
}

function crewMark() {
  return history.state && history.state.blackstarCrew;
}

function applyCrewHistory() {
  const mark = crewMark();
  if (mark === "board") {
    state.certView = "board";
    state.crewOpen = "";
  } else if (typeof mark === "string" && mark.startsWith("detail:")) {
    state.certView = "board";
    state.crewOpen = mark.slice("detail:".length);
  } else if (state.certView === "board" || state.crewOpen) {
    state.certView = "mine";
    state.crewOpen = "";
  }
}

function applyCrewStep(next) {
  const step = crewHistoryStep(crewMark(), next);
  if (step.push) history.pushState({ blackstarCrew: step.push }, "");
  else if (step.replace) history.replaceState({ blackstarCrew: step.replace }, "");
  else if (step.go) history.go(step.go);
}

function enterCrewList() {
  state.certView = "board";
  state.crewOpen = "";
  applyCrewStep("board");
}

function enterCrewDetail(key) {
  state.certView = "board";
  state.crewOpen = key;
  applyCrewStep(`detail:${key}`);
}

function leaveCrewToMine() {
  state.certView = "mine";
  state.crewOpen = "";
  applyCrewStep("mine");
}

window.addEventListener("popstate", () => {
  if (!state.session || state.screen !== "app") return;
  applyCrewHistory();
  render();
});

function sameSignedIn(person) {
  const trim = (value) => String(value || "").trim().replace(/^0+/, "");
  const left = trim(person.number);
  const right = trim(state.session?.number);
  if (left && right && left === right) return true;
  return String(person.name || "").toLowerCase() === String(state.session?.name || "").trim().toLowerCase();
}

function crewDetail(key) {
  const ranked = rankCertLeaderboard(state.leaderboard || []);
  const row = ranked.find((item) => `${item.person.number}|${item.person.name}` === key);
  if (!row) return leaderboardList();
  const width = row.total ? (row.earned / row.total) * 100 : 0;
  const number = String(row.person.number || "").trim();
  const certs = (row.person.certs || []).map((cert) => `<article class="cert-row crew-cert ${cert.earned ? "" : "needed"}"><span class="logo-tile"><img class="${cert.earned ? "" : "needed"}" src="logo.png" alt=""></span><strong>${esc(cert.name)}</strong><span class="mark">${cert.earned ? "Earned" : "Not yet"}</span></article>`).join("");
  return `<button class="textbtn" type="button" data-act="crew-back">Back</button>
    <h2 class="crew-name">${esc(row.person.name)}</h2>
    ${number ? `<p class="muted crew-number">#${esc(number)}</p>` : ""}
    <p class="lb-score">${row.earned}/${row.total}</p>
    <div class="lb-bar crew-bar" role="progressbar" aria-valuenow="${row.earned}" aria-valuemax="${row.total}"><span style="width:${width}%"></span></div>
    ${certs}`;
}

function leaderboardHtml() {
  if (state.crewOpen) return crewDetail(state.crewOpen);
  return leaderboardList();
}

function leaderboardList() {
  const ranked = rankCertLeaderboard(state.leaderboard || []);
  const rows = ranked.map((row) => {
    const mine = sameSignedIn(row.person);
    const width = row.total ? (row.earned / row.total) * 100 : 0;
    const badges = (row.person.certs || []).map((cert) => `<span class="lb-badge"><img class="${cert.earned ? "" : "needed"}" src="logo.png" alt="${esc(cert.name)}"></span>`).join("");
    const key = esc(`${row.person.number}|${row.person.name}`);
    return `<article class="lb-row ${mine ? "me" : ""}" data-act="crew-open" data-crew="${key}">
      <div class="lb-top"><span class="lb-rank">${row.rank}</span><strong>${esc(row.person.name)}</strong><span class="lb-count">${row.earned}/${row.total}</span></div>
      <div class="lb-bar" role="progressbar" aria-valuenow="${row.earned}" aria-valuemax="${row.total}"><span style="width:${width}%"></span></div>
      <div class="lb-badges">${badges}</div>
    </article>`;
  }).join("");
  const note = state.leaderboardError
    ? `<p class="danger" style="padding:0 16px">${esc(state.leaderboardError)}</p>`
    : (rows || `<p class="muted" style="padding:0 16px">No certs to rank yet.</p>`);
  return `${certSwitch()}<p class="muted lb-note">Crew Progress</p>${note}`;
}

function certCards() {
  if (state.certView === "board") return leaderboardHtml();
  const certs = state.certs;
  if (!certs) return `${certSwitch()}<p class="muted" style="padding:16px">Loading certs…</p>`;
  if (certs.unavailable || certs.error === "Certs not available yet") {
    return `${certSwitch()}<p class="muted" style="padding:16px">Certs not available yet</p>`;
  }
  if (certs.error) return `${certSwitch()}<p class="danger" style="padding:16px">${esc(certs.error)}</p>`;
  const earnedRows = certs.certs.filter((item) => item.earned);
  const neededRows = certs.certs.filter((item) => !item.earned);
  const earned = earnedRows.length;
  const total = certs.certs.length;
  const width = total ? (earned / total) * 100 : 0;
  const row = (item) => `<article class="cert-row ${item.earned ? "" : "needed"}"><span class="logo-tile"><img src="logo.png" alt=""></span><strong>${esc(item.name)}</strong><span class="mark">${item.earned ? "Earned" : "Needed"}</span></article>`;
  return `${certSwitch()}<section class="cert-summary">
    <h2>${esc(certs.name || state.session.name)}</h2>
    <p class="count">${earned} of ${total}</p>
    <p class="label">certs earned</p>
    ${total > 0 && earned === total ? `<p class="all">All certs earned</p>` : ""}
    <div class="bar" role="progressbar" aria-valuenow="${earned}" aria-valuemax="${total}"><span style="width:${width}%"></span></div>
  </section>
  ${earnedRows.length ? `<div class="cert-section">Earned</div>${earnedRows.map(row).join("")}` : ""}
  ${neededRows.length ? `<div class="cert-section">Still needed</div>${neededRows.map(row).join("")}` : ""}`;
}

function requestCards() {
  const today = localIsoDate();
  const rows = state.requests || [];
  const write = writeActionsEnabled(state.session);
  if (!write) return `<p class="muted" style="padding:16px">Requests are for foremen.</p>`;
  let html = `<div class="seg">
    <button type="button" data-reqmode="new" class="${state.requestMode === "new" ? "on" : ""}">New Request</button>
    <button type="button" data-reqmode="mine" class="${state.requestMode === "mine" ? "on" : ""}">My Requests</button>
  </div>`;
  if (state.openRequest) return html + requestDetail(state.openRequest);
  if (state.requestMode === "new") return html + requestForm();
  const visible = visibleForemanRequests(rows, today);
  const block = (title, list) => list.length ? `<div class="group">${title}</div>` + list.map((row) => {
    const status = requestDisplayStatus(row);
    return `<article class="card" data-act="open-request" data-id="${esc(row.id)}" style="cursor:pointer"><div class="grow"><strong>${esc(row.jobsite)}</strong><small>${esc(row.id)} · ${esc(row.neededBy)} · ${(row.items || []).length} items<br>${esc((row.items || []).slice(0, 2).map((item) => item.name).join(", "))}</small>${requestCountHtml(row)}</div>${chip(status, requestChipKind(status))}</article>`;
  }).join("") : "";
  html += block("UPCOMING", visible.upcoming) + block("PAST", visible.past);
  if (visible.showPastHint) html += `<p class="muted past-hint">Showing past requests from the last 30 days</p>`;
  if (state.requestsError) html += `<p class="danger" style="padding:0 16px">${esc(state.requestsError)}</p>`;
  if (!rows.length) html += `<p class="muted" style="padding:0 16px">No requests yet.</p>`;
  return html;
}

function requestForm() {
  const jobs = state.snapshot?.jobsites || [];
  const draft = state.draft;
  return `<div class="screen">
    <label>Jobsite</label>
    <select class="field" data-draft="jobsite">${["<option value=''>Choose jobsite</option>", ...jobs.map((name) => `<option ${draft.jobsite === name ? "selected" : ""}>${esc(name)}</option>`)].join("")}</select>
    <input class="field" data-draft="custom" placeholder="Or type a new jobsite" value="${esc(draft.custom)}">
    <label>Needed by</label>
    <input class="field" type="date" data-draft="date" value="${esc(draft.date)}" min="${localIsoDate()}">
    <div class="seg">
      <button type="button" data-method="Pickup" class="${draft.method === "Pickup" ? "on" : ""}">Pickup at warehouse</button>
      <button type="button" data-method="Delivery" class="${draft.method === "Delivery" ? "on" : ""}">Deliver to jobsite</button>
    </div>
    ${draft.items.map((item, index) => `<article class="card"><div class="grow"><strong>${esc(item.name)}</strong><small>${esc(item.type)} · qty ${esc(item.qty)}</small></div><button class="textbtn" data-act="drop-item" data-index="${index}">x</button></article>`).join("")}
    <div class="row" style="padding:0 16px"><button class="compact" data-act="add-tool" type="button">+ Add Tool</button><button class="compact" data-act="add-item" type="button">+ Add Consumable</button></div>
    <input class="field" data-draft="notes" placeholder="Notes (optional)" value="${esc(draft.notes)}">
    <button class="primary" data-act="submit-request" style="margin:0 16px" ${state.busy ? "disabled" : ""}>${state.busy ? "Saving…" : "Submit Request"}</button>
  </div>`;
}

function requestCountHtml(request) {
  const parts = requestCountSummary(request);
  if (!parts.length) return "";
  return `<small class="req-counts">${parts.map((part, index) => `${index ? `<span class="req-dot">·</span>` : ""}<span class="${part.kind}">${esc(part.text)}</span>`).join("")}</small>`;
}

function requestDetail(id) {
  const row = (state.requests || []).find((item) => item.id === id);
  if (!row) return `<p class="muted" style="padding:16px">Request not found.</p>`;
  const pending = (row.items || []).every((item) => canonicalRequestStatus(item.status) === "Pending");
  const status = requestDisplayStatus(row);
  const leftoverNote = orderWarehouseNote(row);
  return `<div class="screen">
    <button class="textbtn" data-act="close-request">Back</button>
    <h1>${esc(row.jobsite)} ${chip(status, requestChipKind(status))}</h1>
    ${requestCountHtml(row)}
    <p>Needed by ${esc(row.neededBy)}</p>
    <p>${row.method === "Delivery" ? "Deliver to jobsite" : "Pickup at warehouse"}</p>
    <p class="muted">Requested by ${esc(row.foremanName || state.session.name)} · ${esc(row.id)}</p>
    ${(row.items || []).map((item) => {
      const itemStatus = canonicalRequestStatus(item.status);
      const tone = requestItemTone(item.status);
      const note = requestItemNote(item);
      return `<article class="card request-item ${tone}"><div class="grow"><strong>${esc(item.name)}</strong><small>Qty ${esc(item.qty)}</small>${note ? `<small class="item-note">${esc(note)}</small>` : ""}</div>${chip(itemStatus, requestChipKind(itemStatus))}</article>`;
    }).join("")}
    <p><strong>Your notes</strong><br>${esc(row.notes || "None")}</p>
    ${leftoverNote ? `<p><strong>Warehouse note</strong><br>${esc(leftoverNote)}</p>` : ""}
    ${pending ? `<button class="primary" data-act="cancel-request" data-id="${esc(row.id)}" ${state.busy ? "disabled" : ""}>${state.busy ? "Saving…" : "Cancel Request"}</button>` : ""}
  </div>`;
}

function canSeeReports(session) {
  return session?.role === "manager" || session?.isManager === true;
}

function kpiCard(label, value, note) {
  return `<article class="kpi"><span>${esc(label)}</span><strong>${esc(value)}</strong>${note ? `<small>${esc(note)}</small>` : ""}</article>`;
}

function reportTabs() {
  const tabs = [["active", "Active Jobsites"], ["costs", "Cost Summary"], ["completed", "Completed Jobs"]];
  return `<div class="seg report-tabs">${tabs.map(([id, label]) => `<button type="button" data-reporttab="${id}" class="${state.reportTab === id ? "on" : ""}">${label}</button>`).join("")}</div>`;
}

function reportCards() {
  if (!canSeeReports(state.session)) return `<p class="muted" style="padding:16px">Jobsite Reports are for managers.</p>`;
  if (state.reportTab === "costs") return reportTabs() + costSummaryCards();
  if (state.reportTab === "completed") return reportTabs() + completedJobCards();
  return reportTabs() + activeJobsiteCards();
}

function activeJobsiteCards() {
  const report = jobsiteReport(state.snapshot || {}, { today: localIsoDate(), query: state.reportQuery, sort: state.reportSort });
  if (state.reportJob) return jobDetailCards(report.jobs.find((job) => job.name === state.reportJob) || jobsiteReport(state.snapshot || {}, { today: localIsoDate() }).jobs.find((job) => job.name === state.reportJob));
  const rows = report.jobs.filter((job) => job.activity.length).map((job) => `<button class="report-row" type="button" data-reportjob="${esc(job.name)}">
      <span><strong>${esc(job.name)}</strong><small>${job.itemsUsed} items · ${job.toolsOnSite} tools${job.lastActivity ? ` · ${esc(job.lastActivity)}` : ""}</small>${job.returned || job.unpriced ? `<small>${[job.returned ? "Includes returns" : "", job.unpriced ? "Some items have no price" : ""].filter(Boolean).join(" · ")}</small>` : ""}</span>
      <span class="report-amt"><b>${esc(formatMoney(job.total))}</b><small>${esc(formatMoney(job.december))} in December</small></span>
    </button>`).join("");
  return `<div class="kpi-grid">${kpiCard("Total spent on active jobsites", formatMoney(report.totalSpent))}${kpiCard("Spent in December", formatMoney(report.decemberSpent))}</div>
    <input class="search" data-reportquery value="${esc(state.reportQuery)}" placeholder="Find a jobsite">
    <div class="seg"><button type="button" data-reportsort="spend" class="${state.reportSort === "spend" ? "on" : ""}">Highest spend</button><button type="button" data-reportsort="recent" class="${state.reportSort === "recent" ? "on" : ""}">Recent</button><button type="button" data-reportsort="name" class="${state.reportSort === "name" ? "on" : ""}">Name</button></div>
    ${rows || `<p class="muted" style="padding:0 16px">No active jobsites match.</p>`}
    <p class="report-total"><span>Total</span><b>${esc(formatMoney(report.totalSpent))}</b></p>
    ${report.emptyJobs.length ? `<p class="muted past-hint">No consumables logged yet: ${esc(report.emptyJobs.join(", "))}</p>` : ""}`;
}

function jobDetailCards(job) {
  if (!job) return `<button class="textbtn" data-act="report-back">Back</button><p class="muted" style="padding:16px">Jobsite not found.</p>`;
  const max = Math.max(...job.categories.map((row) => Math.abs(row.cost)), 1);
  const catalog = new Map((state.snapshot?.consumables || []).map((item) => [item.name.toLowerCase(), item]));
  return `<button class="textbtn" data-act="report-back">Back</button>
    <div class="report-head"><h2>${esc(job.name)}</h2><span class="chip good">Active</span></div>
    <p class="report-hero">${esc(formatMoney(job.total))}</p>
    <div class="fact-grid">
      <div><span>Spent in December</span><b>${esc(formatMoney(job.december))}</b></div>
      <div><span>Items used</span><b>${job.itemsUsed}</b></div>
      <div><span>Tools on site</span><b>${job.toolsOnSite}</b></div>
      <div><span>Last activity</span><b>${esc(job.lastActivity || "None")}</b></div>
    </div>
    <h3 class="report-label">Where the money went</h3>
    ${job.categories.map((row) => `<div class="bar-row"><span>${esc(row.label)}</span><i style="width:${Math.max(8, Math.round(Math.abs(row.cost) / max * 100))}%"></i><b>${esc(formatMoney(row.cost))}</b></div>`).join("") || `<p class="muted past-hint">No priced items yet.</p>`}
    <h3 class="report-label">Items used</h3>
    ${job.items.map((item) => `<article class="card"><div class="grow"><strong>${esc(item.name)}</strong><small>${esc(formatQuantity(item.qty))}${item.unit ? ` ${esc(item.unit)}` : ""}</small></div><b>${item.unpriced && !item.cost ? "No price" : esc(formatMoney(item.cost))}</b></article>`).join("") || `<p class="muted past-hint">No items used yet.</p>`}
    <button class="report-row" type="button" data-act="report-tools"><span><strong>Tools on site (${job.toolsOnSite})</strong></span></button>
    ${state.reportToolsOpen ? job.tools.map((tool) => `<article class="tool-card"><strong>${esc(tool.toolName)}</strong><small>${esc(tool.toolCode)}${tool.employee ? ` · ${esc(tool.employee)}` : ""}</small><div class="tool-actions">${isMine(tool, state.session.name) ? `<button class="compact" data-act="return" data-id="${esc(tool.id)}">Return</button><button class="compact move" data-act="checkout" data-id="${esc(tool.id)}">Move</button>` : `<button class="compact" data-act="checkout" data-id="${esc(tool.id)}">Check Out</button>`}</div></article>`).join("") : ""}
    <button class="report-row" type="button" data-act="report-log"><span><strong>Consumables log (${job.activity.length})</strong></span></button>
    <h3 class="report-label">Activity</h3>
    ${job.activity.map((entry) => {
      const priced = consumableLogCost(entry, catalog);
      return `<article class="card log-card"><div class="grow"><strong>${esc(entry.item)}</strong><small>${esc(entry.date)} · ${esc(entry.employee || "No employee recorded")} · ${esc(entry.direction)} · ${esc(entry.qty)}${entry.unit ? ` ${esc(entry.unit)}` : ""}</small>${entry.notes ? `<small>${esc(entry.notes)}</small>` : ""}</div><b>${priced.priced ? esc(formatMoney(priced.cost)) : "No price"}</b></article>`;
    }).join("") || `<p class="muted past-hint">No consumables logged yet.</p>`}`;
}

function costPeriodControls() {
  const periods = [["week", "Week"], ["month", "Month"], ["quarter", "Quarter"], ["year", "Year"], ["all", "All time"]];
  const report = costSummaryReport(state.snapshot || {}, { today: localIsoDate(), periodType: state.reportPeriodType, periodOffset: state.reportPeriodOffset });
  const stepper = state.reportPeriodType === "all" ? "" : `<div class="period-stepper">
      <button type="button" data-act="period-prev" aria-label="Previous period">‹</button>
      <strong>${esc(report.periodLabel)}</strong>
      <button type="button" data-act="period-next" aria-label="Next period">›</button>
    </div>`;
  return `<div class="seg period-picker">${periods.map(([id, label]) => `<button type="button" data-periodtype="${id}" class="${state.reportPeriodType === id ? "on" : ""}">${label}</button>`).join("")}</div>${stepper}`;
}

function costViewTabs() {
  return `<div class="seg cost-views"><button type="button" data-costview="jobsite" class="${state.reportCostView === "jobsite" ? "on" : ""}">By jobsite</button><button type="button" data-costview="employee" class="${state.reportCostView === "employee" ? "on" : ""}">By employee</button><button type="button" data-costview="compare" class="${state.reportCostView === "compare" ? "on" : ""}">Compare months</button></div>`;
}

function compareMonthsCards() {
  const year = state.reportCompareYear || Number(localIsoDate().slice(0, 4));
  const report = compareMonthsReport(state.snapshot || {}, { today: localIsoDate(), year, filter: state.reportCompareFilter });
  const filters = [["all", "All"], ["active", "Active"], ["completed", "Completed"]];
  return `${costViewTabs()}<div class="period-stepper">
      <button type="button" data-act="compare-prev" aria-label="Previous year">‹</button>
      <strong>${esc(String(report.year))}</strong>
      <button type="button" data-act="compare-next" aria-label="Next year">›</button>
    </div>
    <div class="seg compare-filter">${filters.map(([id, label]) => `<button type="button" data-comparefilter="${id}" class="${state.reportCompareFilter === id ? "on" : ""}">${label}</button>`).join("")}</div>
    <div class="kpi-grid">${kpiCard(`${report.year} total`, formatMoney(report.grand))}${kpiCard("Log entries", String(report.entries))}</div>
    ${report.months.map((row) => `<article class="card compare-month"><div class="grow"><strong>${esc(row.label)}</strong><small>${row.entries} ${row.entries === 1 ? "entry" : "entries"}</small></div><b>${esc(formatMoney(row.total))}</b></article>`).join("")}
    <p class="report-total"><span>${esc(String(report.year))} total</span><b>${esc(formatMoney(report.grand))}</b></p>
    <p class="muted past-hint">Returns show as negative. Active and Completed keep only those jobsites.</p>`;
}

function costSummaryCards() {
  if (state.reportCostView === "compare") return compareMonthsCards();
  const report = costSummaryReport(state.snapshot || {}, { today: localIsoDate(), periodType: state.reportPeriodType, periodOffset: state.reportPeriodOffset });
  const share = (value) => `${Math.round((value || 0) * 100)}%`;
  const query = state.reportCostQuery;
  const searching = Boolean(String(query || "").trim());
  const allTime = report.periodType === "all";
  const employeeRows = report.employees.filter((row) => reportNameMatches(row.name, query));
  const groups = report.groups.map((group) => {
    const rows = group.rows.filter((row) => reportNameMatches(row.name, query));
    return { ...group, rows, subtotal: rows.reduce((sum, row) => sum + row.total, 0) };
  }).filter((group) => group.rows.length);
  const shown = state.reportCostView === "employee" ? employeeRows.length : groups.reduce((sum, group) => sum + group.rows.length, 0);
  const total = state.reportCostView === "employee" ? report.employees.length : report.groups.reduce((sum, group) => sum + group.rows.length, 0);
  const matchTotal = state.reportCostView === "employee"
    ? employeeRows.reduce((sum, row) => sum + row.total, 0)
    : groups.reduce((sum, group) => sum + group.subtotal, 0);
  const employeeNote = (row) => allTime
    ? `${esc(formatMoney(row.december))} in December · ${share(row.share)} of total`
    : `${share(row.share)} of ${esc(report.periodLabel)}`;
  const jobNote = (row) => allTime
    ? `${esc(row.status)} · ${row.entries} ${row.entries === 1 ? "entry" : "entries"} · ${esc(formatMoney(row.december))} in December · ${share(row.share)}`
    : `${esc(row.status)} · ${row.entries} ${row.entries === 1 ? "entry" : "entries"} · ${share(row.share)}`;
  const body = state.reportCostView === "employee"
    ? employeeRows.map((row) => `<article class="card"><div class="grow"><strong>${esc(row.name)}</strong><small>${employeeNote(row)}</small></div><b>${esc(formatMoney(row.total))}</b></article>`).join("")
    : groups.map((group) => `<h3 class="report-label">${esc(group.status === "Other charges" ? "Other charges" : `${group.status} jobsites`)}</h3>${group.rows.map((row) => `<article class="card"><div class="grow"><strong>${esc(row.name)}</strong><small>${jobNote(row)}</small></div><b>${esc(formatMoney(row.total))}</b></article>`).join("")}<p class="report-total"><span>${esc(group.status)} subtotal</span><b>${esc(formatMoney(group.subtotal))}</b></p>`).join("") + (shown ? `<p class="report-total"><span>Grand total</span><b>${esc(formatMoney(report.grand))}</b></p>` : "");
  const kpis = allTime
    ? `${kpiCard("Total spent, all time", formatMoney(report.grand))}${kpiCard("Spent in December", formatMoney(report.december))}${kpiCard("Active jobsites", formatMoney(report.activeSpent))}${kpiCard("Completed jobsites", formatMoney(report.completedSpent), report.otherSpent ? `Other charges ${formatMoney(report.otherSpent)}` : "")}`
    : `${kpiCard(`Total spent, ${report.periodLabel}`, formatMoney(report.grand))}${kpiCard("Active jobsites", formatMoney(report.activeSpent))}${kpiCard("Completed jobsites", formatMoney(report.completedSpent))}${kpiCard("Other charges", formatMoney(report.otherSpent))}`;
  return `${costPeriodControls()}<div class="report-search"><input class="search" data-costquery value="${esc(query)}" placeholder="${state.reportCostView === "employee" ? "Find an employee" : "Find a jobsite"}">${query ? `<button class="textbtn" type="button" data-act="clear-costquery" aria-label="Clear search">×</button>` : ""}</div>
    <div class="kpi-grid">${kpis}</div>
    ${costViewTabs()}
    <p class="muted past-hint">Showing ${shown} of ${total}</p>
    ${searching ? `<p class="report-total"><span>Matching subtotal</span><b>${esc(formatMoney(matchTotal))}</b></p>` : ""}
    ${shown ? body : `<p class="muted" style="padding:0 16px">No matches</p>`}
    <p class="muted past-hint">${report.missing} entries have no price and count as $0.00. Returns show as negative.</p>`;
}

function completedJobCards() {
  if (state.reportCompleted) {
    const tab = (state.snapshot?.completedJobTabs || []).find((row) => row.name === state.reportCompleted);
    const detail = completedJobDetail(tab || { name: state.reportCompleted, grid: [] });
    return `<button class="textbtn" data-act="report-back">Back</button>
      <div class="report-head"><h2>${esc(detail.name)}</h2><span class="chip muted">Completed</span></div>
      <p class="report-hero">${esc(detail.total || "$0.00")}</p>
      <div class="fact-grid"><div><span>Date started</span><b>${esc(detail.started || "—")}</b></div><div><span>Date ended</span><b>${esc(detail.ended || "—")}</b></div><div><span>Date moved</span><b>${esc(detail.moved || "—")}</b></div></div>
      <h3 class="report-label">Items</h3>
      ${detail.items.map((item) => `<article class="card"><div class="grow"><strong>${esc(item.name)}</strong><small>${esc(item.net)} ${esc(item.unit)}</small></div><b>${esc(item.cost || "No price")}</b></article>`).join("") || `<p class="muted past-hint">No items.</p>`}
      <h3 class="report-label">Log</h3>
      ${detail.log.map((entry) => `<article class="card log-card"><div class="grow"><strong>${esc(entry.item)}</strong><small>${esc(entry.date)} · ${esc(entry.employee || "No employee recorded")} · ${esc(entry.direction)} · ${esc(entry.qty)}</small></div><b>${esc(entry.cost || "No price")}</b></article>`).join("") || `<p class="muted past-hint">No log entries.</p>`}`;
  }
  const rows = (state.snapshot?.completedJobs || []).filter((row) => {
    const name = String(row?.[0] || "").trim();
    return name && !["jobsite", "completed jobs", "grand total"].includes(name.toLowerCase()) && !name.toLowerCase().startsWith("jobs move");
  });
  return rows.map((row) => `<button class="report-row" type="button" data-completed="${esc(row[0])}"><span><strong>${esc(row[0])}</strong><small>${esc(row[2] || row[1] || "")}</small></span><b>${esc(row[4] || "$0.00")}</b></button>`).join("") || `<p class="muted" style="padding:16px">No completed jobs.</p>`;
}

function renderApp() {
  const session = state.session;
  const write = writeActionsEnabled(session);
  const title = `${session.name}${SEP}#${session.number}${SEP}${session.role === "manager" ? "Manager" : session.role === "foreman" ? "Foreman" : "Employee"}`;
  const body = state.tab === "tools" ? toolCards() : state.tab === "consumables" ? consumableCards() : state.tab === "certs" ? certCards() : state.tab === "reports" ? reportCards() : requestCards();
  return `<header class="header"><div class="header-row"><div>
      <p class="kicker">BLACKSTAR EMPLOYEES</p>
      <h2>${esc(title)}</h2>
      <p class="muted">${state.refreshing ? "Syncing…" : state.snapshot?.syncedAt ? `Synced ${esc(state.snapshot.syncedAt)}` : "Not synced yet"}</p>
    </div>
    <button class="iconbtn" data-act="refresh" aria-label="Sync">↻</button>
    <button class="iconbtn" data-act="settings" aria-label="Settings">⚙</button>
  </div></header>
  ${state.banner ? `<div class="banner">${esc(state.banner)}</div>` : ""}
  <main class="pane">${body}</main>
  <nav class="nav">
    <button type="button" data-tab="tools" class="${state.tab === "tools" ? "on" : ""}">Tools</button>
    <button type="button" data-tab="consumables" class="${state.tab === "consumables" ? "on" : ""}">Consumables</button>
    <button type="button" data-tab="certs" class="${state.tab === "certs" ? "on" : ""}">Certs</button>
    ${write ? `<button type="button" data-tab="requests" class="${state.tab === "requests" ? "on" : ""}">Requests<span class="badge">FOREMAN</span></button>` : ""}
    ${canSeeReports(session) ? `<button type="button" data-tab="reports" class="${state.tab === "reports" ? "on" : ""}">Reports</button>` : ""}
  </nav>`;
}

function jobsiteSelect(selected, optional) {
  const jobs = state.snapshot?.jobsites || [];
  const names = selected && !jobs.includes(selected) ? [selected, ...jobs] : jobs;
  const blank = optional ? `<option value="" ${!selected ? "selected" : ""}>None</option>` : "";
  return `<label>Jobsite</label><select name="jobsite" class="field">${blank}${names.map((name) => `<option ${selected === name ? "selected" : ""}>${esc(name)}</option>`).join("")}</select>`;
}

function employeeSelect(selected) {
  const names = [...new Set((state.snapshot?.roster || []).filter((person) => person.active !== false && person.name).map((person) => person.name))];
  if (selected && !names.includes(selected)) names.unshift(selected);
  return `<label>Employee</label><select name="employee" class="field"><option value="" ${!selected ? "selected" : ""}>Choose employee</option>${names.map((name) => `<option ${selected === name ? "selected" : ""}>${esc(name)}</option>`).join("")}</select>`;
}

function actionModal(title, form, body, primary) {
  return `<div class="sheet modal"><form class="panel modal-panel" ${form ? `data-form="${form}"` : ""}>
    <div class="modal-head"><h2>${title}</h2><button type="button" class="iconbtn" data-act="close-sheet" aria-label="Close">×</button></div>
    <div class="modal-body">${body}</div>
    <div class="modal-actions"><button class="textbtn" type="button" data-act="close-sheet">Cancel</button>${primary}</div>
  </form></div>`;
}

function sheetHtml() {
  const sheet = state.sheet;
  if (!sheet) return "";
  if (sheet.kind === "checkout") {
    if (!sheet.tool) return "";
    const manager = managerActive(state.session);
    const moving = !isWarehouse(sheet.tool);
    return actionModal(moving ? `Move ${esc(sheet.tool.toolName)}` : esc(sheet.tool.toolName), "checkout", `
      <p class="muted">${esc(sheet.tool.toolCode)}</p>
      ${jobsiteSelect(sheet.jobsite)}
      ${manager ? employeeSelect(sheet.employee || "") : ""}
      <input name="note" class="field" placeholder="Note (optional)" value="${esc(sheet.note || "")}">`,
      `<button class="primary" type="submit" ${state.busy ? "disabled" : ""}>${state.busy ? "Saving…" : moving ? "Move Tool" : "Check Out Tool"}</button>`);
  }
  if (sheet.kind === "return") {
    const tools = sheet.tools || [];
    const label = tools.length === 1 ? tools[0].toolName : `${tools.length} tools`;
    return actionModal("Return", "", `<p>Return ${esc(label)} to the warehouse?</p>`, `<button class="primary" type="button" data-act="confirm-return" ${state.busy ? "disabled" : ""}>${state.busy ? "Saving…" : "Return"}</button>`);
  }
  if (sheet.kind === "use") {
    if (!sheet.item) return "";
    const managerLog = managerActive(state.session);
    return actionModal(esc(sheet.item.name || "Log transaction"), "use", `
      ${stockLabel(sheet.item.onHand, sheet.item.unit) ? `<div class="stock-fig"><span class="in-stock">In Stock</span><strong class="stock-count">${esc(stockLabel(sheet.item.onHand, sheet.item.unit))}</strong></div>` : ""}
      <p class="muted">Unit: ${esc(assignedUnit(sheet.item.unit) || sheet.item.unit || "")}</p>
      <div class="seg">
        <button type="button" data-targetmode="jobsite" class="${sheet.target !== "employee" ? "on" : ""}">Jobsite</button>
        <button type="button" data-targetmode="employee" class="${sheet.target === "employee" ? "on" : ""}">Employee refill</button>
      </div>
      <label>Qty</label>
      <input name="qty" class="field" value="${esc(sheet.qty || "1")}">
      ${sheet.target === "employee" ? "" : jobsiteSelect(sheet.jobsite)}
      ${managerLog ? employeeSelect(sheet.employee || "") : ""}
      <input name="note" class="field" placeholder="Note (optional)" value="${esc(sheet.note || "")}">`,
      `<button class="primary" type="submit" ${state.busy ? "disabled" : ""}>${state.busy ? "Saving…" : managerLog ? "Log transaction" : "Check Out"}</button>`);
  }
  if (sheet.kind === "batch-tools") {
    return actionModal(esc(sheet.title), "batch-tools", `
      ${jobsiteSelect(sheet.jobsite)}
      ${sheet.manager ? employeeSelect(sheet.employee || "") : ""}
      <input name="note" class="field" placeholder="Note (optional)" value="${esc(sheet.note || "")}">`,
      `<button class="primary" type="submit" ${state.busy ? "disabled" : ""}>${state.busy ? "Saving…" : "Save"}</button>`);
  }
  if (sheet.kind === "batch-log") {
    const rows = (sheet.items || []).map((item) => {
      const unit = assignedUnit(item.unit) || item.unit;
      const qty = sheet.quantities?.[item.sheetRow] ?? "1";
      return `<div class="batch-qty"><strong>${esc(item.name)}</strong><label>Qty${unit ? ` (${esc(unit)})` : ""}</label><input class="field" data-batch-qty="${item.sheetRow}" value="${esc(qty)}"></div>`;
    }).join("");
    return `<div class="sheet"><form class="panel" data-form="batch-log">
      <h2>Log ${(sheet.items || []).length} consumables</h2>
      ${rows}
      ${jobsiteSelect(sheet.jobsite)}
      <input name="note" class="field" placeholder="Note (optional)" value="${esc(sheet.note || "")}">
      <button class="primary" type="submit" ${state.busy ? "disabled" : ""}>${state.busy ? "Saving…" : "Log Selected"}</button>
      <button class="textbtn" type="button" data-act="close-sheet">Close</button>
    </form></div>`;
  }
  if (sheet.kind === "scan") {
    if (!canScanConsumableQr(state.session)) return "";
    const queued = sheet.batch?.items || [];
    return `<div class="sheet scan-sheet"><div class="panel scan-panel">
      <h2>Scan QR</h2>
      <div class="scan-viewfinder">
        <video id="scan-video" playsinline webkit-playsinline muted autoplay></video>
        <div class="scan-frame" aria-hidden="true"></div>
      </div>
      <p class="help scan-hint">Point camera at a shelf QR sticker</p>
      <p class="danger" id="scan-camera-error" ${sheet.cameraError ? "" : "hidden"}>${esc(sheet.cameraError || "")}</p>
      ${sheet.error ? `<p class="danger" id="scan-error">${esc(sheet.error)}</p>` : `<p class="danger" id="scan-error" hidden></p>`}
      <div class="scan-queue">
        <p class="scan-queue-title">Scanned Queue · ${queued.length}</p>
        ${queued.length ? queued.map((item) => `<article class="scan-queue-item"><div class="grow"><strong>${esc(item.name)}</strong><small>${esc(assignedUnit(item.unit) || item.unit || "")}</small></div><button class="textbtn" type="button" data-act="remove-scan-item" data-row="${item.sheetRow}" aria-label="Remove ${esc(item.name)}">×</button></article>`).join("") : `<p class="muted">Scan shelf stickers to add items.</p>`}
      </div>
      <div class="scan-actions">
        <button class="textbtn" type="button" data-act="close-sheet">Cancel</button>
        <button class="primary" type="button" data-act="review-batch" ${queued.length ? "" : "disabled"}>Review Batch (${queued.length})</button>
      </div>
    </div></div>`;
  }
  if (sheet.kind === "scan-size") {
    if (!canScanConsumableQr(state.session)) return "";
    const members = sheet.members || [];
    return `<div class="sheet scan-log-sheet"><div class="panel">
      <h2>${esc(sheet.group?.name || "Choose a size")}</h2>
      <p class="muted">Pick the size you are taking.</p>
      ${members.map((item) => {
        const stock = stockLabel(item.onHand, item.unit);
        const unit = assignedUnit(item.unit) || item.unit || "";
        return `<button class="size-choice" type="button" data-act="pick-scan-size" data-row="${item.sheetRow}">
          <strong>${esc(consumableSizeLabel(item.name, sheet.group?.name))}</strong>
          <small>${esc(item.name)}${stock ? ` · In Stock ${esc(stock)}` : unit ? ` · ${esc(unit)}` : ""}</small>
        </button>`;
      }).join("")}
      ${sheet.error ? `<p class="danger">${esc(sheet.error)}</p>` : ""}
      <button class="textbtn" type="button" data-act="cancel-scan-size">Back to scanner</button>
    </div></div>`;
  }
  if (sheet.kind === "scan-batch") {
    if (!canScanConsumableQr(state.session)) return "";
    const mode = scanLogMode(sheet.mode, state.session);
    const optionalSite = !scanLogJobsiteRequired(mode, state.session);
    const items = sheet.items || [];
    const rows = items.map((item) => {
      const unit = assignedUnit(item.unit) || item.unit;
      const qty = sheet.quantities?.[item.sheetRow] ?? "1";
      const stock = stockLabel(item.onHand, item.unit);
      return `<article class="scan-batch-item">
        <div class="scan-batch-head">
          <div class="grow"><strong>${esc(item.name)}</strong><small>${stock ? `In Stock ${esc(stock)}` : ""}${unit ? `${stock ? " · " : ""}Unit: ${esc(unit)}` : ""}</small></div>
          <button class="textbtn" type="button" data-act="remove-scan-item" data-row="${item.sheetRow}" aria-label="Remove ${esc(item.name)}">×</button>
        </div>
        <label>Qty</label>
        <input class="field" data-batch-qty="${item.sheetRow}" value="${esc(qty)}">
      </article>`;
    }).join("");
    return `<div class="sheet scan-log-sheet"><form class="panel" data-form="scan-batch">
      <h2>Review Batch (${items.length})</h2>
      <div class="seg scan-mode">
        <button type="button" data-scanmode="in" class="${mode === "in" ? "on" : ""}">Check In</button>
        <button type="button" data-scanmode="out" class="${mode === "out" ? "on" : ""}">Check Out</button>
        ${scanLogAllowsReturn(state.session) ? `<button type="button" data-scanmode="return" class="${mode === "return" ? "on" : ""}">Return</button>` : ""}
      </div>
      ${jobsiteSelect(sheet.jobsite, optionalSite)}
      ${managerActive(state.session) ? employeeSelect(sheet.employee || "") : ""}
      <input name="note" class="field" placeholder="Note (optional)" value="${esc(sheet.note || "")}">
      ${rows || `<p class="muted">No items in this batch.</p>`}
      ${sheet.progress ? `<p class="muted">${esc(sheet.progress)}</p>` : ""}
      ${sheet.error ? `<p class="danger">${esc(sheet.error)}</p>` : ""}
      <button class="compact" type="button" data-act="scan-more" ${state.busy ? "disabled" : ""}>+ Scan More</button>
      <button class="primary" type="submit" ${state.busy || !items.length ? "disabled" : ""}>${state.busy ? (sheet.progress || "Saving…") : `Submit All (${items.length} items)`}</button>
      <button class="textbtn" type="button" data-act="close-sheet">Close</button>
    </form></div>`;
  }
  if (sheet.kind === "edit-log") {
    if (!canEditConsumableLog(state.session)) return "";
    const items = state.snapshot?.consumables || [];
    const names = [...new Set(items.map((item) => item.name))];
    if (sheet.item && !names.includes(sheet.item)) names.unshift(sheet.item);
    return `<div class="sheet"><form class="panel" data-form="edit-log">
      <h2>Edit log entry</h2>
      <label>Date</label>
      <input name="date" class="field" type="date" value="${esc(sheet.date || "")}">
      <label>Item</label>
      <select name="item" class="field">${names.map((name) => `<option ${sheet.item === name ? "selected" : ""}>${esc(name)}</option>`).join("")}</select>
      <label>Direction</label>
      <select name="direction" class="field">${["Out", "Received", "Returned"].map((name) => `<option ${sheet.direction === name ? "selected" : ""}>${name}</option>`).join("")}</select>
      <label>Quantity</label>
      <input name="qty" class="field" inputmode="decimal" step="0.25" value="${esc(sheet.qty || "")}">
      <label>Jobsite</label>
      <input name="jobsite" class="field" value="${esc(sheet.jobsite || "")}">
      <label>Employee</label>
      <input name="employee" class="field" value="${esc(sheet.employee || "")}">
      <label>Notes</label>
      <input name="note" class="field" value="${esc(sheet.note || "")}">
      ${sheet.error ? `<p class="danger">${esc(sheet.error)}</p>` : ""}
      <button class="primary" type="submit" ${state.busy ? "disabled" : ""}>${state.busy ? "Saving…" : "Save"}</button>
      <button class="textbtn" type="button" data-act="close-sheet">Close</button>
    </form></div>`;
  }
  if (sheet.kind === "pick") {
    const q = (sheet.query || "").toLowerCase();
    const rows = sheet.what === "tool"
      ? (state.snapshot?.tools || []).filter((tool) => `${tool.toolName} ${tool.toolCode} ${tool.category}`.toLowerCase().includes(q)).slice(0, 40)
      : (state.snapshot?.consumables || []).filter((item) => `${item.name} ${item.category}`.toLowerCase().includes(q)).slice(0, 40);
    return `<div class="sheet"><div class="panel">
      <h2>${sheet.what === "tool" ? "Add a tool" : "Add a consumable"}</h2>
      <input class="field" data-pickq value="${esc(sheet.query || "")}" placeholder="Search">
      ${rows.map((row) => {
        const stock = row.onHand != null ? stockLabel(row.onHand, row.unit) : "";
        const stockHtml = stock && /\d/.test(stock) ? `<span class="in-stock">In Stock</span><span class="pick-stock">${esc(stock)}</span>` : "";
        return `<button class="pick" data-act="pick" data-id="${esc(row.id || row.sheetRow)}"><strong>${esc(row.toolName || row.name)}</strong>${stockHtml}</button>`;
      }).join("")}
      <button class="textbtn" data-act="close-sheet">Close</button>
    </div></div>`;
  }
  return "";
}

function settingsHtml() {
  if (!state.settings) return "";
  return `<dialog open><h2>Settings</h2>
    <p class="muted">${state.snapshot?.syncedAt ? `Synced ${esc(state.snapshot.syncedAt)}` : "Not synced yet"}</p>
    <button class="textbtn" data-act="refresh">Sync now</button>
    <p>Version ${VERSION}</p>
    <div class="seg theme-switch">
      <button type="button" data-theme-choice="light" class="${state.theme === "light" ? "on" : ""}">Light</button>
      <button type="button" data-theme-choice="dark" class="${state.theme === "dark" ? "on" : ""}">Dark</button>
    </div>
    <button class="textbtn" data-act="reload">Check for updates</button>
    ${state.session?.mode === "manager" && state.session.view === "employee" ? `<button class="textbtn" data-act="manager-view">Switch to Manager</button>` : ""}
    ${state.session ? `<button class="textbtn" data-act="signout">Sign out</button>` : ""}
    <button class="textbtn" data-act="close-settings">Close</button>
  </dialog>`;
}

function captureOpenForm() {
  const form = document.querySelector("form[data-form='checkout'], form[data-form='use'], form[data-form='batch-tools'], form[data-form='batch-log'], form[data-form='edit-log'], form[data-form='scan-batch'], form[data-form='tool-assign']");
  if (!form || !state.sheet) return;
  if (form.jobsite) state.sheet.jobsite = form.jobsite.value;
  if (form.custom) state.sheet.custom = form.custom.value;
  if (form.note) state.sheet.note = form.note.value;
  if (form.qty) state.sheet.qty = form.qty.value;
  if (form.date) state.sheet.date = form.date.value;
  if (form.item) state.sheet.item = form.item.value;
  if (form.direction) state.sheet.direction = form.direction.value;
  if (form.employee) state.sheet.employee = form.employee.value;
  form.querySelectorAll("[data-batch-qty]").forEach((input) => {
    if (!state.sheet.quantities) state.sheet.quantities = {};
    state.sheet.quantities[input.dataset.batchQty] = input.value;
  });
}

function managerCtx() {
  return {
    state,
    esc,
    render,
    reportCards,
    refresh: () => refresh(),
    signOut: () => { saveSession(null); resetSignedOutState(); state.screen = "signin"; state.signInRole = ""; render(); },
    switchEmployeeView: () => { state.session.view = "employee"; saveSession(state.session); state.managerMenu = false; state.tab = "tools"; render(); },
    loadManagerRequests,
    loadFleet,
    loadManagerCerts,
    loadToolValues,
    loadConsumableUsage,
    toggleCert,
    updateManagerRequest,
    openStockLog,
    openLogEdit,
    returnManagerTool,
    batchManagerTools,
    addFleetEntry,
    resetDemo,
  };
}

function loadToolValueCache() {
  try {
    const cached = JSON.parse(localStorage.getItem("blackstar.toolValues") || "null");
    const parsed = parseToolValues(cached);
    return parsed.ok ? parsed : null;
  } catch {
    return null;
  }
}

async function loadToolValues() {
  if (!managerActive(state.session) || !state.session?.managerToken) return;
  if (!state.toolValues) {
    const cached = loadToolValueCache();
    if (cached) {
      state.toolValues = cached;
      render();
    }
  }
  if (state.demoMode) {
    state.toolValues = state.toolValues || { ok: true, toolValues: [], count: 0 };
    state.toolValuesError = "";
    return;
  }
  try {
    const data = await postBody({ action: "toolValues", managerToken: state.session.managerToken });
    const parsed = parseToolValues(data);
    if (!parsed.ok) {
      if (sessionRejected(parsed.error)) {
        rejectSavedSession();
        render();
      }
      throw new Error(parsed.error);
    }
    state.toolValues = parsed;
    state.toolValuesError = "";
    localStorage.setItem("blackstar.toolValues", JSON.stringify({ ok: true, count: parsed.count, toolValues: parsed.toolValues, syncedAt: parsed.syncedAt }));
  } catch (error) {
    state.toolValuesError = error.message || "Tool values are unavailable.";
  }
}

function usageCacheKey(months) {
  return `blackstar.consumableUsage.${months}`;
}

function loadUsageCache(months) {
  try {
    const cached = JSON.parse(localStorage.getItem(usageCacheKey(months)) || "null");
    const parsed = parseConsumableUsage(cached);
    return parsed.ok ? parsed : null;
  } catch {
    return null;
  }
}

async function loadConsumableUsage() {
  if (!managerActive(state.session) || !state.session?.managerToken) return;
  const months = [3, 6, 12].includes(Number(state.usageMonths)) ? Number(state.usageMonths) : 12;
  state.usageMonths = months;
  const cached = loadUsageCache(months);
  if (cached) {
    state.consumableUsage = cached;
    render();
  }
  if (state.demoMode) {
    state.consumableUsage = state.consumableUsage || { ok: true, items: [], monthsCovered: months };
    state.consumableUsageError = "";
    return;
  }
  try {
    const data = await postBody({ action: "consumableUsage", managerToken: state.session.managerToken, months });
    const parsed = parseConsumableUsage(data);
    if (!parsed.ok) {
      if (sessionRejected(parsed.error)) {
        rejectSavedSession();
        render();
      }
      throw new Error(parsed.error);
    }
    if (Number(state.usageMonths) !== months) return;
    state.consumableUsage = parsed;
    state.consumableUsageError = "";
    localStorage.setItem(usageCacheKey(months), JSON.stringify(data));
  } catch (error) {
    state.consumableUsageError = error.message || "Consumable usage is unavailable.";
  }
}

async function managerPost(action, payload) {
  if (state.demoMode) return { ok: true, demo: true };
  const data = await postBody(managerWriteBody(action, payload, state.session?.managerToken));
  if (data && data.ok === false) {
    if (sessionRejected(data.error)) {
      rejectSavedSession();
      render();
    }
    throw new Error(data.error || "The warehouse rejected that.");
  }
  return data;
}

async function managerGet(action) {
  if (state.demoMode) return { ok: true };
  const url = new URL(WEB_APP_URL);
  url.searchParams.set("action", action);
  if (state.session?.managerToken) url.searchParams.set("managerToken", state.session.managerToken);
  const response = await fetchWithTimeout(url.toString(), { method: "GET", redirect: "follow" });
  const data = await readJson(response);
  if (data && data.ok === false) {
    if (sessionRejected(data.error)) {
      rejectSavedSession();
      render();
    }
    throw new Error(data.error || "The warehouse rejected that.");
  }
  return data;
}

async function loadManagerRequests() {
  if (state.demoMode) { state.managerRequests = []; return; }
  try {
    const data = await managerGet("listRequests");
    state.managerRequests = data.requests || data.items || [];
  } catch (error) {
    state.banner = error.message || "Couldn't load requests.";
  }
}

async function loadFleet() {
  if (state.demoMode) { state.fleet = { vehicles: [] }; return; }
  try {
    const data = await managerGet("listFleet");
    state.fleet = data.fleet || data;
    state.fleetError = "";
  } catch (error) {
    state.fleetError = error.message || "Couldn't load fleet.";
  }
}

async function loadManagerCerts() {
  if (state.demoMode) { state.managerCerts = { employees: [], certs: [] }; return; }
  try {
    const data = await managerGet("listCerts");
    state.managerCerts = data.certs && data.employees ? data : { employees: data.employees || data.people || [], certs: data.certs || [] };
  } catch (error) {
    state.banner = error.message || "Couldn't load certifications.";
  }
}

async function toggleCert(number, cert) {
  const person = (state.managerCerts?.employees || []).find((row) => String(row.number) === String(number));
  const earned = !(person?.certs?.[cert]);
  try {
    await managerPost("setCert", { employeeNumber: number, cert, earned });
    if (person) person.certs = { ...(person.certs || {}), [cert]: earned };
  } catch (error) {
    state.banner = error.message;
  }
  render();
}

async function updateManagerRequest(status) {
  const note = document.querySelector("[data-warehousenote]")?.value || state.warehouseNote || "";
  if (status === "Denied" && !String(note).trim()) {
    state.banner = "A warehouse note is required to deny a request.";
    render();
    return;
  }
  try {
    await managerPost("updateRequest", { requestId: state.managerRequest, status, warehouseNote: note, updatedBy: "Warehouse" });
    await loadManagerRequests();
    state.managerRequest = "";
  } catch (error) {
    state.banner = error.message;
  }
  render();
}

function openStockLog(name) {
  const item = (state.snapshot?.consumables || []).find((row) => consumableNamesMatch(row.name, name) || row.name === name);
  state.sheet = { kind: "use", item: item || { name, unit: "" }, qty: "1", jobsite: "", note: "", mode: "out" };
  render();
}

function openLogEdit(sheetRow) {
  const entry = (state.snapshot?.consumablesLog || []).find((row) => row.sheetRow === sheetRow);
  if (!entry) return;
  state.sheet = { kind: "edit-log", entry, item: entry.item, direction: entry.direction, qty: entry.qty, date: entry.date, jobsite: entry.jobsite, employee: entry.employee, notes: entry.notes };
  render();
}

async function returnManagerTool(id) {
  const tool = (state.snapshot?.tools || []).find((row) => row.id === id);
  if (!tool) return;
  state.sheet = { kind: "return", tools: [tool], manager: true };
  render();
}

async function confirmManagerReturn(tools) {
  try {
    if (tools.length === 1) {
      const tool = tools[0];
      await managerPost("saveTool", { originalCode: tool.originalCode, sheetRow: tool.sheetRow, toolName: tool.toolName, toolCode: tool.toolCode, jobsite: "Warehouse", employee: "", notes: tool.notes, dateOfPurchase: tool.dateOfPurchase, serialNumber: tool.serialNumber });
    } else {
      await managerPost("saveToolsBatch", { tools: tools.map((tool) => ({ originalCode: tool.originalCode, sheetRow: tool.sheetRow, toolName: tool.toolName, toolCode: tool.toolCode, jobsite: "Warehouse", employee: "", notes: tool.notes })) });
    }
    state.sheet = null;
    await refresh();
  } catch (error) {
    state.banner = error.message;
    render();
  }
}

async function batchManagerTools(mode) {
  const tools = (state.snapshot?.tools || []).filter((tool) => (state.managerSelected || []).includes(tool.id));
  if (!tools.length) return;
  if (mode === "return") {
    state.sheet = { kind: "return", tools, manager: true };
    render();
    return;
  }
  state.sheet = { kind: "batch-tools", mode: mode === "transfer" ? "transfer" : "checkout", manager: true, title: mode === "transfer" ? `Transfer ${tools.length} tools` : `Check out ${tools.length} tools`, jobsite: "", custom: "", note: "" };
  render();
}

async function addFleetEntry() {
  const vehicle = state.fleetVehicle;
  if (!vehicle) return;
  try {
    await managerPost("addFleetEntry", { vehicle, serviceType: "Service", date: localIsoDate(), notes: "" });
    await loadFleet();
  } catch (error) {
    state.banner = error.message;
  }
  render();
}

function resetDemo() {
  state.demoMode = true;
  applyPull(demoSnapshot());
  render();
}

function render() {
  captureOpenForm();
  const root = document.querySelector("#app");
  const manager = state.screen === "app" && managerActive(state.session);
  const main = state.screen === "pin" ? renderPin() : manager ? renderManager(managerCtx()) : state.screen === "app" && state.session ? renderApp() : renderSignIn();
  root.innerHTML = main + (manager ? managerSheet(managerCtx()) : "") + sheetHtml() + settingsHtml() + (state.toast ? `<p class="toast">${esc(state.toast)}</p>` : "");
  if (state.sheet?.kind === "scan" || (state.sheet?.kind === "tool-scan" && state.sheet.step === "scan")) attachScanner();
  else stopScanner();
  if (state.sheet?.kind === "scan-batch" && state.sheet.focusQty) {
    state.sheet.focusQty = false;
    queueMicrotask(focusScanQty);
  }
  fitActionModal();
}

function fitActionModal() {
  const modal = document.querySelector(".sheet.modal");
  if (!modal) return;
  const view = window.visualViewport;
  if (!view) return;
  modal.style.top = `${view.offsetTop}px`;
  modal.style.height = `${view.height}px`;
  modal.style.bottom = "auto";
  const panel = modal.querySelector(".modal-panel");
  if (panel) panel.style.maxHeight = `${Math.round(view.height * 0.85)}px`;
}

if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", fitActionModal);
  window.visualViewport.addEventListener("scroll", fitActionModal);
}

let toastTimer = null;
function showToast(text) {
  state.toast = text;
  clearTimeout(toastTimer);
  render();
  toastTimer = setTimeout(() => {
    state.toast = "";
    render();
  }, 3500);
}

function pressKey(target, key) {
  const current = target === "pin" ? (state.creatingPin && state.confirming ? state.confirm : state.pin) : state.digits;
  const limit = target === "pin" ? 4 : 6;
  let next = current;
  if (key === "C") next = "";
  else if (key === "⌫") next = current.slice(0, -1);
  else if (current.length < limit) next = current + key;
  if (target === "pin") {
    if (state.creatingPin && state.confirming) state.confirm = next;
    else state.pin = next;
  } else state.digits = next;
  state.error = "";
  render();
}

async function signIn() {
  const roster = state.snapshot?.roster || [];
  const result = matchEmployee(roster, state.digits);
  const error = signInError(result);
  if (error) {
    state.error = error;
    render();
    return;
  }
  const person = result.employee;
  state.pending = person;
  state.creatingPin = pinStepFor(person) === "create";
  state.pin = "";
  state.confirm = "";
  state.confirming = false;
  state.screen = "pin";
  render();
}

async function finishPin() {
  const creating = state.creatingPin;
  if (creating && !state.confirming) {
    if (state.pin.length === 4) state.confirming = true;
    render();
    return;
  }
  if (creating && state.pin !== state.confirm) {
    state.error = "Those PINs don't match.";
    render();
    return;
  }
  state.pinBusy = true;
  state.error = "";
  render();
  try {
    const payload = { employeeNumber: state.pending.number, pin: state.pin };
    if (creating) payload.confirm = state.confirm;
    const data = await apiPost(pinAction(creating), payload);
    if (data.needsPin) {
      state.creatingPin = true;
      state.confirming = false;
      state.pin = "";
      state.confirm = "";
      return;
    }
    if (state.signInRole === "manager") {
      const login = await postBody({ action: "managerLogin", employeeId: state.pending.number, pin: state.pin });
      if (!login || login.ok === false) throw new Error(login?.error || "Manager sign-in failed.");
      const managerToken = login.managerToken || login.token || "";
      if (!managerToken) throw new Error("Manager sign-in did not return a manager token.");
      let employeeToken = data.session || "";
      saveSession({
        number: state.pending.number,
        name: data.employeeName || data.name || state.pending.name,
        role: "manager",
        isForeman: true,
        isManager: true,
        mode: "manager",
        view: "manager",
        token: employeeToken,
        managerToken,
        expiresAt: login.expiresAt || "",
      });
    } else {
    const role = sessionRole(data, state.pending.role);
    saveSession({
      number: normalizeNumber(data.employeeNumber || data.number || state.pending.number) || state.pending.number,
      name: data.employeeName || data.name || state.pending.name,
      role,
      isForeman: role === "foreman" || role === "manager",
      isManager: role === "manager",
      token: data.session,
    });
    }
    state.screen = "app";
    state.pending = null;
    state.digits = "";
    if (writeActionsEnabled(state.session)) {
      try { await loadRequests(); } catch (error) { state.requestsError = error.message || "Couldn't load requests."; }
    }
    await loadCerts().catch(() => {});
  } catch (error) {
    state.error = error.message || "Couldn't sign in.";
  } finally {
    state.pinBusy = false;
    render();
  }
}

async function checkout(form) {
  if (state.busy || !writeActionsEnabled(state.session)) return;
  captureOpenForm();
  const tool = state.sheet?.tool;
  if (!tool) return;
  const jobsite = state.sheet.jobsite || "";
  const note = state.sheet.note || "";
  const error = jobsiteError(jobsite);
  if (error) {
    state.banner = error;
    render();
    return;
  }
  const employee = managerActive(state.session) ? (state.sheet.employee || "") : state.session.name;
  if (managerActive(state.session) && !employee) {
    state.banner = "Choose an employee.";
    render();
    return;
  }
  const payload = checkoutPayload(tool, jobsite, employee, note);
  const previous = state.pull;
  const openSheet = state.sheet;
  state.busy = true;
  state.banner = "";
  state.sheet = null;
  if (previous) applyPull(optimisticToolPull(previous, payload));
  render();
  try {
    const data = await apiWrite("employeeSaveTool", payload, state.session.token);
    if (data && data.ok === false) throw new Error(data.error || "The warehouse rejected that.");
    state.saveEpoch += 1;
    applyWriteResponse(data);
    resetAutoSync();
    showToast(`✓ Checked out ${tool.toolName}`);
  } catch (error) {
    if (previous) applyPull(previous);
    state.sheet = openSheet;
    state.banner = "Not saved — Retry";
  } finally {
    state.busy = false;
    render();
  }
}

async function useItem(form) {
  if (state.busy || !writeActionsEnabled(state.session)) return;
  captureOpenForm();
  const item = state.sheet?.item;
  if (!item) return;
  const qty = Number(state.sheet.qty);
  if (!qty || qty <= 0) {
    state.banner = "Enter a quantity greater than zero.";
    render();
    return;
  }
  const target = state.sheet.target === "employee" ? "employee" : "jobsite";
  const jobsite = target === "jobsite" ? (state.sheet.jobsite || "") : "";
  const note = state.sheet.note || "";
  if (target === "jobsite") {
    const error = jobsiteError(jobsite);
    if (error) {
      state.banner = error;
      render();
      return;
    }
  }
  const employee = managerActive(state.session) ? (state.sheet.employee || "") : state.session.name;
  if (managerActive(state.session) && !employee) {
    state.banner = "Choose an employee.";
    render();
    return;
  }
  const payload = logPayload(item, qty, target, jobsite, employee, note, todaySheetDate());
  const previous = state.pull;
  const openSheet = state.sheet;
  state.busy = true;
  state.banner = "";
  state.sheet = null;
  if (previous) applyPull(optimisticConsumableLogPull(previous, payload));
  render();
  try {
    const data = await apiWrite("employeeLogConsumable", payload, state.session.token);
    if (data && data.ok === false) throw new Error(data.error || "The warehouse rejected that.");
    state.saveEpoch += 1;
    applyWriteResponse(data);
    resetAutoSync();
    showToast(`✓ Logged ${formatQuantity(qty)} of ${item.name}`);
  } catch (error) {
    if (previous) applyPull(previous);
    state.sheet = openSheet;
    state.banner = "Not saved — Retry";
  } finally {
    state.busy = false;
    render();
  }
}

document.addEventListener("change", (event) => {
  if (event.target.dataset.demo != null) { state.demoMode = event.target.checked; if (state.demoMode) applyPull(demoSnapshot()); render(); }
  if (event.target.dataset.autosync != null) state.autoSync = event.target.checked;
  if (event.target.dataset.showinactive != null) { state.showInactive = event.target.checked; render(); }
  if (event.target.dataset.syncinterval != null) state.syncInterval = Number(event.target.value) || 20;
  if (event.target.dataset.usagemonths != null && managerActive(state.session)) {
    state.usageMonths = Number(event.target.value) || 12;
    state.usageItem = "";
    state.consumableUsage = loadUsageCache(state.usageMonths);
    render();
    loadConsumableUsage().then(() => render());
  }
  if (event.target.dataset.usagecategory != null && managerActive(state.session)) { state.usageCategory = event.target.value || "All"; render(); }
  if (event.target.dataset.hideunused != null && managerActive(state.session)) { state.hideUnused = event.target.checked; render(); }
});

document.addEventListener("click", async (event) => {
  if (event.target.classList?.contains("sheet") && event.target.classList.contains("modal")) {
    state.sheet = null;
    render();
    return;
  }
  if (managerActive(state.session) && state.managerSelect && event.target.closest("[data-hold='manager-tool']") && !event.target.closest("button")) {
    const id = event.target.closest("[data-hold='manager-tool']").dataset.id;
    state.managerSelected = state.managerSelected.includes(id) ? state.managerSelected.filter((item) => item !== id) : [...state.managerSelected, id];
    render();
    return;
  }
  if (managerActive(state.session) && await handleManagerEvent(managerCtx(), event)) return;
  if (suppressClick) {
    suppressClick = false;
    event.preventDefault();
    event.stopPropagation();
    return;
  }
  const hold = event.target.closest("[data-hold]");
  if (hold && state.selectMode && !event.target.closest("[data-act]")) {
    if (state.selectMode === "tools" && hold.dataset.hold === "tool") {
      const id = hold.dataset.id;
      state.selectedTools = state.selectedTools.includes(id) ? state.selectedTools.filter((item) => item !== id) : [...state.selectedTools, id];
      render();
      return;
    }
    if (state.selectMode === "consumables" && hold.dataset.hold === "item") {
      const row = Number(hold.dataset.row);
      state.selectedItems = state.selectedItems.includes(row) ? state.selectedItems.filter((item) => item !== row) : [...state.selectedItems, row];
      render();
      return;
    }
  }
  const key = event.target.closest("[data-key]");
  if (key) {
    pressKey(key.dataset.target, key.dataset.key);
    return;
  }
  const act = event.target.closest("[data-act]")?.dataset.act;
  const el = event.target.closest("[data-act]");
  if (event.target.closest("[data-theme-choice]")) {
    applyTheme(event.target.closest("[data-theme-choice]").dataset.themeChoice);
    render();
    return;
  }
  if (act === "settings") { state.settings = true; render(); }
  if (act === "close-settings") { state.settings = false; render(); }
  if (act === "role-employee") { state.signInRole = "employee"; state.error = ""; render(); }
  if (act === "role-manager") { state.signInRole = "manager"; state.error = ""; render(); }
  if (act === "role-back") { state.signInRole = ""; state.digits = ""; state.error = ""; render(); }
  if (act === "signin") signIn();
  if (act === "manager-view") { state.session.view = "manager"; saveSession(state.session); state.tab = "tools"; render(); }
  if (act === "pin-back") { state.screen = "signin"; state.pending = null; render(); }
  if (act === "pin-next") finishPin();
  if (act === "refresh") { resetAutoSync(); refresh(); }
  if (act === "reload") location.reload();
  if (act === "signout") { saveSession(null); resetSignedOutState(); state.screen = "signin"; state.settings = false; state.tab = "tools"; render(); }
  if (event.target.dataset.filter) { state.filter = event.target.dataset.filter; render(); }
  if (event.target.dataset.certview) {
    if (event.target.dataset.certview === "board") enterCrewList();
    else leaveCrewToMine();
    render();
  }
  if (act === "crew-open") { enterCrewDetail(el.dataset.crew || ""); render(); }
  if (act === "crew-back") { enterCrewList(); render(); }
  if (event.target.dataset.tab) { state.tab = event.target.dataset.tab; state.query = ""; clearSelect(); render(); }
  if (event.target.dataset.reporttab) { state.reportTab = event.target.dataset.reporttab; state.reportJob = ""; state.reportCompleted = ""; render(); }
  if (event.target.dataset.reportjob) { state.reportJob = event.target.dataset.reportjob; state.reportToolsOpen = false; state.reportLogOpen = false; render(); }
  if (act === "report-back") { state.reportJob = ""; state.reportCompleted = ""; render(); }
  if (event.target.dataset.costview) { state.reportCostView = event.target.dataset.costview; render(); }
  if (event.target.dataset.periodtype) { state.reportPeriodType = event.target.dataset.periodtype; state.reportPeriodOffset = 0; render(); }
  if (event.target.dataset.comparefilter) { state.reportCompareFilter = event.target.dataset.comparefilter; render(); }
  if (event.target.dataset.completed) { state.reportCompleted = event.target.dataset.completed; render(); }
  if (event.target.dataset.reportsort) { state.reportSort = event.target.dataset.reportsort; render(); }
  if (act === "report-tools") { state.reportToolsOpen = !state.reportToolsOpen; render(); }
  if (act === "report-log") { state.reportLogOpen = !state.reportLogOpen; render(); }
  if (act === "clear-costquery") { state.reportCostQuery = ""; render(); }
  if (act === "period-prev") { state.reportPeriodOffset -= 1; render(); }
  if (act === "period-next") { state.reportPeriodOffset += 1; render(); }
  if (act === "compare-prev") { state.reportCompareYear = (state.reportCompareYear || Number(localIsoDate().slice(0, 4))) - 1; render(); }
  if (act === "compare-next") { state.reportCompareYear = (state.reportCompareYear || Number(localIsoDate().slice(0, 4))) + 1; render(); }
  if (event.target.dataset.consumableview) { state.consumableView = event.target.dataset.consumableview; state.query = ""; clearSelect(); render(); }
  if (act === "scan-qr") {
    if (state.busy || !canScanConsumableQr(state.session)) return;
    lastScanValue = "";
    state.sheet = scanCameraSheet();
    render();
    return;
  }
  if (act === "review-batch") {
    if (state.busy || !canScanConsumableQr(state.session) || state.sheet?.kind !== "scan") return;
    const batch = preserveScanBatch(state.sheet);
    if (!batch.items.length) return;
    stopScanner();
    state.sheet = scanBatchSheet(batch);
    render();
    return;
  }
  if (act === "cancel-scan-size") {
    if (state.sheet?.kind !== "scan-size") return;
    lastScanValue = "";
    state.sheet = scanCameraSheet(preserveScanBatch(state.sheet));
    render();
    return;
  }
  if (act === "pick-scan-size") {
    if (state.busy || !canScanConsumableQr(state.session) || state.sheet?.kind !== "scan-size") return;
    const item = (state.sheet.members || []).find((row) => String(row.sheetRow) === String(el.dataset.row));
    if (!item) return;
    const batch = preserveScanBatch(state.sheet);
    const before = batch.items.length;
    const result = addScanQueueItem(batch.items, item);
    batch.items = result.queue;
    if (!batch.quantities) batch.quantities = {};
    if (!result.duplicate) batch.quantities[item.sheetRow] = batch.quantities[item.sheetRow] || "1";
    lastScanValue = "";
    if (result.duplicate) {
      state.sheet = scanCameraSheet(batch);
      showToast(`Already in batch: ${item.name}`);
      return;
    }
    if (before === 0) {
      state.sheet = scanBatchSheet(batch);
      render();
      return;
    }
    state.sheet = scanCameraSheet(batch);
    showToast(`✓ Added: ${item.name}`);
    return;
  }
  if (act === "scan-more") {
    if (state.busy || !canScanConsumableQr(state.session) || state.sheet?.kind !== "scan-batch") return;
    captureOpenForm();
    lastScanValue = "";
    state.sheet = scanCameraSheet(preserveScanBatch(state.sheet));
    render();
    return;
  }
  if (act === "remove-scan-item") {
    if (state.busy || !state.sheet) return;
    if (state.sheet.kind === "scan") {
      state.sheet.batch.items = removeScanQueueItem(state.sheet.batch?.items, el.dataset.row);
      if (state.sheet.batch.quantities) delete state.sheet.batch.quantities[el.dataset.row];
      render();
      return;
    }
    if (state.sheet.kind === "scan-batch") {
      captureOpenForm();
      state.sheet.items = removeScanQueueItem(state.sheet.items, el.dataset.row);
      if (state.sheet.quantities) delete state.sheet.quantities[el.dataset.row];
      render();
      return;
    }
  }
  if (event.target.dataset.scanmode && state.sheet?.kind === "scan-batch") {
    captureOpenForm();
    state.sheet.mode = scanLogMode(event.target.dataset.scanmode, state.session);
    state.sheet.focusQty = true;
    render();
    return;
  }
  if (act === "edit-log") {
    if (state.busy || !canEditConsumableLog(state.session)) return;
    const entry = (state.snapshot?.consumablesLog || []).find((row) => String(row.sheetRow) === el.dataset.row);
    if (!entry) return;
    state.sheet = {
      kind: "edit-log",
      entry,
      date: logDateInput(entry.date),
      item: entry.item,
      direction: entry.direction || "Out",
      qty: entry.qty,
      jobsite: entry.jobsite,
      employee: entry.employee,
      note: entry.notes,
      error: "",
    };
    render();
  }
  if (event.target.dataset.reqmode) { state.requestMode = event.target.dataset.reqmode; state.openRequest = null; render(); }
  if (act === "clear-select") { clearSelect(); render(); }
  if (act === "select-all-tools") {
    const name = state.session?.name || "";
    state.selectedTools = visibleTools(state.snapshot?.tools || [], state.filter, name, state.query).map((tool) => tool.id);
    render();
  }
  if (act === "select-all-items") {
    const q = state.query.toLowerCase();
    state.selectedItems = (state.snapshot?.consumables || [])
      .filter((item) => !q || `${item.name} ${item.category}`.toLowerCase().includes(q))
      .map((item) => item.sheetRow);
    render();
  }
  if (act === "batch-checkout" || act === "batch-transfer") {
    if (state.busy || !writeActionsEnabled(state.session)) return;
    const count = act === "batch-transfer"
      ? (state.snapshot?.tools || []).filter((tool) => state.selectedTools.includes(tool.id) && batchMineEligible(tool, state.session.name)).length
      : (state.snapshot?.tools || []).filter((tool) => state.selectedTools.includes(tool.id) && batchCheckoutEligible(tool)).length;
    state.sheet = { kind: "batch-tools", mode: act === "batch-transfer" ? "transfer" : "checkout", title: act === "batch-transfer" ? `Transfer ${count} tools` : `Check out ${count} tools`, jobsite: "", custom: "", note: "" };
    render();
  }
  if (act === "batch-return") {
    if (state.busy || !writeActionsEnabled(state.session)) return;
    const tools = (state.snapshot?.tools || []).filter((tool) => state.selectedTools.includes(tool.id) && batchMineEligible(tool, state.session.name));
    if (!tools.length) {
      state.banner = "Select tools that are checked out to you.";
      render();
      return;
    }
    state.sheet = { kind: "return", tools };
    render();
  }
  if (act === "batch-log") {
    if (state.busy || !writeActionsEnabled(state.session)) return;
    const items = (state.snapshot?.consumables || []).filter((item) => state.selectedItems.includes(item.sheetRow));
    const quantities = {};
    items.forEach((item) => { quantities[item.sheetRow] = "1"; });
    state.sheet = { kind: "batch-log", items, quantities, jobsite: "", custom: "", note: "" };
    render();
  }
  if (act === "checkout") {
    if (state.busy || !writeActionsEnabled(state.session)) return;
    const tool = state.snapshot.tools.find((row) => row.id === el.dataset.id);
    if (!tool) return;
    state.sheet = { kind: "checkout", tool, jobsite: "", custom: "", note: "" };
    render();
  }
  if (act === "return") {
    if (state.busy || !writeActionsEnabled(state.session)) return;
    const tool = state.snapshot.tools.find((row) => row.id === el.dataset.id);
    if (!tool) return;
    state.sheet = { kind: "return", tools: [tool] };
    render();
  }
  if (act === "confirm-return") {
    const tools = state.sheet?.tools || [];
    if (!tools.length || state.busy) return;
    if (state.sheet?.manager) { await confirmManagerReturn(tools); return; }
    if (tools.length > 1) { await returnBatchTools(true); return; }
    const tool = tools[0];
    const payload = returnPayload(tool);
    const previous = state.pull;
    state.busy = true;
    state.banner = "";
    state.sheet = null;
    if (previous) applyPull(optimisticToolPull(previous, payload));
    render();
    try {
      const data = await apiWrite("employeeSaveTool", payload, state.session.token);
      if (data && data.ok === false) throw new Error(data.error || "The warehouse rejected that.");
      state.saveEpoch += 1;
      applyWriteResponse(data);
      resetAutoSync();
      showToast(`✓ Returned ${tool.toolName}`);
    } catch (error) {
      if (previous) applyPull(previous);
      state.banner = "Not saved — Retry";
    } finally {
      state.busy = false;
      render();
    }
  }
  if (act === "use") {
    if (state.busy || !writeActionsEnabled(state.session)) return;
    const item = state.snapshot.consumables.find((row) => String(row.sheetRow) === el.dataset.row);
    if (!item) return;
    state.sheet = { kind: "use", target: "jobsite", qty: "1", jobsite: "", custom: "", note: "", item };
    render();
  }
  if (event.target.dataset.targetmode) { captureOpenForm(); state.sheet.target = event.target.dataset.targetmode; render(); }
  if (act === "close-sheet") { state.sheet = null; render(); }
  if (act === "add-tool" || act === "add-item") { state.sheet = { kind: "pick", what: act === "add-tool" ? "tool" : "item", query: "" }; render(); }
  if (act === "pick") {
    if (state.sheet.what === "tool") {
      const tool = state.snapshot.tools.find((row) => row.id === el.dataset.id);
      if (tool && !state.draft.items.some((item) => item.key === tool.id)) {
        state.draft.items.push({ key: tool.id, type: "Tool", name: tool.toolName, code: tool.toolCode, category: tool.category, qty: 1 });
      }
    } else {
      const item = state.snapshot.consumables.find((row) => String(row.sheetRow) === el.dataset.id);
      if (!item) return;
      const existing = state.draft.items.find((row) => row.key === `c-${item.sheetRow}`);
      if (existing) existing.qty += 1;
      else state.draft.items.push({ key: `c-${item.sheetRow}`, type: "Consumable", name: item.name, code: "", category: item.category, qty: 1 });
    }
    state.sheet = null;
    render();
  }
  if (act === "drop-item") { state.draft.items.splice(Number(el.dataset.index), 1); render(); }
  if (act === "submit-request") {
    if (state.busy || !writeActionsEnabled(state.session)) return;
    const jobsite = state.draft.custom.trim() || state.draft.jobsite;
    const error = requestFormError(jobsite, state.draft.date, state.draft.items.length, localIsoDate());
    if (error) { state.banner = error; render(); return; }
    state.busy = true;
    state.banner = "";
    render();
    try {
      const data = await apiPost("foremanSubmitRequest", {
        jobsite, neededBy: state.draft.date, method: state.draft.method, notes: state.draft.notes,
        items: state.draft.items.map((item) => ({ type: item.type, name: item.name, code: item.code, category: item.category, qty: item.qty })),
      }, state.session.token);
      showToast(`Request ${data.requestId || ""} submitted`);
      state.draft = { jobsite: "", custom: "", date: "", method: "Pickup", notes: "", items: [] };
      state.requestMode = "mine";
      try { await loadRequests(); } catch (error) { state.requestsError = error.message || "Couldn't load requests."; }
    } catch (error) {
      state.banner = error.message;
    } finally {
      state.busy = false;
    }
    render();
  }
  if (act === "open-request") { state.openRequest = el.dataset.id; render(); }
  if (act === "close-request") { state.openRequest = null; render(); }
  if (act === "cancel-request") {
    if (state.busy || !writeActionsEnabled(state.session)) return;
    state.busy = true;
    state.banner = "";
    render();
    try {
      await apiPost("foremanCancelRequest", { requestId: el.dataset.id }, state.session.token);
      state.openRequest = null;
      showToast(`Cancelled ${el.dataset.id}`);
      try { await loadRequests(); } catch (error) { state.requestsError = error.message || "Couldn't load requests."; }
    } catch (error) {
      state.banner = error.message;
    } finally {
      state.busy = false;
    }
    render();
  }
  if (event.target.dataset.method) { state.draft.method = event.target.dataset.method; render(); }
});

document.addEventListener("input", (event) => {
  if (event.target.dataset.usagequery != null && managerActive(state.session)) {
    state.usageQuery = event.target.value;
    const start = event.target.selectionStart;
    render();
    const again = document.querySelector("[data-usagequery]");
    if (again) { again.focus(); again.setSelectionRange(start, start); }
    return;
  }
  if (event.target.dataset.managerquery != null) {
    state.managerQuery = event.target.value;
    const start = event.target.selectionStart;
    render();
    const again = document.querySelector("[data-managerquery]");
    if (again) { again.focus(); again.setSelectionRange(start, start); }
    return;
  }
  if (event.target.dataset.warehousenote != null) { state.warehouseNote = event.target.value; return; }
  if (event.target.dataset.costquery != null) {
    state.reportCostQuery = event.target.value;
    const start = event.target.selectionStart;
    render();
    const again = document.querySelector("[data-costquery]");
    if (again) { again.focus(); again.setSelectionRange(start, start); }
    return;
  }
  if (event.target.dataset.reportquery != null) {
    state.reportQuery = event.target.value;
    const start = event.target.selectionStart;
    render();
    const again = document.querySelector("[data-reportquery]");
    if (again) { again.focus(); again.setSelectionRange(start, start); }
    return;
  }
  if (event.target.dataset.query) {
    state.query = event.target.value;
    const start = event.target.selectionStart;
    render();
    const again = document.querySelector(`[data-query="${event.target.dataset.query}"]`);
    if (again) { again.focus(); again.setSelectionRange(start, start); }
  }
  if (event.target.dataset.draft) state.draft[event.target.dataset.draft] = event.target.value;
  if (event.target.dataset.pickq != null) { state.sheet.query = event.target.value; render(); }
});

async function saveManagerTool(form) {
  const tool = (state.snapshot?.tools || []).find((row) => row.id === state.managerTool);
  const payload = {
    originalCode: tool?.originalCode || form.toolCode.value,
    sheetRow: tool?.sheetRow,
    toolName: form.toolName.value,
    toolCode: form.toolCode.value,
    jobsite: form.jobsite.value,
    employee: form.employee.value,
    notes: form.notes.value,
    dateOfPurchase: form.dateOfPurchase.value,
    serialNumber: form.serialNumber.value,
    section: form.section.value,
    group: form.group.value,
  };
  try {
    await managerPost(tool ? "saveTool" : "addTool", payload);
    state.managerTool = "";
    await refresh();
  } catch (error) {
    state.banner = error.message;
    render();
  }
}

async function assignToolBasket(form) {
  const jobsite = String(form.jobsite?.value || "").trim();
  const employee = String(form.employee?.value || "").trim();
  const basket = state.toolBasket || [];
  if (basket.some((tool) => isWarehouse(tool)) && !jobsite) {
    state.banner = "Checkout needs a jobsite.";
    render();
    return;
  }
  try {
    const data = await managerPost("saveToolsBatch", { tools: basket.map((tool) => ({ originalCode: tool.originalCode, sheetRow: tool.sheetRow, toolName: tool.toolName, toolCode: tool.toolCode, jobsite: jobsite || tool.jobsite, employee, notes: tool.notes })) });
    const failed = new Set(data.failedIndexes || []);
    state.toolBasket = basket.filter((_, index) => failed.has(index));
    if (!state.toolBasket.length) state.sheet = null;
    await refresh();
  } catch (error) {
    state.banner = error.message;
    render();
  }
}

async function saveFleetVehicle(form) {
  try {
    await managerPost("updateFleetVehicle", { vehicle: state.fleetVehicle, info: { yearMakeModel: form.yearMakeModel.value, vin: form.vin.value, plate: form.plate.value, reading: form.reading.value } });
    await loadFleet();
  } catch (error) {
    state.banner = error.message;
  }
  render();
}

document.addEventListener("submit", (event) => {
  const form = event.target;
  if (form.dataset.form === "checkout" || form.dataset.form === "use" || form.dataset.form === "batch-tools" || form.dataset.form === "batch-log" || form.dataset.form === "edit-log" || form.dataset.form === "scan-batch" || form.dataset.form === "tool-assign") {
    event.preventDefault();
    if (state.busy) return;
    if (form.dataset.form === "checkout") checkout(form);
    else if (form.dataset.form === "use") useItem(form);
    else if (form.dataset.form === "batch-tools") saveBatchTools();
    else if (form.dataset.form === "edit-log") saveLogEdit();
    else if (form.dataset.form === "scan-batch") submitScanBatch();
    else if (form.dataset.form === "manager-tool") saveManagerTool(form);
    else if (form.dataset.form === "tool-assign") assignToolBasket(form);
    else if (form.dataset.form === "fleet-vehicle") saveFleetVehicle(form);
    else logBatchItems();
  }
});

let holdTimer = null;
let holdStart = null;
let suppressClick = false;

function clearSelect() {
  state.selectMode = "";
  state.selectedTools = [];
  state.selectedItems = [];
}

function holdCard(target) {
  return target?.closest?.("[data-hold]");
}

function beginHold(event) {
  const card = holdCard(event.target);
  if (!card || !writeActionsEnabled(state.session) || state.busy || state.sheet) return;
  const point = event.touches ? event.touches[0] : event;
  holdStart = { x: point.clientX, y: point.clientY, card };
  clearTimeout(holdTimer);
  holdTimer = setTimeout(() => {
    holdTimer = null;
    if (!holdStart) return;
    suppressClick = true;
    if (card.dataset.hold === "manager-tool") {
      state.managerSelect = true;
      if (!state.managerSelected.includes(card.dataset.id)) state.managerSelected = [...state.managerSelected, card.dataset.id];
    } else if (card.dataset.hold === "tool") {
      state.selectMode = "tools";
      if (!state.selectedTools.includes(card.dataset.id)) state.selectedTools = [...state.selectedTools, card.dataset.id];
    } else {
      const row = Number(card.dataset.row);
      state.selectMode = "consumables";
      if (!state.selectedItems.includes(row)) state.selectedItems = [...state.selectedItems, row];
    }
    render();
  }, HOLD_MS);
}

function moveHold(event) {
  if (!holdStart) return;
  const point = event.touches ? event.touches[0] : event;
  if (holdMovedTooFar(holdStart.x, holdStart.y, point.clientX, point.clientY)) {
    clearTimeout(holdTimer);
    holdTimer = null;
    holdStart = null;
  }
}

function endHold() {
  clearTimeout(holdTimer);
  holdTimer = null;
  holdStart = null;
  if (suppressClick) setTimeout(() => { suppressClick = false; }, 350);
}

document.addEventListener("pointerdown", beginHold);
document.addEventListener("pointermove", moveHold);
document.addEventListener("pointerup", endHold);
document.addEventListener("pointercancel", endHold);
document.addEventListener("contextmenu", (event) => {
  if (holdCard(event.target)) event.preventDefault();
});

async function saveBatchTools() {
  if (state.busy || !writeActionsEnabled(state.session)) return;
  captureOpenForm();
  const jobsite = state.sheet.jobsite || "";
  const note = state.sheet.note || "";
  const error = jobsiteError(jobsite);
  if (error) {
    state.banner = error;
    render();
    return;
  }
  const transfer = state.sheet.mode === "transfer";
  const manager = !!state.sheet.manager;
  if (manager && !(state.sheet.employee || "").trim()) {
    state.banner = "Choose an employee.";
    render();
    return;
  }
  const tools = manager
    ? (state.snapshot?.tools || []).filter((tool) => (state.managerSelected || []).includes(tool.id))
    : (state.snapshot?.tools || []).filter((tool) => state.selectedTools.includes(tool.id))
      .filter((tool) => transfer ? batchMineEligible(tool, state.session.name) : batchCheckoutEligible(tool));
  if (!tools.length) {
    state.banner = transfer ? "Select tools that are checked out to you." : "None of the selected tools can be checked out.";
    render();
    return;
  }
  if (manager) {
    state.busy = true;
    render();
    try {
      const data = await managerPost("saveToolsBatch", { tools: tools.map((tool) => ({ originalCode: tool.originalCode, sheetRow: tool.sheetRow, toolName: tool.toolName, toolCode: tool.toolCode, jobsite, employee: state.sheet.employee, notes: note || tool.notes })) });
      const failed = data.failedIndexes || [];
      state.managerSelected = tools.filter((_, index) => failed.includes(index)).map((tool) => tool.id);
      state.sheet = null;
      await refresh();
    } catch (error) {
      state.banner = error.message;
    } finally {
      state.busy = false;
      render();
    }
    return;
  }
  const items = tools.map((tool) => checkoutPayload(tool, jobsite, state.session.name, note));
  const previous = state.pull;
  const requestId = state.sheet.requestId || crypto.randomUUID();
  state.sheet.requestId = requestId;
  state.busy = true;
  state.banner = "";
  if (previous) {
    let next = previous;
    items.forEach((payload) => { next = optimisticToolPull(next, payload); });
    applyPull(next);
  }
  render();
  try {
    const data = await writeBatch("employeeSaveToolsBatch", { requestId, items }, state.session.token);
    finishToolBatch(data, tools.length, previous);
  } catch (error) {
    if (previous) applyPull(previous);
    state.banner = error.message || "Not saved — Retry";
  } finally {
    state.busy = false;
    render();
  }
}

async function writeBatch(action, payload, session) {
  try {
    return await apiWrite(action, payload, session);
  } catch (error) {
    if (!error?.network) throw error;
    return apiWrite(action, payload, session);
  }
}

function finishToolBatch(data, attempted, previous) {
  const failed = failedBatchResults(data);
  if (data?.ok === false && !failed.length) {
    if (previous) applyPull(previous);
    throw new Error(data.error || "The warehouse rejected that.");
  }
  state.saveEpoch += 1;
  applyWriteResponse(data);
  resetAutoSync();
  const saved = Number(data?.savedCount);
  const updated = Number.isFinite(saved) ? saved : attempted - failed.length;
  if (failed.length) {
    state.sheet = null;
    state.banner = batchFailureMessage(data) || data?.error || "Some tools were not saved.";
    showToast(batchToolsMessage(updated, attempted));
    return;
  }
  state.sheet = null;
  clearSelect();
  if (state.sheet) state.sheet.requestId = "";
  showToast(batchToolsMessage(updated, attempted));
}

async function returnBatchTools(confirmed) {
  if (state.busy || !writeActionsEnabled(state.session)) return;
  const tools = (state.snapshot?.tools || []).filter((tool) => state.selectedTools.includes(tool.id) && batchMineEligible(tool, state.session.name));
  if (!tools.length) {
    state.banner = "Select tools that are checked out to you.";
    render();
    return;
  }
  if (!confirmed) {
    state.sheet = { kind: "return", tools };
    render();
    return;
  }
  state.sheet = null;
  const items = tools.map((tool) => returnPayload(tool));
  const previous = state.pull;
  const requestId = state.batchRequestId || crypto.randomUUID();
  state.batchRequestId = requestId;
  state.busy = true;
  state.banner = "";
  if (previous) {
    let next = previous;
    items.forEach((payload) => { next = optimisticToolPull(next, payload); });
    applyPull(next);
  }
  render();
  try {
    const data = await writeBatch("employeeSaveToolsBatch", { requestId, items }, state.session.token);
    const failed = failedBatchResults(data);
    if (data?.ok === false && !failed.length) throw new Error(data.error || "The warehouse rejected that.");
    state.saveEpoch += 1;
    applyWriteResponse(data);
    resetAutoSync();
    const saved = Number(data?.savedCount);
    const updated = Number.isFinite(saved) ? saved : tools.length - failed.length;
    if (failed.length) state.banner = batchFailureMessage(data);
    else {
      clearSelect();
      state.batchRequestId = "";
    }
    showToast(batchToolsMessage(updated, tools.length));
  } catch (error) {
    if (previous) applyPull(previous);
    state.banner = error.message || "Not saved — Retry";
  } finally {
    state.busy = false;
    render();
  }
}

async function logBatchItems() {
  if (state.busy || !writeActionsEnabled(state.session)) return;
  captureOpenForm();
  const items = state.sheet.items || [];
  const quantities = state.sheet.quantities || {};
  const jobsite = state.sheet.jobsite || "";
  const note = state.sheet.note || "";
  const error = jobsiteError(jobsite);
  if (error) {
    state.banner = error;
    render();
    return;
  }
  if (!batchQuantitiesReady(quantities, items.map((item) => item.sheetRow))) {
    state.banner = "Enter a quantity greater than zero for each item.";
    render();
    return;
  }
  const payloads = items.map((item) => logPayload(item, Number(quantities[item.sheetRow]), "jobsite", jobsite, state.session.name, note, todaySheetDate()));
  const previous = state.pull;
  const requestId = state.sheet.requestId || crypto.randomUUID();
  state.sheet.requestId = requestId;
  state.busy = true;
  state.banner = "";
  if (previous) {
    let next = previous;
    payloads.forEach((payload) => { next = optimisticConsumableLogPull(next, payload); });
    applyPull(next);
  }
  render();
  try {
    const data = await writeBatch("employeeLogConsumablesBatch", { requestId, items: payloads }, state.session.token);
    finishConsumableBatch(data, items, previous);
  } catch (error) {
    if (previous) applyPull(previous);
    state.banner = error.message || "Not saved — Retry";
  } finally {
    state.busy = false;
    render();
  }
}

function finishConsumableBatch(data, items, previous) {
  const failed = failedBatchResults(data);
  if (data?.ok === false && !failed.length) {
    if (previous) applyPull(previous);
    throw new Error(data.error || "The warehouse rejected that.");
  }
  state.saveEpoch += 1;
  applyWriteResponse(data);
  resetAutoSync();
  const saved = Number(data?.savedCount);
  const logged = Number.isFinite(saved) ? saved : items.length - failed.length;
  if (failed.length) {
    const failedIndexes = new Set(failed.map((row) => row.index));
    const remaining = items.filter((_, index) => failedIndexes.has(index));
    const quantities = {};
    remaining.forEach((item) => { quantities[item.sheetRow] = state.sheet?.quantities?.[item.sheetRow] ?? "1"; });
    if (state.sheet) {
      state.sheet.items = remaining.length ? remaining : state.sheet.items;
      state.sheet.quantities = quantities;
      state.sheet.requestId = "";
      state.sheet.error = batchFailureMessage(data);
      state.sheet.progress = "";
    }
    state.banner = batchFailureMessage(data) || "Some consumables were not saved.";
    showToast(batchConsumablesMessage(logged, items.length));
    return;
  }
  state.sheet = null;
  clearSelect();
  showToast(batchConsumablesMessage(logged, items.length));
}

async function saveLogEdit() {
  if (state.busy || !canEditConsumableLog(state.session) || state.sheet?.kind !== "edit-log") return;
  captureOpenForm();
  const fields = {
    date: state.sheet.date,
    item: state.sheet.item,
    direction: state.sheet.direction,
    qty: state.sheet.qty,
    jobsite: state.sheet.jobsite,
    employee: state.sheet.employee,
    notes: state.sheet.note,
  };
  const error = editLogError(fields);
  if (error) {
    state.sheet.error = error;
    render();
    return;
  }
  const payload = editLogPayload(state.sheet.entry, fields);
  const previous = state.pull;
  state.busy = true;
  state.sheet.error = "";
  const openSheet = state.sheet;
  state.sheet = null;
  if (previous) applyPull(optimisticLogEditPull(previous, payload));
  render();
  try {
    const data = await apiWrite("employeeUpdateConsumableLog", payload, state.session.token);
    if (data && data.ok === false) throw new Error(data.error || "The warehouse rejected that.");
    state.saveEpoch += 1;
    applyWriteResponse(data);
    resetAutoSync();
    showToast("✓ Updated log entry");
    if (!applyWriteSnapshot(previous, data)) await refresh();
  } catch (error) {
    if (previous) applyPull(previous);
    state.sheet = openSheet;
    if (state.sheet) state.sheet.error = error.message || "Not saved — Retry";
    state.banner = error.message || "Not saved — Retry";
  } finally {
    state.busy = false;
    render();
  }
}

let scannerStream = null;
let scannerLoop = 0;
let scannerSeq = 0;
let scannerDetector = null;
let scannerCanvas = null;
let scannerStarting = false;
let lastScanValue = "";

function cameraErrorMessage(error) {
  const name = error?.name || "";
  if (!navigator.mediaDevices?.getUserMedia) return "Camera is not available in this browser.";
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "Camera permission was denied. Allow camera access to scan QR codes.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") return "No camera was found on this device.";
  if (name === "NotReadableError" || name === "TrackStartError") return "The camera is already in use or unavailable.";
  return "Camera is unavailable. Allow camera access and try again.";
}

function stopScanner() {
  scannerSeq += 1;
  scannerStarting = false;
  if (scannerLoop) cancelAnimationFrame(scannerLoop);
  scannerLoop = 0;
  if (scannerStream) {
    scannerStream.getTracks().forEach((track) => track.stop());
    scannerStream = null;
  }
  const video = document.querySelector("#scan-video");
  if (video) video.srcObject = null;
}

function focusScanQty() {
  const input = document.querySelector("form[data-form='scan-batch'] input[data-batch-qty]");
  if (!input) return;
  input.focus();
  if (typeof input.select === "function") input.select();
}

function showScanError(message) {
  if (state.sheet?.kind === "scan") state.sheet.error = message || "";
  const el = document.querySelector("#scan-error");
  if (!el) return;
  el.hidden = !message;
  el.textContent = message || "";
}

async function detectQr(video) {
  if (typeof BarcodeDetector === "function") {
    try {
      if (!scannerDetector) scannerDetector = new BarcodeDetector({ formats: ["qr_code"] });
      const codes = await scannerDetector.detect(video);
      const value = codes?.[0]?.rawValue;
      if (value) return value;
    } catch {
      scannerDetector = null;
    }
  }
  const decode = window.jsQR;
  if (typeof decode !== "function") return "";
  const width = video.videoWidth;
  const height = video.videoHeight;
  if (!width || !height) return "";
  if (!scannerCanvas) scannerCanvas = document.createElement("canvas");
  scannerCanvas.width = width;
  scannerCanvas.height = height;
  const ctx = scannerCanvas.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(video, 0, 0, width, height);
  const image = ctx.getImageData(0, 0, width, height);
  const result = decode(image.data, width, height, { inversionAttempts: "attemptBoth" });
  return result?.data || "";
}

function handleConsumableScan(raw) {
  if (state.sheet?.kind !== "scan" || state.busy || !canScanConsumableQr(state.session)) return;
  if (raw === lastScanValue) return;
  lastScanValue = raw;
  const matched = resolveConsumableScan(state.snapshot?.consumables || [], raw);
  if (matched.kind === "group") {
    if (!matched.ok) {
      showScanError(matched.error);
      return;
    }
    stopScanner();
    state.sheet = {
      kind: "scan-size",
      group: matched.group,
      members: matched.members,
      batch: preserveScanBatch(state.sheet),
      error: "",
    };
    render();
    return;
  }
  if (!matched.ok) {
    showScanError(matched.error);
    return;
  }
  if (!state.sheet.batch) state.sheet.batch = preserveScanBatch();
  const result = addScanQueueItem(state.sheet.batch.items, matched.item);
  state.sheet.batch.items = result.queue;
  if (result.duplicate) {
    showScanError("");
    showToast(`Already in batch: ${matched.item.name}`);
    return;
  }
  if (!state.sheet.batch.quantities) state.sheet.batch.quantities = {};
  state.sheet.batch.quantities[matched.item.sheetRow] = "1";
  showScanError("");
  showToast(`✓ Added: ${matched.item.name}`);
}

async function scanFrame() {
  scannerLoop = 0;
  if (state.sheet?.kind !== "scan" || !scannerStream) return;
  const video = document.querySelector("#scan-video");
  if (video && video.readyState >= 2) {
    try {
      const raw = await detectQr(video);
      if (raw && state.sheet?.kind === "tool-scan") handleToolScan(managerCtx(), raw);
      else if (raw) handleConsumableScan(raw);
    } catch {
      /* keep scanning */
    }
  }
  if ((state.sheet?.kind === "scan" || state.sheet?.kind === "tool-scan") && scannerStream) scannerLoop = requestAnimationFrame(scanFrame);
}

async function attachScanner() {
  const video = document.querySelector("#scan-video");
  if (!video || (state.sheet?.kind !== "scan" && !(state.sheet?.kind === "tool-scan" && state.sheet.step === "scan"))) return;
  video.setAttribute("playsinline", "true");
  video.setAttribute("webkit-playsinline", "true");
  video.muted = true;
  video.playsInline = true;
  video.autoplay = true;
  if (state.sheet.cameraError) return;
  if (scannerStream) {
    if (video.srcObject !== scannerStream) video.srcObject = scannerStream;
    try { await video.play(); } catch { /* The next tap can start playback. */ }
    if (!scannerLoop) scannerLoop = requestAnimationFrame(scanFrame);
    return;
  }
  if (scannerStarting) return;
  if (!navigator.mediaDevices?.getUserMedia) {
    state.sheet.cameraError = cameraErrorMessage();
    render();
    return;
  }
  const seq = ++scannerSeq;
  scannerStarting = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: "environment" } },
    });
    if (seq !== scannerSeq || (state.sheet?.kind !== "scan" && state.sheet?.kind !== "tool-scan")) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    scannerStream = stream;
    const live = document.querySelector("#scan-video") || video;
    live.setAttribute("playsinline", "true");
    live.muted = true;
    live.playsInline = true;
    live.srcObject = stream;
    await live.play();
    scannerLoop = requestAnimationFrame(scanFrame);
  } catch (error) {
    if (seq !== scannerSeq || (state.sheet?.kind !== "scan" && state.sheet?.kind !== "tool-scan")) return;
    state.sheet.cameraError = cameraErrorMessage(error);
    const err = document.querySelector("#scan-camera-error");
    if (err) {
      err.hidden = false;
      err.textContent = state.sheet.cameraError;
    } else render();
  } finally {
    if (seq === scannerSeq) scannerStarting = false;
  }
}

async function submitScanBatch() {
  if (state.busy || !canScanConsumableQr(state.session) || state.sheet?.kind !== "scan-batch") return;
  captureOpenForm();
  const error = scanBatchError(state.sheet, state.session);
  if (error) {
    state.sheet.error = error;
    render();
    return;
  }
  const items = state.sheet.items || [];
  const payloads = scanBatchPayloads(state.sheet, managerActive(state.session) ? (state.sheet.employee || state.session.name) : state.session.name, todaySheetDate(), state.session);
  const previous = state.pull;
  const requestId = state.sheet.requestId || crypto.randomUUID();
  state.sheet.requestId = requestId;
  state.busy = true;
  state.sheet.error = "";
  state.sheet.progress = "Saving…";
  if (previous) {
    let next = previous;
    payloads.forEach((payload) => { next = optimisticConsumableLogPull(next, payload); });
    applyPull(next);
  }
  render();
  try {
    const data = await writeBatch("employeeLogConsumablesBatch", { requestId, items: payloads }, state.session.token);
    finishConsumableBatch(data, items, previous);
  } catch (error) {
    if (previous) applyPull(previous);
    if (state.sheet) {
      state.sheet.progress = "";
      state.sheet.error = error.message || "Not saved — Retry";
    }
  } finally {
    state.busy = false;
    render();
  }
}

applyTheme(localStorage.getItem("blackstar.theme"));
state.session = loadSession();
state.sinceVersion = localStorage.getItem("blackstar.version") || "";
const cached = loadCache();
if (cached) {
  try { applyPull(cached); } catch { /* ignore a stale cache */ }
}
if (state.session && !state.session.token && !state.session.managerToken) {
  const person = findRosterPerson(state.snapshot?.roster, state.session.number);
  saveSession(null);
  if (person?.active) {
    state.pending = person;
    state.creatingPin = pinStepFor(person) === "create";
    state.screen = "pin";
  } else {
    state.screen = "signin";
  }
} else if (state.session) state.screen = "app";
render();
refresh();
if (managerActive(state.session)) loadManagerRequests().then(() => render());
scheduleAutoSync();
document.addEventListener("visibilitychange", () => {
  if (document.hidden) return;
  resetAutoSync();
  refresh({ auto: true });
});
window.addEventListener("focus", () => {
  resetAutoSync();
  refresh({ auto: true });
});
document.addEventListener("pointerdown", () => { resetAutoSync(); }, { passive: true });
