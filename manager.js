import {
  isWarehouse, isBroken, statusLabel, formatMoney, costSummaryReport, compareMonthsReport, jobsiteReport, completedJobDetail,
  localIsoDate, resolveToolScan, addToolToBasket, toolScanBlocked, consumableNamesMatch, canonicalConsumableName,
  warehouseValueReport, formatToolValueDate, toolValueKey, formatUsageNumber, suggestedReorderPoint,
} from "./logic.js?v=1.0.47";

const LAYOUTS = [
  "baseboard", "commercial_window_casing", "crown_molding", "door_hardware", "grab_bar_blocking",
  "hm_door_frame", "kitchen_L_blocking", "kitchen_blocking", "knockdown_frame", "prehung_interior_door", "prehung_mitered_casing",
];
const LEVELS = ["beginner", "moderate", "advanced"];
const CERTS = ["Doors", "Cabinets", "Blocking", "Accessories", "Trim"];

export function managerActive(session) {
  return session?.mode === "manager" && session.view !== "employee" && session.managerToken;
}

export function renderManager(ctx) {
  const { state, esc } = ctx;
  const page = state.managerPage || "overview";
  const body = pageBody(ctx, page);
  const reorder = (state.snapshot?.reorder || []).filter((row) => row.needsReorder).length;
  const pending = (state.managerRequests || []).filter((row) => String(row.status || "").toLowerCase() === "pending").length;
  return `<header class="header"><div class="header-row"><div>
      <p class="kicker">BLACKSTAR APP</p>
      <h2>${esc(pageTitle(page))}</h2>
      <p class="muted">${state.refreshing ? "Syncing…" : state.snapshot?.syncedAt ? `Synced ${esc(state.snapshot.syncedAt)}` : "Not synced yet"} · ${toolCount(state)} tools · ${foremanCount(state)} foremen · ${crewCount(state)} crew</p>
    </div>
    <button class="iconbtn" data-act="manager-menu" aria-label="Menu">☰</button>
    <button class="iconbtn" data-act="refresh" aria-label="Sync">↻</button>
  </div></header>
  ${state.banner ? `<div class="banner">${esc(state.banner)}</div>` : ""}
  <main class="pane">${body}</main>
  <nav class="nav manager-nav">
    ${navBtn("overview", "Overview", state)}
    ${navBtn("requests", "Requests", state, pending)}
    ${navBtn("search", "Search", state)}
    ${navBtn("tools", "Tools", state)}
    ${navBtn("stock", "Stock", state, reorder)}
  </nav>
  ${state.managerMenu ? drawer(ctx) : ""}`;
}

function navBtn(id, label, state, badge) {
  return `<button type="button" data-managerpage="${id}" class="${(state.managerPage || "overview") === id ? "on" : ""}">${label}${badge ? `<span class="badge">${badge}</span>` : ""}</button>`;
}

function pageTitle(page) {
  return ({
    overview: "Overview", requests: "Requests", historyreq: "Request History", search: "Search", tools: "Tools",
    stock: "Stock", reorder: "Reorder", log: "Consumables Log", breakdown: "Warehouse Breakdown", toolhistory: "Tool History",
    reports: "Jobsite Reports", warehousevalue: "Warehouse Value", consumableusage: "Most Used Consumables", fleet: "Fleet Management", certs: "Certifications", training: "Training Layouts", settings: "Settings & Sync",
  })[page] || "Blackstar App";
}

function toolCount(state) { return (state.snapshot?.tools || []).length; }
function foremanCount(state) { return (state.snapshot?.roster || []).filter((row) => row.role === "foreman" || row.isForeman).length; }
function crewCount(state) { return (state.snapshot?.roster || []).filter((row) => row.role !== "manager" && !row.isManager).length; }

function drawer(ctx) {
  const { state, esc } = ctx;
  const groups = [
    ["Requests", [["requests", "Requests"], ["historyreq", "Request History"]]],
    ["Warehouse", [["breakdown", "Warehouse Breakdown"], ["warehousevalue", "Warehouse Value"], ["toolhistory", "Tool History"]]],
    ["Warehouse Stock", [["stock", "Consumables"], ["reorder", "Reorder"], ["log", "Consumables Log"]]],
    ["Reports", [["reports", "Jobsite Reports"], ["consumableusage", "Most Used Consumables"]]],
    ["Fleet", [["fleet", "Fleet Management"]]],
    ["Training", [["certs", "Certifications"], ["training", "Training Layouts"]]],
    ["App", [["employee-view", "Employee / Foreman View"], ["updates", "Check for Updates"], ["settings", "Settings & Sync"], ["signout", "Sign Out"]]],
  ];
  return `<div class="drawer"><div class="drawer-panel">
    <h2>Blackstar App</h2>
    <p class="muted">${toolCount(state)} tools · ${foremanCount(state)} foremen · ${crewCount(state)} crew</p>
    ${groups.map(([title, pages]) => `<h3>${esc(title)}</h3>${pages.map(([id, label]) => `<button type="button" class="drawer-link" data-managerpage="${id}">${esc(label)}</button>`).join("")}`).join("")}
    <button type="button" class="textbtn" data-act="manager-menu">Close</button>
  </div></div>`;
}

function pageBody(ctx, page) {
  if (page === "requests" || page === "historyreq") return requestsPage(ctx, page === "historyreq");
  if (page === "search") return searchPage(ctx);
  if (page === "tools") return toolsPage(ctx);
  if (page === "stock" || page === "reorder") return stockPage(ctx, page === "reorder");
  if (page === "log") return logPage(ctx);
  if (page === "breakdown") return breakdownPage(ctx);
  if (page === "toolhistory") return historyPage(ctx);
  if (page === "reports") return ctx.reportCards();
  if (page === "warehousevalue") return warehouseValuePage(ctx);
  if (page === "consumableusage") return consumableUsagePage(ctx);
  if (page === "fleet") return fleetPage(ctx);
  if (page === "certs") return certsPage(ctx);
  if (page === "training") return trainingPage(ctx);
  if (page === "settings") return settingsPage(ctx);
  return overviewPage(ctx);
}

