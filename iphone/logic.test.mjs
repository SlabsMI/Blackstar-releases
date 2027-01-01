import assert from "node:assert/strict";
import {
  normalizeNumber,
  typedDigits,
  matchEmployee,
  findRosterPerson,
  signInError,
  mergeRoster,
  canChangeStock,
  parseSnapshot,
  visibleTools,
  isWarehouse,
  showCheckedOut,
  stockLabel,
  checkoutPayload,
  returnPayload,
  logPayload,
  envelope,
  requestFormError,
  canonicalRequestStatus,
  requestDisplayStatus,
  requestChipKind,
  requestItemTone,
  requestCountSummary,
  requestItemNote,
  orderWarehouseNote,
  isUpcoming,
  requestVisibilityDate,
  isForemanRequestVisible,
  visibleForemanRequests,
  parseCerts,
  certsUnavailable,
  rankCertLeaderboard,
  parseLeaderboard,
  crewProgressVisible,
  crewHistoryStep,
  shouldApplyRefresh,
  writeActionsEnabled,
  canEditConsumableLog,
  canSeeFullConsumableLog,
  logEmployeeMatches,
  visibleConsumableLog,
  snapshotVersion,
  isUnchangedPull,
  nextAutoSyncDelay,
  mergePartialPull,
  applyWriteSnapshot,
  batchFailureMessage,
  optimisticToolPull,
  optimisticConsumableLogPull,
  AUTO_SYNC_MS,
  AUTO_SYNC_MAX_MS,
  canScanConsumableQr,
  parseConsumableQr,
  matchConsumableQr,
  parseConsumableGroupQr,
  findConsumableQrGroup,
  matchConsumableGroupMembers,
  resolveConsumableScan,
  consumableSizeLabel,
  CONSUMABLE_QR_GROUPS,
  CONSUMABLE_QR_GROUP_ALIASES,
  CONSUMABLE_QR_SINGLES,
  CONSUMABLE_QR_GROUP_EMPTY,
  scanLogPayload,
  scanLogMode,
  scanLogDirection,
  scanLogAllowsReturn,
  scanLogJobsiteRequired,
  scanLogJobsiteValue,
  emptyScanBatch,
  scanCameraSheet,
  addScanQueueItem,
  removeScanQueueItem,
  preserveScanBatch,
  scanBatchSheet,
  scanBatchError,
  scanBatchPayloads,
  CONSUMABLE_QR_NOT_FOUND,
  pinStepFor,
  pinAction,
  sessionRole,
  batchCheckoutEligible,
  batchMineEligible,
  batchToolsMessage,
  batchConsumablesMessage,
  batchQuantitiesReady,
  holdMovedTooFar,
  HOLD_MS,
  normalizeTheme,
  localIsoDate,
  parseConsumablesLog,
  currentJobNames,
  jobsiteReport,
  costSummaryReport,
  compareMonthsReport,
  periodDateRange,
  reportNameMatches,
  TOOL_QR_GROUPS,
  findToolQrGroup,
  resolveToolScan,
  addToolToBasket,
  canonicalConsumableName,
  consumableNamesMatch,
  managerWriteBody,
  parseToolValues,
  warehouseValueReport,
  formatToolValueDate,
  toolValueKey,
  parseConsumableUsage,
  formatUsageNumber,
  suggestedReorderPoint,
  editLogPayload,
  editLogError,
  logDateInput,
  INVALID,
} from "./logic.js";

assert.equal(normalizeNumber("1"), "001");
assert.equal(normalizeNumber("12"), "012");
assert.equal(typedDigits("12a"), "12");
assert.equal(signInError(matchEmployee([], "999")), INVALID);
assert.equal(signInError(matchEmployee([{ number: "014", name: "Pat", active: false, role: "employee" }], "14")), INVALID);
assert.equal(signInError(matchEmployee([{ number: "014", name: "Pat", active: false, role: "employee" }], "14")).includes("Pat"), false);

const roster = mergeRoster(
  [[{ number: "002", name: "Aiden Gill", active: true }]].flat() && [
    { number: "002", name: "Aiden Gill", active: true, role: "employee" },
    { number: "001", name: "Andy Kreps", active: true, role: "employee" },
  ],
  [
    { number: "001", name: "Andy Kreps", active: true, pinSet: true, role: "foreman" },
    { number: "004", name: "Cody Dalenberg", active: true, pinSet: false, role: "foreman" },
    { number: "008", name: "Dylan Spedowski", active: false, pinSet: false, role: "foreman" },
  ],
);
assert.equal(roster.filter((person) => person.number === "001").length, 1);
assert.equal(matchEmployee(roster, "1").employee.role, "foreman");
assert.equal(canChangeStock(matchEmployee(roster, "001").employee), true);
assert.equal(canChangeStock(matchEmployee(roster, "002").employee), false);
assert.equal(matchEmployee(roster, "008").ok, false);
assert.equal(findRosterPerson(roster, "1").number, "001");
assert.equal(findRosterPerson(roster, "001").name, "Andy Kreps");
assert.equal(findRosterPerson(roster, "999"), null);
assert.equal(writeActionsEnabled({ role: "employee", token: "pin-session" }), false);

const snap = parseSnapshot({
  ok: true,
  employees: [["Employee Number", "Employee Name", "Active", "Notes"], ["002", "Aiden Gill", "Yes", ""]],
  foremen: [{ employeeNumber: "001", employeeName: "Andy Kreps", active: "Yes", pinSet: true, notes: "" }],
  tracker: [["Tool Name", "Tool Code", "Jobsite", "Employee", "Notes", "Date of Purchase", "Last Updated", "Serial Number", "Category"], ["Hammer", "HD1", "Warehouse", "", "", "", "", "", "Drills"]],
  consumables: [["Item", "Unit", "Received", "Out", "Returned", "Starting", "On Hand"], ["Copper Pipe", "tube", "", "", "", "", "5 tubes"]],
  currentJobs: [],
});
assert.equal(snap.roster.find((person) => person.number === "001").role, "foreman");
assert.equal(snap.tools[0].toolCode, "HD1");
assert.equal(isWarehouse(snap.tools[0]), true);
const own = { jobsite: "Grand Vin", employee: "Andy Kreps" };
const other = { jobsite: "Grand Vin", employee: "Cody Dalenberg" };
const siteOnly = { jobsite: "Grand Vin", employee: "" };
const assignedOther = { jobsite: "Assigned to Employee", employee: "Cody Dalenberg" };
assert.equal(showCheckedOut(snap.tools[0], "Andy Kreps"), false);
assert.equal(showCheckedOut(own, "Andy Kreps"), false);
assert.equal(showCheckedOut(other, "Andy Kreps"), true);
assert.equal(showCheckedOut(siteOnly, "Andy Kreps"), true);
assert.equal(showCheckedOut(assignedOther, "Andy Kreps"), true);
assert.equal(showCheckedOut({ jobsite: "Broken", employee: "" }, "Andy Kreps"), false);
const marks = (name, bits) => ({
  name,
  number: "",
  certs: ["Doors", "Cabinets", "Blocking", "Accessories", "Trim"].map((cert, index) => ({ name: cert, earned: bits[index] === "1" })),
});
const board = rankCertLeaderboard([
  marks("Seth Baglia", "11111"),
  marks("Andy Kreps", "11111"),
  marks("Doug Houseman", "10101"),
  marks("Cody Dalenberg", "00000"),
]);
assert.deepEqual(board.map((row) => row.person.name), ["Andy Kreps", "Seth Baglia", "Doug Houseman", "Cody Dalenberg"]);
assert.equal(board[0].earned, 5);
assert.equal(board.at(-1).earned, 0);
assert.equal(crewProgressVisible({ number: "001" }), true);
assert.equal(crewProgressVisible({ number: "005" }), false);
assert.equal(crewProgressVisible({ number: "5" }), false);
assert.equal(crewProgressVisible({ number: "008" }), false);
assert.equal(crewProgressVisible({ number: "004" }), false);
assert.equal(crewProgressVisible({ number: "013" }), false);
assert.equal(crewProgressVisible({ number: "13" }), false);
assert.equal(crewProgressVisible({ number: "003" }), true);
const hiddenBoard = parseLeaderboard({
  ok: true,
  people: [
    { number: "005", name: "Cameron Mouland", certs: [{ name: "Doors", earned: true }] },
    { number: "001", name: "Andy Kreps", certs: [{ name: "Doors", earned: true }] },
    { number: "008", name: "Cody Dalenberg", certs: [] },
    { number: "004", name: "Dan Ruid", certs: [] },
    { number: "013", name: "Ken Ruid", certs: [] },
    { number: "012", name: "Seth Baglia", certs: [{ name: "Trim", earned: true }] },
  ],
});
assert.deepEqual(hiddenBoard.people.map((person) => person.number), ["001", "012"]);
assert.deepEqual(rankCertLeaderboard([
  { number: "005", name: "Cameron Mouland", certs: [{ name: "Doors", earned: true }] },
  { number: "012", name: "Seth Baglia", certs: [{ name: "Trim", earned: true }] },
  { number: "013", name: "Ken Ruid", certs: [] },
]).map((row) => row.person.number), ["012"]);
assert.equal(writeActionsEnabled({ role: "manager", isManager: true, token: "manager-session" }), true);
assert.equal(envelope("employeeCerts", { employeeNumber: "001" }, "pin-session").token, "");
assert.equal(Object.prototype.hasOwnProperty.call(envelope("pull", {}, "pin-session"), "secret"), false);
assert.deepEqual(crewHistoryStep(null, "board"), { push: "board" });
assert.deepEqual(crewHistoryStep("board", "board"), { go: 0 });
assert.deepEqual(crewHistoryStep("board", "detail:007"), { push: "detail:007" });
assert.deepEqual(crewHistoryStep("detail:007", "detail:007"), { go: 0 });
assert.deepEqual(crewHistoryStep("detail:007", "detail:012"), { replace: "detail:012" });
assert.deepEqual(crewHistoryStep("detail:007", "board"), { go: -1 });
assert.deepEqual(crewHistoryStep("detail:007", "mine"), { go: -2 });
assert.deepEqual(crewHistoryStep("board", "mine"), { go: -1 });
assert.equal(shouldApplyRefresh(1, 1), true);
assert.equal(shouldApplyRefresh(1, 2), false);
assert.equal(visibleTools(snap.tools, "available", "Andy", "").length, 1);
assert.equal(stockLabel("5 tubes", "tube"), "5 tubes");
const body = envelope("employeeSaveTool", checkoutPayload(snap.tools[0], "Grand Vin", "Andy Kreps", ""), "session-token");
assert.equal(body.action, "employeeSaveTool");
assert.equal(body.session, "session-token");
assert.equal(body.payload.employee, "Andy Kreps");
assert.equal(body.payload.jobsite, "Grand Vin");
assert.equal(returnPayload(snap.tools[0]).jobsite, "Warehouse");
assert.equal(returnPayload(snap.tools[0]).employee, "");
const log = logPayload(snap.consumables[0], 2, "jobsite", "Grand Vin", "Andy Kreps", "", "12/15/2026");
assert.equal(log.direction, "Out");
assert.equal(log.employee, "Andy Kreps");
assert.equal(log.jobsite, "Grand Vin");
assert.equal(envelope("employeeLogConsumable", log, null).session, undefined);
assert.equal(requestFormError("", "2026-12-20", 1, "2026-12-15"), "Choose a jobsite or type a new one.");
assert.equal(requestFormError("Grand Vin", "2026-12-14", 1, "2026-12-15"), "Needed by must be today or a future date.");
assert.equal(requestFormError("Grand Vin", "2026-12-20", 0, "2026-12-15"), "Add at least one item.");
assert.equal(requestFormError("Grand Vin", "2026-12-20", 1, "2026-12-15"), null);

