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
  const cityPredictionEmpty = document.getElementById("cityPredictionEmpty");
  const cityPredictionSelected = document.getElementById("cityPredictionSelected");
  const cityPredictionStatus = document.getElementById("cityPredictionStatus");
  const cityPredictionResult = document.getElementById("cityPredictionResult");
  const cityPredictionTargetMonth = document.getElementById("cityPredictionTargetMonth");
  const cityPredictionModel = null;
  const cityPredictionValue = null;
  const cityPredictionGenerated = null;
  const cityPredictionYoy = null;
  const predictionModelSelect = null;
  const cityPredictionComparisonBody = document.getElementById("cityPredictionComparisonBody");
  const predictionModelOptionsEl = document.getElementById("predictionModelOptions");
  const predictBtn = document.getElementById("predictBtn");
  const cancelPredictionBtn = document.getElementById("cancelPredictionBtn");
  const removePredictionBtn = document.getElementById("removePredictionBtn");
  const openPredictionModalBtn = document.getElementById("openPredictionModalBtn");
  const predictionModal = document.getElementById("predictionModal");
  const closePredictionModalBtn = document.getElementById("closePredictionModalBtn");
  const slider = document.getElementById("period-slider");
  const readout = document.getElementById("period-readout");
  let defaultModelName = "dlinear";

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
  let activePredictionJob = null;
  let predictionPollTimer = null;
  let isRemovingPrediction = false;
  let removingPredictionModels = [];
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
    const maxIndex = Math.max(0, store.periods.length - 1);
    const selectedIndex = Math.max(0, Math.min(maxIndex, Number(slider.value) || 0));
    const lastHistoricalIndex = Math.max(0, store.periods.indexOf(store.lastHistoricalPeriod));
    const selectionPercent = maxIndex > 0 ? (selectedIndex / maxIndex) * 100 : 0;
    const forecastStartPercent = maxIndex > 0 ? (lastHistoricalIndex / maxIndex) * 100 : 100;

    let background = 'linear-gradient(90deg, #2563eb 0%, #2563eb 100%)';
    if (store.predictionPeriods?.size) {
      background = `linear-gradient(90deg, #2563eb 0%, #2563eb ${forecastStartPercent}%, #16a34a ${forecastStartPercent}%, #16a34a 100%)`;
    }

    slider.style.setProperty('--timeline-track', background);
    slider.style.setProperty('--timeline-progress', `${selectionPercent}%`);
    slider.classList.toggle('prediction-selected', currentPeriodIsPrediction());
  }

  function cleanText(value) {
    return String(value ?? "").replace(/^\uFEFF/, "").trim();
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

  function renderPredictionModelOptions(options = []) {
    if (!predictionModelSelect) return;
    const currentValue = cleanText(predictionModelSelect.value).toLowerCase() || cleanText(defaultModelName).toLowerCase();
    predictionModelSelect.innerHTML = "";

    if (!options.length) {
      const el = document.createElement("option");
      el.value = "";
      el.textContent = "No models available";
      predictionModelSelect.appendChild(el);
      predictionModelSelect.disabled = true;
      return;
    }

    for (const option of options) {
      const el = document.createElement("option");
      el.value = option.key;
      el.textContent = option.label;
      if (option.description) el.title = option.description;
      predictionModelSelect.appendChild(el);
    }

    const desiredValue = options.some((option) => option.key === currentValue)
      ? currentValue
      : (options.find((option) => option.key === defaultModelName)?.key ?? options[0]?.key ?? defaultModelName);
    predictionModelSelect.value = desiredValue;
    predictionModelSelect.disabled = false;
  }

  async function loadModelOptions() {
    try {
      const payload = await apiJson(MODEL_OPTIONS_API_URL);
      const incoming = Array.isArray(payload?.models) ? payload.models : [];
      defaultModelName = cleanText(payload?.default_model).toLowerCase() || defaultModelName;
      modelOptions = incoming
        .filter((option) => option && option.key && option.label)
        .map((option) => ({
          key: cleanText(option.key),
          label: cleanText(option.label),
          description: cleanText(option.description),
          method: cleanText(option.method),
          aliases: Array.isArray(option.aliases) ? option.aliases.map((alias) => cleanText(alias)) : [],
        }));
    } catch {
      modelOptions = [];
    }
    renderPredictionModelOptions(modelOptions);
  }

  function selectedModelName() {
    return cleanText(predictionModelSelect?.value).toLowerCase() || (modelOptions[0]?.key ?? defaultModelName);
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

  function isPredictionPeriod(period) {
    return !!store?.predictionPeriods?.has(period);
  }

  function currentPeriodIsPrediction() {
    return isPredictionPeriod(currentPeriod());
  }

  function formatPeriodLabel(period) {
    const label = formatMonth(period);
    return isPredictionPeriod(period) ? `${label} (Forecast)` : label;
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

  function mergePredictionRowsIntoStore(storeRef, rows, cityReferenceRef) {
    const emptyMetricValues = Object.fromEntries(METRIC_DEFS.map((def) => [def.key, NaN]));
    const propertyTypeFallback = storeRef.propertyTypes[0] || "Unknown";
    const periodSet = new Set(storeRef.periods);
    const sortedRows = [...rows].sort((a, b) => {
      const aPeriod = monthKeyFromDate(a.prediction_date || a.period_begin || a.period_end) || "";
      const bPeriod = monthKeyFromDate(b.prediction_date || b.period_begin || b.period_end) || "";
      if (aPeriod !== bPeriod) return aPeriod.localeCompare(bPeriod);
      return `${cleanText(a.state_code)}|${cleanText(a.city)}`.localeCompare(`${cleanText(b.state_code)}|${cleanText(b.city)}`);
    });

    for (const row of sortedRows) {
      const period = monthKeyFromDate(row.prediction_date || row.period_begin || row.period_end);
      const stateCode = normalizeStateCode(row.state_code || row.requested_state_code, row.state || row.state_name || row.region);
      const rawCity = cleanText(row.city || row.requested_city || row.region);
      const price = parseNumericValue(row.predicted_median_sale_price ?? row.median_sale_price);
      if (!period || !stateCode || !rawCity || !Number.isFinite(price) || price <= 0) continue;

      const cityRef = cityReferenceRef.find(stateCode, rawCity);
      if (!cityRef) continue;

      const propertyType = normalizeProperty(row.property_type || propertyTypeFallback);
      if (!storeRef.propertyTypes.includes(propertyType)) {
        storeRef.propertyTypes.push(propertyType);
        storeRef.propertyTypes.sort((a, b) => a.localeCompare(b));
      }

      const priorYearPeriod = addMonthsToMonthKey(period, -12);
      const priorYearMetric = priorYearPeriod
        ? storeRef.cityMetrics.get(metricKey(propertyType, priorYearPeriod, stateCode, cityRef.key))
        : null;
      const yoy = Number.isFinite(priorYearMetric?.median_sale_price) && priorYearMetric.median_sale_price !== 0
        ? (price / priorYearMetric.median_sale_price) - 1
        : NaN;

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
        lastUpdated: cleanText(row.generated_at || row.last_updated),
        isPrediction: true,
        modelName: cleanText(row.model_name || row.model || row.model_used) || "DLinear",
        sourceLastPeriod: monthKeyFromDate(row.source_last_period || row.history_through),
      };

      const metricStoreKey = metricKey(propertyType, period, stateCode, cityRef.key);
      storeRef.cityMetrics.set(metricStoreKey, metric);
      const stateBucketKey = stateMetricKey(propertyType, period, stateCode);
      if (!storeRef.cityMetricsByStatePeriod.has(stateBucketKey)) {
        storeRef.cityMetricsByStatePeriod.set(stateBucketKey, []);
      }
      const stateBucket = storeRef.cityMetricsByStatePeriod.get(stateBucketKey);
      for (let i = stateBucket.length - 1; i >= 0; i -= 1) {
        const existing = stateBucket[i];
        if (existing?.cityKey === cityRef.key) {
          stateBucket.splice(i, 1);
        }
      }
      stateBucket.push(metric);

      periodSet.add(period);
      storeRef.predictionPeriods.add(period);
      storeRef.globalMin = Math.min(storeRef.globalMin, price);
      storeRef.globalMax = Math.max(storeRef.globalMax, price);
    }

    storeRef.periods = Array.from(periodSet).sort();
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

  function currentStatePrice(stateCode) {
    return avgFinite(currentStateMetrics(stateCode).map((metric) => metric.median_sale_price));
  }

  function currentStateYoy(stateCode) {
    return avgFinite(currentStateMetrics(stateCode).map((metric) => metric.median_sale_price_yoy));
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
      return `<strong>${name} County</strong>${fmtMoney.format(avg)} average predicted median sale price<br/>${formatSignedPercent(avgYoy)} average predicted YoY change<br/>${count} tracked ${count === 1 ? "city" : "cities"} with forecast data`;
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
      overviewRows.push({ label: "Type", value: "Forecast" });
      if (metric.modelName) overviewRows.push({ label: "Model", value: metric.modelName });
      if (metric.sourceLastPeriod) overviewRows.push({ label: "Based on history through", value: formatMonth(metric.sourceLastPeriod) });
      if (metric.lastUpdated) overviewRows.push({ label: "Generated", value: formatTimestamp(metric.lastUpdated) });

      const forecastRows = [
        { label: "Predicted median sale price", value: formatMetricValue(METRIC_DEFS[0], metric.median_sale_price) },
        { label: "Predicted median sale price YoY", value: formatSignedPercent(metric.median_sale_price_yoy) },
      ];

      cityDetailGrid.appendChild(buildDetailSection("Overview", overviewRows));
      cityDetailGrid.appendChild(buildDetailSection("Forecast", forecastRows));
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

  function cityPredictionMetricForContext(context) {
    if (!context || !store) return null;
    const forecastPeriods = store.periods.filter((period) => isPredictionPeriod(period));
    const metrics = forecastPeriods
      .map((period) => store.cityMetrics.get(metricKey(context.propertyType, period, context.stateCode, context.cityKey)))
      .filter(Boolean)
      .sort((a, b) => a.period.localeCompare(b.period));
    if (!metrics.length) return null;
    const nextPeriod = nextPredictionPeriod();
    return metrics.find((metric) => metric.period === nextPeriod) ?? metrics[0] ?? null;
  }

  function setPredictionActionVisibility({ predict = false, cancel = false, remove = false }) {
    if (predictBtn) predictBtn.hidden = !predict;
    if (cancelPredictionBtn) cancelPredictionBtn.hidden = !cancel;
    if (removePredictionBtn) removePredictionBtn.hidden = !remove;
  }

  function activeJobMatchesContext(context) {
    return !!(activePredictionJob && context && activePredictionJob.identityKey === predictionIdentityKey(context));
  }

  function anyPredictionJobActive() {
    return !!activePredictionJob;
  }

  function normalizeActivePredictionJob(job) {
    if (!job?.job_id) return null;
    return {
      id: job.job_id,
      identityKey: `${cleanText(job.state_code).toUpperCase()}||${cityKey(job.city)}||${cleanText(job.property_type) || "Unknown"}`,
      city: cleanText(job.city),
      stateCode: cleanText(job.state_code).toUpperCase(),
      propertyType: cleanText(job.property_type) || "Unknown",
      modelName: cleanText(job.model_name || job.modelName || job.result?.prediction?.model_name) || "dlinear",
      status: cleanText(job.status) || "running",
      error: cleanText(job.error),
      startedAt: cleanText(job.started_at),
    };
  }

  function activeJobSummary() {
    if (!activePredictionJob) return "";
    return `${activePredictionJob.city}, ${activePredictionJob.stateCode} (${modelLabel(activePredictionJob.modelName)})`;
  }

  async function syncActivePredictionJobFromServer() {
    try {
      const payload = await apiJson("./api/predictions/active");
      activePredictionJob = normalizeActivePredictionJob(payload?.job);
      updatePredictionPanel();
      if (activePredictionJob?.id) {
        const jobContext = {
          cityName: activePredictionJob.city,
          stateCode: activePredictionJob.stateCode,
          propertyType: activePredictionJob.propertyType,
          cityKey: cityKey(activePredictionJob.city),
        };
        void pollPredictionJob(activePredictionJob.id, jobContext);
      }
    } catch (err) {
      activePredictionJob = null;
      updatePredictionPanel();
      showError(err?.message ?? String(err));
    }
  }

  function updatePredictionModalTrigger() {
    if (!openPredictionModalBtn) return;
    openPredictionModalBtn.disabled = !selectedCityContext;
  }

  function openPredictionModal() {
    if (!predictionModal || !selectedCityContext) return;
    predictionModal.hidden = false;
    document.body.classList.add("modal-open");
    window.requestAnimationFrame(() => predictionModal.classList.add("visible"));
    updatePredictionPanel();
  }

  function closePredictionModal() {
    if (!predictionModal) return;
    predictionModal.classList.remove("visible");
    document.body.classList.remove("modal-open");
    window.setTimeout(() => {
      if (!predictionModal.classList.contains("visible")) predictionModal.hidden = true;
    }, 180);
  }

  function updatePredictionPanel() {
    updatePredictionModalTrigger();
    if (removePredictionBtn) removePredictionBtn.classList.remove("loading");
    if (cityPredictionStatus) cityPredictionStatus.classList.remove("loading");
    if (!cityPredictionEmpty || !cityPredictionSelected) return;

    if (!selectedCityContext) {
      cityPredictionEmpty.hidden = false;
      cityPredictionSelected.hidden = true;
      if (predictionModelSelect) predictionModelSelect.disabled = true;
      if (cityPredictionStatus) {
        cityPredictionStatus.textContent = "Select a city to generate a next-month prediction.";
        cityPredictionStatus.classList.remove("loading");
      }
      if (cityPredictionResult) cityPredictionResult.hidden = true;
      setPredictionActionVisibility({ predict: false, cancel: false, remove: false });
      return;
    }

    cityPredictionEmpty.hidden = true;
    cityPredictionSelected.hidden = false;
    const context = selectedCityContext;
    const predictionMetric = cityPredictionMetricForContext(context);
    const targetPeriod = predictionMetric?.period ?? nextPredictionPeriod();
    const targetLabel = targetPeriod ? formatPeriodLabel(targetPeriod) : "Next month";

    if (cityPredictionTargetMonth) cityPredictionTargetMonth.textContent = targetLabel;
    if (cityPredictionModel) cityPredictionModel.textContent = predictionMetric?.modelName ? modelLabel(predictionMetric.modelName) : modelLabel(selectedModelName());

    if (activeJobMatchesContext(context)) {
      if (predictionModelSelect) predictionModelSelect.disabled = true;
      if (cityPredictionStatus) {
        const activeModel = modelLabel(activePredictionJob?.modelName || selectedModelName());
        const isFinalizing = cleanText(activePredictionJob?.status).toLowerCase() === "finalizing";
        cityPredictionStatus.textContent = isFinalizing
          ? `Finalizing ${activeModel} prediction for ${targetLabel}…`
          : `Generating a ${activeModel} prediction for ${targetLabel}…`;
        cityPredictionStatus.classList.add("loading");
      }
      if (cityPredictionResult) cityPredictionResult.hidden = !predictionMetric;
      if (predictionMetric) {
        if (cityPredictionValue) cityPredictionValue.textContent = formatMetricValue(METRIC_DEFS[0], predictionMetric.median_sale_price);
        if (cityPredictionYoy) cityPredictionYoy.textContent = formatSignedPercent(predictionMetric.median_sale_price_yoy);
        if (cityPredictionGenerated) cityPredictionGenerated.textContent = formatTimestamp(predictionMetric.lastUpdated);
      }
      setPredictionActionVisibility({ predict: false, cancel: true, remove: false });
      return;
    }

    if (isRemovingPrediction) {
      if (predictionModelSelect) predictionModelSelect.disabled = true;
      if (cityPredictionStatus) {
        const removingModel = modelLabel(predictionMetric?.modelName || selectedModelName());
        cityPredictionStatus.textContent = `Removing ${removingModel} prediction for ${targetLabel}…`;
        cityPredictionStatus.classList.add("loading");
      }
      if (cityPredictionResult) cityPredictionResult.hidden = !predictionMetric;
      if (predictionMetric) {
        if (cityPredictionModel) cityPredictionModel.textContent = modelLabel(predictionMetric.modelName);
        if (cityPredictionValue) cityPredictionValue.textContent = formatMetricValue(METRIC_DEFS[0], predictionMetric.median_sale_price);
        if (cityPredictionYoy) cityPredictionYoy.textContent = formatSignedPercent(predictionMetric.median_sale_price_yoy);
        if (cityPredictionGenerated) cityPredictionGenerated.textContent = formatTimestamp(predictionMetric.lastUpdated);
      }
      setPredictionActionVisibility({ predict: false, cancel: false, remove: true });
      return;
    }

    if (cityPredictionStatus) cityPredictionStatus.classList.remove("loading");

    if (anyPredictionJobActive()) {
      if (predictionModelSelect) predictionModelSelect.disabled = true;
      if (cityPredictionStatus) cityPredictionStatus.textContent = `Another prediction is already running for ${activeJobSummary()}. Only one prediction can run at a time.`;
      if (cityPredictionResult) cityPredictionResult.hidden = !predictionMetric;
      if (predictionMetric) {
        if (cityPredictionModel) cityPredictionModel.textContent = modelLabel(predictionMetric.modelName);
        if (cityPredictionValue) cityPredictionValue.textContent = formatMetricValue(METRIC_DEFS[0], predictionMetric.median_sale_price);
        if (cityPredictionYoy) cityPredictionYoy.textContent = formatSignedPercent(predictionMetric.median_sale_price_yoy);
        if (cityPredictionGenerated) cityPredictionGenerated.textContent = formatTimestamp(predictionMetric.lastUpdated);
        setPredictionActionVisibility({ predict: false, cancel: false, remove: true });
      } else {
        if (cityPredictionGenerated) cityPredictionGenerated.textContent = "—";
        if (cityPredictionYoy) cityPredictionYoy.textContent = "—";
        if (cityPredictionValue) cityPredictionValue.textContent = "—";
        setPredictionActionVisibility({ predict: false, cancel: false, remove: false });
      }
      return;
    }

    if (predictionMetric) {
      if (predictionModelSelect) {
        predictionModelSelect.value = cleanText(predictionMetric.modelName).toLowerCase().replace(/-/g, "_").replace(/\s+/g, "_") || defaultModelName;
        predictionModelSelect.disabled = true;
      }
      if (cityPredictionStatus) cityPredictionStatus.textContent = `Saved ${modelLabel(predictionMetric.modelName)} prediction. Remove it to try another model.`;
      if (cityPredictionResult) cityPredictionResult.hidden = false;
      if (cityPredictionModel) cityPredictionModel.textContent = modelLabel(predictionMetric.modelName);
      if (cityPredictionValue) cityPredictionValue.textContent = formatMetricValue(METRIC_DEFS[0], predictionMetric.median_sale_price);
      if (cityPredictionYoy) cityPredictionYoy.textContent = formatSignedPercent(predictionMetric.median_sale_price_yoy);
      if (cityPredictionGenerated) cityPredictionGenerated.textContent = formatTimestamp(predictionMetric.lastUpdated);
      setPredictionActionVisibility({ predict: false, cancel: false, remove: true });
      return;
    }

    if (predictionModelSelect) predictionModelSelect.disabled = false;
    if (cityPredictionStatus) cityPredictionStatus.textContent = `No saved prediction yet for ${targetLabel}.`;
    if (cityPredictionResult) cityPredictionResult.hidden = true;
    if (cityPredictionModel) cityPredictionModel.textContent = modelLabel(selectedModelName());
    if (cityPredictionValue) cityPredictionValue.textContent = "—";
    if (cityPredictionYoy) cityPredictionYoy.textContent = "—";
    if (cityPredictionGenerated) cityPredictionGenerated.textContent = "—";
    setPredictionActionVisibility({ predict: true, cancel: false, remove: false });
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
          await reloadStorePreservingView();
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
        updatePredictionPanel();
        showError(err?.message ?? String(err));
      }
    };

    await tick();
  }

  async function startPredictionForSelectedCity() {
    if (!selectedCityContext) return;
    clearError();
    const context = { ...selectedCityContext };

    if (anyPredictionJobActive() && !activeJobMatchesContext(context)) {
      updatePredictionPanel();
      return;
    }

    try {
      const payload = await apiJson("./api/predictions/generate", {
        method: "POST",
        body: JSON.stringify({
          city: context.cityName,
          state_code: context.stateCode,
          property_type: context.propertyType,
          horizon_months: 1,
          model_name: selectedModelName(),
        }),
      });
      activePredictionJob = normalizeActivePredictionJob(payload);
      updatePredictionPanel();
      if (activePredictionJob?.id) {
        await pollPredictionJob(activePredictionJob.id, context);
      }
    } catch (err) {
      await syncActivePredictionJobFromServer();
      showError(err?.message ?? String(err));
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

  async function removePredictionForSelectedCity() {
    if (!selectedCityContext) return;
    try {
      const context = { ...selectedCityContext };
      const preferredPeriod = currentPeriodIsPrediction() ? store?.lastHistoricalPeriod : currentPeriod();
      isRemovingPrediction = true;
      if (removePredictionBtn) removePredictionBtn.disabled = true;
      updatePredictionPanel();
      setStatus("Loading map and housing data…", { loading: true });
      await apiJson(`./api/predictions?city=${encodeURIComponent(context.cityName)}&state_code=${encodeURIComponent(context.stateCode)}&property_type=${encodeURIComponent(context.propertyType)}`, {
        method: "DELETE",
      });
      await reloadStorePreservingView({ preferredPeriod });
      setStatus(`Removed saved prediction for ${context.cityName}, ${context.stateCode}.`);
    } catch (err) {
      showError(err?.message ?? String(err));
    } finally {
      isRemovingPrediction = false;
      if (removePredictionBtn) removePredictionBtn.disabled = false;
      updatePredictionPanel();
    }
  }

  function clearCitySelection() {
    selectedCityKey = null;
    selectedCityContext = null;
    updateCityDetails(null);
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
    if (zoom) zoomToCityDatum(cityDatum);
    updateResetButtonVisibility();
    void renderSelectedStateView(++renderRequestId).catch((err) => showError(err?.message ?? String(err)));
  }

  function renderCityList(cityData) {
    cityList.innerHTML = "";

    if (!selectedState) {
      cityEmpty.hidden = false;
      cityEmpty.textContent = "No state selected yet.";
      cityListMeta.textContent = "";
      return;
    }

    if (currentPeriodIsPrediction()) {
      const forecastCount = cityData.filter((datum) => datum.hasPrediction).length;
      const historicalOnlyCount = Math.max(0, cityData.length - forecastCount);
      cityListMeta.textContent = `${forecastCount} forecast cities and ${historicalOnlyCount} historical-only cities in ${stateNameEl.textContent}`;
    } else {
      cityListMeta.textContent = `${cityData.length} cities with data in ${stateNameEl.textContent}`;
    }

    if (!cityData.length) {
      cityEmpty.hidden = false;
      cityEmpty.textContent = currentPeriodIsPrediction()
        ? `No tracked cities with forecast data in ${stateNameEl.textContent} for ${currentDisplayPeriodLabel()}.`
        : `No tracked cities with data in ${stateNameEl.textContent} for ${currentDisplayPeriodLabel()}.`;
      return;
    }

    cityEmpty.hidden = true;

    for (const datum of cityData) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `city-row${selectedCityKey === datum.entry.key ? " selected" : ""}`;
      button.title = datum.entry.cityName;
      const secondaryValue = datum.isFallbackHistorical
        ? `<div class="city-row-trend city-row-trend-muted">No saved forecast</div>`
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
      ? "State click = county view with city dots. Color = predicted YoY change."
      : "State click = county view with city dots. Color = median sale price YoY change.";
    if (panelTitle) panelTitle.textContent = "No state selected";
    if (panelSub) panelSub.textContent = "Start by clicking a state on the map.";
    resetSidebar();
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
          ? `<strong>${d.entry.cityName}</strong>No saved forecast for ${currentDisplayPeriodLabel()} yet.<br/>Last actual median sale price (${formatMonth(d.metric.period)}): ${formatMetricValue(METRIC_DEFS[0], d.metric.median_sale_price)}<br/>Last actual YoY change: ${formatSignedPercent(d.metric.median_sale_price_yoy)}`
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
    toolbarNote.textContent = currentPeriodIsPrediction()
      ? `${forecastCities.length} forecast cities and ${Math.max(0, plottedCities.length - forecastCities.length)} historical-only cities plotted for ${currentDisplayPeriodLabel()}. Dark gray dots do not have a saved forecast yet.`
      : `${plottedCities.length} plotted cities with data for ${currentDisplayPeriodLabel()}.`;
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
        ? `${forecastCities.length} forecast cities are shown in blue, and ${Math.max(0, plottedCities.length - forecastCities.length)} historical-only cities are shown in dark gray. Click any dot for details.`
        : `${plottedCities.length} cities with data plotted as dots. Click a city dot or city row for details.`;
      updateCityDetails(null);
    }
    updatePredictionPanel();

    renderCityList(
      plottedCities.sort((a, b) => (Number(b.hasPrediction) - Number(a.hasPrediction)) || d3.descending(a.metric.median_sale_price, b.metric.median_sale_price) || a.entry.cityName.localeCompare(b.entry.cityName))
    );
    setStatus(currentPeriodIsPrediction()
      ? `Showing ${forecastCities.length} forecast city dots and ${Math.max(0, plottedCities.length - forecastCities.length)} historical-only city dots for ${stateName} in ${currentDisplayPeriodLabel()}.`
      : `Showing counties and city dots for ${stateName}.`);
    updateResetButtonVisibility();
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
        ? "State click = county view with city dots. Color = predicted YoY change."
        : "State click = county view with city dots. Color = median sale price YoY change.";
      resetSidebar();
      setStatus(`Showing all states for ${currentDisplayPeriodLabel()}. Click a state to view counties and city dots.`);
    }
  }

  function modelLabel(modelName) {
    const key = cleanText(modelName).toLowerCase().replace(/-/g, "_").replace(/\s+/g, "_");
    return modelOptions.find((option) => option.key === key)?.label ?? cleanText(modelName) ?? "-";
  }

  function predictionModelCheckboxes() {
    return Array.from(predictionModelOptionsEl?.querySelectorAll('input[type="checkbox"]') ?? []);
  }

  function selectedModelNames() {
    const selected = predictionModelCheckboxes()
      .filter((el) => el.checked)
      .map((el) => cleanText(el.value).toLowerCase())
      .filter(Boolean);
    if (selected.length) return selected;
    return modelOptions[0]?.key ? [modelOptions[0].key] : [defaultModelName];
  }

  function setPredictionModelInputsDisabled(disabled) {
    for (const inputEl of predictionModelCheckboxes()) inputEl.disabled = !!disabled;
  }

  function renderPredictionModelOptions(options = []) {
    if (!predictionModelOptionsEl) return;
    const selected = new Set(selectedModelNames());
    predictionModelOptionsEl.innerHTML = "";

    if (!options.length) {
      predictionModelOptionsEl.innerHTML = '<div class="small">No models available</div>';
      return;
    }

    const fallbackKey = options.find((candidate) => candidate.key === defaultModelName)?.key ?? options[0]?.key ?? defaultModelName;
    for (const option of options) {
      const labelEl = document.createElement("label");
      labelEl.className = "prediction-model-option";

      const inputEl = document.createElement("input");
      inputEl.type = "checkbox";
      inputEl.value = option.key;
      inputEl.checked = selected.size ? selected.has(option.key) : option.key === fallbackKey;

      const copyEl = document.createElement("span");
      copyEl.className = "prediction-model-option-copy";
      copyEl.innerHTML = `<strong>${option.label}</strong>${option.description ? `<small>${option.description}</small>` : ""}`;

      labelEl.appendChild(inputEl);
      labelEl.appendChild(copyEl);
      predictionModelOptionsEl.appendChild(labelEl);
    }
  }

  function predictionComparisonKey(context, modelName, period) {
    return `${predictionIdentityKey(context)}||${cleanText(modelName).toLowerCase()}||${cleanText(period)}`;
  }

  function mergePredictionRowsIntoStore(storeRef, rows, cityReferenceRef) {
    const emptyMetricValues = Object.fromEntries(METRIC_DEFS.map((def) => [def.key, NaN]));
    const propertyTypeFallback = storeRef.propertyTypes[0] || "Unknown";
    const periodSet = new Set(storeRef.periods);
    if (!storeRef.predictionComparisonMetrics) storeRef.predictionComparisonMetrics = new Map();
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

      const cityRef = cityReferenceRef.find(stateCode, rawCity);
      if (!cityRef) continue;

      const propertyType = normalizeProperty(row.property_type || propertyTypeFallback);
      if (!storeRef.propertyTypes.includes(propertyType)) {
        storeRef.propertyTypes.push(propertyType);
        storeRef.propertyTypes.sort((a, b) => a.localeCompare(b));
      }

      const priorYearPeriod = addMonthsToMonthKey(period, -12);
      const priorYearMetric = priorYearPeriod
        ? storeRef.cityMetrics.get(metricKey(propertyType, priorYearPeriod, stateCode, cityRef.key))
        : null;
      const yoy = Number.isFinite(priorYearMetric?.median_sale_price) && priorYearMetric.median_sale_price !== 0
        ? (price / priorYearMetric.median_sale_price) - 1
        : NaN;
      const modelName = cleanText(row.model_name || row.model || row.model_used) || defaultModelName;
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
        lastUpdated: cleanText(row.generated_at || row.last_updated),
        isPrediction: true,
        modelName,
        sourceLastPeriod: monthKeyFromDate(row.source_last_period || row.history_through),
      };

      const context = { propertyType, stateCode, cityKey: cityRef.key };
      storeRef.predictionComparisonMetrics.set(predictionComparisonKey(context, modelName, period), metric);

      const metricStoreKey = metricKey(propertyType, period, stateCode, cityRef.key);
      const existingMetric = storeRef.cityMetrics.get(metricStoreKey);
      const preferredDefault = cleanText(modelName).toLowerCase() === cleanText(defaultModelName).toLowerCase();
      if (!existingMetric || preferredDefault) {
        storeRef.cityMetrics.set(metricStoreKey, metric);
        const stateBucketKey = stateMetricKey(propertyType, period, stateCode);
        if (!storeRef.cityMetricsByStatePeriod.has(stateBucketKey)) {
          storeRef.cityMetricsByStatePeriod.set(stateBucketKey, []);
        }
        const stateBucket = storeRef.cityMetricsByStatePeriod.get(stateBucketKey);
        for (let i = stateBucket.length - 1; i >= 0; i -= 1) {
          const existing = stateBucket[i];
          if (existing?.cityKey === cityRef.key) stateBucket.splice(i, 1);
        }
        stateBucket.push(metric);
      }

      periodSet.add(period);
      storeRef.predictionPeriods.add(period);
      storeRef.globalMin = Math.min(storeRef.globalMin, price);
      storeRef.globalMax = Math.max(storeRef.globalMax, price);
    }

    storeRef.periods = Array.from(periodSet).sort();
    if (!Number.isFinite(storeRef.globalMin) || !Number.isFinite(storeRef.globalMax) || storeRef.globalMin === storeRef.globalMax) {
      storeRef.globalMin = 0;
      storeRef.globalMax = 1;
    }
    storeRef.defaultPeriodIndex = Math.max(0, storeRef.periods.indexOf(storeRef.lastHistoricalPeriod));
  }

  function cityPredictionMetricsForContext(context) {
    if (!context || !store?.predictionComparisonMetrics) return [];
    const forecastPeriods = store.periods.filter((period) => isPredictionPeriod(period));
    const metrics = [];
    for (const period of forecastPeriods) {
      for (const option of modelOptions) {
        const metric = store.predictionComparisonMetrics.get(predictionComparisonKey(context, option.key, period));
        if (metric) metrics.push(metric);
      }
    }
    metrics.sort((a, b) => {
      if (a.period !== b.period) return a.period.localeCompare(b.period);
      return modelLabel(a.modelName).localeCompare(modelLabel(b.modelName));
    });
    return metrics;
  }

  function cityPredictionMetricForContext(context) {
    const metrics = cityPredictionMetricsForContext(context);
    if (!metrics.length) return null;
    const nextPeriod = nextPredictionPeriod();
    const nextPeriodMetrics = metrics.filter((metric) => metric.period === nextPeriod);
    return nextPeriodMetrics[0] ?? metrics[0] ?? null;
  }

  function normalizeActivePredictionJob(job) {
    if (!job?.job_id) return null;
    const modelNames = Array.isArray(job.model_names)
      ? job.model_names.map((modelName) => cleanText(modelName).toLowerCase()).filter(Boolean)
      : [cleanText(job.model_name || job.modelName || job.result?.prediction?.model_name).toLowerCase()].filter(Boolean);
    const completedModels = Array.isArray(job.completed_models)
      ? job.completed_models.map((modelName) => cleanText(modelName).toLowerCase()).filter(Boolean)
      : [];
    return {
      id: job.job_id,
      identityKey: `${cleanText(job.state_code).toUpperCase()}||${cityKey(job.city)}||${cleanText(job.property_type) || "Unknown"}`,
      city: cleanText(job.city),
      stateCode: cleanText(job.state_code).toUpperCase(),
      propertyType: cleanText(job.property_type) || "Unknown",
      modelName: cleanText(job.model_name || job.modelName || modelNames[0]) || defaultModelName,
      modelNames,
      completedModels,
      status: cleanText(job.status) || "running",
      error: cleanText(job.error),
      startedAt: cleanText(job.started_at),
    };
  }

  function activeJobSummary() {
    if (!activePredictionJob) return "";
    const labels = (activePredictionJob.modelNames || []).map((modelName) => modelLabel(modelName));
    return `${activePredictionJob.city}, ${activePredictionJob.stateCode} (${labels.join(", ")})`;
  }

  function renderPredictionComparisonRows(metrics = []) {
    if (!cityPredictionComparisonBody) return;
    cityPredictionComparisonBody.innerHTML = "";
    if (!metrics.length) {
      cityPredictionComparisonBody.innerHTML = '<tr><td colspan="5" class="small">No saved predictions yet.</td></tr>';
      return;
    }

    for (const metric of metrics) {
      const row = document.createElement("tr");
      row.innerHTML = `
        <td>${modelLabel(metric.modelName)}</td>
        <td>${formatMetricValue(METRIC_DEFS[0], metric.median_sale_price)}</td>
        <td>${formatSignedPercent(metric.median_sale_price_yoy)}</td>
        <td>${formatTimestamp(metric.lastUpdated)}</td>
        <td><button type="button" class="prediction-remove-row-btn" data-model-name="${cleanText(metric.modelName)}">Remove</button></td>
      `;
      cityPredictionComparisonBody.appendChild(row);
    }
  }

  function updatePredictionPanel() {
    updatePredictionModalTrigger();
    if (removePredictionBtn) removePredictionBtn.classList.remove("loading");
    if (cityPredictionStatus) cityPredictionStatus.classList.remove("loading");
    if (!cityPredictionEmpty || !cityPredictionSelected) return;

    if (!selectedCityContext) {
      cityPredictionEmpty.hidden = false;
      cityPredictionSelected.hidden = true;
      setPredictionActionVisibility({ predict: false, cancel: false, remove: false });
      return;
    }

    cityPredictionEmpty.hidden = true;
    cityPredictionSelected.hidden = false;
    const context = selectedCityContext;
    const targetPeriod = nextPredictionPeriod();
    const targetMetrics = cityPredictionMetricsForContext(context).filter((metric) => metric.period === targetPeriod);

    if (cityPredictionTargetMonth) cityPredictionTargetMonth.textContent = targetPeriod ? formatPeriodLabel(targetPeriod) : "Next month";
    renderPredictionComparisonRows(targetMetrics);

    if (activeJobMatchesContext(context)) {
      setPredictionModelInputsDisabled(true);
      const completed = activePredictionJob?.completedModels?.length ?? 0;
      const total = activePredictionJob?.modelNames?.length ?? selectedModelNames().length;
      if (cityPredictionStatus) {
        cityPredictionStatus.textContent = `Generating predictions (${completed} of ${total} complete)...`;
        cityPredictionStatus.classList.add("loading");
      }
      if (cityPredictionResult) cityPredictionResult.hidden = !targetMetrics.length;
      setPredictionActionVisibility({ predict: false, cancel: true, remove: false });
      return;
    }

    if (isRemovingPrediction) {
      setPredictionModelInputsDisabled(true);
      if (cityPredictionStatus) {
        const labels = removingPredictionModels.map((modelName) => modelLabel(modelName)).join(", ");
        cityPredictionStatus.textContent = `Removing ${labels || "selected"} predictions...`;
        cityPredictionStatus.classList.add("loading");
      }
      if (cityPredictionResult) cityPredictionResult.hidden = !targetMetrics.length;
      setPredictionActionVisibility({ predict: false, cancel: false, remove: true });
      return;
    }

    if (anyPredictionJobActive()) {
      setPredictionModelInputsDisabled(true);
      if (cityPredictionStatus) cityPredictionStatus.textContent = `Another prediction job is already running for ${activeJobSummary()}.`;
      if (cityPredictionResult) cityPredictionResult.hidden = !targetMetrics.length;
      setPredictionActionVisibility({ predict: false, cancel: false, remove: !!targetMetrics.length });
      return;
    }

    setPredictionModelInputsDisabled(false);
    if (cityPredictionStatus) {
      cityPredictionStatus.textContent = targetMetrics.length
        ? `Saved ${targetMetrics.length} prediction${targetMetrics.length === 1 ? "" : "s"} for ${formatPeriodLabel(targetPeriod)}.`
        : `No saved predictions yet for ${formatPeriodLabel(targetPeriod)}.`;
    }
    if (cityPredictionResult) cityPredictionResult.hidden = !targetMetrics.length;
    setPredictionActionVisibility({ predict: true, cancel: false, remove: !!targetMetrics.length });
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
          updatePredictionPanel();
          await reloadStorePreservingView();
          activePredictionJob = null;
          updatePredictionPanel();
          setStatus(`Predictions saved for ${context.cityName}, ${context.stateCode}.`);
          return;
        }

        activePredictionJob = null;
        updatePredictionPanel();
        if (payload.status === "canceled") {
          setStatus(`Prediction canceled for ${context.cityName}, ${context.stateCode}.`);
          return;
        }
        throw new Error(payload.error || "Prediction failed.");
      } catch (err) {
        activePredictionJob = null;
        stopPredictionPolling();
        updatePredictionPanel();
        showError(err?.message ?? String(err));
      }
    };

    await tick();
  }

  async function startPredictionForSelectedCity() {
    if (!selectedCityContext) return;
    clearError();
    const context = { ...selectedCityContext };
    const modelNames = selectedModelNames();
    if (!modelNames.length) {
      showError("Select at least one prediction model.");
      return;
    }
    if (anyPredictionJobActive() && !activeJobMatchesContext(context)) {
      updatePredictionPanel();
      return;
    }

    try {
      const payload = await apiJson("./api/predictions/generate", {
        method: "POST",
        body: JSON.stringify({
          city: context.cityName,
          state_code: context.stateCode,
          property_type: context.propertyType,
          horizon_months: 1,
          model_names: modelNames,
        }),
      });
      activePredictionJob = normalizeActivePredictionJob(payload);
      updatePredictionPanel();
      if (activePredictionJob?.id) await pollPredictionJob(activePredictionJob.id, context);
    } catch (err) {
      await syncActivePredictionJobFromServer();
      showError(err?.message ?? String(err));
    }
  }

  async function removePredictionForSelectedCity(modelNames = selectedModelNames()) {
    if (!selectedCityContext) return;
    try {
      const context = { ...selectedCityContext };
      const preferredPeriod = currentPeriodIsPrediction() ? store?.lastHistoricalPeriod : currentPeriod();
      const params = new URLSearchParams({
        city: context.cityName,
        state_code: context.stateCode,
        property_type: context.propertyType,
      });
      for (const modelName of modelNames) params.append("model_name", modelName);
      isRemovingPrediction = true;
      removingPredictionModels = [...modelNames];
      if (removePredictionBtn) removePredictionBtn.disabled = true;
      updatePredictionPanel();
      setStatus("Loading map and housing data...", { loading: true });
      await apiJson(`./api/predictions?${params.toString()}`, { method: "DELETE" });
      await reloadStorePreservingView({ preferredPeriod });
      setStatus(`Removed ${modelNames.length} prediction${modelNames.length === 1 ? "" : "s"} for ${context.cityName}, ${context.stateCode}.`);
    } catch (err) {
      showError(err?.message ?? String(err));
    } finally {
      isRemovingPrediction = false;
      removingPredictionModels = [];
      if (removePredictionBtn) removePredictionBtn.disabled = false;
      updatePredictionPanel();
    }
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

      slider.addEventListener("input", () => {
        readout.textContent = currentDisplayPeriodLabel();
        updateTimelineAppearance();
        renderAll().catch((err) => showError(err?.message ?? String(err)));
      });
      resetBtn.addEventListener("click", resetView);
      if (predictBtn) predictBtn.addEventListener("click", () => { void startPredictionForSelectedCity(); });
      if (cancelPredictionBtn) cancelPredictionBtn.addEventListener("click", () => { void cancelActivePrediction(); });
      if (removePredictionBtn) removePredictionBtn.addEventListener("click", () => { void removePredictionForSelectedCity(); });
      if (predictionModelOptionsEl) predictionModelOptionsEl.addEventListener("change", () => updatePredictionPanel());
      if (cityPredictionComparisonBody) {
        cityPredictionComparisonBody.addEventListener("click", (event) => {
          const button = event.target instanceof Element ? event.target.closest(".prediction-remove-row-btn") : null;
          if (!button) return;
          const modelName = cleanText(button.getAttribute("data-model-name")).toLowerCase();
          if (!modelName) return;
          void removePredictionForSelectedCity([modelName]);
        });
      }
      if (openPredictionModalBtn) openPredictionModalBtn.addEventListener("click", openPredictionModal);
      if (closePredictionModalBtn) closePredictionModalBtn.addEventListener("click", closePredictionModal);
      if (predictionModal) {
        predictionModal.addEventListener("click", (event) => {
          if (event.target === predictionModal) closePredictionModal();
        });
      }
      document.addEventListener("keydown", (event) => {
        if (event.key === "Escape" && predictionModal && !predictionModal.hidden) closePredictionModal();
      });
      if (mapTipCloseBtn && mapTipEl) {
        mapTipCloseBtn.addEventListener("click", (event) => {
          event.stopPropagation();
          mapTipEl.hidden = true;
        });
      }

      await syncActivePredictionJobFromServer();
      await renderAll();
    } catch (error) {
      console.error(error);
      setStatus("Map failed to load.");
      showError(`Could not load data or render the map. Run the local server and make sure the CSV path is correct. (${error?.message ?? error})`);
    }
  }

  init();
})();