function overviewPage(ctx) {
  const { state, esc } = ctx;
  const tools = state.snapshot?.tools || [];
  const checked = tools.filter((tool) => !isWarehouse(tool) && !isBroken(tool.jobsite)).length;
  const bubble = state.overviewBubble || (checked ? "out" : "owned");
  const low = (state.snapshot?.reorder || []).filter((row) => row.needsReorder);
  const pending = (state.managerRequests || []).filter((row) => String(row.status || "").toLowerCase() === "pending");
  const cards = [
    ["owned", "Total Owned", tools.length],
    ["out", "Checked Out", checked],
    ["warehouse", "In Warehouse", tools.filter((tool) => isWarehouse(tool)).length],
    ["pending", "Pending Requests", pending.length],
    ["low", "Low Stock", low.length],
    ["history", "History", (state.snapshot?.history || []).length],
  ];
  const query = String(state.managerQuery || "").trim().toLowerCase();
  let rows = "";
  if (bubble === "pending") {
    rows = pending.filter((row) => !query || JSON.stringify(row).toLowerCase().includes(query)).map((row) => `<button class="report-row" data-managerrequest="${esc(row.requestId || row.id)}"><span><strong>${esc(row.jobsite || row.foreman || "Request")}</strong><small>${esc(row.status || "Pending")}</small></span></button>`).join("");
  } else if (bubble === "low") {
    rows = low.filter((row) => !query || row.name.toLowerCase().includes(query)).map((row) => `<button class="report-row" data-managerstock="${esc(row.name)}"><span><strong>${esc(row.name)}</strong><small>Order ${esc(row.qtyToOrder)}</small></span></button>`).join("");
  } else if (bubble === "history") {
    rows = (state.snapshot?.history || []).filter((row) => !query || `${row.toolName} ${row.toolCode} ${row.jobsite}`.toLowerCase().includes(query)).slice(0, 40).map((row) => `<article class="card"><div class="grow"><strong>${esc(row.toolName)}</strong><small>${esc(row.date)} · ${esc(row.toolCode)} · ${esc(row.jobsite)}</small></div></article>`).join("");
  } else {
    const list = tools.filter((tool) => {
      if (bubble === "warehouse" && !isWarehouse(tool)) return false;
      if (bubble === "out" && (isWarehouse(tool) || isBroken(tool.jobsite))) return false;
      if (!query) return true;
      return `${tool.toolName} ${tool.toolCode} ${tool.jobsite} ${tool.employee}`.toLowerCase().includes(query);
    });
    rows = list.map((tool) => toolRow(ctx, tool)).join("");
  }
  return `<div class="kpi-grid">${cards.map(([id, label, value]) => `<button type="button" class="kpi ${bubble === id ? "on" : ""}" data-overview="${id}"><span>${label}</span><strong>${value}</strong></button>`).join("")}</div>
    <input class="search" data-managerquery value="${esc(state.managerQuery || "")}" placeholder="Search this view">
    ${rows || `<p class="muted" style="padding:16px">Nothing in this view.</p>`}`;
}

function toolRow(ctx, tool) {
  const { esc, state } = ctx;
  const picked = (state.managerSelected || []).includes(tool.id);
  return `<article class="card tool-card${picked ? " picked" : ""}" data-hold="manager-tool" data-id="${esc(tool.id)}">
    ${state.managerSelect ? `<span class="pick-mark">${picked ? "☑" : "☐"}</span>` : ""}
    <div class="grow"><strong>${esc(tool.toolName)}</strong><small>${esc(tool.toolCode)} · ${esc(statusLabel(tool))}</small></div>
    <button class="compact" data-managertool="${esc(tool.id)}">Open</button>
  </article>`;
}

function toolsPage(ctx) {
  const { state, esc } = ctx;
  if (state.managerTool) return toolEditor(ctx, state.managerTool);
  const query = String(state.managerQuery || "").trim().toLowerCase();
  const status = state.toolStatus || "all";
  const tools = (state.snapshot?.tools || []).filter((tool) => {
    if (status === "warehouse" && !isWarehouse(tool)) return false;
    if (status === "jobsite" && (isWarehouse(tool) || isBroken(tool.jobsite) || String(tool.employee || "").trim())) return false;
    if (status === "assigned" && !String(tool.employee || "").trim()) return false;
    if (status === "broken" && !String(tool.jobsite || "").toLowerCase().includes("broken") && !String(tool.jobsite || "").toLowerCase().includes("repair")) return false;
    if (status === "missing" && !String(tool.jobsite || "").toLowerCase().includes("missing")) return false;
    if (state.toolJobsite && tool.jobsite !== state.toolJobsite) return false;
    if (state.toolEmployee && tool.employee !== state.toolEmployee) return false;
    if (state.toolCategory && tool.category !== state.toolCategory) return false;
    if (!query) return true;
    return `${tool.toolName} ${tool.toolCode} ${tool.jobsite} ${tool.employee}`.toLowerCase().includes(query);
  });
  const chips = [["all", "All"], ["warehouse", "In Warehouse"], ["jobsite", "On Jobsite"], ["assigned", "Assigned"], ["broken", "Broken"], ["missing", "Missing"]];
  return `<div class="scan-actions" style="margin:8px 16px"><button class="primary" data-act="tool-scan">Scan QR</button><button class="compact" data-act="tool-add">Add tool</button></div>
    <input class="search" data-managerquery value="${esc(state.managerQuery || "")}" placeholder="Search name, code, jobsite, or employee">
    <div class="seg chip-row">${chips.map(([id, label]) => `<button type="button" data-toolstatus="${id}" class="${status === id ? "on" : ""}">${label}</button>`).join("")}</div>
    ${state.managerSelect ? `<div class="scan-actions" style="margin:8px 16px"><button class="compact" data-act="manager-batch" data-mode="checkout">Check out</button><button class="compact" data-act="manager-batch" data-mode="transfer">Transfer</button><button class="compact" data-act="manager-batch" data-mode="return">Return</button></div>` : ""}
    ${tools.map((tool) => toolRow(ctx, tool)).join("") || `<p class="muted" style="padding:16px">No tools match.</p>`}
    ${basketBar(ctx)}`;
}

function toolEditor(ctx, id) {
  const { state, esc } = ctx;
  const tool = (state.snapshot?.tools || []).find((row) => row.id === id) || state.toolDraft || {};
  const draft = state.toolDraft || tool;
  return `<form class="panel" data-form="manager-tool" style="margin:8px 16px">
    <h2>${tool.id ? "Edit tool" : "Add tool"}</h2>
    ${["toolName", "toolCode", "jobsite", "employee", "notes", "dateOfPurchase", "serialNumber", "section", "group"].map((key) => `<label>${key}</label><input class="field" name="${key}" value="${esc(draft[key] || "")}">`).join("")}
    <button class="primary" type="submit">Save</button>
    ${tool.id && !isWarehouse(tool) ? `<button class="compact" type="button" data-act="manager-return" data-id="${esc(tool.id)}">Return to warehouse</button>` : ""}
    <button class="textbtn" type="button" data-act="manager-back">Back</button>
  </form>`;
}