const mixedOrder = {
  id: "R-1100",
  neededBy: "2026-12-30",
  status: "Approved / Staged",
  warehouseNote: "Out of stock",
  items: [
    { name: "Hammer Drill", qty: 1, status: "Approved / Staged", warehouseNote: "" },
    { name: "Copper Pipe", qty: 4, status: "Approved / Staged", warehouseNote: "" },
    { name: "Tapcons", qty: 2, status: "Denied", warehouseNote: "Out of stock" },
  ],
};
assert.equal(canonicalRequestStatus("approved"), "Approved / Staged");
assert.equal(canonicalRequestStatus("Fulfilled"), "Approved / Staged");
assert.equal(requestDisplayStatus(mixedOrder), "Mixed");
assert.equal(requestChipKind("Mixed"), "mixed");
assert.equal(requestChipKind("Denied"), "bad");
assert.equal(requestChipKind("Approved / Staged"), "good");
assert.deepEqual(requestCountSummary(mixedOrder).map((part) => part.text), ["2 Approved", "1 Denied"]);
assert.equal(requestItemTone("Denied"), "denied");
assert.equal(requestItemTone("Approved / Staged"), "approved");
assert.equal(requestItemTone("Pending"), "pending");
assert.equal(requestItemTone("Cancelled"), "cancelled");
assert.equal(requestItemNote(mixedOrder.items[2]), "Out of stock");
assert.equal(orderWarehouseNote(mixedOrder), "");
assert.equal(orderWarehouseNote({ warehouseNote: "Call the warehouse", items: mixedOrder.items }), "Call the warehouse");
assert.equal(requestDisplayStatus({ status: "Denied", items: [{ status: "Denied" }, { status: "Denied" }] }), "Denied");
assert.equal(requestChipKind(requestDisplayStatus({ items: [{ status: "Denied" }] })), "bad");
const pendingMix = { items: [{ status: "Pending" }, { status: "Approved / Staged" }, { status: "Denied" }] };
assert.equal(requestDisplayStatus(pendingMix), "Pending");
assert.deepEqual(requestCountSummary(pendingMix).map((part) => part.text), ["1 Approved", "1 Denied", "1 Pending"]);
assert.equal(isUpcoming(mixedOrder, "2026-12-29"), true);
assert.equal(isUpcoming({ neededBy: "2026-12-30", items: [{ status: "Denied" }] }, "2026-12-29"), false);

const today = "2026-12-29";
const upcomingReq = { neededBy: "2026-12-30", items: [{ status: "Approved / Staged" }] };
const todayReq = { neededBy: "2026-12-29", items: [{ status: "Pending" }] };
const past30 = { neededBy: "2026-11-29", items: [{ status: "Denied" }] };
const past31 = { neededBy: "2026-11-28", items: [{ status: "Picked Up" }] };
const pastPending = { neededBy: "2026-10-01", items: [{ status: "Pending" }, { status: "Denied" }] };
assert.equal(isForemanRequestVisible(upcomingReq, today), true);
assert.equal(isForemanRequestVisible(todayReq, today), true);
assert.equal(isForemanRequestVisible(past30, today), true);
assert.equal(isForemanRequestVisible(past31, today), false);
assert.equal(isForemanRequestVisible(pastPending, today), true);
assert.equal(requestVisibilityDate({ neededBy: "not-a-date", updatedAt: "2026-11-29T15:04:00" }), "2026-11-29");
assert.equal(requestVisibilityDate({ neededBy: "", createdAt: "2026-11-28" }), "2026-11-28");
assert.equal(isForemanRequestVisible({ neededBy: "bogus", updatedAt: "2026-11-29T08:00:00", items: [{ status: "Denied" }] }, today), true);
assert.equal(isForemanRequestVisible({ neededBy: "13/40/2026", createdAt: "2026-11-28T08:00:00", items: [{ status: "Cancelled" }] }, today), false);
assert.equal(isForemanRequestVisible({ neededBy: "", items: [{ status: "Denied" }] }, today), true);
const visible = visibleForemanRequests([upcomingReq, past30, past31, pastPending], today);
assert.equal(visible.upcoming.length, 1);
assert.equal(visible.past.length, 2);
assert.equal(visible.hiddenPastCount, 1);
assert.equal(visible.showPastHint, true);

const certs = parseCerts({
  ok: true,
  name: "Andy Kreps",
  certs: [
    { name: "Blocking", earned: true },
    { name: "Cabinets", earned: false },
    { name: "Grab Bars", earned: true },
  ],
});
assert.equal(certs.name, "Andy Kreps");
assert.equal(certs.certs.filter((item) => item.earned).length, 2);
assert.equal(certs.certs[0].name, "Blocking");
assert.equal(parseCerts({ ok: false, error: "Unknown action: employeeCerts" }).error, "Certs not available yet");
assert.equal(certsUnavailable("Unknown action: employeeCerts"), true);
assert.equal(parseCerts({ ok: false, error: "Invalid or inactive employee number" }).error, "Invalid or inactive employee number");

