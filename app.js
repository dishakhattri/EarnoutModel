const scenarioSDEs = [800000, 900000, 1000000, 1050000, 1100000, 1150000, 1200000, 1250000, 1300000, 1350000, 1400000, 1500000];
const storageKey = "earnout-model-state-v2";

function money(value) {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0
  }).format(Number(value || 0));
}

function pct(value) {
  return `${Number(value || 0).toFixed(1)}%`;
}

function multiple(value) {
  return `${Number(value || 0).toFixed(2)}x`;
}

function escapeAttribute(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function loadState() {
  try {
    return JSON.parse(window.localStorage.getItem(storageKey) || "null");
  } catch {
    return null;
  }
}

function saveState() {
  const state = {
    inputs: {},
    schedule: readExistingSchedule()
  };

  [
    "purchasePrice",
    "currentSDE",
    "historicalSDE",
    "primaryDebtPct",
    "sellerNotePct",
    "primaryDebtRate",
    "primaryDebtAmortYears",
    "sellerNoteRate",
    "sellerNoteAmortYears",
    "earnoutYears",
    "startYear"
  ].forEach((id) => {
    state.inputs[id] = document.getElementById(id).value;
  });

  window.localStorage.setItem(storageKey, JSON.stringify(state));
}

function getInputs() {
  const purchasePrice = Number(document.getElementById("purchasePrice").value || 0);
  const currentSDE = Number(document.getElementById("currentSDE").value || 0);
  const historicalSDE = Number(document.getElementById("historicalSDE").value || 0);
  const primaryDebtPct = Number(document.getElementById("primaryDebtPct").value || 0) / 100;
  const sellerNotePct = Number(document.getElementById("sellerNotePct").value || 0) / 100;
  const primaryDebtRate = Number(document.getElementById("primaryDebtRate").value || 0) / 100;
  const primaryDebtAmortYears = Math.max(1, Number(document.getElementById("primaryDebtAmortYears").value || 1));
  const sellerNoteRate = Number(document.getElementById("sellerNoteRate").value || 0) / 100;
  const sellerNoteAmortYears = Math.max(1, Number(document.getElementById("sellerNoteAmortYears").value || 1));
  const earnoutYears = Math.max(1, Math.min(10, Number(document.getElementById("earnoutYears").value || 1)));
  const startYear = Number(document.getElementById("startYear").value || new Date().getFullYear());

  const impliedMultiple = currentSDE > 0 ? purchasePrice / currentSDE : 0;
  const primaryDebt = purchasePrice * primaryDebtPct;
  const sellerNoteAmount = purchasePrice * sellerNotePct;
  const buyerCashPct = 1 - primaryDebtPct - sellerNotePct;
  const buyerCash = purchasePrice * buyerCashPct;
  const expectedValuation = historicalSDE * impliedMultiple;
  const valuationGap = expectedValuation - purchasePrice;
  const sdeFloor = currentSDE;
  const sdeCap = historicalSDE;
  const eligibleRange = Math.max(0, sdeCap - sdeFloor);
  const maxEarnout = eligibleRange * impliedMultiple;
  const maxTotalConsideration = purchasePrice + maxEarnout;

  return {
    purchasePrice,
    currentSDE,
    historicalSDE,
    primaryDebtPct,
    sellerNotePct,
    primaryDebtRate,
    primaryDebtAmortYears,
    sellerNoteRate,
    sellerNoteAmortYears,
    earnoutYears,
    startYear,
    impliedMultiple,
    primaryDebt,
    sellerNoteAmount,
    buyerCashPct,
    buyerCash,
    expectedValuation,
    valuationGap,
    sdeFloor,
    sdeCap,
    eligibleRange,
    maxEarnout,
    maxTotalConsideration
  };
}

function calculateStraightLineDebtService(openingBalance, annualRate, originalBalance, amortYears, yearIndex) {
  if (openingBalance <= 0 || yearIndex >= amortYears) {
    return {
      interest: 0,
      principal: 0,
      debtService: 0,
      endingBalance: 0
    };
  }

  const scheduledPrincipal = originalBalance / amortYears;
  const principal = Math.min(openingBalance, scheduledPrincipal);
  const endingBalance = Math.max(openingBalance - principal, 0);
  const averageBalance = (openingBalance + endingBalance) / 2;
  const interest = averageBalance * annualRate;

  return {
    interest,
    principal,
    debtService: principal + interest,
    endingBalance
  };
}

function earnoutForSDE(achievedSDE, assumptions, remainingCap = assumptions.maxEarnout) {
  const excessOverFloor = Math.max(achievedSDE - assumptions.sdeFloor, 0);
  const grossEarnout = Math.min(excessOverFloor * assumptions.impliedMultiple, assumptions.maxEarnout);
  const payout = Math.min(grossEarnout, Math.max(remainingCap, 0));
  const totalConsideration = assumptions.purchasePrice + payout;
  const effectiveMultiple = achievedSDE > 0 ? totalConsideration / achievedSDE : 0;

  return {
    excessOverFloor,
    grossEarnout,
    payout,
    totalConsideration,
    effectiveMultiple
  };
}

function createKPIs(assumptions) {
  const kpis = [
    { label: "Implied Purchase Multiple", value: multiple(assumptions.impliedMultiple) },
    { label: "Valuation Gap", value: money(assumptions.valuationGap) },
    { label: "Buyer Cash %", value: pct(assumptions.buyerCashPct * 100) },
    { label: "SDE Floor", value: money(assumptions.sdeFloor) },
    { label: "SDE Cap", value: money(assumptions.sdeCap) },
    { label: "Maximum Earnout", value: money(assumptions.maxEarnout) },
    { label: "Max Total Consideration", value: money(assumptions.maxTotalConsideration) },
    { label: "Buyer Cash at Close", value: money(assumptions.buyerCash) },
    { label: "Primary Debt at Close", value: money(assumptions.primaryDebt) },
    { label: "Seller Note at Close", value: money(assumptions.sellerNoteAmount) }
  ];

  const root = document.getElementById("kpiGrid");
  root.innerHTML = "";

  kpis.forEach((item) => {
    const el = document.createElement("article");
    el.className = "kpi";
    el.innerHTML = `<span>${item.label}</span><strong>${item.value}</strong>`;
    root.appendChild(el);
  });
}

function readExistingSchedule() {
  return Array.from(document.querySelectorAll('[id^="achievedSDE_"]')).map((input, index) => ({
    achievedSDE: Number(input.value || 0),
    note: document.getElementById(`note_${index}`)?.value || ""
  }));
}

function renderScheduleInputs(assumptions) {
  const existingSchedule = readExistingSchedule();
  const savedState = loadState();
  const savedSchedule = savedState?.schedule || [];
  const root = document.getElementById("scheduleInputs");
  const table = document.createElement("table");
  table.innerHTML = `
    <thead>
      <tr>
        <th>Year</th>
        <th>Achieved SDE</th>
        <th>Notes</th>
      </tr>
    </thead>
    <tbody>
      ${Array.from({ length: assumptions.earnoutYears }, (_, index) => {
        const year = assumptions.startYear + index;
        const projectedSDE =
          assumptions.currentSDE +
          ((assumptions.historicalSDE - assumptions.currentSDE) / Math.max(assumptions.earnoutYears - 1, 1)) *
            index;
        const defaultSDE = existingSchedule[index]?.achievedSDE ?? savedSchedule[index]?.achievedSDE ?? projectedSDE;
        const defaultNote = existingSchedule[index]?.note || savedSchedule[index]?.note || "";
        return `
          <tr>
            <td>${year}</td>
            <td><input id="achievedSDE_${index}" type="number" step="1000" value="${Math.round(defaultSDE)}" /></td>
            <td><input id="note_${index}" type="text" placeholder="Optional" value="${escapeAttribute(defaultNote)}" /></td>
          </tr>
        `;
      }).join("")}
    </tbody>
  `;

  root.innerHTML = "";
  root.appendChild(table);
}

function renderScenarioTable(assumptions) {
  const rows = scenarioSDEs
    .map((achievedSDE) => {
      const result = earnoutForSDE(achievedSDE, assumptions);
      return `
        <tr ${achievedSDE === assumptions.sdeFloor ? 'class="accent-row"' : ""} ${achievedSDE === assumptions.sdeCap ? 'data-cap="true"' : ""}>
          <td>${money(achievedSDE)}</td>
          <td>${money(result.excessOverFloor)}</td>
          <td>${money(result.payout)}</td>
          <td>${money(result.totalConsideration)}</td>
          <td>${multiple(result.effectiveMultiple)}</td>
        </tr>
      `;
    })
    .join("");

  document.getElementById("scenarioTable").innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Achieved SDE</th>
          <th>Excess Over Floor</th>
          <th>Earnout Payout</th>
          <th>Total Consideration</th>
          <th>Effective Multiple</th>
        </tr>
      </thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

function renderResults(assumptions) {
  let cumulativeEarnout = 0;
  let primaryDebtBalance = assumptions.primaryDebt;
  let sellerNoteBalance = assumptions.sellerNoteAmount;

  const rows = Array.from({ length: assumptions.earnoutYears }, (_, index) => {
    const year = assumptions.startYear + index;
    const achievedSDE = Number(document.getElementById(`achievedSDE_${index}`).value || 0);
    const note = document.getElementById(`note_${index}`).value.trim();
    const remainingCap = assumptions.maxEarnout - cumulativeEarnout;
    const result = earnoutForSDE(achievedSDE, assumptions, remainingCap);
    cumulativeEarnout += result.payout;
    const remainingObligation = Math.max(assumptions.maxEarnout - cumulativeEarnout, 0);
    const cappedSDE = Math.min(achievedSDE, assumptions.sdeCap);
    const cashAvailableForDebtService = Math.max(achievedSDE, 0);

    const primarySchedule = calculateStraightLineDebtService(
      primaryDebtBalance,
      assumptions.primaryDebtRate,
      assumptions.primaryDebt,
      assumptions.primaryDebtAmortYears,
      index
    );
    const primaryDSCR = primarySchedule.debtService > 0 ? cashAvailableForDebtService / primarySchedule.debtService : 0;
    primaryDebtBalance = primarySchedule.endingBalance;

    const sellerSchedule = calculateStraightLineDebtService(
      sellerNoteBalance,
      assumptions.sellerNoteRate,
      assumptions.sellerNoteAmount,
      assumptions.sellerNoteAmortYears,
      index
    );
    const totalAnnualObligations = primarySchedule.debtService + sellerSchedule.debtService + result.payout;
    const overallDSCR = totalAnnualObligations > 0 ? cashAvailableForDebtService / totalAnnualObligations : 0;
    sellerNoteBalance = sellerSchedule.endingBalance;

    return {
      year,
      achievedSDE,
      creditedSDE: cappedSDE,
      excessOverFloor: result.excessOverFloor,
      payout: result.payout,
      cashAvailableForDebtService,
      primaryInterest: primarySchedule.interest,
      primaryPrincipal: primarySchedule.principal,
      primaryDebtService: primarySchedule.debtService,
      primaryDSCR,
      primaryDebtEnding: primaryDebtBalance,
      sellerInterest: sellerSchedule.interest,
      sellerPrincipal: sellerSchedule.principal,
      sellerDebtService: sellerSchedule.debtService,
      totalAnnualObligations,
      overallDSCR,
      sellerNoteEnding: sellerNoteBalance,
      cumulativeEarnout,
      remainingObligation,
      totalConsideration: assumptions.purchasePrice + cumulativeEarnout,
      effectiveMultiple: achievedSDE > 0 ? (assumptions.purchasePrice + cumulativeEarnout) / achievedSDE : 0,
      note
    };
  });

  document.getElementById("resultsTable").innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Year</th>
          <th>Achieved SDE</th>
          <th>SDE Used</th>
          <th>Excess Over Floor</th>
          <th>Year Payout</th>
          <th>Cash Available for Debt Service</th>
          <th>Primary Interest</th>
          <th>Primary Principal</th>
          <th>Primary Debt Service</th>
          <th>Primary DSCR</th>
          <th>Seller Interest</th>
          <th>Seller Principal</th>
          <th>Seller Note Service</th>
          <th>Total Annual Obligations</th>
          <th>Overall DSCR</th>
          <th>Cumulative Earnout</th>
          <th>Remaining Obligation</th>
          <th>Total Consideration</th>
          <th>Effective Multiple</th>
          <th>Notes</th>
        </tr>
      </thead>
      <tbody>
        ${rows
          .map(
            (row) => `
              <tr>
                <td>${row.year}</td>
                <td>${money(row.achievedSDE)}</td>
                <td>${money(row.creditedSDE)}</td>
                <td>${money(row.excessOverFloor)}</td>
                <td>${money(row.payout)}</td>
                <td>${money(row.cashAvailableForDebtService)}</td>
                <td>${money(row.primaryInterest)}</td>
                <td>${money(row.primaryPrincipal)}</td>
                <td>${money(row.primaryDebtService)}</td>
                <td>${multiple(row.primaryDSCR)}</td>
                <td>${money(row.sellerInterest)}</td>
                <td>${money(row.sellerPrincipal)}</td>
                <td>${money(row.sellerDebtService)}</td>
                <td>${money(row.totalAnnualObligations)}</td>
                <td>${multiple(row.overallDSCR)}</td>
                <td>${money(row.cumulativeEarnout)}</td>
                <td>${money(row.remainingObligation)}</td>
                <td>${money(row.totalConsideration)}</td>
                <td>${multiple(row.effectiveMultiple)}</td>
                <td>${row.note || "—"}</td>
              </tr>
            `
          )
          .join("")}
      </tbody>
    </table>
  `;

  renderCashflowTable(assumptions, rows);
}

function renderCashflowTable(assumptions, rows) {
  const closeCashFlow = assumptions.buyerCash;
  const schedule = [
    {
      label: "Close",
      cashRequirement: closeCashFlow,
      cumulativeCash: closeCashFlow,
      sellerNoteOutstanding: assumptions.sellerNoteAmount,
      primaryDebtOutstanding: assumptions.primaryDebt,
      earnoutPaid: 0
    }
  ];

  let cumulativeCash = closeCashFlow;

  rows.forEach((row) => {
    const yearlyCashRequirement = row.payout + row.primaryDebtService + row.sellerDebtService;
    cumulativeCash += yearlyCashRequirement;
    schedule.push({
      label: String(row.year),
      cashRequirement: yearlyCashRequirement,
      cumulativeCash,
      sellerNoteOutstanding: row.sellerNoteEnding,
      primaryDebtOutstanding: row.primaryDebtEnding,
      earnoutPaid: row.payout
    });
  });

  document.getElementById("cashflowTable").innerHTML = `
    <table>
      <thead>
        <tr>
          <th>Period</th>
          <th>Buyer Cash Requirement</th>
          <th>Earnout Paid</th>
          <th>Primary Debt Outstanding</th>
          <th>Seller Note Outstanding</th>
          <th>Cumulative Buyer Cash Outflow</th>
        </tr>
      </thead>
      <tbody>
        ${schedule
          .map(
            (row) => `
              <tr>
                <td>${row.label}</td>
                <td>${money(row.cashRequirement)}</td>
                <td>${money(row.earnoutPaid)}</td>
                <td>${money(row.primaryDebtOutstanding)}</td>
                <td>${money(row.sellerNoteOutstanding)}</td>
                <td>${money(row.cumulativeCash)}</td>
              </tr>
            `
          )
          .join("")}
      </tbody>
    </table>
  `;
}

function renderStructureWarning(assumptions) {
  const warning = document.getElementById("structureWarning");
  if (assumptions.buyerCashPct < 0) {
    warning.hidden = false;
    warning.textContent = "Primary debt % plus seller note % exceed 100% of purchase price. Reduce one of them.";
    return;
  }

  warning.hidden = true;
  warning.textContent = "";
}

function syncModel() {
  const assumptions = getInputs();
  renderStructureWarning(assumptions);
  createKPIs(assumptions);
  renderScheduleInputs(assumptions);
  renderScenarioTable(assumptions);
  renderResults(assumptions);
  saveState();

  Array.from({ length: assumptions.earnoutYears }, (_, index) => {
    document.getElementById(`achievedSDE_${index}`).addEventListener("input", () => {
      renderResults(getInputs());
      saveState();
    });
    document.getElementById(`note_${index}`).addEventListener("input", () => {
      renderResults(getInputs());
      saveState();
    });
  });
}

function loadSample() {
  document.getElementById("purchasePrice").value = 5000000;
  document.getElementById("currentSDE").value = 1000000;
  document.getElementById("historicalSDE").value = 1300000;
  document.getElementById("primaryDebtPct").value = 90;
  document.getElementById("sellerNotePct").value = 0;
  document.getElementById("primaryDebtRate").value = 10;
  document.getElementById("primaryDebtAmortYears").value = 10;
  document.getElementById("sellerNoteRate").value = 8;
  document.getElementById("sellerNoteAmortYears").value = 5;
  document.getElementById("earnoutYears").value = 4;
  document.getElementById("startYear").value = 2026;
  syncModel();
}

function loadSavedOrSample() {
  const state = loadState();
  if (!state?.inputs) {
    loadSample();
    return;
  }

  Object.entries(state.inputs).forEach(([id, value]) => {
    const field = document.getElementById(id);
    if (field) {
      field.value = value;
    }
  });

  syncModel();
}

[
  "purchasePrice",
  "currentSDE",
  "historicalSDE",
  "primaryDebtPct",
  "sellerNotePct",
  "primaryDebtRate",
  "primaryDebtAmortYears",
  "sellerNoteRate",
  "sellerNoteAmortYears",
  "earnoutYears",
  "startYear"
].forEach((id) => {
  document.getElementById(id).addEventListener("input", syncModel);
});

document.getElementById("runModel").addEventListener("click", syncModel);
document.getElementById("loadSample").addEventListener("click", loadSample);

loadSavedOrSample();