function basketBar(ctx) {
  const count = (ctx.state.toolBasket || []).length;
  if (!count) return "";
  return `<div class="basket-bar"><strong>${count} in basket</strong><button class="compact" data-act="tool-basket">Review</button><button class="primary" data-act="tool-assign">Assign</button></div>`;
}

function stockPage(ctx, reorderOnly) {
  const { state, esc } = ctx;
  const query = String(state.managerQuery || "").trim().toLowerCase();
  const reorder = new Map((state.snapshot?.reorder || []).map((row) => [canonicalConsumableName(row.name).toLowerCase(), row]));
  const items = (state.snapshot?.consumables || []).filter((item) => {
    const row = reorder.get(canonicalConsumableName(item.name).toLowerCase());
    if (reorderOnly && !row?.needsReorder) return false;
    if (!query) return true;
    return consumableNamesMatch(item.name, query) || item.name.toLowerCase().includes(query) || String(item.category || "").toLowerCase().includes(query);
  });
  return `<div class="seg"><button type="button" data-managerpage="stock" class="${reorderOnly ? "" : "on"}">Stock</button><button type="button" data-managerpage="reorder" class="${reorderOnly ? "on" : ""}">Reorder</button></div>
    <div class="scan-actions" style="margin:8px 16px"><button class="primary" data-act="scan-qr">Scan QR</button></div>
    <input class="search" data-managerquery value="${esc(state.managerQuery || "")}" placeholder="Search consumables">
    ${items.map((item) => `<button class="report-row" data-managerstock="${esc(item.name)}"><span><strong>${esc(item.name)}</strong><small>${esc(item.onHand || "")}</small></span></button>`).join("") || `<p class="muted" style="padding:16px">No items match.</p>`}`;
}

function logPage(ctx) {
  const { state, esc } = ctx;
  const query = String(state.managerQuery || "").trim().toLowerCase();
  const direction = state.logDirection || "all";
  const rows = (state.snapshot?.consumablesLog || []).filter((row) => {
    if (direction !== "all" && String(row.direction).toLowerCase() !== direction) return false;
    if (state.logPerson && !String(row.employee || "").toLowerCase().includes(state.logPerson.toLowerCase())) return false;
    if (!query) return true;
    return `${row.item} ${row.employee} ${row.jobsite} ${row.direction}`.toLowerCase().includes(query) || consumableNamesMatch(row.item, query);
  });
  return `<input class="search" data-managerquery value="${esc(state.managerQuery || "")}" placeholder="Search the log">
    <div class="seg chip-row">${["all", "out", "received", "returned"].map((id) => `<button type="button" data-logdir="${id}" class="${direction === id ? "on" : ""}">${id}</button>`).join("")}</div>
    <button class="primary" data-act="manager-log" style="margin:8px 16px">Log transaction</button>
    ${rows.slice(0, 80).map((row) => `<article class="card"><div class="grow"><strong>${esc(row.item)}</strong><small>${esc(row.date)} · ${esc(row.employee || "No employee")} · ${esc(row.direction)} · ${esc(row.qty)}</small></div>${row.sheetRow >= 3 ? `<button class="compact" data-editlog="${row.sheetRow}">Edit</button>` : ""}</article>`).join("")}`;
}

function requestsPage(ctx, history) {
  const { state, esc } = ctx;
  if (state.managerRequest) return requestDetail(ctx, state.managerRequest, history);
  const filter = state.requestFilter || (history ? "all" : "pending");
  const query = String(state.managerQuery || "").trim().toLowerCase();
  const rows = (state.managerRequests || []).filter((row) => {
    const status = String(row.status || "").toLowerCase();
    if (!history && isOldCompleted(row)) return false;
    if (filter !== "all" && !status.includes(filter.replace("approved", "approved"))) return false;
    if (filter === "approved" && !(status.includes("approved") || status.includes("staged"))) return false;
    if (!query) return true;
    return JSON.stringify(row).toLowerCase().includes(query);
  });
  const filters = history ? ["all", "pending", "approved", "picked", "denied", "cancelled", "mixed"] : ["pending", "approved", "picked", "denied", "cancelled"];
  return `<input class="search" data-managerquery value="${esc(state.managerQuery || "")}" placeholder="Search foreman, jobsite, or item">
    <div class="seg chip-row">${filters.map((id) => `<button type="button" data-reqfilter="${id}" class="${filter === id ? "on" : ""}">${id}</button>`).join("")}</div>
    ${rows.map((row) => `<button class="report-row" data-managerrequest="${esc(row.requestId || row.id)}"><span><strong>${esc(row.jobsite || "Request")}</strong><small>${esc(row.foreman || row.employee || "")} · ${esc(row.status || "")}</small></span></button>`).join("") || `<p class="muted" style="padding:16px">No requests.</p>`}`;
}

function isOldCompleted(row) {
  const status = String(row.status || "").toLowerCase();
  if (!["picked up", "denied", "cancelled", "completed"].some((item) => status.includes(item))) return false;
  const stamp = Date.parse(row.updatedAt || row.decidedAt || row.date || "");
  return Number.isFinite(stamp) && Date.now() - stamp > 30 * 86400000;
}

function requestDetail(ctx, id, history) {
  const { state, esc } = ctx;
  const row = (state.managerRequests || []).find((item) => String(item.requestId || item.id) === String(id));
  if (!row) return `<button class="textbtn" data-act="manager-back">Back</button><p class="muted" style="padding:16px">Request not found.</p>`;
  const items = row.items || [];
  return `<button class="textbtn" data-act="manager-back">Back</button>
    <div class="report-head"><h2>${esc(row.jobsite || "Request")}</h2></div>
    <p class="muted" style="padding:0 16px">${esc(row.foreman || row.employee || "")} · ${esc(row.status || "")}</p>
    ${items.map((item) => `<article class="card"><div class="grow"><strong>${esc(item.name || item.item)}</strong><small>Qty ${esc(item.qty || item.quantity || "")} · ${esc(item.status || "")}${item.shortfall ? ` · short ${esc(item.shortfall)}` : ""}</small></div></article>`).join("")}
    <label style="margin:8px 16px;display:block">Warehouse note</label>
    <input class="field" data-warehousenote value="${esc(state.warehouseNote || row.warehouseNote || "")}">
    <div class="scan-actions" style="margin:8px 16px">
      <button class="compact" data-reqstatus="Approved">Approve / Stage</button>
      <button class="compact" data-reqstatus="Picked Up">Mark Picked Up</button>
      <button class="compact" data-reqstatus="Denied">Deny</button>
      <button class="compact" data-reqstatus="Pending">Reset to Pending</button>
    </div>
    ${history ? "" : ""}`;
}