const staffSnap = parseSnapshot({
  ok: true,
  staff: [
    { employeeNumber: "002", employeeName: "Aiden Gill", active: "Yes", role: "employee", isForeman: false, pinSet: false, hasPin: false },
    { employeeNumber: "007", employeeName: "Doug Houseman", active: "Yes", role: "employee", isForeman: false, pinSet: true, hasPin: true },
    { employeeNumber: "001", employeeName: "Andy Kreps", active: "Yes", role: "foreman", isForeman: true, pinSet: true, hasPin: true },
    { employeeNumber: "004", employeeName: "Cody Dalenberg", active: "Yes", role: "foreman", isForeman: true, pinSet: false, hasPin: false },
    { employeeNumber: "010", employeeName: "Morgan Hale", active: "Yes", role: "manager", isManager: true, isForeman: true, pinSet: true, hasPin: true },
    { employeeNumber: "014", employeeName: "Pat Example", active: "No", role: "employee", isForeman: false, pinSet: false, hasPin: false },
  ],
  tracker: [],
  consumables: [],
  currentJobs: [],
});
const aiden = matchEmployee(staffSnap.roster, "002").employee;
assert.equal(aiden.role, "employee");
assert.equal(aiden.isForeman, false);
assert.equal(pinStepFor(aiden), "create");
assert.equal(pinAction(true), "employeeSetPin");
assert.equal(sessionRole({ ok: true, role: "employee", isForeman: false }, "employee"), "employee");
assert.equal(writeActionsEnabled({ role: "employee", isForeman: false, token: "emp-session" }), false);

const doug = matchEmployee(staffSnap.roster, "007").employee;
assert.equal(pinStepFor(doug), "enter");
assert.equal(pinAction(false), "employeeSignIn");
assert.equal(sessionRole({ role: "employee", isForeman: false, session: "emp-session" }, doug.role), "employee");
assert.equal(canChangeStock(doug), false);
assert.equal(writeActionsEnabled({ role: sessionRole({ isForeman: false }, "employee"), token: "emp-session" }), false);

const andyStaff = matchEmployee(staffSnap.roster, "001").employee;
assert.equal(andyStaff.role, "foreman");
assert.equal(pinStepFor(andyStaff), "enter");
assert.equal(pinStepFor(matchEmployee(staffSnap.roster, "004").employee), "create");
assert.equal(sessionRole({ role: "foreman", isForeman: true }, "foreman"), "foreman");
assert.equal(canChangeStock(andyStaff), true);
assert.equal(writeActionsEnabled({ role: "foreman", isForeman: true, token: "foreman-session" }), true);
assert.equal(canEditConsumableLog({ role: "foreman", isForeman: true, token: "foreman-session" }), false);

const morgan = matchEmployee(staffSnap.roster, "010").employee;
assert.equal(morgan.role, "manager");
assert.equal(morgan.isForeman, true);
assert.equal(sessionRole({ role: "manager", isManager: true }, "manager"), "manager");
assert.equal(canChangeStock(morgan), true);
assert.equal(writeActionsEnabled({ role: "manager", isManager: true, isForeman: true, token: "manager-session" }), true);
assert.equal(canEditConsumableLog({ role: "manager", isManager: true, token: "manager-session" }), true);
assert.equal(canEditConsumableLog({ role: "manager", token: "manager-session" }), true);
assert.equal(canEditConsumableLog({ isManager: true, token: "manager-session" }), true);
assert.equal(canEditConsumableLog({ role: "manager", isManager: true }), false);
assert.equal(canEditConsumableLog({ role: "employee", isForeman: false, token: "emp-session" }), false);
assert.equal(canEditConsumableLog({ role: "foreman", isForeman: true, isManager: false, token: "foreman-session" }), false);

assert.equal(signInError(matchEmployee(staffSnap.roster, "014")), INVALID);
assert.equal(signInError(matchEmployee(staffSnap.roster, "014")).includes("Pat"), false);
assert.equal(signInError(matchEmployee(staffSnap.roster, "999")), INVALID);

const needsPin = { ok: false, needsPin: true, error: "Create a PIN first.", employeeNumber: "002" };
assert.equal(needsPin.needsPin, true);
assert.equal(needsPin.session, undefined);
assert.equal(needsPin.needsPin ? "create" : pinStepFor(aiden), "create");

assert.equal(batchCheckoutEligible({ jobsite: "Warehouse" }), true);
assert.equal(batchCheckoutEligible({ jobsite: "Broken" }), false);
assert.equal(batchMineEligible({ jobsite: "Grand Vin", employee: "Andy Kreps" }, "Andy Kreps"), true);
assert.equal(batchMineEligible({ jobsite: "Grand Vin", employee: "Cody Dalenberg" }, "Andy Kreps"), false);
assert.equal(batchToolsMessage(5, 5), "Updated 5 tools");
assert.equal(batchToolsMessage(2, 5), "Updated 2 of 5 tools");
assert.equal(batchToolsMessage(0, 5), "Not saved — Retry");
assert.equal(batchConsumablesMessage(3, 3), "Logged 3 consumables");
assert.equal(batchQuantitiesReady({ 4: "2", 8: "1.5" }, [4, 8]), true);
assert.equal(batchQuantitiesReady({ 4: "2", 8: "0" }, [4, 8]), false);
assert.equal(writeActionsEnabled({ role: "employee", token: "employee-session" }), false);
assert.equal(canEditConsumableLog({ role: "employee", token: "employee-session" }), false);
assert.equal(canEditConsumableLog({ role: "foreman", token: "foreman-session" }), false);
assert.equal(canEditConsumableLog({ role: "manager", token: "manager-session" }), true);
assert.equal(HOLD_MS, 450);
assert.equal(holdMovedTooFar(0, 0, 6, 6), false);
assert.equal(holdMovedTooFar(0, 0, 11, 0), true);

assert.equal(normalizeTheme("dark"), "dark");
assert.equal(normalizeTheme("light"), "light");
assert.equal(normalizeTheme(null), "light");
assert.equal(normalizeTheme("nope"), "light");
assert.equal(localIsoDate(new Date(2026, 11, 26, 21, 30)), "2026-12-26");
assert.equal(localIsoDate(new Date(2026, 0, 5, 0, 15)), "2026-01-05");

const logRows = parseConsumablesLog([
  ["Date", "Item", "Jobsite", "Employee", "Direction", "Qty", "Unit", "Notes"],
  ["", "", "", "", "", "", "", ""],
  ["12/18/2026", "Tapcons", "Quincy St", "Seth Baglia", "Out", "0.25", "box", "Frames"],
  ["12/28/2026", "Saw Blade", "House Framing", "Cody Dalenberg", "Out", "1.00", "each", ""],
]);
assert.equal(logRows.length, 2);
assert.equal(logRows[0].sheetRow, 4);
assert.equal(logRows[0].item, "Saw Blade");
assert.equal(logRows[1].sheetRow, 3);
assert.equal(logRows[1].qty, "0.25");
assert.equal(logDateInput("12/28/2026"), "2026-12-28");
assert.equal(editLogError({ item: "", qty: "1", direction: "Out", date: "2026-12-28" }), "Choose an item.");
assert.equal(editLogError({ item: "Tapcons", qty: "0", direction: "Out", date: "2026-12-28" }), "Enter a quantity greater than zero.");
assert.equal(editLogError({ item: "Tapcons", qty: "0.25", direction: "Out", date: "2026-12-28" }), null);
const edited = editLogPayload(logRows[1], {
  date: "2026-12-28",
  item: "Tapcons",
  jobsite: "Quincy St",
  employee: "Seth Baglia",
  direction: "Out",
  qty: "0.25",
  notes: "Frames",
});
assert.equal(edited.row, 3);
assert.equal(edited.qty, 0.25);
assert.equal(edited.expected.item, "Tapcons");
assert.equal(edited.expected.qty, 0.25);
assert.equal(edited.expected.notes, "Frames");

