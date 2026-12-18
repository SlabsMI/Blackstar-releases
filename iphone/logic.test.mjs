import assert from "node:assert/strict";
import {
  normalizeNumber,
  typedDigits,
  matchEmployee,
  signInError,
  mergeRoster,
  canChangeStock,
  refreshedAccess,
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
  parseCerts,
  certsUnavailable,
  rankCertLeaderboard,
  crewHistoryStep,
  shouldApplyRefresh,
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
const kept = refreshedAccess(roster, "001", "pin-session");
assert.equal(kept.token, "pin-session");
assert.equal(refreshedAccess(roster, "002", "pin-session").token, null);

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

console.log("web logic tests passed");
