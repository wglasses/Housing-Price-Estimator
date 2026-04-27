(() => {
  const width = 975;
  const height = 610;
  const MAP_URL = "https://cdn.jsdelivr.net/npm/us-atlas@3/counties-10m.json";

  const DEFAULT_DATA_CANDIDATES = [
    "./data/redfin_monthly_data.csv"
  ];

  const DEFAULT_PREDICTION_CANDIDATES = [
    "./data/redfine_monthly_predictions.csv"
  ];

  const CITY_REFERENCE_CANDIDATES = [
    "./data/us-cities-top-1k.csv"
  ];

  const STATE_NAMES = {
    AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut",
    DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois",
    IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland",
    MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana",
    NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York",
    NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania",
    RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah",
    VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", PR: "Puerto Rico"
  };

  const STATE_NAME_TO_STUSPS = Object.fromEntries(
    Object.entries(STATE_NAMES).map(([code, name]) => [name.toLowerCase(), code])
  );
  STATE_NAME_TO_STUSPS["district of columbia"] = "DC";
  STATE_NAME_TO_STUSPS["columbia"] = "DC";

  const FIPS_TO_STUSPS = {
    "01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA", "08": "CO", "09": "CT", "10": "DE",
    "11": "DC", "12": "FL", "13": "GA", "15": "HI", "16": "ID", "17": "IL", "18": "IN", "19": "IA",
    "20": "KS", "21": "KY", "22": "LA", "23": "ME", "24": "MD", "25": "MA", "26": "MI", "27": "MN",
    "28": "MS", "29": "MO", "30": "MT", "31": "NE", "32": "NV", "33": "NH", "34": "NJ", "35": "NM",
    "36": "NY", "37": "NC", "38": "ND", "39": "OH", "40": "OK", "41": "OR", "42": "PA", "44": "RI",
    "45": "SC", "46": "SD", "47": "TN", "48": "TX", "49": "UT", "50": "VT", "51": "VA", "53": "WA",
    "54": "WV", "55": "WI", "56": "WY", "72": "PR"
  };

  const CITY_REGION_TYPES = new Set(["city", "place", "town", "village", "borough", "cdp"]);
  const STATE_REGION_TYPES = new Set(["state", "states"]);
  const COUNTY_EMPTY_FILL = "#9ca3af";
  const STATE_EMPTY_FILL = "#94a3b8";

  const METRIC_DEFS = [
    { key: "median_sale_price", label: "Median sale price", type: "currency" },
    { key: "median_sale_price_yoy", label: "Median sale price YoY", type: "percent_ratio" },
    { key: "median_list_price", label: "Median list price", type: "currency" },
    { key: "median_ppsf", label: "Median price / sq ft", type: "currency" },
    { key: "median_list_ppsf", label: "Median list / sq ft", type: "currency" },
    { key: "homes_sold", label: "Homes sold", type: "integer" },
    { key: "pending_sales", label: "Pending sales", type: "integer" },
    { key: "new_listings", label: "New listings", type: "integer" },
    { key: "inventory", label: "Inventory", type: "integer" },
    { key: "months_of_supply", label: "Months of supply", type: "number" },
    { key: "median_dom", label: "Median DOM", type: "days" },
    { key: "avg_sale_to_list", label: "Avg sale-to-list", type: "percent_ratio" },
    { key: "sold_above_list", label: "Sold above list", type: "percent_ratio" },
    { key: "price_drops", label: "Price drops", type: "percent_ratio" },
    { key: "off_market_in_two_weeks", label: "Off market in 2 weeks", type: "percent_ratio" },
  ];

  const MODEL_OPTIONS_API_URL = "./api/predictions/models";
  const PREDICTION_DISPLAY_MODEL_STORAGE_KEY = "housingPredictionDisplayModel";
  const PREDICTION_DISPLAY_MODEL_BY_PERIOD_STORAGE_KEY = "housingPredictionDisplayModelByPeriod";

  const fmtMoney = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
  const fmtInteger = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
  const fmtNumber = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 });
  const fmtPercent = new Intl.NumberFormat("en-US", { style: "percent", maximumFractionDigits: 1 });
  const monthFormatter = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  const timestampFormatter = new Intl.DateTimeFormat(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  });
  const PERCENT_RATIO_KEYS = new Set(METRIC_DEFS.filter((d) => d.type === "percent_ratio").map((d) => d.key));

  const errorBanner = document.getElementById("error-banner");
  const tooltipEl = document.getElementById("tooltip");
  const mapTipEl = document.getElementById("mapTip");
  const mapTipCloseBtn = document.getElementById("mapTipClose");
  const statusEl = document.getElementById("status");
  const resetBtn = document.getElementById("resetBtn");
  const errorBox = document.getElementById("errorBox");
  const toolbarTitle = document.getElementById("map-title");
  const toolbarNote = document.getElementById("toolbar-note");
  const panelTitle = document.getElementById("panelTitle");
  const panelSub = document.getElementById("panelSub");
  const stateNameEl = document.getElementById("stateName");
  const countyCountEl = document.getElementById("countyCount");
  const countyNameEl = document.getElementById("countyName");
  const countyFipsEl = document.getElementById("countyFips");
  const cityNameEl = document.getElementById("cityName");
  const citySummaryMetaEl = document.getElementById("citySummaryMeta");
  const currentMonthEl = document.getElementById("currentMonth");
  const cityDetailGrid = document.getElementById("cityDetailGrid");
  const cityDetailEmpty = document.getElementById("cityDetailEmpty");
  const cityDetailSelected = document.getElementById("cityDetailSelected");
  const cityList = document.getElementById("cityList");
  const cityEmpty = document.getElementById("cityEmpty");
  const cityListMeta = document.getElementById("cityListMeta");
  const citySortSelect = document.getElementById("citySortSelect");
  const cityPredictionEmpty = document.getElementById("cityPredictionEmpty");
  const cityPredictionSelected = document.getElementById("cityPredictionSelected");
  const cityPredictionStatus = document.getElementById("cityPredictionStatus");
  const cityPredictionResult = document.getElementById("cityPredictionResult");
  const cityPredictionModel = document.getElementById("cityPredictionModel");
  const cityPredictionTargetMonth = document.getElementById("cityPredictionTargetMonth");
  const cityPredictionValue = document.getElementById("cityPredictionValue");
  const cityPredictionGenerated = document.getElementById("cityPredictionGenerated");
  const cityPredictionYoy = document.getElementById("cityPredictionYoy");
  const cityPredictionMonthList = document.getElementById("cityPredictionMonthList");
  const cityPredictionListEmpty = document.getElementById("cityPredictionListEmpty");
  const predictionMonthOptions = document.getElementById("predictionMonthOptions");
  const predictionModelOptionsEl = document.getElementById("predictionModelOptions");
  const predictionDisplayModelSelect = document.getElementById("predictionDisplayModelSelect");
  const predictionValidation = document.getElementById("predictionValidation");
  const predictBtn = document.getElementById("predictBtn");
  const cancelPredictionBtn = document.getElementById("cancelPredictionBtn");
  const removePredictionBtn = document.getElementById("removePredictionBtn");
  const openPredictionModalBtn = document.getElementById("openPredictionModalBtn");
  const openPriceHistoryBtn = document.getElementById("openPriceHistoryBtn");
  const predictionModal = document.getElementById("predictionModal");
  const priceHistoryModal = document.getElementById("priceHistoryModal");
  const closePredictionModalBtn = document.getElementById("closePredictionModalBtn");
  const closePriceHistoryModalBtn = document.getElementById("closePriceHistoryModalBtn");
  const predictionModalTitle = document.getElementById("predictionModalTitle");
  const priceHistoryYears = document.getElementById("priceHistoryYears");
  let priceHistoryResizeObserver = null;
  const fetchRedfinBtn = document.getElementById("fetchRedfinBtn");
  const cancelRedfinFetchBtn = document.getElementById("cancelRedfinFetchBtn");
  const redfinFetchStatus = document.getElementById("redfinFetchStatus");
  const redfinFetchProgress = document.getElementById("redfinFetchProgress");
  const redfinFetchProgressBar = document.getElementById("redfinFetchProgressBar");
  const slider = document.getElementById("period-slider");
  const resetMonthBtn = document.getElementById("resetMonthBtn");
  const readout = document.getElementById("period-readout");
  let defaultModelName = "hybrid_ensemble";
  let preferredPredictionModelName = "";
  let preferredPredictionModelByPeriod = {};
  let predictionPanelError = "";
  try {
    preferredPredictionModelName = normalizeStoredModelKey(window.localStorage?.getItem(PREDICTION_DISPLAY_MODEL_STORAGE_KEY));
    const storedByPeriod = window.localStorage?.getItem(PREDICTION_DISPLAY_MODEL_BY_PERIOD_STORAGE_KEY);
    const parsedByPeriod = storedByPeriod ? JSON.parse(storedByPeriod) : {};
    preferredPredictionModelByPeriod = Object.fromEntries(
      Object.entries(parsedByPeriod || {})
        .map(([period, modelName]) => [cleanText(period), normalizeStoredModelKey(modelName)])
        .filter(([period, modelName]) => period && modelName)
    );
  } catch {
    preferredPredictionModelName = "";
    preferredPredictionModelByPeriod = {};
  }

  const svg = d3.select("#map");
  const root = svg.append("g");
  const nationLayer = root.append("g");
  const stateLayer = root.append("g");
  const countyLayer = root.append("g");
  const cityLayer = root.append("g");
  const stateBorderLayer = root.append("g");
  const selectedOutlineLayer = root.append("g");

  const projection = d3.geoAlbersUsa();
  const path = d3.geoPath(projection);

  let store = null;
  let modelOptions = [];
  let cityReference = null;
  let us = null;
  let nation = null;
  let states = [];
  let counties = [];
  let selectedState = null;
  let selectedCountyId = null;
  let selectedCityKey = null;
  let selectedCityContext = null;
  let pendingPredictionMonths = [];
  let citySortMode = "price_desc";
  let activePredictionJob = null;
  let predictionPollTimer = null;
  let activeRedfinFetchJob = null;
  let redfinFetchPollTimer = null;
  let deletingPredictionMonth = null;
  let deletingPredictionModels = [];
  let redfinDataStatus = { state: "checking", localLatest: "", redfinLatest: "", hasNewerData: false, upToDate: false, error: "" };
  const stateContextCache = new Map();
  let zoomBehavior = null;
  let currentTransform = d3.zoomIdentity;
  let renderRequestId = 0;

  function isIdentityTransform(transform = currentTransform) {
    return Math.abs(transform.k - 1) < 1e-6 && Math.abs(transform.x) < 1e-6 && Math.abs(transform.y) < 1e-6;
  }

  function updateResetButtonVisibility() {
    if (!resetBtn) return;
    const shouldShow = !isIdentityTransform() || !!selectedState || !!selectedCityKey;
    resetBtn.hidden = !shouldShow;
  }

  function updateTimelineAppearance() {
    if (!slider || !store?.periods?.length) return;
    if (resetMonthBtn) {
      const latestIdx = store?.lastHistoricalPeriod
        ? store.periods.indexOf(store.lastHistoricalPeriod)
        : -1;
      const atLatestRedfin = latestIdx >= 0 && Math.max(0, Math.min(store.periods.length - 1, Number(slider.value) || 0)) === latestIdx;
      resetMonthBtn.disabled = latestIdx < 0 || atLatestRedfin;
    }
    const maxIndex = Math.max(0, store.periods.length - 1);
    const selectedIndex = Math.max(0, Math.min(maxIndex, Number(slider.value) || 0));
    const firstForecastIndex = store.periods.findIndex((period) => isForecastPeriod(period));
    const selectionPercent = maxIndex > 0 ? (selectedIndex / maxIndex) * 100 : 0;
    const forecastStartPercent = maxIndex > 0 && firstForecastIndex >= 0
      ? Math.max(0, Math.min(100, (firstForecastIndex / maxIndex) * 100))
      : 100;

    let background = 'linear-gradient(90deg, #2563eb 0%, #2563eb 100%)';
    if (store.maxPredictionPeriod && firstForecastIndex >= 0) {
      background = `linear-gradient(90deg, #2563eb 0%, #2563eb ${forecastStartPercent}%, #16a34a ${forecastStartPercent}%, #16a34a 100%)`;
    }

    slider.style.setProperty('--timeline-track', background);
    slider.style.setProperty('--timeline-progress', `${selectionPercent}%`);
    slider.classList.toggle('prediction-selected', currentPeriodIsPrediction());
  }

  function cleanText(value) {
    return String(value ?? "").replace(/^\uFEFF/, "").trim();
  }

  function normalizeStoredModelKey(modelName) {
    return cleanText(modelName).toLowerCase().replace(/-/g, "_").replace(/\s+/g, "_");
  }

  function normalizeHeader(key) {
    return cleanText(key).toLowerCase();
  }

  function padStateId(id) {
    return String(id).padStart(2, "0");
  }

  function padCountyId(id) {
    return String(id).padStart(5, "0");
  }

  function fipsToState(stateId) {
    return FIPS_TO_STUSPS[padStateId(stateId)] ?? null;
  }

  const PREDICTION_STATEWIDE_CITY = "(Statewide)";

  function stateWideCityKey(stateCode) {
    const sc = cleanText(stateCode).toUpperCase();
    return sc ? `__statewide__${sc}` : "";
  }

  function getPredictionContext() {
    if (selectedCityContext) {
      return { ...selectedCityContext, isStatewide: false };
    }
    if (selectedState) {
      const sc = fipsToState(selectedState.id);
      if (sc) {
        return {
          cityName: PREDICTION_STATEWIDE_CITY,
          stateCode: sc,
          cityKey: stateWideCityKey(sc),
          countyName: "",
          propertyType: currentPropertyType(),
          isStatewide: true,
        };
      }
    }
    return null;
  }

  function stateNameFromCode(code) {
    return STATE_NAMES[code] ?? code ?? "Unknown";
  }

  function normalizeStateCode(rawCode, rawName) {
    const code = cleanText(rawCode).toUpperCase();
    if (STATE_NAMES[code]) return code;
    const name = cleanText(rawName).toLowerCase();
    return STATE_NAME_TO_STUSPS[name] ?? null;
  }

  function normalizeProperty(value) {
    return cleanText(value) || "Unknown";
  }

  function parseNumericValue(value) {
    const text = cleanText(value);
    if (!text || /^(null|nan|n\/a|na)$/i.test(text)) return NaN;
    const compact = text.replace(/[,$]/g, "").replace(/%$/, "");
    const match = compact.match(/^([-+]?[\d.]+)\s*([KkMmBb])?$/);
    if (match) {
      let n = Number.parseFloat(match[1]);
      if (!Number.isFinite(n)) return NaN;
      const suffix = (match[2] ?? "").toUpperCase();
      if (suffix === "K") n *= 1e3;
      if (suffix === "M") n *= 1e6;
      if (suffix === "B") n *= 1e9;
      return n;
    }
    const n = Number.parseFloat(compact);
    return Number.isFinite(n) ? n : NaN;
  }

  function normalizeRatioValue(value) {
    if (!Number.isFinite(value)) return NaN;
    return Math.abs(value) > 2 ? value / 100 : value;
  }

  function avgFinite(values) {
    const valid = values.filter((value) => Number.isFinite(value));
    return valid.length ? d3.mean(valid) : NaN;
  }

  function formatSignedPercent(value) {
    if (!Number.isFinite(value)) return "No data";
    return `${value >= 0 ? "+" : ""}${fmtPercent.format(value)}`;
  }


  function modelLabel(modelName) {
    const key = cleanText(modelName).toLowerCase().replace(/-/g, "_").replace(/\s+/g, "_");
    return modelOptions.find((option) => option.key === key)?.label ?? cleanText(modelName) ?? "—";
  }

  function normalizeModelKey(modelName) {
    return normalizeStoredModelKey(modelName);
  }

  function predictionModelCheckboxes() {
    return Array.from(predictionModelOptionsEl?.querySelectorAll('input[type="checkbox"]') ?? []);
  }

  function selectedModelNames() {
    const checkboxes = predictionModelCheckboxes();
    const selected = checkboxes
      .filter((input) => input.checked)
      .map((input) => normalizeModelKey(input.value))
      .filter(Boolean);
    if (checkboxes.length) return selected;
    return modelOptions[0]?.key ? [modelOptions[0].key] : [defaultModelName];
  }

  function selectedModelName() {
    return selectedModelNames()[0] || defaultModelName;
  }

  function displayPriorityControlPeriod() {
    const selectedMonths = selectedPredictionMonths();
    if (selectedMonths.length === 1) return selectedMonths[0];
    return currentPeriodIsPrediction() ? currentPeriod() : null;
  }

  function selectedDisplayModelName(period = null) {
    const selectedPeriod = cleanText(period);
    const periodPreference = selectedPeriod ? normalizeModelKey(preferredPredictionModelByPeriod[selectedPeriod]) : "";
    const selectedValue = normalizeModelKey(predictionDisplayModelSelect?.value);
    return periodPreference || selectedValue || preferredPredictionModelName || defaultModelName || selectedModelName();
  }

  function persistPredictionDisplayPreferences() {
    try {
      window.localStorage?.setItem(PREDICTION_DISPLAY_MODEL_STORAGE_KEY, preferredPredictionModelName || defaultModelName);
      window.localStorage?.setItem(PREDICTION_DISPLAY_MODEL_BY_PERIOD_STORAGE_KEY, JSON.stringify(preferredPredictionModelByPeriod || {}));
    } catch {
      /* ignore storage failures */
    }
  }

  function setPreferredPredictionModelName(modelName, { persist = true, rerender = true, preferredPeriod = null, preferredPeriods = null } = {}) {
    const normalized = normalizeModelKey(modelName) || defaultModelName;
    const periods = Array.isArray(preferredPeriods)
      ? preferredPeriods.map((period) => cleanText(period)).filter(Boolean)
      : (preferredPeriod ? [cleanText(preferredPeriod)] : []);

    if (periods.length) {
      for (const period of periods) preferredPredictionModelByPeriod[period] = normalized;
    } else {
      preferredPredictionModelName = normalized;
    }

    if (predictionDisplayModelSelect && predictionDisplayModelSelect.value !== normalized) {
      predictionDisplayModelSelect.value = normalized;
    }
    if (persist) persistPredictionDisplayPreferences();
    if (rerender && store) {
      reloadStorePreservingView({ preferredPeriod: periods[0] || preferredPeriod || currentPeriod() }).catch((err) => showError(err?.message ?? String(err)));
    }
  }

  function metricMatchesPrediction(metric, context, modelName, period) {
    return !!(metric && context
      && metric.isPrediction
      && normalizeModelKey(metric.modelName) === normalizeModelKey(modelName)
      && cleanText(metric.period) === cleanText(period)
      && metric.stateCode === context.stateCode
      && metric.cityKey === context.cityKey
      && metric.propertyType === context.propertyType);
  }

  function setTimelineToPeriod(period) {
    if (!store?.periods?.length || !slider) return false;
    const targetPeriod = cleanText(period);
    const index = store.periods.indexOf(targetPeriod);
    if (index < 0) return false;
    slider.value = String(index);
    if (readout) readout.textContent = currentDisplayPeriodLabel();
    updateTimelineAppearance();
    return true;
  }

  async function resetTimelineToLatestRedfinMonth() {
    if (!store?.lastHistoricalPeriod || !setTimelineToPeriod(store.lastHistoricalPeriod)) return;
    try {
      await renderAll();
      updatePredictionPanel();
      if (priceHistoryModal && !priceHistoryModal.hidden) {
        updatePriceHistoryModalTitle();
        renderPriceHistoryChart();
      }
    } catch (err) {
      showError(err?.message ?? String(err));
    }
  }

  function activePredictionMetricFor(metric) {
    if (!metric || !store?.cityMetrics) return null;
    return store.cityMetrics.get(metricKey(metric.propertyType, metric.period, metric.stateCode, metric.cityKey)) ?? null;
  }

  function predictionIsDisplayedForMonth(metric) {
    if (!metric || metric.isOverriddenByActual) return false;
    const activeMetric = activePredictionMetricFor(metric);
    return metricMatchesPrediction(activeMetric, {
      stateCode: metric.stateCode,
      cityKey: metric.cityKey,
      propertyType: metric.propertyType,
    }, metric.modelName, metric.period);
  }

  function displayedModelForContextPeriod(context, period) {
    if (!context || !store?.cityMetrics) return "";
    const metric = store.cityMetrics.get(metricKey(context.propertyType, cleanText(period), context.stateCode, context.cityKey));
    return metric?.isPrediction && !metric.isOverriddenByActual ? normalizeModelKey(metric.modelName) : "";
  }

  function displayControlPeriods() {
    const selectedMonths = selectedPredictionMonths();
    if (selectedMonths.length) return selectedMonths;
    return currentPeriodIsPrediction() ? [currentPeriod()] : [];
  }

  function displayModelControlState(context = getPredictionContext()) {
    const periods = displayControlPeriods().filter(Boolean);
    if (periods.length <= 1) {
      return { canEdit: true, periods, modelName: periods[0] ? displayedModelForContextPeriod(context, periods[0]) : "", reason: "" };
    }

    const displayedModels = periods.map((period) => displayedModelForContextPeriod(context, period));
    const allHaveDisplayedModel = displayedModels.length === periods.length && displayedModels.every(Boolean);
    const uniqueModels = new Set(displayedModels);
    const sharedModel = allHaveDisplayedModel && uniqueModels.size === 1 ? displayedModels[0] : "";
    return {
      canEdit: !!sharedModel,
      periods,
      modelName: sharedModel,
      reason: sharedModel ? "" : "Select one month, or select months that already use the same displayed model.",
    };
  }

  function applyPredictionSelectionsForPeriod(period) {
    if (!store?.savedPredictionRows || !store?.cityMetrics || !store?.cityMetricsByStatePeriod) return;
    const targetPeriod = cleanText(period);
    if (!targetPeriod) return;

    const candidates = store.savedPredictionRows
      .filter((row) => cleanText(row.period) === targetPeriod && !row.isOverriddenByActual)
      .map(predictionRowToMetric)
      .filter(Boolean);

    const chosenByMetricKey = new Map();
    const affectedMetricKeys = new Set();
    const affectedBucketKeys = new Set();

    for (const metric of candidates) {
      const key = metricKey(metric.propertyType, metric.period, metric.stateCode, metric.cityKey);
      const bucketKey = stateMetricKey(metric.propertyType, metric.period, metric.stateCode);
      affectedMetricKeys.add(key);
      affectedBucketKeys.add(bucketKey);

      const existing = chosenByMetricKey.get(key);
      if (!existing || predictionDisplayRank(metric.modelName, targetPeriod) < predictionDisplayRank(existing.modelName, targetPeriod)) {
        chosenByMetricKey.set(key, metric);
      }
    }

    for (const key of affectedMetricKeys) {
      const existing = store.cityMetrics.get(key);
      if (existing?.isPrediction) store.cityMetrics.delete(key);
    }

    for (const bucketKey of affectedBucketKeys) {
      const existingBucket = store.cityMetricsByStatePeriod.get(bucketKey) ?? [];
      store.cityMetricsByStatePeriod.set(
        bucketKey,
        existingBucket.filter((metric) => {
          const key = metricKey(metric.propertyType, metric.period, metric.stateCode, metric.cityKey);
          return !(metric?.isPrediction && cleanText(metric.period) === targetPeriod && affectedMetricKeys.has(key));
        }),
      );
    }

    for (const [key, metric] of chosenByMetricKey.entries()) {
      store.cityMetrics.set(key, metric);
      if (metric.isStatewideAggregate) continue;
      const bucketKey = stateMetricKey(metric.propertyType, metric.period, metric.stateCode);
      if (!store.cityMetricsByStatePeriod.has(bucketKey)) store.cityMetricsByStatePeriod.set(bucketKey, []);
      store.cityMetricsByStatePeriod.get(bucketKey).push(metric);
    }
  }

  async function usePredictionOnMap(metric) {
    if (!metric || metric.isOverriddenByActual) return;
    const modelName = normalizeModelKey(metric.modelName);
    const period = cleanText(metric.period);
    if (!modelName || !period) return;

    setPreferredPredictionModelName(modelName, { persist: true, rerender: false, preferredPeriod: period });
    applyPredictionSelectionsForPeriod(period);
    setTimelineToPeriod(period);

    try {
      await renderAll();
      updatePredictionPanel();
      setStatus(`Displaying ${modelLabel(modelName)} prediction for ${formatMonth(period)} on the map.`);
    } catch (err) {
      showError(err?.message ?? String(err));
    }
  }

  function modelOptionsForKeys(keys = []) {
    const knownByKey = new Map(modelOptions.map((option) => [option.key, option]));
    const seen = new Set();
    const ordered = [];
    for (const rawKey of keys) {
      const key = normalizeModelKey(rawKey);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      ordered.push(knownByKey.get(key) ?? { key, label: modelLabel(key), description: "" });
    }
    return ordered;
  }

  function displayModelOptionsForContext(context) {
    if (!context) return [];
    const selectedMonths = selectedPredictionMonths();
    const savedRows = savedPredictionRowsForContext(context).filter((row) => !row.isOverriddenByActual);
    const selectedKeys = selectedModelNames();

    if (selectedMonths.length > 1) {
      const modelSets = selectedMonths.map((period) => new Set(
        savedRows
          .filter((row) => cleanText(row.period) === period)
          .map((row) => normalizeModelKey(row.modelName))
          .filter(Boolean)
      ));
      if (!modelSets.length || modelSets.some((set) => set.size === 0)) return [];
      const commonKeys = Array.from(modelSets[0]).filter((key) => modelSets.every((set) => set.has(key)));
      return modelOptionsForKeys(commonKeys);
    }

    if (selectedMonths.length === 1) {
      const period = selectedMonths[0];
      const savedModelKeys = savedRows
        .filter((row) => cleanText(row.period) === period)
        .map((row) => normalizeModelKey(row.modelName))
        .filter(Boolean);
      const keys = savedModelKeys.length ? [...savedModelKeys, ...selectedKeys] : selectedKeys;
      return modelOptionsForKeys(keys);
    }

    const savedModelKeys = savedRows
      .map((row) => normalizeModelKey(row.modelName))
      .filter(Boolean);
    const keys = savedModelKeys.length ? [...savedModelKeys, ...selectedKeys] : selectedKeys;
    return modelOptionsForKeys(keys);
  }

  function syncDisplayModelOptions(options = modelOptions) {
    if (!predictionDisplayModelSelect) return;
    const normalizedOptions = modelOptionsForKeys(options.map((option) => option.key));
    const priorityPeriod = displayPriorityControlPeriod();
    const displayState = displayModelControlState(getPredictionContext());
    const current = normalizeModelKey(displayState.modelName)
      || normalizeModelKey(preferredPredictionModelByPeriod[priorityPeriod])
      || normalizeModelKey(predictionDisplayModelSelect.value)
      || preferredPredictionModelName
      || defaultModelName;
    predictionDisplayModelSelect.innerHTML = "";

    if (displayState.periods.length > 1 && !displayState.canEdit) {
      const el = document.createElement("option");
      el.value = "";
      el.textContent = "---";
      predictionDisplayModelSelect.appendChild(el);
      predictionDisplayModelSelect.value = "";
      predictionDisplayModelSelect.disabled = true;
      predictionDisplayModelSelect.title = displayState.reason || "Selected months do not share the same displayed model.";
      return;
    }

    if (!normalizedOptions.length) {
      const el = document.createElement("option");
      el.value = "";
      el.textContent = "Select prediction models first";
      predictionDisplayModelSelect.appendChild(el);
      predictionDisplayModelSelect.disabled = true;
      return;
    }

    for (const option of normalizedOptions) {
      const el = document.createElement("option");
      el.value = option.key;
      el.textContent = option.label;
      if (option.description) el.title = option.description;
      predictionDisplayModelSelect.appendChild(el);
    }

    const desiredValue = normalizedOptions.some((option) => option.key === current)
      ? current
      : (normalizedOptions.find((option) => option.key === preferredPredictionModelName)?.key
        ?? normalizedOptions.find((option) => option.key === defaultModelName)?.key
        ?? normalizedOptions[0]?.key
        ?? "");
    predictionDisplayModelSelect.value = desiredValue;
    if (desiredValue && !priorityPeriod) preferredPredictionModelName = desiredValue;
    const selectedMonthCount = selectedPredictionMonths().length;
    const displayStateAfterOptions = displayModelControlState(getPredictionContext());
    predictionDisplayModelSelect.disabled = selectedMonthCount > 1 && !displayStateAfterOptions.canEdit;
    predictionDisplayModelSelect.title = predictionDisplayModelSelect.disabled && displayStateAfterOptions.reason
      ? displayStateAfterOptions.reason
      : "";
  }

  function renderPredictionModelOptions(options = []) {
    if (!predictionModelOptionsEl) return;
    const selected = new Set(selectedModelNames());
    predictionModelOptionsEl.innerHTML = "";

    if (!options.length) {
      predictionModelOptionsEl.innerHTML = '<div class="small">No models available</div>';
      syncDisplayModelOptions(options);
      return;
    }

    const fallbackKey = options.find((option) => option.key === defaultModelName)?.key ?? options[0]?.key ?? defaultModelName;
    for (const option of options) {
      const label = document.createElement("label");
      label.className = "prediction-model-option";

      const input = document.createElement("input");
      input.type = "checkbox";
      input.value = option.key;
      input.checked = selected.size ? selected.has(option.key) : option.key === fallbackKey;
      input.addEventListener("change", () => {
        clearPredictionPanelError();
        updatePredictionPanel();
      });

      const copy = document.createElement("span");
      copy.className = "prediction-model-option-copy";
      copy.innerHTML = `<strong>${option.label}</strong>${option.description ? `<small>${option.description}</small>` : ""}`;

      label.appendChild(input);
      label.appendChild(copy);
      predictionModelOptionsEl.appendChild(label);
    }
    const predCtx = getPredictionContext();
    syncDisplayModelOptions(predCtx ? displayModelOptionsForContext(predCtx) : modelOptionsForKeys(selectedModelNames()));
  }

  async function loadModelOptions() {
    try {
      const payload = await apiJson(MODEL_OPTIONS_API_URL);
      const incoming = Array.isArray(payload?.models) ? payload.models : [];
      defaultModelName = normalizeModelKey(payload?.default_model) || defaultModelName;
      modelOptions = incoming
        .filter((option) => option && option.key && option.label)
        .map((option) => ({
          key: normalizeModelKey(option.key),
          label: cleanText(option.label),
          description: cleanText(option.description),
          method: cleanText(option.method),
          aliases: Array.isArray(option.aliases) ? option.aliases.map((alias) => cleanText(alias)) : [],
        }));
      if (!preferredPredictionModelName) preferredPredictionModelName = defaultModelName;
    } catch {
      modelOptions = [];
      if (!preferredPredictionModelName) preferredPredictionModelName = defaultModelName;
    }
    renderPredictionModelOptions(modelOptions);
  }

  function predictionMonthOptionsFromStore() {
    if (!store?.lastHistoricalPeriod) return [];
    return Array.from({ length: 12 }, (_, index) => addMonthsToMonthKey(store.lastHistoricalPeriod, index + 1)).filter(Boolean);
  }

  function selectedPredictionMonths() {
    if (!predictionMonthOptions) return [];
    return Array.from(predictionMonthOptions.querySelectorAll('input[type="checkbox"]:checked'))
      .map((input) => cleanText(input.value))
      .filter(Boolean)
      .sort(compareMonthKeys);
  }

  function selectedPredictionRangeLabel() {
    const selected = selectedPredictionMonths();
    if (!selected.length) return "selected prediction months";
    if (selected.length === 1) return formatMonth(selected[0]);
    return `${selected.length} selected months`;
  }

  function queuePredictionMonths(months = []) {
    pendingPredictionMonths = months
      .map((value) => cleanText(value))
      .filter(Boolean);
  }

  /** Months available in the Generate UI (12 months after last Redfin history). */
  function defaultModalMonthFromTimeline() {
    if (!store?.lastHistoricalPeriod) return null;
    const options = predictionMonthOptionsFromStore();
    const cur = cleanText(currentPeriod());
    return cur && options.includes(cur) ? cur : null;
  }

  function savedPredictionRangeLabel(metrics = []) {
    const ordered = [...metrics].filter(Boolean).sort((a, b) => compareMonthKeys(a.period, b.period));
    if (!ordered.length) return selectedPredictionRangeLabel();
    const firstPeriod = ordered[0].period;
    const lastPeriod = ordered[ordered.length - 1].period;
    return ordered.length === 1 || firstPeriod === lastPeriod
      ? formatMonth(firstPeriod)
      : `${formatMonth(firstPeriod)} through ${formatMonth(lastPeriod)}`;
  }

  function predictionConflictsForSelection(context = getPredictionContext()) {
    if (!context) return [];
    const months = selectedPredictionMonths();
    const models = selectedModelNames();
    if (!months.length || !models.length) return [];

    const savedKeys = new Set(savedPredictionRowsForContext(context).map((row) => (
      `${cleanText(row.period)}||${normalizeModelKey(row.modelName)}`
    )));

    const conflicts = [];
    for (const period of months) {
      for (const modelName of models) {
        const normalizedModel = normalizeModelKey(modelName);
        if (savedKeys.has(`${period}||${normalizedModel}`)) {
          conflicts.push({ period, modelName: normalizedModel });
        }
      }
    }
    return conflicts;
  }

  function formatPredictionConflictMessage(conflicts = []) {
    if (!conflicts.length) return "";
    const shown = conflicts.slice(0, 3).map((conflict) => `${modelLabel(conflict.modelName)} for ${formatMonth(conflict.period)}`);
    const extra = conflicts.length > shown.length ? ` and ${conflicts.length - shown.length} more` : "";
    return `Already saved: ${shown.join(", ")}${extra}. Delete the existing prediction before generating it again.`;
  }

  function modelConflictsBySelectedMonth(context = getPredictionContext()) {
    const conflictsByModel = new Map();
    if (!context) return conflictsByModel;
    const selectedMonths = new Set(selectedPredictionMonths());
    if (!selectedMonths.size) return conflictsByModel;

    for (const row of savedPredictionRowsForContext(context)) {
      const period = cleanText(row.period);
      const modelName = normalizeModelKey(row.modelName);
      if (!period || !modelName || !selectedMonths.has(period)) continue;
      if (!conflictsByModel.has(modelName)) conflictsByModel.set(modelName, []);
      conflictsByModel.get(modelName).push(period);
    }
    return conflictsByModel;
  }

  function workingPredictionModelNamesForContext(context = getPredictionContext()) {
    const working = new Set();
    if (activeJobMatchesContext(context)) {
      const completed = new Set((activePredictionJob?.completedModels || []).map(normalizeModelKey));
      const current = normalizeModelKey(activePredictionJob?.modelName);
      if (current && !completed.has(current)) {
        working.add(current);
      } else {
        const pending = (activePredictionJob?.modelNames || []).map(normalizeModelKey).find((modelName) => modelName && !completed.has(modelName));
        if (pending) working.add(pending);
      }
    }
    if (deletingPredictionMonth) {
      for (const modelName of deletingPredictionModels || []) {
        const normalized = normalizeModelKey(modelName);
        if (normalized) working.add(normalized);
      }
    }
    return working;
  }

  function updatePredictionModelAvailability(disabled = false) {
    const selectedMonths = selectedPredictionMonths();
    const conflictsByModel = modelConflictsBySelectedMonth();
    const workingModels = workingPredictionModelNamesForContext();
    for (const input of predictionModelCheckboxes()) {
      const modelName = normalizeModelKey(input.value);
      const conflictPeriods = conflictsByModel.get(modelName) || [];
      const hasConflict = conflictPeriods.length > 0;
      const isFullyGenerated = selectedMonths.length > 0 && conflictPeriods.length >= selectedMonths.length;
      const isWorking = workingModels.has(modelName);
      if (isFullyGenerated) input.checked = false;
      input.disabled = !!disabled || isFullyGenerated || isWorking;

      const label = input.closest(".prediction-model-option");
      if (!label) continue;
      label.classList.toggle("prediction-model-option-disabled", isFullyGenerated);
      label.classList.toggle("prediction-model-option-partial", hasConflict && !isFullyGenerated);
      label.classList.toggle("prediction-model-option-working", isWorking);
      label.title = hasConflict
        ? `Already saved for ${conflictPeriods.map(formatMonth).join(", ")}. ${isFullyGenerated ? "No selected months remain for this model." : "The missing selected months can still be generated."}`
        : "";

      let note = label.querySelector(".prediction-model-option-conflict");
      if (!note) {
        note = document.createElement("small");
        note.className = "prediction-model-option-conflict";
        label.querySelector(".prediction-model-option-copy")?.appendChild(note);
      }
      note.hidden = !hasConflict;
      note.textContent = hasConflict
        ? (isFullyGenerated
          ? `Already saved for selected month${conflictPeriods.length === 1 ? "" : "s"}`
          : `Already saved for ${conflictPeriods.map(formatMonth).join(", ")}`)
        : "";
    }
  }

  function predictionGenerationPlan(context = getPredictionContext()) {
    const months = selectedPredictionMonths();
    const models = selectedModelNames();
    const savedKeys = new Set(savedPredictionRowsForContext(context).map((row) => (
      `${cleanText(row.period)}||${normalizeModelKey(row.modelName)}`
    )));
    const requests = [];
    const skipped = [];

    for (const modelNameRaw of models) {
      const modelName = normalizeModelKey(modelNameRaw);
      if (!modelName) continue;
      const targetMonths = [];
      const skippedMonths = [];
      for (const period of months) {
        if (savedKeys.has(`${period}||${modelName}`)) skippedMonths.push(period);
        else targetMonths.push(period);
      }
      if (targetMonths.length) requests.push({ modelName, targetMonths });
      if (skippedMonths.length) skipped.push({ modelName, targetMonths: skippedMonths });
    }

    const targetMonths = Array.from(new Set(requests.flatMap((request) => request.targetMonths))).sort(compareMonthKeys);
    const totalPredictions = requests.reduce((sum, request) => sum + request.targetMonths.length, 0);
    return { months, models, requests, skipped, targetMonths, totalPredictions };
  }

  function autoDisplayModelByPeriodForPlan(plan, context = getPredictionContext()) {
    const choices = {};
    if (!plan?.requests?.length || !context) return choices;
    const existingPeriods = new Set(
      savedPredictionRowsForContext(context)
        .filter((row) => !row.isOverriddenByActual)
        .map((row) => cleanText(row.period))
        .filter(Boolean),
    );

    for (const request of plan.requests) {
      const modelName = normalizeModelKey(request.modelName);
      if (!modelName) continue;
      for (const period of request.targetMonths || []) {
        const cleanPeriod = cleanText(period);
        if (!cleanPeriod || existingPeriods.has(cleanPeriod) || choices[cleanPeriod]) continue;
        choices[cleanPeriod] = modelName;
      }
    }
    return choices;
  }

  function predictionValidationMessages() {
    const messages = [];
    const plan = predictionGenerationPlan();
    if (!getPredictionContext()) messages.push("Select a state (for statewide) or a city first.");
    if (!plan.months.length) messages.push("Select at least one prediction month.");
    if (!plan.models.length) messages.push("Select at least one prediction model.");
    if (plan.models.length && predictionDisplayModelSelect && !predictionDisplayModelSelect.disabled && !normalizeModelKey(predictionDisplayModelSelect.value)) {
      messages.push("Choose the model shown on the map.");
    }
    if (plan.months.length && plan.models.length && plan.requests.length === 0) {
      messages.push("Selected predictions already exist.");
    }
    return messages;
  }

  function setPredictionValidation(messages = [], tone = "error") {
    if (!predictionValidation) return;
    const cleanMessages = messages.map((message) => cleanText(message)).filter(Boolean);
    predictionValidation.hidden = cleanMessages.length === 0;
    predictionValidation.textContent = cleanMessages.join(" ");
    predictionValidation.classList.toggle("prediction-validation-ok", tone === "ok");
    predictionValidation.classList.toggle("prediction-validation-muted", tone === "muted");
    predictionValidation.classList.toggle("prediction-validation-loading", tone === "loading");
  }

  function predictionReadyMessage(months, models, plan = predictionGenerationPlan()) {
    if (!plan.totalPredictions) return "Selected predictions already exist.";
    const predictionLabel = `${plan.totalPredictions} prediction${plan.totalPredictions === 1 ? "" : "s"}`;
    const modelLabelText = plan.requests.length === 1 ? modelLabel(plan.requests[0].modelName) : `${plan.requests.length} models`;
    return `Ready: ${predictionLabel} • ${modelLabelText}`;
  }

  function setPredictionInputsDisabled(disabled) {
    updatePredictionModelAvailability(!!disabled);
    if (predictionDisplayModelSelect) {
      const hasDisplayOptions = Array.from(predictionDisplayModelSelect.options).some((option) => normalizeModelKey(option.value));
      const displayState = displayModelControlState(getPredictionContext());
      predictionDisplayModelSelect.disabled = !!disabled || !hasDisplayOptions || !displayState.canEdit;
      predictionDisplayModelSelect.title = predictionDisplayModelSelect.disabled && displayState.reason
        ? displayState.reason
        : "";
    }
    if (predictionMonthOptions) {
      predictionMonthOptions.querySelectorAll('input[type="checkbox"]').forEach((input) => {
        input.disabled = !!disabled;
      });
    }
  }

  function savedPredictionRowsForContext(context) {
    if (!context || !store?.savedPredictionRows) return [];
    return store.savedPredictionRows
      .filter((row) => row.stateCode === context.stateCode && row.cityKey === context.cityKey && row.propertyType === context.propertyType)
      .sort((a, b) => compareMonthKeys(a.period, b.period) || modelLabel(a.modelName).localeCompare(modelLabel(b.modelName)));
  }

  function hasSavedPredictionsForContextMonth(context, period) {
    if (!context || !store?.savedPredictionRows || !period) return false;
    const p = cleanText(period);
    return store.savedPredictionRows.some((row) => (
      row.stateCode === context.stateCode
      && row.cityKey === context.cityKey
      && row.propertyType === context.propertyType
      && cleanText(row.period) === p
      && !row.isOverriddenByActual
    ));
  }

  function predictionRowToMetric(row) {
    if (!row) return null;
    return {
      ...Object.fromEntries(METRIC_DEFS.map((def) => [def.key, NaN])),
      median_sale_price: row.predictedPrice,
      median_sale_price_yoy: row.yoy,
      period: row.period,
      propertyType: row.propertyType,
      stateCode: row.stateCode,
      stateName: stateNameFromCode(row.stateCode),
      cityName: row.cityName,
      cityKey: row.cityKey,
      lastUpdated: row.generatedAt,
      isPrediction: true,
      modelName: row.modelName,
      sourceLastPeriod: row.sourceLastPeriod,
      isOverriddenByActual: row.isOverriddenByActual,
    };
  }

  function renderPredictionMonthOptions(context) {
    if (!predictionMonthOptions) return;
    const previousSelected = new Set(selectedPredictionMonths());
    const previousDropdown = predictionMonthOptions.querySelector(".prediction-month-dropdown");
    const wasOpen = !!previousDropdown?.open;
    predictionMonthOptions.innerHTML = "";
    const options = predictionMonthOptionsFromStore();
    const queuedSelected = pendingPredictionMonths.length
      ? new Set(pendingPredictionMonths.filter((period) => options.includes(period)))
      : null;
    pendingPredictionMonths = [];
    const savedCountsByMonth = new Map();
    for (const row of savedPredictionRowsForContext(context)) {
      savedCountsByMonth.set(row.period, (savedCountsByMonth.get(row.period) || 0) + 1);
    }
    let defaultChecked = false;

    if (!options.length) {
      const empty = document.createElement("div");
      empty.className = "small";
      empty.textContent = "No Redfin historical month is loaded yet.";
      predictionMonthOptions.appendChild(empty);
      return;
    }

    const details = document.createElement("details");
    details.className = "prediction-month-dropdown";
    const dropdownDisabled = anyPredictionJobActive() || anyRedfinFetchActive();
    details.classList.toggle("prediction-month-dropdown-disabled", dropdownDisabled);
    details.open = wasOpen && !dropdownDisabled;
    details.addEventListener("toggle", () => {
      if (dropdownDisabled && details.open) details.open = false;
      if (!details.open) details.querySelector("summary")?.blur();
    });

    const summary = document.createElement("summary");
    summary.className = "prediction-month-trigger";
    summary.setAttribute("aria-disabled", dropdownDisabled ? "true" : "false");
    summary.addEventListener("click", (event) => {
      if (dropdownDisabled) {
        event.preventDefault();
        details.open = false;
      }
    });
    const summaryText = document.createElement("span");
    summaryText.className = "prediction-month-trigger-text";
    const summaryMeta = document.createElement("span");
    summaryMeta.className = "prediction-month-trigger-meta";
    summary.appendChild(summaryText);
    summary.appendChild(summaryMeta);

    const list = document.createElement("div");
    list.className = "prediction-month-dropdown-list";

    const refreshSummary = () => {
      const selected = selectedPredictionMonths();
      summaryText.textContent = selected.length
        ? selected.map(formatMonth).join(", ")
        : "Select prediction months";
      summaryMeta.hidden = true;
      summaryMeta.textContent = "";
    };

    for (const period of options) {
      const optionLabel = document.createElement("label");
      optionLabel.className = "prediction-month-option";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.value = period;
      input.disabled = anyPredictionJobActive() || anyRedfinFetchActive();
      if (queuedSelected?.has(period)) {
        input.checked = true;
        defaultChecked = true;
      } else if (previousSelected.has(period) && !queuedSelected) {
        input.checked = true;
        defaultChecked = true;
      } else if ((queuedSelected ? queuedSelected.size === 0 : previousSelected.size === 0) && !defaultChecked) {
        input.checked = true;
        defaultChecked = true;
      }
      input.addEventListener("change", () => {
        clearPredictionPanelError();
        refreshSummary();
        updatePredictionPanel();
      });

      const copy = document.createElement("span");
      copy.className = "prediction-month-option-copy";
      const title = document.createElement("span");
      title.className = "prediction-month-option-title";
      title.textContent = formatMonth(period);
      const meta = document.createElement("span");
      meta.className = "prediction-month-option-meta";
      const savedCount = savedCountsByMonth.get(period) || 0;
      meta.textContent = `${savedCount} saved model${savedCount === 1 ? "" : "s"}`;
      copy.appendChild(title);
      copy.appendChild(meta);
      optionLabel.appendChild(input);
      optionLabel.appendChild(copy);
      list.appendChild(optionLabel);
    }

    details.appendChild(summary);
    details.appendChild(list);
    predictionMonthOptions.appendChild(details);
    refreshSummary();
  }

  function renderPredictionMonthList(metrics = [], emptyMessage = "No saved predictions yet.") {
    if (!cityPredictionMonthList) return;
    cityPredictionMonthList.innerHTML = "";
    const ordered = [...metrics]
      .filter(Boolean)
      .sort((a, b) => compareMonthKeys(a.period, b.period)
        || modelLabel(a.modelName).localeCompare(modelLabel(b.modelName)));

    if (cityPredictionListEmpty) {
      cityPredictionListEmpty.textContent = emptyMessage;
      cityPredictionListEmpty.hidden = ordered.length > 0;
    }

    cityPredictionMonthList.hidden = ordered.length === 0;
    if (!ordered.length) return;

    const metricsByPeriod = new Map();
    for (const metric of ordered) {
      const period = cleanText(metric.period);
      if (!metricsByPeriod.has(period)) metricsByPeriod.set(period, []);
      metricsByPeriod.get(period).push(metric);
    }

    for (const [period, periodMetrics] of metricsByPeriod.entries()) {
      const group = document.createElement("section");
      group.className = "prediction-month-group";

      const heading = document.createElement("div");
      heading.className = "prediction-month-group-heading";
      heading.innerHTML = `
        <div class="prediction-month-group-title">${formatMonth(period)}</div>
        <div class="prediction-month-group-count">${periodMetrics.length} model${periodMetrics.length === 1 ? "" : "s"}</div>
      `;
      group.appendChild(heading);

      const rows = document.createElement("div");
      rows.className = "prediction-month-group-rows";

      for (const metric of periodMetrics) {
        const row = document.createElement("div");
        const metricModel = normalizeModelKey(metric.modelName);
        const metricPeriod = cleanText(metric.period);
        const deletingThis = deletingPredictionMonth === metricPeriod && (!deletingPredictionModels.length || deletingPredictionModels.includes(metricModel));
        const isDisplayedOnMap = predictionIsDisplayedForMonth(metric);
        row.className = `prediction-month-row${metric.isOverriddenByActual ? " prediction-month-row-overridden" : ""}${isDisplayedOnMap ? " prediction-month-row-displayed" : ""}`;
        const modelText = metric.modelName ? modelLabel(metric.modelName) : modelLabel(selectedModelName());
        const generatedText = metric.lastUpdated ? `Generated ${formatTimestamp(metric.lastUpdated)}` : "";
        const displayAction = isDisplayedOnMap
          ? `<div class="prediction-month-displayed-label">Displayed on map</div>`
          : (metric.isOverriddenByActual
            ? `<div class="prediction-month-unavailable-label">Actual data available</div>`
            : `<button class="prediction-month-display-btn" type="button" data-model-name="${metricModel}" data-period="${metricPeriod}">Display prediction</button>`);
        row.innerHTML = `
          <div class="prediction-month-row-main">
            <div class="prediction-month-row-title">${modelText}</div>
            <div class="prediction-month-row-sub">${formatSignedPercent(metric.median_sale_price_yoy)} YoY</div>
            ${metric.sourceLastPeriod ? `<div class="prediction-month-row-sub prediction-month-row-generated">History through ${formatMonth(metric.sourceLastPeriod)}</div>` : ""}
            ${metric.isOverriddenByActual ? `<div class="prediction-month-row-sub prediction-month-row-generated">Actual Redfin data is now available, so this prediction is kept here but not plotted.</div>` : ""}
            ${generatedText ? `<div class="prediction-month-row-sub prediction-month-row-generated">${generatedText}</div>` : ""}
          </div>
          <div class="prediction-month-row-side">
            <div class="prediction-month-row-price">${formatMetricValue(METRIC_DEFS[0], metric.median_sale_price)}</div>
            ${displayAction}
            <button class="prediction-month-delete-btn" type="button" data-period="${metricPeriod}" data-model-name="${metricModel}" ${deletingThis ? "disabled" : ""}>${deletingThis ? "Deleting…" : "Delete"}</button>
          </div>
        `;
        const displayBtn = row.querySelector(".prediction-month-display-btn");
        if (displayBtn) {
          displayBtn.addEventListener("click", () => { void usePredictionOnMap(metric); });
        }
        const deleteBtn = row.querySelector(".prediction-month-delete-btn");
        if (deleteBtn) {
          deleteBtn.addEventListener("click", () => { void removePredictionMonthForSelectedCity(metricPeriod, [metricModel]); });
        }
        rows.appendChild(row);
      }

      group.appendChild(rows);
      cityPredictionMonthList.appendChild(group);
    }
  }

  function updatePredictionResultFields(predictionMetric, predictionMetrics = []) {
    if (cityPredictionModel) {
      cityPredictionModel.textContent = predictionMetric?.modelName ? modelLabel(predictionMetric.modelName) : modelLabel(selectedModelName());
    }
    if (cityPredictionTargetMonth) {
      cityPredictionTargetMonth.textContent = predictionMetrics.length ? savedPredictionRangeLabel(predictionMetrics) : "";
      cityPredictionTargetMonth.hidden = predictionMetrics.length === 0;
    }
    if (cityPredictionValue) {
      cityPredictionValue.textContent = predictionMetric ? formatMetricValue(METRIC_DEFS[0], predictionMetric.median_sale_price) : "—";
    }
    if (cityPredictionYoy) {
      cityPredictionYoy.textContent = predictionMetric ? formatSignedPercent(predictionMetric.median_sale_price_yoy) : "—";
    }
    if (cityPredictionGenerated) {
      cityPredictionGenerated.textContent = predictionMetric ? formatTimestamp(predictionMetric.lastUpdated) : "—";
    }
    renderPredictionMonthList(predictionMetrics);
  }

  function formatTimestamp(value) {
    const text = cleanText(value);
    if (!text) return "—";

    const direct = new Date(text);
    if (!Number.isNaN(direct.getTime())) return timestampFormatter.format(direct);

    const normalized = text
      .replace(/ UTC$/i, "Z")
      .replace(/ GMT$/i, "Z")
      .replace(/ (\d{2}:\d{2}:\d{2})(?:\.\d+)?$/, "T$1Z");
    const fallback = new Date(normalized);
    if (!Number.isNaN(fallback.getTime())) return timestampFormatter.format(fallback);

    return text;
  }

  function yoyFillScaleForValues(values) {
    const valid = values.filter((value) => Number.isFinite(value));
    if (!valid.length) {
      return () => STATE_EMPTY_FILL;
    }
    return d3.scaleLinear()
      .domain([-0.10, 0, 0.10])
      .range(["#16a34a", "#facc15", "#dc2626"])
      .clamp(true);
  }

  function trendStrokeColor() {
    return "rgba(17, 24, 39, 0.42)";
  }

  function trendStrokeWidth(value, isActive = false) {
    return isActive ? 1.4 : 0.95;
  }

  function inferEncodingFromBytes(u8) {
    if (!u8 || !u8.length) return "utf-8";
    if (u8.length >= 3 && u8[0] === 0xef && u8[1] === 0xbb && u8[2] === 0xbf) return "utf-8";
    if (u8.length >= 2 && u8[0] === 0xff && u8[1] === 0xfe) return "utf-16le";
    if (u8.length >= 2 && u8[0] === 0xfe && u8[1] === 0xff) return "utf-16be";
    let zeroesAtOdd = 0;
    let zeroesAtEven = 0;
    const n = Math.min(u8.length, 2000);
    for (let i = 0; i < n; i += 1) {
      if (u8[i] === 0) {
        if (i % 2 === 0) zeroesAtEven += 1;
        else zeroesAtOdd += 1;
      }
    }
    if (zeroesAtOdd > 20 && zeroesAtOdd > zeroesAtEven * 3) return "utf-16le";
    if (zeroesAtEven > 20 && zeroesAtEven > zeroesAtOdd * 3) return "utf-16be";
    return "utf-8";
  }

  async function fetchTextWithEncoding(url) {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    const buf = await res.arrayBuffer();
    const u8 = new Uint8Array(buf);
    const enc = inferEncodingFromBytes(u8);
    let text = new TextDecoder(enc).decode(buf);
    if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
    return text;
  }

  async function loadFirstWorkingText(candidates, label) {
    const errors = [];
    for (const url of candidates) {
      try {
        const text = await fetchTextWithEncoding(url);
        return { text, url };
      } catch (err) {
        errors.push(`${url} (${err?.message ?? err})`);
      }
    }
    throw new Error(`Could not load any ${label}. Tried: ${errors.join("; ")}`);
  }

  function detectDelimiter(text) {
    const firstLine = text.split(/\r?\n/, 1)[0] ?? "";
    const tabCount = (firstLine.match(/\t/g) ?? []).length;
    const commaCount = (firstLine.match(/,/g) ?? []).length;
    return tabCount > commaCount ? "\t" : ",";
  }

  function parseDsvNormalized(text) {
    const delimiter = detectDelimiter(text);
    const parsed = d3.dsvFormat(delimiter).parse(text, (row) => {
      const out = {};
      for (const [key, value] of Object.entries(row)) {
        out[normalizeHeader(key)] = value;
      }
      return out;
    });
    return { rows: parsed, headers: parsed.columns.map(normalizeHeader), delimiter };
  }

  function monthKeyFromDate(raw) {
    const text = cleanText(raw);
    if (!text) return null;
    const m = text.match(/^(\d{4})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-01`;
    const parsed = d3.utcParse("%B %Y")(text.replace(/\s+/g, " "));
    if (!parsed) return null;
    return d3.utcFormat("%Y-%m-01")(parsed);
  }

  function formatMonth(monthIso) {
    return monthFormatter.format(new Date(`${monthIso}T12:00:00Z`));
  }

  function isForecastPeriod(period) {
    const selected = cleanText(period);
    if (!selected || !store?.lastHistoricalPeriod || !store?.maxPredictionPeriod) return false;
    return compareMonthKeys(selected, store.lastHistoricalPeriod) > 0
      && compareMonthKeys(selected, store.maxPredictionPeriod) <= 0;
  }

  function isPredictionPeriod(period) {
    return !!store?.predictionPeriods?.has(period) || isForecastPeriod(period);
  }

  function currentPeriodIsPrediction() {
    return isPredictionPeriod(currentPeriod());
  }

  function formatPeriodLabel(period) {
    const label = formatMonth(period);
    return isPredictionPeriod(period) ? `${label} (Prediction)` : label;
  }

  function addMonthsToMonthKey(period, months) {
    if (!period) return null;
    const [yearText, monthText] = String(period).split("-");
    const year = Number(yearText);
    const month = Number(monthText);
    if (!Number.isFinite(year) || !Number.isFinite(month)) return null;
    const date = new Date(Date.UTC(year, month - 1 + months, 1));
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-01`;
  }

  function nextPredictionPeriod() {
    return addMonthsToMonthKey(store?.lastHistoricalPeriod, 1);
  }

  function predictionIdentityKey(context) {
    if (!context) return "";
    return `${context.stateCode}||${context.cityKey}||${context.propertyType}`;
  }

  function normalizeCityBase(name) {
    return cleanText(name)
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/&/g, " and ")
      .replace(/[.']/g, "")
      .replace(/-/g, " ")
      .replace(/\([^)]*\)/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function cityNameAliases(name) {
    const base = normalizeCityBase(name);
    if (!base) return [];
    const aliases = new Set([base]);
    if (base.endsWith(" city")) aliases.add(base.slice(0, -5).trim());
    else aliases.add(`${base} city`);

    const swapLeading = (from, to) => {
      if (base.startsWith(`${from} `)) aliases.add(`${to} ${base.slice(from.length + 1)}`.trim());
    };
    swapLeading("st", "saint");
    swapLeading("saint", "st");
    swapLeading("mt", "mount");
    swapLeading("mount", "mt");
    swapLeading("ft", "fort");
    swapLeading("fort", "ft");
    if (base.endsWith(" municipality")) aliases.add(base.replace(/ municipality$/, ""));
    return Array.from(aliases).filter(Boolean);
  }

  function cityKey(name) {
    return cityNameAliases(name)[0] ?? normalizeCityBase(name);
  }

  function formatMetricValue(metricDef, value) {
    if (!Number.isFinite(value)) return "No data";
    switch (metricDef.type) {
      case "currency":
        return fmtMoney.format(value);
      case "integer":
        return fmtInteger.format(value);
      case "number":
        return fmtNumber.format(value);
      case "days":
        return `${fmtInteger.format(value)} days`;
      case "percent_ratio":
        return fmtPercent.format(value);
      default:
        return fmtNumber.format(value);
    }
  }

  function extractMetrics(row) {
    const metrics = {};
    for (const def of METRIC_DEFS) {
      let value = parseNumericValue(row[def.key]);
      if (PERCENT_RATIO_KEYS.has(def.key)) value = normalizeRatioValue(value);
      metrics[def.key] = value;
    }
    return metrics;
  }

  function metricKey(propertyType, period, stateCode, cityKeyValue) {
    return `${propertyType}||${period}||${stateCode}||${cityKeyValue}`;
  }

  function stateMetricKey(propertyType, period, stateCode) {
    return `${propertyType}||${period}||${stateCode}`;
  }

  function buildCityReference(rows) {
    const byState = new Map();
    const aliasByState = new Map();

    for (const row of rows) {
      const cityName = cleanText(row.city ?? row.City);
      const stateCode = normalizeStateCode(row.state_code ?? row.State, row.state ?? row.State);
      if (!cityName || !stateCode) continue;
      const entry = {
        cityName,
        stateCode,
        stateName: stateNameFromCode(stateCode),
        population: parseNumericValue(row.population ?? row.Population),
        lat: parseNumericValue(row.lat ?? row.latitude),
        lon: parseNumericValue(row.lon ?? row.longitude),
        key: cityKey(cityName),
      };
      if (!Number.isFinite(entry.lat) || !Number.isFinite(entry.lon)) continue;
      if (!byState.has(stateCode)) byState.set(stateCode, []);
      byState.get(stateCode).push(entry);
      if (!aliasByState.has(stateCode)) aliasByState.set(stateCode, new Map());
      for (const alias of cityNameAliases(cityName)) {
        if (!aliasByState.get(stateCode).has(alias)) aliasByState.get(stateCode).set(alias, entry);
      }
    }

    for (const entries of byState.values()) {
      entries.sort((a, b) => {
        const popDiff = (Number.isFinite(b.population) ? b.population : -1) - (Number.isFinite(a.population) ? a.population : -1);
        return popDiff || a.cityName.localeCompare(b.cityName);
      });
    }

    return {
      byState,
      find(stateCode, rawCityName) {
        const aliasMap = aliasByState.get(stateCode);
        if (!aliasMap) return null;
        for (const alias of cityNameAliases(rawCityName)) {
          if (aliasMap.has(alias)) return aliasMap.get(alias);
        }
        return null;
      },
    };
  }

  function isCityRow(row) {
    const regionType = cleanText(row.region_type).toLowerCase();
    const city = cleanText(row.city);
    return CITY_REGION_TYPES.has(regionType) || (city && !STATE_REGION_TYPES.has(regionType));
  }

  function isStateRow(row) {
    const regionType = cleanText(row.region_type).toLowerCase();
    if (STATE_REGION_TYPES.has(regionType)) return true;
    return !cleanText(row.city) && !!normalizeStateCode(row.state_code, row.state || row.region);
  }

  function buildDataStore(rows, cityReferenceRef) {
    const propertySet = new Set();
    const periodSet = new Set();
    const cityMetrics = new Map();
    const cityMetricsByStatePeriod = new Map();
    const stateMetrics = new Map();
    let globalMin = Infinity;
    let globalMax = -Infinity;

    for (const row of rows) {
      const period = monthKeyFromDate(row.period_end || row.period_begin);
      const propertyType = normalizeProperty(row.property_type);
      const stateCode = normalizeStateCode(row.state_code, row.state || row.region);
      if (!period || !propertyType || !stateCode) continue;

      propertySet.add(propertyType);
      periodSet.add(period);

      if (isCityRow(row)) {
        const rawCity = cleanText(row.city || row.region);
        if (!rawCity) continue;
        const cityRef = cityReferenceRef.find(stateCode, rawCity);
        if (!cityRef) continue;
        const metrics = extractMetrics(row);
        const price = metrics.median_sale_price;
        if (Number.isFinite(price) && price > 0) {
          globalMin = Math.min(globalMin, price);
          globalMax = Math.max(globalMax, price);
        }
        const cityMetric = {
          ...metrics,
          period,
          propertyType,
          stateCode,
          stateName: stateNameFromCode(stateCode),
          cityName: cityRef.cityName,
          cityKey: cityRef.key,
          lastUpdated: cleanText(row.last_updated),
        };
        cityMetrics.set(metricKey(propertyType, period, stateCode, cityRef.key), cityMetric);
        const stateBucketKey = stateMetricKey(propertyType, period, stateCode);
        if (!cityMetricsByStatePeriod.has(stateBucketKey)) cityMetricsByStatePeriod.set(stateBucketKey, []);
        cityMetricsByStatePeriod.get(stateBucketKey).push(cityMetric);
      } else if (isStateRow(row)) {
        const metrics = extractMetrics(row);
        stateMetrics.set(stateMetricKey(propertyType, period, stateCode), {
          ...metrics,
          period,
          propertyType,
          stateCode,
          stateName: stateNameFromCode(stateCode),
          lastUpdated: cleanText(row.last_updated),
        });
      }
    }

    if (!Number.isFinite(globalMin) || !Number.isFinite(globalMax) || globalMin === globalMax) {
      globalMin = 0;
      globalMax = 1;
    }

    return {
      periods: Array.from(periodSet).sort(),
      propertyTypes: Array.from(propertySet).sort((a, b) => a.localeCompare(b)),
      cityMetrics,
      cityMetricsByStatePeriod,
      stateMetrics,
      savedPredictionRows: [],
      globalMin,
      globalMax,
    };
  }

  async function loadCityReference() {
    const { text } = await loadFirstWorkingText(CITY_REFERENCE_CANDIDATES, "city reference file");
    const { rows } = parseDsvNormalized(text);
    return buildCityReference(rows);
  }

  async function loadRedfinData(cityReferenceRef) {
    const params = new URLSearchParams(window.location.search);
    const explicitDataUrl = cleanText(params.get("data"));
    const candidates = explicitDataUrl ? [explicitDataUrl] : DEFAULT_DATA_CANDIDATES;
    const { text } = await loadFirstWorkingText(candidates, "default data file");
    const { rows, headers, delimiter } = parseDsvNormalized(text);
    const built = buildDataStore(rows, cityReferenceRef);
    if (!built.periods.length) {
      throw new Error(`No usable rows were found. Delimiter looked like ${JSON.stringify(delimiter)} and headers were: ${headers.join(", ")}`);
    }

    built.predictionPeriods = new Set();
    built.maxPredictionPeriod = null;
    built.lastHistoricalPeriod = built.periods[built.periods.length - 1] ?? null;
    built.defaultPeriodIndex = Math.max(0, built.periods.length - 1);

    const explicitPredictionUrl = cleanText(params.get("predictions"));
    if (explicitPredictionUrl) {
      const predictionRows = await loadOptionalPredictionRows([explicitPredictionUrl], true);
      if (predictionRows?.length) {
        mergePredictionRowsIntoStore(built, predictionRows, cityReferenceRef);
      }
    } else {
      const apiPredictionRows = await loadPredictionRowsFromApi();
      if (Array.isArray(apiPredictionRows)) {
        if (apiPredictionRows.length) {
          mergePredictionRowsIntoStore(built, apiPredictionRows, cityReferenceRef);
        }
      } else {
        const predictionRows = await loadOptionalPredictionRows(DEFAULT_PREDICTION_CANDIDATES, false);
        if (predictionRows?.length) {
          mergePredictionRowsIntoStore(built, predictionRows, cityReferenceRef);
        }
      }
    }

    return built;
  }

  async function loadOptionalPredictionRows(candidates, strict = false) {
    const errors = [];
    for (const url of candidates) {
      try {
        const { text } = await loadFirstWorkingText([url], "prediction data file");
        const { rows } = parseDsvNormalized(text);
        if (rows.length) return rows;
      } catch (err) {
        errors.push(`${url} (${err?.message ?? err})`);
      }
    }

    if (strict) {
      throw new Error(`Could not load the requested prediction data file. Tried: ${errors.join("; ")}`);
    }

    return null;
  }

  async function loadPredictionRowsFromApi() {
    try {
      const response = await fetch("./api/predictions/list", {
        headers: { Accept: "application/json" },
        cache: "no-store",
      });
      if (!response.ok) return null;
      const payload = await response.json();
      return Array.isArray(payload?.rows) ? payload.rows : [];
    } catch {
      return null;
    }
  }

  function compareMonthKeys(a, b) {
    const left = cleanText(a);
    const right = cleanText(b);
    if (!left && !right) return 0;
    if (!left) return -1;
    if (!right) return 1;
    return left.localeCompare(right);
  }

  function monthRangeInclusive(start, end) {
    if (!start || !end) return [];
    if (compareMonthKeys(start, end) > 0) return [];
    const out = [];
    let cur = start;
    let guard = 0;
    while (cur && compareMonthKeys(cur, end) <= 0 && guard < 800) {
      out.push(cur);
      cur = addMonthsToMonthKey(cur, 1);
      guard += 1;
    }
    return out;
  }

  function cityHistoricalMedianSeries(context, yearsValue) {
    if (!store || !context) return { points: [], hasAny: false };
    const lastH = store.lastHistoricalPeriod;
    if (!lastH) return { points: [], hasAny: false };
    const propertyType = context.propertyType || currentPropertyType();
    const { stateCode, cityKey } = context;
    let cutoff;
    if (String(yearsValue) === "all") {
      cutoff = store.periods[0] || lastH;
    } else {
      const y = Math.max(1, Math.min(50, parseInt(String(yearsValue), 10) || 5));
      cutoff = addMonthsToMonthKey(lastH, -12 * y);
    }
    if (compareMonthKeys(cutoff, lastH) > 0) {
      return { points: [], hasAny: false };
    }
    const months = monthRangeInclusive(cutoff, lastH);
    const points = months.map((period) => {
      const m = store.cityMetrics.get(metricKey(propertyType, period, stateCode, cityKey));
      if (!m || m.isPrediction) {
        return { period, price: null };
      }
      const price = m.median_sale_price;
      return { period, price: Number.isFinite(price) && price > 0 ? price : null };
    });
    return { points, hasAny: points.some((p) => p.price != null) };
  }

  function stateHistoricalMedianFromCities(stateCode, yearsValue) {
    if (!store || !stateCode || !store.cityMetricsByStatePeriod) return { points: [], hasAny: false };
    const lastH = store.lastHistoricalPeriod;
    if (!lastH) return { points: [], hasAny: false };
    const propertyType = currentPropertyType();
    let cutoff;
    if (String(yearsValue) === "all") {
      cutoff = store.periods[0] || lastH;
    } else {
      const y = Math.max(1, Math.min(50, parseInt(String(yearsValue), 10) || 5));
      cutoff = addMonthsToMonthKey(lastH, -12 * y);
    }
    if (compareMonthKeys(cutoff, lastH) > 0) {
      return { points: [], hasAny: false };
    }
    const months = monthRangeInclusive(cutoff, lastH);
    const points = months.map((period) => {
      const bucket = store.cityMetricsByStatePeriod.get(stateMetricKey(propertyType, period, stateCode)) ?? [];
      const prices = [];
      for (const m of bucket) {
        if (compareMonthKeys(period, lastH) <= 0 && m.isPrediction) {
          continue;
        }
        const price = m.median_sale_price;
        if (Number.isFinite(price) && price > 0) {
          prices.push(price);
        }
      }
      if (!prices.length) {
        return { period, price: null };
      }
      const med = d3.median(prices);
      return { period, price: Number.isFinite(med) && med > 0 ? med : null };
    });
    return { points, hasAny: points.some((p) => p.price != null) };
  }

  function getPriceHistorySeries(yearsValue) {
    if (selectedCityContext) {
      return cityHistoricalMedianSeries(selectedCityContext, yearsValue);
    }
    if (selectedState) {
      const sc = fipsToState(selectedState.id);
      if (sc) {
        return stateHistoricalMedianFromCities(sc, yearsValue);
      }
    }
    return { points: [], hasAny: false };
  }

  const PRICE_HISTORY_YEAR_CHOICES = [1, 2, 3, 5, 10, 15, 20];
  const PRICE_HISTORY_PREFERRED_KEY = "5";

  function maxLookbackYearsFromStore() {
    if (!store?.periods?.length || !store.lastHistoricalPeriod) return 1;
    const first = store.periods[0];
    const last = store.lastHistoricalPeriod;
    if (compareMonthKeys(first, last) > 0) return 1;
    if (compareMonthKeys(first, last) === 0) return 1;
    const months = monthRangeInclusive(first, last).length;
    return Math.max(1, Math.min(80, Math.floor(months / 12)));
  }

  function syncPriceHistoryYearOptions() {
    if (!priceHistoryYears) return;
    const current = String(priceHistoryYears.value);
    const maxY = maxLookbackYearsFromStore();
    let yearOpts = PRICE_HISTORY_YEAR_CHOICES.filter((y) => y <= maxY);
    if (!yearOpts.length) {
      yearOpts = [1];
    }
    const valid = new Set([...yearOpts.map(String), "all"]);
    priceHistoryYears.innerHTML = "";
    for (const y of yearOpts) {
      const o = document.createElement("option");
      o.value = String(y);
      o.textContent = y === 1 ? "1 year" : `${y} years`;
      priceHistoryYears.appendChild(o);
    }
    {
      const o = document.createElement("option");
      o.value = "all";
      o.textContent = "Max";
      priceHistoryYears.appendChild(o);
    }
    if (valid.has(current)) {
      priceHistoryYears.value = current;
    } else if (valid.has(PRICE_HISTORY_PREFERRED_KEY)) {
      priceHistoryYears.value = PRICE_HISTORY_PREFERRED_KEY;
    } else if (yearOpts.length) {
      priceHistoryYears.value = String(yearOpts[yearOpts.length - 1]);
    } else {
      priceHistoryYears.value = "all";
    }
  }

  function fillForecastTimelineThroughFarthestPrediction(storeRef, periodSet) {
    const predictionPeriods = Array.from(storeRef.predictionPeriods ?? []).sort(compareMonthKeys);
    const farthestPredictionPeriod = predictionPeriods[predictionPeriods.length - 1] ?? null;
    storeRef.maxPredictionPeriod = farthestPredictionPeriod;

    if (!storeRef.lastHistoricalPeriod || !farthestPredictionPeriod) return;

    let cursor = addMonthsToMonthKey(storeRef.lastHistoricalPeriod, 1);
    let guard = 0;
    while (cursor && compareMonthKeys(cursor, farthestPredictionPeriod) <= 0 && guard < 120) {
      periodSet.add(cursor);
      cursor = addMonthsToMonthKey(cursor, 1);
      guard += 1;
    }
  }

  function predictionComparisonKey(context, modelName, period) {
    return `${predictionIdentityKey(context)}||${normalizeModelKey(modelName)}||${cleanText(period)}`;
  }

  function predictionDisplayRank(modelName, period = null) {
    const key = normalizeModelKey(modelName);
    if (key === selectedDisplayModelName(period)) return 0;
    if (key === defaultModelName) return 1;
    const optionIndex = modelOptions.findIndex((option) => option.key === key);
    return optionIndex >= 0 ? optionIndex + 2 : 999;
  }

  function mergePredictionRowsIntoStore(storeRef, rows, cityReferenceRef) {
    const emptyMetricValues = Object.fromEntries(METRIC_DEFS.map((def) => [def.key, NaN]));
    const propertyTypeFallback = storeRef.propertyTypes[0] || "Unknown";
    const periodSet = new Set(storeRef.periods);
    const selectedMetricsByKey = new Map();
    storeRef.predictionComparisonMetrics = new Map();
    storeRef.savedPredictionRows = [];
    const savedPredictionRowsByKey = new Map();

    const sortedRows = [...rows].sort((a, b) => {
      const aPeriod = monthKeyFromDate(a.prediction_date || a.period_begin || a.period_end) || "";
      const bPeriod = monthKeyFromDate(b.prediction_date || b.period_begin || b.period_end) || "";
      if (aPeriod !== bPeriod) return aPeriod.localeCompare(bPeriod);
      return `${cleanText(a.state_code)}|${cleanText(a.city)}|${cleanText(a.model_name)}`.localeCompare(`${cleanText(b.state_code)}|${cleanText(b.city)}|${cleanText(b.model_name)}`);
    });

    for (const row of sortedRows) {
      const period = monthKeyFromDate(row.prediction_date || row.period_begin || row.period_end);
      const stateCode = normalizeStateCode(row.state_code || row.requested_state_code, row.state || row.state_name || row.region);
      const rawCity = cleanText(row.city || row.requested_city || row.region);
      const price = parseNumericValue(row.predicted_median_sale_price ?? row.median_sale_price);
      if (!period || !stateCode || !rawCity || !Number.isFinite(price) || price <= 0) continue;

      let cityRef = cityReferenceRef.find(stateCode, rawCity);
      if (!cityRef && rawCity && cleanText(rawCity) === PREDICTION_STATEWIDE_CITY) {
        cityRef = {
          cityName: PREDICTION_STATEWIDE_CITY,
          key: stateWideCityKey(stateCode),
          stateCode,
          isStatewideAggregate: true,
        };
      }
      if (!cityRef) continue;

      const propertyType = normalizeProperty(row.property_type || propertyTypeFallback);
      if (!storeRef.propertyTypes.includes(propertyType)) {
        storeRef.propertyTypes.push(propertyType);
        storeRef.propertyTypes.sort((a, b) => a.localeCompare(b));
      }

      const metricStoreKey = metricKey(propertyType, period, stateCode, cityRef.key);
      const historicalMetric = storeRef.cityMetrics.get(metricStoreKey) ?? null;
      const priorYearPeriod = addMonthsToMonthKey(period, -12);
      const priorYearMetric = priorYearPeriod
        ? storeRef.cityMetrics.get(metricKey(propertyType, priorYearPeriod, stateCode, cityRef.key))
        : null;
      let yoy = parseNumericValue(
        row.predicted_median_sale_price_yoy
        ?? row.median_sale_price_yoy
        ?? row.predicted_yoy
        ?? row.yoy
      );
      const calculatedYoy = Number.isFinite(priorYearMetric?.median_sale_price) && priorYearMetric.median_sale_price !== 0
        ? (price / priorYearMetric.median_sale_price) - 1
        : NaN;
      if (Number.isFinite(yoy)) {
        yoy = normalizeRatioValue(yoy);
        if (Math.abs(yoy) < 0.000001 && Number.isFinite(calculatedYoy) && Math.abs(calculatedYoy) >= 0.000001) {
          yoy = calculatedYoy;
        }
      } else {
        yoy = calculatedYoy;
      }

      const sourceLastPeriod = monthKeyFromDate(row.source_last_period || row.history_through);
      const isOverriddenByActual = !!historicalMetric || (storeRef.lastHistoricalPeriod && compareMonthKeys(period, storeRef.lastHistoricalPeriod) <= 0);
      const modelName = normalizeModelKey(row.model_name || row.model || row.model_used) || defaultModelName;
      const savedPrediction = {
        period,
        propertyType,
        stateCode,
        stateName: stateNameFromCode(stateCode),
        cityName: cityRef.cityName,
        cityKey: cityRef.key,
        predictedPrice: price,
        yoy,
        modelName,
        generatedAt: cleanText(row.generated_at || row.last_updated),
        sourceLastPeriod,
        isOverriddenByActual,
      };
      const savedPredictionKey = `${propertyType}||${period}||${stateCode}||${cityRef.key}||${modelName}`;
      savedPredictionRowsByKey.set(savedPredictionKey, savedPrediction);

      const metric = {
        ...emptyMetricValues,
        median_sale_price: price,
        median_sale_price_yoy: yoy,
        period,
        propertyType,
        stateCode,
        stateName: stateNameFromCode(stateCode),
        cityName: cityRef.cityName,
        cityKey: cityRef.key,
        lastUpdated: savedPrediction.generatedAt,
        isPrediction: true,
        modelName,
        sourceLastPeriod,
        isOverriddenByActual,
        isStatewideAggregate: !!cityRef.isStatewideAggregate,
      };

      const comparisonContext = { propertyType, stateCode, cityKey: cityRef.key };
      storeRef.predictionComparisonMetrics.set(predictionComparisonKey(comparisonContext, modelName, period), metric);

      if (!isOverriddenByActual) {
        const existingSelected = selectedMetricsByKey.get(metricStoreKey);
        if (!existingSelected || predictionDisplayRank(modelName, period) < predictionDisplayRank(existingSelected.modelName, period)) {
          selectedMetricsByKey.set(metricStoreKey, metric);
        }
        periodSet.add(period);
        storeRef.predictionPeriods.add(period);
        storeRef.globalMin = Math.min(storeRef.globalMin, price);
        storeRef.globalMax = Math.max(storeRef.globalMax, price);
      }
    }

    for (const [metricStoreKey, metric] of selectedMetricsByKey.entries()) {
      storeRef.cityMetrics.set(metricStoreKey, metric);
      if (metric.isStatewideAggregate) {
        continue;
      }
      const stateBucketKey = stateMetricKey(metric.propertyType, metric.period, metric.stateCode);
      if (!storeRef.cityMetricsByStatePeriod.has(stateBucketKey)) {
        storeRef.cityMetricsByStatePeriod.set(stateBucketKey, []);
      }
      const stateBucket = storeRef.cityMetricsByStatePeriod.get(stateBucketKey);
      for (let i = stateBucket.length - 1; i >= 0; i -= 1) {
        const existing = stateBucket[i];
        if (existing?.cityKey === metric.cityKey) stateBucket.splice(i, 1);
      }
      stateBucket.push(metric);
    }

    storeRef.savedPredictionRows = Array.from(savedPredictionRowsByKey.values());
    fillForecastTimelineThroughFarthestPrediction(storeRef, periodSet);
    storeRef.periods = Array.from(periodSet).sort(compareMonthKeys);
    if (!Number.isFinite(storeRef.globalMin) || !Number.isFinite(storeRef.globalMax) || storeRef.globalMin === storeRef.globalMax) {
      storeRef.globalMin = 0;
      storeRef.globalMax = 1;
    }
    storeRef.defaultPeriodIndex = Math.max(0, storeRef.periods.indexOf(storeRef.lastHistoricalPeriod));
  }

  function currentPropertyType() {
    return store.propertyTypes[0] || "Unknown";
  }

  function currentPeriod() {
    const index = Math.max(0, Math.min(store.periods.length - 1, Number(slider.value)));
    return store.periods[index];
  }

  function currentDisplayPeriodLabel() {
    return formatPeriodLabel(currentPeriod());
  }

  function currentCityMetric(stateCode, cityKeyValue) {
    return store.cityMetrics.get(metricKey(currentPropertyType(), currentPeriod(), stateCode, cityKeyValue)) ?? null;
  }

  function historicalCityMetric(stateCode, cityKeyValue) {
    if (!store?.lastHistoricalPeriod) return null;
    return store.cityMetrics.get(metricKey(currentPropertyType(), store.lastHistoricalPeriod, stateCode, cityKeyValue)) ?? null;
  }

  function cityMetricForSelectedPeriod(stateCode, cityKeyValue) {
    const currentMetric = currentCityMetric(stateCode, cityKeyValue);
    if (currentMetric) {
      return {
        metric: currentMetric,
        currentMetric,
        historicalMetric: historicalCityMetric(stateCode, cityKeyValue),
        hasPrediction: !!currentMetric?.isPrediction,
        isFallbackHistorical: false,
      };
    }

    if (!currentPeriodIsPrediction()) return null;

    const fallbackMetric = historicalCityMetric(stateCode, cityKeyValue);
    if (!fallbackMetric || !Number.isFinite(fallbackMetric.median_sale_price)) return null;

    return {
      metric: fallbackMetric,
      currentMetric: null,
      historicalMetric: fallbackMetric,
      hasPrediction: false,
      isFallbackHistorical: true,
    };
  }

  function currentStateMetrics(stateCode) {
    const bucket = store.cityMetricsByStatePeriod.get(stateMetricKey(currentPropertyType(), currentPeriod(), stateCode)) ?? [];
    if (bucket.length <= 1) return bucket;

    const deduped = new Map();
    for (const metric of bucket) {
      const key = metric?.cityKey || metric?.cityName || `${metric?.stateCode || stateCode}|unknown`;
      deduped.set(key, metric);
    }
    return Array.from(deduped.values());
  }

  function statewideMetricForCurrentPeriod(stateCode) {
    if (!store || !stateCode) return null;
    const propertyType = currentPropertyType();
    const period = currentPeriod();
    const key = metricKey(propertyType, period, stateCode, stateWideCityKey(stateCode));
    const metric = store.cityMetrics.get(key) ?? null;
    if (!metric || !metric.isPrediction || metric.isOverriddenByActual) return null;
    return metric;
  }

  function currentStatePrice(stateCode) {
    const metrics = currentStateMetrics(stateCode);
    if (metrics.length) {
      return avgFinite(metrics.map((metric) => metric.median_sale_price));
    }
    const statewideMetric = statewideMetricForCurrentPeriod(stateCode);
    return statewideMetric ? statewideMetric.median_sale_price : NaN;
  }

  function currentStateYoy(stateCode) {
    const metrics = currentStateMetrics(stateCode);
    if (metrics.length) {
      return avgFinite(metrics.map((metric) => metric.median_sale_price_yoy));
    }
    const statewideMetric = statewideMetricForCurrentPeriod(stateCode);
    return statewideMetric ? statewideMetric.median_sale_price_yoy : NaN;
  }

  function statePredictionSummaryForPeriod(stateCode, period) {
    const rows = (store?.savedPredictionRows || []).filter((row) => (
      row.stateCode === stateCode
      && cleanText(row.period) === cleanText(period)
      && !row.isOverriddenByActual
    ));
    const cityKeys = new Set(rows.map((row) => row.cityKey || row.cityName).filter(Boolean));
    return { predictionCount: rows.length, cityCount: cityKeys.size };
  }

  function countyAverageYoy(items) {
    return avgFinite(items.map((d) => d.metric?.median_sale_price_yoy));
  }

  function setStatus(text, options = {}) {
    if (!statusEl) return;
    const { loading = false } = options;
    statusEl.textContent = text;
    statusEl.classList.toggle("loading", !!loading);
  }

  function clearError() {
    errorBanner.textContent = "";
    errorBanner.classList.remove("visible");
    if (errorBox) {
      errorBox.textContent = "";
      errorBox.className = "small";
    }
  }

  function showError(message) {
    errorBanner.textContent = message;
    errorBanner.classList.add("visible");
    if (errorBox) {
      errorBox.textContent = message;
      errorBox.className = "small error";
    }
  }

  function showTooltip(event, html) {
    tooltipEl.innerHTML = html;
    tooltipEl.classList.add("visible");
    tooltipEl.style.left = `${event.clientX}px`;
    tooltipEl.style.top = `${event.clientY}px`;
  }

  function moveTooltip(event) {
    tooltipEl.style.left = `${event.clientX}px`;
    tooltipEl.style.top = `${event.clientY}px`;
  }

  function hideTooltip() {
    tooltipEl.classList.remove("visible");
  }

  function countyAveragePrice(items) {
    const values = items
      .map((d) => d.metric?.median_sale_price)
      .filter((value) => Number.isFinite(value));
    return values.length ? d3.mean(values) : NaN;
  }

  function formatCountyTooltip(countyFeature, countyItems) {
    const avg = countyAveragePrice(countyItems);
    const avgYoy = countyAverageYoy(countyItems);
    const name = countyFeature.properties?.name ?? "County";
    const count = countyItems.length;
    if (!count) {
      return `<strong>${name} County</strong>No tracked city data for ${currentDisplayPeriodLabel()}.`;
    }
    if (currentPeriodIsPrediction()) {
      return `<strong>${name} County</strong>${fmtMoney.format(avg)} average predicted median sale price<br/>${formatSignedPercent(avgYoy)} average predicted YoY change<br/>${count} tracked ${count === 1 ? "city" : "cities"} with prediction data`;
    }
    return `<strong>${name} County</strong>${fmtMoney.format(avg)} average median sale price<br/>${formatSignedPercent(avgYoy)} average YoY price change<br/>${count} tracked ${count === 1 ? "city" : "cities"} with data`;
  }

  function formatStateTooltip(stateFeature) {
    const stateCode = fipsToState(stateFeature.id);
    const stateName = stateFeature.properties?.name ?? stateNameFromCode(stateCode);
    const price = currentStatePrice(stateCode);
    const yoy = currentStateYoy(stateCode);
    if (!Number.isFinite(price)) {
      return `<strong>${stateName}</strong>No tracked city data for ${currentDisplayPeriodLabel()}.`;
    }
    if (currentPeriodIsPrediction()) {
      return `<strong>${stateName}</strong>${fmtMoney.format(price)} average predicted median sale price<br/>${formatSignedPercent(yoy)} average predicted YoY change`;
    }
    return `<strong>${stateName}</strong>${fmtMoney.format(price)} average median sale price<br/>${formatSignedPercent(yoy)} average YoY price change`;
  }

  function refreshCityDotSizing() {
    cityLayer.selectAll("circle")
      .attr("r", (d) => {
        const baseScreenRadius = selectedCityKey === d.entry.key ? 5 : 3;
        return Math.max(0.9, baseScreenRadius / Math.max(1, currentTransform.k));
      });
  }

  function applyZoomTransform(transform) {
    currentTransform = transform;
    root.attr("transform", transform.toString());
    refreshCityDotSizing();
    updateResetButtonVisibility();
  }

  function zoomToFeature(feature) {
    const [[x0, y0], [x1, y1]] = path.bounds(feature);
    const dx = x1 - x0;
    const dy = y1 - y0;
    const x = (x0 + x1) / 2;
    const y = (y0 + y1) / 2;
    const scale = Math.max(1, Math.min(20, 0.88 / Math.max(dx / width, dy / height)));
    const tx = width / 2 - scale * x;
    const ty = height / 2 - scale * y;
    const target = d3.zoomIdentity.translate(tx, ty).scale(scale);

    if (zoomBehavior) {
      svg.transition().duration(800).call(zoomBehavior.transform, target);
    } else {
      applyZoomTransform(target);
    }
  }

  function zoomToCityDatum(cityDatum) {
    const x = cityDatum?.entry?.x;
    const y = cityDatum?.entry?.y;
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;

    const scale = Math.max(currentTransform.k, 12);
    const tx = width / 2 - scale * x;
    const ty = height / 2 - scale * y;
    const target = d3.zoomIdentity.translate(tx, ty).scale(scale);

    if (zoomBehavior) {
      svg.transition().duration(650).call(zoomBehavior.transform, target);
    } else {
      applyZoomTransform(target);
    }
  }

  function renderLegend() {
    return;
  }

  function renderPropertyOptions() {
    return;
  }

  async function getStateContext(stateFeature) {
    const stateCode = fipsToState(stateFeature.id);
    if (!stateCode) return null;
    if (stateContextCache.has(stateCode)) return stateContextCache.get(stateCode);

    const promise = Promise.resolve().then(() => {
      const stateId = padStateId(stateFeature.id);
      const countyFeatures = counties.filter((feature) => padCountyId(feature.id).slice(0, 2) === stateId);
      const countyById = new Map(countyFeatures.map((feature) => [padCountyId(feature.id), feature]));
      const cityRefs = cityReference.byState.get(stateCode) ?? [];
      const assignedCities = cityRefs.map((entry) => {
        const point = [entry.lon, entry.lat];
        const county = countyFeatures.find((feature) => d3.geoContains(feature, point)) ?? null;
        return {
          ...entry,
          countyId: county ? padCountyId(county.id) : null,
          countyName: county?.properties?.name ?? null,
          x: projection(point)?.[0] ?? null,
          y: projection(point)?.[1] ?? null,
        };
      });
      return { stateCode, stateName: stateNameFromCode(stateCode), countyFeatures, countyById, assignedCities };
    });

    stateContextCache.set(stateCode, promise);
    return promise;
  }

  function buildDetailSection(title, rows) {
    const section = document.createElement("section");
    section.className = "detail-section";

    const heading = document.createElement("div");
    heading.className = "detail-section-title";
    heading.textContent = title;
    section.appendChild(heading);

    const table = document.createElement("div");
    table.className = "detail-table";

    for (const row of rows) {
      const item = document.createElement("div");
      item.className = "detail-row";
      item.innerHTML = `
        <div class="detail-row-label">${row.label}</div>
        <div class="detail-row-value">${row.value}</div>
      `;
      table.appendChild(item);
    }

    section.appendChild(table);
    return section;
  }

  function setCitySummary(cityName = "", meta = "") {
    if (cityNameEl) cityNameEl.textContent = cityName;
    if (citySummaryMetaEl) {
      citySummaryMetaEl.textContent = meta;
      citySummaryMetaEl.hidden = !meta;
    }
  }

  function showDetailPanelNoDataOnly(cityName, subMeta) {
    if (cityDetailEmpty) cityDetailEmpty.hidden = true;
    if (cityDetailSelected) cityDetailSelected.hidden = false;
    setCitySummary(cityName, subMeta);
    const noData = document.createElement("p");
    noData.className = "small city-detail-no-data";
    noData.textContent = "No data available.";
    cityDetailGrid.appendChild(noData);
  }

  function updateCityDetails(metric, stateCode, countyName) {
    cityDetailGrid.innerHTML = "";
    if (!metric) {
      if (cityDetailEmpty) cityDetailEmpty.hidden = false;
      if (cityDetailSelected) cityDetailSelected.hidden = true;
      setCitySummary("", "");
      return;
    }

    if (cityDetailEmpty) cityDetailEmpty.hidden = true;
    if (cityDetailSelected) cityDetailSelected.hidden = false;

    const currentMo = currentPeriod();
    if (
      currentPeriodIsPrediction()
      && selectedCityContext
      && !hasSavedPredictionsForContextMonth(selectedCityContext, currentMo)
      && !metric.isPrediction
    ) {
      showDetailPanelNoDataOnly(
        metric.cityName,
        `${countyName || "Unknown County"}, ${stateNameFromCode(stateCode)} • ${formatPeriodLabel(currentMo)}`,
      );
      return;
    }

    setCitySummary(
      metric.cityName,
      `${countyName || "Unknown County"}, ${stateNameFromCode(stateCode)} • ${formatPeriodLabel(metric.period)}`
    );

    const overviewRows = [
      { label: "State", value: stateNameFromCode(stateCode) },
      { label: "County", value: countyName || "Unknown" },
      { label: "Month", value: formatPeriodLabel(metric.period) },
    ];

    if (metric.isPrediction) {
      overviewRows.push({ label: "Type", value: "Prediction" });
      if (metric.modelName) overviewRows.push({ label: "Displayed model", value: modelLabel(metric.modelName) });
      if (metric.sourceLastPeriod) overviewRows.push({ label: "Based on history through", value: formatMonth(metric.sourceLastPeriod) });
      if (metric.lastUpdated) overviewRows.push({ label: "Generated", value: formatTimestamp(metric.lastUpdated) });

      const sameMonthPredictions = cityPredictionMetricsForContext(selectedCityContext || {
        stateCode: metric.stateCode,
        cityKey: metric.cityKey,
        propertyType: metric.propertyType,
      }).filter((predictionMetric) => cleanText(predictionMetric.period) === cleanText(metric.period));
      const predictionRows = sameMonthPredictions.length
        ? sameMonthPredictions.map((predictionMetric) => {
          const displayed = metricMatchesPrediction(metric, {
            stateCode: predictionMetric.stateCode,
            cityKey: predictionMetric.cityKey,
            propertyType: predictionMetric.propertyType,
          }, predictionMetric.modelName, predictionMetric.period);
          return {
            label: `${modelLabel(predictionMetric.modelName)}${displayed ? " (displayed)" : ""}`,
            value: `${formatMetricValue(METRIC_DEFS[0], predictionMetric.median_sale_price)} • ${formatSignedPercent(predictionMetric.median_sale_price_yoy)} YoY`,
          };
        })
        : [
          { label: "Displayed prediction", value: `${formatMetricValue(METRIC_DEFS[0], metric.median_sale_price)} • ${formatSignedPercent(metric.median_sale_price_yoy)} YoY` },
        ];

      cityDetailGrid.appendChild(buildDetailSection("Overview", overviewRows));
      cityDetailGrid.appendChild(buildDetailSection("Predictions", predictionRows));
      return;
    }

    overviewRows.push({ label: "Last updated", value: formatTimestamp(metric.lastUpdated) });

    const pricingRows = [
      { label: "Median sale price", value: formatMetricValue(METRIC_DEFS[0], metric.median_sale_price) },
      { label: "Median sale price YoY", value: formatSignedPercent(metric.median_sale_price_yoy) },
      { label: "Median list price", value: formatMetricValue(METRIC_DEFS[2], metric.median_list_price) },
      { label: "Median price / sq ft", value: formatMetricValue(METRIC_DEFS[3], metric.median_ppsf) },
      { label: "Median list / sq ft", value: formatMetricValue(METRIC_DEFS[4], metric.median_list_ppsf) },
      { label: "Avg sale-to-list", value: formatMetricValue(METRIC_DEFS[11], metric.avg_sale_to_list) },
    ];

    const activityRows = [
      { label: "Homes sold", value: formatMetricValue(METRIC_DEFS[5], metric.homes_sold) },
      { label: "Pending sales", value: formatMetricValue(METRIC_DEFS[6], metric.pending_sales) },
      { label: "New listings", value: formatMetricValue(METRIC_DEFS[7], metric.new_listings) },
      { label: "Inventory", value: formatMetricValue(METRIC_DEFS[8], metric.inventory) },
      { label: "Months of supply", value: formatMetricValue(METRIC_DEFS[9], metric.months_of_supply) },
      { label: "Median days on market", value: formatMetricValue(METRIC_DEFS[10], metric.median_dom) },
    ];

    const marketConditionRows = [
      { label: "Sold above list", value: formatMetricValue(METRIC_DEFS[12], metric.sold_above_list) },
      { label: "Price drops", value: formatMetricValue(METRIC_DEFS[13], metric.price_drops) },
      { label: "Off market in 2 weeks", value: formatMetricValue(METRIC_DEFS[14], metric.off_market_in_two_weeks) },
    ];

    cityDetailGrid.appendChild(buildDetailSection("Overview", overviewRows));
    cityDetailGrid.appendChild(buildDetailSection("Pricing", pricingRows));
    cityDetailGrid.appendChild(buildDetailSection("Supply and activity", activityRows));
    cityDetailGrid.appendChild(buildDetailSection("Market conditions", marketConditionRows));
  }

  function updateStateDetails(stateCode) {
    cityDetailGrid.innerHTML = "";
    const stateName = stateNameFromCode(stateCode);
    const period = currentPeriod();
    const periodLabel = formatPeriodLabel(period);

    if (currentPeriodIsPrediction() && statePredictionSummaryForPeriod(stateCode, period).predictionCount === 0) {
      showDetailPanelNoDataOnly(`${stateName} (Statewide)`, `${stateName} • ${periodLabel}`);
      return;
    }

    const statewideMetric = statewideMetricForCurrentPeriod(stateCode);
    const price = currentStatePrice(stateCode);
    const yoy = currentStateYoy(stateCode);
    const cityCount = currentStateMetrics(stateCode).length;

    if (cityDetailEmpty) cityDetailEmpty.hidden = true;
    if (cityDetailSelected) cityDetailSelected.hidden = false;
    setCitySummary(`${stateName} (Statewide)`, `${stateName} • ${periodLabel}`);

    const overviewRows = [
      { label: "State", value: stateName },
      { label: "Month", value: periodLabel },
      { label: "Scope", value: "Statewide aggregate" },
      { label: "Cities represented", value: cityCount ? fmtInteger.format(cityCount) : "—" },
    ];

    if (statewideMetric?.isPrediction) {
      overviewRows.push({ label: "Type", value: "Statewide prediction" });
      if (statewideMetric.modelName) overviewRows.push({ label: "Displayed model", value: modelLabel(statewideMetric.modelName) });
      if (statewideMetric.sourceLastPeriod) overviewRows.push({ label: "Based on history through", value: formatMonth(statewideMetric.sourceLastPeriod) });
      if (statewideMetric.lastUpdated) overviewRows.push({ label: "Generated", value: formatTimestamp(statewideMetric.lastUpdated) });
    } else if (currentPeriodIsPrediction()) {
      overviewRows.push({ label: "Type", value: "City-aggregate view" });
    }

    const pricingRows = [
      { label: "Median sale price", value: Number.isFinite(price) ? formatMetricValue(METRIC_DEFS[0], price) : "No statewide data available" },
      { label: "Median sale price YoY", value: Number.isFinite(yoy) ? formatSignedPercent(yoy) : "—" },
    ];

    cityDetailGrid.appendChild(buildDetailSection("Overview", overviewRows));
    cityDetailGrid.appendChild(buildDetailSection("Pricing", pricingRows));
  }

  function cityPredictionMetricsForContext(context) {
    return savedPredictionRowsForContext(context)
      .map(predictionRowToMetric)
      .filter(Boolean)
      .sort((a, b) => compareMonthKeys(a.period, b.period) || modelLabel(a.modelName).localeCompare(modelLabel(b.modelName)));
  }

  function cityPredictionMetricForContext(context) {
    const metrics = cityPredictionMetricsForContext(context);
    if (!metrics.length) return null;
    const nextPeriod = nextPredictionPeriod();
    const nextMetrics = metrics.filter((metric) => metric.period === nextPeriod);
    return nextMetrics[0] ?? metrics[0] ?? null;
  }

  function setPredictionActionVisibility({ predict = false, cancel = false, remove = false, predictDisabled = false }) {
    if (predictBtn) {
      predictBtn.hidden = !predict;
      predictBtn.disabled = !!predictDisabled;
    }
    if (cancelPredictionBtn) cancelPredictionBtn.hidden = !cancel;
    if (removePredictionBtn) removePredictionBtn.hidden = !remove;
  }

  function activeJobMatchesContext(context) {
    return !!(activePredictionJob && context && activePredictionJob.identityKey === predictionIdentityKey(context));
  }

  function anyPredictionJobActive() {
    return !!activePredictionJob;
  }

  function anyRedfinFetchActive() {
    return !!activeRedfinFetchJob;
  }

  function normalizeActivePredictionJob(job) {
    if (!job?.job_id) return null;
    const modelNames = Array.isArray(job.model_names)
      ? job.model_names.map((modelName) => normalizeModelKey(modelName)).filter(Boolean)
      : [normalizeModelKey(job.model_name || job.modelName || job.result?.prediction?.model_name)].filter(Boolean);
    const completedModels = Array.isArray(job.completed_models)
      ? job.completed_models.map((modelName) => normalizeModelKey(modelName)).filter(Boolean)
      : [];
    const sc = cleanText(job.state_code).toUpperCase();
    const rawCity = cleanText(job.city);
    const cityId = rawCity === PREDICTION_STATEWIDE_CITY && sc ? stateWideCityKey(sc) : cityKey(rawCity);
    return {
      id: job.job_id,
      identityKey: `${sc}||${cityId}||${cleanText(job.property_type) || "Unknown"}`,
      city: cleanText(job.city),
      stateCode: cleanText(job.state_code).toUpperCase(),
      propertyType: cleanText(job.property_type) || "Unknown",
      modelName: normalizeModelKey(job.model_name || job.modelName || modelNames[0]) || defaultModelName,
      modelNames,
      completedModels,
      horizonMonths: Math.max(1, Math.min(12, Number.parseInt(job.horizon_months ?? job.horizonMonths ?? 1, 10) || 1)),
      targetMonths: Array.isArray(job.target_months) ? job.target_months.map((value) => cleanText(value)).filter(Boolean) : [],
      status: cleanText(job.status) || "running",
      error: cleanText(job.error),
      startedAt: cleanText(job.started_at),
    };
  }

  function activeJobSummary() {
    if (!activePredictionJob) return "";
    const months = activePredictionJob.targetMonths?.length || activePredictionJob.horizonMonths || 1;
    const labels = (activePredictionJob.modelNames?.length ? activePredictionJob.modelNames : [activePredictionJob.modelName]).map((modelName) => modelLabel(modelName));
    return `${activePredictionJob.city}, ${activePredictionJob.stateCode} (${labels.join(", ")}, ${months} ${months === 1 ? "month" : "months"})`;
  }

  async function syncActivePredictionJobFromServer() {
    try {
      const payload = await apiJson("./api/predictions/active");
      activePredictionJob = normalizeActivePredictionJob(payload?.job);
      updatePredictionPanel();
      if (activePredictionJob?.id) {
        const isSw = activePredictionJob.city === PREDICTION_STATEWIDE_CITY;
        const sc = activePredictionJob.stateCode;
        const jobContext = {
          cityName: activePredictionJob.city,
          stateCode: sc,
          propertyType: activePredictionJob.propertyType,
          cityKey: isSw && sc ? stateWideCityKey(sc) : cityKey(activePredictionJob.city),
        };
        void pollPredictionJob(activePredictionJob.id, jobContext);
      }
    } catch (err) {
      activePredictionJob = null;
      updatePredictionPanel();
      showError(err?.message ?? String(err));
    }
  }

  function updatePredictionModalTitle() {
    if (!predictionModalTitle) return;
    const ctx = getPredictionContext();
    if (!ctx) {
      predictionModalTitle.textContent = "Manage predictions";
      return;
    }
    if (ctx.isStatewide) {
      const sn = stateNameFromCode(ctx.stateCode);
      predictionModalTitle.textContent = sn
        ? `${sn} (statewide) — Manage predictions`
        : "Manage predictions";
      return;
    }
    const cityName = cleanText(ctx.cityName);
    const stateCode = cleanText(ctx.stateCode).toUpperCase();
    predictionModalTitle.textContent = cityName
      ? `${cityName}${stateCode ? `, ${stateCode}` : ""} — Manage predictions`
      : "Manage predictions";
  }

  function syncBodyModalOpen() {
    const pred = predictionModal && !predictionModal.hidden;
    const hist = priceHistoryModal && !priceHistoryModal.hidden;
    document.body.classList.toggle("modal-open", pred || hist);
  }

  function updatePredictionModalTrigger() {
    if (openPredictionModalBtn) {
      const ctx = getPredictionContext();
      const hasContext = !!ctx;
      openPredictionModalBtn.disabled = !hasContext;
      if (hasContext) {
        const hasForMonth = hasSavedPredictionsForContextMonth(ctx, currentPeriod());
        openPredictionModalBtn.textContent = hasForMonth ? "Predictions" : "Make a prediction";
      } else {
        openPredictionModalBtn.textContent = "Predictions";
      }
    }
    if (openPriceHistoryBtn) {
      const canPriceHistory = !!selectedCityContext
        || !!(selectedState && fipsToState(selectedState.id));
      openPriceHistoryBtn.disabled = !canPriceHistory;
    }
  }

  function updatePriceHistoryModalSub() {
    const el = document.getElementById("priceHistorySub");
    if (!el) return;
    if (selectedCityContext) {
      el.textContent = "Redfin — actual monthly history for the selected city and property type.";
    } else if (selectedState && fipsToState(selectedState.id)) {
      el.textContent = "For each month, the median of per-city median sale prices across cities in this state (actual Redfin data, default property type).";
    } else {
      el.textContent = "Select a state or city to see median sale price over time from Redfin.";
    }
  }

  function updatePriceHistoryModalTitle() {
    const el = document.getElementById("priceHistoryModalTitle");
    if (!el) return;
    if (selectedCityContext) {
      const cityName = cleanText(selectedCityContext?.cityName);
      const stateCode = cleanText(selectedCityContext?.stateCode).toUpperCase();
      el.textContent = cityName
        ? `Median sale price — ${cityName}${stateCode ? `, ${stateCode}` : ""}`
        : "Median sale price";
    } else {
      const sc = selectedState ? fipsToState(selectedState.id) : null;
      const name = sc ? stateNameFromCode(sc) : "";
      el.textContent = name
        ? `Median sale price — ${name} (statewide)`
        : "Median sale price";
    }
    updatePriceHistoryModalSub();
  }

  function parsePeriodToDate(period) {
    const p = cleanText(period).slice(0, 10);
    return new Date(`${p}T12:00:00Z`);
  }

  function renderPriceHistoryChart() {
    const root = document.getElementById("priceHistoryChart");
    const emptyEl = document.getElementById("priceHistoryEmpty");
    if (!root) return;
    const yearsValue = priceHistoryYears?.value ?? "5";
    const { points, hasAny } = getPriceHistorySeries(yearsValue);
    if (emptyEl) {
      emptyEl.hidden = hasAny;
    }
    root.innerHTML = "";
    if (!hasAny) return;
    const withPrice = points.filter((p) => p.price != null);
    if (!withPrice.length) return;

    const w = root.clientWidth || 400;
    const t0 = parsePeriodToDate(points[0].period);
    const t1 = parsePeriodToDate(points[points.length - 1].period);
    const monthCount = points.length;
    const spanMs = t1 - t0;
    const aboutYears = Math.max(0, spanMs / (365.25 * 24 * 60 * 60 * 1000));
    const h = Math.round(
      Math.min(315, Math.max(200, 200 + Math.min(115, (aboutYears || 0.25) * 4.2) + (monthCount > 40 ? 14 : 0))),
    );
    const margin = { top: 8, right: 12, bottom: 46, left: 76 };
    const ih = h - margin.top - margin.bottom;

    const yMin = d3.min(withPrice, (d) => d.price) ?? 0;
    const yMax = d3.max(withPrice, (d) => d.price) ?? 0;
    const yPad = (yMax - yMin) * 0.1 || (yMax > 0 ? yMax * 0.04 : 10_000);
    const y = d3
      .scaleLinear()
      .domain([Math.max(0, yMin - yPad), yMax + yPad])
      .nice()
      .range([ih, 0]);

    const yTickFormat = (v) => fmtMoney.format(v);
    const maxYLabelChars = d3.max(y.ticks(5), (t) => yTickFormat(t).length) ?? 8;
    margin.left = Math.max(68, Math.min(120, 18 + maxYLabelChars * 7.2));

    const iw = Math.max(1, w - margin.left - margin.right);
    const x = d3.scaleUtc().domain([t0, t1]).range([0, iw]);

    const svg = d3
      .select(root)
      .append("svg")
      .attr("viewBox", `0 0 ${w} ${h}`)
      .attr("preserveAspectRatio", "xMidYMid meet")
      .attr("class", "price-chart-svg");
    const g = svg.append("g").attr("transform", `translate(${margin.left},${margin.top})`);

    g.append("g")
      .attr("class", "price-axis price-axis--y")
      .call(
        d3
          .axisLeft(y)
          .ticks(5)
          .tickSizeOuter(0)
          .tickFormat(yTickFormat)
          .tickSizeInner(0),
      );

    const useYearTicks = monthCount > 60 || aboutYears > 3.2;
    const useQuarterlyTicks = !useYearTicks && (monthCount > 20 || aboutYears > 1.1);
    const xTickStep = useYearTicks
      ? d3.utcYear.every(1)
      : useQuarterlyTicks
        ? d3.utcMonth.every(3)
        : d3.utcMonth.every(1);
    const xTickFormat = useYearTicks ? d3.utcFormat("%Y") : d3.utcFormat("%b %Y");
    g.append("g")
      .attr("class", "price-axis price-axis--x")
      .attr("transform", `translate(0,${ih})`)
      .call(
        d3
          .axisBottom(x)
          .ticks(xTickStep)
          .tickFormat(xTickFormat)
          .tickSizeOuter(0),
      );
    g.selectAll(".price-axis--x text").attr("transform", "rotate(-35)").style("text-anchor", "end");

    const line = d3
      .line()
      .defined((d) => d.price != null)
      .x((d) => x(parsePeriodToDate(d.period)))
      .y((d) => y(d.price))
      .curve(d3.curveMonotoneX);

    g.append("path")
      .datum(points)
      .attr("class", "price-line")
      .attr("fill", "none")
      .attr("stroke", "#15803d")
      .attr("stroke-width", 2.25)
      .attr("d", line);

    if (withPrice.length <= 48) {
      g.selectAll("circle.price-point")
        .data(withPrice)
        .join("circle")
        .attr("class", "price-point")
        .attr("r", 2.25)
        .attr("fill", "#15803d")
        .attr("cx", (d) => x(parsePeriodToDate(d.period)))
        .attr("cy", (d) => y(d.price));
    }

    const focusG = g.append("g").attr("class", "price-chart-focus").attr("display", "none");
    const focusLine = focusG
      .append("line")
      .attr("class", "price-focus-line")
      .attr("y1", 0)
      .attr("y2", ih);
    const focusDot = focusG
      .append("circle")
      .attr("class", "price-focus-dot")
      .attr("r", 5.5);
    const xPos = (d) => x(parsePeriodToDate(d.period));
    const xBisect = d3.bisector((d) => xPos(d)).left;

    g.append("rect")
      .attr("class", "price-chart-overlay")
      .attr("width", iw)
      .attr("height", ih)
      .attr("fill", "transparent")
      .on("pointermove", (event) => {
        if (!withPrice.length) return;
        const [mx] = d3.pointer(event, g.node());
        if (mx < 0 || mx > iw) {
          focusG.attr("display", "none");
          hideTooltip();
          return;
        }
        const j = xBisect(withPrice, mx);
        const p0 = withPrice[j - 1];
        const p1 = withPrice[j];
        if (!p0 && !p1) {
          focusG.attr("display", "none");
          return;
        }
        const p =
          p0 && p1
            ? mx - xPos(p0) < xPos(p1) - mx
              ? p0
              : p1
            : p0 || p1;
        if (!p || p.price == null) return;
        const cx = xPos(p);
        const cy = y(p.price);
        focusG.attr("display", null);
        focusLine.attr("x1", cx).attr("x2", cx);
        focusDot.attr("cx", cx).attr("cy", cy);
        const priceLabel = METRIC_DEFS[0].label;
        const priceValue = formatMetricValue(METRIC_DEFS[0], p.price);
        const tip = `<div class="price-chart-tip"><div class="price-chart-tip-line">${formatMonth(p.period)}</div><div class="price-chart-tip-k">${priceLabel}</div><div class="price-chart-tip-val">${priceValue}</div></div>`;
        showTooltip(event, tip);
      })
      .on("pointerleave", () => {
        focusG.attr("display", "none");
        hideTooltip();
      });
  }

  function openPriceHistoryModal() {
    if (!priceHistoryModal) return;
    const canOpen = selectedCityContext || (selectedState && fipsToState(selectedState.id));
    if (!canOpen) return;
    syncPriceHistoryYearOptions();
    updatePriceHistoryModalTitle();
    priceHistoryModal.hidden = false;
    window.requestAnimationFrame(() => {
      priceHistoryModal.classList.add("visible");
      syncBodyModalOpen();
      renderPriceHistoryChart();
      const host = document.getElementById("priceHistoryChart");
      if (host && typeof ResizeObserver !== "undefined") {
        if (priceHistoryResizeObserver) {
          priceHistoryResizeObserver.disconnect();
        }
        priceHistoryResizeObserver = new ResizeObserver(() => {
          renderPriceHistoryChart();
        });
        priceHistoryResizeObserver.observe(host);
      }
    });
  }

  function closePriceHistoryModal() {
    if (!priceHistoryModal) return;
    priceHistoryModal.classList.remove("visible");
    if (priceHistoryResizeObserver) {
      priceHistoryResizeObserver.disconnect();
      priceHistoryResizeObserver = null;
    }
    window.setTimeout(() => {
      if (!priceHistoryModal.classList.contains("visible")) {
        priceHistoryModal.hidden = true;
        syncBodyModalOpen();
      }
    }, 200);
  }

  function openPredictionModal() {
    if (!predictionModal || !getPredictionContext()) return;
    if (!pendingPredictionMonths.length) {
      const fromTimeline = defaultModalMonthFromTimeline();
      if (fromTimeline) {
        queuePredictionMonths([fromTimeline]);
      }
    }
    updatePredictionModalTitle();
    predictionModal.hidden = false;
    window.requestAnimationFrame(() => {
      predictionModal.classList.add("visible");
      syncBodyModalOpen();
      updatePredictionPanel();
    });
  }

  function openPredictionModalPrefilled(months = []) {
    queuePredictionMonths(months);
    openPredictionModal();
  }

  function closePredictionModal() {
    if (!predictionModal) return;
    predictionModal.classList.remove("visible");
    window.setTimeout(() => {
      if (!predictionModal.classList.contains("visible")) {
        predictionModal.hidden = true;
        syncBodyModalOpen();
      }
    }, 180);
  }

  function hideFieldHelpTooltip() {
    document.querySelector(".field-help-floating")?.remove();
  }

  function showFieldHelpTooltip(trigger) {
    const text = cleanText(trigger?.dataset?.help);
    if (!text) return;
    hideFieldHelpTooltip();

    const tip = document.createElement("div");
    tip.className = "field-help-floating";
    tip.textContent = text;
    document.body.appendChild(tip);

    const rect = trigger.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    const margin = 10;
    let left = rect.left + (rect.width / 2) - (tipRect.width / 2);
    left = Math.max(8, Math.min(window.innerWidth - tipRect.width - 8, left));
    let top = rect.top - tipRect.height - margin;
    if (top < 8) top = rect.bottom + margin;

    tip.style.left = `${left}px`;
    tip.style.top = `${top}px`;
  }

  function setupFieldHelpTooltips() {
    document.querySelectorAll(".field-help-icon").forEach((icon) => {
      icon.addEventListener("mouseenter", () => showFieldHelpTooltip(icon));
      icon.addEventListener("focus", () => showFieldHelpTooltip(icon));
      icon.addEventListener("mouseleave", hideFieldHelpTooltip);
      icon.addEventListener("blur", hideFieldHelpTooltip);
    });
    window.addEventListener("resize", hideFieldHelpTooltip);
    window.addEventListener("scroll", hideFieldHelpTooltip, true);
  }

  function clearPredictionPanelError() {
    predictionPanelError = "";
  }

  function setPredictionPanelError(message) {
    predictionPanelError = cleanText(message) || "Prediction failed.";
    if (predictionModal?.hidden && getPredictionContext()) openPredictionModal();
    updatePredictionPanel();
  }

  function updatePredictionPanel() {
    updatePredictionModalTrigger();
    updatePredictionModalTitle();
    if (cityPredictionStatus) cityPredictionStatus.classList.remove("loading");
    if (!cityPredictionEmpty || !cityPredictionSelected) return;

    if (!getPredictionContext()) {
      cityPredictionEmpty.hidden = false;
      cityPredictionSelected.hidden = true;
      renderPredictionMonthOptions(null);
      setPredictionInputsDisabled(true);
      if (cityPredictionStatus) {
        cityPredictionStatus.textContent = "Select a state (for statewide) or a city to manage predictions.";
        cityPredictionStatus.classList.remove("loading");
      }
      if (cityPredictionResult) cityPredictionResult.hidden = true;
      renderPredictionMonthList([], "Select a state or a city to view saved predictions.");
      setPredictionValidation([]);
      syncDisplayModelOptions([]);
      setPredictionActionVisibility({ predict: false, cancel: false, remove: false });
      return;
    }

    cityPredictionEmpty.hidden = true;
    cityPredictionSelected.hidden = false;
    const context = getPredictionContext();
    renderPredictionMonthOptions(context);
    syncDisplayModelOptions(displayModelOptionsForContext(context));
    const predictionMetrics = cityPredictionMetricsForContext(context);
    const predictionMetric = cityPredictionMetricForContext(context);
    updatePredictionResultFields(predictionMetric, predictionMetrics);

    if (anyRedfinFetchActive()) {
      setPredictionInputsDisabled(true);
      if (cityPredictionStatus) {
        cityPredictionStatus.textContent = "Redfin data is being refreshed. Predictions are disabled until the refresh finishes.";
        cityPredictionStatus.classList.add("loading");
      }
      if (cityPredictionResult) cityPredictionResult.hidden = !predictionMetric;
      setPredictionValidation([]);
      setPredictionActionVisibility({ predict: false, cancel: false, remove: false });
      return;
    }

    if (activeJobMatchesContext(context)) {
      setPredictionInputsDisabled(true);
      if (cityPredictionStatus) {
        cityPredictionStatus.textContent = "";
        cityPredictionStatus.classList.remove("loading");
      }
      if (cityPredictionResult) cityPredictionResult.hidden = !predictionMetric;
      setPredictionValidation(["Generating models"], "loading");
      setPredictionActionVisibility({ predict: false, cancel: true, remove: false });
      return;
    }

    if (deletingPredictionMonth) {
      setPredictionInputsDisabled(true);
      if (cityPredictionStatus) {
        cityPredictionStatus.textContent = "";
        cityPredictionStatus.classList.remove("loading");
      }
      if (cityPredictionResult) cityPredictionResult.hidden = !predictionMetric;
      setPredictionValidation(["Deleting model"], "loading");
      setPredictionActionVisibility({ predict: false, cancel: false, remove: false });
      return;
    }

    if (anyPredictionJobActive()) {
      setPredictionInputsDisabled(true);
      if (cityPredictionStatus) cityPredictionStatus.textContent = `Another prediction is already running for ${activeJobSummary()}. Only one prediction can run at a time.`;
      if (cityPredictionResult) cityPredictionResult.hidden = !predictionMetric;
      setPredictionValidation([]);
      setPredictionActionVisibility({ predict: false, cancel: false, remove: false });
      return;
    }

    setPredictionInputsDisabled(false);
    const selectedMonths = selectedPredictionMonths();
    const selectedModels = selectedModelNames();
    const validationMessages = predictionValidationMessages();
    const canPredict = validationMessages.length === 0 && !predictionPanelError;
    if (predictionPanelError) {
      setPredictionValidation([predictionPanelError], "error");
    } else {
      setPredictionValidation(canPredict ? [predictionReadyMessage(selectedMonths, selectedModels, predictionGenerationPlan(context))] : validationMessages, canPredict ? "ok" : "error");
    }
    if (cityPredictionStatus) {
      cityPredictionStatus.textContent = "";
    }
    if (cityPredictionResult) cityPredictionResult.hidden = !predictionMetric;
    setPredictionActionVisibility({ predict: true, cancel: false, remove: false, predictDisabled: !canPredict });
  }

  async function apiJson(url, options = {}) {
    const response = await fetch(url, {
      cache: "no-store",
      headers: {
        Accept: "application/json",
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(options.headers || {}),
      },
      ...options,
    });

    const rawText = await response.text();
    let payload = {};
    if (rawText) {
      try {
        payload = JSON.parse(rawText);
      } catch {
        payload = { error: rawText };
      }
    }

    if (!response.ok) {
      throw new Error(payload?.error || `Request failed with status ${response.status}.`);
    }

    return payload;
  }

  function stopPredictionPolling() {
    if (predictionPollTimer) {
      clearTimeout(predictionPollTimer);
      predictionPollTimer = null;
    }
  }

  async function reloadStorePreservingView(options = {}) {
    setStatus("Loading map and housing data…", { loading: true });
    const preferredPeriod = options.preferredPeriod ?? currentPeriod();
    const selectedStateId = selectedState?.id ?? null;
    const selectedKey = selectedCityKey;

    const loadedStore = await loadRedfinData(cityReference);
    store = loadedStore;
    syncPriceHistoryYearOptions();

    slider.min = "0";
    slider.max = String(Math.max(0, store.periods.length - 1));
    const periodStartLabel = document.getElementById("period-start-label");
    const periodEndLabel = document.getElementById("period-end-label");
    if (periodStartLabel) periodStartLabel.textContent = formatMonth(store.periods[0]);
    if (periodEndLabel) periodEndLabel.textContent = formatPeriodLabel(store.periods[store.periods.length - 1]);

    const desiredIndex = store.periods.indexOf(preferredPeriod);
    slider.value = String(desiredIndex >= 0 ? desiredIndex : (store.defaultPeriodIndex ?? Math.max(0, store.periods.length - 1)));
    readout.textContent = currentDisplayPeriodLabel();
    updateTimelineAppearance();

    selectedState = selectedStateId ? states.find((feature) => String(feature.id) === String(selectedStateId)) ?? null : null;
    selectedCityKey = selectedKey;

    await renderAll();
    updatePredictionPanel();
  }

  async function pollPredictionJob(jobId, context) {
    stopPredictionPolling();

    const tick = async () => {
      if (!activePredictionJob || activePredictionJob.id !== jobId) return;

      try {
        const payload = await apiJson(`./api/predictions/job?id=${encodeURIComponent(jobId)}`);
        activePredictionJob = normalizeActivePredictionJob(payload);
        if (payload.status === "queued" || payload.status === "running") {
          predictionPollTimer = window.setTimeout(tick, 1000);
          updatePredictionPanel();
          return;
        }

        stopPredictionPolling();

        if (payload.status === "completed") {
          if (activePredictionJob && activePredictionJob.id === jobId) {
            activePredictionJob.status = "finalizing";
          }
          updatePredictionPanel();
          const preferredPeriod = activePredictionJob?.targetMonths?.[0] || context.targetMonths?.[0] || currentPeriod();
          if (context?.autoDisplayModelByPeriod) {
            for (const [period, modelName] of Object.entries(context.autoDisplayModelByPeriod)) {
              if (period && modelName && !preferredPredictionModelByPeriod[period]) {
                preferredPredictionModelByPeriod[period] = normalizeModelKey(modelName);
              }
            }
            persistPredictionDisplayPreferences();
          }
          await reloadStorePreservingView({ preferredPeriod });
          activePredictionJob = null;
          updatePredictionPanel();
          setStatus(`Prediction saved for ${context.cityName}, ${context.stateCode}.`);
          return;
        }

        activePredictionJob = null;
        updatePredictionPanel();

        if (payload.status === "canceled") {
          updatePredictionPanel();
          setStatus(`Prediction canceled for ${context.cityName}, ${context.stateCode}.`);
          return;
        }

        throw new Error(payload.error || "Prediction failed.");
      } catch (err) {
        activePredictionJob = null;
        stopPredictionPolling();
        setPredictionPanelError(err?.message ?? String(err));
      }
    };

    await tick();
  }

  async function startPredictionForSelectedCity() {
    if (!getPredictionContext()) return;
    clearError();
    clearPredictionPanelError();
    const context = { ...getPredictionContext() };
    const plan = predictionGenerationPlan(context);
    const targetMonths = plan.targetMonths;
    context.targetMonths = targetMonths;
    context.autoDisplayModelByPeriod = autoDisplayModelByPeriodForPlan(plan, context);
    const modelNames = plan.requests.map((request) => request.modelName);

    const validationMessages = predictionValidationMessages();
    if (validationMessages.length) {
      setPredictionValidation(validationMessages);
      updatePredictionPanel();
      return;
    }

    if (anyRedfinFetchActive()) {
      updatePredictionPanel();
      return;
    }

    if (anyPredictionJobActive() && !activeJobMatchesContext(context)) {
      updatePredictionPanel();
      return;
    }

    try {
      const selectedDisplayModel = selectedPredictionMonths().length === 1
        ? selectedDisplayModelName(displayPriorityControlPeriod())
        : (modelNames[0] || selectedModelName());
      const horizonMonths = Math.max(...targetMonths.map((month) => {
        const start = store?.lastHistoricalPeriod;
        if (!start) return 1;
        const startDate = new Date(`${start}T12:00:00Z`);
        const targetDate = new Date(`${month}T12:00:00Z`);
        return ((targetDate.getUTCFullYear() - startDate.getUTCFullYear()) * 12) + (targetDate.getUTCMonth() - startDate.getUTCMonth());
      }));
      const payload = await apiJson("./api/predictions/generate", {
        method: "POST",
        body: JSON.stringify({
          city: context.cityName,
          state_code: context.stateCode,
          property_type: context.propertyType,
          horizon_months: Math.max(1, Math.min(12, horizonMonths)),
          target_months: targetMonths,
          model_names: modelNames,
          prediction_requests: plan.requests.map((request) => ({
            model_name: request.modelName,
            target_months: request.targetMonths,
          })),
          display_model_name: selectedDisplayModel,
        }),
      });
      activePredictionJob = normalizeActivePredictionJob(payload);
      updatePredictionPanel();
      if (activePredictionJob?.id) {
        await pollPredictionJob(activePredictionJob.id, context);
      }
    } catch (err) {
      activePredictionJob = null;
      stopPredictionPolling();
      setPredictionPanelError(err?.message ?? String(err));
    }
  }

  async function cancelActivePrediction() {
    if (!activePredictionJob?.id) return;
    try {
      await apiJson("./api/predictions/cancel", {
        method: "POST",
        body: JSON.stringify({ id: activePredictionJob.id }),
      });
      activePredictionJob = null;
      stopPredictionPolling();
      updatePredictionPanel();
    } catch (err) {
      await syncActivePredictionJobFromServer();
      showError(err?.message ?? String(err));
    }
  }

  function normalizeActiveRedfinFetchJob(job) {
    if (!job?.job_id) return null;
    return {
      id: job.job_id,
      status: cleanText(job.status) || "running",
      startedAt: cleanText(job.started_at),
      progress: job.progress || {},
      result: job.result || null,
      error: cleanText(job.error),
    };
  }

  function redfinStatusText() {
    if (activeRedfinFetchJob) {
      const progress = activeRedfinFetchJob.progress || {};
      const citiesFetched = Number(progress.cities_fetched);
      const cityTargetCount = Number(progress.city_target_count);
      const percent = Number(progress.city_fetch_percent);
      const startDate = cleanText(progress.start_date);
      const rowsKept = Number(progress.rows_kept);
      const percentText = Number.isFinite(percent) ? `${fmtNumber.format(percent)}%` : "";
      const dateText = startDate ? ` since ${formatMonth(startDate)}` : "";

      if (Number.isFinite(citiesFetched) && Number.isFinite(cityTargetCount) && cityTargetCount > 0) {
        const keptText = Number.isFinite(rowsKept) && rowsKept > 0 ? ` • ${fmtInteger.format(rowsKept)} new rows kept` : "";
        return `Fetching missing Redfin data${dateText}… ${fmtInteger.format(citiesFetched)} of ${fmtInteger.format(cityTargetCount)} cities matched${percentText ? ` (${percentText})` : ""}${keptText}.`;
      }

      return `Fetching missing Redfin data${dateText}… Current map data remains available.`;
    }

    if (redfinDataStatus.state === "checking") {
      return "Checking Redfin data freshness…";
    }

    if (redfinDataStatus.error) {
      const local = redfinDataStatus.localLatest ? formatMonth(redfinDataStatus.localLatest) : "unknown";
      return `Could not verify Redfin freshness. Current map data: ${local}.`;
    }

    const local = redfinDataStatus.localLatest ? formatMonth(redfinDataStatus.localLatest) : "none loaded";
    const remote = redfinDataStatus.redfinLatest ? formatMonth(redfinDataStatus.redfinLatest) : "unknown";
    if (redfinDataStatus.hasNewerData) {
      return `New Redfin data is available through ${remote}. Current map data: ${local}.`;
    }
    if (redfinDataStatus.upToDate) {
      return "";
    }
    return `Current map data: ${local}. Latest Redfin month: ${remote}.`;
  }

  function updateRedfinFetchControls() {
    const active = anyRedfinFetchActive();
    const canFetch = !!redfinDataStatus.hasNewerData || active;

    if (fetchRedfinBtn) {
      fetchRedfinBtn.hidden = !canFetch;
      fetchRedfinBtn.disabled = active;
      fetchRedfinBtn.classList.toggle("loading", active);
      fetchRedfinBtn.textContent = active ? "Fetching Redfin data…" : "Fetch latest Redfin data";
    }
    if (cancelRedfinFetchBtn) {
      cancelRedfinFetchBtn.hidden = !active;
      cancelRedfinFetchBtn.disabled = !active;
    }
    if (redfinFetchStatus) {
      const statusText = redfinStatusText();
      redfinFetchStatus.textContent = statusText;
      redfinFetchStatus.hidden = !statusText;
      redfinFetchStatus.classList.toggle("up-to-date", !active && !!redfinDataStatus.upToDate);
      redfinFetchStatus.classList.toggle("has-update", !active && !!redfinDataStatus.hasNewerData);
    }
    if (redfinFetchProgress) {
      redfinFetchProgress.hidden = !active;
    }
    if (redfinFetchProgressBar) {
      const progress = activeRedfinFetchJob?.progress || {};
      const percent = Number(progress.city_fetch_percent);
      const hasPercent = active && Number.isFinite(percent) && percent >= 0;
      redfinFetchProgressBar.classList.toggle("indeterminate", active && !hasPercent);
      redfinFetchProgressBar.style.width = hasPercent ? `${Math.max(2, Math.min(100, percent))}%` : "";
    }
    updatePredictionPanel();
  }

  function stopRedfinFetchPolling() {
    if (redfinFetchPollTimer) {
      clearTimeout(redfinFetchPollTimer);
      redfinFetchPollTimer = null;
    }
  }

  async function syncRedfinStatus() {
    redfinDataStatus = { ...redfinDataStatus, state: "checking" };
    updateRedfinFetchControls();
    try {
      const payload = await apiJson("./api/redfin/status");
      activeRedfinFetchJob = normalizeActiveRedfinFetchJob(payload?.active_job);
      redfinDataStatus = {
        state: "checked",
        localLatest: cleanText(payload?.local_latest_period || payload?.latest_period),
        redfinLatest: cleanText(payload?.redfin_latest_period),
        hasNewerData: !!payload?.has_newer_data,
        upToDate: !!payload?.up_to_date,
        error: cleanText(payload?.check_error),
      };
      updateRedfinFetchControls();
      if (activeRedfinFetchJob?.id) {
        void pollRedfinFetchJob(activeRedfinFetchJob.id);
      }
    } catch (err) {
      redfinDataStatus = { ...redfinDataStatus, state: "error", error: err?.message ?? String(err) };
      updateRedfinFetchControls();
    }
  }

  async function syncActiveRedfinFetchJobFromServer() {
    try {
      const payload = await apiJson("./api/redfin/fetch/active");
      activeRedfinFetchJob = normalizeActiveRedfinFetchJob(payload?.job);
      updateRedfinFetchControls();
      if (activeRedfinFetchJob?.id) {
        void pollRedfinFetchJob(activeRedfinFetchJob.id);
      }
    } catch (err) {
      activeRedfinFetchJob = null;
      updateRedfinFetchControls();
      showError(err?.message ?? String(err));
    }
  }

  async function pollRedfinFetchJob(jobId) {
    stopRedfinFetchPolling();

    const tick = async () => {
      if (!activeRedfinFetchJob || activeRedfinFetchJob.id !== jobId) return;

      try {
        const payload = await apiJson(`./api/redfin/fetch/job?id=${encodeURIComponent(jobId)}`);
        if (payload.status === "queued" || payload.status === "running") {
          activeRedfinFetchJob = normalizeActiveRedfinFetchJob(payload);
          redfinFetchPollTimer = window.setTimeout(tick, 1200);
          updateRedfinFetchControls();
          return;
        }

        stopRedfinFetchPolling();

        if (payload.status === "completed") {
          activeRedfinFetchJob = null;
          const preferredPeriod = currentPeriod();
          await reloadStorePreservingView({ preferredPeriod });
          const result = payload.result || {};
          const latest = cleanText(result.latest_period);
          const previous = cleanText(result.previous_latest_period);
          const newer = !!result.newer_data_found;
          redfinDataStatus = {
            state: "checked",
            localLatest: latest || previous || redfinDataStatus.localLatest,
            redfinLatest: latest || redfinDataStatus.redfinLatest,
            hasNewerData: false,
            upToDate: true,
            error: "",
          };
          updateRedfinFetchControls();
          setStatus(newer
            ? `Redfin data refreshed. Latest month is now ${latest ? formatMonth(latest) : "updated"}.`
            : `Redfin refresh completed. No newer month was found${previous ? ` beyond ${formatMonth(previous)}` : ""}.`);
          return;
        }

        activeRedfinFetchJob = null;
        updateRedfinFetchControls();

        if (payload.status === "canceled") {
          setStatus("Redfin data refresh canceled. Existing data is still being used.");
          return;
        }

        throw new Error(payload.error || "Redfin data refresh failed.");
      } catch (err) {
        activeRedfinFetchJob = null;
        stopRedfinFetchPolling();
        updateRedfinFetchControls();
        showError(err?.message ?? String(err));
      }
    };

    await tick();
  }

  async function startRedfinFetch() {
    clearError();
    try {
      const payload = await apiJson("./api/redfin/fetch/start", { method: "POST", body: JSON.stringify({}) });
      activeRedfinFetchJob = normalizeActiveRedfinFetchJob(payload);
      updateRedfinFetchControls();
      if (activeRedfinFetchJob?.id) {
        setStatus("Fetching only missing Redfin months in the background. Current map data remains available.", { loading: true });
        await pollRedfinFetchJob(activeRedfinFetchJob.id);
      }
    } catch (err) {
      await syncActiveRedfinFetchJobFromServer();
      showError(err?.message ?? String(err));
    }
  }

  async function cancelActiveRedfinFetch() {
    if (!activeRedfinFetchJob?.id) return;
    try {
      await apiJson("./api/redfin/fetch/cancel", {
        method: "POST",
        body: JSON.stringify({ id: activeRedfinFetchJob.id }),
      });
      activeRedfinFetchJob = null;
      stopRedfinFetchPolling();
      updateRedfinFetchControls();
      setStatus("Redfin data refresh canceled. Existing data is still being used.");
    } catch (err) {
      await syncActiveRedfinFetchJobFromServer();
      showError(err?.message ?? String(err));
    }
  }

  async function removePredictionMonthForSelectedCity(predictionMonth, modelNames = []) {
    if (!getPredictionContext() || !predictionMonth) return;
    try {
      const context = { ...getPredictionContext() };
      const modelsToRemove = modelNames.map((modelName) => normalizeModelKey(modelName)).filter(Boolean);
      const preferredPeriod = currentPeriodIsPrediction() && currentPeriod() === predictionMonth ? store?.lastHistoricalPeriod : currentPeriod();
      const params = new URLSearchParams({
        city: context.cityName,
        state_code: context.stateCode,
        property_type: context.propertyType,
        prediction_date: predictionMonth,
      });
      for (const modelName of modelsToRemove) params.append("model_name", modelName);
      deletingPredictionMonth = predictionMonth;
      deletingPredictionModels = modelsToRemove;
      updatePredictionPanel();
      setStatus("Loading map and housing data…", { loading: true });
      await apiJson(`./api/predictions?${params.toString()}`, { method: "DELETE" });
      await reloadStorePreservingView({ preferredPeriod });
      const label = modelsToRemove.length ? ` ${modelsToRemove.map((modelName) => modelLabel(modelName)).join(", ")}` : "";
      setStatus(`Removed${label} saved prediction${modelsToRemove.length === 1 ? "" : "s"} for ${context.cityName}, ${context.stateCode} in ${formatMonth(predictionMonth)}.`);
    } catch (err) {
      showError(err?.message ?? String(err));
    } finally {
      deletingPredictionMonth = null;
      deletingPredictionModels = [];
      updatePredictionPanel();
    }
  }

  function clearCitySelection() {
    selectedCityKey = null;
    selectedCityContext = null;
    const stateCode = selectedState ? fipsToState(selectedState.id) : null;
    if (stateCode) {
      updateStateDetails(stateCode);
    } else {
      updateCityDetails(null);
    }
    updatePredictionPanel();
  }


  function showSelectedStateSummary(stateName) {
    if (panelTitle) panelTitle.textContent = stateName;
    if (panelSub) panelSub.textContent = `Loading counties and city data for ${stateName}…`;
    if (stateNameEl) stateNameEl.textContent = stateName;
    if (countyCountEl) countyCountEl.textContent = "—";
    if (countyNameEl) countyNameEl.textContent = "—";
    if (countyFipsEl) countyFipsEl.textContent = "—";
    cityList.innerHTML = "";
    cityEmpty.hidden = false;
    cityEmpty.textContent = `Loading cities with data for ${stateName}…`;
    cityListMeta.textContent = "";
    selectedCityContext = null;
    updateCityDetails(null);
    updatePredictionPanel();
    updateResetButtonVisibility();
  }

  function selectCity(cityDatum, options = {}) {
    if (!cityDatum || !cityDatum.metric) return;
    const { zoom = true } = options;

    selectedCityKey = cityDatum.entry.key;
    selectedCountyId = null;
    selectedCityContext = {
      cityName: cityDatum.entry.cityName,
      stateCode: cityDatum.entry.stateCode,
      cityKey: cityDatum.entry.key,
      countyName: cityDatum.entry.countyName,
      propertyType: cityDatum.metric.propertyType || currentPropertyType(),
    };
    if (countyNameEl) countyNameEl.textContent = cityDatum.entry.countyName ?? countyNameEl.textContent;
    if (countyFipsEl) countyFipsEl.textContent = cityDatum.entry.countyId ?? countyFipsEl.textContent;
    if (panelSub) panelSub.textContent = `${cityDatum.entry.cityName}, ${cityDatum.entry.stateCode} for ${currentDisplayPeriodLabel()}.`;
    updateCityDetails(cityDatum.metric, cityDatum.entry.stateCode, cityDatum.entry.countyName);
    updatePredictionPanel();
    if (priceHistoryModal && !priceHistoryModal.hidden) {
      updatePriceHistoryModalTitle();
      renderPriceHistoryChart();
    }
    if (zoom) zoomToCityDatum(cityDatum);
    updateResetButtonVisibility();
    void renderSelectedStateView(++renderRequestId).catch((err) => showError(err?.message ?? String(err)));
  }

  function sortedCityListData(cityData = []) {
    const rows = [...cityData];
    if (citySortMode === "price_asc") {
      return rows.sort((a, b) => d3.ascending(a.metric.median_sale_price, b.metric.median_sale_price) || a.entry.cityName.localeCompare(b.entry.cityName));
    }
    if (citySortMode === "alpha_asc") {
      return rows.sort((a, b) => a.entry.cityName.localeCompare(b.entry.cityName) || d3.descending(a.metric.median_sale_price, b.metric.median_sale_price));
    }
    return rows.sort((a, b) => d3.descending(a.metric.median_sale_price, b.metric.median_sale_price) || a.entry.cityName.localeCompare(b.entry.cityName));
  }

  function renderCityList(cityData) {
    cityList.innerHTML = "";
    const sortedCityData = sortedCityListData(cityData);
    if (citySortSelect) citySortSelect.disabled = !selectedState;

    if (!selectedState) {
      cityEmpty.hidden = false;
      cityEmpty.textContent = "No state selected yet.";
      cityListMeta.textContent = "";
      return;
    }

    if (currentPeriodIsPrediction()) {
      const forecastCount = cityData.filter((datum) => datum.hasPrediction).length;
      const historicalOnlyCount = Math.max(0, cityData.length - forecastCount);
      cityListMeta.textContent = `${forecastCount} prediction cities and ${historicalOnlyCount} historical-only cities in ${stateNameEl.textContent}`;
    } else {
      cityListMeta.textContent = `${sortedCityData.length} cities with data in ${stateNameEl.textContent}`;
    }

    if (!sortedCityData.length) {
      cityEmpty.hidden = false;
      cityEmpty.textContent = currentPeriodIsPrediction()
        ? `No tracked cities with prediction data in ${stateNameEl.textContent} for ${currentDisplayPeriodLabel()}.`
        : `No tracked cities with data in ${stateNameEl.textContent} for ${currentDisplayPeriodLabel()}.`;
      return;
    }

    cityEmpty.hidden = true;

    for (const datum of sortedCityData) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `city-row${selectedCityKey === datum.entry.key ? " selected" : ""}`;
      button.title = datum.entry.cityName;
      const secondaryValue = datum.isFallbackHistorical
        ? `<div class="city-row-trend city-row-trend-muted">No saved prediction</div>`
        : `<div class="city-row-trend">${formatSignedPercent(datum.metric.median_sale_price_yoy)} YoY</div>`;
      button.innerHTML = `
        <div class="city-row-main">
          <div class="city-row-title" title="${datum.entry.cityName}">${datum.entry.cityName}</div>
        </div>
        <div class="city-row-price">${formatMetricValue(METRIC_DEFS[0], datum.metric.median_sale_price)}${secondaryValue}</div>
      `;
      button.addEventListener("click", () => selectCity(datum, { zoom: true }));
      cityList.appendChild(button);
    }
  }

  function resetSidebar() {
    if (panelTitle) panelTitle.textContent = "No state selected";
    if (panelSub) panelSub.textContent = "Start by clicking a state on the map.";
    if (stateNameEl) stateNameEl.textContent = "—";
    if (countyCountEl) countyCountEl.textContent = "—";
    if (countyNameEl) countyNameEl.textContent = "—";
    if (countyFipsEl) countyFipsEl.textContent = "—";
    if (currentMonthEl) currentMonthEl.textContent = store ? currentDisplayPeriodLabel() : "—";
    cityList.innerHTML = "";
    cityEmpty.hidden = false;
    cityEmpty.textContent = "No state selected yet.";
    cityListMeta.textContent = "";
    selectedCityContext = null;
    updateCityDetails(null);
    updatePredictionPanel();
  }

  function resetView() {
    renderRequestId += 1;
    selectedState = null;
    selectedCountyId = null;
    selectedCityKey = null;

    countyLayer.selectAll("*").remove();
    cityLayer.selectAll("*").remove();
    selectedOutlineLayer.selectAll("*").remove();

    stateLayer.selectAll("path")
      .classed("active", false)
      .classed("dimmed", false);

    renderNationalView();

    if (zoomBehavior) {
      svg.transition().duration(800).call(zoomBehavior.transform, d3.zoomIdentity);
    } else {
      applyZoomTransform(d3.zoomIdentity);
    }

    toolbarTitle.textContent = "United States";
    toolbarNote.textContent = currentPeriodIsPrediction()
      ? "Click a state. Color = predicted YoY."
      : "Click a state. Color = YoY.";
    if (panelTitle) panelTitle.textContent = "No state selected";
    if (panelSub) panelSub.textContent = "Start by clicking a state on the map.";
    resetSidebar();
    closePriceHistoryModal();
    setStatus(`Showing all states for ${currentDisplayPeriodLabel()}. Click a state to view counties and city dots.`);
    updateResetButtonVisibility();
  }

  let colorScale = d3.scaleSequential(d3.interpolateYlOrRd).domain([0, 1]);

  function renderNationalView() {
    const stateYoys = states
      .map((feature) => {
        const stateCode = fipsToState(feature.id);
        return stateCode ? currentStateYoy(stateCode) : NaN;
      });
    const stateYoyScale = yoyFillScaleForValues(stateYoys);

    stateLayer.selectAll("path")
      .attr("fill", (d) => {
        const stateCode = fipsToState(d.id);
        const yoy = stateCode ? currentStateYoy(stateCode) : NaN;
        return Number.isFinite(yoy) ? stateYoyScale(yoy) : STATE_EMPTY_FILL;
      })
      .attr("stroke", () => trendStrokeColor())
      .attr("stroke-width", () => trendStrokeWidth(NaN, false));
    if (currentMonthEl) currentMonthEl.textContent = currentDisplayPeriodLabel();
  }

  function updateCityDotSelectionState() {
    cityLayer.selectAll("circle")
      .attr("class", (d) => {
        const classes = ["city-dot"];
        if (d.isFallbackHistorical) classes.push("no-prediction");
        if (selectedCityKey === d.entry.key) classes.push("selected");
        return classes.join(" " );
      })
      .attr("fill", (d) => {
        if (selectedCityKey === d.entry.key) return "#16a34a";
        return d.isFallbackHistorical ? "#4b5563" : "#2563eb";
      });
    refreshCityDotSizing();
  }

  async function renderSelectedStateView(requestId = ++renderRequestId) {
    if (!selectedState) {
      renderNationalView();
      return;
    }

    const stateFeature = selectedState;
    const context = await getStateContext(stateFeature);
    if (requestId !== renderRequestId || selectedState !== stateFeature) return;
    const stateCode = context.stateCode;
    const stateName = context.stateName;
    const plottedCities = context.assignedCities
      .map((entry) => {
        const metricState = cityMetricForSelectedPeriod(stateCode, entry.key);
        if (!metricState?.metric || !Number.isFinite(metricState.metric.median_sale_price)) return null;
        return {
          entry,
          metric: metricState.metric,
          currentMetric: metricState.currentMetric,
          historicalMetric: metricState.historicalMetric,
          hasPrediction: metricState.hasPrediction,
          isFallbackHistorical: metricState.isFallbackHistorical,
        };
      })
      .filter(Boolean);
    const forecastCities = plottedCities.filter((d) => d.hasPrediction);

    const selectedCityDatum = selectedCityKey
      ? plottedCities.find((d) => d.entry.key === selectedCityKey) ?? null
      : null;
    if (selectedCityKey && !selectedCityDatum) {
      clearCitySelection();
      cityNameEl.textContent = "—";
    }

    const countyColorSource = currentPeriodIsPrediction() ? forecastCities : plottedCities;
    const countyItems = d3.group(countyColorSource, (d) => d.entry.countyId || "__missing__");
    const countyYoys = context.countyFeatures.map((feature) => {
      const items = countyItems.get(padCountyId(feature.id)) ?? [];
      return countyAverageYoy(items);
    });
    const countyYoyScale = yoyFillScaleForValues(countyYoys);
    const stateYoys = states.map((feature) => {
      const code = fipsToState(feature.id);
      return code ? currentStateYoy(code) : NaN;
    });
    const stateYoyScale = yoyFillScaleForValues(stateYoys);

    countyLayer.selectAll("path")
      .data(context.countyFeatures, (d) => d.id)
      .join(
        (enter) => enter.append("path").attr("class", "county"),
        (update) => update,
        (exit) => exit.remove()
      )
      .attr("class", (d) => `county${(countyItems.get(padCountyId(d.id))?.length ?? 0) ? "" : " no-data"}`)
      .attr("fill", (d) => {
        const items = countyItems.get(padCountyId(d.id)) ?? [];
        const avgYoy = countyAverageYoy(items);
        return Number.isFinite(avgYoy) ? countyYoyScale(avgYoy) : COUNTY_EMPTY_FILL;
      })
      .attr("stroke", () => trendStrokeColor())
      .attr("stroke-width", () => trendStrokeWidth(NaN, false))
      .attr("d", path)
      .on("mouseenter", (event, d) => {
        const items = countyItems.get(padCountyId(d.id)) ?? [];
        showTooltip(event, formatCountyTooltip(d, items));
      })
      .on("mousemove", moveTooltip)
      .on("mouseleave", hideTooltip)
      .on("click", (event) => {
        event.stopPropagation();
      });

    cityLayer.selectAll("circle")
      .data(plottedCities, (d) => `${d.entry.stateCode}|${d.entry.key}`)
      .join(
        (enter) => enter.append("circle").attr("class", "city-dot").attr("r", 0),
        (update) => update,
        (exit) => exit.remove()
      )
      .attr("cx", (d) => d.entry.x)
      .attr("cy", (d) => d.entry.y)
      .attr("fill", (d) => d.isFallbackHistorical ? "#4b5563" : "#2563eb")
      .on("mouseenter", (event, d) => {
        const tooltip = d.isFallbackHistorical
          ? `<strong>${d.entry.cityName}</strong>No saved prediction for ${currentDisplayPeriodLabel()} yet.<br/>Last actual median sale price (${formatMonth(d.metric.period)}): ${formatMetricValue(METRIC_DEFS[0], d.metric.median_sale_price)}<br/>Last actual YoY change: ${formatSignedPercent(d.metric.median_sale_price_yoy)}`
          : d.metric.isPrediction
            ? `<strong>${d.entry.cityName}</strong>Predicted median sale price: ${formatMetricValue(METRIC_DEFS[0], d.metric.median_sale_price)}<br/>Predicted year-over-year change: ${formatSignedPercent(d.metric.median_sale_price_yoy)}`
            : `<strong>${d.entry.cityName}</strong>Median sale price: ${formatMetricValue(METRIC_DEFS[0], d.metric.median_sale_price)}<br/>Year-over-year change: ${formatSignedPercent(d.metric.median_sale_price_yoy)}`;
        showTooltip(event, tooltip);
      })
      .on("mousemove", moveTooltip)
      .on("mouseleave", hideTooltip)
      .on("click", (event, d) => {
        event.stopPropagation();
        selectCity(d);
      });

    updateCityDotSelectionState();

    stateLayer.selectAll("path")
      .classed("active", (d) => d.id === stateFeature.id)
      .classed("dimmed", (d) => d.id !== stateFeature.id)
      .attr("fill", (d) => {
        const stateCodeCandidate = fipsToState(d.id);
        const yoy = stateCodeCandidate ? currentStateYoy(stateCodeCandidate) : NaN;
        return Number.isFinite(yoy) ? stateYoyScale(yoy) : STATE_EMPTY_FILL;
      })
      .attr("stroke", () => trendStrokeColor())
      .attr("stroke-width", (d) => trendStrokeWidth(NaN, d.id === stateFeature.id));

    selectedOutlineLayer.selectAll("path")
      .data([stateFeature])
      .join("path")
      .attr("class", "selected-outline")
      .attr("d", path);

    toolbarTitle.textContent = stateName;
    if (currentPeriodIsPrediction()) {
      const summary = statePredictionSummaryForPeriod(stateCode, currentPeriod());
      toolbarNote.textContent = `${fmtInteger.format(summary.predictionCount)} prediction${summary.predictionCount === 1 ? "" : "s"} made for ${fmtInteger.format(summary.cityCount)} ${summary.cityCount === 1 ? "city" : "cities"} for ${formatMonth(currentPeriod())}.`;
    } else {
      toolbarNote.textContent = `${plottedCities.length} cities plotted for ${currentDisplayPeriodLabel()}.`;
    }
    if (panelTitle) panelTitle.textContent = stateName;
    if (stateNameEl) stateNameEl.textContent = stateName;
    if (countyCountEl) countyCountEl.textContent = fmtInteger.format(context.countyFeatures.length);
    if (currentMonthEl) currentMonthEl.textContent = currentDisplayPeriodLabel();
    if (countyNameEl) countyNameEl.textContent = "—";
    if (countyFipsEl) countyFipsEl.textContent = "—";
    if (selectedCityDatum) {
      selectedCityContext = {
        cityName: selectedCityDatum.entry.cityName,
        stateCode: selectedCityDatum.entry.stateCode,
        cityKey: selectedCityDatum.entry.key,
        countyName: selectedCityDatum.entry.countyName,
        propertyType: selectedCityDatum.metric.propertyType || currentPropertyType(),
      };
      if (panelSub) panelSub.textContent = `${selectedCityDatum.entry.cityName}, ${selectedCityDatum.entry.stateCode} for ${currentDisplayPeriodLabel()}.`;
      if (countyNameEl) countyNameEl.textContent = selectedCityDatum.entry.countyName ?? countyNameEl.textContent;
      if (countyFipsEl) countyFipsEl.textContent = selectedCityDatum.entry.countyId ?? countyFipsEl.textContent;
      updateCityDetails(selectedCityDatum.metric, selectedCityDatum.entry.stateCode, selectedCityDatum.entry.countyName);
    } else {
      selectedCityContext = null;
      if (panelSub) panelSub.textContent = currentPeriodIsPrediction()
        ? `${forecastCities.length} prediction cities are shown in blue, and ${Math.max(0, plottedCities.length - forecastCities.length)} historical-only cities are shown in dark gray. Click a dot for details.`
        : `${plottedCities.length} cities with data plotted as dots. Click a city dot or city row for details.`;
      updateStateDetails(stateCode);
    }
    updatePredictionPanel();

    renderCityList(plottedCities);
    setStatus(currentPeriodIsPrediction()
      ? `Showing ${forecastCities.length} prediction city dots and ${Math.max(0, plottedCities.length - forecastCities.length)} historical-only dots for ${stateName} in ${currentDisplayPeriodLabel()}.`
      : `Showing counties and city dots for ${stateName}.`);
    updateResetButtonVisibility();
    if (priceHistoryModal && !priceHistoryModal.hidden) {
      updatePriceHistoryModalTitle();
      renderPriceHistoryChart();
    }
  }

  async function handleStateClick(event, d) {
    event.stopPropagation();
    selectedState = d;
    selectedCountyId = null;
    selectedCityKey = null;

    const stateCode = fipsToState(d.id);
    showSelectedStateSummary(stateNameFromCode(stateCode));

    zoomToFeature(d);
    await renderSelectedStateView(++renderRequestId);
  }

  async function renderAll() {
    colorScale = d3.scaleSequential(d3.interpolateYlOrRd).domain([store.globalMin, store.globalMax]);
    renderLegend();
    readout.textContent = currentDisplayPeriodLabel();
    updateTimelineAppearance();
    if (currentMonthEl) currentMonthEl.textContent = currentDisplayPeriodLabel();
    if (selectedState) {
      await renderSelectedStateView(++renderRequestId);
    } else {
      renderNationalView();
      toolbarTitle.textContent = "United States";
      toolbarNote.textContent = currentPeriodIsPrediction()
        ? "Click a state. Color = predicted YoY."
        : "Click a state. Color = YoY.";
      resetSidebar();
      setStatus(`Showing all states for ${currentDisplayPeriodLabel()}. Click a state to view counties and city dots.`);
    }
    updatePredictionModalTrigger();
  }

  async function init() {
    try {
      setStatus("Loading map and housing data…", { loading: true });
      clearError();

      cityReference = await loadCityReference();
      const [loadedMap, loadedStore] = await Promise.all([
        d3.json(MAP_URL),
        loadRedfinData(cityReference),
      ]);

      us = loadedMap;
      store = loadedStore;
      syncPriceHistoryYearOptions();

      nation = topojson.feature(us, us.objects.nation);
      states = topojson.feature(us, us.objects.states).features;
      counties = topojson.feature(us, us.objects.counties).features;

      projection.fitSize([width, height], nation);

      zoomBehavior = d3.zoom()
        .scaleExtent([1, 32])
        .filter((event) => {
          if (event.type === "dblclick") return false;
          if (event.type === "wheel") return event.ctrlKey;
          return true;
        })
        .on("zoom", (event) => {
          applyZoomTransform(event.transform);
        });

      svg.call(zoomBehavior)
        .on("wheel", (event) => {
          if (event.ctrlKey) event.preventDefault();
        }, { passive: false });

      nationLayer.append("path").datum(nation).attr("class", "nation").attr("d", path);

      stateLayer.selectAll("path")
        .data(states)
        .join("path")
        .attr("class", "state")
        .attr("fill", STATE_EMPTY_FILL)
        .attr("d", path)
        .on("mouseenter", (event, d) => showTooltip(event, formatStateTooltip(d)))
        .on("mousemove", moveTooltip)
        .on("mouseleave", hideTooltip)
        .on("click", handleStateClick);

      stateBorderLayer.append("path")
        .datum(topojson.mesh(us, us.objects.states, (a, b) => a !== b))
        .attr("class", "state-boundary")
        .attr("d", path);

      slider.min = "0";
      slider.max = String(Math.max(0, store.periods.length - 1));
      slider.value = String(store.defaultPeriodIndex ?? Math.max(0, store.periods.length - 1));
      updateTimelineAppearance();

      await loadModelOptions();
      renderPropertyOptions();

      const periodStartLabel = document.getElementById("period-start-label");
      const periodEndLabel = document.getElementById("period-end-label");
      if (periodStartLabel) periodStartLabel.textContent = formatMonth(store.periods[0]);
      if (periodEndLabel) periodEndLabel.textContent = formatPeriodLabel(store.periods[store.periods.length - 1]);

      setupFieldHelpTooltips();

      if (citySortSelect) {
        citySortMode = citySortSelect.value || "price_desc";
        citySortSelect.addEventListener("change", () => {
          citySortMode = citySortSelect.value || "price_desc";
          if (selectedState) {
            void renderSelectedStateView(++renderRequestId).catch((err) => showError(err?.message ?? String(err)));
          }
        });
      }

      slider.addEventListener("input", () => {
        readout.textContent = currentDisplayPeriodLabel();
        updateTimelineAppearance();
        renderAll().catch((err) => showError(err?.message ?? String(err)));
      });
      if (resetMonthBtn) {
        resetMonthBtn.addEventListener("click", () => {
          void resetTimelineToLatestRedfinMonth();
        });
      }
      resetBtn.addEventListener("click", resetView);
      if (predictBtn) predictBtn.addEventListener("click", () => { void startPredictionForSelectedCity(); });
      if (fetchRedfinBtn) fetchRedfinBtn.addEventListener("click", () => { void startRedfinFetch(); });
      if (cancelRedfinFetchBtn) cancelRedfinFetchBtn.addEventListener("click", () => { void cancelActiveRedfinFetch(); });
      if (cancelPredictionBtn) cancelPredictionBtn.addEventListener("click", () => { void cancelActivePrediction(); });
      if (predictionDisplayModelSelect) predictionDisplayModelSelect.addEventListener("change", () => {
        clearPredictionPanelError();
        const selectedPriority = normalizeModelKey(predictionDisplayModelSelect.value);
        const displayState = displayModelControlState(getPredictionContext());
        if (!displayState.canEdit) {
          updatePredictionPanel();
          return;
        }
        const periodsToUpdate = displayState.periods.length ? displayState.periods : (currentPeriodIsPrediction() ? [currentPeriod()] : []);
        setPreferredPredictionModelName(selectedPriority, {
          persist: true,
          rerender: false,
          preferredPeriods: periodsToUpdate,
          preferredPeriod: periodsToUpdate[0] || currentPeriod(),
        });
        periodsToUpdate.forEach(applyPredictionSelectionsForPeriod);
        renderAll().catch((err) => setPredictionPanelError(err?.message ?? String(err)));
        updatePredictionPanel();
      });
      if (openPredictionModalBtn) openPredictionModalBtn.addEventListener("click", openPredictionModal);
      if (openPriceHistoryBtn) openPriceHistoryBtn.addEventListener("click", openPriceHistoryModal);
      if (closePredictionModalBtn) closePredictionModalBtn.addEventListener("click", closePredictionModal);
      if (closePriceHistoryModalBtn) closePriceHistoryModalBtn.addEventListener("click", closePriceHistoryModal);
      if (priceHistoryYears) {
        priceHistoryYears.addEventListener("change", () => {
          if (priceHistoryModal && !priceHistoryModal.hidden) {
            updatePriceHistoryModalTitle();
            renderPriceHistoryChart();
          }
        });
      }
      if (predictionModal) {
        predictionModal.addEventListener("click", (event) => {
          if (event.target === predictionModal) closePredictionModal();
        });
      }
      if (priceHistoryModal) {
        priceHistoryModal.addEventListener("click", (event) => {
          if (event.target === priceHistoryModal) closePriceHistoryModal();
        });
      }
      document.addEventListener("pointerdown", (event) => {
        const openDropdown = predictionMonthOptions?.querySelector(".prediction-month-dropdown[open]");
        if (openDropdown && !openDropdown.contains(event.target)) {
          openDropdown.open = false;
        }
      });
      document.addEventListener("keydown", (event) => {
        if (event.key !== "Escape") return;
        const openDropdown = predictionMonthOptions?.querySelector(".prediction-month-dropdown[open]");
        if (openDropdown) {
          openDropdown.open = false;
          event.preventDefault();
          return;
        }
        if (priceHistoryModal && !priceHistoryModal.hidden) {
          closePriceHistoryModal();
          event.preventDefault();
          return;
        }
        if (predictionModal && !predictionModal.hidden) closePredictionModal();
      });
      if (mapTipCloseBtn && mapTipEl) {
        mapTipCloseBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          mapTipEl.hidden = true;
        });
      }

      await syncActivePredictionJobFromServer();
      await renderAll();
      void syncRedfinStatus();
    } catch (error) {
      console.error(error);
      setStatus("Map failed to load.");
      showError(`Could not load data or render the map. Run the local server and make sure the CSV path is correct. (${error?.message ?? error})`);
    }
  }

  init();
})();