const screws = { sheetRow: 8, name: '1 1/4" Construction Screws', unit: "box", onHand: "4 boxes", category: "Fasteners" };
const inventory = [
  screws,
  { sheetRow: 9, name: "Tapcons", unit: "box", onHand: "2 boxes", category: "Fasteners" },
];
assert.equal(parseConsumableQr('  BLACKSTAR:CONSUMABLE:1 1/4" Construction Screws  '), '1 1/4" Construction Screws');
assert.equal(parseConsumableQr('blackstar:consumable:  Tapcons '), "Tapcons");
assert.equal(parseConsumableQr('1 1/4" Construction Screws'), '1 1/4" Construction Screws');
assert.equal(parseConsumableQr("   "), "");
assert.equal(matchConsumableQr(inventory, 'BLACKSTAR:CONSUMABLE:1 1/4" Construction Screws').item.name, '1 1/4" Construction Screws');
assert.equal(matchConsumableQr(inventory, '  blackstar:consumable:1 1/4" construction screws ').ok, true);
assert.equal(matchConsumableQr(inventory, '1 1/4" Construction Screws').item.sheetRow, 8);
assert.equal(matchConsumableQr(inventory, "TAPCONS").item.name, "Tapcons");
assert.equal(matchConsumableQr(inventory, "BLACKSTAR:CONSUMABLE:Unknown Item").ok, false);
assert.equal(matchConsumableQr(inventory, "BLACKSTAR:CONSUMABLE:Unknown Item").error, CONSUMABLE_QR_NOT_FOUND);
assert.equal(matchConsumableQr(inventory, "Missing Screws").error, "Item not found in Consumables Inventory");
assert.equal(matchConsumableQr(inventory, "").error, CONSUMABLE_QR_NOT_FOUND);
assert.equal(matchConsumableQr(inventory, "BLACKSTAR:TOOL:Tapcons").ok, false);
assert.equal(CONSUMABLE_QR_GROUPS.length, 24);
assert.equal(CONSUMABLE_QR_SINGLES.length, 33);
assert.equal(CONSUMABLE_QR_GROUPS.some((group) => group.name === "Galvanized Framing Nails"), false);
assert.equal(CONSUMABLE_QR_GROUPS.some((group) => group.name === "Self-Drilling Screws"), false);
assert.equal(CONSUMABLE_QR_GROUP_ALIASES.length, 2);
assert.deepEqual(findConsumableQrGroup("Framing Nails").members, ["2 3/8\" Framing Nails", "3\" Framing Nails", "2\" Framing Nails, Galvanized", "2 3/8\" Framing Nails, Galvanized", "3\" Framing Nails, Galvanized"]);
assert.equal(findConsumableQrGroup("Ramset Nails").members.includes('3/4" TrakFast Pin Nails'), true);
assert.deepEqual(findConsumableQrGroup("Kick Plate Screws").members, ["Kick Plate Wood Screws", "Kick Plate Metal Screws (#6-20x1/2)"]);
assert.deepEqual(findConsumableQrGroup("Galvanized Framing Nails").members, ["2\" Framing Nails, Galvanized", "2 3/8\" Framing Nails, Galvanized", "3\" Framing Nails, Galvanized"]);
assert.deepEqual(findConsumableQrGroup("Self-Drilling Screws").members, ["1 1/4\" Self-Drilling Screws", "1 5/8\" Self-Drilling Screws", "1 7/8\" Self-Drilling Screws"]);
assert.equal(findConsumableQrGroup("Jig Saw Blades").members.length, 6);
assert.equal(findConsumableQrGroup("Wood Jig Saw Blades"), null);
assert.equal(findConsumableQrGroup("Metal Jig Saw Blades"), null);
assert.equal(parseConsumableGroupQr('  BLACKSTAR:CONSUMABLE-GROUP:18ga Nails  '), "18ga Nails");
assert.equal(parseConsumableGroupQr("blackstar:consumable-group:  Jig Saw Blades "), "Jig Saw Blades");
assert.equal(parseConsumableGroupQr('BLACKSTAR:CONSUMABLE:1 1/4" Construction Screws'), "");
assert.equal(parseConsumableQr("BLACKSTAR:CONSUMABLE-GROUP:18ga Nails"), "BLACKSTAR:CONSUMABLE-GROUP:18ga Nails");
const nailInventory = [
  { sheetRow: 21, name: '3/4" 18ga Nails', unit: "box", onHand: "3 boxes" },
  { sheetRow: 22, name: '1 1/4" 18ga Nails', unit: "box", onHand: "5 boxes" },
  { sheetRow: 23, name: '2" 18ga Nails', unit: "box", onHand: "1 box" },
  { sheetRow: 24, name: "Clean For Wood Jig Saw Blades", unit: "each", onHand: "8" },
  { sheetRow: 25, name: "Thin Metal Jig Saw Blades", unit: "each", onHand: "4" },
];
const nailsGroup = resolveConsumableScan(nailInventory, "BLACKSTAR:CONSUMABLE-GROUP:18ga Nails");
assert.equal(nailsGroup.ok, true);
assert.equal(nailsGroup.kind, "group");
assert.deepEqual(nailsGroup.members.map((item) => item.name), ['3/4" 18ga Nails', '1 1/4" 18ga Nails', '2" 18ga Nails']);
assert.equal(nailsGroup.members.some((item) => item.name === '1 1/2" 18ga Nails'), false);
assert.equal(consumableSizeLabel('1 1/4" 18ga Nails', "18ga Nails"), '1 1/4"');
assert.equal(consumableSizeLabel("Clean For Wood Jig Saw Blades", "Jig Saw Blades"), "Clean For Wood");
const jigGroup = resolveConsumableScan(nailInventory, "blackstar:consumable-group:jig saw blades");
assert.equal(jigGroup.members.length, 2);
assert.equal(resolveConsumableScan(nailInventory, "BLACKSTAR:CONSUMABLE-GROUP:Ramset Nails").error, CONSUMABLE_QR_GROUP_EMPTY);
assert.equal(resolveConsumableScan(nailInventory, "BLACKSTAR:CONSUMABLE-GROUP:Unknown Family").ok, false);
assert.equal(resolveConsumableScan(inventory, 'BLACKSTAR:CONSUMABLE:1 1/4" Construction Screws').kind, "item");
assert.equal(resolveConsumableScan(inventory, '1 1/4" Construction Screws').item.name, '1 1/4" Construction Screws');
assert.equal(matchConsumableGroupMembers(nailInventory, findConsumableQrGroup("18ga Nails")).length, 3);
const regroupedInventory = [
  { sheetRow: 31, name: '2 3/8" Framing Nails', unit: "box", onHand: "2 boxes" },
  { sheetRow: 32, name: '2" Framing Nails, Galvanized', unit: "box", onHand: "1 box" },
  { sheetRow: 33, name: '3/4" TrakFast Pin Nails', unit: "box", onHand: "4 boxes" },
  { sheetRow: 34, name: "Kick Plate Wood Screws", unit: "box", onHand: "3 boxes" },
  { sheetRow: 35, name: "Kick Plate Metal Screws (#6-20x1/2)", unit: "box", onHand: "2 boxes" },
  { sheetRow: 36, name: '1 1/4" Self-Drilling Screws', unit: "box", onHand: "6 boxes" },
  { sheetRow: 37, name: '1 5/8" Self-Drilling Screws', unit: "box", onHand: "5 boxes" },
];
assert.deepEqual(resolveConsumableScan(regroupedInventory, "BLACKSTAR:CONSUMABLE-GROUP:Framing Nails").members.map((item) => item.name), ['2 3/8" Framing Nails', '2" Framing Nails, Galvanized']);
assert.deepEqual(resolveConsumableScan(regroupedInventory, "BLACKSTAR:CONSUMABLE-GROUP:Ramset Nails").members.map((item) => item.name), ['3/4" TrakFast Pin Nails']);
assert.deepEqual(resolveConsumableScan(regroupedInventory, "BLACKSTAR:CONSUMABLE-GROUP:Kick Plate Screws").members.map((item) => item.name), ["Kick Plate Wood Screws", "Kick Plate Metal Screws (#6-20x1/2)"]);
assert.deepEqual(resolveConsumableScan(regroupedInventory, "BLACKSTAR:CONSUMABLE-GROUP:Galvanized Framing Nails").members.map((item) => item.name), ['2" Framing Nails, Galvanized']);
assert.deepEqual(resolveConsumableScan(regroupedInventory, "BLACKSTAR:CONSUMABLE-GROUP:Self-Drilling Screws").members.map((item) => item.name), ['1 1/4" Self-Drilling Screws', '1 5/8" Self-Drilling Screws']);
assert.equal(resolveConsumableScan(regroupedInventory, 'BLACKSTAR:CONSUMABLE:1 1/4" Self-Drilling Screws').item.name, '1 1/4" Self-Drilling Screws');
assert.equal(parseConsumableGroupQr("BLACKSTAR:CONSUMABLE-GROUP:Miter/Table Saw Blades"), "Miter/Table Saw Blades");
assert.equal(findConsumableQrGroup("Miter/Table Saw Blades").name, "Miter/Table Saw Blades");
assert.equal(findConsumableQrGroup("Circular Saw Blades").members.length, 2);
assert.equal(findConsumableQrGroup("Hammer Drill Bits").members.includes('1/8" Drill Bit'), false);
assert.equal(findConsumableQrGroup("Drill Bits").members.includes('3/16" x 6" SDS Bit'), false);
assert.equal(findConsumableQrGroup("Drill Bits").members.length, 17);
assert.equal(findConsumableQrGroup("Drill Bits").members.some((name) => name.includes("Long Drill Bit")), false);
const stickerInventory = [
  ...CONSUMABLE_QR_GROUPS.flatMap((group) => group.members),
  ...CONSUMABLE_QR_GROUP_ALIASES.flatMap((group) => group.members),
  ...CONSUMABLE_QR_SINGLES.map((item) => item.name),
].map((name, index) => ({ sheetRow: index + 1, name, unit: "each", onHand: "1" }));
const stickerPayloads = [
  ...CONSUMABLE_QR_GROUPS.map((group) => `BLACKSTAR:CONSUMABLE-GROUP:${group.name}`),
  ...CONSUMABLE_QR_SINGLES.map((item) => item.payload),
];
assert.equal(stickerPayloads.length, 57);
assert.equal(parseConsumableGroupQr("BLACKSTAR:CONSUMABLE-GROUP:Phillips/Torx Bits"), "Phillips/Torx Bits");
assert.deepEqual(findConsumableQrGroup("Phillips/Torx Bits").members, ["Phillips #2 Screwdriver Bit", "Phillips #3 Screwdriver Bit", "T-10 Screwdriver Bit", "T-15 Screwdriver Bit", "T-20 Screwdriver Bit", "T-25 Screwdriver Bit"]);
assert.deepEqual(
  resolveConsumableScan(stickerInventory, "BLACKSTAR:CONSUMABLE-GROUP:Phillips/Torx Bits").members.map((item) => consumableSizeLabel(item.name, "Phillips/Torx Bits")),
  ["Phillips #2 Screwdriver Bit", "Phillips #3 Screwdriver Bit", "T-10 Screwdriver Bit", "T-15 Screwdriver Bit", "T-20 Screwdriver Bit", "T-25 Screwdriver Bit"],
);
stickerPayloads.forEach((payload) => {
  const resolved = resolveConsumableScan(stickerInventory, payload);
  assert.equal(resolved.ok, true, payload);
  if (resolved.kind === "group") {
    assert.equal(resolved.members.length > 0, true, payload);
    const labels = resolved.members.map((item) => consumableSizeLabel(item.name, resolved.group.name));
    assert.equal(new Set(labels).size, labels.length, payload);
    labels.forEach((label) => assert.equal(Boolean(label), true, payload));
  } else {
    assert.equal(resolved.item.name.length > 0, true, payload);
  }
});
assert.deepEqual(resolveConsumableScan(stickerInventory, "BLACKSTAR:CONSUMABLE-GROUP:Hammer Drill Bits").members.map((item) => item.name), ['3/16" x 6" SDS Bit', '1/4" x 6" SDS Bit']);
assert.equal(consumableSizeLabel('3/16" x 6" SDS Bit', "Hammer Drill Bits"), '3/16" x 6" SDS Bit');
assert.equal(consumableSizeLabel('3/4" Drill Bit', "Drill Bits"), '3/4" Drill Bit');
assert.equal(resolveConsumableScan(stickerInventory, "BLACKSTAR:CONSUMABLE-GROUP:Drill Bits").members.length, 17);
assert.equal(consumableSizeLabel('3/16" Snap Toggles', "Snap Toggles"), '3/16"');
assert.equal(resolveConsumableScan(stickerInventory, 'BLACKSTAR:CONSUMABLE:1" Lead Pins').item.name, '1" Lead Pins');
assert.equal(scanLogPayload(resolveConsumableScan(stickerInventory, 'BLACKSTAR:CONSUMABLE:1" Lead Pins').item, 1, "out", "Quincy St", "Andy Kreps", "", "12/30/2026", { role: "foreman", isForeman: true, token: "foreman-session" }).item, '1" Lead Pins');