function searchPage(ctx) {
  const { state, esc } = ctx;
  const query = String(state.managerQuery || "").trim().toLowerCase();
  if (!query) return `<input class="search" data-managerquery value="" placeholder="Search tools, consumables, jobs, history">`;
  const tools = (state.snapshot?.tools || []).filter((tool) => `${tool.toolName} ${tool.toolCode} ${tool.jobsite}`.toLowerCase().includes(query)).slice(0, 12);
  const items = (state.snapshot?.consumables || []).filter((item) => item.name.toLowerCase().includes(query) || consumableNamesMatch(item.name, query)).slice(0, 12);
  const jobs = (state.snapshot?.jobsites || []).filter((name) => name.toLowerCase().includes(query)).slice(0, 8);
  const history = (state.snapshot?.history || []).filter((row) => `${row.toolName} ${row.toolCode} ${row.jobsite}`.toLowerCase().includes(query)).slice(0, 8);
  return `<input class="search" data-managerquery value="${esc(state.managerQuery || "")}" placeholder="Search tools, consumables, jobs, history">
    <h3 class="report-label">Tools</h3>${tools.map((tool) => `<button class="report-row" data-managertool="${esc(tool.id)}"><span><strong>${esc(tool.toolName)}</strong><small>${esc(tool.toolCode)}</small></span></button>`).join("") || `<p class="muted past-hint">None</p>`}
    <h3 class="report-label">Consumables</h3>${items.map((item) => `<button class="report-row" data-managerstock="${esc(item.name)}"><span><strong>${esc(item.name)}</strong></span></button>`).join("") || `<p class="muted past-hint">None</p>`}
    <h3 class="report-label">Jobs</h3>${jobs.map((name) => `<p class="past-hint">${esc(name)}</p>`).join("") || `<p class="muted past-hint">None</p>`}
    <h3 class="report-label">History</h3>${history.map((row) => `<p class="past-hint">${esc(row.date)} · ${esc(row.toolCode)} · ${esc(row.jobsite)}</p>`).join("") || `<p class="muted past-hint">None</p>`}`;
}

function breakdownPage(ctx) {
  const { state, esc } = ctx;
  const query = String(state.managerQuery || "").trim().toLowerCase();
  const tools = (state.snapshot?.tools || []).filter((tool) => !query || `${tool.toolName} ${tool.category}`.toLowerCase().includes(query));
  const counts = {
    warehouse: tools.filter((tool) => isWarehouse(tool)).length,
    jobsite: tools.filter((tool) => !isWarehouse(tool) && !isBroken(tool.jobsite) && !String(tool.employee || "").trim()).length,
    assigned: tools.filter((tool) => String(tool.employee || "").trim()).length,
    broken: tools.filter((tool) => String(tool.jobsite || "").toLowerCase().includes("broken")).length,
    missing: tools.filter((tool) => String(tool.jobsite || "").toLowerCase().includes("missing")).length,
    owned: tools.length,
  };
  return `<input class="search" data-managerquery value="${esc(state.managerQuery || "")}" placeholder="Search tools or categories">
    <div class="kpi-grid">${Object.entries({ warehouse: "In warehouse", jobsite: "On jobsites", assigned: "Assigned", broken: "Broken", missing: "Missing", owned: "Total owned" }).map(([id, label]) => `<article class="kpi"><span>${label}</span><strong>${counts[id]}</strong></article>`).join("")}</div>
    ${tools.slice(0, 60).map((tool) => `<article class="card"><div class="grow"><strong>${esc(tool.toolName)}</strong><small>${esc(tool.category)} · ${esc(statusLabel(tool))}</small></div></article>`).join("")}`;
}

function historyPage(ctx) {
  const { state, esc } = ctx;
  const query = String(state.managerQuery || "").trim().toLowerCase();
  const rows = (state.snapshot?.history || []).filter((row) => !query || `${row.toolName} ${row.toolCode} ${row.jobsite} ${row.employee}`.toLowerCase().includes(query));
  return `<input class="search" data-managerquery value="${esc(state.managerQuery || "")}" placeholder="Search tool history">
    ${rows.slice(0, 80).map((row) => `<article class="card"><div class="grow"><strong>${esc(row.toolName)}</strong><small>${esc(row.date)} · ${esc(row.toolCode)} · ${esc(row.jobsite)} · ${esc(row.employee)}</small></div></article>`).join("")}`;
}

