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
  return !!person && person.role === "foreman" && person.active;
}

export function refreshedAccess(roster, number, token) {
  const result = matchEmployee(roster, number);
  if (!result.ok) return null;
  const person = result.employee;
  return { employee: person, token: person.role === "foreman" && token ? token : null };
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
  const employeesPresent = data && Object.prototype.hasOwnProperty.call(data, "employees") && data.employees != null;
  const foremenPresent = data && Object.prototype.hasOwnProperty.call(data, "foremen") && data.foremen != null;
  const employees = employeesPresent ? peopleFromJson(data.employees, "employee") : [];
  const foremen = foremenPresent ? peopleFromJson(data.foremen, "foreman") : null;
  return {
    ok: data?.ok !== false,
    syncedAt: data?.syncedAt || null,
    error: data?.error || data?.message || null,
    tools: parseTools(data?.tracker),
    consumables: parseConsumables(data?.consumables),
    jobsites: collectJobsites(data?.tracker, data?.currentJobs),
    roster: employeesPresent ? mergeRoster(employees, foremen) : [],
    employeesPresent,
  };
}

export function certsUnavailable(message) {
  return /unknown action/i.test(String(message || ""));
}

const PREVIEW_CERT_NAMES = ["Doors", "Cabinets", "Blocking", "Accessories", "Trim"];

function previewPerson(number, name, marks) {
  return {
    number,
    name,
    certs: PREVIEW_CERT_NAMES.map((certName, index) => ({ name: certName, earned: marks[index] === "1" })),
  };
}

/** Demo stand-in until the warehouse adds certLeaderboard. Names and checks match the Certs sheet. */
export function previewCertLeaderboard() {
  return [
    previewPerson("001", "Andy Kreps", "11111"),
    previewPerson("004", "Cody Dalenberg", "00000"),
    previewPerson("008", "Dylan Spedowski", "11111"),
    previewPerson("010", "Ken Ruid", "00000"),
    previewPerson("002", "Aiden Gill", "11000"),
    previewPerson("003", "Cameron Mouland", "00000"),
    previewPerson("005", "Da'ieon Gant", "00000"),
    previewPerson("006", "Dan Ruid", "00000"),
    previewPerson("007", "Doug Houseman", "10101"),
    previewPerson("009", "Joel Carter", "11001"),
    previewPerson("011", "Landon Jones", "11000"),
    previewPerson("012", "Mark Van Schagen", "11111"),
    previewPerson("013", "Seth Baglia", "11111"),
    previewPerson("014", "Jeff Schwartz", "10100"),
    previewPerson("015", "Jesse Bliss", "10000"),
    previewPerson("016", "Dillon Tanis", "00000"),
    previewPerson("017", "Carter Dethloff", "00000"),
    previewPerson("018", "Phillip Nichols", "00000"),
    previewPerson("019", "Doston Jabborov", "00000"),
    previewPerson("020", "Santiago Chavaria-Stark", "10001"),
  ];
}

export function rankCertLeaderboard(people) {
  return [...(people || [])].sort((a, b) => {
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

export function parseLeaderboard(data) {
  if (!data || data.ok === false) {
    const error = data?.error || "Couldn't load the leaderboard.";
    if (certsUnavailable(error)) return { unavailable: true, people: previewCertLeaderboard(), preview: true, error: "" };
    return { unavailable: false, people: [], preview: false, error };
  }
  const people = (data.people || []).map((person) => ({
    number: String(person.number || "").trim(),
    name: String(person.name || "").trim(),
    certs: (person.certs || []).map((item) => ({
      name: String(item.name || "").trim(),
      earned: item.earned === true,
    })).filter((item) => item.name),
  })).filter((person) => person.name);
  return { unavailable: false, people, preview: false, error: "" };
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

export function isUpcoming(request, today) {
  if (!request?.neededBy || request.neededBy < today) return false;
  return request.status !== "Picked Up" && request.status !== "Denied";
}

export { WEB_APP_URL, SEP, INVALID };