assert.equal(canScanConsumableQr({ role: "manager", isManager: true, token: "manager-session" }), true);
assert.equal(canScanConsumableQr({ role: "foreman", isForeman: true, token: "foreman-session" }), true);
assert.equal(canScanConsumableQr({ role: "employee", isForeman: false, token: "emp-session" }), false);
assert.equal(canScanConsumableQr({ role: "manager", isManager: true }), false);
assert.equal(canScanConsumableQr({ role: "foreman", isForeman: true }), false);
assert.equal(writeActionsEnabled({ role: "foreman", isForeman: true, token: "foreman-session" }), true);
assert.equal(canEditConsumableLog({ role: "foreman", isForeman: true, token: "foreman-session" }), false);
assert.equal(canEditConsumableLog({ role: "employee", token: "employee-session" }), false);
assert.equal(canEditConsumableLog({ role: "manager", token: "manager-session" }), true);

const foremanSession = { role: "foreman", isForeman: true, token: "foreman-session" };
const managerSession = { role: "manager", isManager: true, token: "manager-session" };
assert.equal(scanLogAllowsReturn(foremanSession), false);
assert.equal(scanLogAllowsReturn(managerSession), true);
assert.equal(scanLogMode("out", foremanSession), "out");
assert.equal(scanLogMode("in", foremanSession), "in");
assert.equal(scanLogMode("return", foremanSession), "out");
assert.equal(scanLogMode("return", managerSession), "return");
assert.equal(scanLogMode("", foremanSession), "out");
assert.equal(scanLogMode("", managerSession), "in");
assert.equal(scanLogMode("in", managerSession), "in");
assert.equal(scanLogMode("out", managerSession), "out");
assert.equal(scanLogDirection("in", foremanSession), "Received");
assert.equal(scanLogDirection("out", foremanSession), "Out");
assert.equal(scanLogDirection("return", managerSession), "Returned");
assert.equal(scanLogDirection("return", foremanSession), "Out");
assert.equal(scanLogDirection("", foremanSession), "Out");
assert.equal(scanLogDirection("", managerSession), "Received");
assert.equal(scanLogJobsiteRequired("out", foremanSession), true);
assert.equal(scanLogJobsiteRequired("in", foremanSession), false);
assert.equal(scanLogJobsiteRequired("", foremanSession), true);
assert.equal(scanLogJobsiteRequired("", managerSession), false);
assert.equal(scanLogJobsiteRequired("return", managerSession), false);
assert.equal(scanLogJobsiteValue({ jobsite: "Quincy St", custom: "" }), "Quincy St");
assert.equal(scanLogJobsiteValue({ jobsite: "Quincy St", custom: "House Framing" }), "House Framing");
const foremanCheckIn = scanLogPayload(screws, 3, "in", "Quincy St", "Andy Kreps", "Restock", "12/28/2026", foremanSession);
assert.equal(foremanCheckIn.direction, "Received");
assert.equal(foremanCheckIn.jobsite, "Quincy St");
assert.equal(foremanCheckIn.notes, "Unit: boxes · Restock");
assert.equal(foremanCheckIn.employee, "Andy Kreps");
const foremanCheckInBlank = scanLogPayload(screws, 2, "in", "", "Andy Kreps", "", "12/28/2026", foremanSession);
assert.equal(foremanCheckInBlank.direction, "Received");
assert.equal(foremanCheckInBlank.jobsite, "");
assert.equal(foremanCheckInBlank.notes, "Unit: boxes");
const foremanCheckOut = scanLogPayload(screws, 1, "out", "Quincy St", "Andy Kreps", "Frames", "12/28/2026", foremanSession);
assert.equal(foremanCheckOut.direction, "Out");
assert.equal(foremanCheckOut.jobsite, "Quincy St");
assert.equal(foremanCheckOut.notes, "Unit: boxes · Frames");
assert.equal(envelope("employeeLogConsumable", foremanCheckOut, "foreman-session").action, "employeeLogConsumable");
const managerCheckIn = scanLogPayload(screws, 4, "in", "House Framing", "Morgan Hale", "Shelf A", "12/28/2026", managerSession);
assert.equal(managerCheckIn.direction, "Received");
assert.equal(managerCheckIn.jobsite, "House Framing");
assert.equal(managerCheckIn.notes, "Unit: boxes · Shelf A");
const managerCheckOut = scanLogPayload(screws, 1, "out", "Quincy St", "Morgan Hale", "Frames", "12/28/2026", managerSession);
assert.equal(managerCheckOut.direction, "Out");
assert.equal(managerCheckOut.jobsite, "Quincy St");
assert.equal(managerCheckOut.notes.includes("Frames"), true);
const managerReturn = scanLogPayload(screws, 2, "return", "", "Morgan Hale", "Returned extras", "12/28/2026", managerSession);
assert.equal(managerReturn.direction, "Returned");
assert.equal(managerReturn.jobsite, "");
assert.equal(managerReturn.notes, "Unit: boxes · Returned extras");
assert.equal(envelope("employeeLogConsumable", managerReturn, "manager-session").payload.direction, "Returned");
const managerReturnSite = scanLogPayload(screws, 1, "return", "Quincy St", "Morgan Hale", "Leftover", "12/28/2026", managerSession);
assert.equal(managerReturnSite.direction, "Returned");
assert.equal(managerReturnSite.jobsite, "Quincy St");