function warehouseValuePage(ctx) {
  const { state, esc } = ctx;
  const rows = state.toolValues?.toolValues || [];
  const report = warehouseValueReport(rows);
  if (state.toolValueRow) return warehouseValueDetail(ctx, rows.find((row) => toolValueKey(row) === String(state.toolValueRow)));
  const query = String(state.managerQuery || "").trim().toLowerCase();
  const status = state.toolValueStatus || "All";
  const category = state.toolValueCategory || "All";
  const shown = rows.filter((row) => {
    if (status !== "All" && row.status !== status) return false;
    if (category !== "All" && row.category !== category) return false;
    if (!query) return true;
    return `${row.toolName} ${row.toolCode} ${row.category} ${row.status} ${row.jobsite} ${row.serial} ${row.brand} ${row.model}`.toLowerCase().includes(query);
  });
  const priceText = (row) => row.originalPrice == null ? "Not priced" : formatMoney(row.originalPrice);
  return `${state.toolValuesError ? `<p class="danger" style="padding:8px 16px">${esc(state.toolValuesError)}</p>` : ""}
    ${report.allUnpriced ? `<p class="help" style="padding:8px 16px">No prices entered yet. Add Original Price in the Tool Values tab of the Tool Tracker sheet and they'll total here.</p>` : ""}
    <div class="kpi-grid">
      <article class="kpi"><span>Total original value</span><strong>${esc(formatMoney(report.totalValue))}</strong></article>
      <article class="kpi"><span>Tools priced</span><strong>${report.pricedCount} of ${report.toolCount}</strong></article>
      <article class="kpi"><span>Unpriced</span><strong>${report.unpricedCount}</strong></article>
    </div>
    <h3 class="report-label">By status</h3>
    <div class="kpi-grid">${report.byStatus.map((row) => `<button type="button" class="kpi ${status === row.status ? "on" : ""}" data-valuestatus="${esc(row.status)}"><span>${esc(row.label)}</span><strong>${esc(formatMoney(row.value))}</strong><small>${row.count} tools</small></button>`).join("")}</div>
    <h3 class="report-label">By category</h3>
    ${report.byCategory.map((row) => `<button type="button" class="report-row" data-valuecategory="${esc(row.category)}"><span><strong>${esc(row.category)}</strong><small>${row.count} tools · ${row.pricedCount} priced</small></span><b>${esc(formatMoney(row.value))}</b></button>`).join("") || `<p class="muted past-hint">No categories yet.</p>`}
    <h3 class="report-label">Tools</h3>
    <input class="search" data-managerquery value="${esc(state.managerQuery || "")}" placeholder="Search tools">
    <p class="muted past-hint">${shown.length} shown</p>
    ${shown.map((row) => `<button type="button" class="report-row" data-toolvalue="${esc(toolValueKey(row))}"><span><strong>${esc(row.toolName || "—")}</strong><small>${esc(row.toolCode || "—")} · ${esc(row.category)} · ${esc(row.status)}${row.jobsite ? ` · ${esc(row.jobsite)}` : ""}${row.purchaseDate ? ` · ${esc(formatToolValueDate(row.purchaseDate))}` : ""}</small></span><b>${esc(priceText(row))}</b></button>`).join("") || `<p class="muted past-hint">No tools match.</p>`}`;
}

function warehouseValueDetail(ctx, row) {
  const { esc } = ctx;
  if (!row) return `<button class="textbtn" data-act="manager-back">Back</button><p class="muted" style="padding:16px">Tool value not found.</p>`;
  const price = row.originalPrice == null ? "Not priced" : formatMoney(row.originalPrice);
  const source = /^https?:\/\//i.test(row.sourceUrl) ? `<a href="${esc(row.sourceUrl)}" target="_blank" rel="noreferrer">${esc(row.sourceUrl)}</a>` : esc(row.sourceUrl || "—");
  return `<button class="textbtn" data-act="manager-back">Back</button>
    <div class="report-head"><h2>${esc(row.toolName || "Tool")}</h2></div>
    <p class="report-hero">${esc(price)}</p>
    <div class="fact-grid">
      <div><span>Code</span><b>${esc(row.toolCode || "—")}</b></div>
      <div><span>Category</span><b>${esc(row.category || "—")}</b></div>
      <div><span>Status</span><b>${esc(row.status || "—")}</b></div>
      <div><span>Jobsite</span><b>${esc(row.jobsite || "—")}</b></div>
      <div><span>Purchase date</span><b>${esc(formatToolValueDate(row.purchaseDate) || "—")}</b></div>
      <div><span>Serial</span><b>${esc(row.serial || "—")}</b></div>
      <div><span>Brand</span><b>${esc(row.brand || "—")}</b></div>
      <div><span>Model</span><b>${esc(row.model || "—")}</b></div>
      <div><span>Price basis</span><b>${esc(row.priceBasis || "—")}</b></div>
    </div>
    <h3 class="report-label">Source URL</h3>
    <p class="past-hint">${source}</p>
    <h3 class="report-label">Notes</h3>
    <p class="past-hint">${esc(row.notes || "—")}</p>`;
}

function usageAmount(value, unit) {
  if (value == null) return "-";
  return `${formatUsageNumber(value)}${unit ? ` ${unit}` : ""}`;
}

function monthLabel(month) {
  const match = String(month || "").match(/^(\d{4})-(\d{2})$/);
  if (!match) return month || "-";
  return `${Number(match[2])}/${match[1].slice(2)}`;
}

function consumableUsagePage(ctx) {
  const { state, esc } = ctx;
  const report = state.consumableUsage;
  const items = report?.items || [];
  if (state.usageItem) return consumableUsageDetail(ctx, items.find((row) => row.name === state.usageItem));
  const months = Number(state.usageMonths) || 12;
  const query = String(state.usageQuery || "").trim().toLowerCase();
  const category = state.usageCategory || "All";
  const categories = [...new Set(items.map((row) => row.category).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const shown = items.filter((row) => {
    if (state.hideUnused !== false && !(row.totalUsed > 0)) return false;
    if (category !== "All" && row.category !== category) return false;
    if (!query) return true;
    return `${row.name} ${row.category} ${row.unit}`.toLowerCase().includes(query);
  });
  const covered = report?.monthsCovered;
  const shortHistory = covered != null && covered < months;
  return `${state.consumableUsageError ? `<p class="danger" style="padding:8px 16px">${esc(state.consumableUsageError)}</p>` : ""}
    <label class="usage-label">Range</label>
    <select class="field" data-usagemonths>
      <option value="12" ${months === 12 ? "selected" : ""}>Last 12 months</option>
      <option value="6" ${months === 6 ? "selected" : ""}>Last 6 months</option>
      <option value="3" ${months === 3 ? "selected" : ""}>Last 3 months</option>
    </select>
    <p class="help" style="padding:0 16px">History since ${esc(formatToolValueDate(report?.dataFrom) || "-")}</p>
    ${shortHistory ? `<p class="help" style="padding:4px 16px 0">Averages use the ${esc(formatUsageNumber(covered))} months of history so far.</p>` : ""}
    <label class="usage-label">Category</label>
    <select class="field" data-usagecategory>
      <option value="All" ${category === "All" ? "selected" : ""}>All</option>
      ${categories.map((name) => `<option value="${esc(name)}" ${category === name ? "selected" : ""}>${esc(name)}</option>`).join("")}
    </select>
    <input class="search" data-usagequery value="${esc(state.usageQuery || "")}" placeholder="Search consumables">
    <label class="usage-toggle"><input type="checkbox" data-hideunused ${state.hideUnused !== false ? "checked" : ""}> Hide unused</label>
    ${shown.map((row, index) => {
      const low = row.monthsOfStockLeft != null && row.monthsOfStockLeft < 1;
      return `<button type="button" class="report-row usage-row${low ? " usage-low" : ""}" data-usageitem="${esc(row.name)}">
        <span class="usage-rank">${index + 1}</span>
        <span><strong>${esc(row.name || "-")}</strong><small>${esc(row.category)} · Used ${esc(usageAmount(row.totalUsed, row.unit))} · Avg/month ${esc(usageAmount(row.monthlyAvg, row.unit))}</small><small>On hand ${esc(usageAmount(row.onHand, row.unit))} · Months of stock left ${esc(row.monthsOfStockLeft == null ? "-" : formatUsageNumber(row.monthsOfStockLeft, 1))}</small></span>
      </button>`;
    }).join("") || `<p class="muted past-hint">No consumables match.</p>`}`;
}

function consumableUsageDetail(ctx, row) {
  const { esc } = ctx;
  if (!row) return `<button class="textbtn" data-act="manager-back">Back</button><p class="muted" style="padding:16px">Consumable not found.</p>`;
  const monthly = row.monthly || [];
  const max = Math.max(0, ...monthly.map((item) => Number(item.used) || 0));
  const reorder = suggestedReorderPoint(row.monthlyAvg);
  return `<button class="textbtn" data-act="manager-back">Back</button>
    <div class="report-head"><h2>${esc(row.name || "Consumable")}</h2></div>
    <p class="muted past-hint">${esc(row.category)}${row.unit ? ` · ${esc(row.unit)}` : ""}</p>
    <div class="usage-chart" aria-label="Monthly usage">
      ${monthly.map((item) => `<div class="usage-bar"><i style="height:${max ? Math.max(4, Math.round((Number(item.used) || 0) / max * 72)) : 4}px"></i><span>${esc(monthLabel(item.month))}</span><b>${esc(formatUsageNumber(item.used))}</b></div>`).join("") || `<p class="muted past-hint">No monthly history.</p>`}
    </div>
    <div class="fact-grid">
      <div><span>Last used</span><b>${esc(formatToolValueDate(row.lastUsed) || "-")}</b></div>
      <div><span>Entries</span><b>${esc(String(row.entries || 0))}</b></div>
      <div><span>Used</span><b>${esc(usageAmount(row.totalUsed, row.unit))}</b></div>
      <div><span>Avg/month</span><b>${esc(usageAmount(row.monthlyAvg, row.unit))}</b></div>
    </div>
    <p class="help" style="padding:8px 16px">Suggested reorder point to cover 1 month: ${esc(reorder == null ? "-" : `${reorder}${row.unit ? ` ${row.unit}` : ""}`)}. Rough guide based on usage so far.</p>`;
}

function fleetPage(ctx) {
  const { state, esc } = ctx;
  const fleet = state.fleet || { vehicles: [] };
  const query = String(state.managerQuery || "").trim().toLowerCase();
  if (state.fleetVehicle) return fleetDetail(ctx, state.fleetVehicle);
  const vehicles = (fleet.vehicles || []).filter((vehicle) => !query || JSON.stringify(vehicle).toLowerCase().includes(query));
  return `<input class="search" data-managerquery value="${esc(state.managerQuery || "")}" placeholder="Search vehicles and service logs">
    ${state.fleetError ? `<p class="danger" style="padding:0 16px">${esc(state.fleetError)}</p>` : ""}
    ${vehicles.map((vehicle) => `<button class="report-row" data-fleet="${esc(vehicle.name)}"><span><strong>${esc(vehicle.name)}</strong><small>${esc(vehicle.info?.meterType || vehicle.meterType || "")} · ${esc(vehicle.info?.reading || vehicle.reading || "")} · next ${esc(vehicle.nextDue || vehicle.info?.nextDue || "")}</small></span></button>`).join("") || `<p class="muted" style="padding:16px">No vehicles.</p>`}`;
}

function fleetDetail(ctx, name) {
  const { state, esc } = ctx;
  const vehicle = (state.fleet?.vehicles || []).find((row) => row.name === name) || { name, info: {} };
  const info = vehicle.info || vehicle;
  return `<button class="textbtn" data-act="manager-back">Back</button>
    <form class="panel" data-form="fleet-vehicle" style="margin:8px 16px">
      <h2>${esc(name)}</h2>
      <label>Year / make / model</label><input class="field" name="yearMakeModel" value="${esc(info.yearMakeModel || "")}">
      <label>VIN</label><input class="field" name="vin" value="${esc(info.vin || "")}">
      <label>Plate</label><input class="field" name="plate" value="${esc(info.plate || "")}">
      <label>Reading</label><input class="field" name="reading" value="${esc(info.reading || "")}">
      <button class="primary" type="submit">Save vehicle</button>
    </form>
    <button class="compact" data-act="fleet-add" style="margin:8px 16px">Add service entry</button>
    ${(vehicle.entries || vehicle.logs || []).map((entry) => `<article class="card"><div class="grow"><strong>${esc(entry.serviceType || entry.type || "Service")}</strong><small>${esc(entry.date || "")} · ${esc(entry.meter || "")}</small></div><button class="compact" data-fleetdelete="${esc(entry.id || entry.row || "")}">Delete</button></article>`).join("")}`;
}

function certsPage(ctx) {
  const { state, esc } = ctx;
  const data = state.managerCerts || { employees: [], certs: CERTS };
  const query = String(state.managerQuery || "").trim().toLowerCase();
  const view = state.managerCertView || "people";
  const people = (data.employees || []).filter((person) => (state.showInactive || person.active !== false) && (!query || `${person.name} ${person.number}`.toLowerCase().includes(query)))
    .sort((a, b) => Number(b.role === "foreman" || b.isForeman) - Number(a.role === "foreman" || a.isForeman) || String(a.name).localeCompare(b.name));
  return `<div class="seg"><button type="button" data-managercert="people" class="${view === "people" ? "on" : ""}">People</button><button type="button" data-managercert="cert" class="${view === "cert" ? "on" : ""}">By cert</button></div>
    <input class="search" data-managerquery value="${esc(state.managerQuery || "")}" placeholder="Search name or number">
    <label class="past-hint"><input type="checkbox" data-showinactive ${state.showInactive ? "checked" : ""}> Show inactive</label>
    ${view === "cert" ? CERTS.map((cert) => `<h3 class="report-label">${esc(cert)}</h3>${people.filter((person) => person.certs?.[cert]).map((person) => `<p class="past-hint">${esc(person.name)}</p>`).join("")}`).join("") : people.map((person) => `<article class="card"><div class="grow"><strong>${esc(person.name)}</strong><small>#${esc(person.number)} · ${esc(person.role || "")}</small><div class="seg chip-row">${CERTS.map((cert) => `<button type="button" data-certtoggle="${esc(person.number)}" data-cert="${esc(cert)}" class="${person.certs?.[cert] ? "on" : ""}">${esc(cert)}</button>`).join("")}</div></div></article>`).join("")}`;
}

function trainingPage(ctx) {
  const { state, esc } = ctx;
  const level = state.trainingLevel || "beginner";
  if (state.trainingOpen) return `<button class="textbtn" data-act="manager-back">Back</button><img class="layout-zoom" src="training-layouts/${esc(state.trainingOpen)}" alt="Training layout">`;
  return `<div class="seg">${LEVELS.map((id) => `<button type="button" data-level="${id}" class="${level === id ? "on" : ""}">${id}</button>`).join("")}</div>
    ${LAYOUTS.map((name) => `<button class="report-row" data-layout="${name}_${level}.png"><span><strong>${esc(name.replace(/_/g, " "))}</strong><small>${esc(level)}</small></span></button>`).join("")}`;
}

function settingsPage(ctx) {
  const { state, esc } = ctx;
  return `<div class="panel" style="margin:8px 16px">
    <p>${esc(state.session?.name || "")} · Manager</p>
    <div class="seg theme-switch"><button type="button" data-theme-choice="light" class="${state.theme === "light" ? "on" : ""}">Light</button><button type="button" data-theme-choice="dark" class="${state.theme === "dark" ? "on" : ""}">Dark</button></div>
    <label><input type="checkbox" data-demo ${state.demoMode ? "checked" : ""}> Demo mode</label>
    <label><input type="checkbox" data-autosync ${state.autoSync !== false ? "checked" : ""}> Auto sync</label>
    <label>Sync interval (seconds)</label><input class="field" data-syncinterval value="${esc(state.syncInterval || 20)}">
    <p class="muted">Web app URL stays on the warehouse script.</p>
    <button class="textbtn" data-act="refresh">Sync now</button>
    <button class="textbtn" data-act="demo-reset">Reset demo data</button>
    <button class="textbtn" data-act="employee-view">Employee / Foreman View</button>
    <button class="textbtn" data-act="signout">Sign out</button>
  </div>`;
}

function jobsiteSelect(ctx, selected) {
  const { state, esc } = ctx;
  const jobs = state.snapshot?.jobsites || [];
  const names = selected && !jobs.includes(selected) ? [selected, ...jobs] : jobs;
  return `<label>Jobsite</label><select name="jobsite" class="field">${names.map((name) => `<option ${selected === name ? "selected" : ""}>${esc(name)}</option>`).join("")}</select>`;
}

function employeeSelect(ctx, selected) {
  const { state, esc } = ctx;
  const names = [...new Set((state.snapshot?.roster || []).filter((person) => person.active !== false && person.name).map((person) => person.name))];
  if (selected && !names.includes(selected)) names.unshift(selected);
  return `<label>Employee</label><select name="employee" class="field"><option value="" ${!selected ? "selected" : ""}>Choose employee</option>${names.map((name) => `<option ${selected === name ? "selected" : ""}>${esc(name)}</option>`).join("")}</select>`;
}

export function managerSheet(ctx) {
  const { state, esc } = ctx;
  const sheet = state.sheet;
  if (!sheet || sheet.kind !== "tool-scan") return "";
  if (sheet.step === "group") {
    return `<div class="sheet"><div class="panel"><h2>${esc(sheet.group?.name || "Tool group")}</h2>
      ${(sheet.tools || []).map((tool) => `<label class="card"><input type="checkbox" data-grouptool="${esc(tool.id)}" ${toolScanBlocked(tool) ? "disabled" : ""}> <span class="grow"><strong>${esc(tool.toolName)}</strong><small>${esc(tool.toolCode)} · ${esc(statusLabel(tool))}${toolScanBlocked(tool) ? " · cannot add" : ""}</small></span></label>`).join("") || `<p class="muted">No tools in this group.</p>`}
      <button class="primary" data-act="tool-group-add">Add to basket</button>
      <button class="textbtn" data-act="close-sheet">Close</button></div></div>`;
  }
  if (sheet.step === "basket" || sheet.step === "assign") {
    const basket = state.toolBasket || [];
    const assign = sheet.step === "assign";
    return `<div class="sheet modal"><form class="panel modal-panel" data-form="tool-assign">
      <div class="modal-head"><h2>${assign ? "Assign tools" : "Scanned tools"}</h2><button type="button" class="iconbtn" data-act="close-sheet" aria-label="Close">×</button></div>
      <div class="modal-body">
      ${basket.map((tool) => `<article class="card"><div class="grow"><strong>${esc(tool.toolName)}</strong><small>${esc(tool.toolCode)} · ${esc(isWarehouse(tool) ? "Check out" : "Transfer")}</small></div><button class="textbtn" type="button" data-act="tool-basket-remove" data-id="${esc(tool.id)}">Remove</button></article>`).join("")}
      ${assign ? `${jobsiteSelect(ctx, sheet.jobsite)}${employeeSelect(ctx, sheet.employee)}` : ""}
      </div>
      <div class="modal-actions"><button class="textbtn" type="button" data-act="close-sheet">Cancel</button>${assign ? `<button class="primary" type="submit">Save</button>` : `<button class="primary" type="button" data-act="tool-scan">Scan more</button><button class="primary" type="button" data-act="tool-assign">Assign</button>`}</div>
    </form></div>`;
  }
  return `<div class="sheet scan-sheet"><div class="panel scan-panel"><h2>Scan tool QR</h2>
    <div class="scan-viewfinder"><video id="scan-video" playsinline webkit-playsinline muted autoplay></video><div class="scan-frame" aria-hidden="true"></div></div>
    <p class="help scan-hint">Point camera at a tool group or tool QR sticker</p>
    <p class="danger" id="scan-camera-error" ${sheet.cameraError ? "" : "hidden"}>${esc(sheet.cameraError || "")}</p>
    ${sheet.error ? `<p class="danger">${esc(sheet.error)}</p>` : ""}
    ${basketBar(ctx)}
    <button class="textbtn" data-act="close-sheet">Cancel</button></div></div>`;
}

export function handleToolScan(ctx, raw) {
  const { state } = ctx;
  if (state.sheet?.kind !== "tool-scan" || state.sheet.step === "group") return;
  const resolved = resolveToolScan(state.snapshot?.tools || [], raw);
  if (!resolved.ok) {
    state.sheet.error = resolved.error;
    ctx.render();
    return;
  }
  if (resolved.kind === "group") {
    state.sheet = { kind: "tool-scan", step: "group", group: resolved.group, tools: resolved.tools, picked: [] };
    ctx.render();
    return;
  }
  const added = addToolToBasket(state.toolBasket || [], resolved.tool);
  state.toolBasket = added.basket;
  state.sheet.error = added.ok ? "" : added.error;
  ctx.render();
}

export async function handleManagerEvent(ctx, event) {
  const { state } = ctx;
  const el = event.target.closest("[data-managerpage],[data-overview],[data-managertool],[data-managerstock],[data-managerrequest],[data-toolstatus],[data-logdir],[data-reqfilter],[data-reqstatus],[data-fleet],[data-managercert],[data-certtoggle],[data-level],[data-layout],[data-editlog],[data-act],[data-grouptool],[data-toolvalue],[data-valuestatus],[data-valuecategory],[data-usageitem]");
  if (!el) return false;
  if (el.dataset.managerpage) {
    const page = el.dataset.managerpage;
    state.managerMenu = false;
    state.managerTool = "";
    state.managerRequest = "";
    state.fleetVehicle = "";
    state.trainingOpen = "";
    state.toolValueRow = "";
    state.usageItem = "";
    if (page === "employee-view") ctx.switchEmployeeView();
    else if (page === "signout") ctx.signOut();
    else if (page === "updates") ctx.refresh();
    else state.managerPage = page;
    if (page === "requests" || page === "historyreq" || page === "overview") await ctx.loadManagerRequests();
    if (page === "fleet") await ctx.loadFleet();
    if (page === "certs") await ctx.loadManagerCerts();
    if (page === "warehousevalue") {
      ctx.render();
      await ctx.loadToolValues();
    }
    if (page === "consumableusage") {
      ctx.render();
      await ctx.loadConsumableUsage();
    }
    ctx.render();
    return true;
  }
  if (el.dataset.overview) { state.overviewBubble = el.dataset.overview; ctx.render(); return true; }
  if (el.dataset.managertool) { state.managerPage = "tools"; state.managerTool = el.dataset.managertool; state.toolDraft = null; ctx.render(); return true; }
  if (el.dataset.managerstock) { ctx.openStockLog(el.dataset.managerstock); return true; }
  if (el.dataset.managerrequest) { state.managerRequest = el.dataset.managerrequest; ctx.render(); return true; }
  if (el.dataset.toolstatus) { state.toolStatus = el.dataset.toolstatus; ctx.render(); return true; }
  if (el.dataset.logdir) { state.logDirection = el.dataset.logdir; ctx.render(); return true; }
  if (el.dataset.reqfilter) { state.requestFilter = el.dataset.reqfilter; ctx.render(); return true; }
  if (el.dataset.fleet) { state.fleetVehicle = el.dataset.fleet; ctx.render(); return true; }
  if (el.dataset.managercert) { state.managerCertView = el.dataset.managercert; ctx.render(); return true; }
  if (el.dataset.level) { state.trainingLevel = el.dataset.level; ctx.render(); return true; }
  if (el.dataset.layout) { state.trainingOpen = el.dataset.layout; ctx.render(); return true; }
  if (el.dataset.editlog) { ctx.openLogEdit(Number(el.dataset.editlog)); return true; }
  if (el.dataset.certtoggle) { await ctx.toggleCert(el.dataset.certtoggle, el.dataset.cert); return true; }
  if (el.dataset.reqstatus) { await ctx.updateManagerRequest(el.dataset.reqstatus); return true; }
  const act = el.dataset.act;
  if (act === "manager-menu") { state.managerMenu = !state.managerMenu; ctx.render(); return true; }
  if (el.dataset.toolvalue) { state.toolValueRow = el.dataset.toolvalue; ctx.render(); return true; }
  if (el.dataset.valuestatus) { state.toolValueStatus = state.toolValueStatus === el.dataset.valuestatus ? "All" : el.dataset.valuestatus; ctx.render(); return true; }
  if (el.dataset.valuecategory) { state.toolValueCategory = state.toolValueCategory === el.dataset.valuecategory ? "All" : el.dataset.valuecategory; ctx.render(); return true; }
  if (el.dataset.usageitem) { state.usageItem = el.dataset.usageitem; ctx.render(); return true; }
  if (act === "manager-back") { state.managerTool = ""; state.managerRequest = ""; state.fleetVehicle = ""; state.trainingOpen = ""; state.toolValueRow = ""; state.usageItem = ""; state.toolDraft = null; ctx.render(); return true; }
  if (act === "tool-add") { state.managerTool = "new"; state.toolDraft = {}; ctx.render(); return true; }
  if (act === "tool-scan") { state.sheet = { kind: "tool-scan", step: "scan", error: "" }; ctx.render(); return true; }
  if (act === "tool-basket") { state.sheet = { kind: "tool-scan", step: "basket" }; ctx.render(); return true; }
  if (act === "tool-assign") { state.sheet = { kind: "tool-scan", step: "assign", jobsite: "", employee: "" }; ctx.render(); return true; }
  if (act === "tool-basket-remove") { state.toolBasket = (state.toolBasket || []).filter((tool) => tool.id !== el.dataset.id); ctx.render(); return true; }
  if (act === "tool-group-add") {
    const picked = [...document.querySelectorAll("[data-grouptool]:checked")].map((input) => input.dataset.grouptool);
    (state.sheet.tools || []).filter((tool) => picked.includes(tool.id)).forEach((tool) => {
      const added = addToolToBasket(state.toolBasket || [], tool);
      state.toolBasket = added.basket;
      if (!added.ok) state.banner = added.error;
    });
    state.sheet = { kind: "tool-scan", step: "basket" };
    ctx.render();
    return true;
  }
  if (act === "employee-view") { ctx.switchEmployeeView(); return true; }
  if (act === "demo-reset") { ctx.resetDemo(); return true; }
  if (act === "manager-log") { ctx.openStockLog(""); return true; }
  if (act === "manager-return") { await ctx.returnManagerTool(el.dataset.id); return true; }
  if (act === "manager-batch") { await ctx.batchManagerTools(el.dataset.mode); return true; }
  if (act === "fleet-add") { await ctx.addFleetEntry(); return true; }
  return false;
}

export function demoSnapshot() {
  return {
    ok: true,
    syncedAt: "Demo",
    staff: [{ employeeNumber: "003", employeeName: "Demo Manager", active: "Yes", role: "manager", isManager: true, pinSet: true }],
    tracker: [["Tool Name", "Tool Code", "Jobsite", "Employee", "Notes", "Date of Purchase", "", "Serial Number", "Category"], ["Demo Saw", "DS1", "Warehouse", "", "", "", "", "", "MITER SAWS"]],
    consumables: [["Item", "Unit", "", "", "", "", "On Hand"], ["Titebond I Wood Glue", "bottle", "", "", "", "", "4"]],
    consumablesLog: [["Date", "Item", "Jobsite", "Employee", "Direction", "Qty", "Unit", "Notes", "Line Cost"], ["", "", "", "", "", "", "", "", ""]],
    history: [["Date/Time", "Tool Name", "Tool Code", "Jobsite", "Employee"]],
    reorder: [["Item", "Unit", "On Hand", "Reorder Point", "Qty to Order", "Last Received"], ["Titebond I Wood Glue", "bottle", "4", "6", "2", ""]],
    currentJobs: [["Item", "Demo Job", "Total"]],
    costSummary: [],
    completedJobs: [],
    completedJobTabs: [],
  };
}
