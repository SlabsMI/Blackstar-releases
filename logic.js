const SEP = " · ";
const INVALID = "Invalid or inactive employee number";
const INACTIVE = new Set(["no", "false", "n", "0", "inactive", "disabled", "off"]);
const WEB_APP_URL =
  "https://script.google.com/macros/s/AKfycbwILNheRPsrcM0OukOsOaVgA2aomSJh1zdlN1Qg0fRUjlIGUb2_7aosHVe5WoZG5oCgHQ/exec";

export function normalizeNumber(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  return digits.length < 3 ? digits.padStart(3, "0") : digits;
}

export function typedDigits(raw) {
  return String(raw || "").replace(/\D/g, "");
}

export function isActive(raw) {
  const value = String(raw || "").trim().toLowerCase().replace(/\.+$/, "");
  if (!value) return true;
  return !INACTIVE.has(value);
}

export function signInError(result) {
  if (!result || result.ok) return null;
  if (result.reason === "empty") return "Enter your employee number.";
  return INVALID;
}

export function findRosterPerson(roster, raw) {
  const number = normalizeNumber(raw);
  if (!number) return null;
  return (roster || []).find((person) => normalizeNumber(person.number) === number) || null;
}

export function matchEmployee(roster, raw) {
  const number = normalizeNumber(raw);
  if (!number) return { ok: false, reason: "empty" };
  const matches = (roster || []).filter((person) => normalizeNumber(person.number) === number);
  if (!matches.length) return { ok: false, reason: "missing" };
  const active = matches.find((person) => person.active);
  if (active) return { ok: true, employee: active };
  return { ok: false, reason: "inactive", employee: matches[0] };
}

function headerRow(row) {
  const joined = (row || []).slice(0, 4).join(" ").toLowerCase();
  return (joined.includes("employee") || joined.includes("number")) && joined.includes("name");
}

export function parsePeople(table, role) {
  const people = [];
  (table || []).forEach((row, index) => {
    if (index === 0 && headerRow(row)) return;
    const number = normalizeNumber(row[0]);
    const name = String(row[1] || "").trim();
    if (!number || !name || name.toLowerCase() === "employee name") return;
    const foreman = role === "foreman";
    people.push({
      number,
      name,
      active: isActive(row[2]),
      notes: String((foreman ? row[4] : row[3]) || "").trim(),
      role: foreman ? "foreman" : "employee",
      pinSet: foreman && String(row[3] || "").trim() !== "",
    });
  });
  return people;
}

function field(obj, names) {
  const wanted = new Set(names.map((name) => name.toLowerCase()));
  for (const [key, value] of Object.entries(obj || {})) {
    if (wanted.has(key.toLowerCase())) return value == null ? "" : String(value).trim();
  }
  return "";
}

function staffFromJson(value) {
  if (!Array.isArray(value)) return [];
  return value.map((row) => {
    const number = normalizeNumber(field(row, ["employeeNumber", "number", "Employee Number"]));
    const name = field(row, ["employeeName", "name", "Employee Name"]);
    if (!number || !name) return null;
    const roleText = String(row.role || "").toLowerCase();
    const manager = row.isManager === true || roleText === "manager";
    const foreman = !manager && (row.isForeman === true || roleText === "foreman");
    return {
      number,
      name,
      active: String(field(row, ["active", "Active"])).toLowerCase() === "yes",
      notes: field(row, ["notes", "Notes"]),
      role: manager ? "manager" : foreman ? "foreman" : "employee",
      isForeman: foreman || manager,
      pinSet: row.pinSet === true || row.hasPin === true,
    };
  }).filter(Boolean);
}

function peopleFromJson(value, role) {
  if (!Array.isArray(value) || !value.length) return [];
  if (Array.isArray(value[0])) return parsePeople(value, role);
  return value.map((row) => {
    const number = normalizeNumber(field(row, ["employeeNumber", "number", "Employee Number"]));
    const name = field(row, ["employeeName", "name", "Employee Name"]);
    if (!number || !name) return null;
    const pinSet = role === "foreman" && (row.pinSet === true || String(row.pin || row.PIN || "").trim() !== "");
    return {
      number,
      name,
      active: isActive(field(row, ["active", "Active"])),
      notes: field(row, ["notes", "Notes"]),
      role: role === "foreman" ? "foreman" : "employee",
      pinSet,
    };
  }).filter(Boolean);
}

export function mergeRoster(employees, foremen) {
  if (foremen == null) return employees.map((person) => ({ ...person, role: "employee", pinSet: false }));
  const foremanNumbers = new Set(foremen.map((person) => normalizeNumber(person.number)));
  return [
    ...foremen.map((person) => ({ ...person, role: "foreman" })),
    ...employees.filter((person) => !foremanNumbers.has(normalizeNumber(person.number))).map((person) => ({
      ...person,
      role: "employee",
      pinSet: false,
    })),
  ];
}

export function canChangeStock(person) {
  if (!person) return false;
  const foreman = person.isForeman === true || person.role === "foreman" || person.role === "manager";
  const active = person.active !== false && person.active !== "No";
  return foreman && active;
}

export function writeActionsEnabled(session) {
  return canChangeStock(session) && !!session?.token;
}

export function canSeeFullConsumableLog(session) {
  return session?.role === "manager" || session?.isManager === true;
}

function personKey(value) {
  return String(value || "").trim().toLowerCase().replace(/\s+/g, " ");
}

function employeeNumberKey(value) {
  const digits = String(value || "").replace(/\D/g, "");
  if (!digits) return "";
  return digits.replace(/^0+/, "") || "0";
}