const tapcons = { sheetRow: 9, name: "Tapcons", unit: "box", onHand: "2 boxes", category: "Fasteners" };
let queue = [];
const firstAdd = addScanQueueItem(queue, screws);
assert.equal(firstAdd.added, true);
assert.equal(firstAdd.duplicate, false);
assert.equal(firstAdd.queue.length, 1);
queue = firstAdd.queue;
const secondAdd = addScanQueueItem(queue, tapcons);
assert.equal(secondAdd.added, true);
assert.equal(secondAdd.queue.length, 2);
queue = secondAdd.queue;
const duplicateAdd = addScanQueueItem(queue, { ...screws, name: '1 1/4" Construction Screws' });
assert.equal(duplicateAdd.added, false);
assert.equal(duplicateAdd.duplicate, true);
assert.equal(duplicateAdd.queue.length, 2);
const caseDuplicate = addScanQueueItem(queue, { sheetRow: 99, name: "tapcons", unit: "box" });
assert.equal(caseDuplicate.duplicate, true);
queue = removeScanQueueItem(queue, 8);
assert.equal(queue.length, 1);
assert.equal(queue[0].name, "Tapcons");
queue = addScanQueueItem(queue, screws).queue;
assert.equal(queue.length, 2);

const cameraSheet = scanCameraSheet({ items: queue, quantities: { 8: "3", 9: "2" }, mode: "out", jobsite: "Quincy St", custom: "", note: "Frames" });
assert.equal(cameraSheet.kind, "scan");
assert.equal(cameraSheet.batch.items.length, 2);
const preserved = preserveScanBatch(cameraSheet);
assert.equal(preserved.mode, "out");
assert.equal(preserved.jobsite, "Quincy St");
assert.equal(preserved.note, "Frames");
assert.equal(preserved.quantities[8], "3");
assert.equal(preserved.quantities[9], "2");
const review = scanBatchSheet(preserved);
assert.equal(review.kind, "scan-batch");
assert.equal(review.items.length, 2);
assert.equal(review.mode, "out");
assert.equal(review.focusQty, true);
const scanMore = preserveScanBatch({ ...review, quantities: { 8: "4", 9: "1" }, mode: "in", jobsite: "", custom: "", note: "Restock" });
assert.equal(scanMore.items.length, 2);
assert.equal(scanMore.quantities[8], "4");
assert.equal(scanMore.mode, "in");
assert.equal(scanMore.note, "Restock");
assert.equal(scanCameraSheet(scanMore).batch.items[0].name, "Tapcons");

assert.equal(canScanConsumableQr({ role: "employee", isForeman: false, token: "emp-session" }), false);
assert.equal(scanBatchError({ items: [], quantities: {}, mode: "in" }, foremanSession), "Scan at least one item.");
assert.equal(scanBatchError({ items: queue, quantities: { 8: "0", 9: "1" }, mode: "in" }, foremanSession), "Enter a quantity greater than zero for each item.");
assert.equal(scanBatchError({ items: queue, quantities: { 8: "2", 9: "1" }, mode: "in", jobsite: "", custom: "" }, foremanSession), null);
assert.equal(scanBatchError({ items: queue, quantities: { 8: "2", 9: "1" }, mode: "out", jobsite: "", custom: "" }, foremanSession), "Choose a jobsite or type a new one.");
assert.equal(scanBatchError({ items: queue, quantities: { 8: "2", 9: "1" }, mode: "out", jobsite: "Quincy St" }, foremanSession), null);
assert.equal(scanBatchError({ items: queue, quantities: { 8: "2", 9: "1" }, mode: "return", jobsite: "", custom: "" }, managerSession), null);
assert.equal(scanLogMode("return", foremanSession), "out");
assert.equal(scanLogAllowsReturn(foremanSession), false);
assert.equal(scanLogAllowsReturn(managerSession), true);

const foremanBatchIn = scanBatchPayloads({ items: queue, quantities: { 8: "2", 9: "1" }, mode: "in", jobsite: "Quincy St", custom: "", note: "Restock" }, "Andy Kreps", "12/28/2026", foremanSession);
assert.equal(foremanBatchIn.length, 2);
assert.equal(foremanBatchIn[0].direction, "Received");
assert.equal(foremanBatchIn[0].item, "Tapcons");
assert.equal(foremanBatchIn[1].direction, "Received");
assert.equal(foremanBatchIn[1].jobsite, "Quincy St");
assert.equal(foremanBatchIn[1].notes, "Unit: boxes · Restock");
const foremanBatchOut = scanBatchPayloads({ items: queue, quantities: { 8: "2", 9: "1" }, mode: "out", jobsite: "", custom: "House Framing", note: "Frames" }, "Andy Kreps", "12/28/2026", foremanSession);
assert.equal(foremanBatchOut[0].direction, "Out");
assert.equal(foremanBatchOut[0].jobsite, "House Framing");
assert.equal(foremanBatchOut[1].notes, "Unit: boxes · Frames");
const managerBatchReturn = scanBatchPayloads({ items: queue, quantities: { 8: "2", 9: "1" }, mode: "return", jobsite: "", custom: "", note: "Leftover" }, "Morgan Hale", "12/28/2026", managerSession);
assert.equal(managerBatchReturn[0].direction, "Returned");
assert.equal(managerBatchReturn[1].direction, "Returned");
assert.equal(managerBatchReturn[0].jobsite, "");
assert.equal(managerBatchReturn[0].notes, "Unit: boxes · Leftover");
assert.equal(envelope("employeeLogConsumable", managerBatchReturn[0], "manager-session").action, "employeeLogConsumable");
const managerBatchOut = scanBatchPayloads({ items: queue, quantities: { 8: "2", 9: "1" }, mode: "out", jobsite: "Quincy St", note: "" }, "Morgan Hale", "12/28/2026", managerSession);
assert.equal(managerBatchOut[0].direction, "Out");
assert.equal(managerBatchOut[0].jobsite, "Quincy St");
assert.equal(emptyScanBatch().items.length, 0);
assert.equal(emptyScanBatch().mode, "");
assert.equal(preserveScanBatch(scanCameraSheet()).mode, "");
assert.equal(scanBatchSheet(emptyScanBatch()).mode, "");
assert.equal(scanLogMode(scanBatchSheet(emptyScanBatch()).mode, foremanSession), "out");
assert.equal(scanLogMode(scanBatchSheet(emptyScanBatch()).mode, managerSession), "in");
assert.equal(scanBatchError({ items: queue, quantities: { 8: "2", 9: "1" }, mode: "", jobsite: "", custom: "" }, foremanSession), "Choose a jobsite or type a new one.");
assert.equal(scanBatchError({ items: queue, quantities: { 8: "2", 9: "1" }, mode: "", jobsite: "", custom: "" }, managerSession), null);

const andySession = { name: "Andy Kreps", number: "001", role: "foreman", isManager: false };
const managerLogSession = { name: "Cameron Mouland", number: "003", role: "manager", isManager: true };
assert.equal(canSeeFullConsumableLog(managerLogSession), true);
assert.equal(canSeeFullConsumableLog(andySession), false);
assert.equal(logEmployeeMatches("Andy Kreps", andySession), true);
assert.equal(logEmployeeMatches("  andy   kreps ", andySession), true);
assert.equal(logEmployeeMatches("ANDY KREPS", andySession), true);
assert.equal(logEmployeeMatches("001", andySession), true);
assert.equal(logEmployeeMatches("#001", andySession), true);
assert.equal(logEmployeeMatches("1", andySession), true);
assert.equal(logEmployeeMatches("Andy Kreps · #001", andySession), true);
assert.equal(logEmployeeMatches("Cameron Mouland", andySession), false);
assert.equal(logEmployeeMatches("003", andySession), false);
const employeeLogRows = [
  { item: "Tapcons", employee: "Andy Kreps", jobsite: "Quincy St", direction: "Out", notes: "Frames", date: "12/29/2026" },
  { item: "Nails", employee: "Cameron Mouland", jobsite: "", direction: "Received", notes: "", date: "12/28/2026" },
  { item: "Screws", employee: "#001", jobsite: "House Framing", direction: "Out", notes: "", date: "12/27/2026" },
];
assert.equal(visibleConsumableLog(employeeLogRows, managerLogSession, "").length, 3);
assert.deepEqual(visibleConsumableLog(employeeLogRows, andySession, "").map((row) => row.item), ["Tapcons", "Screws"]);
assert.deepEqual(visibleConsumableLog(employeeLogRows, andySession, "tapcons").map((row) => row.item), ["Tapcons"]);
assert.equal(visibleConsumableLog(employeeLogRows, andySession, "nails").length, 0);
assert.equal(visibleConsumableLog(employeeLogRows, andySession, "cameron").length, 0);

assert.equal(snapshotVersion({ dataVersion: "9", version: "8" }), "9");
assert.equal(snapshotVersion({ version: "8" }), "8");
assert.equal(isUnchangedPull({ ok: true, unchanged: true, version: "8" }), true);
assert.equal(isUnchangedPull({ ok: true, tracker: [] }), false);
assert.equal(nextAutoSyncDelay(AUTO_SYNC_MS, false), AUTO_SYNC_MS);
assert.equal(nextAutoSyncDelay(AUTO_SYNC_MS, true), AUTO_SYNC_MS * 2);
assert.equal(nextAutoSyncDelay(AUTO_SYNC_MAX_MS, true), AUTO_SYNC_MAX_MS);
const merged = mergePartialPull(
  { ok: true, tracker: [["old"]], consumables: [["keep"]], staff: [{ employeeNumber: "001" }], employees: [["dir"]], syncedAt: "old" },
  { partial: true, changedSections: ["tools"], tracker: [["new"]], syncedAt: "new", dataVersion: "22", version: "22" },
);
assert.deepEqual(merged.tracker, [["new"]]);
assert.deepEqual(merged.consumables, [["keep"]]);
assert.deepEqual(merged.staff, [{ employeeNumber: "001" }]);
assert.deepEqual(merged.employees, [["dir"]]);
assert.equal(merged.syncedAt, "new");
assert.equal(merged.dataVersion, "22");
assert.equal(applyWriteSnapshot({ tracker: [["old"]] }, { ok: true, partial: true, changedSections: ["tools"], tracker: [["saved"]] }).tracker[0][0], "saved");
assert.equal(batchFailureMessage({ results: [{ index: 1, ok: false, item: "Tapcons", error: "Missing" }] }), "Tapcons: Missing");
assert.equal(optimisticToolPull({ tracker: [["Tool", "T1", "Warehouse", "", ""]] }, { sheetRow: 1, jobsite: "Quincy St", employee: "Andy Kreps", notes: "Frames" }).tracker[0][2], "Quincy St");
assert.equal(optimisticConsumableLogPull({ consumablesLog: [] }, { date: "12/31/2026", item: "Tapcons", jobsite: "Quincy St", employee: "Andy Kreps", direction: "Out", qty: "1", notes: "Unit: box" }).consumablesLog.length, 1);
assert.equal(envelope("employeeSaveTool", {}, "foreman-session").token, "");

const reportSnap = parseSnapshot({
  ok: true,
  staff: [],
  currentJobs: [
    ["Current Jobs"],
    ["Item", "Muskegon Midtown", "Quincy St", "Total"],
    ["Total Cost", "$10.00", "$4.00", "$14.00"],
  ],
  completedJobs: [["Jobsite", "Total Cost"], ["Grand Vin", "$0.00"]],
  consumables: [
    ["Item", "Unit", "", "", "", "", "On Hand", "", "", "Price per Unit"],
    ["FASTENERS", "", "", "", "", "", "", "", "", ""],
    ["Tapcons", "", "", "", "", "", "", "", "", ""],
    ['1/4 x 1 3/4" Tapcons', "box", "", "", "", "", "2", "", "", "$55.00"],
  ],
  consumablesLog: [
    ["Date", "Item", "Jobsite", "Employee", "Direction", "Qty", "Unit", "Notes", "Line Cost"],
    ["", "", "", "", "", "", "", "", ""],
    ["12/29/2026", '1/4 x 1 3/4" Tapcons', "Muskegon Midtown", "Andy Kreps", "Out", "1", "box", "", "$55.00"],
    ["12/02/2026", '1/4 x 1 3/4" Tapcons', "Quincy St", "", "Returned", "1", "box", "", ""],
    ["12/30/2026", "Cedar Shims", "Grand Vin", "Mark Van Schagen", "Out", "2", "bundles", "", ""],
  ],
  costSummary: [
    ["Grand Total Net Cost", "$59.00", "", "Logged Entries Missing Price", "1"],
    ["Jobsite", "Net Cost", "", "Employee", "Net Cost"],
    ["Muskegon Midtown", "$55.00", "", "Andy Kreps", "$55.00"],
    ["Quincy St", "$4.00", "", "(Unassigned)", "$4.00"],
    ["Grand Vin", "$0.00", "", "Mark Van Schagen", "$0.00"],
  ],
  tracker: [["Tool Name", "Tool Code", "Jobsite", "Employee"], ["Saw", "S1", "Quincy St", "Andy Kreps"]],
});
assert.equal(reportSnap.consumablesLog.find((row) => row.jobsite === "Muskegon Midtown").lineCost, "$55.00");
assert.equal(reportSnap.consumables.find((row) => row.name === '1/4 x 1 3/4" Tapcons').price, "$55.00");
assert.deepEqual(currentJobNames(reportSnap.currentJobs), ["Muskegon Midtown", "Quincy St"]);
const activeReport = jobsiteReport(reportSnap, { today: "2026-12-31" });
assert.equal(activeReport.activeCount, 2);
assert.equal(activeReport.jobs.find((job) => job.name === "Quincy St").toolsOnSite, 1);
assert.equal(activeReport.jobs.find((job) => job.name === "Quincy St").total, -55);
assert.equal(activeReport.jobs.find((job) => job.name === "Muskegon Midtown").december, 55);
const costs = costSummaryReport(reportSnap, { today: "2026-12-31" });
assert.equal(costs.groups.find((group) => group.status === "Active").rows.some((row) => row.name === "Quincy St"), true);
assert.equal(costs.groups.find((group) => group.status === "Completed").rows.some((row) => row.name === "Grand Vin"), true);
assert.equal(costs.employees.some((row) => row.name === "No employee recorded"), true);
assert.equal(costs.employees.some((row) => row.name === "(Unassigned)"), false);
assert.equal(reportNameMatches("Muskegon Midtown", "mus"), true);
assert.equal(reportNameMatches("Andy Kreps", "MUS"), false);
assert.equal(reportNameMatches("Mark Van Schagen", "van"), true);
assert.equal(reportNameMatches("Quincy St", ""), true);

assert.deepEqual(periodDateRange("week", "2026-12-31", 0), { type: "week", start: "2026-12-27", end: "2027-01-02", label: "Dec 27, 2026 – Jan 2, 2027" });
assert.equal(periodDateRange("week", "2026-12-27", 0).start, "2026-12-27");
assert.equal(periodDateRange("week", "2027-01-02", 0).end, "2027-01-02");
assert.equal(periodDateRange("week", "2026-12-31", -1).start, "2026-12-20");
assert.equal(periodDateRange("week", "2026-12-31", 1).start, "2027-01-03");
assert.deepEqual(periodDateRange("month", "2026-12-31", 0), { type: "month", start: "2026-12-01", end: "2026-12-31", label: "December 2026" });
assert.equal(periodDateRange("month", "2026-01-15", -1).label, "December 2025");
assert.deepEqual(periodDateRange("quarter", "2026-12-31", 0), { type: "quarter", start: "2026-10-01", end: "2026-12-31", label: "Q4 2026" });
assert.equal(periodDateRange("quarter", "2026-01-02", -1).label, "Q4 2025");
assert.deepEqual(periodDateRange("year", "2026-12-31", 0), { type: "year", start: "2026-01-01", end: "2026-12-31", label: "2026" });
assert.equal(periodDateRange("all", "2026-12-31", 0).label, "All time");