export function logEmployeeMatches(rowEmployee, session) {
  if (!session) return false;
  const raw = String(rowEmployee || "").trim();
  if (!raw) return false;
  const key = personKey(raw);
  const name = personKey(session.name);
  const parts = key.split(/\s*[·|#(),/]\s*|\s+-\s+/).map(personKey).filter(Boolean);
  if (name && (key === name || parts.includes(name))) return true;
  const sessionNumber = employeeNumberKey(session.number);
  if (!sessionNumber) return false;
  const tokens = raw.split(/[^0-9]+/).filter(Boolean);
  if (tokens.some((token) => employeeNumberKey(token) === sessionNumber)) return true;
  return employeeNumberKey(raw) === sessionNumber && !/[a-z]/i.test(raw);
}

export function visibleConsumableLog(rows, session, query) {
  const source = rows || [];
  const scoped = canSeeFullConsumableLog(session) ? source : source.filter((row) => logEmployeeMatches(row.employee, session));
  const needle = String(query || "").trim().toLowerCase();
  if (!needle) return scoped;
  return scoped.filter((row) => `${row.date} ${row.item} ${row.jobsite} ${row.employee} ${row.direction} ${row.notes}`.toLowerCase().includes(needle));
}

export function canEditConsumableLog(session) {
  if (!session?.token) return false;
  const manager = session.isManager === true || session.role === "manager";
  const active = session.active !== false && session.active !== "No";
  return manager && active;
}

export function canScanConsumableQr(session) {
  return writeActionsEnabled(session);
}

export const CONSUMABLE_QR_PREFIX = "BLACKSTAR:CONSUMABLE:";
export const CONSUMABLE_QR_GROUP_PREFIX = "BLACKSTAR:CONSUMABLE-GROUP:";
export const CONSUMABLE_QR_NOT_FOUND = "Item not found in Consumables Inventory";
export const CONSUMABLE_QR_GROUP_EMPTY = "No matching sizes in Consumables Inventory";

export function canonicalConsumableName(name) {
  const text = String(name || "").trim();
  const key = text.toLowerCase().replace(/[’']/g, "'");
  if (key === "titebond l wood glue" || key === "titebond i wood glue") return "Titebond I Wood Glue";
  return text;
}

export function consumableNamesMatch(left, right) {
  return canonicalConsumableName(left).toLowerCase() === canonicalConsumableName(right).toLowerCase();
}

export function parseConsumableQr(raw) {
  const text = String(raw || "").trim();
  if (!text) return "";
  const prefix = CONSUMABLE_QR_PREFIX.toLowerCase();
  if (text.toLowerCase().startsWith(prefix)) return text.slice(CONSUMABLE_QR_PREFIX.length).trim();
  return text;
}

export function matchConsumableQr(items, raw) {
  const name = parseConsumableQr(raw);
  if (!name) return { ok: false, error: CONSUMABLE_QR_NOT_FOUND, name: "" };
  const item = (items || []).find((row) => String(row?.name || "").trim().toLowerCase() === name.toLowerCase())
    || (items || []).find((row) => consumableNamesMatch(row?.name, name))
    || null;
  if (!item) return { ok: false, error: CONSUMABLE_QR_NOT_FOUND, name };
  return { ok: true, item, name: item.name };
}

export const CONSUMABLE_QR_GROUPS = [
  { name: "18ga Nails", members: ["3/4\" 18ga Nails", "1 1/4\" 18ga Nails", "1 1/2\" 18ga Nails", "2\" 18ga Nails"] },
  { name: "15ga Nails", members: ["1 1/4\" 15ga Nails", "1 1/2\" 15ga Nails", "2\" 15ga Nails", "2 1/2\" 15ga Nails"] },
  { name: "16ga Nails", members: ["1 1/2\" 16ga Nails", "2\" 16ga Nails", "2 1/2\" 16ga Nails"] },
  { name: "23ga Nails", members: ["1/2\" 23ga Nails", "3/4\" 23ga Nails", "1\" 23ga Nails", "1 1/4\" 23ga Nails"] },
  { name: "Framing Nails", members: ["2 3/8\" Framing Nails", "3\" Framing Nails", "2\" Framing Nails, Galvanized", "2 3/8\" Framing Nails, Galvanized", "3\" Framing Nails, Galvanized"] },
  { name: "Positive Placement Nails", members: ["1 1/2\" Positive Placement Nails", "2 1/2\" Positive Placement Nails"] },
  { name: "Ramset Nails", members: ["1/2\" Ramset Nails", "1 1/4\" Ramset Nails", "1 7/8\" Ramset Nails", "2 1/2\" Ramset Nails", "3/4\" TrakFast Pin Nails"] },
  { name: "Cabinet Screws", members: ["2 1/2\" Cabinet Screws", "3 1/8\" Cabinet Screws"] },
  { name: "Structural GRK", members: ["1 1/2\" Structural GRK", "2 1/2\" Structural GRK"] },
  { name: "Self-Drilling Panheads", members: ["1/2\" Self-Drilling Panheads", "1 1/4\" Self-Drilling Panheads"] },
  { name: "Tek Screws", members: ["1 1/2\" Tek Screws", "1 5/8\" Tek Screws", "2 3/4\" Tek Screws"] },
  { name: "Trim Screws", members: ["1 1/2\" Trim Screws", "2\" Trim Screws", "2 1/2\" Trim Screws"] },
  { name: "Tapcons", members: ["1/4 x 1 3/4\" Tapcons", "1/4 x 2 1/4\" Tapcons", "1/4 x 2 3/4\" Tapcons", "1/4 x 3 1/4\" Tapcons"] },
  { name: "Kick Plate Screws", members: ["Kick Plate Wood Screws", "Kick Plate Metal Screws (#6-20x1/2)"] },
  { name: "Snap Toggles", members: ["3/16\" Snap Toggles", "1/4\" Snap Toggles"] },
  { name: "Toggle Anchors", members: ["Blue Toggle Kit", "Self-Drilling Lead Toggles"] },
  { name: "Circular Saw Blades", members: ["6 1/2\" 24T Saw Blade", "7 1/4\" 24T Saw Blade"] },
  { name: "Miter/Table Saw Blades", members: ["8 1/4\" 40T Saw Blade", "8 1/4\" 60T Saw Blade", "10\" 40T Saw Blade", "10\" 60T Saw Blade", "10\" 80T Saw Blade", "10\" 100T Saw Blade", "12\" 40T Saw Blade", "12\" 44T Saw Blade", "12\" 60T Saw Blade", "12\" 80T Saw Blade", "12\" 100T Saw Blade"] },
  { name: "Jig Saw Blades", members: ["Clean For Wood Jig Saw Blades", "Speed For Wood Jig Saw Blades", "Basic For Wood Jig Saw Blades", "Downward Cut For Wood Jig Saw Blades", "Thin Metal Jig Saw Blades", "Medium Metal Jig Saw Blades"] },
  { name: "Hammer Drill Bits", members: ["3/16\" x 6\" SDS Bit", "1/4\" x 6\" SDS Bit"] },
  { name: "Drill Bits", members: ["1/8\" Drill Bit", "9/64\" Drill Bit", "5/32\" Drill Bit", "11/64\" Drill Bit", "3/16\" Drill Bit", "7/32\" Drill Bit", "15/64\" Drill Bit", "1/4\" Drill Bit", "17/64\" Drill Bit", "9/32\" Drill Bit", "19/64\" Drill Bit", "5/16\" Drill Bit", "21/64\" Drill Bit", "23/64\" Drill Bit", "3/8\" Drill Bit", "1/2\" Drill Bit", "3/4\" Drill Bit"] },
  { name: "Phillips/Torx Bits", members: ["Phillips #2 Screwdriver Bit", "Phillips #3 Screwdriver Bit", "T-10 Screwdriver Bit", "T-15 Screwdriver Bit", "T-20 Screwdriver Bit", "T-25 Screwdriver Bit"] },
  { name: "Wood Glue", members: ["Titebond l Wood Glue", "Titebond I Wood Glue"] },
  { name: "Sandpaper", members: ["60 Grit Orbital Sandpaper", "80 Grit Orbital Sandpaper", "120 Grit Orbital Sandpaper", "220 Grit Orbital Sandpaper", "320 Grit Orbital Sandpaper"] },
];

export const CONSUMABLE_QR_SINGLES = [
  { name: "Grab Bar Screws (#14-10x2 1/2)", payload: "BLACKSTAR:CONSUMABLE:Grab Bar Screws (#14-10x2 1/2)" },
  { name: "1 1/4\" Construction Screws", payload: "BLACKSTAR:CONSUMABLE:1 1/4\" Construction Screws" },
  { name: "1 5/8\" Construction Screws", payload: "BLACKSTAR:CONSUMABLE:1 5/8\" Construction Screws" },
  { name: "1 3/4\" Construction Screws", payload: "BLACKSTAR:CONSUMABLE:1 3/4\" Construction Screws" },
  { name: "2\" Construction Screws", payload: "BLACKSTAR:CONSUMABLE:2\" Construction Screws" },
  { name: "2 1/2\" Construction Screws", payload: "BLACKSTAR:CONSUMABLE:2 1/2\" Construction Screws" },
  { name: "3\" Construction Screws", payload: "BLACKSTAR:CONSUMABLE:3\" Construction Screws" },
  { name: "Threshold Screws", payload: "BLACKSTAR:CONSUMABLE:Threshold Screws" },
  { name: "Self-Drilling Closer Screws", payload: "BLACKSTAR:CONSUMABLE:Self-Drilling Closer Screws" },
  { name: "6\" Wood Lag Screws", payload: "BLACKSTAR:CONSUMABLE:6\" Wood Lag Screws" },
  { name: "1\" Drywall Screws", payload: "BLACKSTAR:CONSUMABLE:1\" Drywall Screws" },
  { name: "1 1/4\" Drywall Screws", payload: "BLACKSTAR:CONSUMABLE:1 1/4\" Drywall Screws" },
  { name: "1 5/8\" Drywall Screws", payload: "BLACKSTAR:CONSUMABLE:1 5/8\" Drywall Screws" },
  { name: "2\" Drywall Screws", payload: "BLACKSTAR:CONSUMABLE:2\" Drywall Screws" },
  { name: "2 1/2\" Drywall Screws", payload: "BLACKSTAR:CONSUMABLE:2 1/2\" Drywall Screws" },
  { name: "3\" Drywall Screws", payload: "BLACKSTAR:CONSUMABLE:3\" Drywall Screws" },
  { name: "2 1/2\" Positive Placement Nails, Galvanized", payload: "BLACKSTAR:CONSUMABLE:2 1/2\" Positive Placement Nails, Galvanized" },
  { name: "1\" Panhead Screws", payload: "BLACKSTAR:CONSUMABLE:1\" Panhead Screws" },
  { name: "1 1/4\" Self-Drilling Screws", payload: "BLACKSTAR:CONSUMABLE:1 1/4\" Self-Drilling Screws" },
  { name: "1 5/8\" Self-Drilling Screws", payload: "BLACKSTAR:CONSUMABLE:1 5/8\" Self-Drilling Screws" },
  { name: "1 7/8\" Self-Drilling Screws", payload: "BLACKSTAR:CONSUMABLE:1 7/8\" Self-Drilling Screws" },
  { name: "2 3/8\" Self-Drilling Drywall Screws", payload: "BLACKSTAR:CONSUMABLE:2 3/8\" Self-Drilling Drywall Screws" },
  { name: "3\" Self-Drilling Drywall Screws", payload: "BLACKSTAR:CONSUMABLE:3\" Self-Drilling Drywall Screws" },
  { name: "4\" Self-Drilling Hex Head Screws", payload: "BLACKSTAR:CONSUMABLE:4\" Self-Drilling Hex Head Screws" },
  { name: "6 1/2\" Track Saw Blade", payload: "BLACKSTAR:CONSUMABLE:6 1/2\" Track Saw Blade" },
  { name: "Multi-Tool Blade", payload: "BLACKSTAR:CONSUMABLE:Multi-Tool Blade" },
  { name: "6\" Wood/Nails Sawzall Blades", payload: "BLACKSTAR:CONSUMABLE:6\" Wood/Nails Sawzall Blades" },
  { name: "4 1/2\" Cut-Off Wheel", payload: "BLACKSTAR:CONSUMABLE:4 1/2\" Cut-Off Wheel" },
  { name: "Cedar Shims", payload: "BLACKSTAR:CONSUMABLE:Cedar Shims" },
  { name: "Clear 10oz Silicone", payload: "BLACKSTAR:CONSUMABLE:Clear 10oz Silicone" },
  { name: "White 10oz Acrylic Caulk", payload: "BLACKSTAR:CONSUMABLE:White 10oz Acrylic Caulk" },
  { name: "10oz Construction Adhesive", payload: "BLACKSTAR:CONSUMABLE:10oz Construction Adhesive" },
  { name: "1\" Lead Pins", payload: "BLACKSTAR:CONSUMABLE:1\" Lead Pins" },
];

export const CONSUMABLE_QR_GROUP_ALIASES = [
  { name: "Galvanized Framing Nails", members: ["2\" Framing Nails, Galvanized", "2 3/8\" Framing Nails, Galvanized", "3\" Framing Nails, Galvanized"] },
  { name: "Self-Drilling Screws", members: ["1 1/4\" Self-Drilling Screws", "1 5/8\" Self-Drilling Screws", "1 7/8\" Self-Drilling Screws"] },
];

export function parseConsumableGroupQr(raw) {
  const text = String(raw || "").trim();
  const prefix = CONSUMABLE_QR_GROUP_PREFIX.toLowerCase();
  if (!text.toLowerCase().startsWith(prefix)) return "";
  return text.slice(CONSUMABLE_QR_GROUP_PREFIX.length).trim();
}

export function findConsumableQrGroup(name) {
  const needle = String(name || "").trim().toLowerCase();
  if (!needle) return null;
  return CONSUMABLE_QR_GROUPS.find((group) => group.name.toLowerCase() === needle)
    || CONSUMABLE_QR_GROUP_ALIASES.find((group) => group.name.toLowerCase() === needle)
    || null;
}

export function consumableSizeLabel(itemName, familyName) {
  const name = String(itemName || "").trim();
  const family = String(familyName || "").trim();
  if (family && name.toLowerCase().endsWith(family.toLowerCase())) {
    const size = name.slice(0, name.length - family.length).replace(/[,\s]+$/, "").trim();
    if (size) return size;
  }
  return name;
}

export function matchConsumableGroupMembers(items, group) {
  const members = [];
  (group?.members || []).forEach((memberName) => {
    const needle = String(memberName || "").trim().toLowerCase();
    const item = (items || []).find((row) => String(row?.name || "").trim().toLowerCase() === needle)
      || (items || []).find((row) => consumableNamesMatch(row?.name, memberName));
    if (item) members.push(item);
  });
  return members;
}

export function resolveConsumableScan(items, raw) {
  const groupName = parseConsumableGroupQr(raw);
  if (groupName) {
    const group = findConsumableQrGroup(groupName);
    if (!group) return { ok: false, kind: "group", error: CONSUMABLE_QR_NOT_FOUND, name: groupName, members: [] };
    const members = matchConsumableGroupMembers(items, group);
    if (!members.length) return { ok: false, kind: "group", error: CONSUMABLE_QR_GROUP_EMPTY, name: group.name, group, members: [] };
    return { ok: true, kind: "group", name: group.name, group, members };
  }
  const matched = matchConsumableQr(items, raw);
  return { ...matched, kind: "item" };
}

export function scanLogAllowsReturn(session) {
  if (!session?.token) return false;
  const manager = session.isManager === true || session.role === "manager";
  const active = session.active !== false && session.active !== "No";
  return manager && active;
}

export function scanLogMode(mode, session) {
  if (mode === "out") return "out";
  if (mode === "in") return "in";
  if (mode === "return" && (!session || scanLogAllowsReturn(session))) return "return";
  const manager = session?.role === "manager" || session?.isManager === true;
  const foreman = !manager && (session?.role === "foreman" || session?.isForeman === true);
  return foreman ? "out" : "in";
}

export function scanLogDirection(mode, session) {
  const normalized = scanLogMode(mode, session);
  if (normalized === "out") return "Out";
  if (normalized === "return") return "Returned";
  return "Received";
}

export function scanLogJobsiteRequired(mode, session) {
  return scanLogMode(mode, session) === "out";
}

export function scanLogJobsiteValue(fields) {
  return String((fields?.custom || "").trim() || fields?.jobsite || "").trim();
}

export function scanLogPayload(item, qty, mode, jobsite, employeeName, userNote, date, session) {
  const unit = assignedUnit(item.unit) || item.unit;
  const base = `Unit: ${unit}`;
  const extra = String(userNote || "").trim();
  return {
    item: item.name.trim(),
    direction: scanLogDirection(mode, session),
    qty: formatQuantity(qty),
    jobsite: String(jobsite || "").trim(),
    employee: String(employeeName || "").trim(),
    notes: extra ? `${base}${SEP}${extra}` : base,
    date,
  };
}

export function emptyScanBatch() {
  return { items: [], quantities: {}, mode: "", jobsite: "", custom: "", note: "" };
}

export function scanCameraSheet(batch) {
  return { kind: "scan", error: "", cameraError: "", batch: batch || emptyScanBatch() };
}

export function scanQueueHasItem(queue, item) {
  const row = String(item?.sheetRow ?? "");
  const name = String(item?.name || "").trim().toLowerCase();
  return (queue || []).some((entry) => String(entry.sheetRow) === row || String(entry.name || "").trim().toLowerCase() === name);
}

export function addScanQueueItem(queue, item) {
  const current = queue || [];
  if (!item) return { queue: current, added: false, duplicate: false };
  if (scanQueueHasItem(current, item)) return { queue: current, added: false, duplicate: true, item };
  return { queue: [...current, item], added: true, duplicate: false, item };
}

export function removeScanQueueItem(queue, sheetRow) {
  return (queue || []).filter((item) => String(item.sheetRow) !== String(sheetRow));
}

export function preserveScanBatch(source) {
  const batch = source?.batch || source || {};
  const items = batch.items || [];
  const quantities = { ...(batch.quantities || {}) };
  items.forEach((item) => {
    if (quantities[item.sheetRow] == null) quantities[item.sheetRow] = item.qty || "1";
  });
  return {
    items,
    quantities,
    mode: batch.mode || "",
    jobsite: batch.jobsite || "",
    custom: batch.custom || "",
    note: batch.note || "",
  };
}

export function scanBatchSheet(batch) {
  const preserved = preserveScanBatch(batch);
  return {
    kind: "scan-batch",
    ...preserved,
    error: "",
    progress: "",
    focusQty: true,
  };
}

export function scanBatchError(fields, session) {
  const items = fields?.items || [];
  if (!items.length) return "Scan at least one item.";
  const quantities = fields?.quantities || {};
  for (const item of items) {
    const qty = Number(quantities[item.sheetRow] ?? item.qty);
    if (!qty || qty <= 0) return "Enter a quantity greater than zero for each item.";
  }
  const site = scanLogJobsiteValue(fields);
  if (scanLogJobsiteRequired(fields?.mode, session)) return jobsiteError(site);
  if (site) return jobsiteError(site);
  return null;
}

export function scanBatchPayloads(fields, employeeName, date, session) {
  const jobsite = scanLogJobsiteValue(fields);
  return (fields?.items || []).map((item) => scanLogPayload(
    item,
    Number(fields.quantities?.[item.sheetRow] ?? item.qty),
    fields.mode,
    jobsite,
    employeeName,
    fields.note,
    date,
    session,
  ));
}

export function pinStepFor(person) {
  return person?.pinSet ? "enter" : "create";
}

export function pinAction(creating) {
  return creating ? "employeeSetPin" : "employeeSignIn";
}

export function sessionRole(data, fallback) {
  if (data?.role === "manager" || data?.isManager === true) return "manager";
  if (data?.isForeman === true || data?.role === "foreman") return "foreman";
  if (data?.isForeman === false || data?.role === "employee") return "employee";
  if (fallback === "manager") return "manager";
  return fallback === "foreman" ? "foreman" : "employee";
}

function looksLikeJobsite(raw) {
  const name = String(raw || "").trim();
  if (!name || name.length > 60) return false;
  const lower = name.toLowerCase();
  const reserved = new Set([
    "warehouse", "broken", "missing", "repair/broken", "assigned to employee", "item", "total",
    "jobsite", "current jobs", "weekly schedule jobsites", "schedule history", "week", "jobsites",
  ]);
  if (reserved.has(lower) || lower.includes("broken") || lower.includes("missing")) return false;
  if (lower.startsWith("automation") || lower.includes("replace ba")) return false;
  if (/^\d{1,2}[./-]\d{1,2}([./-]\d{2,4})?$/.test(name)) return false;
  if (/^\d{1,2}[./-]\d{1,2}\s*-\s*\d{1,2}[./-]\d{1,2}$/.test(name)) return false;
  if ([...name].every((ch) => "0123456789./- ,".includes(ch))) return false;
  return true;
}

export function collectJobsites(tracker, currentJobs) {
  const found = [];
  const seen = new Set();
  const add = (raw) => {
    const name = String(raw || "").trim();
    const key = name.toLowerCase();
    if (!looksLikeJobsite(name) || seen.has(key)) return;
    seen.add(key);
    found.push(name);
  };
  const start = String(tracker?.[0]?.[0] || "").trim().toLowerCase() === "tool name" ? 1 : 0;
  (tracker || []).slice(start).forEach((row) => add(row[2]));
  (currentJobs || []).forEach((row) => {
    const first = row.findIndex((cell) => String(cell || "").trim());
    if (first >= 0 && String(row[first]).trim().toLowerCase() === "item") {
      for (const cell of row.slice(first + 1)) {
        if (String(cell || "").trim().toLowerCase() === "total") break;
        add(cell);
      }
    }
  });
  let schedule = -1;
  for (const row of currentJobs || []) {
    const index = row.findIndex((cell) => String(cell || "").trim().toLowerCase() === "weekly schedule jobsites");
    if (index >= 0) {
      schedule = index;
      break;
    }
  }
  if (schedule >= 0) (currentJobs || []).forEach((row) => add(row[schedule]));
  if (!found.length) (currentJobs || []).forEach((row) => add(row[0]));
  return found.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

export function parseTools(table) {
  const tools = [];
  (table || []).forEach((row, index) => {
    const sheetRow = index + 1;
    const name = String(row[0] || "").trim();
    const code = String(row[1] || "").trim();
    if (sheetRow === 1 && name.toLowerCase() === "tool name") return;
    if (!code) return;
    tools.push({
      id: `${code}#r${sheetRow}`,
      sheetRow,
      originalCode: code,
      toolCode: code,
      toolName: name || code,
      jobsite: String(row[2] || "").trim(),
      employee: String(row[3] || "").trim(),
      notes: String(row[4] || "").trim(),
      dateOfPurchase: String(row[5] || "").trim(),
      serialNumber: String(row[7] || "").trim(),
      category: String(row[8] || "").trim().replace(/^\u25A0/, "").trim(),
    });
  });
  return tools;
}

export function isBroken(jobsite) {
  const job = String(jobsite || "").trim().toLowerCase();
  return job.includes("broken") || job.includes("missing");
}

export function isWarehouse(tool) {
  if (isBroken(tool.jobsite)) return false;
  const job = String(tool.jobsite || "").trim();
  return !job || job.toLowerCase() === "warehouse";
}

export function isMine(tool, name) {
  const who = String(name || "").trim();
  return !!who && String(tool.employee || "").trim().toLowerCase() === who.toLowerCase();
}

export function displayJobsite(tool) {
  const job = String(tool.jobsite || "").trim();
  const lower = job.toLowerCase();
  if (!job || lower === "warehouse" || lower === "assigned to employee") return "";
  if (isBroken(job)) return "";
  return job;
}

/** Checked Out is for someone else's tool, or a jobsite with no employee. Never the signed-in person's own tools, and never warehouse stock. */
export function showCheckedOut(tool, name) {
  if (isBroken(tool.jobsite) || isWarehouse(tool)) return false;
  if (isMine(tool, name)) return false;
  return true;
}

export function statusLabel(tool) {
  const job = String(tool.jobsite || "").trim();
  if (isBroken(job)) return job || "Unavailable";
  if (String(tool.employee || "").trim()) {
    const here = !job || ["warehouse", "assigned to employee"].includes(job.toLowerCase());
    return here ? tool.employee : `${tool.employee}${SEP}${job}`;
  }
  if (!job || job.toLowerCase() === "warehouse") return "Warehouse";
  return job;
}

export function visibleTools(tools, filter, employeeName, query) {
  const needle = String(query || "").trim().toLowerCase();
  return (tools || []).filter((tool) => {
    const ok = filter === "mine" ? isMine(tool, employeeName) : filter === "available" ? isWarehouse(tool) : true;
    if (!ok) return false;
    if (!needle) return true;
    return [tool.toolName, tool.toolCode, tool.category, tool.serialNumber, tool.jobsite, tool.employee]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });
}

export function parseConsumablesLog(table) {
  const entries = [];
  (table || []).forEach((row, index) => {
    const sheetRow = index + 1;
    if (sheetRow < 3) return;
    const date = String(row?.[0] || "").trim();
    const item = String(row?.[1] || "").trim();
    if (!date && !item) return;
    entries.push({
      sheetRow,
      date,
      item,
      jobsite: String(row?.[2] || "").trim(),
      employee: String(row?.[3] || "").trim(),
      direction: String(row?.[4] || "").trim(),
      qty: String(row?.[5] || "").trim(),
      unit: String(row?.[6] || "").trim(),
      notes: String(row?.[7] || "").trim(),
      lineCost: String(row?.[8] || "").trim(),
    });
  });
  return entries.sort((a, b) => {
    const left = logDateValue(a.date);
    const right = logDateValue(b.date);
    if (left !== right) return right - left;
    return b.sheetRow - a.sheetRow;
  });
}

function logDateValue(raw) {
  const text = String(raw || "").trim();
  const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) return Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  const sheet = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (sheet) return Date.UTC(Number(sheet[3]), Number(sheet[1]) - 1, Number(sheet[2]));
  return 0;
}

export function logDateInput(raw) {
  const text = String(raw || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  const sheet = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!sheet) return "";
  return `${sheet[3]}-${sheet[1].padStart(2, "0")}-${sheet[2].padStart(2, "0")}`;
}

export function editLogError(fields) {
  if (!String(fields?.item || "").trim()) return "Choose an item.";
  const qty = Number(fields?.qty);
  if (!Number.isFinite(qty) || qty <= 0) return "Enter a quantity greater than zero.";
  if (!["Out", "Received", "Returned"].includes(fields?.direction)) return "Choose Out, Received, or Returned.";
  if (!String(fields?.date || "").trim()) return "Choose a date.";
  return null;
}

export function editLogPayload(entry, fields) {
  const qty = Number(fields.qty);
  return {
    row: entry.sheetRow,
    date: String(fields.date || "").trim(),
    item: String(fields.item || "").trim(),
    jobsite: String(fields.jobsite || "").trim(),
    employee: String(fields.employee || "").trim(),
    direction: fields.direction,
    qty,
    notes: String(fields.notes || "").trim(),
    expected: {
      date: entry.date,
      item: entry.item,
      jobsite: entry.jobsite,
      employee: entry.employee,
      direction: entry.direction,
      qty: Number(entry.qty),
      notes: entry.notes,
    },
  };
}

export function parseConsumables(table) {
  let category = "";
  const items = [];
  (table || []).forEach((row, index) => {
    const name = String(row[0] || "").trim();
    if (!name) return;
    if (index === 0 && name.toLowerCase() === "item") return;
    const restBlank = row.slice(1, 14).every((cell) => !String(cell || "").trim());
    if (restBlank) {
      category = name;
      return;
    }
    items.push({
      sheetRow: index + 1,
      name,
      unit: String(row[1] || "").trim(),
      onHand: String(row[6] || "").trim(),
      price: String(row[9] || "").trim(),
      category,
    });
  });
  return items;
}

function firstQuantity(raw) {
  const cleaned = String(raw || "").replace(/\$\s*\d+(?:\.\d+)?/g, " ");
  const match = cleaned.match(/\d+(?:\.\d+)?/);
  if (!match) return null;
  const value = Number(match[0]);
  if (!Number.isFinite(value)) return null;
  return formatQuantity(value);
}

function displayUnit(raw, quantity) {
  const cleaned = String(raw || "").trim().toLowerCase().replace(/\.$/, "").replace(/ /g, "");
  const singular = quantity === "1";
  if (["lb", "lbs", "pound", "pounds"].includes(cleaned)) return "LBS";
  if (["box", "boxes"].includes(cleaned)) return singular ? "box" : "boxes";
  if (["tube", "tubes"].includes(cleaned)) return singular ? "tube" : "tubes";
  if (["bundle", "bundles"].includes(cleaned)) return singular ? "bundle" : "bundles";
  if (cleaned === "each") return "each";
  return String(raw || "").trim();
}

export function stockLabel(onHand, unit) {
  const quantity = firstQuantity(onHand);
  const fromHand = String(onHand || "").replace(/\$\s*\d+(?:\.\d+)?/g, " ").replace(/\d+(?:\.\d+)?/, " ").trim().split(/\s+/)[0] || "";
  const unitWord = displayUnit(unit || fromHand, quantity);
  if (quantity && unitWord) return `${quantity} ${unitWord}`;
  return quantity || unitWord || "";
}

export function assignedUnit(unit) {
  const trimmed = String(unit || "").trim();
  if (!trimmed) return "";
  return displayUnit(trimmed, null) || trimmed;
}

export function formatQuantity(value) {
  const rounded = Math.round(Number(value) * 1000) / 1000;
  return String(rounded);
}

export function todaySheetDate(date = new Date()) {
  return `${date.getMonth() + 1}/${date.getDate()}/${date.getFullYear()}`;
}

export function localIsoDate(date = new Date()) {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

export function jobsiteError(name) {
  const trimmed = String(name || "").trim();
  if (!trimmed) return "Choose a jobsite or type a new one.";
  if (!looksLikeJobsite(trimmed)) return "That name can't be used as a jobsite. Pick one from the list or type a new name.";
  return null;
}

export function checkoutPayload(tool, jobsite, employeeName, note) {
  const extra = String(note || "").trim();
  const notes = !extra ? tool.notes : tool.notes ? `${tool.notes}${SEP}${extra}` : extra;
  return {
    originalCode: tool.originalCode,
    sheetRow: tool.sheetRow,
    toolCode: tool.toolCode,
    toolName: tool.toolName,
    jobsite: String(jobsite || "").trim(),
    employee: String(employeeName || "").trim(),
    notes,
    dateOfPurchase: tool.dateOfPurchase,
    serialNumber: tool.serialNumber,
  };
}

export function returnPayload(tool) {
  return checkoutPayload({ ...tool, notes: tool.notes }, "Warehouse", "", "");
}

export function logPayload(item, qty, target, jobsite, employeeName, userNote, date) {
  const unit = assignedUnit(item.unit) || item.unit;
  const base = target === "employee" ? `Employee refill${SEP}Unit: ${unit}` : `Unit: ${unit}`;
  const extra = String(userNote || "").trim();
  return {
    item: item.name.trim(),
    direction: "Out",
    qty: formatQuantity(qty),
    jobsite: target === "jobsite" ? String(jobsite || "").trim() : "",
    employee: String(employeeName || "").trim(),
    notes: extra ? `${base}${SEP}${extra}` : base,
    date,
  };
}

export function envelope(action, payload, session) {
  const body = { action, token: "", payload: payload || {} };
  if (session) body.session = session;
  return body;
}

export function parseSnapshot(data) {
  const staffPresent = Array.isArray(data?.staff);
  const employeesPresent = staffPresent || (data && Object.prototype.hasOwnProperty.call(data, "employees") && data.employees != null);
  const foremenPresent = data && Object.prototype.hasOwnProperty.call(data, "foremen") && data.foremen != null;
  const employees = !staffPresent && employeesPresent ? peopleFromJson(data.employees, "employee") : [];
  const foremen = foremenPresent ? peopleFromJson(data.foremen, "foreman") : null;
  return {
    ok: data?.ok !== false,
    syncedAt: data?.syncedAt || null,
    error: data?.error || data?.message || null,
    tools: parseTools(data?.tracker),
    consumables: parseConsumables(data?.consumables),
    consumablesLog: parseConsumablesLog(data?.consumablesLog),
    jobsites: collectJobsites(data?.tracker, data?.currentJobs),
    roster: staffPresent ? staffFromJson(data.staff) : employeesPresent ? mergeRoster(employees, foremen) : [],
    employeesPresent,
    currentJobs: data?.currentJobs || [],
    costSummary: data?.costSummary || [],
    completedJobs: data?.completedJobs || [],
    completedJobTabs: data?.completedJobTabs || [],
    history: parseToolHistory(data?.history),
    reorder: parseReorder(data?.reorder),
    warehouse: data?.warehouse || [],
  };
}

export function parseToolHistory(table) {
  const rows = [];
  (table || []).forEach((row, index) => {
    if (index === 0) return;
    const date = String(row?.[0] || "").trim();
    const code = String(row?.[2] || "").trim();
    if (!date && !code) return;
    rows.push({
      date,
      toolName: String(row?.[1] || "").trim(),
      toolCode: code,
      jobsite: String(row?.[3] || "").trim(),
      employee: String(row?.[4] || "").trim(),
    });
  });
  return rows.reverse();
}

export function parseReorder(table) {
  const rows = [];
  (table || []).forEach((row, index) => {
    if (index === 0) return;
    const name = String(row?.[0] || "").trim();
    if (!name || name.toLowerCase() === "item") return;
    const qty = String(row?.[4] || "").trim();
    rows.push({
      name,
      unit: String(row?.[1] || "").trim(),
      onHand: String(row?.[2] || "").trim(),
      reorderPoint: String(row?.[3] || "").trim(),
      qtyToOrder: qty,
      lastReceived: String(row?.[5] || "").trim(),
      needsReorder: Boolean(qty && qty !== "0"),
    });
  });
  return rows;
}

export function parseMoney(raw) {
  const text = String(raw || "").trim();
  if (!text) return null;
  const negative = /^\(.*\)$/.test(text) || text.includes("-");
  const value = Number(text.replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(value)) return null;
  return negative ? -value : value;
}

export function reportNameMatches(name, query) {
  const needle = String(query || "").trim().toLowerCase();
  if (!needle) return true;
  return String(name || "").toLowerCase().includes(needle);
}

export function formatMoney(value) {
  const amount = Number(value) || 0;
  const sign = amount < 0 ? "-" : "";
  return `${sign}$${Math.abs(amount).toFixed(2)}`;
}

export function currentJobNames(currentJobs) {
  const header = (currentJobs || []).find((row) => String(row?.[0] || "").trim().toLowerCase() === "item") || [];
  const names = [];
  for (const cell of header.slice(1)) {
    const name = String(cell || "").trim();
    if (!name || name.toLowerCase() === "total") break;
    names.push(name);
  }
  return names;
}

export function completedJobNames(completedJobs) {
  return (completedJobs || [])
    .map((row) => String(row?.[0] || "").trim())
    .filter((name) => name && !["completed jobs", "jobsite", "grand total"].includes(name.toLowerCase()) && !name.toLowerCase().startsWith("jobs move"));
}

function logMonthKey(raw) {
  const iso = logDateInput(raw);
  return iso ? iso.slice(0, 7) : "";
}

function itemCatalog(consumables) {
  const map = new Map();
  (consumables || []).forEach((item) => map.set(String(item.name || "").trim().toLowerCase(), item));
  return map;
}

export function consumableLogCost(entry, catalog) {
  const recorded = parseMoney(entry?.lineCost);
  if (recorded != null) return { cost: recorded, priced: true };
  const item = catalog?.get(String(entry?.item || "").trim().toLowerCase());
  const price = parseMoney(item?.price);
  const qty = Number(entry?.qty);
  if (price == null || !Number.isFinite(qty)) return { cost: 0, priced: false };
  const direction = String(entry?.direction || "").trim().toLowerCase();
  if (direction === "returned") return { cost: -Math.abs(qty * price), priced: true };
  if (direction === "out") return { cost: qty * price, priced: true };
  return { cost: 0, priced: true };
}

function spendEntries(log) {
  return (log || []).filter((entry) => {
    const direction = String(entry.direction || "").trim().toLowerCase();
    return direction === "out" || direction === "returned";
  });
}

export function jobsiteReport(snapshot, options = {}) {
  const today = options.today || localIsoDate();
  const month = String(today).slice(0, 7);
  const catalog = itemCatalog(snapshot?.consumables);
  const activeNames = currentJobNames(snapshot?.currentJobs);
  const query = String(options.query || "").trim().toLowerCase();
  const sort = options.sort || "spend";
  const jobs = activeNames.map((name) => {
    const entries = spendEntries(snapshot?.consumablesLog).filter((entry) => entry.jobsite.toLowerCase() === name.toLowerCase());
    let total = 0;
    let december = 0;
    let returned = 0;
    let unpriced = 0;
    const items = new Map();
    const categories = new Map();
    entries.forEach((entry) => {
      const priced = consumableLogCost(entry, catalog);
      if (!priced.priced) unpriced += 1;
      total += priced.cost;
      if (logMonthKey(entry.date) === month) december += priced.cost;
      if (String(entry.direction).toLowerCase() === "returned") returned += priced.cost;
      const item = items.get(entry.item) || { name: entry.item, qty: 0, cost: 0, unit: entry.unit, unpriced: false };
      const qty = Number(entry.qty) || 0;
      item.qty += String(entry.direction).toLowerCase() === "returned" ? -qty : qty;
      item.cost += priced.cost;
      if (!priced.priced) item.unpriced = true;
      items.set(entry.item, item);
      const category = catalog.get(entry.item.toLowerCase())?.category || "Other";
      categories.set(category, (categories.get(category) || 0) + priced.cost);
    });
    const tools = (snapshot?.tools || []).filter((tool) => String(tool.jobsite || "").trim().toLowerCase() === name.toLowerCase());
    const last = entries.map((entry) => entry.date).sort((a, b) => logDateValue(b) - logDateValue(a))[0] || "";
    return {
      name,
      itemsUsed: items.size,
      toolsOnSite: tools.length,
      lastActivity: last,
      december,
      total,
      returned,
      unpriced,
      tools,
      items: [...items.values()].sort((a, b) => b.cost - a.cost || a.name.localeCompare(b.name)),
      categories: [...categories.entries()].map(([label, cost]) => ({ label, cost })).sort((a, b) => b.cost - a.cost),
      activity: entries.slice().sort((a, b) => logDateValue(b.date) - logDateValue(a.date) || b.sheetRow - a.sheetRow),
    };
  });
  const visible = jobs.filter((job) => !query || job.name.toLowerCase().includes(query));
  visible.sort((a, b) => {
    if (sort === "name") return a.name.localeCompare(b.name);
    if (sort === "recent") return logDateValue(b.lastActivity) - logDateValue(a.lastActivity) || a.name.localeCompare(b.name);
    return b.total - a.total || a.name.localeCompare(b.name);
  });
  const withConsumables = jobs.filter((job) => job.activity.length).length;
  return {
    jobs: visible,
    emptyJobs: jobs.filter((job) => !job.activity.length).map((job) => job.name),
    totalSpent: jobs.reduce((sum, job) => sum + job.total, 0),
    decemberSpent: jobs.reduce((sum, job) => sum + job.december, 0),
    returned: jobs.reduce((sum, job) => sum + job.returned, 0),
    activeCount: jobs.length,
    withConsumables,
    withoutConsumables: jobs.length - withConsumables,
  };
}

function costSummaryTables(grid) {
  const jobs = [];
  const employees = [];
  let missing = 0;
  let grand = 0;
  (grid || []).forEach((row) => {
    const left = String(row?.[0] || "").trim();
    const right = String(row?.[3] || "").trim();
    if (left === "Grand Total Net Cost") grand = parseMoney(row[1]) || 0;
    if (String(row?.[3] || "").trim() === "Logged Entries Missing Price") missing = Number(row[4]) || 0;
    if (!left || ["jobsite", "cost by jobsite", "grand total", "consumables cost summary"].includes(left.toLowerCase())) {
      // keep scanning employee side
    } else if (parseMoney(row?.[1]) != null && left !== "Grand Total Net Cost") {
      jobs.push({ name: left, total: parseMoney(row[1]) || 0 });
    }
    if (right && !["employee", "cost by employee", "grand total", "logged entries missing price"].includes(right.toLowerCase()) && parseMoney(row?.[4]) != null) {
      employees.push({ name: right === "(Unassigned)" ? "No employee recorded" : right, total: parseMoney(row[4]) || 0 });
    }
  });
  return { jobs, employees, missing, grand };
}

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function isoParts(iso) {
  const match = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

function toIso(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

function addDaysIso(iso, days) {
  const parts = isoParts(iso);
  if (!parts) return "";
  return toIso(parts.y, parts.m, parts.d + days);
}

function shiftMonth(year, month, delta) {
  const index = year * 12 + (month - 1) + delta;
  const nextYear = Math.floor(index / 12);
  const nextMonth = ((index % 12) + 12) % 12 + 1;
  return { y: nextYear, m: nextMonth };
}

function sundayOffset(iso) {
  const parts = isoParts(iso);
  if (!parts) return 0;
  return new Date(Date.UTC(parts.y, parts.m - 1, parts.d)).getUTCDay();
}

function shortDay(iso) {
  const parts = isoParts(iso);
  if (!parts) return "";
  return `${MONTH_SHORT[parts.m - 1]} ${parts.d}`;
}

export function periodDateRange(type, today, offset = 0) {
  const anchor = logDateInput(today) || String(today || "");
  const parts = isoParts(anchor);
  const shift = Number(offset) || 0;
  if (!parts || type === "all" || !type) return { type: "all", start: "", end: "", label: "All time" };
  if (type === "week") {
    const start = addDaysIso(anchor, -sundayOffset(anchor) + shift * 7);
    const end = addDaysIso(start, 6);
    const startParts = isoParts(start);
    const endParts = isoParts(end);
    const label = startParts.y === endParts.y
      ? `${shortDay(start)} – ${shortDay(end)}, ${startParts.y}`
      : `${shortDay(start)}, ${startParts.y} – ${shortDay(end)}, ${endParts.y}`;
    return { type, start, end, label };
  }
  if (type === "month") {
    const startParts = shiftMonth(parts.y, parts.m, shift);
    const start = toIso(startParts.y, startParts.m, 1);
    const end = toIso(startParts.y, startParts.m + 1, 0);
    return { type, start, end, label: `${MONTH_NAMES[startParts.m - 1]} ${startParts.y}` };
  }
  if (type === "quarter") {
    const quarterIndex = Math.floor((parts.m - 1) / 3) + shift;
    const startParts = shiftMonth(parts.y, 1, quarterIndex * 3);
    const start = toIso(startParts.y, startParts.m, 1);
    const end = toIso(startParts.y, startParts.m + 3, 0);
    const quarter = Math.floor((startParts.m - 1) / 3) + 1;
    return { type, start, end, label: `Q${quarter} ${startParts.y}` };
  }
  if (type === "year") {
    const year = parts.y + shift;
    return { type, start: `${year}-01-01`, end: `${year}-12-31`, label: String(year) };
  }
  return { type: "all", start: "", end: "", label: "All time" };
}

function jobStatusSets(snapshot) {
  return {
    active: new Set(currentJobNames(snapshot?.currentJobs).map((name) => name.toLowerCase())),
    completed: new Set(completedJobNames(snapshot?.completedJobs).map((name) => name.toLowerCase())),
  };
}

function statusForJob(name, sets) {
  const key = String(name || "").toLowerCase();
  if (sets.active.has(key)) return "Active";
  if (sets.completed.has(key)) return "Completed";
  return "Other charges";
}

function jobsiteLabel(name) {
  const text = String(name || "").trim();
  return text || "(Unassigned)";
}

function employeeLabel(name) {
  const text = String(name || "").trim();
  if (!text || text.toLowerCase() === "(unassigned)") return "No employee recorded";
  return text;
}

function entryInRange(entry, range) {
  if (!range?.start) return true;
  const iso = logDateInput(entry.date);
  return Boolean(iso) && iso >= range.start && iso <= range.end;
}

function groupedCostRows(snapshot, entries, range) {
  const catalog = itemCatalog(snapshot?.consumables);
  const sets = jobStatusSets(snapshot);
  const jobs = new Map();
  const employees = new Map();
  let grand = 0;
  let missing = 0;
  entries.forEach((entry) => {
    if (!entryInRange(entry, range)) return;
    const priced = consumableLogCost(entry, catalog);
    if (!priced.priced) missing += 1;
    grand += priced.cost;
    const jobName = jobsiteLabel(entry.jobsite);
    const job = jobs.get(jobName.toLowerCase()) || { name: jobName, total: 0, entries: 0, december: 0 };
    job.total += priced.cost;
    job.entries += 1;
    jobs.set(jobName.toLowerCase(), job);
    const person = employeeLabel(entry.employee);
    const employee = employees.get(person.toLowerCase()) || { name: person, total: 0, entries: 0, december: 0 };
    employee.total += priced.cost;
    employee.entries += 1;
    employees.set(person.toLowerCase(), employee);
  });
  const share = (value) => (grand ? value / grand : 0);
  const jobRows = [...jobs.values()].map((row) => ({
    ...row,
    status: statusForJob(row.name, sets),
    share: share(row.total),
  })).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  const group = (status) => {
    const rows = jobRows.filter((row) => row.status === status);
    return { status, rows, subtotal: rows.reduce((sum, row) => sum + row.total, 0) };
  };
  const groups = [group("Active"), group("Completed"), group("Other charges")];
  return {
    grand,
    missing,
    groups,
    employees: [...employees.values()].map((row) => ({ ...row, share: share(row.total) })).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)),
    activeSpent: groups[0].subtotal,
    completedSpent: groups[1].subtotal,
    otherSpent: groups[2].subtotal,
  };
}

export function costSummaryReport(snapshot, options = {}) {
  const today = options.today || localIsoDate();
  const periodType = options.periodType || "all";
  const range = periodDateRange(periodType, today, options.periodOffset || 0);
  if (range.type !== "all") {
    const built = groupedCostRows(snapshot, spendEntries(snapshot?.consumablesLog), range);
    return {
      ...built,
      december: built.grand,
      periodType: range.type,
      periodLabel: range.label,
      periodStart: range.start,
      periodEnd: range.end,
    };
  }
  const month = String(today).slice(0, 7);
  const catalog = itemCatalog(snapshot?.consumables);
  const sets = jobStatusSets(snapshot);
  const parsed = costSummaryTables(snapshot?.costSummary);
  const decemberByJob = new Map();
  const decemberByEmployee = new Map();
  const entriesByJob = new Map();
  let december = 0;
  let unpriced = 0;
  spendEntries(snapshot?.consumablesLog).forEach((entry) => {
    const priced = consumableLogCost(entry, catalog);
    if (!priced.priced) unpriced += 1;
    const job = entry.jobsite || "No jobsite (stock adjustment)";
    entriesByJob.set(job.toLowerCase(), (entriesByJob.get(job.toLowerCase()) || 0) + 1);
    if (logMonthKey(entry.date) === month) {
      december += priced.cost;
      decemberByJob.set(job.toLowerCase(), (decemberByJob.get(job.toLowerCase()) || 0) + priced.cost);
      const person = entry.employee || "No employee recorded";
      decemberByEmployee.set(person.toLowerCase(), (decemberByEmployee.get(person.toLowerCase()) || 0) + priced.cost);
    }
  });
  const jobs = parsed.jobs.map((row) => ({
    ...row,
    status: statusForJob(row.name, sets),
    entries: entriesByJob.get(row.name.toLowerCase()) || 0,
    december: decemberByJob.get(row.name.toLowerCase()) || 0,
    share: parsed.grand ? row.total / parsed.grand : 0,
  }));
  const group = (status) => {
    const rows = jobs.filter((row) => row.status === status);
    return { status, rows, subtotal: rows.reduce((sum, row) => sum + row.total, 0) };
  };
  const groups = [group("Active"), group("Completed"), group("Other charges")];
  const employees = parsed.employees.map((row) => ({
    ...row,
    december: decemberByEmployee.get(row.name.toLowerCase()) || 0,
    share: parsed.grand ? row.total / parsed.grand : 0,
  }));
  return {
    grand: parsed.grand,
    december,
    activeSpent: groups[0].subtotal,
    completedSpent: groups[1].subtotal,
    otherSpent: groups[2].subtotal,
    missing: parsed.missing || unpriced,
    groups,
    employees,
    periodType: "all",
    periodLabel: "All time",
    periodStart: "",
    periodEnd: "",
  };
}

export function compareMonthsReport(snapshot, options = {}) {
  const today = options.today || localIsoDate();
  const year = Number(options.year) || Number(String(today).slice(0, 4));
  const filter = options.filter || "all";
  const sets = jobStatusSets(snapshot);
  const months = MONTH_NAMES.map((label, index) => ({ month: index + 1, label, total: 0, entries: 0 }));
  const catalog = itemCatalog(snapshot?.consumables);
  spendEntries(snapshot?.consumablesLog).forEach((entry) => {
    const iso = logDateInput(entry.date);
    if (!iso || Number(iso.slice(0, 4)) !== year) return;
    const status = statusForJob(jobsiteLabel(entry.jobsite), sets);
    if (filter === "active" && status !== "Active") return;
    if (filter === "completed" && status !== "Completed") return;
    const priced = consumableLogCost(entry, catalog);
    const bucket = months[Number(iso.slice(5, 7)) - 1];
    if (!bucket) return;
    bucket.total += priced.cost;
    bucket.entries += 1;
  });
  return {
    year,
    filter,
    months,
    grand: months.reduce((sum, row) => sum + row.total, 0),
    entries: months.reduce((sum, row) => sum + row.entries, 0),
  };
}

export function completedJobDetail(tab) {
  const grid = tab?.grid || [];
  const fact = (label) => {
    const row = grid.find((entry) => String(entry?.[0] || "").trim() === label);
    return String(row?.[1] || "").trim();
  };
  const itemStart = grid.findIndex((row) => String(row?.[0] || "").trim() === "Item");
  const logStart = grid.findIndex((row) => String(row?.[0] || "").trim() === "Date" && String(row?.[1] || "").trim() === "Item");
  const items = [];
  if (itemStart >= 0) {
    for (const row of grid.slice(itemStart + 1)) {
      const name = String(row?.[0] || "").trim();
      if (!name || name === "Total" || name === "Log entries") break;
      items.push({ name, unit: String(row?.[1] || "").trim(), net: String(row?.[4] || "").trim(), cost: String(row?.[6] || "").trim() });
    }
  }
  const log = [];
  if (logStart >= 0) {
    grid.slice(logStart + 1).forEach((row) => {
      const date = String(row?.[0] || "").trim();
      if (!date) return;
      log.push({
        date,
        item: String(row?.[1] || "").trim(),
        employee: String(row?.[2] || "").trim(),
        direction: String(row?.[3] || "").trim(),
        qty: String(row?.[4] || "").trim(),
        cost: String(row?.[7] || "").trim(),
        notes: String(row?.[6] || "").trim(),
      });
    });
  }
  return {
    name: tab?.name || fact("Jobsite"),
    started: fact("Date Started"),
    ended: fact("Date Ended"),
    moved: fact("Date Moved"),
    total: fact("Total Cost"),
    items,
    log,
  };
}

export function certsUnavailable(message) {
  return /unknown action/i.test(String(message || ""));
}

/** How browser history should change for Crew Progress. go: -2, -1, or 0. */
export function crewHistoryStep(current, next) {
  if (next === "mine") {
    if (typeof current === "string" && current.startsWith("detail:")) return { go: -2 };
    if (current === "board") return { go: -1 };
    return { go: 0 };
  }
  if (next === "board") {
    if (current === "board") return { go: 0 };
    if (typeof current === "string" && current.startsWith("detail:")) return { go: -1 };
    return { push: "board" };
  }
  if (current === next) return { go: 0 };
  if (typeof current === "string" && current.startsWith("detail:")) return { replace: next };
  return { push: next };
}

export function shouldApplyRefresh(refreshSaveEpoch, currentSaveEpoch) {
  return refreshSaveEpoch === currentSaveEpoch;
}

export function normalizeTheme(value) {
  return value === "dark" ? "dark" : "light";
}

export function batchCheckoutEligible(tool) {
  return !!tool && !isBroken(tool.jobsite);
}

export function batchMineEligible(tool, employeeName) {
  return isMine(tool, employeeName);
}

export function batchToolsMessage(updated, attempted) {
  if (updated <= 0) return "Not saved — Retry";
  if (updated === attempted) return `Updated ${updated} tools`;
  return `Updated ${updated} of ${attempted} tools`;
}

export function batchConsumablesMessage(logged, attempted) {
  if (logged <= 0) return "Not saved — Retry";
  if (logged === attempted) return `Logged ${logged} consumables`;
  return `Logged ${logged} of ${attempted} consumables`;
}

export function batchQuantitiesReady(quantities, selectedRows) {
  if (!selectedRows || !selectedRows.length) return false;
  return selectedRows.every((row) => {
    const quantity = Number(quantities?.[row]);
    return Number.isFinite(quantity) && quantity > 0;
  });
}

/** Press-and-hold timing used by the iPhone tool and consumable cards. */
export const HOLD_MS = 450;
export const HOLD_MOVE_PX = 10;

export function holdMovedTooFar(startX, startY, x, y) {
  const dx = x - startX;
  const dy = y - startY;
  return (dx * dx + dy * dy) > HOLD_MOVE_PX * HOLD_MOVE_PX;
}

export function rankCertLeaderboard(people) {
  return [...(people || [])].filter(crewProgressVisible).sort((a, b) => {
    const earned = (person) => (person.certs || []).filter((cert) => cert.earned).length;
    const diff = earned(b) - earned(a);
    if (diff) return diff;
    const name = String(a.name || "").localeCompare(String(b.name || ""), "en", { sensitivity: "base" });
    if (name) return name;
    return String(a.number || "").localeCompare(String(b.number || ""));
  }).map((person, index) => ({
    rank: index + 1,
    person,
    earned: (person.certs || []).filter((cert) => cert.earned).length,
    total: (person.certs || []).length,
  }));
}

const CREW_PROGRESS_HIDDEN = new Set(["5", "8", "4", "13"]);

export function crewProgressVisible(person) {
  const digits = String(person?.number || "").replace(/\D/g, "").replace(/^0+/, "") || "";
  return !CREW_PROGRESS_HIDDEN.has(digits);
}

export function parseLeaderboard(data) {
  if (!data || data.ok === false) {
    return { people: [], error: "Couldn't load crew progress." };
  }
  const people = (data.people || []).map((person) => ({
    number: String(person.number || "").trim(),
    name: String(person.name || "").trim(),
    certs: (person.certs || []).map((item) => ({
      name: String(item.name || "").trim(),
      earned: item.earned === true,
    })).filter((item) => item.name),
  })).filter((person) => person.name && crewProgressVisible(person));
  return { people, error: "" };
}

export function parseCerts(data) {
  if (!data || data.ok === false) {
    const error = data?.error || "Couldn't load certs.";
    if (certsUnavailable(error)) return { unavailable: true, name: "", certs: [], error: "Certs not available yet" };
    return { unavailable: false, name: "", certs: [], error };
  }
  const certs = (data.certs || []).map((item) => ({ name: String(item.name || "").trim(), earned: item.earned === true })).filter((item) => item.name);
  return { unavailable: false, name: data.name || "", certs, error: "" };
}

export function requestFormError(jobsite, neededBy, itemCount, today) {
  const site = jobsiteError(jobsite);
  if (site) return site;
  if (!neededBy) return "Choose the date you need this.";
  if (neededBy < today) return "Needed by must be today or a future date.";
  if (!itemCount) return "Add at least one item.";
  return null;
}

export function canonicalRequestStatus(raw) {
  const text = String(raw || "").trim().toLowerCase();
  if (text === "approved / staged" || text === "approved" || text === "staged" || text === "fulfilled" || text === "ready") {
    return "Approved / Staged";
  }
  if (text === "picked up" || text === "delivered") return "Picked Up";
  if (text === "denied") return "Denied";
  if (text === "cancelled" || text === "canceled") return "Cancelled";
  if (text === "mixed") return "Mixed";
  return "Pending";
}

export function requestItemNote(item) {
  return String(item?.warehouseNote || item?.managerNote || item?.notes || item?.reason || item?.denialNote || "").trim();
}

export function requestStatusCounts(request) {
  const counts = { pending: 0, approved: 0, pickedUp: 0, denied: 0, cancelled: 0 };
  (request?.items || []).forEach((item) => {
    const status = canonicalRequestStatus(item?.status);
    if (status === "Pending") counts.pending += 1;
    else if (status === "Approved / Staged") counts.approved += 1;
    else if (status === "Picked Up") counts.pickedUp += 1;
    else if (status === "Denied") counts.denied += 1;
    else counts.cancelled += 1;
  });
  return counts;
}

export function requestDisplayStatus(request) {
  const items = request?.items || [];
  if (!items.length) return canonicalRequestStatus(request?.status);
  const counts = requestStatusCounts(request);
  if (counts.pending) return "Pending";
  const approvedLike = counts.approved + counts.pickedUp;
  if (approvedLike && counts.denied) return "Mixed";
  if (counts.denied && !approvedLike && !counts.cancelled) return "Denied";
  if (counts.cancelled && !approvedLike && !counts.denied) return "Cancelled";
  if (counts.pickedUp && !counts.approved && !counts.denied && !counts.cancelled) return "Picked Up";
  if (approvedLike && !counts.denied) return counts.pickedUp && !counts.approved ? "Picked Up" : "Approved / Staged";
  return canonicalRequestStatus(request?.status);
}

export function requestChipKind(status) {
  const canon = canonicalRequestStatus(status);
  if (status === "Mixed" || canon === "Mixed") return "mixed";
  if (canon === "Denied") return "bad";
  if (canon === "Approved / Staged" || canon === "Picked Up") return "good";
  if (canon === "Cancelled") return "muted";
  return "warn";
}

export function requestItemTone(status) {
  const canon = canonicalRequestStatus(status);
  if (canon === "Denied") return "denied";
  if (canon === "Approved / Staged" || canon === "Picked Up") return "approved";
  if (canon === "Cancelled") return "cancelled";
  return "pending";
}

export function requestCountSummary(request) {
  const counts = requestStatusCounts(request);
  const groups = [counts.pending, counts.approved + counts.pickedUp, counts.denied, counts.cancelled].filter(Boolean);
  if (groups.length < 2) return [];
  const parts = [];
  if (counts.approved) parts.push({ text: `${counts.approved} Approved`, kind: "good" });
  if (counts.pickedUp) parts.push({ text: `${counts.pickedUp} Picked Up`, kind: "good" });
  if (counts.denied) parts.push({ text: `${counts.denied} Denied`, kind: "bad" });
  if (counts.pending) parts.push({ text: `${counts.pending} Pending`, kind: "warn" });
  if (counts.cancelled) parts.push({ text: `${counts.cancelled} Cancelled`, kind: "muted" });
  return parts;
}

export function orderWarehouseNote(request) {
  const orderNote = String(request?.warehouseNote || "").trim();
  if (!orderNote) return "";
  const itemNotes = new Set((request?.items || []).map(requestItemNote).filter(Boolean));
  return orderNote.split(/\n+/).map((line) => line.trim()).filter((line) => line && !itemNotes.has(line)).join("\n");
}

export function isUpcoming(request, today) {
  if (!request?.neededBy || request.neededBy < today) return false;
  const status = requestDisplayStatus(request);
  return status !== "Picked Up" && status !== "Denied";
}

export function isoDateOnly(raw) {
  const text = String(raw || "").trim();
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return "";
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return "";
  return `${match[1]}-${match[2]}-${match[3]}`;
}

export function requestVisibilityDate(request) {
  const needed = String(request?.neededBy || "").trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(needed) && isoDateOnly(needed)) return needed;
  return isoDateOnly(request?.updatedAt)
    || isoDateOnly(request?.createdAt)
    || isoDateOnly(request?.statusUpdatedAt)
    || isoDateOnly(request?.submittedAt)
    || "";
}

export function daysBeforeToday(dateIso, today) {
  const start = isoDateOnly(dateIso);
  const end = isoDateOnly(today);
  if (!start || !end) return null;
  const from = new Date(Number(start.slice(0, 4)), Number(start.slice(5, 7)) - 1, Number(start.slice(8, 10)));
  const to = new Date(Number(end.slice(0, 4)), Number(end.slice(5, 7)) - 1, Number(end.slice(8, 10)));
  return Math.round((to - from) / 86400000);
}

export function requestHasPendingItem(request) {
  const items = request?.items || [];
  if (!items.length) return canonicalRequestStatus(request?.status) === "Pending";
  return items.some((item) => canonicalRequestStatus(item?.status) === "Pending");
}

export function isForemanRequestVisible(request, today) {
  if (isUpcoming(request, today) || requestHasPendingItem(request)) return true;
  const date = requestVisibilityDate(request);
  if (!date) return true;
  const age = daysBeforeToday(date, today);
  if (age == null) return true;
  return age <= 30;
}

export function visibleForemanRequests(requests, today) {
  const rows = requests || [];
  const upcoming = rows.filter((row) => isUpcoming(row, today));
  const pastAll = rows.filter((row) => !isUpcoming(row, today));
  const past = pastAll.filter((row) => isForemanRequestVisible(row, today));
  return {
    upcoming,
    past,
    hiddenPastCount: pastAll.length - past.length,
    showPastHint: past.length > 0 || pastAll.length > past.length,
  };
}

export const AUTO_SYNC_MS = 15000;
export const AUTO_SYNC_MAX_MS = 120000;

export const PULL_SECTION_FIELDS = {
  tools: ["tracker", "summary", "warehouse", "history"],
  consumables: ["consumables", "consumablesLog", "reorder", "currentJobs", "costSummary"],
  completed: ["completedJobs", "completedJobTabs"],
  directory: ["employees", "appUpdates", "foremen", "staff"],
};

export function snapshotVersion(data) {
  return String(data?.dataVersion || data?.version || "").trim();
}

export function isUnchangedPull(data) {
  return data?.ok !== false && data?.unchanged === true;
}

export function nextAutoSyncDelay(currentDelay, unchanged) {
  if (!unchanged) return AUTO_SYNC_MS;
  const current = Number(currentDelay) > 0 ? Number(currentDelay) : AUTO_SYNC_MS;
  return Math.min(AUTO_SYNC_MAX_MS, current * 2);
}

export function mergePartialPull(current, response) {
  const next = { ...(current || {}) };
  const sections = Array.isArray(response?.changedSections) ? response.changedSections : [];
  const fields = sections.length
    ? sections.flatMap((section) => PULL_SECTION_FIELDS[section] || [])
    : Object.values(PULL_SECTION_FIELDS).flat();
  fields.forEach((field) => {
    if (response && Object.prototype.hasOwnProperty.call(response, field)) next[field] = response[field];
  });
  if (response?.syncedAt) next.syncedAt = response.syncedAt;
  const version = snapshotVersion(response);
  if (version) {
    next.version = response.version || version;
    next.dataVersion = response.dataVersion || version;
  }
  if (response?.sectionVersions) next.sectionVersions = response.sectionVersions;
  next.ok = true;
  return next;
}

export function applyWriteSnapshot(current, response) {
  if (response?.partial === true) return mergePartialPull(current, response);
  if (response && (response.tracker || response.consumables || response.consumablesLog || response.staff || response.employees)) {
    return response;
  }
  return current || null;
}

export function failedBatchResults(response) {
  return (response?.results || []).filter((row) => row && row.ok === false);
}

export function batchFailureMessage(response) {
  const failed = failedBatchResults(response);
  if (!failed.length) return "";
  return failed.map((row) => {
    const label = row.toolCode || row.item || `Item ${Number(row.index) + 1}`;
    return `${label}: ${row.error || "Not saved"}`;
  }).join(" ");
}

export function optimisticToolPull(raw, payload) {
  const sheetRow = Number(payload?.sheetRow);
  const tracker = (raw?.tracker || []).map((row, index) => {
    if (index + 1 !== sheetRow) return row;
    const next = Array.isArray(row) ? row.slice() : [];
    next[2] = payload.jobsite;
    next[3] = payload.employee;
    next[4] = payload.notes;
    return next;
  });
  return { ...(raw || {}), tracker };
}

export function optimisticConsumableLogPull(raw, payload) {
  const log = Array.isArray(raw?.consumablesLog) ? raw.consumablesLog.slice() : [];
  log.push([
    payload?.date || "",
    payload?.item || "",
    payload?.jobsite || "",
    payload?.employee || "",
    payload?.direction || "",
    payload?.qty ?? "",
    "",
    payload?.notes || "",
  ]);
  return { ...(raw || {}), consumablesLog: log };
}

export function optimisticLogEditPull(raw, payload) {
  const sheetRow = Number(payload?.row);
  const log = (raw?.consumablesLog || []).map((row, index) => {
    if (index + 1 !== sheetRow) return row;
    const next = Array.isArray(row) ? row.slice() : [];
    next[0] = payload.date;
    next[1] = payload.item;
    next[2] = payload.jobsite;
    next[3] = payload.employee;
    next[4] = payload.direction;
    next[5] = payload.qty;
    next[7] = payload.notes;
    return next;
  });
  return { ...(raw || {}), consumablesLog: log };
}

export const TOOL_QR_PREFIX = "BLACKSTAR:TOOL:";
export const TOOL_QR_GROUP_PREFIX = "BLACKSTAR:TOOL-GROUP:";
export const TOOL_QR_NOT_FOUND = "That QR code is not a tool group or tool sticker.";
export const TOOL_BASKET_BLOCKED = "Broken and missing tools cannot be added to the basket.";
export const TOOL_BASKET_DUPLICATE = "That tool is already in the basket.";

export const TOOL_QR_GROUPS = [
  { name: "15ga Nailers", payload: "BLACKSTAR:TOOL-GROUP:15ga Nailers", categories: ["15GA FINISH NAILERS"] },
  { name: "16ga Nailers", payload: "BLACKSTAR:TOOL-GROUP:16ga Nailers", categories: ["16GA FINISH NAILERS"] },
  { name: "18ga Nailers", payload: "BLACKSTAR:TOOL-GROUP:18ga Nailers", categories: ["18GA FINISH NAILERS"] },
  { name: "23ga Nailers", payload: "BLACKSTAR:TOOL-GROUP:23ga Nailers", categories: ["23GA PIN NAILERS"] },
  { name: "Framing Nailers", payload: "BLACKSTAR:TOOL-GROUP:Framing Nailers", categories: ["FRAMING NAILERS", "PLACEMENT NAILER", "PALM NAILER"] },
  { name: "Circular Saws", payload: "BLACKSTAR:TOOL-GROUP:Circular Saws", categories: ["CIRCULAR SAWS"] },
  { name: "Sawzalls", payload: "BLACKSTAR:TOOL-GROUP:Sawzalls", categories: ["SAWZALLS"] },
  { name: "Ramset", payload: "BLACKSTAR:TOOL-GROUP:Ramset", categories: ["RAMSETS"] },
  { name: "Staplers", payload: "BLACKSTAR:TOOL-GROUP:Staplers", categories: ["STAPLERS"] },
  { name: "Hammer Drills", payload: "BLACKSTAR:TOOL-GROUP:Hammer Drills", categories: ["HAMMER DRILLS"] },
  { name: "Coil Nailers", payload: "BLACKSTAR:TOOL-GROUP:Coil Nailers", categories: ["COIL NAILERS"] },
  { name: "Track Saws & Tracks", payload: "BLACKSTAR:TOOL-GROUP:Track Saws & Tracks", categories: ["TRACK SAWS", "55IN TRACK SAW TRACKS", "106IN TRACK SAW TRACKS"] },
  { name: "Impacts/Shears", payload: "BLACKSTAR:TOOL-GROUP:Impacts/Shears", categories: ["DRILLS/IMPACTS", "SHEARS", "RIGHT ANGLE DRILLS"], aliases: ["Drills/Impacts", "BLACKSTAR:TOOL-GROUP:Drills/Impacts"] },
  { name: "Jig Saws", payload: "BLACKSTAR:TOOL-GROUP:Jig Saws", categories: ["JIG SAWS"] },
  { name: "Sanders", payload: "BLACKSTAR:TOOL-GROUP:Sanders", categories: ["ORBITAL SANDERS", "BELT SANDERS"] },
  { name: "4' Ladder", payload: "BLACKSTAR:TOOL-GROUP:4' Ladder", categories: ["4' STEP LADDERS"] },
  { name: "6' Ladder", payload: "BLACKSTAR:TOOL-GROUP:6' Ladder", categories: ["6' STEP LADDERS"] },
  { name: "8' Ladder", payload: "BLACKSTAR:TOOL-GROUP:8' Ladder", categories: ["8' STEP LADDERS"] },
  { name: "10' Ladder", payload: "BLACKSTAR:TOOL-GROUP:10' Ladder", categories: ["10' STEP LADDERS"] },
  { name: "12' Ladder", payload: "BLACKSTAR:TOOL-GROUP:12' Ladder", categories: ["12' STEP LADDERS"] },
  { name: "Extension Ladders", payload: "BLACKSTAR:TOOL-GROUP:Extension Ladders", categories: ["16' EXTENSION LADDERS", "24' EXTENSION LADDERS", "32' EXTENSION LADDERS"] },
  { name: "Gang Boxes", payload: "BLACKSTAR:TOOL-GROUP:Gang Boxes", categories: ["GANG BOXES"] },
  { name: "Generators", payload: "BLACKSTAR:TOOL-GROUP:Generators", categories: ["GENERATORS"] },
  { name: "Board Carts", payload: "BLACKSTAR:TOOL-GROUP:Board Carts", categories: ["BOARD CARTS"] },
  { name: "Utility Cart", payload: "BLACKSTAR:TOOL-GROUP:Utility Cart", categories: ["UTILITY CARTS"] },
  { name: "Grinders", payload: "BLACKSTAR:TOOL-GROUP:Grinders", categories: ["GRINDERS"] },
  { name: "Table Saw", payload: "BLACKSTAR:TOOL-GROUP:Table Saw", categories: ["TABLE SAWS"] },
  { name: "Miter Saws", payload: "BLACKSTAR:TOOL-GROUP:Miter Saws", categories: ["MITER SAWS"] },
  { name: "Miter Saw Stands", payload: "BLACKSTAR:TOOL-GROUP:Miter Saw Stands", categories: ["MITER SAW STANDS"] },
  { name: "Step Ups", payload: "BLACKSTAR:TOOL-GROUP:Step Ups", categories: ["STEP UPS / 2 STEP LADDERS"] },
];

function toolQrKey(raw) {
  return String(raw || "").trim().replace(/[\u2018\u2019\u02BC]/g, "'").toLowerCase();
}

export function findToolQrGroup(raw) {
  const needle = toolQrKey(raw);
  if (!needle) return null;
  return TOOL_QR_GROUPS.find((group) => toolQrKey(group.name) === needle || toolQrKey(group.payload) === needle || (group.aliases || []).some((alias) => toolQrKey(alias) === needle)) || null;
}

export function toolsInQrGroup(tools, group) {
  if (!group) return [];
  const cats = new Set((group.categories || []).map((name) => toolQrKey(name)));
  return (tools || []).filter((tool) => cats.has(toolQrKey(tool.category)));
}

export function toolScanBlocked(tool) {
  const job = String(tool?.jobsite || "").toLowerCase();
  return job.includes("broken") || job.includes("missing") || job.includes("repair");
}

export function parseToolQr(raw) {
  const text = String(raw || "").trim();
  if (!text.toLowerCase().startsWith(TOOL_QR_PREFIX.toLowerCase())) return "";
  if (text.toLowerCase().startsWith(TOOL_QR_GROUP_PREFIX.toLowerCase())) return "";
  return text.slice(TOOL_QR_PREFIX.length).trim();
}

export function resolveToolScan(tools, raw) {
  const text = String(raw || "").trim();
  if (/blackstar:consumable/i.test(text)) return { ok: false, kind: "consumable", error: "Consumable stickers are scanned from Stock." };
  const group = findToolQrGroup(text);
  if (group) return { ok: true, kind: "group", group, tools: toolsInQrGroup(tools, group) };
  const code = parseToolQr(text) || text;
  const tool = (tools || []).find((row) => toolQrKey(row.toolCode) === toolQrKey(code) || toolQrKey(row.toolName) === toolQrKey(code));
  if (!tool) return { ok: false, kind: "tool", error: TOOL_QR_NOT_FOUND };
  return { ok: true, kind: "tool", tool };
}

export function addToolToBasket(basket, tool) {
  if (!tool) return { ok: false, error: TOOL_QR_NOT_FOUND, basket: basket || [] };
  if (toolScanBlocked(tool)) return { ok: false, error: TOOL_BASKET_BLOCKED, basket: basket || [] };
  if ((basket || []).some((row) => row.id === tool.id)) return { ok: false, error: TOOL_BASKET_DUPLICATE, basket: basket || [] };
  return { ok: true, basket: [...(basket || []), tool] };
}

export function managerSessionExpired(session, now = Date.now()) {
  if (!session || session.mode !== "manager") return false;
  if (!String(session.managerToken || "").trim()) return true;
  if (!session.expiresAt) return false;
  const at = Date.parse(session.expiresAt);
  return Number.isFinite(at) && at <= now;
}

const TOOL_VALUE_STATUSES = ["In Warehouse", "On Jobsite", "Assigned", "Repair/Broken", "Missing", "Unassigned", "Not in Tracker"];
const TOOL_VALUE_STATUS_LABELS = {
  "In Warehouse": "In warehouse",
  "On Jobsite": "On jobsites",
  Assigned: "Assigned",
  "Repair/Broken": "Repair/Broken",
  Missing: "Missing",
  Unassigned: "Unassigned",
  "Not in Tracker": "Not in Tracker",
};

function toolValueText(value) {
  return value == null ? "" : String(value).trim();
}

export function toolValuePrice(value) {
  if (value == null || value === "") return null;
  const amount = typeof value === "number" ? value : Number(String(value).replace(/[$,]/g, ""));
  if (!Number.isFinite(amount)) return null;
  return Math.round(amount * 100) / 100;
}

export function toolValueDate(value) {
  const text = toolValueText(value);
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) return "";
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(year, month - 1, day);
  if (check.getFullYear() !== year || check.getMonth() !== month - 1 || check.getDate() !== day) return "";
  return text;
}

export function formatToolValueDate(value) {
  const text = toolValueDate(value);
  if (!text) return "";
  const [, year, month, day] = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return `${Number(month)}/${Number(day)}/${year}`;
}

export function parseToolValues(data) {
  if (!data || data.ok !== true) {
    return { ok: false, error: toolValueText(data?.error || data?.message) || "Tool values are unavailable.", toolValues: [], count: 0 };
  }
  const rows = [];
  for (const raw of Array.isArray(data.toolValues) ? data.toolValues : []) {
    if (!raw || typeof raw !== "object") continue;
    const status = TOOL_VALUE_STATUSES.includes(toolValueText(raw.status)) ? toolValueText(raw.status) : "Unassigned";
    const basis = toolValueText(raw.priceBasis);
    rows.push({
      toolCode: toolValueText(raw.toolCode),
      toolName: toolValueText(raw.toolName),
      category: toolValueText(raw.category) || "Uncategorized",
      serial: toolValueText(raw.serial),
      brand: toolValueText(raw.brand),
      model: toolValueText(raw.model),
      originalPrice: toolValuePrice(raw.originalPrice),
      purchaseDate: toolValueDate(raw.purchaseDate),
      priceBasis: basis === "Exact model" || basis === "Close match" || basis === "Estimate" ? basis : "",
      sourceUrl: toolValueText(raw.sourceUrl),
      notes: toolValueText(raw.notes),
      sheetRow: Number(raw.sheetRow) || 0,
      trackerRow: Number(raw.trackerRow) || 0,
      matched: raw.matched === true,
      matchedBy: toolValueText(raw.matchedBy),
      status,
      jobsite: toolValueText(raw.jobsite),
    });
  }
  return { ok: true, toolValues: rows, count: Number(data.count) || rows.length, syncedAt: toolValueText(data.syncedAt) };
}

function addCents(total, price) {
  return total + Math.round(price * 100);
}

export function warehouseValueReport(rows) {
  const list = rows || [];
  let totalCents = 0;
  let pricedCount = 0;
  const byStatus = new Map();
  const byCategory = new Map();
  for (const row of list) {
    const price = row.originalPrice;
    if (price != null) {
      pricedCount += 1;
      totalCents = addCents(totalCents, price);
    }
    const status = byStatus.get(row.status) || { valueCents: 0, count: 0 };
    status.count += 1;
    if (price != null) status.valueCents = addCents(status.valueCents, price);
    byStatus.set(row.status, status);
    const category = byCategory.get(row.category) || { count: 0, pricedCount: 0, valueCents: 0 };
    category.count += 1;
    if (price != null) {
      category.pricedCount += 1;
      category.valueCents = addCents(category.valueCents, price);
    }
    byCategory.set(row.category, category);
  }
  const statuses = TOOL_VALUE_STATUSES.filter((status) => byStatus.has(status) || ["In Warehouse", "On Jobsite", "Assigned", "Repair/Broken", "Missing"].includes(status));
  return {
    totalValue: totalCents / 100,
    pricedCount,
    unpricedCount: list.length - pricedCount,
    toolCount: list.length,
    allUnpriced: list.length > 0 && pricedCount === 0,
    byStatus: statuses.map((status) => ({
      status,
      label: TOOL_VALUE_STATUS_LABELS[status] || status,
      value: (byStatus.get(status)?.valueCents || 0) / 100,
      count: byStatus.get(status)?.count || 0,
    })),
    byCategory: [...byCategory.entries()].map(([category, row]) => ({
      category,
      count: row.count,
      pricedCount: row.pricedCount,
      value: row.valueCents / 100,
    })).sort((a, b) => b.value - a.value || a.category.localeCompare(b.category)),
  };
}

export function toolValueKey(row) {
  return String(row?.sheetRow || "");
}

function usageNumber(value) {
  if (value == null || value === "") return null;
  const amount = Number(value);
  if (!Number.isFinite(amount)) return null;
  return Math.round(amount * 100) / 100;
}

export function formatUsageNumber(value, digits = 2) {
  if (value == null || value === "") return "-";
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "-";
  const rounded = Math.round(amount * (10 ** digits)) / (10 ** digits);
  return String(rounded);
}

export function suggestedReorderPoint(monthlyAvg) {
  if (monthlyAvg == null || monthlyAvg === "") return null;
  const amount = Number(monthlyAvg);
  if (!Number.isFinite(amount)) return null;
  return Math.ceil(amount);
}

export function parseConsumableUsage(data) {
  if (!data || data.ok !== true) {
    return { ok: false, error: toolValueText(data?.error || data?.message) || "Consumable usage is unavailable.", items: [] };
  }
  const items = [];
  for (const raw of Array.isArray(data.items) ? data.items : []) {
    if (!raw || typeof raw !== "object") continue;
    const monthly = (Array.isArray(raw.monthly) ? raw.monthly : []).map((row) => ({
      month: toolValueText(row?.month),
      used: usageNumber(row?.used) ?? 0,
      entries: Number(row?.entries) || 0,
    }));
    items.push({
      name: toolValueText(raw.name),
      category: toolValueText(raw.category) || "Uncategorized",
      unit: toolValueText(raw.unit),
      totalUsed: usageNumber(raw.totalUsed) ?? 0,
      monthlyAvg: usageNumber(raw.monthlyAvg),
      entries: Number(raw.entries) || 0,
      lastUsed: toolValueDate(raw.lastUsed),
      onHand: usageNumber(raw.onHand),
      monthsOfStockLeft: raw.monthsOfStockLeft == null || raw.monthsOfStockLeft === "" ? null : usageNumber(raw.monthsOfStockLeft),
      monthly,
      matched: raw.matched === true,
    });
  }
  return {
    ok: true,
    from: toolValueDate(data.from),
    to: toolValueDate(data.to),
    dataFrom: toolValueDate(data.dataFrom),
    dataTo: toolValueDate(data.dataTo),
    averageFrom: toolValueDate(data.averageFrom),
    averageTo: toolValueDate(data.averageTo),
    monthsCovered: usageNumber(data.monthsCovered),
    countedEntries: Number(data.countedEntries) || 0,
    excludedEntries: Number(data.excludedEntries) || 0,
    count: Number(data.count) || items.length,
    items,
    unmatched: Array.isArray(data.unmatched) ? data.unmatched : [],
    warnings: Array.isArray(data.warnings) ? data.warnings.map((row) => toolValueText(row)).filter(Boolean) : [],
  };
}

export function managerWriteBody(action, payload, managerToken) {
  const body = { action, payload: payload || {}, respond: "sections" };
  if (managerToken) body.managerToken = managerToken;
  return body;
}

export { WEB_APP_URL, SEP, INVALID, TOOL_VALUE_STATUSES };