const periodSnap = parseSnapshot({
  ok: true,
  staff: [],
  currentJobs: [
    ["Current Jobs"],
    ["Item", "Muskegon Midtown", "Quincy St", "Total"],
  ],
  completedJobs: [["Jobsite", "Total Cost"], ["Grand Vin", "$0.00"]],
  consumables: [
    ["Item", "Unit", "", "", "", "", "On Hand", "", "", "Price per Unit"],
    ["FASTENERS", "", "", "", "", "", "", "", "", ""],
    ["Tapcons", "", "", "", "", "", "", "", "", ""],
    ['1/4 x 1 3/4" Tapcons', "box", "", "", "", "", "2", "", "", "$55.00"],
  ],
  consumablesLog: [
    ["Date", "Item", "Jobsite", "Employee", "Direction", "Qty", "Unit", "Notes", "Line Cost"],
    ["", "", "", "", "", "", "", "", ""],
    ["11/15/2026", '1/4 x 1 3/4" Tapcons', "Muskegon Midtown", "Andy Kreps", "Out", "1", "box", "", "$13.20"],
    ["12/29/2026", '1/4 x 1 3/4" Tapcons', "Muskegon Midtown", "Andy Kreps", "Out", "1", "box", "", "$55.00"],
    ["12/02/2026", '1/4 x 1 3/4" Tapcons', "Quincy St", "", "Returned", "1", "box", "", ""],
    ["12/30/2026", "Cedar Shims", "Grand Vin", "Mark Van Schagen", "Out", "2", "bundles", "", ""],
    ["12/30/2026", "Cedar Shims", "Grand Vin", "Mark Van Schagen", "Received", "2", "bundles", "", "$9.00"],
  ],
  costSummary: [
    ["Grand Total Net Cost", "$13.20", "", "Logged Entries Missing Price", "1"],
    ["Jobsite", "Net Cost", "", "Employee", "Net Cost"],
    ["Muskegon Midtown", "$68.20", "", "Andy Kreps", "$68.20"],
  ],
});
const allTime = costSummaryReport(periodSnap, { today: "2026-12-31" });
assert.equal(allTime.grand, 13.2);
assert.equal(allTime.periodLabel, "All time");
const december = costSummaryReport(periodSnap, { today: "2026-12-31", periodType: "month", periodOffset: 0 });
assert.equal(december.periodLabel, "December 2026");
assert.equal(december.grand, 0);
assert.equal(december.groups.find((group) => group.status === "Active").rows.find((row) => row.name === "Quincy St").total, -55);
assert.equal(december.employees.find((row) => row.name === "No employee recorded").share, 0);
const november = costSummaryReport(periodSnap, { today: "2026-12-31", periodType: "month", periodOffset: -1 });
assert.equal(november.grand, 13.2);
assert.equal(november.groups.find((group) => group.status === "Active").subtotal, 13.2);
assert.equal(Math.round(november.employees[0].share * 100), 100);
const week = costSummaryReport(periodSnap, { today: "2026-12-31", periodType: "week", periodOffset: 0 });
assert.equal(week.periodStart, "2026-12-27");
assert.equal(week.periodEnd, "2027-01-02");
assert.equal(week.grand, 55);
const quarter = costSummaryReport(periodSnap, { today: "2026-12-31", periodType: "quarter" });
assert.equal(quarter.grand, 13.2);
const year = costSummaryReport(periodSnap, { today: "2026-12-31", periodType: "year" });
assert.equal(year.grand, 13.2);
const compared = compareMonthsReport(periodSnap, { today: "2026-12-31", year: 2026 });
assert.equal(compared.months.length, 12);
assert.equal(compared.months[10].label, "November");
assert.equal(compared.months[10].total, 13.2);
assert.equal(compared.months[11].total, 0);
assert.equal(compared.grand, 13.2);
assert.equal(compareMonthsReport(periodSnap, { today: "2026-12-31", year: 2026, filter: "completed" }).grand, 0);
assert.equal(compareMonthsReport(periodSnap, { today: "2026-12-31", year: 2026, filter: "active" }).months[11].total, 0);

assert.equal(TOOL_QR_GROUPS.length, 30);
assert.equal(findToolQrGroup("BLACKSTAR:TOOL-GROUP:Drills/Impacts").name, "Impacts/Shears");
assert.deepEqual(findToolQrGroup("Miter Saws").categories, ["MITER SAWS"]);
assert.deepEqual(findToolQrGroup("Miter Saw Stands").categories, ["MITER SAW STANDS"]);
assert.deepEqual(findToolQrGroup("Step Ups").categories, ["STEP UPS / 2 STEP LADDERS"]);
assert.equal(findConsumableQrGroup("Wood Glue").members.includes("Titebond l Wood Glue"), true);
assert.equal(findConsumableQrGroup("Sandpaper").members.length, 5);
assert.equal(canonicalConsumableName("Titebond l Wood Glue"), "Titebond I Wood Glue");
assert.equal(consumableNamesMatch("Titebond l Wood Glue", "Titebond I Wood Glue"), true);
assert.equal(resolveToolScan([{ toolCode: "DS1", toolName: "Saw", category: "MITER SAWS", jobsite: "Warehouse" }], "BLACKSTAR:CONSUMABLE:Tapcons").ok, false);
assert.equal(addToolToBasket([], { id: "1", jobsite: "Broken" }).ok, false);
assert.equal(addToolToBasket([{ id: "1" }], { id: "1", jobsite: "Warehouse" }).error, "That tool is already in the basket.");
const blankValues = parseToolValues({ ok: true, count: 2, toolValues: [
  { toolCode: "DS1", toolName: "Saw", category: "Saws", originalPrice: null, purchaseDate: "2026-03-04", status: "In Warehouse", jobsite: "Warehouse", sheetRow: 4 },
  { toolCode: "DS1", toolName: "Saw spare", category: "Saws", originalPrice: "", purchaseDate: "2026-03-04T00:00:00Z", status: "Repair/Broken", jobsite: "Repair/Broken", sheetRow: 9 },
] });
assert.equal(blankValues.toolValues.length, 2);
assert.equal(toolValueKey(blankValues.toolValues[0]), "4");
assert.equal(toolValueKey(blankValues.toolValues[1]), "9");
assert.equal(blankValues.toolValues[1].purchaseDate, "");
assert.equal(formatToolValueDate("2026-03-04"), "3/4/2026");
const blankReport = warehouseValueReport(blankValues.toolValues);
assert.equal(blankReport.allUnpriced, true);
assert.equal(blankReport.totalValue, 0);
assert.equal(blankReport.unpricedCount, 2);
assert.equal(blankReport.byStatus.find((row) => row.status === "Repair/Broken").count, 1);
assert.equal(blankReport.byStatus.find((row) => row.status === "Missing").count, 0);
const priced = warehouseValueReport([
  { originalPrice: 10.1, status: "In Warehouse", category: "Saws" },
  { originalPrice: 0.2, status: "Missing", category: "Saws" },
  { originalPrice: null, status: "Repair/Broken", category: "Drills" },
]);
assert.equal(priced.totalValue, 10.3);
assert.equal(priced.pricedCount, 2);
assert.equal(priced.byStatus.find((row) => row.status === "Missing").value, 0.2);
assert.equal(parseToolValues({ ok: false, error: "Manager sign-in required" }).ok, false);
const usage = parseConsumableUsage({
  ok: true,
  dataFrom: "2026-11-15",
  monthsCovered: 1.2,
  items: [
    { name: "Glue", category: "Adhesives", unit: "bottle", totalUsed: 12.345, monthlyAvg: 2.2, entries: 4, lastUsed: "2026-12-20", onHand: 3, monthsOfStockLeft: 0.84, monthly: [{ month: "2026-12", used: 4, entries: 2 }] },
    { name: "Tape", category: "Adhesives", unit: "roll", totalUsed: 0, monthlyAvg: null, entries: 0, lastUsed: "2026-12-20T00:00:00Z", onHand: null, monthsOfStockLeft: null, monthly: [] },
  ],
});
assert.equal(usage.items[0].totalUsed, 12.35);
assert.equal(usage.items[1].lastUsed, "");
assert.equal(formatUsageNumber(usage.items[0].monthsOfStockLeft, 1), "0.8");
assert.equal(formatUsageNumber(null), "-");
assert.equal(suggestedReorderPoint(2.2), 3);
assert.equal(parseConsumableUsage({ ok: false, error: "Manager sign-in required" }).ok, false);

assert.equal(managerWriteBody("saveTool", { toolCode: "DS1" }, "mgr").managerToken, "mgr");
assert.equal(Object.prototype.hasOwnProperty.call(managerWriteBody("employeeSaveTool", {}, ""), "managerToken"), false);

console.log("web logic tests passed");
